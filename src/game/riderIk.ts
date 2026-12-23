import { BIKES } from './bikes';
import {
  getActiveTrickWeights,
  WHEELIE_POSE_CONFIG,
  type WheelieTrickId,
  type WheelieTrickState,
} from './wheelieTricks';
import type { BikeModelId, RiderStyleId } from './types';

export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Easy-to-tweak bike anchor points in each bike chassis PNG's own pixel coordinates
 * (origin = top-left of chassis PNG, +x = right/forward, +y = down).
 * Shared cleanly across wheel pivot, steering, suspension, braking, and 2-bone IK rider.
 */
export interface BikeAnchors {
  seat: Vec2;
  grip: Vec2;
  footpeg: Vec2;
  rearWheelContact: Vec2;
  /** Optional spot over the handlebars/tank for legs_over_bars stunt */
  barsOver: Vec2;
  /** Tail scrape point in chassis coordinates for 12 o'clock wheelie sparks */
  tailScrape: Vec2;
}

export const BIKE_ANCHORS: Record<BikeModelId, BikeAnchors> = {
  // chassis_tmax.png (632x326) — rear axle (99, 244), rearRadius 79 -> contact y=323
  tmax: {
    seat: { x: 266, y: 108 },
    grip: { x: 409, y: 63 },
    footpeg: { x: 388, y: 222 },
    rearWheelContact: { x: 99, y: 323 },
    barsOver: { x: 432, y: 74 },
    tailScrape: { x: 18, y: 210 },
  },
  // chassis_driver_rr.png (569x329) — rear axle (107, 246), rearRadius 84 -> contact y=330
  driver_rr: {
    seat: { x: 218, y: 96 },
    grip: { x: 352, y: 29 },
    footpeg: { x: 342, y: 226 },
    rearWheelContact: { x: 107, y: 330 },
    barsOver: { x: 372, y: 40 },
    tailScrape: { x: 18, y: 204 },
  },
  // chassis_driver_sport.png (547x330) — rear axle (95, 251), rearRadius 79 -> contact y=330
  driver_sport: {
    seat: { x: 216, y: 98 },
    grip: { x: 336, y: 40 },
    footpeg: { x: 332, y: 224 },
    rearWheelContact: { x: 95, y: 330 },
    barsOver: { x: 358, y: 50 },
    tailScrape: { x: 14, y: 210 },
  },
  // public/bikes/sym_fiddle3/body.png (640x417) — rear axle (102, 340), rearRadius 76 -> contact y=416
  sym_fiddle3: {
    seat: { x: 230, y: 150 },
    grip: { x: 412, y: 76 },
    footpeg: { x: 380, y: 316 },
    rearWheelContact: { x: 102, y: 416 },
    barsOver: { x: 432, y: 90 },
    tailScrape: { x: 16, y: 300 },
  },
  // public/bikes/naked_triple/body.png (601x320) — rear axle (130, 240), rearRadius 79 -> contact y=319
  naked_triple: {
    seat: { x: 236, y: 128 },
    grip: { x: 384, y: 58 },
    footpeg: { x: 294, y: 212 },
    rearWheelContact: { x: 130, y: 319 },
    barsOver: { x: 404, y: 62 },
    tailScrape: { x: 42, y: 196 },
  },
  // public/bikes/peugeot_vogue/body.png (605x320) — rear axle (122, 232), rearRadius 86 -> contact y=318
  peugeot_vogue: {
    seat: { x: 216, y: 102 },
    grip: { x: 388, y: 48 },
    footpeg: { x: 314, y: 260 },
    rearWheelContact: { x: 122, y: 318 },
    barsOver: { x: 410, y: 60 },
    tailScrape: { x: 12, y: 212 },
  },
};

export interface BoneSegment {
  start: Vec2;
  end: Vec2;
  length: number;
  angleDeg: number;
}

export interface RiderIKDimensions {
  /** Exact native atlas pixel bone lengths measured directly from public/assets/riders/*\/atlas.png */
  torsoLen: number;
  neckOffset: number;
  upperArmLen: number;
  forearmLen: number;
  thighLen: number;
  shinLen: number;
  /** Offset from hip point up along torso to shoulder joint */
  shoulderAlongTorso: number;
}

