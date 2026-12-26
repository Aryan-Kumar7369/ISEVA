import type { ContractStep, MicroContract, SkillLevel } from "@/types/iseva";

export interface PresetSkillTemplate {
  key: string;
  skillTitle: string;
  summary: string;
  progressionNote: string;
  stepDetails: ContractStep[];
  estimatedSessions: number;
  /** Strict topic-specific phrases only so broad topics never hijack into an unrelated preset */
  exactMatchKeywords: string[];
}

export const SKILL_LEVEL_META: Record<
  SkillLevel,
  { label: string; badgeClass: string }
> = {
  basics: {
    label: "Basics",
    badgeClass:
      "border-[#10B981]/30 bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]",
  },
  core: {
    label: "Core",
    badgeClass: "border-hairline bg-surface-subtle text-ink",
  },
  intermediate: {
    label: "Intermediate",
    badgeClass: "border-accent/35 bg-accent-soft text-ink",
  },
  advanced: {
    label: "Advanced",
    badgeClass: "border-ink/40 bg-ink text-canvas",
  },
};

export const PRESET_SKILLS: PresetSkillTemplate[] = [
  {
    key: "rate-limiting",
    skillTitle: "Rate Limiting",
    summary:
      "Start from what throttling protects on one server, then build up to distributed atomic limits under traffic bursts.",
    progressionNote: "Progresses from single-server basics to distributed bursts.",
    estimatedSessions: 4,
    exactMatchKeywords: [
      "rate limit",
      "rate-limit",
      "throttl",
      "token bucket",
      "leaky bucket",
    ],
    stepDetails: [
      {
        level: "basics",
        title: "Explain why APIs need rate limiting and what a simple request counter tracks.",
        focus: "Describe in plain words what happens to one server when one client floods it with requests.",
      },
      {
        level: "core",
        title: "Compare Fixed Window, Sliding Window, and Token Bucket behavior.",
        focus: "Walk through how each algorithm counts requests and handles a sudden short burst.",
      },
      {
        level: "intermediate",
        title: "Explain why local in-memory counters break across multiple app servers.",
        focus: "Trace two servers reading stale counts at the same millisecond and allowing extra traffic.",
      },
      {
        level: "advanced",
        title: "Design an atomic Redis + Lua limiter with fail-open vs. fail-closed fallbacks.",
        focus: "Defend how you eliminate race conditions and decide what happens if Redis goes down.",
      },
    ],
  },
  {
    key: "sql-indexing",
    skillTitle: "Indexing in SQL",
    summary:
      "Start with how databases scan rows without an index, then advance to composite B-Trees and write-amplification trade-offs.",
    progressionNote: "Progresses from full table scans to production query-plan tuning.",
    estimatedSessions: 4,
    exactMatchKeywords: [
      "sql index",
      "indexing in sql",
      "b-tree",
      "btree",
      "database index",
      "composite index",
    ],
    stepDetails: [
      {
        level: "basics",
        title: "Explain what a full table scan does and how a book-index mental model speeds lookups.",
        focus: "Describe why reading every row gets slow as a table grows from 1,000 to 10 million rows.",
      },
      {
        level: "core",
        title: "Trace how a B-Tree index navigates keys in logarithmic steps.",
        focus: "Walk through how equality and range queries jump directly to matching row pointers.",
      },
      {
        level: "intermediate",
        title: "Order columns inside a composite index using the leftmost-prefix rule.",
        focus: "Decide which column goes first and explain when Postgres still skips the index.",
      },
      {
        level: "advanced",
        title: "Balance covering/partial indexes against write latency, storage, and bloat.",
        focus: "Defend why indexing every column hurts hot INSERT/UPDATE workloads in production.",
      },
    ],
  },
  {
    key: "jwt-vs-sessions",
    skillTitle: "JWT vs Sessions",
    summary:
      "Start with how HTTP forgets who you are, then progress to stateless JWT revocation, refresh rotation, and XSS/CSRF defenses.",
    progressionNote: "Progresses from basic login state to token security trade-offs.",
    estimatedSessions: 4,
    exactMatchKeywords: [
      "jwt",
      "json web token",
      "session vs",
      "sessions vs",
      "jwt vs",
    ],
    stepDetails: [
      {
        level: "basics",
        title: "Explain why HTTP is stateless and how a server remembers a logged-in user.",
        focus: "Describe the difference between keeping a login card on the server vs. carrying a signed pass.",
      },
      {
        level: "core",
        title: "Trace the request lifecycle for cookie-based sessions vs. signed JWT access tokens.",
        focus: "Walk through what the browser sends and what the backend checks on every protected request.",
      },
      {
        level: "intermediate",
        title: "Explain why instant logout and token revocation are harder with stateless JWTs.",
        focus: "Identify what happens if a valid JWT is leaked before its expiry time.",
      },
      {
        level: "advanced",
        title: "Design short-lived access tokens with rotating refresh tokens and HttpOnly protections.",
        focus: "Defend cookie flags, localStorage XSS risks, CSRF handling, and payload size limits.",
      },
    ],
  },
];

