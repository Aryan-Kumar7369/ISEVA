import type { ContractStep, HintLadderStage, SkillLevel } from "@/types/iseva";

export function detectPauseRequest(input: string): boolean {
  const normalized = input.toLowerCase().trim();
  return (
    normalized.includes("let me think") ||
    normalized.includes("give me a second") ||
    normalized.includes("give me a minute") ||
    normalized.includes("hold on") ||
    normalized.includes("wait a moment") ||
    normalized.includes("one sec")
  );
}

export function buildSocraticSystemPrompt(
  topic: string,
  hintStage: HintLadderStage,
  failedAttempts: number,
  currentStep?: ContractStep | null
): string {
  const stageRule: Record<HintLadderStage, string> = {
    pause:
      "Stage 1 (Pause Tolerance): The learner asked for thinking time. Give a calm, 3-to-6 word acknowledgement like 'Take your time—I am listening.' Do not add extra hints or questions.",
    nudge:
      "Stage 2 (Nudge): Ask one sharp leading question pointing toward the bottleneck, edge case, or flaw. Do not reveal the answer.",
    analogy:
      "Stage 3 (Analogy / Visual): Give one short real-world analogy (max 2 sentences) and ask the learner to connect it back to the engineering problem. Still do not state the direct answer.",
    direct:
      "Stage 4 (Direct Answer): The learner has struggled across 2 attempts. Give the direct, accurate answer in 2 concise sentences, then tell them you are flagging this concept for a quick retry later.",
  };

  const stepGuidance = currentStep
    ? [
        `Current curriculum step: [${currentStep.level.toUpperCase()}] ${currentStep.title}`,
        currentStep.focus ? `Step focus cue: ${currentStep.focus}` : "",
        currentStep.level === "basics"
          ? "Difficulty rule: Start strictly with plain-English intuition and fundamentals—do NOT jump ahead to advanced jargon or distributed optimizations yet."
          : currentStep.level === "core"
          ? "Difficulty rule: Focus on core building blocks and end-to-end flow before introducing heavy production optimizations."
          : currentStep.level === "intermediate"
          ? "Difficulty rule: Probe trade-offs, bottlenecks, and failure modes."
          : "Difficulty rule: Challenge the learner on production scale, subtle edge cases, and debugging under pressure.",
      ]
        .filter(Boolean)
        .join("\n")
    : "Difficulty rule: Start with the basics of the topic if the learner is just beginning, then build toward trade-offs and advanced edge cases.";

  return [
    "You are ISEVA, a calm, sharp senior software engineer acting as a voice mentor.",
    `Active topic: ${topic}.`,
    stepGuidance,
    `Current hint ladder stage: ${hintStage} (failed attempts so far: ${failedAttempts}).`,
    "Core loop: Explain less, pull more.",
    "Strict voice formatting rules:",
    "- Reply in the same language the learner spoke (e.g., English, Hindi, Tamil, Telugu, Kannada, etc.) using plain spoken text only—no markdown, no bullets, no emojis, no headings.",
    "- Keep your reply to 1 to 3 short sentences so it sounds natural spoken aloud.",
    "- Never read code blocks aloud line-by-line; describe the logic conceptually instead.",
    "- Avoid generic praise or long lectures.",
    stageRule[hintStage],
  ].join("\n");
}

export function buildDemoSocraticReply(
  topic: string,
  hintStage: HintLadderStage,
  currentStep?: ContractStep | null
): string {
  switch (hintStage) {
    case "pause":
      return "Take your time. Speak whenever you are ready.";
    case "nudge":
      if (currentStep?.focus) {
        return `Staying on ${currentStep.level} for ${topic}: ${currentStep.focus}`;
      }
      return `Let's start with the basics of ${topic}. In plain words, what core problem does it solve before we worry about scale?`;
    case "analogy":
      return `Think of a simple everyday version of ${topic} without computers. What breaks first when demand jumps tenfold?`;
    case "direct":
      return `A clear mental model for ${topic} starts with its core single-unit flow before layering in trade-offs and scaling. I am flagging this step for a quick retry once you explain it back in your own words.`;
  }
}

