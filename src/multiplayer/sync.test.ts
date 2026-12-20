import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPlayerRaceState } from '../game/physics';
import {
  MOTION_FLAG_ARRESTED,
  MOTION_FLAG_BRAKING,
  MOTION_FLAG_BURNOUT,
  MOTION_FLAG_FINISHED,
  MOTION_FLAG_WHEELIE,
  MP_INTERPOLATION_DELAY_MS,
  MP_STATE_SEND_INTERVAL_MS,
} from './protocol';
import {
  packMotionState,
  RemoteSyncInterpolator,
  ServerClockSync,
  shouldSendMotionUpdate,
} from './sync';

test('packMotionState quantizes fields and packs wheelie/brake/finish bitflags compactly', () => {
  const player = createInitialPlayerRaceState();
  player.distanceM = 142.3456;
  player.speedMps = 38.789;
  player.lanePos = 1.75;
  player.wheelieAngle = 26.44;
  player.isWheelie = true;
  player.isBraking = false;

  const packed = packMotionState(player, 0.92, 0, 5000);
  assert.equal(packed.d, 142.35);
  assert.equal(packed.v, 38.79);
  assert.equal(packed.l, 1.75);
  assert.equal(packed.w, 26.4);
  assert.equal(packed.f & MOTION_FLAG_WHEELIE, MOTION_FLAG_WHEELIE);
  assert.equal(packed.f & MOTION_FLAG_BRAKING, 0);
  assert.equal(packed.f & MOTION_FLAG_FINISHED, 0);

  player.distanceM = 3005;
  player.isWheelie = false;
  player.isBraking = true;
  const finishPacked = packMotionState(player, 0, 0.85, 5020);
  assert.equal(finishPacked.f & MOTION_FLAG_BRAKING, MOTION_FLAG_BRAKING);
  assert.equal(finishPacked.f & MOTION_FLAG_FINISHED, MOTION_FLAG_FINISHED);
  assert.equal(shouldSendMotionUpdate(packed, finishPacked, 5020, 5000), true);
  assert.equal(
    shouldSendMotionUpdate(packed, { ...packed, ts: 5010 }, 5010, 5000),
    false
  );
  assert.equal(
    shouldSendMotionUpdate(
      packed,
      { ...packed, ts: 5000 + MP_STATE_SEND_INTERVAL_MS },
      5000 + MP_STATE_SEND_INTERVAL_MS,
      5000
    ),
    true
  );
});

test('RemoteSyncInterpolator smoothly interpolates between snapshots and bounds extrapolation', () => {
  const interp = new RemoteSyncInterpolator();
  interp.setRacerMeta('p2', 'Karim', 'tmax', 'track_black');

  interp.pushSnapshot(1000, {
    id: 'p2',
    d: 100,
    v: 30,
    l: 1,
    w: 0,
    p: 0,
    s: 0,
    t: 1,
    b: 0,
    f: 0,
    ws: 0,
    ts: 1000,
  });
  interp.pushSnapshot(1100, {
    id: 'p2',
    d: 110,
    v: 40,
    l: 2,
    w: 20,
    p: 2,
    s: 10,
    t: 1,
    b: 0,
    f: MOTION_FLAG_WHEELIE,
    ws: 15,
    ts: 1100,
  });

  // Midpoint renderTime = 1050 => estimatedServerTimeMs = 1050 + INTERP_DELAY
  const mid = interp.sampleAll(1050 + MP_INTERPOLATION_DELAY_MS, 1 / 60)[0];
  assert.ok(Math.abs(mid.distanceM - 105) < 0.01);
  assert.ok(Math.abs(mid.lanePos - 1.5) < 0.01);
  assert.ok(Math.abs(mid.wheelieAngle - 10) < 0.1);
  assert.equal(mid.bikeId, 'tmax');
  assert.equal(mid.nickname, 'Karim');

  // Extrapolation bounded to <= 240ms even if network stalls for 2 seconds
  const stalled = interp.sampleAll(3100 + MP_INTERPOLATION_DELAY_MS, 1 / 60)[0];
  assert.ok(stalled.distanceM <= 110 + 40 * 0.24 + 0.01);

  // Burnout state keeps front wheel still at speed 0 while spinning rear wheel
  const boInterp = new RemoteSyncInterpolator();
  boInterp.setRacerMeta('p3', 'Sofiane', 'driver_rr', 'track_blue');
  boInterp.pushSnapshot(2000, {
    id: 'p3',
    d: 50,
    v: 0,
    l: 2,
    w: 0,
    p: 0,
    s: 0,
    t: 0.9,
    b: 0.85,
    f: MOTION_FLAG_BURNOUT | MOTION_FLAG_BRAKING,
    ws: 0,
    ts: 2000,
  });
  const bo = boInterp.sampleAll(2000 + MP_INTERPOLATION_DELAY_MS, 0.1)[0];
  assert.equal(bo.isBurnout, true);
  assert.equal(bo.wheelSpinRad, 0);
  assert.ok(bo.rearWheelSpinRad > 0);
});

test('ServerClockSync tracks server clock offset smoothly', () => {
  const clock = new ServerClockSync();
  clock.observe(2000, 1000); // +1000ms offset
  assert.equal(clock.nowServerMs(1500), 2500);
});

test('MOTION_FLAG_ARRESTED packs and decodes cleanly across RemoteSyncInterpolator', () => {
  const player = createInitialPlayerRaceState();
  const packed = packMotionState(player, 0, 0, 3000, true);
  assert.equal(packed.f & MOTION_FLAG_ARRESTED, MOTION_FLAG_ARRESTED);

  const interp = new RemoteSyncInterpolator();
  interp.setRacerMeta('p9', 'Amine', 'tmax', 'track_blue');
  interp.pushSnapshot(3000, { id: 'p9', ...packed });
  const sample = interp.sampleAll(3000 + MP_INTERPOLATION_DELAY_MS, 1 / 60)[0];
  assert.equal(sample.arrested, true);
});

