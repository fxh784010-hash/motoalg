#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.resolve('public/assets/aistudio');
const OUT_ROOT = path.resolve('public/assets/riders');
const TARGET_POSE_H = 440; // Sharp high-DPI frame height for crisp rendering at DPR 2x
const ATLAS_PAD = 12;

/**
 * Pixel-exact bitmap glyph patterns for small original "FX" brand badge (7 rows).
 * Zero external font dependency.
 */
const FX_GLYPH_ROWS = [
  '111101001',
  '100001001',
  '100000110',
  '111000110',
  '100001001',
  '100001001',
  '100001001',
];

function getImgSize(filePath) {
  const [w, h] = execSync(`identify -format '%w %h' "${filePath}"`)
    .toString()
    .trim()
    .split(/\s+/)
    .map(Number);
  return { w, h };
}

function loadRgba(filePath, w, h) {
  const buf = execSync(`convert "${filePath}" -alpha on -depth 8 rgba:-`, {
    maxBuffer: 96 * 1024 * 1024,
  });
  if (buf.length !== w * h * 4) {
    throw new Error(`Unexpected RGBA buffer length for ${filePath}: ${buf.length} vs ${w * h * 4}`);
  }
  return new Uint8Array(buf);
}

function saveRgba(buf, w, h, outPath) {
  const tmp = `${outPath}.raw`;
  fs.writeFileSync(tmp, buf);
  try {
    execSync(`convert -size ${w}x${h} -depth 8 rgba:"${tmp}" -define png:color-type=6 "${outPath}"`);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

/**
 * Mask-aware horizontal/bilinear inpainting so only logo/swoosh pixels are replaced,
 * preserving surrounding tracksuit fabric folds, outlines, and sneaker leather seamlessly.
 */
function inpaintMaskedBox(rgba, w, h, x0, y0, x1, y1, mode = 'fabric') {
  const cx0 = Math.max(2, Math.floor(x0));
  const cy0 = Math.max(2, Math.floor(y0));
  const cx1 = Math.min(w - 3, Math.ceil(x1));
  const cy1 = Math.min(h - 3, Math.ceil(y1));

  // Sample dominant fabric background color from just outside the box edges
  const samplesR = [];
  const samplesG = [];
  const samplesB = [];
  const addSample = (x, y) => {
    const i = (y * w + x) * 4;
    if (rgba[i + 3] < 200) return;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (mode === 'swoosh_on_white' && luma < 205) return;
    if (mode === 'swoosh_on_white_gray' && luma < 218) return;
    if (mode === 'swoosh_on_black' && luma > 85) return;
    samplesR.push(r);
    samplesG.push(g);
    samplesB.push(b);
  };
  for (let x = cx0; x <= cx1; x++) {
    addSample(x, cy0 - 3);
    addSample(x, cy1 + 3);
  }
  for (let y = cy0; y <= cy1; y++) {
    addSample(cx0 - 3, y);
    addSample(cx1 + 3, y);
  }

  const median = (arr, fallback) => {
    if (!arr.length) return fallback;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };

  if (mode === 'swoosh_on_white' || mode === 'swoosh_on_white_gray' || mode === 'swoosh_dark_on_white') {
    const bgR = mode === 'swoosh_dark_on_white' ? 232 : median(samplesR, 238);
    const bgG = mode === 'swoosh_dark_on_white' ? 232 : median(samplesG, 238);
    const bgB = mode === 'swoosh_dark_on_white' ? 226 : median(samplesB, 235);
    const maxLuma = mode === 'swoosh_on_white_gray' ? 222 : mode === 'swoosh_dark_on_white' ? 95 : 196;
    const minLuma = mode === 'swoosh_on_white_gray' ? 120 : mode === 'swoosh_dark_on_white' ? 0 : 12;
    const bw = cx1 - cx0 + 1;
    const bh = cy1 - cy0 + 1;
    const mask = new Uint8Array(bw * bh);
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) {
        const i = (y * w + x) * 4;
        if (rgba[i + 3] < 180) continue;
        const r = rgba[i];
        const g = rgba[i + 1];
        const b = rgba[i + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const isGreen = g > r + 14 && g > b + 12;
        const isBlackOutline = mode !== 'swoosh_dark_on_white' && r < 35 && g < 35 && b < 35;
        const isSwooshStroke = luma >= minLuma && luma <= maxLuma && !isBlackOutline;
        if ((mode !== 'swoosh_dark_on_white' && isGreen) || isSwooshStroke) {
          mask[(y - cy0) * bw + (x - cx0)] = 1;
        }
      }
    }
    // 1px dilate to erase anti-aliased fringe around swoosh edge
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) {
        const mi = (y - cy0) * bw + (x - cx0);
        const i = (y * w + x) * 4;
        if (rgba[i + 3] < 180) continue;
        const hit =
          mask[mi] ||
          (mode !== 'swoosh_dark_on_white' &&
            ((x > cx0 && mask[mi - 1] && 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2] > 50) ||
             (x < cx1 && mask[mi + 1] && 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2] > 50)));
        if (hit) {
          rgba[i] = bgR;
          rgba[i + 1] = bgG;
          rgba[i + 2] = bgB;
        }
      }
    }
    return;
  }

  if (mode === 'swoosh_on_black') {
    const bgR = median(samplesR, 22);
    const bgG = median(samplesG, 24);
    const bgB = median(samplesB, 28);
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) {
        const i = (y * w + x) * 4;
        if (rgba[i + 3] < 180) continue;
        const luma = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
        if (luma > 92) {
          rgba[i] = bgR;
          rgba[i + 1] = bgG;
          rgba[i + 2] = bgB;
        }
      }
    }
    return;
  }

  // Smooth horizontal + vertical interpolation for crocodile badges inside tight box
  for (let y = cy0; y <= cy1; y++) {
    const ty = (y - cy0) / Math.max(1, cy1 - cy0);
    // Find clean left and right pixel colors just outside the badge
    const li = (y * w + (cx0 - 2)) * 4;
    const ri = (y * w + (cx1 + 2)) * 4;
    const lOk = rgba[li + 3] >= 200;
    const rOk = rgba[ri + 3] >= 200;
    for (let x = cx0; x <= cx1; x++) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3] < 160) continue;
      const tx = (x - cx0) / Math.max(1, cx1 - cx0);
      const ti = ((cy0 - 2) * w + x) * 4;
      const bi = ((cy1 + 2) * w + x) * 4;
      const tOk = rgba[ti + 3] >= 200;
      const bOk = rgba[bi + 3] >= 200;

      let rr = 0;
      let gg = 0;
      let bb = 0;
      let wt = 0;
      if (lOk) { const ww = 1 - tx; rr += rgba[li] * ww; gg += rgba[li + 1] * ww; bb += rgba[li + 2] * ww; wt += ww; }
      if (rOk) { const ww = tx; rr += rgba[ri] * ww; gg += rgba[ri + 1] * ww; bb += rgba[ri + 2] * ww; wt += ww; }
      if (tOk) { const ww = (1 - ty) * 0.65; rr += rgba[ti] * ww; gg += rgba[ti + 1] * ww; bb += rgba[ti + 2] * ww; wt += ww; }
      if (bOk) { const ww = ty * 0.65; rr += rgba[bi] * ww; gg += rgba[bi + 1] * ww; bb += rgba[bi + 2] * ww; wt += ww; }
      if (wt > 0.01) {
        rgba[i] = Math.round(rr / wt);
        rgba[i + 1] = Math.round(gg / wt);
        rgba[i + 2] = Math.round(bb / wt);
      }
    }
  }
}

