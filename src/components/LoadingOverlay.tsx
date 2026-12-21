import React from 'react';

interface LoadingOverlayProps {
  progress: number;
}

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({ progress }) => {
  const pct = Math.round(Math.max(0.08, Math.min(1, progress)) * 100);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#09131E] px-6">
      <div className="flex flex-col items-center max-w-md w-full text-center">
        <svg viewBox="0 0 420 96" className="w-full max-w-[380px] h-auto mb-3" aria-label="FX MOTO ALGERIA">
          <path d="M18 18 L402 18 L386 78 L2 78 Z" fill="#0F1F2E" stroke="#007A3D" strokeWidth="3" />
          <path d="M18 18 L72 18 L56 78 L2 78 Z" fill="#007A3D" />
          <path d="M372 18 L402 18 L386 78 L356 78 Z" fill="#D21034" />
          <text
            x="216"
            y="58"
            textAnchor="middle"
            fill="#F8FAFC"
            fontFamily="'Barlow Condensed', sans-serif"
            fontWeight="800"
            fontStyle="italic"
            fontSize="40"
            letterSpacing="2"
          >
            FX MOTO ALGERIA
          </text>
        </svg>

        <p className="text-xs tracking-[0.22em] uppercase text-slate-400 mb-6">
          Developer · FX HAMZA
        </p>

        <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
          <div
            className="h-full bg-emerald-500 transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between w-full text-xs text-slate-400 font-mono-num">
          <span>Loading 6 bikes &amp; showroom</span>
          <span>{pct}%</span>
        </div>
      </div>
    </div>
  );
};
