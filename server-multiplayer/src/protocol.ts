export const MP_RACE_LENGTH_M = 3000;

export const MP_EVENTS = {
  PLAYER_HELLO: 'player:hello',
  MATCHMAKING_JOIN: 'matchmaking:join',
  MATCHMAKING_LEAVE: 'matchmaking:leave',
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_READY: 'room:ready',
  ROOM_BIKE: 'room:bike',
  ROOM_RESYNC: 'room:resync',
  RACE_STATE: 'race:state',
  RACE_FINISH_CLAIM: 'race:finish_claim',

  SESSION_WELCOME: 'session:welcome',
  MATCHMAKING_STATUS: 'matchmaking:status',
  ROOM_STATE: 'room:state',
  ROOM_ERROR: 'room:error',
  RACE_COUNTDOWN: 'race:countdown',
  RACE_START: 'race:start',
  RACE_SNAPSHOT: 'race:snapshot',
  RACE_RESULTS: 'race:results',
} as const;

export type BikeModelId = 'driver_rr' | 'driver_sport' | 'tmax';
export type RiderStyleId = 'track_black' | 'track_blue' | 'vest_blue';
export type MatchSize = 2 | 4;
export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export const MOTION_FLAG_WHEELIE = 1 << 0;
export const MOTION_FLAG_BRAKING = 1 << 1;
export const MOTION_FLAG_FINISHED = 1 << 2;
export const MOTION_FLAG_BURNOUT = 1 << 3;

export interface CompactClientMotionState {
  d: number;
  v: number;
  l: number;
  w: number;
  p: number;
  s: number;
  t: number;
  b: number;
  f: number;
  ws: number;
  ts: number;
}

export interface CompactServerRacerState extends CompactClientMotionState {
  id: string;
}

export interface RoomPlayerInfo {
  playerId: string;
  nickname: string;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  laneSlot: number;
  ready: boolean;
  connected: boolean;
  finished: boolean;
  finishTimeSec: number | null;
}

export interface RoomSnapshot {
  roomCode: string;
  hostPlayerId: string;
  maxPlayers: MatchSize;
  phase: RoomPhase;
  raceLengthM: number;
  countdownSec: number | null;
  raceStartServerMs: number | null;
  players: RoomPlayerInfo[];
}

export interface MultiplayerStanding {
  placement: number;
  playerId: string;
  nickname: string;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  distanceM: number;
  timeSec: number | null;
  topSpeedKmh: number;
  wheelieScore: number;
  disconnected: boolean;
}
