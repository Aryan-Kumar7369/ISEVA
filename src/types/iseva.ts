export type OrbState = "idle" | "listening" | "thinking" | "speaking";

export type HintLadderStage = "pause" | "nudge" | "analogy" | "direct";

export interface MicroContract {
  id: string;
  skillTitle: string;
  summary: string;
  steps: string[];
  estimatedSessions: number;
  locked: boolean;
  masteryStatus: "active" | "passed" | "paused";
  createdAt: string;
}

export interface TeachBackVerdict {
  passed: boolean;
  feedback: [string, string];
  retryPrompt?: string;
}

// export interface IncidentScenario {
//   id: string;
//   title: string;
//   severity: "SEV-1" | "SEV-2";
//   openingPrompt: string;
//   clues: { trigger: string; logLine: string }[];
// }

// export interface PredictStep {
//   id: string;
//   label: string;
//   question: string;
//   diagramSnippet: string;
//   revealExplanation: string;
// }

export interface FocusSlotConfig {
  startTimeHHMM: string; // e.g., "20:00"
  durationMinutes: number; // default: 25
  lastTakeaway?: string;
}

export type VoiceLoopPhase =
  | "idle"
  | "recording"
  | "stt"
  | "llm"
  | "tts"
  | "speaking";

export interface VoiceTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  hintStage?: HintLadderStage;
  provider?: string;
  flagForRetry?: boolean;
  createdAt: string;
}

export interface VoiceServiceStatus {
  sttConfigured: boolean;
  tutorConfigured: boolean;
  ttsConfigured: boolean;
  fallbackLlm: "gemini" | "groq" | null;
  missingSarvamEnv: string[];
}

export interface SttApiResponse {
  transcript?: string;
  provider?: string;
  code?: string;
  error?: string;
}

export interface TutorApiResponse {
  reply: string;
  hintStage: HintLadderStage;
  failedAttempts: number;
  flagForRetry: boolean;
  provider: string;
  warning?: string;
}

export interface TtsApiResponse {
  audioBase64: string | null;
  mimeType?: string;
  provider: string;
  fallbackToBrowser?: boolean;
  reason?: string;
}

export interface VoiceTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  hintStage?: HintLadderStage;
  provider?: string;
  flagForRetry?: boolean;
  languageCode?: string | null;
  languageProbability?: number | null;
  createdAt: string;
}

export interface SttApiResponse {
  transcript?: string;
  languageCode?: string | null;
  languageProbability?: number | null;
  provider?: string;
  code?: string;
  error?: string;
}

export type SkillLevel = "basics" | "core" | "intermediate" | "advanced";

export interface ContractStep {
  level: SkillLevel;
  title: string;
  focus: string;
}

export interface MicroContract {
  id: string;
  requestedTopic?: string;
  skillTitle: string;
  summary: string;
  narrowingNote?: string;
  startingLevel?: SkillLevel;
  steps: string[];
  stepDetails?: ContractStep[];
  completedSteps?: number[];
  estimatedSessions: number;
  locked: boolean;
  masteryStatus: "active" | "passed" | "paused";
  source?: "sarvam" | "preset-fallback";
  createdAt: string;
}

export interface ScopeApiResponse {
  contract: MicroContract;
  provider: string;
  usedFallback: boolean;
  warning?: string;
}

export type TeachBackStatus = "pass" | "retry" | "hint";

export interface TeachBackRubricScore {
  score: number;
  maxScore: number;
  label: string;
  confidence: number;
  probabilities: Record<string, number>;
}

export interface TeachBackApiResponse {
  verdict: TeachBackStatus;
  probabilities: Record<TeachBackStatus, number>;
  topProbability: number;
  passProbability: number;
  isUncertain: boolean;
  rubric: {
    clarity: TeachBackRubricScore;
    accuracy: TeachBackRubricScore;
    completeness: TeachBackRubricScore;
  };
  feedbackBullets: string[];
  followUpQuestion: string;
  scorerProvider: "sarvam-prism" | "sarvam-105b-fallback" | "local-fallback";
  feedbackProvider: "sarvam" | "prism-rubric-fallback" | "local-fallback";
  inputTokens?: number;
  languageCode?: string | null;
  warning?: string;
}

