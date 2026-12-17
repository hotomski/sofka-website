"use client";

import Link from "next/link";
import posthog from "posthog-js";

export default function WorkPage() {
  return (
    <div
      className="pb-4"
    >

    
      <div className="flex flex-col items-center justify-center px-4 md:px-8 py-16 font-sans max-w-5xl mx-auto">

        {/* Page Title */}
        <h1 className="display text-4xl md:text-6xl mt-8 tracking-tight text-center">Work Experience</h1>
        <p className="mt-6 text-base md:text-xl leading-relaxed text-center max-w-2xl">
          Explore my professional journey and achievements.
        </p>

        {/* Subsections */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Subsection 1: Industry */}
          <div className="p-6 md:p-8 card card-hover">
            <h2 className="display-sm text-xl md:text-2xl font-bold mb-4">Work in industry</h2>
            <p className="text-sm md:text-lg leading-relaxed">
              From global enterprises like Siemens and Schneider Electric to the fast-paced world of a medium-sized startup like ASMIQ, and then back to Siemens again — my career has been a journey across diverse tech ecosystems. Along the way, I’ve built up a unique blend of deep technical know-how, product strategy chops, and cross-functional leadership skills. These roles didn’t just shape the professional I am today — they taught me how to speak both “engineer” and “executive,” drive innovation, and keep my sense of humor intact during deadline week. If you&apos;re curious about what I’ve been up to in the serious grown-up world of industry, check out my CV <Link href="/cv" onClick={() => posthog.capture("work_deep_link_clicked", { destination: "cv" })} className="custom-link hover:opacity-70 transition">here</Link>.
            </p>
          </div>

          {/* Subsection 2: PhD */}
          <div className="p-6 md:p-8 card card-hover">
            <h2 className="display-sm text-xl md:text-2xl font-bold mb-4">PhD</h2>
            <p className="text-sm md:text-lg leading-relaxed">
              I earned my PhD in Computer Science at the University of Zurich, in the Requirements Engineering Research Group (RERG), under the brilliant guidance of Prof. Martin Glinz (truly the best — and not just because he’s probably reading this). I kicked off my PhD journey in April 2015, fueled by curiosity (and coffee ☕). I successfully defended my dissertation on March 4, 2019, a date forever etched in my memory — along with the nervous sweats that came with it. <Link href="/PhD" onClick={() => posthog.capture("work_deep_link_clicked", { destination: "phd" })} className="custom-link hover:opacity-70 transition">Here</Link> you can read more about my PhD work and <Link href="/publications" onClick={() => posthog.capture("work_deep_link_clicked", { destination: "publications" })} className="custom-link hover:opacity-70 transition">here</Link> you can check out the full list of publications.
            </p>
          </div>

          {/* Subsection 3: Publications */}
          <div className="p-6 md:p-8 card card-hover">
            <h2 className="display-sm text-xl md:text-2xl font-bold mb-4">Publications</h2>
            <p className="text-sm md:text-lg leading-relaxed">
              During my PhD, I published four conference papers, one workshop paper, and one journal article. My research was featured at top international venues, including the Requirements Engineering Conference (RE) and the International Conference on Software Engineering (ICSE).
            </p>
            <p className="text-sm md:text-lg leading-relaxed mt-4">
              After completing my PhD, I continued publishing and contributed one journal paper, two additional conference papers, and an article for IEEE Software magazine. In this article I share how I found my way into requirements engineering, the challenge of siloed processes, and a collaborative approach with UX designers that&apos;s helped me define clearer, more user-friendly requirements.
            </p>
            <p className="text-sm md:text-lg leading-relaxed mt-4">
              You can find the full list of my publications <Link href="/publications" onClick={() => posthog.capture("work_deep_link_clicked", { destination: "publications" })} className="custom-link hover:opacity-70 transition">here</Link>.
            </p>
          </div>

          {/* Subsection 4: Independent Work & Founding */}
          <div className="p-6 md:p-8 card card-hover">
            <h2 className="display-sm text-xl md:text-2xl font-bold mb-4">Independent Work &amp; Founding</h2>
            <p className="text-sm md:text-lg leading-relaxed">
              Stepping away from a corporate PM role turned out to be one of the most productive periods of my career. I built things from scratch — technically, creatively, and commercially.
            </p>
            <p className="text-sm md:text-lg leading-relaxed mt-4">
              I founded <a href="https://holomost.com" target="_blank" rel="noopener noreferrer" onClick={() => posthog.capture("holomost_link_clicked", { source: "work" })} className="font-semibold underline hover:opacity-70 transition">HoloMost</a> and led product for <a href="https://holopal.app" target="_blank" rel="noopener noreferrer" onClick={() => posthog.capture("holopal_link_clicked", { source: "work" })} className="font-semibold underline hover:opacity-70 transition">HoloPal</a> — an AI-powered platform that lets people preserve their knowledge through journaling, verify a holographic AI model of themselves, and share it at scale. Built on a multi-modal AI stack: RAG, semantic search, voice synthesis, and avatar animation, with a freemium SaaS model (24.90 CHF/month).
            </p>
            <p className="text-sm md:text-lg leading-relaxed mt-4">
              Most recently I built <a href="https://holostage-livid.vercel.app" target="_blank" rel="noopener noreferrer" onClick={() => posthog.capture("holostage_link_clicked", { source: "work" })} className="font-semibold underline hover:opacity-70 transition">HoloStage</a> — a speaker records their deck once, in their own language, and the audience hears the whole talk in theirs, in that speaker&apos;s own cloned voice. At the end the room asks questions and gets answers back out loud, in the same voice, built from the deck. Twenty-eight languages, and it runs either as a hologram in a box on the stage or on the screen the venue already has. Everything is rendered before the speaker arrives, so there is no live connection to lose mid-talk — and every segment carries a notice that the voice and translation are AI, which cannot be switched off.
            </p>
            <p className="text-sm md:text-lg leading-relaxed mt-4">
              I also architected and delivered a RAG-based conversational AI system for International School Community — a platform with 40,000+ users and 55,000+ comments — handling everything from embeddings and semantic retrieval to LLM response generation at scale. I built the AI chat feature on this very website using the same architecture.
            </p>
            <p className="text-sm md:text-lg leading-relaxed mt-4">
              And I founded <a href="https://www.strongme.pro" target="_blank" rel="noopener noreferrer" onClick={() => posthog.capture("strongme_link_clicked", { source: "work" })} className="font-semibold underline hover:opacity-70 transition">StrongME</a> — a fitness and mindfulness concept — taking it from idea to live business: brand, website, class design, customer acquisition, and delivery.
            </p>
            <p className="text-sm md:text-lg leading-relaxed mt-4 font-medium">
              Turns out &quot;taking time off&quot; looks a lot like shipping three products and founding two companies.
            </p>
          </div>
        </div>

        {/* Navigation Links */}
      </div>
    </div>
  );
}
