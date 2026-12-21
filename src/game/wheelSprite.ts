import type { BikeModelId } from './types';

/**
 * Pure 2D circular vector wheel & non-rotating brake caliper generator.
 * - Mathematically dead-round (256x256 square canvas, exact center 128,128).
 * - Model-specific spokes, tire tread & sidewall, hub, axle bolt, wave/sport brake rotors,
 *   and brushed drum brake hub + stay arm for Peugeot Vogue 103.
 * - Matching high-speed radial motion-blur discs so spinning spokes never strobe.
 * - Cached offscreen canvases (LRU cap 48) for zero per-frame allocations on mobile Android.
 */

export const WHEEL_CANVAS_SIZE = 256;
export const WHEEL_CENTER_PX = 128;
export const WHEEL_OUTER_RADIUS_PX = 122;

export const CALIPER_CANVAS_SIZE = 128;
export const CALIPER_CENTER_PX = 64;
export const CALIPER_ROTOR_RADIUS_PX = 42;

export type SpokeStyle =
  | 'split_10_y'
  | 'swept_10'
  | 'split_5'
  | 'retro_5'
  | 'twin_5'
  | 'star_slot_5';

export type BrakeStyle = 'wave_disc' | 'sport_disc' | 'drum';

export interface WheelDesignSpec {
  spokeStyle: SpokeStyle;
  spokeCount: number;
  defaultRimHex: string;
  barrelHex: string;
  rimStrokeOnly?: boolean;
  tireRatio: number; // fraction of outer radius taken by rubber tire (e.g. 0.25 = chunky scooter tire, 0.16 = thin moped tire)
  brakeStyle: BrakeStyle;
  rotorBolts: number;
  caliperAccentHex: string;
}

export const WHEEL_DESIGNS: Record<BikeModelId, WheelDesignSpec> = {
  tmax: {
    spokeStyle: 'split_10_y',
    spokeCount: 5,
    defaultRimHex: '#D4A537',
    barrelHex: '#1C222B',
    tireRatio: 0.24,
    brakeStyle: 'wave_disc',
    rotorBolts: 5,
    caliperAccentHex: '#D4A537',
  },
  driver_rr: {
    spokeStyle: 'swept_10',
    spokeCount: 10,
    defaultRimHex: '#3A424E',
    barrelHex: '#181C22',
    tireRatio: 0.235,
    brakeStyle: 'sport_disc',
    rotorBolts: 4,
    caliperAccentHex: '#DC2626',
  },
  driver_sport: {
    spokeStyle: 'split_5',
    spokeCount: 5,
    defaultRimHex: '#DC2626',
    barrelHex: '#161A20',
    rimStrokeOnly: true,
    tireRatio: 0.24,
    brakeStyle: 'sport_disc',
    rotorBolts: 5,
    caliperAccentHex: '#EF4444',
  },
  sym_fiddle3: {
    spokeStyle: 'retro_5',
    spokeCount: 5,
    defaultRimHex: '#D1D7DF',
    barrelHex: '#252B34',
    tireRatio: 0.265,
    brakeStyle: 'sport_disc',
    rotorBolts: 5,
    caliperAccentHex: '#94A3B8',
  },
  naked_triple: {
    spokeStyle: 'twin_5',
    spokeCount: 5,
    defaultRimHex: '#2563EB',
    barrelHex: '#151921',
    rimStrokeOnly: true,
    tireRatio: 0.225,
    brakeStyle: 'wave_disc',
    rotorBolts: 6,
    caliperAccentHex: '#38BDF8',
  },
  peugeot_vogue: {
    spokeStyle: 'star_slot_5',
    spokeCount: 5,
    defaultRimHex: '#D9DFE6',
    barrelHex: '#C3CBD4',
    tireRatio: 0.155,
    brakeStyle: 'drum',
    rotorBolts: 0,
    caliperAccentHex: '#94A3B8',
  },
};

