import type Phaser from 'phaser';
import { RIDER_IK_BASE_DIMS } from './riderIk';
import type { RiderStyleId } from './types';

/**
 * Generates crisp, pre-shaded offscreen canvas textures for the jointed IK rider:
 * - Reuses each rider's EXACT helmet artwork cropped from the original mounted rider PNG
 *   (or flipped standalone helmet sprite), preserving exact visual identity & art style!
 * - Generates matching Adidas / Racing jacket torso, sleeves, pants, shoes, and riding gloves
 *   with near and slightly darkened far-side variants for natural 2D depth.
 * - Zero per-frame canvas allocations — blazing fast 60 FPS on mid-range Android!
 */

interface RiderOutfitPalette {
  jacketBase: string;
  jacketShade: string;
  jacketHighlight: string;
  sleeveBase: string;
  sleeveShade: string;
  stripesColor: string | null;
  stripeCount: number;
  chestPanel: string;
  pantsBase: string;
  pantsShade: string;
  pantStripeColor: string | null;
  shoeUpper: string;
  shoeSole: string;
  shoeAccent: string;
  gloveBase: string;
  gloveKnuckle: string;
  helmetSourceKey: string;
  /** Crop region inside the original mounted rider PNG (exact right-facing side profile!) */
  helmetCrop: { sx: number; sy: number; sw: number; sh: number };
}

const OUTFIT_PALETTES: Record<RiderStyleId, RiderOutfitPalette> = {
  // Matches rider_track_blue.png (royal blue zip hoodie, black 2-stripe Adidas track pants, white sneakers, blue/white helmet)
  track_blue: {
    jacketBase: '#1D4ED8',
    jacketShade: '#1E3A8A',
    jacketHighlight: '#3B82F6',
    sleeveBase: '#1D4ED8',
    sleeveShade: '#172554',
    stripesColor: null,
    stripeCount: 0,
    chestPanel: '#0F172A',
    pantsBase: '#111827',
    pantsShade: '#030712',
    pantStripeColor: '#F1F5F9',
    shoeUpper: '#E5E7EB',
    shoeSole: '#F8FAFC',
    shoeAccent: '#9CA3AF',
    gloveBase: '#1E293B',
    gloveKnuckle: '#60A5FA',
    helmetSourceKey: 'rider_track_blue',
    helmetCrop: { sx: 88, sy: 0, sw: 68, sh: 72 },
  },
  // Matches rider_track_black.png (black Adidas hoodie w/ 3 white stripes, black 2-stripe pants, black sneakers, black/red helmet)
  track_black: {
    jacketBase: '#1F232A',
    jacketShade: '#0F1115',
    jacketHighlight: '#3F4652',
    sleeveBase: '#1E2229',
    sleeveShade: '#0E1014',
    stripesColor: '#F8FAFC',
    stripeCount: 3,
    chestPanel: '#E2E8F0',
    pantsBase: '#161A20',
    pantsShade: '#090B0E',
    pantStripeColor: '#F8FAFC',
    shoeUpper: '#1F242D',
    shoeSole: '#E2E8F0',
    shoeAccent: '#64748B',
    gloveBase: '#111318',
    gloveKnuckle: '#E2E8F0',
    helmetSourceKey: 'rider_track_black',
    helmetCrop: { sx: 70, sy: 0, sw: 68, sh: 68 },
  },
  // Matches rider_red_racing.png (black & crimson racing jacket w/ red sleeves, black pants, white/red sneakers, white/navy/red helmet)
  vest_blue: {
    jacketBase: '#1C1F26',
    jacketShade: '#0A0C10',
    jacketHighlight: '#DC2626',
    sleeveBase: '#DC2626',
    sleeveShade: '#7F1D1D',
    stripesColor: '#111827',
    stripeCount: 1,
    chestPanel: '#B91C1C',
    pantsBase: '#14171D',
    pantsShade: '#07080A',
    pantStripeColor: '#475569',
    shoeUpper: '#F1F5F9',
    shoeSole: '#DC2626',
    shoeAccent: '#1E293B',
    gloveBase: '#18181B',
    gloveKnuckle: '#EF4444',
    helmetSourceKey: 'rider_red_racing',
    helmetCrop: { sx: 88, sy: 0, sw: 69, sh: 76 },
  },
};