export const RIDER_IK_BASE_DIMS: RiderIKDimensions = {
  torsoLen: 98,
  neckOffset: 10,
  upperArmLen: 56,
  forearmLen: 59,
  thighLen: 106,
  shinLen: 108,
  shoulderAlongTorso: 86,
};

export const RIDER_HEAD_TO_CROWN_PX = 96;

const BIKE_REAR_WHEEL_DIAMETER_PX: Record<BikeModelId, number> = {
  tmax: 79 * 2,
  driver_rr: 84 * 2,
  driver_sport: 79 * 2,
  sym_fiddle3: 76 * 2,
  naked_triple: 79 * 2,
  peugeot_vogue: 86 * 2,
};

const BIKE_SEATED_TORSO_DEG: Record<
  BikeModelId,
  { idle: number; speedDelta: number; hipShiftX: number; wheelieLeanBackDeg: number }
> = {
  tmax: { idle: -58, speedDelta: 6, hipShiftX: 10, wheelieLeanBackDeg: 11 },
  driver_rr: { idle: -54, speedDelta: 10, hipShiftX: 10, wheelieLeanBackDeg: 11 },
  driver_sport: { idle: -54, speedDelta: 10, hipShiftX: 10, wheelieLeanBackDeg: 12 },
  sym_fiddle3: { idle: -56, speedDelta: 6, hipShiftX: 14, wheelieLeanBackDeg: 11 },
  naked_triple: { idle: -54, speedDelta: 10, hipShiftX: 8, wheelieLeanBackDeg: 12 },
  peugeot_vogue: { idle: -48, speedDelta: 8, hipShiftX: 16, wheelieLeanBackDeg: 10 },
};

export interface RiderIKResult {
  // Pivot-local bike anchors
  pivot: Vec2;
  seat: Vec2;
  grip: Vec2;
  footpeg: Vec2;
  barsOver: Vec2;
  tailScrape: Vec2;

  // Core joints
  hip: Vec2;
  shoulder: Vec2;
  headPos: Vec2;
  headAngleDeg: number;
  torsoAngleDeg: number;
  torsoScale: number;

  // Jointed limb segments
  farUpperArm: BoneSegment;
  farForearm: BoneSegment;
  farGlovePos: Vec2;
  farGloveAngleDeg: number;

  nearUpperArm: BoneSegment;
  nearForearm: BoneSegment;
  nearGlovePos: Vec2;
  nearGloveAngleDeg: number;

  farThigh: BoneSegment;
  farShin: BoneSegment;
  farShoePos: Vec2;
  farShoeAngleDeg: number;

  nearThigh: BoneSegment;
  nearShin: BoneSegment;
  nearShoePos: Vec2;
  nearShoeAngleDeg: number;

  // Effective bone scale (single uniform scale factor across every part!)
  boneScale: number;

  // Verification errors in container px
  nearHandGripErrorPx: number;
  farHandGripErrorPx: number;
  nearFootPegErrorPx: number;
  farFootPegErrorPx: number;
  nearHandLockedToGrip: boolean;
  farHandLockedToGrip: boolean;
  nearFootLockedToPeg: boolean;
  farFootLockedToPeg: boolean;
  /** Maximum limb stretch ratio relative to constant bone length (always <= 1.005) */
  maxStretchRatio: number;
}

export interface RiderIKInput {
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  wheelieAngleDeg: number;
  leanPitchDeg: number;
  springLeanDeg: number;
  speedKmh: number;
  steerDeg: number;
  sprungOffsetPx: number;
  chassisScale: number;
  animTimeSec?: number;
  trickState?: WheelieTrickState | null;
}

