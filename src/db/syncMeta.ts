import type { GameRecord, Opponent, StoreName, Venue, WorkoutSession } from '../types/squash';
import { nowIso, storage } from './storage';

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

const isUnsynced = (r: { updatedAt: string; syncedAt: string | null }) =>
  !r.syncedAt || r.updatedAt > r.syncedAt;

export async function getPendingRecords(): Promise<PendingRecordsMap> {
  const [venues, opponents, workouts, games] = await Promise.all([
    storage.getAll('venues'),
    storage.getAll('opponents'),
    storage.getAll('workouts'),
    storage.getAll('games'),
  ]);
  return {
    venues: venues.filter(isUnsynced),
    opponents: opponents.filter(isUnsynced),
    workouts: workouts.filter(isUnsynced),
    games: games.filter(isUnsynced),
  };
}

export async function markSynced(ids: SyncIdRef[]): Promise<number> {
  const stamp = nowIso();
  let count = 0;
  for (const { store, id } of ids) {
    const existing = await storage.get(store, id);
    if (existing) {
      await storage.putSynced(store, { ...existing, syncedAt: stamp } as never);
      count++;
    }
  }
  return count;
}
