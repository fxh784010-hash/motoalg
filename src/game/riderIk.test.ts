import assert from 'node:assert/strict';
import test from 'node:test';
import { BIKE_ORDER } from './bikes';
import { computeRiderIKPose, solveTwoBoneIK } from './riderIk';
import type { RiderStyleId } from './types';
import { createWheelieTrickState, getCompatibleTricks, stepWheelieTrickState } from './wheelieTricks';

const RIDER_STYLES: RiderStyleId[] = ['track_blue', 'track_black', 'vest_blue'];

test('solveTwoBoneIK preserves constant bone lengths even for out-of-reach targets', () => {
  const root = { x: 10, y: 20 };
  const L1 = 42;
  const L2 = 38;
  const targets = [
    { x: 60, y: 40 },    // normal reach
    { x: 500, y: 500 },  // way out of reach
    { x: 11, y: 20 },    // almost on top of root
    { x: -120, y: 90 },  // behind root
  ];
  for (const t of targets) {
    for (const bend of [-1, 1] as const) {
      const sol = solveTwoBoneIK(root, t, L1, L2, bend);
      assert.ok(Number.isFinite(sol.mid.x) && Number.isFinite(sol.mid.y));
      assert.ok(Number.isFinite(sol.end.x) && Number.isFinite(sol.end.y));
      const d1 = Math.hypot(sol.mid.x - root.x, sol.mid.y - root.y);
      const d2 = Math.hypot(sol.end.x - sol.mid.x, sol.end.y - sol.mid.y);
      assert.ok(Math.abs(d1 - L1) < 1e-4, `L1 drifted: ${d1} vs ${L1}`);
      assert.ok(Math.abs(d2 - L2) < 1e-4, `L2 drifted: ${d2} vs ${L2}`);
      assert.ok(sol.stretchRatio <= 1.005, `stretch ratio too high: ${sol.stretchRatio}`);
    }
  }
});

const BIKE_BODY_SCALE_MULT: Record<string, number> = {
  tmax: 1,
  driver_rr: 1,
  driver_sport: 1,
  sym_fiddle3: 0.8,
  naked_triple: 1,
  peugeot_vogue: 1,
};

test('computeRiderIKPose locks hands on grips and feet on pegs across all 6 bikes and riding states', () => {
  const scenarios = [
    { speedKmh: 0, wheelieAngleDeg: 0, leanPitchDeg: 0, springLeanDeg: 0, steerDeg: 0, sprungOffsetPx: 0 },
    { speedKmh: 90, wheelieAngleDeg: 0, leanPitchDeg: 3, springLeanDeg: 4, steerDeg: -8, sprungOffsetPx: -4 },
    { speedKmh: 160, wheelieAngleDeg: 0, leanPitchDeg: -4, springLeanDeg: -5, steerDeg: 10, sprungOffsetPx: 5 },
    { speedKmh: 110, wheelieAngleDeg: 28, leanPitchDeg: 0, springLeanDeg: 6, steerDeg: 0, sprungOffsetPx: -2 },
  ];

  for (const bikeId of BIKE_ORDER) {
    const chassisScale = 0.78 * (BIKE_BODY_SCALE_MULT[bikeId] ?? 1);
    for (const riderStyle of RIDER_STYLES) {
      for (const sc of scenarios) {
        const pose = computeRiderIKPose({
          bikeId,
          riderStyle,
          chassisScale,
          animTimeSec: 1.25,
          ...sc,
        });
        assert.ok(pose.maxStretchRatio <= 1.005, `${bikeId} stretched ${pose.maxStretchRatio}`);
        assert.equal(pose.nearHandLockedToGrip, true);
        assert.equal(pose.farHandLockedToGrip, true);
        assert.equal(pose.nearFootLockedToPeg, true);
        assert.equal(pose.farFootLockedToPeg, true);
        assert.ok(pose.nearHandGripErrorPx < 2, `${bikeId} near hand drift ${pose.nearHandGripErrorPx}`);
        assert.ok(pose.farHandGripErrorPx < 2, `${bikeId} far hand drift ${pose.farHandGripErrorPx}`);
        assert.ok(pose.nearFootPegErrorPx < 2, `${bikeId} near foot drift ${pose.nearFootPegErrorPx}`);
        assert.ok(pose.farFootPegErrorPx < 2, `${bikeId} far foot drift ${pose.farFootPegErrorPx}`);
      }
    }
  }
});

test('computeRiderIKPose handles every compatible wheelie trick cleanly with zero overstretch or NaN', () => {
  for (const bikeId of BIKE_ORDER) {
    const tricks = getCompatibleTricks(bikeId);
    for (const trick of tricks) {
      const state = createWheelieTrickState();
      state.activeTrick = trick;
      state.lastTrick = trick;
      state.blend = 1;
      state.switchBlend = 1;
      state.wasWheelieActive = true;
      stepWheelieTrickState(state, bikeId, 30, true, 0.016, () => 0.5);

      const pose = computeRiderIKPose({
        bikeId,
        riderStyle: 'track_blue',
        wheelieAngleDeg: 30 + state.extraPitchDeg,
        leanPitchDeg: 0,
        springLeanDeg: 2,
        speedKmh: 95,
        steerDeg: 0,
        sprungOffsetPx: 0,
        chassisScale: 0.78,
        animTimeSec: 2.0,
        trickState: state,
      });

      assert.ok(pose.maxStretchRatio <= 1.005, `${bikeId}/${trick} stretch=${pose.maxStretchRatio}`);
      for (const v of [
        pose.hip.x,
        pose.hip.y,
        pose.headPos.x,
        pose.headPos.y,
        pose.nearGlovePos.x,
        pose.farGlovePos.x,
        pose.nearShoePos.x,
        pose.farShoePos.x,
      ]) {
        assert.ok(Number.isFinite(v), `${bikeId}/${trick} produced non-finite coordinate`);
      }
    }
  }
});
