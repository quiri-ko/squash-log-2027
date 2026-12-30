import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { GameResult, MatchType, Opponent, PointSystem } from '../types/squash';

export const POINTS: readonly PointSystem[] = [11, 15, 21];

/** 운동 세션 안에 들어가는 한 게임의 입력값 (구장/날짜는 소속 운동에서 상속) */
export interface GameDraft {
  opponentId?: string;
  pointSystem: PointSystem;
  matchType: MatchType;
  myScore: number;
  oppScore: number;
}

export function resultOf(my: number, opp: number): GameResult {
  return my > opp ? 'WIN' : my < opp ? 'LOSS' : 'DRAW';
}

export const RESULT_LABEL = { WIN: '승', LOSS: '패', DRAW: '무' } as const;

interface Props {
  opponents: Opponent[];
  onAddOpponent: (name: string) => Promise<Opponent>;
  defaultPoints: PointSystem;
  initial?: GameDraft;
  submitLabel?: string;
  onSubmit: (draft: GameDraft) => void | Promise<void>;
  onCancel: () => void;
}

/** 캘린더/OCR 공용 게임 추가·수정 인라인 폼 */
export function GameForm({
  opponents,
  onAddOpponent,
  defaultPoints,
  initial,
  submitLabel = '게임 저장',
  onSubmit,
  onCancel,
}: Props) {
  const [opponentId, setOpponentId] = useState<string>(initial?.opponentId ?? '');
  const [points, setPoints] = useState<PointSystem>(initial?.pointSystem ?? defaultPoints);
  const [matchType, setMatchType] = useState<MatchType>(initial?.matchType ?? 'PRACTICE');
  const [my, setMy] = useState<string>(initial ? String(initial.myScore) : '');
  const [opp, setOpp] = useState<string>(initial ? String(initial.oppScore) : '');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  const addOpp = async () => {
    const name = newName.trim();
    if (!name) return setError('상대 이름을 입력하세요.');
    if (name.length > 100) return setError('상대 이름은 100자 이하로 입력하세요.');
    const dup = opponents.find((o) => o.name === name);
    try {
      if (dup) {
        setOpponentId(dup.id);
      } else {
        const created = await onAddOpponent(name);
        setOpponentId(created.id);
      }
      setNewName('');
      setAdding(false);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '상대 등록에 실패했습니다.');
    }
  };

  const submit = async () => {
    const m = Number(my);
    const o = Number(opp);
    if (
      my === '' ||
      opp === '' ||
      !Number.isInteger(m) ||
      !Number.isInteger(o) ||
      m < 0 ||
      o < 0 ||
      m > 99 ||
      o > 99
    ) {
      setError('내 점수와 상대 점수를 0~99 사이의 정수로 입력하세요.');
      return;
    }
    await onSubmit({
      opponentId: opponentId || undefined,
      pointSystem: points,
      matchType,
      myScore: m,
      oppScore: o,
    });
  };

  const preview = my !== '' && opp !== '' ? resultOf(Number(my), Number(opp)) : null;

  return (
    <div className="game-form" aria-label="게임 입력">
      <div className="field">
        <span className="field-label">상대</span>
        <div className="field-row">
          <select
            className="input"
            aria-label="상대 선택"
            value={opponentId}
            onChange={(e) => setOpponentId(e.target.value)}
          >
            <option value="">상대 미지정</option>
            {opponents.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-ghost"
            aria-label="상대 추가"
            onClick={() => setAdding((v) => !v)}
          >
            <Plus size={16} aria-hidden="true" />
            추가
          </button>
        </div>
        {adding && (
          <div className="field-row">
            <input
              className="input"
              placeholder="새 상대 이름"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void addOpp();
              }}
            />
            <button type="button" className="btn btn-primary" onClick={() => void addOpp()}>
              등록
            </button>
          </div>
        )}
      </div>

      <div className="ocr-edit-grid">
        <div className="field">
          <span className="field-label">점수제</span>
          <select
            className="input"
            aria-label="점수제"
            value={points}
            onChange={(e) => setPoints(Number(e.target.value) as PointSystem)}
          >
            {POINTS.map((p) => (
              <option key={p} value={p}>
                {p}점제
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <span className="field-label">경기 구분</span>
          <select
            className="input"
            aria-label="경기 구분"
            value={matchType}
            onChange={(e) => setMatchType(e.target.value as MatchType)}
          >
            <option value="PRACTICE">연습</option>
            <option value="TOURNAMENT">대회</option>
          </select>
        </div>
        <div className="field">
          <span className="field-label">내 점수</span>
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            aria-label="내 점수"
            value={my}
            onChange={(e) => {
              setMy(e.target.value);
              setError('');
            }}
          />
        </div>
        <div className="field">
          <span className="field-label">상대 점수</span>
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            aria-label="상대 점수"
            value={opp}
            onChange={(e) => {
              setOpp(e.target.value);
              setError('');
            }}
          />
        </div>
      </div>

      {preview && <p className="hint">결과: {RESULT_LABEL[preview]}</p>}
      {error && (
        <p className="toast err" role="alert">
          {error}
        </p>
      )}
      <div className="field-row">
        <button type="button" className="btn btn-primary small" onClick={() => void submit()}>
          <Check size={15} aria-hidden="true" />
          {submitLabel}
        </button>
        <button type="button" className="btn btn-ghost small" onClick={onCancel}>
          <X size={15} aria-hidden="true" />
          취소
        </button>
      </div>
    </div>
  );
}
