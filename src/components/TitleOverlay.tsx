import React from 'react';
import { Globe, Maximize2, SlidersHorizontal, Volume2, VolumeX, Wrench } from 'lucide-react';

interface TitleOverlayProps {
  dinars: number;
  bestTimeSec: number | null;
  muted: boolean;
  onPlay: () => void;
  onOpenGarage: () => void;
  onOpenMultiplayer: () => void;
  onOpenAudio: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  dinars,
  bestTimeSec,
  muted,
  onPlay,
  onOpenGarage,
  onOpenMultiplayer,
  onOpenAudio,
  onToggleMute,
  onToggleFullscreen,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6 md:p-8">
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto max-w-xl">
          <svg
            viewBox="0 0 470 112"
            className="w-[290px] sm:w-[400px] md:w-[460px] h-auto drop-shadow-[0_6px_18px_rgba(4,12,24,0.45)]"
            aria-label="FX MOTO ALGERIA"
          >
            <path d="M18 12 L456 12 L438 92 L0 92 Z" fill="#0B1521" stroke="#F8FAFC" strokeWidth="2.5" />
            <path d="M18 12 L92 12 L74 92 L0 92 Z" fill="#007A3D" />
            <path d="M412 12 L456 12 L438 92 L394 92 Z" fill="#D21034" />
            <circle cx="44" cy="52" r="16" fill="#FFFFFF" opacity="0.92" />
            <circle cx="49" cy="52" r="13" fill="#007A3D" />
            <polygon points="52,46 54,51 59,51 55,54 56,59 52,56 48,59 49,54 45,51 50,51" fill="#D21034" />
            <text
              x="246"
              y="60"
              textAnchor="middle"
              fill="#F8FAFC"
              fontFamily="'Barlow Condensed', sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="44"
              letterSpacing="2"
            >
              FX MOTO ALGERIA
            </text>
            <text
              x="246"
              y="81"
              textAnchor="middle"
              fill="#94A3B8"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="700"
              fontSize="11"
              letterSpacing="3.5"
            >
              ALGIERS HIGHWAY RACING · BY FX HAMZA
            </text>
          </svg>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onPlay}
              className="px-8 py-3 rounded-lg bg-[#007A3D] hover:bg-[#008F48] active:scale-[0.98] text-white font-display font-extrabold italic text-2xl tracking-wider shadow-[0_6px_20px_rgba(0,0,0,0.45)] border-2 border-white/80 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              PLAY
            </button>

            <button
              type="button"
              onClick={onOpenGarage}
              className="px-5 py-3 rounded-lg bg-[#0B1521]/90 hover:bg-[#132336] active:scale-[0.98] text-slate-100 font-display font-bold text-xl tracking-wide border border-slate-500/70 shadow-lg flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-5 h-5 text-amber-400" />
              <span>GARAGE</span>
            </button>

            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="px-5 py-3 rounded-lg bg-[#0B1521]/90 hover:bg-[#132336] active:scale-[0.98] text-slate-100 font-display font-bold text-xl tracking-wide border border-sky-500/60 shadow-lg flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-5 h-5 text-sky-400" />
              <span>ONLINE</span>
            </button>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2.5">
          <div className="hidden sm:flex items-center gap-4 px-3.5 py-2 rounded-lg bg-[#0B1521]/85 border border-slate-600/60 text-sm">
            <div className="flex items-center gap-1.5 font-mono-num font-bold text-amber-400">
              <span>{dinars.toLocaleString()} DA</span>
            </div>
            {bestTimeSec !== null && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-slate-200 font-mono-num text-xs">
                  BEST {bestTimeSec.toFixed(1)}s
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenAudio}
            aria-label="Audio settings"
            className="w-11 h-11 rounded-lg bg-[#0B1521]/85 hover:bg-[#132336] border border-slate-600/70 flex items-center justify-center text-white transition cursor-pointer"
          >
            <SlidersHorizontal className="w-5 h-5 text-emerald-400" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-11 h-11 rounded-lg bg-[#0B1521]/85 hover:bg-[#132336] border border-slate-600/70 flex items-center justify-center text-white transition cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label="Toggle fullscreen"
            className="w-11 h-11 rounded-lg bg-[#0B1521]/85 hover:bg-[#132336] border border-slate-600/70 flex items-center justify-center text-white transition cursor-pointer"
          >
            <Maximize2 className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