export interface RiderPartTextureKeys {
  head: string;
  torso: string;
  upperArm: string;
  forearm: string;
  glove: string;
  thigh: string;
  shin: string;
  shoe: string;
  farUpperArm: string;
  farForearm: string;
  farGlove: string;
  farThigh: string;
  farShin: string;
  farShoe: string;
}

export function getRiderPartKeys(style: RiderStyleId): RiderPartTextureKeys {
  const p = `rik_${style}`;
  return {
    head: `${p}_head`,
    torso: `${p}_torso`,
    upperArm: `${p}_uarm`,
    forearm: `${p}_farm`,
    glove: `${p}_glove`,
    thigh: `${p}_thigh`,
    shin: `${p}_shin`,
    shoe: `${p}_shoe`,
    farUpperArm: `${p}_fuarm`,
    farForearm: `${p}_ffarm`,
    farGlove: `${p}_fglove`,
    farThigh: `${p}_fthigh`,
    farShin: `${p}_fshin`,
    farShoe: `${p}_fshoe`,
  };
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function registerCanvas(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) return;
  scene.textures.addCanvas(key, canvas);
}

function drawCapsuleLimb(
  length: number,
  widthStart: number,
  widthEnd: number,
  base: string,
  shade: string,
  stripeColor: string | null,
  stripeCount: number,
  cuffColor: string | null,
  darken = 1.0
): HTMLCanvasElement {
  const pad = 10;
  const maxW = Math.max(widthStart, widthEnd);
  const cw = Math.ceil(length + pad * 2);
  const ch = Math.ceil(maxW + pad * 2);
  const c = makeCanvas(cw, ch);
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const cy = ch * 0.5;
  const x0 = pad;
  const x1 = pad + length;
  const r0 = widthStart * 0.5;
  const r1 = widthEnd * 0.5;

  // Main contoured limb silhouette
  ctx.beginPath();
  ctx.arc(x0, cy, r0, Math.PI * 0.5, Math.PI * 1.5);
  ctx.lineTo(x1, cy - r1);
  ctx.arc(x1, cy, r1, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, cy - r0, 0, cy + r0);
  grad.addColorStop(0, base);
  grad.addColorStop(0.62, base);
  grad.addColorStop(1, shade);
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip interior details strictly inside limb capsule
  ctx.save();
  ctx.clip();

  // Subtle top sheen
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x0 - r0, cy - r0, length + r0 + r1, r0 * 0.52);

  // Sport stripes (sleek Adidas shoulder/sleeve or twin track-pant stripes!)
  if (stripeColor && stripeCount > 0) {
    ctx.fillStyle = stripeColor;
    ctx.globalAlpha = 0.90;
    if (stripeCount === 3) {
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(x0 - r0, cy - r0 * 0.44 + i * 3.9, length + r0 + r1, 1.8);
      }
    } else if (stripeCount === 2) {
      for (let i = 0; i < 2; i++) {
        ctx.fillRect(x0 - r0, cy - r0 * 0.26 + i * 4.2, length + r0 + r1, 1.9);
      }
    } else {
      ctx.fillRect(x0 - r0, cy - 1.5, length + r0 + r1, 2.8);
    }
    ctx.globalAlpha = 1;
  }

  // Elastic wrist/ankle cuff
  if (cuffColor) {
    ctx.fillStyle = cuffColor;
    ctx.fillRect(x1 - 5, cy - r1 - 2, 10, r1 * 2 + 4);
  }
  ctx.restore();

  // Crisp subtle contour outline so limbs read cleanly against any bike color
  ctx.strokeStyle = '#090C11';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (darken < 1) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(5, 8, 14, ${(1 - darken).toFixed(2)})`;
    ctx.fillRect(0, 0, cw, ch);
  }

  return c;
}

function drawTorso(p: RiderOutfitPalette): HTMLCanvasElement {
  const len = RIDER_IK_BASE_DIMS.torsoLen;
  const cw = Math.ceil(len + 32);
  const ch = 56;
  const c = makeCanvas(cw, ch);
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const x0 = 14;
  const x1 = x0 + len;
  const cy = ch * 0.5;

  // Sculpted athletic jacket silhouette (hip waist on left -> broad chest/shoulder/collar on right)
  ctx.beginPath();
  ctx.moveTo(x0, cy + 16);
  ctx.quadraticCurveTo(x0 - 11, cy, x0, cy - 15);
  ctx.quadraticCurveTo(x0 + len * 0.45, cy - 20, x1 - 4, cy - 18);
  ctx.quadraticCurveTo(x1 + 12, cy - 12, x1 + 10, cy + 3);
  ctx.quadraticCurveTo(x1 + 8, cy + 18, x1 - 10, cy + 19);
  ctx.quadraticCurveTo(x0 + len * 0.5, cy + 18, x0, cy + 16);
  ctx.closePath();

  const grad = ctx.createLinearGradient(x0, cy - 20, x0, cy + 20);
  grad.addColorStop(0, p.jacketHighlight);
  grad.addColorStop(0.28, p.jacketBase);
  grad.addColorStop(0.85, p.jacketShade);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // Hood tuck smoothly behind collar
  ctx.fillStyle = p.jacketShade;
  ctx.beginPath();
  ctx.ellipse(x1 - 10, cy - 17, 14, 8, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Accent chest / racing panel
  ctx.fillStyle = p.chestPanel;
  ctx.globalAlpha = 0.68;
  ctx.beginPath();
  ctx.moveTo(x0 + len * 0.35, cy + 17);
  ctx.lineTo(x1 + 10, cy + 14);
  ctx.lineTo(x1 + 8, cy + 3);
  ctx.lineTo(x0 + len * 0.45, cy + 8);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Waist hem cuff blends cleanly onto hip
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(x0 - 12, cy - 18, 14, 36);

  // Subtle shoulder seam highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x0 + 10, cy - 13);
  ctx.lineTo(x1 - 6, cy - 14);
  ctx.stroke();

  // Sleek Adidas shoulder stripes on track_black
  if (p.stripesColor && p.stripeCount === 3) {
    ctx.fillStyle = p.stripesColor;
    ctx.globalAlpha = 0.90;
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(x0 + 26, cy - 16 + i * 3.8, len - 28, 1.7);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  ctx.strokeStyle = '#090C11';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  return c;
}

function drawGlove(p: RiderOutfitPalette, darken = 1): HTMLCanvasElement {
  const c = makeCanvas(34, 26);
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.save();
  ctx.translate(17, 13);
  // Wrapped gloved fist designed to sit squarely AROUND the handlebar grip!
  ctx.fillStyle = p.gloveBase;
  ctx.strokeStyle = '#090C11';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-11, -8.5, 22, 17, 6.5);
  ctx.fill();
  ctx.stroke();

  // Molded knuckle guard highlight
  ctx.fillStyle = p.gloveKnuckle;
  ctx.beginPath();
  ctx.roundRect(-5, -6.5, 12, 5.2, 2.5);
  ctx.fill();

  // Subtle thumb wrap curve
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(2.5, 2.5, 5.5, 0, Math.PI * 0.9);
  ctx.stroke();
  ctx.restore();

  if (darken < 1) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(5, 8, 14, ${(1 - darken).toFixed(2)})`;
    ctx.fillRect(0, 0, 34, 26);
  }
  return c;
}

