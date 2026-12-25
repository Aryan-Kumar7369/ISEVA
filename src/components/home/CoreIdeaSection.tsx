"use client";

import { motion } from "motion/react";

const WAVEFORM_BARS = [
  18, 34, 52, 28, 68, 44, 78, 36, 56, 86, 40, 62, 30, 74, 48, 26, 60, 42, 70, 32,
  54, 24, 66, 38,
];

export function CoreIdeaSection() {
  return (
    <section
      id="core-idea"
      className="scroll-mt-16 border-b border-hairline py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
            Core Idea
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Passive videos build familiarity. Verbal friction builds skill.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-muted">
            Most apps create an illusion of competence with long lectures and
            easy multiple-choice quizzes. ISEVA flips the ratio so you speak,
            defend trade-offs, and debug under pressure.
          </p>
        </div>

        {/* Asymmetric Split (5 cols vs 7 cols) */}
        <div className="mt-12 grid gap-6 lg:grid-cols-12">
          {/* Left: Passive Tutorials */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45 }}
            className="flex flex-col justify-between rounded-2xl border border-hairline bg-surface-subtle p-6 sm:p-8 lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  Passive Tutorials
                </span>
                <span className="rounded border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-muted">
                  Illusion of Competence
                </span>
              </div>

              <p className="mt-5 text-lg font-semibold text-ink/75">
                4h 20m watched. 12 tabs saved. Blank screen in interviews.
              </p>

              <ul className="mt-5 space-y-2.5 text-sm text-muted">
                <li>• Nodding along while someone else solves the bug</li>
                <li>• Multiple-choice recognition instead of real recall</li>
                <li>• Hoarding unfinished playlists in tutorial hell</li>
              </ul>
            </div>

            {/* Flat muted baseline bar */}
            <div className="mt-8 border-t border-hairline pt-5">
              <div className="flex items-center justify-between font-mono text-[11px] text-muted">
                <span>Active Recall Signal</span>
                <span>Flatline</span>
              </div>
              <div className="mt-4 flex h-16 items-center">
                <div className="h-0.75 w-full rounded-full bg-hairline" />
              </div>
            </div>
          </motion.div>

          {/* Right: Active Verbal Mastery */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45, delay: 0.1 }}
            className="flex flex-col justify-between rounded-2xl border border-hairline bg-surface p-6 sm:p-8 lg:col-span-7"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-ink">
                  <span className="h-2 w-2 rounded-full bg-accent" />
                  Active Verbal Mastery
                </span>
                <span className="rounded border border-accent/30 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-medium text-ink">
                  Socratic Loop
                </span>
              </div>

              <blockquote className="mt-5 rounded-xl border border-hairline bg-canvas p-4 font-mono text-sm leading-relaxed text-ink">
                <span className="text-accent">AI Mentor:</span> &ldquo;You said
                Redis makes rate limiting faster—what happens when two app
                servers read the same counter before either writes back?&rdquo;
              </blockquote>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                  ["Pause Tolerance", "Silent space while you think"],
                  ["Hint Ladder", "Nudge → Analogy → Reveal"],
                  ["Zero Code Reading", "Voice for logic, canvas for code"],
                ].map(([title, desc]) => (
                  <div
                    key={title}
                    className="rounded-xl border border-hairline bg-canvas/70 p-3.5"
                  >
                    <p className="text-xs font-semibold text-ink">{title}</p>
                    <p className="mt-1 text-xs text-muted">{desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Animated Waveform */}
            <div className="mt-8 border-t border-hairline pt-5">
              <div className="flex items-center justify-between font-mono text-[11px] text-muted">
                <span>Live Verbal Reasoning Signal</span>
                <span className="text-accent">Active</span>
              </div>
              <div
                aria-hidden="true"
                className="mt-4 flex h-16 items-end gap-1.5"
              >
                {WAVEFORM_BARS.map((height, idx) => (
                  <motion.span
                    key={idx}
                    className="w-full rounded-full bg-accent/85"
                    initial={{ height: `${Math.max(16, height * 0.4)}%` }}
                    animate={{
                      height: [
                        `${Math.max(14, height * 0.35)}%`,
                        `${height}%`,
                        `${Math.max(20, height * 0.52)}%`,
                      ],
                    }}
                    transition={{
                      duration: 1.4 + (idx % 5) * 0.22,
                      repeat: Infinity,
                      repeatType: "mirror",
                      ease: "easeInOut",
                      delay: (idx % 7) * 0.08,
                    }}
                  />
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}