"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import posthog from "posthog-js";

// Everything the digital self does, with no opinion about how it looks: ask
// the question, stream the answer, speak it in her cloned voice, and animate
// her face for the one animated answer each visitor gets.
//
// The UI on top only renders state and calls ask().

// answering  — Claude is writing it, nothing to show yet
// preparing   — the words exist; her voice and face are being made ready
// speaking    — sound is actually coming out
export type DigitalSelfState = "idle" | "answering" | "preparing" | "speaking";

export type Turn = { role: "user" | "assistant"; content: string };

// A suggested topic that was rendered to an mp4 ahead of time by
// scripts/record-topics.mjs. Playing one costs nothing, needs no D-ID
// session, starts straight away, and does not use up the visitor's one live
// animation — so the chips animate for everyone, every time.
export type Recording = {
  id: string;
  question: string;
  answer: string;
  video: string;
  seconds: number | null;
};

export function useDigitalSelf(didImageSrc: string, recordings: Recording[] = []) {
  const [state, setState] = useState<DigitalSelfState>("idle");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [animating, setAnimating] = useState(false);
  const [animationSpent, setAnimationSpent] = useState(false);
  // True only when the answer just given was voice over the still photo. The
  // notice about the spent animation hangs off this rather than off
  // animationSpent, so it appears when someone asks and does not get the
  // face — not sitting there the moment the panel opens, where it was both
  // unmissable and unasked for.
  const [voiceOnly, setVoiceOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Safari and iOS can refuse to start audio even after a tap. A silent
  // portrait is indistinguishable from a broken one, so the UI needs to know.
  const [audioBlocked, setAudioBlocked] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const didAudioRef = useRef<HTMLAudioElement | null>(null);
  const localAudioRef = useRef<HTMLAudioElement | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<{ id: string; sessionId: string } | null>(null);
  const readyRef = useRef(false);
  const turnsRef = useRef<Turn[]>([]);
  const busyRef = useRef(false);

  useEffect(() => { turnsRef.current = turns; }, [turns]);

  useEffect(() => {
    try {
      if (localStorage.getItem("ds_anim_used") === "1") setAnimationSpent(true);
    } catch {}
  }, []);

  const closeStream = useCallback((keepalive = false) => {
    const s = streamRef.current;
    streamRef.current = null;
    readyRef.current = false;
    pcRef.current?.close();
    pcRef.current = null;
    if (s) {
      fetch("/api/did", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "close", streamId: s.id, sessionId: s.sessionId }),
        keepalive,
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onHide = () => closeStream(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      closeStream();
    };
  }, [closeStream]);

  // Opens a D-ID stream for this one answer. Returns false whenever animation
  // cannot happen — no key, no credits, already spent, http, bad connection —
  // and every caller then falls through to voice over the still photo. The
  // answer is never lost to a failed animation.
  const startStream = useCallback(async (): Promise<boolean> => {
    if (streamRef.current) return readyRef.current;
    if (typeof window === "undefined" || window.location.protocol !== "https:") return false;

    try {
      const createRes = await fetch("/api/did", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", imageUrl: window.location.origin + didImageSrc }),
      });
      if (!createRes.ok) {
        const body = await createRes.json().catch(() => ({}));
        if (body?.error === "animation_used") setAnimationSpent(true);
        return false;
      }
      const { id, session_id, offer, ice_servers } = await createRes.json();
      // Remember the stream BEFORE anything that can throw. D-ID refuses to
      // close a stream without its session_id, so an id we never stored is a
      // session slot held until it times out on its own — and the plan has
      // only five, shared with HoloPal. Every early exit below goes through
      // closeStream() for the same reason.
      if (id && session_id) streamRef.current = { id, sessionId: session_id };
      if (!id || !offer) { closeStream(); return false; }

      const pc = new RTCPeerConnection({
        iceServers: [...(ice_servers ?? []), { urls: "stun:stun.l.google.com:19302" }],
      });
      pcRef.current = pc;

      pc.addEventListener("track", (event) => {
        if (event.track.kind === "audio") {
          // Her voice rides its own <audio> element. A <video> playing a live
          // stream does not start until it decodes a video frame, so on a
          // lossy connection the voice would be lost along with the picture.
          const a = didAudioRef.current;
          if (a) {
            a.muted = true;
            a.srcObject = new MediaStream([event.track]);
            a.play().catch(() => {});
          }
        }
        if (event.track.kind === "video" && videoRef.current) {
          videoRef.current.muted = true; // imperative: React re-asserts the prop
          videoRef.current.onended = null;
          videoRef.current.removeAttribute("src"); // may hold a recorded topic
          videoRef.current.srcObject = event.streams[0];
          videoRef.current.play().catch(() => {});
        }
      }, true);

      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        readyRef.current = st === "connected" || st === "completed";
      };

      type Ice = { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
      const queued: Ice[] = [];
      let sdpSent = false;
      const sendIce = (ice: Ice) =>
        fetch("/api/did", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "ice", streamId: id, sessionId: session_id, ...ice }),
        }).catch(() => {});

      pc.addEventListener("icecandidate", ({ candidate }) => {
        if (!candidate) return;
        const ice = {
          candidate: candidate.candidate,
          sdpMid: candidate.sdpMid,
          sdpMLineIndex: candidate.sdpMLineIndex,
        };
        if (sdpSent) sendIce(ice); else queued.push(ice);
      }, true);

      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await fetch("/api/did", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sdp",
          streamId: id,
          sessionId: session_id,
          answer: { type: "answer", sdp: answer.sdp },
        }),
      });
      sdpSent = true;
      for (const c of queued) sendIce(c);

      for (let i = 0; i < 40 && !readyRef.current; i++) await new Promise((r) => setTimeout(r, 150));
      // A stream that never finished connecting will never animate, and
      // speak() would skip it anyway. Hand the slot back instead of holding
      // it for the next visitor's whole timeout.
      if (!readyRef.current) { closeStream(); return false; }
      return true;
    } catch (err) {
      console.warn("[digital self] stream failed, voice only:", err);
      closeStream();
      return false;
    }
  }, [didImageSrc, closeStream]);

  const speak = useCallback(async (text: string, withAnimation: boolean) => {
    const res = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) { closeStream(); setState("idle"); return; }
    const { audio } = (await res.json()) as { audio?: string };
    if (!audio) { closeStream(); setState("idle"); return; }

    if (withAnimation && streamRef.current && readyRef.current) {
      try {
        const up = await fetch("/api/did", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "upload", audio }),
        });
        const { url } = (await up.json()) as { url?: string };
        if (url) {
          // Unmute before the talk is requested, never after: audio that
          // arrives while the element is muted is simply lost.
          if (didAudioRef.current) {
            didAudioRef.current.muted = false;
            setAudioBlocked(false);
            didAudioRef.current.play().catch(() => setAudioBlocked(true));
          }
          const talk = await fetch("/api/did", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "talk",
              streamId: streamRef.current.id,
              sessionId: streamRef.current.sessionId,
              audioUrl: url,
            }),
          });
          if (talk.ok) {
            const talkBody = await talk.json().catch(() => ({}));
            setAnimationSpent(true);
            setVoiceOnly(false);
            try { localStorage.setItem("ds_anim_used", "1"); } catch {}
            posthog.capture("digital_self_answer_delivered", { mode: "animated", seconds: talkBody?.duration ?? null });

            // The face appears and the voice starts in the same moment: both
            // ride the same D-ID stream, so the only job here is to not reveal
            // the video before it carries frames, and to call it "speaking"
            // at that same instant rather than when the POST returned.
            const video = videoRef.current;
            let revealed = false;
            const reveal = () => {
              if (revealed) return;
              revealed = true;
              setAnimating(true);
              setState("speaking");
            };
            if (video) {
              if (video.readyState >= 2 && video.videoWidth > 0) reveal();
              else {
                video.addEventListener("loadeddata", reveal, { once: true });
                video.addEventListener("playing", reveal, { once: true });
                video.addEventListener("timeupdate", reveal, { once: true });
              }
            }
            // Whatever the element reports, D-ID is sending the answer now.
            setTimeout(reveal, 2500);

            // D-ID reports the real length of the audio it is lip-syncing to.
            // Guessing from character count cut her off mid-sentence on long
            // answers and held the stream open too long on short ones.
            const ms = talkBody?.duration
              ? Math.round(Number(talkBody.duration) * 1000)
              : Math.max(4000, text.length * 75);
            setTimeout(() => {
              // Fade back to the still first; tearing the stream down in the
              // same tick cuts the picture to black mid-fade.
              setAnimating(false);
              setState("idle");
              setTimeout(() => closeStream(), 500); // one animation each, free the session
            }, ms + 2500);
            return;
          }
        }
      } catch (err) {
        console.warn("[digital self] animation failed, voice only:", err);
      }
    }

    // Falling through to voice means the animation is not happening on this
    // stream, whatever the reason — no url, a refused talk, a thrown upload.
    // Release the session now rather than at reset, which may never come.
    closeStream();
    setVoiceOnly(true);

    const el = localAudioRef.current;
    if (el) {
      el.src = `data:audio/mpeg;base64,${audio}`;
      el.onended = () => setState("idle");
      setAudioBlocked(false);
      el.play()
        .then(() => {
          setAudioBlocked(false);
          setState("speaking");
          posthog.capture("digital_self_answer_delivered", { mode: "voice_only" });
        })
        .catch(() => {
          setAudioBlocked(true); // the UI offers a tap to hear it
          posthog.capture("digital_self_audio_blocked");
        });
    } else {
      setState("idle");
    }
  }, [closeStream]);

  // Plays a topic that was recorded ahead of time. Deliberately free of
  // awaits before video.play(): the click that called it is the gesture the
  // browser needs to allow sound, and an await would spend it.
  const playRecorded = useCallback((rec: Recording) => {
    setVoiceOnly(false);
    setTurns([{ role: "user", content: rec.question }, { role: "assistant", content: rec.answer }]);
    const video = videoRef.current;
    if (!video) { setState("idle"); busyRef.current = false; return; }

    video.srcObject = null;
    video.src = rec.video;
    video.muted = false;
    video.currentTime = 0;
    setAudioBlocked(false);

    const finish = () => {
      setAnimating(false);
      setState("idle");
      busyRef.current = false;
    };
    video.onended = finish;
    video.onerror = () => {
      console.warn("[digital self] recorded topic failed to play:", rec.video);
      finish();
    };

    setState("preparing");
    video
      .play()
      .then(() => {
        setAnimating(true);
        setState("speaking");
        posthog.capture("digital_self_answer_delivered", { mode: "recorded", topic: rec.question });
      })
      .catch(() => {
        // Sound was refused. Show her face anyway and offer the tap, rather
        // than dropping back to a still photo for a video that is ready.
        setAnimating(true);
        setState("speaking");
        setAudioBlocked(true);
        posthog.capture("digital_self_audio_blocked", { mode: "recorded" });
      });
  }, []);

  const ask = useCallback(async (raw: string) => {
    const question = raw.trim();
    if (!question || busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setVoiceOnly(false);

    // A recorded topic answers itself: no Claude, no ElevenLabs, no D-ID.
    const recorded = recordings.find(
      (r) => r.question.trim().toLowerCase() === question.toLowerCase(),
    );
    if (recorded) {
      posthog.capture("digital_self_question", { length: question.length, recorded: true });
      playRecorded(recorded);
      return;
    }

    setTurns((t) => [...t, { role: "user", content: question }, { role: "assistant", content: "" }]);
    setState("answering");
    posthog.capture("digital_self_question", { length: question.length });

    // Animation takes a few seconds to negotiate, so it starts alongside the
    // answer rather than after it.
    const wantAnimation = !animationSpent;
    const streamPromise = wantAnimation ? startStream() : Promise.resolve(false);

    let answer = "";
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history: turnsRef.current.slice(-6),
          // Ties the server's record of the question to this person's clicks.
          distinctId: (() => { try { return posthog.get_distinct_id(); } catch { return undefined; } })(),
        }),
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || "Something went wrong.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const line = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));
          // Accumulated, deliberately not rendered yet.
          if (payload.text) answer += payload.text;
          if (payload.error) throw new Error(payload.error);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setTurns((t) => t.slice(0, -2));
      setState("idle");
      busyRef.current = false;
      return;
    }

    // The words are ready. Show them to anyone who asks for them, and say
    // honestly that the voice and the face are what we are waiting for now.
    setTurns((t) => {
      const next = [...t];
      next[next.length - 1] = { role: "assistant", content: answer };
      return next;
    });
    setState("preparing");

    const animated = await streamPromise;
    await speak(answer, animated);
    busyRef.current = false;
  }, [animationSpent, speak, startStream, recordings, playRecorded]);

  // Called from a tap, which is the gesture the browser was waiting for.
  const retryAudio = useCallback(() => {
    const video = videoRef.current;
    // A recorded topic carries its own sound, so it is the thing to unmute.
    if (video && video.currentSrc && !video.srcObject) {
      video.muted = false;
      video.play().then(() => setAudioBlocked(false)).catch(() => {});
      return;
    }
    const did = didAudioRef.current;
    const local = localAudioRef.current;
    const target = did?.srcObject ? did : local?.src ? local : null;
    if (!target) return;
    if (target === did) did!.muted = false;
    target.play().then(() => setAudioBlocked(false)).catch(() => {});
  }, []);

  const reset = useCallback(() => {
    setTurns([]);
    setError(null);
    setState("idle");
    setAudioBlocked(false);
    setAnimating(false);
    const video = videoRef.current;
    if (video && !video.srcObject) {
      video.pause();
      video.onended = null;
      video.removeAttribute("src");
      video.load(); // drops the buffered clip instead of holding it in memory
    }
    closeStream();
  }, [closeStream]);

  const last = turns.length ? turns[turns.length - 1] : null;
  const answerText = last?.role === "assistant" ? last.content : "";

  return {
    state,
    turns,
    question: turns.length >= 2 ? turns[turns.length - 2].content : null,
    answer: answerText,
    // The words exist and can be shown, even though she has not started
    // speaking them yet.
    answerReady: Boolean(answerText) && state !== "answering",
    animating,
    animationSpent,
    voiceOnly,
    error,
    audioBlocked,
    ask,
    reset,
    retryAudio,
    videoRef,
    didAudioRef,
    localAudioRef,
  };
}
