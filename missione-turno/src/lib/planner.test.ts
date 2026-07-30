import { describe, expect, it } from 'vitest';
import {
  calculateStreak,
  carryIncompleteTasks,
  completion,
  createDay,
  createInitialData,
  deadlineFor,
  formatRemaining,
  hasFailed,
  hydrateData,
  shouldSendMissionNudge,
  shouldTriggerFailAlarm,
} from './planner';

describe('planner', () => {
  it('calcola il progresso giornaliero', () => {
    const day = createDay('2026-07-27', '17:30');
    day.tasks = [
      {
        id: '1',
        title: 'Prima',
        priority: 'media',
        completed: true,
        createdAt: '',
      },
      {
        id: '2',
        title: 'Seconda',
        priority: 'alta',
        completed: false,
        createdAt: '',
      },
    ];
    expect(completion(day)).toEqual({ total: 2, done: 1, percentage: 50 });
  });

  it('crea la scadenza usando l’orario del turno', () => {
    const deadline = deadlineFor('2026-07-27', '17:30');
    expect(deadline?.getFullYear()).toBe(2026);
    expect(deadline?.getMonth()).toBe(6);
    expect(deadline?.getDate()).toBe(27);
    expect(deadline?.getHours()).toBe(17);
    expect(deadline?.getMinutes()).toBe(30);
  });

  it('formatta correttamente il tempo restante', () => {
    expect(formatRemaining(90 * 60_000)).toBe('1 h 30 min');
    expect(formatRemaining(-1)).toBe('Turno terminato');
  });

  it('calcola la serie consecutiva fino a ieri se oggi non è completo', () => {
    const day25 = createDay('2026-07-25');
    const day26 = createDay('2026-07-26');
    const day27 = createDay('2026-07-27');
    day25.perfect = true;
    day26.perfect = true;
    expect(
      calculateStreak(
        {
          '2026-07-25': day25,
          '2026-07-26': day26,
          '2026-07-27': day27,
        },
        new Date(2026, 6, 27),
      ),
    ).toBe(2);
  });

  it('segna GAME OVER quando il turno è finito e restano attività incomplete', () => {
    const day = createDay('2026-07-27', '17:30');
    day.tasks = [
      {
        id: '1',
        title: 'Da completare',
        priority: 'alta',
        completed: false,
        createdAt: '',
      },
    ];
    expect(hasFailed(day, new Date(2026, 6, 27, 17, 31))).toBe(true);
    expect(hasFailed(day, new Date(2026, 6, 27, 17, 30))).toBe(false);
    expect(hasFailed(day, new Date(2026, 6, 27, 17, 30, 59))).toBe(false);
    expect(hasFailed(day, new Date(2026, 6, 27, 17, 29))).toBe(false);
  });

  it('attiva l’allarme esattamente un minuto dopo la scadenza', () => {
    const day = createDay('2026-07-27', '19:13');
    day.tasks = [
      {
        id: '1',
        title: 'Da completare',
        priority: 'media',
        completed: false,
        createdAt: '',
      },
    ];

    expect(
      shouldTriggerFailAlarm(day, new Date(2026, 6, 27, 19, 13, 59)),
    ).toBe(false);
    expect(
      shouldTriggerFailAlarm(day, new Date(2026, 6, 27, 19, 14, 0)),
    ).toBe(true);

    day.alarmDismissed = true;
    expect(
      shouldTriggerFailAlarm(day, new Date(2026, 6, 27, 19, 14, 0)),
    ).toBe(false);
  });

  it('invia i popup ricorrenti alla frequenza configurata', () => {
    const day = createDay('2026-07-28', '17:30');
    day.tasks = [
      {
        id: '1',
        title: 'Da completare',
        priority: 'media',
        completed: false,
        createdAt: '2026-07-28T09:00:00.000+02:00',
      },
    ];

    expect(
      shouldSendMissionNudge(day, new Date('2026-07-28T09:29:59.000+02:00'), 30),
    ).toBe(false);
    expect(
      shouldSendMissionNudge(day, new Date('2026-07-28T09:30:00.000+02:00'), 30),
    ).toBe(true);

    day.lastMissionNudgeAt = '2026-07-28T09:30:00.000+02:00';
    expect(
      shouldSendMissionNudge(day, new Date('2026-07-28T09:45:00.000+02:00'), 30),
    ).toBe(false);
    expect(
      shouldSendMissionNudge(day, new Date('2026-07-28T10:00:00.000+02:00'), 30),
    ).toBe(true);
    expect(
      shouldSendMissionNudge(day, new Date('2026-07-28T17:30:00.000+02:00'), 30),
    ).toBe(false);
  });

  it('riporta nel giorno successivo solo le attività incomplete', () => {
    const previous = createDay('2026-07-27', '19:13');
    previous.tasks = [
      {
        id: 'incompleta',
        title: 'Da riportare',
        priority: 'alta',
        completed: false,
        createdAt: 'prima',
      },
      {
        id: 'completa',
        title: 'Già conclusa',
        priority: 'bassa',
        completed: true,
        createdAt: 'prima',
        completedAt: '2026-07-27T18:00:00.000Z',
      },
    ];

    const carried = carryIncompleteTasks(
      previous,
      () => 'nuovo-id',
      '2026-07-28T08:00:00.000Z',
    );

    expect(carried).toEqual([
      {
        id: 'nuovo-id',
        title: 'Da riportare',
        priority: 'alta',
        completed: false,
        createdAt: '2026-07-28T08:00:00.000Z',
        completedAt: undefined,
        carriedFrom: '2026-07-27',
      },
    ]);
  });

  it('migra i dati precedenti e riattiva l’allarme GAME OVER', () => {
    const initial = createInitialData();
    const today = Object.keys(initial.days)[0];
    const day = initial.days[today];
    day.shiftEnd = '00:00';
    day.tasks = [
      {
        id: '1',
        title: 'Incompleta',
        priority: 'alta',
        completed: false,
        createdAt: '',
      },
    ];
    day.alarmDismissed = true;
    day.alarmTriggeredAt = new Date().toISOString();

    initial.settings.carryIncomplete = false;
    const migrated = hydrateData({ ...initial, version: 4 });
    expect(migrated.version).toBe(5);
    expect(migrated.settings.carryIncomplete).toBe(true);
    expect(migrated.settings.periodicReminderMinutes).toBe(30);
    expect(migrated.days[today].alarmDismissed).toBe(false);
    expect(migrated.days[today].alarmTriggeredAt).toBeUndefined();
  });
});
