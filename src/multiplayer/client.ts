import { io, type Socket } from 'socket.io-client';
import { BIKES } from '../game/bikes';
import type {
  BikeCustomization,
  BikeModelId,
  PlayerRaceState,
  RiderStyleId,
} from '../game/types';
import {
  type CompactClientMotionState,
  type MatchmakingStatusPayload,
  type MatchSize,
  MP_EVENTS,
  type MultiplayerStanding,
  type RaceCountdownPayload,
  type RaceResultsBroadcast,
  type RaceSnapshotBroadcast,
  type RaceStartPayload,
  type RoomErrorPayload,
  type RoomSnapshot,
  type SessionWelcomePayload,
} from './protocol';
import {
  type DecodedRemoteRacer,
  packMotionState,
  RemoteSyncInterpolator,
  ServerClockSync,
  shouldSendMotionUpdate,
} from './sync';

const STORAGE_IDENTITY_KEY = 'FX_MOTO_ALGERIA_MP_IDENTITY';

export type ConnectionStatus =
  | 'unconfigured'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface PlayerIdentity {
  playerId: string;
  nickname: string;
  sessionToken: string | null;
}

export interface MultiplayerClientState {
  serverConfigured: boolean;
  status: ConnectionStatus;
  errorMessage: string | null;
  reconnectAttempt: number;
  identity: PlayerIdentity;
  matchmaking: MatchmakingStatusPayload;
  room: RoomSnapshot | null;
  countdown: RaceCountdownPayload | null;
  activeRaceStart: RaceStartPayload | null;
  results: MultiplayerStanding[] | null;
}

type StateListener = (state: MultiplayerClientState) => void;
type RaceStartCallback = (payload: RaceStartPayload) => void;
type RaceResultsCallback = (payload: RaceResultsBroadcast) => void;

const DEFAULT_MULTIPLAYER_SERVER_URL = 'https://motoalg.onrender.com';

function readEnvServerUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_MULTIPLAYER_SERVER_URL
      ? String(import.meta.env.VITE_MULTIPLAYER_SERVER_URL).trim().replace(/\/+$/, '')
      : '';
  return envUrl || DEFAULT_MULTIPLAYER_SERVER_URL;
}

function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `dz-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `dz-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function loadOrCreateIdentity(): PlayerIdentity {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_IDENTITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlayerIdentity>;
        if (parsed.playerId && typeof parsed.playerId === 'string') {
          return {
            playerId: parsed.playerId,
            nickname:
              typeof parsed.nickname === 'string' && parsed.nickname.trim()
                ? parsed.nickname.trim().slice(0, 16)
                : `Rider-${parsed.playerId.slice(-4).toUpperCase()}`,
            sessionToken: typeof parsed.sessionToken === 'string' ? parsed.sessionToken : null,
          };
        }
      }
    } catch {
      // regenerate cleanly
    }
  }
  const id = generatePlayerId();
  const created: PlayerIdentity = {
    playerId: id,
    nickname: `Rider-${id.slice(-4).toUpperCase()}`,
    sessionToken: null,
  };
  saveIdentity(created);
  return created;
}

function saveIdentity(identity: PlayerIdentity): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    // ignore storage quota errors
  }
}

