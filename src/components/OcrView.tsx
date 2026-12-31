import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ClipboardEvent, DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckSquare,
  ChevronDown,
  ImageUp,
  Pencil,
  ScanLine,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import {
  parseSamsungHealthOcr,
  SAMPLE_SAMSUNG_HEALTH_OCR,
} from '../ocr/samsungHealthParser';
import type { OcrParsedItem } from '../ocr/samsungHealthParser';
import { recognizeSamsungHealthImage } from '../ocr/samsungHealthLayoutOcr';
import type { MatchType, Opponent, SessionType, Venue, WorkoutSession } from '../types/squash';
import { GameForm, RESULT_LABEL, resultOf } from './GameForm';
import type { GameDraft } from './GameForm';
import { Plus, X as XIcon } from 'lucide-react';

export interface BatchWorkoutInput {
  date: string;
  durationMinutes: number;
  startTime?: string;
  calories?: number;
  sessionType?: SessionType;
  matchType?: MatchType;
  venueId: string;
  note?: string;
  games?: GameDraft[];
}

interface Props {
  venues: Venue[];
  opponents: Opponent[];
  onAddOpponent: (name: string) => Promise<Opponent>;
  workouts: WorkoutSession[];
  onBatchSaveWorkouts: (
    items: BatchWorkoutInput[],
    options?: { skipDuplicates?: boolean },
  ) => Promise<{ savedCount: number; skippedCount: number }>;
}

const DEFAULT_FALLBACK_YEAR = new Date().getFullYear() === 2026 ? 2026 : 2027;
const OCR_TIMEOUT_MS = 45000;

function dupKey(date: string, startTime: string | undefined, durationMinutes: number | undefined): string {
  return `${date}|${startTime ?? ''}|${durationMinutes ?? ''}`;
}

