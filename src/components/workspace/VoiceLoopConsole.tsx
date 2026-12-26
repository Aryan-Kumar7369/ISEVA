"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  Lock,
  Check,
} from "lucide-react";
import { VoiceOrb } from "@/components/ui/VoiceOrb";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { getStepDetails, SKILL_LEVEL_META } from "@/lib/presets";
import { readStorage, removeStorage, writeStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type {
  HintLadderStage,
  OrbState,
  SttApiResponse,
  TtsApiResponse,
  TutorApiResponse,
  VoiceLoopPhase,
  VoiceServiceStatus,
  VoiceTurn,
  MicroContract,
} from "@/types/iseva";

const STORAGE_KEY = "iseva-day1-voice-session";
const MAX_RECORDING_SECONDS = 29;

const STT_LANGUAGE_OPTIONS = [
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

const LOW_CONFIDENCE_THRESHOLD = 0.45;

interface PersistedSession {
  topic: string;
  hintStage: HintLadderStage;
  failedAttempts: number;
  turns: VoiceTurn[];
}

interface VoiceLoopConsoleProps {
  activeContract?: MicroContract | null;
  onOpenScoper?: () => void;
  onToggleStep?: (stepIndex: number) => void;
}

interface StoredTutorSession {
  turns: VoiceTurn[];
  hintStage: HintLadderStage;
  failedAttempts: number;
}


const DEFAULT_SESSION: PersistedSession = {
  topic: "Rate Limiting",
  hintStage: "nudge",
  failedAttempts: 0,
  turns: [],
};

const PIPELINE_STEPS: { id: VoiceLoopPhase; label: string }[] = [
  { id: "recording", label: "Mic" },
  { id: "stt", label: "STT" },
  { id: "llm", label: "LLM" },
  { id: "tts", label: "TTS" },
  { id: "speaking", label: "Orb" },
];

const HINT_STAGES: { id: HintLadderStage; label: string }[] = [
  { id: "pause", label: "Pause" },
  { id: "nudge", label: "Nudge" },
  { id: "analogy", label: "Analogy" },
  { id: "direct", label: "Direct" },
];

function mapPhaseToOrb(phase: VoiceLoopPhase): OrbState {
  if (phase === "recording") return "listening";
  if (phase === "stt" || phase === "llm" || phase === "tts") return "thinking";
  if (phase === "speaking") return "speaking";
  return "idle";
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function formatTimer(seconds: number): string {
  const m = String(Math.floor(seconds / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function VoiceLoopConsole({
  activeContract = null,
  onOpenScoper,
  onToggleStep,
}: VoiceLoopConsoleProps) {
  const [phase, setPhase] = useState<VoiceLoopPhase>("idle");
  const [topic, setTopic] = useState(DEFAULT_SESSION.topic);
  const [hintStage, setHintStage] = useState<HintLadderStage>("nudge");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [typedInput, setTypedInput] = useState("");
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<VoiceServiceStatus | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [sttLanguage, setSttLanguage] = useState("auto");
  const [pendingLowConf, setPendingLowConf] = useState<{
    transcript: string;
    languageCode: string | null;
    languageProbability: number | null;
  } | null>(null);

  const storageKey = activeContract
    ? `iseva-tutor-session:${activeContract.id}`
    : "iseva-tutor-session:standalone";

  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = readStorage<StoredTutorSession | null>(storageKey, null);
      setTurns(Array.isArray(saved?.turns) ? saved.turns : []);
      setHintStage(saved?.hintStage ?? "nudge");
      setFailedAttempts(
        typeof saved?.failedAttempts === "number" ? saved.failedAttempts : 0
      );
      setHydratedKey(storageKey);
    });
    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    if (hydratedKey !== storageKey) return;
    writeStorage<StoredTutorSession>(storageKey, {
      turns,
      hintStage,
      failedAttempts,
    });
  }, [hydratedKey, storageKey, turns, hintStage, failedAttempts]);

  const [showContractSteps, setShowContractSteps] = useState(false);
  const effectiveTopic = activeContract?.skillTitle || topic;

  const contractSteps = activeContract ? getStepDetails(activeContract) : [];
  const completedStepSet = new Set(activeContract?.completedSteps ?? []);
  const currentStepIndex = contractSteps.findIndex(
    (_, idx) => !completedStepSet.has(idx)
  );
  const currentStep = currentStepIndex >= 0 ? contractSteps[currentStepIndex] : null;

  const openingQuestion = currentStep
    ? currentStep.focus ||
    `Let's start with ${SKILL_LEVEL_META[currentStep.level].label.toLowerCase()}: ${currentStep.title}`
    : `In your own words, what problem does ${effectiveTopic} solve?`;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const {
    isRecording,
    audioStream,
    recordingSeconds,
    micLevel,
    permissionError,
    devices,
    lastClipUrl,
    lastClipStats,
    clearLastClip,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder(selectedDeviceId || undefined);

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined") {
      const synth = (window as { speechSynthesis?: SpeechSynthesis })
        .speechSynthesis;
      synth?.cancel();
    }
    setPhase((p) => (p === "speaking" ? "idle" : p));
  }, []);

  // Load persisted session and server configuration status
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = readStorage<PersistedSession>(STORAGE_KEY, DEFAULT_SESSION);
      setTopic(saved.topic || DEFAULT_SESSION.topic);
      setHintStage(saved.hintStage || "nudge");
      setFailedAttempts(saved.failedAttempts || 0);
      setTurns(Array.isArray(saved.turns) ? saved.turns : []);
      setHydrated(true);
    });

    fetch("/api/voice-status")
      .then((res) => res.json())
      .then((data: VoiceServiceStatus) => {
        if (active) setStatus(data);
      })
      .catch(() => {
        // Non-fatal diagnostic check
      });

    return () => {
      active = false;
      stopPlayback();
    };
  }, [stopPlayback]);

  // Persist changes to LocalStorage
  useEffect(() => {
    if (!hydrated) return;
    writeStorage<PersistedSession>(STORAGE_KEY, {
      topic,
      hintStage,
      failedAttempts,
      turns,
    });
  }, [hydrated, topic, hintStage, failedAttempts, turns]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns]);

  const speakWithBrowserFallback = useCallback((text: string) => {
    if (typeof window === "undefined") {
      setPhase("idle");
      return;
    }
    const synth = (window as { speechSynthesis?: SpeechSynthesis })
      .speechSynthesis;
    if (!synth) {
      setPhase("idle");
      return;
    }

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.98;
    utterance.pitch = 0.96;
    utterance.onstart = () => setPhase("speaking");
    utterance.onend = () => setPhase("idle");
    utterance.onerror = () => setPhase("idle");
    synth.speak(utterance);
  }, []);

  const playAssistantReply = useCallback(
    async (text: string, detectedLang?: string | null) => {
      if (muted) {
        setPhase("idle");
        return;
      }

      const ttsLang =
        detectedLang && TTS_SUPPORTED_LANGUAGES.has(detectedLang)
          ? detectedLang
          : undefined;

      setPhase("tts");
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, languageCode: ttsLang }),
        });
        const data = (await res.json()) as TtsApiResponse;

        if (!res.ok || data.fallbackToBrowser || !data.audioBase64) {
          if (data.reason) setNoticeMsg(`Audio: ${data.reason} Using browser voice.`);
          speakWithBrowserFallback(text);
          return;
        }

        const blob = base64ToBlob(data.audioBase64, data.mimeType || "audio/wav");
        const url = URL.createObjectURL(blob);
        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onplay = () => setPhase("speaking");
        audio.onended = () => {
          stopPlayback();
          setPhase("idle");
        };
        audio.onerror = () => {
          stopPlayback();
          speakWithBrowserFallback(text);
        };
        await audio.play();
      } catch {
        speakWithBrowserFallback(text);
      }
    },
    [muted, speakWithBrowserFallback, stopPlayback]
  );

  const sendTurnToTutor = useCallback(
    async (
      userText: string,
      requestNextHint = false,
      meta?: {
        languageCode?: string | null;
        languageProbability?: number | null;
      }
    ) => {
      const cleaned = userText.trim();
      if (!cleaned) return;

      setErrorMsg(null);
      setNoticeMsg(null);
      setPendingLowConf(null);

      const userTurn: VoiceTurn = {
        id: crypto.randomUUID(),
        role: "user",
        content: cleaned,
        languageCode: meta?.languageCode ?? null,
        languageProbability: meta?.languageProbability ?? null,
        createdAt: new Date().toISOString(),
      };

      const nextHistory = [...turns, userTurn];
      setTurns(nextHistory);
      setPhase("llm");

      try {
        const res = await fetch("/api/tutor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: effectiveTopic,
            currentStep,
            hintStage,
            failedAttempts,
            requestNextHint,
            messages: nextHistory.map((t) => ({
              role: t.role,
              content: t.content,
            })),
          }),
        });

        const data = (await res.json()) as TutorApiResponse & { error?: string };
        if (!res.ok) {
          setErrorMsg(data.error || "Tutor request failed.");
          setPhase("idle");
          return;
        }

        const assistantTurn: VoiceTurn = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.reply,
          hintStage: data.hintStage,
          provider: data.provider,
          flagForRetry: data.flagForRetry,
          createdAt: new Date().toISOString(),
        };

        setTurns((prev) => [...prev, assistantTurn]);
        setHintStage(data.hintStage);
        setFailedAttempts(data.failedAttempts);
        if (data.warning) setNoticeMsg(data.warning);

        await playAssistantReply(data.reply, meta?.languageCode);
      } catch {
        setErrorMsg("Network error while contacting /api/tutor.");
        setPhase("idle");
      }
    },
    [turns, effectiveTopic, currentStep, hintStage, failedAttempts, playAssistantReply]
  );

  const handleMicToggle = async () => {
    setErrorMsg(null);

    if (phase === "speaking") {
      stopPlayback();
      return;
    }

    if (isRecording) {
      const recorded = await stopRecording();
      if (!recorded) {
        setPhase("idle");
        return;
      }

      setPhase("stt");
      const formData = new FormData();
      formData.append("audio", recorded.blob, recorded.filename);
      if (sttLanguage !== "auto") {
        formData.append("language_code", sttLanguage);
      }

      try {
        const res = await fetch("/api/stt", { method: "POST", body: formData });
        const data = (await res.json()) as SttApiResponse;

        if (!res.ok || !data.transcript) {
          if (data.code === "STT_NOT_CONFIGURED") {
            setNoticeMsg(data.error || "Sarvam STT is not configured yet.");
          } else {
            setErrorMsg(data.error || "Could not transcribe audio.");
          }
          setPhase("idle");
          return;
        }

        const prob =
          typeof data.languageProbability === "number"
            ? data.languageProbability
            : null;

        if (prob !== null && prob < LOW_CONFIDENCE_THRESHOLD) {
          setPendingLowConf({
            transcript: data.transcript,
            languageCode: data.languageCode ?? null,
            languageProbability: prob,
          });
          setPhase("idle");
          return;
        }

        await sendTurnToTutor(data.transcript, false, {
          languageCode: data.languageCode ?? null,
          languageProbability: prob,
        });
      } catch {
        setErrorMsg("Network error while contacting /api/stt.");
        setPhase("idle");
      }
      return;
    }

    stopPlayback();
    const ok = await startRecording();
    if (ok) setPhase("recording");
  };

  const handleTypedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedInput.trim() || phase === "stt" || phase === "llm" || phase === "tts") {
      return;
    }
    const text = typedInput;
    setTypedInput("");
    stopPlayback();
    await sendTurnToTutor(text, false);
  };

  const handleStillStuck = async () => {
    if (phase !== "idle") return;
    await sendTurnToTutor("I am stuck—can you give me the next hint?", true);
  };

  const handleReset = () => {
    cancelRecording();
    stopPlayback();
    setPhase("idle");
    setTurns([]);
    setHintStage("nudge");
    setFailedAttempts(0);
    setErrorMsg(null);
    setNoticeMsg(null);
    removeStorage(storageKey);
    clearLastClip();
    setPendingLowConf(null);
  };

  const handleMicToggleRef = useRef<() => void>(() => { });
  useEffect(() => {
    handleMicToggleRef.current = () => {
      void handleMicToggle();
    };
  });

  useEffect(() => {
    if (isRecording && recordingSeconds >= MAX_RECORDING_SECONDS) {
      handleMicToggleRef.current();
    }
  }, [isRecording, recordingSeconds]);

  const isBusy = phase === "stt" || phase === "llm" || phase === "tts";

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 sm:px-8 lg:grid-cols-12">
      {/* Left: Voice Orb & Live Pipeline Control */}
      <section className="flex flex-col gap-5 lg:col-span-5">
        <div className="rounded-3xl border border-hairline bg-surface p-6">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <label
              htmlFor="iseva-topic-input"
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
            >
              Active Skill
            </label>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-ink">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  phase === "idle" ? "bg-muted" : "bg-accent animate-pulse-dot"
                )}
              />
              {phase}
            </span>
          </div>

          {activeContract ? (
            <div className="mt-3 w-full rounded-2xl border border-hairline bg-canvas/70 p-4 text-left font-sans normal-case">
              {/* Row 1: Skill title + Plan toggle */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="truncate text-sm font-semibold text-ink">
                    {activeContract.skillTitle}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowContractSteps((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-muted transition hover:bg-surface hover:text-ink"
                >
                  {contractSteps.length > 0
                    ? `Plan (${completedStepSet.size}/${contractSteps.length})`
                    : "Plan"}
                  {showContractSteps ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              </div>

              {/* Row 2: Active step */}
              {currentStep ? (
                <div className="mt-3 space-y-2 border-t border-hairline pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider",
                        SKILL_LEVEL_META[currentStep.level].badgeClass
                      )}
                    >
                      Step {currentStepIndex + 1} ·{" "}
                      {SKILL_LEVEL_META[currentStep.level].label}
                    </span>

                    {onToggleStep && (
                      <button
                        type="button"
                        onClick={() => onToggleStep(currentStepIndex)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 font-mono text-[10px] font-medium text-ink transition hover:border-accent"
                      >
                        <Check className="h-3 w-3 text-[#10B981]" />
                        Mark done
                      </button>
                    )}
                  </div>

                  <p className="text-[13px] font-normal leading-relaxed text-ink/90">
                    {currentStep.title}
                  </p>
                </div>
              ) : (
                contractSteps.length > 0 && (
                  <p className="mt-3 border-t border-hairline pt-3 text-xs font-medium text-[#059669] dark:text-[#34D399]">
                    All {contractSteps.length} steps complete — ready for Teach-Back Gate.
                  </p>
                )
              )}

              {/* Collapsible full plan */}
              {showContractSteps && contractSteps.length > 0 && (
                <ol className="mt-3 space-y-1.5 border-t border-hairline pt-3">
                  {contractSteps.map((step, idx) => {
                    const done = completedStepSet.has(idx);
                    return (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed"
                      >
                        <span
                          className={cn(
                            "mt-0.5 font-mono text-[10px] tabular-nums",
                            done ? "text-[#10B981]" : "text-muted"
                          )}
                        >
                          {idx + 1}.
                        </span>
                        <span
                          className={cn(
                            done ? "text-muted line-through" : "text-ink/85"
                          )}
                        >
                          {step.title}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {/* Footer action */}
              {onOpenScoper && (
                <div className="mt-3 border-t border-hairline pt-2.5">
                  <button
                    type="button"
                    onClick={onOpenScoper}
                    className="font-mono text-[10px] uppercase tracking-wider text-muted transition hover:text-accent"
                  >
                    Manage contract →
                  </button>
                </div>
              )}
            </div>
          ) : (
            <input
              id="iseva-topic-input"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="mt-3 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-sm font-semibold text-ink focus:border-accent focus:outline-none"
              placeholder="e.g., Rate Limiting"
            />
          )}

          <div className="my-3 flex flex-col items-center justify-center">
            <VoiceOrb
              state={mapPhaseToOrb(phase)}
              size={228}
              audioStream={isRecording ? audioStream : null}
            />
            {isRecording && (
              <div className="mt-2 w-full max-w-56">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-75"
                    style={{ width: `${Math.round(micLevel * 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-4 grid w-full gap-2.5">
              {devices.length > 0 && (
                <select
                  aria-label="Microphone input"
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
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

              <select
                aria-label="Speech language"
                value={sttLanguage}
                onChange={(e) => setSttLanguage(e.target.value)}
                className="h-9 w-full rounded-lg border border-hairline bg-canvas px-2.5 font-mono text-[11px] text-ink focus:border-accent focus:outline-none"
              >
                {STT_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {lastClipUrl && (
                <div className="rounded-xl border border-hairline bg-canvas p-2.5">
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-muted">
                    <span>Last uploaded WAV</span>
                    {lastClipStats && (
                      <span>
                        {lastClipStats.durationSec}s · peak {lastClipStats.peak}
                      </span>
                    )}
                  </div>
                  <audio controls src={lastClipUrl} className="h-8 w-full" />
                </div>
              )}
            </div>
          </div>

          {/* Primary Mic Button */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleMicToggle}
              className={cn(
                "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition disabled:opacity-50",
                isRecording
                  ? "bg-ink text-canvas"
                  : "bg-accent text-accent-ink hover:bg-accent-strong"
              )}
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processing ({phase.toUpperCase()})
                </>
              ) : isRecording ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop &amp; Send
                </>
              ) : phase === "speaking" ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop Voice
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  Tap to Speak
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!muted) stopPlayback();
                setMuted((m) => !m);
              }}
              aria-label={muted ? "Unmute voice output" : "Mute voice output"}
              className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-hairline bg-surface-subtle text-muted transition hover:border-ink/30 hover:text-ink"
            >
              {muted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Live Pipeline Stepper */}
          <div className="mt-5 grid grid-cols-5 gap-1.5">
            {PIPELINE_STEPS.map((step) => {
              const active = phase === step.id;
              return (
                <div
                  key={step.id}
                  className={cn(
                    "rounded-lg border py-1.5 text-center font-mono text-[10px] uppercase tracking-wider transition",
                    active
                      ? "border-accent bg-accent-soft font-semibold text-ink"
                      : "border-hairline bg-canvas text-muted"
                  )}
                >
                  {step.label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Service Readiness Card */}
        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Day 1 Pipeline Status
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-muted transition hover:text-ink"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2 font-mono text-[11px]">
            {[
              ["STT", status?.sttConfigured],
              ["LLM", status?.tutorConfigured || Boolean(status?.fallbackLlm)],
              ["TTS", status?.ttsConfigured],
            ].map(([label, ready]) => (
              <span
                key={label as string}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2 py-1",
                  ready
                    ? "border-[#10B981]/35 bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]"
                    : "border-hairline bg-surface-subtle text-muted"
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    ready ? "bg-[#10B981]" : "bg-accent"
                  )}
                />
                {label}: {ready ? "Live" : "Fallback"}
              </span>
            ))}
          </div>

          {status && status.missingSarvamEnv.length > 0 && (
            <p className="mt-2.5 text-xs leading-relaxed text-muted">
              Missing Sarvam env vars:{" "}
              <span className="font-mono text-[11px] text-ink">
                {status.missingSarvamEnv.join(", ")}
              </span>
            </p>
          )}
        </div>
      </section>

      {/* Right: Socratic Conversation & Hint Ladder */}
      <section className="flex flex-col rounded-3xl border border-hairline bg-surface lg:col-span-7">
        {/* Header + Hint Ladder bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Socratic Hint Ladder
            </p>
            <p className="mt-0.5 text-sm font-semibold text-ink">
              Explain less, pull more.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-hairline bg-surface-subtle p-1">
            {HINT_STAGES.map((s) => (
              <span
                key={s.id}
                className={cn(
                  "rounded-lg px-2.5 py-1 font-mono text-[10px] uppercase transition",
                  hintStage === s.id
                    ? "border border-accent/40 bg-surface font-semibold text-ink"
                    : "text-muted"
                )}
              >
                {s.label}
              </span>
            ))}
          </div>
        </div>

        {/* Alerts */}
        {(errorMsg || permissionError || noticeMsg) && (
          <div className="space-y-2 border-b border-hairline bg-canvas/60 px-5 py-3">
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
            {/* Inside the alerts container */}
            {pendingLowConf && (
              <div className="rounded-xl border border-accent/40 bg-accent-soft px-3 py-2.5 text-xs text-ink">
                <p>
                  Low-confidence transcript (
                  <span className="font-mono">
                    {pendingLowConf.languageCode ?? "unknown"} ·{" "}
                    {pendingLowConf.languageProbability !== null
                      ? `${Math.round(pendingLowConf.languageProbability * 100)}%`
                      : "?"}
                  </span>
                  ): <strong>&ldquo;{pendingLowConf.transcript}&rdquo;</strong>
                </p>
                <p className="mt-1 text-muted">
                  Click Play on &ldquo;Last uploaded WAV&rdquo; to confirm your mic sound is clear.
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const item = pendingLowConf;
                      setPendingLowConf(null);
                      void sendTurnToTutor(item.transcript, false, {
                        languageCode: item.languageCode,
                        languageProbability: item.languageProbability,
                      });
                    }}
                    className="rounded-md bg-ink px-2.5 py-1 font-mono text-[10px] uppercase text-canvas"
                  >
                    Send anyway
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingLowConf(null)}
                    className="rounded-md border border-hairline bg-surface px-2.5 py-1 font-mono text-[10px] uppercase text-muted hover:text-ink"
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Transcript */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-5 min-h-80 max-h-120">
          {turns.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-hairline bg-canvas/60 p-8 text-center">
              <p className="font-mono text-xs uppercase tracking-wider text-muted">
                Ready for turn 1
              </p>
              <div className="mt-3 max-w-md space-y-3">
                <p className="text-sm font-medium leading-relaxed text-ink">
                  &ldquo;{openingQuestion}&rdquo;
                </p>
                <p className="text-xs leading-relaxed text-muted">
                  Click <strong className="text-ink">Tap to Speak</strong> (or type below)
                  to answer in your own words—or say{" "}
                  <span className="font-mono text-ink">&ldquo;I&rsquo;m not sure&rdquo;</span>{" "}
                  for a hint.
                </p>
                <button
                  type="button"
                  disabled={muted || phase !== "idle"}
                  onClick={() => void playAssistantReply(openingQuestion)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface-subtle px-3 font-mono text-[10px] uppercase tracking-wider text-ink transition hover:border-accent disabled:opacity-45"
                >
                  Read question aloud
                </button>
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <article
                key={turn.id}
                className={cn(
                  "max-w-[88%] rounded-2xl border px-4 py-3 text-sm leading-relaxed",
                  turn.role === "user"
                    ? "ml-auto border-hairline bg-surface-subtle text-ink"
                    : "mr-auto border-hairline bg-canvas text-ink"
                )}
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted">
                  <span>{turn.role === "user" ? "You" : "ISEVA Mentor"}</span>
                  {turn.hintStage && (
                    <span className="rounded bg-accent-soft px-1.5 py-0.5 text-ink">
                      {turn.hintStage}
                    </span>
                  )}
                  {turn.provider && <span>· {turn.provider}</span>}
                  {turn.flagForRetry && (
                    <span className="rounded bg-[#EF4444]/15 px-1.5 py-0.5 text-[#DC2626] dark:text-[#F87171]">
                      Flagged for retry
                    </span>
                  )}

                  {turn.languageCode && (
                    <span className="rounded bg-surface px-1.5 py-0.5 text-ink">
                      {turn.languageCode}
                      {typeof turn.languageProbability === "number"
                        ? ` · ${Math.round(turn.languageProbability * 100)}%`
                        : ""}
                    </span>
                  )}
                </div>
                <p>{turn.content}</p>
              </article>
            ))
          )}
          <div ref={transcriptEndRef} />
        </div>

        {/* Typed Fallback + Hint Trigger */}
        <form
          onSubmit={handleTypedSubmit}
          className="border-t border-hairline px-5 py-4"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={typedInput}
              onChange={(e) => setTypedInput(e.target.value)}
              disabled={isBusy}
              placeholder="Or type a turn to test LLM + TTS without a mic..."
              className="h-11 flex-1 rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isBusy || !typedInput.trim()}
              aria-label="Send message"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-ink text-canvas transition hover:opacity-90 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              Failed attempts tracked:{" "}
              <strong className="font-mono text-ink">{failedAttempts}</strong>
              /2 before Direct Reveal
            </span>
            <button
              type="button"
              disabled={phase !== "idle"}
              onClick={handleStillStuck}
              className="rounded-lg border border-hairline bg-surface-subtle px-3 py-1 font-mono text-[11px] font-medium text-ink transition hover:border-accent disabled:opacity-40"
            >
              Still stuck → Next hint
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}