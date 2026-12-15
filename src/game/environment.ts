import { RACE_LENGTH_M } from './physics';

export type DayPhaseId = 'day' | 'afternoon' | 'sunset' | 'twilight' | 'night';

export interface EnvironmentState {
  // Normalized 0..1 race progress
  progress: number;
  // Zone weights (smooth crossfades 0..1 across Algerian highway regions)
  coastalAlpha: number;
  algiersAlpha: number;
  forestAlpha: number;
  ruralAlpha: number;
  modernAlpha: number;
  // Day/Night sky layer weights (sum-like blend for crisp 60fps Canvas rendering)
  dayPhase: DayPhaseId;
  afternoonFactor: number;
  sunsetAlpha: number;
  twilightAlpha: number;
  nightAlpha: number;
  // Lighting intensities (0..1)
  sunY: number;
  sunAlpha: number;
  moonAlpha: number;
  starAlpha: number;
  headlightIntensity: number;
  streetLightIntensity: number;
  cityWindowIntensity: number;
  ambientDarkness: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Pure computation of the active Algerian landscape zone blends and
 * continuous 5-stage Day -> Afternoon -> Sunset -> Twilight -> Night cycle.
 */
export function computeEnvironmentState(
  distanceM: number,
  raceLengthM: number = RACE_LENGTH_M
): EnvironmentState {
  const progress = clamp01(distanceM / Math.max(1, raceLengthM));

  // 1. Algerian Landscape Zones along the highway:
  //    0.00 - 0.24: Mediterranean Coastal Highway
  //    0.18 - 0.46: Algiers Skyline & Maqam Echahid
  //    0.40 - 0.68: Kabyle / Atlas Forest & Mountains
  //    0.62 - 0.84: Rural Algerian Countryside
  //    0.76 - 1.00: Modern Illuminated Expressway
  const coastalAlpha = 1 - smoothstep(0.18, 0.28, progress);
  const algiersAlpha =
    smoothstep(0.16, 0.26, progress) * (1 - smoothstep(0.42, 0.54, progress));
  const forestAlpha =
    smoothstep(0.38, 0.48, progress) * (1 - smoothstep(0.64, 0.74, progress));
  const ruralAlpha =
    smoothstep(0.60, 0.68, progress) * (1 - smoothstep(0.78, 0.88, progress));
  const modernAlpha = smoothstep(0.74, 0.84, progress);

  // 2. Continuous Day -> Afternoon -> Sunset -> Twilight -> Night cycle
  let dayPhase: DayPhaseId = 'day';
  if (progress >= 0.78) dayPhase = 'night';
  else if (progress >= 0.61) dayPhase = 'twilight';
  else if (progress >= 0.41) dayPhase = 'sunset';
  else if (progress >= 0.21) dayPhase = 'afternoon';

  const afternoonFactor = smoothstep(0.18, 0.34, progress) * (1 - smoothstep(0.42, 0.56, progress));
  const sunsetAlpha = smoothstep(0.34, 0.48, progress) * (1 - smoothstep(0.62, 0.74, progress));
  const twilightAlpha = smoothstep(0.54, 0.66, progress) * (1 - smoothstep(0.76, 0.88, progress));
  const nightAlpha = smoothstep(0.72, 0.85, progress);

  // Sun arcs down toward the horizon during afternoon/sunset; moon & stars rise at twilight/night
  const sunProgress = clamp01(progress / 0.70);
  const sunY = 92 + sunProgress * 220;
  const sunAlpha = clamp01(1 - smoothstep(0.58, 0.73, progress));
  const moonAlpha = smoothstep(0.72, 0.86, progress);
  const starAlpha = smoothstep(0.66, 0.84, progress);

  // Headlights, streetlamps & building windows fade smoothly in from twilight through night
  const eveningStart = smoothstep(0.55, 0.78, progress);
  const headlightIntensity = 0.16 + eveningStart * 0.84;
  const streetLightIntensity = smoothstep(0.56, 0.76, progress);
  const cityWindowIntensity = smoothstep(0.52, 0.74, progress);
  const ambientDarkness = smoothstep(0.48, 0.86, progress) * 0.56;

  return {
    progress,
    coastalAlpha,
    algiersAlpha,
    forestAlpha,
    ruralAlpha,
    modernAlpha,
    dayPhase,
    afternoonFactor,
    sunsetAlpha,
    twilightAlpha,
    nightAlpha,
    sunY,
    sunAlpha,
    moonAlpha,
    starAlpha,
    headlightIntensity,
    streetLightIntensity,
    cityWindowIntensity,
    ambientDarkness,
  };
}
