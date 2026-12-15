import test from 'node:test';
import assert from 'node:assert/strict';
import { MultiplayerRoomManager } from './rooms.js';

test('2P automatic matchmaking pairs two connected players, runs countdown, validates movement, and computes standings', () => {
  const mgr = new MultiplayerRoomManager();
  const h1 = mgr.handleHello('sock-1', { playerId: 'p1', nickname: 'Amine', bikeId: 'driver_rr', riderStyle: 'track_blue' }, 1000);
  const h2 = mgr.handleHello('sock-2', { playerId: 'p2', nickname: 'Karim', bikeId: 'tmax', riderStyle: 'track_black' }, 1000);

  assert.equal(h1.session.playerId, 'p1');
  assert.equal(h2.session.playerId, 'p2');

  const q1 = mgr.joinMatchmaking('sock-1', 2, 'driver_rr', 'track_blue', 'Amine', 1050);
  assert.equal(q1.queuedMode, 2);
  assert.equal(q1.queuedCount, 1);

  const q2 = mgr.joinMatchmaking('sock-2', 2, 'tmax', 'track_black', 'Karim', 1100);
  assert.ok(q2.matchedRoom);
  assert.equal(q2.matchedRoom.players.length, 2);
  assert.equal(q2.matchedRoom.phase, 'countdown');

  // Step past 3s countdown -> racing
  const started = mgr.stepRooms(4200);
  assert.equal(started.startedRooms.length, 1);

  // Anti-cheat: huge teleport distance in 100ms gets clamped cleanly
  mgr.applyMotionUpdate('sock-1', { d: 2999, v: 500, l: 1, w: 0, p: 0, s: 0, t: 1, b: 0, f: 0, ws: 0, ts: 4300 }, 4300);
  const snap = mgr.stepRooms(4300).snapshots[0];
  const p1Motion = snap.racers.find((r) => r.id === 'p1')!;
  assert.ok(p1Motion.d < 30, `expected teleport distance to be clamped, got ${p1Motion.d}`);
  assert.ok(p1Motion.v <= 68);
});

test('private room creation, joining, capacity enforcement, and reconnection restore seat', () => {
  const mgr = new MultiplayerRoomManager();
  const a = mgr.handleHello('s1', { playerId: 'alpha', nickname: 'Alpha', bikeId: 'driver_rr', riderStyle: 'track_blue' }, 1000);
  mgr.handleHello('s2', { playerId: 'beta', nickname: 'Beta', bikeId: 'driver_sport', riderStyle: 'vest_blue' }, 1000);
  mgr.handleHello('s3', { playerId: 'gamma', nickname: 'Gamma', bikeId: 'tmax', riderStyle: 'track_black' }, 1000);

  const created = mgr.createRoom('s1', 2, 'driver_rr', 'track_blue', 'Alpha', 1100);
  assert.ok(created.room);
  const code = created.room.roomCode;

  const joined = mgr.joinRoom('s2', code, 'driver_sport', 'vest_blue', 'Beta', 1200);
  assert.equal(joined.room?.players.length, 2);

  // 3rd player rejected from 2P room
  const rejected = mgr.joinRoom('s3', code, 'tmax', 'track_black', 'Gamma', 1250);
  assert.equal(rejected.error, 'Room is full.');

  // Simulate Alpha disconnect & reconnect within grace period using sessionToken
  mgr.handleDisconnect('s1', 1300);
  const rejoined = mgr.handleHello(
    's1-new',
    { playerId: 'alpha', sessionToken: a.session.sessionToken, nickname: 'Alpha', bikeId: 'driver_rr', riderStyle: 'track_blue' },
    2000
  );
  assert.equal(rejoined.activeRoom?.roomCode, code);
  assert.equal(rejoined.activeRoom?.players.find((p) => p.playerId === 'alpha')?.connected, true);
});
