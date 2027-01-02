import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  CalendarDays,
  CloudCheck,
  DatabaseBackup,
  ExternalLink,
  Hash,
  LogIn,
  ScanLine,
  TriangleAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BackupView } from './components/BackupView';
import { CalendarView, DEFAULT_MONTH } from './components/CalendarView';
import { FlipScoreboard } from './components/FlipScoreboard';
import type { NewGameInput } from './components/FlipScoreboard';
import { resultOf } from './components/GameForm';
import type { GameDraft } from './components/GameForm';
import { OcrView } from './components/OcrView';
import type { BatchWorkoutInput } from './components/OcrView';
import { StatsView } from './components/StatsView';
import type { NewVenueInput } from './components/VenueOpponentPicker';
import {
  deleteCloudRecord,
  ensureSignedInUid,
  pushExportDataToCloud,
  subscribeUserCollections,
  uploadUnsyncedLocalToCloud,
  upsertCloudRecord,
} from './db/cloudSync';
import { saveDeviceSnapshot } from './db/deviceBackup';
import { makeEntity, storage } from './db/storage';
import {
  auth,
  getStandaloneSignInUrl,
  isEmbeddedFrame,
  isPopupFallbackError,
  signInWithGooglePopup,
  signOutGoogle,
} from './firebase';
import type {
  ExportData,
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

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [authAlert, setAuthAlert] = useState<string>('');
  const [showBrowserSignInLink, setShowBrowserSignInLink] = useState<boolean>(() =>
    isEmbeddedFrame(),
  );
  const snapshotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 127.0.0.1 접속 시 Firebase Auth 허용 도메인인 localhost 로 정규화
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
      const next = new URL(window.location.href);
      next.hostname = 'localhost';
      window.location.replace(next.toString());
    }
  }, []);

  const scheduleAutoDeviceBackup = useCallback(() => {
    if (snapshotTimerRef.current) clearTimeout(snapshotTimerRef.current);
    snapshotTimerRef.current = setTimeout(() => {
      void storage.exportData().then((data) => {
        void saveDeviceSnapshot(data, { kind: 'auto' });
      });
    }, 600);
  }, []);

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

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // 인증 상태 감시 및 실시간 클라우드 구독 (인증된 사용자일 때만 Firestore 리스너 연결)
  useEffect(() => {
    let unsubCloud: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      unsubCloud?.();
      unsubCloud = null;
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        void refresh();
        return;
      }

      setAuthAlert('');
      // 로그인 직후 기기에 남아 있던 미업로드 로컬 기록을 클라우드로 보존 업로드 후 실시간 구독 연결
      void (async () => {
        try {
          const before = await storage.exportData();
          await saveDeviceSnapshot(before, { kind: 'auto', label: '로그인 직전 로컬 백업' });
          await uploadUnsyncedLocalToCloud(nextUser.uid);
        } catch (err) {
          setAuthAlert(
            `초기 동기화 중 오류가 발생했습니다: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
          );
        }

        if (auth.currentUser?.uid !== nextUser.uid) return;
        unsubCloud = subscribeUserCollections(
          nextUser.uid,
          () => {
            setLastSyncedAt(new Date().toISOString());
            void refresh().then(() => {
              scheduleAutoDeviceBackup();
            });
          },
          (err) => {
            setAuthAlert(
              `동기화 오류: ${err instanceof Error ? err.message : '권한 또는 네트워크를 확인해 주세요.'}`,
            );
          },
        );
      })();
    });

    return () => {
      unsubCloud?.();
      unsubAuth();
      if (snapshotTimerRef.current) clearTimeout(snapshotTimerRef.current);
    };
  }, [refresh, scheduleAutoDeviceBackup]);

  const handleAuthFailure = (err: unknown): void => {
    if (isPopupFallbackError(err) || isEmbeddedFrame()) {
      setShowBrowserSignInLink(true);
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthAlert('Google 로그인이 취소되었습니다. 기록을 저장하려면 로그인해 주세요.');
        return;
      }
      setAuthAlert('브라우저 팝업 제한으로 로그인이 차단되었습니다. 새 탭에서 열어 로그인해 주세요.');
      return;
    }
    setAuthAlert(err instanceof Error ? err.message : 'Google 로그인에 실패했습니다.');
  };

  const requireSignedInUid = async (): Promise<string> => {
    try {
      const uid = await ensureSignedInUid();
      if (!uid) throw new Error('Google 로그인이 필요합니다.');
      setAuthAlert('');
      return uid;
    } catch (err) {
      handleAuthFailure(err);
      throw err instanceof Error ? err : new Error('Google 로그인이 필요합니다.');
    }
  };

  const handleSignInClick = async () => {
    try {
      await signInWithGooglePopup();
      setAuthAlert('');
    } catch (err) {
      handleAuthFailure(err);
    }
  };

  const handleSignOutClick = async () => {
    // 로그아웃 직전에도 현재 데이터를 기기 스냅샷으로 안전 보관
    const current = await storage.exportData();
    await saveDeviceSnapshot(current, { kind: 'auto', label: '로그아웃 직전 자동 백업' });
    await signOutGoogle();
  };

  const patchCtx = (patch: Partial<SelectionContext>) =>
    setCtx((c) => {
      const next = { ...c, ...patch };
      if (patch.date && patch.date !== c.date && !('workoutId' in patch)) {
        next.workoutId = undefined;
      }
      return next;
    });

  const addVenue = async (input: NewVenueInput): Promise<Venue> => {
    const uid = await requireSignedInUid();
    const entity = makeEntity<Venue>(input);
    const saved = await upsertCloudRecord('venues', entity, uid);
    await refresh();
    scheduleAutoDeviceBackup();
    return saved;
  };

  const addOpponent = async (name: string): Promise<Opponent> => {
    const uid = await requireSignedInUid();
    const entity = makeEntity<Opponent>({ name });
    const saved = await upsertCloudRecord('opponents', entity, uid);
    await refresh();
    scheduleAutoDeviceBackup();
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
    sessionType: WorkoutSession['sessionType'];
    includeGameIds?: string[];
  }): Promise<WorkoutSession | undefined> => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return undefined;
    }
    const { includeGameIds, ...workoutFields } = input;
    const saved = await upsertCloudRecord(
      'workouts',
      makeEntity<WorkoutSession>(workoutFields),
      uid,
    );
    if (includeGameIds && includeGameIds.length > 0 && saved.sessionType === 'SINGLES_MATCH') {
      const idSet = new Set(includeGameIds);
      const allGames = await storage.getAll('games');
      const now = new Date().toISOString();
      for (const g of allGames) {
        if (!idSet.has(g.id)) continue;
        await upsertCloudRecord(
          'games',
          {
            ...g,
            workoutId: saved.id,
            date: saved.date,
            venueId: saved.venueId ?? g.venueId,
            updatedAt: now,
          },
          uid,
        );
      }
    }
    await refresh();
    scheduleAutoDeviceBackup();
    return saved;
  };

  const updateWorkout = async (
    id: string,
    patch: {
      venueId: string;
      durationMinutes: number;
      startTime?: string;
      sessionType?: WorkoutSession['sessionType'];
    },
  ) => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    const cur = (await storage.getAll('workouts')).find((w) => w.id === id);
    if (!cur) return;
    const next: WorkoutSession = {
      ...cur,
      venueId: patch.venueId,
      durationMinutes: patch.durationMinutes,
      startTime: patch.startTime,
      sessionType: patch.sessionType ?? cur.sessionType,
      updatedAt: new Date().toISOString(),
    };
    await upsertCloudRecord('workouts', next, uid);
    for (const g of (await storage.getAll('games')).filter((x) => x.workoutId === id)) {
      if (g.venueId !== patch.venueId) {
        await upsertCloudRecord(
          'games',
          { ...g, venueId: patch.venueId, updatedAt: next.updatedAt },
          uid,
        );
      }
    }
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const deleteWorkout = async (id: string) => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    // 삭제 직전 현재 상태를 기기 복구 금고에 먼저 백업
    await saveDeviceSnapshot(await storage.exportData(), {
      kind: 'auto',
      label: '운동 삭제 직전 백업',
    });
    for (const g of (await storage.getAll('games')).filter((x) => x.workoutId === id)) {
      await deleteCloudRecord('games', g.id, uid);
    }
    await deleteCloudRecord('workouts', id, uid);
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const addGameToWorkout = async (workoutId: string, draft: GameDraft) => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    const w = (await storage.getAll('workouts')).find((x) => x.id === workoutId);
    if (!w) return;
    if (w.sessionType !== 'SINGLES_MATCH') {
      await upsertCloudRecord(
        'workouts',
        { ...w, sessionType: 'SINGLES_MATCH', updatedAt: new Date().toISOString() },
        uid,
      );
    }
    await upsertCloudRecord('games', gameFromDraft(w, draft), uid);
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const updateGame = async (id: string, draft: GameDraft) => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    const g = (await storage.getAll('games')).find((x) => x.id === id);
    if (!g) return;
    await upsertCloudRecord(
      'games',
      {
        ...g,
        ...draft,
        result: resultOf(draft.myScore, draft.oppScore),
        updatedAt: new Date().toISOString(),
      },
      uid,
    );
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const deleteGame = async (id: string) => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    await saveDeviceSnapshot(await storage.exportData(), {
      kind: 'auto',
      label: '게임 삭제 직전 백업',
    });
    await deleteCloudRecord('games', id, uid);
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const linkGames = async (gameIds: string[], workoutId: string) => {
    if (gameIds.length === 0) return;
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    const [allGames, allWorkouts] = await Promise.all([
      storage.getAll('games'),
      storage.getAll('workouts'),
    ]);
    const w = allWorkouts.find((x) => x.id === workoutId);
    if (!w) return;
    const now = new Date().toISOString();
    if (w.sessionType !== 'SINGLES_MATCH') {
      await upsertCloudRecord(
        'workouts',
        { ...w, sessionType: 'SINGLES_MATCH', updatedAt: now },
        uid,
      );
    }
    const idSet = new Set(gameIds);
    for (const g of allGames) {
      if (!idSet.has(g.id)) continue;
      await upsertCloudRecord(
        'games',
        {
          ...g,
          workoutId: w.id,
          date: w.date,
          venueId: w.venueId ?? g.venueId,
          updatedAt: now,
        },
        uid,
      );
    }
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const unlinkGame = async (gameId: string) => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    const g = (await storage.getAll('games')).find((x) => x.id === gameId);
    if (!g || !g.workoutId) return;
    const { workoutId: _removed, ...rest } = g;
    await upsertCloudRecord(
      'games',
      {
        ...rest,
        updatedAt: new Date().toISOString(),
      },
      uid,
    );
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const addGame = async (input: NewGameInput) => {
    let uid: string;
    try {
      uid = await requireSignedInUid();
    } catch {
      return;
    }
    const allWorkouts = await storage.getAll('workouts');
    const explicitId = input.workoutId ?? ctx.workoutId;
    const explicitWorkout = explicitId
      ? allWorkouts.find(
          (w) =>
            w.id === explicitId &&
            w.date === input.date &&
            w.sessionType !== 'G_COURT' &&
            w.sessionType !== 'SOLO_PRACTICE',
        )
      : undefined;
    const sameSingles = allWorkouts
      .filter(
        (w) =>
          w.date === input.date &&
          w.sessionType !== 'G_COURT' &&
          w.sessionType !== 'SOLO_PRACTICE',
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const target =
      explicitWorkout ??
      sameSingles.find((w) => w.venueId && w.venueId === input.venueId) ??
      (sameSingles.length === 1 ? sameSingles[0] : undefined);
    await upsertCloudRecord(
      'games',
      makeEntity<GameRecord>({ ...input, workoutId: target?.id }),
      uid,
    );
    await refresh();
    scheduleAutoDeviceBackup();
  };

  const batchSaveWorkouts = async (
    items: BatchWorkoutInput[],
    options?: { skipDuplicates?: boolean },
  ): Promise<{ savedCount: number; skippedCount: number }> => {
    const uid = await requireSignedInUid();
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
      const effectiveType =
        workoutInput.sessionType ??
        (drafts && drafts.length > 0 ? 'SINGLES_MATCH' : 'SOLO_PRACTICE');
      const saved = await upsertCloudRecord(
        'workouts',
        makeEntity<WorkoutSession>({ ...workoutInput, sessionType: effectiveType }),
        uid,
      );
      if (effectiveType === 'SINGLES_MATCH') {
        for (const d of drafts ?? []) {
          await upsertCloudRecord('games', gameFromDraft(saved, d), uid);
        }
      }
      seen.push(saved);
      if (!firstSavedDate) firstSavedDate = saved.date;
      savedCount++;
    }
    if (firstSavedDate) {
      setCtx((c) => ({ ...c, date: firstSavedDate, workoutId: undefined }));
    }
    await refresh();
    scheduleAutoDeviceBackup();
    return { savedCount, skippedCount };
  };

  const applyBackupData = async (
    data: ExportData,
    mode: 'merge' | 'replace',
  ): Promise<number> => {
    const uid = await requireSignedInUid();
    const count = await pushExportDataToCloud(data, uid, mode);
    await refresh();
    scheduleAutoDeviceBackup();
    return count;
  };

  const syncLocalPending = async (): Promise<number> => {
    const uid = await requireSignedInUid();
    const count = await uploadUnsyncedLocalToCloud(uid);
    setLastSyncedAt(new Date().toISOString());
    await refresh();
    scheduleAutoDeviceBackup();
    return count;
  };

  const standaloneSignInUrl = getStandaloneSignInUrl();

  return (
    <div className="app">
      <header className="app-bar">
        <h1>
          스쿼시 로그 <span className="year">2027</span>
        </h1>
        <div className="app-bar-right">
          {user ? (
            <button
              type="button"
              className="auth-chip synced"
              onClick={() => setTab('backup')}
              aria-label="클라우드 동기화 및 백업 설정 열기"
            >
              <CloudCheck size={15} aria-hidden="true" />
              <span>{user.displayName || user.email?.split('@')[0] || '동기화됨'}</span>
            </button>
          ) : (
            <button
              type="button"
              className="auth-chip"
              onClick={() => void handleSignInClick()}
              aria-label="Google 계정으로 로그인"
            >
              <LogIn size={14} aria-hidden="true" />
              <span>로그인</span>
            </button>
          )}
        </div>
      </header>

      {!persistent && (
        <div className="banner" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>
            브라우저 저장소를 사용할 수 없어 임시 메모리 모드로 동작 중입니다. 백업 탭에서 내보내기를 이용하세요.
          </span>
        </div>
      )}

      {authAlert && (
        <div className="banner" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>
            {authAlert}{' '}
            {showBrowserSignInLink && standaloneSignInUrl && (
              <a
                className="link-btn inline"
                href={standaloneSignInUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open in Browser to Sign In (새 탭에서 로그인)
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            )}
          </span>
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
            onLinkGames={linkGames}
            onUnlinkGame={unlinkGame}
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
        {tab === 'backup' && (
          <BackupView
            user={user}
            authReady={authReady}
            lastSyncedAt={lastSyncedAt}
            showBrowserSignInLink={showBrowserSignInLink}
            onSignIn={handleSignInClick}
            onSignOut={handleSignOutClick}
            onSyncLocalPending={syncLocalPending}
            onApplyBackupData={applyBackupData}
          />
        )}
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
