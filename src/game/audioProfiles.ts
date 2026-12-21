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

export interface EngineAudioTransform {
  pitchMult: number;
  volumeScale: number;
  resonantBandHz?: number;
  resonantBandQ?: number;
  resonantBandDb?: number;
  subOscLevel?: number;
  amFreqHz?: number;
  amDepth?: number;
  brapOnRelease?: boolean;
  decelCrackles?: boolean;
  gearCount?: number; // 6 for naked_triple
  rpmHoldTarget?: number; // CVT/auto clutch RPM hold (0..1)
  limiterBounce?: boolean;
}

export interface MotorcycleAudioProfile {
  id: AudioProfileId;
  displayName: string;
  characterSummary: string;
  placeholderNotice: string;
  /** Optional base profile this sound is derived from using Web Audio DSP */
  derivedFrom?: AudioProfileId;
  transform?: EngineAudioTransform;
  /** High-pass cutoff (Hz): 20Hz for deep TMAX, ~400Hz for light Peugeot Vogue moped */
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
  /** Subtle distortion warmth (0 = clean smooth, 0.25 = sporty bark, 0.34 = raspy 2-stroke) */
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

  // Derived from peugeot_103: high-pitched 50 cc 2-stroke automatic with resonant 1.5–3.5 kHz ring
  peugeot_vogue: {
    id: 'peugeot_vogue',
    displayName: 'Peugeot Vogue 50',
    characterSummary: 'Quiet, rattly 50 cc 2-stroke ring with brap on throttle release',
    placeholderNotice: 'Derived via Web Audio DSP from existing Peugeot 103 WAV assets',
    derivedFrom: 'peugeot_103',
    transform: {
      pitchMult: 1.95,
      volumeScale: 0.62,
      resonantBandHz: 2350,
      resonantBandQ: 3.4,
      resonantBandDb: 8.5,
      amFreqHz: 24,
      amDepth: 0.28,
      brapOnRelease: true,
      rpmHoldTarget: 0.72,
    },
    highPassHz: 400,
    lowShelfDb: -9.5,
    presenceHz: 2400,
    presenceDb: 8.0,
    presenceQ: 2.8,
    lowPassIdleHz: 1800,
    lowPassRedlineHz: 4800,
    lowPassQ: 2.2,
    pitchAtIdle: 1.65,
    pitchAtRedline: 2.35,
    driveAmount: 0.34,
    idleCadenceHz: 24.0,
    idlePulseDepth: 0.28,
    popFilterHz: 1950,
    popRateMin: 1.65,
    popRateMax: 2.05,
    popBaseGain: 0.44,
    slots: {
      startup: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from peugeot_103 (racing-2724)',
        clipStartSec: 0.15,
        clipEndSec: 1.15,
        crossfadeSec: 0.02,
        baseGain: 0.48,
        baseRate: 1.92,
      },
      idleLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from peugeot_103 (motocross-2727)',
        clipStartSec: 14.8,
        clipEndSec: 16.4,
        crossfadeSec: 0.07,
        baseGain: 0.46,
        baseRate: 1.88,
      },
      accelLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from peugeot_103 (racing-2724)',
        clipStartSec: 1.6,
        clipEndSec: 4.4,
        crossfadeSec: 0.08,
        baseGain: 0.5,
        baseRate: 1.95,
      },
      highRpmLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from peugeot_103 (racing-2724)',
        clipStartSec: 2.7,
        clipEndSec: 4.7,
        crossfadeSec: 0.08,
        baseGain: 0.52,
        baseRate: 2.1,
      },
      decelLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from peugeot_103 (motocross-2727)',
        clipStartSec: 15.0,
        clipEndSec: 17.6,
        crossfadeSec: 0.08,
        baseGain: 0.45,
        baseRate: 1.84,
      },
      exhaustPop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from peugeot_103 brap snap',
        clipStartSec: 4.9,
        clipEndSec: 5.1,
        crossfadeSec: 0.01,
        baseGain: 0.42,
        baseRate: 1.95,
      },
      shutdown: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from peugeot_103 (motocross-2727)',
        clipStartSec: 17.5,
        clipEndSec: 19.4,
        crossfadeSec: 0.02,
        baseGain: 0.44,
        baseRate: 1.9,
      },
    },
  },

  // Derived from tmax: single 4-stroke CVT scooter, soft thumpy idle (16 Hz AM), capped 2.5 kHz LPF
  sym_fiddle3: {
    id: 'sym_fiddle3',
    displayName: 'SYM Fiddle III',
    characterSummary: 'Soft single 4-stroke CVT hum with gentle idle thump',
    placeholderNotice: 'Derived via Web Audio DSP from existing TMAX WAV assets',
    derivedFrom: 'tmax',
    transform: {
      pitchMult: 1.15,
      volumeScale: 0.74,
      amFreqHz: 16,
      amDepth: 0.24,
      rpmHoldTarget: 0.68,
    },
    highPassHz: 65,
    lowShelfDb: 2.0,
    presenceHz: 640,
    presenceDb: 2.5,
    presenceQ: 1.2,
    lowPassIdleHz: 520,
    lowPassRedlineHz: 2500,
    lowPassQ: 0.95,
    pitchAtIdle: 0.8,
    pitchAtRedline: 1.32,
    driveAmount: 0.09,
    idleCadenceHz: 16.0,
    idlePulseDepth: 0.24,
    popFilterHz: 480,
    popRateMin: 0.88,
    popRateMax: 1.06,
    popBaseGain: 0.34,
    slots: {
      startup: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from tmax (gearshift-2725)',
        clipStartSec: 0.6,
        clipEndSec: 2.1,
        crossfadeSec: 0.03,
        baseGain: 0.56,
        baseRate: 0.88,
      },
      idleLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from tmax (motocross-2727)',
        clipStartSec: 0.45,
        clipEndSec: 1.65,
        crossfadeSec: 0.08,
        baseGain: 0.58,
        baseRate: 0.83,
      },
      accelLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from tmax (motocross-2727)',
        clipStartSec: 4.2,
        clipEndSec: 9.8,
        crossfadeSec: 0.1,
        baseGain: 0.58,
        baseRate: 0.88,
      },
      highRpmLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from tmax (racing-2724)',
        clipStartSec: 2.3,
        clipEndSec: 4.6,
        crossfadeSec: 0.09,
        baseGain: 0.56,
        baseRate: 0.9,
      },
      decelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from tmax (gearshift-2725)',
        clipStartSec: 11.6,
        clipEndSec: 13.8,
        crossfadeSec: 0.08,
        baseGain: 0.54,
        baseRate: 0.9,
      },
      exhaustPop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from tmax soft pop',
        clipStartSec: 3.05,
        clipEndSec: 3.3,
        crossfadeSec: 0.01,
        baseGain: 0.36,
        baseRate: 0.92,
      },
      shutdown: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from tmax (motocross-2727)',
        clipStartSec: 17.2,
        clipEndSec: 19.3,
        crossfadeSec: 0.02,
        baseGain: 0.54,
        baseRate: 0.85,
      },
    },
  },

  // Derived from driver_rr: aggressive 890 cc triple with sub-oscillator, 6-speed shifts, crackles & limiter bounce
  naked_triple: {
    id: 'naked_triple',
    displayName: 'Naked Triple 890',
    characterSummary: 'Deep raspy 3-cylinder growl with 6-speed shifts & decel crackles',
    placeholderNotice: 'Derived via Web Audio DSP from existing DRIVER RR WAV assets',
    derivedFrom: 'driver_rr',
    transform: {
      pitchMult: 0.9,
      volumeScale: 1.0,
      resonantBandHz: 1120,
      resonantBandQ: 1.8,
      resonantBandDb: 5.5,
      subOscLevel: 0.24,
      brapOnRelease: true,
      decelCrackles: true,
      gearCount: 6,
      limiterBounce: true,
    },
    highPassHz: 42,
    lowShelfDb: 6.0,
    presenceHz: 880,
    presenceDb: 6.5,
    presenceQ: 1.5,
    lowPassIdleHz: 720,
    lowPassRedlineHz: 4200,
    lowPassQ: 1.85,
    pitchAtIdle: 0.82,
    pitchAtRedline: 1.72,
    driveAmount: 0.3,
    idleCadenceHz: 14.5,
    idlePulseDepth: 0.2,
    popFilterHz: 920,
    popRateMin: 0.95,
    popRateMax: 1.38,
    popBaseGain: 0.78,
    slots: {
      startup: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from driver_rr (gearshift-2725)',
        clipStartSec: 1.2,
        clipEndSec: 2.6,
        crossfadeSec: 0.03,
        baseGain: 0.78,
        baseRate: 0.92,
      },
      idleLoop: {
        url: TEMP_WAV_ASSETS.motocrossLoop,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from driver_rr (motocross-2727)',
        clipStartSec: 0.55,
        clipEndSec: 1.75,
        crossfadeSec: 0.07,
        baseGain: 0.74,
        baseRate: 0.88,
      },
      accelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from driver_rr (gearshift-2725)',
        clipStartSec: 4.5,
        clipEndSec: 10.8,
        crossfadeSec: 0.09,
        baseGain: 0.82,
        baseRate: 0.94,
      },
      highRpmLoop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from driver_rr (racing-2724)',
        clipStartSec: 2.0,
        clipEndSec: 4.8,
        crossfadeSec: 0.08,
        baseGain: 0.86,
        baseRate: 0.96,
      },
      decelLoop: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from driver_rr (gearshift-2725)',
        clipStartSec: 11.5,
        clipEndSec: 13.7,
        crossfadeSec: 0.08,
        baseGain: 0.76,
        baseRate: 0.92,
      },
      exhaustPop: {
        url: TEMP_WAV_ASSETS.racingSpeedUp,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from driver_rr decel crackle',
        clipStartSec: 1.45,
        clipEndSec: 1.7,
        crossfadeSec: 0.01,
        baseGain: 0.8,
        baseRate: 1.04,
      },
      shutdown: {
        url: TEMP_WAV_ASSETS.gearshiftRev,
        isTemporaryPlaceholder: true,
        placeholderSourceLabel: 'Derived from driver_rr (gearshift-2725)',
        clipStartSec: 12.4,
        clipEndSec: 14.5,
        crossfadeSec: 0.02,
        baseGain: 0.74,
        baseRate: 0.9,
      },
    },
  },
};

