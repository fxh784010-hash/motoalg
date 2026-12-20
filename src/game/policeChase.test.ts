import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPlayerRaceState } from './physics';
import {
  BUST_LOW_SPEED_SEC,
  checkAiRaceCollisions,
  checkBustedCondition,
  checkChaseCollisions,
  checkRemoteRaceCollisions,
  computeBailCostDa,
  CRASH_DURATION_SEC,
  createIdleCrashState,
  createInitialChaseState,
  FIRST_SENTENCE_SEC,
  formatCountdown,
  formatPrisonShort,
  getSentenceSeconds,
  hashRoomSeed,
  POLICE_TOP_SPEED_KMH,
  POLICE_TRIGGER_MAX_RATIO,
  POLICE_TRIGGER_MIN_RATIO,
  REPEAT_SENTENCE_SEC,
  rollPoliceEvent,
  stepCrashPhysics,
  stepPoliceVans,
  stepTrafficBikes,
  WHEELIE_FLIP_ANGLE_DEG,
} from './policeChase';
import type { AiRacer } from './types';

test('police vans chase player from behind and cap top speed at ~235 km/h', () => {
  const chase = createInitialChaseState(0);
  const player = createInitialPlayerRaceState();
  player.distanceM = 120;
  player.speedMps = 70; // faster than police top speed
  player.speedKmh = 252;

  for (let i = 0; i < 160; i++) {
    stepPoliceVans(chase, player, 0.05);
  }

  assert.equal(chase.vans.length, 2);
  for (const van of chase.vans) {
    const vanKmh = van.speedMps * 3.6;
    assert.ok(vanKmh <= POLICE_TOP_SPEED_KMH + 0.5, `van exceeded top speed: ${vanKmh}`);
  }
});

test('lead police van switches lanes to cut off player when closing', () => {
  const chase = createInitialChaseState(0);
  const player = createInitialPlayerRaceState();
  player.lanePos = 0;
  chase.vans[0].lanePos = 3;
  chase.vans[0].distanceM = player.distanceM - 18;
  chase.vans[0].laneDecisionTimer = 0;

  for (let i = 0; i < 60; i++) {
    stepPoliceVans(chase, player, 0.05);
  }

  assert.ok(chase.vans[0].lanePos < 1.2, `expected van to steer near lane 0, got ${chase.vans[0].lanePos}`);
});

test('bust triggers when speed stays under 6 km/h for more than 1.2 seconds', () => {
  const chase = createInitialChaseState(0);
  const player = createInitialPlayerRaceState();
  player.speedKmh = 3;
  player.speedMps = 3 / 3.6;

  let busted = false;
  for (let t = 0; t < BUST_LOW_SPEED_SEC - 0.1; t += 0.05) {
    busted = checkBustedCondition(chase, player, 0.05) || busted;
  }
  assert.equal(busted, false);

  // Push past 1.2s
  for (let i = 0; i < 8; i++) {
    busted = checkBustedCondition(chase, player, 0.05) || busted;
  }
  assert.equal(busted, true);
  assert.equal(chase.arrestPhase, 'arresting');
  assert.equal(chase.timesArrested, 1);
});

test('bust triggers when police stay within 10m while player is below 200 km/h, not at >= 200 km/h', () => {
  const chaseFast = createInitialChaseState(0);
  const fastPlayer = createInitialPlayerRaceState();
  chaseFast.nearestPoliceDistM = 7;
  fastPlayer.speedKmh = 208;
  for (let i = 0; i < 40; i++) {
    assert.equal(checkBustedCondition(chaseFast, fastPlayer, 0.05), false);
  }

  const chaseSlow = createInitialChaseState(0);
  const slowPlayer = createInitialPlayerRaceState();
  chaseSlow.nearestPoliceDistM = 7;
  slowPlayer.speedKmh = 165;
  let busted = false;
  for (let i = 0; i < 40; i++) {
    busted = checkBustedCondition(chaseSlow, slowPlayer, 0.05) || busted;
  }
  assert.equal(busted, true);
});

