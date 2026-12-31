import type {
  ExportData,
  GameRecord,
  Opponent,
  StoreName,
  Venue,
  WorkoutSession,
} from '../types/squash';

/**
 * IndexedDB 저장소 (+ 인메모리 Map 폴백).
 *
 * 설계 원칙: "앱은 절대 멈추지 않는다."
 *  - 읽기는 항상 메모리 캐시(Map)에서 처리 → IndexedDB가 느리거나 죽어도 UI 영향 없음.
 *  - 쓰기는 메모리에 먼저 반영(동기) 후 IndexedDB에 write-through (실패해도 throw 하지 않음).
 *  - 초기화는 타임아웃을 두고, 실패하면 메모리 전용 모드(`persistent === false`)로 계속 동작.
 */

const DB_NAME = 'squash-log-2027';
const DB_VERSION = 1;
const INIT_TIMEOUT_MS = 3000;

export const STORE_NAMES: readonly StoreName[] = ['venues', 'opponents', 'workouts', 'games'];

interface StoreTypeMap {
  venues: Venue;
  opponents: Opponent;
  workouts: WorkoutSession;
  games: GameRecord;
}

type AnyRecord = StoreTypeMap[StoreName];

export type StorageMode = 'indexeddb' | 'memory';

// ---------- 유틸 ----------

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    /* insecure context 등 → 폴백 */
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function promisifyRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IDB transaction aborted'));
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORE_NAMES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB open failed'));
    req.onblocked = () => reject(new Error('IDB open blocked'));
  });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

// ---------- 스토리지 본체 ----------

class SquashStorage {
  private cache: Record<StoreName, Map<string, AnyRecord>> = {
    venues: new Map(),
    opponents: new Map(),
    workouts: new Map(),
    games: new Map(),
  };
  private db: IDBDatabase | null = null;
  private mode: StorageMode = 'memory';
  private readyPromise: Promise<void> | null = null;
  /** IDB 쓰기 직렬화 큐 (순서 보장) */
  private writeQueue: Promise<void> = Promise.resolve();

  /** 현재 저장 모드. 'memory' 면 새로고침 시 데이터가 사라질 수 있음. */
  get persistent(): boolean {
    return this.mode === 'indexeddb';
  }

