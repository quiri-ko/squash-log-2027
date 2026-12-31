import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, signInWithGooglePopup } from '../firebase';
import type {
  ExportData,
  GameRecord,
  Opponent,
  PointSystem,
  StoreName,
  Venue,
  WorkoutSession,
} from '../types/squash';
import { nowIso, STORE_NAMES, storage } from './storage';

const BATCH_LIMIT = 400;

function isPointSystem(v: unknown): v is PointSystem {
  return v === 11 || v === 15 || v === 21;
}

function cleanVenueForCloud(v: Venue, ownerId: string): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: v.id.slice(0, 128),
    ownerId,
    name: v.name.trim().slice(0, 100) || '이름 없는 구장',
    defaultPoints: isPointSystem(v.defaultPoints) ? v.defaultPoints : 11,
    createdAt: v.createdAt.slice(0, 40),
    updatedAt: v.updatedAt.slice(0, 40),
  };
  if (
    v.naverMapUrl &&
    (v.naverMapUrl.startsWith('https://') || v.naverMapUrl.startsWith('http://'))
  ) {
    payload.naverMapUrl = v.naverMapUrl.slice(0, 2048);
  }
  return payload;
}

function cleanOpponentForCloud(o: Opponent, ownerId: string): Record<string, unknown> {
  return {
    id: o.id.slice(0, 128),
    ownerId,
    name: o.name.trim().slice(0, 100) || '이름 없는 상대',
    createdAt: o.createdAt.slice(0, 40),
    updatedAt: o.updatedAt.slice(0, 40),
  };
}

function cleanWorkoutForCloud(w: WorkoutSession, ownerId: string): Record<string, unknown> {
  const mins = Math.min(1440, Math.max(1, Math.round(w.durationMinutes)));
  const payload: Record<string, unknown> = {
    id: w.id.slice(0, 128),
    ownerId,
    date: w.date.slice(0, 10),
    durationMinutes: mins,
    createdAt: w.createdAt.slice(0, 40),
    updatedAt: w.updatedAt.slice(0, 40),
  };
  if (w.startTime) payload.startTime = w.startTime.slice(0, 10);
  if (typeof w.calories === 'number' && Number.isFinite(w.calories) && w.calories >= 0) {
    payload.calories = Math.min(20000, Math.round(w.calories));
  }
  if (
    w.sessionType === 'SOLO_PRACTICE' ||
    w.sessionType === 'G_COURT' ||
    w.sessionType === 'SINGLES_MATCH'
  ) {
    payload.sessionType = w.sessionType;
  }
  if (w.matchType === 'PRACTICE' || w.matchType === 'TOURNAMENT') {
    payload.matchType = w.matchType;
  }
  if (w.venueId) payload.venueId = w.venueId.slice(0, 128);
  if (w.note) payload.note = w.note.slice(0, 1000);
  return payload;
}

function cleanGameForCloud(g: GameRecord, ownerId: string): Record<string, unknown> {
  const myScore = Math.min(99, Math.max(0, Math.round(g.myScore)));
  const oppScore = Math.min(99, Math.max(0, Math.round(g.oppScore)));
  const result = myScore > oppScore ? 'WIN' : myScore < oppScore ? 'LOSS' : 'DRAW';
  const payload: Record<string, unknown> = {
    id: g.id.slice(0, 128),
    ownerId,
    date: g.date.slice(0, 10),
    pointSystem: isPointSystem(g.pointSystem) ? g.pointSystem : 11,
    myScore,
    oppScore,
    result,
    createdAt: g.createdAt.slice(0, 40),
    updatedAt: g.updatedAt.slice(0, 40),
  };
  if (g.workoutId) payload.workoutId = g.workoutId.slice(0, 128);
  if (g.venueId) payload.venueId = g.venueId.slice(0, 128);
  if (g.opponentId) payload.opponentId = g.opponentId.slice(0, 128);
  if (g.matchType === 'PRACTICE' || g.matchType === 'TOURNAMENT') {
    payload.matchType = g.matchType;
  }
  return payload;
}

function serializeRecord(
  store: StoreName,
  record: Venue | Opponent | WorkoutSession | GameRecord,
  ownerId: string,
): Record<string, unknown> {
  switch (store) {
    case 'venues':
      return cleanVenueForCloud(record as Venue, ownerId);
    case 'opponents':
      return cleanOpponentForCloud(record as Opponent, ownerId);
    case 'workouts':
      return cleanWorkoutForCloud(record as WorkoutSession, ownerId);
    case 'games':
      return cleanGameForCloud(record as GameRecord, ownerId);
  }
}

function fromCloudDoc<T>(raw: Record<string, unknown>, syncedAt: string): T {
  const { ownerId: _ownerId, ...rest } = raw;
  return { ...rest, syncedAt } as unknown as T;
}

/**
 * 저장/수정 시 로그인되어 있지 않으면 Google 팝업 로그인을 먼저 요청합니다.
 */
export async function ensureSignedInUid(): Promise<string | null> {
  if (auth.currentUser) return auth.currentUser.uid;
  const user = await signInWithGooglePopup();
  return user?.uid ?? null;
}

export async function upsertCloudRecord<
  T extends Venue | Opponent | WorkoutSession | GameRecord,
