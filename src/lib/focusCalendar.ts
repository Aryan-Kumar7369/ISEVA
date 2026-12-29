import type {
  FocusCadence,
  FocusPhaseDefinition,
  FocusScheduleConfig,
} from "@/types/iseva";

const PHASE_WEIGHTS: Array<{
  id: FocusPhaseDefinition["id"];
  label: string;
  description: string;
  share: number;
  targetTab?: FocusPhaseDefinition["targetTab"];
  targetLabel?: string;
}> = [
  {
    id: "warmup",
    label: "Warm-Up Recall",
    description: "Answer 2 quick questions out loud from your last gap.",
    share: 0.12,
    targetTab: "tutor",
    targetLabel: "Voice Tutor",
  },
  {
    id: "model",
    label: "Core Mental Model",
    description: "Talk through how the mechanism works step by step before peeking.",
    share: 0.2,
    targetTab: "tutor",
    targetLabel: "Voice Tutor",
  },
  {
    id: "practice",
    label: "Guided Practice",
    description: "Debug an outage or defend trade-offs under pressure.",
    share: 0.4,
    targetTab: "incident",
    targetLabel: "Incident Lab",
  },
  {
    id: "teachback",
    label: "Teach-Back Check",
    description: "Explain the concept clearly in your own words to verify mastery.",
    share: 0.2,
    targetTab: "teach-back",
    targetLabel: "Teach-Back",
  },
  {
    id: "wrapup",
    label: "Wrap-Up & Takeaway",
    description: "Hard stop. Log one crisp sentence to remember tomorrow.",
    share: 0.08,
  },
];

export const CADENCE_OPTIONS: Array<{
  value: FocusCadence;
  label: string;
  shortLabel: string;
  rrule: string;
}> = [
  {
    value: "daily",
    label: "Every day",
    shortLabel: "Daily",
    rrule: "FREQ=DAILY",
  },
  {
    value: "weekdays",
    label: "Weekdays (Mon–Fri)",
    shortLabel: "Weekdays",
    rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  },
  {
    value: "mwf",
    label: "Mon, Wed, Fri",
    shortLabel: "Mon / Wed / Fri",
    rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
  },
];

function isValidDayForCadence(dayIndex: number, cadence: FocusCadence): boolean {
  if (cadence === "daily") return true;
  if (cadence === "weekdays") return dayIndex >= 1 && dayIndex <= 5;
  return dayIndex === 1 || dayIndex === 3 || dayIndex === 5;
}

export function getScaledPhases(durationMinutes: number): FocusPhaseDefinition[] {
  const totalSeconds = Math.max(60, Math.round(durationMinutes * 60));
  let allocated = 0;

  return PHASE_WEIGHTS.map((phase, idx) => {
    const isLast = idx === PHASE_WEIGHTS.length - 1;
    const seconds = isLast
      ? Math.max(30, totalSeconds - allocated)
      : Math.max(30, Math.round((totalSeconds * phase.share) / 30) * 30);
    allocated += seconds;

    return {
      id: phase.id,
      label: phase.label,
      description: phase.description,
      seconds,
      targetTab: phase.targetTab,
      targetLabel: phase.targetLabel,
    };
  });
}

export function getCurrentPhaseIndex(
  phases: FocusPhaseDefinition[],
  elapsedSeconds: number
): number {
  let cursor = 0;
  for (let i = 0; i < phases.length; i++) {
    cursor += phases[i].seconds;
    if (elapsedSeconds < cursor) return i;
  }
  return Math.max(0, phases.length - 1);
}

export function parseStartTime(startTime: string): {
  hours: number;
  minutes: number;
} {
  const match = /^(\d{1,2}):(\d{2})$/.exec(startTime.trim());
  const hours = match ? Math.min(23, Math.max(0, Number(match[1]))) : 20;
  const minutes = match ? Math.min(59, Math.max(0, Number(match[2]))) : 0;
  return { hours, minutes };
}

