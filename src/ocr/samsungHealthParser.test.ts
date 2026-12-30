import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseSamsungHealthOcr,
  SAMPLE_SAMSUNG_HEALTH_OCR,
} from './samsungHealthParser.ts';

test('12월 24일 2건 + 12월 23일 비스쿼시 제외 + 노이즈(P=, b 66, 콜론 누락) 검수 후보 추출', () => {
  const items = parseSamsungHealthOcr(SAMPLE_SAMSUNG_HEALTH_OCR, 2026);

  assert.equal(items.length, 3);

  // 12월 24일 첫 번째 스쿼시
  assert.equal(items[0].date, '2026-12-24');
  assert.equal(items[0].sportLabel, '스쿼시');
  assert.equal(items[0].startTime, '10:15');
  assert.equal(items[0].durationMinutes, 45);
  assert.equal(items[0].calories, 360);
  assert.equal(items[0].matchType, 'PRACTICE');
  assert.equal(items[0].needsReview, false);
  assert.equal(items[0].selected, true);

  // 12월 24일 두 번째 스쿼시
  assert.equal(items[1].date, '2026-12-24');
  assert.equal(items[1].sportLabel, '스쿼시');
  assert.equal(items[1].startTime, '19:30');
  assert.equal(items[1].durationMinutes, 75);
  assert.equal(items[1].calories, 580);
  assert.equal(items[1].matchType, 'PRACTICE');
  assert.equal(items[1].needsReview, false);

  // 12월 23일 러닝·걷기는 제외되고, P= + 오후 830 + b 66 은 버리지 않고 검수 후보로 승격
  assert.equal(items[2].date, '2026-12-23');
  assert.equal(items[2].sportLabel, '종목 미확인');
  assert.equal(items[2].startTime, '20:30');
  assert.equal(items[2].durationMinutes, 66);
  assert.equal(items[2].calories, 490);
  assert.equal(items[2].matchType, 'PRACTICE');
  assert.equal(items[2].needsReview, true);
  assert.equal(items[2].selected, false);
});

test('명확한 비스쿼시 종목은 제외하고 영문 Squash 및 타이머 포맷은 정상 추출', () => {
  const raw = `12월 20일 (일)
헬스
오전 9:00 · 50분 · 300 kcal
자전거
오전 11:00 · 40분 · 250 kcal
수영
오후 2:00 · 35분 · 280 kcal
Squash
7:15 PM · 01:05:00 · 510 kcal`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 1);
  assert.equal(items[0].date, '2026-12-20');
  assert.equal(items[0].sportLabel, '스쿼시');
  assert.equal(items[0].startTime, '19:15');
  assert.equal(items[0].durationMinutes, 65);
  assert.equal(items[0].calories, 510);
  assert.equal(items[0].needsReview, false);
});

test('시간 범위 및 콜론 누락 24시간제, 시간 미확인 카드도 검수 후보로 보존', () => {
  const raw = `12월 24일 (목)
스쿼시
1930 · 50분 · 410 kcal
스쿼시
P=`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 2);

  assert.equal(items[0].date, '2026-12-24');
  assert.equal(items[0].startTime, '19:30');
  assert.equal(items[0].durationMinutes, 50);
  assert.equal(items[0].needsReview, true);

  assert.equal(items[1].date, '2026-12-24');
  assert.equal(items[1].sportLabel, '스쿼시');
  assert.equal(items[1].durationMinutes, undefined);
  assert.equal(items[1].needsReview, true);
});

test('비스쿼시 카드 직전의 OCR 노이즈는 제외 카드에 흡수되어 허위 후보를 만들지 않음', () => {
  const raw = `12월 22일 (화)
P=
러닝
오후 6:00 · 30분 · 260 kcal`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 0);
});

