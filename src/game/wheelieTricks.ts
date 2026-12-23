import { BIKES } from './bikes';
import type { BikeModelId } from './types';

/**
 * Single tunable config for the wheelie rider pose, timing, motion, and tricks.
 * Visual layer only — never alters physics, speed, distance, score, or wheelie controls.
 */
export const WHEELIE_POSE_CONFIG = {
  /** Time for the front wheel / pose enter ramp to ease out (s) */
  enterDurationSec: 0.30,
  /** Delay before the rider settles backward after the bike starts lifting (s) */
  riderLagSec: 0.10,
  /** Time for the wheelie exit / recovery ramp to ease in (s) */
  exitDurationSec: 0.30,

  /** Rider torso backward lean range relative to the bike during a wheelie (deg) */
  leanBackMinDeg: 8,
  leanBackMaxDeg: 14,
  leanBackDefaultDeg: 11,
  /** Slight backward helmet/head tilt while keeping eyes forward (deg) */
  headTiltBackDeg: 7,

  /** Gentle floating sway while holding a wheelie (deg) */
  holdSwayDeg: 1.5,
  holdSwayFreqHz: 0.45,
  /** Subtle breathing bob along the rider's spine/hip while holding (px) */
  breathBobPx: 1.2,
  breathFreqHz: 0.65,

  /** Landing suspension bounce spring (bike chassis compresses then rebounds on touchdown) */
  landingBounceImpulsePxSec: 120,
  landingBounceStiffness: 185,
  landingBounceDamping: 17,
  /** Smaller delayed spring for the rider absorbing the landing bounce */
  riderBounceScale: 0.55,
  riderBounceStiffness: 120,
  riderBounceDamping: 13,

  /** Hard safety clamps so angles can never flip or snap */
  maxTorsoBackDeg: -108,
  maxTorsoFwdDeg: -18,
  maxHeadAngleDeg: 28,

  /**
   * Tricks kept enabled because both hands stay wrapped on grips, hips stay on the seat,
   * and both feet stay planted on the pegs/footboard throughout.
   */
  enabledTricks: ['twelve_oclock'] as readonly WheelieTrickId[],
} as const;

export type WheelieTrickId =
  | 'stand_on_pegs'
  | 'one_hand_wave'
  | 'one_leg_kick'
  | 'side_saddle'
  | 'legs_over_bars'
  | 'stand_on_seat'
  | 'twelve_oclock';

export const ALL_WHEELIE_TRICKS: readonly WheelieTrickId[] = [
  'stand_on_pegs',
  'one_hand_wave',
  'one_leg_kick',
  'side_saddle',
  'legs_over_bars',
  'stand_on_seat',
  'twelve_oclock',
] as const;

/**
 * Disabled because they break grip, seat, or footpeg rigidity during a wheelie.
 */
export const DISABLED_WHEELIE_TRICKS: readonly WheelieTrickId[] = [
  'stand_on_pegs',
  'one_hand_wave',
  'one_leg_kick',
  'side_saddle',
  'legs_over_bars',
  'stand_on_seat',
] as const;

export const TRICK_TRANSITION_SEC = WHEELIE_POSE_CONFIG.enterDurationSec;
export const TRICK_SWITCH_SEC = 3.0;
export const WHEELIE_TRICK_ENTRY_DEG = 10;

export interface WheelieTrickState {
  activeTrick: WheelieTrickId | null;
  fromTrick: WheelieTrickId | null;
  lastTrick: WheelieTrickId | null;
  /** 0 = normal riding pose, 1 = full trick pose */
  blend: number;
  /** 0..1 crossfade when switching tricks mid-wheelie */
  switchBlend: number;
  /** Seconds spent holding the current trick */
  trickElapsedSec: number;
  /** Monotonic animation clock for breathing / hold sway */
  animPhaseSec: number;
  /** Whether the wheelie was active on the previous step */
  wasWheelieActive: boolean;
  /** Visual-only extra lift degrees (used by twelve_oclock; never alters physics!) */
  extraPitchDeg: number;
  /** True when rear fender/tail is scraping sparks in twelve_oclock */
  emitScrapeSparks: boolean;

  // --- Wheelie pose timing & spring state (mutated in place, zero allocations) ---
  /** Linear progress 0..1 of the bike wheelie enter/exit ramp */
  poseProgress: number;
  /** Linear progress 0..1 of the rider weight-shift ramp (delayed 0.1s after enter) */
  riderLagProgress: number;
  /** Seconds since the current wheelie engaged */
  wheelieHoldSec: number;
  /** Eased rider backward-lean weight 0..1 */
  riderWeight: number;
  /** Gentle hold sway angle (deg, within +-holdSwayDeg) */
  swayDeg: number;
  /** Subtle breathing bob offset (px, within +-breathBobPx) */
  breathBobPx: number;
  /** Bike chassis landing suspension bounce offset (px, + = down) */
  landingBouncePx: number;
  landingBounceVel: number;
  /** Delayed smaller rider absorption bounce offset (px, + = down) */
  riderBouncePx: number;
  riderBounceVel: number;
}