export function getNextSlotDate(
  startTime: string,
  cadence: FocusCadence,
  now = new Date()
): Date {
  const { hours, minutes } = parseStartTime(startTime);

  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(hours, minutes, 0, 0);

    if (
      isValidDayForCadence(candidate.getDay(), cadence) &&
      candidate.getTime() > now.getTime()
    ) {
      return candidate;
    }
  }

  const fallback = new Date(now);
  fallback.setDate(now.getDate() + 1);
  fallback.setHours(hours, minutes, 0, 0);
  return fallback;
}

export function isWithinActiveSlot(
  schedule: FocusScheduleConfig,
  now = new Date()
): boolean {
  if (!isValidDayForCadence(now.getDay(), schedule.cadence)) return false;
  const { hours, minutes } = parseStartTime(schedule.startTime);
  const start = new Date(now);
  start.setHours(hours, minutes, 0, 0);
  const endMs = start.getTime() + schedule.durationMinutes * 60_000;
  return now.getTime() >= start.getTime() && now.getTime() < endMs;
}

export function formatCountdownToSlot(diffMs: number): string {
  const totalMinutes = Math.max(0, Math.ceil(diffMs / 60_000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes <= 1) return "under 1 min";
  return `${minutes} min`;
}

export function formatDisplayTime(startTime: string): string {
  const { hours, minutes } = parseStartTime(startTime);
  const d = new Date();
  d.setHours(hours, minutes, 0, 0);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatUtcIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    const limit = chunks.length === 0 ? 75 : 74; // continuation line adds leading space
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) chunks.push(current);

  return chunks.join("\r\n ");
}

export function buildFocusIcsContent(schedule: FocusScheduleConfig): string {
  const now = new Date();
  const start = getNextSlotDate(schedule.startTime, schedule.cadence, now);
  const end = new Date(start.getTime() + schedule.durationMinutes * 60_000);
  const rrule =
    CADENCE_OPTIONS.find((opt) => opt.value === schedule.cadence)?.rrule ??
    "FREQ=DAILY";

  const cleanTopic = schedule.topic.trim() || "Engineering Practice";
  const summary = `ISEVA Focus Session: ${cleanTopic}`;
  const description = [
    `Dedicated ${schedule.durationMinutes}-minute distraction-free practice session on ${cleanTopic}.`,
    "Flow: Warm-Up Recall -> Core Mental Model -> Guided Practice -> Teach-Back Check -> 1-Sentence Takeaway.",
    "Tip: Open ISEVA right when the reminder rings and finish at the hard stop.",
  ].join("\n");

  const trigger =
    schedule.reminderMinutesBefore > 0
      ? `-PT${schedule.reminderMinutesBefore}M`
      : "PT0S";

  const rawLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ISEVA//Daily Focus Slot//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:ISEVA Focus Sessions",
    "BEGIN:VEVENT",
    `UID:${schedule.calendarUid}@iseva.app`,
    `DTSTAMP:${formatUtcIcsDate(now)}`,
    `DTSTART:${formatUtcIcsDate(start)}`,
    `DTEND:${formatUtcIcsDate(end)}`,
    `RRULE:${rrule}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    `TRIGGER:${trigger}`,
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Time for your ISEVA focus session: ${cleanTopic}`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${rawLines.map(foldIcsLine).join("\r\n")}\r\n`;
}

export function downloadFocusIcs(schedule: FocusScheduleConfig): void {
  const content = buildFocusIcsContent(schedule);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `iseva-focus-session-${schedule.durationMinutes}m.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let sharedAudioCtx: AudioContext | null = null;

export function playStudioChime(kind: "start" | "phase" | "end"): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }

    const ctx = sharedAudioCtx;
    const now = ctx.currentTime;
    const notes =
      kind === "start"
        ? [523.25, 659.25]
        : kind === "phase"
        ? [587.33]
        : [523.25, 659.25, 783.99];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = now + idx * 0.14;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.09, startAt + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.6);
    });
  } catch {
    // Audio playback is optional; ignore browser autoplay restrictions cleanly
  }
}