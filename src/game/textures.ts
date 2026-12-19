import type Phaser from 'phaser';

function makeCanvas(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);
  draw(ctx, w, h);
  tex.refresh();
}

export function generateAllGameTextures(scene: Phaser.Scene): void {
  generateSkyAndLightTextures(scene);
  generateAlgerianZoneTextures(scene);
  generateHighwayTextures(scene);
  generateHomeGarageAndFxTextures(scene);
}

function generateSkyAndLightTextures(scene: Phaser.Scene): void {
  // 1. Four Sky Gradient Backdrops (Day, Sunset, Twilight, Night)
  const skies: { key: string; stops: [number, string][] }[] = [
    {
      key: 'sky_day',
      stops: [
        [0, '#1349B2'],
        [0.42, '#2F7CE6'],
        [0.78, '#7DC0FA'],
        [1, '#CBE9FE'],
      ],
    },
    {
      key: 'sky_sunset',
      stops: [
        [0, '#1D3366'],
        [0.36, '#5D4875'],
        [0.72, '#D97236'],
        [1, '#F8BC6A'],
      ],
    },
    {
      key: 'sky_twilight',
      stops: [
        [0, '#091029'],
        [0.42, '#241F45'],
        [0.78, '#8E3524'],
        [1, '#DB6A34'],
      ],
    },
    {
      key: 'sky_night',
      stops: [
        [0, '#040814'],
        [0.45, '#09142B'],
        [0.82, '#102446'],
        [1, '#19335A'],
      ],
    },
  ];

  for (const s of skies) {
    makeCanvas(scene, s.key, 1280, 420, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      for (const [pos, col] of s.stops) grad.addColorStop(pos, col);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    });
  }

  // 2. Atmospheric Sun Disk & Soft Volumetric Rays
  makeCanvas(scene, 'sun_glow', 460, 460, (ctx) => {
    const cx = 230;
    const cy = 230;
    const rad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 220);
    rad.addColorStop(0, 'rgba(255, 253, 232, 0.96)');
    rad.addColorStop(0.12, 'rgba(254, 243, 199, 0.65)');
    rad.addColorStop(0.4, 'rgba(253, 224, 150, 0.18)');
    rad.addColorStop(1, 'rgba(253, 224, 150, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 460, 460);

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate(-0.35 + i * 0.28);
      const beam = ctx.createLinearGradient(0, 0, 220, 0);
      beam.addColorStop(0, 'rgba(255, 250, 220, 0.14)');
      beam.addColorStop(1, 'rgba(255, 250, 220, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(220, -34);
      ctx.lineTo(220, 34);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  });

  // 3. Night Sky Stars + Soft Crescent Moon (1280x260)
  makeCanvas(scene, 'moon_stars', 1280, 260, (ctx) => {
    for (let i = 0; i < 110; i++) {
      const sx = (i * 197 + 43) % 1270;
      const sy = (i * 89 + 19) % 210;
      const r = (i % 4 === 0 ? 1.5 : 0.9);
      const alpha = 0.35 + ((i * 17) % 60) / 100;
      ctx.fillStyle = `rgba(226, 239, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moon glow + subtle crescent disc at upper right
    const mx = 1030;
    const my = 76;
    const mGlow = ctx.createRadialGradient(mx, my, 10, mx, my, 92);
    mGlow.addColorStop(0, 'rgba(226, 239, 255, 0.5)');
    mGlow.addColorStop(0.4, 'rgba(186, 214, 255, 0.15)');
    mGlow.addColorStop(1, 'rgba(186, 214, 255, 0)');
    ctx.fillStyle = mGlow;
    ctx.beginPath();
    ctx.arc(mx, my, 92, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#E8F1FF';
    ctx.beginPath();
    ctx.arc(mx, my, 20, 0, Math.PI * 2);
    ctx.fill();
  });

  // 4. Atmospheric Horizon Clouds (soft blurred cumulus bank, zero harsh oval edges)
  makeCanvas(scene, 'cloud_layer_hd', 1280, 170, (ctx) => {
    const wisps = [
      { x: 95, y: 112, rx: 115, ry: 24, a: 0.28 },
      { x: 185, y: 92, rx: 92, ry: 34, a: 0.38 },
      { x: 265, y: 105, rx: 120, ry: 26, a: 0.30 },
      { x: 520, y: 78, rx: 130, ry: 28, a: 0.32 },
      { x: 615, y: 66, rx: 86, ry: 34, a: 0.42 },
      { x: 705, y: 84, rx: 118, ry: 25, a: 0.28 },
      { x: 980, y: 98, rx: 140, ry: 26, a: 0.30 },
      { x: 1075, y: 82, rx: 95, ry: 36, a: 0.40 },
      { x: 1165, y: 102, rx: 110, ry: 22, a: 0.26 },
    ];
    for (const w of wisps) {
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.scale(1, w.ry / w.rx);
      const g = ctx.createRadialGradient(0, -6, 6, 0, 0, w.rx);
      g.addColorStop(0, `rgba(255, 255, 255, ${w.a})`);
      g.addColorStop(0.55, `rgba(235, 244, 255, ${w.a * 0.48})`);
      g.addColorStop(1, 'rgba(235, 244, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, w.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });

  // 5. Night Headlight Ground Pool + Streetlamp Cone + Taillight Red Glow
  makeCanvas(scene, 'headlight_pool', 320, 90, (ctx) => {
    const g = ctx.createRadialGradient(40, 45, 4, 165, 45, 160);
    g.addColorStop(0, 'rgba(255, 252, 224, 0.52)');
    g.addColorStop(0.45, 'rgba(254, 249, 195, 0.22)');
    g.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(165, 45, 155, 36, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  makeCanvas(scene, 'taillight_glow', 90, 70, (ctx) => {
    const g = ctx.createRadialGradient(45, 35, 3, 45, 35, 38);
    g.addColorStop(0, 'rgba(255, 48, 48, 0.92)');
    g.addColorStop(0.4, 'rgba(239, 68, 68, 0.42)');
    g.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 90, 70);
  });

  makeCanvas(scene, 'streetlamp_glow', 340, 260, (ctx) => {
    const grad = ctx.createRadialGradient(170, 24, 6, 170, 120, 175);
    grad.addColorStop(0, 'rgba(255, 244, 200, 0.65)');
    grad.addColorStop(0.35, 'rgba(253, 224, 150, 0.22)');
    grad.addColorStop(1, 'rgba(253, 224, 150, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(155, 18);
    ctx.lineTo(185, 18);
    ctx.lineTo(335, 255);
    ctx.lineTo(5, 255);
    ctx.closePath();
    ctx.fill();
  });
}

function generateAlgerianZoneTextures(scene: Phaser.Scene): void {
  // 1. Mediterranean Coastal Zone (1280x170): Distant Cape, Blue Sea, Yacht Silhouettes & Natural Corniche Palms
  makeCanvas(scene, 'zone_sea_coastal', 1280, 170, (ctx) => {
    // Distant misty Atlas-coastal cape peninsula
    const capeGrad = ctx.createLinearGradient(0, 44, 0, 82);
    capeGrad.addColorStop(0, 'rgba(84, 116, 148, 0.52)');
    capeGrad.addColorStop(1, 'rgba(56, 86, 118, 0.35)');
    ctx.fillStyle = capeGrad;
    ctx.beginPath();
    ctx.moveTo(0, 76);
    ctx.lineTo(110, 62);
    ctx.lineTo(240, 48);
    ctx.lineTo(395, 65);
    ctx.lineTo(540, 76);
    ctx.lineTo(860, 76);
    ctx.lineTo(1040, 52);
    ctx.lineTo(1195, 64);
    ctx.lineTo(1280, 74);
    ctx.lineTo(1280, 82);
    ctx.lineTo(0, 82);
    ctx.closePath();
    ctx.fill();

    // Deep Mediterranean Sea water with sun reflection sheen
    const seaGrad = ctx.createLinearGradient(0, 74, 0, 158);
    seaGrad.addColorStop(0, '#0C3D6B');
    seaGrad.addColorStop(0.35, '#135B96');
    seaGrad.addColorStop(0.75, '#1B76B8');
    seaGrad.addColorStop(1, '#145386');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 74, 1280, 86);

    // Horizon glare & gentle sea wave glints
    const glare = ctx.createRadialGradient(220, 76, 12, 220, 96, 220);
    glare.addColorStop(0, 'rgba(254, 249, 195, 0.24)');
    glare.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = glare;
    ctx.fillRect(0, 74, 480, 86);

    for (let i = 0; i < 85; i++) {
      const wx = (i * 67) % 1260;
      const wy = 79 + ((i * 23) % 66);
      const len = 12 + (i % 6) * 10;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(224, 242, 254, 0.36)' : 'rgba(147, 197, 253, 0.2)';
      ctx.fillRect(wx, wy, len, 1.5);
    }

    // Two tiny distant coastal sailboats for realistic depth
    for (const bx of [410, 915]) {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.beginPath();
      ctx.moveTo(bx, 82);
      ctx.lineTo(bx + 7, 82);
      ctx.lineTo(bx + 2, 68);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx - 3, 82, 12, 2.5);
    }

    // Coastal stone seawall & promenade railing
    ctx.fillStyle = '#8F98A3';
    ctx.fillRect(0, 152, 1280, 18);
    ctx.fillStyle = '#64707D';
    ctx.fillRect(0, 146, 1280, 2.5);
    for (let rx = 0; rx < 1280; rx += 32) {
      ctx.fillRect(rx, 146, 2, 7);
    }

    // Natural varied coastal palms & Mediterranean cypress shrubs
    const palms = [
      { x: 75, h: 102, lean: 14 },
      { x: 132, h: 86, lean: -10 },
      { x: 485, h: 108, lean: 11 },
      { x: 740, h: 94, lean: -14 },
      { x: 792, h: 112, lean: 9 },
      { x: 1130, h: 98, lean: -8 },
    ];
    for (const p of palms) {
      const topY = 156 - p.h;
      const topX = p.x + p.lean;
      ctx.strokeStyle = '#533E2E';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(p.x, 156);
      ctx.quadraticCurveTo(p.x + p.lean * 0.4, 156 - p.h * 0.55, topX, topY);
      ctx.stroke();

      // Organic layered drooping palm fronds
      for (let f = 0; f < 8; f++) {
        const ang = -Math.PI * 0.92 + (f / 7) * Math.PI * 1.15;
        const len = 24 + (f % 3) * 5;
        ctx.save();
        ctx.translate(topX, topY);
        ctx.rotate(ang);
        ctx.fillStyle = f % 2 === 0 ? '#1E4620' : '#2C5E2B';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.55, -7, len, 4);
        ctx.quadraticCurveTo(len * 0.5, 3, 0, 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  });

  // 2. Algiers Bay & City Skyline + Warm Lit Night Windows (1280x210)
  makeCanvas(scene, 'zone_algiers_skyline', 1280, 210, (ctx) => {
    // Distant hillside ridge
    ctx.fillStyle = '#4B637A';
    ctx.beginPath();
    ctx.moveTo(0, 145);
    ctx.quadraticCurveTo(320, 108, 640, 126);
    ctx.quadraticCurveTo(960, 144, 1280, 118);
    ctx.lineTo(1280, 210);
    ctx.lineTo(0, 210);
    ctx.closePath();
    ctx.fill();

    // Terraced Algiers whitewashed buildings & modern skyline blocks
    const buildingDefs = [
      { x: 35, w: 66, h: 72, tone: '#BAC3CD' },
      { x: 108, w: 54, h: 92, tone: '#A5B1BE' },
      { x: 170, w: 82, h: 64, tone: '#CBD3DC' },
      { x: 268, w: 58, h: 108, tone: '#8E9BAA' },
      { x: 334, w: 72, h: 78, tone: '#B6C0CA' },
      { x: 430, w: 62, h: 86, tone: '#9CA8B6' },
      { x: 520, w: 94, h: 66, tone: '#C5CDD7' },
      { x: 640, w: 56, h: 118, tone: '#8794A3' },
      { x: 706, w: 74, h: 82, tone: '#B4BEC8' },
      { x: 800, w: 88, h: 70, tone: '#C2CBD4' },
      { x: 904, w: 60, h: 104, tone: '#92A0AE' },
      { x: 974, w: 76, h: 76, tone: '#B8C1CB' },
      { x: 1068, w: 62, h: 96, tone: '#98A4B3' },
      { x: 1142, w: 92, h: 68, tone: '#C8D0D9' },
    ];

    for (const b of buildingDefs) {
      const y = 198 - b.h;
      ctx.fillStyle = b.tone;
      ctx.fillRect(b.x, y, b.w, b.h);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.25)';
      ctx.fillRect(b.x + b.w - 8, y, 8, b.h);

      // Subtle window grid shadows in daytime
      ctx.fillStyle = 'rgba(51, 65, 85, 0.35)';
      for (let wy = y + 10; wy < 188; wy += 14) {
        for (let wx = b.x + 8; wx < b.x + b.w - 12; wx += 12) {
          ctx.fillRect(wx, wy, 6, 8);
        }
      }
    }
  });

  makeCanvas(scene, 'zone_algiers_lights', 1280, 210, (ctx) => {
    const blocks = [
      { x: 35, w: 66, h: 72 },
      { x: 108, w: 54, h: 92 },
      { x: 170, w: 82, h: 64 },
      { x: 268, w: 58, h: 108 },
      { x: 334, w: 72, h: 78 },
      { x: 430, w: 62, h: 86 },
      { x: 520, w: 94, h: 66 },
      { x: 640, w: 56, h: 118 },
      { x: 706, w: 74, h: 82 },
      { x: 800, w: 88, h: 70 },
      { x: 904, w: 60, h: 104 },
      { x: 974, w: 76, h: 76 },
      { x: 1068, w: 62, h: 96 },
      { x: 1142, w: 92, h: 68 },
    ];
    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi];
      const y = 198 - b.h;
      for (let wy = y + 10; wy < 186; wy += 14) {
        for (let wx = b.x + 8; wx < b.x + b.w - 12; wx += 12) {
          if (((wx + wy + bi) % 3) !== 0) {
            ctx.fillStyle = (wx + bi) % 2 === 0 ? 'rgba(253, 224, 71, 0.85)' : 'rgba(251, 191, 36, 0.72)';
            ctx.fillRect(wx, wy, 6, 8);
          }
        }
      }
    }
  });

  // 3. Detailed Algiers Maqam Echahid Monument (210x260)
  makeCanvas(scene, 'maqam_echahid_hd', 210, 260, (ctx) => {
    // Left curved concrete rib
    ctx.fillStyle = '#D4D0C7';
    ctx.beginPath();
    ctx.moveTo(26, 255);
    ctx.quadraticCurveTo(68, 152, 82, 18);
    ctx.lineTo(93, 18);
    ctx.quadraticCurveTo(83, 154, 62, 255);
    ctx.closePath();
    ctx.fill();

    // Right curved rib (sunlit face)
    ctx.fillStyle = '#EAE6DD';
    ctx.beginPath();
    ctx.moveTo(184, 255);
    ctx.quadraticCurveTo(142, 152, 128, 18);
    ctx.lineTo(117, 18);
    ctx.quadraticCurveTo(127, 154, 148, 255);
    ctx.closePath();
    ctx.fill();

    // Center rib + Islamic dome crown
    ctx.fillStyle = '#B5B0A6';
    ctx.beginPath();
    ctx.moveTo(91, 255);
    ctx.lineTo(99, 14);
    ctx.lineTo(111, 14);
    ctx.lineTo(119, 255);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#C7C3B9';
    ctx.fillRect(82, 84, 46, 15);
    ctx.fillStyle = '#99948C';
    ctx.beginPath();
    ctx.moveTo(93, 196);
    ctx.lineTo(105, 152);
    ctx.lineTo(117, 196);
    ctx.closePath();
    ctx.fill();
  });

  // 4. Atlas / Kabyle Mountains & Dense Realistic Pine/Olive Forest (1280x220)
  makeCanvas(scene, 'zone_mountains_forest', 1280, 220, (ctx) => {
    // Distant hazy blue-green Atlas mountain range
    const mtGrad = ctx.createLinearGradient(0, 18, 0, 155);
    mtGrad.addColorStop(0, '#546E85');
    mtGrad.addColorStop(1, '#344E41');
    ctx.fillStyle = mtGrad;
    ctx.beginPath();
    ctx.moveTo(0, 155);
    ctx.lineTo(0, 96);
    ctx.lineTo(140, 42);
    ctx.lineTo(295, 84);
    ctx.lineTo(470, 26);
    ctx.lineTo(660, 78);
    ctx.lineTo(840, 34);
    ctx.lineTo(1030, 88);
    ctx.lineTo(1180, 46);
    ctx.lineTo(1280, 82);
    ctx.lineTo(1280, 155);
    ctx.closePath();
    ctx.fill();

    // Midground dark cedar forest band
    ctx.fillStyle = '#1E3A24';
    ctx.fillRect(0, 134, 1280, 86);

    // Layered pine & olive conifers (layered tapered silhouettes, never flat dots!)
    for (let x = 8; x < 1280; x += 26) {
      const h = 46 + Math.abs(Math.sin(x * 0.13)) * 34;
      const yBase = 212;
      const yTop = yBase - h;
      ctx.fillStyle = (x % 52 === 0) ? '#264B2C' : '#1B3A21';
      ctx.beginPath();
      ctx.moveTo(x, yTop);
      ctx.lineTo(x + 17, yBase - 14);
      ctx.lineTo(x - 17, yBase - 14);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#315C34';
      ctx.beginPath();
      ctx.moveTo(x, yTop + 10);
      ctx.lineTo(x + 13, yBase - 8);
      ctx.lineTo(x - 13, yBase - 8);
      ctx.closePath();
      ctx.fill();
    }
  });

  // 5. Rural Algerian Countryside & Plains (1280x200)
  makeCanvas(scene, 'zone_rural_countryside', 1280, 200, (ctx) => {
    const hillGrad = ctx.createLinearGradient(0, 75, 0, 198);
    hillGrad.addColorStop(0, '#78844A');
    hillGrad.addColorStop(0.55, '#626F39');
    hillGrad.addColorStop(1, '#445127');
    ctx.fillStyle = hillGrad;
    ctx.beginPath();
    ctx.moveTo(0, 200);
    ctx.moveTo(0, 118);
    ctx.quadraticCurveTo(220, 78, 460, 114);
    ctx.quadraticCurveTo(720, 148, 960, 96);
    ctx.quadraticCurveTo(1140, 68, 1280, 108);
    ctx.lineTo(1280, 200);
    ctx.lineTo(0, 200);
    ctx.closePath();
    ctx.fill();

    // Small terracotta-roofed Algerian countryside farmhouses + cypress windbreaks
    for (const fx of [260, 820]) {
      ctx.fillStyle = '#D8D1C5';
      ctx.fillRect(fx, 134, 48, 28);
      ctx.fillStyle = '#9E4733';
      ctx.beginPath();
      ctx.moveTo(fx - 4, 134);
      ctx.lineTo(fx + 24, 122);
      ctx.lineTo(fx + 52, 134);
      ctx.closePath();
      ctx.fill();

      // Slender cypress trees beside the house
      ctx.fillStyle = '#2A4728';
      ctx.beginPath();
      ctx.ellipse(fx - 18, 132, 6, 26, 0, 0, Math.PI * 2);
      ctx.ellipse(fx + 66, 135, 5, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 6. Modern Highway Infrastructure & Acoustic Barriers (1280x220)
  makeCanvas(scene, 'zone_modern_highway', 1280, 220, (ctx) => {
    // Concrete highway overpass arch in distance
    ctx.fillStyle = '#535E6B';
    ctx.fillRect(0, 142, 1280, 16);
    for (let px = 80; px < 1280; px += 220) {
      ctx.fillStyle = '#404954';
      ctx.fillRect(px, 158, 26, 62);
    }

    // Sleek green highway gantry sign
    ctx.fillStyle = '#334155';
    ctx.fillRect(510, 48, 8, 168);
    ctx.fillRect(740, 48, 8, 168);
    ctx.fillRect(508, 44, 242, 8);
    ctx.fillStyle = '#065F46';
    ctx.fillRect(536, 52, 186, 46);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.strokeRect(538, 54, 182, 42);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ALGER CENTRE', 629, 80);

    // Modern acoustic glass & steel sound wall along road edge
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 166, 1280, 50);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    for (let x = 0; x < 1280; x += 64) {
      ctx.fillRect(x + 4, 170, 54, 34);
    }
  });

  // 7. Continuous Highway Streetlamp Poles (640x230)
  makeCanvas(scene, 'streetlamp_tile', 640, 230, (ctx) => {
    for (const px of [140, 460]) {
      ctx.fillStyle = '#64748B';
      ctx.fillRect(px, 24, 6, 206);
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(px + 2, 26);
      ctx.quadraticCurveTo(px + 18, 16, px + 46, 20);
      ctx.lineTo(px + 46, 25);
      ctx.quadraticCurveTo(px + 18, 22, px + 6, 32);
      ctx.closePath();
      ctx.fill();

      // LED luminaire housing
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(px + 34, 21, 20, 6);
    }
  });

  // 8. Roadside Guardrail + Concrete Jersey Barrier (640x48)
  makeCanvas(scene, 'roadside_barrier_hd', 640, 48, (ctx) => {
    ctx.fillStyle = '#949CA6';
    ctx.fillRect(0, 6, 640, 8);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, 10, 640, 4);

    // Concrete Jersey barrier slope
    ctx.fillStyle = '#7C8591';
    ctx.fillRect(0, 14, 640, 24);
    ctx.fillStyle = '#5F6773';
    ctx.fillRect(0, 38, 640, 10);

    // Joint lines & reflective hazard markers every 160px
    for (let x = 0; x < 640; x += 160) {
      ctx.fillStyle = 'rgba(30, 36, 44, 0.45)';
      ctx.fillRect(x, 12, 2, 36);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(x + 76, 18, 10, 4);
    }
  });
}

function generateHighwayTextures(scene: Phaser.Scene): void {
  // Zoomed-in 4-Lane Textured Asphalt Highway (640x312 -> y=408..720)
  // Lane centers inside texture: y = 58, 128, 198, 268 (70px spacing!)
  makeCanvas(scene, 'highway_4lane', 640, 312, (ctx) => {
    // Upper concrete curb shadow strip
    ctx.fillStyle = '#181C22';
    ctx.fillRect(0, 0, 640, 12);

    const roadGrad = ctx.createLinearGradient(0, 12, 0, 312);
    roadGrad.addColorStop(0, '#272C34');
    roadGrad.addColorStop(0.5, '#2E343E');
    roadGrad.addColorStop(1, '#232830');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, 12, 640, 300);

    // Subtle asphalt aggregate grain texture (deterministic, fast to render once)
    for (let i = 0; i < 1600; i++) {
      const ax = (i * 137) % 640;
      const ay = 14 + ((i * 293) % 294);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(ax, ay, 2, 1.5);
    }

    // Tire wear tracks down each of the 4 distinct lanes
    ctx.fillStyle = 'rgba(15, 19, 24, 0.34)';
    ctx.fillRect(0, 44, 640, 28);
    ctx.fillRect(0, 114, 640, 28);
    ctx.fillRect(0, 184, 640, 28);
    ctx.fillRect(0, 254, 640, 28);

    // Outer shoulder solid lines (amber top shoulder + crisp white bottom shoulder)
    ctx.fillStyle = 'rgba(245, 196, 81, 0.85)';
    ctx.fillRect(0, 16, 640, 4.5);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
    ctx.fillRect(0, 298, 640, 5);

    // Crisp dashed lane dividers + cat's eye studs between lanes 1-2, 2-3, 3-4
    const dividerYs = [93, 163, 233];
    for (const dy of dividerYs) {
      for (let x = 16; x < 640; x += 160) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
        ctx.fillRect(x, dy, 92, 5);
        // Reflective road stud beside the dash
        ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
        ctx.fillRect(x + 122, dy + 1, 6, 3);
      }
    }
  });
}

function generateHomeGarageAndFxTextures(scene: Phaser.Scene): void {
  // 1. Indoors Olive Garage + Night Skyline Doorway (matches Reference Home Showcase)
  makeCanvas(scene, 'home_garage_room', 1280, 720, (ctx) => {
    // Night sky visible outside doorway on the right (x = 965..1280)
    const nightSky = ctx.createLinearGradient(0, 0, 0, 520);
    nightSky.addColorStop(0, '#071535');
    nightSky.addColorStop(0.55, '#0F275C');
    nightSky.addColorStop(1, '#1A3B7A');
    ctx.fillStyle = nightSky;
    ctx.fillRect(960, 0, 320, 520);

    // Night stars
    for (let i = 0; i < 28; i++) {
      const sx = 985 + ((i * 83) % 280);
      const sy = 16 + ((i * 47) % 165);
      ctx.fillStyle = `rgba(226, 239, 255, ${0.4 + (i % 4) * 0.15})`;
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Distant night apartment blocks
    const bgBuildings = [
      { x: 970, w: 72, h: 255 },
      { x: 1052, w: 86, h: 295 },
      { x: 1148, w: 68, h: 240 },
      { x: 1222, w: 58, h: 278 },
    ];
    for (const b of bgBuildings) {
      const y = 445 - b.h;
      ctx.fillStyle = '#0C1E44';
      ctx.fillRect(b.x, y, b.w, b.h);
      for (let wy = y + 18; wy < 380; wy += 22) {
        for (let wx = b.x + 10; wx < b.x + b.w - 14; wx += 18) {
          if ((wx + wy) % 3 !== 0) {
            ctx.fillStyle = 'rgba(245, 158, 11, 0.58)';
            ctx.fillRect(wx, wy, 8, 11);
          }
        }
      }
    }

    // Foreground dark-blue city building across the street
    ctx.fillStyle = '#183467';
    ctx.fillRect(985, 258, 265, 222);
    ctx.fillStyle = '#10254B';
    ctx.fillRect(1235, 224, 45, 256);
    ctx.strokeStyle = '#09152E';
    ctx.lineWidth = 3;
    ctx.strokeRect(985, 258, 265, 222);

    // Warm lit apartment windows on foreground building
    for (let wy = 280; wy < 445; wy += 40) {
      for (let wx = 1005; wx < 1230; wx += 48) {
        const lit = (wx + wy) % 5 !== 0;
        ctx.fillStyle = lit ? '#FBBF24' : '#0B1835';
        ctx.fillRect(wx, wy, 24, 24);
        ctx.strokeStyle = '#0F2248';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx, wy, 24, 24);
      }
    }

    // Outside night sidewalk & asphalt street
    ctx.fillStyle = '#2A3342';
    ctx.fillRect(965, 476, 315, 28);
    ctx.fillStyle = '#1D2430';
    ctx.fillRect(965, 504, 315, 76);

    // Olive-green plaster interior garage wall (x = 0..975, y = 0..495)
    const wallGrad = ctx.createLinearGradient(0, 0, 975, 495);
    wallGrad.addColorStop(0, '#626646');
    wallGrad.addColorStop(0.5, '#6F7451');
    wallGrad.addColorStop(1, '#585D41');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, 975, 495);

    // Exposed weathered sandy brick patch near bottom-right corner of plaster wall
    ctx.fillStyle = '#C7BB9C';
    ctx.beginPath();
    ctx.moveTo(575, 495);
    ctx.lineTo(598, 442);
    ctx.lineTo(665, 428);
    ctx.lineTo(745, 340);
    ctx.lineTo(845, 324);
    ctx.lineTo(902, 238);
    ctx.lineTo(955, 222);
    ctx.lineTo(955, 495);
    ctx.closePath();
    ctx.fill();

    // Subtle brick courses inside the exposed plaster patch
    ctx.strokeStyle = 'rgba(110, 96, 72, 0.42)';
    ctx.lineWidth = 1.5;
    for (let by = 240; by < 495; by += 24) {
      ctx.beginPath();
      ctx.moveTo(580, by);
      ctx.lineTo(955, by);
      ctx.stroke();
      const offset = ((by / 24) % 2) * 24;
      for (let bx = 590 + offset; bx < 955; bx += 48) {
        if (bx > 720 || by > 425) {
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx, by + 24);
          ctx.stroke();
        }
      }
    }

    // Peeling plaster border & subtle dark wall cracks
    ctx.strokeStyle = '#2A2D20';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(575, 495);
    ctx.lineTo(598, 442);
    ctx.lineTo(665, 428);
    ctx.lineTo(745, 340);
    ctx.lineTo(845, 324);
    ctx.lineTo(902, 238);
    ctx.lineTo(955, 222);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(32, 36, 24, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(862, 168);
    ctx.lineTo(900, 202);
    ctx.lineTo(886, 238);
    ctx.stroke();

    // Brick doorway pilaster framing the open night doorway
    ctx.fillStyle = '#9D7B5A';
    ctx.fillRect(942, 0, 44, 495);
    ctx.strokeStyle = '#2B2219';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(942, 0, 44, 495);
    for (let by = 0; by < 495; by += 26) {
      ctx.fillStyle = (by / 26) % 2 === 0 ? '#A88665' : '#8F6F51';
      ctx.fillRect(944, by + 2, 40, 22);
    }

    // Garage concrete floor (y = 495..720) with smooth depth gradient & doorway apron
    const floorGrad = ctx.createLinearGradient(0, 495, 0, 720);
    floorGrad.addColorStop(0, '#4E555E');
    floorGrad.addColorStop(0.42, '#3B4148');
    floorGrad.addColorStop(1, '#262B31');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 495, 1280, 225);

    // Baseboard shadow & subtle floor light pool
    ctx.fillStyle = 'rgba(12, 16, 20, 0.55)';
    ctx.fillRect(0, 492, 986, 8);
    const floorGlow = ctx.createRadialGradient(540, 560, 40, 540, 560, 460);
    floorGlow.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    floorGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = floorGlow;
    ctx.fillRect(60, 495, 960, 220);
  });

  // 2. Smooth Tire Burnout Smoke Puff (72x72 radial cloud)
  makeCanvas(scene, 'tire_smoke_puff', 72, 72, (ctx) => {
    const g = ctx.createRadialGradient(36, 36, 4, 36, 36, 34);
    g.addColorStop(0, 'rgba(241, 245, 249, 0.85)');
    g.addColorStop(0.45, 'rgba(203, 213, 225, 0.45)');
    g.addColorStop(0.8, 'rgba(148, 163, 184, 0.14)');
    g.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(36, 36, 34, 0, Math.PI * 2);
    ctx.fill();
  });

  // 3. Detailed Non-Rotating Brake Caliper & Rotor Hub Accent (36x36)
  makeCanvas(scene, 'wheel_caliper', 36, 36, (ctx) => {
    // Subtle metallic brake disc rotor sheen ring
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(18, 18, 13, 0, Math.PI * 2);
    ctx.stroke();

    // Brake caliper body mounted upper-rear of hub (does NOT rotate with tire)
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(4, 6, 10, 14, 3);
    ctx.fill();
    ctx.stroke();

    // Red performance pad piston accent
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(6, 9, 4, 8);

    // Center axle nut
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(18, 18, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // 4. Asphalt Rubber Skid Mark Streak (48x10)
  makeCanvas(scene, 'burnout_skid', 48, 10, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 48, 0);
    g.addColorStop(0, 'rgba(10, 12, 16, 0.72)');
    g.addColorStop(0.7, 'rgba(15, 18, 22, 0.45)');
    g.addColorStop(1, 'rgba(15, 18, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 2, 48, 6);
  });
}