test('light bump pushes sideways, while >45 km/h relative hit triggers 2.5s crash on both bikes', () => {
  // Light bump (relative speed = 20 km/h)
  const cBump = createInitialChaseState(0);
  const pBump = createInitialPlayerRaceState();
  pBump.distanceM = 100;
  pBump.lanePos = 1;
  pBump.speedMps = 100 / 3.6;
  cBump.traffic[0].distanceM = 101;
  cBump.traffic[0].lanePos = 1.1;
  cBump.traffic[0].speedMps = 80 / 3.6;

  assert.equal(checkChaseCollisions(cBump, pBump, 0.05), 'bump');
  assert.equal(cBump.crash.active, false);
  assert.equal(cBump.traffic[0].crashed, false);

  // Heavy crash (relative speed = 70 km/h)
  const cCrash = createInitialChaseState(0);
  const pCrash = createInitialPlayerRaceState();
  pCrash.distanceM = 100;
  pCrash.lanePos = 1;
  pCrash.speedMps = 150 / 3.6;
  cCrash.traffic[0].distanceM = 101;
  cCrash.traffic[0].lanePos = 1.05;
  cCrash.traffic[0].speedMps = 80 / 3.6;

  assert.equal(checkChaseCollisions(cCrash, pCrash, 0.05), 'crash');
  assert.equal(cCrash.crash.active, true);
  assert.equal(cCrash.traffic[0].crashed, true);
  assert.equal(cCrash.crash.timer, CRASH_DURATION_SEC);

  // After ~2.6s player recovers upright
  for (let i = 0; i < 60; i++) {
    stepCrashPhysics(cCrash, pCrash, 0.05);
    stepTrafficBikes(cCrash, pCrash, 0.05);
  }
  assert.equal(cCrash.crash.active, false);
});

test('excessive wheelie angle flips player backwards into crash state', () => {
  const chase = createInitialChaseState(0);
  const player = createInitialPlayerRaceState();
  player.wheelieAngle = WHEELIE_FLIP_ANGLE_DEG + 1;
  player.speedMps = 28;

  const result = checkChaseCollisions(chase, player, 0.05);
  assert.equal(result, 'crash');
  assert.equal(chase.crash.reason, 'wheelie_flip');
  assert.equal(chase.crash.active, true);
});

test('prison sentence escalates from 2:00 on first arrest to 3:00 on repeat arrests', () => {
  assert.equal(getSentenceSeconds(1), FIRST_SENTENCE_SEC);
  assert.equal(formatCountdown(getSentenceSeconds(1)), '02:00');
  assert.equal(getSentenceSeconds(2), REPEAT_SENTENCE_SEC);
  assert.equal(formatCountdown(getSentenceSeconds(2)), '03:00');
  assert.equal(getSentenceSeconds(3), REPEAT_SENTENCE_SEC);
  assert.equal(formatCountdown(75.2), '01:16');
});

test('hashRoomSeed and rollPoliceEvent are deterministic and keep triggers within 15%-70% at ~30% chance', () => {
  const seedA = hashRoomSeed('ABCD:1700000000000');
  const seedB = hashRoomSeed('ABCD:1700000000000');
  const seedC = hashRoomSeed('WXYZ:1700000000000');
  assert.equal(seedA, seedB);
  assert.notEqual(seedA, seedC);

  const raceLen = 3000;
  const plan1 = rollPoliceEvent(seedA, raceLen);
  const plan2 = rollPoliceEvent(seedB, raceLen);
  assert.deepEqual(plan1, plan2);

  let activeCount = 0;
  const trials = 1000;
  for (let i = 0; i < trials; i++) {
    const plan = rollPoliceEvent(hashRoomSeed(`ROOM_${i}:100`), raceLen);
    assert.ok(plan.triggerDistanceM >= Math.floor(raceLen * POLICE_TRIGGER_MIN_RATIO));
    assert.ok(plan.triggerDistanceM <= Math.ceil(raceLen * POLICE_TRIGGER_MAX_RATIO));
    if (plan.active) activeCount += 1;
  }
  const rate = activeCount / trials;
  assert.ok(rate > 0.22 && rate < 0.38, `expected police chance near 0.30, got ${rate}`);
});

