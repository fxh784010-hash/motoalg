import { BIKE_ANCHORS, type Vec2 } from './riderIk';
import type { BikeModelId, RiderSkinId } from './types';
import type { WheelieTrickId } from './wheelieTricks';

/**
 * Clean pose names supported by rigid single-sprite anime rider atlases.
 * Missing poses are skipped (never faked with stretched parts).
 */
export type ProRiderPoseName =
  | 'seated'
  | 'tuck'
  | 'wheelie'
  | 'legout'
  | 'sidesaddle'
  | 'standpegs';

export interface ProRiderPoseFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Normalized 0..1 anchors measured inside the trimmed pose sprite */
  hips: Vec2;
  hand: Vec2;
  foot: Vec2;
  head: Vec2;
  headBbox: { x0: number; y0: number; x1: number; y1: number };
  /** Ratio of helmet display width to pose frame height (uniform scale) */
  helmetScaleRatio: number;
  /** Normalized Y inside frame above which spiky hair is masked when Helmet ON */
  hairClipY: number;
}

export interface ProRiderAtlasManifest {
  id: RiderSkinId;
  name: string;
  kind: 'rigid_pose_atlas';
  width: number;
  height: number;
  frames: Partial<Record<ProRiderPoseName, ProRiderPoseFrame>>;
}

export interface ProRiderBikeAnchor {
  seat: Vec2;
  grip: Vec2;
  footrest: Vec2;
  rearWheelContact: Vec2;
  /** Uniform scale multiplier tuned so hands land on grips and feet on pegs/footboard */
  scaleMultiplier: number;
  /** Fine X/Y seat tweak (chassis px) so hips sit cleanly in the saddle pocket */
  seatOffset: Vec2;
  /** Subtle extra rotation (deg) for upright scooter vs sportbike posture */
  baseTiltDeg: number;
  /** Small helmet scale factor tuned per bike class */
  helmetSizeFactor: number;
  /** Optional rider pose names that look poorly proportioned on this specific bike and are skipped */
  skipPoses?: ProRiderPoseName[];
}

/**
 * Single centralized tuning object for all rigid-pose anime riders,
 * springs, pose transitions, hair flutter, helmet layer, and low-quality fallback.
 */
export const PRO_RIDER_CONFIG = {
  /** Smooth crossfade transition duration between clean poses (seconds) */
  transitionSec: 0.3,

  /** Speed thresholds (km/h) */
  tuckEnterSpeedKmh: 92,
  tuckExitSpeedKmh: 76,
  wheelieEnterAngleDeg: 8,
  wheelieExitAngleDeg: 4.5,

  /** Rigid posture motion tuning (visuals only, zero physics impact) */
  motion: {
    maxSpeedLeanDeg: 5.5,
    brakePitchLeanDeg: -6.0,
    steerLeanDeg: 2.2,
    wheelieLeanBackDeg: -4.0,
    idleVibrationAmpPx: 0.75,
    idleVibrationHz: 11.5,
    breathingBobAmpPx: 1.4,
    breathingHz: 0.55,
    suspensionScale: 0.85,
    /** Damped spring stiffness/damping for lean angle & vertical bounce */
    leanStiffness: 110,
    leanDamping: 16,
    bounceStiffness: 145,
    bounceDamping: 18,
    maxDtSec: 0.05,
  },

  /** Subtle high-speed bare-hair flutter (only when Helmet OFF and not in low-quality mode) */
  hairFlutter: {
    startSpeedKmh: 38,
    maxSpeedKmh: 160,
    maxSkewRad: 0.032,
    maxScaleXDelta: 0.018,
    freqHz: 8.5,
  },

  /** Separate helmet + glossy visor layer alignment over the head anchor */
  helmet: {
    /** Proportional full-face shell factor relative to trimmed head height (hair already masked above hairClipY) */
    coverageScale: 0.94,
    /** Vertical offset relative to head anchor (in helmet height fraction, negative = up) */
    offsetYRatio: 0.02,
    offsetXRatio: 0.02,
    visorSheenAlpha: 0.28,
    visorSheenColor: 0xe0f2fe,
  },

  /** Low-quality fallback settings for older/slower Android GPUs */
  lowQuality: {
    disableHairFlutter: true,
    disableVisorSheen: true,
    disableIdleMicroVibration: true,
  },
} as const;

