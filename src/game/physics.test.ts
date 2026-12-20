import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEnvironmentState } from './environment';
import {
  computeBikeStats,
  computeLaneDepthScale,
  computeRacePlacement,
  createAiRacers,
  createInitialPlayerRaceState,
  HIGHWAY_LANES,
  stepAiRacers,
  stepPlayerRacePhysics,
  WHEELIE_BALANCE_MAX_DEG,
  WHEELIE_BALANCE_MIN_DEG,
} from './physics';
import type { InputState } from './types';

function emptyInput(overrides: Partial<InputState> = {}): InputState {
  return {
    accelerate: false,
    brake: false,
    laneUp: false,
    laneDown: false,
    wheelieHeld: false,
    ...overrides,
  };
}

test('motorcycle accelerates smoothly with progressive throttle ramp up to model maxSpeedMps', () => {
  const stats = computeBikeStats('driver_rr', { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 });
  const player = createInitialPlayerRaceState();
  const initialSpeed = player.speedMps;

  // Brief tap builds partial throttleRamp smoothly (not instant full blast)
  stepPlayerRacePhysics(player, emptyInput({ accelerate: true, throttle: 1 }), stats, 1 / 60);
  assert.ok(player.throttleRamp < 0.25);

  for (let i = 0; i < 180; i++) {
    stepPlayerRacePhysics(player, emptyInput({ accelerate: true }), stats, 1 / 60);
  }

  assert.ok(player.speedMps > initialSpeed);
  assert.ok(player.speedMps <= stats.maxSpeedMps + 0.1);
  assert.ok(player.distanceM > 50);
});

test('braking slows motorcycle to full stop and stops front wheel rotation completely', () => {
  const stats = computeBikeStats('tmax', { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 });
  const player = createInitialPlayerRaceState();
  player.speedMps = 40;

  for (let i = 0; i < 160; i++) {
    stepPlayerRacePhysics(player, emptyInput({ brake: true }), stats, 1 / 60);
  }

  assert.equal(player.speedMps, 0);
  assert.equal(player.speedKmh, 0);
  const frozenSpin = player.wheelSpinRad;
  stepPlayerRacePhysics(player, emptyInput(), stats, 1 / 60);
  assert.equal(player.wheelSpinRad, frozenSpin);
});

test('stationary burnout locks front wheel and spins rear wheel while holding brake + gas', () => {
  const stats = computeBikeStats('driver_rr', { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 });
  const player = createInitialPlayerRaceState();
  player.speedMps = 0;
  player.speedKmh = 0;
  const frontBefore = player.wheelSpinRad;
  const rearBefore = player.rearWheelSpinRad;

  for (let i = 0; i < 40; i++) {
    stepPlayerRacePhysics(
      player,
      emptyInput({ accelerate: true, brake: true, throttle: 0.9, brakePressure: 0.9 }),
      stats,
      1 / 60
    );
  }

  assert.equal(player.isBurnout, true);
  assert.ok(player.burnoutIntensity > 0.3);
  assert.equal(player.speedMps, 0);
  assert.equal(player.wheelSpinRad, frontBefore);
  assert.notEqual(player.rearWheelSpinRad, rearBefore);
});

test('virtual handlebar steering moves smoothly across all 4 highway lanes and clamps within [0, 3]', () => {
  const stats = computeBikeStats('driver_sport', { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 });
  const player = createInitialPlayerRaceState();

  for (let i = 0; i < 90; i++) {
    stepPlayerRacePhysics(player, emptyInput({ steerAxis: -1 }), stats, 1 / 60);
  }
  assert.equal(player.lanePos, 0);
  assert.ok(player.steerAngleDeg < -20);

  for (let i = 0; i < 180; i++) {
    stepPlayerRacePhysics(player, emptyInput({ steerAxis: 1 }), stats, 1 / 60);
  }
  assert.equal(player.lanePos, HIGHWAY_LANES - 1);
  assert.ok(player.steerAngleDeg > 20);
});

test('dedicated wheelie lifts front wheel, scores wheelie points, and touches down cleanly', () => {
  const stats = computeBikeStats('driver_rr', { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 });
  const player = createInitialPlayerRaceState();
  player.speedMps = 26;
  player.speedKmh = 94;

  for (let i = 0; i < 45; i++) {
    stepPlayerRacePhysics(player, emptyInput({ accelerate: true, wheelieHeld: true }), stats, 1 / 60);
  }

  assert.equal(player.isWheelie, true);
  assert.ok(player.wheelieAngle >= 20);
  assert.ok(player.wheelieScore > 0);

  let touchedDown = false;
  for (let i = 0; i < 90; i++) {
    stepPlayerRacePhysics(player, emptyInput({ accelerate: true, wheelieHeld: false }), stats, 1 / 60);
    if (player.justTouchedDownStrength > 0) touchedDown = true;
  }

  assert.equal(player.isWheelie, false);
  assert.ok(player.wheelieAngle < 1.5);
  assert.equal(touchedDown, true);
});

