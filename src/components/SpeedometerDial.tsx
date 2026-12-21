import React, { memo, useEffect, useRef } from 'react';

interface SpeedometerDialProps {
  speedKmh: number;
  maxDialKmh: number;
}

const DIAL_SIZE = 160;
const CENTER = 80;
const START_ANGLE = -125;
const SWEEP = 250;

function polar(degFromTop: number, r: number) {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: CENTER + Math.cos(rad) * r,
    y: CENTER + Math.sin(rad) * r,
  };
}

/**
 * Draws the static speedometer face once onto an offscreen-backed canvas (DPR capped at 2).
 * Only the lightweight needle rotates on speed updates.
 */
const StaticDialCanvas = memo(({ maxDialKmh }: { maxDialKmh: number }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = DIAL_SIZE * dpr;
    canvas.height = DIAL_SIZE * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, DIAL_SIZE, DIAL_SIZE);

    // Subtle drop disc
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.arc(CENTER, CENTER + 3, 78, 0, Math.PI * 2);
    ctx.fill();

    // Metallic bezel
    const bezelGrad = ctx.createLinearGradient(0, 0, DIAL_SIZE, DIAL_SIZE);
    bezelGrad.addColorStop(0, '#E2E8F0');
    bezelGrad.addColorStop(0.5, '#64748B');
    bezelGrad.addColorStop(1, '#CBD5E1');
    ctx.fillStyle = bezelGrad;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, 76, 0, Math.PI * 2);
    ctx.fill();

    // Dark radial face
    const faceGrad = ctx.createRadialGradient(CENTER, CENTER - 8, 6, CENTER, CENTER, 72);
    faceGrad.addColorStop(0, '#1D2532');
    faceGrad.addColorStop(1, '#090D14');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Redline arc
    const redStartRad = ((START_ANGLE + SWEEP * 0.72 - 90) * Math.PI) / 180;
    const redEndRad = ((START_ANGLE + SWEEP - 90) * Math.PI) / 180;
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, 62, redStartRad, redEndRad);
    ctx.stroke();

    const majorStep = maxDialKmh <= 100 ? 10 : maxDialKmh <= 160 ? 20 : 40;
    const minorStep = majorStep / 2;

    // Minor ticks
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.4;
    for (let val = 0; val <= maxDialKmh; val += minorStep) {
      if (val % majorStep === 0) continue;
      const deg = START_ANGLE + (val / maxDialKmh) * SWEEP;
      const p1 = polar(deg, 65);
      const p2 = polar(deg, 59);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Major ticks & labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "700 10.5px 'JetBrains Mono', monospace";
    for (let val = 0; val <= maxDialKmh; val += majorStep) {
      const deg = START_ANGLE + (val / maxDialKmh) * SWEEP;
      const isRed = val >= maxDialKmh * 0.72;
      const p1 = polar(deg, 66);
      const p2 = polar(deg, 56);
      const lbl = polar(deg, 45);
      ctx.strokeStyle = isRed ? '#F87171' : '#F8FAFC';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.fillStyle = isRed ? '#FCA5A5' : '#E2E8F0';
      ctx.fillText(String(val), lbl.x, lbl.y + 0.5);
    }

    // Static unit label
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 8.5px system-ui, sans-serif';
    ctx.fillText('KM/H', CENTER, 130);
  }, [maxDialKmh]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      aria-hidden="true"
    />
  );
});

export const SpeedometerDial: React.FC<SpeedometerDialProps> = ({
  speedKmh,
  maxDialKmh,
}) => {
  const clamped = Math.max(0, Math.min(maxDialKmh, speedKmh));
  const needleAngle = START_ANGLE + (clamped / maxDialKmh) * SWEEP;
  const isRed = speedKmh >= maxDialKmh * 0.72;

  return (
    <div
      className="relative w-[112px] h-[112px] sm:w-[144px] sm:h-[144px] select-none pointer-events-none"
      aria-label={`Speed ${speedKmh} km/h`}
    >
      <StaticDialCanvas maxDialKmh={maxDialKmh} />

      {/* Digital readout */}
      <div
        data-testid="hud-speed"
        className={`absolute inset-x-0 bottom-[26%] text-center font-mono-num font-extrabold leading-none text-[14px] sm:text-[18px] ${
          isRed ? 'text-red-400' : 'text-sky-400'
        }`}
      >
        {speedKmh}
      </div>

      {/* Needle layer — only element that rotates on speed change */}
      <div
        className="absolute inset-0 will-change-transform"
        style={{ transform: `rotate(${needleAngle}deg)` }}
      >
        <svg viewBox="0 0 160 160" className="w-full h-full">
          <polygon points="77.5,86 82.5,86 81,24 79,24" fill="#EF4444" />
          <circle cx="80" cy="80" r="7" fill="#E2E8F0" stroke="#1E293B" strokeWidth="2" />
          <circle cx="80" cy="80" r="2.5" fill="#EF4444" />
        </svg>
      </div>
    </div>
  );
};
