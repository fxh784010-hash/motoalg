import type { AudioProfileId, AudioVolumeSettings, BikeModelId } from './types';

export const TEMP_WAV_ASSETS = {
  motocrossLoop: '/assets/aistudio/mixkit-motocross-motorcycle-engine-2727_ee435ad5.wav',
  racingSpeedUp: '/assets/aistudio/mixkit-racing-motorcycle-speeding-up-2724_2f614921.wav',
  gearshiftRev: '/assets/aistudio/mixkit-motorcycle-engine-doing-gearshift-2725_62bcf824.wav',
} as const;

export type AudioSlotKey =
  | 'startup'
  | 'idleLoop'
  | 'accelLoop'
  | 'highRpmLoop'
  | 'decelLoop'
  | 'exhaustPop'
  | 'shutdown';

export const AUDIO_SLOT_LABELS: { key: AudioSlotKey; label: string }[] = [
  { key: 'startup', label: 'Engine Startup' },
  { key: 'idleLoop', label: 'Idle Loop' },
  { key: 'accelLoop', label: 'Acceleration Loop' },
  { key: 'highRpmLoop', label: 'High RPM Loop' },
  { key: 'decelLoop', label: 'Deceleration Loop' },
  { key: 'exhaustPop', label: 'Exhaust Pop' },
  { key: 'shutdown', label: 'Engine Shutdown' },
];

export interface AudioAssetSlot {
  /** Local audio path; swap this URL per slot when dedicated recordings are added */
  url: string;
  /** True while using the temporary uploaded WAV SFX placeholders */
  isTemporaryPlaceholder: boolean;
  placeholderSourceLabel: string;
  clipStartSec: number;
  clipEndSec: number;
  crossfadeSec: number;
  baseGain: number;
  baseRate: number;
}

export interface MotorcycleAudioProfile {
  id: AudioProfileId;
  displayName: string;
  characterSummary: string;
  placeholderNotice: string;
  /** High-pass cutoff (Hz): 20Hz for deep TMAX, ~175Hz for light Peugeot 103 moped */
  highPassHz: number;
  /** Low-shelf gain (dB) at 115Hz for deep low-end body */
  lowShelfDb: number;
  /** Mid-band presence peak frequency (Hz) and gain (dB) */
  presenceHz: number;
  presenceDb: number;
  presenceQ: number;
  /** Dynamic low-pass sweep range from idle -> redline */
  lowPassIdleHz: number;
  lowPassRedlineHz: number;
  lowPassQ: number;
  /** Pitch scale curve across 0..1 normalized RPM */
  pitchAtIdle: number;
  pitchAtRedline: number;
  /** Subtle distortion warmth (0 = clean smooth, 0.25 = sporty bark, 0.14 = 2-stroke buzz) */
  driveAmount: number;
  /** Idle pulse cadence frequency (Hz) & modulation depth for natural "tak tak tak" idle beat */
  idleCadenceHz: number;
  idlePulseDepth: number;
  /** Exhaust pop resonance pitch & burst envelope */
  popFilterHz: number;
  popRateMin: number;
  popRateMax: number;
  popBaseGain: number;
  slots: Record<AudioSlotKey, AudioAssetSlot>;
}