export function createWheelieTrickState(): WheelieTrickState {
  return {
    activeTrick: null,
    fromTrick: null,
    lastTrick: null,
    blend: 0,
    switchBlend: 1,
    trickElapsedSec: 0,
    animPhaseSec: 0,
    wasWheelieActive: false,
    extraPitchDeg: 0,
    emitScrapeSparks: false,
    poseProgress: 0,
    riderLagProgress: 0,
    wheelieHoldSec: 0,
    riderWeight: 0,
    swayDeg: 0,
    breathBobPx: 0,
    landingBouncePx: 0,
    landingBounceVel: 0,
    riderBouncePx: 0,
    riderBounceVel: 0,
  };
}

/**
 * Returns ONLY tricks that keep both hands on grips, hips on seat, and feet on pegs.
 */
export function getCompatibleTricks(_bikeId: BikeModelId): readonly WheelieTrickId[] {
  return WHEELIE_POSE_CONFIG.enabledTricks;
}

export function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

export function easeInCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x;
}

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function pickNextTrick(
  bikeId: BikeModelId,
  lastTrick: WheelieTrickId | null,
  rng: () => number = Math.random
): WheelieTrickId {
  const compatible = getCompatibleTricks(bikeId);
  const candidates =
    compatible.length > 1 && lastTrick
      ? compatible.filter((t) => t !== lastTrick)
      : compatible;
  const r = Math.max(0, Math.min(0.999999, rng()));
  return candidates[Math.floor(r * candidates.length)];
}

/**
 * Advances the wheelie pose timing, hold sway, landing bounce springs, and compatible trick blend.
 * Pure visual layer: never touches speed, wheelieAngle, distance, or score.
 */
