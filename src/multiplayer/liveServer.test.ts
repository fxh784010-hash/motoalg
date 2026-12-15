import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { io, type Socket } from 'socket.io-client';
import { computeEngineMix, AUDIO_PROFILES, resolveAudioProfileId } from '../game/audioProfiles';
import { createInitialPlayerRaceState } from '../game/physics';
import {
  MP_EVENTS,
  MP_INTERPOLATION_DELAY_MS,
  MP_RACE_LENGTH_M,
  type MatchmakingStatusPayload,
  type RaceCountdownPayload,
  type RaceResultsBroadcast,
  type RaceSnapshotBroadcast,
  type RaceStartPayload,
  type RoomSnapshot,
  type SessionWelcomePayload,
} from './protocol';
import { packMotionState, RemoteSyncInterpolator } from './sync';

const TEST_PORT = 3947;
const SERVER_URL = `http://127.0.0.1:${TEST_PORT}`;

function waitForEvent<T>(socket: Socket, event: string, predicate?: (data: T) => boolean, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for Socket.IO event "${event}"`));
    }, timeoutMs);

    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };

    socket.on(event, handler);
  });
}

async function startBuiltServer(): Promise<() => Promise<void>> {
  const serverEntry = path.resolve(process.cwd(), 'server-multiplayer/dist/server.js');
  const child = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      CLIENT_ORIGINS: '*',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // Wait until HTTP /health responds
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${SERVER_URL}/health`);
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean };
        if (json.ok) break;
      }
    } catch {
      // keep polling briefly
    }
    await new Promise((r) => setTimeout(r, 80));
  }

  const healthRes = await fetch(`${SERVER_URL}/health`);
  assert.equal(healthRes.ok, true);

  return async () => {
    child.kill('SIGTERM');
    await Promise.race([
      once(child, 'exit'),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  };
}

async function connectPlayer(playerId: string, nickname: string, bikeId: 'driver_rr' | 'driver_sport' | 'tmax', sessionToken?: string): Promise<{ socket: Socket; welcome: SessionWelcomePayload }> {
  const socket = io(SERVER_URL, {
    transports: ['websocket'],
    reconnection: false,
  });
  await waitForEvent(socket, 'connect');
  const welcomePromise = waitForEvent<SessionWelcomePayload>(socket, MP_EVENTS.SESSION_WELCOME);
  socket.emit(MP_EVENTS.PLAYER_HELLO, {
    playerId,
    nickname,
    sessionToken: sessionToken ?? null,
    bikeId,
    riderStyle: 'track_blue',
  });
  const welcome = await welcomePromise;
  return { socket, welcome };
}

test('built Socket.IO server handles 2P matchmaking, cancellation, countdown, 20Hz motion sync, remote audio telemetry, and race results', async () => {
  const stopServer = await startBuiltServer();
  const sockets: Socket[] = [];

  try {
    const a = await connectPlayer('live-p1', 'Amine', 'driver_rr');
    const b = await connectPlayer('live-p2', 'Karim', 'tmax');
    sockets.push(a.socket, b.socket);

    // 1. Test Matchmaking + Cancellation
    const queuedPromise = waitForEvent<MatchmakingStatusPayload>(
      a.socket,
      MP_EVENTS.MATCHMAKING_STATUS,
      (s) => s.searching && s.mode === 2 && s.queuedCount === 1
    );
    a.socket.emit(MP_EVENTS.MATCHMAKING_JOIN, {
      mode: 2,
      bikeId: 'driver_rr',
      riderStyle: 'track_blue',
      nickname: 'Amine',
    });
    await queuedPromise;

    const cancelledPromise = waitForEvent<MatchmakingStatusPayload>(
      a.socket,
      MP_EVENTS.MATCHMAKING_STATUS,
      (s) => !s.searching
    );
    a.socket.emit(MP_EVENTS.MATCHMAKING_LEAVE, {});
    await cancelledPromise;

    // 2. Test 2P Automatic Matchmaking -> Countdown -> Start
    const roomA = waitForEvent<RoomSnapshot>(a.socket, MP_EVENTS.ROOM_STATE, (r) => r.players.length === 2);
    const countdownA = waitForEvent<RaceCountdownPayload>(a.socket, MP_EVENTS.RACE_COUNTDOWN);
    const startA = waitForEvent<RaceStartPayload>(a.socket, MP_EVENTS.RACE_START);
    const startB = waitForEvent<RaceStartPayload>(b.socket, MP_EVENTS.RACE_START);

    a.socket.emit(MP_EVENTS.MATCHMAKING_JOIN, {
      mode: 2,
      bikeId: 'driver_rr',
      riderStyle: 'track_blue',
      nickname: 'Amine',
    });
    b.socket.emit(MP_EVENTS.MATCHMAKING_JOIN, {
      mode: 2,
      bikeId: 'tmax',
      riderStyle: 'track_black',
      nickname: 'Karim',
    });

    const matchedRoom = await roomA;
    assert.equal(matchedRoom.maxPlayers, 2);
    const cd = await countdownA;
    assert.ok(cd.secondsLeft >= 1 && cd.secondsLeft <= 3);

    const [startedA, startedB] = await Promise.all([startA, startB]);
    assert.equal(startedA.roomCode, startedB.roomCode);
    assert.equal(startedA.raceLengthM, MP_RACE_LENGTH_M);

    // 3. Test Motion Telemetry -> Server Broadcast -> RemoteSyncInterpolator & Local Audio Profile
    const interpB = new RemoteSyncInterpolator();
    for (const p of startedB.players) {
      if (p.playerId !== 'live-p2') {
        interpB.setRacerMeta(p.playerId, p.nickname, p.bikeId, p.riderStyle);
      }
    }

    const playerState = createInitialPlayerRaceState();
    playerState.distanceM = 5.4;
    playerState.speedMps = 35;
    playerState.lanePos = 1.2;
    playerState.wheelieAngle = 18;
    playerState.isWheelie = true;

    const snapPromise1 = waitForEvent<RaceSnapshotBroadcast>(
      b.socket,
      MP_EVENTS.RACE_SNAPSHOT,
      (s) => s.racers.some((r) => r.id === 'live-p1' && r.d >= 5)
    );
    a.socket.emit(MP_EVENTS.RACE_STATE, packMotionState(playerState, 1, 0, Date.now()));
    const snap1 = await snapPromise1;

    await new Promise((r) => setTimeout(r, 80));
    playerState.distanceM = 8.4;
    const snapPromise2 = waitForEvent<RaceSnapshotBroadcast>(
      b.socket,
      MP_EVENTS.RACE_SNAPSHOT,
      (s) => s.racers.some((r) => r.id === 'live-p1' && r.d >= 8)
    );
    a.socket.emit(MP_EVENTS.RACE_STATE, packMotionState(playerState, 1, 0, Date.now()));
    const snap2 = await snapPromise2;

    for (const r of snap1.racers) {
      if (r.id !== 'live-p2') interpB.pushSnapshot(snap1.serverTimeMs, r);
    }
    for (const r of snap2.racers) {
      if (r.id !== 'live-p2') interpB.pushSnapshot(snap2.serverTimeMs, r);
    }

    const midServerTime = Math.round((snap1.serverTimeMs + snap2.serverTimeMs) / 2);
    const decoded = interpB.sampleAll(midServerTime + MP_INTERPOLATION_DELAY_MS, 1 / 60);
    assert.equal(decoded.length, 1);
    assert.equal(decoded[0].bikeId, 'driver_rr');
    assert.equal(decoded[0].isWheelie, true);
    assert.ok(decoded[0].distanceM >= 5 && decoded[0].distanceM <= 9);

    // Verify remote audio profile/DSP synthesis inputs derive cleanly from synchronized telemetry
    const remoteProfile = AUDIO_PROFILES[resolveAudioProfileId(decoded[0].bikeId, 'auto')];
    const remoteMix = computeEngineMix(remoteProfile, {
      speedKmh: decoded[0].speedKmh,
      maxSpeedKmh: 170,
      throttle: decoded[0].throttle,
      brakePressure: decoded[0].brakePressure,
      isWheelie: decoded[0].isWheelie,
    });
    assert.ok(remoteMix.rpmNormalized > 0.4);
    assert.ok(remoteMix.accelGain > 0);

    // 4. Test Room Creation, Joining, Bike Swap, Disconnect & Reconnection Recovery
    const c1 = await connectPlayer('room-host', 'HostDz', 'driver_rr');
    const c2 = await connectPlayer('room-guest', 'GuestDz', 'driver_sport');
    sockets.push(c1.socket, c2.socket);

    const createdP = waitForEvent<RoomSnapshot>(c1.socket, MP_EVENTS.ROOM_STATE);
    c1.socket.emit(MP_EVENTS.ROOM_CREATE, {
      maxPlayers: 4,
      bikeId: 'driver_rr',
      riderStyle: 'track_blue',
      nickname: 'HostDz',
    });
    const createdRoom = await createdP;

    const joinedP = waitForEvent<RoomSnapshot>(c1.socket, MP_EVENTS.ROOM_STATE, (r) => r.players.length === 2);
    c2.socket.emit(MP_EVENTS.ROOM_JOIN, {
      roomCode: createdRoom.roomCode,
      bikeId: 'driver_sport',
      riderStyle: 'vest_blue',
      nickname: 'GuestDz',
    });
    await joinedP;

    const bikeSyncP = waitForEvent<RoomSnapshot>(
      c1.socket,
      MP_EVENTS.ROOM_STATE,
      (r) => r.players.some((p) => p.playerId === 'room-guest' && p.bikeId === 'tmax')
    );
    c2.socket.emit(MP_EVENTS.ROOM_BIKE, { bikeId: 'tmax', riderStyle: 'track_black' });
    await bikeSyncP;

    const disconnectSeen = waitForEvent<RoomSnapshot>(
      c2.socket,
      MP_EVENTS.ROOM_STATE,
      (r) => r.players.some((p) => p.playerId === 'room-host' && !p.connected)
    );
    c1.socket.disconnect();
    await disconnectSeen;

    const c1Reconnected = await connectPlayer('room-host', 'HostDz', 'driver_rr', c1.welcome.sessionToken);
    sockets.push(c1Reconnected.socket);
    assert.equal(c1Reconnected.welcome.activeRoom?.roomCode, createdRoom.roomCode);
    assert.equal(
      c1Reconnected.welcome.activeRoom?.players.find((p) => p.playerId === 'room-host')?.connected,
      true
    );

    // Anti-cheat check: teleporting straight to 3000m in one packet is clamped and finish claim is ignored
    let falseResults = false;
    a.socket.once(MP_EVENTS.RACE_RESULTS, () => {
      falseResults = true;
    });
    playerState.distanceM = MP_RACE_LENGTH_M;
    a.socket.emit(MP_EVENTS.RACE_STATE, packMotionState(playerState, 1, 0, Date.now()));
    b.socket.emit(MP_EVENTS.RACE_STATE, packMotionState(playerState, 1, 0, Date.now()));
    a.socket.emit(MP_EVENTS.RACE_FINISH_CLAIM, { timeSec: 1.0, topSpeedKmh: 165, wheelieScore: 220 });
    b.socket.emit(MP_EVENTS.RACE_FINISH_CLAIM, { timeSec: 1.1, topSpeedKmh: 162, wheelieScore: 140 });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(falseResults, false);
  } finally {
    for (const s of sockets) {
      if (s.connected) s.disconnect();
    }
    await stopServer();
  }
});
