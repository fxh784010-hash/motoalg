import crypto from 'node:crypto';
import {
  type BikeModelId,
  type CompactClientMotionState,
  type CompactServerRacerState,
  type MatchSize,
  MOTION_FLAG_FINISHED,
  MP_RACE_LENGTH_M,
  type MultiplayerStanding,
  type RiderStyleId,
  type RoomPlayerInfo,
  type RoomSnapshot,
} from './protocol.js';

const VALID_BIKES = new Set<BikeModelId>(['driver_rr', 'driver_sport', 'tmax']);
const VALID_RIDERS = new Set<RiderStyleId>(['track_black', 'track_blue', 'vest_blue']);

// Upper physical plausibility bound (~245 km/h with upgrades + tolerance)
const MAX_PLAUSIBLE_SPEED_MPS = 68;
const RECONNECT_GRACE_MS = 20_000;
const COUNTDOWN_DURATION_MS = 3_000;
const MAX_ROOMS = 400;
const PLAYER_ID_REGEX = /^[a-zA-Z0-9_-]{2,32}$/;
const ROOM_CODE_REGEX = /^DZ[A-Z0-9]{4,8}$/;

export interface ServerSession {
  playerId: string;
  sessionToken: string;
  socketId: string | null;
  nickname: string;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  roomCode: string | null;
  disconnectedAtMs: number | null;
}

interface InternalRoomPlayer {
  playerId: string;
  nickname: string;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  laneSlot: number;
  ready: boolean;
  connected: boolean;
  finished: boolean;
  finishTimeSec: number | null;
  topSpeedKmh: number;
  wheelieScore: number;
  lastMotion: CompactClientMotionState;
  lastMotionServerMs: number;
}

export interface InternalRoom {
  roomCode: string;
  hostPlayerId: string;
  maxPlayers: MatchSize;
  phase: 'lobby' | 'countdown' | 'racing' | 'finished';
  raceLengthM: number;
  countdownEndMs: number | null;
  lastEmittedCountdownSec: number | null;
  raceStartServerMs: number | null;
  tick: number;
  players: Map<string, InternalRoomPlayer>;
}

function sanitizeBike(v: unknown): BikeModelId {
  return typeof v === 'string' && VALID_BIKES.has(v as BikeModelId)
    ? (v as BikeModelId)
    : 'driver_rr';
}

function sanitizeRider(v: unknown): RiderStyleId {
  return typeof v === 'string' && VALID_RIDERS.has(v as RiderStyleId)
    ? (v as RiderStyleId)
    : 'track_blue';
}

