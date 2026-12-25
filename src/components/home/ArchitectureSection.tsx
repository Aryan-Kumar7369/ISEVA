"use client";

import { useState } from "react";
import { Cpu, Layers, Mic, Volume2, AudioWaveform } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

const NODES = [
  {
    id: "mic",
    step: "01",
    label: "User Mic",
    sub: "Web Audio API",
    detail:
      "Browser-native MediaRecorder captures short push-to-talk turns with zero paid SDK overhead.",
    icon: Mic,
  },
  {
    id: "stt",
    step: "02",
    label: "Sarvam AI STT",
    sub: "Saaras",
    detail:
      "Transcribes natural spoken explanations including Indian-English phrasing and code-switching.",
    icon: AudioWaveform,
  },
  {
    id: "llm",
    step: "03",
    label: "Sarvam AI LLM",
    sub: "Socratic Engine",
    detail:
      "Enforces the Hint Ladder (Pause → Nudge → Analogy → Reveal), Teach-Back verdicts, and incident clue gating.",
    icon: Cpu,
  },
  {
    id: "tts",
    step: "04",
    label: "Sarvam AI TTS",
    sub: "Bulbul",
    detail:
      "Generates concise, natural spoken prompts for the tutor and skeptical Staff Engineer personas.",
    icon: Volume2,
  },
  {
    id: "ui",
    step: "05",
    label: "Voice Orb + Canvas",
    sub: "Companion UI",
    detail:
      "Drives the orb state machine and updates minimal SVG/Mermaid diagrams—never reading long code aloud.",
    icon: Layers,
  },
];

export function ArchitectureSection() {
  const [activeId, setActiveId] = useState<string>("llm");
  const activeNode = NODES.find((n) => n.id === activeId) ?? NODES[2];

  return (
    <section
      id="architecture"
      className="scroll-mt-16 border-b border-hairline bg-surface-subtle/40 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
              Architecture
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Zero-cost voice pipeline, Sarvam AI first.
            </h2>
          </div>
          <span className="rounded-lg border border-hairline bg-surface px-3 py-1.5 font-mono text-[11px] text-muted">
            Keys proxied via Next.js API routes
          </span>
        </div>

        {/* Interactive Node Flow */}
        <div className="mt-12 grid gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr] lg:items-center">
          {NODES.map((node, idx) => {
            const Icon = node.icon;
            const isActive = activeId === node.id;
            return (
              <div key={node.id} className="contents">
                <button
                  type="button"
                  onClick={() => setActiveId(node.id)}
                  className={cn(
                    "group flex flex-col rounded-2xl border p-4 text-left transition",
                    isActive
                      ? "border-accent bg-surface ring-1 ring-accent/35"
                      : "border-hairline bg-surface hover:border-ink/30"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-lg border transition",
                        isActive
                          ? "border-accent/40 bg-accent-soft text-accent"
                          : "border-hairline bg-surface-subtle text-muted group-hover:text-ink"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="font-mono text-[10px] text-muted">
                      {node.step}
                    </span>
                  </div>
                  <p className="mt-3 text-sm font-semibold text-ink">
                    {node.label}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted">
                    {node.sub}
                  </p>
                </button>

                {idx < NODES.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="hidden items-center justify-center lg:flex"
                  >
                    <div className="relative h-0.5 w-7 overflow-hidden rounded-full bg-hairline">
                      <motion.span
                        className="absolute inset-y-0 w-3 rounded-full bg-accent"
                        animate={{ x: [-12, 28] }}
                        transition={{
                          duration: 1.5,
                          repeat: Infinity,
                          ease: "easeInOut",
                          delay: idx * 0.25,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Selected Node Inspector */}
        <div className="mt-6 rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
              Stage {activeNode.step}
            </span>
            <h3 className="text-base font-semibold text-ink">
              {activeNode.label} ({activeNode.sub})
            </h3>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
            {activeNode.detail}
          </p>
        </div>
      </div>
    </section>
  );
}