import { BIKES } from './bikes';
import type { BikeModelId } from './types';

/**
 * Pure decoupled Pro Wheelie Tricks state machine (zero Phaser imports).
 *
 * 7 iconic stunt wheelie tricks (visual only — ZERO change to physics, speed, or score):
 *   1. stand_on_pegs  — Stand-up on pegs (or footboard/pedals)
 *   2. one_hand_wave  — One-hand wave overhead
 *   3. one_leg_kick   — One leg kicked out backward
 *   4. side_saddle    — Side saddle
 *   5. legs_over_bars — Legs over the handlebars
 *   6. stand_on_seat  — Standing on the seat
 *   7. twelve_oclock  — 12 o'clock steep wheelie with rear scrape & sparks
 *
 * Rules:
 * - Random pick on each wheelie, NEVER the same trick twice in a row.
 * - Smooth eased transitions (~0.30 s) in and out; releasing mid-trick eases back safely.
 * - If a wheelie lasts over 3.0 s, smoothly switch to a different compatible trick.
 * - Adapts/skips tricks that do not fit a bike's shape (scooters, maxi-scooter, moped).
 */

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

export const TRICK_TRANSITION_SEC = 0.30;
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
  /** Monotonic animation clock for waves / breathing / balance micro-motion */
  animPhaseSec: number;
  /** Whether the wheelie was active on the previous step */
  wasWheelieActive: boolean;
  /** Visual-only extra lift degrees (used by twelve_oclock; never alters physics!) */
  extraPitchDeg: number;
  /** True when rear fender/tail is scraping sparks in twelve_oclock */
  emitScrapeSparks: boolean;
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
  };
}

/**
 * Returns the tricks compatible with each bike's frame geometry.
 * - Naked bike (tank + high pegs): all 7 tricks.
 * - Maxi-scooter (tall windshield) & scooters (step-through front shroud): skip legs_over_bars.
 * - Moped (tiny bicycle saddle + narrow frame): skip legs_over_bars and stand_on_seat.
 */
export function getCompatibleTricks(bikeId: BikeModelId): readonly WheelieTrickId[] {
  const bikeClass = BIKES[bikeId]?.bikeClass ?? 'Scooter';
  if (bikeClass === 'Naked') {
    return ALL_WHEELIE_TRICKS;
  }
  if (bikeClass === 'Moped') {
    return [
      'stand_on_pegs',
      'one_hand_wave',
      'one_leg_kick',
      'side_saddle',
      'twelve_oclock',
    ];
  }
  // Maxi-scooter & Scooter
  return [
    'stand_on_pegs',
    'one_hand_wave',
    'one_leg_kick',
    'side_saddle',
    'stand_on_seat',
    'twelve_oclock',
  ];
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
 * Advances the wheelie trick state machine with smooth ~0.30 s transitions.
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

  state.animPhaseSec += dt;

  const engaged = isWheelieActive || wheelieAngleDeg >= WHEELIE_TRICK_ENTRY_DEG;

  if (engaged && !state.wasWheelieActive) {
    // Entering a new wheelie — pick a random compatible trick, never the same as last
    const next = pickNextTrick(bikeId, state.lastTrick, rng);
    state.fromTrick = state.activeTrick;
    state.activeTrick = next;
    state.lastTrick = next;
    state.trickElapsedSec = 0;
    state.switchBlend = state.fromTrick ? 0 : 1;
  } else if (engaged && state.activeTrick) {
    state.trickElapsedSec += dt;
    if (state.trickElapsedSec >= TRICK_SWITCH_SEC) {
      // Held > 3 s — smoothly transition into a different compatible trick
      const next = pickNextTrick(bikeId, state.activeTrick, rng);
      state.fromTrick = state.activeTrick;
      state.activeTrick = next;
      state.lastTrick = next;
      state.trickElapsedSec = 0;
      state.switchBlend = 0;
    }
  }

  state.wasWheelieActive = engaged;

  // Smooth linear ramp -> eased in pose evaluation (~0.30 s in / out / crossfade)
  const stepRate = dt / TRICK_TRANSITION_SEC;
  if (engaged) {
    state.blend = Math.min(1, state.blend + stepRate);
    if (state.switchBlend < 1) {
      state.switchBlend = Math.min(1, state.switchBlend + stepRate);
      if (state.switchBlend >= 1) {
        state.fromTrick = null;
      }
    }
  } else {
    state.blend = Math.max(0, state.blend - stepRate);
    if (state.blend === 0) {
      state.activeTrick = null;
      state.fromTrick = null;
      state.trickElapsedSec = 0;
      state.switchBlend = 1;
    }
  }

  // Visual-only extra lift for 12 o'clock scrape (rear wheel stays pinned on ground!)
  const easedBlend = easeInOutCubic(state.blend);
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
  // Cap so total visual angle never folds awkwardly past ~56° (real 12 o'clock scraper feel)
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
}

export function getActiveTrickWeights(state: WheelieTrickState): {
  primary: WheelieTrickId | null;
  primaryW: number;
  secondary: WheelieTrickId | null;
  secondaryW: number;
} {
  const b = easeInOutCubic(state.blend);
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
