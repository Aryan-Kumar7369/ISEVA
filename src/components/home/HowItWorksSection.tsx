"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";

const STEPS = [
  {
    num: "01",
    title: "Scope One Skill",
    body: "Say what you want to learn out loud. ISEVA rejects bloated 12-module courses and locks in one concrete skill—like Rate Limiting in 4 sessions.",
    meta: "Micro-Contract JSON",
  },
  {
    num: "02",
    title: "Book Your Focus Slot",
    body: "Pick a dedicated 25-minute daily window and drop the generated .ics file into your calendar. When it opens, there is no browsing menu.",
    meta: "LocalStorage + .ics",
  },
  {
    num: "03",
    title: "Drill Out Loud",
    body: "Work through Predict-Before-Reveal diagrams and 2 AM incident scenarios while the Socratic Hint Ladder waits patiently before nudging.",
    meta: "Socratic Hint Ladder",
  },
  {
    num: "04",
    title: "Pass the Teach-Back Gate",
    body: "Roles flip: explain the concept to a skeptical Staff Engineer in your own words. Clear the verdict with two crisp feedback bullets to unlock the next skill.",
    meta: "Pass / Retry Verdict",
  },
];

export function HowItWorksSection() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start 75%", "end 70%"],
  });

  const lineScaleY = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <section
      id="how-it-works"
      className="scroll-mt-16 border-b border-hairline py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
            How It Works
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            From vague topic to verified mastery in four steps.
          </h2>
        </div>

        <div ref={containerRef} className="relative mt-12 pl-10 sm:pl-14">
          {/* Background vertical track */}
          <div
            aria-hidden="true"
            className="absolute bottom-2 left-3.5 top-2 w-0.5 rounded-full bg-hairline sm:left-4"
          />
          {/* Scroll-linked Signal Amber progress line */}
          <motion.div
            aria-hidden="true"
            style={{ scaleY: lineScaleY, transformOrigin: "top" }}
            className="absolute bottom-2 left-3.5 top-2 w-0.5 rounded-full bg-accent sm:left-4"
          />

          <ol className="space-y-8">
            {STEPS.map((step, i) => (
              <motion.li
                key={step.num}
                initial={{ opacity: 0, x: 14 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ duration: 0.4, delay: i * 0.04 }}
                className="relative rounded-2xl border border-hairline bg-surface p-6 sm:p-7"
              >
                {/* Node marker on scroll rail */}
                <span
                  aria-hidden="true"
                  className="absolute -left-8.25 top-7 flex h-4 w-4 items-center justify-center rounded-full border-2 border-accent bg-canvas sm:-left-11.75"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                </span>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-sm font-semibold text-accent">
                      {step.num}
                    </span>
                    <h3 className="text-lg font-semibold text-ink sm:text-xl">
                      {step.title}
                    </h3>
                  </div>
                  <span className="rounded border border-hairline bg-surface-subtle px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">
                    {step.meta}
                  </span>
                </div>

                <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted sm:text-[15px]">
                  {step.body}
                </p>
              </motion.li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}