/**
 * Per-bike rigid-rider anchor table (derived directly from each bike chassis's exact
 * `seat`, `grip`, `footpeg`, and `rearWheelContact` pixel coordinates).
 */
export const PRO_RIDER_BIKE_ANCHORS: Record<BikeModelId, ProRiderBikeAnchor> = {
  tmax: {
    seat: BIKE_ANCHORS.tmax.seat,
    grip: BIKE_ANCHORS.tmax.grip,
    footrest: BIKE_ANCHORS.tmax.footpeg,
    rearWheelContact: BIKE_ANCHORS.tmax.rearWheelContact,
    scaleMultiplier: 1.16,
    seatOffset: { x: 2, y: 20 },
    baseTiltDeg: 5,
    helmetSizeFactor: 1.0,
  },
  driver_rr: {
    seat: BIKE_ANCHORS.driver_rr.seat,
    grip: BIKE_ANCHORS.driver_rr.grip,
    footrest: BIKE_ANCHORS.driver_rr.footpeg,
    rearWheelContact: BIKE_ANCHORS.driver_rr.rearWheelContact,
    scaleMultiplier: 1.12,
    seatOffset: { x: 0, y: 16 },
    baseTiltDeg: 6,
    helmetSizeFactor: 1.0,
  },
  driver_sport: {
    seat: BIKE_ANCHORS.driver_sport.seat,
    grip: BIKE_ANCHORS.driver_sport.grip,
    footrest: BIKE_ANCHORS.driver_sport.footpeg,
    rearWheelContact: BIKE_ANCHORS.driver_sport.rearWheelContact,
    scaleMultiplier: 1.12,
    seatOffset: { x: 0, y: 16 },
    baseTiltDeg: 6,
    helmetSizeFactor: 1.0,
  },
  sym_fiddle3: {
    seat: BIKE_ANCHORS.sym_fiddle3.seat,
    grip: BIKE_ANCHORS.sym_fiddle3.grip,
    footrest: BIKE_ANCHORS.sym_fiddle3.footpeg,
    rearWheelContact: BIKE_ANCHORS.sym_fiddle3.rearWheelContact,
    scaleMultiplier: 1.14,
    seatOffset: { x: 0, y: 18 },
    baseTiltDeg: 3,
    helmetSizeFactor: 1.0,
  },
  naked_triple: {
    seat: BIKE_ANCHORS.naked_triple.seat,
    grip: BIKE_ANCHORS.naked_triple.grip,
    footrest: BIKE_ANCHORS.naked_triple.footpeg,
    rearWheelContact: BIKE_ANCHORS.naked_triple.rearWheelContact,
    scaleMultiplier: 1.08,
    seatOffset: { x: 2, y: 16 },
    baseTiltDeg: 5,
    helmetSizeFactor: 1.0,
  },
  peugeot_vogue: {
    seat: BIKE_ANCHORS.peugeot_vogue.seat,
    grip: BIKE_ANCHORS.peugeot_vogue.grip,
    footrest: BIKE_ANCHORS.peugeot_vogue.footpeg,
    rearWheelContact: BIKE_ANCHORS.peugeot_vogue.rearWheelContact,
    scaleMultiplier: 1.10,
    seatOffset: { x: -2, y: 16 },
    baseTiltDeg: 2,
    helmetSizeFactor: 1.0,
    // Stand-on-pegs looks awkward on a narrow bicycle-style moped pedal frame; skip it cleanly
    skipPoses: ['standpegs'],
  },
};

