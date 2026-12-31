import assert from 'node:assert/strict';
import test from 'node:test';
import { isSinglesMatchGame, resolveSessionType } from './squash.ts';
import type { WorkoutSession } from './squash.ts';
import { storage } from '../db/storage.ts';

test('resolveSessionType: 명시적 sessionType 우선, 미지정 구버전 데이터는 게임 유무로 호환 판별', () => {
  assert.equal(resolveSessionType({ sessionType: 'G_COURT' }, false), 'G_COURT');
  assert.equal(resolveSessionType({ sessionType: 'G_COURT' }, true), 'G_COURT');
  assert.equal(resolveSessionType({ sessionType: 'SOLO_PRACTICE' }, false), 'SOLO_PRACTICE');
  assert.equal(resolveSessionType({ sessionType: 'SINGLES_MATCH' }, false), 'SINGLES_MATCH');
  assert.equal(resolveSessionType({ sessionType: undefined }, false), 'SOLO_PRACTICE');
  assert.equal(resolveSessionType({ sessionType: undefined }, true), 'SINGLES_MATCH');
});

test('isSinglesMatchGame: SINGLES_MATCH 및 단독 1:1 게임만 승률/전적 집계에 포함하고 G_COURT·SOLO_PRACTICE는 제외', () => {
  const workoutsById = new Map<string, Pick<WorkoutSession, 'sessionType'>>([
    ['w-solo', { sessionType: 'SOLO_PRACTICE' }],
    ['w-gcourt', { sessionType: 'G_COURT' }],
    ['w-singles', { sessionType: 'SINGLES_MATCH' }],
    ['w-legacy', { sessionType: undefined }],
  ]);

  assert.equal(isSinglesMatchGame({ workoutId: undefined }, workoutsById), true);
  assert.equal(isSinglesMatchGame({ workoutId: 'w-orphan' }, workoutsById), true);
  assert.equal(isSinglesMatchGame({ workoutId: 'w-singles' }, workoutsById), true);
  assert.equal(isSinglesMatchGame({ workoutId: 'w-legacy' }, workoutsById), true);
  assert.equal(isSinglesMatchGame({ workoutId: 'w-gcourt' }, workoutsById), false);
  assert.equal(isSinglesMatchGame({ workoutId: 'w-solo' }, workoutsById), false);
});

test('parseExportJson: sessionType 3분류가 포함된 백업 JSON 정상 파싱 및 잘못된 값 필터링', () => {
  const now = '2026-12-31T03:00:00.000Z';
  const payload = JSON.stringify({
    app: 'squash-log-2027',
    version: 1,
    exportedAt: now,
    venues: [],
    opponents: [],
    workouts: [
      {
        id: 'w1',
        date: '2026-12-31',
        durationMinutes: 52,
        sessionType: 'G_COURT',
        createdAt: now,
        updatedAt: now,
        syncedAt: null,
      },
      {
        id: 'w2',
        date: '2026-12-31',
        durationMinutes: 40,
        sessionType: 'SOLO_PRACTICE',
        createdAt: now,
        updatedAt: now,
        syncedAt: null,
      },
      {
        id: 'w3',
        date: '2026-12-31',
        durationMinutes: 60,
        sessionType: 'INVALID_TYPE',
        createdAt: now,
        updatedAt: now,
        syncedAt: null,
      },
    ],
    games: [],
  });

  const parsed = storage.parseExportJson(payload);
  assert.equal(parsed.workouts.length, 2);
  assert.equal(parsed.workouts[0].sessionType, 'G_COURT');
  assert.equal(parsed.workouts[1].sessionType, 'SOLO_PRACTICE');
});
