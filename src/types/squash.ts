/** 'YYYY-MM-DD' 형식의 날짜 문자열 */
export type DateString = string;

export type PointSystem = 11 | 15 | 21;
export type GameResult = 'WIN' | 'LOSS' | 'DRAW';
export type MatchType = 'PRACTICE' | 'TOURNAMENT';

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

/** 화면 간 공유되는 현재 선택 컨텍스트 (선택 일자 / 구장 / 상대) */
export interface SelectionContext {
  date: DateString;
  venueId?: string;
  opponentId?: string;
}
