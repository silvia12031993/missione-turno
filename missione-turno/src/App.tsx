import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  calculateStreak,
  carryIncompleteTasks,
  completion,
  createDay,
  createInitialData,
  deadlineFor,
  FAIL_DELAY_MS,
  formatRemaining,
  hasFailed,
  hydrateData,
  localDateKey,
  previousDateKey,
  shouldSendMissionNudge,
  shouldTriggerFailAlarm,
} from './lib/planner';
import packageInfo from '../package.json';
import type {
  AppData,
  DayRecord,
  MissionTask,
  Priority,
} from './types';

const STORAGE_KEY = 'missione-turno:data:v1';

type ViewName = 'oggi' | 'storico' | 'impostazioni';

const characters = {
  brio: {
    name: 'Brio',
    image: './assets/brio.png',
  },
  focus: {
    name: 'Focus',
    image: './assets/focus.png',
  },
  tic: {
    name: 'Tic',
    image: './assets/tic.png',
  },
  nuvola: {
    name: 'Nuvola',
    image: './assets/nuvola.png',
  },
  relax: {
    name: 'Relax',
    image: './assets/relax.png',
  },
} as const;

type CharacterKey = keyof typeof characters;

function loadData(): AppData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? hydrateData(JSON.parse(saved)) : createInitialData();
  } catch {
    return createInitialData();
  }
}

function id(): string {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function italianDate(dateKey: string, long = true): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat('it-IT', {
    weekday: long ? 'long' : undefined,
    day: 'numeric',
    month: long ? 'long' : 'short',
    year: long ? undefined : 'numeric',
  }).format(new Date(year, month - 1, day));
}

function playSuccessSound(enabled: boolean) {
  if (!enabled) return;
  const AudioContextClass =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) return;
  const context = new AudioContextClass();
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, context.currentTime + index * 0.12);
    gain.gain.exponentialRampToValueAtTime(
      0.2,
      context.currentTime + index * 0.12 + 0.02,
    );
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      context.currentTime + index * 0.12 + 0.35,
    );
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(context.currentTime + index * 0.12);
    oscillator.stop(context.currentTime + index * 0.12 + 0.38);
  });
}

function playAlarmSound(enabled: boolean) {
  if (!enabled) return;
  const AudioContextClass =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) return;
  const context = new AudioContextClass();
  [0, 0.42, 0.84].forEach((offset) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(660, context.currentTime + offset);
    oscillator.frequency.linearRampToValueAtTime(
      880,
      context.currentTime + offset + 0.18,
    );
    gain.gain.setValueAtTime(0.0001, context.currentTime + offset);
    gain.gain.exponentialRampToValueAtTime(
      0.22,
      context.currentTime + offset + 0.03,
    );
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      context.currentTime + offset + 0.34,
    );
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(context.currentTime + offset);
    oscillator.stop(context.currentTime + offset + 0.36);
  });
}

