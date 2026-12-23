import type { RiderSkinId, RiderStyleId } from './types';

export interface RiderSkinConfigEntry {
  id: RiderSkinId;
  name: string;
  shortName: string;
  price: number;
  isDefault: boolean;
  swatch: string;
  accentSwatch: string;
  atlasPng: string;
  atlasJson: string;
  previewImg: string;
  helmetKey: string;
  helmetImg: string;
  helmetTint: number;
  /** Legacy fallback style used only if the skin atlas fails to load */
  fallbackLegacyStyle: 'track_black' | 'track_blue' | 'vest_blue';
  /** Rendering mode: jointed IK atlas (original 5) or rigid full-body pose atlas (new anime riders) */
  renderMode?: 'ik_atlas' | 'rigid_pose';
}

/**
 * Single easy-to-edit config object for all purchasable FX rider characters.
 * Edit prices or display names here — all UI, economy, validation, and loading read from this.
 */
export const RIDER_SKIN_CONFIG: Record<RiderSkinId, RiderSkinConfigEntry> = {
  fx_black: {
    id: 'fx_black',
    name: 'FX Black',
    shortName: 'Black',
    price: 0,
    isDefault: true,
    swatch: '#18181B',
    accentSwatch: '#E2E8F0',
    atlasPng: '/assets/riders/fx_black/atlas.png',
    atlasJson: '/assets/riders/fx_black/atlas.json',
    previewImg: '/assets/riders/fx_black/preview.png',
    helmetKey: 'helmet_black_red',
    helmetImg: '/assets/sprites/helmet_black_red.png',
    helmetTint: 0xffffff,
    fallbackLegacyStyle: 'track_black',
  },
  fx_red: {
    id: 'fx_red',
    name: 'FX Red',
    shortName: 'Red',
    price: 400,
    isDefault: false,
    swatch: '#DC2626',
    accentSwatch: '#F8FAFC',
    atlasPng: '/assets/riders/fx_red/atlas.png',
    atlasJson: '/assets/riders/fx_red/atlas.json',
    previewImg: '/assets/riders/fx_red/preview.png',
    helmetKey: 'helmet_red_white',
    helmetImg: '/assets/sprites/helmet_red_white.png',
    helmetTint: 0xffffff,
    fallbackLegacyStyle: 'vest_blue',
  },
  fx_blue: {
    id: 'fx_blue',
    name: 'FX Blue',
    shortName: 'Blue',
    price: 400,
    isDefault: false,
    swatch: '#1D4ED8',
    accentSwatch: '#F8FAFC',
    atlasPng: '/assets/riders/fx_blue/atlas.png',
    atlasJson: '/assets/riders/fx_blue/atlas.json',
    previewImg: '/assets/riders/fx_blue/preview.png',
    helmetKey: 'helmet_blue_white',
    helmetImg: '/assets/sprites/helmet_blue_white.png',
    helmetTint: 0xffffff,
    fallbackLegacyStyle: 'track_blue',
  },
  fx_green: {
    id: 'fx_green',
    name: 'FX Green',
    shortName: 'Green',
    price: 700,
    isDefault: false,
    swatch: '#15803D',
    accentSwatch: '#F8FAFC',
    atlasPng: '/assets/riders/fx_green/atlas.png',
    atlasJson: '/assets/riders/fx_green/atlas.json',
    previewImg: '/assets/riders/fx_green/preview.png',
    helmetKey: 'helmet_green_black',
    helmetImg: '/assets/sprites/helmet_green_black.png',
    helmetTint: 0xffffff,
    fallbackLegacyStyle: 'track_black',
  },
  fx_white: {
    id: 'fx_white',
    name: 'FX White',
    shortName: 'White',
    price: 900,
    isDefault: false,
    swatch: '#F1F5F9',
    accentSwatch: '#1E293B',
    atlasPng: '/assets/riders/fx_white/atlas.png',
    atlasJson: '/assets/riders/fx_white/atlas.json',
    previewImg: '/assets/riders/fx_white/preview.png',
    helmetKey: 'helmet_fx_white',
    helmetImg: '/assets/sprites/helmet_blue_white.png',
    helmetTint: 0xffffff,
    fallbackLegacyStyle: 'track_blue',
  },
  fx_pro_black: {
    id: 'fx_pro_black',
    name: 'FX Anime Black',
    shortName: 'Anime B',
    price: 600,
    isDefault: false,
    swatch: '#0F172A',
    accentSwatch: '#F8FAFC',
    atlasPng: '/assets/riders/fx_pro_black/atlas.png',
    atlasJson: '/assets/riders/fx_pro_black/atlas.json',
    previewImg: '/assets/riders/fx_pro_black/preview.png',
    helmetKey: 'helmet_black_red',
    helmetImg: '/assets/sprites/helmet_black_red.png',
    helmetTint: 0xffffff,
    fallbackLegacyStyle: 'track_black',
    renderMode: 'rigid_pose',
  },
  fx_pro_green: {
    id: 'fx_pro_green',
    name: 'FX Anime Green',
    shortName: 'Anime G',
    price: 800,
    isDefault: false,
    swatch: '#166534',
    accentSwatch: '#F8FAFC',
    atlasPng: '/assets/riders/fx_pro_green/atlas.png',
    atlasJson: '/assets/riders/fx_pro_green/atlas.json',
    previewImg: '/assets/riders/fx_pro_green/preview.png',
    helmetKey: 'helmet_green_black',
    helmetImg: '/assets/sprites/helmet_green_black.png',
    helmetTint: 0xffffff,
    fallbackLegacyStyle: 'track_black',
    renderMode: 'rigid_pose',
  },
};

