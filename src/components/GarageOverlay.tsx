import React from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Lock, SlidersHorizontal } from 'lucide-react';
import { computeBikeStats } from '../game/physics';
import {
  BIKE_MODELS,
  getBikeSpec,
  getUpgradeCost,
  RIDER_STYLES,
  UPGRADE_SPECS,
} from '../game/storage';
import type {
  BikeModelId,
  GarageSaveData,
  RiderStyleId,
  UpgradeLevels,
} from '../game/types';

interface GarageOverlayProps {
  saveData: GarageSaveData;
  viewingBike: BikeModelId;
  onBrowseBike: (id: BikeModelId) => void;
  onUnlockOrSelectBike: (id: BikeModelId) => void;
  onSelectRider: (style: RiderStyleId) => void;
  onBuyUpgrade: (bikeId: BikeModelId, key: keyof UpgradeLevels) => void;
  onOpenAudio: () => void;
  onBack: () => void;
  onStartRace: () => void;
}

export const GarageOverlay: React.FC<GarageOverlayProps> = ({
  saveData,
  viewingBike,
  onBrowseBike,
  onUnlockOrSelectBike,
  onSelectRider,
  onBuyUpgrade,
  onOpenAudio,
  onBack,
  onStartRace,
}) => {
  const spec = getBikeSpec(viewingBike);
  const upgrades = saveData.upgrades[viewingBike];
  const stats = computeBikeStats(viewingBike, upgrades);
  const unlocked = saveData.unlockedBikes.includes(viewingBike);
  const selected = saveData.selectedBike === viewingBike;
  const canAffordUnlock = saveData.dinars >= spec.unlockCost;

  const currentIdx = BIKE_MODELS.findIndex((b) => b.id === viewingBike);
  const prevBike = BIKE_MODELS[(currentIdx - 1 + BIKE_MODELS.length) % BIKE_MODELS.length];
  const nextBike = BIKE_MODELS[(currentIdx + 1) % BIKE_MODELS.length];

  const topSpeedPct = Math.min(100, Math.round((stats.maxSpeedKmh / 210) * 100));
  const balancePct = Math.min(100, spec.baseBalance + (upgrades.tires - 1) * 2);
  const wheeliePct = Math.min(100, spec.baseWheelieEase + (upgrades.cvt - 1) * 2);

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="pointer-events-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-11 px-4 rounded-lg bg-[#111824]/90 hover:bg-[#192334] border border-slate-600 text-white font-medium flex items-center gap-2 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="px-4 py-2 rounded-lg bg-[#111824]/90 border border-amber-500/50 text-amber-400 font-mono-num font-bold text-base">
            {saveData.dinars.toLocaleString()} DA
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAudio}
            aria-label="Audio settings"
            className="h-11 px-3.5 rounded-lg bg-[#111824]/90 hover:bg-[#192334] border border-slate-600 text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">AUDIO</span>
          </button>

          <button
            type="button"
            data-start="true"
            onClick={onStartRace}
            className="h-11 px-6 rounded-lg bg-[#007A3D] hover:bg-[#008F48] border border-white/75 text-white font-display font-extrabold italic text-xl tracking-wider transition cursor-pointer whitespace-nowrap"
          >
            RACE NOW
          </button>
        </div>
      </div>

      {/* Middle Row: Left Telemetry Stat Bars & Right Rider Outfit Selector */}
      <div className="flex items-center justify-between gap-4 my-auto pointer-events-none">
        {/* Left Telemetry Panel (matches Reference Image 3!) */}
        <div className="pointer-events-auto w-56 sm:w-64 bg-[#0D131D]/90 border border-slate-700/80 rounded-xl p-4 space-y-3 shadow-2xl">
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <span>Top Speed</span>
              <span className="font-mono-num font-bold text-white">{stats.maxSpeedKmh} km/h</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-500" style={{ width: `${topSpeedPct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <span>Balance</span>
              <span className="font-mono-num font-bold text-white">{balancePct}</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-500" style={{ width: `${balancePct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <span>Wheelie Ease</span>
              <span className="font-mono-num font-bold text-white">{wheeliePct}</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-500" style={{ width: `${wheeliePct}%` }} />
            </div>
          </div>
        </div>

        {/* Right Rider Gear Selector */}
        <div className="pointer-events-auto hidden md:flex flex-col gap-2 w-56 bg-[#0D131D]/90 border border-slate-700/80 rounded-xl p-3.5 shadow-2xl">
          <div className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
            Rider Outfit
          </div>
          {RIDER_STYLES.map((style) => {
            const active = saveData.selectedRider === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => onSelectRider(style.id)}
                className={`w-full px-3 py-1.5 rounded-lg border text-left text-xs font-semibold flex items-center gap-2.5 transition cursor-pointer ${
                  active
                    ? 'bg-[#162336] border-sky-400 text-white'
                    : 'bg-[#111824] border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <img
                  src={style.helmetImg}
                  alt={style.label}
                  className="w-7 h-7 object-contain shrink-0 drop-shadow"
                />
                <span className="truncate">{style.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Bar: Bike Model Selector + 4 Component Upgrade Cards */}
      <div className="pointer-events-auto flex flex-col lg:flex-row items-center justify-between gap-4">
        {/* 4 Component Upgrade Cards (Engine, CVT, Tires, Brakes) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full lg:w-auto">
          {UPGRADE_SPECS.map((u) => {
            const lvl = upgrades[u.key];
            const maxed = lvl >= u.maxLevel;
            const cost = getUpgradeCost(u.key, lvl);
            const canBuy = unlocked && !maxed && saveData.dinars >= cost;

            return (
              <button
                key={u.key}
                type="button"
                disabled={!canBuy}
                onClick={() => onBuyUpgrade(viewingBike, u.key)}
                className="bg-[#0E1824]/92 hover:bg-[#162436] disabled:opacity-65 border border-slate-700 hover:border-emerald-400/70 rounded-lg px-3 py-2 text-left transition cursor-pointer disabled:cursor-not-allowed min-w-[106px]"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="font-semibold">{u.label}</span>
                  <span className="font-mono-num text-emerald-400 font-bold">
                    {Math.round((lvl / u.maxLevel) * 100)}%
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-mono-num text-amber-400 font-bold">
                  {!unlocked ? 'LOCKED' : maxed ? 'MAXED' : `+UPGRADE · ${cost} DA`}
                </div>
              </button>
            );
          })}
        </div>

        {/* Bike Switcher & Equip/Unlock CTA */}
        <div className="flex items-center gap-3 bg-[#0D131D]/92 border border-slate-700 rounded-xl px-3.5 py-2 shadow-xl">
          <button
            type="button"
            aria-label="Previous motorcycle"
            onClick={() => onBrowseBike(prevBike.id)}
            className="w-10 h-10 rounded-lg bg-[#162030] hover:bg-[#1E2C42] flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="text-center min-w-[140px]">
            <h1 className="font-display font-extrabold italic text-2xl tracking-wider text-rose-400 leading-none">
              {spec.name}
            </h1>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">{spec.tagline}</div>
          </div>

          <button
            type="button"
            aria-label="Next motorcycle"
            onClick={() => onBrowseBike(nextBike.id)}
            className="w-10 h-10 rounded-lg bg-[#162030] hover:bg-[#1E2C42] flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <button
            type="button"
            disabled={!unlocked && !canAffordUnlock}
            onClick={() => onUnlockOrSelectBike(viewingBike)}
            className={`px-4 py-2 rounded-lg font-display font-bold text-base tracking-wide whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              selected
                ? 'bg-emerald-600/90 text-white border border-emerald-300'
                : unlocked
                  ? 'bg-sky-600 hover:bg-sky-500 text-white'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {selected ? (
              'SELECTED'
            ) : unlocked ? (
              'SELECT'
            ) : (
              <span className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> {spec.unlockCost} DA
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
