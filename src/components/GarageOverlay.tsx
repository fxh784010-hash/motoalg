import React from 'react';
import {
  ArrowLeft,
  ChevronsLeft,
  ChevronsRight,
  Cog,
  Disc,
  Droplet,
  Gauge,
  Lock,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { audioEngine } from '../game/audio';
import { BIKES, BIKE_CLASS_LABELS_AR } from '../game/bikes';
import { computeBikeStats } from '../game/physics';
import { formatPrisonShort } from '../game/policeChase';
import {
  BIKE_MODELS,
  getBikeSpec,
  getUpgradeCost,
  UPGRADE_SPECS,
} from '../game/storage';
import {
  RIDER_SKIN_CONFIG,
  RIDER_SKIN_LIST,
  resolveSkinForRender,
} from '../game/riderSkins';
import type {
  BikeModelId,
  GarageSaveData,
  RiderSkinId,
  UpgradeLevels,
} from '../game/types';
import type { ConnectionStatus } from '../multiplayer/client';
import { ServerStatusDot } from './ServerStatusDot';

interface GarageOverlayProps {
  saveData: GarageSaveData;
  viewingBike: BikeModelId;
  mpConnStatus: ConnectionStatus;
  prisonRemainingSec?: number;
  onBrowseBike: (id: BikeModelId) => void;
  onUnlockOrSelectBike: (id: BikeModelId) => void;
  onPreviewRider: (skinId: RiderSkinId) => void;
  onSelectRider: (skinId: RiderSkinId) => void;
  onBuyRider: (skinId: RiderSkinId) => { ok: boolean; error?: string };
  onToggleHelmet: () => void;
  onBuyUpgrade: (bikeId: BikeModelId, key: keyof UpgradeLevels) => void;
  onOpenAudio: () => void;
  onOpenMultiplayer: () => void;
  onBack: () => void;
  onStartRace: () => void;
}

const UPGRADE_ICONS: Record<keyof UpgradeLevels, React.ReactNode> = {
  brakes: <Disc className="w-4 h-4 text-cyan-300" />,
  tires: <Sparkles className="w-4 h-4 text-cyan-300" />,
  cvt: <Cog className="w-4 h-4 text-cyan-300" />,
  oil: <Droplet className="w-4 h-4 text-cyan-300" />,
  engine: <Gauge className="w-4 h-4 text-cyan-300" />,
};

export const GarageOverlay: React.FC<GarageOverlayProps> = ({
  saveData,
  viewingBike,
  mpConnStatus,
  prisonRemainingSec = 0,
  onBrowseBike,
  onUnlockOrSelectBike,
  onPreviewRider,
  onSelectRider,
  onBuyRider,
  onToggleHelmet,
  onBuyUpgrade,
  onOpenAudio,
  onOpenMultiplayer,
  onBack,
  onStartRace,
}) => {
  const [previewRider, setPreviewRider] = React.useState<RiderSkinId>(() =>
    resolveSkinForRender(saveData.selectedRider)
  );
  const [confirmBuySkin, setConfirmBuySkin] = React.useState<RiderSkinId | null>(null);
  const [buyError, setBuyError] = React.useState<string | null>(null);
  const [isConfirmingBuy, setIsConfirmingBuy] = React.useState(false);

  React.useEffect(() => {
    setPreviewRider(resolveSkinForRender(saveData.selectedRider));
  }, [saveData.selectedRider]);

  const spec = getBikeSpec(viewingBike);
  const upgrades = saveData.upgrades[viewingBike];
  const stats = computeBikeStats(viewingBike, upgrades);
  const unlocked = saveData.unlockedBikes.includes(viewingBike);
  const selected = saveData.selectedBike === viewingBike;
  const canAffordUnlock = saveData.dinars >= spec.unlockCost;
  const isInPrison = prisonRemainingSec > 0;

  const currentIdx = BIKE_MODELS.findIndex((b) => b.id === viewingBike);
  const prevBike = BIKE_MODELS[(currentIdx - 1 + BIKE_MODELS.length) % BIKE_MODELS.length];
  const nextBike = BIKE_MODELS[(currentIdx + 1) % BIKE_MODELS.length];

  const bikeMeta = BIKES[viewingBike];
  const topSpeedPct = Math.min(100, Math.round((stats.maxSpeedKmh / 260) * 100));
  const balancePct = Math.min(100, spec.baseBalance + (upgrades.tires - 1) * 2);
  const wheeliePct = Math.min(100, spec.baseWheelieEase + (upgrades.cvt - 1) * 2);

  // Order tiles: Brakes, Tires, CVT, Oil, Engine (matches Reference Garage 5 turquoise tiles)
  const orderedUpgradeKeys: (keyof UpgradeLevels)[] = ['brakes', 'tires', 'cvt', 'oil', 'engine'];
  const orderedUpgrades = orderedUpgradeKeys
    .map((key) => UPGRADE_SPECS.find((u) => u.key === key))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const activeRider = RIDER_SKIN_CONFIG[resolveSkinForRender(saveData.selectedRider)];
  const ownedRiders = saveData.ownedRiders ?? ['fx_black'];
  const confirmSkinEntry = confirmBuySkin ? RIDER_SKIN_CONFIG[confirmBuySkin] : null;

  const handleCardPreview = (skinId: RiderSkinId) => {
    setPreviewRider(skinId);
    setBuyError(null);
    onPreviewRider(skinId);
  };

  const handleOpenBuyConfirm = (skinId: RiderSkinId) => {
    handleCardPreview(skinId);
    setBuyError(null);
    setConfirmBuySkin(skinId);
  };

  const handleConfirmPurchase = () => {
    if (!confirmBuySkin || isConfirmingBuy) return;
    setIsConfirmingBuy(true);
    try {
      const res = onBuyRider(confirmBuySkin);
      if (res.ok) {
        setBuyError(null);
        setConfirmBuySkin(null);
      } else {
        setBuyError(res.error ?? 'Purchase could not be completed.');
      }
    } finally {
      setIsConfirmingBuy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-2 sm:p-2.5 lg:p-5">
      {/* Top Bar: Gold Coin DA + Back & Live Status */}
      <div className="flex items-start justify-between gap-2 lg:gap-3">
        <div className="pointer-events-auto flex flex-col gap-1">
          <div className="flex items-center gap-2 bg-[#0D121B]/90 border border-amber-500/45 rounded-full px-3 py-1 lg:px-3.5 lg:py-1.5 shadow-lg">
            <span
              aria-hidden="true"
              className="w-4 h-4 lg:w-5 lg:h-5 rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 border border-amber-200 shadow-inner shrink-0"
            />
            <span className="font-mono-num font-extrabold text-xs lg:text-base text-white">
              {saveData.dinars.toLocaleString()} <span className="text-amber-300 text-[10px] lg:text-xs">DA</span>
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2.5 bg-[#0D131D]/88 border border-slate-700/75 rounded-lg px-3 py-1.5 text-[11px] text-slate-300">
            <span className="px-2 py-0.5 rounded bg-orange-600/90 text-white font-bold">
              {saveData.wins} WINS
            </span>
            <span className="font-mono-num">
              {saveData.bestTimeSec !== null
                ? `BEST ${saveData.bestTimeSec.toFixed(1)}s`
                : 'ALGIERS SHOWROOM'}
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 lg:gap-2">
          <ServerStatusDot status={mpConnStatus} onClick={onOpenMultiplayer} />

          <button
            type="button"
            onClick={onOpenAudio}
            aria-label="Audio settings"
            className="h-8 lg:h-9 px-2.5 lg:px-3 rounded-full bg-[#111824]/92 hover:bg-[#192334] border border-slate-600 text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">AUDIO</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="h-8 lg:h-9 px-3 lg:px-3.5 rounded-full bg-[#111824]/92 hover:bg-[#192334] border border-slate-600 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
      </div>

      {/* Middle Row: Left 3 Red Stat Bars & Right Rider Outfit Customization */}
      <div className="flex items-center justify-between gap-2 lg:gap-3 my-auto">
        {/* Left Telemetry Panel with 3 Red Bars (Top Speed, Balance, Wheelie Ease) */}
        <div className="pointer-events-auto w-36 sm:w-40 lg:w-60 bg-[#0B1018]/88 border border-slate-700/80 rounded-xl p-2 lg:p-3.5 space-y-1.5 lg:space-y-2.5 shadow-2xl">
          <div>
            <div className="flex justify-between text-[10px] lg:text-xs text-slate-200 mb-0.5 lg:mb-1">
              <span>Top Speed</span>
              <span className="font-mono-num font-bold text-white">{stats.maxSpeedKmh} km/h</span>
            </div>
            <div className="h-1.5 lg:h-2 bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-500 rounded-full" style={{ width: `${topSpeedPct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[10px] lg:text-xs text-slate-200 mb-0.5 lg:mb-1">
              <span>Balance</span>
              <span className="font-mono-num font-bold text-white">{balancePct}</span>
            </div>
            <div className="h-1.5 lg:h-2 bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-500 rounded-full" style={{ width: `${balancePct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[10px] lg:text-xs text-slate-200 mb-0.5 lg:mb-1">
              <span>Wheelie Ease</span>
              <span className="font-mono-num font-bold text-white">{wheeliePct}</span>
            </div>
            <div className="h-1.5 lg:h-2 bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-500 rounded-full" style={{ width: `${wheeliePct}%` }} />
            </div>
          </div>
        </div>

        {/* Right Rider Selector & Shop (all 5 FX characters with live bike preview) */}
        <section
          aria-label="Rider"
          className="pointer-events-auto flex flex-col gap-1 lg:gap-1.5 w-44 sm:w-48 lg:w-64 max-h-[60vh] overflow-y-auto bg-[#0B1018]/90 border border-slate-700/80 rounded-xl p-2 lg:p-3 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-1 text-[9px] lg:text-xs uppercase tracking-wider text-slate-400 font-bold">
            <span>Rider</span>
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                data-testid="garage-helmet-toggle"
                aria-pressed={saveData.helmetEnabled}
                onClick={onToggleHelmet}
                className={`px-1.5 py-0.5 rounded border text-[9px] lg:text-[10px] font-bold normal-case tracking-normal cursor-pointer transition whitespace-nowrap ${
                  saveData.helmetEnabled
                    ? 'bg-emerald-950/90 border-emerald-400/80 text-emerald-200 hover:bg-emerald-900/90'
                    : 'bg-slate-800/90 border-slate-500 text-slate-200 hover:bg-slate-700'
                }`}
              >
                Helmet: {saveData.helmetEnabled ? 'ON' : 'OFF'}
              </button>
              <span className="hidden lg:inline text-sky-300 truncate max-w-[72px]">{activeRider.shortName}</span>
            </div>
          </div>

          <div className="flex flex-col gap-1 lg:gap-1.5">
            {RIDER_SKIN_LIST.map((skin) => {
              const isOwned = ownedRiders.includes(skin.id);
              const isSelected = resolveSkinForRender(saveData.selectedRider) === skin.id;
              const isPreviewing = previewRider === skin.id;

              return (
                <div
                  key={skin.id}
                  data-rider-card={skin.id}
                  className={`w-full px-1.5 lg:px-2 py-1 lg:py-1.5 rounded-lg border flex items-center gap-1.5 lg:gap-2 transition ${
                    isSelected
                      ? 'bg-[#162336] border-emerald-400/90 text-white'
                      : isPreviewing
                        ? 'bg-[#142032] border-sky-400/80 text-white'
                        : 'bg-[#111824] border-slate-700 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Preview ${skin.name}`}
                    onClick={() => handleCardPreview(skin.id)}
                    className="flex items-center gap-1.5 lg:gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <img
                      src={skin.previewImg}
                      alt={skin.name}
                      className="w-7 h-7 lg:w-9 lg:h-9 rounded-md bg-slate-900/80 border border-slate-700/70 object-contain shrink-0"
                    />
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="text-[10px] lg:text-xs font-bold truncate">{skin.name}</div>
                      <div className="text-[9px] lg:text-[10px] font-semibold mt-0.5">
                        {isOwned ? (
                          <span className="text-emerald-300">Owned</span>
                        ) : (
                          <span className="font-mono-num text-amber-300">{skin.price} DA</span>
                        )}
                      </div>
                    </div>
                  </button>

                  {isOwned ? (
                    <button
                      type="button"
                      disabled={isSelected}
                      aria-label={isSelected ? `${skin.name} Selected` : `Select ${skin.name}`}
                      onClick={() => {
                        setBuyError(null);
                        setPreviewRider(skin.id);
                        onSelectRider(skin.id);
                      }}
                      className={`px-2 py-1 rounded text-[9px] lg:text-[10px] font-bold whitespace-nowrap shrink-0 transition ${
                        isSelected
                          ? 'bg-emerald-600/85 text-white cursor-default'
                          : 'bg-sky-600 hover:bg-sky-500 text-white cursor-pointer'
                      }`}
                    >
                      {isSelected ? 'Selected' : 'Select'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Buy ${skin.name} for ${skin.price} DA`}
                      onClick={() => handleOpenBuyConfirm(skin.id)}
                      className="px-2 py-1 rounded text-[9px] lg:text-[10px] font-bold whitespace-nowrap shrink-0 bg-amber-500 hover:bg-amber-400 text-slate-950 transition cursor-pointer"
                    >
                      Buy
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Bar: 5 Turquoise Upgrade Tiles + Bike Name/Select + Right Bike Arrows & RACE CTA */}
      <div className="pointer-events-auto flex flex-nowrap items-end justify-between gap-1.5 lg:gap-2.5">
        {/* 5 Turquoise Component Upgrade Tiles (Brakes, Tires, CVT, Oil, Engine) */}
        <div className="grid grid-cols-5 gap-1 lg:gap-2 shrink-0">
          {orderedUpgrades.map((u) => {
            const lvl = upgrades[u.key];
            const maxed = lvl >= u.maxLevel;
            const cost = getUpgradeCost(u.key, lvl);
            const canBuy = unlocked && !maxed && saveData.dinars >= cost;
            const pct = Math.round((lvl / u.maxLevel) * 100);

            return (
              <button
                key={u.key}
                type="button"
                disabled={!canBuy}
                onClick={() => onBuyUpgrade(viewingBike, u.key)}
                title={
                  !unlocked
                    ? 'Unlock motorcycle first'
                    : maxed
                      ? `${u.label} Maxed`
                      : `Upgrade ${u.label} for ${cost} DA`
                }
                className="w-[48px] sm:w-[54px] lg:w-[74px] bg-[#0B1722]/94 hover:bg-[#13283B] disabled:opacity-70 border border-cyan-400/55 hover:border-cyan-300 rounded-lg px-1 lg:px-1.5 py-1 lg:py-2 flex flex-col items-center text-center transition cursor-pointer disabled:cursor-not-allowed shadow-[0_0_12px_rgba(34,211,238,0.14)]"
              >
                <div className="mb-0.5 scale-90 lg:scale-100">{UPGRADE_ICONS[u.key]}</div>
                <span className="text-[9px] lg:text-[10px] font-semibold text-slate-200 leading-tight truncate w-full">
                  {u.label}
                </span>
                <span className="font-mono-num text-[11px] lg:text-sm font-extrabold text-cyan-300 leading-tight">
                  {pct}%
                </span>
                <span className="font-mono-num text-[8px] lg:text-[9px] font-bold text-amber-300 leading-tight mt-0.5">
                  {!unlocked ? 'LOCK' : maxed ? 'MAX' : `${cost} DA`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Center Bike Title + Unlock / Select Action */}
        <div className="flex items-center gap-2 lg:gap-2.5 px-2 lg:px-3 py-1 lg:py-1.5 rounded-xl bg-[#0B1018]/85 border border-slate-700/75 min-w-0">
          <div className="text-center min-w-0">
            <h1 className="font-display font-extrabold italic text-lg sm:text-xl lg:text-3xl tracking-wider text-white drop-shadow-[0_0_8px_rgba(220,38,38,0.85)] leading-none truncate">
              {spec.name}
            </h1>
            <div className="text-[9px] lg:text-[10px] text-emerald-300/90 font-semibold truncate max-w-[180px] flex items-center justify-center gap-1.5 mt-0.5">
              <span>{BIKE_CLASS_LABELS_AR[bikeMeta.bikeClass]}</span>
              <span className="text-slate-500">·</span>
              <span className="text-slate-400">{bikeMeta.displacement}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={!unlocked && !canAffordUnlock}
            onClick={() => onUnlockOrSelectBike(viewingBike)}
            className={`px-2 lg:px-3 py-1 lg:py-1.5 rounded-lg font-display font-bold text-xs lg:text-sm tracking-wide whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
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
              <span className="flex items-center gap-1">
                <Lock className="w-3 h-3 lg:w-3.5 lg:h-3.5" /> {spec.unlockCost} DA
              </span>
            )}
          </button>
        </div>

        {/* Right Bike Carousel Arrows + White Silhouette RACE Button */}
        <div className="flex items-center gap-1.5 lg:gap-2 bg-[#0B1018]/88 border border-slate-700/80 rounded-xl px-1.5 lg:px-2.5 py-1 lg:py-1.5 shadow-xl shrink-0">
          <button
            type="button"
            aria-label="Previous motorcycle"
            onClick={() => {
              audioEngine.startIdlePreview(prevBike.id);
              onBrowseBike(prevBike.id);
            }}
            className="w-7 h-8 lg:w-9 lg:h-10 rounded-lg bg-[#151E2E] hover:bg-[#1E2C42] flex items-center justify-center text-amber-300 cursor-pointer"
          >
            <ChevronsLeft className="w-4 h-4 lg:w-5 lg:h-5" />
          </button>

          <button
            type="button"
            data-start="true"
            disabled={isInPrison}
            onClick={() => {
              if (!isInPrison) onStartRace();
            }}
            className={`px-2.5 lg:px-4 py-1 lg:py-1.5 rounded-lg border flex items-center gap-1.5 lg:gap-2 transition whitespace-nowrap ${
              isInPrison
                ? 'bg-slate-800/80 border-amber-500/50 text-amber-300 cursor-not-allowed opacity-85'
                : 'bg-[#007A3D] hover:bg-[#008F48] border-white/80 text-white cursor-pointer'
            }`}
          >
            {isInPrison ? (
              <span dir="rtl" className="text-xs lg:text-sm font-bold leading-none">
                🔒 السجن {formatPrisonShort(prisonRemainingSec)}
              </span>
            ) : (
              <>
                <svg viewBox="0 0 46 34" className="w-5 h-4 lg:w-7 lg:h-5 shrink-0" aria-hidden="true">
                  <circle cx="11" cy="25" r="5.5" fill="none" stroke="#FFFFFF" strokeWidth="2.5" />
                  <circle cx="35" cy="25" r="5.5" fill="none" stroke="#FFFFFF" strokeWidth="2.5" />
                  <path
                    d="M11 25 L20 14 L30 14 L35 25 M27 14 L31 6"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="font-display font-extrabold italic text-sm lg:text-xl tracking-wider leading-none">
                  PLAY
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-label="Next motorcycle"
            onClick={() => {
              audioEngine.startIdlePreview(nextBike.id);
              onBrowseBike(nextBike.id);
            }}
            className="w-7 h-8 lg:w-9 lg:h-10 rounded-lg bg-[#151E2E] hover:bg-[#1E2C42] flex items-center justify-center text-amber-300 cursor-pointer"
          >
            <ChevronsRight className="w-4 h-4 lg:w-5 lg:h-5" />
          </button>
        </div>
      </div>

      {/* Purchase confirmation dialog for FX rider characters */}
      {confirmSkinEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Confirm purchase of ${confirmSkinEntry.name}`}
          className="fixed inset-0 z-50 pointer-events-auto bg-black/70 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xs bg-[#0E1521] border border-amber-400/60 rounded-2xl p-4 shadow-2xl space-y-3">
            <div className="flex items-center gap-3">
              <img
                src={confirmSkinEntry.previewImg}
                alt={confirmSkinEntry.name}
                className="w-16 h-16 rounded-xl bg-slate-900 border border-slate-700 object-contain shrink-0"
              />
              <div className="min-w-0">
                <h2 className="font-display font-bold text-lg text-white leading-tight">
                  Buy {confirmSkinEntry.name}?
                </h2>
                <p className="font-mono-num text-sm font-extrabold text-amber-300 mt-0.5">
                  {confirmSkinEntry.price} DA
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Balance: <span className="font-mono-num text-slate-200">{saveData.dinars} DA</span>
                </p>
              </div>
            </div>

            {buyError && (
              <p
                role="alert"
                className="text-xs font-semibold text-rose-300 bg-rose-950/70 border border-rose-500/50 rounded-lg px-2.5 py-2"
              >
                {buyError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmBuySkin(null);
                  setBuyError(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isConfirmingBuy}
                onClick={handleConfirmPurchase}
                className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-xs font-extrabold text-slate-950 cursor-pointer"
              >
                Confirm {confirmSkinEntry.price} DA
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