/**
 * Draws a crisp, small original white "FX" emblem with thin dark outline directly over the chest badge.
 */
function drawFxBadge(rgba, w, h, cx, cy, scale = 3) {
  const gw = FX_GLYPH_ROWS[0].length;
  const gh = FX_GLYPH_ROWS.length;
  const x0 = Math.round(cx - (gw * scale) / 2);
  const y0 = Math.round(cy - (gh * scale) / 2);

  // Dark outline pass
  for (let r = 0; r < gh; r++) {
    for (let c = 0; c < gw; c++) {
      if (FX_GLYPH_ROWS[r][c] !== '1') continue;
      for (let dy = -1; dy < scale + 1; dy++) {
        for (let dx = -1; dx < scale + 1; dx++) {
          const px = x0 + c * scale + dx;
          const py = y0 + r * scale + dy;
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          const i = (py * w + px) * 4;
          if (rgba[i + 3] < 160) continue;
          rgba[i] = 14;
          rgba[i + 1] = 18;
          rgba[i + 2] = 24;
        }
      }
    }
  }

  // Crisp bright white fill pass
  for (let r = 0; r < gh; r++) {
    for (let c = 0; c < gw; c++) {
      if (FX_GLYPH_ROWS[r][c] !== '1') continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = x0 + c * scale + dx;
          const py = y0 + r * scale + dy;
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          const i = (py * w + px) * 4;
          if (rgba[i + 3] < 160) continue;
          rgba[i] = 248;
          rgba[i + 1] = 250;
          rgba[i + 2] = 252;
        }
      }
    }
  }
}

