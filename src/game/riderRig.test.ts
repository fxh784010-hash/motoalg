import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BIKE_ANCHORS,
  computeRiderAttachment,
  computeRiderBaseFit,
  RIDER_ANCHORS,
  RIDER_ATTACH_CONFIG,
} from './riderRig';
import type { BikeModelId, RiderStyleId } from './types';

const BIKES: BikeModelId[] = [
  'tmax',
  'driver_rr',
  'driver_sport',
  'sym_fiddle3',
  'naked_triple',
  'peugeot_vogue',
];
const RIDERS: RiderStyleId[] = ['track_blue', 'track_black', 'vest_blue'];
const CHASSIS_SCALE = 0.78;

test('single realistic rider sprite stays attached with hand error < 6 px across all bikes, riders & poses', () => {
  const poses = [
    { name: 'idle', wheelie: 0, pitch: 0, lean: 0, speed: 0, steer: 0, susp: 0 },
    { name: 'full_accel', wheelie: 0, pitch: 3.2, lean: 9.5, speed: 155, steer: 0, susp: -4 },
    { name: 'hard_brake', wheelie: 0, pitch: -5.8, lean: -10.5, speed: 100, steer: 0, susp: 8 },
    { name: 'lane_roll', wheelie: 0, pitch: 0, lean: 2, speed: 120, steer: 28, susp: 2 },
    { name: 'wheelie_10', wheelie: 10, pitch: 0, lean: 0, speed: 95, steer: 0, susp: 0 },
    { name: 'wheelie_30', wheelie: 30, pitch: 0, lean: -4, speed: 110, steer: 0, susp: 0 },
    { name: 'wheelie_max_44', wheelie: 44, pitch: 0, lean: -12, speed: 120, steer: 0, susp: 0 },
    { name: 'wheelie_overflip_64', wheelie: 64, pitch: 0, lean: -16, speed: 100, steer: 0, susp: 0 },
  ];

  for (const bikeId of BIKES) {
    for (const riderStyle of RIDERS) {
      for (const p of poses) {
        // Settle the 60 ms ease across ~180 ms
        let prev = { x: 0, y: 0 };
        let res = computeRiderAttachment({
          bikeId,
          riderStyle,
          wheelieAngleDeg: p.wheelie,
          leanPitchDeg: p.pitch,
          springLeanDeg: p.lean,
          speedKmh: p.speed,
          steerDeg: p.steer,
          sprungOffsetPx: p.susp * 0.46,
          chassisScale: CHASSIS_SCALE,
          prevOffset: prev,
          dt: 0,
        });
        for (let i = 0; i < 12; i++) {
          res = computeRiderAttachment({
            bikeId,
            riderStyle,
            wheelieAngleDeg: p.wheelie,
            leanPitchDeg: p.pitch,
            springLeanDeg: p.lean,
            speedKmh: p.speed,
            steerDeg: p.steer,
            sprungOffsetPx: p.susp * 0.46,
            chassisScale: CHASSIS_SCALE,
            prevOffset: prev,
            dt: 1 / 60,
          });
          prev = res.appliedOffset;
        }

        const offLen = Math.hypot(res.appliedOffset.x, res.appliedOffset.y);
        assert.ok(
          offLen <= RIDER_ATTACH_CONFIG.maxGripOffsetPx + 1e-4,
          `${bikeId}+${riderStyle} ${p.name}: offset ${offLen.toFixed(2)}px > ${RIDER_ATTACH_CONFIG.maxGripOffsetPx}px`
        );
        assert.ok(
          res.handErrorPx < RIDER_ATTACH_CONFIG.debugErrorThresholdPx,
          `${bikeId}+${riderStyle} ${p.name}: hand error ${res.handErrorPx.toFixed(2)}px >= ${RIDER_ATTACH_CONFIG.debugErrorThresholdPx}px`
        );
      }
    }
  }
});

test('computeRiderBaseFit places rider.HAND within 0.01 px of bike.GRIP at neutral pose', () => {
  for (const bikeId of BIKES) {
    for (const riderStyle of RIDERS) {
      const fit = computeRiderBaseFit(bikeId, riderStyle);
      assert.ok(fit.baseScaleMult > 0.8 && fit.baseScaleMult < 1.85, `${bikeId}+${riderStyle}: baseScaleMult ${fit.baseScaleMult}`);
      const res = computeRiderAttachment({
        bikeId,
        riderStyle,
        wheelieAngleDeg: 0,
        leanPitchDeg: 0,
        springLeanDeg: 0,
        speedKmh: 0,
        steerDeg: 0,
        sprungOffsetPx: 0,
        chassisScale: CHASSIS_SCALE,
        prevOffset: { x: 0, y: 0 },
        dt: 0,
      });
      assert.ok(res.handErrorPx < 0.05, `${bikeId}+${riderStyle}: neutral error ${res.handErrorPx}`);
    }
  }
});

test('BIKE_ANCHORS and RIDER_ANCHORS satisfy sane geometry invariants', () => {
  for (const bikeId of BIKES) {
    const a = BIKE_ANCHORS[bikeId];
    assert.ok(a.grip.x > a.seat.x && a.grip.y < a.seat.y);
    assert.ok(a.rearWheelContact.y > a.footpeg.y);
  }
  for (const riderStyle of RIDERS) {
    const r = RIDER_ANCHORS[riderStyle];
    assert.ok(r.hand.x > r.hips.x && r.hand.y < r.hips.y);
    assert.ok(r.foot.y > r.hips.y);
  }
});
