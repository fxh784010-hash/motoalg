import { BIKES } from './bikes';
import type { BikeModelId, RiderStyleId } from './types';

export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Easy-to-tweak bike anchor points in each bike chassis PNG's own pixel coordinates
 * (origin = top-left of chassis PNG, +x = right/forward, +y = down).
 */
export interface BikeAnchors {
  seat: Vec2;
  grip: Vec2;
  footpeg: Vec2;
  rearWheelContact: Vec2;
}

export const BIKE_ANCHORS: Record<BikeModelId, BikeAnchors> = {
  // chassis_tmax.png (632x326) — rear axle (99, 244), rearRadius 79
  tmax: {
    seat: { x: 266, y: 108 },
    grip: { x: 409, y: 63 },
    footpeg: { x: 388, y: 242 },
    rearWheelContact: { x: 99, y: 323 },
  },
  // chassis_driver_rr.png (569x329) — rear axle (107, 246), rearRadius 84
  driver_rr: {
    seat: { x: 218, y: 96 },
    grip: { x: 352, y: 29 },
    footpeg: { x: 342, y: 226 },
    rearWheelContact: { x: 107, y: 330 },
  },
  // chassis_driver_sport.png (547x330) — rear axle (95, 251), rearRadius 79
  driver_sport: {
    seat: { x: 216, y: 98 },
    grip: { x: 336, y: 40 },
    footpeg: { x: 332, y: 224 },
    rearWheelContact: { x: 95, y: 330 },
  },
  // public/bikes/sym_fiddle3/body.png (640x417) — rear axle (108, 336), rearRadius 78
  sym_fiddle3: {
    seat: { x: 230, y: 150 },
    grip: { x: 412, y: 76 },
    footpeg: { x: 380, y: 316 },
    rearWheelContact: { x: 108, y: 414 },
  },
  // public/bikes/naked_triple/body.png (601x320) — rear axle (130, 240), rearRadius 78
  naked_triple: {
    seat: { x: 236, y: 128 },
    grip: { x: 384, y: 58 },
    footpeg: { x: 294, y: 212 },
    rearWheelContact: { x: 130, y: 318 },
  },
  // public/bikes/peugeot_vogue/body.png (605x320) — rear axle (122, 238), rearRadius 81
  peugeot_vogue: {
    seat: { x: 216, y: 102 },
    grip: { x: 388, y: 48 },
    footpeg: { x: 314, y: 260 },
    rearWheelContact: { x: 122, y: 319 },
  },
};

/**
 * Easy-to-tweak anchor points inside each ORIGINAL realistic rider PNG sprite
 * (origin = top-left of rider PNG, untouched bitmap pixels).
 */
export interface RiderAnchors {
  width: number;
  height: number;
  hips: Vec2;
  hand: Vec2;
  foot: Vec2;
}

export const RIDER_ANCHORS: Record<RiderStyleId, RiderAnchors> = {
  // rider_track_blue.png (180x266)
  track_blue: {
    width: 180,
    height: 266,
    hips: { x: 34, y: 142 },
    hand: { x: 166, y: 114 },
    foot: { x: 118, y: 252 },
  },
  // rider_track_black.png (161x265)
  track_black: {
    width: 161,
    height: 265,
    hips: { x: 29, y: 140 },
    hand: { x: 144, y: 114 },
    foot: { x: 110, y: 252 },
  },
  // rider_red_racing.png (157x263)
  vest_blue: {
    width: 157,
    height: 263,
    hips: { x: 26, y: 136 },
    hand: { x: 142, y: 116 },
    foot: { x: 92, y: 248 },
  },
  // New FX purchasable atlas skins (same anatomical rig proportions as existing riders)
  fx_black: {
    width: 161,
    height: 265,
    hips: { x: 29, y: 140 },
    hand: { x: 144, y: 114 },
    foot: { x: 110, y: 252 },
  },
  fx_red: {
    width: 157,
    height: 263,
    hips: { x: 26, y: 136 },
    hand: { x: 142, y: 116 },
    foot: { x: 92, y: 248 },
  },
  fx_blue: {
    width: 180,
    height: 266,
    hips: { x: 34, y: 142 },
    hand: { x: 166, y: 114 },
    foot: { x: 118, y: 252 },
  },
  fx_green: {
    width: 161,
    height: 265,
    hips: { x: 29, y: 140 },
    hand: { x: 144, y: 114 },
    foot: { x: 110, y: 252 },
  },
  fx_white: {
    width: 161,
    height: 265,
    hips: { x: 29, y: 140 },
    hand: { x: 144, y: 114 },
    foot: { x: 110, y: 252 },
  },
  fx_pro_black: {
    width: 161,
    height: 265,
    hips: { x: 29, y: 140 },
    hand: { x: 144, y: 114 },
    foot: { x: 110, y: 252 },
  },
  fx_pro_green: {
    width: 161,
    height: 265,
    hips: { x: 29, y: 140 },
    hand: { x: 144, y: 114 },
    foot: { x: 110, y: 252 },
  },
};

