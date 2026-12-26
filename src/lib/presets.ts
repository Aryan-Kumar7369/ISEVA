import type { MicroContract } from "@/types/iseva";

export interface PresetSkillTemplate {
  key: string;
  skillTitle: string;
  summary: string;
  narrowingNote: string;
  steps: string[];
  estimatedSessions: number;
  keywords: string[];
}

export const PRESET_SKILLS: PresetSkillTemplate[] = [
  {
    key: "rate-limiting",
    skillTitle: "Rate Limiting",
    summary:
      "Design a distributed API rate limiter that handles traffic bursts without race conditions.",
    narrowingNote:
      "Instead of all of System Design, master Rate Limiting in 4 focused sessions.",
    steps: [
      "Compare Fixed Window, Sliding Window, and Token Bucket under burst traffic.",
      "Explain why in-memory counters fail across multiple app servers.",
      "Trace an atomic Redis + Lua check-and-increment flow without race conditions.",
      "Defend fail-open vs. fail-closed behavior when the limiter store goes down.",
    ],
    estimatedSessions: 4,
    keywords: [
      "system design",
      "rate",
      "limit",
      "redis",
      "throttle",
      "api",
      "traffic",
      "burst",
      "backend",
      "scale",
      "distributed",
    ],
  },
  {
    key: "sql-indexing",
    skillTitle: "Indexing in SQL",
    summary:
      "Predict query plans, design composite B-Tree indexes, and spot write-amplification trade-offs.",
    narrowingNote:
      "Instead of all of Databases, master SQL Indexing in 3 focused sessions.",
    steps: [
      "Explain how a B-Tree index avoids full table scans and when Postgres still ignores it.",
      "Apply the leftmost-prefix rule to order columns inside a composite index.",
      "Read a slow query symptom and decide between covering index, partial index, or rewrite.",
      "Defend the read-speed vs. write-latency and storage trade-off on hot tables.",
    ],
    estimatedSessions: 3,
    keywords: [
      "sql",
      "index",
      "database",
      "db",
      "postgres",
      "mysql",
      "query",
      "btree",
      "b-tree",
      "slow",
      "explain",
      "schema",
    ],
  },
  {
    key: "jwt-vs-sessions",
    skillTitle: "JWT vs Sessions",
    summary:
      "Choose between stateless JWTs and server-side sessions with clear security and revocation trade-offs.",
    narrowingNote:
      "Instead of all of Web Security, master JWT vs Sessions in 3 focused sessions.",
    steps: [
      "Trace where auth state lives for cookie sessions vs. signed JWT access tokens.",
      "Explain why instant logout and token revocation break in pure stateless JWT setups.",
      "Design a short-lived access token plus rotating refresh token flow safely.",
      "Spot common traps: localStorage XSS exposure, CSRF flags, and bloated payloads.",
    ],
    estimatedSessions: 3,
    keywords: [
      "jwt",
      "session",
      "auth",
      "authentication",
      "login",
      "token",
      "cookie",
      "oauth",
      "security",
      "xss",
      "csrf",
      "refresh",
    ],
  },
];

export function instantiatePresetContract(
  preset: PresetSkillTemplate,
  requestedTopic?: string
): MicroContract {
  return {
    id: crypto.randomUUID(),
    requestedTopic: requestedTopic?.trim() || preset.skillTitle,
    skillTitle: preset.skillTitle,
    summary: preset.summary,
    narrowingNote: preset.narrowingNote,
    steps: [...preset.steps],
    completedSteps: [],
    estimatedSessions: preset.estimatedSessions,
    locked: true,
    masteryStatus: "active",
    source: "preset-fallback",
    createdAt: new Date().toISOString(),
  };
}

export function pickFallbackPreset(requestedTopic: string): MicroContract {
  const normalized = requestedTopic.toLowerCase();

  let bestPreset = PRESET_SKILLS[0];
  let bestScore = 0;

  for (const preset of PRESET_SKILLS) {
    const score = preset.keywords.reduce(
      (acc, kw) => (normalized.includes(kw) ? acc + 1 : acc),
      0
    );
    if (score > bestScore) {
      bestScore = score;
      bestPreset = preset;
    }
  }

  return instantiatePresetContract(bestPreset, requestedTopic);
}