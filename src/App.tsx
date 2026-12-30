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
import { resultOf } from './components/GameForm';
import type { GameDraft } from './components/GameForm';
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
    // 구버전 게임(workoutId 없음)을 같은 날짜의 운동에 1회 자동 연결
    for (const game of g) {
      if (game.workoutId) continue;
      const same = w.filter((x) => x.date === game.date);
      const t =
        same.find((x) => x.venueId && x.venueId === game.venueId) ??
        (same.length === 1 ? same[0] : undefined);
      if (t) {
        game.workoutId = t.id;
        await storage.put('games', game);
      }
    }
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

  const gameFromDraft = (w: WorkoutSession, d: GameDraft) =>
    makeEntity<GameRecord>({
      workoutId: w.id,
      date: w.date,
      venueId: w.venueId,
      opponentId: d.opponentId,
      pointSystem: d.pointSystem,
      matchType: d.matchType,
      myScore: d.myScore,
      oppScore: d.oppScore,
      result: resultOf(d.myScore, d.oppScore),
    });

  const addWorkout = async (input: {
    date: string;
    venueId: string;
    durationMinutes: number;
    startTime?: string;
  }) => {
    await storage.put('workouts', makeEntity<WorkoutSession>(input));
    await refresh();
  };

  const updateWorkout = async (
    id: string,
    patch: { venueId: string; durationMinutes: number; startTime?: string },
  ) => {
    const cur = (await storage.getAll('workouts')).find((w) => w.id === id);
    if (!cur) return;
    const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
    await storage.put('workouts', next);
    // 소속 게임의 구장도 함께 맞춘다
    for (const g of (await storage.getAll('games')).filter((x) => x.workoutId === id)) {
      if (g.venueId !== patch.venueId) {
        await storage.put('games', { ...g, venueId: patch.venueId, updatedAt: next.updatedAt });
      }
    }
    await refresh();
  };

  const deleteWorkout = async (id: string) => {
    for (const g of (await storage.getAll('games')).filter((x) => x.workoutId === id)) {
      await storage.remove('games', g.id);
    }
    await storage.remove('workouts', id);
    await refresh();
  };

  const addGameToWorkout = async (workoutId: string, draft: GameDraft) => {
    const w = (await storage.getAll('workouts')).find((x) => x.id === workoutId);
    if (!w) return;
    await storage.put('games', gameFromDraft(w, draft));
    await refresh();
  };

  const updateGame = async (id: string, draft: GameDraft) => {
    const g = (await storage.getAll('games')).find((x) => x.id === id);
    if (!g) return;
    await storage.put('games', {
      ...g,
      ...draft,
      result: resultOf(draft.myScore, draft.oppScore),
      updatedAt: new Date().toISOString(),
    });
    await refresh();
  };

  const deleteGame = async (id: string) => {
    await storage.remove('games', id);
    await refresh();
  };

  const linkGame = async (gameId: string, workoutId: string) => {
    const [g, w] = await Promise.all([
      storage.getAll('games').then((a) => a.find((x) => x.id === gameId)),
      storage.getAll('workouts').then((a) => a.find((x) => x.id === workoutId)),
    ]);
    if (!g || !w) return;
    await storage.put('games', {
      ...g,
      workoutId,
      date: w.date,
      venueId: w.venueId ?? g.venueId,
      updatedAt: new Date().toISOString(),
    });
    await refresh();
  };

  // 스코어보드에서 기록한 게임은 같은 날짜(+같은 구장)의 운동에 자동 연결
  const addGame = async (input: NewGameInput) => {
    const same = (await storage.getAll('workouts'))
      .filter((w) => w.date === input.date)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const target =
      same.find((w) => w.venueId && w.venueId === input.venueId) ??
      (same.length === 1 ? same[0] : undefined);
    await storage.put(
      'games',
      makeEntity<GameRecord>({ ...input, workoutId: input.workoutId ?? target?.id }),
    );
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
      const { games: drafts, ...workoutInput } = item;
      const saved = await storage.put('workouts', makeEntity<WorkoutSession>(workoutInput));
      for (const d of drafts ?? []) {
        await storage.put('games', gameFromDraft(saved, d));
      }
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
            onAddWorkout={addWorkout}
            onUpdateWorkout={updateWorkout}
            onDeleteWorkout={deleteWorkout}
            onAddGame={addGameToWorkout}
            onUpdateGame={updateGame}
            onDeleteGame={deleteGame}
            onLinkGame={linkGame}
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
            onAddOpponent={addOpponent}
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