export const AUDIO_PROFILES: Record<AudioProfileId, MotorcycleAudioProfile> = {
  tmax: {
    id: 'tmax',
    displayName: 'TMAX',
    characterSummary: 'Deep, smooth twin-cylinder maxi-scooter sound',
    placeholderNotice: 'Temporary WAV SFX mapped to dedicated TMAX asset slots',
    highPassHz: 28,
    lowShelfDb: 5.5,
    presenceHz: 340,
    presenceDb: 1.5,
    presenceQ: 0.9,
    lowPassIdleHz: 390,
    lowPassRedlineHz: 1850,
    lowPassQ: 0.85,
    pitchAtIdle: 0.68,
    pitchAtRedline: 1.18,
    driveAmount: 0.06,
    idleCadenceHz: 9.2,
    idlePulseDepth: 0.14,
    popFilterHz: 320,
    popRateMin: 0.72,
    popRateMax: 0.88,
    popBaseGain: 0.42,
    slots: {
      startup: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (0.6s–2.1s)',
        clipStartSec: 0.6,
        clipEndSec: 2.1,
        crossfadeSec: 0.03,
        baseGain: 0.65,
        baseRate: 0.76,
      },
      idleLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (0.4s–1.7s)',
        clipStartSec: 0.45,
        clipEndSec: 1.65,
        crossfadeSec: 0.08,
        baseGain: 0.72,
        baseRate: 0.72,
      },
      accelLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (4.2s–9.8s)',
        clipStartSec: 4.2,
        clipEndSec: 9.8,
        crossfadeSec: 0.1,
        baseGain: 0.68,
        baseRate: 0.76,
      },
      highRpmLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: racing-2724 (2.3s–4.6s)',
        clipStartSec: 2.3,
        clipEndSec: 4.6,
        crossfadeSec: 0.09,
        baseGain: 0.64,
        baseRate: 0.78,
      },
      decelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (11.6s–13.8s)',
        clipStartSec: 11.6,
        clipEndSec: 13.8,
        crossfadeSec: 0.08,
        baseGain: 0.66,
        baseRate: 0.78,
      },
      exhaustPop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 transient pop',
        clipStartSec: 3.05,
        clipEndSec: 3.3,
        crossfadeSec: 0.01,
        baseGain: 0.48,
        baseRate: 0.78,
      },
      shutdown: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (17.2s–19.3s)',
        clipStartSec: 17.2,
        clipEndSec: 19.3,
        crossfadeSec: 0.02,
        baseGain: 0.68,
        baseRate: 0.74,
      },
    },
  },

  driver_rr: {
    id: 'driver_rr',
    displayName: 'DRIVER RR',
    characterSummary: 'Sharper, sporty high-response street engine sound',
    placeholderNotice: 'Temporary WAV SFX mapped to dedicated DRIVER RR asset slots',
    highPassHz: 75,
    lowShelfDb: 1.5,
    presenceHz: 760,
    presenceDb: 5.5,
    presenceQ: 1.65,
    lowPassIdleHz: 640,
    lowPassRedlineHz: 3400,
    lowPassQ: 1.75,
    pitchAtIdle: 0.94,
    pitchAtRedline: 1.58,
    driveAmount: 0.22,
    idleCadenceHz: 11.6,
    idlePulseDepth: 0.18,
    popFilterHz: 780,
    popRateMin: 1.05,
    popRateMax: 1.32,
    popBaseGain: 0.64,
    slots: {
      startup: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (1.2s–2.6s)',
        clipStartSec: 1.2,
        clipEndSec: 2.6,
        crossfadeSec: 0.03,
        baseGain: 0.72,
        baseRate: 1.04,
      },
      idleLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (0.55s–1.75s)',
        clipStartSec: 0.55,
        clipEndSec: 1.75,
        crossfadeSec: 0.07,
        baseGain: 0.68,
        baseRate: 0.98,
      },
      accelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (4.5s–10.8s)',
        clipStartSec: 4.5,
        clipEndSec: 10.8,
        crossfadeSec: 0.09,
        baseGain: 0.76,
        baseRate: 1.02,
      },
      highRpmLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: racing-2724 (2.0s–4.8s)',
        clipStartSec: 2.0,
        clipEndSec: 4.8,
        crossfadeSec: 0.08,
        baseGain: 0.8,
        baseRate: 1.05,
      },
      decelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (11.5s–13.7s)',
        clipStartSec: 11.5,
        clipEndSec: 13.7,
        crossfadeSec: 0.08,
        baseGain: 0.72,
        baseRate: 1.04,
      },
      exhaustPop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: racing-2724 sharp pop transient',
        clipStartSec: 1.45,
        clipEndSec: 1.7,
        crossfadeSec: 0.01,
        baseGain: 0.72,
        baseRate: 1.18,
      },
      shutdown: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (12.4s–14.5s)',
        clipStartSec: 12.4,
        clipEndSec: 14.5,
        crossfadeSec: 0.02,
        baseGain: 0.7,
        baseRate: 1.02,
      },
    },
  },

  peugeot_103: {
    id: 'peugeot_103',
    displayName: 'Peugeot 103',
    characterSummary: 'Light, classic high-cadence 2-stroke moped sound',
    placeholderNotice: 'Temporary WAV SFX mapped to dedicated Peugeot 103 asset slots',
    highPassHz: 185,
    lowShelfDb: -5.0,
    presenceHz: 1220,
    presenceDb: 6.5,
    presenceQ: 2.1,
    lowPassIdleHz: 1150,
    lowPassRedlineHz: 4200,
    lowPassQ: 2.0,
    pitchAtIdle: 1.32,
    pitchAtRedline: 2.15,
    driveAmount: 0.14,
    idleCadenceHz: 15.8,
    idlePulseDepth: 0.2,
    popFilterHz: 1280,
    popRateMin: 1.45,
    popRateMax: 1.78,
    popBaseGain: 0.48,
    slots: {
      startup: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: racing-2724 (0.15s–1.15s)',
        clipStartSec: 0.15,
        clipEndSec: 1.15,
        crossfadeSec: 0.02,
        baseGain: 0.58,
        baseRate: 1.42,
      },
      idleLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (14.8s–16.4s)',
        clipStartSec: 14.8,
        clipEndSec: 16.4,
        crossfadeSec: 0.07,
        baseGain: 0.6,
        baseRate: 1.38,
      },
      accelLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: racing-2724 (1.6s–4.4s)',
        clipStartSec: 1.6,
        clipEndSec: 4.4,
        crossfadeSec: 0.08,
        baseGain: 0.62,
        baseRate: 1.36,
      },
      highRpmLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: racing-2724 (2.7s–4.7s)',
        clipStartSec: 2.7,
        clipEndSec: 4.7,
        crossfadeSec: 0.08,
        baseGain: 0.66,
        baseRate: 1.46,
      },
      decelLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (15.0s–17.6s)',
        clipStartSec: 15.0,
        clipEndSec: 17.6,
        crossfadeSec: 0.08,
        baseGain: 0.58,
        baseRate: 1.34,
      },
      exhaustPop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 light snap',
        clipStartSec: 4.9,
        clipEndSec: 5.1,
        crossfadeSec: 0.01,
        baseGain: 0.48,
        baseRate: 1.56,
      },
      shutdown: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (17.5s–19.4s)',
        clipStartSec: 17.5,
        clipEndSec: 19.4,
        crossfadeSec: 0.02,
        baseGain: 0.56,
        baseRate: 1.44,
      },
    },
  },

  vms: {
    id: 'vms',
    displayName: 'VMS',
    characterSummary: 'Smooth urban Algerian scooter midrange engine cadence',
    placeholderNotice: 'Temporary WAV SFX mapped to dedicated VMS asset slots',
    highPassHz: 62,
    lowShelfDb: 2.2,
    presenceHz: 540,
    presenceDb: 3.8,
    presenceQ: 1.3,
    lowPassIdleHz: 520,
    lowPassRedlineHz: 2450,
    lowPassQ: 1.25,
    pitchAtIdle: 0.84,
    pitchAtRedline: 1.36,
    driveAmount: 0.12,
    idleCadenceHz: 13.0,
    idlePulseDepth: 0.16,
    popFilterHz: 560,
    popRateMin: 0.9,
    popRateMax: 1.12,
    popBaseGain: 0.5,
    slots: {
      startup: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (0.85s–2.3s)',
        clipStartSec: 0.85,
        clipEndSec: 2.3,
        crossfadeSec: 0.03,
        baseGain: 0.66,
        baseRate: 0.88,
      },
      idleLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (0.5s–1.7s)',
        clipStartSec: 0.5,
        clipEndSec: 1.7,
        crossfadeSec: 0.08,
        baseGain: 0.68,
        baseRate: 0.86,
      },
      accelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (4.7s–10.5s)',
        clipStartSec: 4.7,
        clipEndSec: 10.5,
        crossfadeSec: 0.09,
        baseGain: 0.72,
        baseRate: 0.88,
      },
      highRpmLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: racing-2724 (2.1s–4.5s)',
        clipStartSec: 2.1,
        clipEndSec: 4.5,
        crossfadeSec: 0.08,
        baseGain: 0.72,
        baseRate: 0.9,
      },
      decelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: gearshift-2725 (11.7s–13.8s)',
        clipStartSec: 11.7,
        clipEndSec: 13.8,
        crossfadeSec: 0.08,
        baseGain: 0.68,
        baseRate: 0.9,
      },
      exhaustPop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 crisp pop',
        clipStartSec: 3.05,
        clipEndSec: 3.3,
        crossfadeSec: 0.01,
        baseGain: 0.56,
        baseRate: 0.95,
      },
      shutdown: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Temp SFX: motocross-2727 (17.3s–19.3s)',
        clipStartSec: 17.3,
        clipEndSec: 19.3,
        crossfadeSec: 0.02,
        baseGain: 0.64,
        baseRate: 0.88,
      },
    },
  },
};

