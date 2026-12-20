import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkTrafficVanCollisions,
  createTrafficVanPool,
  resetTrafficVanPool,
  rollTrafficVanPlan,
  spawnTrafficVan,
  stepTrafficVans,
  TRAFFIC_VAN_AI_AVOID_DIST_M,
  TRAFFIC_VAN_CHANCE,
  TRAFFIC_VAN_END_MARGIN_M,
  TRAFFIC_VAN_MAX_KMH,
  TRAFFIC_VAN_MIN_KMH,
  TRAFFIC_VAN_POOL_SIZE,
  TRAFFIC_VAN_SPAWN_AHEAD_M,
} from './trafficVan';
import { createAiRacers, createInitialPlayerRaceState } from './physics';
import { createIdleCrashState } from './policeChase';

test('rollTrafficVanPlan uses 40% chance by default, 100% with forceVan, and is deterministic for shared room seed', () => {
  assert.equal(TRAFFIC_VAN_CHANCE, 0.4);
  const raceLen = 3000;
  let hits = 0;
  for (let i = 0; i < 400; i++) {
    const plan = rollTrafficVanPlan(1000 + i * 7919, raceLen, false);
    if (plan.active) {
      hits++;
      assert.ok(plan.entries.length >= 1 && plan.entries.length <= 2);
      for (const e of plan.entries) {
        assert.ok(e.triggerDistanceM >= raceLen * 0.1 - 5);
        assert.ok(e.triggerDistanceM <= raceLen - TRAFFIC_VAN_END_MARGIN_M);
        assert.ok(e.speedKmh >= TRAFFIC_VAN_MIN_KMH && e.speedKmh <= TRAFFIC_VAN_MAX_KMH);
        assert.ok(e.color === 'silver' || e.color === 'white');
      }
    }
  }
  assert.ok(hits > 120 && hits < 205, `expected ~40% of 400 races, got ${hits}`);

  // Deterministic across online clients sharing the same room seed
  const a = rollTrafficVanPlan(424242, raceLen, false);
  const b = rollTrafficVanPlan(424242, raceLen, false);
  assert.deepEqual(a, b);

  // Debug forceVan sets chance to 1.0
  for (let i = 0; i < 15; i++) {
    assert.equal(rollTrafficVanPlan(77 + i, raceLen, true).active, true);
  }
});

test('spawns van far ahead off screen, never in player lane, and wheels spin backwards when overtaken', () => {
  const pool = createTrafficVanPool();
  assert.equal(pool.slots.length, TRAFFIC_VAN_POOL_SIZE);
  const player = createInitialPlayerRaceState();
  player.distanceM = 400;
  player.lanePos = 2;
  player.speedMps = 45; // ~162 km/h (faster than van)

  const plan = rollTrafficVanPlan(999, 3000, true);
  plan.entries[0].laneSlot = 2; // matches player lane; spawner must avoid it
  plan.entries[0].speedKmh = 90; // 25 m/s
  const spawned = spawnTrafficVan(pool, plan.entries[0], player.distanceM, player.lanePos, 3000)!;
  assert.ok(spawned);
  assert.ok(spawned.distanceM >= player.distanceM + TRAFFIC_VAN_SPAWN_AHEAD_M - 1);
  assert.notEqual(Math.round(spawned.lanePos), 2);

  // When player is faster than van, relSpeed < 0 -> wheelSpinRad moves backward
  const spinBefore = spawned.wheelSpinRad;
  stepTrafficVans(pool, plan, player, 3000, 0.04);
  assert.ok(spawned.wheelSpinRad < spinBefore, 'wheel should spin backward when overtaken');

  // Once overtaken well behind the left edge, van is recycled back into pool
  spawned.distanceM = player.distanceM - 120;
  stepTrafficVans(pool, plan, player, 3000, 0.04);
  assert.equal(spawned.active, false);
  resetTrafficVanPool(pool);
});

test('rear-end collision stops bike almost instantly, throws rider over van, and makes van brake for 1s', () => {
  const pool = createTrafficVanPool();
  const plan = rollTrafficVanPlan(123, 3000, true);
  const player = createInitialPlayerRaceState();
  player.distanceM = 500;
  player.lanePos = 1;
  player.speedMps = 48; // ~173 km/h
  const crash = createIdleCrashState();

  const van = pool.slots[0];
  van.active = true;
  van.distanceM = 504.5; // directly ahead of player
  van.lanePos = 1;
  van.baseLane = 1;
  van.cruiseSpeedMps = 22;
  van.speedMps = 22;

  const outcome = checkTrafficVanCollisions(pool, crash, player, [], [], 0, 0.016);
  assert.equal(outcome.type, 'rear_crash');
  assert.equal(outcome.triggerHorn, true);
  assert.equal(crash.active, true);
  assert.ok(player.speedMps <= 2.1, 'bike should stop almost instantly');
  assert.ok((crash.riderVx ?? 0) > 250 && (crash.riderVy ?? 0) > 250, 'rider should be thrown over van');
  assert.equal(van.isBraking, true);
  assert.ok(van.brakeTimer >= 0.99);
});

test('side hit crashes bike above ~25 km/h and AI rivals steer to avoid van within ~120 m', () => {
  const pool = createTrafficVanPool();
  const van = pool.slots[0];
  van.active = true;
  van.distanceM = 600;
  van.lanePos = 2;
  van.baseLane = 2;
  van.cruiseSpeedMps = 20; // 72 km/h
  van.speedMps = 20;

  // Player side-swipes at 30 km/h relative (> 25 km/h threshold)
  const player = createInitialPlayerRaceState();
  player.distanceM = 600; // side-by-side
  player.lanePos = 1.6;
  player.speedMps = 29; // ~104 km/h (~32 km/h relative)
  const crash = createIdleCrashState();

  const outcome = checkTrafficVanCollisions(pool, crash, player, [], [], 0, 0.016);
  assert.equal(outcome.type, 'side_crash');
  assert.equal(crash.active, true);

  // Rival AI within 120 m ahead avoids when rng >= 0.05
  const racers = createAiRacers('driver_rr');
  racers[0].distanceM = 600 - (TRAFFIC_VAN_AI_AVOID_DIST_M - 20);
  racers[0].lanePos = 2;
  racers[0].targetLane = 2;
  checkTrafficVanCollisions(pool, crash, player, racers, [], 0, 0.016, () => 0.9);
  assert.notEqual(racers[0].targetLane, 2, 'rival should steer to avoid van');
});
