import type Phaser from 'phaser';
import {
  PRO_RIDER_CONFIG,
  type ProRiderAtlasManifest,
  type ProRiderPoseName,
} from './proRiderConfig';
import { RIDER_IK_BASE_DIMS } from './riderIk';
import {
  RIDER_SKIN_CONFIG,
  getLegacyFallbackStyle,
  isProRiderSkin,
  isRiderSkinId,
  resolveSkinForRender,
  type RiderAtlasFrame,
  type RiderAtlasManifest,
} from './riderSkins';
import type { RiderSkinId, RiderStyleId } from './types';

type LegacyRiderStyleId = 'track_black' | 'track_blue' | 'vest_blue';

/**
 * Slices the REAL original photographic rider artwork (`rider_track_black.png`,
 * `rider_track_blue.png`, `rider_red_racing.png`) into 14 jointed parts attached
 * to the 2-bone analytical IK skeleton:
 * - ZERO flat tubes, capsules, or vector limbs! Every pixel comes from the real
 *   photographic sprite (fabric folds, lighting, wrinkles, shadows, helmets, sneakers).
 * - Generous rounded joint overlap (+15 px past each joint) eliminates gaps and seams
 *   at every angle, including all 7 wheelie tricks.
 * - Restyles the 3 skins as cohesive French casual sportswear "FX" tracksuits
 *   (Black / Red / Blue): fitted tracksuit, clean side stripes, contrast collar & zipper,
 *   tiny "FX" logo only (no real brand logos/names), and matching chunky retro running
 *   shoes with air-cushion sole & wavy side line accents.
 * - Cached once at startup into offscreen canvases with `willReadFrequently: true`
 *   for zero per-frame allocations and zero Canvas2D warnings.
 */

interface Point2D {
  x: number;
  y: number;
}

interface OriginalRiderSliceSpec {
  sourceKey: string;
  /** Crop region for the real right-facing helmet */
  helmetCrop: { sx: number; sy: number; sw: number; sh: number };
  /** Exact anatomical landmarks measured on the original PNG */
  hip: Point2D;
  shoulder: Point2D;
  elbow: Point2D;
  wrist: Point2D;
  grip: Point2D;
  knee: Point2D;
  ankle: Point2D;
  toe: Point2D;
  /** Half-width (px) of the photographic garment slice around each bone axis */
  widths: {
    torso: number;
    upperArm: number;
    forearm: number;
    thigh: number;
    shin: number;
  };
  /** Bounding boxes for hand/glove and chunky retro sneaker slices */
  gloveBox: { sx: number; sy: number; sw: number; sh: number; pivotX: number; pivotY: number };
  shoeBox: { sx: number; sy: number; sw: number; sh: number; pivotX: number; pivotY: number };
}

interface FxSkinPalette {
  skinName: 'black' | 'red' | 'blue';
  /** Target RGB for recoloring the tracksuit upper body (preserving photo folds & shading!) */
  jacketRgb: [number, number, number];
  /** Target RGB for recoloring the tracksuit pants (dark cohesive family) */
  pantsRgb: [number, number, number];
  /** Strength (0..1) of photographic color harmonization on upper/pants */
  jacketMix: number;
  pantsMix: number;
  /** Side stripe & contrast trim colors (French casual sportswear) */
  stripePrimary: string;
  stripeAccent: string;
  collarHex: string;
  zipperHex: string;
  logoHex: string;
  /** Matching chunky retro running shoe color family */
  shoeUpperTint: [number, number, number];
  shoeWaveHex: string;
  airBubbleHex: string;
  soleHex: string;
  gloveAccentHex: string;
}

const SLICE_SPECS: Record<LegacyRiderStyleId, OriginalRiderSliceSpec> = {
  // Original black tracksuit rider (161x265)
  track_black: {
    sourceKey: 'rider_track_black',
    helmetCrop: { sx: 68, sy: 0, sw: 68, sh: 64 },
    hip: { x: 30, y: 126 },
    shoulder: { x: 66, y: 58 },
    elbow: { x: 84, y: 92 },
    wrist: { x: 126, y: 112 },
    grip: { x: 144, y: 115 },
    knee: { x: 116, y: 152 },
    ankle: { x: 108, y: 230 },
    toe: { x: 142, y: 254 },
    widths: {
      torso: 34,
      upperArm: 19,
      forearm: 16,
      thigh: 27,
      shin: 21,
    },
    gloveBox: { sx: 124, sy: 98, sw: 36, sh: 34, pivotX: 19, pivotY: 17 },
    shoeBox: { sx: 84, sy: 224, sw: 68, sh: 41, pivotX: 25, pivotY: 10 },
  },
  // Original blue hoodie rider (180x266)
  track_blue: {
    sourceKey: 'rider_track_blue',
    helmetCrop: { sx: 88, sy: 0, sw: 68, sh: 66 },
    hip: { x: 28, y: 126 },
    shoulder: { x: 82, y: 56 },
    elbow: { x: 104, y: 96 },
    wrist: { x: 150, y: 112 },
    grip: { x: 165, y: 116 },
    knee: { x: 128, y: 152 },
    ankle: { x: 112, y: 230 },
    toe: { x: 142, y: 254 },
    widths: {
      torso: 36,
      upperArm: 20,
      forearm: 16,
      thigh: 28,
      shin: 22,
    },
    gloveBox: { sx: 148, sy: 98, sw: 32, sh: 34, pivotX: 17, pivotY: 17 },
    shoeBox: { sx: 74, sy: 224, sw: 74, sh: 42, pivotX: 35, pivotY: 10 },
  },
  // Original red/black racing rider (157x263)
  vest_blue: {
    sourceKey: 'rider_red_racing',
    helmetCrop: { sx: 88, sy: 0, sw: 69, sh: 70 },
    hip: { x: 28, y: 126 },
    shoulder: { x: 82, y: 62 },
    elbow: { x: 102, y: 98 },
    wrist: { x: 132, y: 114 },
    grip: { x: 144, y: 117 },
    knee: { x: 120, y: 152 },
    ankle: { x: 86, y: 228 },
    toe: { x: 110, y: 254 },
    widths: {
      torso: 34,
      upperArm: 20,
      forearm: 16,
      thigh: 27,
      shin: 21,
    },
    gloveBox: { sx: 124, sy: 99, sw: 33, sh: 33, pivotX: 18, pivotY: 17 },
    shoeBox: { sx: 46, sy: 224, sw: 68, sh: 39, pivotX: 36, pivotY: 9 },
  },
};