const MAX_CACHE = 48;
const wheelCache = new Map<string, HTMLCanvasElement>();
const blurCache = new Map<string, HTMLCanvasElement>();
const caliperCache = new Map<BikeModelId, HTMLCanvasElement>();

function setLru<K, V>(map: Map<K, V>, key: K, val: V): void {
  if (map.size >= MAX_CACHE) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, val);
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (!Number.isFinite(n)) return { r: 190, g: 198, b: 208 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function adjustHex(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
}

function hexAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Computes exact angular speed (rad/s) for a rolling wheel of radius R (m) at speed v (m/s).
 */
export function computeWheelAngularSpeed(linearSpeedMps: number, wheelRadiusM: number): number {
  const safeR = Math.max(0.08, wheelRadiusM);
  return linearSpeedMps / safeR;
}

function drawTire(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, rimR: number): void {
  const tireThick = outerR - rimR;

  // Base dark rubber ring (donut so interior stays transparent!)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.arc(cx, cy, rimR, 0, Math.PI * 2, true);
  ctx.closePath();

  const rubberGrad = ctx.createRadialGradient(cx, cy, rimR, cx, cy, outerR);
  rubberGrad.addColorStop(0, '#0D1015');
  rubberGrad.addColorStop(0.28, '#1B2029');
  rubberGrad.addColorStop(0.58, '#262C36');
  rubberGrad.addColorStop(0.84, '#181C24');
  rubberGrad.addColorStop(1, '#090B0E');
  ctx.fillStyle = rubberGrad;
  ctx.fill('evenodd');

  // Crisp outer black contour line
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 0.8, 0, Math.PI * 2);
  ctx.strokeStyle = '#07090C';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Subtle curved rubber sidewall highlight rib
  const ribR = rimR + tireThick * 0.56;
  ctx.beginPath();
  ctx.arc(cx, cy, ribR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(180, 192, 208, 0.17)';
  ctx.lineWidth = Math.max(1.5, tireThick * 0.09);
  ctx.stroke();

  // Tire bead groove right against the rim lip
  ctx.beginPath();
  ctx.arc(cx, cy, rimR + 2.0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(4, 6, 8, 0.78)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // 32 directional tread grooves along the outer shoulder so rotation reads unmistakably
  const treadCount = 32;
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.65)';
  ctx.lineWidth = Math.max(1.6, tireThick * 0.1);
  ctx.lineCap = 'round';
  for (let i = 0; i < treadCount; i++) {
    const a = (i / treadCount) * Math.PI * 2;
    const x1 = cx + Math.cos(a) * (outerR - tireThick * 0.25);
    const y1 = cy + Math.sin(a) * (outerR - tireThick * 0.25);
    const x2 = cx + Math.cos(a + 0.085) * (outerR - 2.0);
    const y2 = cy + Math.sin(a + 0.085) * (outerR - 2.0);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBrakeRotor(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rotorR: number,
  hubR: number,
  spec: WheelDesignSpec
): void {
  ctx.save();
  if (spec.brakeStyle === 'drum') {
    // Classic brushed aluminum drum brake hub for Peugeot Vogue 103
    const drumR = hubR * 1.48;
    const g = ctx.createRadialGradient(cx - 5, cy - 5, 4, cx, cy, drumR);
    g.addColorStop(0, '#F1F5F9');
    g.addColorStop(0.55, '#B8C2CE');
    g.addColorStop(0.88, '#6B7280');
    g.addColorStop(1, '#374151');
    ctx.beginPath();
    ctx.arc(cx, cy, drumR, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#1F2937';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner recessed ring
    ctx.beginPath();
    ctx.arc(cx, cy, drumR * 0.72, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Outer stainless steel rotor track (wave scalloped or circular sport disc)
  ctx.beginPath();
  if (spec.brakeStyle === 'wave_disc') {
    const lobes = 12;
    const steps = lobes * 10;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = rotorR + Math.sin(a * lobes) * 2.8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    ctx.arc(cx, cy, rotorR, 0, Math.PI * 2);
  }
  const innerTrackR = rotorR * 0.66;
  ctx.arc(cx, cy, innerTrackR, 0, Math.PI * 2, true);
  ctx.closePath();

  const steel = ctx.createRadialGradient(cx, cy, innerTrackR, cx, cy, rotorR + 2);
  steel.addColorStop(0, '#94A3B8');
  steel.addColorStop(0.35, '#E2E8F0');
  steel.addColorStop(0.7, '#CBD5E1');
  steel.addColorStop(1, '#64748B');
  ctx.fillStyle = steel;
  ctx.fill('evenodd');
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Subtle concentric rotor sweep grooves
  ctx.beginPath();
  ctx.arc(cx, cy, rotorR * 0.83, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Cross-drilled ventilation holes (rotates realistically with wheel!)
  ctx.fillStyle = '#0F172A';
  const holeGroups = 12;
  for (let i = 0; i < holeGroups; i++) {
    const a = (i / holeGroups) * Math.PI * 2;
    for (let j = 0; j < 2; j++) {
      const hr = rotorR * (0.76 + j * 0.13);
      const ha = a + j * 0.08;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ha) * hr, cy + Math.sin(ha) * hr, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Dark floating carrier spider + bobbins + mounting bolts
  ctx.beginPath();
  ctx.arc(cx, cy, innerTrackR + 1.5, 0, Math.PI * 2);
  ctx.arc(cx, cy, hubR, 0, Math.PI * 2, true);
  ctx.fillStyle = '#1E242E';
  ctx.fill('evenodd');

  const bolts = Math.max(4, spec.rotorBolts);
  for (let i = 0; i < bolts; i++) {
    const a = (i / bolts) * Math.PI * 2;
    // Floating bobbin on carrier-to-rotor seam
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * innerTrackR, cy + Math.sin(a) * innerTrackR, 3.0, 0, Math.PI * 2);
    ctx.fillStyle = '#64748B';
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Inner hex rotor bolt
    const br = hubR + (innerTrackR - hubR) * 0.48;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a + Math.PI / bolts) * br, cy + Math.sin(a + Math.PI / bolts) * br, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();
  }
  ctx.restore();
}

function drawSpokesAndRim(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rimR: number,
  hubR: number,
  spec: WheelDesignSpec,
  overrideRimHex?: string
): void {
  const effectiveHex = overrideRimHex ?? spec.defaultRimHex;
  const barrelColor =
    overrideRimHex && !spec.rimStrokeOnly ? overrideRimHex : spec.barrelHex;
  const spokeColor =
    overrideRimHex && !spec.rimStrokeOnly
      ? overrideRimHex
      : spec.rimStrokeOnly
        ? '#202630'
        : effectiveHex;
  const rimStripeColor = spec.rimStrokeOnly ? effectiveHex : adjustHex(effectiveHex, 1.18);

  const lipInnerR = rimR - 8.5;

  // Draw model-specific spokes FIRST so the outer rim lip & hub overlap cleanly
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawBeveledLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    baseColor: string
  ) => {
    // Dark outline shadow
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = adjustHex(baseColor, 0.35);
    ctx.lineWidth = width + 2.8;
    ctx.stroke();

    // Primary alloy body
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = width;
    ctx.stroke();

    // Crisp metallic highlight edge
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = Math.max(1.2, width * 0.25);
    ctx.stroke();
  };

  if (spec.spokeStyle === 'split_10_y') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const midR = hubR + (lipInnerR - hubR) * 0.4;
      const mx = cx + Math.cos(a) * midR;
      const my = cy + Math.sin(a) * midR;
      drawBeveledLine(cx + Math.cos(a) * hubR, cy + Math.sin(a) * hubR, mx, my, 9.5, spokeColor);
      for (const sgn of [-1, 1]) {
        const a2 = a + sgn * 0.21;
        drawBeveledLine(
          mx,
          my,
          cx + Math.cos(a2) * lipInnerR,
          cy + Math.sin(a2) * lipInnerR,
          6.8,
          spokeColor
        );
      }
    }
  } else if (spec.spokeStyle === 'swept_10') {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const sweep = a + (i % 2 === 0 ? 0.14 : -0.14);
      drawBeveledLine(
        cx + Math.cos(a) * hubR,
        cy + Math.sin(a) * hubR,
        cx + Math.cos(sweep) * lipInnerR,
        cy + Math.sin(sweep) * lipInnerR,
        6.2,
        i % 2 === 0 ? spokeColor : adjustHex(spokeColor, 1.32)
      );
    }
  } else if (spec.spokeStyle === 'split_5' || spec.spokeStyle === 'twin_5') {
    const gap = spec.spokeStyle === 'twin_5' ? 0.105 : 0.15;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      for (const sgn of [-1, 1]) {
        const aHub = a + sgn * 0.055;
        const aRim = a + sgn * gap;
        drawBeveledLine(
          cx + Math.cos(aHub) * hubR,
          cy + Math.sin(aHub) * hubR,
          cx + Math.cos(aRim) * lipInnerR,
          cy + Math.sin(aRim) * lipInnerR,
          spec.spokeStyle === 'twin_5' ? 6.5 : 7.8,
          spokeColor
        );
      }
    }
  } else if (spec.spokeStyle === 'retro_5') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      drawBeveledLine(
        cx + Math.cos(a) * hubR,
        cy + Math.sin(a) * hubR,
        cx + Math.cos(a) * lipInnerR,
        cy + Math.sin(a) * lipInnerR,
        13.5,
        spokeColor
      );
      // Recessed groove inside each chunky retro spoke
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (hubR + 6), cy + Math.sin(a) * (hubR + 6));
      ctx.lineTo(cx + Math.cos(a) * (lipInnerR - 6), cy + Math.sin(a) * (lipInnerR - 6));
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
  } else if (spec.spokeStyle === 'star_slot_5') {
    // Classic Peugeot 103 slotted cast-aluminum 5-star wheels
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const nx = -Math.sin(a);
      const ny = Math.cos(a);
      const wIn = 9.0;
      const wOut = 5.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (hubR * 0.9) + nx * wIn, cy + Math.sin(a) * (hubR * 0.9) + ny * wIn);
      ctx.lineTo(cx + Math.cos(a) * lipInnerR + nx * wOut, cy + Math.sin(a) * lipInnerR + ny * wOut);
      ctx.lineTo(cx + Math.cos(a) * lipInnerR - nx * wOut, cy + Math.sin(a) * lipInnerR - ny * wOut);
      ctx.lineTo(cx + Math.cos(a) * (hubR * 0.9) - nx * wIn, cy + Math.sin(a) * (hubR * 0.9) - ny * wIn);
      ctx.closePath();
      ctx.fillStyle = spokeColor;
      ctx.fill();
      ctx.strokeStyle = '#6B7280';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Cast recessed center slot along each star arm
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (hubR + 8), cy + Math.sin(a) * (hubR + 8));
      ctx.lineTo(cx + Math.cos(a) * (lipInnerR - 9), cy + Math.sin(a) * (lipInnerR - 9));
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
      ctx.lineWidth = 3.0;
      ctx.stroke();
    }
  }

  // Outer machined rim barrel ring
  ctx.beginPath();
  ctx.arc(cx, cy, rimR + 0.6, 0, Math.PI * 2);
  ctx.arc(cx, cy, lipInnerR, 0, Math.PI * 2, true);
  ctx.fillStyle = barrelColor;
  ctx.fill('evenodd');
  ctx.strokeStyle = adjustHex(barrelColor, 0.45);
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Slim metallic pinstripe accent around rim barrel
  ctx.beginPath();
  ctx.arc(cx, cy, rimR - 3.6, 0, Math.PI * 2);
  ctx.strokeStyle = rimStripeColor;
  ctx.lineWidth = spec.rimStrokeOnly ? 4.4 : 2.6;
  ctx.stroke();

  // Brass tire valve stem near outer lip
  const va = Math.PI * 0.32;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(va) * lipInnerR, cy + Math.sin(va) * lipInnerR);
  ctx.lineTo(cx + Math.cos(va) * (lipInnerR - 10), cy + Math.sin(va) * (lipInnerR - 10));
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Center axle hub & nut
  ctx.beginPath();
  ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
  ctx.fillStyle = '#1E242E';
  ctx.fill();
  ctx.strokeStyle = adjustHex(effectiveHex, 0.9);
  ctx.lineWidth = 2.0;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 8.2, 0, Math.PI * 2);
  ctx.fillStyle = '#CBD5E1';
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#334155';
  ctx.fill();
  ctx.restore();
}