  /** 초기화. 절대 reject 하지 않음. 여러 번 호출해도 1회만 수행. */
  init(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.doInit().catch(() => {
        this.downgrade();
      });
    }
    return this.readyPromise;
  }

  private async doInit(): Promise<void> {
    try {
      const db = await withTimeout(openDb(), INIT_TIMEOUT_MS);
      db.onclose = () => this.downgrade();
      db.onversionchange = () => {
        db.close();
        this.downgrade();
      };
      const loaded = await withTimeout(this.loadAll(db), INIT_TIMEOUT_MS);
      for (const name of STORE_NAMES) {
        this.cache[name] = loaded[name];
      }
      this.db = db;
      this.mode = 'indexeddb';
    } catch {
      this.downgrade();
    }
  }

  private async loadAll(db: IDBDatabase): Promise<Record<StoreName, Map<string, AnyRecord>>> {
    const tx = db.transaction([...STORE_NAMES], 'readonly');
    const result = {} as Record<StoreName, Map<string, AnyRecord>>;
    await Promise.all(
      STORE_NAMES.map(async (name) => {
        const rows = (await promisifyRequest(tx.objectStore(name).getAll())) as AnyRecord[];
        const m = new Map<string, AnyRecord>();
        for (const r of rows) m.set(r.id, r);
        result[name] = m;
      }),
    );
    return result;
  }

  /** IndexedDB 사용 불가 → 메모리 전용으로 전환 (캐시는 그대로 유지) */
  private downgrade(): void {
    this.mode = 'memory';
    try {
      this.db?.close();
    } catch {
      /* ignore */
    }
    this.db = null;
  }

  /** write-through. 실패하면 메모리 모드로 강등할 뿐 예외를 던지지 않는다. */
  private persist(job: (db: IDBDatabase) => Promise<void>): void {
    this.writeQueue = this.writeQueue.then(async () => {
      const db = this.db;
      if (!db || this.mode !== 'indexeddb') return;
      try {
        await job(db);
      } catch {
        this.downgrade();
      }
    });
  }

  /** 모든 대기 중인 IDB 쓰기가 끝날 때까지 대기 (테스트/종료용) */
  flush(): Promise<void> {
    return this.writeQueue;
  }

  // ----- CRUD -----

  async getAll<K extends StoreName>(name: K): Promise<StoreTypeMap[K][]> {
    await this.init();
    return [...this.cache[name].values()] as StoreTypeMap[K][];
  }

  async get<K extends StoreName>(name: K, id: string): Promise<StoreTypeMap[K] | undefined> {
    await this.init();
    return this.cache[name].get(id) as StoreTypeMap[K] | undefined;
  }

  /** 저장(추가/수정). updatedAt 은 자동 갱신. 메모리 반영 후 IDB 에 비동기 write-through. */
  async put<K extends StoreName>(name: K, item: StoreTypeMap[K]): Promise<StoreTypeMap[K]> {
    await this.init();
    const next = { ...item, updatedAt: nowIso() } as StoreTypeMap[K];
    this.cache[name].set(next.id, next);
    this.persist(async (db) => {
      const tx = db.transaction(name, 'readwrite');
      tx.objectStore(name).put(next);
      await txDone(tx);
    });
    return next;
  }

  /** 클라우드에서 이미 타임스탬프가 확정된 레코드를 updatedAt 변경 없이 로컬 IDB 에 미러링 */
  async putSynced<K extends StoreName>(name: K, item: StoreTypeMap[K]): Promise<StoreTypeMap[K]> {
    await this.init();
    this.cache[name].set(item.id, item);
    this.persist(async (db) => {
      const tx = db.transaction(name, 'readwrite');
      tx.objectStore(name).put(item);
      await txDone(tx);
    });
    return item;
  }

  /** 특정 스토어 전체를 클라우드 스냅샷으로 미러링 */
  async replaceStoreFromCloud<K extends StoreName>(
    name: K,
    items: StoreTypeMap[K][],
  ): Promise<void> {
    await this.init();
    const nextMap = new Map<string, AnyRecord>();
    for (const item of items) nextMap.set(item.id, item);
    this.cache[name] = nextMap;
    const snapshot = [...nextMap.values()];
    this.persist(async (db) => {
      const tx = db.transaction(name, 'readwrite');
      const os = tx.objectStore(name);
      os.clear();
      for (const item of snapshot) os.put(item);
      await txDone(tx);
    });
  }

  async remove(name: StoreName, id: string): Promise<void> {
    await this.init();
    this.cache[name].delete(id);
    this.persist(async (db) => {
      const tx = db.transaction(name, 'readwrite');
      tx.objectStore(name).delete(id);
      await txDone(tx);
    });
  }

  // ----- Export / Import -----

  async exportData(): Promise<ExportData> {
    await this.init();
    return {
      app: 'squash-log-2027',
      version: 1,
      exportedAt: nowIso(),
      venues: [...this.cache.venues.values()] as Venue[],
      opponents: [...this.cache.opponents.values()] as Opponent[],
      workouts: [...this.cache.workouts.values()] as WorkoutSession[],
      games: [...this.cache.games.values()] as GameRecord[],
    };
  }

  /** 전체 데이터를 JSON 문자열로 내보내기 */
  async exportJson(): Promise<string> {
    return JSON.stringify(await this.exportData(), null, 2);
  }

  parseExportJson(json: string): ExportData {
    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed) || parsed.app !== 'squash-log-2027') {
      throw new Error('squash-log-2027 백업 파일이 아닙니다.');
    }
    return {
      app: 'squash-log-2027',
      version: 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : nowIso(),
      venues: pickValid(parsed.venues, isVenue),
      opponents: pickValid(parsed.opponents, isOpponent),
      workouts: pickValid(parsed.workouts, isWorkout),
      games: pickValid(parsed.games, isGame),
    };
  }

  /**
   * JSON 문자열에서 가져오기.
   * @param mode 'replace' = 기존 데이터 전부 교체, 'merge' = id 기준 병합(더 최신 updatedAt 우선)
   * @returns 가져온 레코드 수. 형식이 잘못되면 Error 를 던짐(앱 상태는 변경되지 않음).
   */
  async importJson(json: string, mode: 'replace' | 'merge' = 'merge'): Promise<number> {
    await this.init();
    const validated = this.parseExportJson(json);
    const incoming: Record<StoreName, AnyRecord[]> = {
      venues: validated.venues,
      opponents: validated.opponents,
      workouts: validated.workouts,
      games: validated.games,
    };

    let count = 0;
    if (mode === 'replace') {
      for (const name of STORE_NAMES) this.cache[name] = new Map();
    }
    for (const name of STORE_NAMES) {
      for (const item of incoming[name]) {
        const existing = this.cache[name].get(item.id);
        if (mode === 'merge' && existing && existing.updatedAt >= item.updatedAt) continue;
        this.cache[name].set(item.id, item);
        count++;
      }
    }

    // IDB 반영: 전체 스냅샷으로 덮어쓰기
    const snapshot: Record<StoreName, AnyRecord[]> = {
      venues: [...this.cache.venues.values()],
      opponents: [...this.cache.opponents.values()],
      workouts: [...this.cache.workouts.values()],
      games: [...this.cache.games.values()],
    };
    this.persist(async (db) => {
      const tx = db.transaction([...STORE_NAMES], 'readwrite');
      for (const name of STORE_NAMES) {
        const os = tx.objectStore(name);
        os.clear();
        for (const item of snapshot[name]) os.put(item);
      }
      await txDone(tx);
    });
    return count;
  }
}