const FX_SKINS: Record<LegacyRiderStyleId, FxSkinPalette> = {
  // Skin 1: Black FX French sportswear tracksuit
  track_black: {
    skinName: 'black',
    jacketRgb: [28, 32, 40],
    pantsRgb: [22, 26, 33],
    jacketMix: 0.35,
    pantsMix: 0.30,
    stripePrimary: '#F1F5F9',
    stripeAccent: '#94A3B8',
    collarHex: '#E2E8F0',
    zipperHex: '#CBD5E1',
    logoHex: '#F8FAFC',
    shoeUpperTint: [34, 38, 46],
    shoeWaveHex: '#E2E8F0',
    airBubbleHex: '#94A3B8',
    soleHex: '#F1F5F9',
    gloveAccentHex: '#E2E8F0',
  },
  // Skin 2: Red FX French sportswear tracksuit
  vest_blue: {
    skinName: 'red',
    jacketRgb: [195, 32, 42],
    pantsRgb: [46, 18, 22],
    jacketMix: 0.58,
    pantsMix: 0.52,
    stripePrimary: '#F8FAFC',
    stripeAccent: '#EF4444',
    collarHex: '#F8FAFC',
    zipperHex: '#FDE68A',
    logoHex: '#FFFFFF',
    shoeUpperTint: [185, 34, 46],
    shoeWaveHex: '#FFFFFF',
    airBubbleHex: '#FB7185',
    soleHex: '#F8FAFC',
    gloveAccentHex: '#F87171',
  },
  // Skin 3: Blue FX French sportswear tracksuit
  track_blue: {
    skinName: 'blue',
    jacketRgb: [28, 92, 206],
    pantsRgb: [18, 32, 62],
    jacketMix: 0.42,
    pantsMix: 0.55,
    stripePrimary: '#F8FAFC',
    stripeAccent: '#38BDF8',
    collarHex: '#E0F2FE',
    zipperHex: '#FFFFFF',
    logoHex: '#FFFFFF',
    shoeUpperTint: [37, 99, 235],
    shoeWaveHex: '#FFFFFF',
    airBubbleHex: '#38BDF8',
    soleHex: '#F1F5F9',
    gloveAccentHex: '#60A5FA',
  },
};

export interface RiderPartTextureKeys {
  head: string;
  headNeck: string;
  headHoodie: string;
  torso: string;
  pelvis: string;
  upperArm: string;
  forearm: string;
  glove: string;
  handFist: string;
  thigh: string;
  shin: string;
  shoe: string;
  footPeg: string;
  farUpperArm: string;
  farForearm: string;
  farGlove: string;
  farHandFist: string;
  farThigh: string;
  farShin: string;
  farShoe: string;
  farFootPeg: string;
  helmetKey: string;
  isAtlasSkin: boolean;
}

export function getRiderPartKeys(style: RiderStyleId): RiderPartTextureKeys {
  const skinId = isRiderSkinId(style) ? style : null;
  if (skinId) {
    const p = `fxa_${skinId}`;
    return {
      head: `${p}_head_plain`,
      headNeck: `${p}_head_neck`,
      headHoodie: `${p}_head_hoodie`,
      torso: `${p}_torso`,
      pelvis: `${p}_pelvis`,
      upperArm: `${p}_uarm`,
      forearm: `${p}_farm`,
      glove: `${p}_hand_grip`,
      handFist: `${p}_hand_fist`,
      thigh: `${p}_thigh`,
      shin: `${p}_shin`,
      shoe: `${p}_shin_shoe`,
      footPeg: `${p}_foot_peg`,
      farUpperArm: `${p}_fuarm`,
      farForearm: `${p}_ffarm`,
      farGlove: `${p}_fhand_grip`,
      farHandFist: `${p}_fhand_fist`,
      farThigh: `${p}_fthigh`,
      farShin: `${p}_fshin`,
      farShoe: `${p}_fshin_shoe`,
      farFootPeg: `${p}_ffoot_peg`,
      helmetKey: RIDER_SKIN_CONFIG[skinId].helmetKey,
      isAtlasSkin: true,
    };
  }
  const legacy = getLegacyFallbackStyle(style);
  const p = `rik_${legacy}`;
  return {
    head: `${p}_head`,
    headNeck: `${p}_head`,
    headHoodie: `${p}_head`,
    torso: `${p}_torso`,
    pelvis: `${p}_torso`,
    upperArm: `${p}_uarm`,
    forearm: `${p}_farm`,
    glove: `${p}_glove`,
    handFist: `${p}_glove`,
    thigh: `${p}_thigh`,
    shin: `${p}_shin`,
    shoe: `${p}_shoe`,
    footPeg: `${p}_shoe`,
    farUpperArm: `${p}_fuarm`,
    farForearm: `${p}_ffarm`,
    farGlove: `${p}_fglove`,
    farHandFist: `${p}_fglove`,
    farThigh: `${p}_fthigh`,
    farShin: `${p}_fshin`,
    farShoe: `${p}_fshoe`,
    farFootPeg: `${p}_fshoe`,
    helmetKey: RIDER_SKIN_CONFIG[resolveSkinForRender(style)].helmetKey,
    isAtlasSkin: false,
  };
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

function getCtx(c: HTMLCanvasElement, readFrequently = true): CanvasRenderingContext2D | null {
  return c.getContext('2d', readFrequently ? { willReadFrequently: true } : undefined);
}

function registerCanvas(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) return;
  scene.textures.addCanvas(key, canvas);
}

/**
 * Recolors photographic fabric pixels while preserving 100% of real folds, shading,
 * seams, specular highlights, and texture detail.
 */