/**
 * Generates (and caches) a crisp, mathematically dead-round 256x256 RGBA wheel canvas.
 */
export function getCircularWheelCanvas(
  bikeId: BikeModelId,
  overrideRimHex?: string
): HTMLCanvasElement {
  const spec = WHEEL_DESIGNS[bikeId];
  const key = `${bikeId}|${overrideRimHex ?? spec.defaultRimHex}`;
  const hit = wheelCache.get(key);
  if (hit) return hit;

  const c = makeCanvas(WHEEL_CANVAS_SIZE, WHEEL_CANVAS_SIZE);
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = WHEEL_CENTER_PX;
    const cy = WHEEL_CENTER_PX;
    const outerR = WHEEL_OUTER_RADIUS_PX;
    const rimR = outerR * (1 - spec.tireRatio);
    const hubR = spec.brakeStyle === 'drum' ? 20 : 17;
    const rotorR = Math.min(rimR * 0.56, 46);

    drawTire(ctx, cx, cy, outerR, rimR);
    drawSpokesAndRim(ctx, cx, cy, rimR, hubR, spec, overrideRimHex);
    drawBrakeRotor(ctx, cx, cy, rotorR, hubR, spec);
  }

  setLru(wheelCache, key, c);
  return c;
}

/**
 * Generates (and caches) a matching-color radial motion-blur wheel disc (256x256)
 * so high-speed wheels fade smoothly without strobe artifacts or wrong colors.
 */
