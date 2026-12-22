export type HudControlId =
  | 'steer'
  | 'brake'
  | 'gas'
  | 'wheelie'
  | 'speedometer'
  | 'radio'
  | 'pause';

export interface HudControlLayout {
  /** Center X position as percentage of viewport width (0..100). */
  xPct: number;
  /** Center Y position as percentage of viewport height (0..100). */
  yPct: number;
  /** Scale multiplier (0.7..1.5). */
  scale: number;
  /** Opacity (0.35..1.0). */
  opacity: number;
}

export interface HudLayoutConfig {
  /** When false, RaceHud renders its exact original docked layout untouched. */
  customized: boolean;
  controls: Record<HudControlId, HudControlLayout>;
}

export interface HudControlMeta {
  id: HudControlId;
  label: string;
  baseWidthPx: number;
  baseHeightPx: number;
  /** Ensures touch targets stay >= 48px even at minimum scale. */
  minTouchPx: number;
}

export const HUD_LAYOUT_STORAGE_KEY = 'FX_MOTO_ALGERIA_HUD_LAYOUT_V1';
export const QUALITY_STORAGE_KEY = 'FX_MOTO_ALGERIA_QUALITY_V1';

export const HUD_MIN_SCALE = 0.7;
export const HUD_MAX_SCALE = 1.5;
export const HUD_MIN_OPACITY = 0.35;
export const HUD_MAX_OPACITY = 1.0;

/** Safe area padding in percentage of viewport so controls never clip edges or notches. */
export const SAFE_MARGIN_X_PCT = 2.0;
export const SAFE_MARGIN_Y_PCT = 2.5;

export const HUD_CONTROL_ORDER: HudControlId[] = [
  'steer',
  'brake',
  'gas',
  'wheelie',
  'speedometer',
  'radio',
  'pause',
];

export const HUD_CONTROL_META: Record<HudControlId, HudControlMeta> = {
  steer: { id: 'steer', label: 'Steering', baseWidthPx: 134, baseHeightPx: 134, minTouchPx: 94 },
  brake: { id: 'brake', label: 'Brake', baseWidthPx: 98, baseHeightPx: 92, minTouchPx: 64 },
  gas: { id: 'gas', label: 'Gas Pedal', baseWidthPx: 104, baseHeightPx: 136, minTouchPx: 72 },
  wheelie: { id: 'wheelie', label: 'Wheelie', baseWidthPx: 98, baseHeightPx: 90, minTouchPx: 64 },
  speedometer: { id: 'speedometer', label: 'Speedometer', baseWidthPx: 112, baseHeightPx: 112, minTouchPx: 48 },
  radio: { id: 'radio', label: 'Radio', baseWidthPx: 92, baseHeightPx: 48, minTouchPx: 48 },
  pause: { id: 'pause', label: 'Pause', baseWidthPx: 48, baseHeightPx: 48, minTouchPx: 48 },
};

/**
 * Default percentage positions matching the original RaceHud.tsx docked layout
 * on a 1280x720 / 16:9 landscape frame.
 */
export const DEFAULT_HUD_LAYOUT: HudLayoutConfig = {
  customized: false,
  controls: {
    radio: { xPct: 5.5, yPct: 14.5, scale: 1, opacity: 1 },
    pause: { xPct: 16.5, yPct: 14.5, scale: 1, opacity: 1 },
    speedometer: { xPct: 92.5, yPct: 13.5, scale: 1, opacity: 1 },
    steer: { xPct: 8.5, yPct: 85.0, scale: 1, opacity: 1 },
    brake: { xPct: 19.5, yPct: 88.5, scale: 1, opacity: 1 },
    wheelie: { xPct: 81.5, yPct: 88.5, scale: 1, opacity: 1 },
    gas: { xPct: 92.5, yPct: 84.5, scale: 1, opacity: 1 },
  },
};

export function cloneHudLayout(config: HudLayoutConfig): HudLayoutConfig {
  const controls = {} as Record<HudControlId, HudControlLayout>;
  for (const id of HUD_CONTROL_ORDER) {
    controls[id] = { ...config.controls[id] };
  }
  return { customized: config.customized, controls };
}

export function getMinAllowedScale(id: HudControlId): number {
  const meta = HUD_CONTROL_META[id];
  const minDim = Math.min(meta.baseWidthPx, meta.baseHeightPx);
  const touchMinScale = Math.max(48, meta.minTouchPx * 0.7) / Math.max(1, minDim);
  return Math.max(HUD_MIN_SCALE, Math.min(1, Number(touchMinScale.toFixed(2))));
}

export function clampControlLayout(
  id: HudControlId,
  layout: Partial<HudControlLayout>,
  viewportW = 1280,
  viewportH = 720
): HudControlLayout {
  const fallback = DEFAULT_HUD_LAYOUT.controls[id];
  const minScale = getMinAllowedScale(id);
  const scaleRaw = typeof layout.scale === 'number' && Number.isFinite(layout.scale) ? layout.scale : fallback.scale;
  const scale = Math.max(minScale, Math.min(HUD_MAX_SCALE, scaleRaw));

  const opRaw = typeof layout.opacity === 'number' && Number.isFinite(layout.opacity) ? layout.opacity : fallback.opacity;
  const opacity = Math.max(HUD_MIN_OPACITY, Math.min(HUD_MAX_OPACITY, opRaw));

  const meta = HUD_CONTROL_META[id];
  const halfWPct = ((meta.baseWidthPx * scale) / Math.max(320, viewportW)) * 50;
  const halfHPct = ((meta.baseHeightPx * scale) / Math.max(240, viewportH)) * 50;

  const minX = Math.min(48, SAFE_MARGIN_X_PCT + halfWPct);
  const maxX = Math.max(52, 100 - SAFE_MARGIN_X_PCT - halfWPct);
  const minY = Math.min(48, SAFE_MARGIN_Y_PCT + halfHPct);
  const maxY = Math.max(52, 100 - SAFE_MARGIN_Y_PCT - halfHPct);

  const xRaw = typeof layout.xPct === 'number' && Number.isFinite(layout.xPct) ? layout.xPct : fallback.xPct;
  const yRaw = typeof layout.yPct === 'number' && Number.isFinite(layout.yPct) ? layout.yPct : fallback.yPct;

  return {
    xPct: Math.max(minX, Math.min(maxX, xRaw)),
    yPct: Math.max(minY, Math.min(maxY, yRaw)),
    scale,
    opacity,
  };
}