export function getStepDetails(contract: MicroContract): ContractStep[] {
  if (Array.isArray(contract.stepDetails) && contract.stepDetails.length > 0) {
    return contract.stepDetails;
  }
  const levels: SkillLevel[] = ["basics", "core", "intermediate", "advanced"];
  return contract.steps.map((title, idx) => ({
    level: levels[Math.min(idx, levels.length - 1)],
    title,
    focus: "",
  }));
}

function normalizeTopicTitle(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^(learn|study|master|teach me|explain|understand)\s+/i, "")
    .trim();
  const base = cleaned || raw.trim();
  if (base === base.toLowerCase()) {
    return base.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()).slice(0, 64);
  }
  return base.slice(0, 64);
}

export function instantiatePresetContract(
  preset: PresetSkillTemplate,
  requestedTopic?: string,
  startingLevel: SkillLevel = "basics"
): MicroContract {
  const levelOrder: SkillLevel[] = [
    "basics",
    "core",
    "intermediate",
    "advanced",
  ];
  const startIdx = Math.max(0, levelOrder.indexOf(startingLevel));
  const filtered = preset.stepDetails.filter(
    (step) => levelOrder.indexOf(step.level) >= startIdx
  );
  const stepDetails = filtered.length > 0 ? filtered : preset.stepDetails;

  return {
    id: crypto.randomUUID(),
    requestedTopic: requestedTopic?.trim() || preset.skillTitle,
    skillTitle: preset.skillTitle,
    summary: preset.summary,
    narrowingNote: preset.progressionNote,
    startingLevel,
    steps: stepDetails.map((s) => s.title),
    stepDetails,
    completedSteps: [],
    estimatedSessions: stepDetails.length,
    locked: true,
    masteryStatus: "active",
    source: "preset-fallback",
    createdAt: new Date().toISOString(),
  };
}

function buildTopicAnchoredFallback(
  requestedTopic: string,
  startingLevel: SkillLevel
): MicroContract {
  const title = normalizeTopicTitle(requestedTopic);

  const fullPath: ContractStep[] = [
    {
      level: "basics",
      title: `Explain what ${title} is and the core problem it solves.`,
      focus: `Define ${title} in plain words and describe the simplest working mental model first.`,
    },
    {
      level: "core",
      title: `Trace the main building blocks and end-to-end flow of ${title}.`,
      focus: `Walk step-by-step through how the fundamental parts of ${title} work together.`,
    },
    {
      level: "intermediate",
      title: `Compare real trade-offs, bottlenecks, and failure modes in ${title}.`,
      focus: `Point out where a basic ${title} setup starts struggling and what trade-offs matter most.`,
    },
    {
      level: "advanced",
      title: `Handle scale, edge cases, and production debugging for ${title}.`,
      focus: `Defend how you would evolve, secure, and troubleshoot ${title} under heavy real-world load.`,
    },
  ];

  const levelOrder: SkillLevel[] = [
    "basics",
    "core",
    "intermediate",
    "advanced",
  ];
  const startIdx = Math.max(0, levelOrder.indexOf(startingLevel));
  const sliced = fullPath.filter(
    (step) => levelOrder.indexOf(step.level) >= startIdx
  );

  // Ensure at least 2 concrete steps even when starting at "advanced"
  const stepDetails: ContractStep[] =
    sliced.length >= 2
      ? sliced
      : [
          ...sliced,
          {
            level: "advanced",
            title: `Defend an architecture or debugging decision involving ${title} under constraints.`,
            focus: `Compare two advanced approaches in ${title} and explain what fails first in production.`,
          },
        ];

  return {
    id: crypto.randomUUID(),
    requestedTopic,
    skillTitle: title,
    summary: `Structured ${title} roadmap starting at ${startingLevel} and building up to advanced trade-offs and debugging.`,
    narrowingNote: `Anchored directly to ${title} (${startingLevel} → advanced) instead of switching to an unrelated topic.`,
    startingLevel,
    steps: stepDetails.map((s) => s.title),
    stepDetails,
    completedSteps: [],
    estimatedSessions: stepDetails.length,
    locked: true,
    masteryStatus: "active",
    source: "preset-fallback",
    createdAt: new Date().toISOString(),
  };
}

export function pickFallbackPreset(
  requestedTopic: string,
  startingLevel: SkillLevel = "basics"
): MicroContract {
  const normalized = requestedTopic.toLowerCase();

  for (const preset of PRESET_SKILLS) {
    if (preset.exactMatchKeywords.some((kw) => normalized.includes(kw))) {
      return instantiatePresetContract(preset, requestedTopic, startingLevel);
    }
  }

  return buildTopicAnchoredFallback(requestedTopic, startingLevel);
}