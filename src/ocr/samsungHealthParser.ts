import type { DateString, MatchType } from '../types/squash';

/**
 * 삼성 헬스 운동 기록 OCR 텍스트 파서.
 * - 날짜 헤더(예: '12월 24일 (목)') 기준 날짜 컨텍스트 추적
 * - 스쿼시/Squash 계열 정상 추출 + 명확한 비(非)스쿼시 종목 제외
 * - OCR 노이즈(P=, b 66, 콜론 누락, 종목명 유실 등)가 섞여도 버리지 않고 needsReview 후보로 생성
 */

export interface OcrParsedItem {
  id: string;
  date: DateString;
  durationMinutes?: number;
  startTime?: string;
  calories?: number;
  matchType: MatchType;
  sportLabel: string;
  venueId?: string;
  opponentId?: string;
  /** 날짜/시간/운동시간/종목 확인이 필요한 항목 표시 */
  needsReview: boolean;
  reviewReasons: string[];
  /** 원본 인식 라인 참고용 */
  rawLine?: string;
  /** UI 선택 상태 */
  selected?: boolean;
}

interface CardDraft {
  date: DateString | null;
  lines: string[];
  sport: 'squash' | 'excluded' | 'unknown';
  hasStartTime: boolean;
  hasDuration: boolean;
}

const SQUASH_RE = /(?:스\s*쿼\s*시|스\s*커\s*시|스\s*귀\s*시|스\s*퀴\s*시|스\s*쿼\s*사|squas[hn]?|sq[au]ash)/i;

const EXCLUDED_SPORT_RE =
  /(?:러닝|런닝|달리기|조깅|트레드밀|걷기|산책|트레킹|등산|하이킹|자전거|실내\s*자전거|사이클(?:링)?|라이딩|스피닝|수영|헬스|웨이트|근력(?:\s*운동)?|서킷\s*트레이닝|크로스핏|필라테스|요가|스트레칭|테니스|배드민턴|탁구|축구|풋살|농구|배구|야구|골프|복싱|줄넘기|계단\s*오르기|로잉|일립티컬|에어로빅|클라이밍|볼더링|\b(?:running|run|jogging|treadmill|walking|walk|hiking|cycling|bicycle|bike|swimming|swim|weights?|strength|fitness|yoga|pilates|tennis|badminton|table\s*tennis|soccer|football|basketball|golf|boxing|jump\s*rope|rowing|elliptical|climbing)\b)/i;

const UI_CHROME_RE =
  /^(?:삼성\s*헬스|samsung\s*health|운동\s*기록|운동\s*목록|모든\s*운동|전체\s*운동|최근\s*운동|운동|필터|검색|추가|[<>‹›+|•·\-=_]{1,4})$/i;

const NOISE_TOKEN_RE = /(?:^|[\s·|,])P\s*=(?=$|[\s·|,])/i;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function validMonthDay(month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

function formatDate(year: number, month: number, day: number): DateString {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * 날짜 헤더 파싱. 라인 앞부분이 날짜 헤더면 DateString 과 나머지 텍스트를 반환.
 */
function parseDateHeader(
  line: string,
  fallbackYear: number,
): { date: DateString; rest: string } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // 1) (YYYY년)? M월 D일 (요일)? (OCR에서 '월'/'일'이 '%', '이'로 깨지거나 요일이 숫자 '(3)'으로 오인식되는 경우 허용)
  const ko = trimmed.match(
    /^(?:(\d{4})\s*년\s*)?(\d{1,2})\s*(?:월|%)\s*(\d{1,2})\s*(?:일|%|이)?(?:\s*\(\s*[월화수목금토일0-9a-zA-Z]{1,2}\s*\))?(?:\s+(.*))?$/,
  );
  const hasKoDateMarker =
    trimmed.includes('일') ||
    /월\s*\d/.test(trimmed) ||
    /%\s*\d{1,2}\s*%?\s*\(/.test(trimmed) ||
    /\([월화수목금토일]\)/.test(trimmed);
  if (ko && hasKoDateMarker) {
    const y = ko[1] ? Number(ko[1]) : fallbackYear;
    const m = Number(ko[2]);
    const d = Number(ko[3]);
    if (validMonthDay(m, d)) {
      return { date: formatDate(y, m, d), rest: (ko[4] ?? '').trim() };
    }
  }

  // 2) YYYY.MM.DD / YYYY-MM-DD / YYYY/MM/DD
  const ymd = trimmed.match(
    /^(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})\.?(?:\s*\(?\s*[월화수목금토일]\s*\)?)?(?:\s+(.*))?$/,
  );
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (y >= 2000 && y <= 2100 && validMonthDay(m, d)) {
      return { date: formatDate(y, m, d), rest: (ymd[4] ?? '').trim() };
    }
  }

  // 3) MM.DD (목) 또는 MM/DD (목)
  const md = trimmed.match(
    /^(\d{1,2})\s*[./]\s*(\d{1,2})\.?\s*\(?\s*[월화수목금토일]\s*\)?(?:\s+(.*))?$/,
  );
  if (md) {
    const m = Number(md[1]);
    const d = Number(md[2]);
    if (validMonthDay(m, d)) {
      return { date: formatDate(fallbackYear, m, d), rest: (md[3] ?? '').trim() };
    }
  }

  return null;
}