test('computeBailCostDa charges 300 DA per remaining minute rounded up and formatPrisonShort renders m:ss', () => {
  assert.equal(computeBailCostDa(0), 0);
  assert.equal(computeBailCostDa(-5), 0);
  assert.equal(computeBailCostDa(45), 300);
  assert.equal(computeBailCostDa(60), 300);
  assert.equal(computeBailCostDa(83), 600);
  assert.equal(computeBailCostDa(121), 900);

  assert.equal(formatPrisonShort(83), '1:23');
  assert.equal(formatPrisonShort(120), '2:00');
  assert.equal(formatPrisonShort(5), '0:05');
  assert.equal(formatPrisonShort(0), '0:00');
});

test('checkAiRaceCollisions handles bump vs >45 km/h crash on both bikes and wheelie flip', () => {
  const mkRacer = (speedKmh: number): AiRacer => ({
    id: 1,
    name: 'Rival',
    bikeId: 'driver_sport',
    riderStyle: 'track_black',
    distanceM: 101,
    lanePos: 1.05,
    targetLane: 1,
    speedMps: speedKmh / 3.6,
    basePaceMps: speedKmh / 3.6,
    laneDecisionTimer: 1,
    wheelSpinRad: 0,
    suspensionPhase: 0,
    wheelieAngle: 0,
    wheelieTimer: 0,
  });

  // Bump (rel speed = 20 km/h)
  const pBump = createInitialPlayerRaceState();
  pBump.distanceM = 100;
  pBump.lanePos = 1;
  pBump.speedMps = 100 / 3.6;
  const cBump = createIdleCrashState();
  const aiBump = mkRacer(80);
  const bumpRes = checkAiRaceCollisions(cBump, pBump, [aiBump], 0, 0.05);
  assert.equal(bumpRes.type, 'bump');
  assert.equal(cBump.active, false);
  assert.equal(Boolean(aiBump.crashed), false);

  // Crash (rel speed = 70 km/h) -> crashes BOTH player & AI for 2.5s
  const pCrash = createInitialPlayerRaceState();
  pCrash.distanceM = 100;
  pCrash.lanePos = 1;
  pCrash.speedMps = 150 / 3.6;
  const cCrash = createIdleCrashState();
  const aiCrash = mkRacer(80);
  const crashRes = checkAiRaceCollisions(cCrash, pCrash, [aiCrash], 0, 0.05);
  assert.equal(crashRes.type, 'crash');
  assert.equal(cCrash.active, true);
  assert.equal(cCrash.timer, CRASH_DURATION_SEC);
  assert.equal(aiCrash.crashed, true);
  assert.equal(aiCrash.crashTimer, CRASH_DURATION_SEC);

  // Wheelie overflip in normal race
  const pFlip = createInitialPlayerRaceState();
  pFlip.wheelieAngle = WHEELIE_FLIP_ANGLE_DEG + 2;
  const cFlip = createIdleCrashState();
  const flipRes = checkAiRaceCollisions(cFlip, pFlip, [], 0, 0.05);
  assert.equal(flipRes.type, 'crash');
  assert.equal(flipRes.reason, 'wheelie_flip');
});

test('checkRemoteRaceCollisions crashes local bike only based on remote reported speed', () => {
  const remote = { distanceM: 101, lanePos: 1.05, speedMps: 70 / 3.6 };

  // Bump when rel speed <= 45 km/h
  const pBump = createInitialPlayerRaceState();
  pBump.distanceM = 100;
  pBump.lanePos = 1;
  pBump.speedMps = 100 / 3.6;
  const cBump = createIdleCrashState();
  const bumpRes = checkRemoteRaceCollisions(cBump, pBump, [remote], 0, 0.05);
  assert.equal(bumpRes.type, 'bump');
  assert.equal(cBump.active, false);

  // Crash local bike when rel speed > 45 km/h (remote object stays untouched)
  const pCrash = createInitialPlayerRaceState();
  pCrash.distanceM = 100;
  pCrash.lanePos = 1;
  pCrash.speedMps = 140 / 3.6;
  const cCrash = createIdleCrashState();
  const remoteBefore = { ...remote };
  const crashRes = checkRemoteRaceCollisions(cCrash, pCrash, [remote], 0, 0.05);
  assert.equal(crashRes.type, 'crash');
  assert.equal(cCrash.active, true);
  assert.deepEqual(remote, remoteBefore);
});

