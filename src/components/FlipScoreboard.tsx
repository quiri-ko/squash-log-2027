import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type {
  GameRecord,
  GameResult,
  MatchType,
  Opponent,
  PointSystem,
  SelectionContext,
  Venue,
} from '../types/squash';
import { POINT_OPTIONS, VenueOpponentPicker } from './VenueOpponentPicker';
import type { NewVenueInput } from './VenueOpponentPicker';

export type NewGameInput = Omit<GameRecord, 'id' | 'createdAt' | 'updatedAt' | 'syncedAt'>;

interface Props {
  ctx: SelectionContext;
  onCtxChange: (patch: Partial<SelectionContext>) => void;
  venues: Venue[];
  opponents: Opponent[];
  onAddVenue: (input: NewVenueInput) => Promise<Venue>;
  onAddOpponent: (name: string) => Promise<Opponent>;
  onAddGame: (game: NewGameInput) => Promise<void>;
  /** 처음 열릴 입력 방식 (기본: 라이브) */
  initialMode?: 'live' | 'quick';
}

type Side = 'L' | 'R';
type Server = 'me' | 'opp';

interface Live {
  my: number;
  opp: number;
  server: Server;
  /** null = 서브권 획득/게임 시작 직후로 L·R 자유 선택 상태 */
  side: Side | null;
}

const INITIAL_LIVE: Live = { my: 0, opp: 0, server: 'me', side: null };
const DRAFT_KEY = 'squash-log-2027:live-draft';
const MAX_SCORE = 99;
const SWIPE_PX = 28;
const TAP_PX = 10;

const RESULT_LABEL: Record<GameResult, string> = { WIN: '승', LOSS: '패', DRAW: '무' };

/**
 * 스마트폰/모바일 가로 회전 상태 감지.
 * 세로 모드에서 가상 키보드가 올라와 높이만 줄어든 경우는 제외합니다.
 */
function detectPhoneLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= h || h > 560) return false;
  const orientType = window.screen?.orientation?.type;
  if (
    orientType &&
    orientType.startsWith('portrait') &&
    window.screen.width < window.screen.height
  ) {
    return false;
  }
  return true;
}

export function judge(my: number, opp: number): GameResult {
  if (my > opp) return 'WIN';
  if (my < opp) return 'LOSS';
  return 'DRAW';
}

/** 점수제 도달 + 2점 차 이상이면 게임 종료 */
function isGameOver(my: number, opp: number, points: PointSystem): boolean {
  return Math.max(my, opp) >= points && Math.abs(my - opp) >= 2;
}

function loadDraft(): Live {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return INITIAL_LIVE;
    const p = JSON.parse(raw) as Partial<Live>;
    if (
      Number.isInteger(p.my) &&
      Number.isInteger(p.opp) &&
      (p.server === 'me' || p.server === 'opp') &&
      (p.side === 'L' || p.side === 'R' || p.side === null || p.side === undefined)
    ) {
      return {
        my: p.my as number,
        opp: p.opp as number,
        server: p.server,
        side: p.side === 'L' || p.side === 'R' ? p.side : null,
      };
    }
  } catch {
    /* localStorage 접근 불가 → 초기값 */
  }
  return INITIAL_LIVE;
}

function saveDraft(live: Live): void {
  try {
    if (live.my === 0 && live.opp === 0) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, JSON.stringify(live));
  } catch {
    /* ignore */
  }
}

// ---------- 3D 플립 숫자 ----------

function FlipNumber({ value }: { value: number }) {
  const [s, setS] = useState({ cur: value, prev: value, key: 0 });
  // 렌더 중 파생 상태 갱신 (이전 값 보관)
  if (s.cur !== value) setS({ cur: value, prev: s.cur, key: s.key + 1 });
  const flipping = s.key > 0;

  return (
    <div className="flip" aria-hidden="true">
      <div className="half top">
        <span>{s.cur}</span>
      </div>
      <div className="half bottom">
        <span>{flipping ? s.prev : s.cur}</span>
      </div>
      {flipping && (
        <>
          <div key={`t${s.key}`} className="leaf leaf-top">
            <span>{s.prev}</span>
          </div>
          <div key={`b${s.key}`} className="leaf leaf-bottom">
            <span>{s.cur}</span>
          </div>
        </>
      )}
      <div className="flip-line" />
    </div>
  );
}

