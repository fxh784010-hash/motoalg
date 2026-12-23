import assert from 'node:assert/strict';
import test from 'node:test';
import { BIKE_ORDER } from './bikes';
import {
  ALL_WHEELIE_TRICKS,
  createWheelieTrickState,
  DISABLED_WHEELIE_TRICKS,
  getCompatibleTricks,
  pickNextTrick,
  stepWheelieTrickState,
  WHEELIE_POSE_CONFIG,
} from './wheelieTricks';

test('only rigid tricks are enabled and the 6 detached tricks are disabled', () => {
  assert.equal(ALL_WHEELIE_TRICKS.length, 7);
  assert.equal(DISABLED_WHEELIE_TRICKS.length, 6);
  for (const bikeId of BIKE_ORDER) {
    const compat = getCompatibleTricks(bikeId);
    assert.deepEqual(compat, ['twelve_oclock']);
    for (const disabled of DISABLED_WHEELIE_TRICKS) {
      assert.ok(!compat.includes(disabled), `${bikeId} should disable ${disabled}`);
    }
  }
});

test('pickNextTrick always picks from compatible enabled tricks', () => {
  for (const bikeId of BIKE_ORDER) {
    const compat = getCompatibleTricks(bikeId);
    for (let i = 0; i < 20; i++) {
      const next = pickNextTrick(bikeId, null, () => (i * 0.37) % 1);
      assert.ok(compat.includes(next));
    }
  }
});

test('wheelie pose enter has 0.1s rider lag, +-1.5 deg hold sway, 0.3s exit, and landing bounce spring', () => {
  const s = createWheelieTrickState();
  // First 0.08s: bike begins lifting, rider has NOT shifted back yet (0.10s lag)
  stepWheelieTrickState(s, 'tmax', 18, true, 0.04, () => 0.2);
  stepWheelieTrickState(s, 'tmax', 22, true, 0.04, () => 0.2);
  assert.ok(s.poseProgress > 0.2);
  assert.equal(s.riderLagProgress, 0);
  assert.equal(s.riderWeight, 0);

  // Advance past lag + enter duration -> rider settles fully backward with bounded sway & bob
  let maxAbsSway = 0;
  let maxAbsBob = 0;
  for (let i = 0; i < 60; i++) {
    stepWheelieTrickState(s, 'tmax', 26, true, 0.05, () => 0.2);
    maxAbsSway = Math.max(maxAbsSway, Math.abs(s.swayDeg));
    maxAbsBob = Math.max(maxAbsBob, Math.abs(s.breathBobPx));
  }
  assert.equal(s.riderWeight, 1);
  assert.ok(maxAbsSway > 0.5 && maxAbsSway <= WHEELIE_POSE_CONFIG.holdSwayDeg + 1e-6);
  assert.ok(maxAbsBob > 0.5 && maxAbsBob <= WHEELIE_POSE_CONFIG.breathBobPx + 1e-6);

  // Touchdown / exit -> triggers damped landing bounce & smaller rider absorption spring, eases back cleanly
  stepWheelieTrickState(s, 'tmax', 0, false, 0.02, () => 0.2);
  assert.ok(s.landingBounceVel > 0, 'landing should trigger downward suspension impulse');

  let maxBikeBounce = 0;
  let maxRiderBounce = 0;
  for (let i = 0; i < 60; i++) {
    stepWheelieTrickState(s, 'tmax', 0, false, 0.02, () => 0.2);
    maxBikeBounce = Math.max(maxBikeBounce, Math.abs(s.landingBouncePx));
    maxRiderBounce = Math.max(maxRiderBounce, Math.abs(s.riderBouncePx));
  }
  assert.ok(maxBikeBounce > 1.0, 'bike suspension should visibly bounce on touchdown');
  assert.ok(
    maxRiderBounce > 0.2 && maxRiderBounce < maxBikeBounce,
    'rider bounce should be smaller than bike bounce'
  );
  assert.equal(s.poseProgress, 0);
  assert.equal(s.riderWeight, 0);
  assert.equal(s.activeTrick, null);
  assert.equal(s.landingBouncePx, 0);
  assert.equal(s.riderBouncePx, 0);
});

test('twelve_oclock adds capped visual-only pitch and triggers scrape sparks when steep', () => {
  const s = createWheelieTrickState();
  s.activeTrick = 'twelve_oclock';
  s.lastTrick = 'twelve_oclock';
  s.blend = 1;
  s.switchBlend = 1;
  s.wasWheelieActive = true;

  stepWheelieTrickState(s, 'naked_triple', 36, true, 0.05, () => 0.5);
  assert.ok(s.extraPitchDeg > 0);
  assert.ok(36 + s.extraPitchDeg <= 56 + 1e-6);
  assert.equal(s.emitScrapeSparks, true);

  stepWheelieTrickState(s, 'naked_triple', 12, true, 0.05, () => 0.5);
  assert.equal(s.emitScrapeSparks, false);
});
