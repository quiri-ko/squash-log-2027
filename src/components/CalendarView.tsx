import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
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
  onLinkGame: (gameId: string, workoutId: string) => Promise<void>;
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
  onLinkGame,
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
        onLinkGame={onLinkGame}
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
  onLinkGame: Props['onLinkGame'];
  onOpenQuickEntry: () => void;
}

function DayPanel(p: DayPanelProps) {
  const [presetSessionType, setPresetSessionType] = useState<SessionType>('G_COURT');
  const [presetNonce, setPresetNonce] = useState(0);
  const editorWrapRef = useRef<HTMLDivElement>(null);

  const venueName = (id?: string) => p.venues.find((v) => v.id === id)?.name;
  const workoutIds = new Set(p.workouts.map((w) => w.id));
  const orphans = p.dayGames.filter((g) => !g.workoutId || !workoutIds.has(g.workoutId));
  const linkableSinglesWorkouts = p.workouts.filter(
    (w) =>
      resolveSessionType(
        w,
        p.dayGames.some((g) => g.workoutId === w.id),
      ) === 'SINGLES_MATCH',
  );

  const focusPracticeOrGCourtForm = () => {
    setPresetSessionType((cur) => (cur === 'SINGLES_MATCH' ? 'G_COURT' : cur));
    setPresetNonce((n) => n + 1);
    editorWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const jumpToScoreboardForSingles = () => {
    const latestSingles = [...linkableSinglesWorkouts].reverse()[0];
    const fallbackVenueId =
      latestSingles?.venueId ?? p.ctx.venueId ?? p.workouts[p.workouts.length - 1]?.venueId;
    p.onCtxChange({
      venueId: fallbackVenueId,
      workoutId: latestSingles?.id,
    });
    p.onOpenQuickEntry();
  };

  return (
    <div className="panel">
      <h3 className="panel-title">{formatDateKo(p.date)}</h3>

      <div className="sub-head">
        <h4 className="sub-title">운동 ({p.workouts.length})</h4>
      </div>
      {p.workouts.length === 0 && (
        <p className="empty-text">이 날 기록된 운동이 없어요. 아래 버튼으로 운동이나 1:1 게임을 기록하세요.</p>
      )}
      {p.workouts.map((w) => (
        <WorkoutCard
          {...p}
          key={w.id}
          workout={w}
          venueLabel={venueName(w.venueId)}
          games={p.dayGames.filter((g) => g.workoutId === w.id)}
        />
      ))}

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
          key={`new-${p.date}-${p.workouts.length}`}
          mode="create"
          title="운동 추가"
          venues={p.venues}
          opponents={p.opponents}
          initialVenueId={p.ctx.venueId ?? p.workouts[p.workouts.length - 1]?.venueId}
          initialSessionType={presetSessionType}
          presetSignal={presetNonce}
          onSessionTypeChange={setPresetSessionType}
          onAddVenue={p.onAddVenue}
          onAddOpponent={p.onAddOpponent}
          onVenueChosen={(venueId) => p.onCtxChange({ venueId })}
          onSubmit={async (v) => {
            const saved = await p.onAddWorkout({ date: p.date, ...v });
            if (saved && v.sessionType === 'SINGLES_MATCH') {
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

      {orphans.length > 0 && (
        <>
          <div className="sub-head">
            <h4 className="sub-title">운동에 연결되지 않은 1:1 게임 ({orphans.length})</h4>
          </div>
          <ul className="game-list">
            {orphans.map((g) => (
              <li key={g.id} className="game-row">
                <GameLine g={g} opponents={p.opponents} venueLabel={venueName(g.venueId)} />
                {linkableSinglesWorkouts.length > 0 && (
                  <select
                    className="input small"
                    aria-label="연결할 1:1 운동 선택"
                    value=""
                    onChange={(e) => e.target.value && void p.onLinkGame(g.id, e.target.value)}
                  >
                    <option value="">1:1 운동에 연결…</option>
                    {linkableSinglesWorkouts.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.startTime ?? ''} {venueName(w.venueId) ?? '구장 미지정'} · {w.durationMinutes}분
                      </option>
                    ))}
                  </select>
                )}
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
            ))}
          </ul>
        </>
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
      <span className={`badge ${g.result.toLowerCase()}`}>{RESULT_LABEL[g.result]}</span>
      <span className="game-score">
        {g.myScore} : {g.oppScore}
      </span>
      <span className="game-meta">
        {mt === 'TOURNAMENT' ? '대회 · ' : ''}
        {g.pointSystem}점제 · {opp ?? '상대 미지정'}
        {venueLabel ? ` · ${venueLabel}` : ''}
      </span>
    </>
  );
}

function WorkoutCard(
  p: DayPanelProps & { workout: WorkoutSession; venueLabel?: string; games: GameRecord[] },
) {
  const { workout: w } = p;
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editGameId, setEditGameId] = useState<string | null>(null);
  const defaultPoints = p.venues.find((v) => v.id === w.venueId)?.defaultPoints ?? 11;
  const sessionType = resolveSessionType(w, p.games.length > 0);

  return (
    <div className={`workout workout-card session-${sessionType.toLowerCase()}`}>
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

      {sessionType === 'G_COURT' && (
        <p className="empty-text session-note">
          ㄱ자 게임 기록됨 (점수 없이 운동만, 달력에 ‘ㄱ자’ 표시)
        </p>
      )}

      {sessionType === 'SOLO_PRACTICE' && (
        <p className="empty-text session-note">
          개인 연습 기록됨 (점수 없이 운동만, 달력에 라켓 표시)
        </p>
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
                  <li key={g.id} className="game-row">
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
              등록된 1:1 게임 점수가 없습니다. 아래에서 바로 추가하거나 스코어보드로 기록하세요.
            </p>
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
  initialVenueId?: string;
  initialMinutes?: number;
  initialStart?: string;
  initialSessionType?: SessionType;
  presetSignal?: number;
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
  const [msg, setMsg] = useState('');
  const minutesInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!p.presetSignal) return;
    if (sessionType === 'SINGLES_MATCH') {
      setSessionType('G_COURT');
      p.onSessionTypeChange?.('G_COURT');
    }
    minutesInputRef.current?.focus();
  }, [p.presetSignal]); // eslint-disable-line react-hooks/exhaustive-deps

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
          : '1:1 운동 저장 후 스코어보드로';

  const submit = async () => {
    const n = Number(minutes);
    if (!venueId) {
      setMsg('구장을 선택하세요 (필수).');
      return;
    }
    if (!Number.isInteger(n) || n < 1 || n > 1440) {
      setMsg('운동 시간은 1~1440 사이의 정수(분)로 입력하세요 (필수).');
      return;
    }
    await p.onSubmit({
      venueId,
      durationMinutes: n,
      startTime: start || undefined,
      sessionType,
    });
    setMinutes('');
    setStart('');
    setMsg(
      sessionType === 'G_COURT'
        ? 'ㄱ자게임 운동을 저장했어요'
        : sessionType === 'SOLO_PRACTICE'
          ? '개인 연습 운동을 저장했어요'
          : '저장했어요',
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
                ? '※ 운동 시간을 저장한 뒤 스코어보드로 이동해 1:1 점수를 기록합니다 (달력에 승/패 공 표시)'
                : '※ 1:1 게임 점수·승패 및 상대 전적이 집계되는 운동 세션입니다'}
            </p>
          )}
        </div>
      </div>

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
            ref={minutesInputRef}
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

      <div className="field-row">
        <button type="button" className="btn btn-primary" onClick={() => void submit()}>
          {p.submitLabel ?? defaultSubmitLabel}
        </button>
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
