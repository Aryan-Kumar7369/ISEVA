"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  FileCode2,
  Flame,
  GitCommitHorizontal,
  Loader2,
  Lock,
  Mic,
  Plus,
  RotateCcw,
  Send,
  Server,
  Sliders,
  Square,
  Terminal,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { BUILT_IN_INCIDENTS } from "@/lib/incidents";
import { readStorage, removeStorage, writeStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type {
  IncidentClueSource,
  IncidentDifficulty,
  IncidentMessage,
  IncidentReview,
  IncidentScenario,
  IncidentTurnResponse,
  SttApiResponse,
} from "@/types/iseva";

const MAX_RECORDING_SECONDS = 29;
const LOW_CONFIDENCE_THRESHOLD = 0.45;
const SELECTED_MIC_KEY = "iseva-selected-mic";
const CUSTOM_SCENARIOS_KEY = "iseva-custom-incidents";

const LANGUAGE_OPTIONS = [
  { code: "auto", label: "Auto-detect language" },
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

const STARTER_CHECKS = [
  "Check recent deploys",
  "Inspect metrics & load",
  "Pull error & slow logs",
];

const SOURCE_ICON: Record<IncidentClueSource, typeof Terminal> = {
  Logs: Terminal,
  Metrics: Activity,
  Deploy: GitCommitHorizontal,
  Database,
  Infra: Server,
  Config: Sliders,
};

interface StoredIncidentRun {
  messages: IncidentMessage[];
  revealedClueIds: string[];
  secondsLeft: number;
  timerStarted: boolean;
  rootCauseIdentified: boolean;
  review: IncidentReview | null;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function IncidentRoleplayPanel() {
  const [customScenarios, setCustomScenarios] = useState<IncidentScenario[]>(
    []
  );
  const [scenariosHydrated, setScenariosHydrated] = useState(false);

  const [activeScenario, setActiveScenario] = useState<IncidentScenario | null>(
    null
  );
  const [showGenerator, setShowGenerator] = useState(false);
  const [customTopic, setCustomTopic] = useState("");
  const [customDifficulty, setCustomDifficulty] =
    useState<IncidentDifficulty>("Senior");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatorError, setGeneratorError] = useState<string | null>(null);

  const [messages, setMessages] = useState<IncidentMessage[]>([]);
  const [revealedClueIds, setRevealedClueIds] = useState<string[]>([]);
  const [expandedClueId, setExpandedClueId] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [timerStarted, setTimerStarted] = useState(false);
  const [rootCauseIdentified, setRootCauseIdentified] = useState(false);
  const [review, setReview] = useState<IncidentReview | null>(null);
  const [hydratedRunKey, setHydratedRunKey] = useState<string | null>(null);

  const [typedInput, setTypedInput] = useState("");
  const [sttLanguage, setSttLanguage] = useState("auto");
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [muted, setMuted] = useState(false);

  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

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

  // Load saved custom scenarios and microphone preference
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const savedCustom = readStorage<IncidentScenario[]>(
        CUSTOM_SCENARIOS_KEY,
        []
      );
      setCustomScenarios(Array.isArray(savedCustom) ? savedCustom : []);
      const savedMic = readStorage<string>(SELECTED_MIC_KEY, "");
      if (savedMic) setSelectedDeviceId(savedMic);
      setScenariosHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!scenariosHydrated) return;
    writeStorage<IncidentScenario[]>(CUSTOM_SCENARIOS_KEY, customScenarios);
  }, [scenariosHydrated, customScenarios]);

  const runStorageKey = activeScenario
    ? `iseva-incident-run:${activeScenario.id}`
    : null;

  // Hydrate selected scenario run
  useEffect(() => {
    if (!activeScenario || !runStorageKey) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = readStorage<StoredIncidentRun | null>(runStorageKey, null);
      if (saved && Array.isArray(saved.messages) && saved.messages.length > 0) {
        setMessages(saved.messages);
        setRevealedClueIds(
          Array.isArray(saved.revealedClueIds) ? saved.revealedClueIds : []
        );
        setSecondsLeft(
          typeof saved.secondsLeft === "number"
            ? saved.secondsLeft
            : activeScenario.durationMinutes * 60
        );
        setTimerStarted(Boolean(saved.timerStarted));
        setRootCauseIdentified(Boolean(saved.rootCauseIdentified));
        setReview(saved.review ?? null);
      } else {
        setMessages([
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: activeScenario.openingLine,
            createdAt: new Date().toISOString(),
          },
        ]);
        setRevealedClueIds([]);
        setSecondsLeft(activeScenario.durationMinutes * 60);
        setTimerStarted(false);
        setRootCauseIdentified(false);
        setReview(null);
      }
      setExpandedClueId(null);
      setErrorMsg(null);
      setNoticeMsg(null);
      setHydratedRunKey(runStorageKey);
    });
    return () => {
      active = false;
    };
  }, [activeScenario, runStorageKey]);

  // Persist active scenario run
  useEffect(() => {
    if (!runStorageKey || hydratedRunKey !== runStorageKey) return;
    writeStorage<StoredIncidentRun>(runStorageKey, {
      messages,
      revealedClueIds,
      secondsLeft,
      timerStarted,
      rootCauseIdentified,
      review,
    });
  }, [
    runStorageKey,
    hydratedRunKey,
    messages,
    revealedClueIds,
    secondsLeft,
    timerStarted,
    rootCauseIdentified,
    review,
  ]);

  // 5-minute countdown once investigation starts
  useEffect(() => {
    if (!activeScenario || !timerStarted || review || secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeScenario, timerStarted, review, secondsLeft]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isThinking, review]);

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

  const handleGenerateScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customTopic.trim();
    if (cleaned.length < 3 || isGenerating) return;

    setGeneratorError(null);
    setIsGenerating(true);

    try {
      const res = await fetch("/api/incident/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: cleaned, difficulty: customDifficulty }),
      });
      const data = (await res.json()) as {
        scenario?: IncidentScenario;
        error?: string;
      };
      if (!res.ok || !data.scenario) {
        setGeneratorError(
          data.error || "Couldn't generate that scenario. Please try again."
        );
        return;
      }
      setCustomScenarios((prev) => [data.scenario!, ...prev]);
      setCustomTopic("");
      setShowGenerator(false);
      setActiveScenario(data.scenario);
    } catch {
      setGeneratorError("Network error while creating the scenario.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteCustom = (id: string) => {
    removeStorage(`iseva-incident-run:${id}`);
    setCustomScenarios((prev) => prev.filter((s) => s.id !== id));
  };

  const sendInvestigationTurn = useCallback(
    async (rawText: string, languageCode?: string | null) => {
      if (!activeScenario || review) return;
      const cleaned = rawText.trim();
      if (!cleaned) return;

      setErrorMsg(null);
      setNoticeMsg(null);
      setTypedInput("");
      if (!timerStarted) setTimerStarted(true);

      const userMessage: IncidentMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: cleaned,
        languageCode: languageCode ?? null,
        createdAt: new Date().toISOString(),
      };

      const nextHistory = [...messages, userMessage];
      setMessages(nextHistory);
      setIsThinking(true);

      try {
        const res = await fetch("/api/incident", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "turn",
            scenario: activeScenario,
            revealedClueIds,
            messages: nextHistory.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });

        const data = (await res.json()) as IncidentTurnResponse & {
          error?: string;
        };

        if (!res.ok || !data.reply) {
          setErrorMsg(
            data.error || "Couldn't process that check. Try again in a moment."
          );
          return;
        }

        const newIds = Array.isArray(data.revealedClueIds)
          ? data.revealedClueIds
          : [];

        if (newIds.length > 0) {
          setRevealedClueIds((prev) =>
            Array.from(new Set([...prev, ...newIds]))
          );
          setExpandedClueId(newIds[0]);
        }

        if (data.rootCauseIdentified) {
          setRootCauseIdentified(true);
        }

        const replyMessage: IncidentMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.reply,
          revealedClueIds: newIds,
          createdAt: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, replyMessage]);
        void speakText(data.reply, languageCode);
      } catch {
        setErrorMsg("Network error. Please try sending your question again.");
      } finally {
        setIsThinking(false);
      }
    },
    [activeScenario, review, timerStarted, messages, revealedClueIds, speakText]
  );

  const handleRequestReview = async () => {
    if (!activeScenario || isReviewing) return;
    stopAudio();
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsReviewing(true);

    try {
      const res = await fetch("/api/incident", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review",
          scenario: activeScenario,
          revealedClueIds,
          messages: messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = (await res.json()) as IncidentReview & { error?: string };
      if (!res.ok || !data.outcome) {
        setErrorMsg(data.error || "Couldn't generate the review right now.");
        return;
      }
      setReview(data);
      // Reveal all remaining clues on the evidence board for post-incident learning
      setRevealedClueIds(activeScenario.clues.map((c) => c.id));
    } catch {
      setErrorMsg("Network error while creating the post-incident review.");
    } finally {
      setIsReviewing(false);
    }
  };

  const handleRestartScenario = () => {
    if (!activeScenario || !runStorageKey) return;
    stopAudio();
    cancelRecording();
    removeStorage(runStorageKey);
    setMessages([
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content: activeScenario.openingLine,
        createdAt: new Date().toISOString(),
      },
    ]);
    setRevealedClueIds([]);
    setExpandedClueId(null);
    setSecondsLeft(activeScenario.durationMinutes * 60);
    setTimerStarted(false);
    setRootCauseIdentified(false);
    setReview(null);
    setErrorMsg(null);
    setNoticeMsg(null);
  };

  const handleMicToggle = async () => {
    if (isTranscribing || isThinking || isReviewing || review) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    stopAudio();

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
            data.error || "Couldn't transcribe that audio. Try typing instead."
          );
          return;
        }

        const prob =
          typeof data.languageProbability === "number"
            ? data.languageProbability
            : null;
        if (prob !== null && prob < LOW_CONFIDENCE_THRESHOLD) {
          setTypedInput(data.transcript);
          setNoticeMsg(
            "Audio was a bit unclear—review or edit your message below, then send."
          );
          return;
        }

        await sendInvestigationTurn(data.transcript, data.languageCode ?? null);
      } catch {
        setErrorMsg("Couldn't reach voice transcription. Try typing below.");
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

  const allScenarios = [...customScenarios, ...BUILT_IN_INCIDENTS];

  // ---- VIEW 1: Scenario Picker ----
  if (!activeScenario) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
              <Flame className="h-3.5 w-3.5" />
              On-Call Simulator
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Incident Lab
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
              Practice 5-minute production outages out loud. Ask the right
              questions to unlock logs and metrics, diagnose the root cause, and
              get a sharp post-incident debrief.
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
                New Custom Incident
              </>
            )}
          </button>
        </div>

        {/* Inline Custom Scenario Creator */}
        {showGenerator && (
          <form
            onSubmit={handleGenerateScenario}
            className="mt-6 rounded-3xl border border-accent/40 bg-surface p-6"
          >
            <h2 className="text-base font-semibold text-ink">
              Create a scenario for your own stack
            </h2>
            <p className="mt-1 text-xs text-muted">
              Enter any failure mode or technology—like &ldquo;Kafka consumer
              lag&rdquo;, &ldquo;Node.js memory leak&rdquo;, or &ldquo;GraphQL
              timeout during peak traffic&rdquo;.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-12">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="e.g., Kafka consumer lag after a schema change"
                className="h-11 rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none sm:col-span-7"
              />
              <select
                aria-label="Difficulty level"
                value={customDifficulty}
                onChange={(e) =>
                  setCustomDifficulty(e.target.value as IncidentDifficulty)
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
                  "Generate Scenario"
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

        {/* Scenario Cards Grid */}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {allScenarios.map((scenario) => (
            <article
              key={scenario.id}
              className="group flex flex-col justify-between rounded-3xl border border-hairline bg-surface p-6 transition hover:border-accent/55"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                    <span
                      className={cn(
                        "rounded-md border px-2 py-0.5 font-semibold",
                        scenario.severity === "SEV-1"
                          ? "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#DC2626] dark:text-[#F87171]"
                          : "border-accent/40 bg-accent-soft text-ink"
                      )}
                    >
                      {scenario.severity}
                    </span>
                    <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-muted">
                      {scenario.difficulty}
                    </span>
                    <span className="text-muted">{scenario.alertTime}</span>
                  </div>

                  {scenario.isCustom && (
                    <button
                      type="button"
                      aria-label={`Delete ${scenario.title}`}
                      onClick={() => handleDeleteCustom(scenario.id)}
                      className="rounded-md p-1 text-muted transition hover:bg-surface-subtle hover:text-[#DC2626] dark:hover:text-[#F87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <h2 className="mt-3 text-lg font-semibold tracking-tight text-ink">
                  {scenario.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  {scenario.summary}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {scenario.initialSymptoms.map((sym, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg border border-hairline bg-canvas px-2 py-1 font-mono text-[10px] text-ink/85"
                    >
                      {sym}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-hairline pt-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
                  <Clock className="h-3.5 w-3.5" />
                  {scenario.durationMinutes} min · {scenario.clues.length} clues
                </span>

                <button
                  type="button"
                  onClick={() => setActiveScenario(scenario)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink transition hover:bg-accent-strong"
                >
                  Start Investigation
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  }

  // ---- VIEW 2: Active Incident Console ----
  const revealedSet = new Set(revealedClueIds);
  const userTurnCount = messages.filter((m) => m.role === "user").length;
  const isBusy = isTranscribing || isThinking || isReviewing;
  const lowTime = timerStarted && secondsLeft > 0 && secondsLeft <= 60;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-7 sm:px-8 lg:grid-cols-12">
      {/* Left: Incident Brief, Timer, Evidence Board & Voice Controls */}
      <section className="flex flex-col gap-4 lg:col-span-5">
        <div className="rounded-3xl border border-hairline bg-surface p-5 sm:p-6">
          {/* Top Navigation Row */}
          <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
            <button
              type="button"
              onClick={() => {
                stopAudio();
                cancelRecording();
                setActiveScenario(null);
              }}
              className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted transition hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Scenarios
            </button>

            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase",
                  activeScenario.severity === "SEV-1"
                    ? "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#DC2626] dark:text-[#F87171]"
                    : "border-accent/40 bg-accent-soft text-ink"
                )}
              >
                {activeScenario.severity}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                  lowTime
                    ? "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#DC2626] dark:text-[#F87171]"
                    : "border-hairline bg-canvas text-ink"
                )}
              >
                <Clock className="h-3 w-3" />
                {formatTimer(secondsLeft)}
              </span>
            </div>
          </div>

          <div className="mt-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              {activeScenario.alertTime} · {activeScenario.role}
            </p>
            <h1 className="mt-1 text-lg font-bold tracking-tight text-ink">
              {activeScenario.title}
            </h1>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {activeScenario.initialSymptoms.map((sym, idx) => (
                <span
                  key={idx}
                  className="rounded-md border border-hairline bg-canvas px-2 py-0.5 font-mono text-[10px] text-ink/85"
                >
                  {sym}
                </span>
              ))}
            </div>
          </div>

          {/* Evidence Board */}
          <div className="mt-5 border-t border-hairline pt-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                Evidence Board
              </span>
              <span className="font-mono text-[10px] text-ink tabular-nums">
                {revealedClueIds.length} / {activeScenario.clues.length} uncovered
              </span>
            </div>

            <div className="mt-2.5 space-y-2">
              {activeScenario.clues.map((clue) => {
                const isUnlocked = revealedSet.has(clue.id);
                const isExpanded = expandedClueId === clue.id;
                const Icon = SOURCE_ICON[clue.source] ?? FileCode2;

                return (
                  <div
                    key={clue.id}
                    className={cn(
                      "rounded-xl border transition",
                      isUnlocked
                        ? "border-accent/40 bg-canvas"
                        : "border-dashed border-hairline bg-surface-subtle/50"
                    )}
                  >
                    <button
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() =>
                        setExpandedClueId((prev) =>
                          prev === clue.id ? null : clue.id
                        )
                      }
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left disabled:cursor-default"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            isUnlocked ? "text-accent" : "text-muted"
                          )}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-ink">
                            {isUnlocked ? clue.label : `${clue.source} signal`}
                          </p>
                          {!isUnlocked && (
                            <p className="text-[10px] text-muted">
                              Ask about {clue.source.toLowerCase()} to unlock
                            </p>
                          )}
                        </div>
                      </div>

                      {isUnlocked ? (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Unlock className="h-3 w-3 text-[#10B981]" />
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-muted" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-muted" />
                          )}
                        </div>
                      ) : (
                        <Lock className="h-3 w-3 shrink-0 text-muted" />
                      )}
                    </button>

                    {isUnlocked && isExpanded && (
                      <div className="border-t border-hairline px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink/90">
                        {clue.detail}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Voice Controls */}
          <div className="mt-5 space-y-2.5 border-t border-hairline pt-4">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isBusy || Boolean(review)}
                onClick={handleMicToggle}
                className={cn(
                  "inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition disabled:opacity-45",
                  isRecording
                    ? "bg-ink text-canvas"
                    : "bg-accent text-accent-ink hover:bg-accent-strong"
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
                    <Mic className="h-4 w-4" />
                    Speak Your Check
                  </>
                )}
              </button>

              <button
                type="button"
                aria-label={muted ? "Unmute voice" : "Mute voice"}
                onClick={() => {
                  if (!muted) stopAudio();
                  setMuted((m) => !m);
                }}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface-subtle text-ink transition hover:border-accent"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-muted" />
                ) : (
                  <Volume2 className="h-4 w-4 text-accent" />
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

            <div className="grid gap-2 sm:grid-cols-2">
              <select
                aria-label="Speech language"
                value={sttLanguage}
                onChange={(e) => setSttLanguage(e.target.value)}
                className="h-9 w-full rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[11px] text-ink focus:border-accent focus:outline-none"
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
                  onChange={(e) => {
                    setSelectedDeviceId(e.target.value);
                    writeStorage(SELECTED_MIC_KEY, e.target.value);
                  }}
                  className="h-9 w-full rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[11px] text-ink focus:border-accent focus:outline-none"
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

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={isReviewing || userTurnCount === 0 || Boolean(review)}
                onClick={() => void handleRequestReview()}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink text-xs font-semibold text-canvas transition hover:opacity-90 disabled:opacity-45"
              >
                {isReviewing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Preparing Debrief...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    End &amp; Review
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleRestartScenario}
                aria-label="Restart incident"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface-subtle text-muted transition hover:border-accent hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Right: Investigation Log & Post-Incident Review */}
      <section className="flex flex-col gap-4 lg:col-span-7">
        {/* Post-Incident Review Card */}
        {review && (
          <article className="rounded-3xl border border-accent/45 bg-surface p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider",
                    review.outcome === "resolved"
                      ? "border-[#10B981]/40 bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]"
                      : review.outcome === "partial"
                      ? "border-accent/40 bg-accent-soft text-ink"
                      : "border-hairline bg-surface-subtle text-ink"
                  )}
                >
                  {review.outcome === "resolved"
                    ? "Root Cause Diagnosed"
                    : review.outcome === "partial"
                    ? "Partially Diagnosed"
                    : "Needs Deeper Triage"}
                </span>
                <h2 className="mt-2.5 text-xl font-bold text-ink">
                  Post-Incident Debrief
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {review.summary}
                </p>
              </div>

              <div className="text-right font-mono">
                <p className="text-3xl font-bold text-ink tabular-nums">
                  {review.score}
                  <span className="text-sm font-normal text-muted">/100</span>
                </p>
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Process Score
                </p>
              </div>
            </div>

            {/* Process Breakdown */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ["Triage", review.processBreakdown.triage],
                  ["Hypothesis", review.processBreakdown.hypothesis],
                  ["Mitigation", review.processBreakdown.mitigation],
                  ["Verification", review.processBreakdown.verification],
                ] as const
              ).map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl border border-hairline bg-canvas p-3"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase text-muted">
                    <span>{label}</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {val.toFixed(1)}/3
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{ width: `${Math.round((val / 3) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-hairline bg-canvas p-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#059669] dark:text-[#34D399]">
                  What Went Well
                </p>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink">
                  {review.strengths.map((s, idx) => (
                    <li key={idx}>• {s}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-hairline bg-canvas p-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-accent">
                  Check Earlier Next Time
                </p>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink">
                  {review.missedChecks.map((m, idx) => (
                    <li key={idx}>• {m}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-hairline bg-surface-subtle p-4 text-xs leading-relaxed">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Actual Root Cause &amp; Resolution
              </p>
              <p className="mt-1.5 font-medium text-ink">
                {activeScenario.rootCause}
              </p>
              <p className="mt-1 text-muted">
                {activeScenario.resolutionSummary}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRestartScenario}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink hover:bg-accent-strong"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Replay Incident
              </button>
              <button
                type="button"
                onClick={() => setActiveScenario(null)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-surface-subtle px-4 text-xs font-medium text-ink hover:border-accent"
              >
                Pick Another Incident
              </button>
            </div>
          </article>
        )}

        {/* Live Transcript Panel */}
        <div className="flex min-h-115 flex-1 flex-col rounded-3xl border border-hairline bg-surface">
          <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Investigation Log
            </span>
            {rootCauseIdentified && !review && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/40 bg-[#10B981]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#059669] dark:text-[#34D399]">
                <CheckCircle2 className="h-3 w-3" />
                Root Cause Spotted
              </span>
            )}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const unlockedClues = (msg.revealedClueIds ?? [])
                .map((id) => activeScenario.clues.find((c) => c.id === id))
                .filter((c): c is NonNullable<typeof c> => Boolean(c));

              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex flex-col",
                    isUser ? "items-end" : "items-start"
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[88%] rounded-2xl border px-4 py-3 text-sm leading-relaxed",
                      isUser
                        ? "border-accent/35 bg-accent-soft text-ink"
                        : "border-hairline bg-canvas text-ink"
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-wider text-muted">
                      <span>{isUser ? "You" : "On-Call Lead"}</span>
                      {!isUser && !muted && (
                        <button
                          type="button"
                          onClick={() => void speakText(msg.content)}
                          disabled={isSpeaking}
                          className="inline-flex items-center gap-1 hover:text-ink disabled:opacity-50"
                        >
                          <Volume2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <p>{msg.content}</p>
                  </div>

                  {unlockedClues.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {unlockedClues.map((clue) => (
                        <button
                          key={clue.id}
                          type="button"
                          onClick={() => setExpandedClueId(clue.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent-soft/70 px-2 py-1 font-mono text-[10px] font-medium text-ink transition hover:border-accent"
                        >
                          <Unlock className="h-2.5 w-2.5 text-accent" />
                          Evidence unlocked: {clue.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {isThinking && (
              <div className="inline-flex items-center gap-2 rounded-2xl border border-hairline bg-canvas px-4 py-2.5 font-mono text-xs text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                Checking telemetry...
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Alerts + Input */}
          <div className="border-t border-hairline p-4">
            {rootCauseIdentified && !review && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-2 text-xs text-[#059669] dark:text-[#34D399]">
                <span>
                  Nice diagnosis. Outline how you&rsquo;d fix and verify it—or
                  wrap up for your debrief.
                </span>
                <button
                  type="button"
                  onClick={() => void handleRequestReview()}
                  className="font-mono text-[10px] font-semibold uppercase underline"
                >
                  End &amp; Review →
                </button>
              </div>
            )}

            {timerStarted && secondsLeft === 0 && !review && (
              <p className="mb-2.5 rounded-lg border border-accent/35 bg-accent-soft px-3 py-1.5 text-xs text-ink">
                Time&rsquo;s up. Wrap up your hypothesis and click{" "}
                <strong>End &amp; Review</strong> when you&rsquo;re ready.
              </p>
            )}

            {(errorMsg || permissionError || noticeMsg) && (
              <div className="mb-2.5 space-y-1.5">
                {(errorMsg || permissionError) && (
                  <p className="flex items-start gap-1.5 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#DC2626] dark:text-[#F87171]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{errorMsg || permissionError}</span>
                  </p>
                )}
                {noticeMsg && (
                  <p className="rounded-lg border border-accent/30 bg-accent-soft px-3 py-2 text-xs text-ink">
                    {noticeMsg}
                  </p>
                )}
              </div>
            )}

            {userTurnCount === 0 && !review && (
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {STARTER_CHECKS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isBusy}
                    onClick={() => void sendInvestigationTurn(chip)}
                    className="rounded-lg border border-hairline bg-canvas px-2.5 py-1 font-mono text-[10px] text-muted transition hover:border-accent hover:text-ink disabled:opacity-45"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendInvestigationTurn(typedInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                disabled={isBusy || Boolean(review)}
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder={
                  review
                    ? "Session complete — replay to try a new approach."
                    : "Ask to check deploys, logs, metrics, or propose a fix..."
                }
                className="h-11 flex-1 rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isBusy || Boolean(review) || !typedInput.trim()}
                aria-label="Send message"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink transition hover:bg-accent-strong disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}