// ---------- 검증 ----------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function pickValid<T extends AnyRecord>(v: unknown, guard: (x: unknown) => x is T): T[] {
  return Array.isArray(v) ? v.filter(guard) : [];
}

function isBase(x: unknown): x is Record<string, unknown> {
  return (
    isRecord(x) &&
    typeof x.id === 'string' &&
    typeof x.createdAt === 'string' &&
    typeof x.updatedAt === 'string' &&
    (x.syncedAt === null || typeof x.syncedAt === 'string')
  );
}

const isPoints = (v: unknown): boolean => v === 11 || v === 15 || v === 21;
const isDate = (v: unknown): boolean => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isOptStr = (v: unknown): boolean => v === undefined || typeof v === 'string';

function isVenue(x: unknown): x is Venue {
  return (
    isBase(x) && typeof x.name === 'string' && isPoints(x.defaultPoints) && isOptStr(x.naverMapUrl)
  );
}
function isOpponent(x: unknown): x is Opponent {
  return isBase(x) && typeof x.name === 'string';
}
function isWorkout(x: unknown): x is WorkoutSession {
  return (
    isBase(x) &&
    isDate(x.date) &&
    typeof x.durationMinutes === 'number' &&
    isOptStr(x.startTime) &&
    (x.calories === undefined || typeof x.calories === 'number') &&
    (x.sessionType === undefined ||
      x.sessionType === 'SOLO_PRACTICE' ||
      x.sessionType === 'G_COURT' ||
      x.sessionType === 'SINGLES_MATCH') &&
    (x.matchType === undefined || x.matchType === 'PRACTICE' || x.matchType === 'TOURNAMENT') &&
    isOptStr(x.venueId) &&
    isOptStr(x.note)
  );
}
function isGame(x: unknown): x is GameRecord {
  return (
    isBase(x) &&
    isDate(x.date) &&
    isOptStr(x.workoutId) &&
    isOptStr(x.venueId) &&
    isOptStr(x.opponentId) &&
    isPoints(x.pointSystem) &&
    (x.matchType === undefined || x.matchType === 'PRACTICE' || x.matchType === 'TOURNAMENT') &&
    typeof x.myScore === 'number' &&
    typeof x.oppScore === 'number' &&
    (x.result === 'WIN' || x.result === 'LOSS' || x.result === 'DRAW')
  );
}

/** 앱 전역 싱글턴 */
export const storage = new SquashStorage();

// ---------- 생성 헬퍼 ----------

type NewFields<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'syncedAt'>;

export function makeEntity<T extends { id: string; createdAt: string; updatedAt: string; syncedAt: string | null }>(
  fields: NewFields<T>,
): T {
  const t = nowIso();
  return { ...fields, id: newId(), createdAt: t, updatedAt: t, syncedAt: null } as unknown as T;
}

/** 'YYYY-MM-DD' (로컬 기준) */
export function toDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
