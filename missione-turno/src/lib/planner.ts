import type { AppData, DayRecord, MissionTask } from '../types';

export const DEFAULT_SHIFT_END = '';
export const FAIL_DELAY_MS = 60_000;

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createDay(date: string, shiftEnd = DEFAULT_SHIFT_END): DayRecord {
  return {
    date,
    shiftEnd,
    tasks: [],
    celebrated: false,
    perfect: false,
    alarmDismissed: false,
    sentReminders: [],
  };
}

export function createInitialData(): AppData {
  const today = localDateKey();
  return {
    version: 5,
    days: {
      [today]: createDay(today),
    },
    settings: {
      notifications: true,
      sounds: true,
      launchOnStartup: false,
      carryIncomplete: true,
      reminderMinutes: [60, 30, 10],
      periodicReminderMinutes: 30,
    },
  };
}

export function hydrateData(value: unknown): AppData {
  if (!value || typeof value !== 'object') return createInitialData();
  const candidate = value as Partial<AppData>;
  const defaults = createInitialData();
  const savedDays =
    candidate.days && typeof candidate.days === 'object'
      ? candidate.days
      : defaults.days;
  const days = { ...savedDays };

  // Le versioni precedenti potevano conservare un allarme già chiuso o
  // attivato. Al primo avvio della versione 5 il giorno corrente viene sempre
  // riarmato se contiene missioni incomplete, anche prima della scadenza.
  if (candidate.version !== 5) {
    const today = localDateKey();
    const currentDay = days[today];
    if (
      currentDay?.shiftEnd &&
      currentDay.tasks.some((task) => !task.completed)
    ) {
      days[today] = {
        ...currentDay,
        alarmTriggeredAt: undefined,
        alarmDismissed: false,
        nextAlarmAt: undefined,
      };
    }
  }

  return {
    version: 5,
    days,
    settings: {
      ...defaults.settings,
      ...(candidate.settings || {}),
      carryIncomplete: true,
      periodicReminderMinutes: [15, 30, 60].includes(
        candidate.settings?.periodicReminderMinutes ?? 0,
      )
        ? candidate.settings?.periodicReminderMinutes ?? 30
        : defaults.settings.periodicReminderMinutes,
      reminderMinutes: Array.isArray(candidate.settings?.reminderMinutes)
        ? candidate.settings.reminderMinutes.filter(
            (item): item is number => typeof item === 'number' && item > 0,
          )
        : defaults.settings.reminderMinutes,
    },
  };
}

export function carryIncompleteTasks(
  previousDay: DayRecord,
  makeId: () => string,
  createdAt = new Date().toISOString(),
): MissionTask[] {
  return previousDay.tasks
    .filter((task) => !task.completed)
    .map((task) => ({
      ...task,
      id: makeId(),
      completed: false,
      createdAt,
      completedAt: undefined,
      carriedFrom: previousDay.date,
    }));
}

export function deadlineFor(dateKey: string, time: string): Date | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  if (
    [year, month, day, hours, minutes].some(Number.isNaN) ||
    hours > 23 ||
    minutes > 59
  ) {
    return null;
  }
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

export function completion(day: DayRecord): {
  total: number;
  done: number;
  percentage: number;
} {
  const total = day.tasks.length;
  const done = day.tasks.filter((task) => task.completed).length;
  return {
    total,
    done,
    percentage: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

export function hasFailed(day: DayRecord, now = new Date()): boolean {
  const progress = completion(day);
  const deadline = deadlineFor(day.date, day.shiftEnd);
  return (
    progress.total > 0 &&
    progress.done < progress.total &&
    Boolean(deadline && deadline.getTime() + FAIL_DELAY_MS <= now.getTime())
  );
}

export function shouldTriggerFailAlarm(
  day: DayRecord,
  now = new Date(),
): boolean {
  const snoozeWaiting =
    day.nextAlarmAt && new Date(day.nextAlarmAt).getTime() > now.getTime();
  return hasFailed(day, now) && !day.alarmDismissed && !snoozeWaiting;
}

export function shouldSendMissionNudge(
  day: DayRecord,
  now = new Date(),
  intervalMinutes = 30,
): boolean {
  if (intervalMinutes <= 0 || !day.shiftEnd) return false;

  const deadline = deadlineFor(day.date, day.shiftEnd);
  const incompleteTasks = day.tasks.filter((task) => !task.completed);
  if (
    !deadline ||
    incompleteTasks.length === 0 ||
    now.getTime() >= deadline.getTime()
  ) {
    return false;
  }

  const lastNudge = day.lastMissionNudgeAt
    ? new Date(day.lastMissionNudgeAt).getTime()
    : Number.NaN;
  const taskAnchors = incompleteTasks
    .map((task) => new Date(task.createdAt).getTime())
    .filter(Number.isFinite);
  const [year, month, date] = day.date.split('-').map(Number);
  const dayStart = new Date(year, month - 1, date).getTime();
  const anchor = Number.isFinite(lastNudge)
    ? lastNudge
    : taskAnchors.length > 0
      ? Math.min(...taskAnchors)
      : dayStart;

  return now.getTime() - anchor >= intervalMinutes * 60_000;
}

export function calculateStreak(
  days: Record<string, DayRecord>,
  from = new Date(),
): number {
  let cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let streak = 0;
  const today = days[localDateKey(cursor)];

  if (!today?.perfect) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (days[localDateKey(cursor)]?.perfect) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function formatRemaining(milliseconds: number): string {
  if (milliseconds <= 0) return 'Turno terminato';
  const totalMinutes = Math.ceil(milliseconds / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

export function previousDateKey(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() - 1);
  return localDateKey(date);
}