/** Checks whether two HUD controls overlap in viewport space (with small gap margin). */
export function doControlsOverlap(
  idA: HudControlId,
  a: HudControlLayout,
  idB: HudControlId,
  b: HudControlLayout,
  viewportW = 1280,
  viewportH = 720,
  gapPx = 6
): boolean {
  const ma = HUD_CONTROL_META[idA];
  const mb = HUD_CONTROL_META[idB];
  const ax = (a.xPct / 100) * viewportW;
  const ay = (a.yPct / 100) * viewportH;
  const bx = (b.xPct / 100) * viewportW;
  const by = (b.yPct / 100) * viewportH;
  const halfAW = (ma.baseWidthPx * a.scale) / 2 + gapPx * 0.5;
  const halfAH = (ma.baseHeightPx * a.scale) / 2 + gapPx * 0.5;
  const halfBW = (mb.baseWidthPx * b.scale) / 2 + gapPx * 0.5;
  const halfBH = (mb.baseHeightPx * b.scale) / 2 + gapPx * 0.5;
  return Math.abs(ax - bx) < halfAW + halfBW && Math.abs(ay - by) < halfAH + halfBH;
}

/**
 * Resolves a proposed position for `movedId` by clamping inside safe margins and
 * pushing it cleanly away from any overlapping control.
 */
export function resolveNonOverlappingPosition(
  config: HudLayoutConfig,
  movedId: HudControlId,
  proposed: Partial<HudControlLayout>,
  viewportW = 1280,
  viewportH = 720
): HudControlLayout {
  const cur = clampControlLayout(movedId, { ...config.controls[movedId], ...proposed }, viewportW, viewportH);
  const mm = HUD_CONTROL_META[movedId];

  for (let pass = 0; pass < 4; pass++) {
    let adjusted = false;
    for (const otherId of HUD_CONTROL_ORDER) {
      if (otherId === movedId) continue;
      const other = clampControlLayout(otherId, config.controls[otherId], viewportW, viewportH);
      if (!doControlsOverlap(movedId, cur, otherId, other, viewportW, viewportH, 8)) continue;

      const om = HUD_CONTROL_META[otherId];
      const dxPx = ((cur.xPct - other.xPct) / 100) * viewportW;
      const dyPx = ((cur.yPct - other.yPct) / 100) * viewportH;
      const needX = (mm.baseWidthPx * cur.scale + om.baseWidthPx * other.scale) / 2 + 8;
      const needY = (mm.baseHeightPx * cur.scale + om.baseHeightPx * other.scale) / 2 + 8;
      const penX = needX - Math.abs(dxPx);
      const penY = needY - Math.abs(dyPx);

      if (penX < penY) {
        const dir = dxPx >= 0 ? 1 : -1;
        cur.xPct += (dir * (penX + 1) / Math.max(320, viewportW)) * 100;
      } else {
        const dir = dyPx >= 0 ? 1 : -1;
        cur.yPct += (dir * (penY + 1) / Math.max(240, viewportH)) * 100;
      }
      const clamped = clampControlLayout(movedId, cur, viewportW, viewportH);
      cur.xPct = clamped.xPct;
      cur.yPct = clamped.yPct;
      adjusted = true;
    }
    if (!adjusted) break;
  }

  return cur;
}

export function normalizeHudLayout(raw: unknown): HudLayoutConfig {
  if (!raw || typeof raw !== 'object') {
    return cloneHudLayout(DEFAULT_HUD_LAYOUT);
  }
  const obj = raw as { customized?: unknown; controls?: Record<string, Partial<HudControlLayout>> };
  const controls = {} as Record<HudControlId, HudControlLayout>;
  for (const id of HUD_CONTROL_ORDER) {
    controls[id] = clampControlLayout(id, obj.controls?.[id] ?? DEFAULT_HUD_LAYOUT.controls[id]);
  }
  return {
    customized: Boolean(obj.customized),
    controls,
  };
}

export function loadHudLayout(): HudLayoutConfig {
  try {
    if (typeof localStorage === 'undefined') return cloneHudLayout(DEFAULT_HUD_LAYOUT);
    const raw = localStorage.getItem(HUD_LAYOUT_STORAGE_KEY);
    if (!raw) return cloneHudLayout(DEFAULT_HUD_LAYOUT);
    return normalizeHudLayout(JSON.parse(raw));
  } catch {
    return cloneHudLayout(DEFAULT_HUD_LAYOUT);
  }
}

export function saveHudLayout(config: HudLayoutConfig): HudLayoutConfig {
  const normalized = normalizeHudLayout(config);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HUD_LAYOUT_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
  return normalized;
}

export function resetHudLayout(): HudLayoutConfig {
  const fresh = cloneHudLayout(DEFAULT_HUD_LAYOUT);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(HUD_LAYOUT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
  return fresh;
}

export function loadLowQuality(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(QUALITY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveLowQuality(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(QUALITY_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Ignore storage failures
  }
}