/**
 * Tuning constants for the single-sprite attachment correction.
 */
export const RIDER_ATTACH_CONFIG = {
  /** Fraction of bike wheelie pitch applied to rider world rotation (0.85 = leans in naturally) */
  wheeliePitchFollow: 0.85,
  /** Maximum correction shift (in container local px) applied to pull rider.HAND onto bike.GRIP */
  maxGripOffsetPx: 14,
  /** Smoothing time constant (seconds) for the correction offset (~60 ms) */
  offsetSmoothSec: 0.06,
  /** Error threshold (px) above which the debug overlay draws a red line */
  debugErrorThresholdPx: 6,
  /** Slight max counter-lean clamp so raw hand drift stays inside maxGripOffsetPx */
  maxLocalCounterDeg: 5.5,
} as const;

/**
 * Optional bitmap part paths for Level 2 IK (only used if ALL 6 files exist under /public/rider/).
 * Never draws vector shapes as a replacement — silently falls back to the single realistic sprite.
 */
export const OPTIONAL_RIDER_PARTS = [
  '/rider/torso.png',
  '/rider/upper_arm.png',
  '/rider/forearm.png',
  '/rider/thigh.png',
  '/rider/shin.png',
  '/rider/head.png',
] as const;

export interface RiderAttachmentInput {
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  /** Positive = front wheel lifted in wheelie (degrees) */
  wheelieAngleDeg: number;
  /** Extra squat/dive pitch (degrees) */
  leanPitchDeg: number;
  /** Subtle spring torso lean lag from physics (degrees) */
  springLeanDeg: number;
  /** Speed (km/h) for gentle high-speed tuck */
  speedKmh: number;
  /** Steer angle (degrees) for subtle body english */
  steerDeg: number;
  /** Sprung vertical offset shared identically by chassis & rider anchors */
  sprungOffsetPx: number;
  /** Chassis scale (RACE_CHASSIS_SCALE = 0.78) */
  chassisScale: number;
  /** Previously smoothed hand-grip correction offset */
  prevOffset: Vec2;
  /** Delta time in seconds */
  dt: number;
}

export interface RiderAttachmentResult {
  // Pivot-local anchor coordinates (origin = rearWheelContact)
  pivot: Vec2;
  seat: Vec2;
  grip: Vec2;
  footpeg: Vec2;

  // Rider sprite transform inside the bike's single transform stack
  riderPos: Vec2;
  riderScale: number;
  riderOrigin: Vec2;
  riderAngleDeg: number; // angle relative to rig.container (already rotated by bike pitch)

  // Resulting world-aligned rider anchor positions in pivot-local coords
  riderHipsPos: Vec2;
  riderHandPos: Vec2;
  riderFootPos: Vec2;

  // Smoothed correction offset actually applied (clamped <= maxGripOffsetPx)
  appliedOffset: Vec2;
  // Remaining hand-to-grip error in container px (must stay < 6 px)
  handErrorPx: number;
}

function toPivotLocal(pt: Vec2, pivot: Vec2, s: number, sprungOffsetPx: number): Vec2 {
  return {
    x: (pt.x - pivot.x) * s,
    y: (pt.y - pivot.y) * s + sprungOffsetPx,
  };
}

