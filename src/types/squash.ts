/** 'YYYY-MM-DD' 형식의 날짜 문자열 */
export type DateString = string;

export type PointSystem = 11 | 15 | 21;
export type GameResult = 'WIN' | 'LOSS' | 'DRAW';
export type MatchType = 'PRACTICE' | 'TOURNAMENT';
export type SessionType = 'SOLO_PRACTICE' | 'G_COURT' | 'SINGLES_MATCH';

/** 모든 엔티티 공통 메타데이터 (ISO 8601 문자열). syncedAt: 서버 동기화 시각, 미동기화면 null */
interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
}

export interface Venue extends BaseEntity {
  name: string;
  defaultPoints: PointSystem;
  naverMapUrl?: string;
}

export interface Opponent extends BaseEntity {
  name: string;
}

export interface WorkoutSession extends BaseEntity {
  date: DateString;
  durationMinutes: number;
  startTime?: string;
  calories?: number;
  sessionType?: SessionType;
  matchType?: MatchType;
  venueId?: string;
  note?: string;
}

export interface GameRecord extends BaseEntity {
  /** 소속 운동 세션 (운동 안에 게임 리스트가 들어가는 구조). 구버전 데이터는 없을 수 있음 */
  workoutId?: string;
  date: DateString;
  venueId?: string;
  opponentId?: string;
  pointSystem: PointSystem;
  matchType?: MatchType;
  myScore: number;
  oppScore: number;
  result: GameResult;
}

export type StoreName = 'venues' | 'opponents' | 'workouts' | 'games';

export interface ExportData {
  app: 'squash-log-2027';
  version: 1;
  exportedAt: string;
  venues: Venue[];
  opponents: Opponent[];
  workouts: WorkoutSession[];
  games: GameRecord[];
}

/** 화면 간 공유되는 현재 선택 컨텍스트 (선택 일자 / 구장 / 상대 / 연결 대상 1:1 운동) */
export interface SelectionContext {
  date: DateString;
  venueId?: string;
  opponentId?: string;
  workoutId?: string;
}

/** 구버전 데이터(sessionType 미지정) 호환을 포함한 유효 운동 종류 판별 */
export function resolveSessionType(
  workout: Pick<WorkoutSession, 'sessionType'>,
  hasOwnGames: boolean,
): SessionType {
  if (
    workout.sessionType === 'SOLO_PRACTICE' ||
    workout.sessionType === 'G_COURT' ||
    workout.sessionType === 'SINGLES_MATCH'
  ) {
    return workout.sessionType;
  }
  return hasOwnGames ? 'SINGLES_MATCH' : 'SOLO_PRACTICE';
}

/** 승률·승/패·상대전적 집계 대상(SINGLES_MATCH 소속 또는 단독 1:1 게임)인지 판별 */
export function isSinglesMatchGame(
  game: Pick<GameRecord, 'workoutId'>,
  workoutsById: ReadonlyMap<string, Pick<WorkoutSession, 'sessionType'>>,
): boolean {
  if (!game.workoutId) return true;
  const parent = workoutsById.get(game.workoutId);
  if (!parent) return true;
  return parent.sessionType !== 'G_COURT' && parent.sessionType !== 'SOLO_PRACTICE';
}