const PM_MERIDIEM_RE = /^(?:오후|고후|모후|오루|오두|우후|PM)$/i;
const AM_MERIDIEM_RE = /^(?:오전|고전|모전|우전|AM)$/i;
const MERIDIEM_SRC = '(?:오전|오후|고후|모후|오루|오두|우후|고전|모전|우전|AM|PM)';

function to24Hour(hour: number, meridiem?: string): number | null {
  if (!meridiem) {
    return hour >= 0 && hour <= 23 ? hour : null;
  }
  const m = meridiem.trim();
  if (PM_MERIDIEM_RE.test(m)) {
    if (hour < 1 || hour > 12) return hour >= 13 && hour <= 23 ? hour : null;
    return hour === 12 ? 12 : hour + 12;
  }
  if (AM_MERIDIEM_RE.test(m)) {
    if (hour < 1 || hour > 12) return hour === 0 ? 0 : null;
    return hour === 12 ? 0 : hour;
  }
  return null;
}

interface TimeExtractResult {
  startTime?: string;
  rangeMinutes?: number;
  colonMissing?: boolean;
  noisyMeridiem?: boolean;
  /** 시작/종료 시각 토큰을 제거한 나머지 문자열 */
  cleaned: string;
}

function extractStartTime(text: string): TimeExtractResult {
  // 먼저 HH:MM:SS 타이머(지속 시간)는 시작 시각 오인식 방지를 위해 임시 치환
  const withoutTimers = text.replace(/\b\d{1,2}:[0-5]\d:[0-5]\d\b/g, ' ');

  // 1) 정상 시간 범위: (오전/오후/AM/PM)? H:MM ~ (오전/오후/AM/PM)? H:MM
  const rangeRe = new RegExp(
    `(?:(${MERIDIEM_SRC})\\s*)?(\\d{1,2})\\s*[:.]\\s*([0-5]\\d)\\s*[~\\-–—]\\s*(?:(${MERIDIEM_SRC})\\s*)?(\\d{1,2})\\s*[:.]\\s*([0-5]\\d)`,
    'i',
  );
  const rangeMatch = withoutTimers.match(rangeRe);
  if (rangeMatch) {
    const sh = to24Hour(Number(rangeMatch[2]), rangeMatch[1]);
    const sm = Number(rangeMatch[3]);
    const eh = to24Hour(Number(rangeMatch[5]), rangeMatch[4] ?? rangeMatch[1]);
    const em = Number(rangeMatch[6]);
    if (sh !== null && eh !== null) {
      let diff = eh * 60 + em - (sh * 60 + sm);
      if (diff <= 0) diff += 24 * 60;
      return {
        startTime: `${pad2(sh)}:${pad2(sm)}`,
        rangeMinutes: diff > 0 && diff <= 360 ? diff : undefined,
        cleaned: withoutTimers.replace(rangeMatch[0], ' '),
      };
    }
  }

  // 2) 오전/오후/AM/PM + H:MM 또는 H:MM + AM/PM
  const ampmColon = withoutTimers.match(
    new RegExp(`(${MERIDIEM_SRC})\\s*(\\d{1,2})\\s*[:.]\\s*([0-5]\\d)`, 'i'),
  );
  if (ampmColon) {
    const h = to24Hour(Number(ampmColon[2]), ampmColon[1]);
    const m = Number(ampmColon[3]);
    if (h !== null) {
      return {
        startTime: `${pad2(h)}:${pad2(m)}`,
        cleaned: withoutTimers.replace(ampmColon[0], ' '),
      };
    }
  }

  const trailingAmpm = withoutTimers.match(
    new RegExp(`(\\d{1,2})\\s*[:.]\\s*([0-5]\\d)\\s*(${MERIDIEM_SRC})\\b`, 'i'),
  );
  if (trailingAmpm) {
    const h = to24Hour(Number(trailingAmpm[1]), trailingAmpm[3]);
    const m = Number(trailingAmpm[2]);
    if (h !== null) {
      return {
        startTime: `${pad2(h)}:${pad2(m)}`,
        cleaned: withoutTimers.replace(trailingAmpm[0], ' '),
      };
    }
  }

  // 2-2) '오후'가 '2s' / '28' / '2F' / '2%' 로 오인식된 경우 (예: '2s 6:32', '286:32')
  const noisyPm = withoutTimers.match(/(?:^|[\s·|,])2[8sF%]\s*([1-9]|1[0-2])\s*[:.]\s*([0-5]\d)(?!\d)/);
  if (noisyPm) {
    const rawH = Number(noisyPm[1]);
    const h = rawH === 12 ? 12 : rawH + 12;
    return {
      startTime: `${pad2(h)}:${noisyPm[2]}`,
      noisyMeridiem: true,
      cleaned: withoutTimers.replace(noisyPm[0], ' '),
    };
  }

  // 3) 24시간제 HH:MM
  const plainColon = withoutTimers.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);
  if (plainColon) {
    const h = Number(plainColon[1]);
    const m = Number(plainColon[2]);
    return {
      startTime: `${pad2(h)}:${pad2(m)}`,
      cleaned: withoutTimers.replace(plainColon[0], ' '),
    };
  }

  // 4) 콜론 누락 + 오전/오후/AM/PM (예: '오후 730', '오전 1015', '오후 7 30', '오후 6132')
  const ampmSpaced = withoutTimers.match(
    new RegExp(`(${MERIDIEM_SRC})\\s*(\\d{1,2})\\s+([0-5]\\d)(?!\\d)`, 'i'),
  );
  if (ampmSpaced) {
    const h = to24Hour(Number(ampmSpaced[2]), ampmSpaced[1]);
    const m = Number(ampmSpaced[3]);
    if (h !== null) {
      return {
        startTime: `${pad2(h)}:${pad2(m)}`,
        colonMissing: true,
        cleaned: withoutTimers.replace(ampmSpaced[0], ' '),
      };
    }
  }

  const ampmCompact = withoutTimers.match(new RegExp(`(${MERIDIEM_SRC})\\s*(\\d{3,4})(?!\\d)`, 'i'));
  if (ampmCompact) {
    const digits = ampmCompact[2];
    const rawH = Number(digits.length === 3 ? digits.slice(0, 1) : digits.slice(0, 2));
    const m = Number(digits.slice(-2));
    const h = to24Hour(rawH, ampmCompact[1]);
    if (h !== null && m >= 0 && m <= 59) {
      return {
        startTime: `${pad2(h)}:${pad2(m)}`,
        colonMissing: true,
        cleaned: withoutTimers.replace(ampmCompact[0], ' '),
      };
    }
    // '오후 6132'처럼 ':' 가 '1' 로 오인식된 4자리 보정
    if (digits.length === 4 && digits[1] === '1') {
      const hFixed = to24Hour(Number(digits[0]), ampmCompact[1]);
      if (hFixed !== null && m >= 0 && m <= 59) {
        return {
          startTime: `${pad2(hFixed)}:${pad2(m)}`,
          colonMissing: true,
          cleaned: withoutTimers.replace(ampmCompact[0], ' '),
        };
      }
    }
  }

  // 5) 콜론 누락 4자리 시각 (예: '1930 · 45분', '0830 ~ 0930') - 끝부분 잡숫자('2121') 오탐 방지
  const compact24 = withoutTimers.match(
    /(?:^|[\s·|,])([01]\d|2[0-3])([0-5]\d)(?=\s*(?:[~\-·|,/]|시간|분))/,
  );
  if (compact24) {
    const combined = Number(`${compact24[1]}${compact24[2]}`);
    if (combined < 2020 || combined > 2035) {
      return {
        startTime: `${compact24[1]}:${compact24[2]}`,
        colonMissing: true,
        cleaned: withoutTimers.replace(compact24[0], ' '),
      };
    }
  }

  return { cleaned: withoutTimers };
}

