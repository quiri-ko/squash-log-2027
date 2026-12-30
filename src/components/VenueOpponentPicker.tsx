import { useState } from 'react';
import { MapPin, Plus, Search, X } from 'lucide-react';
import type { Opponent, PointSystem, Venue } from '../types/squash';

export const POINT_OPTIONS: readonly PointSystem[] = [11, 15, 21];

export interface NewVenueInput {
  name: string;
  defaultPoints: PointSystem;
  naverMapUrl?: string;
}

interface Props {
  venues: Venue[];
  opponents: Opponent[];
  venueId?: string;
  opponentId?: string;
  onVenueChange: (id: string | undefined) => void;
  onOpponentChange: (id: string | undefined) => void;
  onAddVenue: (input: NewVenueInput) => Promise<Venue>;
  onAddOpponent: (name: string) => Promise<Opponent>;
  /** false 면 구장 선택만 표시 (예: 운동 시간 입력 영역) */
  showOpponent?: boolean;
}

export function naverSearchUrl(query: string): string {
  const q = query.trim() ? `${query.trim()} 스쿼시` : '스쿼시장';
  return `https://map.naver.com/p/search/${encodeURIComponent(q)}`;
}

function openExternal(url: string): void {
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    /* 팝업 차단 등은 무시 */
  }
}

function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** 구장/상대 드롭다운 + 즉시 추가 인라인 폼 (캘린더/스코어보드 공용) */
export function VenueOpponentPicker({
  venues,
  opponents,
  venueId,
  opponentId,
  onVenueChange,
  onOpponentChange,
  onAddVenue,
  onAddOpponent,
  showOpponent = true,
}: Props) {
  const [venueForm, setVenueForm] = useState(false);
  const [oppForm, setOppForm] = useState(false);

  const [vName, setVName] = useState('');
  const [vPoints, setVPoints] = useState<PointSystem>(11);
  const [vUrl, setVUrl] = useState('');
  const [vError, setVError] = useState('');

  const [oName, setOName] = useState('');
  const [oError, setOError] = useState('');

  const selectedVenue = venues.find((v) => v.id === venueId);

  const submitVenue = async () => {
    const name = vName.trim();
    const url = vUrl.trim();
    if (!name) return setVError('구장 이름을 입력하세요.');
    if (name.length > 100) return setVError('구장 이름은 100자 이하로 입력하세요.');
    if (url && (!isHttpUrl(url) || url.length > 2048)) {
      return setVError('URL은 http(s):// 로 시작하는 2048자 이하 주소여야 합니다.');
    }
    if (venues.some((v) => v.name === name)) return setVError('이미 등록된 구장입니다.');
    try {
      const created = await onAddVenue({
        name,
        defaultPoints: vPoints,
        naverMapUrl: url || undefined,
      });
      onVenueChange(created.id);
      setVName('');
      setVUrl('');
      setVError('');
      setVenueForm(false);
    } catch (err) {
      setVError(err instanceof Error ? err.message : '구장 저장에 실패했습니다.');
    }
  };

  const submitOpponent = async () => {
    const name = oName.trim();
    if (!name) return setOError('상대 이름을 입력하세요.');
    if (name.length > 100) return setOError('상대 이름은 100자 이하로 입력하세요.');
    if (opponents.some((o) => o.name === name)) return setOError('이미 등록된 상대입니다.');
    try {
      const created = await onAddOpponent(name);
      onOpponentChange(created.id);
      setOName('');
      setOError('');
      setOppForm(false);
    } catch (err) {
      setOError(err instanceof Error ? err.message : '상대 저장에 실패했습니다.');
    }
  };

  return (
    <div className="picker">
      <div className="field">
        <label className="field-label" htmlFor="venue-select">
          구장
        </label>
        <div className="field-row">
          <select
            id="venue-select"
            className="input"
            value={venueId ?? ''}
            onChange={(e) => onVenueChange(e.target.value || undefined)}
          >
            <option value="">구장 선택 안 함</option>
            {venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.defaultPoints}점제)
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-ghost" onClick={() => setVenueForm((s) => !s)}>
            {venueForm ? <X size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {venueForm ? '닫기' : '추가'}
          </button>
        </div>
        {selectedVenue?.naverMapUrl && (
          <button
            type="button"
            className="link-btn"
            onClick={() => openExternal(selectedVenue.naverMapUrl!)}
          >
            <MapPin size={14} aria-hidden="true" />
            네이버지도에서 {selectedVenue.name} 열기
          </button>
        )}
      </div>

      {venueForm && (
        <div className="inline-form" role="group" aria-label="구장 추가">
          <input
            className="input"
            placeholder="구장 이름 (예: 강남 스쿼시센터)"
            value={vName}
            onChange={(e) => setVName(e.target.value)}
          />
          <div className="seg" role="radiogroup" aria-label="기본 점수제">
            {POINT_OPTIONS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={vPoints === p}
                className={`seg-btn ${vPoints === p ? 'on' : ''}`}
                onClick={() => setVPoints(p)}
              >
                {p}점제
              </button>
            ))}
          </div>
          <div className="field-row">
            <input
              className="input"
              inputMode="url"
              placeholder="네이버지도 URL"
              value={vUrl}
              onChange={(e) => setVUrl(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => openExternal(naverSearchUrl(vName))}
            >
              <Search size={16} aria-hidden="true" />
              지도 검색
            </button>
          </div>
          <p className="hint">지도 검색 후 공유 링크를 복사해 URL 칸에 붙여넣으세요.</p>
          {vError && <p className="error">{vError}</p>}
          <button type="button" className="btn btn-primary" onClick={submitVenue}>
            구장 저장
          </button>
        </div>
      )}

      {showOpponent && (
        <>
          <div className="field">
            <label className="field-label" htmlFor="opp-select">
              상대
            </label>
            <div className="field-row">
              <select
                id="opp-select"
                className="input"
                value={opponentId ?? ''}
                onChange={(e) => onOpponentChange(e.target.value || undefined)}
              >
                <option value="">상대 선택 안 함</option>
                {opponents.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-ghost" onClick={() => setOppForm((s) => !s)}>
                {oppForm ? <X size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                {oppForm ? '닫기' : '추가'}
              </button>
            </div>
          </div>

          {oppForm && (
            <div className="inline-form" role="group" aria-label="상대 추가">
              <div className="field-row">
                <input
                  className="input"
                  placeholder="상대 이름"
                  value={oName}
                  onChange={(e) => setOName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submitOpponent();
                  }}
                />
                <button type="button" className="btn btn-primary" onClick={submitOpponent}>
                  저장
                </button>
              </div>
              {oError && <p className="error">{oError}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
