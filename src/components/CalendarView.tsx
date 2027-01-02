import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FolderInput,
  GripVertical,
  Pencil,
  Plus,
  Square,
  Trash2,
  Unlink2,
  X,
} from 'lucide-react';
import {
  isSinglesMatchGame,
  resolveSessionType,
} from '../types/squash';
import type {
  GameRecord,
  GameResult,
  MatchType,
  Opponent,
  SelectionContext,
  SessionType,
  Venue,
  WorkoutSession,
} from '../types/squash';
import { GameForm, RESULT_LABEL } from './GameForm';
import type { GameDraft } from './GameForm';
import { VenueOpponentPicker } from './VenueOpponentPicker';
import type { NewVenueInput } from './VenueOpponentPicker';

/** 앱 기본 표시 월 */
export const DEFAULT_MONTH = '2027-01';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const MAX_BALLS = 6;

export const SESSION_TYPE_LABEL: Record<SessionType, string> = {
  SOLO_PRACTICE: '개인 연습',
  G_COURT: 'ㄱ자게임',
  SINGLES_MATCH: '1:1 게임',
};

interface Props {
  ctx: SelectionContext;
  onCtxChange: (patch: Partial<SelectionContext>) => void;
  venues: Venue[];
  opponents: Opponent[];
  workouts: WorkoutSession[];
  games: GameRecord[];
  onAddVenue: (input: NewVenueInput) => Promise<Venue>;
  onAddOpponent: (name: string) => Promise<Opponent>;
  onAddWorkout: (input: {
    date: string;
    venueId: string;
    durationMinutes: number;
    startTime?: string;
    sessionType: SessionType;
    includeGameIds?: string[];
  }) => Promise<WorkoutSession | undefined>;
  onUpdateWorkout: (
    id: string,
    patch: {
      venueId: string;
      durationMinutes: number;
      startTime?: string;
      sessionType?: SessionType;
    },
  ) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onAddGame: (workoutId: string, draft: GameDraft) => Promise<void>;
  onUpdateGame: (id: string, draft: GameDraft) => Promise<void>;
  onDeleteGame: (id: string) => Promise<void>;
  onLinkGames: (gameIds: string[], workoutId: string) => Promise<void>;
  onUnlinkGame: (gameId: string) => Promise<void>;
  /** 선택한 날짜/구장/상대를 유지한 채 스코어보드 입력으로 이동 */
  onOpenQuickEntry: () => void;
}

interface SquashBallProps {
  size?: number;
  matchType?: MatchType;
  result?: GameResult;
}

/**
 * 4종 스쿼시공 아이콘 (연습/대회 × 승/패)
 * - 연습 + WIN: 온전한 검정 볼 + 선명한 더블 옐로우(#FFC107) 도트
 * - 연습 + LOSS: 균열 다크 차콜 볼 + 그레이 더블 도트
 * - 대회 + WIN: 온전한 화이트 글래스코트 볼 + 블루그레이 더블 도트
 * - 대회 + LOSS: 코럴/레드 균열 화이트 볼 + 연회색 더블 도트
 */
