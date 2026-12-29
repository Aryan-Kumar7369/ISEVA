"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Code2,
  Eye,
  GitBranch,
  Layers,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { PredictVisualDiagram } from "@/components/workspace/predict/PredictVisualDiagram";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { BUILT_IN_PREDICT_DECKS } from "@/lib/predictDecks";
import { readStorage, removeStorage, writeStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type {
  PredictDeck,
  PredictDeckProgress,
  PredictDifficulty,
  SttApiResponse,
} from "@/types/iseva";

const CUSTOM_DECKS_KEY = "iseva-custom-predict-decks";
const SELECTED_MIC_KEY = "iseva-selected-mic";
const MAX_RECORDING_SECONDS = 29;

const TTS_SUPPORTED_LANGUAGES = new Set([
  "en-IN",
  "hi-IN",
  "bn-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "od-IN",
  "pa-IN",
  "ta-IN",
  "te-IN",
]);

function progressKey(deckId: string): string {
  return `iseva-predict-progress:${deckId}`;
}

function emptyProgress(): PredictDeckProgress {
  return {
    currentStepIdx: 0,
    revealedStepIds: [],
    predictions: {},
    completedAt: null,
  };
}

export function PredictRevealPanel() {
  const [customDecks, setCustomDecks] = useState<PredictDeck[]>([]);
  const [progressMap, setProgressMap] = useState<
    Record<string, PredictDeckProgress>
  >({});
  const [hydrated, setHydrated] = useState(false);

  const [activeDeck, setActiveDeck] = useState<PredictDeck | null>(null);
  const [progress, setProgress] = useState<PredictDeckProgress>(emptyProgress);
  const [predictionDraft, setPredictionDraft] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [showSummary, setShowSummary] = useState(false);

  const [showGenerator, setShowGenerator] = useState(false);
  const [customTopic, setCustomTopic] = useState("");
  const [customDifficulty, setCustomDifficulty] =
    useState<PredictDifficulty>("Core");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatorError, setGeneratorError] = useState<string | null>(null);

  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [muted, setMuted] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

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

  // Hydrate saved custom decks, summary progress indicators, and mic preference
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const savedCustom = readStorage<PredictDeck[]>(CUSTOM_DECKS_KEY, []);
      const validCustom = Array.isArray(savedCustom) ? savedCustom : [];
      setCustomDecks(validCustom);

      const savedMic = readStorage<string>(SELECTED_MIC_KEY, "");
      if (savedMic) setSelectedDeviceId(savedMic);

      const all = [...validCustom, ...BUILT_IN_PREDICT_DECKS];
      const nextMap: Record<string, PredictDeckProgress> = {};
      for (const deck of all) {
        const p = readStorage<PredictDeckProgress | null>(
          progressKey(deck.id),
          null
        );
        if (p) nextMap[deck.id] = p;
      }
      setProgressMap(nextMap);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writeStorage<PredictDeck[]>(CUSTOM_DECKS_KEY, customDecks);
  }, [hydrated, customDecks]);

  // Persist active deck progress
  useEffect(() => {
    if (!hydrated || !activeDeck) return;
    writeStorage<PredictDeckProgress>(progressKey(activeDeck.id), progress);
    setProgressMap((prev) => ({ ...prev, [activeDeck.id]: progress }));
  }, [hydrated, activeDeck, progress]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      stopAudio();
      cancelRecording();
    };
  }, [stopAudio, cancelRecording]);

  const speakText = useCallback(
    async (text: string, lang?: string | null) => {
      if (muted || !text.trim()) return;
      stopAudio();
      setIsSpeaking(true);

      const ttsLang =
        lang && TTS_SUPPORTED_LANGUAGES.has(lang) ? lang : undefined;

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, languageCode: ttsLang }),
        });
        if (!res.ok) {
          setIsSpeaking(false);
          return;
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => stopAudio();
        audio.onerror = () => stopAudio();
        await audio.play();
      } catch {
        setIsSpeaking(false);
      }
    },
    [muted, stopAudio]
  );

  const openDeck = (deck: PredictDeck) => {
    stopAudio();
    cancelRecording();
    setErrorMsg(null);
    setShowHint(false);
    const saved = readStorage<PredictDeckProgress | null>(
      progressKey(deck.id),
      null
    );
    const nextProgress =
      saved && Array.isArray(saved.revealedStepIds) ? saved : emptyProgress();
    const safeIdx = Math.min(
      Math.max(0, nextProgress.currentStepIdx),
      Math.max(0, deck.steps.length - 1)
    );
    const currentStep = deck.steps[safeIdx];
    setProgress({ ...nextProgress, currentStepIdx: safeIdx });
    setPredictionDraft(
      currentStep ? nextProgress.predictions[currentStep.id] ?? "" : ""
    );
    setShowSummary(Boolean(nextProgress.completedAt));
    setActiveDeck(deck);
  };

  const handleGenerateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customTopic.trim();
    if (cleaned.length < 3 || isGenerating) return;

    setGeneratorError(null);
    setIsGenerating(true);

    try {
      const res = await fetch("/api/predict/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: cleaned, difficulty: customDifficulty }),
      });
      const data = (await res.json()) as {
        deck?: PredictDeck;
        error?: string;
      };
      if (!res.ok || !data.deck) {
        setGeneratorError(
          data.error || "Couldn't generate that walkthrough. Please try again."
        );
        return;
      }
      setCustomDecks((prev) => [data.deck!, ...prev]);
      setCustomTopic("");
      setShowGenerator(false);
      openDeck(data.deck);
    } catch {
      setGeneratorError("Network error while creating the walkthrough.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteCustom = (deckId: string) => {
    removeStorage(progressKey(deckId));
    setCustomDecks((prev) => prev.filter((d) => d.id !== deckId));
    setProgressMap((prev) => {
      const copy = { ...prev };
      delete copy[deckId];
      return copy;
    });
  };

  const handleRevealCurrent = () => {
    if (!activeDeck) return;
    const step = activeDeck.steps[progress.currentStepIdx];
    if (!step) return;

    stopAudio();
    const trimmed = predictionDraft.trim();
    setProgress((prev) => ({
      ...prev,
      revealedStepIds: prev.revealedStepIds.includes(step.id)
        ? prev.revealedStepIds
        : [...prev.revealedStepIds, step.id],
      predictions: trimmed
        ? { ...prev.predictions, [step.id]: trimmed }
        : prev.predictions,
    }));

    // Strictly speak only the concise conceptual answer & takeaway—never code blocks
    void speakText(`${step.revealAnswer} ${step.keyTakeaway}`, "en-IN");
  };

  const goToStep = (nextIdx: number) => {
    if (!activeDeck) return;
    const clamped = Math.max(0, Math.min(activeDeck.steps.length - 1, nextIdx));
    const step = activeDeck.steps[clamped];
    stopAudio();
    setErrorMsg(null);
    setShowHint(false);
    setShowSummary(false);
    setProgress((prev) => ({ ...prev, currentStepIdx: clamped }));
    setPredictionDraft(step ? progress.predictions[step.id] ?? "" : "");
  };

  const handleFinishDeck = () => {
    if (!activeDeck) return;
    stopAudio();
    setProgress((prev) => ({
      ...prev,
      completedAt: new Date().toISOString(),
    }));
    setShowSummary(true);
  };

  const handleRestartDeck = () => {
    if (!activeDeck) return;
    stopAudio();
    cancelRecording();
    removeStorage(progressKey(activeDeck.id));
    setProgress(emptyProgress());
    setPredictionDraft("");
    setShowHint(false);
    setShowSummary(false);
    setErrorMsg(null);
  };

  const handleMicToggle = async () => {
    if (isTranscribing || !activeDeck) return;
    setErrorMsg(null);
    stopAudio();

    if (isRecording) {
      const recorded = await stopRecording();
      if (!recorded) return;

      setIsTranscribing(true);
      const formData = new FormData();
      formData.append("audio", recorded.blob, recorded.filename);

      try {
        const res = await fetch("/api/stt", { method: "POST", body: formData });
        const data = (await res.json()) as SttApiResponse;
        if (!res.ok || !data.transcript) {
          setErrorMsg(
            data.error || "Couldn't transcribe that clip. Try typing instead."
          );
          return;
        }
        setPredictionDraft((prev) =>
          prev.trim() ? `${prev.trim()} ${data.transcript}` : data.transcript!
        );
      } catch {
        setErrorMsg("Couldn't reach voice transcription right now.");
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

  const allDecks = [...customDecks, ...BUILT_IN_PREDICT_DECKS];

  // ---- VIEW 1: Walkthrough Deck Picker ----
  if (!activeDeck) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
              <Layers className="h-3.5 w-3.5" />
              Interactive Walkthroughs
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Predict Lab
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
              Stop guessing passively. Commit to what happens next on each
              diagram or snippet—out loud or in writing—before revealing the
              outcome.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setGeneratorError(null);
              setShowGenerator((v) => !v);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong"
          >
            {showGenerator ? (
              <>
                <X className="h-3.5 w-3.5" />
                Close
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                New Walkthrough
              </>
            )}
          </button>
        </div>

        {/* Custom Walkthrough Builder */}
        {showGenerator && (
          <form
            onSubmit={handleGenerateDeck}
            className="mt-6 rounded-3xl border border-accent/40 bg-surface p-6"
          >
            <h2 className="text-base font-semibold text-ink">
              Build a walkthrough for any topic
            </h2>
            <p className="mt-1 text-xs text-muted">
              Enter a mechanism or edge case—like &ldquo;JWT refresh token
              rotation&rdquo;, &ldquo;React useEffect cleanup&rdquo;, or
              &ldquo;Consistent hashing rebalance&rdquo;.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-12">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="e.g., JWT refresh token rotation race condition"
                className="h-11 rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none sm:col-span-7"
              />
              <select
                aria-label="Difficulty level"
                value={customDifficulty}
                onChange={(e) =>
                  setCustomDifficulty(e.target.value as PredictDifficulty)
                }
                className="h-11 rounded-xl border border-hairline bg-canvas px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none sm:col-span-2"
              >
                <option value="Core">Core</option>
                <option value="Senior">Senior</option>
                <option value="Staff">Staff</option>
              </select>
              <button
                type="submit"
                disabled={isGenerating || customTopic.trim().length < 3}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-ink px-4 text-xs font-semibold text-canvas transition hover:opacity-90 disabled:opacity-45 sm:col-span-3"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Building...
                  </>
                ) : (
                  "Create Walkthrough"
                )}
              </button>
            </div>

            {generatorError && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-[#DC2626] dark:text-[#F87171]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {generatorError}
              </p>
            )}
          </form>
        )}

        {/* Walkthrough Cards */}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {allDecks.map((deck) => {
            const saved = progressMap[deck.id];
            const revealedCount = saved?.revealedStepIds.length ?? 0;
            const isComplete = Boolean(saved?.completedAt);

            return (
              <article
                key={deck.id}
                className="flex flex-col justify-between rounded-3xl border border-hairline bg-surface p-6 transition hover:border-accent/55"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                      <span className="inline-flex items-center gap-1 rounded-md border border-hairline bg-canvas px-2 py-0.5 text-ink">
                        {deck.visualMode === "diagram" ? (
                          <GitBranch className="h-3 w-3 text-accent" />
                        ) : (
                          <Code2 className="h-3 w-3 text-accent" />
                        )}
                        {deck.visualMode === "diagram" ? "Diagram" : "Code"}
                      </span>
                      <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-muted">
                        {deck.category}
                      </span>
                      <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-muted">
                        {deck.difficulty}
                      </span>
                    </div>

                    {deck.isCustom && (
                      <button
                        type="button"
                        aria-label={`Delete ${deck.title}`}
                        onClick={() => handleDeleteCustom(deck.id)}
                        className="rounded-md p-1 text-muted transition hover:bg-surface-subtle hover:text-[#DC2626] dark:hover:text-[#F87171]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <h2 className="mt-3 text-lg font-semibold tracking-tight text-ink">
                    {deck.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {deck.summary}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-hairline pt-4">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted tabular-nums">
                    {isComplete ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                        <span className="text-[#059669] dark:text-[#34D399]">
                          Completed
                        </span>
                      </>
                    ) : revealedCount > 0 ? (
                      `${revealedCount} / ${deck.steps.length} revealed`
                    ) : (
                      `${deck.steps.length} steps`
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => openDeck(deck)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong"
                  >
                    {isComplete
                      ? "Review"
                      : revealedCount > 0
                      ? "Continue"
                      : "Start Walkthrough"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  // ---- VIEW 2: Active Predict-Before-Reveal Session ----
  const currentStep = activeDeck.steps[progress.currentStepIdx];
  const isRevealed = currentStep
    ? progress.revealedStepIds.includes(currentStep.id)
    : false;
  const isLastStep = progress.currentStepIdx === activeDeck.steps.length - 1;
  const hasDiagram =
    activeDeck.visualMode === "diagram" &&
    Array.isArray(activeDeck.nodes) &&
    activeDeck.nodes.length > 0 &&
    Array.isArray(activeDeck.edges) &&
    activeDeck.edges.length > 0;

  const codeLines = currentStep?.codeSnippet
    ? currentStep.codeSnippet.split("\n")
    : [];
  const highlightSet = new Set(currentStep?.codeHighlightLines ?? []);

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <button
          type="button"
          onClick={() => {
            stopAudio();
            cancelRecording();
            setActiveDeck(null);
          }}
          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted transition hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Walkthroughs
        </button>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-hairline bg-surface px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">
            {activeDeck.category} · {activeDeck.difficulty}
          </span>
          <button
            type="button"
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            onClick={() => {
              if (!muted) stopAudio();
              setMuted((m) => !m);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface text-ink transition hover:border-accent"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-muted" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-accent" />
            )}
          </button>
          <button
            type="button"
            aria-label="Restart walkthrough"
            onClick={handleRestartDeck}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface text-muted transition hover:border-accent hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Title & Step Progress Dots */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            {activeDeck.title}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {showSummary
              ? "Walkthrough summary — keep these mental models handy."
              : `Step ${progress.currentStepIdx + 1} of ${activeDeck.steps.length}: ${currentStep?.title}`}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {activeDeck.steps.map((step, idx) => {
            const done = progress.revealedStepIds.includes(step.id);
            const active = !showSummary && idx === progress.currentStepIdx;
            return (
              <button
                key={step.id}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => goToStep(idx)}
                className={cn(
                  "h-8 w-8 rounded-lg border font-mono text-xs font-semibold transition tabular-nums",
                  active
                    ? "border-accent bg-accent text-accent-ink"
                    : done
                    ? "border-[#10B981]/40 bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]"
                    : "border-hairline bg-surface text-muted hover:text-ink"
                )}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Summary View */}
      {showSummary ? (
        <section className="mt-6 rounded-3xl border border-[#10B981]/40 bg-surface p-6 sm:p-8">
          <div className="flex items-center gap-2 text-[#059669] dark:text-[#34D399]">
            <CheckCircle2 className="h-5 w-5" />
            <span className="font-mono text-xs font-semibold uppercase tracking-wider">
              Walkthrough Complete
            </span>
          </div>
          <h2 className="mt-2 text-xl font-bold text-ink">
            Key Takeaways to Remember
          </h2>

          <div className="mt-5 space-y-3">
            {activeDeck.steps.map((step, idx) => (
              <div
                key={step.id}
                className="rounded-2xl border border-hairline bg-canvas p-4"
              >
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted">
                  <span className="font-semibold text-accent">0{idx + 1}</span>
                  <span>{step.title}</span>
                </div>
                <p className="mt-1.5 text-sm font-medium text-ink">
                  {step.keyTakeaway}
                </p>
                {progress.predictions[step.id] && (
                  <p className="mt-1.5 text-xs text-muted">
                    Your prediction: &ldquo;{progress.predictions[step.id]}&rdquo;
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleRestartDeck}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-ink hover:bg-accent-strong"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Practice Again
            </button>
            <button
              type="button"
              onClick={() => setActiveDeck(null)}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-hairline bg-surface-subtle px-5 text-xs font-medium text-ink hover:border-accent"
            >
              Browse Walkthroughs
            </button>
          </div>
        </section>
      ) : (
        currentStep && (
          <div className="mt-6 space-y-5">
            {/* Visual Canvas (Animated SVG Diagram + Optional Short Code Card) */}
            <section className="space-y-3 rounded-3xl border border-hairline bg-surface p-5 sm:p-6">
              {hasDiagram && (
                <PredictVisualDiagram
                  nodes={activeDeck.nodes!}
                  edges={activeDeck.edges!}
                  state={currentStep.diagramState}
                />
              )}

              {codeLines.length > 0 && (
                <div className="overflow-x-auto rounded-2xl border border-hairline bg-canvas">
                  <div className="flex items-center justify-between border-b border-hairline px-4 py-2 font-mono text-[10px] uppercase tracking-wider text-muted">
                    <span>{currentStep.codeLanguage || "snippet"}</span>
                    <span>
                      {isRevealed ? "Highlighted focus" : "Read carefully"}
                    </span>
                  </div>
                  <pre className="py-3 font-mono text-xs leading-6 text-ink">
                    {codeLines.map((line, i) => {
                      const lineNum = i + 1;
                      const isHot = isRevealed && highlightSet.has(lineNum);
                      return (
                        <div
                          key={lineNum}
                          className={cn(
                            "flex gap-4 px-4 transition-colors",
                            isHot && "bg-accent-soft/75"
                          )}
                        >
                          <span className="w-5 shrink-0 select-none text-right text-muted tabular-nums">
                            {lineNum}
                          </span>
                          <code className="whitespace-pre">{line || " "}</code>
                        </div>
                      );
                    })}
                  </pre>
                </div>
              )}
            </section>

            {/* Predict-Before-Reveal Gate */}
            <section className="rounded-3xl border border-hairline bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">
                  What happens next?
                </span>
                <button
                  type="button"
                  disabled={muted || isSpeaking}
                  onClick={() => void speakText(currentStep.prompt, "en-IN")}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[10px] uppercase tracking-wider text-ink transition hover:border-accent disabled:opacity-45"
                >
                  <Volume2 className="h-3 w-3 text-accent" />
                  {isSpeaking ? "Speaking..." : "Hear Question"}
                </button>
              </div>

              <p className="mt-2.5 text-base font-medium leading-relaxed text-ink">
                {currentStep.prompt}
              </p>

              {!isRevealed ? (
                <div className="mt-4 space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={predictionDraft}
                      onChange={(e) => setPredictionDraft(e.target.value)}
                      placeholder="Speak or type your prediction before revealing..."
                      className="h-11 flex-1 rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isTranscribing}
                      onClick={() => void handleMicToggle()}
                      className={cn(
                        "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition disabled:opacity-45",
                        isRecording
                          ? "bg-ink text-canvas"
                          : "border border-hairline bg-surface-subtle text-ink hover:border-accent"
                      )}
                    >
                      {isTranscribing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Listening...
                        </>
                      ) : isRecording ? (
                        <>
                          <Square className="h-3.5 w-3.5 fill-current" />
                          Stop (00:{String(recordingSeconds).padStart(2, "0")})
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4 text-accent" />
                          Speak Guess
                        </>
                      )}
                    </button>
                  </div>

                  {isRecording && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="h-full rounded-full bg-accent transition-all duration-75"
                        style={{ width: `${Math.round(micLevel * 100)}%` }}
                      />
                    </div>
                  )}

                  {(errorMsg || permissionError) && (
                    <p className="flex items-start gap-1.5 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#DC2626] dark:text-[#F87171]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{errorMsg || permissionError}</span>
                    </p>
                  )}

                  {devices.length > 0 && (
                    <div className="flex justify-end">
                      <select
                        aria-label="Microphone input"
                        value={selectedDeviceId}
                        onChange={(e) => {
                          setSelectedDeviceId(e.target.value);
                          writeStorage(SELECTED_MIC_KEY, e.target.value);
                        }}
                        className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[10px] text-muted focus:border-accent focus:outline-none"
                      >
                        <option value="">Default Microphone</option>
                        {devices.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {currentStep.hint && showHint && (
                    <p className="rounded-xl border border-accent/30 bg-accent-soft px-3.5 py-2 text-xs text-ink">
                      Hint: {currentStep.hint}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {currentStep.hint ? (
                      <button
                        type="button"
                        onClick={() => setShowHint((v) => !v)}
                        className="font-mono text-[11px] uppercase tracking-wider text-muted transition hover:text-ink"
                      >
                        {showHint ? "Hide hint" : "Need a hint?"}
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={handleRevealCurrent}
                      className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong"
                    >
                      <Eye className="h-4 w-4" />
                      Reveal What Happens Next
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {progress.predictions[currentStep.id] && (
                    <div className="rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-xs text-muted">
                      <span className="font-mono text-[10px] uppercase tracking-wider">
                        Your prediction:{" "}
                      </span>
                      <span className="text-ink">
                        &ldquo;{progress.predictions[currentStep.id]}&rdquo;
                      </span>
                    </div>
                  )}

                  <div className="rounded-2xl border border-[#10B981]/35 bg-[#10B981]/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#059669] dark:text-[#34D399]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Actual Outcome
                      </span>
                      <button
                        type="button"
                        disabled={muted || isSpeaking}
                        onClick={() =>
                          void speakText(
                            `${currentStep.revealAnswer} ${currentStep.revealDetail}`,
                            "en-IN"
                          )
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[#10B981]/35 bg-surface px-2 font-mono text-[10px] uppercase text-ink hover:border-accent disabled:opacity-45"
                      >
                        <Volume2 className="h-3 w-3" />
                        Listen
                      </button>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-ink">
                      {currentStep.revealAnswer}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink/85">
                      {currentStep.revealDetail}
                    </p>
                  </div>

                  <div className="rounded-xl border border-hairline bg-canvas px-4 py-3 text-xs">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-accent">
                      Takeaway:{" "}
                    </span>
                    <span className="font-medium text-ink">
                      {currentStep.keyTakeaway}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4">
                    <button
                      type="button"
                      disabled={progress.currentStepIdx === 0}
                      onClick={() => goToStep(progress.currentStepIdx - 1)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-hairline bg-surface-subtle px-4 text-xs font-medium text-ink transition hover:border-accent disabled:opacity-40"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>

                    {isLastStep ? (
                      <button
                        type="button"
                        onClick={handleFinishDeck}
                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-5 text-xs font-semibold text-canvas transition hover:opacity-90"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Finish Walkthrough
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => goToStep(progress.currentStepIdx + 1)}
                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong"
                      >
                        Next Step
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        )
      )}
    </div>
  );
}