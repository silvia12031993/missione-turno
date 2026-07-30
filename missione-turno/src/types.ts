export type Priority = 'bassa' | 'media' | 'alta';

export interface MissionTask {
  id: string;
  title: string;
  priority: Priority;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
  carriedFrom?: string;
}

export interface DayRecord {
  date: string;
  shiftEnd: string;
  tasks: MissionTask[];
  celebrated: boolean;
  perfect: boolean;
  completedAt?: string;
  alarmTriggeredAt?: string;
  alarmDismissed: boolean;
  nextAlarmAt?: string;
  sentReminders: number[];
  lastMissionNudgeAt?: string;
}

export interface AppSettings {
  notifications: boolean;
  sounds: boolean;
  launchOnStartup: boolean;
  carryIncomplete: boolean;
  reminderMinutes: number[];
  periodicReminderMinutes: number;
}

export interface AppData {
  version: 5;
  days: Record<string, DayRecord>;
  settings: AppSettings;
}