/**
 * Cleans real-brand marks cleanly and auto-tightens alpha bounds.
 */
function cleanPoseImage(spec, outPath) {
  const srcPath = path.join(SRC_DIR, spec.src);
  const { w, h } = getImgSize(srcPath);
  const rgba = loadRgba(srcPath, w, h);

  // 1) Inpaint chest & thigh crocodile badges and place small FX logo on chest
  for (const logo of spec.logos) {
    const x0 = logo.nx0 * w;
    const y0 = logo.ny0 * h;
    const x1 = logo.nx1 * w;
    const y1 = logo.ny1 * h;
    inpaintMaskedBox(rgba, w, h, x0, y0, x1, y1, 'fabric');
    if (logo.drawFx) {
      const fxX = logo.fxNx !== undefined ? logo.fxNx * w : (x0 + x1) * 0.5;
      const fxY = logo.fxNy !== undefined ? logo.fxNy * h : (y0 + y1) * 0.5;
      drawFxBadge(rgba, w, h, fxX, fxY, 3);
    }
  }

  // 2) Clean sneaker swoosh marks
  for (const s of spec.swooshes) {
    inpaintMaskedBox(rgba, w, h, s.nx0 * w, s.ny0 * h, s.nx1 * w, s.ny1 * h, s.mode);
  }

  // 3) Slightly erode ultra-faint white matte fringe (alpha 1..30 near edge white pixels)
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a > 0 && a < 28 && rgba[i] > 230 && rgba[i + 1] > 230 && rgba[i + 2] > 230) {
      rgba[i + 3] = 0;
    }
  }

  // Save cleaned high-DPI resized PNG (preserving crisp Lanczos alpha)
  const tmpFull = `${outPath}.full.png`;
  saveRgba(rgba, w, h, tmpFull);
  try {
    execSync(`convert "${tmpFull}" -filter Lanczos -resize x${TARGET_POSE_H} -define png:color-type=6 "${outPath}"`);
  } finally {
    if (fs.existsSync(tmpFull)) fs.unlinkSync(tmpFull);
  }
  const finalSize = getImgSize(outPath);
  return { srcW: w, srcH: h, ...finalSize };
}

/**
 * Generates clean single-row packed atlas + manifest JSON + crisp portrait preview.
 */
