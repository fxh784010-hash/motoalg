import {
  BIKES,
  BIKE_ORDER,
  customizationCacheKey,
  getDefaultCustomization,
  getRimHex,
} from './bikes';
import type { BikeCustomization, BikeModelId } from './types';
import {
  CALIPER_ROTOR_RADIUS_PX,
  getCircularWheelCanvas,
  getFixedCaliperCanvas,
  WHEEL_OUTER_RADIUS_PX,
} from './wheelSprite';

export interface BikeWheelGeometry {
  rearX: number;
  rearY: number;
  rearRadius: number;
  frontX: number;
  frontY: number;
  frontRadius: number;
}

/**
 * Single source of truth for exact axle & outer tire radius coordinates in each bike's body.png space.
 * Shared identically by bikePainter (Showroom/Garage previews) and PhaserGame (in-game rigs).
 */
export const BIKE_WHEEL_GEOMETRY: Record<BikeModelId, BikeWheelGeometry> = {
  tmax: {
    rearX: 99, rearY: 244, rearRadius: 79,
    frontX: 555, frontY: 247, frontRadius: 77,
  },
  driver_rr: {
    rearX: 107, rearY: 246, rearRadius: 84,
    frontX: 487, frontY: 247, frontRadius: 85,
  },
  driver_sport: {
    rearX: 95, rearY: 251, rearRadius: 79,
    frontX: 474, frontY: 256, frontRadius: 78,
  },
  sym_fiddle3: {
    rearX: 102, rearY: 340, rearRadius: 76,
    frontX: 563, frontY: 342, frontRadius: 75,
  },
  naked_triple: {
    rearX: 130, rearY: 240, rearRadius: 79,
    frontX: 520, frontY: 240, frontRadius: 79,
  },
  peugeot_vogue: {
    rearX: 122, rearY: 232, rearRadius: 86,
    frontX: 508, frontY: 242, frontRadius: 78,
  },
};

export interface BikeBaseAssets {
  body: HTMLImageElement | HTMLCanvasElement;
  wheel: HTMLImageElement | HTMLCanvasElement;
  paintMask: HTMLImageElement | null;
  rimMask: HTMLImageElement | null;
  width: number;
  height: number;
  wheelSize: number;
}

export interface PaintedBikeTextures {
  cacheKey: string;
  bodyCanvas: HTMLCanvasElement;
  wheelCanvas: HTMLCanvasElement;
  assembledCanvas: HTMLCanvasElement;
}

const baseAssetCache = new Map<BikeModelId, BikeBaseAssets>();
const baseLoadPromises = new Map<BikeModelId, Promise<BikeBaseAssets | null>>();
const paintedCache = new Map<string, PaintedBikeTextures>();
const MAX_PAINT_CACHE = 48;

function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function stripFlatWhiteBg(img: HTMLImageElement): HTMLCanvasElement {
  const w = img.naturalWidth || img.width || 600;
  const h = img.naturalHeight || img.height || 320;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.drawImage(img, 0, 0, w, h);
  try {
    const id = ctx.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (r > 240 && g > 240 && b > 240) d[i + 3] = 0;
    }
    ctx.putImageData(id, 0, 0);
  } catch {
    // ignore tainted canvas errors
  }
  return c;
}

/**
 * Loads /public/bikes/<id>/{body.png,wheel.png,paint_mask.png,rim_mask.png}
 * with automatic fallback + console warning if any asset is missing.
 */
