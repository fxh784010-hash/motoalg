import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PRO_RIDER_BIKE_ANCHORS,
  PRO_RIDER_CONFIG,
  computeProRiderTransform,
  createProRiderSpringState,
  mapTrickToProPose,
  selectProRiderPose,
  stepProRiderSpring,
  type ProRiderAtlasManifest,
  type ProRiderPoseName,
} from './proRiderConfig';
import { BIKE_ORDER } from './bikes';
import { DEFAULT_SAVE_DATA, loadSaveData } from './storage';
import { MOTION_FLAG_HELMET_OFF } from '../multiplayer/protocol';
import { packMotionState } from '../multiplayer/sync';

function readManifest(skin: 'fx_pro_black' | 'fx_pro_green'): ProRiderAtlasManifest {
  const p = path.resolve(process.cwd(), `public/assets/riders/${skin}/atlas.json`);
  return JSON.parse(fs.readFileSync(p, 'utf8')) as ProRiderAtlasManifest;
}

test('PRO_RIDER_BIKE_ANCHORS covers all 6 bikes and computeProRiderTransform yields uniform finite scale', () => {
  const black = readManifest('fx_pro_black');
  const green = readManifest('fx_pro_green');
  const manifests = [black, green];

  for (const bikeId of BIKE_ORDER) {
    assert.ok(PRO_RIDER_BIKE_ANCHORS[bikeId], `missing anchors for ${bikeId}`);
    for (const m of manifests) {
      for (const frame of Object.values(m.frames)) {
        if (!frame) continue;
        const tf = computeProRiderTransform(bikeId, frame, 0.45, 0, 2.5, -1.0, 1.05);
        assert.ok(Number.isFinite(tf.x) && Number.isFinite(tf.y));
        assert.ok(tf.uniformScale > 0.1 && tf.uniformScale < 0.4, `unexpected scale on ${bikeId}: ${tf.uniformScale}`);
        assert.ok(Number.isFinite(tf.helmetX) && Number.isFinite(tf.helmetY));
        assert.ok(tf.helmetWidthPx > 14 && tf.helmetWidthPx < 90, `unexpected helmetWidthPx on ${bikeId}: ${tf.helmetWidthPx}`);
      }
    }
  }
});

test('selectProRiderPose skips missing poses and skips standpegs on peugeot_vogue', () => {
  const blackPoses = Object.keys(readManifest('fx_pro_black').frames) as ProRiderPoseName[];
  const greenPoses = Object.keys(readManifest('fx_pro_green').frames) as ProRiderPoseName[];

  // Unmatched tricks map cleanly to null (keeps clean wheelie pose)
  assert.equal(mapTrickToProPose('one_hand_wave'), null);
  assert.equal(mapTrickToProPose('legs_over_bars'), null);
  assert.equal(mapTrickToProPose('stand_on_seat'), null);
  assert.equal(mapTrickToProPose('one_leg_kick'), 'legout');
  assert.equal(mapTrickToProPose('side_saddle'), 'sidesaddle');
  assert.equal(mapTrickToProPose('stand_on_pegs'), 'standpegs');

  // fx_pro_black lacks tuck & standpegs -> falls back cleanly to seated / wheelie
  assert.equal(
    selectProRiderPose({ availablePoses: blackPoses, bikeId: 'tmax', speedKmh: 120, wheelieAngleDeg: 0 }),
    'seated'
  );
  assert.equal(
    selectProRiderPose({
      availablePoses: blackPoses,
      bikeId: 'tmax',
      speedKmh: 90,
      wheelieAngleDeg: 18,
      activeTrick: 'stand_on_pegs',
    }),
    'wheelie'
  );
  assert.equal(
    selectProRiderPose({
      availablePoses: blackPoses,
      bikeId: 'tmax',
      speedKmh: 90,
      wheelieAngleDeg: 18,
      activeTrick: 'side_saddle',
    }),
    'sidesaddle'
  );

  // fx_pro_green has tuck & standpegs -> uses tuck at speed and standpegs on tmax, but skips standpegs on peugeot_vogue
  assert.equal(
    selectProRiderPose({ availablePoses: greenPoses, bikeId: 'tmax', speedKmh: 110, wheelieAngleDeg: 0 }),
    'tuck'
  );
  assert.equal(
    selectProRiderPose({
      availablePoses: greenPoses,
      bikeId: 'tmax',
      speedKmh: 85,
      wheelieAngleDeg: 20,
      activeTrick: 'stand_on_pegs',
    }),
    'standpegs'
  );
  assert.equal(
    selectProRiderPose({
      availablePoses: greenPoses,
      bikeId: 'peugeot_vogue',
      speedKmh: 55,
      wheelieAngleDeg: 20,
      activeTrick: 'stand_on_pegs',
    }),
    'wheelie'
  );
});

