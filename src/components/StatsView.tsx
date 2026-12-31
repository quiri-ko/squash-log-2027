import { useMemo, useState } from 'react';
import { BarChart3, Clock, Trophy, Users } from 'lucide-react';
import { isSinglesMatchGame, resolveSessionType } from '../types/squash';
import type { GameRecord, MatchType, Opponent, Venue, WorkoutSession } from '../types/squash';
import { GCourtFloorIcon, SquashRacket } from './CalendarView';

type MatchFilter = 'ALL' | MatchType;

interface Props {
  venues: Venue[];
  opponents: Opponent[];
  workouts: WorkoutSession[];
  games: GameRecord[];
}

interface OpponentRow {
  key: string;
  name: string;
  wins: number;
  losses: number;
  draws: number;
  total: number;
  winRate: number;
  lastDiff: number;
  lastScoreText: string;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  return `${y}년 ${Number(m)}월`;
}

function shortMonth(ym: string): string {
  return `${Number(ym.slice(5, 7))}월`;
}

export function StatsView({ venues, opponents, workouts, games }: Props) {
  const [period, setPeriod] = useState<string>('ALL');
  const [venueId, setVenueId] = useState<string>('ALL');
  const [opponentId, setOpponentId] = useState<string>('ALL');
  const [matchType, setMatchType] = useState<MatchFilter>('ALL');

  const workoutsById = useMemo(() => new Map(workouts.map((w) => [w.id, w])), [workouts]);
  const workoutIdsWithGames = useMemo(() => {
    const s = new Set<string>();
    for (const g of games) {
      if (g.workoutId) s.add(g.workoutId);
    }
    return s;
  }, [games]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>(['2027-01']);
    for (const g of games) set.add(g.date.slice(0, 7));
    for (const w of workouts) set.add(w.date.slice(0, 7));
    return [...set].sort();
  }, [games, workouts]);

  const oppName = (id?: string) => opponents.find((o) => o.id === id)?.name ?? '상대 미지정';

  // 승률, 승/패 카운트, 상대 전적은 SINGLES_MATCH(1:1 게임)만 집계
  const filteredSinglesGames = useMemo(() => {
    return games.filter((g) => {
      if (!isSinglesMatchGame(g, workoutsById)) return false;
      if (period !== 'ALL' && !g.date.startsWith(period)) return false;
      if (venueId !== 'ALL') {
        if (venueId === 'NONE' && g.venueId) return false;
        if (venueId !== 'NONE' && g.venueId !== venueId) return false;
      }
      if (opponentId !== 'ALL') {
        if (opponentId === 'NONE' && g.opponentId) return false;
        if (opponentId !== 'NONE' && g.opponentId !== opponentId) return false;
      }
      const mt = g.matchType ?? 'PRACTICE';
      if (matchType !== 'ALL' && mt !== matchType) return false;
      return true;
    });
  }, [games, workoutsById, period, venueId, opponentId, matchType]);

  const filteredWorkouts = useMemo(() => {
    return workouts.filter((w) => {
      if (period !== 'ALL' && !w.date.startsWith(period)) return false;
      if (venueId !== 'ALL') {
        if (venueId === 'NONE' && w.venueId) return false;
        if (venueId !== 'NONE' && w.venueId !== venueId) return false;
      }
      return true;
    });
  }, [workouts, period, venueId]);

  const summary = useMemo(() => {
    const totalGames = filteredSinglesGames.length;
    const wins = filteredSinglesGames.filter((g) => g.result === 'WIN').length;
    const losses = filteredSinglesGames.filter((g) => g.result === 'LOSS').length;
    const draws = filteredSinglesGames.filter((g) => g.result === 'DRAW').length;
    const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;
    const totalMinutes = filteredWorkouts.reduce((sum, w) => sum + w.durationMinutes, 0);

    let gCourtCount = 0;
    let gCourtMinutes = 0;
    let soloCount = 0;
    let soloMinutes = 0;
    let singlesWorkoutCount = 0;
    let singlesMinutes = 0;

    for (const w of filteredWorkouts) {
      const st = resolveSessionType(w, workoutIdsWithGames.has(w.id));
      if (st === 'G_COURT') {
        gCourtCount++;
        gCourtMinutes += w.durationMinutes;
      } else if (st === 'SOLO_PRACTICE') {
        soloCount++;
        soloMinutes += w.durationMinutes;
      } else {
        singlesWorkoutCount++;
        singlesMinutes += w.durationMinutes;
      }
    }

    return {
      totalGames,
      wins,
      losses,
      draws,
      winRate,
      totalMinutes,
      gCourtCount,
      gCourtMinutes,
      soloCount,
      soloMinutes,
      singlesWorkoutCount,
      singlesMinutes,
    };
  }, [filteredSinglesGames, filteredWorkouts, workoutIdsWithGames]);

  const monthlyMinutes = useMemo(() => {
    const map = new Map<string, number>();
    for (const ym of availableMonths) map.set(ym, 0);
    for (const w of filteredWorkouts) {
      const ym = w.date.slice(0, 7);
      map.set(ym, (map.get(ym) ?? 0) + w.durationMinutes);
    }
    const list = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const max = Math.max(...list.map(([, v]) => v), 60);
    return { list, max };
  }, [availableMonths, filteredWorkouts]);

  const opponentRows = useMemo<OpponentRow[]>(() => {
    const grouped = new Map<string, GameRecord[]>();
    for (const g of filteredSinglesGames) {
      const key = g.opponentId ?? 'NONE';
      const arr = grouped.get(key) ?? [];
      arr.push(g);
      grouped.set(key, arr);
    }
    return [...grouped.entries()]
      .map(([key, list]) => {
        const sorted = [...list].sort(
          (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
        );
        const wins = list.filter((g) => g.result === 'WIN').length;
        const losses = list.filter((g) => g.result === 'LOSS').length;
        const draws = list.filter((g) => g.result === 'DRAW').length;
        const latest = sorted[0];
        const diff = latest ? latest.myScore - latest.oppScore : 0;
        return {
          key,
          name: key === 'NONE' ? '상대 미지정' : oppName(key),
          wins,
          losses,
          draws,
          total: list.length,
          winRate: list.length > 0 ? Math.round((wins / list.length) * 100) : 0,
          lastDiff: diff,
          lastScoreText: latest ? `${latest.myScore}:${latest.oppScore}` : '-',
        };
      })
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ko'));
  }, [filteredSinglesGames, opponents]);

  const winPct = summary.totalGames > 0 ? (summary.wins / summary.totalGames) * 100 : 0;
  const lossPct = summary.totalGames > 0 ? (summary.losses / summary.totalGames) * 100 : 0;
  const drawPct = summary.totalGames > 0 ? (summary.draws / summary.totalGames) * 100 : 0;

  return (
    <section className="view" aria-label="통계">
      <div className="panel stats-filter">
        <div className="field">
          <label className="field-label" htmlFor="stats-period">
            월 / 기간
          </label>
          <select
            id="stats-period"
            className="input"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="ALL">전체 기간</option>
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>
                {formatMonthLabel(ym)}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-grid">
          <div className="field">
            <label className="field-label" htmlFor="stats-venue">
              구장
            </label>
            <select
              id="stats-venue"
              className="input"
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
            >
              <option value="ALL">전체 구장</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
              <option value="NONE">구장 미지정</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="stats-opp">
              상대 (1:1 게임)
            </label>
            <select
              id="stats-opp"
              className="input"
              value={opponentId}
              onChange={(e) => setOpponentId(e.target.value)}
            >
              <option value="ALL">전체 상대</option>
              {opponents.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
              <option value="NONE">상대 미지정</option>
            </select>
          </div>
        </div>

        <div className="field">
          <span className="field-label">1:1 경기 구분</span>
          <div className="seg" role="radiogroup" aria-label="경기 구분 필터">
            {(
              [
                ['ALL', '전체'],
                ['PRACTICE', '연습'],
                ['TOURNAMENT', '대회'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="radio"
                aria-checked={matchType === val}
                className={`seg-btn ${matchType === val ? 'on' : ''}`}
                onClick={() => setMatchType(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="stats stats-4">
        <div className="stat">
          <b>{summary.totalGames}</b>
          <span>1:1 게임</span>
        </div>
        <div className="stat">
          <b>{summary.winRate}%</b>
          <span>1:1 승률</span>
        </div>
        <div className="stat stat-gcourt">
          <b>{summary.gCourtCount}</b>
          <span>ㄱ자게임 횟수</span>
        </div>
        <div className="stat">
          <b>{summary.totalMinutes}</b>
          <span>총 운동(분)</span>
        </div>
      </div>

      <div className="panel session-breakdown-panel">
        <div className="card-head">
          <GCourtFloorIcon size={20} />
          <h3 className="panel-title">ㄱ자게임 및 운동 종류별 집계</h3>
        </div>
        <div className="gcourt-highlight-card">
          <div className="gcourt-highlight-main">
            <span className="gcourt-highlight-label">
              <b>ㄱ자게임 (3/4 Court)</b>
              <small>승패 미집계 · 운동 시간 및 횟수 별도 집계</small>
            </span>
            <div className="gcourt-highlight-nums">
              <strong>{summary.gCourtCount}회</strong>
              <span>{summary.gCourtMinutes}분</span>
            </div>
          </div>
        </div>
        <div className="session-mini-grid">
          <div className="session-mini-item">
            <span className="session-mini-head">
              <SquashRacket size={14} />
              개인 연습 (운동만)
            </span>
            <b>
              {summary.soloCount}회 · {summary.soloMinutes}분
            </b>
          </div>
          <div className="session-mini-item">
            <span className="session-mini-head">
              <Trophy size={14} aria-hidden="true" />
              1:1 게임 세션
            </span>
            <b>
              {summary.singlesWorkoutCount}회 · {summary.singlesMinutes}분
            </b>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="card-head">
          <Clock size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">월별 총 운동 시간 (분)</h3>
        </div>
        {monthlyMinutes.list.length === 0 ? (
          <div className="chart-placeholder">표시할 운동 시간 데이터가 없습니다.</div>
        ) : (
          <div className="bar-chart" role="img" aria-label="월별 운동 시간 막대그래프">
            {monthlyMinutes.list.map(([ym, min]) => {
              const pct = Math.max(min > 0 ? 10 : 3, Math.round((min / monthlyMinutes.max) * 100));
              return (
                <div key={ym} className="bar-col">
                  <span className="bar-val">{min > 0 ? min : ''}</span>
                  <div className="bar-track">
                    <div
                      className={`bar-fill ${min === 0 ? 'empty' : ''}`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="bar-lbl">{shortMonth(ym)}</span>
                </div>
              );
            })}
          </div>
        )}
        <p className="hint">개인 연습 · ㄱ자게임 · 1:1 게임 운동 시간이 모두 합산됩니다.</p>
      </div>

      <div className="panel">
        <div className="card-head">
          <Trophy size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">1:1 게임 승 / 패 비율</h3>
        </div>
        {summary.totalGames === 0 ? (
          <div className="chart-placeholder">선택한 조건에 맞는 1:1 게임 기록이 없습니다.</div>
        ) : (
          <div className="ratio-wrap">
            <div className="ratio-bar" aria-label={`승 ${summary.wins}, 패 ${summary.losses}, 무 ${summary.draws}`}>
              {winPct > 0 && <div className="ratio-seg win" style={{ width: `${winPct}%` }} />}
              {lossPct > 0 && <div className="ratio-seg loss" style={{ width: `${lossPct}%` }} />}
              {drawPct > 0 && <div className="ratio-seg draw" style={{ width: `${drawPct}%` }} />}
            </div>
            <div className="ratio-legend">
              <span className="ratio-item">
                <i className="dot win" />승 {summary.wins} ({Math.round(winPct)}%)
              </span>
              <span className="ratio-item">
                <i className="dot loss" />패 {summary.losses} ({Math.round(lossPct)}%)
              </span>
              {summary.draws > 0 && (
                <span className="ratio-item">
                  <i className="dot draw" />무 {summary.draws} ({Math.round(drawPct)}%)
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="card-head">
          <Users size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">1:1 상대별 전적</h3>
          <span className="count-pill">{opponentRows.length}명</span>
        </div>
        {opponentRows.length === 0 ? (
          <div className="chart-placeholder">
            <BarChart3 size={18} aria-hidden="true" />
            <span>기록된 1:1 상대 전적이 여기에 표시됩니다.</span>
          </div>
        ) : (
          <ul className="opp-stats-list">
            {opponentRows.map((row) => (
              <li key={row.key} className="opp-stat-card">
                <div className="opp-stat-top">
                  <strong className="opp-stat-name">{row.name}</strong>
                  <span className="opp-stat-rate">승률 {row.winRate}%</span>
                </div>
                <div className="opp-stat-meta">
                  <span className="wl-chip win">{row.wins}승</span>
                  <span className="wl-chip loss">{row.losses}패</span>
                  {row.draws > 0 && <span className="wl-chip draw">{row.draws}무</span>}
                  <span className="diff-chip">
                    최근 점수차{' '}
                    <b className={row.lastDiff > 0 ? 'pos' : row.lastDiff < 0 ? 'neg' : ''}>
                      {row.lastDiff > 0 ? `+${row.lastDiff}` : row.lastDiff}
                    </b>{' '}
                    ({row.lastScoreText})
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