export async function loadBikeBaseAssets(bikeId: BikeModelId): Promise<BikeBaseAssets | null> {
  const cached = baseAssetCache.get(bikeId);
  if (cached) return cached;
  const pending = baseLoadPromises.get(bikeId);
  if (pending) return pending;

  const spec = BIKES[bikeId] ?? BIKES.tmax;
  const promise = (async (): Promise<BikeBaseAssets | null> => {
    const dir = spec.assetDir;
    const [bodyImg, wheelImg, paintMask, rimMask] = await Promise.all([
      loadImage(`${dir}/body.png`),
      loadImage(`${dir}/wheel.png`),
      loadImage(`${dir}/paint_mask.png`),
      loadImage(`${dir}/rim_mask.png`),
    ]);

    let finalBody: HTMLImageElement | HTMLCanvasElement | null = bodyImg;
    if (!finalBody) {
      console.warn(`[bikePainter] Missing ${dir}/body.png — falling back to photo with bg removal.`);
      const fallback = await loadImage(spec.fallbackPhotoUrl);
      if (fallback) {
        finalBody = stripFlatWhiteBg(fallback);
      }
    }
    if (!finalBody) return null;

    let finalWheel: HTMLImageElement | HTMLCanvasElement | null = wheelImg;
    if (!finalWheel) {
      console.warn(`[bikePainter] Missing ${dir}/wheel.png — using neutral wheel fallback.`);
      const fallbackW = makeCanvas(140, 140);
      const wctx = fallbackW.getContext('2d');
      if (wctx) {
        wctx.beginPath();
        wctx.arc(70, 70, 62, 0, Math.PI * 2);
        wctx.fillStyle = '#1f2937';
        wctx.fill();
        wctx.beginPath();
        wctx.arc(70, 70, 44, 0, Math.PI * 2);
        wctx.strokeStyle = '#d1d5db';
        wctx.lineWidth = 8;
        wctx.stroke();
      }
      finalWheel = fallbackW;
    }

    const w = finalBody instanceof HTMLImageElement ? finalBody.naturalWidth || finalBody.width : finalBody.width;
    const h = finalBody instanceof HTMLImageElement ? finalBody.naturalHeight || finalBody.height : finalBody.height;
    const ws = finalWheel instanceof HTMLImageElement ? finalWheel.naturalWidth || finalWheel.width : finalWheel.width;

    const assets: BikeBaseAssets = {
      body: finalBody,
      wheel: finalWheel,
      paintMask,
      rimMask,
      width: w || 600,
      height: h || 320,
      wheelSize: ws || 140,
    };
    baseAssetCache.set(bikeId, assets);
    return assets;
  })();

  baseLoadPromises.set(bikeId, promise);
  return promise;
}

export async function preloadAllBikeAssets(
  onProgress?: (loaded: number, total: number) => void
): Promise<void> {
  const total = BIKE_ORDER.length;
  let loaded = 0;
  await Promise.all(
    BIKE_ORDER.map(async (id) => {
      await loadBikeBaseAssets(id);
      loaded++;
      onProgress?.(loaded, total);
    })
  );
}

function drawLiveryOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  livery: BikeCustomization['livery']
): void {
  if (livery === 'stock') return;

  ctx.save();
  if (livery === 'racing_stripes') {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.moveTo(w * 0.20, h);
    ctx.lineTo(w * 0.42, 0);
    ctx.lineTo(w * 0.49, 0);
    ctx.lineTo(w * 0.27, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(16,185,129,0.82)';
    ctx.beginPath();
    ctx.moveTo(w * 0.29, h);
    ctx.lineTo(w * 0.51, 0);
    ctx.lineTo(w * 0.545, 0);
    ctx.lineTo(w * 0.325, h);
    ctx.closePath();
    ctx.fill();
  } else if (livery === 'algerian_flag') {
    // Bold diagonal green & white Algerian split with crimson crescent stripe
    ctx.fillStyle = 'rgba(0,122,61,0.85)';
    ctx.fillRect(0, 0, w * 0.5, h);
    ctx.fillStyle = 'rgba(248,250,252,0.88)';
    ctx.fillRect(w * 0.5, 0, w * 0.5, h);
    ctx.fillStyle = 'rgba(210,16,52,0.92)';
    ctx.fillRect(w * 0.47, 0, w * 0.06, h);
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.42, Math.min(w, h) * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(210,16,52,0.9)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w * 0.525, h * 0.42, Math.min(w, h) * 0.11, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(248,250,252,0.95)';
    ctx.fill();
  } else if (livery === 'carbon') {
    ctx.fillStyle = 'rgba(18,22,28,0.68)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 2;
    for (let x = -h; x < w + h; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h * 0.65, h);
      ctx.stroke();
    }
    for (let x = 0; x < w + h; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h * 0.65, 0);
      ctx.stroke();
    }
  } else if (livery === 'retro_two_tone') {
    ctx.fillStyle = 'rgba(248,244,230,0.88)';
    ctx.fillRect(0, h * 0.48, w, h * 0.52);
    ctx.fillStyle = 'rgba(217,119,6,0.9)';
    ctx.fillRect(0, h * 0.46, w, h * 0.032);
  } else if (livery === 'street_graffiti') {
    ctx.fillStyle = 'rgba(250,204,21,0.82)';
    ctx.beginPath();
    ctx.moveTo(w * 0.12, h * 0.25);
    ctx.lineTo(w * 0.45, h * 0.1);
    ctx.lineTo(w * 0.36, h * 0.85);
    ctx.lineTo(w * 0.06, h * 0.72);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(16,185,129,0.78)';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.15);
    ctx.lineTo(w * 0.86, h * 0.3);
    ctx.lineTo(w * 0.78, h * 0.75);
    ctx.lineTo(w * 0.44, h * 0.62);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawFinishSheen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  finish: BikeCustomization['finish']
): void {
  if (finish === 'gloss') {
    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.65);
    grad.addColorStop(0, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (finish === 'matte') {
    ctx.fillStyle = 'rgba(28,32,38,0.16)';
    ctx.fillRect(0, 0, w, h);
  } else if (finish === 'metallic') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    grad.addColorStop(0.45, 'rgba(148,163,184,0.05)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.32)');
    grad.addColorStop(1, 'rgba(15,23,42,0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (finish === 'chrome') {
    const grad = ctx.createLinearGradient(0, h * 0.1, 0, h * 0.85);
    grad.addColorStop(0, 'rgba(241,245,249,0.58)');
    grad.addColorStop(0.36, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.48, 'rgba(30,41,59,0.36)');
    grad.addColorStop(0.65, 'rgba(226,232,240,0.62)');
    grad.addColorStop(1, 'rgba(51,65,85,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
}

function buildPaintedBodyCanvas(
  bikeId: BikeModelId,
  assets: BikeBaseAssets,
  customization: BikeCustomization
): HTMLCanvasElement {
  const { width: w, height: h } = assets;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  // 1. Original high-resolution chassis
  ctx.drawImage(assets.body, 0, 0, w, h);

  const isStockDefault =
    customization.livery === 'stock' &&
    customization.finish === 'gloss' &&
    customization.color.toUpperCase() === (BIKES[bikeId]?.defaultColor ?? '').toUpperCase();

  // 2. Recolor & apply livery strictly clipped inside paint_mask.png
  if (assets.paintMask && !isStockDefault) {
    const paintLayer = makeCanvas(w, h);
    const pctx = paintLayer.getContext('2d');
    if (pctx) {
      // Alpha mask shape
      pctx.drawImage(assets.paintMask, 0, 0, w, h);
      // Convert bright grayscale mask pixels into alpha mask cleanly
      try {
        const imgData = pctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
          d[i] = 255;
          d[i + 1] = 255;
          d[i + 2] = 255;
          d[i + 3] = lum > 30 ? Math.min(255, Math.floor(lum * 1.15)) : 0;
        }
        pctx.putImageData(imgData, 0, 0);
      } catch {
        // ignore if tainted
      }

      // Fill target body color strictly inside mask
      pctx.globalCompositeOperation = 'source-in';
      pctx.fillStyle = customization.color;
      pctx.fillRect(0, 0, w, h);

      // Draw clipped livery stripes/flag/carbon
      pctx.globalCompositeOperation = 'source-atop';
      drawLiveryOverlay(pctx, w, h, customization.livery);

      // Multiply original shadows & reflections so panels keep real metallic contour
      pctx.globalCompositeOperation = 'multiply';
      pctx.globalAlpha = customization.finish === 'chrome' ? 0.45 : 0.72;
      pctx.drawImage(assets.body, 0, 0, w, h);

      // Restore crisp highlights using screen/overlay sheen
      pctx.globalCompositeOperation = 'source-atop';
      pctx.globalAlpha = 1;
      drawFinishSheen(pctx, w, h, customization.finish);

      // Composite painted layer onto the original body
      ctx.save();
      ctx.globalAlpha = customization.finish === 'matte' ? 0.88 : 0.92;
      ctx.drawImage(paintLayer, 0, 0, w, h);
      ctx.restore();
    }
  } else if (assets.paintMask && customization.finish !== 'gloss') {
    const sheenLayer = makeCanvas(w, h);
    const sctx = sheenLayer.getContext('2d');
    if (sctx) {
      sctx.drawImage(assets.paintMask, 0, 0, w, h);
      sctx.globalCompositeOperation = 'source-in';
      drawFinishSheen(sctx, w, h, customization.finish);
      ctx.drawImage(sheenLayer, 0, 0, w, h);
    }
  }

  return out;
}

function buildPaintedWheelCanvas(
  bikeId: BikeModelId,
  _assets: BikeBaseAssets,
  customization: BikeCustomization
): HTMLCanvasElement {
  const defaultRim = BIKES[bikeId]?.defaultRimColor ?? 'silver';
  const overrideHex = customization.rimColor === defaultRim ? undefined : getRimHex(customization.rimColor);
  return getCircularWheelCanvas(bikeId, overrideHex);
}

function buildAssembledCanvas(
  bikeId: BikeModelId,
  bodyCanvas: HTMLCanvasElement,
  wheelCanvas: HTMLCanvasElement
): HTMLCanvasElement {
  const geo = BIKE_WHEEL_GEOMETRY[bikeId];
  const out = makeCanvas(bodyCanvas.width, bodyCanvas.height);
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  if (geo) {
    const scaleFactor = wheelCanvas.width / (WHEEL_OUTER_RADIUS_PX * 2);
    const rDrawSize = geo.rearRadius * 2 * scaleFactor;
    const fDrawSize = geo.frontRadius * 2 * scaleFactor;
    ctx.drawImage(
      wheelCanvas,
      geo.rearX - rDrawSize * 0.5,
      geo.rearY - rDrawSize * 0.5,
      rDrawSize,
      rDrawSize
    );
    ctx.drawImage(
      wheelCanvas,
      geo.frontX - fDrawSize * 0.5,
      geo.frontY - fDrawSize * 0.5,
      fDrawSize,
      fDrawSize
    );

    // Non-rotating brake caliper / drum stay layered between wheel and chassis
    const caliper = getFixedCaliperCanvas(bikeId);
    const rRotor = geo.rearRadius * 0.44;
    const fRotor = geo.frontRadius * 0.44;
    const rCalSize = caliper.width * (rRotor / CALIPER_ROTOR_RADIUS_PX);
    const fCalSize = caliper.width * (fRotor / CALIPER_ROTOR_RADIUS_PX);
    ctx.drawImage(caliper, geo.rearX - rCalSize * 0.5, geo.rearY - rCalSize * 0.5, rCalSize, rCalSize);
    ctx.drawImage(caliper, geo.frontX - fCalSize * 0.5, geo.frontY - fCalSize * 0.5, fCalSize, fCalSize);
  }
  ctx.drawImage(bodyCanvas, 0, 0);
  return out;
}

export function getCachedPaintedBike(
  bikeId: BikeModelId,
  customization?: BikeCustomization | null
): PaintedBikeTextures | null {
  const c = customization ?? getDefaultCustomization(bikeId);
  const key = customizationCacheKey(bikeId, c);
  return paintedCache.get(key) ?? null;
}

/**
 * Generates (or returns from cache) offscreen painted body, rim-tinted wheel,
 * and assembled Showroom/Garage preview canvases. Zero per-frame recoloring!
 */
export async function renderCustomizedBike(
  bikeId: BikeModelId,
  customization?: BikeCustomization | null
): Promise<PaintedBikeTextures | null> {
  const c = customization ?? getDefaultCustomization(bikeId);
  const key = customizationCacheKey(bikeId, c);
  const existing = paintedCache.get(key);
  if (existing) return existing;

  const assets = await loadBikeBaseAssets(bikeId);
  if (!assets) return null;

  const bodyCanvas = buildPaintedBodyCanvas(bikeId, assets, c);
  const wheelCanvas = buildPaintedWheelCanvas(bikeId, assets, c);
  const assembledCanvas = buildAssembledCanvas(bikeId, bodyCanvas, wheelCanvas);

  const entry: PaintedBikeTextures = {
    cacheKey: key,
    bodyCanvas,
    wheelCanvas,
    assembledCanvas,
  };

  if (paintedCache.size >= MAX_PAINT_CACHE) {
    const oldestKey = paintedCache.keys().next().value;
    if (oldestKey) paintedCache.delete(oldestKey);
  }
  paintedCache.set(key, entry);
  return entry;
}

export function clearBikePaintCache(): void {
  paintedCache.clear();
}
