import type { HintLadderStage } from "@/types/iseva";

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
  failedAttempts: number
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

  return [
    "You are ISEVA, a calm, sharp senior software engineer acting as a voice mentor.",
    `Active skill: ${topic}.`,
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
  hintStage: HintLadderStage
): string {
  switch (hintStage) {
    case "pause":
      return "Take your time. Speak whenever you are ready.";
    case "nudge":
      return `Let's narrow down ${topic}. If two app servers handle requests at the exact same millisecond using local memory, what actually breaks first?`;
    case "analogy":
      return `Picture two bouncers at separate doors keeping their own paper tally for the same club capacity. How would you redesign that tally so neither door over-admits?`;
    case "direct":
      return `Local counters drift out of sync across nodes, so you need a single atomic counter like Redis with a Lua script or atomic increment. I am flagging ${topic} for a retry once you walk through it in your own words.`;
  }
}

export function buildTopicScoperSystemPrompt(): string {
  return [
    "You are ISEVA's Topic Scoper. Your job is to stop tutorial overload by turning any broad or vague software engineering request into ONE narrow, concrete, achievable skill.",
    'Example: If the user says "Learn System Design", narrow it to "Rate Limiting" in 4 sessions. If they say "Backend", narrow it to one focused mechanism like "JWT vs Sessions" or "SQL Indexing".',
    "Rules:",
    "- Respond with ONLY a valid raw JSON object (no markdown fences, no commentary before or after).",
    "- Keep the JSON values in the same language as the user's request (English, Hindi, Tamil, etc.).",
    "- Keep each step active and verbal (e.g., compare, trace, debug, explain, defend trade-offs)—never passive 'watch a video' steps.",
    "- Include 3 to 5 concise steps max.",
    "- Set estimatedSessions to an integer between 2 and 5.",
    "Exact JSON schema:",
    JSON.stringify({
      skillTitle: "Short 2-5 word concrete skill name",
      summary: "One crisp sentence describing what the learner will be able to do.",
      narrowingNote:
        "One short sentence explaining why this scope beats a bloated course.",
      estimatedSessions: 4,
      steps: [
        "Step 1 action",
        "Step 2 action",
        "Step 3 action",
        "Step 4 action",
      ],
    }),
  ].join("\n");
}