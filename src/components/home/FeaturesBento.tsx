"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Terminal,
  Unlock,
} from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

const INCIDENT_CLUES = [
  {
    q: "Check deploy diff",
    log: "2026-12-25 02:01:14 UTC  deploy=v4.18.2  changed: checkout/db.ts (pool_size: 40 -> 5)",
  },
  {
    q: "Inspect DB latency",
    log: "2026-12-25 02:02:03 UTC  pg_stat_activity  waiting_for_conn=38  p99=4,120ms",
  },
  {
    q: "Verify mitigation",
    log: "2026-12-25 02:03:21 UTC  rollback complete  p99=124ms  error_rate=0.02%",
  },
];

export function FeaturesBento() {
  // 1. Single-Skill Lock preview
  const [skillLocked, setSkillLocked] = useState(true);

  // 2. Teach-Back Gate preview
  const [verdict, setVerdict] = useState<"pass" | "retry">("retry");

  // 3. Live Incident Roleplay preview
  const [clueStep, setClueStep] = useState(1);

  // 4. Daily Focus Slot interactive 25-min timer preview
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // 5. Predict-Before-Reveal preview
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <section
      id="features"
      className="scroll-mt-16 border-b border-hairline py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
            Features
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Six guardrails that force real understanding.
          </h2>
          <p className="mt-3 text-base text-muted">
            Try each interactive preview below—every module works standalone so
            you can ship fast and drill one concept at a time.
          </p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-12">
          {/* Card 1: Single-Skill Lock (7 cols) */}
          <motion.article
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="rounded-2xl border border-hairline bg-surface p-6 sm:p-7 lg:col-span-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  01 · Anti-Overload Gate
                </p>
                <h3 className="mt-1.5 text-xl font-semibold tracking-tight">
                  Single-Skill Lock
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSkillLocked((v) => !v)}
                aria-pressed={skillLocked}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition",
                  skillLocked
                    ? "border-accent/40 bg-accent-soft text-ink"
                    : "border-hairline bg-surface-subtle text-muted hover:text-ink"
                )}
              >
                {skillLocked ? (
                  <>
                    <Lock className="h-3.5 w-3.5 text-accent" />
                    Gate Active
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    Preview Unlocked
                  </>
                )}
              </button>
            </div>

            <p className="mt-2.5 max-w-lg text-sm text-muted">
              No starting a second topic until you pass the Mastery Gate or
              consciously pause your active skill.
            </p>

            <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-accent/45 bg-canvas p-3.5">
                <span className="font-mono text-[10px] uppercase text-accent">
                  Active Contract
                </span>
                <p className="mt-1 text-sm font-semibold">Rate Limiting</p>
                <p className="mt-1 font-mono text-[11px] text-muted">
                  Session 2 of 4
                </p>
              </div>
              {["SQL Indexing", "JWT vs Sessions"].map((topic) => (
                <div
                  key={topic}
                  className={cn(
                    "rounded-xl border border-hairline bg-surface-subtle p-3.5 transition",
                    skillLocked ? "opacity-60" : "opacity-100 border-ink/25"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase text-muted">
                      {skillLocked ? "Locked" : "Queued"}
                    </span>
                    {skillLocked && <Lock className="h-3 w-3 text-muted" />}
                  </div>
                  <p className="mt-1 text-sm font-medium">{topic}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted">
                    {skillLocked ? "Pass gate first" : "Ready to start"}
                  </p>
                </div>
              ))}
            </div>
          </motion.article>

          {/* Card 2: Teach-Back Gate (5 cols) */}
          <motion.article
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ delay: 0.06 }}
            className="rounded-2xl border border-hairline bg-surface p-6 sm:p-7 lg:col-span-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  02 · Feynman Check
                </p>
                <h3 className="mt-1.5 text-xl font-semibold tracking-tight">
                  Teach-Back Gate
                </h3>
              </div>
              <div className="flex rounded-lg border border-hairline bg-surface-subtle p-0.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setVerdict("retry")}
                  className={cn(
                    "rounded-md px-2 py-1 uppercase transition",
                    verdict === "retry"
                      ? "bg-surface text-ink border border-hairline"
                      : "text-muted"
                  )}
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setVerdict("pass")}
                  className={cn(
                    "rounded-md px-2 py-1 uppercase transition",
                    verdict === "pass"
                      ? "bg-surface text-ink border border-hairline"
                      : "text-muted"
                  )}
                >
                  Pass
                </button>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-hairline bg-canvas p-3.5 text-sm">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Prompt · Skeptical Staff Reviewer
              </p>
              <p className="mt-1.5 text-ink">
                &ldquo;Explain Token Bucket vs. Fixed Window like I&rsquo;m an
                intern—without saying &lsquo;it scales better.&rsquo;&rdquo;
              </p>
            </div>

            <div className="mt-3 rounded-xl border border-hairline bg-surface-subtle p-3.5">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="font-semibold text-ink">Verdict</span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 font-semibold uppercase",
                    verdict === "pass"
                      ? "bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]"
                      : "bg-[#EF4444]/15 text-[#DC2626] dark:text-[#F87171]"
                  )}
                >
                  {verdict === "pass" ? "PASS" : "RETRY"}
                </span>
              </div>
              <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-muted">
                {verdict === "pass" ? (
                  <>
                    <li>• Clearly nailed boundary-burst flaw in Fixed Window.</li>
                    <li>• Correctly placed atomic Lua increment in Redis.</li>
                  </>
                ) : (
                  <>
                    <li>• You said it &ldquo;handles spikes&rdquo;—explain burst capacity math.</li>
                    <li>• Missing how refill rate prevents steady-state overload.</li>
                  </>
                )}
              </ul>
            </div>
          </motion.article>

          {/* Card 3: Live Incident Roleplay (5 cols) */}
          <motion.article
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="rounded-2xl border border-hairline bg-surface p-6 sm:p-7 lg:col-span-5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  03 · Debugging Simulator
                </p>
                <h3 className="mt-1.5 text-xl font-semibold tracking-tight">
                  Live Incident Roleplay
                </h3>
              </div>
              <span className="rounded border border-hairline bg-surface-subtle px-2 py-0.5 font-mono text-[10px] font-medium text-accent">
                02:00 AM · SEV-1
              </span>
            </div>

            <p className="mt-2 text-sm text-muted">
              Checkout p99 jumped from <span className="font-mono text-ink">120ms</span> to{" "}
              <span className="font-mono text-ink">4s</span> after a deploy.
              Ask verbally to uncover clues.
            </p>

            <div className="mt-4 rounded-xl border border-[#232732] bg-[#0F1115] p-3.5 font-mono text-[11px] text-[#F4F4F5]">
              <div className="mb-2 flex items-center gap-1.5 text-[#A1A1AA]">
                <Terminal className="h-3 w-3 text-accent" />
                <span>incident-log-stream</span>
              </div>
              <div className="space-y-2">
                {INCIDENT_CLUES.slice(0, clueStep).map((item, idx) => (
                  <p key={idx} className="leading-relaxed text-[#E4E4E7]">
                    <span className="text-accent">$</span> {item.log}
                  </p>
                ))}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {clueStep < INCIDENT_CLUES.length ? (
                <button
                  type="button"
                  onClick={() => setClueStep((n) => n + 1)}
                  className="rounded-lg border border-hairline bg-surface-subtle px-3 py-1.5 font-mono text-[11px] font-medium text-ink transition hover:border-accent"
                >
                  Ask next check: &ldquo;{INCIDENT_CLUES[clueStep].q}&rdquo;
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setClueStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface-subtle px-3 py-1.5 font-mono text-[11px] font-medium text-muted transition hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  Replay incident
                </button>
              )}
            </div>
          </motion.article>

          {/* Card 4: Daily Focus Slot (7 cols) */}
          <motion.article
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ delay: 0.06 }}
            className="grid gap-6 rounded-2xl border border-hairline bg-surface p-6 sm:grid-cols-12 sm:p-7 lg:col-span-7"
          >
            <div className="flex flex-col justify-between sm:col-span-6">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  04 · Focus Lock
                </p>
                <h3 className="mt-1.5 text-xl font-semibold tracking-tight">
                  Daily Focus Slot
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">
                  Book one distraction-free 25-minute window each day. Export a
                  client-side <span className="font-mono text-ink">.ics</span>{" "}
                  invite—zero browsing menu, hard stop with a 1-sentence
                  takeaway.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted">
                <span className="rounded border border-hairline bg-surface-subtle px-2 py-1">
                  Slot: 20:00 IST
                </span>
                <span className="rounded border border-hairline bg-surface-subtle px-2 py-1">
                  .ics export ready
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-hairline bg-canvas p-5 sm:col-span-6">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
                Active Focus Lock
              </span>
              <p className="mt-2 font-mono text-4xl font-semibold tracking-tight text-ink tabular-nums">
                {mins}:{secs}
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong"
                >
                  {timerRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Start Timer
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setSecondsLeft(25 * 60);
                  }}
                  aria-label="Reset timer"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-surface text-muted transition hover:text-ink"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </motion.article>

          {/* Card 5: Predict-Before-Reveal (12 cols full-width strip) */}
          <motion.article
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="rounded-2xl border border-hairline bg-surface p-6 sm:p-7 lg:col-span-12"
          >
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  05 · Interactive Visual Card
                </p>
                <h3 className="mt-1.5 text-xl font-semibold tracking-tight">
                  Predict-Before-Reveal
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Diagrams pause right before the interesting edge case. ISEVA
                  asks you what breaks next out loud before revealing the step.
                </p>

                <button
                  type="button"
                  onClick={() => setRevealed((r) => !r)}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg border border-hairline bg-surface-subtle px-4 py-2 text-xs font-semibold text-ink transition hover:border-accent"
                >
                  {revealed ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5 text-accent" />
                      Reset Prediction
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5 text-accent" />
                      Reveal What Happens Next
                    </>
                  )}
                </button>
              </div>

              <div className="rounded-xl border border-hairline bg-canvas p-5 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span className="rounded border border-hairline bg-surface px-2.5 py-1.5 text-ink">
                    API Gateway
                  </span>
                  <span className="text-muted">→</span>
                  <span className="rounded border border-hairline bg-surface px-2.5 py-1.5 text-ink">
                    Rate Limiter (2 nodes)
                  </span>
                  <span className="text-muted">→</span>
                  <span
                    className={cn(
                      "rounded border px-2.5 py-1.5 transition",
                      revealed
                        ? "border-accent bg-accent-soft text-ink font-semibold"
                        : "border-dashed border-hairline bg-surface-subtle text-muted"
                    )}
                  >
                    {revealed ? "Redis Atomic Lua" : "? What goes here"}
                  </span>
                </div>

                <div className="mt-4 border-t border-hairline pt-3.5 text-sm">
                  {revealed ? (
                    <p className="flex items-start gap-2 text-ink">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                      Without an atomic shared counter (e.g., Redis + Lua
                      script), two nodes reading stale local memory let clients
                      bypass the limit during traffic bursts.
                    </p>
                  ) : (
                    <p className="font-mono text-xs text-muted">
                      Voice prompt: &ldquo;10,000 requests hit Node A and Node B
                      at the same millisecond. Why does in-memory counting
                      fail?&rdquo;
                    </p>
                  )}
                </div>
              </div>
            </div>
          </motion.article>
        </div>
      </div>
    </section>
  );
}