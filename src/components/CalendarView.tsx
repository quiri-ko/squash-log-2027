import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import type {
  GameRecord,
  GameResult,
  MatchType,
  Opponent,
  SelectionContext,
  Venue,
  WorkoutSession,
} from '../types/squash';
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
  onSaveWorkout: (date: string, minutes: number, venueId?: string) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onDeleteGame: (id: string) => Promise<void>;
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

const RESULT_LABEL = { WIN: '승', LOSS: '패', DRAW: '무' } as const;

export function CalendarView({
  ctx,
  onCtxChange,
  venues,
  opponents,
  workouts,
  games,
  onAddVenue,
  onAddOpponent,
  onSaveWorkout,
  onDeleteWorkout,
  onDeleteGame,
  onOpenQuickEntry,
}: Props) {
  const [month, setMonth] = useState<string>(() => ctx.date.slice(0, 7) || DEFAULT_MONTH);

  const [year, mon] = month.split('-').map(Number);
  const firstWeekday = new Date(year, mon - 1, 1).getDay();
  const daysInMonth = new Date(year, mon, 0).getDate();

  const markersByDate = useMemo(() => {
    // 게임이 있으면 4종 공 아이콘 표시, 게임 없이 운동 시간만 기록된 날은 스쿼시 라켓 아이콘 표시
    const map = new Map<string, DayMarker[]>();
    for (const g of games) {
      const list = map.get(g.date) ?? [];
      list.push({ kind: 'ball', matchType: g.matchType ?? 'PRACTICE', result: g.result });
      map.set(g.date, list);
    }
    for (const w of workouts) {
      const existing = map.get(w.date);
      if (!existing) {
        map.set(w.date, [{ kind: 'racket' }]);
      } else if (existing[0]?.kind === 'racket') {
        existing.push({ kind: 'racket' });
      }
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

  const venueName = (id?: string) => venues.find((v) => v.id === id)?.name;
  const oppName = (id?: string) => opponents.find((o) => o.id === id)?.name;

  const dayGames = games.filter((g) => g.date === ctx.date);
  const dayWorkouts = workouts.filter((w) => w.date === ctx.date);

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

      <div className="panel">
        <h3 className="panel-title">{formatDateKo(ctx.date)}</h3>

        <VenueOpponentPicker
          venues={venues}
          opponents={opponents}
          venueId={ctx.venueId}
          opponentId={ctx.opponentId}
          onVenueChange={(venueId) => onCtxChange({ venueId })}
          onOpponentChange={(opponentId) => onCtxChange({ opponentId })}
          onAddVenue={onAddVenue}
          onAddOpponent={onAddOpponent}
        />

        <WorkoutForm
          key={ctx.date}
          date={ctx.date}
          existing={dayWorkouts[0]}
          venueId={ctx.venueId}
          venueLabel={venueName(dayWorkouts[0]?.venueId)}
          onSave={onSaveWorkout}
          onDelete={onDeleteWorkout}
        />

        <div className="sub-head">
          <h4 className="sub-title">단판 게임 ({dayGames.length})</h4>
          <button
            type="button"
            className="btn btn-primary small"
            aria-label="게임 추가 (스코어보드 간편 입력으로 이동)"
            onClick={onOpenQuickEntry}
          >
            <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
            게임 추가
          </button>
        </div>
        {dayGames.length === 0 ? (
          <p className="empty-text">
            이 날 기록된 게임이 없어요.{' '}
            <button type="button" className="link-btn inline" onClick={onOpenQuickEntry}>
              간편 입력으로 기록하기
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </p>
        ) : (
          <ul className="game-list">
            {dayGames.map((g) => {
              const mt = g.matchType ?? 'PRACTICE';
              return (
                <li key={g.id} className="game-row">
                  <SquashBall size={20} matchType={mt} result={g.result} />
                  <span className={`badge ${g.result.toLowerCase()}`}>{RESULT_LABEL[g.result]}</span>
                  <span className="game-score">
                    {g.myScore} : {g.oppScore}
                  </span>
                  <span className="game-meta">
                    {mt === 'TOURNAMENT' ? '대회 · ' : ''}
                    {g.pointSystem}점제 · {oppName(g.opponentId) ?? '상대 미지정'}
                    {venueName(g.venueId) ? ` · ${venueName(g.venueId)}` : ''}
                  </span>
                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label="게임 기록 삭제"
                    onClick={() => {
                      if (window.confirm('이 게임 기록을 삭제할까요?')) void onDeleteGame(g.id);
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

interface WorkoutFormProps {
  date: string;
  existing?: WorkoutSession;
  venueId?: string;
  venueLabel?: string;
  onSave: (date: string, minutes: number, venueId?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function WorkoutForm({ date, existing, venueId, venueLabel, onSave, onDelete }: WorkoutFormProps) {
  const [minutes, setMinutes] = useState<string>(
    existing ? String(existing.durationMinutes) : '',
  );
  const [msg, setMsg] = useState('');

  const save = async () => {
    const n = Number(minutes);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 1440) {
      setMsg('1~1440 사이의 분(정수)을 입력하세요.');
      return;
    }
    await onSave(date, n, venueId ?? existing?.venueId);
    setMsg('저장했어요');
  };

  return (
    <div className="workout">
      <label className="field-label" htmlFor="workout-min">
        운동 시간 (분)
      </label>
      <div className="field-row">
        <input
          id="workout-min"
          className="input"
          type="number"
          inputMode="numeric"
          min={1}
          max={1440}
          placeholder="예: 60"
          value={minutes}
          onChange={(e) => {
            setMinutes(e.target.value);
            setMsg('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save();
          }}
        />
        <button type="button" className="btn btn-primary" onClick={save}>
          저장
        </button>
      </div>
      <div className="chips">
        {[30, 60, 90, 120].map((m) => (
          <button
            key={m}
            type="button"
            className="chip"
            onClick={() => {
              setMinutes(String(m));
              setMsg('');
            }}
          >
            {m}분
          </button>
        ))}
        {existing && (
          <button
            type="button"
            className="chip danger"
            onClick={async () => {
              await onDelete(existing.id);
              setMinutes('');
              setMsg('삭제했어요');
            }}
          >
            운동 기록 삭제
          </button>
        )}
      </div>
      {existing && venueLabel && <p className="hint">기록된 구장: {venueLabel}</p>}
      {msg && <p className="hint" role="status">{msg}</p>}
    </div>
  );
}