export const RIDER_SKIN_ORDER: RiderSkinId[] = [
  'fx_black',
  'fx_red',
  'fx_blue',
  'fx_green',
  'fx_white',
  'fx_pro_black',
  'fx_pro_green',
];

export const RIDER_SKIN_LIST: RiderSkinConfigEntry[] = RIDER_SKIN_ORDER.map(
  (id) => RIDER_SKIN_CONFIG[id]
);

export const DEFAULT_RIDER_SKIN: RiderSkinId = 'fx_black';

export const RIDER_ATLAS_PARTS = [
  'head_hoodie',
  'head_plain',
  'torso',
  'pelvis',
  'upper_arm',
  'forearm',
  'hand_grip',
  'hand_fist',
  'thigh',
  'lower_leg',
  'shin_shoe',
  'foot_peg',
] as const;

export type RiderAtlasPartName = (typeof RIDER_ATLAS_PARTS)[number];

export interface RiderAtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RiderAtlasManifest {
  id: RiderSkinId;
  width: number;
  height: number;
  frames: Record<RiderAtlasPartName, RiderAtlasFrame>;
}

export const LEGACY_RIDER_TO_SKIN: Record<'track_black' | 'track_blue' | 'vest_blue', RiderSkinId> = {
  track_black: 'fx_black',
  track_blue: 'fx_blue',
  vest_blue: 'fx_red',
};

export function isRiderSkinId(value: unknown): value is RiderSkinId {
  return typeof value === 'string' && value in RIDER_SKIN_CONFIG;
}

export function isProRiderSkin(value: unknown): value is 'fx_pro_black' | 'fx_pro_green' {
  return isRiderSkinId(value) && RIDER_SKIN_CONFIG[value].renderMode === 'rigid_pose';
}

/**
 * Resolves any rider ID (new `fx_*` or legacy `track_*`/`vest_blue`) to a valid `RiderSkinId`
 * for rendering AI or online peers without breaking older clients.
 */
export function resolveSkinForRender(id: unknown): RiderSkinId {
  if (isRiderSkinId(id)) return id;
  if (typeof id === 'string' && id in LEGACY_RIDER_TO_SKIN) {
    return LEGACY_RIDER_TO_SKIN[id as keyof typeof LEGACY_RIDER_TO_SKIN];
  }
  return DEFAULT_RIDER_SKIN;
}