function rotatePoint(dx: number, dy: number, deg: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/**
 * Computes the exact resting scale & rotation angle that seats rider.HIPS on bike.SEAT
 * AND aligns rider.HAND directly onto bike.GRIP for any bike/rider sprite pair.
 */
export function computeRiderBaseFit(bikeId: BikeModelId, riderStyle: RiderStyleId): {
  baseScaleMult: number;
  baseAngleDeg: number;
} {
  const b = BIKE_ANCHORS[bikeId];
  const r = RIDER_ANCHORS[riderStyle];
  const bdx = b.grip.x - b.seat.x;
  const bdy = b.grip.y - b.seat.y;
  const rdx = r.hand.x - r.hips.x;
  const rdy = r.hand.y - r.hips.y;

  const bikeLen = Math.hypot(bdx, bdy);
  const riderLen = Math.max(1, Math.hypot(rdx, rdy));
  const bikeAng = (Math.atan2(bdy, bdx) * 180) / Math.PI;
  const riderAng = (Math.atan2(rdy, rdx) * 180) / Math.PI;

  return {
    baseScaleMult: bikeLen / riderLen,
    baseAngleDeg: bikeAng - riderAng,
  };
}

/**
 * Keeps the original single realistic rider sprite firmly attached to the bike in ONE transform stack:
 * - Bike pitches around rearWheelContact.
 * - Rider rotates around rider.HIPS by ~85% of the bike pitch angle (so he leans in naturally),
 *   plus a small clamped spring lag for head/shoulder feel.
 * - Remaining distance (bike.GRIP - rider.HAND) is computed and applied as a smoothed offset
 *   (60 ms ease), strictly clamped to max 14 px so the hand stays locked under 6 px error.
 */
export function computeRiderAttachment(input: RiderAttachmentInput): RiderAttachmentResult {
  const bike = BIKE_ANCHORS[input.bikeId];
  const rider = RIDER_ANCHORS[input.riderStyle];
  const s = input.chassisScale;
  const pivot: Vec2 = { x: 0, y: 0 };

  const seat = toPivotLocal(bike.seat, bike.rearWheelContact, s, input.sprungOffsetPx);
  const grip = toPivotLocal(bike.grip, bike.rearWheelContact, s, input.sprungOffsetPx);
  const footpeg = toPivotLocal(bike.footpeg, bike.rearWheelContact, s, input.sprungOffsetPx);

  const { baseScaleMult, baseAngleDeg } = computeRiderBaseFit(input.bikeId, input.riderStyle);
  const riderScale = s * baseScaleMult;

  // Rider follows ~85% of bike wheelie pitch in world space -> +15% counter-angle in bike-local space,
  // plus subtle spring lean for accel/brake/tuck, clamped so raw hand offset stays within 14 px.
  const bikeSpec = BIKES[input.bikeId];
  const isUpright = Boolean(bikeSpec?.uprightRider);
  const counterFollowDeg =
    Math.max(0, input.wheelieAngleDeg) * (1 - RIDER_ATTACH_CONFIG.wheeliePitchFollow);
  const springContribution = input.springLeanDeg * (isUpright ? 0.14 : 0.22);
  const speedTuck = isUpright
    ? Math.max(0, Math.min(0.6, (input.speedKmh - 80) * 0.01))
    : Math.max(0, Math.min(2.2, (input.speedKmh - 75) * 0.02));
  const steerTilt = input.steerDeg * 0.025;
  const localDeltaDeg = Math.max(
    -RIDER_ATTACH_CONFIG.maxLocalCounterDeg,
    Math.min(
      RIDER_ATTACH_CONFIG.maxLocalCounterDeg,
      counterFollowDeg + springContribution - speedTuck + steerTilt
    )
  );
  const riderAngleDeg = baseAngleDeg + localDeltaDeg;

  // Uncorrected hand position when rider.HIPS sits exactly on bike.SEAT
  const relHand = rotatePoint(
    (rider.hand.x - rider.hips.x) * riderScale,
    (rider.hand.y - rider.hips.y) * riderScale,
    riderAngleDeg
  );
  const rawHandX = seat.x + relHand.x;
  const rawHandY = seat.y + relHand.y;

  // Remaining vector needed to pull rider.HAND squarely onto bike.GRIP (clamped to <= 14 px)
  let targetOffX = grip.x - rawHandX;
  let targetOffY = grip.y - rawHandY;
  const rawOffLen = Math.hypot(targetOffX, targetOffY);
  if (rawOffLen > RIDER_ATTACH_CONFIG.maxGripOffsetPx) {
    const k = RIDER_ATTACH_CONFIG.maxGripOffsetPx / rawOffLen;
    targetOffX *= k;
    targetOffY *= k;
  }

  // Smooth the offset with a ~60 ms exponential ease so it never jitters
  const easeAlpha =
    input.dt > 0 ? 1 - Math.exp(-Math.min(input.dt, 0.05) / RIDER_ATTACH_CONFIG.offsetSmoothSec) : 1;
  const appliedOffset: Vec2 = {
    x: input.prevOffset.x + (targetOffX - input.prevOffset.x) * easeAlpha,
    y: input.prevOffset.y + (targetOffY - input.prevOffset.y) * easeAlpha,
  };

  // Clamp smoothed offset too just in case
  const appliedLen = Math.hypot(appliedOffset.x, appliedOffset.y);
  if (appliedLen > RIDER_ATTACH_CONFIG.maxGripOffsetPx) {
    const k = RIDER_ATTACH_CONFIG.maxGripOffsetPx / appliedLen;
    appliedOffset.x *= k;
    appliedOffset.y *= k;
  }

  const riderPos: Vec2 = {
    x: seat.x + appliedOffset.x,
    y: seat.y + appliedOffset.y,
  };

  const riderHandPos: Vec2 = {
    x: riderPos.x + relHand.x,
    y: riderPos.y + relHand.y,
  };

  const relFoot = rotatePoint(
    (rider.foot.x - rider.hips.x) * riderScale,
    (rider.foot.y - rider.hips.y) * riderScale,
    riderAngleDeg
  );
  const riderFootPos: Vec2 = {
    x: riderPos.x + relFoot.x,
    y: riderPos.y + relFoot.y,
  };

  const handErrorPx = Math.hypot(riderHandPos.x - grip.x, riderHandPos.y - grip.y);

  return {
    pivot,
    seat,
    grip,
    footpeg,
    riderPos,
    riderScale,
    riderOrigin: { x: rider.hips.x / rider.width, y: rider.hips.y / rider.height },
    riderAngleDeg,
    riderHipsPos: { ...riderPos },
    riderHandPos,
    riderFootPos,
    appliedOffset,
    handErrorPx,
  };
}
