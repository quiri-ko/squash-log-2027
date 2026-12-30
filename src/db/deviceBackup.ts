import type { ExportData } from '../types/squash';

/**
 * 클라우드 오류·해킹·실수 삭제에 대비한 온디바이스 자동 백업 금고.
 *
 * - 활성 캐시 DB(`squash-log-2027`)와 분리된 별도 IndexedDB(`squash-log-2027-device-backups`)에 보관합니다.
 * - 원격 데이터가 비워지거나 줄어들더라도 기존 자동 백업 스냅샷은 절대 자동 삭제되지 않습니다.
 * - 내용이 바뀔 때만 최대 MAX_AUTO_SNAPSHOTS 개까지 롤링 보관하며, 수동 고정 스냅샷도 지원합니다.
 */

const BACKUP_DB_NAME = 'squash-log-2027-device-backups';
const BACKUP_DB_VERSION = 1;
const SNAPSHOT_STORE = 'snapshots';
const MAX_AUTO_SNAPSHOTS = 15;

export interface DeviceSnapshotMeta {
  id: string;
  createdAt: string;
  kind: 'auto' | 'manual';
  label: string;
  digest: string;
  counts: {
    venues: number;
    opponents: number;
    workouts: number;
    games: number;
  };
}

export interface DeviceSnapshot extends DeviceSnapshotMeta {
  payload: ExportData;
}

let lastSavedDigest = '';

function openBackupDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(BACKUP_DB_NAME, BACKUP_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('backup IDB open failed'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('backup IDB request failed'));
  });
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('backup IDB tx failed'));
    tx.onabort = () => reject(tx.error ?? new Error('backup IDB tx aborted'));
  });
}

function computeDigest(data: ExportData): string {
  const part = (arr: { id: string; updatedAt: string }[]) =>
    arr
      .map((x) => `${x.id}:${x.updatedAt}`)
      .sort()
      .join(',');
  return [
    part(data.venues),
    part(data.opponents),
    part(data.workouts),
    part(data.games),
  ].join('|');
}

export async function listDeviceSnapshots(): Promise<DeviceSnapshotMeta[]> {
  try {
    const db = await openBackupDb();
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const all = (await reqToPromise(tx.objectStore(SNAPSHOT_STORE).getAll())) as DeviceSnapshot[];
    db.close();
    return all
      .map(({ payload: _payload, ...meta }) => meta)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function getDeviceSnapshot(id: string): Promise<DeviceSnapshot | null> {
  try {
    const db = await openBackupDb();
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const found = (await reqToPromise(tx.objectStore(SNAPSHOT_STORE).get(id))) as
      | DeviceSnapshot
      | undefined;
    db.close();
    return found ?? null;
  } catch {
    return null;
  }
}

export async function deleteDeviceSnapshot(id: string): Promise<void> {
  try {
    const db = await openBackupDb();
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    tx.objectStore(SNAPSHOT_STORE).delete(id);
    await txComplete(tx);
    db.close();
  } catch {
    /* ignore */
  }
}

export async function saveDeviceSnapshot(
  data: ExportData,
  options: { kind?: 'auto' | 'manual'; label?: string } = {},
): Promise<DeviceSnapshotMeta | null> {
  const kind = options.kind ?? 'auto';
  const total =
    data.venues.length + data.opponents.length + data.workouts.length + data.games.length;

  // 자동 백업은 비어 있는 상태로 기존 백업을 덮어쓰지 않는다 (데이터 증발 사고 방지)
  if (kind === 'auto' && total === 0) return null;

  const digest = computeDigest(data);
  if (kind === 'auto' && digest === lastSavedDigest) return null;

  try {
    const db = await openBackupDb();
    const readTx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const existing = (await reqToPromise(
      readTx.objectStore(SNAPSHOT_STORE).getAll(),
    )) as DeviceSnapshot[];

    if (kind === 'auto') {
      const latestAuto = existing
        .filter((s) => s.kind === 'auto')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (latestAuto && latestAuto.digest === digest) {
        lastSavedDigest = digest;
        db.close();
        const { payload: _p, ...meta } = latestAuto;
        return meta;
      }
    }

    const now = new Date().toISOString();
    const snap: DeviceSnapshot = {
      id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now,
      kind,
      label: options.label ?? (kind === 'manual' ? '수동 기기 백업' : '자동 동기화 백업'),
      digest,
      counts: {
        venues: data.venues.length,
        opponents: data.opponents.length,
        workouts: data.workouts.length,
        games: data.games.length,
      },
      payload: { ...data, exportedAt: now },
    };

    const writeTx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    const store = writeTx.objectStore(SNAPSHOT_STORE);
    store.put(snap);

    // 자동 스냅샷은 최신 MAX_AUTO_SNAPSHOTS 개만 유지하고 수동 스냅샷은 보존
    if (kind === 'auto') {
      const autos = existing
        .filter((s) => s.kind === 'auto')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      for (const old of autos.slice(MAX_AUTO_SNAPSHOTS - 1)) {
        store.delete(old.id);
      }
    }

    await txComplete(writeTx);
    db.close();
    lastSavedDigest = digest;
    const { payload: _payload, ...meta } = snap;
    return meta;
  } catch {
    return null;
  }
}