export function OcrView({ venues, opponents, workouts, onAddOpponent, onBatchSaveWorkouts }: Props) {
  const [gameDrafts, setGameDrafts] = useState<Record<string, GameDraft[]>>({});
  const [sessionTypes, setSessionTypes] = useState<Record<string, SessionType>>({});
  const selectedNoVenue = (item: OcrParsedItem) => item.selected && !item.venueId;
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [ocrStage, setOcrStage] = useState('인식 진행률');
  const [fallbackYear, setFallbackYear] = useState<number>(DEFAULT_FALLBACK_YEAR);
  const [rawText, setRawText] = useState('');
  const [rawOpen, setRawOpen] = useState(false);
  const [items, setItems] = useState<OcrParsedItem[]>([]);
  const [editingIds, setEditingIds] = useState<Record<string, boolean>>({});
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const jobIdRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openFilePicker = () => {
    const input = fileInputRef.current;
    if (!input) return;
    input.click();
  };

  useEffect(() => {
    return () => {
      jobIdRef.current++;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const showToast = (text: string, err = false) => {
    setMsg(text);
    setIsError(err);
  };

  const runParse = (text: string, sourceLabel = '파싱', year = fallbackYear) => {
    const parsed = parseSamsungHealthOcr(text, year);
    setItems(parsed);
    const nextEditing: Record<string, boolean> = {};
    for (const item of parsed) {
      if (item.needsReview) nextEditing[item.id] = true;
    }
    setEditingIds(nextEditing);
    if (parsed.length === 0) {
      showToast(`${sourceLabel} 완료 · 스쿼시 운동 후보를 찾지 못했습니다.`);
    } else {
      const reviewCount = parsed.filter((x) => x.needsReview).length;
      showToast(
        reviewCount > 0
          ? `${sourceLabel} 완료 · ${parsed.length}건 추출 (검수 필요 ${reviewCount}건)`
          : `${sourceLabel} 완료 · ${parsed.length}건 추출`,
      );
    }
  };

  const applyFile = async (file: File) => {
    if (file.type && !file.type.startsWith('image/')) {
      showToast('이미지 파일(PNG, JPG 등)을 선택해 주세요.', true);
      return;
    }
    const jobId = ++jobIdRef.current;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setFileName(file.name || 'clipboard-image.png');
    setRecognizing(true);
    setProgress(5);
    setOcrStage('OCR 엔진 준비 중...');
    setRawText('');
    setItems([]);
    showToast('삼성 헬스 카드 레이아웃을 분석하고 있습니다...');

    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const ocrPromise = recognizeSamsungHealthImage(
        file,
        fallbackYear,
        (pct, stage) => {
          if (jobId !== jobIdRef.current) return;
          setOcrStage(stage);
          setProgress((prev) => Math.max(prev, pct));
        },
        () => jobId !== jobIdRef.current,
      );

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('OCR 시간 초과')), OCR_TIMEOUT_MS);
      });

      const res = await Promise.race([ocrPromise, timeoutPromise]);
      if (jobId !== jobIdRef.current) return;
      setProgress(100);
      setOcrStage(res.usedLayoutEngine ? '삼성 헬스 카드 인식 완료' : '인식 완료');
      setRawText(res.rawText);
      setRawOpen(true);
      runParse(res.rawText, 'OCR 인식');
    } catch (err) {
      if (jobId !== jobIdRef.current) return;
      setProgress(0);
      setOcrStage('인식 실패');
      setRawOpen(true);
      const detail = err instanceof Error && err.message === 'OCR 시간 초과'
        ? '인식 시간이 초과되었습니다.'
        : '자동 OCR 인식에 실패했습니다.';
      showToast(`${detail} 아래 원문란에 텍스트를 붙여넣어 파싱할 수 있습니다.`, true);
    } finally {
      if (timer) clearTimeout(timer);
      if (jobId === jobIdRef.current) setRecognizing(false);
    }
  };

  const onFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void applyFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void applyFile(file);
  };

  const onPasteImage = (e: ClipboardEvent<HTMLElement>) => {
    const itemsList = e.clipboardData?.items;
    if (!itemsList) return;
    for (const entry of itemsList) {
      if (entry.type.startsWith('image/')) {
        const file = entry.getAsFile();
        if (file) {
          e.preventDefault();
          void applyFile(file);
          return;
        }
      }
    }
  };

  const clearImage = () => {
    jobIdRef.current++;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setFileName('');
    setRecognizing(false);
    setProgress(0);
    setOcrStage('인식 진행률');
    setRawText('');
    setItems([]);
    setEditingIds({});
    setMsg('');
    setIsError(false);
  };

  const loadSample = () => {
    setRawText(SAMPLE_SAMSUNG_HEALTH_OCR);
    setRawOpen(true);
    setProgress(100);
    runParse(SAMPLE_SAMSUNG_HEALTH_OCR, '샘플 파싱');
  };

  // 중복 판정: 기존 저장된 운동 기록 또는 같은 목록 앞선 항목과 (날짜 + 시작시각 + 시간) 일치
  const duplicateReasons = useMemo(() => {
    const existingKeys = new Set<string>(
      workouts.map((w) => dupKey(w.date, w.startTime, w.durationMinutes)),
    );
    const seenInBatch = new Set<string>();
    const map = new Map<string, string>();

    for (const item of items) {
      if (!item.durationMinutes) continue;
      const key = dupKey(item.date, item.startTime, item.durationMinutes);
      if (existingKeys.has(key)) {
        map.set(item.id, '기존 기록과 중복');
      } else if (seenInBatch.has(key)) {
        map.set(item.id, '목록 내 중복');
      } else {
        seenInBatch.add(key);
      }
    }
    return map;
  }, [items, workouts]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, OcrParsedItem[]>();
    for (const item of items) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const selectedItems = items.filter((item) => item.selected);
  const selectedDuplicateCount = selectedItems.filter((item) => duplicateReasons.has(item.id)).length;

  const toggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item)),
    );
  };

  const updateItemField = (id: string, patch: Partial<OcrParsedItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const confirmReview = (item: OcrParsedItem) => {
    if (!item.date || !item.durationMinutes || item.durationMinutes <= 0) {
      showToast('날짜와 운동 시간(분)을 확인한 뒤 검수 완료를 눌러주세요.', true);
      return;
    }
    updateItemField(item.id, {
      sportLabel: '스쿼시',
      needsReview: false,
      reviewReasons: [],
      selected: true,
    });
    setEditingIds((prev) => ({ ...prev, [item.id]: false }));
  };

  const toggleAll = () => {
    if (items.length === 0) return;
    const allSelected = selectedItems.length === items.length;
    setItems((prev) => prev.map((item) => ({ ...item, selected: !allSelected })));
  };

  const handleBatchSave = async () => {
    if (saving || selectedItems.length === 0) return;
    const invalidCount = selectedItems.filter(
      (item) => typeof item.durationMinutes !== 'number' || item.durationMinutes <= 0 || !item.date,
    ).length;
    if (invalidCount > 0) {
      showToast(`체크된 항목 중 운동 시간/날짜가 비어 있는 ${invalidCount}건을 먼저 수정해 주세요.`, true);
      return;
    }

    const noVenue = selectedItems.filter((item) => !item.venueId).length;
    if (noVenue > 0) {
      showToast(`체크된 항목 중 구장이 선택되지 않은 ${noVenue}건이 있어요. 구장은 필수입니다.`, true);
      return;
    }

    const payload: BatchWorkoutInput[] = selectedItems.map((item) => {
      const drafts = gameDrafts[item.id] ?? [];
      const chosenType =
        sessionTypes[item.id] ?? (drafts.length > 0 ? 'SINGLES_MATCH' : 'SOLO_PRACTICE');
      return {
        date: item.date,
        durationMinutes: item.durationMinutes as number,
        startTime: item.startTime || undefined,
        calories: item.calories,
        sessionType: chosenType,
        matchType: item.matchType,
        venueId: item.venueId as string,
        games: chosenType === 'SINGLES_MATCH' ? drafts : [],
        note: item.calories ? `OCR (${item.calories} kcal)` : 'OCR 등록',
      };
    });

    setSaving(true);
    try {
      const { savedCount, skippedCount } = await onBatchSaveWorkouts(payload, { skipDuplicates });
      if (savedCount === 0 && skippedCount > 0) {
        showToast(`중복 기록 ${skippedCount}건을 스킵하여 새로 등록된 항목이 없습니다.`);
      } else if (skippedCount > 0) {
        showToast(`${savedCount}건 일괄 등록 완료 (중복 ${skippedCount}건 스킵)`);
      } else {
        showToast(`${savedCount}건 일괄 등록 완료`);
      }
      if (savedCount > 0) {
        setItems((prev) => prev.map((item) => ({ ...item, selected: false })));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="view" aria-label="OCR 일괄 등록" onPaste={onPasteImage}>
      <div className="panel">
        <div className="card-head">
          <ScanLine size={18} strokeWidth={2} className="head-icon" aria-hidden="true" />
          <h3 className="panel-title">삼성 헬스 OCR</h3>
          <button type="button" className="btn btn-ghost small ml-auto" onClick={loadSample}>
            <Sparkles size={14} aria-hidden="true" />
            샘플 테스트
          </button>
        </div>
        <p className="hint">
          운동 기록 스크린샷을 올리면 날짜별 스쿼시 기록을 추출합니다. 노이즈가 섞인 항목은 검수 후 등록할 수 있습니다.
        </p>

        <div
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="스크린샷 이미지 선택 또는 끌어다 놓기"
          onClick={openFilePicker}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openFilePicker();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            aria-label="스크린샷 이미지 파일"
            className="sr-only-file"
            onChange={onFileInput}
          />
          <ImageUp size={28} strokeWidth={1.7} className="dropzone-icon" aria-hidden="true" />
          <strong className="dropzone-title">
            {fileName || '스크린샷 이미지 선택 또는 끌어다 놓기'}
          </strong>
          <button
            type="button"
            className="btn btn-primary small"
            onClick={(e) => {
              e.stopPropagation();
              openFilePicker();
            }}
          >
            사진 선택하기
          </button>
          <span className="hint">PNG · JPG · WEBP · 드래그 앤 드롭 · 붙여넣기 지원</span>
        </div>

        {previewUrl && (
          <div className="ocr-preview">
            <img src={previewUrl} alt="업로드한 스크린샷 미리보기" />
            <button
              type="button"
              className="btn btn-ghost small ocr-clear"
              onClick={clearImage}
              aria-label="이미지 제거"
            >
              <Trash2 size={15} aria-hidden="true" />
              제거
            </button>
          </div>
        )}

        <div className="progress-wrap" aria-label={`${ocrStage} ${progress}%`}>
          <div className="progress-head">
            <span className="field-label">{recognizing ? ocrStage : '인식 진행률'}</span>
            <strong className="progress-pct">{progress}%</strong>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="accordion">
          <button
            type="button"
            className="accordion-head"
            aria-expanded={rawOpen}
            onClick={() => setRawOpen((v) => !v)}
          >
            <span>인식 원문 보기 / 직접 입력</span>
            <ChevronDown
              size={18}
              className={`accordion-chev ${rawOpen ? 'open' : ''}`}
              aria-hidden="true"
            />
          </button>
          {rawOpen && (
            <div className="accordion-body ocr-raw-body">
              <textarea
                className="input raw-textarea"
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="인식된 원문 텍스트가 여기에 표시됩니다. 직접 붙여넣고 다시 파싱할 수도 있습니다."
              />
              <div className="field-row">
                <select
                  className="input ocr-year-select"
                  aria-label="기준 연도"
                  value={fallbackYear}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    setFallbackYear(y);
                    if (rawText.trim()) runParse(rawText, '연도 기준 재파싱', y);
                  }}
                >
                  <option value={2026}>2026년 기준</option>
                  <option value={2027}>2027년 기준</option>
                </select>
                <button
                  type="button"
                  className="btn btn-ghost small"
                  disabled={!rawText.trim() || recognizing}
                  onClick={() => runParse(rawText, '원문 파싱')}
                >
                  원문으로 다시 파싱
                </button>
              </div>
            </div>
          )}
        </div>

        {msg && (
          <p className={`toast ${isError ? 'err' : ''}`} role="status">
            {msg}
          </p>
        )}
      </div>

      <div className="panel">
        <div className="sub-head">
          <div className="card-head">
            <h4 className="panel-title">파싱 결과</h4>
            <span className="count-pill">{items.length}건</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost small"
            disabled={items.length === 0}
            onClick={toggleAll}
          >
            {items.length > 0 && selectedItems.length === items.length ? '전체 해제' : '전체 선택'}
          </button>
        </div>

        {groupedByDate.length === 0 ? (
          <div className="chart-placeholder">
            <span>
              추출된 스쿼시 기록이 없습니다. 스크린샷을 올리거나 상단 <b>샘플 테스트</b>로 파서를 확인해 보세요.
            </span>
          </div>
        ) : (
          <div className="ocr-groups">
            {groupedByDate.map(([date, group]) => (
              <div key={date} className="ocr-group">
                <div className="ocr-date-head">{date}</div>
                <ul className="ocr-list">
                  {group.map((item) => {
                    const dupReason = duplicateReasons.get(item.id);
                    const isEditing = Boolean(editingIds[item.id]);
                    return (
                      <li
                        key={item.id}
                        className={`ocr-item ${item.needsReview ? 'needs-review' : ''}`}
                      >
                        <div className="ocr-item-top">
                          <button
                            type="button"
                            className="check-btn"
                            aria-pressed={Boolean(item.selected)}
                            aria-label={`${item.date} 항목 선택`}
                            onClick={() => toggleItem(item.id)}
                          >
                            {item.selected ? (
                              <CheckSquare size={18} className="checked-icon" aria-hidden="true" />
                            ) : (
                              <Square size={18} aria-hidden="true" />
                            )}
                          </button>
                          <strong className="ocr-duration">
                            {item.sportLabel} · {item.durationMinutes ? `${item.durationMinutes}분` : '시간 미확인'}
                          </strong>
                          {item.startTime && <span className="hint">{item.startTime}</span>}
                          {item.calories && <span className="hint">{item.calories}kcal</span>}
                          <div className="ocr-badges">
                            {item.needsReview && (
                              <span className="review-badge">
                                <AlertCircle size={12} aria-hidden="true" />
                                검수 필요
                              </span>
                            )}
                            {dupReason && (
                              <span className="dup-badge" title={dupReason}>
                                <AlertTriangle size={12} aria-hidden="true" />
                                중복 의심
                              </span>
                            )}
                            <button
                              type="button"
                              className="icon-btn small"
                              aria-label={isEditing ? '수정 닫기' : '항목 수정'}
                              onClick={() =>
                                setEditingIds((prev) => ({ ...prev, [item.id]: !isEditing }))
                              }
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {item.needsReview && item.reviewReasons.length > 0 && (
                          <p className="ocr-reasons">{item.reviewReasons.join(' · ')}</p>
                        )}
                        {dupReason && (
                          <p className="ocr-dup-note">
                            {dupReason}: {item.date} {item.startTime ?? '시각 미상'} ({item.durationMinutes}분)
                          </p>
                        )}

                        {isEditing && (
                          <div className="ocr-edit-grid" aria-label="검수 인라인 수정">
                            <div className="field">
                              <label className="field-label" htmlFor={`date-${item.id}`}>
                                날짜
                              </label>
                              <input
                                id={`date-${item.id}`}
                                type="date"
                                className="input"
                                value={item.date}
                                onChange={(e) =>
                                  e.target.value && updateItemField(item.id, { date: e.target.value })
                                }
                              />
                            </div>
                            <div className="field">
                              <label className="field-label" htmlFor={`time-${item.id}`}>
                                시작 시각
                              </label>
                              <input
                                id={`time-${item.id}`}
                                type="time"
                                className="input"
                                value={item.startTime ?? ''}
                                onChange={(e) =>
                                  updateItemField(item.id, { startTime: e.target.value || undefined })
                                }
                              />
                            </div>
                            <div className="field">
                              <label className="field-label" htmlFor={`dur-${item.id}`}>
                                운동 시간(분)
                              </label>
                              <input
                                id={`dur-${item.id}`}
                                type="number"
                                inputMode="numeric"
                                min={1}
                                max={1440}
                                className="input"
                                value={item.durationMinutes ?? ''}
                                placeholder="분"
                                onChange={(e) => {
                                  const v = e.target.value;
                                  updateItemField(item.id, {
                                    durationMinutes: v === '' ? undefined : Number(v),
                                  });
                                }}
                              />
                            </div>
                            <div className="field">
                              <label className="field-label" htmlFor={`sport-${item.id}`}>
                                종목 확인
                              </label>
                              <select
                                id={`sport-${item.id}`}
                                className="input"
                                value={item.sportLabel}
                                onChange={(e) =>
                                  updateItemField(item.id, { sportLabel: e.target.value })
                                }
                              >
                                <option value="스쿼시">스쿼시</option>
                                <option value="종목 미확인">종목 미확인</option>
                              </select>
                            </div>
                            <div className="field">
                              <label className="field-label" htmlFor={`mt-${item.id}`}>
                                경기 구분
                              </label>
                              <select
                                id={`mt-${item.id}`}
                                className="input"
                                value={item.matchType}
                                onChange={(e) =>
                                  updateItemField(item.id, {
                                    matchType: e.target.value as MatchType,
                                  })
                                }
                              >
                                <option value="PRACTICE">연습</option>
                                <option value="TOURNAMENT">대회</option>
                              </select>
                            </div>
                            {item.needsReview && (
                              <div className="field ocr-confirm-wrap">
                                <span className="field-label">&nbsp;</span>
                                <button
                                  type="button"
                                  className="btn btn-primary small"
                                  onClick={() => confirmReview(item)}
                                >
                                  <Check size={15} aria-hidden="true" />
                                  검수 완료
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        <div className={`filter-grid ${selectedNoVenue(item) ? 'invalid' : ''}`}>
                          <label className="field-label" htmlFor={`venue-${item.id}`}>
                            구장 (필수)
                          </label>
                          <select
                            id={`venue-${item.id}`}
                            className="input"
                            aria-label="구장 선택 (필수)"
                            value={item.venueId ?? ''}
                            onChange={(e) =>
                              updateItemField(item.id, { venueId: e.target.value || undefined })
                            }
                          >
                            <option value="">구장을 선택하세요</option>
                            {venues.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="ocr-session-row">
                          <span className="field-label">운동 종류</span>
                          <div className="seg" role="radiogroup" aria-label="OCR 항목 운동 종류">
                            {(
                              [
                                ['SOLO_PRACTICE', '개인 연습'],
                                ['G_COURT', 'ㄱ자게임'],
                                ['SINGLES_MATCH', '1:1 게임'],
                              ] as const
                            ).map(([val, label]) => {
                              const curType =
                                sessionTypes[item.id] ??
                                ((gameDrafts[item.id]?.length ?? 0) > 0
                                  ? 'SINGLES_MATCH'
                                  : 'SOLO_PRACTICE');
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  role="radio"
                                  aria-checked={curType === val}
                                  className={`seg-btn ${curType === val ? 'on' : ''}`}
                                  onClick={() =>
                                    setSessionTypes((prev) => ({ ...prev, [item.id]: val }))
                                  }
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {(sessionTypes[item.id] ??
                          ((gameDrafts[item.id]?.length ?? 0) > 0
                            ? 'SINGLES_MATCH'
                            : 'SOLO_PRACTICE')) === 'SINGLES_MATCH' ? (
                          <OcrGameList
                            games={gameDrafts[item.id] ?? []}
                            opponents={opponents}
                            onAddOpponent={onAddOpponent}
                            defaultPoints={
                              venues.find((v) => v.id === item.venueId)?.defaultPoints ?? 11
                            }
                            onChange={(next) => {
                              setGameDrafts((prev) => ({ ...prev, [item.id]: next }));
                              setSessionTypes((prev) => ({ ...prev, [item.id]: 'SINGLES_MATCH' }));
                            }}
                          />
                        ) : (
                          <p className="hint">
                            {(sessionTypes[item.id] ?? 'SOLO_PRACTICE') === 'G_COURT'
                              ? 'ㄱ자게임 · 점수 없이 운동 시간만 등록됩니다 (달력에 ‘ㄱ자’ 표시)'
                              : '개인 연습 · 점수 없이 운동만 등록됩니다 (달력에 라켓 표시)'}
                          </p>
                        )}

                        {item.rawLine && <p className="hint ocr-raw-line">원문: {item.rawLine}</p>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}

        {items.length > 0 && (
          <label className="ocr-skip-row">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
            />
            <span>동일 날짜·시작시각·시간 중복 자동 스킵</span>
          </label>
        )}

        {selectedDuplicateCount > 0 && (
          <p className="ocr-dup-note">
            선택된 항목 중 중복 의심 {selectedDuplicateCount}건이 포함되어 있습니다.
            {skipDuplicates ? ' 등록 시 자동 스킵됩니다.' : ' 스킵 해제됨 — 그대로 등록됩니다.'}
          </p>
        )}

        <button
          type="button"
          className="btn btn-primary block"
          disabled={selectedItems.length === 0 || saving}
          onClick={handleBatchSave}
        >
          {saving ? '등록 중...' : `선택 항목 일괄 등록 (${selectedItems.length}건)`}
        </button>
      </div>
    </section>
  );
}

interface OcrGameListProps {
  games: GameDraft[];
  opponents: Opponent[];
  onAddOpponent: (name: string) => Promise<Opponent>;
  defaultPoints: 11 | 15 | 21;
  onChange: (next: GameDraft[]) => void;
}

/** OCR 검수 카드 안에서 이 운동에 속한 게임을 추가/삭제 (등록 시 함께 저장) */
function OcrGameList({ games, opponents, onAddOpponent, defaultPoints, onChange }: OcrGameListProps) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="ocr-games">
      <span className="field-label">게임 ({games.length})</span>
      {games.length > 0 && (
        <ul className="game-list nested">
          {games.map((g, i) => (
            <li key={i} className="game-row">
              <span className={`badge ${resultOf(g.myScore, g.oppScore).toLowerCase()}`}>
                {RESULT_LABEL[resultOf(g.myScore, g.oppScore)]}
              </span>
              <span className="game-score">
                {g.myScore} : {g.oppScore}
              </span>
              <span className="game-meta">
                {g.matchType === 'TOURNAMENT' ? '대회 · ' : ''}
                {g.pointSystem}점제 · {opponents.find((o) => o.id === g.opponentId)?.name ?? '상대 미지정'}
              </span>
              <button
                type="button"
                className="icon-btn small"
                aria-label="게임 삭제"
                onClick={() => onChange(games.filter((_, j) => j !== i))}
              >
                <XIcon size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <GameForm
          opponents={opponents}
          onAddOpponent={onAddOpponent}
          defaultPoints={defaultPoints}
          submitLabel="게임 추가"
          onSubmit={(d) => {
            onChange([...games, d]);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button type="button" className="btn btn-ghost small" onClick={() => setAdding(true)}>
          <Plus size={15} aria-hidden="true" />
          게임 추가
        </button>
      )}
    </div>
  );
}