function App() {
  const [data, setData] = useState<AppData>(loadData);
  const [view, setView] = useState<ViewName>('oggi');
  const [now, setNow] = useState(new Date());
  const [taskTitle, setTaskTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('media');
  const [showCelebration, setShowCelebration] = useState(false);
  const [showAlarm, setShowAlarm] = useState(false);
  const [showMissionNudge, setShowMissionNudge] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [toast, setToast] = useState('');
  const alarmIntervalRef = useRef<number | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);
  const alarmPlayedThisSessionRef = useRef<string | null>(null);

  const todayKey = localDateKey(now);
  const today =
    data.days[todayKey] ||
    createDay(todayKey, data.days[previousDateKey(todayKey)]?.shiftEnd || '');
  const progress = completion(today);
  const deadline = deadlineFor(todayKey, today.shiftEnd);
  const remainingMilliseconds = deadline
    ? deadline.getTime() - now.getTime()
    : null;
  const failAtLabel = deadline
    ? new Date(deadline.getTime() + FAIL_DELAY_MS).toLocaleTimeString('it-IT', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  const isOverdue =
    remainingMilliseconds !== null && remainingMilliseconds <= 0;
  const incomplete = today.tasks.filter((task) => !task.completed);
  const failedToday = hasFailed(today, now);
  const inFailGracePeriod =
    remainingMilliseconds !== null &&
    remainingMilliseconds <= 0 &&
    remainingMilliseconds > -FAIL_DELAY_MS &&
    incomplete.length > 0;
  const streak = calculateStreak(data.days, now);

  const updateToday = useCallback(
    (updater: (day: DayRecord) => DayRecord) => {
      setData((current) => {
        const currentDay =
          current.days[todayKey] ||
          createDay(
            todayKey,
            current.days[previousDateKey(todayKey)]?.shiftEnd || '',
          );
        return {
          ...current,
          days: {
            ...current.days,
            [todayKey]: updater(currentDay),
          },
        };
      });
    },
    [todayKey],
  );

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data]);

  useEffect(() => {
    window.missioneTurnoDesktop?.getLaunchOnStartup().then((enabled) => {
      setData((current) => {
        if (current.settings.launchOnStartup === enabled) return current;
        return {
          ...current,
          settings: { ...current.settings, launchOnStartup: enabled },
        };
      });
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const revealMissionNudge = useCallback(() => {
    setShowMissionNudge(true);
    if (nudgeTimerRef.current) {
      window.clearTimeout(nudgeTimerRef.current);
    }
    nudgeTimerRef.current = window.setTimeout(() => {
      setShowMissionNudge(false);
      nudgeTimerRef.current = null;
    }, 10_000);
  }, []);

  useEffect(() => {
    setData((current) => {
      if (current.days[todayKey]) return current;
      const previousKey = previousDateKey(todayKey);
      const previous = current.days[previousKey];
      const newDay = createDay(todayKey, previous?.shiftEnd || '');

      if (previous) {
        newDay.tasks = carryIncompleteTasks(previous, id);
      }

      return {
        ...current,
        days: {
          ...current.days,
          [todayKey]: newDay,
        },
      };
    });
  }, [todayKey]);

  useEffect(() => {
    if (
      progress.total > 0 &&
      progress.done === progress.total &&
      !today.celebrated
    ) {
      updateToday((day) => ({
        ...day,
        celebrated: true,
        perfect: true,
        completedAt: new Date().toISOString(),
        alarmDismissed: true,
        nextAlarmAt: undefined,
      }));
      setShowAlarm(false);
      setShowMissionNudge(false);
      setShowCelebration(true);
      playSuccessSound(data.settings.sounds);
      window.missioneTurnoDesktop?.stopFlash();
      if (data.settings.notifications) {
        window.missioneTurnoDesktop?.notify({
          title: 'Missione compiuta! 🎉',
          body: 'Hai completato tutte le attività di oggi. Brio e Relax stanno festeggiando!',
        });
      }
    }
  }, [
    data.settings.notifications,
    data.settings.sounds,
    progress.done,
    progress.total,
    today.celebrated,
    updateToday,
  ]);

  const startAlarm = useCallback(() => {
    setShowAlarm(true);
    playAlarmSound(data.settings.sounds);
    if (alarmIntervalRef.current) {
      window.clearInterval(alarmIntervalRef.current);
    }
    alarmIntervalRef.current = window.setInterval(
      () => playAlarmSound(data.settings.sounds),
      6_000,
    );
  }, [data.settings.sounds]);

  const stopAlarm = useCallback(() => {
    if (alarmIntervalRef.current) {
      window.clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
    window.missioneTurnoDesktop?.stopFlash();
  }, []);

  useEffect(() => {
    return () => {
      if (alarmIntervalRef.current) {
        window.clearInterval(alarmIntervalRef.current);
      }
      if (nudgeTimerRef.current) {
        window.clearTimeout(nudgeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (
      !deadline ||
      incomplete.length === 0 ||
      progress.total === 0 ||
      !today.shiftEnd
    ) {
      return;
    }

    const milliseconds = deadline.getTime() - now.getTime();
    const dueReminders = data.settings.reminderMinutes
      .slice()
      .sort((a, b) => b - a)
      .filter(
        (minutes) =>
          milliseconds > 0 &&
          milliseconds <= minutes * 60_000 &&
          !today.sentReminders.includes(minutes),
      );

    if (
      data.settings.notifications &&
      dueReminders.length > 0 &&
      milliseconds > 0
    ) {
      const reminder = dueReminders[dueReminders.length - 1];
      const reminderSentAt = now.toISOString();
      revealMissionNudge();
      window.missioneTurnoDesktop?.notify({
        title: `Tic: mancano ${reminder} minuti!`,
        body: `Hai ancora ${incomplete.length} ${
          incomplete.length === 1 ? 'missione' : 'missioni'
        } da completare entro le ${today.shiftEnd}.`,
      });
      updateToday((day) => ({
        ...day,
        sentReminders: [...new Set([...day.sentReminders, ...dueReminders])],
        lastMissionNudgeAt: reminderSentAt,
      }));
      return;
    }

    if (
      data.settings.notifications &&
      milliseconds > 0 &&
      shouldSendMissionNudge(
        today,
        now,
        data.settings.periodicReminderMinutes,
      )
    ) {
      const reminderSentAt = now.toISOString();
      revealMissionNudge();
      window.missioneTurnoDesktop?.notify({
        title: 'Tic: le missioni ti aspettano! 🎯',
        body: `Hai ancora ${incomplete.length} ${
          incomplete.length === 1 ? 'missione' : 'missioni'
        } da completare entro le ${today.shiftEnd}.`,
      });
      updateToday((day) => ({
        ...day,
        lastMissionNudgeAt: reminderSentAt,
      }));
      return;
    }

    const alarmSignature = `${today.date}|${today.shiftEnd}|${incomplete
      .map((task) => task.id)
      .sort()
      .join(',')}`;
    const shouldTrigger =
      shouldTriggerFailAlarm(today, now) &&
      alarmPlayedThisSessionRef.current !== alarmSignature;

    if (shouldTrigger) {
      const triggerId = new Date().toISOString();
      updateToday((day) => ({
        ...day,
        alarmTriggeredAt: triggerId,
        nextAlarmAt: undefined,
      }));
      alarmPlayedThisSessionRef.current = alarmSignature;
      setShowMissionNudge(false);
      startAlarm();
      window.missioneTurnoDesktop?.alarm({
        title: 'GAME OVER 😵 — giornata non completata',
        body: `Il turno è terminato. Restano ${incomplete.length} ${
          incomplete.length === 1 ? 'missione incompleta' : 'missioni incomplete'
        }.`,
      });
    }
  }, [
    data.settings.notifications,
    data.settings.periodicReminderMinutes,
    data.settings.reminderMinutes,
    deadline,
    incomplete.length,
    now,
    progress.total,
    revealMissionNudge,
    startAlarm,
    today.alarmDismissed,
    today.alarmTriggeredAt,
    today.nextAlarmAt,
    today.lastMissionNudgeAt,
    today.sentReminders,
    today.shiftEnd,
    updateToday,
  ]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3_000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const characterState = useMemo<{
    key: CharacterKey;
    message: string;
  }>(() => {
    if (!today.shiftEnd) {
      return {
        key: 'focus',
        message: 'Prima missione: dimmi a che ora finisce il tuo turno.',
      };
    }
    if (progress.total === 0) {
      return {
        key: 'focus',
        message: 'Scriviamo le missioni di oggi. Una alla volta, senza stress.',
      };
    }
    if (progress.done === progress.total) {
      return {
        key: 'relax',
        message: 'Tutto fatto! Ora puoi davvero staccare.',
      };
    }
    if (failedToday) {
      return {
        key: 'nuvola',
        message: `Il turno è finito: ci sono ancora ${incomplete.length} missioni.`,
      };
    }
    if (inFailGracePeriod) {
      return {
        key: 'tic',
        message: 'Ultimo minuto! Completa la missione prima del GAME OVER.',
      };
    }
    if (
      remainingMilliseconds !== null &&
      remainingMilliseconds <= 30 * 60_000
    ) {
      return {
        key: 'tic',
        message: `Ultimo sprint! Restano ${formatRemaining(
          remainingMilliseconds,
        )}.`,
      };
    }
    if (progress.percentage >= 50) {
      return {
        key: 'brio',
        message: `Sei al ${progress.percentage}%: ottimo ritmo!`,
      };
    }
    return {
      key: 'focus',
      message: 'Scegli una missione e iniziamo da quella.',
    };
  }, [
    incomplete.length,
    failedToday,
    inFailGracePeriod,
    isOverdue,
    progress.done,
    progress.percentage,
    progress.total,
    remainingMilliseconds,
    today.shiftEnd,
  ]);

  function addTask(event: FormEvent) {
    event.preventDefault();
    const title = taskTitle.trim();
    if (!title) return;

    const task: MissionTask = {
      id: id(),
      title,
      priority,
      completed: false,
      createdAt: new Date().toISOString(),
    };

    updateToday((day) => ({
      ...day,
      tasks: [...day.tasks, task],
      celebrated: false,
      perfect: false,
      completedAt: undefined,
      alarmTriggeredAt: undefined,
      alarmDismissed: false,
      nextAlarmAt: undefined,
    }));
    alarmPlayedThisSessionRef.current = null;
    setTaskTitle('');
  }

  function toggleTask(taskId: string) {
    const taskWasCompleted = Boolean(
      today.tasks.find((task) => task.id === taskId)?.completed,
    );
    updateToday((day) => {
      const tasks = day.tasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              completed: !task.completed,
              completedAt: !task.completed
                ? new Date().toISOString()
                : undefined,
            }
          : task,
      );
      const allComplete =
        tasks.length > 0 && tasks.every((task) => task.completed);
      return {
        ...day,
        tasks,
        celebrated: allComplete ? day.celebrated : false,
        perfect: allComplete ? day.perfect : false,
        completedAt: allComplete ? day.completedAt : undefined,
        alarmTriggeredAt:
          allComplete || !taskWasCompleted
            ? day.alarmTriggeredAt
            : undefined,
        alarmDismissed: allComplete
          ? true
          : taskWasCompleted
            ? false
            : day.alarmDismissed,
        nextAlarmAt: taskWasCompleted ? undefined : day.nextAlarmAt,
      };
    });
    if (taskWasCompleted) {
      alarmPlayedThisSessionRef.current = null;
    }
  }

  function deleteTask(taskId: string) {
    updateToday((day) => {
      const tasks = day.tasks.filter((task) => task.id !== taskId);
      return {
        ...day,
        tasks,
        celebrated: false,
        perfect: false,
        completedAt: undefined,
        alarmDismissed: tasks.length === 0 ? true : day.alarmDismissed,
      };
    });
  }

  function beginEdit(task: MissionTask) {
    setEditingId(task.id);
    setEditingTitle(task.title);
  }

  function saveEdit(taskId: string) {
    const title = editingTitle.trim();
    if (title) {
      updateToday((day) => ({
        ...day,
        tasks: day.tasks.map((task) =>
          task.id === taskId ? { ...task, title } : task,
        ),
      }));
    }
    setEditingId(null);
    setEditingTitle('');
  }

  function changeShiftEnd(time: string) {
    stopAlarm();
    setShowAlarm(false);
    alarmPlayedThisSessionRef.current = null;
    updateToday((day) => ({
      ...day,
      shiftEnd: time,
      sentReminders: [],
      alarmTriggeredAt: undefined,
      alarmDismissed: false,
      nextAlarmAt: undefined,
    }));
  }

  function snoozeAlarm() {
    stopAlarm();
    setShowAlarm(false);
    updateToday((day) => ({
      ...day,
      nextAlarmAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      alarmDismissed: false,
    }));
    alarmPlayedThisSessionRef.current = null;
    setToast('Tic tornerà tra 5 minuti.');
  }

  function dismissAlarm() {
    stopAlarm();
    setShowAlarm(false);
    updateToday((day) => ({
      ...day,
      alarmDismissed: true,
      nextAlarmAt: undefined,
    }));
  }

  async function toggleLaunchOnStartup(enabled: boolean) {
    const confirmed =
      (await window.missioneTurnoDesktop?.setLaunchOnStartup(enabled)) ??
      enabled;
    setData((current) => ({
      ...current,
      settings: { ...current.settings, launchOnStartup: confirmed },
    }));
  }

  async function saveBackup() {
    const payload = JSON.stringify(data, null, 2);
    if (window.missioneTurnoDesktop) {
      const result = await window.missioneTurnoDesktop.saveBackup(payload);
      if (!result.canceled) setToast('Backup salvato correttamente.');
      return;
    }

    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `missione-turno-backup-${todayKey}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function restoreBackup() {
    try {
      if (!window.missioneTurnoDesktop) return;
      const result = await window.missioneTurnoDesktop.loadBackup();
      if (result.canceled || !result.content) return;
      const restored = hydrateData(JSON.parse(result.content));
      setData(restored);
      setToast('Backup ripristinato.');
    } catch {
      setToast('Il file selezionato non è un backup valido.');
    }
  }

  function resetData() {
    if (
      window.confirm(
        'Vuoi davvero cancellare tutte le attività e le statistiche? Questa operazione non può essere annullata.',
      )
    ) {
      const fresh = createInitialData();
      setData(fresh);
      setView('oggi');
      setToast('Dati cancellati.');
    }
  }

  const sortedTasks = useMemo(
    () =>
      [...today.tasks].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const rank: Record<Priority, number> = {
          alta: 0,
          media: 1,
          bassa: 2,
        };
        return rank[a.priority] - rank[b.priority];
      }),
    [today.tasks],
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button
          className="brand"
          type="button"
          onClick={() => setView('oggi')}
          aria-label="Vai a Oggi"
        >
          <img src="./assets/app-icon.png" alt="" />
          <span>
            <strong>Missione</strong>
            <em>Turno</em>
          </span>
        </button>

        <nav aria-label="Navigazione principale">
          <button
            className={view === 'oggi' ? 'active' : ''}
            type="button"
            onClick={() => setView('oggi')}
          >
            <span className="nav-icon">✓</span>
            Oggi
          </button>
          <button
            className={view === 'storico' ? 'active' : ''}
            type="button"
            onClick={() => setView('storico')}
          >
            <span className="nav-icon">▦</span>
            Storico
          </button>
          <button
            className={view === 'impostazioni' ? 'active' : ''}
            type="button"
            onClick={() => setView('impostazioni')}
          >
            <span className="nav-icon">⚙</span>
            Impostazioni
          </button>
        </nav>

        <div className="streak-card">
          <div className="streak-flame">🔥</div>
          <div>
            <strong>{streak}</strong>
            <span>{streak === 1 ? 'giorno di fila' : 'giorni di fila'}</span>
          </div>
        </div>

        <div className="local-note">
          <div>
            <span>●</span>
            Dati salvati solo su questo PC
          </div>
          <small>Versione {packageInfo.version}</small>
        </div>
      </aside>

      <main className="main-content">
        {view === 'oggi' && (
          <>
            <header className="page-header">
              <div>
                <span className="eyebrow">LA TUA CENTRALE DELLE MISSIONI</span>
                <h1>Ciao! Pronti per oggi?</h1>
                <p>{italianDate(todayKey)}</p>
              </div>
              <div className="header-clock">
                <span>
                  {now.toLocaleTimeString('it-IT', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <small>ora attuale</small>
              </div>
            </header>

            <section className="hero-grid">
              <article className="progress-card">
                <div
                  className={`progress-ring ${failedToday ? 'failed' : ''}`}
                  style={
                    {
                      '--progress': failedToday
                        ? '360deg'
                        : `${progress.percentage * 3.6}deg`,
                    } as React.CSSProperties
                  }
                  aria-label={
                    failedToday
                      ? 'GAME OVER, giornata non completata'
                      : `${progress.percentage}% completato`
                  }
                >
                  <div>
                    <strong>
                      {failedToday ? (
                        <>
                          GAME
                          <br />
                          OVER
                        </>
                      ) : (
                        `${progress.percentage}%`
                      )}
                    </strong>
                    <span>{failedToday ? '😵 giornata finita' : 'completato'}</span>
                  </div>
                </div>
                <div className="progress-copy">
                  <span className="card-kicker">PROGRESSO DI OGGI</span>
                  <h2>
                    {failedToday
                      ? 'Giornata non completata'
                      : progress.total === 0
                      ? 'Prepariamo la giornata'
                      : progress.done === progress.total
                        ? 'Missione compiuta!'
                        : `${progress.done} di ${progress.total} missioni`}
                  </h2>
                  <p>
                    {failedToday
                      ? `${incomplete.length} ${
                          incomplete.length === 1
                            ? 'missione è rimasta incompleta.'
                            : 'missioni sono rimaste incomplete.'
                        }`
                      : progress.total === 0
                      ? 'Aggiungi la prima attività e dai il via alla squadra.'
                      : progress.done === progress.total
                        ? 'Hai concluso tutto entro la fine del turno.'
                        : `Ancora ${progress.total - progress.done} ${
                            progress.total - progress.done === 1
                              ? 'attività'
                              : 'attività'
                          } da spuntare.`}
                  </p>
                  <div className="mini-progress">
                    <span style={{ width: `${progress.percentage}%` }} />
                  </div>
                </div>
              </article>

              <article
                className={`character-card character-${characterState.key}`}
              >
                <div className="speech">
                  <strong>{characters[characterState.key].name}</strong>
                  <p>{characterState.message}</p>
                </div>
                <img
                  src={characters[characterState.key].image}
                  alt={`${characters[characterState.key].name}, mascotte di Missione Turno`}
                />
              </article>
            </section>

            <section className="shift-card">
              <div className="shift-icon">⏰</div>
              <div className="shift-copy">
                <span className="card-kicker">FINE DEL TURNO</span>
                <h2>
                  {today.shiftEnd
                    ? `Oggi termini alle ${today.shiftEnd}`
                    : 'A che ora termini oggi?'}
                </h2>
                <p>
                  {today.shiftEnd && remainingMilliseconds !== null
                    ? isOverdue
                      ? inFailGracePeriod
                        ? `Ultimo minuto: alle ${failAtLabel} scatterà il GAME OVER se la missione resta incompleta.`
                        : 'L’orario è scaduto: completa o riprogramma le missioni rimaste.'
                      : `Mancano ${formatRemaining(
                          remainingMilliseconds,
                        )} alla fine del turno.`
                    : 'Le notifiche e l’allarme useranno questo orario.'}
                </p>
              </div>
              <div className="shift-controls">
                <label>
                  <span>Orario</span>
                  <input
                    type="time"
                    value={today.shiftEnd}
                    onChange={(event) => changeShiftEnd(event.target.value)}
                  />
                </label>
                <div className="quick-times" aria-label="Orari rapidi">
                  {['14:00', '17:30', '20:00'].map((time) => (
                    <button
                      className={today.shiftEnd === time ? 'selected' : ''}
                      key={time}
                      type="button"
                      onClick={() => changeShiftEnd(time)}
                    >
                      {time}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {failedToday && (
              <section className="persistent-fail" role="status">
                <div className="persistent-fail-emoji">😵</div>
                <div className="persistent-fail-copy">
                  <span>ESITO DELLA GIORNATA</span>
                  <h2>GAME OVER — turno terminato</h2>
                  <p>
                    Non hai completato {incomplete.length}{' '}
                    {incomplete.length === 1 ? 'missione' : 'missioni'} entro le{' '}
                    {today.shiftEnd}. L’esito resterà visibile nello storico.
                  </p>
                </div>
                <img src="./assets/nuvola.png" alt="" />
                <button
                  type="button"
                  onClick={() => {
                    alarmPlayedThisSessionRef.current = null;
                    updateToday((day) => ({
                      ...day,
                      alarmTriggeredAt: undefined,
                      alarmDismissed: false,
                      nextAlarmAt: undefined,
                    }));
                  }}
                >
                  Mostra avviso
                </button>
              </section>
            )}

            <section className="missions-section">
              <div className="section-title">
                <div>
                  <span className="card-kicker">MISSIONI</span>
                  <h2>Le cose da fare oggi</h2>
                </div>
                {today.tasks.some((task) => task.completed) && (
                  <span className="done-counter">
                    {progress.done} completate ✨
                  </span>
                )}
              </div>

              <form className="add-task" onSubmit={addTask}>
                <div className="add-symbol">＋</div>
                <input
                  type="text"
                  value={taskTitle}
                  onChange={(event) => setTaskTitle(event.target.value)}
                  placeholder="Scrivi una nuova missione..."
                  maxLength={120}
                  aria-label="Titolo della nuova missione"
                />
                <select
                  value={priority}
                  onChange={(event) =>
                    setPriority(event.target.value as Priority)
                  }
                  aria-label="Priorità"
                >
                  <option value="bassa">Priorità bassa</option>
                  <option value="media">Priorità media</option>
                  <option value="alta">Priorità alta</option>
                </select>
                <button type="submit">Aggiungi</button>
              </form>

              <div className="task-list">
                {sortedTasks.length === 0 ? (
                  <div className="empty-state">
                    <img src="./assets/focus.png" alt="" />
                    <div>
                      <h3>La lista è ancora vuota</h3>
                      <p>
                        Inserisci la prima cosa che vuoi terminare entro la fine
                        del turno.
                      </p>
                    </div>
                  </div>
                ) : (
                  sortedTasks.map((task) => (
                    <article
                      className={`task-row ${task.completed ? 'completed' : ''}`}
                      key={task.id}
                    >
                      <button
                        className="check-button"
                        type="button"
                        onClick={() => toggleTask(task.id)}
                        aria-label={
                          task.completed
                            ? `Segna ${task.title} come non completata`
                            : `Completa ${task.title}`
                        }
                      >
                        {task.completed ? '✓' : ''}
                      </button>
                      <div className="task-main">
                        {editingId === task.id ? (
                          <input
                            className="edit-input"
                            value={editingTitle}
                            onChange={(event) =>
                              setEditingTitle(event.target.value)
                            }
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') saveEdit(task.id);
                              if (event.key === 'Escape') setEditingId(null);
                            }}
                            onBlur={() => saveEdit(task.id)}
                            autoFocus
                          />
                        ) : (
                          <strong>{task.title}</strong>
                        )}
                        <div>
                          <span className={`priority priority-${task.priority}`}>
                            {task.priority}
                          </span>
                          {task.carriedFrom && (
                            <span className="carried">
                              ↪ riportata da ieri
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="task-actions">
                        {!task.completed && (
                          <button
                            type="button"
                            onClick={() => beginEdit(task)}
                            aria-label={`Modifica ${task.title}`}
                          >
                            ✎
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteTask(task.id)}
                          aria-label={`Elimina ${task.title}`}
                        >
                          ×
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </>
        )}

        {view === 'storico' && (
          <HistoryView data={data} todayKey={todayKey} now={now} />
        )}

        {view === 'impostazioni' && (
          <section className="settings-page">
            <header className="page-header">
              <div>
                <span className="eyebrow">PERSONALIZZA L’ESPERIENZA</span>
                <h1>Impostazioni</h1>
                <p>Decidi come la squadra deve aiutarti.</p>
              </div>
              <img
                className="settings-mascot"
                src="./assets/focus.png"
                alt=""
              />
            </header>

            <div className="settings-grid">
              <article className="settings-card">
                <div>
                  <span className="settings-icon purple">🔔</span>
                  <div>
                    <h2>Popup e promemoria</h2>
                    <p>
                      Tic ti ricorda periodicamente le missioni e ti avvisa
                      prima della scadenza. L’allarme finale resta sempre attivo.
                    </p>
                  </div>
                </div>
                <Toggle
                  checked={data.settings.notifications}
                  onChange={(checked) =>
                    setData((current) => ({
                      ...current,
                      settings: {
                        ...current.settings,
                        notifications: checked,
                      },
                    }))
                  }
                  label="Attiva notifiche"
                />
              </article>

              <article className="settings-card">
                <div>
                  <span className="settings-icon orange">♫</span>
                  <div>
                    <h2>Suoni</h2>
                    <p>Allarme sonoro e melodia quando completi tutto.</p>
                  </div>
                </div>
                <Toggle
                  checked={data.settings.sounds}
                  onChange={(checked) =>
                    setData((current) => ({
                      ...current,
                      settings: { ...current.settings, sounds: checked },
                    }))
                  }
                  label="Attiva suoni"
                />
              </article>

              <article className="settings-card">
                <div>
                  <span className="settings-icon coral">↻</span>
                  <div>
                    <h2>Avvio con Windows</h2>
                    <p>
                      Apri automaticamente Missione Turno quando accendi il PC.
                    </p>
                  </div>
                </div>
                <Toggle
                  checked={data.settings.launchOnStartup}
                  onChange={toggleLaunchOnStartup}
                  label="Avvio automatico"
                />
              </article>

              <article className="settings-card">
                <div>
                  <span className="settings-icon blue">↪</span>
                  <div>
                    <h2>Missioni non concluse</h2>
                    <p>
                      Rimangono nello storico e ricompaiono automaticamente
                      nella giornata successiva.
                    </p>
                  </div>
                </div>
                <span className="settings-fixed-badge">SEMPRE ATTIVO</span>
              </article>
            </div>

            <article className="reminders-card">
              <div>
                <span className="card-kicker">AVVISI PRIMA DELLA SCADENZA</span>
                <h2>Quando deve comparire Tic?</h2>
                <p>Seleziona uno o più momenti prima della fine del turno.</p>
              </div>
              <div className="reminder-options">
                {[60, 30, 10].map((minutes) => {
                  const selected =
                    data.settings.reminderMinutes.includes(minutes);
                  return (
                    <button
                      className={selected ? 'selected' : ''}
                      key={minutes}
                      type="button"
                      onClick={() =>
                        setData((current) => ({
                          ...current,
                          settings: {
                            ...current.settings,
                            reminderMinutes: selected
                              ? current.settings.reminderMinutes.filter(
                                  (item) => item !== minutes,
                                )
                              : [
                                  ...current.settings.reminderMinutes,
                                  minutes,
                                ].sort((a, b) => b - a),
                          },
                        }))
                      }
                    >
                      <strong>{minutes}</strong>
                      <span>minuti prima</span>
                    </button>
                  );
                })}
              </div>
            </article>

            <article className="reminders-card periodic-reminders-card">
              <div>
                <span className="card-kicker">POPUP RICORRENTI</span>
                <h2>Ogni quanto deve ricordartelo Tic?</h2>
                <p>
                  Il popup continuerà a comparire finché ci sono missioni da
                  completare e il turno non è terminato.
                </p>
              </div>
              <div className="reminder-options">
                {[15, 30, 60].map((minutes) => (
                  <button
                    className={
                      data.settings.periodicReminderMinutes === minutes
                        ? 'selected'
                        : ''
                    }
                    key={minutes}
                    type="button"
                    onClick={() =>
                      setData((current) => ({
                        ...current,
                        settings: {
                          ...current.settings,
                          periodicReminderMinutes: minutes,
                        },
                      }))
                    }
                  >
                    <strong>{minutes}</strong>
                    <span>minuti</span>
                  </button>
                ))}
              </div>
            </article>

            <article className="data-card">
              <div>
                <span className="card-kicker">I TUOI DATI LOCALI</span>
                <h2>Backup e ripristino</h2>
                <p>
                  Salva una copia delle missioni prima di cambiare o formattare
                  il PC.
                </p>
              </div>
              <div className="data-actions">
                <button type="button" onClick={saveBackup}>
                  ↓ Salva backup
                </button>
                <button type="button" onClick={restoreBackup}>
                  ↑ Ripristina backup
                </button>
                <button className="danger" type="button" onClick={resetData}>
                  Cancella tutti i dati
                </button>
              </div>
            </article>
          </section>
        )}
      </main>

      {showCelebration && (
        <div className="overlay celebration-overlay" role="dialog">
          <Confetti />
          <div className="celebration-modal">
            <div className="celebration-glow" />
            <img src="./assets/relax.png" alt="Relax festeggia" />
            <span className="success-pill">GIORNATA PERFETTA</span>
            <h2>Missione compiuta!</h2>
            <p>
              Hai completato tutte le attività di oggi. La squadra è fiera di
              te!
            </p>
            <div className="celebration-stats">
              <div>
                <strong>{progress.total}</strong>
                <span>missioni</span>
              </div>
              <div>
                <strong>{streak}</strong>
                <span>giorni di fila</span>
              </div>
            </div>
            <button type="button" onClick={() => setShowCelebration(false)}>
              Fantastico! ✨
            </button>
          </div>
        </div>
      )}

      {showAlarm && (
        <div className="overlay alarm-overlay" role="alertdialog">
          <div className="alarm-modal fail-modal">
            <div className="alarm-rings">
              <span />
              <span />
              <span />
              <img
                src="./assets/nuvola.png"
                alt="Nuvola segnala che la giornata non è stata completata"
              />
            </div>
            <div className="fail-status" aria-label="Game over, giornata non completata">
              <span>😵</span>
              <div>
                <strong>GAME OVER</strong>
                <small>GIORNATA NON COMPLETATA</small>
              </div>
            </div>
            <span className="alarm-pill">TURNO TERMINATO · {today.shiftEnd}</span>
            <h2>Non tutte le missioni sono concluse</h2>
            <p>
              {incomplete.length === 1
                ? 'È rimasta una missione da completare:'
                : `Sono rimaste ${incomplete.length} missioni da completare:`}
            </p>
            <ul>
              {incomplete.slice(0, 3).map((task) => (
                <li key={task.id}>{task.title}</li>
              ))}
            </ul>
            <div className="alarm-actions">
              <button type="button" onClick={snoozeAlarm}>
                Ricordamelo tra 5 minuti
              </button>
              <button className="secondary" type="button" onClick={dismissAlarm}>
                Ho capito, chiudi
              </button>
            </div>
          </div>
        </div>
      )}

      {showMissionNudge && !showAlarm && !showCelebration && (
        <aside className="mission-nudge" role="alert">
          <button
            className="mission-nudge-close"
            type="button"
            aria-label="Chiudi il promemoria"
            onClick={() => setShowMissionNudge(false)}
          >
            ×
          </button>
          <img src="./assets/tic.png" alt="" />
          <div>
            <span>RICHIAMO MISSIONE</span>
            <strong>
              {incomplete.length === 1
                ? 'Hai ancora una missione!'
                : `Hai ancora ${incomplete.length} missioni!`}
            </strong>
            <p>Continua così: completale entro le {today.shiftEnd}.</p>
            <button
              type="button"
              onClick={() => {
                setView('oggi');
                setShowMissionNudge(false);
              }}
            >
              Vai alle missioni
            </button>
          </div>
        </aside>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function HistoryView({
  data,
  todayKey,
  now,
}: {
  data: AppData;
  todayKey: string;
  now: Date;
}) {
  const entries = Object.values(data.days)
    .filter((day) => day.tasks.length > 0 || day.shiftEnd)
    .sort((a, b) => b.date.localeCompare(a.date));
  const perfectDays = entries.filter((day) => day.perfect).length;
  const completedTasks = entries.reduce(
    (sum, day) => sum + day.tasks.filter((task) => task.completed).length,
    0,
  );
  const completionRate =
    entries.length === 0
      ? 0
      : Math.round(
          (entries.reduce((sum, day) => sum + completion(day).percentage, 0) /
            entries.length) *
            10,
        ) / 10;

  return (
    <section className="history-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">IL VIAGGIO DELLA SQUADRA</span>
          <h1>Storico delle missioni</h1>
          <p>Ogni piccolo passo merita di essere ricordato.</p>
        </div>
        <img className="history-mascot" src="./assets/brio.png" alt="" />
      </header>

      <div className="history-stats">
        <article>
          <span>✨</span>
          <div>
            <strong>{perfectDays}</strong>
            <p>giornate perfette</p>
          </div>
        </article>
        <article>
          <span>✓</span>
          <div>
            <strong>{completedTasks}</strong>
            <p>missioni completate</p>
          </div>
        </article>
        <article>
          <span>◔</span>
          <div>
            <strong>{completionRate}%</strong>
            <p>media completamento</p>
          </div>
        </article>
      </div>

      <div className="history-list">
        {entries.length === 0 ? (
          <div className="history-empty">
            <img src="./assets/nuvola.png" alt="" />
            <h2>Non ci sono ancora giornate da raccontare</h2>
            <p>Le statistiche appariranno dopo la tua prima missione.</p>
          </div>
        ) : (
          entries.map((day) => {
            const dayProgress = completion(day);
            const failed = hasFailed(day, now);
            return (
              <article className="history-row" key={day.date}>
                <div
                  className={`day-badge ${day.perfect ? 'perfect' : ''} ${
                    failed ? 'failed' : ''
                  }`}
                >
                  {day.perfect ? '★' : failed ? '😵' : dayProgress.percentage}
                  {!day.perfect && !failed && <small>%</small>}
                </div>
                <div className="history-main">
                  <div>
                    <h3>
                      {day.date === todayKey
                        ? 'Oggi'
                        : italianDate(day.date, false)}
                    </h3>
                    <span>Fine turno: {day.shiftEnd || 'non indicata'}</span>
                  </div>
                  <div className="history-progress">
                    <span
                      style={{ width: `${dayProgress.percentage}%` }}
                    />
                  </div>
                </div>
                <div className="history-count">
                  <strong>
                    {failed
                      ? 'GAME OVER'
                      : `${dayProgress.done}/${dayProgress.total}`}
                  </strong>
                  <span>
                    {day.perfect
                      ? 'Perfetta!'
                      : failed
                        ? 'giornata terminata'
                        : 'completate'}
                  </span>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      className={`toggle ${checked ? 'on' : ''}`}
      type="button"
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      aria-label={label}
    >
      <span />
    </button>
  );
}

function Confetti() {
  const colors = ['#ff5c69', '#ffb020', '#694df5', '#39c6b0', '#58a8ff'];
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 70 }, (_, index) => (
        <i
          key={index}
          style={
            {
              '--x': `${(index * 37) % 100}%`,
              '--delay': `${(index % 12) * -0.18}s`,
              '--duration': `${2.4 + (index % 7) * 0.18}s`,
              '--color': colors[index % colors.length],
              '--rotation': `${(index * 47) % 360}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export default App;