function buildCharacterAtlas(charId, displayName, poseSpecs) {
  const outDir = path.join(OUT_ROOT, charId);
  fs.mkdirSync(outDir, { recursive: true });
  const tmpDir = path.join(outDir, '.tmp');
  fs.mkdirSync(tmpDir, { recursive: true });

  const packed = [];
  let cursorX = ATLAS_PAD;
  let maxH = 0;

  for (const spec of poseSpecs) {
    const posePath = path.join(tmpDir, `${spec.name}.png`);
    const info = cleanPoseImage(spec, posePath);
    packed.push({
      spec,
      posePath,
      x: cursorX,
      y: ATLAS_PAD,
      w: info.w,
      h: info.h,
    });
    cursorX += info.w + ATLAS_PAD;
    maxH = Math.max(maxH, info.h);
  }

  const atlasW = cursorX;
  const atlasH = maxH + ATLAS_PAD * 2;
  const atlasPath = path.join(outDir, 'atlas.png');

  // Composite all poses cleanly onto transparent atlas canvas
  const args = [`-size ${atlasW}x${atlasH} xc:none`];
  for (const p of packed) {
    args.push(`"${p.posePath}" -geometry +${p.x}+${p.y} -composite`);
  }
  args.push(`-define png:color-type=6 "${atlasPath}"`);
  execSync(`convert ${args.join(' ')}`);

  // Generate clean square headshot/bust preview thumbnail from `seated` pose
  const seatedItem = packed.find((p) => p.spec.name === 'seated') ?? packed[0];
  const previewPath = path.join(outDir, 'preview.png');
  const cropSide = Math.round(seatedItem.w * 0.85);
  const cropX = Math.max(0, Math.round(seatedItem.spec.head.nx * seatedItem.w - cropSide * 0.45));
  const cropY = 0;
  execSync(
    `convert "${seatedItem.posePath}" -crop ${cropSide}x${cropSide}+${cropX}+${cropY} +repage -background '#0f172a' -gravity center -extent ${cropSide}x${cropSide} -filter Lanczos -resize 128x128 -define png:color-type=6 "${previewPath}"`
  );

  // Build manifest JSON with exact frame rectangles & normalized anchors
  const frames = {};
  for (const p of packed) {
    frames[p.spec.name] = {
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      hips: { x: p.spec.hips.nx, y: p.spec.hips.ny },
      hand: { x: p.spec.hand.nx, y: p.spec.hand.ny },
      foot: { x: p.spec.foot.nx, y: p.spec.foot.ny },
      head: { x: p.spec.head.nx, y: p.spec.head.ny },
      headBbox: p.spec.headBbox,
      helmetScaleRatio: p.spec.helmetScaleRatio,
      hairClipY: p.spec.hairClipY,
    };
  }

  const manifest = {
    id: charId,
    name: displayName,
    kind: 'rigid_pose_atlas',
    width: atlasW,
    height: atlasH,
    frames,
  };
  fs.writeFileSync(path.join(outDir, 'atlas.json'), JSON.stringify(manifest, null, 2) + '\n');

  // Cleanup tmp pose files
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(`Built ${charId}: ${atlasW}x${atlasH} (${packed.map((p) => p.spec.name).join(', ')})`);
}