export const AUDIO_PROFILE_LIST: MotorcycleAudioProfile[] = [
  AUDIO_PROFILES.tmax,
  AUDIO_PROFILES.peugeot_vogue,
  AUDIO_PROFILES.sym_fiddle3,
  AUDIO_PROFILES.naked_triple,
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
  switch (bikeId) {
    case 'tmax':
      return 'tmax';
    case 'sym_fiddle3':
      return 'sym_fiddle3';
    case 'naked_triple':
      return 'naked_triple';
    case 'peugeot_vogue':
      return 'peugeot_vogue';
    case 'driver_sport':
      return 'vms';
    default:
      return 'driver_rr';
  }
}

export interface EngineTelemetryInput {
  speedKmh: number;
  maxSpeedKmh: number;
  throttle: number; // 0..1
  brakePressure: number; // 0..1
  isWheelie: boolean;
  isBurnout?: boolean;
  burnoutIntensity?: number;
  timeSec?: number;
}

export interface EngineMixResult {
  rpmNormalized: number; // 0..1
  gearIndex: number; // 1..gearCount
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
 * Pure DSP mix calculation so engine RPM, 6-speed gear shifts, CVT RPM hold,
 * crossfade gains, pitch curve, low-pass sweep, idle cadence pulse, and tire mix are deterministic.
 */
export function computeEngineMix(
  profile: MotorcycleAudioProfile,
  input: EngineTelemetryInput
): EngineMixResult {
  const maxSpd = Math.max(30, input.maxSpeedKmh);
  const speedRatio = clamp01(input.speedKmh / maxSpd);
  const throttle = clamp01(input.throttle);
  const brake = clamp01(input.brakePressure);
  const isBurnout = Boolean(input.isBurnout);
  const burnoutIntensity = clamp01(input.burnoutIntensity ?? (isBurnout ? throttle : 0));
  const t = profile.transform;

  // Throttle, wheelie load, and rear-wheel burnout spin raise engine RPM realistically
  const loadBoost = throttle * 0.16 + (input.isWheelie ? 0.08 : 0) - (isBurnout ? 0 : brake * 0.12);
  let gearIndex = 1;
  let baseRpm = clamp01(speedRatio * 0.88 + loadBoost);

  if (t?.gearCount && t.gearCount > 1 && !isBurnout) {
    // 6-speed sawtooth gear shift curve with crisp RPM drop between shifts
    const gearFloat = speedRatio * t.gearCount;
    gearIndex = Math.max(1, Math.min(t.gearCount, Math.floor(gearFloat) + 1));
    const inGear = gearIndex === t.gearCount ? clamp01(gearFloat - (t.gearCount - 1)) : gearFloat - Math.floor(gearFloat);
    baseRpm = clamp01(0.32 + inGear * 0.64 + (throttle - 0.5) * 0.09 + (input.isWheelie ? 0.08 : 0));
    if (speedRatio < 0.04 && throttle < 0.12) baseRpm = 0.06;
  } else if (t?.rpmHoldTarget && throttle > 0.25 && speedRatio > 0.08) {
    // Automatic moped / CVT scooter jumps cleanly to operating RPM and holds smoothly
    const holdBand = t.rpmHoldTarget + (speedRatio - 0.45) * 0.24;
    baseRpm = clamp01(Math.max(baseRpm, holdBand));
  }

  let rpm = isBurnout ? Math.max(baseRpm, 0.56 + burnoutIntensity * 0.36) : baseRpm;

  // Rev-limiter bounce when holding high-RPM wheelie on sport triple
  if (t?.limiterBounce && input.isWheelie && rpm > 0.88 && throttle > 0.35) {
    const phase = (input.timeSec ?? 0) * 14;
    rpm = 0.90 + Math.sin(phase * Math.PI * 2) * 0.065;
  }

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
    gearIndex,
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