export function isValidServerUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export class MultiplayerClient {
  private socket: Socket | null = null;
  private readonly serverUrl = readEnvServerUrl();
  private status: ConnectionStatus = isValidServerUrl(this.serverUrl)
    ? 'disconnected'
    : 'unconfigured';
  private errorMessage: string | null = null;
  private reconnectAttempt = 0;
  private identity: PlayerIdentity = loadOrCreateIdentity();

  private matchmaking: MatchmakingStatusPayload = {
    searching: false,
    mode: null,
    queuedCount: 0,
    neededCount: 0,
  };
  private room: RoomSnapshot | null = null;
  private countdown: RaceCountdownPayload | null = null;
  private activeRaceStart: RaceStartPayload | null = null;
  private results: MultiplayerStanding[] | null = null;

  private lastSelectedBike: BikeModelId = 'tmax';
  private lastSelectedRider: RiderStyleId = 'fx_black';
  private lastSelectedCustomization: BikeCustomization | undefined = undefined;
  private lastHelmetOn = true;

  private clockSync = new ServerClockSync();
  private interpolator = new RemoteSyncInterpolator();
  private lastSentMotion: CompactClientMotionState | null = null;
  private lastSentTimeMs = 0;
  private finishClaimSent = false;
  private arrestedFlag = false;

  private listeners = new Set<StateListener>();
  private raceStartListeners = new Set<RaceStartCallback>();
  private raceResultsListeners = new Set<RaceResultsCallback>();
  private playerArrestedListeners = new Set<(payload: { playerId: string; nickname: string }) => void>();

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onRaceStart(cb: RaceStartCallback): () => void {
    this.raceStartListeners.add(cb);
    return () => {
      this.raceStartListeners.delete(cb);
    };
  }

  public onRaceResults(cb: RaceResultsCallback): () => void {
    this.raceResultsListeners.add(cb);
    return () => {
      this.raceResultsListeners.delete(cb);
    };
  }

  public onPlayerArrested(
    cb: (payload: { playerId: string; nickname: string }) => void
  ): () => void {
    this.playerArrestedListeners.add(cb);
    return () => {
      this.playerArrestedListeners.delete(cb);
    };
  }

  public getState(): MultiplayerClientState {
    return {
      serverConfigured: isValidServerUrl(this.serverUrl),
      status: this.status,
      errorMessage: this.errorMessage,
      reconnectAttempt: this.reconnectAttempt,
      identity: { ...this.identity },
      matchmaking: { ...this.matchmaking },
      room: this.room ? structuredClone(this.room) : null,
      countdown: this.countdown ? { ...this.countdown } : null,
      activeRaceStart: this.activeRaceStart ? structuredClone(this.activeRaceStart) : null,
      results: this.results ? structuredClone(this.results) : null,
    };
  }

  private emit(): void {
    const snap = this.getState();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  public setNickname(nickname: string): void {
    const clean = nickname.trim().slice(0, 16) || `Rider-${this.identity.playerId.slice(-4).toUpperCase()}`;
    this.identity = { ...this.identity, nickname: clean };
    saveIdentity(this.identity);
    this.emit();
  }

  public connect(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization,
    helmetOn?: boolean
  ): void {
    this.lastSelectedBike = bikeId;
    this.lastSelectedRider = riderStyle;
    if (customization) this.lastSelectedCustomization = customization;
    if (typeof helmetOn === 'boolean') this.lastHelmetOn = helmetOn;

    if (!isValidServerUrl(this.serverUrl)) {
      this.status = 'unconfigured';
      this.errorMessage = 'Online multiplayer service is currently unavailable.';
      this.emit();
      return;
    }

    if (this.socket) {
      if (!this.socket.connected) {
        this.status = 'connecting';
        this.errorMessage = null;
        this.emit();
        this.socket.connect();
      }
      return;
    }

    this.status = 'connecting';
    this.errorMessage = null;
    this.reconnectAttempt = 0;
    this.emit();

    this.wakeServerIfSleeping();

    const socket = io(this.serverUrl, {
      transports: ['polling', 'websocket'],
      upgrade: true,
      reconnection: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 1200,
      reconnectionDelayMax: 6000,
      timeout: 45000,
    });

    this.socket = socket;

    socket.on('connect', () => {
      this.status = 'connected';
      this.errorMessage = null;
      this.reconnectAttempt = 0;
      socket.emit(MP_EVENTS.PLAYER_HELLO, {
        playerId: this.identity.playerId,
        nickname: this.identity.nickname,
        sessionToken: this.identity.sessionToken,
        bikeId: this.lastSelectedBike,
        bikeClass: BIKES[this.lastSelectedBike]?.bikeClass,
        customization: this.lastSelectedCustomization,
        riderStyle: this.lastSelectedRider,
        helmetOn: this.lastHelmetOn,
      });
      this.emit();
    });

    socket.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') {
        this.status = isValidServerUrl(this.serverUrl) ? 'disconnected' : 'unconfigured';
      } else {
        this.status = 'reconnecting';
        this.errorMessage = 'Connection interrupted. Reconnecting...';
      }
      this.emit();
    });

    socket.on('connect_error', () => {
      this.status = 'error';
      this.errorMessage =
        'Online server is waking up or unreachable. Retrying automatically...';
      this.emit();
    });

    socket.io.on('reconnect_attempt', (attempt) => {
      this.status = 'reconnecting';
      this.reconnectAttempt = attempt;
      if (attempt === 1 || attempt % 4 === 0) {
        this.wakeServerIfSleeping();
      }
      this.emit();
    });

    socket.io.on('reconnect', () => {
      this.reconnectAttempt = 0;
      this.errorMessage = null;
    });

    socket.on(MP_EVENTS.SESSION_WELCOME, (payload: SessionWelcomePayload) => {
      this.clockSync.observe(payload.serverTimeMs);
      this.identity = {
        playerId: payload.playerId,
        nickname: payload.nickname,
        sessionToken: payload.sessionToken,
      };
      saveIdentity(this.identity);
      if (payload.activeRoom) {
        this.applyRoomSnapshot(payload.activeRoom);
      } else if (this.room) {
        // Server no longer tracks our previous room (e.g. expired/restarted)
        this.room = null;
        this.countdown = null;
        this.activeRaceStart = null;
        this.interpolator.clear();
      }
      this.emit();
    });

    socket.on(MP_EVENTS.MATCHMAKING_STATUS, (payload: MatchmakingStatusPayload) => {
      this.matchmaking = payload;
      this.emit();
    });

    socket.on(MP_EVENTS.ROOM_STATE, (room: RoomSnapshot) => {
      this.applyRoomSnapshot(room);
      this.emit();
    });

    socket.on(MP_EVENTS.ROOM_ERROR, (err: RoomErrorPayload) => {
      this.errorMessage = err.message;
      this.emit();
    });

    socket.on(MP_EVENTS.RACE_COUNTDOWN, (payload: RaceCountdownPayload) => {
      this.countdown = payload;
      if (this.room) {
        this.room.phase = 'countdown';
        this.room.countdownSec = payload.secondsLeft;
      }
      this.emit();
    });

    socket.on(MP_EVENTS.RACE_START, (payload: RaceStartPayload) => {
      this.countdown = null;
      this.results = null;
      this.activeRaceStart = payload;
      if (this.room) {
        this.room.phase = 'racing';
        this.room.countdownSec = null;
      }
      this.lastSentMotion = null;
      this.lastSentTimeMs = 0;
      this.finishClaimSent = false;
      this.arrestedFlag = false;
      this.interpolator.clear();
      for (const p of payload.players) {
        if (p.playerId !== this.identity.playerId) {
          this.interpolator.setRacerMeta(
            p.playerId,
            p.nickname,
            p.bikeId,
            p.riderStyle,
            p.bikeClass ?? BIKES[p.bikeId]?.bikeClass,
            p.customization,
            p.helmetOn
          );
        }
      }
      this.emit();
      for (const cb of this.raceStartListeners) {
        cb(payload);
      }
    });

    socket.on(MP_EVENTS.RACE_SNAPSHOT, (snapshot: RaceSnapshotBroadcast) => {
      this.clockSync.observe(snapshot.serverTimeMs);
      const activeIds = new Set<string>();
      for (const r of snapshot.racers) {
        if (r.id === this.identity.playerId) continue;
        activeIds.add(r.id);
        this.interpolator.pushSnapshot(snapshot.serverTimeMs, r);
      }
      this.interpolator.removeMissing(activeIds);
    });

    socket.on(MP_EVENTS.RACE_RESULTS, (payload: RaceResultsBroadcast) => {
      this.results = payload.standings;
      if (this.room) {
        this.room.phase = 'finished';
      }
      this.emit();
      for (const cb of this.raceResultsListeners) {
        cb(payload);
      }
    });

    socket.on(MP_EVENTS.PLAYER_ARRESTED, (payload: { playerId: string; nickname: string }) => {
      if (payload?.playerId && payload.playerId !== this.identity.playerId) {
        for (const cb of this.playerArrestedListeners) {
          cb(payload);
        }
      }
    });
  }

  private applyRoomSnapshot(room: RoomSnapshot): void {
    this.room = room;
    this.matchmaking = { searching: false, mode: null, queuedCount: 0, neededCount: 0 };
    const validRemoteIds = new Set<string>();
    for (const p of room.players) {
      if (p.playerId !== this.identity.playerId) {
        validRemoteIds.add(p.playerId);
        this.interpolator.setRacerMeta(
          p.playerId,
          p.nickname,
          p.bikeId,
          p.riderStyle,
          p.bikeClass ?? BIKES[p.bikeId]?.bikeClass,
          p.customization,
          p.helmetOn
        );
      }
    }
    this.interpolator.removeMissing(validRemoteIds);
  }

  private wakeServerIfSleeping(): void {
    if (typeof fetch !== 'function' || !isValidServerUrl(this.serverUrl)) return;
    fetch(`${this.serverUrl}/health`, { method: 'GET', cache: 'no-store' }).catch(() => {});
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.io.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.room = null;
    this.countdown = null;
    this.activeRaceStart = null;
    this.results = null;
    this.matchmaking = { searching: false, mode: null, queuedCount: 0, neededCount: 0 };
    this.interpolator.clear();
    this.status = isValidServerUrl(this.serverUrl) ? 'disconnected' : 'unconfigured';
    this.errorMessage = null;
    this.emit();
  }

  public joinMatchmaking(
    mode: MatchSize,
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    if (!this.socket?.connected) return;
    this.errorMessage = null;
    this.lastSelectedBike = bikeId;
    this.lastSelectedRider = riderStyle;
    if (customization) this.lastSelectedCustomization = customization;
    this.socket.emit(MP_EVENTS.MATCHMAKING_JOIN, {
      mode,
      bikeId,
      bikeClass: BIKES[bikeId]?.bikeClass,
      customization: customization ?? this.lastSelectedCustomization,
      riderStyle,
      nickname: this.identity.nickname,
    });
  }

  public leaveMatchmaking(): void {
    if (!this.socket?.connected) return;
    this.socket.emit(MP_EVENTS.MATCHMAKING_LEAVE, {});
  }

  public createRoom(
    maxPlayers: MatchSize,
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    if (!this.socket?.connected) return;
    this.errorMessage = null;
    this.lastSelectedBike = bikeId;
    this.lastSelectedRider = riderStyle;
    if (customization) this.lastSelectedCustomization = customization;
    this.socket.emit(MP_EVENTS.ROOM_CREATE, {
      maxPlayers,
      bikeId,
      bikeClass: BIKES[bikeId]?.bikeClass,
      customization: customization ?? this.lastSelectedCustomization,
      riderStyle,
      nickname: this.identity.nickname,
    });
  }

  public joinRoom(
    roomCode: string,
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    if (!this.socket?.connected) return;
    const cleanCode = roomCode.trim().toUpperCase();
    if (!cleanCode) {
      this.errorMessage = 'Enter a room code to join.';
      this.emit();
      return;
    }
    this.errorMessage = null;
    this.lastSelectedBike = bikeId;
    this.lastSelectedRider = riderStyle;
    if (customization) this.lastSelectedCustomization = customization;
    this.socket.emit(MP_EVENTS.ROOM_JOIN, {
      roomCode: cleanCode,
      bikeId,
      bikeClass: BIKES[bikeId]?.bikeClass,
      customization: customization ?? this.lastSelectedCustomization,
      riderStyle,
      nickname: this.identity.nickname,
    });
  }

  public leaveRoom(): void {
    if (this.socket?.connected) {
      this.socket.emit(MP_EVENTS.ROOM_LEAVE, {});
    }
    this.room = null;
    this.countdown = null;
    this.activeRaceStart = null;
    this.results = null;
    this.interpolator.clear();
    this.emit();
  }

  public setReady(ready: boolean): void {
    if (!this.socket?.connected || !this.room) return;
    this.socket.emit(MP_EVENTS.ROOM_READY, { ready });
  }

  public syncBikeSelection(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization,
    helmetOn?: boolean
  ): void {
    this.lastSelectedBike = bikeId;
    this.lastSelectedRider = riderStyle;
    if (customization) this.lastSelectedCustomization = customization;
    if (typeof helmetOn === 'boolean') this.lastHelmetOn = helmetOn;
    if (!this.socket?.connected || !this.room) return;
    this.socket.emit(MP_EVENTS.ROOM_BIKE, {
      bikeId,
      bikeClass: BIKES[bikeId]?.bikeClass,
      customization: customization ?? this.lastSelectedCustomization,
      riderStyle,
      helmetOn: this.lastHelmetOn,
    });
  }

  public setHelmetEnabled(helmetOn: boolean): void {
    this.lastHelmetOn = helmetOn;
    if (this.socket?.connected && this.room) {
      this.syncBikeSelection(
        this.lastSelectedBike,
        this.lastSelectedRider,
        this.lastSelectedCustomization,
        helmetOn
      );
    }
  }

  /**
   * Called from the 60 Hz race loop; packs and throttles state emission to ~20 Hz.
   */
  public sendMotionUpdate(
    player: PlayerRaceState,
    throttle: number,
    brakePressure: number
  ): void {
    if (!this.socket?.connected || !this.room || this.room.phase !== 'racing') return;
    const nowMs = Date.now();
    const packed = packMotionState(
      player,
      throttle,
      brakePressure,
      nowMs,
      this.arrestedFlag,
      this.lastHelmetOn
    );
    if (shouldSendMotionUpdate(this.lastSentMotion, packed, nowMs, this.lastSentTimeMs)) {
      this.lastSentMotion = packed;
      this.lastSentTimeMs = nowMs;
      this.socket.emit(MP_EVENTS.RACE_STATE, packed);
    }
  }

  public notifyArrested(player: PlayerRaceState): void {
    this.arrestedFlag = true;
    if (!this.socket?.connected || !this.room) return;
    const packed = packMotionState(player, 0, 1, Date.now(), true, this.lastHelmetOn);
    this.socket.emit(MP_EVENTS.RACE_STATE, packed);
    this.socket.emit(MP_EVENTS.PLAYER_ARRESTED, {
      playerId: this.identity.playerId,
      nickname: this.identity.nickname,
    });
  }

  public notifyFinish(timeSec: number, topSpeedKmh: number, wheelieScore: number): void {
    if (!this.socket?.connected || this.finishClaimSent) return;
    this.finishClaimSent = true;
    this.socket.emit(MP_EVENTS.RACE_FINISH_CLAIM, {
      timeSec,
      topSpeedKmh,
      wheelieScore,
    });
  }

  public getInterpolatedRemotes(dtSec: number): DecodedRemoteRacer[] {
    return this.interpolator.sampleAll(this.clockSync.nowServerMs(), dtSec);
  }

  public clearError(): void {
    this.errorMessage = null;
    this.emit();
  }
}

export const multiplayerClient = new MultiplayerClient();
