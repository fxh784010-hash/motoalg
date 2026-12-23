import type {
  BikeClass,
  BikeCustomization,
  BikeModelId,
  RiderStyleId,
} from '../game/types';

export const MP_RACE_LENGTH_M = 3000;
export const MP_STATE_SEND_INTERVAL_MS = 50; // 20 Hz compact telemetry
export const MP_INTERPOLATION_DELAY_MS = 90;
export const MP_MAX_EXTRAPOLATION_MS = 240;

export const MP_EVENTS = {
  // Client -> Server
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

  // Server -> Client
  SESSION_WELCOME: 'session:welcome',
  MATCHMAKING_STATUS: 'matchmaking:status',
  ROOM_STATE: 'room:state',
  ROOM_ERROR: 'room:error',
  RACE_COUNTDOWN: 'race:countdown',
  RACE_START: 'race:start',
  RACE_SNAPSHOT: 'race:snapshot',
  RACE_RESULTS: 'race:results',
  PLAYER_ARRESTED: 'race:player_arrested',
} as const;

export type MatchSize = 2 | 4;

export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export interface RoomPlayerInfo {
  playerId: string;
  nickname: string;
  bikeId: BikeModelId;
  bikeClass?: BikeClass;
  customization?: BikeCustomization;
  riderStyle: RiderStyleId;
  helmetOn?: boolean;
  laneSlot: number; // 0..3 starting grid lane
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

export interface MatchmakingStatusPayload {
  searching: boolean;
  mode: MatchSize | null;
  queuedCount: number;
  neededCount: number;
}

/** Packed bitflags inside `f` */
export const MOTION_FLAG_WHEELIE = 1 << 0;
export const MOTION_FLAG_BRAKING = 1 << 1;
export const MOTION_FLAG_FINISHED = 1 << 2;
export const MOTION_FLAG_BURNOUT = 1 << 3;
export const MOTION_FLAG_ARRESTED = 1 << 4;
export const MOTION_FLAG_HELMET_OFF = 1 << 5;

/**
 * Compact movement state sent from client -> server at ~20 Hz.
 * Short keys keep WebSocket frames tiny on mobile networks.
 */
export interface CompactClientMotionState {
  d: number; // distanceM (0..3050)
  v: number; // speedMps
  l: number; // lanePos (0..3)
  w: number; // wheelieAngle deg
  p: number; // leanPitch deg
  s: number; // steerAngleDeg
  t: number; // throttle (0..1)
  b: number; // brakePressure (0..1)
  f: number; // bitflags (wheelie | braking | finished | burnout)
  ws: number; // integer wheelieScore
  ts: number; // client timestamp ms
}

export interface CompactServerRacerState extends CompactClientMotionState {
  id: string; // playerId
}

export interface RaceSnapshotBroadcast {
  serverTimeMs: number;
  tick: number;
  racers: CompactServerRacerState[];
}

export interface MultiplayerStanding {
  placement: number;
  playerId: string;
  nickname: string;
  bikeId: BikeModelId;
  bikeClass?: BikeClass;
  riderStyle: RiderStyleId;
  distanceM: number;
  timeSec: number | null;
  topSpeedKmh: number;
  wheelieScore: number;
  disconnected: boolean;
}

export interface RaceResultsBroadcast {
  roomCode: string;
  standings: MultiplayerStanding[];
}

export interface PlayerHelloPayload {
  playerId: string;
  nickname: string;
  sessionToken?: string | null;
  bikeId: BikeModelId;
  bikeClass?: BikeClass;
  customization?: BikeCustomization;
  riderStyle: RiderStyleId;
  helmetOn?: boolean;
}

export interface SessionWelcomePayload {
  playerId: string;
  sessionToken: string;
  nickname: string;
  serverTimeMs: number;
  activeRoom: RoomSnapshot | null;
}

export interface RoomErrorPayload {
  code: string;
  message: string;
}

export interface RaceCountdownPayload {
  roomCode: string;
  secondsLeft: number;
  startAtServerMs: number;
}

export interface RaceStartPayload {
  roomCode: string;
  startAtServerMs: number;
  raceLengthM: number;
  players: RoomPlayerInfo[];
}