export function getCircularWheelBlurCanvas(
  bikeId: BikeModelId,
  overrideRimHex?: string
): HTMLCanvasElement {
  const spec = WHEEL_DESIGNS[bikeId];
  const effHex = overrideRimHex ?? spec.defaultRimHex;
  const key = `${bikeId}|${effHex}`;
  const hit = blurCache.get(key);
  if (hit) return hit;

  const c = makeCanvas(WHEEL_CANVAS_SIZE, WHEEL_CANVAS_SIZE);
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = WHEEL_CENTER_PX;
    const cy = WHEEL_CENTER_PX;
    const outerR = WHEEL_OUTER_RADIUS_PX;
    const rimR = outerR * (1 - spec.tireRatio);
    const lipInnerR = rimR - 8.5;
    const hubR = spec.brakeStyle === 'drum' ? 20 : 17;
    const spokeWashColor = spec.rimStrokeOnly && !overrideRimHex ? '#334155' : effHex;

    // Smooth dark tire annulus (no discrete tread dots so it looks silky fast)
    drawTire(ctx, cx, cy, outerR, rimR);

    // Radial smeared spoke wash
    const grad = ctx.createRadialGradient(cx, cy, hubR, cx, cy, lipInnerR);
    grad.addColorStop(0, hexAlpha(spokeWashColor, 0.55));
    grad.addColorStop(0.45, hexAlpha(spokeWashColor, 0.28));
    grad.addColorStop(0.85, 'rgba(148, 163, 184, 0.16)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.25)');
    ctx.beginPath();
    ctx.arc(cx, cy, lipInnerR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Motion-streaked spoke arcs matching spoke count
    const count = Math.max(5, Math.min(10, spec.spokeCount));
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, (hubR + lipInnerR) * 0.54, a, a + 0.52);
      ctx.strokeStyle = i % 2 === 0 ? hexAlpha(spokeWashColor, 0.42) : 'rgba(241, 245, 249, 0.28)';
      ctx.lineWidth = 14;
      ctx.stroke();
    }

    // Solid rim ring + pinstripe matching the crisp wheel
    ctx.beginPath();
    ctx.arc(cx, cy, rimR + 0.6, 0, Math.PI * 2);
    ctx.arc(cx, cy, lipInnerR, 0, Math.PI * 2, true);
    ctx.fillStyle = overrideRimHex && !spec.rimStrokeOnly ? overrideRimHex : spec.barrelHex;
    ctx.fill('evenodd');

    ctx.beginPath();
    ctx.arc(cx, cy, rimR - 3.6, 0, Math.PI * 2);
    ctx.strokeStyle = spec.rimStrokeOnly ? effHex : adjustHex(effHex, 1.18);
    ctx.lineWidth = spec.rimStrokeOnly ? 4.4 : 2.6;
    ctx.stroke();

    //Rotor sheen ring & static-looking axle center
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(rimR * 0.5, 42), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, hubR * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = '#475569';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 7.2, 0, Math.PI * 2);
    ctx.fillStyle = '#CBD5E1';
    ctx.fill();
  }

  setLru(blurCache, key, c);
  return c;
}