test('stepProRiderSpring eases over 0.3s, freezes on pause, and disables hair flutter in low quality', () => {
  const state = createProRiderSpringState('seated');

  // Switch to wheelie -> starts transition at blend = 0
  const start = stepProRiderSpring(state, {
    dtSec: 0.016,
    targetPose: 'wheelie',
    speedKmh: 110,
    isBraking: false,
    steerDeg: 0,
    wheelieAngleDeg: 22,
    suspensionOffsetPx: 0,
    lowQuality: false,
  });
  assert.equal(start.activePose, 'wheelie');
  assert.equal(start.prevPose, 'seated');
  assert.equal(start.blend, 0);

  // Mid-transition after 0.15s (3 steps of 0.05s)
  let mid = start;
  for (let i = 0; i < 3; i++) {
    mid = stepProRiderSpring(state, {
      dtSec: 0.05,
      targetPose: 'wheelie',
      speedKmh: 110,
      isBraking: false,
      steerDeg: 0,
      wheelieAngleDeg: 22,
      suspensionOffsetPx: 0,
      lowQuality: false,
    });
  }
  assert.ok(mid.blend > 0.3 && mid.blend < 1, `expected smooth mid-transition blend, got ${mid.blend}`);

  // Pause freezes phase and transition timer
  const pausedBefore = state.phaseSec;
  const pausedBlend = mid.blend;
  const pausedOut = stepProRiderSpring(state, {
    dtSec: 0.05,
    targetPose: 'wheelie',
    speedKmh: 110,
    isBraking: false,
    steerDeg: 0,
    wheelieAngleDeg: 22,
    suspensionOffsetPx: 0,
    paused: true,
    lowQuality: false,
  });
  assert.equal(state.phaseSec, pausedBefore);
  assert.equal(pausedOut.blend, pausedBlend);

  // Complete 0.3s transition
  let end = pausedOut;
  for (let i = 0; i < 4; i++) {
    end = stepProRiderSpring(state, {
      dtSec: 0.05,
      targetPose: 'wheelie',
      speedKmh: 110,
      isBraking: false,
      steerDeg: 0,
      wheelieAngleDeg: 22,
      suspensionOffsetPx: 0,
      lowQuality: false,
    });
  }
  assert.equal(end.blend, 1);
  assert.ok(Math.abs(end.leanDeg - PRO_RIDER_CONFIG.motion.wheelieLeanBackDeg) < 2.5);

  // Low-quality fallback disables hair flutter completely
  const lowQ = stepProRiderSpring(state, {
    dtSec: 0.02,
    targetPose: 'wheelie',
    speedKmh: 150,
    isBraking: false,
    steerDeg: 0,
    wheelieAngleDeg: 22,
    suspensionOffsetPx: 0,
    lowQuality: true,
  });
  assert.equal(lowQ.hairFlutterSkewRad, 0);
  assert.equal(lowQ.hairFlutterScaleX, 1);
});

test('default save sets helmetEnabled to true and old saves without it load true', () => {
  assert.equal(DEFAULT_SAVE_DATA.helmetEnabled, true);
  assert.equal(loadSaveData().helmetEnabled, true);
});

test('packMotionState encodes MOTION_FLAG_HELMET_OFF strictly when helmet is OFF', () => {
  const basePlayer = {
    distanceM: 120,
    speedMps: 24,
    speedKmh: 86,
    lanePos: 1,
    wheelieAngle: 0,
    leanPitch: 0,
    steerAngleDeg: 0,
    wheelSpinRad: 1,
    rearWheelSpinRad: 1,
    wheelieScore: 0,
    isWheelie: false,
    isBraking: false,
    isBurnout: false,
  };
  const onPkt = packMotionState(basePlayer as never, 0.5, 0, 1000, false, true);
  const offPkt = packMotionState(basePlayer as never, 0.5, 0, 1050, false, false);

  assert.equal(onPkt.f & MOTION_FLAG_HELMET_OFF, 0);
  assert.equal(offPkt.f & MOTION_FLAG_HELMET_OFF, MOTION_FLAG_HELMET_OFF);
});