>(store: StoreName, record: T, uid: string): Promise<T> {
  const path = `${store}/${record.id}`;
  const now = nowIso();
  const stamped = { ...record, updatedAt: record.updatedAt || now } as T;
  const data = serializeRecord(store, stamped, uid);
  try {
    await setDoc(doc(db, store, record.id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  const synced = { ...stamped, syncedAt: now } as T;
  await storage.putSynced(store, synced as never);
  return synced;
}

export async function deleteCloudRecord(
  store: StoreName,
  id: string,
  _uid: string,
): Promise<void> {
  const path = `${store}/${id}`;
  try {
    await deleteDoc(doc(db, store, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  await storage.remove(store, id);
}

/**
 * 기기에 아직 클라우드로 올라가지 않은 로컬 기록(syncedAt === null 또는 updatedAt > syncedAt)을
 * 로그인한 사용자의 계정으로 일괄 업로드합니다.
 */
export async function uploadUnsyncedLocalToCloud(uid: string): Promise<number> {
  const ops: { store: StoreName; record: Venue | Opponent | WorkoutSession | GameRecord }[] = [];
  for (const store of STORE_NAMES) {
    const list = await storage.getAll(store);
    for (const r of list) {
      if (!r.syncedAt || r.updatedAt > r.syncedAt) {
        ops.push({ store, record: r });
      }
    }
  }
  if (ops.length === 0) return 0;

  const syncedAt = nowIso();
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const slice = ops.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const { store, record } of slice) {
      batch.set(doc(db, store, record.id), serializeRecord(store, record, uid));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, slice[0]?.store ?? 'batch');
    }
    for (const { store, record } of slice) {
      await storage.putSynced(store, { ...record, syncedAt } as never);
    }
  }
  return ops.length;
}

/**
 * JSON 백업 또는 디바이스 스냅샷 데이터를 클라우드 + 로컬 미러에 반영합니다.
 */
export async function pushExportDataToCloud(
  data: ExportData,
  uid: string,
  mode: 'merge' | 'replace',
): Promise<number> {
  if (mode === 'replace') {
    for (const store of STORE_NAMES) {
      let snap;
      try {
        snap = await getDocs(query(collection(db, store), where('ownerId', '==', uid)));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, store);
      }
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        for (const d of docs.slice(i, i + BATCH_LIMIT)) batch.delete(d.ref);
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, store);
        }
      }
    }
  }

  const ops: { store: StoreName; record: Venue | Opponent | WorkoutSession | GameRecord }[] = [];
  for (const store of STORE_NAMES) {
    const incoming = data[store] as (Venue | Opponent | WorkoutSession | GameRecord)[];
    for (const item of incoming) {
      if (mode === 'merge') {
        const cur = await storage.get(store, item.id);
        if (cur && cur.updatedAt >= item.updatedAt) continue;
        ops.push({ store, record: cur ? { ...item, createdAt: cur.createdAt } : item });
      } else {
        ops.push({ store, record: item });
      }
    }
  }

  const syncedAt = nowIso();
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const slice = ops.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const { store, record } of slice) {
      batch.set(doc(db, store, record.id), serializeRecord(store, record, uid));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, slice[0]?.store ?? 'batch');
    }
  }

  if (mode === 'replace') {
    await storage.replaceStoreFromCloud(
      'venues',
      data.venues.map((x) => ({ ...x, syncedAt })),
    );
    await storage.replaceStoreFromCloud(
      'opponents',
      data.opponents.map((x) => ({ ...x, syncedAt })),
    );
    await storage.replaceStoreFromCloud(
      'workouts',
      data.workouts.map((x) => ({ ...x, syncedAt })),
    );
    await storage.replaceStoreFromCloud(
      'games',
      data.games.map((x) => ({ ...x, syncedAt })),
    );
  } else {
    for (const { store, record } of ops) {
      await storage.putSynced(store, { ...record, syncedAt } as never);
    }
  }

  return ops.length;
}

export interface CloudCollectionsSnapshot {
  venues: Venue[];
  opponents: Opponent[];
  workouts: WorkoutSession[];
  games: GameRecord[];
}

/**
 * 로그인된 사용자의 4개 컬렉션을 실시간 구독하며, 수신 즉시 디바이스 IndexedDB 에 미러링합니다.
 * 반드시 onAuthStateChanged(user) 내부에서만 호출하고 로그아웃 시 반환된 함수로 해제하세요.
 */
export function subscribeUserCollections(
  uid: string,
  onSynced: (store: StoreName, count: number) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  for (const store of STORE_NAMES) {
    const q = query(collection(db, store), where('ownerId', '==', uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const syncedAt = nowIso();
        const rows = snap.docs.map((d) =>
          fromCloudDoc<Venue | Opponent | WorkoutSession | GameRecord>(
            d.data() as Record<string, unknown>,
            syncedAt,
          ),
        );
        void storage.replaceStoreFromCloud(store, rows as never).then(() => {
          onSynced(store, rows.length);
        });
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, store);
        } catch (wrapped) {
          onError(wrapped);
        }
      },
    );
    unsubs.push(unsub);
  }

  return () => {
    for (const u of unsubs) u();
  };
}
