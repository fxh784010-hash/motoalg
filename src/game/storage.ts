import { AUDIO_PROFILES, DEFAULT_AUDIO_VOLUME_SETTINGS } from './audioProfiles';
import type {
  AudioProfileId,
  AudioVolumeSettings,
  BikeModelId,
  BikeModelSpec,
  GarageSaveData,
  PersistedPrisonState,
  RiderStyleId,
  UpgradeLevels,
} from './types';

export const SAVE_STORAGE_KEY = 'FX_MOTO_ALGERIA_V3';
export const PRISON_STORAGE_KEY = 'FX_MOTO_ALGERIA_PRISON_V1';

export const BIKE_MODELS: BikeModelSpec[] = [
  {
    id: 'driver_rr',
    name: 'DRIVER RR',
    tagline: 'Black & Red Street Underbone',
    unlockCost: 0,
    baseTopSpeedKmh: 158,
    baseAccel: 26,
    baseBalance: 90,
    baseWheelieEase: 88,
    wheelRadiusM: 0.25,
    maxDialKmh: 180,
    defaultRiderStyle: 'track_blue',
  },
  {
    id: 'driver_sport',
    name: 'DRIVER SPORT',
    tagline: 'Ecstar Black & Crimson Sport Scooter',
    unlockCost: 650,
    baseTopSpeedKmh: 166,
    baseAccel: 28,
    baseBalance: 92,
    baseWheelieEase: 91,
    wheelRadiusM: 0.24,
    maxDialKmh: 180,
    defaultRiderStyle: 'vest_blue',
  },
  {
    id: 'tmax',
    name: 'TMAX',
    tagline: 'Matte Black & Gold Twin-Cylinder Maxi',
    unlockCost: 1200,
    baseTopSpeedKmh: 180,
    baseAccel: 30,
    baseBalance: 89,
    baseWheelieEase: 85,
    wheelRadiusM: 0.27,
    maxDialKmh: 200,
    defaultRiderStyle: 'track_black',
  },
];

export const RIDER_STYLES: { id: RiderStyleId; label: string; swatch: string; helmetImg: string }[] = [
  {
    id: 'track_blue',
    label: 'Blue / White Racing',
    swatch: '#1D4ED8',
    helmetImg: '/assets/sprites/helmet_blue_white.png',
  },
  {
    id: 'track_black',
    label: 'Black Street Adidas',
    swatch: '#18181B',
    helmetImg: '/assets/sprites/helmet_black_red.png',
  },
  {
    id: 'vest_blue',
    label: 'Red / Black Racing',
    swatch: '#DC2626',
    helmetImg: '/assets/sprites/helmet_red_white.png',
  },
];

export interface UpgradeSpec {
  key: keyof UpgradeLevels;
  label: string;
  baseCost: number;
  maxLevel: number;
}

export const UPGRADE_SPECS: UpgradeSpec[] = [
  { key: 'engine', label: 'Engine', baseCost: 220, maxLevel: 4 },
  { key: 'oil', label: 'Oil', baseCost: 130, maxLevel: 4 },
  { key: 'cvt', label: 'CVT', baseCost: 180, maxLevel: 4 },
  { key: 'tires', label: 'Tires', baseCost: 150, maxLevel: 4 },
  { key: 'brakes', label: 'Brakes', baseCost: 140, maxLevel: 4 },
];

export function getBikeSpec(id: BikeModelId): BikeModelSpec {
  return BIKE_MODELS.find((b) => b.id === id) ?? BIKE_MODELS[0];
}

export function getUpgradeCost(key: keyof UpgradeLevels, currentLevel: number): number {
  const spec = UPGRADE_SPECS.find((s) => s.key === key);
  if (!spec || currentLevel >= spec.maxLevel) return 0;
  return spec.baseCost * currentLevel;
}

const DEFAULT_UPGRADES: UpgradeLevels = {
  engine: 1,
  cvt: 1,
  tires: 1,
  brakes: 1,
  oil: 1,
};

export const DEFAULT_SAVE_DATA: GarageSaveData = {
  dinars: 1500,
  bestTimeSec: null,
  wins: 0,
  unlockedBikes: ['driver_rr'],
  selectedBike: 'driver_rr',
  selectedRider: 'track_blue',
  upgrades: {
    driver_rr: { ...DEFAULT_UPGRADES },
    driver_sport: { ...DEFAULT_UPGRADES },
    tmax: { ...DEFAULT_UPGRADES },
  },
  muted: false,
  audio: { ...DEFAULT_AUDIO_VOLUME_SETTINGS },
};

