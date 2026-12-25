import Link from "next/link";
import { ArrowLeft, Mic } from "lucide-react";

export default function WorkspaceStubPage() {
  return (
    <main className="min-h-screen bg-canvas text-ink flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-lg rounded-2xl border border-hairline bg-surface p-8 text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Mic className="h-5 w-5" />
        </div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
          /app workspace
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          ISEVA Studio is ready to wire.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Next step: drop in Feature 1 (Voice Topic Scoper), Feature 2 (Socratic
          Voice Tutor), and the Sarvam AI API proxy routes.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-lg border border-hairline bg-surface-subtle px-4 py-2 text-sm font-medium text-ink transition hover:border-accent"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Homepage
        </Link>
      </div>
    </main>
  );
}