function gradeFabricPixels(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  targetRgb: [number, number, number],
  mix: number,
  darken = 1.0,
  preserveBrightStripes = false
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const [tr, tg, tb] = targetRgb;

  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < 16) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;

    // Keep very bright white stripes / highlights crisp so tracksuit reads authentic
    if (preserveBrightStripes && lum > 0.78 && Math.abs(r - g) < 28 && Math.abs(g - b) < 28) {
      d[i] = Math.min(255, Math.round(r * darken));
      d[i + 1] = Math.min(255, Math.round(g * darken));
      d[i + 2] = Math.min(255, Math.round(b * darken));
      continue;
    }

    // Lift deep shadows slightly when recoloring dark fabric into Red/Blue so folds stay rich
    const shadeFactor = Math.max(0.22, Math.min(1.55, lum * 1.48 + 0.14));
    const gr = Math.min(255, tr * shadeFactor);
    const gg = Math.min(255, tg * shadeFactor);
    const gb = Math.min(255, tb * shadeFactor);

    d[i] = Math.min(255, Math.round((r * (1 - mix) + gr * mix) * darken));
    d[i + 1] = Math.min(255, Math.round((g * (1 - mix) + gg * mix) * darken));
    d[i + 2] = Math.min(255, Math.round((b * (1 - mix) + gb * mix) * darken));
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Slices a REAL photographic segment directly from the original rider image between
 * `start` and `end`, rotates it so +X aligns along the bone, adds generous rounded
 * overlap caps past BOTH joints so there are NEVER gaps during bending/wheelie tricks,
 * and paints crisp French casual sportswear side-stripes & FX detailing directly onto
 * the real fabric pixels (clipped strictly to the real photo alpha mask!).
 */