export function getLegacyFallbackStyle(id: RiderStyleId): 'track_black' | 'track_blue' | 'vest_blue' {
  if (isRiderSkinId(id)) return RIDER_SKIN_CONFIG[id].fallbackLegacyStyle;
  if (id === 'track_blue' || id === 'vest_blue' || id === 'track_black') return id;
  return 'track_black';
}

/**
 * Validates persisted `ownedRiders`:
 * - Old saves missing `ownedRiders` load with ONLY `['fx_black']`.
 * - Always guarantees `'fx_black'` is owned.
 * - Drops invalid/corrupted entries and duplicates.
 */
export function validateOwnedRiders(raw: unknown): RiderSkinId[] {
  const owned = new Set<RiderSkinId>([DEFAULT_RIDER_SKIN]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isRiderSkinId(item)) {
        owned.add(item);
      }
    }
  }
  return RIDER_SKIN_ORDER.filter((id) => owned.has(id));
}

/**
 * Validates persisted `selectedRider`:
 * - Old legacy IDs or corrupted/unowned values fall back strictly to `'fx_black'`.
 */
export function validateSelectedRider(
  rawSelected: unknown,
  ownedRiders: RiderSkinId[]
): RiderSkinId {
  if (isRiderSkinId(rawSelected) && ownedRiders.includes(rawSelected)) {
    return rawSelected;
  }
  return DEFAULT_RIDER_SKIN;
}

export type BuyRiderResult =
  | {
      ok: true;
      dinars: number;
      ownedRiders: RiderSkinId[];
      selectedRider: RiderSkinId;
      pricePaid: number;
    }
  | {
      ok: false;
      reason: 'in_flight' | 'invalid_skin' | 'already_owned' | 'insufficient_funds';
      dinars: number;
      ownedRiders: RiderSkinId[];
      selectedRider: RiderSkinId;
      priceNeeded?: number;
    };

/**
 * Pure atomic rider purchase transition with double-tap, duplicate-ownership,
 * and insufficient-funds protection. Never deducts DA on failure.
 */
export function attemptBuyRiderSkin(
  state: {
    dinars: number;
    ownedRiders: RiderSkinId[];
    selectedRider: RiderSkinId;
  },
  skinId: unknown,
  inFlight = false
): BuyRiderResult {
  if (inFlight) {
    return {
      ok: false,
      reason: 'in_flight',
      dinars: state.dinars,
      ownedRiders: state.ownedRiders,
      selectedRider: state.selectedRider,
    };
  }
  if (!isRiderSkinId(skinId)) {
    return {
      ok: false,
      reason: 'invalid_skin',
      dinars: state.dinars,
      ownedRiders: state.ownedRiders,
      selectedRider: state.selectedRider,
    };
  }
  const entry = RIDER_SKIN_CONFIG[skinId];
  const owned = validateOwnedRiders(state.ownedRiders);
  if (owned.includes(skinId)) {
    return {
      ok: false,
      reason: 'already_owned',
      dinars: state.dinars,
      ownedRiders: owned,
      selectedRider: state.selectedRider,
    };
  }
  if (state.dinars < entry.price) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      dinars: state.dinars,
      ownedRiders: owned,
      selectedRider: state.selectedRider,
      priceNeeded: entry.price,
    };
  }
  const nextOwned = RIDER_SKIN_ORDER.filter((id) => id === skinId || owned.includes(id));
  return {
    ok: true,
    dinars: state.dinars - entry.price,
    ownedRiders: nextOwned,
    selectedRider: skinId,
    pricePaid: entry.price,
  };
}

/**
 * Picks a random rider skin for AI racers or traffic bikes regardless of player ownership.
 */
export function pickRandomRiderSkin(rand: () => number = Math.random): RiderSkinId {
  const r = Math.max(0, Math.min(0.999999, rand()));
  return RIDER_SKIN_ORDER[Math.floor(r * RIDER_SKIN_ORDER.length)];
}
