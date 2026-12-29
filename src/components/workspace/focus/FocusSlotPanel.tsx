"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bell,
  BellOff,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  CADENCE_OPTIONS,
  downloadFocusIcs,
  formatCountdownToSlot,
  formatDisplayTime,
  formatTimerClock,
  getCurrentPhaseIndex,
  getNextSlotDate,
  getScaledPhases,
  isWithinActiveSlot,
  playStudioChime,
} from "@/lib/focusCalendar";
import { readStorage, removeStorage, writeStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type {
  FocusCadence,
  FocusCompletedEntry,
  FocusScheduleConfig,
  MicroContract,
  FocusPhaseDefinition,
} from "@/types/iseva";

const SCHEDULE_KEY = "iseva-focus-schedule";
const TIMER_KEY = "iseva-focus-active-timer";
const HISTORY_KEY = "iseva-focus-history";
const LAST_NOTIFIED_SLOT_KEY = "iseva-focus-last-notified-slot";

const DURATION_OPTIONS = [15, 25, 45];
const REMINDER_OPTIONS = [
  { value: 0, label: "At start time" },
  { value: 5, label: "5 min before" },
  { value: 10, label: "10 min before" },
  { value: 15, label: "15 min before" },
];

type TimerStatus = "idle" | "running" | "paused" | "complete";
type NotifyState = "unsupported" | "default" | "granted" | "denied";

interface StoredTimerState {
  status: TimerStatus;
  durationMinutes: number;
  remainingSeconds: number;
  endsAtMs: number | null;
  topic: string;
}

interface FocusSlotPanelProps {
  activeContract?: MicroContract | null;
  onOpenTutor?: () => void;
  onOpenIncident?: () => void;
  onOpenTeachBack?: () => void;
}

function createDefaultSchedule(defaultTopic: string): FocusScheduleConfig {
  return {
    calendarUid: "iseva-daily-focus-default",
    startTime: "20:00",
    durationMinutes: 25,
    cadence: "daily",
    reminderMinutesBefore: 10,
    topic: defaultTopic || "System Design",
    autoStartPrompt: true,
    soundEnabled: true,
  };
}

export function FocusSlotPanel({
  activeContract = null,
  onOpenTutor,
  onOpenIncident,
  onOpenTeachBack,
}: FocusSlotPanelProps) {
  const [schedule, setSchedule] = useState<FocusScheduleConfig>(() =>
    createDefaultSchedule(activeContract?.skillTitle ?? "System Design")
  );
  const [history, setHistory] = useState<FocusCompletedEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [timerStatus, setTimerStatus] = useState<TimerStatus>("idle");
  const [sessionDurationMin, setSessionDurationMin] = useState(25);
  const [sessionTopic, setSessionTopic] = useState(
    activeContract?.skillTitle ?? "System Design"
  );
  const [remainingSeconds, setRemainingSeconds] = useState(25 * 60);
  const [endsAtMs, setEndsAtMs] = useState<number | null>(null);

  const [focusLockView, setFocusLockView] = useState(false);
  const [takeaway, setTakeaway] = useState("");
  const [takeawaySavedNotice, setTakeawaySavedNotice] = useState(false);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);
  const [notifyState, setNotifyState] = useState<NotifyState>("default");
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const lastPhaseRef = useRef<number>(0);
  const completionFiredRef = useRef<boolean>(false);

  // Hydrate saved schedule, running timer, history & notification status
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;

      const savedSchedule = readStorage<FocusScheduleConfig | null>(
        SCHEDULE_KEY,
        null
      );
      const baseSchedule =
        savedSchedule && typeof savedSchedule.startTime === "string"
          ? {
              ...createDefaultSchedule(
                activeContract?.skillTitle ?? "System Design"
              ),
              ...savedSchedule,
              calendarUid:
                savedSchedule.calendarUid ||
                `iseva-focus-${crypto.randomUUID()}`,
            }
          : {
              ...createDefaultSchedule(
                activeContract?.skillTitle ?? "System Design"
              ),
              calendarUid: `iseva-focus-${crypto.randomUUID()}`,
            };

      setSchedule(baseSchedule);

      const savedHistory = readStorage<FocusCompletedEntry[]>(HISTORY_KEY, []);
      setHistory(Array.isArray(savedHistory) ? savedHistory : []);

      const savedTimer = readStorage<StoredTimerState | null>(TIMER_KEY, null);
      if (savedTimer && savedTimer.status !== "idle") {
        setSessionDurationMin(
          savedTimer.durationMinutes || baseSchedule.durationMinutes
        );
        setSessionTopic(savedTimer.topic || baseSchedule.topic);

        if (savedTimer.status === "running" && savedTimer.endsAtMs) {
          const left = Math.max(
            0,
            Math.ceil((savedTimer.endsAtMs - Date.now()) / 1000)
          );
          if (left <= 0) {
            setRemainingSeconds(0);
            setEndsAtMs(null);
            setTimerStatus("complete");
            completionFiredRef.current = true;
          } else {
            setRemainingSeconds(left);
            setEndsAtMs(savedTimer.endsAtMs);
            setTimerStatus("running");
          }
        } else {
          setRemainingSeconds(
            typeof savedTimer.remainingSeconds === "number"
              ? savedTimer.remainingSeconds
              : baseSchedule.durationMinutes * 60
          );
          setEndsAtMs(null);
          setTimerStatus(savedTimer.status);
        }
      } else {
        setSessionDurationMin(baseSchedule.durationMinutes);
        setSessionTopic(activeContract?.skillTitle || baseSchedule.topic);
        setRemainingSeconds(baseSchedule.durationMinutes * 60);
      }

      if (typeof window !== "undefined" && "Notification" in window) {
        setNotifyState(window.Notification.permission as NotifyState);
      } else {
        setNotifyState("unsupported");
      }

      setNowMs(Date.now());
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [activeContract?.skillTitle]);

  // Persist schedule & history
  useEffect(() => {
    if (!hydrated) return;
    writeStorage<FocusScheduleConfig>(SCHEDULE_KEY, schedule);
  }, [hydrated, schedule]);

  useEffect(() => {
    if (!hydrated) return;
    writeStorage<FocusCompletedEntry[]>(HISTORY_KEY, history);
  }, [hydrated, history]);

  // Persist running/paused timer state so tab switches never reset the clock
  useEffect(() => {
    if (!hydrated) return;
    if (timerStatus === "idle") {
      removeStorage(TIMER_KEY);
      return;
    }
    writeStorage<StoredTimerState>(TIMER_KEY, {
      status: timerStatus,
      durationMinutes: sessionDurationMin,
      remainingSeconds,
      endsAtMs,
      topic: sessionTopic,
    });
  }, [
    hydrated,
    timerStatus,
    sessionDurationMin,
    remainingSeconds,
    endsAtMs,
    sessionTopic,
  ]);

  const sendBrowserNotification = useCallback((title: string, body: string) => {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      window.Notification.permission !== "granted"
    ) {
      return;
    }
    try {
      new window.Notification(title, { body, tag: "iseva-focus-slot" });
    } catch {
      // Some mobile browsers require service workers for constructors
    }
  }, []);

  const activePhases = useMemo(
    () => getScaledPhases(sessionDurationMin),
    [sessionDurationMin]
  );

  // Wall-clock synced countdown ticker
  useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      if (timerStatus === "running" && endsAtMs !== null) {
        const left = Math.max(0, Math.ceil((endsAtMs - currentNow) / 1000));
        setRemainingSeconds(left);

        const totalSec = sessionDurationMin * 60;
        const elapsed = Math.max(0, totalSec - left);
        const phaseIdx = getCurrentPhaseIndex(activePhases, elapsed);

        if (phaseIdx !== lastPhaseRef.current && left > 0) {
          lastPhaseRef.current = phaseIdx;
          if (schedule.soundEnabled) playStudioChime("phase");
        }

        if (left === 0 && !completionFiredRef.current) {
          completionFiredRef.current = true;
          setTimerStatus("complete");
          setEndsAtMs(null);
          if (schedule.soundEnabled) playStudioChime("end");
          sendBrowserNotification(
            "Focus session complete",
            `Hard stop reached for ${sessionTopic}. Capture your 1-sentence takeaway.`
          );
        }
      }
    }, 500);

    return () => window.clearInterval(id);
  }, [
    hydrated,
    timerStatus,
    endsAtMs,
    sessionDurationMin,
    activePhases,
    schedule.soundEnabled,
    sessionTopic,
    sendBrowserNotification,
  ]);

  // Trigger a single browser reminder when the booked daily slot window opens
  useEffect(() => {
    if (!hydrated || nowMs === null || timerStatus !== "idle") return;
    const nowDate = new Date(nowMs);
    if (!isWithinActiveSlot(schedule, nowDate)) return;

    const slotStamp = `${nowDate.toISOString().slice(0, 10)}:${schedule.startTime}`;
    const alreadyNotified = readStorage<string>(LAST_NOTIFIED_SLOT_KEY, "");
    if (alreadyNotified === slotStamp) return;

    writeStorage(LAST_NOTIFIED_SLOT_KEY, slotStamp);
    sendBrowserNotification(
      "Your Focus Slot just started",
      `${schedule.durationMinutes}-minute session on ${activeContract?.skillTitle || schedule.topic}.`
    );
  }, [hydrated, nowMs, timerStatus, schedule, activeContract?.skillTitle, sendBrowserNotification]);

  const handleRequestNotifications = async () => {
    setReminderNotice(null);
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifyState("unsupported");
      setReminderNotice(
        "This browser does not support alerts. Use Add to Calendar for phone and desktop reminders."
      );
      return;
    }

    try {
      const permission = await window.Notification.requestPermission();
      setNotifyState(permission as NotifyState);
      if (permission === "granted") {
        setReminderNotice(
          "Reminders enabled. Keep this tab open for alerts, or add the slot to your calendar for offline reminders."
        );
      } else if (permission === "denied") {
        setReminderNotice(
          "Alerts are blocked in your browser settings. You can allow them from the site lock icon in the address bar."
        );
      }
    } catch {
      setReminderNotice("Could not update reminder permission right now.");
    }
  };

  const handleTestReminder = () => {
    if (schedule.soundEnabled) playStudioChime("start");
    sendBrowserNotification(
      "ISEVA reminder ready",
      `Your ${schedule.durationMinutes}-minute session on ${activeContract?.skillTitle || schedule.topic} is scheduled for ${formatDisplayTime(schedule.startTime)}.`
    );
    setReminderNotice("Test alert sent.");
  };

  const handleDownloadCalendar = () => {
    const exportTopic = activeContract?.skillTitle || schedule.topic;
    downloadFocusIcs({ ...schedule, topic: exportTopic });
    setCalendarNotice(
      "Calendar file downloaded. Open it to add this recurring session to Google, Apple, or Outlook Calendar."
    );
  };

  const startSession = () => {
    const topicToRun =
      activeContract?.skillTitle || schedule.topic.trim() || "System Design";
    const totalSec = schedule.durationMinutes * 60;
    completionFiredRef.current = false;
    lastPhaseRef.current = 0;
    setTakeaway("");
    setTakeawaySavedNotice(false);
    setSessionDurationMin(schedule.durationMinutes);
    setSessionTopic(topicToRun);
    setRemainingSeconds(totalSec);
    setEndsAtMs(Date.now() + totalSec * 1000);
    setTimerStatus("running");
    if (schedule.soundEnabled) playStudioChime("start");
  };

  const pauseSession = () => {
    if (endsAtMs !== null) {
      setRemainingSeconds(
        Math.max(0, Math.ceil((endsAtMs - Date.now()) / 1000))
      );
    }
    setEndsAtMs(null);
    setTimerStatus("paused");
  };

  const resumeSession = () => {
    if (remainingSeconds <= 0) return;
    setEndsAtMs(Date.now() + remainingSeconds * 1000);
    setTimerStatus("running");
    if (schedule.soundEnabled) playStudioChime("start");
  };

  const finishEarly = () => {
    completionFiredRef.current = true;
    setEndsAtMs(null);
    setRemainingSeconds(0);
    setTimerStatus("complete");
    if (schedule.soundEnabled) playStudioChime("end");
  };

  const resetSession = () => {
    completionFiredRef.current = false;
    lastPhaseRef.current = 0;
    setEndsAtMs(null);
    setTimerStatus("idle");
    setFocusLockView(false);
    setTakeaway("");
    setTakeawaySavedNotice(false);
    setSessionDurationMin(schedule.durationMinutes);
    setRemainingSeconds(schedule.durationMinutes * 60);
    removeStorage(TIMER_KEY);
  };

  const handleSaveTakeaway = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = takeaway.trim();
    if (!cleaned) return;

    const entry: FocusCompletedEntry = {
      id: crypto.randomUUID(),
      topic: sessionTopic,
      durationMinutes: sessionDurationMin,
      takeaway: cleaned,
      completedAt: new Date().toISOString(),
    };
    setHistory((prev) => [entry, ...prev].slice(0, 30));
    setTakeaway("");
    setTakeawaySavedNotice(true);
  };

  const handleOpenPhaseTarget = (tab?: FocusPhaseDefinition["targetTab"]) => {
    if (tab === "tutor" && onOpenTutor) onOpenTutor();
    if (tab === "incident" && onOpenIncident) onOpenIncident();
    if (tab === "teach-back" && onOpenTeachBack) onOpenTeachBack();
  };

  const effectiveTopic = activeContract?.skillTitle || schedule.topic;
  const totalSeconds = sessionDurationMin * 60;
  const elapsedSeconds = Math.max(0, totalSeconds - remainingSeconds);
  const progress =
    totalSeconds > 0 ? Math.min(1, Math.max(0, elapsedSeconds / totalSeconds)) : 0;
  const currentPhaseIdx = getCurrentPhaseIndex(activePhases, elapsedSeconds);
  const currentPhase = activePhases[currentPhaseIdx];

  const nowDate = nowMs !== null ? new Date(nowMs) : null;
  const slotLiveNow = nowDate ? isWithinActiveSlot(schedule, nowDate) : false;
  const nextSlotDate = nowDate
    ? getNextSlotDate(schedule.startTime, schedule.cadence, nowDate)
    : null;
  const nextSlotCountdown =
    nowDate && nextSlotDate
      ? formatCountdownToSlot(nextSlotDate.getTime() - nowDate.getTime())
      : null;

  // SVG progress ring geometry
  const ringRadius = 104;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);

  const cadenceShort =
    CADENCE_OPTIONS.find((opt) => opt.value === schedule.cadence)?.shortLabel ??
    "Daily";

  return (
    <div
      className={cn(
        "mx-auto max-w-6xl px-5 py-8 sm:px-8",
        focusLockView ? "max-w-3xl" : "grid gap-6 lg:grid-cols-12"
      )}
    >
      {/* Left: Daily Slot Booking & Calendar / Reminder Controls */}
      {!focusLockView && (
        <section className="flex flex-col gap-5 lg:col-span-5">
          <div className="rounded-3xl border border-hairline bg-surface p-6">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
                <Clock className="h-3.5 w-3.5" />
                Daily Schedule
              </span>
              <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 font-mono text-[10px] uppercase text-muted">
                {cadenceShort}
              </span>
            </div>

            <h1 className="mt-4 text-xl font-bold tracking-tight text-ink">
              Book Your Focus Slot
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Lock one quiet daily window for deliberate practice. When the
              timer ends, stop cleanly and write a single-sentence takeaway.
            </p>

            {/* Live Slot Status */}
            {slotLiveNow && timerStatus === "idle" ? (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-accent/45 bg-accent-soft px-4 py-3">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                    Your slot is live now
                  </p>
                  <p className="text-xs text-ink">
                    {schedule.durationMinutes} min on {effectiveTopic}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startSession}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink hover:bg-accent-strong"
                >
                  Start Now
                </button>
              </div>
            ) : nextSlotCountdown ? (
              <div className="mt-4 flex items-center justify-between rounded-2xl border border-hairline bg-canvas px-4 py-3">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  Next session
                </span>
                <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                  In {nextSlotCountdown} · {formatDisplayTime(schedule.startTime)}
                </span>
              </div>
            ) : null}

            {/* Booking Inputs */}
            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="focus-topic-input"
                  className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
                >
                  Session Focus
                </label>
                {activeContract ? (
                  <div className="mt-1.5 rounded-xl border border-accent/35 bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink">
                    {activeContract.skillTitle}
                  </div>
                ) : (
                  <input
                    id="focus-topic-input"
                    type="text"
                    value={schedule.topic}
                    onChange={(e) =>
                      setSchedule((prev) => ({ ...prev, topic: e.target.value }))
                    }
                    placeholder="e.g., Rate Limiting, SQL Indexing"
                    className="mt-1.5 h-10 w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="focus-time-input"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
                  >
                    Start Time
                  </label>
                  <input
                    id="focus-time-input"
                    type="time"
                    value={schedule.startTime}
                    onChange={(e) =>
                      setSchedule((prev) => ({
                        ...prev,
                        startTime: e.target.value || "20:00",
                      }))
                    }
                    className="mt-1.5 h-10 w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="focus-cadence-select"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
                  >
                    Repeat
                  </label>
                  <select
                    id="focus-cadence-select"
                    value={schedule.cadence}
                    onChange={(e) =>
                      setSchedule((prev) => ({
                        ...prev,
                        cadence: e.target.value as FocusCadence,
                      }))
                    }
                    className="mt-1.5 h-10 w-full rounded-xl border border-hairline bg-canvas px-2.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    {CADENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                  Session Length
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {DURATION_OPTIONS.map((mins) => {
                    const selected = schedule.durationMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          setSchedule((prev) => ({
                            ...prev,
                            durationMinutes: mins,
                          }));
                          if (timerStatus === "idle") {
                            setSessionDurationMin(mins);
                            setRemainingSeconds(mins * 60);
                          }
                        }}
                        className={cn(
                          "h-10 rounded-xl border font-mono text-xs font-semibold transition tabular-nums",
                          selected
                            ? "border-accent bg-accent-soft text-ink"
                            : "border-hairline bg-canvas text-muted hover:text-ink"
                        )}
                      >
                        {mins} min
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="focus-reminder-select"
                  className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted"
                >
                  Calendar Reminder Lead Time
                </label>
                <select
                  id="focus-reminder-select"
                  value={schedule.reminderMinutesBefore}
                  onChange={(e) =>
                    setSchedule((prev) => ({
                      ...prev,
                      reminderMinutesBefore: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 h-10 w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                >
                  {REMINDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Calendar Export + Browser Reminder Actions */}
            <div className="mt-5 space-y-2.5 border-t border-hairline pt-4">
              <button
                type="button"
                onClick={handleDownloadCalendar}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-ink text-xs font-semibold text-canvas transition hover:opacity-90"
              >
                <CalendarPlus className="h-4 w-4" />
                Add to Calendar (.ics)
              </button>

              {calendarNotice && (
                <p className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-[11px] leading-relaxed text-muted">
                  {calendarNotice}
                </p>
              )}

              <div className="flex gap-2">
                {notifyState === "granted" ? (
                  <>
                    <div className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 font-mono text-[11px] font-medium text-[#059669] dark:text-[#34D399]">
                      <Bell className="h-3.5 w-3.5" />
                      Browser alerts on
                    </div>
                    <button
                      type="button"
                      onClick={handleTestReminder}
                      className="h-10 rounded-xl border border-hairline bg-surface-subtle px-3 font-mono text-[11px] font-medium text-ink transition hover:border-accent"
                    >
                      Test Alert
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRequestNotifications()}
                    disabled={notifyState === "unsupported"}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-surface-subtle text-xs font-medium text-ink transition hover:border-accent disabled:opacity-50"
                  >
                    {notifyState === "denied" || notifyState === "unsupported" ? (
                      <BellOff className="h-3.5 w-3.5 text-muted" />
                    ) : (
                      <Bell className="h-3.5 w-3.5 text-accent" />
                    )}
                    {notifyState === "unsupported"
                      ? "Browser alerts unavailable"
                      : notifyState === "denied"
                      ? "Alerts blocked in browser"
                      : "Enable Browser Reminders"}
                  </button>
                )}
              </div>

              {reminderNotice && (
                <p className="rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-[11px] leading-relaxed text-ink">
                  {reminderNotice}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Right: Distraction-Free Focus Timer, Guided Flow & Takeaway */}
      <section
        className={cn(
          "flex flex-col gap-5",
          focusLockView ? "w-full" : "lg:col-span-7"
        )}
      >
        <div className="rounded-3xl border border-hairline bg-surface p-6 sm:p-8">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                {timerStatus === "running"
                  ? "Focus Lock Active"
                  : timerStatus === "paused"
                  ? "Session Paused"
                  : timerStatus === "complete"
                  ? "Hard Stop Reached"
                  : "Ready to Focus"}
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-tight text-ink">
                {timerStatus === "idle" ? effectiveTopic : sessionTopic}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={
                  schedule.soundEnabled ? "Mute session chime" : "Enable session chime"
                }
                onClick={() =>
                  setSchedule((prev) => ({
                    ...prev,
                    soundEnabled: !prev.soundEnabled,
                  }))
                }
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink transition hover:border-accent"
              >
                {schedule.soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-accent" />
                ) : (
                  <VolumeX className="h-4 w-4 text-muted" />
                )}
              </button>

              <button
                type="button"
                aria-label={
                  focusLockView ? "Show schedule panel" : "Expand focus timer"
                }
                onClick={() => setFocusLockView((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-3 font-mono text-[10px] uppercase tracking-wider text-muted transition hover:border-accent hover:text-ink"
              >
                {focusLockView ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Show Schedule
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    Distraction-Free
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Circular Tactile Studio Timer */}
          <div className="mt-8 flex flex-col items-center">
            <div className="relative flex h-60 w-60 items-center justify-center">
              <svg
                className="h-60 w-60 -rotate-90"
                viewBox="0 0 240 240"
                aria-hidden="true"
              >
                <circle
                  cx="120"
                  cy="120"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  className="text-surface-subtle"
                />
                <circle
                  cx="120"
                  cy="120"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className={cn(
                    "transition-all duration-500",
                    timerStatus === "complete"
                      ? "text-[#10B981]"
                      : "text-accent"
                  )}
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-5xl font-bold tracking-tight text-ink tabular-nums">
                  {formatTimerClock(remainingSeconds)}
                </span>
                <span className="mt-2 max-w-40 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                  {timerStatus === "complete"
                    ? "Session Complete"
                    : currentPhase?.label}
                </span>
              </div>
            </div>

            {/* Timer Controls */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
              {timerStatus === "idle" && (
                <button
                  type="button"
                  onClick={startSession}
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-accent px-6 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Start {schedule.durationMinutes}-Min Session
                </button>
              )}

              {timerStatus === "running" && (
                <>
                  <button
                    type="button"
                    onClick={pauseSession}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-5 text-sm font-semibold text-canvas transition hover:opacity-90"
                  >
                    <Pause className="h-4 w-4" />
                    Pause
                  </button>
                  <button
                    type="button"
                    onClick={finishEarly}
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-hairline bg-surface-subtle px-4 text-xs font-medium text-ink transition hover:border-accent"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                    Finish &amp; Log
                  </button>
                </>
              )}

              {timerStatus === "paused" && (
                <>
                  <button
                    type="button"
                    onClick={resumeSession}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={finishEarly}
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-hairline bg-surface-subtle px-4 text-xs font-medium text-ink transition hover:border-accent"
                  >
                    Finish &amp; Log
                  </button>
                  <button
                    type="button"
                    onClick={resetSession}
                    aria-label="Reset timer"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-canvas text-muted transition hover:border-accent hover:text-ink"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </>
              )}

              {timerStatus === "complete" && (
                <button
                  type="button"
                  onClick={resetSession}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-hairline bg-surface-subtle px-4 text-xs font-medium text-ink transition hover:border-accent"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Done · Back to Ready
                </button>
              )}
            </div>
          </div>

          {/* Hard-Stop Wrap-Up & 1-Sentence Takeaway */}
          {timerStatus === "complete" ? (
            <div className="mt-8 rounded-2xl border border-[#10B981]/35 bg-[#10B981]/10 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#059669] dark:text-[#34D399]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Hard stop complete — lock in what stuck.
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink/80">
                Write one sentence summarizing the core idea or mistake you
                caught today. No extra browsing needed.
              </p>

              {takeawaySavedNotice ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#10B981]/30 bg-surface px-4 py-3 text-xs text-ink">
                  <span>
                    Takeaway saved. Next session:{" "}
                    <strong>
                      {cadenceShort} at {formatDisplayTime(schedule.startTime)}
                    </strong>
                    .
                  </span>
                </div>
              ) : (
                <form
                  onSubmit={handleSaveTakeaway}
                  className="mt-3 flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="text"
                    value={takeaway}
                    onChange={(e) => setTakeaway(e.target.value)}
                    placeholder="One crisp takeaway from this session..."
                    className="h-10 flex-1 rounded-xl border border-hairline bg-surface px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!takeaway.trim()}
                    className="h-10 shrink-0 rounded-xl bg-ink px-4 text-xs font-semibold text-canvas transition hover:opacity-90 disabled:opacity-45"
                  >
                    Save Takeaway
                  </button>
                </form>
              )}
            </div>
          ) : (
            /* Guided Session Breakdown */
            <div className="mt-8 border-t border-hairline pt-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                  Session Flow
                </span>
                <span className="font-mono text-[10px] text-muted tabular-nums">
                  {sessionDurationMin} min total
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {activePhases.map((phase, idx) => {
                  const isActive =
                    timerStatus !== "idle" && idx === currentPhaseIdx;
                  const isDone =
                    timerStatus !== "idle" && idx < currentPhaseIdx;
                  const minsLabel =
                    phase.seconds % 60 === 0
                      ? `${phase.seconds / 60}m`
                      : `${(phase.seconds / 60).toFixed(1)}m`;

                  return (
                    <div
                      key={phase.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition",
                        isActive
                          ? "border-accent/50 bg-accent-soft/60"
                          : isDone
                          ? "border-hairline bg-canvas/50 opacity-65"
                          : "border-hairline bg-canvas"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-muted tabular-nums">
                            0{idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-ink">
                            {phase.label}
                          </span>
                          <span className="rounded border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted tabular-nums">
                            {minsLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 pl-6 text-[11px] text-muted">
                          {phase.description}
                        </p>
                      </div>

                      {phase.targetTab && phase.targetLabel && (
                        <button
                          type="button"
                          onClick={() => handleOpenPhaseTarget(phase.targetTab)}
                          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 font-mono text-[10px] uppercase tracking-wider text-ink transition hover:border-accent"
                        >
                          {phase.targetLabel}
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Completed Session Log */}
        {!focusLockView && history.length > 0 && (
          <div className="rounded-3xl border border-hairline bg-surface p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                Recent Takeaways ({history.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setHistory([]);
                  removeStorage(HISTORY_KEY);
                }}
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-muted hover:text-ink"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {history.slice(0, 6).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-hairline bg-canvas px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted">
                    <span className="font-semibold uppercase text-ink">
                      {entry.topic} · {entry.durationMinutes}m
                    </span>
                    <span className="tabular-nums">
                      {new Date(entry.completedAt).toLocaleDateString([], {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink/90">
                    {entry.takeaway}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}