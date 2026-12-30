import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  DatabaseBackup,
  Hash,
  ScanLine,
  TriangleAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BackupView } from './components/BackupView';
import { CalendarView, DEFAULT_MONTH } from './components/CalendarView';
import { FlipScoreboard } from './components/FlipScoreboard';
import type { NewGameInput } from './components/FlipScoreboard';
import { OcrView } from './components/OcrView';
import type { BatchWorkoutInput } from './components/OcrView';
import { StatsView } from './components/StatsView';
import type { NewVenueInput } from './components/VenueOpponentPicker';
import { makeEntity, storage } from './db/storage';
import type {
  GameRecord,
  Opponent,
  SelectionContext,
  Venue,
  WorkoutSession,
} from './types/squash';

type Tab = 'calendar' | 'scoreboard' | 'stats' | 'ocr' | 'backup';

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'calendar', label: '캘린더', icon: CalendarDays },
  { id: 'scoreboard', label: '스코어보드', icon: Hash },
  { id: 'stats', label: '통계', icon: BarChart3 },
  { id: 'ocr', label: 'OCR', icon: ScanLine },
  { id: 'backup', label: '백업', icon: DatabaseBackup },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('calendar');
  const [boardMode, setBoardMode] = useState<'live' | 'quick'>('live');
  const [ctx, setCtx] = useState<SelectionContext>({ date: `${DEFAULT_MONTH}-01` });
  const [venues, setVenues] = useState<Venue[]>([]);
  const [opponents, setOpponents] = useState<Opponent[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutSession[]>([]);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [persistent, setPersistent] = useState(true);

  const refresh = useCallback(async () => {
    const [v, o, w, g] = await Promise.all([
      storage.getAll('venues'),
      storage.getAll('opponents'),
      storage.getAll('workouts'),
      storage.getAll('games'),
    ]);
    setVenues(v.sort((a, b) => a.name.localeCompare(b.name, 'ko')));
    setOpponents(o.sort((a, b) => a.name.localeCompare(b.name, 'ko')));
    setWorkouts(w);
    setGames(g.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    setPersistent(storage.persistent);
  }, []);

  // UI 는 즉시 렌더되고, 데이터는 로드되는 대로 채워진다 (init 은 절대 reject 하지 않음)
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const patchCtx = (patch: Partial<SelectionContext>) => setCtx((c) => ({ ...c, ...patch }));

  const addVenue = async (input: NewVenueInput): Promise<Venue> => {
    const saved = await storage.put('venues', makeEntity<Venue>(input));
    await refresh();
    return saved;
  };

  const addOpponent = async (name: string): Promise<Opponent> => {
    const saved = await storage.put('opponents', makeEntity<Opponent>({ name }));
    await refresh();
    return saved;
  };

  const saveWorkout = async (date: string, minutes: number, venueId?: string) => {
    const existing = (await storage.getAll('workouts')).find((w) => w.date === date);
    const next: WorkoutSession = existing
      ? { ...existing, durationMinutes: minutes, venueId }
      : makeEntity<WorkoutSession>({ date, durationMinutes: minutes, venueId });
    await storage.put('workouts', next);
    await refresh();
  };

  const batchSaveWorkouts = async (
    items: BatchWorkoutInput[],
    options?: { skipDuplicates?: boolean },
  ): Promise<{ savedCount: number; skippedCount: number }> => {
    const skipDuplicates = options?.skipDuplicates ?? true;
    const seen = [...(await storage.getAll('workouts'))];
    let savedCount = 0;
    let skippedCount = 0;
    let firstSavedDate: string | undefined;

    for (const item of items) {
      const isDup = seen.some(
        (w) =>
          w.date === item.date &&
          (w.startTime ?? '') === (item.startTime ?? '') &&
          w.durationMinutes === item.durationMinutes,
      );
      if (skipDuplicates && isDup) {
        skippedCount++;
        continue;
      }
      const saved = await storage.put('workouts', makeEntity<WorkoutSession>(item));
      seen.push(saved);
      if (!firstSavedDate) firstSavedDate = saved.date;
      savedCount++;
    }
    if (firstSavedDate) {
      setCtx((c) => ({ ...c, date: firstSavedDate }));
    }
    await refresh();
    return { savedCount, skippedCount };
  };

  const deleteWorkout = async (id: string) => {
    await storage.remove('workouts', id);
    await refresh();
  };

  const addGame = async (input: NewGameInput) => {
    await storage.put('games', makeEntity<GameRecord>(input));
    await refresh();
  };

  const deleteGame = async (id: string) => {
    await storage.remove('games', id);
    await refresh();
  };

  return (
    <div className="app">
      <header className="app-bar">
        <h1>
          스쿼시 로그 <span className="year">2027</span>
        </h1>
        <span className="edition">3S Edition</span>
      </header>

      {!persistent && (
        <div className="banner" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>브라우저 저장소를 사용할 수 없어 임시 메모리 모드로 동작 중입니다. 백업 탭에서 내보내기를 이용하세요.</span>
        </div>
      )}

      <main className="app-main">
        {tab === 'calendar' && (
          <CalendarView
            ctx={ctx}
            onCtxChange={patchCtx}
            venues={venues}
            opponents={opponents}
            workouts={workouts}
            games={games}
            onAddVenue={addVenue}
            onAddOpponent={addOpponent}
            onSaveWorkout={saveWorkout}
            onDeleteWorkout={deleteWorkout}
            onDeleteGame={deleteGame}
            onOpenQuickEntry={() => {
              setBoardMode('quick');
              setTab('scoreboard');
              window.scrollTo({ top: 0 });
            }}
          />
        )}
        {tab === 'scoreboard' && (
          <FlipScoreboard
            ctx={ctx}
            onCtxChange={patchCtx}
            venues={venues}
            opponents={opponents}
            onAddVenue={addVenue}
            onAddOpponent={addOpponent}
            onAddGame={addGame}
            initialMode={boardMode}
          />
        )}
        {tab === 'stats' && (
          <StatsView venues={venues} opponents={opponents} workouts={workouts} games={games} />
        )}
        {tab === 'ocr' && (
          <OcrView
            venues={venues}
            opponents={opponents}
            workouts={workouts}
            onBatchSaveWorkouts={batchSaveWorkouts}
          />
        )}
        {tab === 'backup' && <BackupView onImported={refresh} />}
      </main>

      <nav className="tabbar" aria-label="하단 탭">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              className={`tab ${tab === t.id ? 'on' : ''}`}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => {
                if (t.id === 'scoreboard') setBoardMode('live');
                setTab(t.id);
                window.scrollTo({ top: 0 });
              }}
            >
              <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