interface ScoreCardProps {
  value: number;
  tone: 'me' | 'opp';
  label: string;
  serving: boolean;
  onInc: () => void;
}

function ScoreCard({ value, tone, label, serving, onInc }: ScoreCardProps) {
  const start = useRef<{ x: number; y: number } | null>(null);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    start.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const swipedUp = dy < -SWIPE_PX && Math.abs(dy) > Math.abs(dx);
    const tapped = Math.abs(dx) < TAP_PX && Math.abs(dy) < TAP_PX;
    if (swipedUp || tapped) onInc();
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp') {
      e.preventDefault();
      onInc();
    }
  };

  return (
    <div className={`score-col ${tone}`}>
      <div className="score-label">
        {serving && <span className="serve-tag">SERVE</span>}
        <span className="score-name">{label}</span>
      </div>
      <div
        className="card"
        role="button"
        tabIndex={0}
        aria-label={`${label} 점수 ${value}점. 탭하거나 위로 스와이프하면 1점 추가`}
        onPointerDown={down}
        onPointerUp={up}
        onPointerCancel={() => {
          start.current = null;
        }}
        onKeyDown={key}
      >
        <div className="rings" aria-hidden="true">
          <i />
          <i />
        </div>
        <FlipNumber value={value} />
      </div>
    </div>
  );
}

// ---------- 메인 ----------