function drawShoe(p: RiderOutfitPalette, darken = 1): HTMLCanvasElement {
  const c = makeCanvas(52, 28);
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  // Athletic sneaker facing right, ankle pivot near (15, 7)
  ctx.beginPath();
  ctx.moveTo(6, 5);
  ctx.lineTo(24, 5);
  ctx.quadraticCurveTo(36, 10, 46, 15);
  ctx.quadraticCurveTo(49, 20, 46, 23);
  ctx.lineTo(5, 23);
  ctx.quadraticCurveTo(3, 17, 6, 5);
  ctx.closePath();

  ctx.fillStyle = p.shoeUpper;
  ctx.fill();
  ctx.strokeStyle = '#090C11';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Contrast side panel accent
  ctx.fillStyle = p.shoeAccent;
  ctx.beginPath();
  ctx.moveTo(14, 13);
  ctx.lineTo(32, 14);
  ctx.lineTo(28, 19);
  ctx.lineTo(11, 19);
  ctx.closePath();
  ctx.fill();

  // Crisp rubber sole bottom
  ctx.fillStyle = p.shoeSole;
  ctx.fillRect(5, 19, 41, 4.6);
  ctx.strokeStyle = '#090C11';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(5, 19, 41, 4.6);

  if (darken < 1) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(5, 8, 14, ${(1 - darken).toFixed(2)})`;
    ctx.fillRect(0, 0, 52, 28);
  }
  return c;
}

function extractHelmetCanvas(scene: Phaser.Scene, p: RiderOutfitPalette): HTMLCanvasElement {
  const { sx, sy, sw, sh } = p.helmetCrop;
  const out = makeCanvas(sw, sh);
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  const tex = scene.textures.get(p.helmetSourceKey);
  const img = tex?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
  if (img) {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    // Clean stray collar/hood slivers below the rear-bottom chin line cleanly
    const clean = ctx.getImageData(0, 0, sw, sh);
    const d = clean.data;
    for (let y = Math.floor(sh * 0.72); y < sh; y++) {
      for (let x = 0; x < Math.floor(sw * 0.42); x++) {
        d[(y * sw + x) * 4 + 3] = 0;
      }
    }
    for (let y = Math.floor(sh * 0.88); y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        d[(y * sw + x) * 4 + 3] = 0;
      }
    }
    ctx.putImageData(clean, 0, 0);
  }
  return out;
}

/**
 * Registers all jointed IK rider limb textures for all 3 outfits once at startup.
 */
export function registerAllRiderPartTextures(scene: Phaser.Scene): void {
  const styles: RiderStyleId[] = ['track_blue', 'track_black', 'vest_blue'];
  for (const style of styles) {
    const p = OUTFIT_PALETTES[style];
    const keys = getRiderPartKeys(style);

    registerCanvas(scene, keys.head, extractHelmetCanvas(scene, p));
    registerCanvas(scene, keys.torso, drawTorso(p));

    registerCanvas(
      scene,
      keys.upperArm,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.upperArmLen, 22, 18, p.sleeveBase, p.sleeveShade, p.stripesColor, p.stripeCount, null, 1)
    );
    registerCanvas(
      scene,
      keys.forearm,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.forearmLen, 18, 14, p.sleeveBase, p.sleeveShade, p.stripesColor, p.stripeCount, '#0F172A', 1)
    );
    registerCanvas(scene, keys.glove, drawGlove(p, 1));

    registerCanvas(
      scene,
      keys.thigh,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.thighLen, 30, 23, p.pantsBase, p.pantsShade, p.pantStripeColor, p.pantStripeColor ? 2 : 0, null, 1)
    );
    registerCanvas(
      scene,
      keys.shin,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.shinLen, 23, 17, p.pantsBase, p.pantsShade, p.pantStripeColor, p.pantStripeColor ? 2 : 0, '#0F172A', 1)
    );
    registerCanvas(scene, keys.shoe, drawShoe(p, 1));

    // Far-side depth-shaded variants
    registerCanvas(
      scene,
      keys.farUpperArm,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.upperArmLen, 21, 17, p.sleeveBase, p.sleeveShade, p.stripesColor, p.stripeCount, null, 0.72)
    );
    registerCanvas(
      scene,
      keys.farForearm,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.forearmLen, 17, 13.5, p.sleeveBase, p.sleeveShade, p.stripesColor, p.stripeCount, '#0F172A', 0.72)
    );
    registerCanvas(scene, keys.farGlove, drawGlove(p, 0.76));

    registerCanvas(
      scene,
      keys.farThigh,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.thighLen, 28, 22, p.pantsBase, p.pantsShade, p.pantStripeColor, p.pantStripeColor ? 2 : 0, null, 0.68)
    );
    registerCanvas(
      scene,
      keys.farShin,
      drawCapsuleLimb(RIDER_IK_BASE_DIMS.shinLen, 22, 16, p.pantsBase, p.pantsShade, p.pantStripeColor, p.pantStripeColor ? 2 : 0, '#0F172A', 0.68)
    );
    registerCanvas(scene, keys.farShoe, drawShoe(p, 0.72));
  }
}