test('AI rival riders race across 4 lanes and placement updates accurately', () => {
  const player = createInitialPlayerRaceState();
  const rivals = createAiRacers('driver_rr');
  assert.equal(rivals.length, 3);

  for (let i = 0; i < 120; i++) {
    stepAiRacers(rivals, player, 1 / 60);
  }

  assert.ok(rivals.every((r) => r.distanceM > 20));
  assert.equal(computeRacePlacement(0, rivals), 4);
  assert.equal(computeRacePlacement(5000, rivals), 1);
});

test('environment zones and day-to-night cycle transition smoothly across the race', () => {
  const start = computeEnvironmentState(0, 3000);
  assert.equal(start.dayPhase, 'day');
  assert.ok(start.coastalAlpha > 0.9);
  assert.equal(start.nightAlpha, 0);

  const mid = computeEnvironmentState(1500, 3000);
  assert.equal(mid.dayPhase, 'sunset');
  assert.ok(mid.sunsetAlpha > 0.5);
  assert.ok(mid.forestAlpha > 0.5);

  const finish = computeEnvironmentState(2900, 3000);
  assert.equal(finish.dayPhase, 'night');
  assert.ok(finish.nightAlpha > 0.9);
  assert.ok(finish.headlightIntensity > 0.9);
  assert.ok(finish.streetLightIntensity > 0.9);
  assert.ok(finish.modernAlpha > 0.9);
});

test('lane depth scale increases smoothly from 0.90 (top lane) to 1.00 (bottom lane)', () => {
  assert.equal(computeLaneDepthScale(0), 0.9);
  assert.equal(computeLaneDepthScale(HIGHWAY_LANES - 1), 1.0);
  const mid = computeLaneDepthScale(1.5);
  assert.ok(mid > 0.94 && mid < 0.96);
  // Clamps out-of-range lanes
  assert.equal(computeLaneDepthScale(-2), 0.9);
  assert.equal(computeLaneDepthScale(10), 1.0);
});

test('rider torso leans forward on acceleration and backward on braking with lane roll', () => {
  const stats = computeBikeStats('driver_rr', { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 });
  const player = createInitialPlayerRaceState();
  player.speedMps = 22;
  player.speedKmh = 79;

  for (let i = 0; i < 45; i++) {
    stepPlayerRacePhysics(player, emptyInput({ accelerate: true, throttle: 1, steerAxis: 1 }), stats, 1 / 120);
  }
  assert.ok((player.riderLeanDeg ?? 0) > 0.5, 'rider should lean forward when accelerating');
  assert.ok((player.laneRollDeg ?? 0) > 0.5, 'bike should roll into downward lane change');

  for (let i = 0; i < 90; i++) {
    stepPlayerRacePhysics(player, emptyInput({ brake: true, brakePressure: 1, steerAxis: -1 }), stats, 1 / 120);
  }
  assert.ok((player.riderLeanDeg ?? 0) < -0.5, 'rider should lean back when braking');
  assert.ok((player.laneRollDeg ?? 0) < -0.5, 'bike should roll into upward lane change');
});

test('physical wheelie spring enters the 26-44 deg balance zone before tipping back', () => {
  const stats = computeBikeStats('driver_rr', { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 });
  const player = createInitialPlayerRaceState();
  player.speedMps = 28;
  player.speedKmh = 100;

  let sawBalanceZone = false;
  for (let i = 0; i < 180; i++) {
    stepPlayerRacePhysics(player, emptyInput({ accelerate: true, wheelieHeld: true }), stats, 1 / 120, true);
    if (
      player.inWheelieBalanceZone &&
      player.wheelieAngle >= WHEELIE_BALANCE_MIN_DEG &&
      player.wheelieAngle <= WHEELIE_BALANCE_MAX_DEG
    ) {
      sawBalanceZone = true;
    }
  }
  assert.equal(sawBalanceZone, true);
  assert.ok((player.wheelieVelDeg ?? 0) !== 0 || player.wheelieAngle > 0);
});

test('AI rivals share wheel spin, suspension, lean, and lane roll variation', () => {
  const player = createInitialPlayerRaceState();
  const rivals = createAiRacers('tmax');
  const initialSpin = rivals.map((r) => r.wheelSpinRad);

  for (let i = 0; i < 120; i++) {
    stepAiRacers(rivals, player, 1 / 120);
  }

  for (let i = 0; i < rivals.length; i++) {
    assert.notEqual(rivals[i].wheelSpinRad, initialSpin[i]);
    assert.equal(typeof rivals[i].suspensionOffset, 'number');
    assert.equal(typeof rivals[i].leanPitch, 'number');
    assert.equal(typeof rivals[i].riderLeanDeg, 'number');
    assert.equal(typeof rivals[i].laneRollDeg, 'number');
  }
});