function sanitizeNickname(v: unknown, fallbackId: string): string {
  if (typeof v !== 'string') return `Rider-${fallbackId.slice(-4).toUpperCase()}`;
  const clean = v.trim().replace(/\s+/g, ' ').slice(0, 16);
  return clean || `Rider-${fallbackId.slice(-4).toUpperCase()}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class MultiplayerRoomManager {
  private sessions = new Map<string, ServerSession>(); // key: playerId
  private socketToPlayer = new Map<string, string>(); // socket.id -> playerId
  private rooms = new Map<string, InternalRoom>(); // roomCode -> room
  private queues: Record<MatchSize, string[]> = { 2: [], 4: [] };

  public handleHello(
    socketId: string,
    payload: {
      playerId?: unknown;
      nickname?: unknown;
      sessionToken?: unknown;
      bikeId?: unknown;
      riderStyle?: unknown;
    },
    nowMs = Date.now()
  ): { session: ServerSession; activeRoom: RoomSnapshot | null } {
    const candidateId = typeof payload.playerId === 'string' ? payload.playerId.trim() : '';
    const rawId = PLAYER_ID_REGEX.test(candidateId)
      ? candidateId
      : `dz-${crypto.randomBytes(6).toString('hex')}`;

    const existing = this.sessions.get(rawId);
    const tokenMatches =
      existing && typeof payload.sessionToken === 'string' && existing.sessionToken === payload.sessionToken;

    if (existing && tokenMatches) {
      if (existing.socketId) {
        this.socketToPlayer.delete(existing.socketId);
      }
      existing.socketId = socketId;
      existing.disconnectedAtMs = null;
      existing.nickname = sanitizeNickname(payload.nickname, rawId);
      existing.bikeId = sanitizeBike(payload.bikeId);
      existing.riderStyle = sanitizeRider(payload.riderStyle);
      this.socketToPlayer.set(socketId, existing.playerId);

      // Mark connected in active room if present
      if (existing.roomCode) {
        const room = this.rooms.get(existing.roomCode);
        const rp = room?.players.get(existing.playerId);
        if (room && rp) {
          rp.connected = true;
          rp.nickname = existing.nickname;
        } else {
          existing.roomCode = null;
        }
      }

      return {
        session: existing,
        activeRoom: existing.roomCode ? this.getRoomSnapshot(existing.roomCode, nowMs) : null,
      };
    }

    const created: ServerSession = {
      playerId: rawId,
      sessionToken: crypto.randomBytes(16).toString('hex'),
      socketId,
      nickname: sanitizeNickname(payload.nickname, rawId),
      bikeId: sanitizeBike(payload.bikeId),
      riderStyle: sanitizeRider(payload.riderStyle),
      roomCode: null,
      disconnectedAtMs: null,
    };
    this.sessions.set(rawId, created);
    this.socketToPlayer.set(socketId, rawId);
    return { session: created, activeRoom: null };
  }

  public getSessionBySocket(socketId: string): ServerSession | null {
    const pid = this.socketToPlayer.get(socketId);
    if (!pid) return null;
    return this.sessions.get(pid) ?? null;
  }

  public getSocketId(playerId: string): string | null {
    return this.sessions.get(playerId)?.socketId ?? null;
  }

  public handleDisconnect(socketId: string, nowMs = Date.now()): {
    affectedRoomCode: string | null;
    queueModeChanged: MatchSize | null;
  } {
    const pid = this.socketToPlayer.get(socketId);
    this.socketToPlayer.delete(socketId);
    if (!pid) return { affectedRoomCode: null, queueModeChanged: null };

    const session = this.sessions.get(pid);
    if (!session) return { affectedRoomCode: null, queueModeChanged: null };

    session.socketId = null;
    session.disconnectedAtMs = nowMs;

    const queueModeChanged = this.removeFromQueues(pid);
    if (session.roomCode) {
      const room = this.rooms.get(session.roomCode);
      const rp = room?.players.get(pid);
      if (room && rp) {
        rp.connected = false;
        // In lobby, remove immediately if they leave or stay under grace period
        return { affectedRoomCode: room.roomCode, queueModeChanged };
      }
    }
    return { affectedRoomCode: null, queueModeChanged };
  }

  public joinMatchmaking(
    socketId: string,
    mode: MatchSize,
    bikeId: unknown,
    riderStyle: unknown,
    nickname: unknown,
    nowMs = Date.now()
  ): {
    error?: string;
    matchedRoom?: RoomSnapshot;
    queuedMode?: MatchSize;
    queuedCount?: number;
  } {
    const session = this.getSessionBySocket(socketId);
    if (!session) return { error: 'Player session not initialized.' };
    if (mode !== 2 && mode !== 4) return { error: 'Matchmaking supports 2 or 4 players only.' };
    if (session.roomCode) return { error: 'Leave your current room before matchmaking.' };

    session.bikeId = sanitizeBike(bikeId);
    session.riderStyle = sanitizeRider(riderStyle);
    session.nickname = sanitizeNickname(nickname, session.playerId);

    this.removeFromQueues(session.playerId);
    const q = this.queues[mode];
    q.push(session.playerId);

    if (q.length >= mode) {
      const chosen = q.splice(0, mode);
      const room = this.createInternalRoom(chosen[0], mode, nowMs);
      for (const pid of chosen) {
        const s = this.sessions.get(pid);
        if (!s) continue;
        this.addPlayerToRoom(room, s, nowMs);
      }
      // Auto-ready matched players & start countdown
      for (const rp of room.players.values()) {
        rp.ready = true;
      }
      this.maybeStartCountdown(room, nowMs);
      return { matchedRoom: this.toRoomSnapshot(room, nowMs) };
    }

    return {
      queuedMode: mode,
      queuedCount: q.length,
    };
  }

  public removeFromQueues(playerId: string): MatchSize | null {
    for (const mode of [2, 4] as MatchSize[]) {
      const idx = this.queues[mode].indexOf(playerId);
      if (idx !== -1) {
        this.queues[mode].splice(idx, 1);
        return mode;
      }
    }
    return null;
  }

  public getQueuePlayerIds(mode: MatchSize): string[] {
    return [...this.queues[mode]];
  }

  public createRoom(
    socketId: string,
    maxPlayers: MatchSize,
    bikeId: unknown,
    riderStyle: unknown,
    nickname: unknown,
    nowMs = Date.now()
  ): { error?: string; room?: RoomSnapshot } {
    const session = this.getSessionBySocket(socketId);
    if (!session) return { error: 'Player session not initialized.' };
    if (maxPlayers !== 2 && maxPlayers !== 4) return { error: 'Room capacity must be 2 or 4.' };
    if (session.roomCode) return { error: 'Already in a room.' };
    if (this.rooms.size >= MAX_ROOMS) return { error: 'Server room capacity reached. Try again shortly.' };

    this.removeFromQueues(session.playerId);
    session.bikeId = sanitizeBike(bikeId);
    session.riderStyle = sanitizeRider(riderStyle);
    session.nickname = sanitizeNickname(nickname, session.playerId);

    const room = this.createInternalRoom(session.playerId, maxPlayers, nowMs);
    this.addPlayerToRoom(room, session, nowMs);
    return { room: this.toRoomSnapshot(room, nowMs) };
  }

  public joinRoom(
    socketId: string,
    roomCodeRaw: unknown,
    bikeId: unknown,
    riderStyle: unknown,
    nickname: unknown,
    nowMs = Date.now()
  ): { error?: string; room?: RoomSnapshot } {
    const session = this.getSessionBySocket(socketId);
    if (!session) return { error: 'Player session not initialized.' };
    if (session.roomCode) return { error: 'Leave your current room first.' };

    const code = typeof roomCodeRaw === 'string' ? roomCodeRaw.trim().toUpperCase() : '';
    if (!ROOM_CODE_REGEX.test(code)) return { error: 'Invalid room code format.' };
    const room = this.rooms.get(code);
    if (!room) return { error: `Room "${code}" does not exist.` };
    if (room.phase !== 'lobby') return { error: 'Race has already started in this room.' };
    if (room.players.size >= room.maxPlayers) return { error: 'Room is full.' };

    this.removeFromQueues(session.playerId);
    session.bikeId = sanitizeBike(bikeId);
    session.riderStyle = sanitizeRider(riderStyle);
    session.nickname = sanitizeNickname(nickname, session.playerId);

    this.addPlayerToRoom(room, session, nowMs);
    return { room: this.toRoomSnapshot(room, nowMs) };
  }

  public leaveRoom(socketId: string): { roomCode: string | null; roomSnapshot: RoomSnapshot | null } {
    const session = this.getSessionBySocket(socketId);
    if (!session || !session.roomCode) return { roomCode: null, roomSnapshot: null };

    const code = session.roomCode;
    const room = this.rooms.get(code);
    session.roomCode = null;
    if (!room) return { roomCode: code, roomSnapshot: null };

    room.players.delete(session.playerId);
    if (room.players.size === 0) {
      this.rooms.delete(code);
      return { roomCode: code, roomSnapshot: null };
    }

    if (room.hostPlayerId === session.playerId) {
      const nextHost = room.players.keys().next().value;
      if (nextHost) room.hostPlayerId = nextHost;
    }

    return { roomCode: code, roomSnapshot: this.toRoomSnapshot(room, Date.now()) };
  }

  public setReady(
    socketId: string,
    ready: boolean,
    nowMs = Date.now()
  ): { error?: string; room?: RoomSnapshot } {
    const session = this.getSessionBySocket(socketId);
    if (!session || !session.roomCode) return { error: 'Not inside an active room.' };
    const room = this.rooms.get(session.roomCode);
    const rp = room?.players.get(session.playerId);
    if (!room || !rp) return { error: 'Room membership invalid.' };
    if (room.phase !== 'lobby') return { error: 'Cannot change ready state after countdown.' };

    rp.ready = Boolean(ready);
    this.maybeStartCountdown(room, nowMs);
    return { room: this.toRoomSnapshot(room, nowMs) };
  }

  public updateBikeAppearance(
    socketId: string,
    bikeId: unknown,
    riderStyle: unknown
  ): { error?: string; room?: RoomSnapshot } {
    const session = this.getSessionBySocket(socketId);
    if (!session || !session.roomCode) return { error: 'Not inside an active room.' };
    const room = this.rooms.get(session.roomCode);
    const rp = room?.players.get(session.playerId);
    if (!room || !rp) return { error: 'Room membership invalid.' };
    if (room.phase !== 'lobby') return { error: 'Cannot swap bike after race start.' };

    session.bikeId = sanitizeBike(bikeId);
    session.riderStyle = sanitizeRider(riderStyle);
    rp.bikeId = session.bikeId;
    rp.riderStyle = session.riderStyle;
    return { room: this.toRoomSnapshot(room, Date.now()) };
  }

  /**
   * Server validates room membership, racing phase, and physical speed/distance plausibility.
   */
  public applyMotionUpdate(
    socketId: string,
    raw: Partial<CompactClientMotionState>,
    nowMs = Date.now()
  ): void {
    const session = this.getSessionBySocket(socketId);
    if (!session || !session.roomCode) return;
    const room = this.rooms.get(session.roomCode);
    if (!room || room.phase !== 'racing') return;
    const rp = room.players.get(session.playerId);
    if (!rp) return;

    const dtSec = Math.max(0.016, (nowMs - rp.lastMotionServerMs) / 1000);
    const maxAdvanceM = MAX_PLAUSIBLE_SPEED_MPS * dtSec + 8; // network jitter buffer
    const rawDist = typeof raw.d === 'number' && Number.isFinite(raw.d) ? raw.d : rp.lastMotion.d;
    const clampedDist = clamp(rawDist, rp.lastMotion.d - 2, Math.min(room.raceLengthM + 20, rp.lastMotion.d + maxAdvanceM));

    const rawSpeed = typeof raw.v === 'number' && Number.isFinite(raw.v) ? raw.v : rp.lastMotion.v;
    const clampedSpeed = clamp(rawSpeed, 0, MAX_PLAUSIBLE_SPEED_MPS);
    const speedKmh = Math.round(clampedSpeed * 3.6);
    if (speedKmh > rp.topSpeedKmh) rp.topSpeedKmh = speedKmh;

    const wheelieScore =
      typeof raw.ws === 'number' && Number.isFinite(raw.ws) ? Math.max(rp.wheelieScore, Math.round(raw.ws)) : rp.wheelieScore;
    rp.wheelieScore = wheelieScore;

    const clientFlags = typeof raw.f === 'number' ? raw.f & 0b1011 : 0;
    rp.lastMotion = {
      d: Math.round(clampedDist * 100) / 100,
      v: Math.round(clampedSpeed * 100) / 100,
      l: Math.round(clamp(typeof raw.l === 'number' && Number.isFinite(raw.l) ? raw.l : rp.lastMotion.l, 0, 3) * 100) / 100,
      w: Math.round(clamp(typeof raw.w === 'number' && Number.isFinite(raw.w) ? raw.w : 0, 0, 45) * 10) / 10,
      p: Math.round(clamp(typeof raw.p === 'number' && Number.isFinite(raw.p) ? raw.p : 0, -10, 10) * 10) / 10,
      s: Math.round(clamp(typeof raw.s === 'number' && Number.isFinite(raw.s) ? raw.s : 0, -45, 45) * 10) / 10,
      t: Math.round(clamp(typeof raw.t === 'number' && Number.isFinite(raw.t) ? raw.t : 0, 0, 1) * 100) / 100,
      b: Math.round(clamp(typeof raw.b === 'number' && Number.isFinite(raw.b) ? raw.b : 0, 0, 1) * 100) / 100,
      f: clientFlags | (rp.finished ? MOTION_FLAG_FINISHED : 0),
      ws: wheelieScore,
      ts: nowMs,
    };
    rp.lastMotionServerMs = nowMs;

    // Server authoritative finish detection
    if (clampedDist >= room.raceLengthM && !rp.finished && room.raceStartServerMs) {
      rp.finished = true;
      rp.finishTimeSec = Math.round(((nowMs - room.raceStartServerMs) / 1000) * 100) / 100;
      rp.lastMotion.f |= MOTION_FLAG_FINISHED;
    }
  }

  public handleFinishClaim(
    socketId: string,
    payload: { topSpeedKmh?: unknown; wheelieScore?: unknown },
    nowMs = Date.now()
  ): { roomCode: string; results: MultiplayerStanding[] } | null {
    const session = this.getSessionBySocket(socketId);
    if (!session || !session.roomCode) return null;
    const room = this.rooms.get(session.roomCode);
    if (!room || room.phase !== 'racing' || !room.raceStartServerMs) return null;
    const rp = room.players.get(session.playerId);
    if (!rp) return null;

    // Server validates distance plausibility before accepting finish
    if (rp.lastMotion.d < room.raceLengthM - 45) {
      return null;
    }

    if (!rp.finished) {
      rp.finished = true;
      rp.finishTimeSec = Math.round(((nowMs - room.raceStartServerMs) / 1000) * 100) / 100;
      rp.lastMotion.f |= MOTION_FLAG_FINISHED;
    }

    if (typeof payload.topSpeedKmh === 'number' && Number.isFinite(payload.topSpeedKmh)) {
      rp.topSpeedKmh = Math.min(245, Math.max(rp.topSpeedKmh, Math.round(payload.topSpeedKmh)));
    }
    if (typeof payload.wheelieScore === 'number' && Number.isFinite(payload.wheelieScore)) {
      rp.wheelieScore = Math.max(rp.wheelieScore, Math.round(payload.wheelieScore));
    }

    const activePlayers = Array.from(room.players.values());
    const allDone = activePlayers.every((p) => p.finished || !p.connected);
    if (allDone) {
      room.phase = 'finished';
      return {
        roomCode: room.roomCode,
        results: this.computeStandings(room),
      };
    }

    return null;
  }

  /**
   * Periodic lifecycle tick (countdown transitions, grace-period cleanup, snapshots).
   */
  public stepRooms(nowMs = Date.now()): {
    countdownUpdates: { roomCode: string; secondsLeft: number; startAtServerMs: number }[];
    startedRooms: { roomCode: string; startAtServerMs: number; raceLengthM: number; players: RoomPlayerInfo[] }[];
    snapshots: { roomCode: string; serverTimeMs: number; tick: number; racers: CompactServerRacerState[] }[];
    finishedRooms: { roomCode: string; standings: MultiplayerStanding[] }[];
    updatedLobbyRooms: RoomSnapshot[];
  } {
    const countdownUpdates: { roomCode: string; secondsLeft: number; startAtServerMs: number }[] = [];
    const startedRooms: { roomCode: string; startAtServerMs: number; raceLengthM: number; players: RoomPlayerInfo[] }[] = [];
    const snapshots: { roomCode: string; serverTimeMs: number; tick: number; racers: CompactServerRacerState[] }[] = [];
    const finishedRooms: { roomCode: string; standings: MultiplayerStanding[] }[] = [];
    const updatedLobbyRooms: RoomSnapshot[] = [];

    for (const [code, room] of this.rooms.entries()) {
      // Remove disconnected players past reconnect grace period
      let removedAny = false;
      for (const [pid, rp] of room.players.entries()) {
        const s = this.sessions.get(pid);
        if (!rp.connected && s?.disconnectedAtMs && nowMs - s.disconnectedAtMs > RECONNECT_GRACE_MS) {
          room.players.delete(pid);
          s.roomCode = null;
          removedAny = true;
        }
      }
      if (room.players.size === 0) {
        this.rooms.delete(code);
        continue;
      }
      if (removedAny && room.phase === 'lobby') {
        if (!room.players.has(room.hostPlayerId)) {
          const next = room.players.keys().next().value;
          if (next) room.hostPlayerId = next;
        }
        updatedLobbyRooms.push(this.toRoomSnapshot(room, nowMs));
      }

      if (room.phase === 'countdown' && room.countdownEndMs !== null) {
        const msLeft = room.countdownEndMs - nowMs;
        if (msLeft <= 0) {
          room.phase = 'racing';
          room.raceStartServerMs = nowMs;
          room.countdownEndMs = null;
          room.lastEmittedCountdownSec = null;
          for (const rp of room.players.values()) {
            rp.lastMotionServerMs = nowMs;
          }
          startedRooms.push({
            roomCode: code,
            startAtServerMs: nowMs,
            raceLengthM: room.raceLengthM,
            players: Array.from(room.players.values()).map((p) => this.toPlayerInfo(p)),
          });
        } else {
          const sec = Math.ceil(msLeft / 1000);
          if (room.lastEmittedCountdownSec !== sec) {
            room.lastEmittedCountdownSec = sec;
            countdownUpdates.push({
              roomCode: code,
              secondsLeft: sec,
              startAtServerMs: room.countdownEndMs,
            });
          }
        }
      } else if (room.phase === 'racing') {
        room.tick++;
        const racers: CompactServerRacerState[] = Array.from(room.players.values()).map((rp) => ({
          id: rp.playerId,
          ...rp.lastMotion,
        }));
        snapshots.push({
          roomCode: code,
          serverTimeMs: nowMs,
          tick: room.tick,
          racers,
        });

        const players = Array.from(room.players.values());
        if (players.some((p) => p.finished) && players.every((p) => p.finished || !p.connected)) {
          room.phase = 'finished';
          finishedRooms.push({
            roomCode: code,
            standings: this.computeStandings(room),
          });
        }
      }
    }

    return { countdownUpdates, startedRooms, snapshots, finishedRooms, updatedLobbyRooms };
  }

  public getRoomSnapshot(roomCode: string, nowMs = Date.now()): RoomSnapshot | null {
    const room = this.rooms.get(roomCode);
    return room ? this.toRoomSnapshot(room, nowMs) : null;
  }

  public getRoomResults(roomCode: string): MultiplayerStanding[] | null {
    const room = this.rooms.get(roomCode);
    if (!room || room.phase !== 'finished') return null;
    return this.computeStandings(room);
  }

  private createInternalRoom(hostPlayerId: string, maxPlayers: MatchSize, _nowMs: number): InternalRoom {
    let code = '';
    do {
      code = `DZ${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    } while (this.rooms.has(code));

    const room: InternalRoom = {
      roomCode: code,
      hostPlayerId,
      maxPlayers,
      phase: 'lobby',
      raceLengthM: MP_RACE_LENGTH_M,
      countdownEndMs: null,
      lastEmittedCountdownSec: null,
      raceStartServerMs: null,
      tick: 0,
      players: new Map(),
    };
    this.rooms.set(code, room);
    return room;
  }

  private addPlayerToRoom(room: InternalRoom, session: ServerSession, nowMs: number): void {
    const usedSlots = new Set(Array.from(room.players.values()).map((p) => p.laneSlot));
    let laneSlot = 0;
    while (usedSlots.has(laneSlot) && laneSlot < 3) laneSlot++;

    session.roomCode = room.roomCode;
    room.players.set(session.playerId, {
      playerId: session.playerId,
      nickname: session.nickname,
      bikeId: session.bikeId,
      riderStyle: session.riderStyle,
      laneSlot,
      ready: false,
      connected: true,
      finished: false,
      finishTimeSec: null,
      topSpeedKmh: 0,
      wheelieScore: 0,
      lastMotion: {
        d: 0,
        v: 0,
        l: laneSlot,
        w: 0,
        p: 0,
        s: 0,
        t: 0,
        b: 0,
        f: 0,
        ws: 0,
        ts: nowMs,
      },
      lastMotionServerMs: nowMs,
    });
  }

  private maybeStartCountdown(room: InternalRoom, nowMs: number): void {
    if (room.phase !== 'lobby') return;
    const players = Array.from(room.players.values());
    if (players.length >= 2 && players.every((p) => p.ready)) {
      room.phase = 'countdown';
      room.countdownEndMs = nowMs + COUNTDOWN_DURATION_MS;
      room.lastEmittedCountdownSec = null;
    }
  }

  private toPlayerInfo(p: InternalRoomPlayer): RoomPlayerInfo {
    return {
      playerId: p.playerId,
      nickname: p.nickname,
      bikeId: p.bikeId,
      riderStyle: p.riderStyle,
      laneSlot: p.laneSlot,
      ready: p.ready,
      connected: p.connected,
      finished: p.finished,
      finishTimeSec: p.finishTimeSec,
    };
  }

  private toRoomSnapshot(room: InternalRoom, nowMs: number): RoomSnapshot {
    return {
      roomCode: room.roomCode,
      hostPlayerId: room.hostPlayerId,
      maxPlayers: room.maxPlayers,
      phase: room.phase,
      raceLengthM: room.raceLengthM,
      countdownSec:
        room.countdownEndMs !== null ? Math.max(0, Math.ceil((room.countdownEndMs - nowMs) / 1000)) : null,
      raceStartServerMs: room.raceStartServerMs,
      players: Array.from(room.players.values()).map((p) => this.toPlayerInfo(p)),
    };
  }

  private computeStandings(room: InternalRoom): MultiplayerStanding[] {
    const sorted = Array.from(room.players.values()).sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishTimeSec ?? 9999) - (b.finishTimeSec ?? 9999);
      }
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.lastMotion.d - a.lastMotion.d;
    });

    return sorted.map((p, idx) => ({
      placement: idx + 1,
      playerId: p.playerId,
      nickname: p.nickname,
      bikeId: p.bikeId,
      riderStyle: p.riderStyle,
      distanceM: p.lastMotion.d,
      timeSec: p.finishTimeSec,
      topSpeedKmh: p.topSpeedKmh,
      wheelieScore: p.wheelieScore,
      disconnected: !p.connected,
    }));
  }
}