/**
 * Generates (and caches) a realistic NON-ROTATING brake caliper (128x128) or
 * brushed drum brake torque stay arm (for Peugeot Vogue 103).
 * Replaces the crude legacy red square sticker!
 */
export function getFixedCaliperCanvas(bikeId: BikeModelId): HTMLCanvasElement {
  const hit = caliperCache.get(bikeId);
  if (hit) return hit;

  const spec = WHEEL_DESIGNS[bikeId];
  const c = makeCanvas(CALIPER_CANVAS_SIZE, CALIPER_CANVAS_SIZE);
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = CALIPER_CENTER_PX;
    const cy = CALIPER_CENTER_PX;
    const rr = CALIPER_ROTOR_RADIUS_PX;

    if (spec.brakeStyle === 'drum') {
      // Non-rotating brushed torque stay arm & brake cam lever extending back-up from axle
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-2.45);
      ctx.fillStyle = '#94A3B8';
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(0, -4.5, 42, 9, 4.5);
      ctx.fill();
      ctx.stroke();

      // Anchor bolt at end of stay
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(35, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      // Central stationary hex axle nut
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * 6.5;
        const py = Math.sin(a) * 6.5;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      // Radial-mount 2-piston disc brake caliper hugging the upper-rear rotor arc
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-2.48);

      // Caliper bracket mounting bridge
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(rr - 14, -15, 22, 30, 6);
      ctx.fill();
      ctx.stroke();

      // Machined outer caliper face plate with twin piston bosses
      const bodyGrad = ctx.createLinearGradient(rr - 11, -12, rr + 6, 12);
      bodyGrad.addColorStop(0, '#475569');
      bodyGrad.addColorStop(0.5, '#334155');
      bodyGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.roundRect(rr - 11, -12, 16, 24, 5);
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Twin piston recesses
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(rr - 2, -5.5, 3.6, 0, Math.PI * 2);
      ctx.arc(rr - 2, 5.5, 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Subtle anodized accent stripe (brand-matched, never a giant sticker square)
      ctx.fillStyle = spec.caliperAccentHex;
      ctx.beginPath();
      ctx.roundRect(rr - 9, -7, 3, 14, 1.5);
      ctx.fill();

      // Stainless pinch bolts
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(rr + 2.5, -8.5, 1.8, 0, Math.PI * 2);
      ctx.arc(rr + 2.5, 8.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Central non-rotating axle nut
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  caliperCache.set(bikeId, c);
  return c;
}

export function clearWheelSpriteCache(): void {
  wheelCache.clear();
  blurCache.clear();
  caliperCache.clear();
}
