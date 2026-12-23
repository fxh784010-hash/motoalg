import { AUDIO_PROFILES, DEFAULT_AUDIO_VOLUME_SETTINGS } from './audioProfiles';
import {
  BIKES,
  BIKE_ORDER,
  PAINT_FINISHES,
  getDefaultCustomization,
  normalizeCustomization,
} from './bikes';
import {
  DEFAULT_RIDER_SKIN,
  RIDER_SKIN_LIST,
  validateOwnedRiders,
  validateSelectedRider,
} from './riderSkins';
import type {
  AudioProfileId,
  AudioVolumeSettings,
  BikeCustomization,
  BikeModelId,
  BikeModelSpec,
  GarageSaveData,
  PaintFinish,
  PersistedPrisonState,
  RiderStyleId,
  UpgradeLevels,
} from './types';

export const SAVE_STORAGE_KEY = 'FX_MOTO_ALGERIA_V3';
export const PRISON_STORAGE_KEY = 'FX_MOTO_ALGERIA_PRISON_V1';

export const BIKE_MODELS: BikeModelSpec[] = BIKE_ORDER.map((id) => BIKES[id]);

export const RIDER_STYLES: { id: RiderStyleId; label: string; swatch: string; helmetImg: string }[] =
  RIDER_SKIN_LIST.map((skin) => ({
    id: skin.id,
    label: skin.name,
    swatch: skin.swatch,
    helmetImg: skin.previewImg,
  }));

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
  return BIKES[id] ?? BIKES.tmax;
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

function buildDefaultUpgradesMap(): Record<BikeModelId, UpgradeLevels> {
  return {
    tmax: { ...DEFAULT_UPGRADES },
    sym_fiddle3: { ...DEFAULT_UPGRADES },
    naked_triple: { ...DEFAULT_UPGRADES },
    peugeot_vogue: { ...DEFAULT_UPGRADES },
    driver_rr: { ...DEFAULT_UPGRADES },
    driver_sport: { ...DEFAULT_UPGRADES },
  };
}

function buildDefaultCustomizationsMap(): Record<BikeModelId, BikeCustomization> {
  return {
    tmax: getDefaultCustomization('tmax'),
    sym_fiddle3: getDefaultCustomization('sym_fiddle3'),
    naked_triple: getDefaultCustomization('naked_triple'),
    peugeot_vogue: getDefaultCustomization('peugeot_vogue'),
    driver_rr: getDefaultCustomization('driver_rr'),
    driver_sport: getDefaultCustomization('driver_sport'),
  };
}

export const DEFAULT_SAVE_DATA: GarageSaveData = {
  dinars: 1500,
  bestTimeSec: null,
  wins: 0,
  // First bike (TMAX) is free & owned; driver_rr stays unlocked to preserve existing player progress
  unlockedBikes: ['tmax', 'driver_rr'],
  selectedBike: 'tmax',
  selectedRider: DEFAULT_RIDER_SKIN,
  ownedRiders: [DEFAULT_RIDER_SKIN],
  upgrades: buildDefaultUpgradesMap(),
  customizations: buildDefaultCustomizationsMap(),
  unlockedFinishes: ['gloss', 'matte'],
  muted: false,
  helmetEnabled: true,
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
        : 'tmax';

    const validUnlockedSet = new Set<BikeModelId>(['tmax', 'driver_rr']);
    if (Array.isArray(parsed.unlockedBikes)) {
      for (const id of parsed.unlockedBikes) {
        if (BIKE_MODELS.some((b) => b.id === id)) {
          validUnlockedSet.add(id as BikeModelId);
        }
      }
    }

    const upgrades = buildDefaultUpgradesMap();
    const customizations = buildDefaultCustomizationsMap();
    for (const id of BIKE_ORDER) {
      upgrades[id] = normalizeUpgrades(parsed.upgrades?.[id]);
      customizations[id] = normalizeCustomization(id, parsed.customizations?.[id]);
    }

    const finishSet = new Set<PaintFinish>(['gloss', 'matte']);
    if (Array.isArray(parsed.unlockedFinishes)) {
      for (const f of parsed.unlockedFinishes) {
        if (PAINT_FINISHES.some((opt) => opt.id === f)) {
          finishSet.add(f as PaintFinish);
        }
      }
    }

    return {
      dinars:
        typeof parsed.dinars === 'number' && parsed.dinars >= 0
          ? Math.floor(parsed.dinars)
          : DEFAULT_SAVE_DATA.dinars,
      bestTimeSec: typeof parsed.bestTimeSec === 'number' ? parsed.bestTimeSec : null,
      wins: typeof parsed.wins === 'number' ? Math.max(0, Math.floor(parsed.wins)) : 0,
      unlockedBikes: Array.from(validUnlockedSet),
      selectedBike,
      ...(() => {
        const ownedRiders = validateOwnedRiders(parsed.ownedRiders);
        const selectedRider = validateSelectedRider(parsed.selectedRider, ownedRiders);
        return { ownedRiders, selectedRider };
      })(),
      upgrades,
      customizations,
      unlockedFinishes: Array.from(finishSet),
      muted: Boolean(parsed.muted),
      helmetEnabled: typeof parsed.helmetEnabled === 'boolean' ? parsed.helmetEnabled : true,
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