export interface TeachBackAttempt {
  id: string;
  topic: string;
  explanation: string;
  languageCode: string | null;
  result: TeachBackApiResponse;
  createdAt: string;
}

export type IncidentSeverity = "SEV-1" | "SEV-2";
export type IncidentDifficulty = "Core" | "Senior" | "Staff";
export type IncidentClueSource =
  | "Logs"
  | "Metrics"
  | "Deploy"
  | "Database"
  | "Infra"
  | "Config";

export interface IncidentClue {
  id: string;
  source: IncidentClueSource;
  label: string;
  detail: string;
  isRootCause?: boolean;
  keywords?: string[];
}

export interface IncidentScenario {
  id: string;
  title: string;
  role: string;
  severity: IncidentSeverity;
  difficulty: IncidentDifficulty;
  durationMinutes: number;
  alertTime: string;
  summary: string;
  openingLine: string;
  initialSymptoms: string[];
  clues: IncidentClue[];
  rootCause: string;
  expectedChecks: string[];
  resolutionSummary: string;
  isCustom?: boolean;
}

export interface IncidentMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  revealedClueIds?: string[];
  languageCode?: string | null;
  createdAt: string;
}

export interface IncidentReview {
  outcome: "resolved" | "partial" | "incomplete";
  score: number;
  summary: string;
  strengths: string[];
  missedChecks: string[];
  rootCauseNote: string;
  processBreakdown: {
    triage: number;
    hypothesis: number;
    mitigation: number;
    verification: number;
  };
}

export interface IncidentTurnResponse {
  reply: string;
  revealedClueIds: string[];
  rootCauseIdentified: boolean;
}

export type FocusCadence = "daily" | "weekdays" | "mwf";

export interface FocusScheduleConfig {
  calendarUid: string;
  startTime: string; // "HH:MM" in 24-hour local time, e.g. "20:00"
  durationMinutes: number; // 15 | 25 | 45
  cadence: FocusCadence;
  reminderMinutesBefore: number; // 0 | 5 | 10 | 15
  topic: string;
  autoStartPrompt: boolean;
  soundEnabled: boolean;
}

export interface FocusPhaseDefinition {
  id: "warmup" | "model" | "practice" | "teachback" | "wrapup";
  label: string;
  description: string;
  seconds: number;
  targetTab?: "tutor" | "incident" | "teach-back";
  targetLabel?: string;
}

export interface FocusCompletedEntry {
  id: string;
  topic: string;
  durationMinutes: number;
  takeaway: string;
  completedAt: string;
}

export type PredictVisualMode = "diagram" | "code";
export type PredictDifficulty = "Core" | "Senior" | "Staff";

export interface PredictDiagramNode {
  id: string;
  label: string;
  sublabel?: string;
  x: number; // center x inside 640x240 viewBox
  y: number; // center y inside 640x240 viewBox
}

export interface PredictDiagramEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}

export interface PredictDiagramState {
  activeNodeIds?: string[];
  successNodeIds?: string[];
  dangerNodeIds?: string[];
  hiddenNodeIds?: string[];
  activeEdgeKeys?: string[]; // format: "from->to"
  dangerEdgeKeys?: string[]; // format: "from->to"
  badgeText?: string;
}

export interface PredictStep {
  id: string;
  title: string;
  prompt: string;
  hint?: string;
  revealAnswer: string;
  revealDetail: string;
  keyTakeaway: string;
  codeSnippet?: string;
  codeLanguage?: string;
  codeHighlightLines?: number[]; // 1-indexed
  diagramState?: PredictDiagramState;
}

export interface PredictDeck {
  id: string;
  title: string;
  category: string;
  difficulty: PredictDifficulty;
  summary: string;
  visualMode: PredictVisualMode;
  nodes?: PredictDiagramNode[];
  edges?: PredictDiagramEdge[];
  steps: PredictStep[];
  isCustom?: boolean;
}

export interface PredictDeckProgress {
  currentStepIdx: number;
  revealedStepIds: string[];
  predictions: Record<string, string>;
  completedAt?: string | null;
}