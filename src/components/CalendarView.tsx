import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import type {
  GameRecord,
  GameResult,
  MatchType,
  Opponent,
  SelectionContext,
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
  }) => Promise<void>;
  onUpdateWorkout: (
    id: string,
    patch: { venueId: string; durationMinutes: number; startTime?: string },
  ) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onAddGame: (workoutId: string, draft: GameDraft) => Promise<void>;
  onUpdateGame: (id: string, draft: GameDraft) => Promise<void>;
  onDeleteGame: (id: string) => Promise<void>;
  onLinkGame: (gameId: string, workoutId: string) => Promise<void>;
  /** 선택한 날짜/구장/상대를 유지한 채 스코어보드 간편 입력으로 이동 */
  onOpenQuickEntry: () => void;
}


interface SquashBallProps {
  size?: number;
  matchType?: MatchType;
  result?: GameResult;
}

/**
 * 4종 스쿼시공 아이콘 (연습/대회 × 승/패)
 * - 연습 + WIN: 온전한 검정 볼 + 선명한 옐로우 더블 도트
 * - 연습 + LOSS: 균열 다크 차콜 볼 + 그레이 더블 도트
 * - 대회 + WIN: 온전한 화이트 글래스코트 볼 + 블루그레이 더블 도트 (얇은 외곽선)
 * - 대회 + LOSS: 코럴/레드 균열 화이트 볼 + 연회색 더블 도트 (얇은 외곽선)
 * - vectorEffect="non-scaling-stroke" 로 달력 축소 시에도 균열 선이 1.2~1.5px 로 유지됨
 */
export function SquashBall({
  size = 12,
  matchType = 'PRACTICE',
  result = 'WIN',
}: SquashBallProps) {
  const isTournament = matchType === 'TOURNAMENT';
  const isLoss = result === 'LOSS';
  const isDraw = result === 'DRAW';

  // 원형(r=10.2)을 유지하면서 3곳에 얕고 선명한 V-노치를 파서 깨진 공 실루엣 표현
  const crackedPath =
    'M 12 1.8 A 10.2 10.2 0 0 1 21.0 7.2 L 19.3 9.0 L 22.0 10.1 A 10.2 10.2 0 0 1 17.6 20.5 L 15.8 19.1 L 14.4 21.9 A 10.2 10.2 0 0 1 3.7 17.9 L 5.6 15.8 L 2.2 14.9 A 10.2 10.2 0 0 1 12 1.8 Z';

  // 더블 도트(y=9.2) 아래로 지나는 메인 균열 + 갈라짐
  const mainCrack = 'M 5.6 15.8 L 10.5 13.7 L 14.5 14.7 L 19.3 9.0';
  const branchDownRight = 'M 14.5 14.7 L 15.8 19.1';
  const branchDownLeft = 'M 10.5 13.7 L 9.5 18.2 L 10.6 21.4';
  const crackHighlight = 'M 6.1 16.4 L 10.6 14.4 L 14.3 15.4 L 19.1 9.8';

  const bodyFill = isTournament
    ? isLoss
      ? '#F3F5F8'
      : '#FFFFFF'
    : isLoss
      ? '#414B57'
      : isDraw
        ? '#2B3138'
        : '#1E2023';

  const shadeFill = isTournament
    ? isLoss
      ? '#E3E8EF'
      : '#E5ECF4'
    : isLoss
      ? '#2C343E'
      : '#121417';

  const dotFill = isTournament
    ? isLoss
      ? '#A3AFBD'
      : isDraw
        ? '#A8B5C4'
        : '#8B9EB2'
    : isLoss
      ? '#B1BAC6'
      : isDraw
        ? '#B0B8C4'
        : '#FFE01B';

  const outlineColor = isLoss ? '#A6B3C2' : '#9EB0C4';
  const crackColor = isTournament ? '#EE6250' : '#0B0E12';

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
            d="M 10.5 13.7 L 14.5 14.7 L 15.8 19.1 L 14.4 21.9 L 10.6 21.4 L 9.5 18.2 Z"
            fill={shadeFill}
          />
          {!isTournament && (
            <path
              d={crackHighlight}
              fill="none"
              stroke="#7E8B9B"
              strokeWidth={1.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={mainCrack}
            fill="none"
            stroke={crackColor}
            strokeWidth={isTournament ? 1.35 : 1.4}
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
      <circle cx="9.7" cy="9.2" r={isLoss ? 1.65 : 1.75} fill={dotFill} />
      <circle cx="14.3" cy="9.2" r={isLoss ? 1.65 : 1.75} fill={dotFill} />
    </svg>
  );
}

/**
 * 스쿼시 라켓 아이콘 (디자인 가이드 Custom Squash Icon Set 참고)
 * - 게임 결과 없이 운동 시간만 기록된 날(OCR/수기 운동)에 표시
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
      {/* 대각선 티어드롭 헤드 (우상단) */}
      <g transform="rotate(45 12 12)">
        <ellipse
          cx="12"
          cy="7.5"
          rx="4.6"
          ry="5.8"
          stroke="#082545"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        {/* 라켓 스트링 */}
        <path
          d="M 9.8 3.2 V 11.8 M 12 1.9 V 13.1 M 14.2 3.2 V 11.8 M 8.1 5.4 H 15.9 M 7.6 7.5 H 16.4 M 8.2 9.6 H 15.8"
          stroke="#082545"
          strokeWidth="0.9"
          strokeLinecap="round"
          opacity="0.72"
          vectorEffect="non-scaling-stroke"
        />
        {/* 스로트 + 그립 핸들 */}
        <path
          d="M 10.1 12.6 L 12 16.4 L 13.9 12.6 M 12 16.2 V 21.8"
          stroke="#082545"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1="12"
          y1="18.6"
          x2="12"
          y2="21.8"
          stroke="#0066FF"
          strokeWidth="2.3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  );
}

