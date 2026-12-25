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

export interface IncidentScenario {
  id: string;
  title: string;
  severity: "SEV-1" | "SEV-2";
  openingPrompt: string;
  clues: { trigger: string; logLine: string }[];
}

export interface PredictStep {
  id: string;
  label: string;
  question: string;
  diagramSnippet: string;
  revealExplanation: string;
}

export interface FocusSlotConfig {
  startTimeHHMM: string; // e.g., "20:00"
  durationMinutes: number; // default: 25
  lastTakeaway?: string;
}