interface DurationExtractResult {
  durationMinutes?: number;
  noisy?: boolean;
  reason?: string;
}

function extractDuration(
  fullText: string,
  cleanedAfterTime: string,
  rangeMinutes?: number,
): DurationExtractResult {
  // 1) X시간 Y분
  const hm = fullText.match(/(\d{1,2})\s*시간\s*(\d{1,2})\s*분/);
  if (hm) {
    return { durationMinutes: Number(hm[1]) * 60 + Number(hm[2]) };
  }

  // 2) X시간 (분 없음)
  const hOnly = fullText.match(/(\d{1,2})\s*시간(?!\s*\d)/);
  if (hOnly) {
    return { durationMinutes: Number(hOnly[1]) * 60 };
  }

  // 3) 영어 Xh Ym
  const engHm = fullText.match(/(\d{1,2})\s*h(?:r|rs|our|ours)?\s*(\d{1,2})\s*m(?:in|ins|inutes?)?/i);
  if (engHm) {
    return { durationMinutes: Number(engHm[1]) * 60 + Number(engHm[2]) };
  }

  // 4) N분 / N min
  const minOnly = fullText.match(/(\d{1,3})\s*(?:분|mins?|minutes?)/i);
  if (minOnly) {
    return { durationMinutes: Number(minOnly[1]) };
  }

  // 5) HH:MM:SS 타이머 포맷 (예: 1:02:12 -> 62분)
  const timer = fullText.match(/\b(\d{1,2}):([0-5]\d):([0-5]\d)\b/);
  if (timer) {
    const mins = Number(timer[1]) * 60 + Number(timer[2]) + (Number(timer[3]) >= 30 ? 1 : 0);
    return { durationMinutes: Math.max(1, mins) };
  }

  // 5-2) MM:SS 타이머 포맷 (예: 삼성 헬스 1시간 미만 운동 '58:05', '39:40')
  // 시작 시각(오전/오후 H:MM)이 제거된 cleanedAfterTime 에서 MM:SS 를 찾음
  const mmss = cleanedAfterTime.match(/\b([1-5]?\d):([0-5]\d)\b/);
  if (mmss) {
    const m = Number(mmss[1]);
    const s = Number(mmss[2]);
    if (m >= 1) {
      return { durationMinutes: m + (s >= 30 ? 1 : 0) };
    }
  }

  // 5-3) 콜론이 누락/변형된 타이머 (예: '1:07:40' -> '107:40', '1007-40', '10248 546 kcal')
  const hmmss =
    cleanedAfterTime.match(/\b([1-4])0?([0-5]\d)[:\-]([0-5]\d)\b/) ??
    cleanedAfterTime.match(/\b([1-4])([0-5]\d)([0-5]\d)(?=\s+\d{1,4}(?:,\d{3})?\s*(?:kcal|keal|cal))/i);
  if (hmmss) {
    const mins = Number(hmmss[1]) * 60 + Number(hmmss[2]) + (Number(hmmss[3]) >= 30 ? 1 : 0);
    return {
      durationMinutes: mins,
      noisy: true,
      reason: '타이머 콜론 누락 보정',
    };
  }

  // 6) 단위 누락: X시간 YY
  const hmNoUnit = fullText.match(/(\d{1,2})\s*시간\s*(\d{1,2})(?!\s*(?:분|kcal|칼로리|:))/i);
  if (hmNoUnit) {
    return {
      durationMinutes: Number(hmNoUnit[1]) * 60 + Number(hmNoUnit[2]),
      noisy: true,
      reason: '단위 누락 운동 시간 보정',
    };
  }

  // 7) 시간 범위 차이 (19:30 ~ 20:45)
  if (rangeMinutes !== undefined) {
    return { durationMinutes: rangeMinutes };
  }

  // 8) OCR 노이즈 숫자 ('b 66', '66 b' 등 — 한 자리 'b 4' 아이콘 노이즈 오탐 방지 위해 10 이상)
  const bNoise =
    fullText.match(/(?:^|[\s·|,])b\s*(\d{2,3})(?=$|[\s·|,])/i) ??
    fullText.match(/(?:^|[\s·|,])(\d{2,3})\s*b(?=$|[\s·|,])/i);
  if (bNoise) {
    const n = Number(bNoise[1]);
    if (n >= 10 && n <= 360) {
      return {
        durationMinutes: n,
        noisy: true,
        reason: `OCR 노이즈(${bNoise[0].trim()})에서 시간 추정`,
      };
    }
  }

  // 9) 칼로리/시각 제거 후 남은 단일 숫자 후보 (10~240)
  const withoutCal = cleanedAfterTime.replace(/\d{1,4}(?:,\d{3})?\s*(?:kcal|keal|kal|cal|칼로리|㎉)/gi, ' ');
  const bareNum = withoutCal.match(/(?:^|[\s·|,])(\d{2,3})(?=$|[\s·|,])/);
  if (bareNum) {
    const n = Number(bareNum[1]);
    if (n >= 10 && n <= 240) {
      return {
        durationMinutes: n,
        noisy: true,
        reason: '단위 누락 시간 추정',
      };
    }
  }

  return {};
}