export const AUDIO_PROFILE_LIST: MotorcycleAudioProfile[] = [
  AUDIO_PROFILES.tmax,
  AUDIO_PROFILES.driver_rr,
  AUDIO_PROFILES.vms,
  AUDIO_PROFILES.peugeot_103,
];

export const DEFAULT_AUDIO_VOLUME_SETTINGS: AudioVolumeSettings = {
  master: 0.85,
  engine: 0.85,
  exhaustPops: 0.8,
  startupShutdown: 0.85,
  effects: 0.8,
  profileOverride: 'auto',
};

export function resolveAudioProfileId(
  bikeId: BikeModelId,
  override: 'auto' | AudioProfileId = 'auto'
): AudioProfileId {
  if (override !== 'auto') return override;
  if (bikeId === 'tmax') return 'tmax';
  return 'driver_rr';
}

export interface EngineTelemetryInput {
  speedKmh: number;
  maxSpeedKmh: number;
  throttle: number; // 0..1
  brakePressure: number; // 0..1
  isWheelie: boolean;
  isBurnout?: boolean;
  burnoutIntensity?: number;
}

export interface EngineMixResult {
  rpmNormalized: number; // 0..1
  playbackRateScale: number;
  filterCutoffHz: number;
  idleGain: number;
  accelGain: number;
  highRpmGain: number;
  decelGain: number;
  idlePulseDepth: number;
  brakeSquealGain: number;
  burnoutScreechGain: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Pure DSP mix calculation so engine RPM, crossfade gains, pitch curve,
 * low-pass sweep, idle cadence pulse, and tire burnout/brake mix are deterministic.
 */
export function computeEngineMix(
  profile: MotorcycleAudioProfile,
  input: EngineTelemetryInput
): EngineMixResult {
  const maxSpd = Math.max(60, input.maxSpeedKmh);
  const speedRatio = clamp01(input.speedKmh / maxSpd);
  const throttle = clamp01(input.throttle);
  const brake = clamp01(input.brakePressure);
  const isBurnout = Boolean(input.isBurnout);
  const burnoutIntensity = clamp01(input.burnoutIntensity ?? (isBurnout ? throttle : 0));

  // Throttle, wheelie load, and rear-wheel burnout spin raise engine RPM realistically
  const loadBoost = throttle * 0.16 + (input.isWheelie ? 0.08 : 0) - (isBurnout ? 0 : brake * 0.12);
  const baseRpm = clamp01(speedRatio * 0.88 + loadBoost);
  const rpm = isBurnout ? Math.max(baseRpm, 0.56 + burnoutIntensity * 0.36) : baseRpm;

  const isDecelerating =
    !isBurnout && ((throttle < 0.12 && speedRatio > 0.18) || (brake > 0.1 && speedRatio > 0.08));

  // Smooth equal-feel crossfades across idle -> accel -> highRpm -> decel
  const idleGain = (1 - smoothstep(0.08, 0.45, rpm)) * (isDecelerating ? 0.65 : 1);
  const accelBand = smoothstep(0.12, 0.42, rpm) * (1 - smoothstep(0.68, 0.92, rpm));
  const accelGain = isDecelerating ? accelBand * 0.35 : accelBand;
  const highRpmGain = smoothstep(0.55, 0.9, rpm) * (isDecelerating ? 0.28 : 1);
  const decelGain = isDecelerating ? Math.max(0.25, smoothstep(0.14, 0.72, speedRatio) * 0.95) : 0;

  const pitchCurve = Math.pow(rpm, 0.9);
  const playbackRateScale =
    profile.pitchAtIdle + (profile.pitchAtRedline - profile.pitchAtIdle) * pitchCurve;

  const filterCutoffHz =
    profile.lowPassIdleHz +
    (profile.lowPassRedlineHz - profile.lowPassIdleHz) *
      Math.pow(rpm, 0.85) *
      (isDecelerating ? 0.72 : 1);

  // Natural idle combustion cadence fades away smoothly as RPM climbs
  const idlePulseDepth = profile.idlePulseDepth * (1 - smoothstep(0.06, 0.32, rpm));

  // Progressive tire brake pad friction & burnout tire screech gains
  const brakeSquealGain =
    !isBurnout && brake > 0.2 && input.speedKmh > 14
      ? clamp01((brake - 0.2) * 0.8) * smoothstep(14, 75, input.speedKmh) * 0.38
      : 0;
  const burnoutScreechGain = isBurnout ? 0.28 + burnoutIntensity * 0.65 : 0;

  return {
    rpmNormalized: rpm,
    playbackRateScale,
    filterCutoffHz,
    idleGain,
    accelGain,
    highRpmGain,
    decelGain,
    idlePulseDepth,
    brakeSquealGain,
    burnoutScreechGain,
  };
}

export interface ComputedBusGains {
  master: number;
  engine: number;
  exhaustPops: number;
  startupShutdown: number;
  effects: number;
}

export function computeBusGains(
  settings: AudioVolumeSettings,
  muted: boolean
): ComputedBusGains {
  const m = muted ? 0 : clamp01(settings.master);
  return {
    master: m,
    engine: clamp01(settings.engine),
    exhaustPops: clamp01(settings.exhaustPops),
    startupShutdown: clamp01(settings.startupShutdown),
    effects: clamp01(settings.effects),
  };
}