function sliceOriginalSegment(
  srcImg: HTMLImageElement | HTMLCanvasElement,
  start: Point2D,
  end: Point2D,
  targetBoneLen: number,
  sliceHalfWidth: number,
  skin: FxSkinPalette,
  options: {
    part: 'torso' | 'upperArm' | 'forearm' | 'thigh' | 'shin';
    darken?: number;
    overlapStart?: number;
    overlapEnd?: number;
  }
): HTMLCanvasElement {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const srcLen = Math.max(12, Math.hypot(dx, dy));
  const srcAngle = Math.atan2(dy, dx);

  // Uniform scale preserves real photographic body thickness (ZERO skinny tube stretch!)
  const uniformScale = targetBoneLen / srcLen;
  const pad = 16; // Matches placeLimbSegment pad so segment origin sits cleanly at start joint!
  const overlapStart = options.overlapStart ?? 15;
  const overlapEnd = options.overlapEnd ?? 15;
  const drawHalfW = sliceHalfWidth * uniformScale;

  const cw = Math.ceil(targetBoneLen + pad * 2);
  const ch = Math.ceil(drawHalfW * 2 + 24);
  const c = makeCanvas(cw, ch);
  const ctx = getCtx(c, true);
  if (!ctx) return c;

  const cy = ch * 0.5;
  const x0 = pad;
  const x1 = pad + targetBoneLen;

  // Step 1: Soft-rounded generous clip region inside the real photographic silhouette
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, cy - drawHalfW);
  ctx.lineTo(x1, cy - drawHalfW);
  ctx.arc(x1, cy, drawHalfW, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.lineTo(x0, cy + drawHalfW);
  ctx.arc(x0, cy, drawHalfW, Math.PI * 0.5, Math.PI * 1.5);
  ctx.closePath();
  ctx.clip();

  // Fill rounded end-cap under-base strictly inside the bone overlap so flat cropped photo edges
  // on seat/hip notches never show as missing corners during extreme wheelie tricks!
  const underRgb =
    options.part === 'thigh' || options.part === 'shin' ? skin.pantsRgb : skin.jacketRgb;
  const fillGap = options.part === 'torso' || options.part === 'thigh';
  if (fillGap) {
    ctx.fillStyle = `rgb(${underRgb[0]},${underRgb[1]},${underRgb[2]})`;
    ctx.beginPath();
    ctx.arc(x0 + 2, cy, drawHalfW * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw the REAL original photographic rider rotated & aligned from start -> end
  ctx.translate(x0, cy);
  ctx.scale(uniformScale, uniformScale);
  ctx.rotate(-srcAngle);
  ctx.translate(-start.x, -start.y);
  ctx.drawImage(srcImg, 0, 0);
  ctx.restore();

  // Step 2: Color-grade the real photographic fabric pixels (preserves 100% of folds & shading!)
  const isPants = options.part === 'thigh' || options.part === 'shin';
  gradeFabricPixels(
    ctx,
    cw,
    ch,
    isPants ? skin.pantsRgb : skin.jacketRgb,
    isPants ? skin.pantsMix : skin.jacketMix,
    options.darken ?? 1.0,
    !isPants && skin.skinName === 'black' ? false : true
  );

  // Step 3: Add crisp French casual sportswear tracksuit details clipped strictly to real fabric alpha!
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';

  if (options.part === 'torso') {
    // Contrast front zipper line along right edge of fitted tracksuit jacket
    ctx.strokeStyle = skin.zipperHex;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, cy + drawHalfW * 0.56);
    ctx.lineTo(x1 + 4, cy + drawHalfW * 0.42);
    ctx.stroke();

    // Contrast athletic collar band tucked naturally at the neck
    ctx.fillStyle = skin.collarHex;
    ctx.globalAlpha = 0.68;
    ctx.fillRect(x1 - 3, cy - drawHalfW * 0.25, 6, drawHalfW * 0.68);

    // Subtle crisp side trim stripe running down torso (stops cleanly inside joints)
    ctx.fillStyle = skin.stripePrimary;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(x0 + 6, cy - drawHalfW * 0.12, Math.max(8, targetBoneLen - 14), 2.4);
    ctx.fillStyle = skin.stripeAccent;
    ctx.globalAlpha = 0.78;
    ctx.fillRect(x0 + 6, cy - drawHalfW * 0.12 + 2.8, Math.max(8, targetBoneLen - 14), 1.4);

    // Small clean "FX" chest logo only (no real brand logos/names!)
    ctx.save();
    ctx.translate(x0 + targetBoneLen * 0.68, cy + drawHalfW * 0.18);
    ctx.rotate(Math.PI * 0.34);
    ctx.globalAlpha = 0.96;
    ctx.fillStyle = skin.logoHex;
    ctx.font = 'italic 900 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FX', 0, 0);
    ctx.restore();
  } else if (options.part === 'upperArm' || options.part === 'forearm') {
    // Sleek French casual dual sleeve stripes along the real fabric folds
    const sy = cy - 2;
    ctx.fillStyle = skin.stripePrimary;
    ctx.globalAlpha = 0.78;
    ctx.fillRect(x0 - overlapStart, sy - 2.6, targetBoneLen + overlapStart + overlapEnd, 2.6);
    ctx.fillStyle = skin.stripeAccent;
    ctx.globalAlpha = 0.82;
    ctx.fillRect(x0 - overlapStart, sy + 1.0, targetBoneLen + overlapStart + overlapEnd, 2.0);
    if (options.part === 'forearm') {
      // Fitted athletic wrist cuff
      ctx.fillStyle = skin.collarHex;
      ctx.globalAlpha = 0.62;
      ctx.fillRect(x1 - 5, cy - drawHalfW, 9, drawHalfW * 2);
    }
  } else if (isPants) {
    // Clean twin tracksuit side stripes running down thigh & shin
    const sy = cy - 2.5;
    ctx.fillStyle = skin.stripePrimary;
    ctx.globalAlpha = 0.86;
    ctx.fillRect(x0 - overlapStart, sy - 3.2, targetBoneLen + overlapStart + overlapEnd, 3.0);
    ctx.fillStyle = skin.stripeAccent;
    ctx.globalAlpha = 0.82;
    ctx.fillRect(x0 - overlapStart, sy + 1.2, targetBoneLen + overlapStart + overlapEnd, 2.2);
    if (options.part === 'shin') {
      // Tapered ankle cuff
      ctx.fillStyle = skin.collarHex;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(x1 - 4, cy - drawHalfW, 8, drawHalfW * 2);
    }
  }

  ctx.restore();

  // Gentle depth darkening for far-side limbs (keeps exact same real photo texture!)
  if ((options.darken ?? 1) < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(4, 7, 14, ${(1 - (options.darken ?? 1)).toFixed(2)})`;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }

  return c;
}

/**
 * Extracts the REAL photographic helmet directly from the original rider sprite.
 * Cleans stray jacket slivers at the rear-bottom chin corner so it sits naturally on the neck.
 */
function sliceOriginalHelmet(
  srcImg: HTMLImageElement | HTMLCanvasElement,
  spec: OriginalRiderSliceSpec
): HTMLCanvasElement {
  const { sx, sy, sw, sh } = spec.helmetCrop;
  const out = makeCanvas(sw, sh);
  const ctx = getCtx(out, true);
  if (!ctx) return out;

  ctx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);

  // Feather out stray lower-left collar pixels behind the chin so helmet sits cleanly on neck
  const clean = ctx.getImageData(0, 0, sw, sh);
  const d = clean.data;
  for (let y = Math.floor(sh * 0.68); y < sh; y++) {
    for (let x = 0; x < Math.floor(sw * 0.42); x++) {
      d[(y * sw + x) * 4 + 3] = 0;
    }
  }
  ctx.putImageData(clean, 0, 0);
  return out;
}

/**
 * Extracts the REAL gloved hand/fist directly from the original rider sprite
 * so the real hand wraps cleanly around the handlebar grip.
 */
function sliceOriginalGlove(
  srcImg: HTMLImageElement | HTMLCanvasElement,
  spec: OriginalRiderSliceSpec,
  skin: FxSkinPalette,
  darken = 1.0
): HTMLCanvasElement {
  const { sx, sy, sw, sh } = spec.gloveBox;
  const out = makeCanvas(sw, sh);
  const ctx = getCtx(out, true);
  if (!ctx) return out;

  ctx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);

  // Subtle matching skin cuff knuckle accent strictly on real hand pixels
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = skin.gloveAccentHex;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(0, 0, sw, sh * 0.45);
  if (darken < 1) {
    ctx.globalAlpha = 1 - darken;
    ctx.fillStyle = '#04070E';
    ctx.fillRect(0, 0, sw, sh);
  }
  ctx.restore();

  return out;
}

/**
 * Extracts the REAL chunky retro running sneaker from the original rider sprite
 * and harmonizes its color family + adds crisp air-cushion sole window & wavy side lines.
 */
function sliceOriginalShoe(
  srcImg: HTMLImageElement | HTMLCanvasElement,
  spec: OriginalRiderSliceSpec,
  skin: FxSkinPalette,
  darken = 1.0
): HTMLCanvasElement {
  const { sx, sy, sw, sh } = spec.shoeBox;
  const out = makeCanvas(sw, sh);
  const ctx = getCtx(out, true);
  if (!ctx) return out;

  ctx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);

  // Harmonize real sneaker color family while keeping sole & photographic folds!
  gradeFabricPixels(ctx, sw, sh, skin.shoeUpperTint, 0.36, darken, true);

  // Overlay crisp retro wavy side line + visible air-cushion sole window clipped to real shoe alpha
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';

  // Wavy side stripe matching the tracksuit color family
  ctx.strokeStyle = skin.shoeWaveHex;
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sw * 0.14, sh * 0.62);
  ctx.bezierCurveTo(sw * 0.36, sh * 0.38, sw * 0.56, sh * 0.72, sw * 0.82, sh * 0.56);
  ctx.stroke();

  // Subtle thin retro midsole accent (follows real sneaker outline instead of flat slab)
  ctx.fillStyle = skin.soleHex;
  ctx.globalAlpha = 0.36;
  ctx.beginPath();
  ctx.moveTo(sw * 0.12, sh * 0.86);
  ctx.quadraticCurveTo(sw * 0.48, sh * 0.82, sw * 0.88, sh * 0.88);
  ctx.lineTo(sw * 0.88, sh * 0.96);
  ctx.lineTo(sw * 0.12, sh * 0.96);
  ctx.closePath();
  ctx.fill();

  // Signature retro translucent air-cushion bubble in the heel midsole
  ctx.fillStyle = skin.airBubbleHex;
  ctx.globalAlpha = 0.88;
  ctx.beginPath();
  ctx.roundRect(sw * 0.18, sh * 0.81, sw * 0.18, sh * 0.09, 2.5);
  ctx.fill();

  if (darken < 1) {
    ctx.globalAlpha = 1 - darken;
    ctx.fillStyle = '#04070E';
    ctx.fillRect(0, 0, sw, sh);
  }
  ctx.restore();

  return out;
}

/** Expose pivot offsets so PhaserGame aligns every sliced part cleanly to IK joints */
export const RIDER_PART_PAD_PX = 16;

export function getRiderShoeOriginRatio(style: RiderStyleId): { x: number; y: number } {
  if (isRiderSkinId(style)) {
    return { x: 25 / 110, y: 12 / 80 };
  }
  const b = SLICE_SPECS[getLegacyFallbackStyle(style)].shoeBox;
  return { x: b.pivotX / b.sw, y: b.pivotY / b.sh };
}

export function getRiderGloveOriginRatio(style: RiderStyleId): { x: number; y: number } {
  if (isRiderSkinId(style)) {
    return { x: 44 / 94, y: 38 / 77 };
  }
  const b = SLICE_SPECS[getLegacyFallbackStyle(style)].gloveBox;
  return { x: b.pivotX / b.sw, y: b.pivotY / b.sh };
}

/**
 * Fallback helper (only used if a texture somehow hasn't finished decoding).
 */
function buildBlankFallback(w: number, h: number): HTMLCanvasElement {
  return makeCanvas(w, h);
}

const loadedAtlasSkins = new Set<RiderSkinId>();
const failedAtlasSkins = new Set<RiderSkinId>();
const loadingAtlasPromises = new Map<RiderSkinId, Promise<boolean>>();

const loadedProManifests = new Map<RiderSkinId, ProRiderAtlasManifest>();
const failedProSkins = new Set<RiderSkinId>();
const loadingProPromises = new Map<RiderSkinId, Promise<boolean>>();

export function isRiderAtlasReady(style: RiderStyleId): boolean {
  if (!isRiderSkinId(style) || isProRiderSkin(style)) return false;
  return loadedAtlasSkins.has(style) && !failedAtlasSkins.has(style);
}

export function isProRiderReady(style: RiderStyleId): boolean {
  if (!isProRiderSkin(style)) return false;
  return loadedProManifests.has(style) && !failedProSkins.has(style);
}

export function getProRiderManifest(style: RiderStyleId): ProRiderAtlasManifest | null {
  if (!isProRiderSkin(style)) return null;
  return loadedProManifests.get(style) ?? null;
}

export function getProRiderPoseKey(
  skinId: RiderSkinId,
  pose: ProRiderPoseName,
  helmetOn: boolean
): string {
  return `fxp_${skinId}_${pose}${helmetOn ? '_h' : ''}`;
}

export function getProRiderVisorSheenKey(): string {
  return 'fxp_visor_sheen';
}

export function registerVisorSheenTexture(scene: Phaser.Scene): void {
  const key = getProRiderVisorSheenKey();
  if (scene.textures.exists(key)) return;
  const c = makeCanvas(96, 56);
  const ctx = getCtx(c, false);
  if (!ctx) return;
  const grad = ctx.createLinearGradient(12, 6, 84, 44);
  const col = PRO_RIDER_CONFIG.helmet.visorSheenColor;
  const r = (col >> 16) & 255;
  const g = (col >> 8) & 255;
  const b = col & 255;
  grad.addColorStop(0, `rgba(${r},${g},${b},0.0)`);
  grad.addColorStop(0.32, `rgba(${r},${g},${b},${PRO_RIDER_CONFIG.helmet.visorSheenAlpha})`);
  grad.addColorStop(0.55, `rgba(255,255,255,${Math.min(0.65, PRO_RIDER_CONFIG.helmet.visorSheenAlpha * 1.4)})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0.0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(26, 8);
  ctx.quadraticCurveTo(64, 12, 82, 34);
  ctx.quadraticCurveTo(56, 40, 18, 22);
  ctx.closePath();
  ctx.fill();
  scene.textures.addCanvas(key, c);
}

function cropFrameCanvas(
  img: HTMLImageElement,
  frame: RiderAtlasFrame,
  darken = 1.0
): HTMLCanvasElement {
  return cropTrimmedFrameCanvas(img, frame, darken);
}

function cropTrimmedFrameCanvas(
  img: HTMLImageElement,
  frame: RiderAtlasFrame,
  darken = 1.0,
  opts?: {
    trimLeft?: number;
    trimTop?: number;
    clearRects?: ReadonlyArray<{ x: number; y: number; w: number; h: number }>;
    clearPoly?: ReadonlyArray<Point2D>;
  }
): HTMLCanvasElement {
  const tl = opts?.trimLeft ?? 0;
  const tt = opts?.trimTop ?? 0;
  const sw = Math.max(1, frame.w - tl);
  const sh = Math.max(1, frame.h - tt);
  const c = makeCanvas(sw, sh);
  const ctx = getCtx(c, true);
  if (!ctx) return c;
  ctx.drawImage(img, frame.x + tl, frame.y + tt, sw, sh, 0, 0, sw, sh);
  if (opts?.clearRects) {
    for (const r of opts.clearRects) {
      ctx.clearRect(r.x, r.y, r.w, r.h);
    }
  }
  if (opts?.clearPoly && opts.clearPoly.length >= 3) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.moveTo(opts.clearPoly[0].x, opts.clearPoly[0].y);
    for (let i = 1; i < opts.clearPoly.length; i++) {
      ctx.lineTo(opts.clearPoly[i].x, opts.clearPoly[i].y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  if (darken < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(4, 7, 14, ${(1 - darken).toFixed(2)})`;
    ctx.fillRect(0, 0, sw, sh);
    ctx.restore();
  }
  return c;
}

/**
 * Bakes a native 1:1 atlas limb sprite onto a horizontal bone canvas
 * (+X from `start` joint at `pad` to `end` joint at `pad + boneLen`)
 * with ZERO stretching or thickness distortion.
 */
function bakeNativeAtlasBone(
  img: HTMLImageElement,
  frame: RiderAtlasFrame,
  startPx: Point2D,
  endPx: Point2D,
  targetBoneLen: number,
  darken = 1.0,
  opts?: {
    trimTop?: number;
    roundCapStartRadius?: number;
  }
): HTMLCanvasElement {
  const pad = RIDER_PART_PAD_PX;
  const dx = endPx.x - startPx.x;
  const dy = endPx.y - startPx.y;
  const nativeLen = Math.hypot(dx, dy) || 1;
  const rotRad = -Math.atan2(dy, dx);
  const scale = targetBoneLen / nativeLen;

  const cw = Math.ceil(targetBoneLen + pad * 2);
  const ch = Math.ceil(Math.max(frame.w, frame.h) * scale + 28);
  const c = makeCanvas(cw, ch);
  const ctx = getCtx(c, true);
  if (!ctx) return c;

  const tt = opts?.trimTop ?? 0;
  ctx.save();
  ctx.translate(pad, ch * 0.5);
  ctx.rotate(rotRad);
  ctx.scale(scale, scale);

  if (opts?.roundCapStartRadius) {
    // Rounded elbow cap so bent arms overlap cleanly with zero flat cut edge
    const r = opts.roundCapStartRadius;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.rect(-r * 2, 0, frame.w * 2.5, frame.h * 2);
    ctx.clip();
  }

  ctx.drawImage(
    img,
    frame.x,
    frame.y + tt,
    frame.w,
    Math.max(1, frame.h - tt),
    -startPx.x,
    -startPx.y + tt,
    frame.w,
    Math.max(1, frame.h - tt)
  );
  ctx.restore();

  if (darken < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(4, 7, 14, ${(1 - darken).toFixed(2)})`;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }
  return c;
}

/**
 * Generates a bright crisp white/silver matching helmet texture from `helmet_blue_white`
 * once at startup so `fx_white` has a cohesive FX helmet with zero brand logos.
 */
export function registerWhiteHelmetTexture(scene: Phaser.Scene): void {
  const targetKey = 'helmet_fx_white';
  if (scene.textures.exists(targetKey)) return;
  const srcTex = scene.textures.get('helmet_blue_white');
  const srcImg = srcTex?.getSourceImage() as HTMLImageElement | undefined;
  if (!srcImg || !srcImg.width) return;

  const c = makeCanvas(srcImg.width, srcImg.height);
  const ctx = getCtx(c, true);
  if (!ctx) return;
  ctx.drawImage(srcImg, 0, 0);
  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 20) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    if (b > r + 25 && b > g + 10) {
      const lifted = Math.min(250, Math.round(175 + lum * 0.45));
      d[i] = lifted;
      d[i + 1] = lifted;
      d[i + 2] = Math.min(255, lifted + 4);
    }
  }
  ctx.putImageData(imgData, 0, 0);
  scene.textures.addCanvas(targetKey, c);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

/**
 * Lazy-loads ONE FX character atlas (`atlas.json` + `atlas.png`) on demand and registers
 * all bone-oriented part textures at exact native 1:1 proportions.
 */
export function ensureProRiderLoaded(scene: Phaser.Scene, style: RiderStyleId): Promise<boolean> {
  const skinId = resolveSkinForRender(style);
  if (!isProRiderSkin(skinId)) return Promise.resolve(false);
  if (loadedProManifests.has(skinId)) return Promise.resolve(true);
  if (failedProSkins.has(skinId)) return Promise.resolve(false);
  const existing = loadingProPromises.get(skinId);
  if (existing) return existing;

  const cfg = RIDER_SKIN_CONFIG[skinId];
  const promise = (async () => {
    try {
      const [manifestRes, atlasImg] = await Promise.all([
        fetch(cfg.atlasJson),
        loadImageElement(cfg.atlasPng),
      ]);
      if (!manifestRes.ok) throw new Error(`HTTP ${manifestRes.status} for ${cfg.atlasJson}`);
      const manifest = (await manifestRes.json()) as ProRiderAtlasManifest;
      if (!scene.sys || !scene.textures) return false;

      registerVisorSheenTexture(scene);

      // Bake BOTH crisp bare-face and hair-clipped Helmet-ON variants ONCE per pose at load time
      // (zero extra network requests, zero per-frame masking allocations, ZERO hair poking through!)
      for (const [poseName, frame] of Object.entries(manifest.frames)) {
        if (!frame) continue;
        const pName = poseName as ProRiderPoseName;

        const bareCanvas = makeCanvas(frame.w, frame.h);
        const bCtx = getCtx(bareCanvas, false);
        if (bCtx) {
          bCtx.imageSmoothingEnabled = true;
          bCtx.imageSmoothingQuality = 'high';
          bCtx.drawImage(atlasImg, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
        }
        registerCanvas(scene, getProRiderPoseKey(skinId, pName, false), bareCanvas);

        const maskedCanvas = makeCanvas(frame.w, frame.h);
        const mCtx = getCtx(maskedCanvas, false);
        if (mCtx) {
          mCtx.drawImage(bareCanvas, 0, 0);
          // Erase all hair spikes inside headBbox above hairClipY so Helmet ON hides hair cleanly
          const bx = Math.floor(frame.headBbox.x0 * frame.w);
          const by = Math.floor(frame.headBbox.y0 * frame.h);
          const bw = Math.ceil((frame.headBbox.x1 - frame.headBbox.x0) * frame.w);
          const clipH = Math.ceil((frame.hairClipY - frame.headBbox.y0) * frame.h);
          if (bw > 0 && clipH > 0) {
            mCtx.clearRect(bx, by, bw, clipH);
          }
          // Clear rear-side swept hair just below hairClipY (left half of headBbox only)
          // while keeping chin, face front, and neck fully intact
          const rearW = Math.round(bw * 0.50);
          const rearSubY = Math.max(0, by + clipH - 2);
          const rearSubH = Math.max(0, Math.round((frame.headBbox.y1 - frame.hairClipY) * frame.h * 0.62));
          if (rearSubH > 0 && rearW > 0) {
            mCtx.clearRect(bx, rearSubY, rearW, rearSubH);
          }
        }
        registerCanvas(scene, getProRiderPoseKey(skinId, pName, true), maskedCanvas);
      }

      loadedProManifests.set(skinId, manifest);
      return true;
    } catch {
      failedProSkins.add(skinId);
      return false;
    } finally {
      loadingProPromises.delete(skinId);
    }
  })();

  loadingProPromises.set(skinId, promise);
  return promise;
}

export function ensureRiderSkinLoaded(scene: Phaser.Scene, style: RiderStyleId): Promise<boolean> {
  const skinId = resolveSkinForRender(style);
  if (isProRiderSkin(skinId)) return ensureProRiderLoaded(scene, skinId);
  if (loadedAtlasSkins.has(skinId)) return Promise.resolve(true);
  if (failedAtlasSkins.has(skinId)) return Promise.resolve(false);
  const existing = loadingAtlasPromises.get(skinId);
  if (existing) return existing;

  const cfg = RIDER_SKIN_CONFIG[skinId];
  const promise = (async () => {
    try {
      const [manifestRes, atlasImg] = await Promise.all([
        fetch(cfg.atlasJson),
        loadImageElement(cfg.atlasPng),
      ]);
      if (!manifestRes.ok) throw new Error(`HTTP ${manifestRes.status} for ${cfg.atlasJson}`);
      const manifest = (await manifestRes.json()) as RiderAtlasManifest;
      if (!scene.sys || !scene.textures) return false;

      const k = getRiderPartKeys(skinId);
      const f = manifest.frames;

      // Exact measured pivots in each atlas frame's native pixel coordinates
      const torsoHip: Point2D = { x: 47.5, y: 128 };
      const torsoCollar: Point2D = { x: 44.5, y: 30 };
      const uArmStart: Point2D = { x: 29.5, y: 10 };
      const uArmEnd: Point2D = { x: 18.5, y: 65 };
      const fArmStart: Point2D = { x: 19, y: 28 };
      const fArmEnd: Point2D = { x: 56, y: 74 };
      const thighStart: Point2D = { x: 29.7, y: 6.4 };
      const thighEnd: Point2D = { x: 31.3, y: 113.8 };
      const shinStart: Point2D = { x: 24.8, y: 6.6 };
      const shinEnd: Point2D = { x: 21.6, y: 115.6 };

      // Register full bare head (for Helmet OFF) AND neck-only mask (for Helmet ON so zero hair pokes out)
      registerCanvas(scene, k.head, cropFrameCanvas(atlasImg, f.head_plain, 1));
      registerCanvas(
        scene,
        k.headNeck,
        cropTrimmedFrameCanvas(atlasImg, f.head_plain, 1, {
          clearRects: [
            { x: 0, y: 0, w: f.head_plain.w, h: Math.round(f.head_plain.h * 0.72) },
          ],
        })
      );
      registerCanvas(scene, k.headHoodie, cropFrameCanvas(atlasImg, f.head_hoodie, 1));
      // Pelvis / shorts tucked cleanly over hip joint
      registerCanvas(scene, k.pelvis, cropFrameCanvas(atlasImg, f.pelvis, 1));

      // Torso & limbs baked at exact native 1:1 proportions
      registerCanvas(
        scene,
        k.torso,
        bakeNativeAtlasBone(atlasImg, f.torso, torsoHip, torsoCollar, RIDER_IK_BASE_DIMS.torsoLen, 1)
      );
      registerCanvas(
        scene,
        k.upperArm,
        bakeNativeAtlasBone(atlasImg, f.upper_arm, uArmStart, uArmEnd, RIDER_IK_BASE_DIMS.upperArmLen, 1)
      );
      registerCanvas(
        scene,
        k.forearm,
        bakeNativeAtlasBone(atlasImg, f.forearm, fArmStart, fArmEnd, RIDER_IK_BASE_DIMS.forearmLen, 1, {
          trimTop: 18,
          roundCapStartRadius: 19,
        })
      );
      // Trim wrist skin stub from gripping hand so sleeve cuff wraps seamlessly into glove
      const gripOpts = {
        trimLeft: 12,
        clearPoly: [
          { x: 0, y: 0 },
          { x: 25, y: 0 },
          { x: 11, y: 17 },
          { x: 0, y: 34 },
        ],
      };
      registerCanvas(scene, k.glove, cropTrimmedFrameCanvas(atlasImg, f.hand_grip, 1, gripOpts));
      registerCanvas(scene, k.handFist, cropFrameCanvas(atlasImg, f.hand_fist, 1));

      registerCanvas(
        scene,
        k.thigh,
        bakeNativeAtlasBone(atlasImg, f.thigh, thighStart, thighEnd, RIDER_IK_BASE_DIMS.thighLen, 1)
      );
      registerCanvas(
        scene,
        k.shin,
        bakeNativeAtlasBone(atlasImg, f.lower_leg, shinStart, shinEnd, RIDER_IK_BASE_DIMS.shinLen, 1)
      );
      // Trim duplicate pant leg above ankle cuff on shin_shoe & stray peg wheel bracket on foot_peg
      registerCanvas(scene, k.shoe, cropTrimmedFrameCanvas(atlasImg, f.shin_shoe, 1, { trimTop: 44 }));
      registerCanvas(
        scene,
        k.footPeg,
        cropTrimmedFrameCanvas(atlasImg, f.foot_peg, 1, {
          trimTop: 36,
          clearRects: [{ x: 0, y: 60, w: 36, h: 40 }],
        })
      );

      // Depth-darkened far-side limbs (same atlas, zero extra network requests!)
      registerCanvas(
        scene,
        k.farUpperArm,
        bakeNativeAtlasBone(atlasImg, f.upper_arm, uArmStart, uArmEnd, RIDER_IK_BASE_DIMS.upperArmLen, 0.72)
      );
      registerCanvas(
        scene,
        k.farForearm,
        bakeNativeAtlasBone(atlasImg, f.forearm, fArmStart, fArmEnd, RIDER_IK_BASE_DIMS.forearmLen, 0.72, {
          trimTop: 18,
          roundCapStartRadius: 19,
        })
      );
      registerCanvas(scene, k.farGlove, cropTrimmedFrameCanvas(atlasImg, f.hand_grip, 0.74, gripOpts));
      registerCanvas(scene, k.farHandFist, cropFrameCanvas(atlasImg, f.hand_fist, 0.74));
      registerCanvas(
        scene,
        k.farThigh,
        bakeNativeAtlasBone(atlasImg, f.thigh, thighStart, thighEnd, RIDER_IK_BASE_DIMS.thighLen, 0.68)
      );
      registerCanvas(
        scene,
        k.farShin,
        bakeNativeAtlasBone(atlasImg, f.lower_leg, shinStart, shinEnd, RIDER_IK_BASE_DIMS.shinLen, 0.68)
      );
      registerCanvas(scene, k.farShoe, cropTrimmedFrameCanvas(atlasImg, f.shin_shoe, 0.70, { trimTop: 44 }));
      registerCanvas(
        scene,
        k.farFootPeg,
        cropTrimmedFrameCanvas(atlasImg, f.foot_peg, 0.70, {
          trimTop: 36,
          clearRects: [{ x: 0, y: 60, w: 36, h: 40 }],
        })
      );

      loadedAtlasSkins.add(skinId);
      return true;
    } catch {
      failedAtlasSkins.add(skinId);
      return false;
    } finally {
      loadingAtlasPromises.delete(skinId);
    }
  })();

  loadingAtlasPromises.set(skinId, promise);
  return promise;
}

/**
 * Registers all 14 legacy sliced original-artwork rider parts as fallback textures at startup.
 */
export function registerAllRiderPartTextures(scene: Phaser.Scene): void {
  const styles: LegacyRiderStyleId[] = ['track_black', 'track_blue', 'vest_blue'];
  for (const style of styles) {
    const spec = SLICE_SPECS[style];
    const skin = FX_SKINS[style];
    const keys = getRiderPartKeys(style);

    const tex = scene.textures.get(spec.sourceKey);
    const srcImg = tex?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
    if (!srcImg) {
      for (const k of Object.values(keys)) {
        registerCanvas(scene, k, buildBlankFallback(8, 8));
      }
      continue;
    }

    registerCanvas(scene, keys.head, sliceOriginalHelmet(srcImg, spec));
    registerCanvas(
      scene,
      keys.torso,
      sliceOriginalSegment(srcImg, spec.hip, spec.shoulder, RIDER_IK_BASE_DIMS.torsoLen, spec.widths.torso, skin, {
        part: 'torso',
        darken: 1,
        overlapStart: 12,
        overlapEnd: 10,
      })
    );

    registerCanvas(
      scene,
      keys.upperArm,
      sliceOriginalSegment(srcImg, spec.shoulder, spec.elbow, RIDER_IK_BASE_DIMS.upperArmLen, spec.widths.upperArm, skin, {
        part: 'upperArm',
        darken: 1,
      })
    );
    registerCanvas(
      scene,
      keys.forearm,
      sliceOriginalSegment(srcImg, spec.elbow, spec.wrist, RIDER_IK_BASE_DIMS.forearmLen, spec.widths.forearm, skin, {
        part: 'forearm',
        darken: 1,
      })
    );
    registerCanvas(scene, keys.glove, sliceOriginalGlove(srcImg, spec, skin, 1));

    registerCanvas(
      scene,
      keys.thigh,
      sliceOriginalSegment(srcImg, spec.hip, spec.knee, RIDER_IK_BASE_DIMS.thighLen, spec.widths.thigh, skin, {
        part: 'thigh',
        darken: 1,
      })
    );
    registerCanvas(
      scene,
      keys.shin,
      sliceOriginalSegment(srcImg, spec.knee, spec.ankle, RIDER_IK_BASE_DIMS.shinLen, spec.widths.shin, skin, {
        part: 'shin',
        darken: 1,
      })
    );
    registerCanvas(scene, keys.shoe, sliceOriginalShoe(srcImg, spec, skin, 1));

    // Far-side depth-shaded slices (100% real photographic texture!)
    registerCanvas(
      scene,
      keys.farUpperArm,
      sliceOriginalSegment(srcImg, spec.shoulder, spec.elbow, RIDER_IK_BASE_DIMS.upperArmLen, spec.widths.upperArm, skin, {
        part: 'upperArm',
        darken: 0.72,
      })
    );
    registerCanvas(
      scene,
      keys.farForearm,
      sliceOriginalSegment(srcImg, spec.elbow, spec.wrist, RIDER_IK_BASE_DIMS.forearmLen, spec.widths.forearm, skin, {
        part: 'forearm',
        darken: 0.72,
      })
    );
    registerCanvas(scene, keys.farGlove, sliceOriginalGlove(srcImg, spec, skin, 0.74));

    registerCanvas(
      scene,
      keys.farThigh,
      sliceOriginalSegment(srcImg, spec.hip, spec.knee, RIDER_IK_BASE_DIMS.thighLen, spec.widths.thigh, skin, {
        part: 'thigh',
        darken: 0.68,
      })
    );
    registerCanvas(
      scene,
      keys.farShin,
      sliceOriginalSegment(srcImg, spec.knee, spec.ankle, RIDER_IK_BASE_DIMS.shinLen, spec.widths.shin, skin, {
        part: 'shin',
        darken: 0.68,
      })
    );
    registerCanvas(scene, keys.farShoe, sliceOriginalShoe(srcImg, spec, skin, 0.70));
  }
}
