"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Loader2,
  Lock,
  Mic,
  PauseCircle,
  PlayCircle,
  Sparkles,
  Square,
  Target,
  Trash2,
} from "lucide-react";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import {
  getStepDetails,
  instantiatePresetContract,
  PRESET_SKILLS,
  SKILL_LEVEL_META,
  type PresetSkillTemplate,
} from "@/lib/presets";
import { cn } from "@/lib/utils";
import type {
  MicroContract,
  ScopeApiResponse,
  SkillLevel,
  SttApiResponse,
} from "@/types/iseva";

const MAX_RECORDING_SECONDS = 29;
const LOW_CONFIDENCE_THRESHOLD = 0.45;

const STARTING_LEVEL_OPTIONS: { id: SkillLevel; label: string }[] = [
  { id: "basics", label: "From Basics" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

const LANGUAGE_OPTIONS = [
  { code: "auto", label: "Auto-detect (All Indian languages)" },
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "kn-IN", label: "Kannada" },
  { code: "ml-IN", label: "Malayalam" },
  { code: "mr-IN", label: "Marathi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "pa-IN", label: "Punjabi" },
  { code: "od-IN", label: "Odia" },
];

const QUICK_PROMPTS = [
  "System Design",
  "SQL Indexing",
  "React Rendering",
  "Docker & Containers",
];

interface TopicScoperPanelProps {
  activeContract: MicroContract | null;
  pausedContracts: MicroContract[];
  onSetActiveContract: (contract: MicroContract) => void;
  onToggleStep: (stepIndex: number) => void;
  onPauseActive: () => void;
  onAbandonActive: () => void;
  onResumePaused: (contractId: string) => void;
  onDeletePaused: (contractId: string) => void;
  onStartDrilling: () => void;
}

export function TopicScoperPanel({
  activeContract,
  pausedContracts,
  onSetActiveContract,
  onToggleStep,
  onPauseActive,
  onAbandonActive,
  onResumePaused,
  onDeletePaused,
  onStartDrilling,
}: TopicScoperPanelProps) {
  const [topicInput, setTopicInput] = useState("");
  const [startingLevel, setStartingLevel] = useState<SkillLevel>("basics");
  const [sttLanguage, setSttLanguage] = useState("auto");
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isScoping, setIsScoping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  const {
    isRecording,
    recordingSeconds,
    micLevel,
    permissionError,
    devices,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder(selectedDeviceId || undefined);

  const isLocked = Boolean(
    activeContract &&
      activeContract.locked &&
      activeContract.masteryStatus === "active"
  );
  const isBusy = isTranscribing || isScoping;

  const submitScope = async (rawTopic: string) => {
    const cleaned = rawTopic.trim();
    if (cleaned.length < 2 || isLocked) return;

    setErrorMsg(null);
    setNoticeMsg(null);
    setIsScoping(true);

    try {
      const res = await fetch("/api/scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: cleaned, startingLevel }),
      });

      const data = (await res.json()) as ScopeApiResponse & { error?: string };
      if (!res.ok || !data.contract) {
        setErrorMsg(data.error || "Could not generate a progressive path.");
        return;
      }

      onSetActiveContract(data.contract);
      setTopicInput("");
      setConfirmAbandon(false);

      if (data.usedFallback || data.warning) {
        setNoticeMsg(
          data.warning ||
            "Loaded a progressive fallback path anchored to your topic."
        );
      }
    } catch {
      setErrorMsg("Network error while scoping topic. Try again or pick a preset.");
    } finally {
      setIsScoping(false);
    }
  };

  const handleMicToggle = async () => {
    if (isLocked || isBusy) return;
    setErrorMsg(null);
    setNoticeMsg(null);

    if (isRecording) {
      const recorded = await stopRecording();
      if (!recorded) return;

      setIsTranscribing(true);
      const formData = new FormData();
      formData.append("audio", recorded.blob, recorded.filename);
      if (sttLanguage !== "auto") {
        formData.append("language_code", sttLanguage);
      }

      try {
        const res = await fetch("/api/stt", { method: "POST", body: formData });
        const data = (await res.json()) as SttApiResponse;

        if (!res.ok || !data.transcript) {
          setErrorMsg(
            data.error || "Could not transcribe your topic. Try typing it instead."
          );
          return;
        }

        const prob =
          typeof data.languageProbability === "number"
            ? data.languageProbability
            : null;

        setTopicInput(data.transcript);

        if (prob !== null && prob < LOW_CONFIDENCE_THRESHOLD) {
          setNoticeMsg(
            `Low-confidence capture (${data.languageCode ?? "unknown"} · ${Math.round(
              prob * 100
            )}%). Review or edit the text below, then click Build Path.`
          );
          return;
        }

        await submitScope(data.transcript);
      } catch {
        setErrorMsg("Network error contacting /api/stt. Try typing your topic.");
      } finally {
        setIsTranscribing(false);
      }
      return;
    }

    await startRecording();
  };

  const micToggleRef = useRef<() => void>(() => {});
  useEffect(() => {
    micToggleRef.current = () => {
      void handleMicToggle();
    };
  });

  useEffect(() => {
    if (isRecording && recordingSeconds >= MAX_RECORDING_SECONDS) {
      micToggleRef.current();
    }
  }, [isRecording, recordingSeconds]);

  useEffect(() => {
    return () => {
      cancelRecording();
    };
  }, [cancelRecording]);

  const handlePresetPick = (preset: PresetSkillTemplate) => {
    if (isLocked || isBusy) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setConfirmAbandon(false);
    onSetActiveContract(
      instantiatePresetContract(preset, preset.skillTitle, startingLevel)
    );
  };

  const stepDetails = activeContract ? getStepDetails(activeContract) : [];
  const completedSet = new Set(activeContract?.completedSteps ?? []);
  const totalSteps = stepDetails.length;
  const completedCount = completedSet.size;
  const nextStepIndex = stepDetails.findIndex((_, idx) => !completedSet.has(idx));
  const nextStep = nextStepIndex >= 0 ? stepDetails[nextStepIndex] : null;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 sm:px-8 lg:grid-cols-12">
      {/* Left: Voice / Text Scoper Input */}
      <section className="flex flex-col gap-5 lg:col-span-5">
        <div className="rounded-3xl border border-hairline bg-surface p-6">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              <Target className="h-3.5 w-3.5 text-accent" />
              Feature 1 · Topic Path
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase",
                isLocked
                  ? "border-accent/40 bg-accent-soft text-ink"
                  : "border-hairline bg-surface-subtle text-muted"
              )}
            >
              {isLocked && <Lock className="h-2.5 w-2.5 text-accent" />}
              {isLocked ? "Skill Locked" : "Unlocked"}
            </span>
          </div>

          <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink">
            Stay on your topic. Basics first, then advanced.
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Say or type any engineering topic. ISEVA keeps that exact topic and
            builds a step-by-step ladder from fundamentals to production trade-offs.
          </p>

          {isLocked && (
            <div className="mt-4 rounded-xl border border-accent/40 bg-accent-soft p-3.5 text-xs leading-relaxed text-ink">
              <p className="flex items-center gap-1.5 font-semibold">
                <Lock className="h-3.5 w-3.5 text-accent" />
                Single-Skill Lock is active
              </p>
              <p className="mt-1 text-muted">
                You are focused on{" "}
                <strong className="text-ink">{activeContract?.skillTitle}</strong>.
                Finish drilling it, or pause it on the right before starting another
                topic.
              </p>
            </div>
          )}

          {/* Starting Level Switcher */}
          <div className="mt-5">
            <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Starting Level
            </span>
            <div
              role="group"
              aria-label="Choose starting level"
              className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-surface-subtle p-1"
            >
              {STARTING_LEVEL_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isLocked || isBusy}
                  onClick={() => setStartingLevel(opt.id)}
                  aria-pressed={startingLevel === opt.id}
                  className={cn(
                    "rounded-lg py-1.5 font-mono text-[10px] font-medium uppercase tracking-wide transition disabled:opacity-50",
                    startingLevel === opt.id
                      ? "border border-hairline bg-surface text-ink"
                      : "text-muted hover:text-ink"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Voice Input */}
          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              disabled={isLocked || isBusy}
              onClick={handleMicToggle}
              className={cn(
                "inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition disabled:opacity-45",
                isRecording
                  ? "bg-ink text-canvas"
                  : "bg-accent text-accent-ink hover:bg-accent-strong"
              )}
            >
              {isTranscribing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Transcribing Topic...
                </>
              ) : isScoping ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Building {startingLevel} → advanced path...
                </>
              ) : isRecording ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop &amp; Build Path (00:{String(recordingSeconds).padStart(2, "0")} /
                  00:{MAX_RECORDING_SECONDS})
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  Speak Your Topic
                </>
              )}
            </button>

            {isRecording && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-75"
                  style={{ width: `${Math.round(micLevel * 100)}%` }}
                />
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <select
                aria-label="Speech language"
                value={sttLanguage}
                disabled={isLocked}
                onChange={(e) => setSttLanguage(e.target.value)}
                className="h-9 w-full rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[11px] text-ink focus:border-accent focus:outline-none disabled:opacity-50"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {devices.length > 0 && (
                <select
                  aria-label="Microphone input"
                  value={selectedDeviceId}
                  disabled={isLocked}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[11px] text-ink focus:border-accent focus:outline-none disabled:opacity-50"
                >
                  <option value="">Default Microphone</option>
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Typed Topic Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitScope(topicInput);
            }}
            className="mt-4 space-y-2.5 border-t border-hairline pt-4"
          >
            <label
              htmlFor="topic-scoper-input"
              className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
            >
              Or Type Your Topic
            </label>
            <input
              id="topic-scoper-input"
              type="text"
              value={topicInput}
              disabled={isLocked || isBusy}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder='e.g., "System Design", "React Rendering", "Docker"'
              className="h-11 w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isLocked || isBusy || topicInput.trim().length < 2}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-surface-subtle text-xs font-semibold text-ink transition hover:border-accent disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Build Basics → Advanced Path
            </button>
          </form>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isLocked || isBusy}
                onClick={() => setTopicInput(chip)}
                className="rounded-lg border border-hairline bg-canvas px-2.5 py-1 font-mono text-[10px] text-muted transition hover:border-accent hover:text-ink disabled:opacity-45"
              >
                {chip}
              </button>
            ))}
          </div>

          {(errorMsg || permissionError || noticeMsg) && (
            <div className="mt-4 space-y-2">
              {(errorMsg || permissionError) && (
                <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#DC2626] dark:text-[#F87171]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg || permissionError}</span>
                </div>
              )}
              {noticeMsg && (
                <div className="rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-xs text-ink">
                  {noticeMsg}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Right: Progressive Active Path + Curated Presets + Paused Queue */}
      <section className="flex flex-col gap-5 lg:col-span-7">
        {activeContract ? (
          <article className="rounded-3xl border border-accent/45 bg-surface p-6 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1 rounded bg-accent-soft px-2 py-0.5 font-semibold text-ink">
                    <Lock className="h-2.5 w-2.5 text-accent" />
                    Active Path
                  </span>
                  <span className="rounded border border-hairline bg-canvas px-2 py-0.5 text-muted">
                    {activeContract.startingLevel ?? "basics"} → advanced
                  </span>
                  {activeContract.source && (
                    <span className="rounded border border-hairline bg-canvas px-2 py-0.5 text-muted">
                      {activeContract.source}
                    </span>
                  )}
                </div>
                <h2 className="mt-3 text-2xl font-bold tracking-tight text-ink">
                  {activeContract.skillTitle}
                </h2>
              </div>

              <span className="font-mono text-xs font-medium text-muted tabular-nums">
                {completedCount}/{totalSteps} steps
              </span>
            </div>

            <p className="mt-2 text-sm leading-relaxed text-ink/90">
              {activeContract.summary}
            </p>

            {activeContract.narrowingNote && (
              <p className="mt-3 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-muted">
                {activeContract.narrowingNote}
              </p>
            )}

            <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{
                  width: `${
                    totalSteps > 0
                      ? Math.round((completedCount / totalSteps) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>

            {/* Progressive Basics -> Advanced Steps */}
            <ol className="mt-5 space-y-2.5">
              {stepDetails.map((step, idx) => {
                const done = completedSet.has(idx);
                const isUpNext = idx === nextStepIndex;
                const levelMeta = SKILL_LEVEL_META[step.level];
                return (
                  <li key={`${activeContract.id}-step-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onToggleStep(idx)}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition",
                        done
                          ? "border-[#10B981]/35 bg-[#10B981]/5"
                          : isUpNext
                          ? "border-accent/45 bg-canvas"
                          : "border-hairline bg-canvas hover:border-ink/25"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-semibold transition",
                          done
                            ? "border-[#10B981] bg-[#10B981] text-white"
                            : isUpNext
                            ? "border-accent bg-accent-soft text-ink"
                            : "border-hairline bg-surface text-muted"
                        )}
                      >
                        {done ? <Check className="h-3 w-3" /> : idx + 1}
                      </span>
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider",
                              levelMeta.badgeClass
                            )}
                          >
                            {levelMeta.label}
                          </span>
                          {isUpNext && (
                            <span className="font-mono text-[9px] font-semibold uppercase tracking-wider text-accent">
                              Up next
                            </span>
                          )}
                        </div>
                        <p
                          className={cn(
                            "mt-1.5 text-sm leading-relaxed",
                            done ? "text-muted line-through" : "text-ink"
                          )}
                        >
                          {step.title}
                        </p>
                        {step.focus && !done && (
                          <p className="mt-1 text-xs leading-relaxed text-muted">
                            Tutor focus: {step.focus}
                          </p>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>

            {/* Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-5">
              <button
                type="button"
                onClick={onStartDrilling}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong"
              >
                {nextStep
                  ? `Drill Step ${nextStepIndex + 1} (${SKILL_LEVEL_META[nextStep.level].label})`
                  : "Review in Voice Tutor"}
                <ArrowRight className="h-4 w-4" />
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onPauseActive}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-surface-subtle px-3 font-mono text-[11px] font-medium text-ink transition hover:border-accent"
                >
                  <PauseCircle className="h-3.5 w-3.5 text-muted" />
                  Pause Skill
                </button>

                {confirmAbandon ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmAbandon(false);
                        onAbandonActive();
                      }}
                      className="h-9 rounded-lg bg-[#EF4444] px-3 font-mono text-[11px] font-medium text-white transition hover:opacity-90"
                    >
                      Confirm Drop
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAbandon(false)}
                      className="h-9 rounded-lg border border-hairline px-2.5 font-mono text-[11px] text-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmAbandon(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline px-3 font-mono text-[11px] text-muted transition hover:border-[#EF4444]/40 hover:text-[#DC2626] dark:hover:text-[#F87171]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Abandon
                  </button>
                )}
              </div>
            </div>
          </article>
        ) : (
          <div className="rounded-3xl border border-dashed border-hairline bg-surface/60 p-8 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              No active learning path
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              Speak or type a topic on the left to build a Basics → Advanced
              sequence anchored directly to that topic—or pick one of the 3
              curated paths below.
            </p>
          </div>
        )}

        {/* Curated 3 Preset Paths */}
        <div className="rounded-3xl border border-hairline bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                Curated Presets (Basics → Advanced)
              </p>
              <h3 className="mt-1 text-base font-semibold text-ink">
                Start fast with a verified learning ladder
              </h3>
            </div>
            <span className="font-mono text-[10px] uppercase text-muted">
              {PRESET_SKILLS.length} presets
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {PRESET_SKILLS.map((preset) => {
              const isCurrent =
                activeContract?.skillTitle.toLowerCase() ===
                preset.skillTitle.toLowerCase();
              return (
                <button
                  key={preset.key}
                  type="button"
                  disabled={isLocked || isBusy}
                  onClick={() => handlePresetPick(preset)}
                  className={cn(
                    "flex flex-col justify-between rounded-2xl border p-4 text-left transition disabled:cursor-not-allowed",
                    isCurrent
                      ? "border-accent/50 bg-accent-soft/40 opacity-100"
                      : "border-hairline bg-canvas hover:border-accent disabled:opacity-50"
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase text-muted">
                      <span>{preset.estimatedSessions} steps</span>
                      {isCurrent && (
                        <span className="font-semibold text-accent">Active</span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-semibold text-ink">
                      {preset.skillTitle}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {preset.summary}
                    </p>
                  </div>
                  <span className="mt-3 font-mono text-[10px] font-medium uppercase text-accent">
                    {isCurrent
                      ? "Currently locked"
                      : isLocked
                      ? "Pause active first"
                      : "Start path →"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paused Contracts Queue */}
        {pausedContracts.length > 0 && (
          <div className="rounded-2xl border border-hairline bg-surface p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Paused Topics ({pausedContracts.length})
            </p>
            <div className="mt-3 space-y-2">
              {pausedContracts.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {item.skillTitle}
                    </p>
                    <p className="font-mono text-[10px] text-muted">
                      {(item.completedSteps?.length ?? 0)}/{item.steps.length}{" "}
                      steps done · {item.startingLevel ?? "basics"} → advanced
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => onResumePaused(item.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 font-mono text-[10px] font-medium uppercase text-ink transition hover:border-accent disabled:opacity-45"
                    >
                      <PlayCircle className="h-3.5 w-3.5 text-accent" />
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePaused(item.id)}
                      aria-label={`Remove paused topic ${item.skillTitle}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline text-muted transition hover:border-[#EF4444]/40 hover:text-[#DC2626] dark:hover:text-[#F87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}