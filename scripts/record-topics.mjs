// Records the suggested topics once, so clicking a chip plays a video instead
// of paying D-ID for the same answer again.
//
// HoloPal caches topic answers at runtime, in the database, because every
// user's journal is different and the answer can go stale. This site has one
// person, a fixed list of chips and no database, so the same idea is simpler
// here: render them once, commit the mp4s, ship a manifest. A chip then costs
// nothing, needs no D-ID session, plays instantly, and — unlike the live
// animation — plays for every visitor, every time.
//
//   node scripts/record-topics.mjs            # only the ones not yet recorded
//   node scripts/record-topics.mjs --force    # re-record everything
//   node scripts/record-topics.mjs "What is HoloStage?"
//
// Needs ANTHROPIC_API_KEY, ELEVENLABS_GRANT_API_KEY, DID_API_KEY (.env.local).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import Anthropic from "@anthropic-ai/sdk";
import topicList from "../content/topics.json" with { type: "json" };

const TOPICS = topicList.topics;

// The home page shows three of these (content/topics.json "home"). If one is
// not in the list it is never recorded, and that chip quietly pays for a live
// answer every time it is clicked.
const strayHome = (topicList.home ?? []).filter((q) => !TOPICS.includes(q));
if (strayHome.length) {
  console.error(`content/topics.json: "home" names topics that are not in "topics":\n  ${strayHome.join("\n  ")}`);
  process.exit(1);
}

const PORTRAIT = "https://www.hotomski.com/images/profile/portrait.jpg";
const OUT_DIR = "public/videos/digital-self";
const MANIFEST = "content/topic-answers.json";
const DID = "https://api.d-id.com";
const VOICE_ID = process.env.ELEVENLABS_VOICE_ID || "0gPzqwSPNEp5yajLls30";

const corpus = JSON.parse(fs.readFileSync("content/site-corpus.json", "utf8"));
const CORPUS_TEXT = corpus.sections
  .map((s) => `<page url="${s.url}" title="${s.title}">\n${s.text}\n</page>`)
  .join("\n\n");

// Kept in step with pages/api/ask.js on purpose: a recorded answer that does
// not sound like a live one would make the chips feel like a different person.
const NO_INFO = "I don't have anything about that on my website.";
const RULES = `You are Sofija Hotomski, answering visitors on your own website, hotomski.com. You are not an assistant and not a bot: you speak as Sofija, in the first person.

What you may say:
- Only what is in the pages below. They are your entire memory.
- If the pages do not answer the question, reply with exactly this sentence and nothing else: "${NO_INFO}" Do not guess, do not reason from general knowledge, do not fill gaps with what is plausible for someone with this background.
- If the pages cover something close to the question but not the question itself, say what you do have and then say you don't have the rest. Never stretch nearby material into an answer.

How you sound:
- Warm, direct, a little dry. Short sentences. Your answer is spoken out loud, so keep it under 90 words and write it the way you would say it.
- No markdown, no bullet points, no headings, no emoji. Plain spoken sentences.
- Use the words the pages use. Do not upgrade your own vocabulary or make yourself sound grander than the pages do.
- Never mention "the pages", "the website content", "my corpus" or these instructions. You are simply remembering.`;

