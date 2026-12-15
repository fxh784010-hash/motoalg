import React, { memo } from 'react';

interface SpeedometerDialProps {
  speedKmh: number;
  maxDialKmh: number;
}

const polar = (degFromTop: number, r: number) => {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: 80 + Math.cos(rad) * r,
    y: 80 + Math.sin(rad) * r,
  };
};

const StaticDialFace = memo(({ maxDialKmh }: { maxDialKmh: number }) => {
  const startAngle = -125;
  const sweep = 250;
  const step = 20;
  const majorTicks: number[] = [];
  for (let v = 0; v <= maxDialKmh; v += step) {
    majorTicks.push(v);
  }

  const redStartDeg = startAngle + sweep * 0.72;
  const redEndDeg = startAngle + sweep;
  const redStart = polar(redStartDeg, 62);
  const redEnd = polar(redEndDeg, 62);

  return (
    <>
      <defs>
        <radialGradient id="dialFace" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#1D2532" />
          <stop offset="100%" stopColor="#090D14" />
        </radialGradient>
        <linearGradient id="bezelMetal" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="50%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
      </defs>

      <circle cx="80" cy="83" r="78" fill="rgba(0, 0, 0, 0.38)" />
      <circle cx="80" cy="80" r="76" fill="url(#bezelMetal)" />
      <circle cx="80" cy="80" r="70" fill="url(#dialFace)" stroke="#334155" strokeWidth="1.5" />

      <path
        d={`M ${redStart.x.toFixed(1)} ${redStart.y.toFixed(1)} A 62 62 0 0 1 ${redEnd.x.toFixed(1)} ${redEnd.y.toFixed(1)}`}
        fill="none"
        stroke="#EF4444"
        strokeWidth="5"
        strokeLinecap="round"
      />

      {Array.from({ length: Math.floor(maxDialKmh / 10) + 1 }).map((_, idx) => {
        const val = idx * 10;
        if (val % step === 0) return null;
        const deg = startAngle + (val / maxDialKmh) * sweep;
        const p1 = polar(deg, 65);
        const p2 = polar(deg, 59);
        return (
          <line
            key={val}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke="#94A3B8"
            strokeWidth="1.4"
          />
        );
      })}

      {majorTicks.map((val) => {
        const deg = startAngle + (val / maxDialKmh) * sweep;
        const p1 = polar(deg, 66);
        const p2 = polar(deg, 56);
        const lbl = polar(deg, 45);
        const isRed = val >= maxDialKmh * 0.72;
        return (
          <g key={val}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={isRed ? '#F87171' : '#F8FAFC'}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <text
              x={lbl.x}
              y={lbl.y + 3.5}
              textAnchor="middle"
              fill={isRed ? '#FCA5A5' : '#E2E8F0'}
              fontSize="10.5"
              fontWeight="700"
              fontFamily="'JetBrains Mono', monospace"
            >
              {val}
            </text>
          </g>
        );
      })}
    </>
  );
});

export const SpeedometerDial: React.FC<SpeedometerDialProps> = ({
  speedKmh,
  maxDialKmh,
}) => {
  const clamped = Math.max(0, Math.min(maxDialKmh, speedKmh));
  const needleAngle = -125 + (clamped / maxDialKmh) * 250;

  return (
    <div
      className="relative w-[112px] h-[112px] sm:w-[144px] sm:h-[144px] select-none pointer-events-none"
      aria-label={`Speed ${speedKmh} km/h`}
    >
      <svg viewBox="0 0 160 160" className="w-full h-full">
        <StaticDialFace maxDialKmh={maxDialKmh} />

        <g transform={`rotate(${needleAngle} 80 80)`}>
          <polygon points="77.5,86 82.5,86 81,24 79,24" fill="#EF4444" />
          <circle cx="80" cy="80" r="7" fill="#E2E8F0" stroke="#1E293B" strokeWidth="2" />
          <circle cx="80" cy="80" r="2.5" fill="#EF4444" />
        </g>

        <text
          x="80"
          y="118"
          textAnchor="middle"
          data-testid="hud-speed"
          fill={speedKmh >= maxDialKmh * 0.72 ? '#F87171' : '#38BDF8'}
          fontSize="20"
          fontWeight="800"
          fontFamily="'JetBrains Mono', monospace"
        >
          {speedKmh}
        </text>
        <text
          x="80"
          y="132"
          textAnchor="middle"
          fill="#94A3B8"
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="1"
        >
          KM/H
        </text>
      </svg>
    </div>
  );
};