/**
 * Maps game wheelie tricks strictly to clean attached full-body anime poses.
 * Unmatched tricks (one_hand_wave, legs_over_bars, stand_on_seat) return null
 * so we keep the clean `wheelie` pose instead of faking anything.
 */
export function mapTrickToProPose(trick: WheelieTrickId | null | undefined): ProRiderPoseName | null {
  switch (trick) {
    case 'one_leg_kick':
      return 'legout';
    case 'side_saddle':
      return 'sidesaddle';
    case 'stand_on_pegs':
      return 'standpegs';
    default:
      return null;
  }
}

export interface ProPoseSelectionInput {
  availablePoses: ReadonlyArray<ProRiderPoseName>;
  bikeId: BikeModelId;
  speedKmh: number;
  wheelieAngleDeg: number;
  activeTrick?: WheelieTrickId | null;
  currentPose?: ProRiderPoseName;
}

/**
 * Chooses the best available clean rigid pose without ever stretching or faking missing poses.
 */
export function selectProRiderPose(input: ProPoseSelectionInput): ProRiderPoseName {
  const skipped = new Set(PRO_RIDER_BIKE_ANCHORS[input.bikeId]?.skipPoses ?? []);
  const canUse = (p: ProRiderPoseName) => input.availablePoses.includes(p) && !skipped.has(p);

  const cur = input.currentPose ?? 'seated';
  const inWheelie =
    cur === 'wheelie' || cur === 'legout' || cur === 'sidesaddle' || cur === 'standpegs'
      ? input.wheelieAngleDeg >= PRO_RIDER_CONFIG.wheelieExitAngleDeg
      : input.wheelieAngleDeg >= PRO_RIDER_CONFIG.wheelieEnterAngleDeg;

  if (inWheelie) {
    const trickPose = mapTrickToProPose(input.activeTrick);
    if (trickPose && canUse(trickPose)) return trickPose;
    if (canUse('wheelie')) return 'wheelie';
    return 'seated';
  }

  const wantsTuck =
    cur === 'tuck'
      ? input.speedKmh >= PRO_RIDER_CONFIG.tuckExitSpeedKmh
      : input.speedKmh >= PRO_RIDER_CONFIG.tuckEnterSpeedKmh;
  if (wantsTuck && canUse('tuck')) {
    return 'tuck';
  }

  return 'seated';
}

export interface ProRiderSpringState {
  leanDeg: number;
  leanVelDeg: number;
  bouncePx: number;
  bounceVelPx: number;
  activePose: ProRiderPoseName;
  prevPose: ProRiderPoseName;
  transitionElapsedSec: number;
  phaseSec: number;
}

export function createProRiderSpringState(initialPose: ProRiderPoseName = 'seated'): ProRiderSpringState {
  return {
    leanDeg: 0,
    leanVelDeg: 0,
    bouncePx: 0,
    bounceVelPx: 0,
    activePose: initialPose,
    prevPose: initialPose,
    transitionElapsedSec: PRO_RIDER_CONFIG.transitionSec,
    phaseSec: 0,
  };
}

export interface ProRiderSpringStepInput {
  dtSec: number;
  targetPose: ProRiderPoseName;
  speedKmh: number;
  isBraking: boolean;
  steerDeg: number;
  wheelieAngleDeg: number;
  suspensionOffsetPx: number;
  paused?: boolean;
  lowQuality?: boolean;
}