const CHARACTER_SPECS = [
  {
    id: 'fx_pro_black',
    name: 'FX Anime Black',
    poses: [
      {
        name: 'seated',
        src: 'Meta_AI_black3_braking_20261223_115132_0b529f92.png',
        hips: { nx: 0.21, ny: 0.65 },
        hand: { nx: 0.87, ny: 0.365 },
        foot: { nx: 0.58, ny: 0.96 },
        head: { nx: 0.34, ny: 0.195 },
        headBbox: { x0: 0.0, y0: 0.0, x1: 0.56, y1: 0.29 },
        helmetScaleRatio: 0.45,
        hairClipY: 0.21,
        logos: [
          { nx0: 0.342, ny0: 0.413, nx1: 0.379, ny1: 0.438, drawFx: true, fxNx: 0.360, fxNy: 0.425 },
          { nx0: 0.246, ny0: 0.598, nx1: 0.295, ny1: 0.631, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.542, ny0: 0.916, nx1: 0.620, ny1: 0.946, mode: 'swoosh_on_black' },
          { nx0: 0.665, ny0: 0.878, nx1: 0.735, ny1: 0.908, mode: 'swoosh_on_black' },
        ],
      },
      {
        name: 'wheelie',
        src: 'Meta_AI_black2_wheelie_20261223_115117_af754b8d.png',
        hips: { nx: 0.32, ny: 0.63 },
        hand: { nx: 0.75, ny: 0.47 },
        foot: { nx: 0.78, ny: 0.96 },
        head: { nx: 0.21, ny: 0.155 },
        headBbox: { x0: 0.0, y0: 0.0, x1: 0.38, y1: 0.23 },
        helmetScaleRatio: 0.35,
        hairClipY: 0.145,
        logos: [
          { nx0: 0.329, ny0: 0.315, nx1: 0.364, ny1: 0.341, drawFx: true },
          { nx0: 0.427, ny0: 0.568, nx1: 0.462, ny1: 0.602, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.756, ny0: 0.922, nx1: 0.822, ny1: 0.950, mode: 'swoosh_on_black' },
          { nx0: 0.846, ny0: 0.896, nx1: 0.894, ny1: 0.922, mode: 'swoosh_on_black' },
        ],
      },
      {
        name: 'legout',
        src: 'Meta_AI_black6_legout_20261223_115144_391d5530.png',
        hips: { nx: 0.23, ny: 0.70 },
        hand: { nx: 0.59, ny: 0.44 },
        foot: { nx: 0.44, ny: 0.96 },
        head: { nx: 0.22, ny: 0.145 },
        headBbox: { x0: 0.04, y0: 0.0, x1: 0.38, y1: 0.22 },
        helmetScaleRatio: 0.29,
        hairClipY: 0.145,
        logos: [
          { nx0: 0.235, ny0: 0.319, nx1: 0.268, ny1: 0.345, drawFx: true },
          { nx0: 0.258, ny0: 0.600, nx1: 0.299, ny1: 0.629, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.423, ny0: 0.905, nx1: 0.481, ny1: 0.946, mode: 'swoosh_on_black' },
          { nx0: 0.880, ny0: 0.620, nx1: 0.924, ny1: 0.664, mode: 'swoosh_on_black' },
        ],
      },
      {
        name: 'sidesaddle',
        src: 'Meta_AI_black7_sidesaddle_20261223_115147_4b4c9958.png',
        hips: { nx: 0.26, ny: 0.60 },
        hand: { nx: 0.91, ny: 0.375 },
        foot: { nx: 0.70, ny: 0.94 },
        head: { nx: 0.35, ny: 0.145 },
        headBbox: { x0: 0.12, y0: 0.0, x1: 0.56, y1: 0.22 },
        helmetScaleRatio: 0.37,
        hairClipY: 0.145,
        logos: [
          { nx0: 0.362, ny0: 0.307, nx1: 0.405, ny1: 0.330, drawFx: true },
          { nx0: 0.253, ny0: 0.525, nx1: 0.291, ny1: 0.545, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.658, ny0: 0.886, nx1: 0.730, ny1: 0.930, mode: 'swoosh_on_black' },
          { nx0: 0.750, ny0: 0.865, nx1: 0.808, ny1: 0.900, mode: 'swoosh_on_black' },
        ],
      },
    ],
  },
  {
    id: 'fx_pro_green',
    name: 'FX Anime Green',
    poses: [
      {
        name: 'seated',
        src: 'Meta_AI_lacoste3_braking_20261223_115208_ccbd1957.png',
        hips: { nx: 0.21, ny: 0.65 },
        hand: { nx: 0.87, ny: 0.365 },
        foot: { nx: 0.58, ny: 0.96 },
        head: { nx: 0.34, ny: 0.195 },
        headBbox: { x0: 0.0, y0: 0.0, x1: 0.56, y1: 0.29 },
        helmetScaleRatio: 0.45,
        hairClipY: 0.21,
        logos: [
          { nx0: 0.342, ny0: 0.413, nx1: 0.379, ny1: 0.438, drawFx: true, fxNx: 0.360, fxNy: 0.425 },
          { nx0: 0.246, ny0: 0.598, nx1: 0.295, ny1: 0.631, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.506, ny0: 0.896, nx1: 0.605, ny1: 0.946, mode: 'swoosh_on_white' },
          { nx0: 0.655, ny0: 0.862, nx1: 0.736, ny1: 0.906, mode: 'swoosh_on_white' },
        ],
      },
      {
        name: 'tuck',
        src: 'Meta_AI_lacoste1_tuck_20261223_115202_864aa807.png',
        hips: { nx: 0.15, ny: 0.54 },
        hand: { nx: 0.91, ny: 0.50 },
        foot: { nx: 0.33, ny: 0.94 },
        head: { nx: 0.64, ny: 0.17 },
        headBbox: { x0: 0.47, y0: 0.0, x1: 0.81, y1: 0.27 },
        helmetScaleRatio: 0.30,
        hairClipY: 0.17,
        logos: [
          { nx0: 0.358, ny0: 0.332, nx1: 0.408, ny1: 0.364, drawFx: true },
          { nx0: 0.192, ny0: 0.456, nx1: 0.236, ny1: 0.489, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.200, ny0: 0.870, nx1: 0.272, ny1: 0.918, mode: 'swoosh_on_white' },
          { nx0: 0.295, ny0: 0.884, nx1: 0.376, ny1: 0.934, mode: 'swoosh_on_white' },
        ],
      },
      {
        name: 'wheelie',
        src: 'Meta_AI_lacoste2_wheelie_20261223_115205_45b4d66d.png',
        hips: { nx: 0.32, ny: 0.63 },
        hand: { nx: 0.75, ny: 0.47 },
        foot: { nx: 0.78, ny: 0.96 },
        head: { nx: 0.21, ny: 0.155 },
        headBbox: { x0: 0.0, y0: 0.0, x1: 0.38, y1: 0.23 },
        helmetScaleRatio: 0.35,
        hairClipY: 0.145,
        logos: [
          { nx0: 0.329, ny0: 0.315, nx1: 0.364, ny1: 0.341, drawFx: true },
          { nx0: 0.427, ny0: 0.568, nx1: 0.462, ny1: 0.602, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.720, ny0: 0.924, nx1: 0.835, ny1: 0.960, mode: 'swoosh_on_white' },
          { nx0: 0.835, ny0: 0.888, nx1: 0.900, ny1: 0.924, mode: 'swoosh_on_white' },
        ],
      },
      {
        name: 'legout',
        src: 'Meta_AI_lacoste6_legout_20261223_115220_207ef9a2.png',
        hips: { nx: 0.23, ny: 0.70 },
        hand: { nx: 0.59, ny: 0.44 },
        foot: { nx: 0.44, ny: 0.96 },
        head: { nx: 0.22, ny: 0.145 },
        headBbox: { x0: 0.04, y0: 0.0, x1: 0.38, y1: 0.22 },
        helmetScaleRatio: 0.29,
        hairClipY: 0.145,
        logos: [
          { nx0: 0.235, ny0: 0.319, nx1: 0.268, ny1: 0.345, drawFx: true },
          { nx0: 0.258, ny0: 0.600, nx1: 0.299, ny1: 0.629, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.383, ny0: 0.900, nx1: 0.462, ny1: 0.948, mode: 'swoosh_on_white_gray' },
          { nx0: 0.864, ny0: 0.593, nx1: 0.924, ny1: 0.670, mode: 'swoosh_on_white_gray' },
        ],
      },
      {
        name: 'standpegs',
        src: 'Meta_AI_lacoste4_standpegs_20261223_115213_46568360.png',
        hips: { nx: 0.18, ny: 0.52 },
        hand: { nx: 0.86, ny: 0.455 },
        foot: { nx: 0.54, ny: 0.96 },
        head: { nx: 0.50, ny: 0.11 },
        headBbox: { x0: 0.28, y0: 0.0, x1: 0.72, y1: 0.18 },
        helmetScaleRatio: 0.42,
        hairClipY: 0.115,
        logos: [
          { nx0: 0.390, ny0: 0.246, nx1: 0.448, ny1: 0.275, drawFx: true },
          { nx0: 0.156, ny0: 0.488, nx1: 0.244, ny1: 0.530, drawFx: false },
        ],
        swooshes: [
          { nx0: 0.135, ny0: 0.938, nx1: 0.225, ny1: 0.962, mode: 'swoosh_dark_on_white' },
          { nx0: 0.498, ny0: 0.938, nx1: 0.578, ny1: 0.962, mode: 'swoosh_dark_on_white' },
        ],
      },
    ],
  },
];

for (const ch of CHARACTER_SPECS) {
  buildCharacterAtlas(ch.id, ch.name, ch.poses);
}