export function FlipScoreboard({
  ctx,
  onCtxChange,
  venues,
  opponents,
  onAddVenue,
  onAddOpponent,
  onAddGame,
  initialMode = 'live',
}: Props) {
  const [mode, setMode] = useState<'live' | 'quick'>(initialMode);
  const [live, setLive] = useState<Live>(loadDraft);
  const [history, setHistory] = useState<Live[]>([]);
  const [points, setPoints] = useState<PointSystem>(
    () => venues.find((v) => v.id === ctx.venueId)?.defaultPoints ?? 11,
  );
  const [matchType, setMatchType] = useState<MatchType>('PRACTICE');
  const [qMy, setQMy] = useState('');
  const [qOpp, setQOpp] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isPhoneLandscape, setIsPhoneLandscape] = useState<boolean>(detectPhoneLandscape);
  const [manualFullscreen, setManualFullscreen] = useState(false);
  const [landscapeDismissed, setLandscapeDismissed] = useState(false);
  const toastRef = useRef<HTMLParagraphElement>(null);

  const isFullscreen =
    mode === 'live' && (manualFullscreen || (isPhoneLandscape && !landscapeDismissed));

  // 폰 가로 회전 자동 감지 (세로로 되돌리면 수동 닫기 해제도 초기화)
  useEffect(() => {
    const syncOrientation = () => {
      const next = detectPhoneLandscape();
      setIsPhoneLandscape(next);
      if (!next) setLandscapeDismissed(false);
    };
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    const orient = window.screen?.orientation;
    orient?.addEventListener?.('change', syncOrientation);
    return () => {
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
      orient?.removeEventListener?.('change', syncOrientation);
    };
  }, []);

  // 브라우저 네이티브 Fullscreen 종료(뒤로가기/ESC) 동기화
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setManualFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const exitFullscreen = useCallback(() => {
    setManualFullscreen(false);
    if (detectPhoneLandscape()) {
      setLandscapeDismissed(true);
    }
    try {
      const orient = window.screen?.orientation as
        | (ScreenOrientation & { unlock?: () => void })
        | undefined;
      orient?.unlock?.();
    } catch {
      /* ignore */
    }
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    }
  }, []);

  const enterFullscreen = useCallback(async () => {
    setLandscapeDismissed(false);
    setManualFullscreen(true);
    try {
      if (typeof document !== 'undefined' && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {
      /* iOS Safari 등 미지원 브라우저는 CSS 전체화면 오버레이로 동작 */
    }
    try {
      const orient = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
        | undefined;
      await orient?.lock?.('landscape');
    } catch {
      /* 회전 잠금 미지원 환경 무시 */
    }
  }, []);

  // 전체화면 활성화 중 배경 스크롤 잠금, ESC 종료, 화면 꺼짐 방지(Wake Lock)
  useEffect(() => {
    if (!isFullscreen) return;
    document.body.classList.add('scoreboard-fs-open');
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') exitFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);

    let wakeSentinel: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    void nav.wakeLock
      ?.request('screen')
      .then((s) => {
        wakeSentinel = s;
      })
      .catch(() => undefined);

    return () => {
      document.body.classList.remove('scoreboard-fs-open');
      window.removeEventListener('keydown', onKeyDown);
      void wakeSentinel?.release().catch(() => undefined);
    };
  }, [isFullscreen, exitFullscreen]);

  useEffect(() => saveDraft(live), [live]);
  useEffect(() => {
    if (!msg) return;
    if (!isFullscreen) {
      toastRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    const t = setTimeout(() => setMsg(''), 2500);
    return () => clearTimeout(t);
  }, [msg, isFullscreen]);
  useEffect(() => {
    if (!confirmReset) return;
    const t = setTimeout(() => setConfirmReset(false), 3000);
    return () => clearTimeout(t);
  }, [confirmReset]);

  const oppLabel = opponents.find((o) => o.id === ctx.opponentId)?.name ?? '상대';

  // ----- 라이브 조작 -----
  const commit = (next: Live) => {
    setConfirmReset(false);
    setHistory((h) => [...h.slice(-199), live]);
    setLive(next);
  };

  const inc = (who: Server) => {
    const score = who === 'me' ? live.my : live.opp;
    if (score >= MAX_SCORE) return;
    // 랠리 승자가 서브:
    // - 서버가 연속 득점하면 L/R 교대 (아직 자유 선택 상태면 자유 유지)
    // - 서브권이 넘어가면(핸드아웃) 새 서버가 L/R 중 원하는 위치를 고를 수 있도록 null(자유)
    const keepServe = live.server === who;
    const nextSide: Side | null = keepServe
      ? live.side === 'L'
        ? 'R'
        : live.side === 'R'
          ? 'L'
          : null
      : null;
    commit({
      my: live.my + (who === 'me' ? 1 : 0),
      opp: live.opp + (who === 'opp' ? 1 : 0),
      server: who,
      side: nextSide,
    });
  };

  const dec = (who: Server) => {
    const score = who === 'me' ? live.my : live.opp;
    if (score <= 0) return;
    commit({ ...live, my: live.my - (who === 'me' ? 1 : 0), opp: live.opp - (who === 'opp' ? 1 : 0) });
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setConfirmReset(false);
    setHistory((h) => h.slice(0, -1));
    setLive(last);
  };

  const reset = () => {
    const finished = isGameOver(live.my, live.opp, points);
    const hasScore = live.my > 0 || live.opp > 0;
    // 미리보기/모바일 웹뷰에서 window.confirm 이 차단될 수 있어 인라인 2단계 확인 사용.
    // 게임이 이미 종료된 상태라면 즉시 초기화.
    if (hasScore && !finished && !confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    setLive(INITIAL_LIVE);
    setHistory([]);
    if (hasScore) setMsg('점수를 초기화했어요');
  };

  const setSide = (side: Side) => setLive((l) => ({ ...l, side }));
  const toggleSide = () => setLive((l) => ({ ...l, side: l.side === 'L' ? 'R' : 'L' }));
  const swapServer = () =>
    setLive((l) => ({ ...l, server: l.server === 'me' ? 'opp' : 'me', side: null }));

  // ----- 저장 -----
  const save = async (my: number, opp: number): Promise<boolean> => {
    if (saving) return false;
    if (!Number.isInteger(my) || !Number.isInteger(opp) || my < 0 || opp < 0 || my > MAX_SCORE || opp > MAX_SCORE) {
      setMsg('점수는 0~99 사이 정수로 입력하세요.');
      return false;
    }
    if (my === 0 && opp === 0) {
      setMsg('점수를 입력한 뒤 저장하세요.');
      return false;
    }
    setSaving(true);
    try {
      await onAddGame({
        date: ctx.date,
        venueId: ctx.venueId,
        opponentId: ctx.opponentId,
        pointSystem: points,
        matchType,
        myScore: my,
        oppScore: opp,
        result: judge(my, opp),
      });
      setMsg(`저장 완료 · ${my}:${opp} ${RESULT_LABEL[judge(my, opp)]}`);
      return true;
    } finally {
      setSaving(false);
    }
  };

  const saveLive = async () => {
    if (await save(live.my, live.opp)) {
      setLive(INITIAL_LIVE);
      setHistory([]);
    }
  };

  const saveQuick = async () => {
    if (qMy.trim() === '' || qOpp.trim() === '') {
      setMsg('내 점수와 상대 점수를 모두 입력하세요.');
      return;
    }
    if (await save(Number(qMy), Number(qOpp))) {
      setQMy('');
      setQOpp('');
    }
  };

  const handleVenueChange = (venueId: string | undefined) => {
    onCtxChange({ venueId });
    const v = venues.find((x) => x.id === venueId);
    if (v) setPoints(v.defaultPoints);
  };

  const over = isGameOver(live.my, live.opp, points);
  const qResult =
    qMy.trim() !== '' && qOpp.trim() !== '' ? judge(Number(qMy), Number(qOpp)) : null;

  const renderBoard = () => (
    <div className="board">
      <div className="board-row">
        <ScoreCard
          value={live.my}
          tone="me"
          label="나"
          serving={live.server === 'me'}
          onInc={() => inc('me')}
        />

        <div className="serve-col">
          <span className="serve-arrow" aria-hidden="true">
            {live.server === 'me' ? (
              <ChevronLeft size={18} strokeWidth={3} />
            ) : (
              <ChevronRight size={18} strokeWidth={3} />
            )}
          </span>
          <button
            type="button"
            className="serve-s"
            aria-label={`서브권 ${live.server === 'me' ? '나' : oppLabel}, ${live.side ?? '자유 선택'} 박스. 누르면 L/R 전환`}
            onClick={toggleSide}
          >
            S
          </button>
          <div
            className={`serve-lr ${live.side === null ? 'free' : ''}`}
            role="group"
            aria-label={live.side === null ? '서브 박스 자유 선택 (L 또는 R)' : '서브 박스'}
          >
            <button
              type="button"
              className={live.side === 'L' ? 'on' : ''}
              aria-pressed={live.side === 'L'}
              onClick={() => setSide('L')}
            >
              L
            </button>
            <button
              type="button"
              className={live.side === 'R' ? 'on' : ''}
              aria-pressed={live.side === 'R'}
              onClick={() => setSide('R')}
            >
              R
            </button>
          </div>
          {live.side === null && <span className="serve-free">자유</span>}
          <button
            type="button"
            className="serve-swap"
            onClick={swapServer}
            aria-label="서브권 교대"
          >
            <ArrowLeftRight size={16} aria-hidden="true" />
          </button>
        </div>

        <ScoreCard
          value={live.opp}
          tone="opp"
          label={oppLabel}
          serving={live.server === 'opp'}
          onInc={() => inc('opp')}
        />
      </div>
      <div className="board-rail" aria-hidden="true" />
    </div>
  );

  return (
    <section className="view" aria-label="스코어보드">
      <div className="board-top-row">
        <div className="seg wide" role="tablist" aria-label="입력 방식">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'live'}
            className={`seg-btn ${mode === 'live' ? 'on' : ''}`}
            onClick={() => setMode('live')}
          >
            라이브 점수판
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'quick'}
            className={`seg-btn ${mode === 'quick' ? 'on' : ''}`}
            onClick={() => setMode('quick')}
          >
            간편 입력
          </button>
        </div>
        {mode === 'live' && (
          <button
            type="button"
            className="btn btn-ghost fs-enter-btn"
            aria-label="라이브 점수판 전체화면"
            title="전체화면 (가로 회전 시 자동 전환)"
            onClick={() => void enterFullscreen()}
          >
            <Maximize2 size={16} aria-hidden="true" />
            <span>전체화면</span>
          </button>
        )}
      </div>

      {mode === 'live' ? (
        <>
          {!isFullscreen && renderBoard()}

          <p className="hint center">
            {live.side === null
              ? '서브권 이동 · L 또는 R을 눌러 서브 위치를 선택하세요'
              : '카드를 탭하거나 위로 스와이프하면 +1 · 폰을 가로로 돌리면 전체화면'}
          </p>

          <div className="ctrl-row">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={history.length === 0}
              onClick={undo}
            >
              <Undo2 size={16} aria-hidden="true" />
              되돌리기
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={live.my === 0}
              onClick={() => dec('me')}
            >
              <Minus size={16} aria-hidden="true" />
              나
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={live.opp === 0}
              onClick={() => dec('opp')}
            >
              <Minus size={16} aria-hidden="true" />
              상대
            </button>
            <button
              type="button"
              className={`btn ${confirmReset ? 'btn-danger' : 'btn-ghost'}`}
              onClick={reset}
            >
              <RotateCcw size={15} aria-hidden="true" />
              {confirmReset ? '확인' : '초기화'}
            </button>
          </div>

          {(live.my > 0 || live.opp > 0) && (
            <p className={`result-line ${over ? 'over' : ''}`} role="status">
              {over ? '게임 종료 · ' : '현재 '}
              <span className={`badge ${judge(live.my, live.opp).toLowerCase()}`}>
                {RESULT_LABEL[judge(live.my, live.opp)]}
              </span>{' '}
              {live.my} : {live.opp}
            </p>
          )}

          {isFullscreen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div className="live-fs" role="dialog" aria-modal="true" aria-label="라이브 점수판 전체화면">
                <header className="live-fs-bar">
                  <div className="live-fs-status">
                    <span className="fs-meta-pill">
                      {points}점제 · {matchType === 'TOURNAMENT' ? '대회' : '연습'}
                    </span>
                    {msg ? (
                      <span className="fs-toast-pill" role="status">
                        {msg}
                      </span>
                    ) : (
                      over && (
                        <span className="fs-over-pill" role="status">
                          게임 종료 · {RESULT_LABEL[judge(live.my, live.opp)]} ({live.my}:{live.opp})
                        </span>
                      )
                    )}
                  </div>

                  <div className="live-fs-actions">
                    <button
                      type="button"
                      className="fs-btn"
                      disabled={history.length === 0}
                      onClick={undo}
                      aria-label="되돌리기"
                    >
                      <Undo2 size={15} aria-hidden="true" />
                      <span>되돌리기</span>
                    </button>
                    <button
                      type="button"
                      className="fs-btn"
                      disabled={live.my === 0}
                      onClick={() => dec('me')}
                      aria-label="내 점수 1점 감소"
                    >
                      <Minus size={14} aria-hidden="true" />
                      <span>나</span>
                    </button>
                    <button
                      type="button"
                      className="fs-btn"
                      disabled={live.opp === 0}
                      onClick={() => dec('opp')}
                      aria-label="상대 점수 1점 감소"
                    >
                      <Minus size={14} aria-hidden="true" />
                      <span>상대</span>
                    </button>
                    <button
                      type="button"
                      className={`fs-btn ${confirmReset ? 'danger' : ''}`}
                      onClick={reset}
                      aria-label="점수 초기화"
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>{confirmReset ? '확인' : '초기화'}</span>
                    </button>
                    <button
                      type="button"
                      className={`fs-btn primary ${over ? 'over' : ''}`}
                      disabled={saving || (live.my === 0 && live.opp === 0)}
                      onClick={() => void saveLive()}
                      aria-label="게임 기록 저장"
                    >
                      <Check size={15} aria-hidden="true" />
                      <span>저장</span>
                    </button>
                    <button
                      type="button"
                      className="fs-btn exit"
                      onClick={exitFullscreen}
                      aria-label="전체화면 종료"
                      title="전체화면 종료"
                    >
                      <Minimize2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </header>

                <div className="live-fs-stage">{renderBoard()}</div>
              </div>,
              document.body,
            )}
        </>
      ) : (
        <div className="quick">
          <div className="quick-scores">
            <ScoreInput label="나" value={qMy} onChange={setQMy} />
            <span className="quick-colon">:</span>
            <ScoreInput label={oppLabel} value={qOpp} onChange={setQOpp} />
          </div>
          <p className="result-line" role="status">
            자동 판정:{' '}
            {qResult ? (
              <span className={`badge ${qResult.toLowerCase()}`}>{RESULT_LABEL[qResult]}</span>
            ) : (
              '점수를 입력하세요'
            )}
          </p>
        </div>
      )}

      <div className="panel">
        <div className="field">
          <label className="field-label" htmlFor="game-date">
            날짜
          </label>
          <input
            id="game-date"
            className="input"
            type="date"
            value={ctx.date}
            onChange={(e) => e.target.value && onCtxChange({ date: e.target.value })}
          />
        </div>

        <div className="field">
          <span className="field-label">점수제</span>
          <div className="seg" role="radiogroup" aria-label="점수제">
            {POINT_OPTIONS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={points === p}
                className={`seg-btn ${points === p ? 'on' : ''}`}
                onClick={() => setPoints(p)}
              >
                {p}점제
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">경기 구분</span>
          <div className="seg" role="radiogroup" aria-label="경기 구분">
            <button
              type="button"
              role="radio"
              aria-checked={matchType === 'PRACTICE'}
              className={`seg-btn ${matchType === 'PRACTICE' ? 'on' : ''}`}
              onClick={() => setMatchType('PRACTICE')}
            >
              연습
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={matchType === 'TOURNAMENT'}
              className={`seg-btn ${matchType === 'TOURNAMENT' ? 'on' : ''}`}
              onClick={() => setMatchType('TOURNAMENT')}
            >
              대회
            </button>
          </div>
        </div>

        <VenueOpponentPicker
          venues={venues}
          opponents={opponents}
          venueId={ctx.venueId}
          opponentId={ctx.opponentId}
          onVenueChange={handleVenueChange}
          onOpponentChange={(opponentId) => onCtxChange({ opponentId })}
          onAddVenue={onAddVenue}
          onAddOpponent={onAddOpponent}
        />

        <button
          type="button"
          className="btn btn-primary block"
          disabled={saving}
          onClick={mode === 'live' ? saveLive : saveQuick}
        >
          게임 기록 저장
        </button>
        {msg && (
          <p className="toast" role="status" ref={toastRef}>
            {msg}
          </p>
        )}
      </div>
    </section>
  );
}

function ScoreInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const bump = (d: number) => {
    const n = Math.min(MAX_SCORE, Math.max(0, (value === '' ? 0 : Number(value)) + d));
    onChange(String(n));
  };
  return (
    <div className="score-input">
      <span className="field-label">{label}</span>
      <input
        className="input big"
        type="number"
        inputMode="numeric"
        min={0}
        max={MAX_SCORE}
        aria-label={`${label} 점수`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0"
      />
      <div className="stepper">
        <button type="button" className="btn btn-ghost" aria-label={`${label} 1점 감소`} onClick={() => bump(-1)}>
          <Minus size={20} aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-ghost" aria-label={`${label} 1점 증가`} onClick={() => bump(1)}>
          <Plus size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