export interface ProRiderMotionOutput {
  leanDeg: number;
  bobOffsetPx: number;
  activePose: ProRiderPoseName;
  prevPose: ProRiderPoseName;
  /** Smoothly eased blend 0..1 from prevPose (0) -> activePose (1) */
  blend: number;
  /** Subtle high-speed hair flutter skew/scaleX when Helmet OFF */
  hairFlutterSkewRad: number;
  hairFlutterScaleX: number;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

/**
 * Pure time-based damped spring & smooth pose-transition stepper (zero allocations).
 * Handles pause, tab-switch clamps, and low-quality fallback cleanly.
 */
export function stepProRiderSpring(
  state: ProRiderSpringState,
  input: ProRiderSpringStepInput
): ProRiderMotionOutput {
  const m = PRO_RIDER_CONFIG.motion;
  const dt = input.paused ? 0 : Math.max(0, Math.min(m.maxDtSec, input.dtSec));
  state.phaseSec += dt;

  // Trigger smooth 0.3s pose crossfade only when pose truly changes
  if (input.targetPose !== state.activePose) {
    state.prevPose = state.activePose;
    state.activePose = input.targetPose;
    state.transitionElapsedSec = 0;
  } else if (dt > 0) {
    state.transitionElapsedSec = Math.min(
      PRO_RIDER_CONFIG.transitionSec,
      state.transitionElapsedSec + dt
    );
  }

  const speedT = Math.max(0, Math.min(1, input.speedKmh / 150));
  const inWheelie = input.wheelieAngleDeg >= PRO_RIDER_CONFIG.wheelieEnterAngleDeg;
  const targetLeanDeg =
    (inWheelie ? m.wheelieLeanBackDeg : speedT * m.maxSpeedLeanDeg) +
    (input.isBraking ? m.brakePitchLeanDeg : 0) +
    Math.max(-1, Math.min(1, input.steerDeg / 20)) * m.steerLeanDeg;

  const targetBouncePx = input.suspensionOffsetPx * m.suspensionScale;

  if (dt > 0) {
    const leanAcc = (targetLeanDeg - state.leanDeg) * m.leanStiffness - state.leanVelDeg * m.leanDamping;
    state.leanVelDeg += leanAcc * dt;
    state.leanDeg += state.leanVelDeg * dt;

    const bounceAcc = (targetBouncePx - state.bouncePx) * m.bounceStiffness - state.bounceVelPx * m.bounceDamping;
    state.bounceVelPx += bounceAcc * dt;
    state.bouncePx += state.bounceVelPx * dt;
  }

  const breath = Math.sin(state.phaseSec * Math.PI * 2 * m.breathingHz) * m.breathingBobAmpPx;
  const microVib =
    input.lowQuality && PRO_RIDER_CONFIG.lowQuality.disableIdleMicroVibration
      ? 0
      : Math.sin(state.phaseSec * Math.PI * 2 * m.idleVibrationHz) *
        m.idleVibrationAmpPx *
        (0.35 + speedT * 0.65);

  const hf = PRO_RIDER_CONFIG.hairFlutter;
  const hfActive = !(input.lowQuality && PRO_RIDER_CONFIG.lowQuality.disableHairFlutter);
  const hfT =
    hfActive && input.speedKmh > hf.startSpeedKmh
      ? Math.max(0, Math.min(1, (input.speedKmh - hf.startSpeedKmh) / (hf.maxSpeedKmh - hf.startSpeedKmh)))
      : 0;
  const wave = Math.sin(state.phaseSec * Math.PI * 2 * hf.freqHz) + 0.35 * Math.sin(state.phaseSec * 29.3);

  const blend =
    state.prevPose === state.activePose
      ? 1
      : easeOutCubic(state.transitionElapsedSec / PRO_RIDER_CONFIG.transitionSec);

  return {
    leanDeg: state.leanDeg,
    bobOffsetPx: state.bouncePx + breath + microVib,
    activePose: state.activePose,
    prevPose: state.prevPose,
    blend,
    hairFlutterSkewRad: hfT * hf.maxSkewRad * wave,
    hairFlutterScaleX: 1 + hfT * hf.maxScaleXDelta * Math.abs(wave),
  };
}

export interface ProRiderTransform {
  /** Pivot-local seat X/Y where pose origin (frame.hips) is anchored */
  x: number;
  y: number;
  /** Strictly uniform scale factor (scaleX === scaleY) */
  uniformScale: number;
  /** Rotation in radians relative to bike container */
  rotationRad: number;
  /** Helmet anchor position in bike container space */
  helmetX: number;
  helmetY: number;
  helmetWidthPx: number;
  helmetRotationRad: number;
}

/**
 * Computes exact uniform scale & container-local placement so ONE rigid sprite sits
 * squarely on the bike's seat anchor, hands land near the handlebar grips, feet land
 * near the pegs/footboard, and the separate helmet+visor rotates locked to the head anchor.
 */
export function computeProRiderTransform(
  bikeId: BikeModelId,
  frame: ProRiderPoseFrame,
  chassisScale: number,
  sprungOffsetPx: number,
  leanDeg: number,
  bobOffsetPx: number,
  helmetNativeAspect = 1
): ProRiderTransform {
  const b = PRO_RIDER_BIKE_ANCHORS[bikeId];
  const s = chassisScale;

  // Pivot-local bike anchors (origin = rear wheel ground contact)
  const seatX = (b.seat.x - b.rearWheelContact.x + b.seatOffset.x) * s;
  const seatY = (b.seat.y - b.rearWheelContact.y + b.seatOffset.y) * s + sprungOffsetPx;
  const gripX = (b.grip.x - b.rearWheelContact.x) * s;
  const gripY = (b.grip.y - b.rearWheelContact.y) * s + sprungOffsetPx;
  const footX = (b.footrest.x - b.rearWheelContact.x) * s;
  const footY = (b.footrest.y - b.rearWheelContact.y) * s + sprungOffsetPx;

  // Derive uniform scale from grip-to-hip AND foot-to-hip spans so body proportions stay natural
  const frameGripDist = Math.hypot((frame.hand.x - frame.hips.x) * frame.w, (frame.hand.y - frame.hips.y) * frame.h);
  const frameFootDist = Math.hypot((frame.foot.x - frame.hips.x) * frame.w, (frame.foot.y - frame.hips.y) * frame.h);
  const bikeGripDist = Math.hypot(gripX - seatX, gripY - seatY);
  const bikeFootDist = Math.hypot(footX - seatX, footY - seatY);

  const rawByGrip = frameGripDist > 12 ? bikeGripDist / frameGripDist : 0.48 * s;
  const rawByFoot = frameFootDist > 12 ? bikeFootDist / frameFootDist : 0.48 * s;
  const uniformScale = Math.max(0.28 * s, Math.min(0.68 * s, (rawByGrip * 0.56 + rawByFoot * 0.44) * b.scaleMultiplier));

  const x = seatX;
  const y = seatY + bobOffsetPx;
  const rotationRad = ((b.baseTiltDeg + leanDeg) * Math.PI) / 180;

  // Local head vector relative to hips origin
  const localHeadX = (frame.head.x - frame.hips.x) * frame.w * uniformScale;
  const localHeadY = (frame.head.y - frame.hips.y) * frame.h * uniformScale;
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);

  const headBboxH = Math.max(frame.h * 0.16, (frame.headBbox.y1 - frame.headBbox.y0) * frame.h);
  const baseHelmetW =
    headBboxH *
    uniformScale *
    PRO_RIDER_CONFIG.helmet.coverageScale *
    b.helmetSizeFactor;
  const helmetH = baseHelmetW / Math.max(0.5, helmetNativeAspect);

  const headOffX = PRO_RIDER_CONFIG.helmet.offsetXRatio * baseHelmetW;
  const headOffY = PRO_RIDER_CONFIG.helmet.offsetYRatio * helmetH;

  const rx = localHeadX + headOffX;
  const ry = localHeadY + headOffY;

  return {
    x,
    y,
    uniformScale,
    rotationRad,
    helmetX: x + rx * cos - ry * sin,
    helmetY: y + rx * sin + ry * cos,
    helmetWidthPx: baseHelmetW,
    helmetRotationRad: rotationRad,
  };
}