test('실제 삼성 헬스 일일 합계 헤더(2:00:17 1,047 kcal)는 무시하고 H:MM:SS 및 MM:SS 스쿼시 카드 추출', () => {
  const raw = `12월 29일 (화) 2:00:17 1,047 kcal
스쿼시 1:02:12 569 kcal 오후 6:38
스쿼시 58:05 305 kcal 오전 11:04
12월 28일 (월) 39:40 419 kcal
스쿼시 39:40 419 kcal 오후 7:10`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 3);

  assert.equal(items[0].date, '2026-12-29');
  assert.equal(items[0].startTime, '18:38');
  assert.equal(items[0].durationMinutes, 62);
  assert.equal(items[0].calories, 569);
  assert.equal(items[0].needsReview, false);

  assert.equal(items[1].date, '2026-12-29');
  assert.equal(items[1].startTime, '11:04');
  assert.equal(items[1].durationMinutes, 58);
  assert.equal(items[1].calories, 305);
  assert.equal(items[1].needsReview, false);

  assert.equal(items[2].date, '2026-12-28');
  assert.equal(items[2].startTime, '19:10');
  assert.equal(items[2].durationMinutes, 40);
  assert.equal(items[2].calories, 419);
  assert.equal(items[2].needsReview, false);
});

test('실제 스샷 OCR 열화 케이스(12월 22% (화), 107:40 콜론 누락)도 날짜·시간 복원', () => {
  const raw = `12월 22% (화) 2:10:28 1,158 kcal
5 기 스쿼시
107:40 612 kcal 28 6:32
5 기 스쿼시
1:02:48 546 kcal 오후 12:11`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 2);

  assert.equal(items[0].date, '2026-12-22');
  assert.equal(items[0].durationMinutes, 68);
  assert.equal(items[0].calories, 612);
  assert.equal(items[0].needsReview, true);

  assert.equal(items[1].date, '2026-12-22');
  assert.equal(items[1].durationMinutes, 63);
  assert.equal(items[1].startTime, '12:11');
  assert.equal(items[1].calories, 546);
  assert.equal(items[1].needsReview, false);
});

test('오후 오인식(286:32, 오후 6132, 고후) 보정 및 말미 잡숫자(2121) 오탐 방지', () => {
  const raw = `12월 22일 (화)
ok 스쿼시
1:07:40 612 kcal 286:32
b 4 스쿼시
1:02:48 546 kcal 2121`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 2);

  assert.equal(items[0].sportLabel, '스쿼시');
  assert.equal(items[0].startTime, '18:32');
  assert.equal(items[0].durationMinutes, 68);
  assert.equal(items[0].needsReview, true);

  assert.equal(items[1].sportLabel, '스쿼시');
  assert.equal(items[1].startTime, undefined);
  assert.equal(items[1].durationMinutes, 63);
  assert.equal(items[1].needsReview, false);
});

test('12% 22% (3) 날짜 열화 및 1007-40 타이머 변형도 2건 스쿼시로 복원', () => {
  const raw = `12% 22% (3) 2:10:28: 1,158 keal
b 4 스쿼시
1007-40 612 kcal 286:32
pb 4 스쿼시
1:02:48 546 kcal F121`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 2);

  assert.equal(items[0].date, '2026-12-22');
  assert.equal(items[0].sportLabel, '스쿼시');
  assert.equal(items[0].durationMinutes, 68);
  assert.equal(items[0].startTime, '18:32');
  assert.equal(items[0].calories, 612);

  assert.equal(items[1].date, '2026-12-22');
  assert.equal(items[1].sportLabel, '스쿼시');
  assert.equal(items[1].durationMinutes, 63);
  assert.equal(items[1].calories, 546);
  assert.equal(items[1].needsReview, false);
});

test('5자리 무콜론 타이머(10248 546 kcal) 및 종목-시간 사이 빈 줄 분리 방지', () => {
  const raw = `12월 22일 (화)
스쿼시

10248 546 kcal · 오후 12:11`;

  const items = parseSamsungHealthOcr(raw, 2026);
  assert.equal(items.length, 1);
  assert.equal(items[0].date, '2026-12-22');
  assert.equal(items[0].sportLabel, '스쿼시');
  assert.equal(items[0].durationMinutes, 63);
  assert.equal(items[0].calories, 546);
  assert.equal(items[0].startTime, '12:11');
  assert.equal(items[0].needsReview, true);
});