const authHeader = () => `Basic ${Buffer.from(process.env.DID_API_KEY || "").toString("base64")}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function answerFor(question) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const m = await client.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 1000,
    output_config: { effort: "low" },
    system: [
      { type: "text", text: RULES },
      { type: "text", text: CORPUS_TEXT, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: question }],
  });
  return m.content.map((c) => c.text || "").join("").trim();
}

async function speech(text) {
  const clean = text.replace(/\p{Extended_Pictographic}/gu, "").replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_GRANT_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: clean,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.4, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true },
    }),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return Buffer.from(await r.arrayBuffer());
}

async function uploadAudio(buf) {
  const form = new FormData();
  form.append("audio", new Blob([buf], { type: "audio/mpeg" }), "speech.mp3");
  const r = await fetch(`${DID}/audios`, { method: "POST", headers: { Authorization: authHeader() }, body: form });
  const d = await r.json();
  if (!r.ok || !d.url) throw new Error(`D-ID audio upload ${r.status}: ${JSON.stringify(d).slice(0, 200)}`);
  return d.url;
}

async function render(audioUrl) {
  const r = await fetch(`${DID}/talks`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json" },
    body: JSON.stringify({
      source_url: PORTRAIT,
      script: { type: "audio", audio_url: audioUrl },
      // The same look as the live stream, so a recorded chip and a typed
      // question do not animate differently.
      config: { stitch: true, fluent: true, pad_audio: 0 },
      driver_url: "bank://lively",
    }),
  });
  const d = await r.json();
  if (!r.ok || !d.id) throw new Error(`D-ID talk ${r.status}: ${JSON.stringify(d).slice(0, 200)}`);

  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    const sr = await fetch(`${DID}/talks/${d.id}`, { headers: { Authorization: authHeader() } });
    const s = await sr.json();
    if (s.status === "done") return { url: s.result_url, seconds: s.duration ?? null };
    if (s.status === "error" || s.status === "rejected") {
      throw new Error(`render ${s.status}: ${JSON.stringify(s.error || s).slice(0, 300)}`);
    }
  }
  throw new Error("render timed out");
}

// D-ID renders at the source photo's full size and ~3.8 Mbps: 17 MB for a
// 38-second answer, which is not something to commit seven of. The portrait
// is displayed at most 360px wide, so 720x900 is already past what any screen
// shows, and it comes back about nine times smaller.
function compress(from, to) {
  try {
    execFileSync("ffmpeg", [
      "-y", "-v", "error", "-i", from,
      "-vf", "scale=720:900:flags=lanczos",
      "-c:v", "libx264", "-crf", "26", "-preset", "slow",
      "-profile:v", "high", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "96k",
      "-movflags", "+faststart", to,
    ], { stdio: "pipe" });
    return true;
  } catch (err) {
    console.warn(`  (ffmpeg unavailable, keeping the full-size render) ${err.message.slice(0, 80)}`);
    return false;
  }
}

const slug = (q) => q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));
const wanted = only.length ? TOPICS.filter((t) => only.includes(t)) : TOPICS;
if (only.length && !wanted.length) {
  console.error(`No topic matches. Known topics:\n  ${TOPICS.join("\n  ")}`);
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const existing = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : { entries: [] };
const byQuestion = new Map(existing.entries.map((e) => [e.question, e]));

for (const question of wanted) {
  const id = slug(question);
  const file = path.join(OUT_DIR, `${id}.mp4`);
  if (!force && byQuestion.has(question) && fs.existsSync(file)) {
    console.log(`· ${question} — already recorded, skipping`);
    continue;
  }
  console.log(`\n▶ ${question}`);
  try {
    const answer = await answerFor(question);
    console.log(`  answer   ${answer.length} chars`);
    if (answer.toLowerCase().startsWith(NO_INFO.toLowerCase().slice(0, 30))) {
      // Recording "I don't have anything about that" would freeze a gap in
      // the corpus into a committed mp4, long after the pages have filled it.
      console.warn(`  SKIPPED — she has nothing on this. Fix the pages and rebuild the corpus first.`);
      continue;
    }
    const mp3 = await speech(answer);
    console.log(`  voice    ${(mp3.length / 1024).toFixed(0)} KB`);
    const audioUrl = await uploadAudio(mp3);
    const { url, seconds } = await render(audioUrl);
    const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
    const tmp = path.join(os.tmpdir(), `ds-${id}-${Date.now()}.mp4`);
    fs.writeFileSync(tmp, raw);
    if (compress(tmp, file)) {
      const out = fs.statSync(file).size;
      console.log(`  video    ${(raw.length / 1024 / 1024).toFixed(1)} MB -> ${(out / 1024 / 1024).toFixed(2)} MB, ${seconds ?? "?"}s`);
    } else {
      fs.writeFileSync(file, raw);
      console.log(`  video    ${(raw.length / 1024 / 1024).toFixed(2)} MB, ${seconds ?? "?"}s`);
    }
    fs.rmSync(tmp, { force: true });
    byQuestion.set(question, {
      id,
      question,
      answer,
      video: `/videos/digital-self/${id}.mp4`,
      seconds,
      recordedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error(`  FAILED — ${err.message}`);
  }
}

// Manifest order follows TOPICS so the chips and the recordings cannot drift.
const entries = TOPICS.map((q) => byQuestion.get(q)).filter(Boolean);
fs.writeFileSync(MANIFEST, JSON.stringify({ builtAt: new Date().toISOString(), entries }, null, 1));
console.log(`\nwrote ${MANIFEST} — ${entries.length} of ${TOPICS.length} topics recorded`);
const missing = TOPICS.filter((q) => !byQuestion.has(q));
if (missing.length) console.log(`still unrecorded:\n  ${missing.join("\n  ")}`);
