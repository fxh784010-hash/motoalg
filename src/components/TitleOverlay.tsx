import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  Globe,
  Lightbulb,
  Maximize2,
  Power,
  Radio,
  SlidersHorizontal,
  Store,
  Trophy,
  Wrench,
} from 'lucide-react';
import { formatPrisonShort } from '../game/policeChase';
import { radioEngine } from '../game/radio';
import { getBikeSpec } from '../game/storage';
import type { BikeModelId } from '../game/types';
import type { ConnectionStatus } from '../multiplayer/client';
import { RadioPanel } from './RadioPanel';
import { ServerStatusDot } from './ServerStatusDot';

interface TitleOverlayProps {
  dinars: number;
  wins: number;
  bestTimeSec: number | null;
  selectedBike: BikeModelId;
  unlockedCount: number;
  totalBikes: number;
  isSelectedBikeUnlocked: boolean;
  muted: boolean;
  headlightOn: boolean;
  mpConnStatus: ConnectionStatus;
  prisonRemainingSec?: number;
  onPlay: () => void;
  onBrowseShowcaseBike: (dir: -1 | 1) => void;
  onOpenShowroom: () => void;
  onOpenGarage: () => void;
  onOpenMultiplayer: () => void;
  onOpenAudio: () => void;
  onToggleMute: () => void;
  onToggleHeadlight: () => void;
  onToggleFullscreen: () => void;
  onToggleDebug?: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  dinars,
  wins,
  bestTimeSec,
  selectedBike,
  unlockedCount,
  totalBikes,
  isSelectedBikeUnlocked,
  muted,
  headlightOn,
  mpConnStatus,
  prisonRemainingSec = 0,
  onPlay,
  onBrowseShowcaseBike,
  onOpenShowroom,
  onOpenGarage,
  onOpenMultiplayer,
  onOpenAudio,
  onToggleMute,
  onToggleHeadlight,
  onToggleFullscreen,
  onToggleDebug,
}) => {
  const [radioOpen, setRadioOpen] = useState(false);
  const [radioPlaying, setRadioPlaying] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const logoTapRef = useRef<{ count: number; lastMs: number }>({ count: 0, lastMs: 0 });

  useEffect(() => {
    return radioEngine.subscribe((s) => setRadioPlaying(s.isPlaying));
  }, []);

  const handleLogoTap = () => {
    const now = performance.now();
    if (now - logoTapRef.current.lastMs > 2500) {
      logoTapRef.current.count = 0;
    }
    logoTapRef.current.lastMs = now;
    logoTapRef.current.count += 1;
    if (logoTapRef.current.count >= 5) {
      logoTapRef.current.count = 0;
      onToggleDebug?.();
    }
  };

  const bikeSpec = getBikeSpec(selectedBike);
  const isInPrison = prisonRemainingSec > 0;
  const prisonLabel = isInPrison ? `🔒 السجن ${formatPrisonShort(prisonRemainingSec)}` : '';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-3 lg:p-7">
      {/* Top Bar: FX MOTO ALGERIA Emblem + Top-Right Status Dot & Utilities */}
      <div className="flex items-start justify-between gap-2 lg:gap-3">
        <div className="pointer-events-auto">
          <button
            type="button"
            onClick={handleLogoTap}
            data-testid="fx-logo-button"
            aria-label="FX MOTO ALGERIA"
            className="block p-0 m-0 bg-transparent border-0 cursor-pointer focus:outline-none"
          >
            <svg
              viewBox="0 0 470 112"
              className="w-[195px] md:w-[235px] lg:w-[400px] h-auto drop-shadow-[0_6px_18px_rgba(4,12,24,0.65)]"
              aria-hidden="true"
            >
              <path d="M18 12 L456 12 L438 92 L0 92 Z" fill="#0B1521" stroke="#F8FAFC" strokeWidth="2.8" />
            <path d="M18 12 L92 12 L74 92 L0 92 Z" fill="#007A3D" />
            <path d="M412 12 L456 12 L438 92 L394 92 Z" fill="#D21034" />
            <circle cx="44" cy="52" r="16" fill="#FFFFFF" opacity="0.92" />
            <circle cx="49" cy="52" r="13" fill="#007A3D" />
            <polygon points="52,46 54,51 59,51 55,54 56,59 52,56 48,59 49,54 45,51 50,51" fill="#D21034" />
            <text
              x="246"
              y="58"
              textAnchor="middle"
              fill="#F8FAFC"
              fontFamily="'Barlow Condensed', sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="43"
              letterSpacing="2"
            >
              FX MOTO ALGERIA
            </text>
            <text
              x="246"
              y="80"
              textAnchor="middle"
              fill="#CBD5E1"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="700"
              fontSize="11"
              letterSpacing="3.4"
            >
              ALGIERS HIGHWAY · BY FX HAMZA
            </text>
          </svg>
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0A1019]/88 border border-amber-500/45 text-xs font-mono-num font-bold text-amber-300 shadow-lg">
            <span>{dinars.toLocaleString()} DA</span>
          </div>

          <ServerStatusDot status={mpConnStatus} onClick={onOpenMultiplayer} />

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label="Toggle fullscreen"
            className="w-9 h-9 rounded-full bg-[#0A1019]/88 hover:bg-[#162233] border border-slate-600/80 flex items-center justify-center text-white transition cursor-pointer shadow-lg"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Middle Row: Left Vertical Stack of 4 Circular Utility Icons + Optional Popovers */}
      <div className="flex items-center justify-between gap-2 lg:gap-3 my-auto">
        <div className="flex items-start gap-2.5 lg:gap-3">
          <div className="pointer-events-auto flex flex-col gap-1.5 lg:gap-2.5">
            <button
              type="button"
              onClick={onToggleHeadlight}
              aria-label="Toggle showcase headlight"
              aria-pressed={headlightOn}
              title="Toggle Headlight"
              className={`w-8 h-8 md:w-9 md:h-9 lg:w-11 lg:h-11 rounded-full border flex items-center justify-center transition cursor-pointer shadow-lg ${
                headlightOn
                  ? 'bg-[#171E2B]/92 border-amber-400/85 text-amber-300'
                  : 'bg-[#0C1016]/90 border-slate-600/80 text-slate-300 hover:border-slate-400'
              }`}
            >
              <Lightbulb className="w-4 h-4 lg:w-5 lg:h-5" />
            </button>

            <button
              type="button"
              onClick={onOpenAudio}
              aria-label="Audio settings"
              title="Audio Settings"
              className="w-8 h-8 md:w-9 md:h-9 lg:w-11 lg:h-11 rounded-full bg-[#0C1016]/90 hover:bg-[#16202E] border border-slate-600/80 flex items-center justify-center text-emerald-400 transition cursor-pointer shadow-lg"
            >
              <SlidersHorizontal className="w-4 h-4 lg:w-5 lg:h-5" />
            </button>

            <button
              type="button"
              onClick={() => setRadioOpen((prev) => !prev)}
              aria-label="Toggle radio panel"
              aria-expanded={radioOpen}
              title="Music Radio"
              className={`w-8 h-8 md:w-9 md:h-9 lg:w-11 lg:h-11 rounded-full border flex items-center justify-center transition cursor-pointer shadow-lg ${
                radioOpen || radioPlaying
                  ? 'bg-emerald-950/92 border-emerald-400 text-emerald-300'
                  : 'bg-[#0C1016]/90 hover:bg-[#16202E] border-slate-600/80 text-slate-200'
              }`}
            >
              <Radio className="w-4 h-4 lg:w-5 lg:h-5" />
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className={`w-8 h-8 md:w-9 md:h-9 lg:w-11 lg:h-11 rounded-full border flex items-center justify-center transition cursor-pointer shadow-lg ${
                muted
                  ? 'bg-rose-950/92 border-rose-500 text-rose-400'
                  : 'bg-[#0C1016]/90 hover:bg-[#16202E] border-emerald-500/70 text-emerald-400'
              }`}
            >
              <Power className="w-4 h-4 lg:w-5 lg:h-5" />
            </button>
          </div>

          {radioOpen && (
            <div className="pointer-events-auto">
              <RadioPanel onClose={() => setRadioOpen(false)} />
            </div>
          )}
        </div>

        {/* Career Stats Popover (when Stats icon is toggled) */}
        {statsOpen && (
          <div className="pointer-events-auto bg-[#0B121D]/94 border border-slate-600/85 rounded-xl p-3.5 w-60 sm:w-64 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
              <div className="flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-wider">
                <Trophy className="w-4 h-4" />
                <span>Career Stats</span>
              </div>
              <button
                type="button"
                onClick={() => setStatsOpen(false)}
                className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Balance</span>
                <span className="font-mono-num font-bold text-amber-300">
                  {dinars.toLocaleString()} DA
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Race Wins</span>
                <span className="font-mono-num font-bold text-emerald-300">{wins}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Best Time</span>
                <span className="font-mono-num font-bold text-white">
                  {bestTimeSec !== null ? `${bestTimeSec.toFixed(1)}s` : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Garage Fleet</span>
                <span className="font-mono-num font-bold text-sky-300">
                  {unlockedCount} / {totalBikes} Bikes
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Dock: Bike Switcher + 4 Illustrated Silhouette Action Buttons (matches Reference Home) */}
      <div className="flex flex-row items-end justify-between gap-2">
        {/* Selected Bike Badge */}
        <div className="pointer-events-auto flex items-center gap-2 bg-[#0B111A]/88 border border-slate-700/80 rounded-lg px-2.5 lg:px-3 py-1 lg:py-1.5 shadow-lg">
          <span className="font-display font-extrabold italic text-base lg:text-xl tracking-wider text-white leading-none">
            {bikeSpec.name}
          </span>
          <span
            className={`text-[9px] lg:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
              isSelectedBikeUnlocked
                ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
                : 'bg-amber-950/90 text-amber-300 border border-amber-500/40'
            }`}
          >
            {isSelectedBikeUnlocked ? 'READY' : `${bikeSpec.unlockCost} DA`}
          </span>
        </div>

        {/* Center-Right Action Dock */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 lg:gap-4 bg-[#0B0F16]/80 border border-slate-700/65 rounded-2xl px-2 lg:px-3 py-1 lg:py-2 shadow-2xl backdrop-blur-[2px]">
          <button
            type="button"
            onClick={() => onBrowseShowcaseBike(-1)}
            aria-label="Previous motorcycle"
            className="w-7 h-8 lg:w-8 lg:h-9 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 flex items-center justify-center text-amber-400 transition cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 lg:w-5 lg:h-5" />
          </button>

          {/* 1. RACE / HOME LAUNCH */}
          <button
            type="button"
            data-start="true"
            disabled={isInPrison}
            onClick={() => {
              if (isInPrison) return;
              if (isSelectedBikeUnlocked) onPlay();
              else onOpenGarage();
            }}
            className={`group flex flex-col items-center gap-0.5 lg:gap-1 px-2 lg:px-2.5 py-0.5 lg:py-1 rounded-xl transition ${
              isInPrison
                ? 'opacity-45 grayscale cursor-not-allowed'
                : 'hover:bg-white/10 active:scale-95 cursor-pointer'
            }`}
          >
            <div className="relative w-10 h-7 lg:w-14 lg:h-11 flex items-center justify-center">
              <svg viewBox="0 0 64 52" className="w-full h-full drop-shadow-[0_2px_6px_rgba(255,255,255,0.28)]">
                <path
                  d="M6 26 L32 6 L58 26 L54 26 L54 46 L10 46 L10 26 Z"
                  fill="#FFFFFF"
                  opacity="0.95"
                />
                <circle cx="23" cy="36" r="5" fill="#0B111A" />
                <circle cx="43" cy="36" r="5" fill="#0B111A" />
                <path
                  d="M23 36 L30 27 L40 27 L43 36 M37 27 L41 20"
                  fill="none"
                  stroke="#0B111A"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="text-[10px] lg:text-[11px] font-display font-extrabold tracking-wider text-white leading-none">
              {isSelectedBikeUnlocked ? 'RACE' : 'UNLOCK'}
            </span>
            {isInPrison && (
              <span
                dir="rtl"
                data-testid="race-prison-lock"
                className="text-[8px] lg:text-[9px] font-bold text-amber-300 bg-slate-900/90 border border-amber-500/40 px-1.5 py-0.5 rounded whitespace-nowrap leading-none"
              >
                {prisonLabel}
              </span>
            )}
          </button>

          {/* 2. SHOWROOM / المعرض */}
          <button
            type="button"
            data-testid="open-showroom-btn"
            onClick={onOpenShowroom}
            className="group flex flex-col items-center gap-0.5 lg:gap-1 px-2 lg:px-2.5 py-0.5 lg:py-1 rounded-xl hover:bg-white/10 active:scale-95 transition cursor-pointer"
          >
            <div className="w-9 h-7 lg:w-12 lg:h-11 flex items-center justify-center text-emerald-400">
              <Store className="w-5 h-5 lg:w-7 lg:h-7 group-hover:text-emerald-300 transition" />
            </div>
            <span className="text-[10px] lg:text-[11px] font-display font-bold tracking-wider text-emerald-300 leading-none">
              SHOWROOM
            </span>
          </button>

          {/* 3. GARAGE / CUSTOMIZE */}
          <button
            type="button"
            onClick={onOpenGarage}
            className="group flex flex-col items-center gap-0.5 lg:gap-1 px-2 lg:px-2.5 py-0.5 lg:py-1 rounded-xl hover:bg-white/10 active:scale-95 transition cursor-pointer"
          >
            <div className="w-9 h-7 lg:w-12 lg:h-11 flex items-center justify-center text-slate-100">
              <Wrench className="w-5 h-5 lg:w-7 lg:h-7 group-hover:text-amber-300 transition" />
            </div>
            <span className="text-[10px] lg:text-[11px] font-display font-bold tracking-wider text-slate-200 leading-none">
              GARAGE
            </span>
          </button>

          {/* 3. ONLINE MULTIPLAYER */}
          <button
            type="button"
            disabled={isInPrison}
            onClick={() => {
              if (isInPrison) return;
              onOpenMultiplayer();
            }}
            className={`group flex flex-col items-center gap-0.5 lg:gap-1 px-2 lg:px-2.5 py-0.5 lg:py-1 rounded-xl transition ${
              isInPrison
                ? 'opacity-45 grayscale cursor-not-allowed'
                : 'hover:bg-white/10 active:scale-95 cursor-pointer'
            }`}
          >
            <div className="w-9 h-7 lg:w-12 lg:h-11 flex items-center justify-center text-slate-100">
              <Globe className="w-5 h-5 lg:w-7 lg:h-7 text-sky-300 group-hover:text-sky-200 transition" />
            </div>
            <span className="text-[10px] lg:text-[11px] font-display font-bold tracking-wider text-slate-200 leading-none">
              ONLINE
            </span>
            {isInPrison && (
              <span
                dir="rtl"
                data-testid="online-prison-lock"
                className="text-[8px] lg:text-[9px] font-bold text-amber-300 bg-slate-900/90 border border-amber-500/40 px-1.5 py-0.5 rounded whitespace-nowrap leading-none"
              >
                {prisonLabel}
              </span>
            )}
          </button>

          {/* 4. STATS / LEADERBOARD */}
          <button
            type="button"
            onClick={() => setStatsOpen((prev) => !prev)}
            aria-expanded={statsOpen}
            className={`group flex flex-col items-center gap-0.5 lg:gap-1 px-2 lg:px-2.5 py-0.5 lg:py-1 rounded-xl hover:bg-white/10 active:scale-95 transition cursor-pointer ${
              statsOpen ? 'bg-white/12' : ''
            }`}
          >
            <div className="w-9 h-7 lg:w-12 lg:h-11 flex items-center justify-center text-slate-100">
              <Crown className="w-5 h-5 lg:w-7 lg:h-7 text-amber-300 transition" />
            </div>
            <span className="text-[10px] lg:text-[11px] font-display font-bold tracking-wider text-slate-200 leading-none">
              STATS
            </span>
          </button>

          <button
            type="button"
            onClick={() => onBrowseShowcaseBike(1)}
            aria-label="Next motorcycle"
            className="w-7 h-8 lg:w-8 lg:h-9 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 flex items-center justify-center text-amber-400 transition cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 lg:w-5 lg:h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
