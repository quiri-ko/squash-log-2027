import { parseSamsungHealthOcr } from './samsungHealthParser';

export interface LayoutOcrResult {
  rawText: string;
  usedLayoutEngine: boolean;
  cardCount: number;
}

export interface ProgressCallback {
  (pct: number, stage: string): void;
}

interface Band {
  y1: number;
  y2: number;
  height: number;
}

interface CardCandidate {
  y1: number;
  y2: number;
  topBand: Band;
  botBand: Band;
  headerBand: Band | null;
  textLeftX: number;
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface PreparedCrop {
  blob: Blob;
}

const EXCLUDED_SPORT_FAST_RE =
  /(?:러닝|런닝|달리기|조깅|트레드밀|걷기|산책|트레킹|등산|하이킹|자전거|실내\s*자전거|사이클|라이딩|스피닝|수영|헬스|웨이트|근력|크로스핏|필라테스|요가|스트레칭|테니스|배드민턴|탁구|축구|풋살|농구|배구|야구|골프|복싱|줄넘기|계단\s*오르기|로잉|일립티컬|에어로빅|클라이밍|볼더링|\b(?:running|run|walking|walk|hiking|cycling|bicycle|bike|swimming|swim|weights?|fitness|yoga|pilates|tennis|badminton|soccer|football|basketball|golf)\b)/i;

function percentileSorted(arr: number[], p: number): number {
  if (arr.length === 0) return 255;
  const idx = Math.min(arr.length - 1, Math.max(0, Math.floor((arr.length - 1) * p)));
  return arr[idx];
}

function detectDarkMode(data: Uint8ClampedArray, w: number, h: number): boolean {
  const samples: number[] = [];
  const stepX = Math.max(4, Math.floor(w / 24));
  const stepY = Math.max(4, Math.floor(h / 32));
  for (let y = 0; y < h; y += stepY) {
    for (let x = 0; x < w; x += stepX) {
      const i = (y * w + x) * 4;
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      samples.push(luma);
    }
  }
  samples.sort((a, b) => a - b);
  return percentileSorted(samples, 0.5) < 110;
}

function pixelValue(data: Uint8ClampedArray, idx: number, invert: boolean): number {
  const r = data[idx];
  const g = data[idx + 1];
  const b = data[idx + 2];
  return invert ? 255 - Math.max(r, g, b) : Math.min(r, g, b);
}

function estimateRowBg(
  data: Uint8ClampedArray,
  w: number,
  y: number,
  invert: boolean,
): number {
  const rowVals: number[] = [];
  const step = Math.max(2, Math.floor(w / 48));
  for (let x = 0; x < w; x += step) {
    rowVals.push(pixelValue(data, (y * w + x) * 4, invert));
  }
  rowVals.sort((a, b) => a - b);
  return percentileSorted(rowVals, 0.82);
}

function extractBandsFromDensity(
  rowCounts: number[],
  minRowPixels: number,
  minHeight: number,
  maxBridgeGap = 1,
): Band[] {
  const raw: Band[] = [];
  let inBand = false;
  let start = 0;
  let gap = 0;

  for (let y = 0; y < rowCounts.length; y++) {
    const active = rowCounts[y] >= minRowPixels;
    if (active) {
      if (!inBand) {
        inBand = true;
        start = y;
      }
      gap = 0;
    } else if (inBand) {
      gap++;
      if (gap > maxBridgeGap) {
        const end = y - gap;
        if (end - start + 1 >= minHeight) {
          raw.push({ y1: start, y2: end, height: end - start + 1 });
        }
        inBand = false;
      }
    }
  }
  if (inBand) {
    const end = rowCounts.length - 1 - gap;
    if (end - start + 1 >= minHeight) {
      raw.push({ y1: start, y2: end, height: end - start + 1 });
    }
  }
  return raw;
}

function findTextLeftX(
  data: Uint8ClampedArray,
  w: number,
  y1: number,
  y2: number,
  invert: boolean,
  rowBg: number[],
): number {
  const xMin = Math.max(0, Math.floor(w * 0.03));
  const xMax = Math.min(w - 1, Math.floor(w * 0.28));
  const colInk = new Array<number>(xMax + 1).fill(0);

  for (let y = y1; y <= y2; y++) {
    const thr = Math.min(220, rowBg[y] - 22);
    for (let x = xMin; x <= xMax; x++) {
      if (pixelValue(data, (y * w + x) * 4, invert) < thr) {
        colInk[x]++;
      }
    }
  }

  // 아이콘(3~16%)과 본문 텍스트(14~25%) 사이의 빈 여백 찾기
  const gapSearchStart = Math.floor(w * 0.09);
  const gapSearchEnd = Math.floor(w * 0.26);
  let sawIconInk = false;
  let bestGapLen = 0;
  let bestGapEnd = -1;
  let curGapStart = -1;

  for (let x = xMin; x <= gapSearchEnd; x++) {
    if (colInk[x] >= 2) {
      if (curGapStart !== -1 && x >= gapSearchStart) {
        const len = x - curGapStart;
        if (len >= bestGapLen) {
          bestGapLen = len;
          bestGapEnd = x;
        }
      }
      curGapStart = -1;
      if (x < Math.floor(w * 0.19)) sawIconInk = true;
    } else if (sawIconInk && x >= gapSearchStart) {
      if (curGapStart === -1) curGapStart = x;
    }
  }

  if (bestGapLen >= Math.max(2, Math.floor(w * 0.008)) && bestGapEnd > 0) {
    return Math.max(0, bestGapEnd - 2);
  }
  return Math.floor(w * 0.155);
}

function findScrollbarCutX(
  data: Uint8ClampedArray,
  w: number,
  y0: number,
  y1: number,
  invert: boolean,
  rowBg: number[],
): number {
  const ch = Math.max(1, y1 - y0);
  const startX = Math.floor(w * 0.88);
  for (let x = startX; x < w; x++) {
    let spanInk = 0;
    for (let y = y0; y < y1; y++) {
      const thr = Math.min(225, rowBg[y] - 15);
      if (pixelValue(data, (y * w + x) * 4, invert) < thr) {
        spanInk++;
      }
    }
    // 세로 스크롤바/우측 테두리는 카드 높이의 50% 이상 연속으로 세로 픽셀이 존재
    if (spanInk >= Math.max(16, Math.floor(ch * 0.5))) {
      return Math.max(startX, x - 3);
    }
  }
  return w - 1;
}

function tightenRect(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  rect: Rect,
  invert: boolean,
  rowBg: number[],
): Rect | null {
  const rx0 = Math.max(0, rect.x0);
  const ry0 = Math.max(0, rect.y0);
  const rx1 = Math.min(w, rect.x1);
  const ry1 = Math.min(h, rect.y1);
  if (rx1 <= rx0 || ry1 <= ry0) return null;

  let minX = rx1;
  let maxX = -1;
  let minY = ry1;
  let maxY = -1;

  for (let y = ry0; y < ry1; y++) {
    const thr = Math.min(222, rowBg[y] - 20);
    for (let x = rx0; x < rx1; x++) {
      if (pixelValue(data, (y * w + x) * 4, invert) < thr) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return {
    x0: Math.max(0, minX - 2),
    y0: Math.max(0, minY - 2),
    x1: Math.min(w, maxX + 3),
    y1: Math.min(h, maxY + 3),
  };
}

function splitAtWideGap(
  data: Uint8ClampedArray,
  w: number,
  rect: Rect,
  invert: boolean,
  rowBg: number[],
): { left: Rect; right: Rect } | null {
  const cw = rect.x1 - rect.x0;
  const ch = rect.y1 - rect.y0;
  if (cw < 20 || ch < 6) return null;

  const colInk = new Array<number>(cw).fill(0);
  for (let y = rect.y0; y < rect.y1; y++) {
    const thr = Math.min(222, rowBg[y] - 18);
    for (let x = rect.x0; x < rect.x1; x++) {
      if (pixelValue(data, (y * w + x) * 4, invert) < thr) {
        colInk[x - rect.x0]++;
      }
    }
  }

  const maxSearch = Math.floor(cw * 0.72);
  let bestLen = 0;
  let bestStart = -1;
  let bestEnd = -1;
  let i = Math.floor(cw * 0.12);
  while (i < maxSearch) {
    if (colInk[i] === 0) {
      let j = i;
      while (j < maxSearch && colInk[j] === 0) j++;
      const len = j - i;
      if (len > bestLen) {
        bestLen = len;
        bestStart = i;
        bestEnd = j;
      }
      i = j;
    } else {
      i++;
    }
  }

  const minGap = Math.max(2, Math.round(ch * 0.2));
  if (bestLen < minGap || bestStart < 0) return null;

  const mid = rect.x0 + Math.floor((bestStart + bestEnd) / 2);
  if (mid - rect.x0 < 6 || rect.x1 - mid < 8) return null;

  return {
    left: { x0: rect.x0, y0: rect.y0, x1: mid, y1: rect.y1 },
    right: { x0: mid, y0: rect.y0, x1: rect.x1, y1: rect.y1 },
  };
}

function isolateLeftHeaderRect(
  data: Uint8ClampedArray,
  w: number,
  rect: Rect,
  invert: boolean,
  rowBg: number[],
): Rect {
  const cw = rect.x1 - rect.x0;
  const colInk = new Array<number>(cw).fill(0);
  for (let y = rect.y0; y < rect.y1; y++) {
    const thr = Math.min(222, rowBg[y] - 18);
    for (let x = rect.x0; x < rect.x1; x++) {
      if (pixelValue(data, (y * w + x) * 4, invert) < thr) {
        colInk[x - rect.x0]++;
      }
    }
  }

  const bigGap = Math.max(12, Math.floor(w * 0.08));
  let zeroRun = 0;
  let sawText = false;
  for (let i = 0; i < cw; i++) {
    if (colInk[i] > 0) {
      sawText = true;
      zeroRun = 0;
    } else if (sawText) {
      zeroRun++;
      if (zeroRun >= bigGap) {
        return {
          x0: rect.x0,
          y0: rect.y0,
          x1: Math.max(rect.x0 + 10, rect.x0 + i - zeroRun + 3),
          y1: rect.y1,
        };
      }
    }
  }
  return rect;
}

function detectSamsungHealthLayout(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  invert: boolean,
): { cards: CardCandidate[]; rowBg: number[] } {
  const rowBg = new Array<number>(h);
  const bodyInk = new Array<number>(h).fill(0);

  const bx0 = Math.floor(w * 0.2);
  const bx1 = Math.floor(w * 0.64);
  const bodySpan = Math.max(1, bx1 - bx0);

  for (let y = 0; y < h; y++) {
    const bg = estimateRowBg(data, w, y, invert);
    rowBg[y] = bg;
    const thr = Math.min(218, bg - 22);
    let cnt = 0;
    for (let x = bx0; x < bx1; x++) {
      if (pixelValue(data, (y * w + x) * 4, invert) < thr) {
        cnt++;
      }
    }
    // 가로 구분선/상단 솔리드 바는 제외
    bodyInk[y] = cnt > bodySpan * 0.86 ? 0 : cnt;
  }

  const minBandH = Math.max(4, Math.round(h * 0.008));
  const minBandPx = Math.max(2, Math.floor(w * 0.005));
  const bands = extractBandsFromDensity(bodyInk, minBandPx, minBandH, 1);
  if (bands.length < 2) return { cards: [], rowBg };

  const reasonableHeights = bands
    .map((b) => b.height)
    .filter((bh) => bh >= Math.max(6, h * 0.01) && bh <= Math.max(28, h * 0.09))
    .sort((a, b) => a - b);
  const medianLineH =
    reasonableHeights.length > 0
      ? percentileSorted(reasonableHeights, 0.5)
      : Math.max(10, Math.round(h * 0.035));

  const maxIntraGap = Math.max(6, Math.round(medianLineH * 1.45));
  const maxLineH = Math.max(16, Math.round(medianLineH * 2.4));

  // 인접한 텍스트 줄들을 그룹으로 묶기 (카드 = 2~3줄, 헤더/단일줄 = 1줄)
  const groups: Band[][] = [];
  for (const b of bands) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup) {
      const prev = lastGroup[lastGroup.length - 1];
      const gap = b.y1 - prev.y2;
      if (gap <= maxIntraGap && b.height <= maxLineH && prev.height <= maxLineH) {
        lastGroup.push(b);
        continue;
      }
    }
    groups.push([b]);
  }

  const cards: CardCandidate[] = [];
  let prevCardBottom = h > w * 1.5 ? Math.floor(h * 0.04) : 0;

  for (const grp of groups) {
    if (grp.length < 2 || grp.length > 3) continue;
    const topBand = grp[0];
    const botBand = grp[1];
    const cardEndBand = grp[grp.length - 1];

    // 카드 직전 여백 구간에서 좌측 날짜 헤더('12월 22일 (화)', '어제' 등) 탐색
    let headerBand: Band | null = null;
    const searchY0 = prevCardBottom;
    const searchY1 = Math.max(searchY0, topBand.y1 - 4);
    if (searchY1 - searchY0 >= minBandH) {
      const hx0 = Math.floor(w * 0.02);
      const hx1 = Math.floor(w * 0.56);
      const hCounts = new Array<number>(searchY1 - searchY0).fill(0);
      for (let y = searchY0; y < searchY1; y++) {
        const thr = Math.min(218, rowBg[y] - 20);
        let cnt = 0;
        for (let x = hx0; x < hx1; x++) {
          if (pixelValue(data, (y * w + x) * 4, invert) < thr) cnt++;
        }
        hCounts[y - searchY0] = cnt > (hx1 - hx0) * 0.85 ? 0 : cnt;
      }
      const headerCandidates = extractBandsFromDensity(hCounts, minBandPx, minBandH, 1)
        .map((hb) => ({
          y1: hb.y1 + searchY0,
          y2: hb.y2 + searchY0,
          height: hb.height,
        }))
        .filter((hb) => hb.height <= maxLineH);
      if (headerCandidates.length > 0) {
        headerBand = headerCandidates[headerCandidates.length - 1];
      }
    }

    const textLeftX = findTextLeftX(data, w, topBand.y1, cardEndBand.y2, invert, rowBg);
    cards.push({
      y1: topBand.y1,
      y2: cardEndBand.y2,
      topBand,
      botBand,
      headerBand,
      textLeftX,
    });
    prevCardBottom = cardEndBand.y2 + 4;
  }

  return { cards, rowBg };
}

async function renderNormalizedCrop(
  srcCanvas: HTMLCanvasElement,
  rect: Rect,
  invert: boolean,
  targetHeight = 56,
  cleanCutoff = 255,
  xStretch = 1,
): Promise<PreparedCrop | null> {
  const cw = rect.x1 - rect.x0;
  const ch = rect.y1 - rect.y0;
  if (cw <= 2 || ch <= 2) return null;

  const scale = Math.min(5, Math.max(1.5, Math.round(targetHeight / Math.max(8, ch))));
  const uw = Math.max(4, Math.round(cw * scale * xStretch));
  const uh = Math.round(ch * scale);
  const pad = 32;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = uw + pad * 2;
  outCanvas.height = uh + pad * 2;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = uw;
  tmpCanvas.height = uh;
  const tctx = tmpCanvas.getContext('2d');
  if (!tctx) return null;

  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(srcCanvas, rect.x0, rect.y0, cw, ch, 0, 0, uw, uh);

  const img = tctx.getImageData(0, 0, uw, uh);
  const d = img.data;
  let vmin = 255;
  let vmax = 0;

  for (let i = 0; i < d.length; i += 4) {
    const v = pixelValue(d, i, invert);
    if (v < vmin) vmin = v;
    if (v > vmax) vmax = v;
  }
  const span = Math.max(12, vmax - vmin);
  for (let i = 0; i < d.length; i += 4) {
    const v = pixelValue(d, i, invert);
    const norm = Math.max(0, Math.min(255, Math.round(((v - vmin) / span) * 255)));
    const clean = norm >= cleanCutoff ? 255 : Math.round((norm / cleanCutoff) * 220);
    d[i] = clean;
    d[i + 1] = clean;
    d[i + 2] = clean;
    d[i + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  ctx.drawImage(tmpCanvas, pad, pad);

  const blob = await new Promise<Blob | null>((resolve) =>
    outCanvas.toBlob((b) => resolve(b), 'image/png'),
  );
  return blob ? { blob } : null;
}

async function renderFallbackFullImage(
  srcCanvas: HTMLCanvasElement,
  invert: boolean,
): Promise<Blob | null> {
  const scale = srcCanvas.width < 1200 ? Math.min(2, 2200 / srcCanvas.width) : 1;
  const w = Math.max(1, Math.round(srcCanvas.width * scale));
  const h = Math.max(1, Math.round(srcCanvas.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = pixelValue(d, i, invert);
    const out = v >= 232 ? 255 : Math.max(0, Math.round(Math.pow(v / 232, 2.4) * 180));
    d[i] = out;
    d[i + 1] = out;
    d[i + 2] = out;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

function normalizeMeridiemText(raw: string): string {
  const cleaned = raw.replace(/\s+/g, '');
  if (/(?:오전|고전|모전|우전|AM)/i.test(cleaned)) return '오전';
  if (/(?:오후|고후|모후|오루|오두|우후|PM)/i.test(cleaned)) return '오후';
  return raw.trim();
}

export async function recognizeSamsungHealthImage(
  file: File,
  fallbackYear: number,
  onProgress: ProgressCallback,
  isCancelled: () => boolean,
): Promise<LayoutOcrResult> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    throw new Error('브라우저 이미지 디코딩을 지원하지 않는 환경입니다.');
  }

  onProgress(8, '이미지 분석 중...');
  const bitmap = await createImageBitmap(file);
  const srcCanvas = document.createElement('canvas');
  let invert = false;
  let cards: CardCandidate[] = [];
  let rowBg: number[] = [];

  try {
    const maxW = 1440;
    const maxH = 3200;
    const downScale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
    const w = Math.max(1, Math.round(bitmap.width * downScale));
    const h = Math.max(1, Math.round(bitmap.height * downScale));
    srcCanvas.width = w;
    srcCanvas.height = h;
    const ctx = srcCanvas.getContext('2d');
    if (!ctx) throw new Error('캔버스를 초기화할 수 없습니다.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    invert = detectDarkMode(imgData.data, w, h);
    const detected = detectSamsungHealthLayout(imgData.data, w, h, invert);
    cards = detected.cards;
    rowBg = detected.rowBg;
  } finally {
    bitmap.close();
  }

  if (isCancelled()) return { rawText: '', usedLayoutEngine: false, cardCount: 0 };

  const tessMod = await import('tesseract.js');
  const createWorkerFn =
    tessMod.createWorker ??
    (tessMod as unknown as { default?: { createWorker?: typeof tessMod.createWorker } }).default
      ?.createWorker;
  if (typeof createWorkerFn !== 'function') {
    throw new Error('OCR 엔진을 불러오지 못했습니다.');
  }

  const base = new URL(`${import.meta.env.BASE_URL}tesseract`, window.location.origin)
    .toString()
    .replace(/\/$/, '');
  const w = srcCanvas.width;
  const h = srcCanvas.height;

  // 레이아웃 감지가 실패한 비정형 이미지면 전체 이미지 kor+eng PSM 3 폴백
  if (cards.length === 0) {
    onProgress(15, '전체 화면 인식 준비 중...');
    const fallbackBlob = await renderFallbackFullImage(srcCanvas, invert);
    let workerErr: Error | null = null;
    const worker = await createWorkerFn('kor+eng', 1, {
      workerPath: `${base}/worker.min.js`,
      workerBlobURL: false,
      corePath: base,
      langPath: `${base}/lang`,
      logger: (m: { status?: string; progress?: number }) => {
        if (isCancelled()) return;
        const p = Math.max(0, Math.min(1, m.progress ?? 0));
        if ((m.status ?? '').includes('recognizing text')) {
          onProgress(Math.round(55 + p * 43), '전체 이미지 인식 중...');
        } else {
          onProgress(Math.round(18 + p * 35), '언어 데이터 로딩 중...');
        }
      },
      errorHandler: (err: unknown) => {
        workerErr = err instanceof Error ? err : new Error(String(err));
      },
    });
    try {
      if (workerErr) throw workerErr;
      await worker.setParameters({
        user_defined_dpi: '300',
        preserve_interword_spaces: '1',
      });
      const res = await worker.recognize(fallbackBlob ?? file);
      return {
        rawText: res.data.text ?? '',
        usedLayoutEngine: false,
        cardCount: 0,
      };
    } finally {
      await worker.terminate().catch(() => {});
    }
  }

  // 삼성 헬스 고정 카드 포맷 기반 영역별 정밀 OCR (1단계: kor 전용 → 2단계: eng 전용)
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) throw new Error('캔버스 컨텍스트 오류');
  const fullData = srcCtx.getImageData(0, 0, w, h).data;

  interface CardCrops {
    headerBlob: Blob | null;
    sportBlob: Blob | null;
    durBlob: Blob | null;
    timeMeridiemBlob: Blob | null;
    timeDigitsBlob: Blob | null;
    timeDigitsRect: Rect | null;
    timeSingleBlob: Blob | null;
  }

  const cardCrops: CardCrops[] = [];
  for (const card of cards) {
    let headerBlob: Blob | null = null;
    if (card.headerBand) {
      const hRectRaw: Rect = {
        x0: Math.floor(w * 0.02),
        y0: card.headerBand.y1 - 3,
        x1: Math.floor(w * 0.62),
        y1: card.headerBand.y2 + 3,
      };
      const hIsolated = isolateLeftHeaderRect(fullData, w, hRectRaw, invert, rowBg);
      const hTight = tightenRect(fullData, w, h, hIsolated, invert, rowBg);
      if (hTight) {
        headerBlob = (await renderNormalizedCrop(srcCanvas, hTight, invert))?.blob ?? null;
      }
    }

    const sportTight = tightenRect(
      fullData,
      w,
      h,
      {
        x0: card.textLeftX,
        y0: card.topBand.y1 - 3,
        x1: Math.floor(w * 0.66),
        y1: card.topBand.y2 + 3,
      },
      invert,
      rowBg,
    );
    const sportBlob = sportTight
      ? (await renderNormalizedCrop(srcCanvas, sportTight, invert))?.blob ?? null
      : null;

    const durTight = tightenRect(
      fullData,
      w,
      h,
      {
        x0: card.textLeftX,
        y0: card.botBand.y1 - 3,
        x1: Math.floor(w * 0.68),
        y1: card.botBand.y2 + 3,
      },
      invert,
      rowBg,
    );
    const durBlob = durTight
      ? (await renderNormalizedCrop(srcCanvas, durTight, invert))?.blob ?? null
      : null;

    let timeMeridiemBlob: Blob | null = null;
    let timeDigitsBlob: Blob | null = null;
    let timeDigitsRect: Rect | null = null;
    let timeSingleBlob: Blob | null = null;

    const timeMaxX = findScrollbarCutX(
      fullData,
      w,
      Math.max(0, card.topBand.y1 - 3),
      Math.min(h, card.y2 + 3),
      invert,
      rowBg,
    );
    const timeTight = tightenRect(
      fullData,
      w,
      h,
      {
        x0: Math.floor(w * 0.65),
        y0: card.topBand.y1 - 3,
        x1: timeMaxX,
        y1: card.y2 + 3,
      },
      invert,
      rowBg,
    );
    if (timeTight) {
      const split = splitAtWideGap(fullData, w, timeTight, invert, rowBg);
      if (split) {
        timeMeridiemBlob = (await renderNormalizedCrop(srcCanvas, split.left, invert, 56))?.blob ?? null;
        timeDigitsRect = split.right;
        timeDigitsBlob = (await renderNormalizedCrop(srcCanvas, split.right, invert, 76))?.blob ?? null;
      } else {
        timeSingleBlob = (await renderNormalizedCrop(srcCanvas, timeTight, invert, 64))?.blob ?? null;
      }
    }

    cardCrops.push({
      headerBlob,
      sportBlob,
      durBlob,
      timeMeridiemBlob,
      timeDigitsBlob,
      timeDigitsRect,
      timeSingleBlob,
    });
  }

  if (isCancelled()) return { rawText: '', usedLayoutEngine: true, cardCount: cards.length };

  // 1단계: 한국어 전용 워커 (날짜 헤더, 종목명, 오전/오후)
  onProgress(16, '한국어 엔진 로딩 중...');
  let korErr: Error | null = null;
  const korWorker = await createWorkerFn('kor', 1, {
    workerPath: `${base}/worker.min.js`,
    workerBlobURL: false,
    corePath: base,
    langPath: `${base}/lang`,
    logger: (m: { status?: string; progress?: number }) => {
      if (isCancelled()) return;
      const p = Math.max(0, Math.min(1, m.progress ?? 0));
      if ((m.status ?? '').includes('loading language')) {
        onProgress(Math.round(16 + p * 18), '한국어 모델 로딩 중...');
      }
    },
    errorHandler: (err: unknown) => {
      korErr = err instanceof Error ? err : new Error(String(err));
    },
  });

  const headersText: string[] = new Array(cards.length).fill('');
  const sportsText: string[] = new Array(cards.length).fill('');
  const meridiemText: string[] = new Array(cards.length).fill('');

  try {
    if (korErr) throw korErr;
    await korWorker.setParameters({
      tessedit_pageseg_mode: '7' as never,
      user_defined_dpi: '300',
      preserve_interword_spaces: '1',
    });

    const totalKorJobs = Math.max(1, cards.length * 3);
    let doneKor = 0;

    for (let i = 0; i < cardCrops.length; i++) {
      if (isCancelled()) return { rawText: '', usedLayoutEngine: true, cardCount: cards.length };
      const c = cardCrops[i];
      if (c.headerBlob) {
        const r = await korWorker.recognize(c.headerBlob);
        headersText[i] = (r.data.text ?? '').trim();
      }
      doneKor++;
      onProgress(Math.round(35 + (doneKor / totalKorJobs) * 20), '날짜/종목 인식 중...');

      if (c.sportBlob) {
        const r = await korWorker.recognize(c.sportBlob);
        sportsText[i] = (r.data.text ?? '').trim();
      }
      doneKor++;

      // 명확한 비스쿼시 종목이면 시작시각/시간 OCR 생략 가능
      const isExcluded = EXCLUDED_SPORT_FAST_RE.test(sportsText[i]);
      if (!isExcluded) {
        if (c.timeMeridiemBlob) {
          const r = await korWorker.recognize(c.timeMeridiemBlob);
          meridiemText[i] = normalizeMeridiemText(r.data.text ?? '');
        } else if (c.timeSingleBlob) {
          const r = await korWorker.recognize(c.timeSingleBlob);
          const normM = normalizeMeridiemText(r.data.text ?? '');
          if (normM === '오전' || normM === '오후') {
            meridiemText[i] = normM;
          }
        }
      }
      doneKor++;
      onProgress(Math.round(35 + (doneKor / totalKorJobs) * 20), '날짜/종목 인식 중...');
    }
  } finally {
    await korWorker.terminate().catch(() => {});
  }

  if (isCancelled()) return { rawText: '', usedLayoutEngine: true, cardCount: cards.length };

  // 2단계: 영어/숫자 전용 워커 (운동시간·칼로리, 시작시각 숫자)
  onProgress(58, '시간/칼로리 엔진 로딩 중...');
  let engErr: Error | null = null;
  const engWorker = await createWorkerFn('eng', 1, {
    workerPath: `${base}/worker.min.js`,
    workerBlobURL: false,
    corePath: base,
    langPath: `${base}/lang`,
    logger: (m: { status?: string; progress?: number }) => {
      if (isCancelled()) return;
      const p = Math.max(0, Math.min(1, m.progress ?? 0));
      if ((m.status ?? '').includes('loading language')) {
        onProgress(Math.round(58 + p * 16), '숫자 모델 로딩 중...');
      }
    },
    errorHandler: (err: unknown) => {
      engErr = err instanceof Error ? err : new Error(String(err));
    },
  });

  const durText: string[] = new Array(cards.length).fill('');
  const digitsText: string[] = new Array(cards.length).fill('');

  try {
    if (engErr) throw engErr;
    await engWorker.setParameters({
      tessedit_pageseg_mode: '7' as never,
      user_defined_dpi: '300',
    });

    const activeIndices = cardCrops
      .map((_, idx) => idx)
      .filter((idx) => !EXCLUDED_SPORT_FAST_RE.test(sportsText[idx]));
    const totalEngJobs = Math.max(1, activeIndices.length * 2);
    let doneEng = 0;

    for (const i of activeIndices) {
      if (isCancelled()) return { rawText: '', usedLayoutEngine: true, cardCount: cards.length };
      const c = cardCrops[i];
      if (c.durBlob) {
        const r = await engWorker.recognize(c.durBlob);
        durText[i] = (r.data.text ?? '').trim();
      }
      if (c.timeSingleBlob && !c.timeDigitsBlob) {
        const r = await engWorker.recognize(c.timeSingleBlob);
        const m = (r.data.text ?? '').match(/([01]?\d|2[0-3])\s*:\s*([0-5]\d)/);
        if (m) digitsText[i] = `${m[1]}:${m[2]}`;
      }
      doneEng++;
      onProgress(Math.round(75 + (doneEng / totalEngJobs) * 22), '운동 시간/칼로리 인식 중...');
    }

    await engWorker.setParameters({
      tessedit_pageseg_mode: '7' as never,
      user_defined_dpi: '300',
      tessedit_char_whitelist: '0123456789:',
    });

    for (const i of activeIndices) {
      if (isCancelled()) return { rawText: '', usedLayoutEngine: true, cardCount: cards.length };
      const c = cardCrops[i];
      if (c.timeDigitsBlob) {
        const r = await engWorker.recognize(c.timeDigitsBlob);
        let text = (r.data.text ?? '').trim();
        if (!/^\d{1,2}:[0-5]\d$/.test(text) && c.timeDigitsRect) {
          const retry = await renderNormalizedCrop(srcCanvas, c.timeDigitsRect, invert, 76, 190, 1.25);
          if (retry) {
            const rr = await engWorker.recognize(retry.blob);
            const rText = (rr.data.text ?? '').trim();
            if (/^\d{1,2}:[0-5]\d$/.test(rText) || rText.length > text.length) {
              text = rText;
            }
          }
        }
        digitsText[i] = text;
      }
      doneEng++;
      onProgress(Math.round(75 + (doneEng / totalEngJobs) * 22), '시작 시각 인식 중...');
    }
  } finally {
    await engWorker.terminate().catch(() => {});
  }

  // 구조화된 원문 조합
  const lines: string[] = [];
  for (let i = 0; i < cards.length; i++) {
    if (headersText[i]) {
      lines.push(headersText[i]);
    }
    const sport = sportsText[i] || '종목 미확인';
    if (EXCLUDED_SPORT_FAST_RE.test(sport)) {
      lines.push(sport);
      continue;
    }
    const timeCombined = [meridiemText[i], digitsText[i]].filter(Boolean).join(' ').trim();
    const parts = [sport, durText[i], timeCombined].filter(Boolean);
    lines.push(parts.join(' · '));
  }

  const structuredText = lines.join('\n');
  // 만일 구조화 결과가 날짜도 스쿼시도 0건이면 안전하게 폴백 확인
  const check = parseSamsungHealthOcr(structuredText, fallbackYear);
  if (check.length === 0 && cards.length > 0) {
    return { rawText: structuredText, usedLayoutEngine: true, cardCount: cards.length };
  }

  return { rawText: structuredText, usedLayoutEngine: true, cardCount: cards.length };
}
