"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Square, Volume2 } from "lucide-react";
import { motion } from "motion/react";
import { VoiceOrb } from "@/components/ui/VoiceOrb";
import type { OrbState } from "@/types/iseva";
import { cn } from "@/lib/utils";

const ORB_STATES: { id: OrbState; label: string }[] = [
  { id: "idle", label: "Idle" },
  { id: "listening", label: "Listening" },
  { id: "thinking", label: "Thinking" },
  { id: "speaking", label: "Speaking" },
];

const INTRO_SCRIPT =
  "Hi, I am ISEVA. Instead of reading you a lecture, I lock onto one software engineering skill, put you in realistic debugging scenarios, and ask you to teach it back out loud.";

export function HeroSection() {
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [isPlayingIntro, setIsPlayingIntro] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopIntro = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingIntro(false);
    setOrbState("idle");
  };

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const playSpeechFallback = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      // Pure visual preview fallback for browsers without speech synthesis
      setOrbState("speaking");
      setIsPlayingIntro(true);
      window.setTimeout(() => {
        setIsPlayingIntro(false);
        setOrbState("idle");
      }, 4500);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(INTRO_SCRIPT);
    utterance.rate = 0.98;
    utterance.pitch = 0.96;
    utterance.onstart = () => {
      setIsPlayingIntro(true);
      setOrbState("speaking");
    };
    utterance.onend = () => {
      setIsPlayingIntro(false);
      setOrbState("idle");
    };
    utterance.onerror = () => {
      setIsPlayingIntro(false);
      setOrbState("idle");
    };
    window.speechSynthesis.speak(utterance);
  };

  const handleIntroClick = () => {
    if (isPlayingIntro) {
      stopIntro();
      return;
    }

    // Try pre-recorded Sarvam Bulbul sample clip first if added to public/audio/
    const audio = new Audio("/audio/iseva-intro.mp3");
    audioRef.current = audio;
    audio.onplay = () => {
      setIsPlayingIntro(true);
      setOrbState("speaking");
    };
    audio.onended = () => {
      setIsPlayingIntro(false);
      setOrbState("idle");
    };
    audio.onerror = () => {
      audioRef.current = null;
      playSpeechFallback();
    };

    void audio.play().catch(() => {
      audioRef.current = null;
      playSpeechFallback();
    });
  };

  return (
    <section className="studio-grid-bg relative overflow-hidden border-b border-hairline">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:py-20">
        {/* Left Copy Column */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className="lg:col-span-7"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Explain less · Pull more
          </div>

          <h1 className="mt-6 text-4xl font-bold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl lg:text-[3.65rem]">
            Stop watching tutorials. Master one engineering skill out loud.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            ISEVA pairs Voice AI with focused drills, incident roleplay, and
            Teach-Back verification—zero overload.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Link
              href="/app"
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-accent px-6 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong"
            >
              Start Learning
              <ArrowRight className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={handleIntroClick}
              className="inline-flex h-12 items-center gap-2.5 rounded-xl border border-hairline bg-surface px-5 text-sm font-medium text-ink transition hover:border-accent"
            >
              {isPlayingIntro ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-accent text-accent" />
                  Stop intro
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 text-accent" />
                  Hear ISEVA introduce itself
                </>
              )}
            </button>
          </div>

          {/* Subtle session metadata row */}
          <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 border-t border-hairline pt-6">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Session
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-ink">
                25 min
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Topic Gate
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-ink">
                1 skill
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Hint Ladder
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-ink">
                4 stages
              </dd>
            </div>
          </dl>
        </motion.div>

        {/* Right Interactive 3D-feel Voice Orb Column */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.65, delay: 0.1, ease: "easeOut" }}
          className="flex flex-col items-center justify-center lg:col-span-5"
        >
          <div className="relative flex w-full max-w-[380px] flex-col items-center rounded-3xl border border-hairline bg-surface p-6 sm:p-8">
            <div className="flex w-full items-center justify-between border-b border-hairline pb-3">
              <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Mentor Presence
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase text-ink">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    orbState === "idle" ? "bg-muted" : "bg-accent animate-pulse-dot"
                  )}
                />
                {orbState}
              </span>
            </div>

            <div className="my-2 flex items-center justify-center">
              <VoiceOrb state={orbState} size={268} />
            </div>

            {/* Tactile State Machine Switcher */}
            <div
              role="group"
              aria-label="Preview voice orb state"
              className="grid w-full grid-cols-4 gap-1 rounded-xl border border-hairline bg-surface-subtle p-1"
            >
              {ORB_STATES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (isPlayingIntro) stopIntro();
                    setOrbState(s.id);
                  }}
                  aria-pressed={orbState === s.id}
                  className={cn(
                    "rounded-lg py-1.5 font-mono text-[10px] font-medium uppercase tracking-wide transition",
                    orbState === s.id
                      ? "bg-surface text-ink border border-hairline"
                      : "text-muted hover:text-ink"
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}