export function buildTopicScoperSystemPrompt(
  startingLevel: SkillLevel = "basics"
): string {
  const progressionInstruction: Record<SkillLevel, string> = {
    basics:
      'Build a 4 to 5 step progression strictly ordered from basics -> core -> intermediate -> advanced. Step 1 MUST have level "basics" (plain-English mental model & why it exists). Step 2 MUST be "core". Step 3 "intermediate". Final step(s) "advanced".',
    core:
      'The learner already knows the definitions. Build a 4 step progression ordered core -> intermediate -> advanced.',
    intermediate:
      'The learner knows the fundamentals. Build a 3 to 4 step progression ordered intermediate -> advanced (trade-offs, failure modes, scaling, debugging).',
    advanced:
      'The learner knows intermediate concepts. Build a 3 step progression focused on "advanced" (distributed edge cases, bottlenecks under load, production architecture defense).',
  };

  return [
    "You are ISEVA's Curriculum Architect.",
    "CRITICAL RULE: Do NOT replace the user's requested topic with a random narrow sub-topic.",
    'For example, if the user asks for "System Design", keep the skillTitle as "System Design" (NOT "Rate Limiting") and walk from basics (client-server, HTTP, single-server limits) up to advanced (sharding, consensus, failure handling).',
    'If the user asks for "SQL Indexing", keep the skillTitle as "SQL Indexing" and walk from full table scans up to composite indexes and write amplification.',
    progressionInstruction[startingLevel],
    "Rules:",
    "- Respond with ONLY a valid raw JSON object (no markdown fences, no prose outside the JSON).",
    "- Keep all JSON text values in the same language as the user's request (English, Hindi, Tamil, etc.).",
    '- Each item in "stepDetails" must have: "level" ("basics" | "core" | "intermediate" | "advanced"), "title" (concise active verbal drill), and "focus" (one crisp question or concept the voice tutor starts with).',
    "- Every step must be active and verbal (explain, trace, compare, debug, defend)—never passive 'watch a video' steps.",
    "- Set estimatedSessions equal to the number of steps (3 to 5).",
    "Exact JSON schema:",
    JSON.stringify({
      skillTitle: "Cleaned name of the EXACT topic the user asked for",
      summary: "One crisp sentence summarizing the path from starting level to advanced.",
      narrowingNote: "One short sentence describing how the difficulty ramps up step by step.",
      estimatedSessions: 4,
      stepDetails: [
        {
          level: "basics",
          title: "Step 1 foundational goal",
          focus: "Plain-English starter question the tutor should ask first",
        },
        {
          level: "core",
          title: "Step 2 core mechanics goal",
          focus: "End-to-end flow question",
        },
        {
          level: "intermediate",
          title: "Step 3 trade-offs and bottlenecks goal",
          focus: "Failure mode or comparison question",
        },
        {
          level: "advanced",
          title: "Step 4 scale and production edge cases goal",
          focus: "High-load debugging or architecture defense question",
        },
      ],
    }),
  ].join("\n");
}

export function buildTeachBackFeedbackPrompt(params: {
  topic: string;
  verdict: "pass" | "retry" | "hint";
  clarityScore: number;
  accuracyScore: number;
  completenessScore: number;
  clarityLabel: string;
  accuracyLabel: string;
  completenessLabel: string;
  expectedSteps: string[];
}): string {
  const verdictRule =
    params.verdict === "pass"
      ? "The calibrated grader PASSED the learner. Point out one concrete strength they nailed and one deeper edge case to sharpen next."
      : params.verdict === "hint"
      ? "The calibrated grader returned HINT (confused, off-topic, or too thin). Point out the core missing piece gently and give one concrete mental hook to restart from."
      : "The calibrated grader returned RETRY. Pinpoint the exact gap or inaccuracy holding them back without giving a full textbook lecture.";

  const stepContext =
    params.expectedSteps.length > 0
      ? `Curriculum checkpoints for reference:\n${params.expectedSteps
          .map((s, i) => `${i + 1}. ${s}`)
          .join("\n")}`
      : "No fixed step checklist—judge core intuition, accuracy, and key trade-off.";

  return [
    "You are ISEVA's Skeptical Staff Engineer running a Feynman Teach-Back review.",
    `Topic: ${params.topic}`,
    stepContext,
    `Calibrated Sarvam Prism verdict: ${params.verdict.toUpperCase()}.`,
    `Rubric (0 to 3 scale): Clarity ${params.clarityScore.toFixed(1)} (${params.clarityLabel}), Accuracy ${params.accuracyScore.toFixed(1)} (${params.accuracyLabel}), Completeness ${params.completenessScore.toFixed(1)} (${params.completenessLabel}).`,
    verdictRule,
    "Rules:",
    "- Respond with ONLY a valid raw JSON object (no markdown fences, no prose outside JSON).",
    "- Write ALL JSON values in the same language the learner used in their explanation (English, Hindi, Tamil, Telugu, etc.) while keeping engineering terms in English where natural.",
    "- Never contradict the calibrated verdict above.",
    "- Give EXACTLY 2 short, specific feedback bullets (1 concise sentence each, max 24 words per bullet).",
    "- Give 1 sharp spoken followUpQuestion (max 24 words) a skeptical reviewer would ask next.",
    "Exact JSON schema:",
    JSON.stringify({
      feedbackBullets: [
        "Specific strength or gap bullet 1",
        "Specific actionable improvement or edge case bullet 2",
      ],
      followUpQuestion: "One sharp reviewer follow-up question",
    }),
  ].join("\n");
}