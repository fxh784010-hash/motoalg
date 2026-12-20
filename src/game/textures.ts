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
  generateMotionAndPolishTextures(scene);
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

  // 8. Low Far-Edge Steel Guardrail (640x32) sitting along the horizon edge of the road
  makeCanvas(scene, 'roadside_barrier_hd', 640, 32, (ctx) => {
    // Support posts every 80px
    ctx.fillStyle = '#475569';
    for (let x = 20; x < 640; x += 80) {
      ctx.fillRect(x, 12, 8, 20);
      ctx.fillStyle = '#1E242E';
      ctx.fillRect(x, 12, 1, 20);
      ctx.fillRect(x + 7, 12, 1, 20);
      ctx.fillStyle = '#475569';
    }

    // Corrugated W-beam horizontal rail
    ctx.fillStyle = '#1E242E';
    ctx.fillRect(0, 6, 640, 14);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, 8, 640, 4);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(0, 12, 640, 4);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(0, 16, 640, 3);

    // Subtle amber reflectors every 160px
    for (let x = 76; x < 640; x += 160) {
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(x, 10, 8, 4);
    }
  });
}

function generateHighwayTextures(scene: Phaser.Scene): void {
  // Single Wide 5-Lane Road (640x316 -> world y = 260..576, ~55% of 576 logical height)
  //  - y =   0..52 : 1 extra empty far strip next to the guardrail (reserved for future use)
  //  - y =  52..57 : solid white separator line
  //  - y =  57..306: 4 race lanes (~62px each) with ONLY 3 sparse dashed dividers (y = 119, 181, 243)
  //  - y = 304..309: bottom solid white shoulder line
  makeCanvas(scene, 'highway_4lane', 640, 316, (ctx) => {
    // Upper edge shadow right beneath the low guardrail
    ctx.fillStyle = '#181C22';
    ctx.fillRect(0, 0, 640, 6);

    const roadGrad = ctx.createLinearGradient(0, 6, 0, 316);
    roadGrad.addColorStop(0, '#262C35');
    roadGrad.addColorStop(0.18, '#2C323C');
    roadGrad.addColorStop(0.65, '#2E3540');
    roadGrad.addColorStop(1, '#232931');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, 6, 640, 310);

    // Light deterministic asphalt aggregate grain (clean, zero extra horizontal streaks)
    for (let i = 0; i < 650; i++) {
      const ax = (i * 137) % 640;
      const ay = 8 + ((i * 293) % 302);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(ax, ay, 2, 1.5);
    }

    // Slight darken band inside the empty far strip so it reads clearly as a reserved outer strip
    ctx.fillStyle = 'rgba(15, 20, 28, 0.20)';
    ctx.fillRect(0, 6, 640, 46);

    // Continuous solid white line separating the empty far strip from the 4 race lanes
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.fillRect(0, 52, 640, 5);

    // 3 sparse dashed white dividers strictly between the 4 race lanes (never dozens of lines)
    const dividerYs = [119, 181, 243];
    for (const dy of dividerYs) {
      for (let x = 24; x < 640; x += 213) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
        ctx.fillRect(x, dy, 96, 5);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
        ctx.fillRect(x, dy + 5, 96, 1.5);
      }
    }

    // Bottom solid white shoulder line
    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.fillRect(0, 304, 640, 5);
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

  // 5. Blue-only Police Roof Beacon Glow & Road Reflection Pool
  makeCanvas(scene, 'police_beacon_glow', 190, 190, (ctx) => {
    const g = ctx.createRadialGradient(95, 95, 4, 95, 95, 92);
    g.addColorStop(0, 'rgba(219, 234, 254, 0.98)');
    g.addColorStop(0.18, 'rgba(59, 130, 246, 0.85)');
    g.addColorStop(0.5, 'rgba(37, 99, 235, 0.28)');
    g.addColorStop(1, 'rgba(29, 78, 216, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(95, 95, 92, 0, Math.PI * 2);
    ctx.fill();
  });

  makeCanvas(scene, 'police_road_glow', 440, 120, (ctx) => {
    const g = ctx.createRadialGradient(220, 60, 12, 220, 60, 210);
    g.addColorStop(0, 'rgba(59, 130, 246, 0.56)');
    g.addColorStop(0.45, 'rgba(37, 99, 235, 0.24)');
    g.addColorStop(1, 'rgba(29, 78, 216, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(220, 60, 210, 56, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // 6. Metallic Crash Spark Streak (28x8)
  makeCanvas(scene, 'crash_spark', 28, 8, (ctx) => {
    const g = ctx.createLinearGradient(0, 4, 28, 4);
    g.addColorStop(0, 'rgba(251, 146, 60, 0)');
    g.addColorStop(0.5, 'rgba(251, 191, 36, 0.92)');
    g.addColorStop(1, 'rgba(255, 255, 240, 1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(0, 2, 28, 4, 2);
    ctx.fill();
  });
}

function generateMotionAndPolishTextures(scene: Phaser.Scene): void {
  // 1. Pre-rendered wheel motion-blur discs (>120 km/h) to prevent wagon-wheel strobing
  const drawBlurWheel = (
    key: string,
    rimColor: string,
    hubColor: string,
    streakColor: string
  ) => {
    makeCanvas(scene, key, 108, 108, (ctx) => {
      const cx = 54;
      const cy = 54;
      // Outer rubber tire
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.fillStyle = '#14171D';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#090B0E';
      ctx.stroke();

      // Subtle sidewall sheen
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Metallic rim ring
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fillStyle = '#1E242E';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = rimColor;
      ctx.stroke();

      // Radial motion-blur spoke wash (soft concentric rings + smeared arcs)
      const blurGrad = ctx.createRadialGradient(cx, cy, 9, cx, cy, 33);
      blurGrad.addColorStop(0, hubColor);
      blurGrad.addColorStop(0.32, streakColor);
      blurGrad.addColorStop(0.75, 'rgba(148, 163, 184, 0.24)');
      blurGrad.addColorStop(1, 'rgba(15, 23, 42, 0.15)');
      ctx.beginPath();
      ctx.arc(cx, cy, 32, 0, Math.PI * 2);
      ctx.fillStyle = blurGrad;
      ctx.fill();

      // Soft smeared radial arcs to convey ultra-fast spinning spokes
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 22, a, a + 0.58);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(241, 245, 249, 0.34)' : streakColor;
        ctx.lineWidth = 7;
        ctx.stroke();
      }

      // Brake rotor sheen ring + center axle hub
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#64748B';
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  };

  drawBlurWheel('wheel_driver_blur', '#DC2626', '#991B1B', 'rgba(220, 38, 38, 0.32)');
  drawBlurWheel('wheel_tmax_blur', '#D4AF37', '#78350F', 'rgba(212, 175, 55, 0.30)');

  // 2. Soft dark contact shadow ellipses (wheel & body contact grounding)
  makeCanvas(scene, 'contact_shadow_soft', 160, 48, (ctx) => {
    const g = ctx.createRadialGradient(80, 24, 6, 80, 24, 78);
    g.addColorStop(0, 'rgba(3, 5, 10, 0.85)');
    g.addColorStop(0.5, 'rgba(3, 5, 10, 0.48)');
    g.addColorStop(0.85, 'rgba(3, 5, 10, 0.12)');
    g.addColorStop(1, 'rgba(3, 5, 10, 0)');
    ctx.save();
    ctx.translate(80, 24);
    ctx.scale(1, 0.30);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 3. Faint night taillight road reflection streak
  makeCanvas(scene, 'taillight_reflection', 190, 48, (ctx) => {
    const g = ctx.createRadialGradient(135, 24, 4, 100, 24, 92);
    g.addColorStop(0, 'rgba(239, 68, 68, 0.42)');
    g.addColorStop(0.45, 'rgba(220, 38, 38, 0.16)');
    g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 190, 48);
  });

  // 4. Separate Algiers bridge / viaduct parallax layer between city and highway
  makeCanvas(scene, 'zone_algiers_bridge', 1280, 110, (ctx) => {
    ctx.fillStyle = 'rgba(71, 85, 105, 0.86)';
    ctx.fillRect(0, 34, 1280, 14);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.fillRect(0, 32, 1280, 3);
    // Suspension cable pylons & gentle catenary arches
    for (let px = 120; px < 1280; px += 320) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(px - 10, 48, 20, 62);
      ctx.fillStyle = '#64748B';
      ctx.fillRect(px - 4, 0, 8, 36);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px, 6);
      ctx.lineTo(px - 110, 34);
      ctx.moveTo(px, 6);
      ctx.lineTo(px + 110, 34);
      ctx.moveTo(px, 14);
      ctx.lineTo(px - 70, 34);
      ctx.moveTo(px, 14);
      ctx.lineTo(px + 70, 34);
      ctx.stroke();
    }
    // Bridge deck safety posts
    ctx.fillStyle = '#334155';
    for (let x = 0; x < 1280; x += 28) {
      ctx.fillRect(x, 26, 3, 8);
    }
  });

  // 5. Fast foreground blurred kerb & road edge strip (bottom of highway)
  makeCanvas(scene, 'foreground_kerb_strip', 640, 26, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 26);
    grad.addColorStop(0, 'rgba(20, 24, 30, 0)');
    grad.addColorStop(0.28, 'rgba(28, 33, 42, 0.72)');
    grad.addColorStop(1, 'rgba(12, 15, 20, 0.96)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 26);

    // Motion-streaked painted kerb blocks (white & dark crimson subtle alternating)
    for (let x = 0; x < 640; x += 160) {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.28)';
      ctx.fillRect(x, 12, 74, 8);
      ctx.fillStyle = 'rgba(185, 28, 28, 0.22)';
      ctx.fillRect(x + 80, 12, 74, 8);
    }
    // High-speed asphalt grain streaks
    for (let i = 0; i < 90; i++) {
      const ax = (i * 73) % 640;
      const ay = 6 + ((i * 19) % 18);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(ax, ay, 34, 2);
    }
  });

  // 6. Subtle global edge vignette pre-rendered once (zero per-frame gradient)
  makeCanvas(scene, 'screen_vignette', 640, 360, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.26, w * 0.5, h * 0.5, w * 0.64);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(0.7, 'rgba(2, 6, 14, 0.08)');
    g.addColorStop(1, 'rgba(2, 6, 14, 0.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}
