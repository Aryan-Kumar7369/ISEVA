import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function FooterCTA() {
  return (
    <footer className="bg-canvas py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-8 rounded-3xl border border-hairline bg-surface p-8 sm:p-12 md:flex-row md:items-center">
          <div className="max-w-xl">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
              Ready when you are
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Lock one skill. Speak through it. Keep it.
            </h2>
            <p className="mt-2 text-sm text-muted">
              Built for focused 25-minute drills—no course marketplace, no XP
              fluff.
            </p>
          </div>
          <Link
            href="/app"
            className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-accent px-6 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong"
          >
            Start Learning
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-hairline pt-6 text-xs text-muted sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-accent" />
            <span className="font-semibold tracking-[0.06em] text-ink">
              ISEVA
            </span>
            <span>·</span>
            <span className="font-mono">Powered by Sarvam AI</span>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-medium">
            <a href="#core-idea" className="transition hover:text-ink">
              Core Idea
            </a>
            <a href="#features" className="transition hover:text-ink">
              Features
            </a>
            <a href="#architecture" className="transition hover:text-ink">
              Architecture
            </a>
            <a href="#how-it-works" className="transition hover:text-ink">
              How It Works
            </a>
            <Link href="/app" className="transition hover:text-ink">
              Launch App
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}