type DayMarker =
  | { kind: 'ball'; matchType: MatchType; result: GameResult }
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

  const markersByDate = useMemo(() => {
    // 운동 단위: 게임이 있으면 게임마다 공 아이콘, 게임이 없으면 라켓 1개. 운동에 연결 안 된 게임도 공으로 표시
    const map = new Map<string, DayMarker[]>();
    const push = (date: string, m: DayMarker) => {
      const list = map.get(date) ?? [];
      list.push(m);
      map.set(date, list);
    };
    const wIds = new Set(workouts.map((w) => w.id));
    for (const w of workouts) {
      const own = games.filter((g) => g.workoutId === w.id);
      if (own.length === 0) push(w.date, { kind: 'racket' });
      for (const g of own) push(w.date, { kind: 'ball', matchType: g.matchType ?? 'PRACTICE', result: g.result });
    }
    for (const g of games) {
      if (g.workoutId && wIds.has(g.workoutId)) continue;
      push(g.date, { kind: 'ball', matchType: g.matchType ?? 'PRACTICE', result: g.result });
    }
    return map;
  }, [games, workouts]);

  const monthStats = useMemo(() => {
    const prefix = `${month}-`;
    const g = games.filter((x) => x.date.startsWith(prefix));
    const w = workouts.filter((x) => x.date.startsWith(prefix));
    return {
      games: g.length,
      wins: g.filter((x) => x.result === 'WIN').length,
      minutes: w.reduce((s, x) => s + x.durationMinutes, 0),
    };
  }, [games, workouts, month]);


  const dayGames = games.filter((g) => g.date === ctx.date);
  const dayWorkouts = workouts
    .filter((w) => w.date === ctx.date)
    .sort((a, b) => (a.startTime ?? "99").localeCompare(b.startTime ?? "99") || a.createdAt.localeCompare(b.createdAt));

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

      <div className="stats">
        <div className="stat">
          <b>{monthStats.games}</b>
          <span>게임</span>
        </div>
        <div className="stat">
          <b>{monthStats.wins}</b>
          <span>승</span>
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
                  item.kind === 'racket' ? (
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
          <SquashBall size={16} matchType="PRACTICE" result="WIN" />
          연습 승
        </span>
        <span className="legend-item">
          <SquashBall size={16} matchType="PRACTICE" result="LOSS" />
          연습 패
        </span>
        <span className="legend-item">
          <SquashBall size={16} matchType="TOURNAMENT" result="WIN" />
          대회 승
        </span>
        <span className="legend-item">
          <SquashBall size={16} matchType="TOURNAMENT" result="LOSS" />
          대회 패
        </span>
        <span className="legend-item">
          <SquashRacket size={16} />
          운동만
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
  const venueName = (id?: string) => p.venues.find((v) => v.id === id)?.name;
  const workoutIds = new Set(p.workouts.map((w) => w.id));
  const orphans = p.dayGames.filter((g) => !g.workoutId || !workoutIds.has(g.workoutId));

  return (
    <div className="panel">
      <h3 className="panel-title">{formatDateKo(p.date)}</h3>

      <div className="sub-head">
        <h4 className="sub-title">운동 ({p.workouts.length})</h4>
      </div>
      {p.workouts.length === 0 && (
        <p className="empty-text">이 날 기록된 운동이 없어요. 아래에서 운동을 추가하세요.</p>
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

      <WorkoutEditor
        key={`new-${p.date}-${p.workouts.length}`}
        title="운동 추가"
        submitLabel="운동 추가"
        venues={p.venues}
        opponents={p.opponents}
        initialVenueId={p.ctx.venueId ?? p.workouts[p.workouts.length - 1]?.venueId}
        onAddVenue={p.onAddVenue}
        onAddOpponent={p.onAddOpponent}
        onVenueChosen={(venueId) => p.onCtxChange({ venueId })}
        onSubmit={(v) => p.onAddWorkout({ date: p.date, ...v })}
      />

      {orphans.length > 0 && (
        <>
          <div className="sub-head">
            <h4 className="sub-title">운동에 연결되지 않은 게임 ({orphans.length})</h4>
          </div>
          <ul className="game-list">
            {orphans.map((g) => (
              <li key={g.id} className="game-row">
                <GameLine g={g} opponents={p.opponents} venueLabel={venueName(g.venueId)} />
                {p.workouts.length > 0 && (
                  <select
                    className="input small"
                    aria-label="연결할 운동 선택"
                    value=""
                    onChange={(e) => e.target.value && void p.onLinkGame(g.id, e.target.value)}
                  >
                    <option value="">운동에 연결…</option>
                    {p.workouts.map((w) => (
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

  return (
    <div className="workout workout-card">
      {editing ? (
        <WorkoutEditor
          title="운동 수정"
          submitLabel="수정 저장"
          venues={p.venues}
          opponents={p.opponents}
          initialVenueId={w.venueId}
          initialMinutes={w.durationMinutes}
          initialStart={w.startTime}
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
            <b>{p.venueLabel ?? '구장 미지정'}</b>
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
      {p.games.length === 0 && !adding && (
        <p className="empty-text">게임 없이 운동만 기록됨 (달력에 라켓 표시)</p>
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
              p.onCtxChange({ venueId: w.venueId });
              p.onOpenQuickEntry();
            }}
          >
            스코어보드로 기록
          </button>
        </div>
      )}
    </div>
  );
}

interface WorkoutEditorProps {
  title: string;
  submitLabel: string;
  venues: Venue[];
  opponents: Opponent[];
  initialVenueId?: string;
  initialMinutes?: number;
  initialStart?: string;
  onAddVenue: (input: NewVenueInput) => Promise<Venue>;
  onAddOpponent: (name: string) => Promise<Opponent>;
  onVenueChosen?: (venueId: string | undefined) => void;
  onCancel?: () => void;
  onSubmit: (v: { venueId: string; durationMinutes: number; startTime?: string }) => Promise<void>;
}

/** 운동(구장 + 운동시간 필수) 추가/수정 공용 폼 */
function WorkoutEditor(p: WorkoutEditorProps) {
  const [venueId, setVenueId] = useState<string | undefined>(p.initialVenueId);
  const [minutes, setMinutes] = useState(p.initialMinutes ? String(p.initialMinutes) : '');
  const [start, setStart] = useState(p.initialStart ?? '');
  const [msg, setMsg] = useState('');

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
    await p.onSubmit({ venueId, durationMinutes: n, startTime: start || undefined });
    setMinutes('');
    setStart('');
    setMsg('저장했어요');
  };

  return (
    <div className="workout-editor">
      <label className="field-label">{p.title}</label>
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
      <div className="field-row">
        <input
          className="input"
          type="number"
          inputMode="numeric"
          min={1}
          max={1440}
          placeholder="운동 시간(분) 필수"
          aria-label="운동 시간(분)"
          value={minutes}
          onChange={(e) => {
            setMinutes(e.target.value);
            setMsg('');
          }}
        />
        <input
          className="input"
          type="time"
          aria-label="시작 시각 (선택)"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </div>
      <div className="chips">
        {[30, 60, 90, 120].map((m) => (
          <button key={m} type="button" className="chip" onClick={() => setMinutes(String(m))}>
            {m}분
          </button>
        ))}
      </div>
      <div className="field-row">
        <button type="button" className="btn btn-primary" onClick={() => void submit()}>
          {p.submitLabel}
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