function clampLvl(v: unknown): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return 1;
  return Math.max(1, Math.min(4, Math.floor(v)));
}

function clampUnit(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

function normalizeAudioSettings(raw?: Partial<AudioVolumeSettings>): AudioVolumeSettings {
  const overrideRaw = raw?.profileOverride;
  const profileOverride: 'auto' | AudioProfileId =
    overrideRaw === 'auto' || (overrideRaw && overrideRaw in AUDIO_PROFILES)
      ? overrideRaw
      : DEFAULT_AUDIO_VOLUME_SETTINGS.profileOverride;

  return {
    master: clampUnit(raw?.master, DEFAULT_AUDIO_VOLUME_SETTINGS.master),
    engine: clampUnit(raw?.engine, DEFAULT_AUDIO_VOLUME_SETTINGS.engine),
    exhaustPops: clampUnit(raw?.exhaustPops, DEFAULT_AUDIO_VOLUME_SETTINGS.exhaustPops),
    startupShutdown: clampUnit(raw?.startupShutdown, DEFAULT_AUDIO_VOLUME_SETTINGS.startupShutdown),
    effects: clampUnit(raw?.effects, DEFAULT_AUDIO_VOLUME_SETTINGS.effects),
    profileOverride,
  };
}

function normalizeUpgrades(raw?: Partial<UpgradeLevels>): UpgradeLevels {
  return {
    engine: clampLvl(raw?.engine),
    cvt: clampLvl(raw?.cvt),
    tires: clampLvl(raw?.tires),
    brakes: clampLvl(raw?.brakes),
    oil: clampLvl(raw?.oil),
  };
}

export function loadSaveData(): GarageSaveData {
  if (typeof window === 'undefined' || !window.localStorage) {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE_DATA);
    const parsed = JSON.parse(raw) as Partial<GarageSaveData>;
    const selectedBike: BikeModelId =
      parsed.selectedBike && BIKE_MODELS.some((b) => b.id === parsed.selectedBike)
        ? parsed.selectedBike
        : 'driver_rr';

    const validUnlocked = Array.isArray(parsed.unlockedBikes)
      ? parsed.unlockedBikes.filter((id): id is BikeModelId =>
          BIKE_MODELS.some((b) => b.id === id)
        )
      : [];

    return {
      dinars:
        typeof parsed.dinars === 'number' && parsed.dinars >= 0
          ? Math.floor(parsed.dinars)
          : DEFAULT_SAVE_DATA.dinars,
      bestTimeSec: typeof parsed.bestTimeSec === 'number' ? parsed.bestTimeSec : null,
      wins: typeof parsed.wins === 'number' ? Math.max(0, Math.floor(parsed.wins)) : 0,
      unlockedBikes: validUnlocked.length > 0 ? validUnlocked : ['driver_rr'],
      selectedBike,
      selectedRider:
        parsed.selectedRider && RIDER_STYLES.some((r) => r.id === parsed.selectedRider)
          ? parsed.selectedRider
          : 'track_blue',
      upgrades: {
        driver_rr: normalizeUpgrades(parsed.upgrades?.driver_rr),
        driver_sport: normalizeUpgrades(parsed.upgrades?.driver_sport),
        tmax: normalizeUpgrades(parsed.upgrades?.tmax),
      },
      muted: Boolean(parsed.muted),
      audio: normalizeAudioSettings(parsed.audio),
    };
  } catch {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
}

export function persistSaveData(data: GarageSaveData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadPrisonState(nowMs: number = Date.now()): PersistedPrisonState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PRISON_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPrisonState>;
    if (
      typeof parsed.releaseAtMs !== 'number' ||
      !Number.isFinite(parsed.releaseAtMs) ||
      parsed.releaseAtMs <= nowMs
    ) {
      window.localStorage.removeItem(PRISON_STORAGE_KEY);
      return null;
    }
    const timesArrested =
      typeof parsed.timesArrested === 'number' && parsed.timesArrested >= 1
        ? Math.floor(parsed.timesArrested)
        : 1;
    return {
      releaseAtMs: parsed.releaseAtMs,
      timesArrested,
      summary: parsed.summary ?? {
        bikeId: 'driver_rr',
        distanceSurvivedM: 0,
        topSpeedKmh: 0,
        timesArrested,
        elapsedSec: 0,
      },
    };
  } catch {
    return null;
  }
}

export function persistPrisonState(state: PersistedPrisonState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PRISON_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearPrisonState(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(PRISON_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
}
