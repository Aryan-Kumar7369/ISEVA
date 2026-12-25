import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { VoiceLoopConsole } from "@/components/workspace/VoiceLoopConsole";

export default function WorkspacePage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-muted transition hover:border-ink/30 hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </Link>
            <span className="h-4 w-px bg-hairline" />
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-accent" />
              <span className="text-sm font-bold tracking-[0.06em]">ISEVA</span>
              <span className="hidden rounded border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted sm:inline-block">
                Day 1 · Voice Loop
              </span>
            </div>
          </div>

          <ThemeToggle />
        </div>
      </header>

      <main>
        <VoiceLoopConsole />
      </main>
    </div>
  );
}