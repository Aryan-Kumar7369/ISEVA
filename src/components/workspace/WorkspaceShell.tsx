"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, Flame, Lock, Mic, ShieldCheck, Target, Layers } from "lucide-react";
import { PredictRevealPanel } from "@/components/workspace/predict/PredictRevealPanel";
import { FocusSlotPanel } from "@/components/workspace/focus/FocusSlotPanel";
import { IncidentRoleplayPanel } from "@/components/workspace/incident/IncidentRoleplayPanel";
import { TeachBackPanel } from "@/components/workspace/teach-back/TeachBackPanel";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TopicScoperPanel } from "@/components/workspace/topic-scoper/TopicScoperPanel";
import { VoiceLoopConsole } from "@/components/workspace/VoiceLoopConsole";
import { readStorage, removeStorage, writeStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type { MicroContract } from "@/types/iseva";

const ACTIVE_CONTRACT_KEY = "iseva-active-contract";
const PAUSED_CONTRACTS_KEY = "iseva-paused-contracts";

type WorkspaceTab = "scope" | "tutor" | "teach-back" | "incident" | "focus" | "predict";

export function WorkspaceShell() {
  const [tab, setTab] = useState<WorkspaceTab>("scope");
  const [activeContract, setActiveContract] = useState<MicroContract | null>(
    null
  );
  const [pausedContracts, setPausedContracts] = useState<MicroContract[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const savedActive = readStorage<MicroContract | null>(
        ACTIVE_CONTRACT_KEY,
        null
      );
      const savedPaused = readStorage<MicroContract[]>(
        PAUSED_CONTRACTS_KEY,
        []
      );
      setActiveContract(savedActive);
      setPausedContracts(Array.isArray(savedPaused) ? savedPaused : []);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (activeContract) {
      writeStorage<MicroContract>(ACTIVE_CONTRACT_KEY, activeContract);
    } else {
      removeStorage(ACTIVE_CONTRACT_KEY);
    }
  }, [hydrated, activeContract]);

  useEffect(() => {
    if (!hydrated) return;
    writeStorage<MicroContract[]>(PAUSED_CONTRACTS_KEY, pausedContracts);
  }, [hydrated, pausedContracts]);

  const handleSetActiveContract = (contract: MicroContract) => {
    removeStorage(`iseva-tutor-session:${contract.id}`);
    setActiveContract(contract);
  };

  const handleToggleStep = (stepIndex: number) => {
    setActiveContract((prev) => {
      if (!prev) return prev;
      const existing = new Set(prev.completedSteps ?? []);
      if (existing.has(stepIndex)) existing.delete(stepIndex);
      else existing.add(stepIndex);
      return {
        ...prev,
        completedSteps: Array.from(existing).sort((a, b) => a - b),
      };
    });
  };

  const handlePauseActive = () => {
    if (!activeContract) return;
    const paused: MicroContract = {
      ...activeContract,
      locked: false,
      masteryStatus: "paused",
    };
    setPausedContracts((prev) => [
      paused,
      ...prev.filter((item) => item.id !== paused.id),
    ]);
    setActiveContract(null);
  };

  const handleAbandonActive = () => {
    if (activeContract) {
      removeStorage(`iseva-tutor-session:${activeContract.id}`);
      removeStorage(`iseva-teach-back:${activeContract.id}`);
    }
    setActiveContract(null);
  };

  const handleContractPassed = (contractId: string) => {
    setActiveContract((prev) => {
      if (!prev || prev.id !== contractId) return prev;
      return {
        ...prev,
        locked: false,
        masteryStatus: "passed",
      };
    });
  };

  const handleResumePaused = (contractId: string) => {
    if (activeContract) return;
    const target = pausedContracts.find((c) => c.id === contractId);
    if (!target) return;
    setPausedContracts((prev) => prev.filter((c) => c.id !== contractId));
    setActiveContract({
      ...target,
      locked: true,
      masteryStatus: "active",
    });
  };

  const handleDeletePaused = (contractId: string) => {
    removeStorage(`iseva-tutor-session:${contractId}`);
    removeStorage(`iseva-teach-back:${contractId}`);
    setPausedContracts((prev) => prev.filter((c) => c.id !== contractId));
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-muted transition hover:border-ink/30 hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </Link>
            <span className="hidden h-4 w-px bg-hairline sm:inline-block" />
            <div className="hidden items-center gap-2 sm:flex">
              <span className="h-2 w-2 rounded-full bg-accent" />
              <span className="text-sm font-bold tracking-[0.06em]">ISEVA</span>
            </div>
          </div>

          {/* Module Tabs */}
          <nav
            aria-label="Workspace modules"
            className="flex items-center gap-1 rounded-xl border border-hairline bg-surface-subtle p-1"
          >
            <button
              type="button"
              onClick={() => setTab("scope")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-medium uppercase tracking-wide transition",
                tab === "scope"
                  ? "border border-hairline bg-surface text-ink"
                  : "text-muted hover:text-ink"
              )}
            >
              <Target className="h-3.5 w-3.5" />
              Topic Scoper
            </button>
            <button
              type="button"
              onClick={() => setTab("tutor")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-medium uppercase tracking-wide transition",
                tab === "tutor"
                  ? "border border-hairline bg-surface text-ink"
                  : "text-muted hover:text-ink"
              )}
            >
              <Mic className="h-3.5 w-3.5" />
              Voice Tutor
            </button>

            <button
              type="button"
              onClick={() => setTab("teach-back")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-medium uppercase tracking-wide transition",
                tab === "teach-back"
                  ? "border border-hairline bg-surface text-ink"
                  : "text-muted hover:text-ink"
              )}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Teach-Back
            </button>

            <button
              type="button"
              onClick={() => setTab("incident")}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-medium uppercase tracking-wide whitespace-nowrap transition",
                tab === "incident"
                  ? "border border-hairline bg-surface text-ink"
                  : "text-muted hover:text-ink"
              )}
            >
              <Flame className="h-3.5 w-3.5" />
              Incident Lab
            </button>

            <button
              type="button"
              onClick={() => setTab("focus")}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-medium uppercase tracking-wide whitespace-nowrap transition",
                tab === "focus"
                  ? "border border-hairline bg-surface text-ink"
                  : "text-muted hover:text-ink"
              )}
            >
              <Clock className="h-3.5 w-3.5" />
              Focus Slot
            </button>

            <button
              type="button"
              onClick={() => setTab("predict")}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-medium uppercase tracking-wide whitespace-nowrap transition",
                tab === "predict"
                  ? "border border-hairline bg-surface text-ink"
                  : "text-muted hover:text-ink"
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              Predict Lab
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            {activeContract && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-accent/35 bg-accent-soft px-2.5 py-1 font-mono text-[10px] font-medium text-ink md:inline-flex">
                <Lock className="h-3 w-3 text-accent" />
                {activeContract.skillTitle}
              </span>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main>
        <main>
          {tab === "scope" ? (
            <TopicScoperPanel
              activeContract={activeContract}
              pausedContracts={pausedContracts}
              onSetActiveContract={handleSetActiveContract}
              onToggleStep={handleToggleStep}
              onPauseActive={handlePauseActive}
              onAbandonActive={handleAbandonActive}
              onResumePaused={handleResumePaused}
              onDeletePaused={handleDeletePaused}
              onStartDrilling={() => setTab("tutor")}
            />
          ) : tab === "tutor" ? (
            <VoiceLoopConsole
              key={activeContract?.id ?? "standalone"}
              activeContract={activeContract}
              onOpenScoper={() => setTab("scope")}
              onOpenTeachBack={() => setTab("teach-back")}
              onToggleStep={handleToggleStep}
            />
          ) : tab === "teach-back" ? (
            <TeachBackPanel
              key={activeContract?.id ?? "standalone"}
              activeContract={activeContract}
              onContractPassed={handleContractPassed}
              onScopeNextTopic={() => setTab("scope")}
            />
          ) : tab === "focus" ? (
            <FocusSlotPanel
              activeContract={activeContract}
              onOpenTutor={() => setTab("tutor")}
              onOpenIncident={() => setTab("incident")}
              onOpenTeachBack={() => setTab("teach-back")}
            />
          ) : (
            <PredictRevealPanel />
          )}
        </main>
      </main>
    </div>
  );

}