import type { GameRecord, Opponent, StoreName, Venue, WorkoutSession } from '../types/squash';

/**
 * 추후 클라우드 동기화를 위한 메타데이터 헬퍼 (뼈대).
 * 실제 네트워크/서버 동기화 로직은 이후 단계에서 구현합니다.
 */

export type SyncableRecord = Venue | Opponent | WorkoutSession | GameRecord;

export interface PendingRecordsMap {
  venues: Venue[];
  opponents: Opponent[];
  workouts: WorkoutSession[];
  games: GameRecord[];
}

export interface SyncIdRef {
  store: StoreName;
  id: string;
}

/**
 * 미동기화(syncedAt === null 또는 updatedAt > syncedAt) 레코드 조회 스텁.
 * 현재 단계에서는 빈 목록을 반환합니다.
 */
export async function getPendingRecords(): Promise<PendingRecordsMap> {
  return {
    venues: [],
    opponents: [],
    workouts: [],
    games: [],
  };
}

/**
 * 전달된 레코드 ID들의 syncedAt 시각을 갱신하는 스텁.
 * 현재 단계에서는 아무 작업도 수행하지 않습니다.
 */
export async function markSynced(ids: SyncIdRef[]): Promise<number> {
  void ids;
  return 0;
}