function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpV(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function toPivotLocal(pt: Vec2, pivot: Vec2, s: number, sprungOffsetPx: number): Vec2 {
  return {
    x: (pt.x - pivot.x) * s,
    y: (pt.y - pivot.y) * s + sprungOffsetPx,
  };
}

function makeSegment(start: Vec2, end: Vec2): BoneSegment {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return {
    start,
    end,
    length: Math.hypot(dx, dy),
    angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

export interface TwoBoneIKSolution {
  mid: Vec2;
  end: Vec2;
  stretchRatio: number;
}

/**
 * Exact analytical 2-bone Inverse Kinematics solver (Law of Cosines).
 * - Preserves constant bone lengths L1 and L2 (zero stretching / broken joints!).
 * - Safely clamps out-of-reach targets within [|L1 - L2| + eps, (L1 + L2) * 0.996].
 * - `bendSign`: +1 bends mid-joint clockwise from root->target vector, -1 counter-clockwise.
 */
export function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  L1: number,
  L2: number,
  bendSign: 1 | -1
): TwoBoneIKSolution {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = (L1 + L2) * 0.996;
  const minReach = Math.max(2, Math.abs(L1 - L2) + 2);
  const dist = Math.max(minReach, Math.min(maxReach, rawDist || minReach));

  const dirX = rawDist > 1e-4 ? dx / rawDist : 1;
  const dirY = rawDist > 1e-4 ? dy / rawDist : 0;

  const cosAngle = Math.max(-1, Math.min(1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)));
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  const baseAngle = Math.atan2(dirY, dirX);
  const shoulderAngle = baseAngle + bendSign * Math.atan2(sinAngle, cosAngle);

  const mid: Vec2 = {
    x: root.x + Math.cos(shoulderAngle) * L1,
    y: root.y + Math.sin(shoulderAngle) * L1,
  };

  const endTarget: Vec2 = {
    x: root.x + dirX * dist,
    y: root.y + dirY * dist,
  };
  const ex = endTarget.x - mid.x;
  const ey = endTarget.y - mid.y;
  const el = Math.hypot(ex, ey) || 1;
  const end: Vec2 = {
    x: mid.x + (ex / el) * L2,
    y: mid.y + (ey / el) * L2,
  };

  const actualL1 = Math.hypot(mid.x - root.x, mid.y - root.y);
  const actualL2 = Math.hypot(end.x - mid.x, end.y - mid.y);
  const stretchRatio = Math.max(actualL1 / L1, actualL2 / L2);

  return { mid, end, stretchRatio };
}

/**
 * Single uniform rider scale factor computed from rear wheel diameter and reach constraints,
 * guaranteeing hands stay wrapped on grips even at full backward wheelie lean (-11 deg)
 * and feet stay planted on pegs/footboard with zero stretching.
 */
export function computeRiderBoneScale(bikeId: BikeModelId, chassisScale: number): number {
  const b = BIKE_ANCHORS[bikeId];
  const seated = BIKE_SEATED_TORSO_DEG[bikeId];
  const s = chassisScale;

  // Target human proportions relative to rear wheel diameter
  const wheelScale = (BIKE_REAR_WHEEL_DIAMETER_PX[bikeId] * s) / 146;

  // Check grip reach at full backward wheelie lean so arms stay nearly straight with slight elbow bend
  const leanRad = ((seated.idle - seated.wheelieLeanBackDeg - 2) * Math.PI) / 180;
  const armMax = (RIDER_IK_BASE_DIMS.upperArmLen + RIDER_IK_BASE_DIMS.forearmLen) * 0.94;
  const legMax = (RIDER_IK_BASE_DIMS.thighLen + RIDER_IK_BASE_DIMS.shinLen) * 0.94;

  const gripDx = (b.grip.x - b.seat.x) * s;
  const gripDy = (b.grip.y - b.seat.y) * s;
  const pegDist = Math.hypot((b.footpeg.x - b.seat.x) * s, (b.footpeg.y - b.seat.y) * s);

  let k = Math.max(0.76, Math.min(0.88, wheelScale));
  for (let i = 0; i < 6; i++) {
    const shX = seated.hipShiftX * k + Math.cos(leanRad) * RIDER_IK_BASE_DIMS.shoulderAlongTorso * k;
    const shY = -6 * k + Math.sin(leanRad) * RIDER_IK_BASE_DIMS.shoulderAlongTorso * k;
    const distGrip = Math.hypot(gripDx - shX, gripDy - shY);
    const neededArmK = distGrip / armMax;
    const neededLegK = pegDist / legMax;
    const needed = Math.max(neededArmK, neededLegK);
    if (needed > k) {
      k = Math.min(0.88, needed * 1.015);
    } else {
      break;
    }
  }
  return k;
}

interface TrickTargetOffsets {
  hipOffset: Vec2;
  torsoAngleDeltaDeg: number;
  headAngleDeltaDeg: number;
  nearHandTarget?: Vec2; // undefined = locked to grip
  farHandTarget?: Vec2;  // undefined = locked to grip
  nearFootTarget?: Vec2; // undefined = locked to footpeg
  farFootTarget?: Vec2;  // undefined = locked to footpeg
  nearShoeAngleDeg: number;
  farShoeAngleDeg: number;
  nearKneeForward: boolean;
  farKneeForward: boolean;
}

function buildTrickTargets(
  trick: WheelieTrickId,
  seat: Vec2,
  grip: Vec2,
  footpeg: Vec2,
  barsOver: Vec2,
  k: number,
  animPhase: number
): TrickTargetOffsets {
  switch (trick) {
    case 'twelve_oclock':
      // Rigidly seated: hips on seat, chest open, head up looking forward, both hands on grips & feet on pegs
      return {
        hipOffset: { x: 0, y: 0 },
        torsoAngleDeltaDeg: -2,
        headAngleDeltaDeg: -6,
        nearFootTarget: undefined,
        farFootTarget: undefined,
        nearShoeAngleDeg: 0,
        farShoeAngleDeg: 0,
        nearKneeForward: true,
        farKneeForward: true,
      };
    case 'stand_on_pegs':
      return {
        hipOffset: { x: (footpeg.x - seat.x) * 0.42 - 14 * k, y: -56 * k },
        torsoAngleDeltaDeg: 18,
        headAngleDeltaDeg: -16,
        nearFootTarget: { x: footpeg.x, y: footpeg.y },
        farFootTarget: { x: footpeg.x + 7 * k, y: footpeg.y - 3 * k },
        nearShoeAngleDeg: 0,
        farShoeAngleDeg: -4,
        nearKneeForward: true,
        farKneeForward: true,
      };
    case 'one_hand_wave': {
      const wave = Math.sin(animPhase * 8.5);
      return {
        hipOffset: { x: -3 * k, y: -2 * k },
        torsoAngleDeltaDeg: -10,
        headAngleDeltaDeg: 6,
        nearHandTarget: {
          x: seat.x - 10 * k + wave * 18 * k,
          y: seat.y - 108 * k + Math.abs(wave) * 6 * k,
        },
        farHandTarget: undefined,
        nearFootTarget: { x: footpeg.x, y: footpeg.y },
        farFootTarget: { x: footpeg.x + 5 * k, y: footpeg.y - 2 * k },
        nearShoeAngleDeg: 4,
        farShoeAngleDeg: 2,
        nearKneeForward: true,
        farKneeForward: true,
      };
    }
    case 'one_leg_kick': {
      const kickSway = Math.sin(animPhase * 5.2) * 5 * k;
      return {
        hipOffset: { x: -4 * k, y: -2 * k },
        torsoAngleDeltaDeg: 8,
        headAngleDeltaDeg: -4,
        nearFootTarget: {
          x: seat.x - 70 * k + kickSway,
          y: seat.y + 12 * k + kickSway * 0.4,
        },
        farFootTarget: { x: footpeg.x, y: footpeg.y },
        nearShoeAngleDeg: -26,
        farShoeAngleDeg: 4,
        nearKneeForward: false,
        farKneeForward: true,
      };
    }
    case 'side_saddle': {
      const sway = Math.sin(animPhase * 3.4) * 4 * k;
      return {
        hipOffset: { x: -6 * k, y: -5 * k },
        torsoAngleDeltaDeg: -14,
        headAngleDeltaDeg: 10,
        nearFootTarget: { x: seat.x + 28 * k + sway, y: seat.y + 62 * k },
        farFootTarget: { x: seat.x + 14 * k + sway, y: seat.y + 66 * k },
        nearShoeAngleDeg: 18,
        farShoeAngleDeg: 16,
        nearKneeForward: true,
        farKneeForward: true,
      };
    }
    case 'legs_over_bars':
      return {
        hipOffset: { x: -16 * k, y: -4 * k },
        torsoAngleDeltaDeg: -22,
        headAngleDeltaDeg: 16,
        nearFootTarget: { x: barsOver.x + 12 * k, y: barsOver.y - 6 * k },
        farFootTarget: { x: barsOver.x + 4 * k, y: barsOver.y - 12 * k },
        nearShoeAngleDeg: 38,
        farShoeAngleDeg: 34,
        nearKneeForward: false,
        farKneeForward: false,
      };
    case 'stand_on_seat': {
      const bal = Math.sin(animPhase * 4.5) * 6 * k;
      return {
        hipOffset: { x: -6 * k, y: -64 * k },
        torsoAngleDeltaDeg: -16,
        headAngleDeltaDeg: 12,
        nearHandTarget: { x: seat.x - 16 * k + bal, y: seat.y - 126 * k },
        farHandTarget: { x: grip.x - 24 * k - bal * 0.5, y: grip.y - 68 * k },
        nearFootTarget: { x: seat.x + 6 * k, y: seat.y - 2 * k },
        farFootTarget: { x: seat.x - 14 * k, y: seat.y - 2 * k },
        nearShoeAngleDeg: 0,
        farShoeAngleDeg: -2,
        nearKneeForward: true,
        farKneeForward: true,
      };
    }
  }
}

/**
 * Solves the complete 14-segment jointed rider pose in ONE transform stack
 * (pivot = rearWheelContact). During wheelies, the rider leans BACK 8–14 deg relative
 * to the bike with chest open, head up looking forward, hands wrapped on grips,
 * hips seated, and feet planted on pegs/footboard.
 */
export function computeRiderIKPose(input: RiderIKInput): RiderIKResult {
  const cfg = WHEELIE_POSE_CONFIG;
  const bike = BIKE_ANCHORS[input.bikeId];
  const seated = BIKE_SEATED_TORSO_DEG[input.bikeId];
  const s = input.chassisScale;
  const k = computeRiderBoneScale(input.bikeId, s);
  const pivot: Vec2 = { x: 0, y: 0 };

  const seat = toPivotLocal(bike.seat, bike.rearWheelContact, s, input.sprungOffsetPx);
  const baseGrip = toPivotLocal(bike.grip, bike.rearWheelContact, s, input.sprungOffsetPx);
  const footpeg = toPivotLocal(bike.footpeg, bike.rearWheelContact, s, input.sprungOffsetPx);
  const barsOver = toPivotLocal(bike.barsOver, bike.rearWheelContact, s, input.sprungOffsetPx);
  const tailScrape = toPivotLocal(bike.tailScrape, bike.rearWheelContact, s, input.sprungOffsetPx);

  // Subtle handlebar steering shift follows steer angle cleanly
  const steerShiftX = input.steerDeg * 0.08 * s;
  const steerShiftY = Math.abs(input.steerDeg) * 0.04 * s;
  const grip: Vec2 = {
    x: baseGrip.x + steerShiftX,
    y: baseGrip.y + steerShiftY,
  };
  const farGrip: Vec2 = { x: grip.x + 5 * s, y: grip.y - 3 * s };

  const isUpright = Boolean(BIKES[input.bikeId]?.uprightRider);
  const t = input.animTimeSec ?? 0;
  const speedRatio = Math.max(0, Math.min(1, input.speedKmh / 150));

  // Rider backward weight shift driven by lagged trickState.riderWeight (or fallback from wheelieAngleDeg)
  const wheelieWeight = input.trickState
    ? input.trickState.riderWeight
    : Math.max(0, Math.min(1, (Math.max(0, input.wheelieAngleDeg) - 6) / 14));
  const clampedLeanBackDeg = Math.max(
    cfg.leanBackMinDeg,
    Math.min(cfg.leanBackMaxDeg, seated.wheelieLeanBackDeg)
  );
  const holdSwayDeg = input.trickState ? input.trickState.swayDeg : 0;
  const holdBreathBobPx = input.trickState ? input.trickState.breathBobPx : 0;
  const landingRiderBouncePx = input.trickState ? input.trickState.riderBouncePx : 0;

  // Gentle idle breathing only when not in wheelie (wheelie uses cfg hold sway + breathing bob)
  const idleBreath = (1 - wheelieWeight) * (Math.sin(t * 2.5) * 1.1 + Math.sin(t * 6.5) * 0.4 * speedRatio);
  const speedLeanDeg = Math.max(0, Math.min(seated.speedDelta, (input.speedKmh - 45) * 0.09)) * (1 - wheelieWeight);

  // Hips stay rigidly on seat (with tiny breathing bob & landing absorption spring offset)
  const normalHip: Vec2 = {
    x: seat.x + seated.hipShiftX * k,
    y: seat.y - 6 * k + holdBreathBobPx + landingRiderBouncePx,
  };

  // Torso leans BACK (-angle in Canvas2D CW coordinates) relative to the bike during a wheelie!
  const normalTorsoDeg =
    seated.idle +
    speedLeanDeg +
    input.springLeanDeg * (isUpright ? 0.22 : 0.35) * (1 - wheelieWeight * 0.5) -
    clampedLeanBackDeg * wheelieWeight +
    holdSwayDeg +
    idleBreath;

  // Head stays up looking forward, tilted slightly back (~7 deg) with zero shoulder clipping
  const normalHeadDeg = -cfg.headTiltBackDeg * wheelieWeight + holdSwayDeg * 0.45;

  const farFootBase: Vec2 = { x: footpeg.x + 6 * k, y: footpeg.y - 3 * k };

  let hipOffsetX = 0;
  let hipOffsetY = 0;
  let torsoDelta = 0;
  let headDelta = 0;
  let nearHandTarget = grip;
  let farHandTarget = farGrip;
  let nearFootTarget = footpeg;
  let farFootTarget = farFootBase;
  let nearShoeAngle = 4;
  let farShoeAngle = 2;
  let nearHandLockW = 1;
  let farHandLockW = 1;
  let nearFootLockW = 1;
  let farFootLockW = 1;
  let nearKneeForward = true;
  let farKneeForward = true;

  if (input.trickState) {
    const weights = getActiveTrickWeights(input.trickState);
    const applyLayer = (trick: WheelieTrickId, w: number) => {
      if (w <= 0.001) return;
      const trg = buildTrickTargets(
        trick,
        seat,
        grip,
        footpeg,
        barsOver,
        k,
        input.trickState!.animPhaseSec
      );
      hipOffsetX += trg.hipOffset.x * w;
      hipOffsetY += trg.hipOffset.y * w;
      torsoDelta += trg.torsoAngleDeltaDeg * w;
      headDelta += trg.headAngleDeltaDeg * w;
      if (trg.nearHandTarget) {
        nearHandTarget = lerpV(nearHandTarget, trg.nearHandTarget, w);
        nearHandLockW -= w;
      }
      if (trg.farHandTarget) {
        farHandTarget = lerpV(farHandTarget, trg.farHandTarget, w);
        farHandLockW -= w;
      }
      if (trg.nearFootTarget) {
        nearFootTarget = lerpV(nearFootTarget, trg.nearFootTarget, w);
        if (
          trick === 'one_leg_kick' ||
          trick === 'side_saddle' ||
          trick === 'legs_over_bars' ||
          trick === 'stand_on_seat'
        ) {
          nearFootLockW -= w;
        }
      }
      if (trg.farFootTarget) {
        farFootTarget = lerpV(farFootTarget, trg.farFootTarget, w);
        if (trick === 'side_saddle' || trick === 'legs_over_bars' || trick === 'stand_on_seat') {
          farFootLockW -= w;
        }
      }
      nearShoeAngle = lerp(nearShoeAngle, trg.nearShoeAngleDeg, w);
      farShoeAngle = lerp(farShoeAngle, trg.farShoeAngleDeg, w);
      if (w >= 0.5) {
        nearKneeForward = trg.nearKneeForward;
        farKneeForward = trg.farKneeForward;
      }
    };
    if (weights.secondary) applyLayer(weights.secondary, weights.secondaryW);
    if (weights.primary) applyLayer(weights.primary, weights.primaryW);
  }

  const hip: Vec2 = { x: normalHip.x + hipOffsetX, y: normalHip.y + hipOffsetY };
  const torsoAngleDeg = Math.max(
    cfg.maxTorsoBackDeg,
    Math.min(cfg.maxTorsoFwdDeg, normalTorsoDeg + torsoDelta)
  );
  const torsoRad = (torsoAngleDeg * Math.PI) / 180;

  const shoulderLen = RIDER_IK_BASE_DIMS.shoulderAlongTorso * k;
  const shoulder: Vec2 = add(hip, {
    x: Math.cos(torsoRad) * shoulderLen,
    y: Math.sin(torsoRad) * shoulderLen,
  });
  const farShoulder: Vec2 = { x: shoulder.x + 4 * k, y: shoulder.y - 3 * k };

  const neckLen = (RIDER_IK_BASE_DIMS.torsoLen + RIDER_IK_BASE_DIMS.neckOffset) * k;
  const headPos: Vec2 = add(hip, {
    x: Math.cos(torsoRad) * neckLen,
    y: Math.sin(torsoRad) * neckLen,
  });
  const headAngleDeg = Math.max(
    -cfg.maxHeadAngleDeg,
    Math.min(cfg.maxHeadAngleDeg, normalHeadDeg + headDelta)
  );

  const uArm = RIDER_IK_BASE_DIMS.upperArmLen * k;
  const fArm = RIDER_IK_BASE_DIMS.forearmLen * k;
  const thigh = RIDER_IK_BASE_DIMS.thighLen * k;
  const shin = RIDER_IK_BASE_DIMS.shinLen * k;

  // Arms: bendSign = +1 bends elbow down/back naturally relative to shoulder -> grip
  const nearArmSol = solveTwoBoneIK(shoulder, nearHandTarget, uArm, fArm, 1);
  const farArmSol = solveTwoBoneIK(farShoulder, farHandTarget, uArm, fArm, 1);

  // Legs: bendSign = -1 bends knee forward/up relative to hip -> footpeg (thighs close to tank/seat!)
  const farHip: Vec2 = { x: hip.x + 4 * k, y: hip.y - 2 * k };
  const nearLegSol = solveTwoBoneIK(hip, nearFootTarget, thigh, shin, nearKneeForward ? -1 : 1);
  const farLegSol = solveTwoBoneIK(farHip, farFootTarget, thigh, shin, farKneeForward ? -1 : 1);

  const nearUpperArm = makeSegment(shoulder, nearArmSol.mid);
  const nearForearm = makeSegment(nearArmSol.mid, nearArmSol.end);
  const farUpperArm = makeSegment(farShoulder, farArmSol.mid);
  const farForearm = makeSegment(farArmSol.mid, farArmSol.end);

  const nearThigh = makeSegment(hip, nearLegSol.mid);
  const nearShin = makeSegment(nearLegSol.mid, nearLegSol.end);
  const farThigh = makeSegment(farHip, farLegSol.mid);
  const farShin = makeSegment(farLegSol.mid, farLegSol.end);

  const maxStretchRatio = Math.max(
    nearArmSol.stretchRatio,
    farArmSol.stretchRatio,
    nearLegSol.stretchRatio,
    farLegSol.stretchRatio
  );

  return {
    pivot,
    seat,
    grip,
    footpeg,
    barsOver,
    tailScrape,

    hip,
    shoulder,
    headPos,
    headAngleDeg,
    torsoAngleDeg,
    torsoScale: k,

    farUpperArm,
    farForearm,
    farGlovePos: farForearm.end,
    farGloveAngleDeg: farForearm.angleDeg,

    nearUpperArm,
    nearForearm,
    nearGlovePos: nearForearm.end,
    nearGloveAngleDeg: nearForearm.angleDeg,

    farThigh,
    farShin,
    farShoePos: farShin.end,
    farShoeAngleDeg: farShoeAngle,

    nearThigh,
    nearShin,
    nearShoePos: nearShin.end,
    nearShoeAngleDeg: nearShoeAngle,

    boneScale: k,

    nearHandGripErrorPx: Math.hypot(nearForearm.end.x - grip.x, nearForearm.end.y - grip.y),
    farHandGripErrorPx: Math.hypot(farForearm.end.x - farGrip.x, farForearm.end.y - farGrip.y),
    nearFootPegErrorPx: Math.hypot(nearShin.end.x - footpeg.x, nearShin.end.y - footpeg.y),
    farFootPegErrorPx: Math.hypot(farShin.end.x - farFootBase.x, farShin.end.y - farFootBase.y),

    nearHandLockedToGrip: nearHandLockW > 0.95,
    farHandLockedToGrip: farHandLockW > 0.95,
    nearFootLockedToPeg: nearFootLockW > 0.95,
    farFootLockedToPeg: farFootLockW > 0.95,

    maxStretchRatio,
  };
}
