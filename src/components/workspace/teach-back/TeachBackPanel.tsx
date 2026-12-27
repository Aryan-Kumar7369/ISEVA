"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  LockOpen,
  Mic,
  RefreshCw,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { readStorage, removeStorage, writeStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type {
  MicroContract,
  SttApiResponse,
  TeachBackApiResponse,
  TeachBackAttempt,
  TeachBackStatus,
} from "@/types/iseva";

const MAX_RECORDING_SECONDS = 29;
const LOW_CONFIDENCE_THRESHOLD = 0.45;
const SELECTED_MIC_KEY = "iseva-selected-mic";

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

const VERDICT_META: Record<
  TeachBackStatus,
  { label: string; badgeClass: string; borderClass: string }
> = {
  pass: {
    label: "Pass · Mastery Verified",
    badgeClass:
      "border-[#10B981]/40 bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]",
    borderClass: "border-[#10B981]/45",
  },
  retry: {
    label: "Retry · Almost There",
    badgeClass: "border-accent/45 bg-accent-soft text-ink",
    borderClass: "border-accent/45",
  },
  hint: {
    label: "Hint Needed · Reset Core Model",
    badgeClass: "border-hairline bg-surface-subtle text-ink",
    borderClass: "border-hairline",
  },
};

interface TeachBackPanelProps {
  activeContract?: MicroContract | null;
  onContractPassed?: (contractId: string) => void;
  onScopeNextTopic?: () => void;
}

export function TeachBackPanel({
  activeContract = null,
  onContractPassed,
  onScopeNextTopic,
}: TeachBackPanelProps) {
  const [standaloneTopic, setStandaloneTopic] = useState("Rate Limiting");
  const [explanation, setExplanation] = useState("");
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [sttLanguage, setSttLanguage] = useState("auto");
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [muted, setMuted] = useState(false);

  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isGrading, setIsGrading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [attempts, setAttempts] = useState<TeachBackAttempt[]>([]);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const effectiveTopic = activeContract?.skillTitle || standaloneTopic.trim();
  const storageKey = activeContract
    ? `iseva-teach-back:${activeContract.id}`
    : "iseva-teach-back:standalone";

  const {
    isRecording,
    recordingSeconds,
    micLevel,
    permissionError,
    devices,
    lastClipUrl,
    lastClipStats,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder(selectedDeviceId || undefined);

  // Restore saved microphone preference
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const savedMic = readStorage<string>(SELECTED_MIC_KEY, "");
      if (savedMic) setSelectedDeviceId(savedMic);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load per-skill Teach-Back attempt history
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = readStorage<TeachBackAttempt[]>(storageKey, []);
      setAttempts(Array.isArray(saved) ? saved : []);
      setHydratedKey(storageKey);
    });
    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    if (hydratedKey !== storageKey) return;
    writeStorage<TeachBackAttempt[]>(storageKey, attempts);
  }, [hydratedKey, storageKey, attempts]);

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

  const reviewerPrompt = effectiveTopic
    ? `Explain ${effectiveTopic} to me like I'm a sharp junior engineer—no memorized buzzwords. What problem does it solve, how does it work end to end, and what trade-off matters most?`
    : "Pick a topic first, then explain it out loud in your own words.";

  const submitEvaluation = useCallback(
    async (textOverride?: string, langOverride?: string | null) => {
      const cleaned = (textOverride ?? explanation).trim();
      const topicToGrade = effectiveTopic || "Rate Limiting";
      if (cleaned.length < 8) {
        setErrorMsg(
          "Speak or write at least a full sentence before grading."
        );
        return;
      }

      setErrorMsg(null);
      setNoticeMsg(null);
      setIsGrading(true);

      const langToUse = langOverride ?? detectedLang;

      try {
        const res = await fetch("/api/teach-back", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: topicToGrade,
            explanation: cleaned,
            expectedSteps: activeContract?.steps ?? [],
            languageCode: langToUse,
          }),
        });

        const data = (await res.json()) as TeachBackApiResponse & {
          error?: string;
        };

        if (!res.ok || !data.verdict) {
          setErrorMsg(data.error || "Could not grade your explanation.");
          return;
        }

        const attempt: TeachBackAttempt = {
          id: crypto.randomUUID(),
          topic: topicToGrade,
          explanation: cleaned,
          languageCode: langToUse ?? null,
          result: data,
          createdAt: new Date().toISOString(),
        };

        setAttempts((prev) => [attempt, ...prev]);

        if (data.warning) {
          setNoticeMsg(data.warning);
        }

        if (
          data.verdict === "pass" &&
          activeContract &&
          activeContract.masteryStatus !== "passed" &&
          onContractPassed
        ) {
          onContractPassed(activeContract.id);
        }

        const spokenSummary = `${VERDICT_META[data.verdict].label.replace(" · ", ". ")}. ${data.feedbackBullets.join(" ")} ${data.followUpQuestion}`;
        void speakText(spokenSummary, langToUse);
      } catch {
        setErrorMsg("Network error while contacting /api/teach-back.");
      } finally {
        setIsGrading(false);
      }
    },
    [
      explanation,
      effectiveTopic,
      detectedLang,
      activeContract,
      onContractPassed,
      speakText,
    ]
  );

  const handleMicToggle = async () => {
    if (isTranscribing || isGrading) return;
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
            data.error || "Could not transcribe audio. Try typing below."
          );
          return;
        }

        const prob =
          typeof data.languageProbability === "number"
            ? data.languageProbability
            : null;
        const lang = data.languageCode ?? null;

        setDetectedLang(lang);
        setExplanation((prev) =>
          prev.trim() ? `${prev.trim()} ${data.transcript}` : data.transcript!
        );

        if (prob !== null && prob < LOW_CONFIDENCE_THRESHOLD) {
          setNoticeMsg(
            `Low-confidence audio (${lang ?? "unknown"} · ${Math.round(
              prob * 100
            )}%). Review your text below, then click Grade with Sarvam Prism.`
          );
          return;
        }

        setNoticeMsg(
          "Transcript ready — add another recording if you want, or click Grade with Sarvam Prism."
        );
      } catch {
        setErrorMsg("Network error contacting /api/stt.");
      } finally {
        setIsTranscribing(false);
      }
      return;
    }

    await startRecording();
  };

  // Auto-stop at 29s (REST STT 30s limit)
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

  const latest = attempts[0] ?? null;
  const isBusy = isTranscribing || isGrading;
  const contractAlreadyPassed = activeContract?.masteryStatus === "passed";

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 sm:px-8 lg:grid-cols-12">
      {/* Left: Skeptical Reviewer Prompt + Voice/Text Explanation Capture */}
      <section className="flex flex-col gap-5 lg:col-span-5">
        <div className="rounded-3xl border border-hairline bg-surface p-6">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              Feature 3 · Teach-Back Gate
            </span>
            <span className="rounded-md border border-hairline bg-surface-subtle px-2 py-0.5 font-mono text-[10px] uppercase text-muted">
              Sarvam Prism
            </span>
          </div>

          <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink">
            Test My Understanding
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Roles flip: explain the skill in your own words. Sarvam Prism scores
            clarity, accuracy, and completeness with calibrated probabilities.
          </p>

          {/* Topic (Locked or Standalone) */}
          <div className="mt-4">
            <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Topic Being Tested
            </span>
            {activeContract ? (
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-accent/35 bg-canvas px-3.5 py-2.5">
                <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
                  {contractAlreadyPassed ? (
                    <LockOpen className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                  <span className="truncate">{activeContract.skillTitle}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] uppercase text-muted">
                  {contractAlreadyPassed ? "Unlocked" : `${activeContract.steps.length} steps`}
                </span>
              </div>
            ) : (
              <input
                type="text"
                value={standaloneTopic}
                onChange={(e) => setStandaloneTopic(e.target.value)}
                placeholder="e.g., Rate Limiting, SQL Indexing, JWT"
                className="mt-1.5 h-10 w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm font-medium text-ink focus:border-accent focus:outline-none"
              />
            )}
          </div>

          {/* Skeptical Reviewer Prompt Card */}
          <div className="mt-4 rounded-2xl border border-hairline bg-canvas/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
                Skeptical Reviewer asks
              </span>
              <button
                type="button"
                onClick={() => void speakText(reviewerPrompt, "en-IN")}
                disabled={muted || isSpeaking}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-hairline bg-surface px-2 font-mono text-[10px] uppercase text-muted transition hover:border-accent hover:text-ink disabled:opacity-45"
              >
                <Volume2 className="h-3 w-3" />
                {isSpeaking ? "Speaking" : "Hear"}
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink/90">
              &ldquo;{reviewerPrompt}&rdquo;
            </p>
          </div>

          {/* Mic Controls */}
          <div className="mt-4 space-y-2.5">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleMicToggle}
                className={cn(
                  "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition disabled:opacity-45",
                  isRecording
                    ? "bg-ink text-canvas"
                    : "bg-accent text-accent-ink hover:bg-accent-strong"
                )}
              >
                {isTranscribing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Transcribing...
                  </>
                ) : isRecording ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Stop (00:{String(recordingSeconds).padStart(2, "0")} / 00:
                    {MAX_RECORDING_SECONDS})
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    Explain Out Loud
                  </>
                )}
              </button>

              <button
                type="button"
                aria-label={muted ? "Unmute reviewer voice" : "Mute reviewer voice"}
                onClick={() => {
                  if (!muted) stopAudio();
                  setMuted((m) => !m);
                }}
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface-subtle text-ink transition hover:border-accent"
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

            {lastClipUrl && (
              <div className="rounded-xl border border-hairline bg-canvas p-2.5">
                <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-muted">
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

          {/* Editable Explanation Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitEvaluation();
            }}
            className="mt-4 space-y-2.5 border-t border-hairline pt-4"
          >
            <div className="flex items-center justify-between">
              <label
                htmlFor="teach-back-textarea"
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
              >
                Your Explanation (Voice or Typed)
              </label>
              {explanation.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setExplanation("");
                    setDetectedLang(null);
                  }}
                  className="font-mono text-[10px] uppercase text-muted hover:text-ink"
                >
                  Clear
                </button>
              )}
            </div>

            <textarea
              id="teach-back-textarea"
              rows={5}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explain it clearly in English or any Indian language. You can record multiple clips in a row—each clip appends here before grading."
              className="w-full resize-none rounded-xl border border-hairline bg-canvas p-3 text-sm leading-relaxed text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />

            <button
              type="submit"
              disabled={isBusy || explanation.trim().length < 8}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-ink/20 bg-ink text-xs font-semibold text-canvas transition hover:opacity-90 disabled:opacity-45"
            >
              {isGrading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scoring with Sarvam Prism...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  Grade with Sarvam Prism
                </>
              )}
            </button>
          </form>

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

      {/* Right: Calibrated Prism Verdict + Rubric + Feedback + Attempt Log */}
      <section className="flex flex-col gap-5 lg:col-span-7">
        {latest ? (
          <article
            className={cn(
              "rounded-3xl border bg-surface p-6 sm:p-7",
              VERDICT_META[latest.result.verdict].borderClass
            )}
          >
            {/* Header & Verdict Badge */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
                  <span
                    className={cn(
                      "rounded-md border px-2 py-0.5 font-semibold",
                      VERDICT_META[latest.result.verdict].badgeClass
                    )}
                  >
                    {VERDICT_META[latest.result.verdict].label}
                  </span>
                  <span className="rounded border border-hairline bg-canvas px-2 py-0.5 text-muted">
                    {latest.result.scorerProvider}
                  </span>
                  {typeof latest.result.inputTokens === "number" && (
                    <span className="rounded border border-hairline bg-canvas px-2 py-0.5 text-muted tabular-nums">
                      {latest.result.inputTokens} in · 0 out tok
                    </span>
                  )}
                </div>
                <h2 className="mt-3 text-xl font-bold tracking-tight text-ink">
                  {latest.topic}
                </h2>
              </div>

              <div className="text-right font-mono">
                <p className="text-2xl font-bold text-ink tabular-nums">
                  {Math.round(latest.result.topProbability * 100)}%
                </p>
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Calibrated P({latest.result.verdict})
                </p>
              </div>
            </div>

            {/* Pass Unlock Banner */}
            {latest.result.verdict === "pass" && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#10B981]/35 bg-[#10B981]/10 px-4 py-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#059669] dark:text-[#34D399]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {activeContract
                      ? "Single-Skill Lock unlocked — you can start your next topic."
                      : "Mastery verified!"}
                  </span>
                </div>
                {onScopeNextTopic && (
                  <button
                    type="button"
                    onClick={onScopeNextTopic}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#10B981] px-3 font-mono text-[10px] font-semibold uppercase text-white transition hover:opacity-90"
                  >
                    Scope Next Topic
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {/* Moderate-Certainty Note */}
            {latest.result.isUncertain && (
              <p className="mt-3 rounded-xl border border-accent/35 bg-accent-soft px-3.5 py-2 text-xs text-ink">
                Moderate certainty ({Math.round(latest.result.topProbability * 100)}
                % top probability). Prism calibration is slightly softer on
                borderline or Indian-language phrasing—review the bullets below
                or try one sharper pass.
              </p>
            )}

            {/* Calibrated Probability Split Bar */}
            <div className="mt-5 rounded-2xl border border-hairline bg-canvas p-4">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted">
                <span>Prism Probability Distribution</span>
                <span>
                  Pass noul: {Math.round(latest.result.passProbability * 100)}%
                </span>
              </div>

              <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className="bg-[#10B981] transition-all duration-300"
                  style={{
                    width: `${Math.round(latest.result.probabilities.pass * 100)}%`,
                  }}
                />
                <div
                  className="bg-accent transition-all duration-300"
                  style={{
                    width: `${Math.round(latest.result.probabilities.retry * 100)}%`,
                  }}
                />
                <div
                  className="bg-ink/40 transition-all duration-300"
                  style={{
                    width: `${Math.round(latest.result.probabilities.hint * 100)}%`,
                  }}
                />
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                <span className="text-[#059669] dark:text-[#34D399]">
                  Pass {Math.round(latest.result.probabilities.pass * 100)}%
                </span>
                <span className="text-center text-accent">
                  Retry {Math.round(latest.result.probabilities.retry * 100)}%
                </span>
                <span className="text-right text-muted">
                  Hint {Math.round(latest.result.probabilities.hint * 100)}%
                </span>
              </div>
            </div>

            {/* Rubric Scores (0-3) */}
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["Clarity", latest.result.rubric.clarity],
                  ["Accuracy", latest.result.rubric.accuracy],
                  ["Completeness", latest.result.rubric.completeness],
                ] as const
              ).map(([title, item]) => (
                <div
                  key={title}
                  className="rounded-xl border border-hairline bg-canvas p-3"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted">
                    <span>{title}</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {item.score.toFixed(1)}/{item.maxScore}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{
                        width: `${Math.round((item.score / item.maxScore) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] leading-snug text-muted">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>

            {/* 2 Specific Feedback Bullets */}
            <div className="mt-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                Reviewer Feedback ({latest.result.feedbackProvider})
              </p>
              <ul className="mt-2.5 space-y-2">
                {latest.result.feedbackBullets.map((bullet, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink"
                  >
                    <span className="mt-0.5 font-mono text-[10px] font-bold text-accent">
                      0{idx + 1}
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Skeptical Follow-Up Probe */}
            <div className="mt-4 rounded-2xl border border-hairline bg-surface-subtle p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                  Next Probe Question
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void speakText(
                      latest.result.followUpQuestion,
                      latest.languageCode
                    )
                  }
                  disabled={muted || isSpeaking}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-hairline bg-surface px-2 font-mono text-[10px] uppercase text-muted hover:border-accent hover:text-ink disabled:opacity-45"
                >
                  <Volume2 className="h-3 w-3" />
                  Listen
                </button>
              </div>
              <p className="mt-1.5 text-sm font-medium leading-relaxed text-ink">
                &ldquo;{latest.result.followUpQuestion}&rdquo;
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4">
              <button
                type="button"
                onClick={() => {
                  setExplanation("");
                  setDetectedLang(null);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline bg-surface-subtle px-3 font-mono text-[11px] font-medium text-ink transition hover:border-accent"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try Another Explanation
              </button>

              <button
                type="button"
                onClick={() => {
                  setAttempts([]);
                  removeStorage(storageKey);
                }}
                className="font-mono text-[10px] uppercase text-muted hover:text-ink"
              >
                Clear History
              </button>
            </div>
          </article>
        ) : (
          <div className="rounded-3xl border border-dashed border-hairline bg-surface/60 p-10 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              Ready for your Teach-Back check
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              Record or type your explanation on the left. Sarvam Prism will
              return calibrated Pass / Retry / Hint probabilities, rubric scores,
              and 2 concrete reviewer bullets.
            </p>
          </div>
        )}

        {/* Attempt History */}
        {attempts.length > 1 && (
          <div className="rounded-2xl border border-hairline bg-surface p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Previous Attempts ({attempts.length - 1})
            </p>
            <div className="mt-3 space-y-2">
              {attempts.slice(1).map((item, idx) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas px-4 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-mono text-[10px] uppercase">
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-semibold",
                          VERDICT_META[item.result.verdict].badgeClass
                        )}
                      >
                        {item.result.verdict}
                      </span>
                      <span className="text-muted tabular-nums">
                        Attempt {attempts.length - 1 - idx} ·{" "}
                        {Math.round(item.result.topProbability * 100)}%
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted">
                      {item.explanation}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted tabular-nums">
                    C {item.result.rubric.clarity.score.toFixed(1)} · A{" "}
                    {item.result.rubric.accuracy.score.toFixed(1)} · Co{" "}
                    {item.result.rubric.completeness.score.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}