function extractCalories(text: string): number | undefined {
  const m = text.match(/(\d{1,4}(?:,\d{3})?)\s*(?:kcal|keal|kca1|kca|kal|cal|칼로리|㎉)/i);
  if (!m) return undefined;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function classifyLineSport(line: string): 'squash' | 'excluded' | 'none' {
  if (SQUASH_RE.test(line)) return 'squash';
  if (EXCLUDED_SPORT_RE.test(line)) return 'excluded';
  return 'none';
}

function lineHasTimeOrDuration(line: string): { hasTime: boolean; hasDuration: boolean } {
  const t = extractStartTime(line);
  const d = extractDuration(line, t.cleaned, t.rangeMinutes);
  return {
    hasTime: Boolean(t.startTime),
    hasDuration: d.durationMinutes !== undefined,
  };
}

function finalizeCard(
  draft: CardDraft,
  fallbackYear: number,
  index: number,
): OcrParsedItem | null {
  if (draft.sport === 'excluded') return null;

  const rawLine = draft.lines.join(' / ').trim();
  if (!rawLine) return null;

  const timeRes = extractStartTime(rawLine);
  const calories = extractCalories(rawLine);
  const durRes = extractDuration(rawLine, timeRes.cleaned, timeRes.rangeMinutes);
  const hasNoise = NOISE_TOKEN_RE.test(rawLine);

  const hasAnyWorkoutSignal =
    draft.sport === 'squash' ||
    Boolean(timeRes.startTime) ||
    durRes.durationMinutes !== undefined ||
    calories !== undefined;

  if (!hasAnyWorkoutSignal) return null;

  const reasons: string[] = [];
  if (!draft.date) reasons.push('날짜 헤더 없음');
  if (draft.sport !== 'squash') reasons.push('종목명 유실');
  if (timeRes.colonMissing) reasons.push('콜론 누락 시작 시각 보정');
  if (timeRes.noisyMeridiem) reasons.push('오후 오인식 시작 시각 보정');
  if (durRes.durationMinutes === undefined) {
    reasons.push('운동 시간 미확인');
  } else if (durRes.durationMinutes < 5 || durRes.durationMinutes > 360) {
    reasons.push('운동 시간 범위 확인');
  }
  if (durRes.noisy && durRes.reason) reasons.push(durRes.reason);
  if (hasNoise && !durRes.noisy) reasons.push('OCR 노이즈 감지');

  const needsReview = reasons.length > 0;

  return {
    id: `ocr-${index + 1}`,
    date: draft.date ?? `${fallbackYear}-01-01`,
    durationMinutes: durRes.durationMinutes,
    startTime: timeRes.startTime,
    calories,
    matchType: 'PRACTICE',
    sportLabel: draft.sport === 'squash' ? '스쿼시' : '종목 미확인',
    needsReview,
    reviewReasons: reasons,
    rawLine,
    selected: !needsReview,
  };
}

/**
 * 삼성 헬스 OCR 원문을 운동 세션 후보 목록으로 파싱.
 */
export function parseSamsungHealthOcr(rawText: string, fallbackYear: number): OcrParsedItem[] {
  if (!rawText || !rawText.trim()) return [];

  const lines = rawText.replace(/\r\n?/g, '\n').split('\n');
  const results: OcrParsedItem[] = [];

  let currentDate: DateString | null = null;
  let current: CardDraft | null = null;

  const flush = () => {
    if (!current) return;
    const item = finalizeCard(current, fallbackYear, results.length);
    if (item) results.push(item);
    current = null;
  };

  const ensureDraft = (date: DateString | null): CardDraft => {
    if (!current) {
      current = {
        date,
        lines: [],
        sport: 'unknown',
        hasStartTime: false,
        hasDuration: false,
      };
    }
    return current;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (current && (current.hasDuration || current.hasStartTime || current.sport === 'excluded')) {
        flush();
      }
      continue;
    }

    // 1) 날짜 헤더 확인
    const header = parseDateHeader(line, fallbackYear);
    if (header) {
      flush();
      currentDate = header.date;
      if (!header.rest) continue;
      // 헤더 같은 줄에 종목명이 함께 있을 때만 카드로 처리 (삼성 헬스 일일 합계 '2:00:17 1,047 kcal'는 무시)
      const restLine = header.rest;
      const restSport = classifyLineSport(restLine);
      if (restSport === 'none') continue;
      const { hasTime, hasDuration } = lineHasTimeOrDuration(restLine);
      current = {
        date: currentDate,
        lines: [restLine],
        sport: restSport,
        hasStartTime: hasTime,
        hasDuration,
      };
      continue;
    }

    if (UI_CHROME_RE.test(line)) {
      continue;
    }

    const lineSport = classifyLineSport(line);
    const { hasTime, hasDuration } = lineHasTimeOrDuration(line);

    // 2) 비스쿼시 종목 라인
    if (lineSport === 'excluded') {
      const hasMetrics =
        current !== null && (current.hasStartTime || current.hasDuration || current.sport === 'squash');
      if (hasMetrics) {
        flush();
      } else if (current && current.sport === 'unknown') {
        // 직전 노이즈(예: P=) 뒤에 러닝이 왔다면 이 제외 카드에 흡수시켜 버림
        current.sport = 'excluded';
        current.lines.push(line);
        continue;
      }
      current = {
        date: currentDate,
        lines: [line],
        sport: 'excluded',
        hasStartTime: hasTime,
        hasDuration,
      };
      continue;
    }

    // 3) 스쿼시 종목 라인 → 이전 카드가 이미 종료되었거나 다른 카드면 flush 후 새 카드 시작
    if (lineSport === 'squash') {
      if (
        current &&
        (current.sport === 'squash' ||
          current.sport === 'excluded' ||
          current.hasStartTime ||
          current.hasDuration)
      ) {
        flush();
      }
      const d = ensureDraft(currentDate);
      d.sport = 'squash';
      d.lines.push(line);
      d.hasStartTime = d.hasStartTime || hasTime;
      d.hasDuration = d.hasDuration || hasDuration;
      continue;
    }

    // 4) 메트릭/노이즈 라인: 이미 시작시각 또는 운동시간이 채워진 카드에 새 시각/시간이 오면 다음 카드로 분리
    if (current && ((hasTime && current.hasStartTime) || (hasDuration && current.hasDuration))) {
      flush();
    }

    const d = ensureDraft(currentDate);
    d.lines.push(line);
    d.hasStartTime = d.hasStartTime || hasTime;
    d.hasDuration = d.hasDuration || hasDuration;
  }

  flush();
  return results;
}

/**
 * 단위 테스트 및 화면 검증용 삼성 헬스 OCR 샘플 픽스처
 * (12월 24일 스쿼시 2건 + 비스쿼시 종목 제외 + 노이즈/불완전 카드 포함)
 */
export const SAMPLE_SAMSUNG_HEALTH_OCR = `12월 24일 (목)
스쿼시
오전 10:15 · 45분 · 360 kcal
스쿼시
오후 7:30 · 1시간 15분 · 580 kcal

12월 23일 (수)
러닝
오후 6:10 · 32분 · 310 kcal
P=
오후 830 · b 66 · 490 kcal
걷기
오전 8:00 · 25분 · 95 kcal`;