export function stepWheelieTrickState(
  state: WheelieTrickState,
  bikeId: BikeModelId,
  wheelieAngleDeg: number,
  isWheelieActive: boolean,
  rawDt: number,
  rng: () => number = Math.random
): void {
  const dt = Math.max(0, Math.min(rawDt, 0.05));
  if (dt <= 0) return;

  const cfg = WHEELIE_POSE_CONFIG;
  state.animPhaseSec += dt;

  const engaged = isWheelieActive || wheelieAngleDeg >= WHEELIE_TRICK_ENTRY_DEG;
  const enterRate = dt / Math.max(0.05, cfg.enterDurationSec);
  const exitRate = dt / Math.max(0.05, cfg.exitDurationSec);

  if (engaged && !state.wasWheelieActive) {
    // Entering a new wheelie — start hold timer so rider lags behind bike by riderLagSec
    const next = pickNextTrick(bikeId, state.lastTrick, rng);
    state.fromTrick = state.activeTrick;
    state.activeTrick = next;
    state.lastTrick = next;
    state.trickElapsedSec = 0;
    state.wheelieHoldSec = 0;
    state.switchBlend = state.fromTrick ? 0 : 1;
  } else if (engaged) {
    state.wheelieHoldSec += dt;
    if (state.activeTrick) {
      state.trickElapsedSec += dt;
      if (state.trickElapsedSec >= TRICK_SWITCH_SEC && getCompatibleTricks(bikeId).length > 1) {
        const next = pickNextTrick(bikeId, state.activeTrick, rng);
        state.fromTrick = state.activeTrick;
        state.activeTrick = next;
        state.lastTrick = next;
        state.trickElapsedSec = 0;
        state.switchBlend = 0;
      }
    }
  } else if (state.wasWheelieActive) {
    // Exiting a wheelie — trigger a crisp damped suspension bounce scaled to wheelie height
    const liftFactor = Math.max(0.35, Math.min(1, Math.max(state.poseProgress, wheelieAngleDeg / 26)));
    state.landingBounceVel += cfg.landingBounceImpulsePxSec * liftFactor;
    state.wheelieHoldSec = 0;
  }

  state.wasWheelieActive = engaged;

  if (engaged) {
    state.poseProgress = Math.min(1, state.poseProgress + enterRate);
    if (state.wheelieHoldSec >= cfg.riderLagSec) {
      state.riderLagProgress = Math.min(1, state.riderLagProgress + enterRate);
    }
    state.riderWeight = easeOutCubic(state.riderLagProgress);

    state.blend = Math.min(1, state.blend + enterRate);
    if (state.switchBlend < 1) {
      state.switchBlend = Math.min(1, state.switchBlend + enterRate);
      if (state.switchBlend >= 1) {
        state.fromTrick = null;
      }
    }
  } else {
    state.poseProgress = Math.max(0, state.poseProgress - exitRate);
    state.riderLagProgress = Math.max(0, state.riderLagProgress - exitRate);
    state.riderWeight = easeInCubic(state.riderLagProgress);

    state.blend = Math.max(0, state.blend - exitRate);
    if (state.blend === 0) {
      state.activeTrick = null;
      state.fromTrick = null;
      state.trickElapsedSec = 0;
      state.switchBlend = 1;
    }
  }

  // Gentle floating sway (+-1.5 deg) & subtle breathing bob (1.2 px) while holding
  const holdFactor = state.riderWeight;
  state.swayDeg =
    Math.sin(state.animPhaseSec * Math.PI * 2 * cfg.holdSwayFreqHz) *
    cfg.holdSwayDeg *
    holdFactor;
  state.breathBobPx =
    Math.sin(state.animPhaseSec * Math.PI * 2 * cfg.breathFreqHz) *
    cfg.breathBobPx *
    holdFactor;

  // Frame-rate independent substepped springs for landing suspension bounce + rider absorption
  const substeps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / substeps;
  for (let i = 0; i < substeps; i++) {
    const bikeAcc =
      -cfg.landingBounceStiffness * state.landingBouncePx -
      cfg.landingBounceDamping * state.landingBounceVel;
    state.landingBounceVel += bikeAcc * h;
    state.landingBouncePx += state.landingBounceVel * h;

    const riderTarget = state.landingBouncePx * cfg.riderBounceScale;
    const riderAcc =
      cfg.riderBounceStiffness * (riderTarget - state.riderBouncePx) -
      cfg.riderBounceDamping * state.riderBounceVel;
    state.riderBounceVel += riderAcc * h;
    state.riderBouncePx += state.riderBounceVel * h;
  }

  // Clamp tiny spring noise back to rest
  if (
    Math.abs(state.landingBouncePx) < 0.02 &&
    Math.abs(state.landingBounceVel) < 0.2
  ) {
    state.landingBouncePx = 0;
    state.landingBounceVel = 0;
  }
  if (
    Math.abs(state.riderBouncePx) < 0.02 &&
    Math.abs(state.riderBounceVel) < 0.2
  ) {
    state.riderBouncePx = 0;
    state.riderBounceVel = 0;
  }

  // Clamp extreme offsets strictly
  state.landingBouncePx = Math.max(-10, Math.min(12, state.landingBouncePx));
  state.riderBouncePx = Math.max(-6, Math.min(8, state.riderBouncePx));

  // Visual-only extra lift for 12 o'clock scrape (rear wheel stays pinned on ground!)
  const easedBlend = engaged ? easeOutCubic(state.blend) : easeInCubic(state.blend);
  const easedSwitch = easeInOutCubic(state.switchBlend);
  const activeIsTwelve = state.activeTrick === 'twelve_oclock' ? easedSwitch : 0;
  const fromIsTwelve = state.fromTrick === 'twelve_oclock' ? 1 - easedSwitch : 0;
  const twelveWeight = Math.min(1, easedBlend * (activeIsTwelve + fromIsTwelve));

  const bikeClass = BIKES[bikeId]?.bikeClass ?? 'Scooter';
  const maxExtra =
    bikeClass === 'Moped'
      ? 10
      : bikeClass === 'Scooter'
        ? 14
        : 16;
  const headroom = Math.max(0, 56 - wheelieAngleDeg);
  state.extraPitchDeg = Math.min(maxExtra * twelveWeight, headroom);

  const effectiveAngle = wheelieAngleDeg + state.extraPitchDeg;
  state.emitScrapeSparks = twelveWeight > 0.55 && effectiveAngle >= 34;
}

export function resetWheelieTrickState(state: WheelieTrickState): void {
  state.activeTrick = null;
  state.fromTrick = null;
  state.blend = 0;
  state.switchBlend = 1;
  state.trickElapsedSec = 0;
  state.wasWheelieActive = false;
  state.extraPitchDeg = 0;
  state.emitScrapeSparks = false;
  state.poseProgress = 0;
  state.riderLagProgress = 0;
  state.wheelieHoldSec = 0;
  state.riderWeight = 0;
  state.swayDeg = 0;
  state.breathBobPx = 0;
  state.landingBouncePx = 0;
  state.landingBounceVel = 0;
  state.riderBouncePx = 0;
  state.riderBounceVel = 0;
}

export function getActiveTrickWeights(state: WheelieTrickState): {
  primary: WheelieTrickId | null;
  primaryW: number;
  secondary: WheelieTrickId | null;
  secondaryW: number;
} {
  const b = state.wasWheelieActive ? easeOutCubic(state.blend) : easeInCubic(state.blend);
  if (b <= 0.001 || !state.activeTrick) {
    return { primary: null, primaryW: 0, secondary: null, secondaryW: 0 };
  }
  if (!state.fromTrick || state.switchBlend >= 0.999) {
    return { primary: state.activeTrick, primaryW: b, secondary: null, secondaryW: 0 };
  }
  const s = easeInOutCubic(state.switchBlend);
  return {
    primary: state.activeTrick,
    primaryW: b * s,
    secondary: state.fromTrick,
    secondaryW: b * (1 - s),
  };
}