export function SquashBall({
  size = 12,
  matchType = 'PRACTICE',
  result = 'WIN',
}: SquashBallProps) {
  const isTournament = matchType === 'TOURNAMENT';
  const isLoss = result === 'LOSS';
  const isDraw = result === 'DRAW';

  const crackedPath =
    'M 12 1.8 A 10.2 10.2 0 0 1 21.0 7.2 L 19.2 9.1 L 22.0 10.2 A 10.2 10.2 0 0 1 17.6 20.5 L 15.7 19.0 L 14.3 21.9 A 10.2 10.2 0 0 1 3.7 17.9 L 5.6 15.7 L 2.2 14.8 A 10.2 10.2 0 0 1 12 1.8 Z';

  const mainCrack = 'M 5.6 15.7 L 10.3 13.5 L 14.4 14.6 L 19.2 9.1';
  const topCrack = 'M 11.7 2.0 L 12.6 5.5 L 14.4 7.0';
  const branchDownRight = 'M 14.4 14.6 L 15.7 19.0';
  const branchDownLeft = 'M 10.3 13.5 L 9.2 18.1 L 10.5 21.5';
  const crackHighlight = 'M 6.1 16.3 L 10.5 14.2 L 14.3 15.3 L 19.0 9.8';

  const bodyFill = isTournament
    ? isLoss
      ? '#F3F5F8'
      : '#FFFFFF'
    : isLoss
      ? '#39424E'
      : isDraw
        ? '#2B3138'
        : '#1E2023';

  const shadeFill = isTournament
    ? isLoss
      ? '#E1E6EE'
      : '#E3EAF3'
    : isLoss
      ? '#28303A'
      : '#121417';

  const dotFill = isTournament
    ? isLoss
      ? '#A5B1BF'
      : isDraw
        ? '#A8B5C4'
        : '#8498AE'
    : isLoss
      ? '#AEB8C4'
      : isDraw
        ? '#B0B8C4'
        : '#FFC107';

  const outlineColor = isLoss ? '#A6B3C2' : '#9EB0C4';
  const crackColor = isTournament ? '#EE5C4A' : '#0B0E12';

  return (
    <svg
      className={`ball ${isTournament ? 'tournament' : 'practice'} ${result.toLowerCase()}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {isLoss ? (
        <>
          <path
            d={crackedPath}
            fill={bodyFill}
            stroke={isTournament ? outlineColor : undefined}
            strokeWidth={isTournament ? 1.2 : undefined}
            strokeLinejoin="round"
            vectorEffect={isTournament ? 'non-scaling-stroke' : undefined}
          />
          <path
            d="M 10.3 13.5 L 14.4 14.6 L 15.7 19.0 L 14.3 21.9 L 10.5 21.5 L 9.2 18.1 Z"
            fill={shadeFill}
          />
          {!isTournament && (
            <path
              d={crackHighlight}
              fill="none"
              stroke="#7A8899"
              strokeWidth={1.15}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={mainCrack}
            fill="none"
            stroke={crackColor}
            strokeWidth={isTournament ? 1.4 : 1.45}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={topCrack}
            fill="none"
            stroke={crackColor}
            strokeWidth={1.1}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={branchDownRight}
            fill="none"
            stroke={crackColor}
            strokeWidth={1.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={branchDownLeft}
            fill="none"
            stroke={crackColor}
            strokeWidth={1.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="10.2" fill={bodyFill} />
          <path d="M 19.2 4.8 A 10.2 10.2 0 0 1 4.8 19.2 Q 17.4 17.4 19.2 4.8 Z" fill={shadeFill} />
          {isTournament && (
            <circle
              cx="12"
              cy="12"
              r="10.2"
              fill="none"
              stroke={outlineColor}
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </>
      )}
      <circle cx="9.7" cy="9.2" r={isLoss ? 1.65 : 1.8} fill={dotFill} />
      <circle cx="14.3" cy="9.2" r={isLoss ? 1.65 : 1.8} fill={dotFill} />
    </svg>
  );
}

/**
 * 개인 연습 스쿼시 라켓 뱃지 (3S 컬러: #082545 네이비 · #0066FF 로열블루 · #FFC107 옐로우 포인트)
 */
export function SquashRacket({ size = 14 }: { size?: number }) {
  return (
    <svg
      className="racket"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g transform="rotate(45 12 12)">
        {/* 스트링 메쉬 */}
        <ellipse cx="12" cy="7.3" rx="4.5" ry="5.6" fill="#F8FBFF" />
        <path
          d="M 9.8 2.8 V 11.8 M 12 1.9 V 12.7 M 14.2 2.8 V 11.8 M 8.1 5.2 H 15.9 M 7.7 7.3 H 16.3 M 8.2 9.4 H 15.8"
          stroke="#8FA5BE"
          strokeWidth="0.85"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {/* 오픈 스로트 + 로열블루 프레임 */}
        <path
          d="M 9.6 12.0 L 12 16.2 L 14.4 12.0"
          stroke="#0066FF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M 9.6 12.0 L 12 16.2 L 14.4 12.0"
          stroke="#082545"
          strokeWidth="0.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <ellipse
          cx="12"
          cy="7.3"
          rx="4.6"
          ry="5.7"
          stroke="#0066FF"
          strokeWidth="2.1"
          vectorEffect="non-scaling-stroke"
        />
        <ellipse
          cx="12"
          cy="7.3"
          rx="5.1"
          ry="6.2"
          stroke="#082545"
          strokeWidth="0.85"
          vectorEffect="non-scaling-stroke"
        />
        {/* 그립 핸들 + 옐로우 테이프 밴드 */}
        <line
          x1="12"
          y1="16.1"
          x2="12"
          y2="22.1"
          stroke="#082545"
          strokeWidth="2.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1="10.9"
          y1="17.1"
          x2="13.1"
          y2="17.1"
          stroke="#FFC107"
          strokeWidth="1.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  );
}

/**
 * 달력 셀 / 범례 / 세그먼트용 'ㄱ자' 텍스트 뱃지 (시안 1 기준)
 */
export function GCourtBadge({
  variant = 'cell',
}: {
  variant?: 'cell' | 'legend' | 'segment' | 'pill';
}) {
  return (
    <span className={`g-court-badge ${variant}`} aria-hidden="true">
      ㄱ자
    </span>
  );
}

/**
 * ㄱ자게임(3/4 Court) 평면도 아이콘 (시안 2 우상단 뱃지 기준)
 */
export function GCourtFloorIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="g-court-floor"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* 제외된 좌하단 1/4 코트 점선 */}
      <path
        d="M 3.5 12.2 V 20.5 H 12"
        stroke="#A4B2C2"
        strokeWidth="1.35"
        strokeDasharray="2.1 2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* ㄱ자 3/4 우드 코트 바닥 */}
      <path
        d="M 3.5 3.5 H 20.5 V 20.5 H 12.2 V 12.2 H 3.5 Z"
        fill="#E5AE72"
        stroke="#D84A38"
        strokeWidth="1.5"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* 우드 플로어 결 + 우하단 서비스 박스 라인 */}
      <path
        d="M 7.8 4.2 V 11.5 M 12.2 4.2 V 11.5 M 16.4 4.2 V 19.8"
        stroke="#CE9153"
        strokeWidth="0.8"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M 12.2 12.2 H 20.5 M 15.6 12.2 V 16.6 H 20.5"
        stroke="#D84A38"
        strokeWidth="1.25"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** 1:1 게임 세그먼트용 스쿼시 옐로우(#FFC107) 트로피 아이콘 */
function TrophyIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M 7 4 H 17 V 9.5 C 17 12.5 14.8 14.6 12 14.6 C 9.2 14.6 7 12.5 7 9.5 Z"
        fill="#FFC107"
        stroke="#D19400"
        strokeWidth="1.2"
      />
      <path
        d="M 7 6 H 4.5 C 4.5 9.2 5.6 10.8 7.3 11.2 M 17 6 H 19.5 C 19.5 9.2 18.4 10.8 16.7 11.2"
        stroke="#FFC107"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M 12 14.6 V 18.5 M 8.5 19.2 H 15.5"
        stroke="#D19400"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

type DayMarker =
  | { kind: 'ball'; matchType: MatchType; result: GameResult }
  | { kind: 'g_court' }
  | { kind: 'racket' };

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function formatDateKo(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
}

export function CalendarView({
  ctx,
  onCtxChange,
  venues,
  opponents,
  workouts,
  games,
  onAddVenue,
  onAddOpponent,
  onAddWorkout,
  onUpdateWorkout,
  onDeleteWorkout,
  onAddGame,
  onUpdateGame,
  onDeleteGame,
  onLinkGames,
  onUnlinkGame,
  onOpenQuickEntry,
}: Props) {
  const [month, setMonth] = useState<string>(() => ctx.date.slice(0, 7) || DEFAULT_MONTH);

  const [year, mon] = month.split('-').map(Number);
  const firstWeekday = new Date(year, mon - 1, 1).getDay();
  const daysInMonth = new Date(year, mon, 0).getDate();

  const workoutsById = useMemo(() => new Map(workouts.map((w) => [w.id, w])), [workouts]);

  const markersByDate = useMemo(() => {
    // 운동 종류별 달력 마커:
    // - G_COURT: 'ㄱ자' 뱃지 (점수/승패 없음)
    // - SOLO_PRACTICE: 라켓 아이콘 (점수/승패 없음)
    // - SINGLES_MATCH: 소속 게임마다 승/패 스쿼시공 (아직 게임이 없으면 라켓 1개)
    // - 운동 미연결 단독 1:1 게임: 승/패 스쿼시공
    const map = new Map<string, DayMarker[]>();
    const push = (date: string, m: DayMarker) => {
      const list = map.get(date) ?? [];
      list.push(m);
      map.set(date, list);
    };
    const wIds = new Set(workouts.map((w) => w.id));
    const sortedWorkouts = [...workouts].sort(
      (a, b) =>
        (a.startTime ?? '99').localeCompare(b.startTime ?? '99') ||
        a.createdAt.localeCompare(b.createdAt),
    );
    for (const w of sortedWorkouts) {
      const own = games.filter((g) => g.workoutId === w.id);
      const st = resolveSessionType(w, own.length > 0);
      if (st === 'G_COURT') {
        push(w.date, { kind: 'g_court' });
      } else if (st === 'SOLO_PRACTICE') {
        push(w.date, { kind: 'racket' });
      } else {
        if (own.length === 0) {
          push(w.date, { kind: 'racket' });
        } else {
          for (const g of own) {
            push(w.date, {
              kind: 'ball',
              matchType: g.matchType ?? 'PRACTICE',
              result: g.result,
            });
          }
        }
      }
    }
    for (const g of games) {
      if (g.workoutId && wIds.has(g.workoutId)) continue;
      push(g.date, { kind: 'ball', matchType: g.matchType ?? 'PRACTICE', result: g.result });
    }
    return map;
  }, [games, workouts]);

  const monthStats = useMemo(() => {
    const prefix = `${month}-`;
    // 승/게임 카운트는 SINGLES_MATCH(1:1 게임)만 집계
    const singlesGames = games.filter(
      (x) => x.date.startsWith(prefix) && isSinglesMatchGame(x, workoutsById),
    );
    const w = workouts.filter((x) => x.date.startsWith(prefix));
    return {
      games: singlesGames.length,
      wins: singlesGames.filter((x) => x.result === 'WIN').length,
      gCourtCount: w.filter((x) => x.sessionType === 'G_COURT').length,
      minutes: w.reduce((s, x) => s + x.durationMinutes, 0),
    };
  }, [games, workouts, workoutsById, month]);

  const dayGames = games.filter((g) => g.date === ctx.date);
  const dayWorkouts = workouts
    .filter((w) => w.date === ctx.date)
    .sort(
      (a, b) =>
        (a.startTime ?? '99').localeCompare(b.startTime ?? '99') ||
        a.createdAt.localeCompare(b.createdAt),
    );

  const cells: (number | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <section className="view" aria-label="캘린더">
      <header className="cal-head">
        <button
          type="button"
          className="icon-btn"
          aria-label="이전 달"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
        >
          <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        <h2 className="cal-title">
          {year}년 {mon}월
        </h2>
        <button
          type="button"
          className="icon-btn"
          aria-label="다음 달"
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
        >
          <ChevronRight size={22} strokeWidth={2} aria-hidden="true" />
        </button>
      </header>

      <div className="stats stats-4">
        <div className="stat">
          <b>{monthStats.games}</b>
          <span>1:1 게임</span>
        </div>
        <div className="stat">
          <b>{monthStats.wins}</b>
          <span>1:1 승</span>
        </div>
        <div className="stat stat-gcourt">
          <b>{monthStats.gCourtCount}</b>
          <span>ㄱ자게임</span>
        </div>
        <div className="stat">
          <b>{monthStats.minutes}</b>
          <span>운동(분)</span>
        </div>
      </div>

      <div className="cal-grid" role="grid" aria-label={`${year}년 ${mon}월`}>
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={`cal-wd ${i === 0 ? 'sun' : ''}`} role="columnheader">
            {w}
          </div>
        ))}
        {cells.map((day, idx) => {
          if (day === null) return <div key={`e${idx}`} className="cal-cell empty" />;
          const date = `${month}-${pad(day)}`;
          const items = markersByDate.get(date) ?? [];
          const n = items.length;
          const selected = date === ctx.date;
          return (
            <button
              key={date}
              type="button"
              role="gridcell"
              className={`cal-cell ${selected ? 'selected' : ''} ${idx % 7 === 0 ? 'sun' : ''}`}
              aria-selected={selected}
              aria-label={`${mon}월 ${day}일, 기록 ${n}회`}
              onClick={() => onCtxChange({ date })}
            >
              <span className="cal-day">{day}</span>
              <span className="cal-balls">
                {items.slice(0, MAX_BALLS).map((item, i) =>
                  item.kind === 'g_court' ? (
                    <GCourtBadge key={i} variant="cell" />
                  ) : item.kind === 'racket' ? (
                    <SquashRacket key={i} size={13} />
                  ) : (
                    <SquashBall
                      key={i}
                      size={12}
                      matchType={item.matchType}
                      result={item.result}
                    />
                  ),
                )}
                {n > MAX_BALLS && <small>+{n - MAX_BALLS}</small>}
              </span>
            </button>
          );
        })}
      </div>

      <div className="ball-legend" aria-label="스쿼시 기록 범례">
        <span className="legend-item">
          <SquashBall size={15} matchType="PRACTICE" result="WIN" />
          연습 승
        </span>
        <span className="legend-item">
          <SquashBall size={15} matchType="PRACTICE" result="LOSS" />
          연습 패
        </span>
        <span className="legend-item">
          <SquashBall size={15} matchType="TOURNAMENT" result="WIN" />
          대회 승
        </span>
        <span className="legend-item">
          <SquashBall size={15} matchType="TOURNAMENT" result="LOSS" />
          대회 패
        </span>
        <span className="legend-item">
          <GCourtBadge variant="legend" />
          ㄱ자게임
        </span>
        <span className="legend-item">
          <SquashRacket size={15} />
          개인연습 (운동만)
        </span>
      </div>

      <DayPanel
        date={ctx.date}
        ctx={ctx}
        onCtxChange={onCtxChange}
        venues={venues}
        opponents={opponents}
        workouts={dayWorkouts}
        games={games}
        dayGames={dayGames}
        onAddVenue={onAddVenue}
        onAddOpponent={onAddOpponent}
        onAddWorkout={onAddWorkout}
        onUpdateWorkout={onUpdateWorkout}
        onDeleteWorkout={onDeleteWorkout}
        onAddGame={onAddGame}
        onUpdateGame={onUpdateGame}
        onDeleteGame={onDeleteGame}
        onLinkGames={onLinkGames}
        onUnlinkGame={onUnlinkGame}
        onOpenQuickEntry={onOpenQuickEntry}
      />
    </section>
  );
}

interface DayPanelProps {
  date: string;
  ctx: SelectionContext;
  onCtxChange: (patch: Partial<SelectionContext>) => void;
  venues: Venue[];
  opponents: Opponent[];
  workouts: WorkoutSession[];
  games: GameRecord[];
  dayGames: GameRecord[];
  onAddVenue: Props['onAddVenue'];
  onAddOpponent: Props['onAddOpponent'];
  onAddWorkout: Props['onAddWorkout'];
  onUpdateWorkout: Props['onUpdateWorkout'];
  onDeleteWorkout: Props['onDeleteWorkout'];
  onAddGame: Props['onAddGame'];
  onUpdateGame: Props['onUpdateGame'];
  onDeleteGame: Props['onDeleteGame'];
  onLinkGames: Props['onLinkGames'];
  onUnlinkGame: Props['onUnlinkGame'];
  onOpenQuickEntry: () => void;
}

interface DragState {
  gameIds: string[];
  sourceWorkoutId?: string;
  label: string;
  x: number;
  y: number;
  active: boolean;
}

function findDropWorkoutIdAt(x: number, y: number, excludeWorkoutId?: string): string | null {
  if (typeof document === 'undefined') return null;
  const el = document.elementFromPoint(x, y);
  const card = el?.closest<HTMLElement>('[data-drop-workout-id]');
  const id = card?.dataset.dropWorkoutId ?? null;
  if (!id || id === excludeWorkoutId) return null;
  return id;
}

function DayPanel(p: DayPanelProps) {
  const [presetSessionType, setPresetSessionType] = useState<SessionType>('G_COURT');
  const [editorResetKey, setEditorResetKey] = useState(0);
  const [selectedOrphanIds, setSelectedOrphanIds] = useState<string[]>([]);
  const [bulkWorkoutId, setBulkWorkoutId] = useState<string>('');
  const [editingOrphanId, setEditingOrphanId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverWorkoutId, setHoverWorkoutId] = useState<string | null>(null);
  const [linkToast, setLinkToast] = useState('');

  const editorWrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const hoverRef = useRef<string | null>(null);

  const venueName = useCallback(
    (id?: string) => p.venues.find((v) => v.id === id)?.name,
    [p.venues],
  );
  const oppName = useCallback(
    (id?: string) => p.opponents.find((o) => o.id === id)?.name ?? '상대 미지정',
    [p.opponents],
  );

  const workoutIds = useMemo(() => new Set(p.workouts.map((w) => w.id)), [p.workouts]);
  const orphans = useMemo(
    () => p.dayGames.filter((g) => !g.workoutId || !workoutIds.has(g.workoutId)),
    [p.dayGames, workoutIds],
  );

  // 1:1 게임을 담을 수 있는 운동: SINGLES_MATCH + SOLO_PRACTICE (개인 연습에 넣으면 자동으로 1:1 게임 세션으로 전환)
  const dropTargetWorkouts = useMemo(
    () =>
      p.workouts.filter(
        (w) =>
          resolveSessionType(
            w,
            p.dayGames.some((g) => g.workoutId === w.id),
          ) !== 'G_COURT',
      ),
    [p.workouts, p.dayGames],
  );

  const singlesWorkouts = useMemo(
    () =>
      p.workouts.filter(
        (w) =>
          resolveSessionType(
            w,
            p.dayGames.some((g) => g.workoutId === w.id),
          ) === 'SINGLES_MATCH',
      ),
    [p.workouts, p.dayGames],
  );

  const orphanIdSet = useMemo(() => new Set(orphans.map((g) => g.id)), [orphans]);
  const validSelectedIds = useMemo(
    () => selectedOrphanIds.filter((id) => orphanIdSet.has(id)),
    [selectedOrphanIds, orphanIdSet],
  );

  const resolvedBulkWorkoutId = useMemo(() => {
    if (bulkWorkoutId && dropTargetWorkouts.some((w) => w.id === bulkWorkoutId)) {
      return bulkWorkoutId;
    }
    return singlesWorkouts[0]?.id ?? dropTargetWorkouts[0]?.id ?? '';
  }, [bulkWorkoutId, dropTargetWorkouts, singlesWorkouts]);

  useEffect(() => {
    if (!linkToast) return;
    const t = setTimeout(() => setLinkToast(''), 2600);
    return () => clearTimeout(t);
  }, [linkToast]);

  const performLinkGames = useCallback(
    async (gameIds: string[], targetWorkoutId: string) => {
      if (gameIds.length === 0 || !targetWorkoutId) return;
      const target = p.workouts.find((w) => w.id === targetWorkoutId);
      await p.onLinkGames(gameIds, targetWorkoutId);
      setSelectedOrphanIds((prev) => prev.filter((id) => !gameIds.includes(id)));
      const vLabel = venueName(target?.venueId) ?? '선택한 운동';
      setLinkToast(`${vLabel} 운동에 게임 ${gameIds.length}개를 포함했어요`);
    },
    [p, venueName],
  );

  // 터치(모바일) + 마우스(데스크톱) 공용 포인터 드래그앤드롭 + 상하 가장자리 자동 스크롤
  useEffect(() => {
    if (!drag) return;
    dragRef.current = drag;

    let rafId = 0;
    const autoScrollTick = () => {
      const cur = dragRef.current;
      if (cur?.active && typeof window !== 'undefined') {
        const edge = 105;
        let dy = 0;
        if (cur.y < edge) {
          dy = -Math.max(4, Math.round((edge - cur.y) / 6));
        } else if (cur.y > window.innerHeight - edge) {
          dy = Math.max(4, Math.round((cur.y - (window.innerHeight - edge)) / 6));
        }
        if (dy !== 0) {
          window.scrollBy(0, dy);
          const nextHover = findDropWorkoutIdAt(cur.x, cur.y, cur.sourceWorkoutId);
          if (hoverRef.current !== nextHover) {
            hoverRef.current = nextHover;
            setHoverWorkoutId(nextHover);
          }
        }
      }
      rafId = window.requestAnimationFrame(autoScrollTick);
    };
    rafId = window.requestAnimationFrame(autoScrollTick);

    const onMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const moved = cur.active || Math.hypot(e.clientX - cur.x, e.clientY - cur.y) > 5;
      const next: DragState = { ...cur, x: e.clientX, y: e.clientY, active: moved };
      dragRef.current = next;
      setDrag(next);
      if (moved) {
        const nextHover = findDropWorkoutIdAt(e.clientX, e.clientY, cur.sourceWorkoutId);
        if (hoverRef.current !== nextHover) {
          hoverRef.current = nextHover;
          setHoverWorkoutId(nextHover);
        }
      }
    };

    const finish = () => {
      const cur = dragRef.current;
      const targetId = hoverRef.current;
      dragRef.current = null;
      hoverRef.current = null;
      setDrag(null);
      setHoverWorkoutId(null);
      if (cur?.active && targetId) {
        void performLinkGames(cur.gameIds, targetId);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
  }, [Boolean(drag), performLinkGames]); // eslint-disable-line react-hooks/exhaustive-deps

  const startPointerDrag = (
    e: ReactPointerEvent<HTMLElement>,
    gameIds: string[],
    label: string,
    sourceWorkoutId?: string,
  ) => {
    if (dropTargetWorkouts.filter((w) => w.id !== sourceWorkoutId).length === 0) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const initial: DragState = {
      gameIds,
      sourceWorkoutId,
      label,
      x: e.clientX,
      y: e.clientY,
      active: false,
    };
    dragRef.current = initial;
    hoverRef.current = null;
    setDrag(initial);
  };

  const startHtml5Drag = (
    e: DragEvent<HTMLElement>,
    gameIds: string[],
    sourceWorkoutId?: string,
  ) => {
    if (dropTargetWorkouts.filter((w) => w.id !== sourceWorkoutId).length === 0) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(
      'application/x-squash-games',
      JSON.stringify({ gameIds, sourceWorkoutId }),
    );
  };

  const focusWorkoutEditor = (targetType: SessionType) => {
    setPresetSessionType(targetType);
    setEditorResetKey((k) => k + 1);
    setTimeout(() => {
      editorWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const input = editorWrapRef.current?.querySelector<HTMLInputElement>(
        'input[type="number"]',
      );
      input?.focus();
    }, 30);
  };

  const focusPracticeOrGCourtForm = () => {
    focusWorkoutEditor(presetSessionType === 'SINGLES_MATCH' ? 'G_COURT' : presetSessionType);
  };

  const jumpToScoreboardForSingles = () => {
    const latestSingles = [...singlesWorkouts].reverse()[0];
    const fallbackVenueId =
      latestSingles?.venueId ?? p.ctx.venueId ?? p.workouts[p.workouts.length - 1]?.venueId;
    p.onCtxChange({
      venueId: fallbackVenueId,
      workoutId: latestSingles?.id,
    });
    p.onOpenQuickEntry();
  };

  const toggleOrphanSelect = (id: string) => {
    setSelectedOrphanIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllOrphans = () => {
    if (validSelectedIds.length === orphans.length) {
      setSelectedOrphanIds([]);
    } else {
      setSelectedOrphanIds(orphans.map((g) => g.id));
    }
  };

  const formatWorkoutOption = (w: WorkoutSession) => {
    const st = resolveSessionType(
      w,
      p.dayGames.some((g) => g.workoutId === w.id),
    );
    const timePrefix = w.startTime ? `${w.startTime} ` : '';
    return `${timePrefix}${venueName(w.venueId) ?? '구장 미지정'} · ${w.durationMinutes}분 (${SESSION_TYPE_LABEL[st]})`;
  };

  const draggingGameIdSet = useMemo(
    () => new Set(drag?.active ? drag.gameIds : []),
    [drag],
  );

  return (
    <div className="panel">
      <h3 className="panel-title">{formatDateKo(p.date)}</h3>

      {linkToast && (
        <p className="toast" role="status">
          {linkToast}
        </p>
      )}

      <div className="sub-head">
        <h4 className="sub-title">운동 ({p.workouts.length})</h4>
      </div>
      {p.workouts.length === 0 && (
        <p className="empty-text">이 날 기록된 운동이 없어요. 아래 버튼으로 운동이나 1:1 게임을 기록하세요.</p>
      )}
      {p.workouts.map((w) => {
        const ownGames = p.dayGames.filter((g) => g.workoutId === w.id);
        const st = resolveSessionType(w, ownGames.length > 0);
        const canAcceptDrop = st !== 'G_COURT' && drag?.sourceWorkoutId !== w.id;
        return (
          <WorkoutCard
            {...p}
            key={w.id}
            workout={w}
            venueLabel={venueName(w.venueId)}
            games={ownGames}
            orphanIds={orphans.map((g) => g.id)}
            canMoveGamesBetweenWorkouts={dropTargetWorkouts.length > 1}
            isDropReady={Boolean(drag?.active && canAcceptDrop)}
            isDropHover={hoverWorkoutId === w.id && canAcceptDrop}
            draggingGameIdSet={draggingGameIdSet}
            onAbsorbAllOrphans={() => void performLinkGames(orphans.map((g) => g.id), w.id)}
            onStartGamePointerDrag={(e, g) =>
              startPointerDrag(e, [g.id], `${g.myScore}:${g.oppScore} · ${oppName(g.opponentId)}`, w.id)
            }
            onStartGameHtml5Drag={(e, g) => startHtml5Drag(e, [g.id], w.id)}
            onHtml5DragOver={(e) => {
              if (!canAcceptDrop) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (hoverWorkoutId !== w.id) setHoverWorkoutId(w.id);
            }}
            onHtml5DragLeave={() => {
              if (hoverWorkoutId === w.id) setHoverWorkoutId(null);
            }}
            onHtml5Drop={(e) => {
              if (!canAcceptDrop) return;
              e.preventDefault();
              setHoverWorkoutId(null);
              try {
                const raw = e.dataTransfer.getData('application/x-squash-games');
                if (!raw) return;
                const parsed = JSON.parse(raw) as {
                  gameIds?: string[];
                  sourceWorkoutId?: string;
                };
                if (
                  Array.isArray(parsed.gameIds) &&
                  parsed.gameIds.length > 0 &&
                  parsed.sourceWorkoutId !== w.id
                ) {
                  void performLinkGames(parsed.gameIds, w.id);
                }
              } catch {
                /* ignore malformed drag payload */
              }
            }}
          />
        );
      })}

      {orphans.length > 0 && (
        <div className="orphan-section">
          <div className="sub-head orphan-sub-head">
            <h4 className="sub-title">운동에 연결되지 않은 1:1 게임 ({orphans.length})</h4>
            {dropTargetWorkouts.length > 0 && orphans.length > 1 && (
              <div className="orphan-head-actions">
                <span
                  role="button"
                  tabIndex={0}
                  className="drag-all-pill"
                  draggable
                  aria-label={
                    validSelectedIds.length > 0
                      ? `선택한 게임 ${validSelectedIds.length}개 드래그하여 운동에 넣기`
                      : `미연결 게임 전체 ${orphans.length}개 드래그하여 운동에 넣기`
                  }
                  onPointerDown={(e) => {
                    const ids =
                      validSelectedIds.length > 0 ? validSelectedIds : orphans.map((g) => g.id);
                    startPointerDrag(e, ids, `게임 ${ids.length}개 일괄 이동`);
                  }}
                  onDragStart={(e) => {
                    const ids =
                      validSelectedIds.length > 0 ? validSelectedIds : orphans.map((g) => g.id);
                    startHtml5Drag(e, ids);
                  }}
                >
                  <GripVertical size={13} aria-hidden="true" />
                  {validSelectedIds.length > 0
                    ? `선택(${validSelectedIds.length}) 드래그`
                    : `전체(${orphans.length}) 드래그`}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost small"
                  onClick={toggleSelectAllOrphans}
                >
                  {validSelectedIds.length === orphans.length ? '선택 해제' : '전체 선택'}
                </button>
              </div>
            )}
          </div>

          {dropTargetWorkouts.length > 0 ? (
            <>
              <p className="hint">
                왼쪽 손잡이(⠿)를 끌어 바로 위 운동 카드에 놓거나, 아래에서 운동을 골라 한 번에 포함하세요.
              </p>
              <div className="orphan-bulk-bar">
                <select
                  className="input"
                  aria-label="포함할 대상 운동 선택"
                  value={resolvedBulkWorkoutId}
                  onChange={(e) => setBulkWorkoutId(e.target.value)}
                >
                  {dropTargetWorkouts.map((w) => (
                    <option key={w.id} value={w.id}>
                      {formatWorkoutOption(w)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-primary small"
                  disabled={!resolvedBulkWorkoutId}
                  onClick={() => {
                    const ids =
                      validSelectedIds.length > 0 ? validSelectedIds : orphans.map((g) => g.id);
                    void performLinkGames(ids, resolvedBulkWorkoutId);
                  }}
                >
                  <FolderInput size={15} aria-hidden="true" />
                  {validSelectedIds.length > 0
                    ? `선택 ${validSelectedIds.length}개 포함`
                    : `전체 ${orphans.length}개 포함`}
                </button>
              </div>
            </>
          ) : (
            <div className="orphan-empty-workout-box">
              <p className="hint">
                이 날 연결할 수 있는 운동이 아직 없어요. 아래 <b>운동 추가</b>에서 1:1 게임 운동을 저장하면 이{' '}
                {orphans.length}개 게임을 한 번에 포함할 수 있습니다.
              </p>
              <button
                type="button"
                className="btn btn-ghost small"
                onClick={() => focusWorkoutEditor('SINGLES_MATCH')}
              >
                <Plus size={15} aria-hidden="true" />
                1:1 운동 추가하고 {orphans.length}게임 포함하기
              </button>
            </div>
          )}

          <ul className="game-list">
            {orphans.map((g) => {
              const checked = validSelectedIds.includes(g.id);
              const isDraggingThis = draggingGameIdSet.has(g.id);
              const defaultPts =
                p.venues.find((v) => v.id === g.venueId)?.defaultPoints ?? 11;

              if (editingOrphanId === g.id) {
                return (
                  <li key={g.id} className="game-edit">
                    <GameForm
                      opponents={p.opponents}
                      onAddOpponent={p.onAddOpponent}
                      defaultPoints={defaultPts}
                      submitLabel="게임 수정"
                      initial={{
                        opponentId: g.opponentId,
                        pointSystem: g.pointSystem,
                        matchType: g.matchType ?? 'PRACTICE',
                        myScore: g.myScore,
                        oppScore: g.oppScore,
                      }}
                      onSubmit={async (d) => {
                        await p.onUpdateGame(g.id, d);
                        setEditingOrphanId(null);
                      }}
                      onCancel={() => setEditingOrphanId(null)}
                    />
                  </li>
                );
              }

              return (
                <li
                  key={g.id}
                  className={`game-row with-drag ${isDraggingThis ? 'is-dragging' : ''}`}
                  draggable={dropTargetWorkouts.length > 0}
                  onDragStart={(e) => startHtml5Drag(e, [g.id])}
                >
                  {dropTargetWorkouts.length > 0 && (
                    <span
                      role="button"
                      tabIndex={0}
                      className="drag-handle"
                      aria-label="드래그하여 위쪽 운동 카드에 포함"
                      title="끌어서 운동 카드에 놓기"
                      onPointerDown={(e) =>
                        startPointerDrag(
                          e,
                          [g.id],
                          `${g.myScore}:${g.oppScore} · ${oppName(g.opponentId)}`,
                        )
                      }
                    >
                      <GripVertical size={17} aria-hidden="true" />
                    </span>
                  )}

                  {dropTargetWorkouts.length > 0 && orphans.length > 1 && (
                    <button
                      type="button"
                      className={`orphan-check-btn ${checked ? 'checked' : ''}`}
                      aria-pressed={checked}
                      aria-label="일괄 포함 대상 선택"
                      onClick={() => toggleOrphanSelect(g.id)}
                    >
                      {checked ? (
                        <CheckSquare size={17} aria-hidden="true" />
                      ) : (
                        <Square size={17} aria-hidden="true" />
                      )}
                    </button>
                  )}

                  <GameLine g={g} opponents={p.opponents} venueLabel={venueName(g.venueId)} />

                  {dropTargetWorkouts.length === 1 && (
                    <button
                      type="button"
                      className="quick-link-btn"
                      aria-label="운동에 포함"
                      onClick={() => void performLinkGames([g.id], dropTargetWorkouts[0].id)}
                    >
                      포함
                    </button>
                  )}

                  {dropTargetWorkouts.length > 1 && (
                    <select
                      className="input orphan-link-select"
                      aria-label="포함할 운동 선택"
                      value=""
                      onChange={(e) =>
                        e.target.value && void performLinkGames([g.id], e.target.value)
                      }
                    >
                      <option value="">포함…</option>
                      {dropTargetWorkouts.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.startTime ?? ''} {venueName(w.venueId) ?? '구장 미지정'} · {w.durationMinutes}분
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label="게임 수정"
                    onClick={() => setEditingOrphanId(g.id)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label="게임 기록 삭제"
                    onClick={() => {
                      if (window.confirm('이 게임 기록을 삭제할까요?')) void p.onDeleteGame(g.id);
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="cal-action-split" role="group" aria-label="운동 및 1:1 게임 기록 바로가기">
        <button
          type="button"
          className="btn btn-ghost cal-split-btn"
          onClick={focusPracticeOrGCourtForm}
        >
          <Plus size={16} strokeWidth={2.3} aria-hidden="true" />
          <span>개인 연습/ㄱ자 기록</span>
        </button>
        <button
          type="button"
          className="btn btn-primary cal-split-btn"
          onClick={jumpToScoreboardForSingles}
        >
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
          <span>1:1 게임 추가 (스코어보드로)</span>
        </button>
      </div>

      <div ref={editorWrapRef} className="workout-editor-anchor">
        <WorkoutEditor
          key={`new-${p.date}-${p.workouts.length}-${editorResetKey}`}
          mode="create"
          title="운동 추가"
          venues={p.venues}
          opponents={p.opponents}
          orphanGames={orphans}
          initialVenueId={
            p.ctx.venueId ??
            p.workouts[p.workouts.length - 1]?.venueId ??
            orphans[orphans.length - 1]?.venueId
          }
          initialSessionType={presetSessionType}
          onSessionTypeChange={setPresetSessionType}
          onAddVenue={p.onAddVenue}
          onAddOpponent={p.onAddOpponent}
          onVenueChosen={(venueId) => p.onCtxChange({ venueId })}
          onSubmit={async (v) => {
            const saved = await p.onAddWorkout({
              date: p.date,
              venueId: v.venueId,
              durationMinutes: v.durationMinutes,
              startTime: v.startTime,
              sessionType: v.sessionType,
              includeGameIds: v.includeGameIds,
            });
            if (saved && v.includeGameIds && v.includeGameIds.length > 0) {
              setSelectedOrphanIds([]);
              setLinkToast(`새 운동에 미연결 게임 ${v.includeGameIds.length}개를 함께 포함했어요`);
            }
            if (saved && v.sessionType === 'SINGLES_MATCH' && v.goScoreboard) {
              p.onCtxChange({
                date: saved.date,
                venueId: saved.venueId,
                workoutId: saved.id,
              });
              p.onOpenQuickEntry();
            }
          }}
        />
      </div>

      {drag?.active &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`drag-ghost ${hoverWorkoutId ? 'over-target' : ''}`}
            style={{ left: `${drag.x}px`, top: `${drag.y}px` }}
            role="status"
          >
            <span className="drag-ghost-title">
              <GripVertical size={14} aria-hidden="true" />
              {drag.label}
            </span>
            <span className="drag-ghost-sub">
              {hoverWorkoutId
                ? '손을 떼면 이 운동에 포함됩니다!'
                : '위쪽 운동 카드 위에 놓아주세요'}
            </span>
          </div>,
          document.body,
        )}
    </div>
  );
}

function GameLine({
  g,
  opponents,
  venueLabel,
}: {
  g: GameRecord;
  opponents: Opponent[];
  venueLabel?: string;
}) {
  const mt = g.matchType ?? 'PRACTICE';
  const opp = opponents.find((o) => o.id === g.opponentId)?.name;
  return (
    <>
      <SquashBall size={20} matchType={mt} result={g.result} />
      <div className="game-line-body">
        <div className="game-line-top">
          <span className={`badge ${g.result.toLowerCase()}`}>{RESULT_LABEL[g.result]}</span>
          <span className="game-score">
            {g.myScore} : {g.oppScore}
          </span>
        </div>
        <span className="game-meta">
          {mt === 'TOURNAMENT' ? '대회 · ' : ''}
          {g.pointSystem}점제 · {opp ?? '상대 미지정'}
          {venueLabel ? ` · ${venueLabel}` : ''}
        </span>
      </div>
    </>
  );
}

interface WorkoutCardProps extends DayPanelProps {
  workout: WorkoutSession;
  venueLabel?: string;
  games: GameRecord[];
  orphanIds: string[];
  canMoveGamesBetweenWorkouts: boolean;
  isDropReady: boolean;
  isDropHover: boolean;
  draggingGameIdSet: ReadonlySet<string>;
  onAbsorbAllOrphans: () => void;
  onStartGamePointerDrag: (e: ReactPointerEvent<HTMLElement>, g: GameRecord) => void;
  onStartGameHtml5Drag: (e: DragEvent<HTMLElement>, g: GameRecord) => void;
  onHtml5DragOver: (e: DragEvent<HTMLDivElement>) => void;
  onHtml5DragLeave: () => void;
  onHtml5Drop: (e: DragEvent<HTMLDivElement>) => void;
}

function WorkoutCard(p: WorkoutCardProps) {
  const { workout: w } = p;
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editGameId, setEditGameId] = useState<string | null>(null);
  const defaultPoints = p.venues.find((v) => v.id === w.venueId)?.defaultPoints ?? 11;
  const sessionType = resolveSessionType(w, p.games.length > 0);
  const canAcceptGames = sessionType !== 'G_COURT';

  return (
    <div
      className={`workout workout-card session-${sessionType.toLowerCase()} ${
        p.isDropReady ? 'drop-ready' : ''
      } ${p.isDropHover ? 'drop-hover' : ''}`}
      data-drop-workout-id={canAcceptGames ? w.id : undefined}
      onDragOver={p.onHtml5DragOver}
      onDragLeave={p.onHtml5DragLeave}
      onDrop={p.onHtml5Drop}
    >
      {editing ? (
        <WorkoutEditor
          mode="edit"
          title="운동 수정"
          submitLabel="수정 저장"
          venues={p.venues}
          opponents={p.opponents}
          initialVenueId={w.venueId}
          initialMinutes={w.durationMinutes}
          initialStart={w.startTime}
          initialSessionType={sessionType}
          onAddVenue={p.onAddVenue}
          onAddOpponent={p.onAddOpponent}
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await p.onUpdateWorkout(w.id, v);
            setEditing(false);
          }}
        />
      ) : (
        <div className="workout-head">
          <div className="workout-info">
            <div className="workout-title-row">
              <b>{p.venueLabel ?? '구장 미지정'}</b>
              <span className={`session-pill ${sessionType.toLowerCase()}`}>
                {sessionType === 'G_COURT' && <GCourtFloorIcon size={13} />}
                {sessionType === 'SOLO_PRACTICE' && <SquashRacket size={12} />}
                {sessionType === 'SINGLES_MATCH' && <TrophyIcon size={12} />}
                {SESSION_TYPE_LABEL[sessionType]}
              </span>
            </div>
            <span className="game-meta">
              {w.startTime ? `${w.startTime} · ` : ''}
              {w.durationMinutes}분{w.calories ? ` · ${w.calories}kcal` : ''}
            </span>
          </div>
          <button
            type="button"
            className="icon-btn small"
            aria-label="운동 수정"
            onClick={() => setEditing(true)}
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn small"
            aria-label="운동 삭제"
            onClick={() => {
              if (
                window.confirm(
                  p.games.length > 0
                    ? `이 운동과 안에 있는 게임 ${p.games.length}개를 모두 삭제할까요?`
                    : '이 운동 기록을 삭제할까요?',
                )
              )
                void p.onDeleteWorkout(w.id);
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {p.isDropReady && (
        <div className="drop-zone-banner">
          <FolderInput size={15} aria-hidden="true" />
          <span>
            {p.isDropHover
              ? sessionType === 'SOLO_PRACTICE'
                ? '여기에 놓으면 1:1 게임 운동으로 전환되며 포함됩니다'
                : '여기에 놓아 이 운동에 포함'
              : '여기로 게임을 끌어다 놓으세요'}
          </span>
        </div>
      )}

      {sessionType === 'G_COURT' && (
        <p className="empty-text session-note">
          ㄱ자 게임 기록됨 (점수 없이 운동만, 달력에 ‘ㄱ자’ 표시)
        </p>
      )}

      {sessionType === 'SOLO_PRACTICE' && (
        <>
          <p className="empty-text session-note">
            개인 연습 기록됨 (점수 없이 운동만, 달력에 라켓 표시)
          </p>
          {p.orphanIds.length > 0 && !editing && (
            <button
              type="button"
              className="absorb-orphans-btn"
              onClick={p.onAbsorbAllOrphans}
            >
              <FolderInput size={14} aria-hidden="true" />
              미연결 1:1 게임 {p.orphanIds.length}개 이 운동에 포함 (1:1로 전환)
            </button>
          )}
        </>
      )}

      {sessionType === 'SINGLES_MATCH' && (
        <>
          {p.games.length > 0 && (
            <ul className="game-list nested">
              {p.games.map((g) =>
                editGameId === g.id ? (
                  <li key={g.id} className="game-edit">
                    <GameForm
                      opponents={p.opponents}
                      onAddOpponent={p.onAddOpponent}
                      defaultPoints={defaultPoints}
                      submitLabel="게임 수정"
                      initial={{
                        opponentId: g.opponentId,
                        pointSystem: g.pointSystem,
                        matchType: g.matchType ?? 'PRACTICE',
                        myScore: g.myScore,
                        oppScore: g.oppScore,
                      }}
                      onSubmit={async (d) => {
                        await p.onUpdateGame(g.id, d);
                        setEditGameId(null);
                      }}
                      onCancel={() => setEditGameId(null)}
                    />
                  </li>
                ) : (
                  <li
                    key={g.id}
                    className={`game-row with-drag ${
                      p.draggingGameIdSet.has(g.id) ? 'is-dragging' : ''
                    }`}
                    draggable={p.canMoveGamesBetweenWorkouts}
                    onDragStart={(e) => p.onStartGameHtml5Drag(e, g)}
                  >
                    {p.canMoveGamesBetweenWorkouts && (
                      <span
                        role="button"
                        tabIndex={0}
                        className="drag-handle"
                        aria-label="다른 운동 카드로 드래그 이동"
                        title="끌어서 다른 운동으로 이동"
                        onPointerDown={(e) => p.onStartGamePointerDrag(e, g)}
                      >
                        <GripVertical size={16} aria-hidden="true" />
                      </span>
                    )}
                    <GameLine g={g} opponents={p.opponents} />
                    <button
                      type="button"
                      className="icon-btn small"
                      aria-label="게임 수정"
                      onClick={() => {
                        setAdding(false);
                        setEditGameId(g.id);
                      }}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn small"
                      aria-label="운동에서 게임 연결 해제"
                      title="운동에서 연결 해제 (게임 기록은 유지됨)"
                      onClick={() => void p.onUnlinkGame(g.id)}
                    >
                      <Unlink2 size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn small"
                      aria-label="게임 삭제"
                      onClick={() => {
                        if (window.confirm('이 게임을 삭제할까요?')) void p.onDeleteGame(g.id);
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ),
              )}
            </ul>
          )}
          {p.games.length === 0 && !adding && (
            <p className="empty-text session-note">
              등록된 1:1 게임 점수가 없습니다. 미연결 게임을 끌어다 놓거나 아래에서 추가하세요.
            </p>
          )}

          {p.orphanIds.length > 0 && !adding && !editing && (
            <button
              type="button"
              className="absorb-orphans-btn"
              onClick={p.onAbsorbAllOrphans}
            >
              <FolderInput size={14} aria-hidden="true" />
              미연결 1:1 게임 {p.orphanIds.length}개 이 운동에 모두 포함
            </button>
          )}

          {adding ? (
            <GameForm
              opponents={p.opponents}
              onAddOpponent={p.onAddOpponent}
              defaultPoints={defaultPoints}
              submitLabel="게임 추가"
              onSubmit={async (d) => {
                await p.onAddGame(w.id, d);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <div className="field-row">
              <button
                type="button"
                className="btn btn-primary small"
                onClick={() => {
                  setEditGameId(null);
                  setAdding(true);
                }}
              >
                <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
                게임 추가
              </button>
              <button
                type="button"
                className="btn btn-ghost small"
                onClick={() => {
                  p.onCtxChange({ venueId: w.venueId, workoutId: w.id });
                  p.onOpenQuickEntry();
                }}
              >
                스코어보드로 기록
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface WorkoutEditorProps {
  mode: 'create' | 'edit';
  title: string;
  submitLabel?: string;
  venues: Venue[];
  opponents: Opponent[];
  orphanGames?: GameRecord[];
  initialVenueId?: string;
  initialMinutes?: number;
  initialStart?: string;
  initialSessionType?: SessionType;
  onSessionTypeChange?: (type: SessionType) => void;
  onAddVenue: (input: NewVenueInput) => Promise<Venue>;
  onAddOpponent: (name: string) => Promise<Opponent>;
  onVenueChosen?: (venueId: string | undefined) => void;
  onCancel?: () => void;
  onSubmit: (v: {
    venueId: string;
    durationMinutes: number;
    startTime?: string;
    sessionType: SessionType;
    includeGameIds?: string[];
    goScoreboard?: boolean;
  }) => Promise<void>;
}

/** 운동(운동 종류 + 구장 + 운동시간 필수) 추가/수정 공용 폼 */
function WorkoutEditor(p: WorkoutEditorProps) {
  const [sessionType, setSessionType] = useState<SessionType>(
    p.initialSessionType ?? 'G_COURT',
  );
  const [venueId, setVenueId] = useState<string | undefined>(p.initialVenueId);
  const [minutes, setMinutes] = useState(p.initialMinutes ? String(p.initialMinutes) : '');
  const [start, setStart] = useState(p.initialStart ?? '');
  const [includeOrphans, setIncludeOrphans] = useState(true);
  const [msg, setMsg] = useState('');

  const orphanCount = p.orphanGames?.length ?? 0;
  const shouldIncludeOrphans =
    p.mode === 'create' &&
    sessionType === 'SINGLES_MATCH' &&
    orphanCount > 0 &&
    includeOrphans;

  const chooseSessionType = (next: SessionType) => {
    setSessionType(next);
    setMsg('');
    p.onSessionTypeChange?.(next);
  };

  const defaultSubmitLabel =
    p.mode === 'edit'
      ? '수정 저장'
      : sessionType === 'G_COURT'
        ? 'ㄱ자게임 기록 저장'
        : sessionType === 'SOLO_PRACTICE'
          ? '개인 연습 기록 저장'
          : shouldIncludeOrphans
            ? `1:1 운동 저장 (${orphanCount}게임 포함)`
            : '1:1 운동 저장 후 스코어보드로';

  const submit = async (options?: { goScoreboard?: boolean }) => {
    const n = Number(minutes);
    if (!venueId) {
      setMsg('구장을 선택하세요 (필수).');
      return;
    }
    if (!Number.isInteger(n) || n < 1 || n > 1440) {
      setMsg('운동 시간은 1~1440 사이의 정수(분)로 입력하세요 (필수).');
      return;
    }
    const goScoreboard =
      options?.goScoreboard ??
      (p.mode === 'create' && sessionType === 'SINGLES_MATCH' && !shouldIncludeOrphans);
    await p.onSubmit({
      venueId,
      durationMinutes: n,
      startTime: start || undefined,
      sessionType,
      includeGameIds: shouldIncludeOrphans ? p.orphanGames?.map((g) => g.id) : undefined,
      goScoreboard,
    });
    setMinutes('');
    setStart('');
    setMsg(
      sessionType === 'G_COURT'
        ? 'ㄱ자게임 운동을 저장했어요'
        : sessionType === 'SOLO_PRACTICE'
          ? '개인 연습 운동을 저장했어요'
          : '1:1 운동을 저장했어요',
    );
  };

  return (
    <div className="workout-editor">
      <div className="workout-editor-title">{p.title}</div>

      <div className="field">
        <span className="field-label">운동 종류</span>
        <div className="session-seg" role="radiogroup" aria-label="운동 종류 선택">
          <button
            type="button"
            role="radio"
            aria-checked={sessionType === 'SOLO_PRACTICE'}
            className={`session-seg-btn ${sessionType === 'SOLO_PRACTICE' ? 'on' : ''}`}
            onClick={() => chooseSessionType('SOLO_PRACTICE')}
          >
            <span className="session-seg-main">
              <SquashRacket size={16} />
              <span>개인 연습</span>
            </span>
            <small className="session-seg-sub">(운동만)</small>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={sessionType === 'G_COURT'}
            className={`session-seg-btn ${sessionType === 'G_COURT' ? 'on' : ''}`}
            onClick={() => chooseSessionType('G_COURT')}
          >
            <span className="g-corner-dot" aria-hidden="true">
              ㄱ
            </span>
            <span className="session-seg-main">
              <GCourtBadge variant="segment" />
              <span>ㄱ자게임</span>
            </span>
            <small className="session-seg-sub">(점수 없음)</small>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={sessionType === 'SINGLES_MATCH'}
            className={`session-seg-btn ${sessionType === 'SINGLES_MATCH' ? 'on' : ''}`}
            onClick={() => chooseSessionType('SINGLES_MATCH')}
          >
            <span className="session-seg-main">
              <TrophyIcon size={15} />
              <span>1:1 게임</span>
            </span>
            <small className="session-seg-sub">(스코어보드 연동)</small>
          </button>
        </div>

        <div className="session-hints">
          {sessionType === 'G_COURT' && (
            <p className="hint">
              ※ ㄱ자게임은 점수를 집계하지 않고 운동 시간만 바로 기록됩니다 (달력에 ‘ㄱ자’ 표시)
            </p>
          )}
          {sessionType === 'SOLO_PRACTICE' && (
            <p className="hint">
              ※ 혼자 연습한 운동만 기록됩니다 (달력에 라켓 뱃지 표시)
            </p>
          )}
          {sessionType === 'SINGLES_MATCH' && (
            <p className="hint">
              {p.mode === 'create'
                ? orphanCount > 0
                  ? '※ 이미 기록된 미연결 1:1 게임을 새 운동에 바로 묶어 저장할 수 있습니다'
                  : '※ 운동 시간을 저장한 뒤 스코어보드로 이동하거나, 운동만 먼저 저장할 수 있습니다'
                : '※ 1:1 게임 점수·승패 및 상대 전적이 집계되는 운동 세션입니다'}
            </p>
          )}
        </div>
      </div>

      {p.mode === 'create' && sessionType === 'SINGLES_MATCH' && orphanCount > 0 && (
        <label className="include-orphans-box">
          <input
            type="checkbox"
            checked={includeOrphans}
            onChange={(e) => setIncludeOrphans(e.target.checked)}
          />
          <span>이 날의 미연결 1:1 게임 {orphanCount}개를 이 운동에 바로 포함</span>
        </label>
      )}

      <VenueOpponentPicker
        venues={p.venues}
        opponents={p.opponents}
        venueId={venueId}
        onVenueChange={(id) => {
          setVenueId(id);
          setMsg('');
          p.onVenueChosen?.(id);
        }}
        onOpponentChange={() => undefined}
        onAddVenue={p.onAddVenue}
        onAddOpponent={p.onAddOpponent}
        showOpponent={false}
      />

      <div className="workout-time-grid">
        <div className="field">
          <label className="field-label" htmlFor={`dur-input-${p.mode}`}>
            운동 시간(분)
          </label>
          <input
            id={`dur-input-${p.mode}`}
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            placeholder="예: 52"
            aria-label="운동 시간(분)"
            value={minutes}
            onChange={(e) => {
              setMinutes(e.target.value);
              setMsg('');
            }}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`start-input-${p.mode}`}>
            시작 시각 (선택)
          </label>
          <input
            id={`start-input-${p.mode}`}
            className="input"
            type="time"
            aria-label="시작 시각 (선택)"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </div>
      </div>

      <div className="chips">
        {[30, 60, 90, 120].map((m) => (
          <button
            key={m}
            type="button"
            className={`chip ${minutes === String(m) ? 'on' : ''}`}
            onClick={() => {
              setMinutes(String(m));
              setMsg('');
            }}
          >
            {m}분
          </button>
        ))}
      </div>

      <div className="field-row editor-submit-row">
        <button type="button" className="btn btn-primary" onClick={() => void submit()}>
          {p.submitLabel ?? defaultSubmitLabel}
        </button>
        {p.mode === 'create' && sessionType === 'SINGLES_MATCH' && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void submit({ goScoreboard: shouldIncludeOrphans })}
          >
            {shouldIncludeOrphans ? '저장 후 스코어보드로' : '운동만 먼저 저장'}
          </button>
        )}
        {p.onCancel && (
          <button type="button" className="btn btn-ghost" onClick={p.onCancel}>
            취소
          </button>
        )}
      </div>
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
