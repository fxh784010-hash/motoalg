import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  GitCompare,
  Lock,
  Palette,
  Play,
  ShoppingCart,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { audioEngine } from '../game/audio';
import { renderCustomizedBike } from '../game/bikePainter';
import {
  BIKES,
  BIKE_CLASS_LABELS_AR,
  BIKE_ORDER,
  BODY_COLORS,
  LIVERIES,
  PAINT_FINISHES,
  RIM_COLORS,
} from '../game/bikes';
import type {
  BikeCustomization,
  BikeModelId,
  PaintFinish,
} from '../game/types';

interface ShowroomOverlayProps {
  dinars: number;
  unlockedBikes: BikeModelId[];
  selectedBike: BikeModelId;
  unlockedFinishes: PaintFinish[];
  customizations: Record<BikeModelId, BikeCustomization>;
  onClose: () => void;
  onSelectBike: (bikeId: BikeModelId) => void;
  onBuyBike: (bikeId: BikeModelId) => void;
  onBuyFinish: (finish: PaintFinish) => void;
  onUpdateCustomization: (bikeId: BikeModelId, next: BikeCustomization) => void;
  onTestRide: (bikeId: BikeModelId) => void;
}

type RightTab = 'specs' | 'custom';

function hapticTick() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(12);
    }
  } catch {
    // ignore unsupported vibration API
  }
}

export const ShowroomOverlay: React.FC<ShowroomOverlayProps> = ({
  dinars,
  unlockedBikes,
  selectedBike,
  unlockedFinishes,
  customizations,
  onClose,
  onSelectBike,
  onBuyBike,
  onBuyFinish,
  onUpdateCustomization,
  onTestRide,
}) => {
  const [activeId, setActiveId] = useState<BikeModelId>(selectedBike);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareId, setCompareId] = useState<BikeModelId>(
    selectedBike === 'tmax' ? 'naked_triple' : 'tmax'
  );
  const [rightTab, setRightTab] = useState<RightTab>('specs');
  const [isRevving, setIsRevving] = useState(false);
  const [enterKey, setEnterKey] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [confirmTarget, setConfirmTarget] = useState<
    | { type: 'bike'; bikeId: BikeModelId }
    | { type: 'finish'; finish: PaintFinish; costDA: number }
    | null
  >(null);
  const touchStartX = useRef<number | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const spec = BIKES[activeId] ?? BIKES.tmax;
  const safeCompareId: BikeModelId =
    compareId === activeId
      ? (BIKE_ORDER.find((id) => id !== activeId) ?? 'tmax')
      : compareId;
  const compareSpec = BIKES[safeCompareId] ?? BIKES.tmax;
  const custom = customizations[activeId];
  const isOwned = unlockedBikes.includes(activeId);
  const isEquipped = selectedBike === activeId;
  const canAffordBike = dinars >= spec.unlockCost;

  // Render customized offscreen canvas preview whenever bike or paint changes
  useEffect(() => {
    let cancelled = false;
    void renderCustomizedBike(activeId, custom).then((res) => {
      if (cancelled || !res) return;
      try {
        setPreviewUrl(res.assembledCanvas.toDataURL('image/png'));
      } catch {
        setPreviewUrl(spec.fallbackPhotoUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeId, custom, spec.fallbackPhotoUrl]);

  // Idle engine preview when switching bikes inside the Showroom
  useEffect(() => {
    audioEngine.startIdlePreview(activeId);
    setEnterKey((k) => k + 1);
  }, [activeId]);

  // Clean up rev state when unmounting
  useEffect(() => {
    return () => {
      audioEngine.revPreviewBurst(activeId, false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectCard = (id: BikeModelId) => {
    if (id === activeId) return;
    hapticTick();
    audioEngine.playClick();
    setActiveId(id);
    if (id === compareId) {
      const nextCompare = BIKE_ORDER.find((b) => b !== id);
      if (nextCompare) setCompareId(nextCompare);
    }
  };

  const stepCarousel = (dir: -1 | 1) => {
    const idx = BIKE_ORDER.indexOf(activeId);
    const nextIdx = (idx + dir + BIKE_ORDER.length) % BIKE_ORDER.length;
    selectCard(BIKE_ORDER[nextIdx]);
  };

  const handleRevStart = () => {
    setIsRevving(true);
    hapticTick();
    audioEngine.revPreviewBurst(activeId, true);
  };

  const handleRevEnd = () => {
    if (!isRevving) return;
    setIsRevving(false);
    audioEngine.revPreviewBurst(activeId, false);
  };

  const handleConfirmPurchase = () => {
    if (!confirmTarget) return;
    if (confirmTarget.type === 'bike') {
      const target = BIKES[confirmTarget.bikeId];
      if (dinars >= target.unlockCost) {
        hapticTick();
        audioEngine.playPurchase();
        onBuyBike(confirmTarget.bikeId);
      }
    } else if (confirmTarget.type === 'finish') {
      if (dinars >= confirmTarget.costDA) {
        hapticTick();
        audioEngine.playPurchase();
        onBuyFinish(confirmTarget.finish);
        onUpdateCustomization(activeId, { ...custom, finish: confirmTarget.finish });
      }
    }
    setConfirmTarget(null);
  };

  const statRows = useMemo(() => {
    const makeRow = (
      key: string,
      labelEn: string,
      labelAr: string,
      val: number,
      max: number,
      cmpVal: number,
      unit: string,
      invertBest = false
    ) => ({
      key,
      labelEn,
      labelAr,
      val,
      pct: Math.max(8, Math.min(100, invertBest ? ((max - val) / max) * 100 + 25 : (val / max) * 100)),
      cmpPct: Math.max(8, Math.min(100, invertBest ? ((max - cmpVal) / max) * 100 + 25 : (cmpVal / max) * 100)),
      text: `${val}${unit}`,
      cmpText: `${cmpVal}${unit}`,
    });

    return [
      makeRow('spd', 'Top Speed', 'السرعة', spec.baseTopSpeedKmh, 260, compareSpec.baseTopSpeedKmh, ' km/h'),
      makeRow('acc', 'Acceleration', 'التسارع', spec.baseAccel, 48, compareSpec.baseAccel, ''),
      makeRow('bal', 'Balance', 'التوازن', spec.baseBalance, 100, compareSpec.baseBalance, ''),
      makeRow('whl', 'Wheelie Ease', 'الويلي', spec.baseWheelieEase, 100, compareSpec.baseWheelieEase, ''),
      makeRow('brk', 'Braking', 'المكابح', spec.baseBraking, 100, compareSpec.baseBraking, ''),
      makeRow('wgt', 'Weight', 'الوزن', spec.weightKg, 260, compareSpec.weightKg, ' kg', true),
    ];
  }, [spec, compareSpec]);

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col bg-[#060B12]/94 backdrop-blur-md text-white overflow-hidden transition-all duration-250"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 65% 55% at 48% 54%, rgba(0,122,61,0.22), rgba(6,11,18,0.96) 72%)',
      }}
    >
      {/* Top Showroom Header */}
      <div className="flex items-center justify-between px-3 sm:px-5 py-2 border-b border-emerald-500/25 bg-[#08101A]/90 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              onClose();
            }}
            className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 flex items-center justify-center text-slate-200 transition cursor-pointer"
            aria-label="Back to menu"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display font-extrabold italic text-base sm:text-xl tracking-wider leading-none text-white">
                SHOWROOM
              </h1>
              <span dir="rtl" className="text-xs sm:text-sm font-bold text-emerald-400 leading-none">
                المعرض
              </span>
            </div>
            <p className="hidden sm:block text-[10px] text-slate-400 tracking-wider uppercase">
              {spec.displacement} · {spec.transmission}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-2.5 py-1 rounded-lg bg-amber-950/75 border border-amber-400/50 text-xs sm:text-sm font-mono-num font-bold text-amber-300">
            {dinars.toLocaleString()} DA
          </div>
        </div>
      </div>

      {/* Main 3-Column Responsive Showroom Body */}
      <div className="flex-1 min-h-0 flex flex-row gap-2 sm:gap-3 px-2 sm:px-4 py-2 overflow-hidden">
        {/* LEFT: Swipeable Bike Carousel */}
        <div
          ref={carouselRef}
          className="w-[128px] sm:w-[164px] md:w-[190px] shrink-0 flex flex-col gap-1.5 overflow-y-auto pr-1 scrollbar-thin"
          data-testid="showroom-carousel"
        >
          {BIKE_ORDER.map((id) => {
            const b = BIKES[id];
            const owned = unlockedBikes.includes(id);
            const active = id === activeId;
            return (
              <button
                key={id}
                type="button"
                data-testid={`showroom-card-${id}`}
                onClick={() => selectCard(id)}
                className={`relative text-left p-1.5 sm:p-2 rounded-xl border transition-all duration-200 cursor-pointer shrink-0 ${
                  active
                    ? 'bg-emerald-950/75 border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.28)]'
                    : 'bg-[#0B121D]/85 border-slate-700/70 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[8px] sm:text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-900/90 text-emerald-300 border border-emerald-500/30 leading-none">
                    {b.bikeClass}
                  </span>
                  {b.isNew && (
                    <span className="text-[8px] font-black uppercase px-1 py-0.5 rounded bg-amber-400 text-slate-950 leading-none">
                      NEW
                    </span>
                  )}
                </div>

                <div className="h-10 sm:h-12 flex items-center justify-center rounded-lg bg-gradient-to-b from-slate-800/50 to-slate-950/80 overflow-hidden mb-1">
                  <img
                    src={b.fallbackPhotoUrl}
                    alt={b.name}
                    className="max-h-full max-w-full object-contain drop-shadow"
                    draggable={false}
                  />
                </div>

                <div className="flex items-center justify-between gap-1">
                  <div className="min-w-0">
                    <div className="text-[10px] sm:text-[11px] font-display font-extrabold text-white truncate leading-tight">
                      {b.name}
                    </div>
                    <div dir="rtl" className="text-[9px] text-slate-300 truncate leading-tight">
                      {b.nameAr}
                    </div>
                  </div>
                  {!owned && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                </div>

                <div className="mt-1 flex items-center justify-between text-[9px] font-mono-num font-bold leading-none">
                  {owned ? (
                    <span className="text-emerald-400 flex items-center gap-0.5">
                      <Check className="w-2.5 h-2.5" /> OWNED
                    </span>
                  ) : (
                    <span className="text-amber-300">{b.unlockCost.toLocaleString()} DA</span>
                  )}
                  <span className="text-slate-400">{b.baseTopSpeedKmh} km/h</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* CENTER: Studio Stage with Spotlight, Floor, Reflection & Rev Trigger */}
        <div
          className="flex-1 min-w-0 relative rounded-2xl border border-slate-700/60 overflow-hidden flex flex-col justify-between select-none"
          style={{
            background:
              'radial-gradient(ellipse 80% 55% at 50% 42%, rgba(30,58,72,0.52) 0%, rgba(10,16,25,0.92) 72%)',
          }}
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(dx) > 48) {
              stepCarousel(dx < 0 ? 1 : -1);
            }
          }}
          onPointerDown={handleRevStart}
          onPointerUp={handleRevEnd}
          onPointerLeave={handleRevEnd}
          onPointerCancel={handleRevEnd}
        >
          {/* Overhead soft spotlight beam */}
          <div
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[78%] h-[75%] opacity-45"
            style={{
              background:
                'conic-gradient(from 180deg at 50% 0%, transparent 140deg, rgba(255,255,255,0.22) 180deg, transparent 220deg)',
            }}
          />

          {/* Top tags over stage */}
          <div className="relative z-10 flex items-center justify-between gap-1.5 p-2 sm:p-3 pointer-events-none">
            <div className="flex items-center gap-1 flex-wrap min-w-0 overflow-hidden">
              <span className="truncate whitespace-nowrap px-1.5 sm:px-2 py-0.5 rounded bg-[#007A3D]/85 border border-emerald-400/50 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider">
                {spec.bikeClass}
                <span className="hidden lg:inline"> · {BIKE_CLASS_LABELS_AR[spec.bikeClass]}</span>
              </span>
              {spec.specialTag && (
                <span className="truncate whitespace-nowrap px-1.5 sm:px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-300 text-[9px] sm:text-[10px] font-bold flex items-center gap-1">
                  <Sparkles className="w-3 h-3 shrink-0" /> {spec.specialTag}
                </span>
              )}
            </div>
            <div className="whitespace-nowrap shrink-0 px-1.5 sm:px-2 py-0.5 rounded bg-slate-950/70 border border-slate-700/70 text-[9px] sm:text-[10px] text-slate-300 font-mono-num">
              {spec.raceDistanceM}m · Dial {spec.maxDialKmh}
            </div>
          </div>

          {/* Bike hero preview + reflection + subtle idle breathing/rev vibration */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-3 sm:px-6">
            <div
              key={`${activeId}-${enterKey}`}
              className={`relative flex flex-col items-center transition-all duration-250 ${
                isRevving ? 'scale-[1.03]' : 'scale-100'
              }`}
              style={{
                animation: 'showroomBikeEnter 280ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <img
                src={previewUrl || spec.fallbackPhotoUrl}
                alt={spec.name}
                draggable={false}
                className={`max-h-[145px] sm:max-h-[210px] lg:max-h-[260px] w-auto object-contain drop-shadow-[0_18px_22px_rgba(0,0,0,0.68)] transition-transform duration-150 ${
                  isRevving ? 'animate-[engineVibe_60ms_linear_infinite]' : 'animate-[idleBreath_2.8s_ease-in-out_infinite]'
                }`}
              />
              {/* Soft full-width studio reflection clipped and masked from the tires down */}
              <div
                aria-hidden="true"
                className="overflow-hidden h-[34px] sm:h-[48px] flex items-start justify-center -mt-1.5 pointer-events-none select-none"
                style={{
                  maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, transparent 92%)',
                  WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, transparent 92%)',
                }}
              >
                <img
                  src={previewUrl || spec.fallbackPhotoUrl}
                  alt=""
                  draggable={false}
                  className="max-h-[145px] sm:max-h-[210px] lg:max-h-[260px] w-auto object-contain -scale-y-100 opacity-50"
                />
              </div>
            </div>

            {/* Studio floor disc */}
            <div
              className="pointer-events-none absolute bottom-[8%] left-1/2 -translate-x-1/2 w-[82%] h-7 sm:h-10 rounded-[100%]"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(16,185,129,0.28) 0%, rgba(15,23,42,0.55) 55%, transparent 78%)',
              }}
            />
          </div>

          {/* Stage bottom hint + REV button */}
          <div className="relative z-10 flex items-center justify-between px-3 pb-2 pointer-events-none">
            <span className="text-[10px] text-slate-400">
              Tap &amp; hold stage to rev
            </span>
            <button
              type="button"
              data-testid="showroom-rev-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                handleRevStart();
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                handleRevEnd();
              }}
              onPointerLeave={(e) => {
                e.stopPropagation();
                handleRevEnd();
              }}
              className={`pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                isRevving
                  ? 'bg-amber-400 text-slate-950 border-amber-200 scale-95'
                  : 'bg-[#0C1420]/90 text-amber-300 border-amber-400/55 hover:bg-amber-500/20'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>REV</span>
            </button>
          </div>
        </div>

        {/* RIGHT: Stats / Compare / Customize Panel */}
        <div className="w-[225px] sm:w-[270px] md:w-[300px] shrink-0 flex flex-col bg-[#0A111B]/90 border border-slate-700/75 rounded-2xl overflow-hidden">
          {/* Panel Tabs */}
          <div className="grid grid-cols-2 border-b border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setRightTab('specs')}
              className={`py-2 text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer ${
                rightTab === 'specs'
                  ? 'bg-emerald-950/70 text-emerald-300 border-b-2 border-emerald-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Specs</span>
            </button>
            <button
              type="button"
              data-testid="showroom-custom-tab"
              onClick={() => setRightTab('custom')}
              className={`py-2 text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer ${
                rightTab === 'custom'
                  ? 'bg-emerald-950/70 text-emerald-300 border-b-2 border-emerald-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Style</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 space-y-2.5">
            {rightTab === 'specs' ? (
              <>
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display font-extrabold italic text-base sm:text-lg leading-tight">
                      {spec.name}
                    </h2>
                    <span dir="rtl" className="text-xs font-bold text-emerald-400">
                      {spec.nameAr}
                    </span>
                  </div>
                  <p dir="rtl" className="mt-1 text-[10px] sm:text-[11px] text-slate-300 leading-snug">
                    {spec.descriptionAr}
                  </p>
                </div>

                {/* Compare Toggle */}
                <div className="flex items-center justify-between gap-2 py-1 px-2 rounded-lg bg-slate-900/80 border border-slate-800">
                  <button
                    type="button"
                    data-testid="showroom-compare-toggle"
                    onClick={() => setCompareOpen((p) => !p)}
                    className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer ${
                      compareOpen ? 'text-amber-300' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <GitCompare className="w-3 h-3" />
                    <span>{compareOpen ? 'Comparing' : 'Compare'}</span>
                  </button>
                  {compareOpen && (
                    <select
                      value={safeCompareId}
                      onChange={(e) => setCompareId(e.target.value as BikeModelId)}
                      className="bg-slate-950 border border-slate-700 rounded text-[10px] px-1.5 py-0.5 text-white outline-none"
                    >
                      {BIKE_ORDER.filter((id) => id !== activeId).map((id) => (
                        <option key={id} value={id}>
                          {BIKES[id].name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Animated Yellow Stat Bars */}
                <div className="space-y-2">
                  {statRows.map((row) => (
                    <div key={row.key}>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-slate-300 font-medium">
                          {row.labelEn} <span className="text-slate-500">· {row.labelAr}</span>
                        </span>
                        <span className="font-mono-num font-bold text-amber-300">
                          {row.text}
                          {compareOpen && (
                            <span className="text-sky-300 font-normal ml-1">vs {row.cmpText}</span>
                          )}
                        </span>
                      </div>
                      <div className="relative h-2 rounded-full bg-slate-800/90 overflow-hidden">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-500 to-amber-300 transition-all duration-250"
                          style={{ width: `${row.pct}%` }}
                        />
                        {compareOpen && (
                          <div
                            className="absolute inset-y-0 w-1 bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.9)] transition-all duration-250"
                            style={{ left: `calc(${row.cmpPct}% - 2px)` }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              /* Customization Tab */
              <div className="space-y-2.5 text-[10px]">
                {/* 8 Arabic Body Colors + Custom Color Picker */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-slate-200 uppercase">Body Color</span>
                    <input
                      type="color"
                      aria-label="Custom body color"
                      value={custom.color}
                      onChange={(e) =>
                        onUpdateCustomization(activeId, { ...custom, color: e.target.value.toUpperCase() })
                      }
                      className="w-6 h-4 rounded border border-slate-600 bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {BODY_COLORS.map((col) => {
                      const active = custom.color.toUpperCase() === col.hex.toUpperCase();
                      return (
                        <button
                          key={col.id}
                          type="button"
                          title={`${col.nameEn} (${col.nameAr})`}
                          onClick={() => {
                            hapticTick();
                            onUpdateCustomization(activeId, { ...custom, color: col.hex });
                          }}
                          className={`p-1 rounded-lg border flex flex-col items-center gap-0.5 cursor-pointer transition ${
                            active ? 'border-emerald-400 bg-emerald-950/60' : 'border-slate-700 bg-slate-900/70'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-white/30"
                            style={{ backgroundColor: col.hex }}
                          />
                          <span dir="rtl" className="text-[8px] text-slate-200 truncate w-full text-center">
                            {col.nameAr.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paint Finish (Gloss / Matte free, Metallic 150 DA / Chrome 300 DA) */}
                <div>
                  <div className="font-bold text-slate-200 uppercase mb-1">Finish</div>
                  <div className="grid grid-cols-2 gap-1">
                    {PAINT_FINISHES.map((fin) => {
                      const unlocked = fin.costDA === 0 || unlockedFinishes.includes(fin.id);
                      const active = custom.finish === fin.id;
                      return (
                        <button
                          key={fin.id}
                          type="button"
                          onClick={() => {
                            if (unlocked) {
                              hapticTick();
                              onUpdateCustomization(activeId, { ...custom, finish: fin.id });
                            } else {
                              setConfirmTarget({ type: 'finish', finish: fin.id, costDA: fin.costDA });
                            }
                          }}
                          className={`px-2 py-1 rounded-lg border flex items-center justify-between cursor-pointer transition ${
                            active
                              ? 'border-emerald-400 bg-emerald-950/70 text-white'
                              : 'border-slate-700 bg-slate-900/70 text-slate-300'
                          }`}
                          dir="rtl"
                        >
                          <span>{fin.nameAr}</span>
                          {!unlocked && (
                            <span dir="ltr" className="text-[8px] font-mono-num text-amber-300">{fin.costDA} DA</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rim Color */}
                <div>
                  <div className="font-bold text-slate-200 uppercase mb-1">Rim Color</div>
                  <div className="grid grid-cols-6 gap-1">
                    {RIM_COLORS.map((rim) => (
                      <button
                        key={rim.id}
                        type="button"
                        title={`${rim.nameEn} (${rim.nameAr})`}
                        onClick={() => {
                          hapticTick();
                          onUpdateCustomization(activeId, { ...custom, rimColor: rim.id });
                        }}
                        className={`h-6 rounded-md border flex items-center justify-center cursor-pointer transition ${
                          custom.rimColor === rim.id ? 'border-emerald-400 scale-105' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: rim.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Livery */}
                <div>
                  <div className="font-bold text-slate-200 uppercase mb-1">Livery / Design</div>
                  <div className="grid grid-cols-2 gap-1">
                    {LIVERIES.map((liv) => (
                      <button
                        key={liv.id}
                        type="button"
                        onClick={() => {
                          hapticTick();
                          onUpdateCustomization(activeId, { ...custom, livery: liv.id });
                        }}
                        className={`px-2 py-1 rounded-lg border text-center cursor-pointer transition truncate ${
                          custom.livery === liv.id
                            ? 'border-emerald-400 bg-emerald-950/70 text-emerald-300 font-bold'
                            : 'border-slate-700 bg-slate-900/70 text-slate-300'
                        }`}
                      >
                        {liv.nameAr}
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Action Bar: BUY / EQUIP / TEST RIDE */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-2 border-t border-slate-800 bg-[#070C14]/92">
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
          <span className="font-bold text-white">{spec.name}</span>
          <span>·</span>
          <span>{spec.bikeClass}</span>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            data-testid="showroom-test-ride"
            onClick={() => {
              hapticTick();
              audioEngine.playClick();
              onTestRide(activeId);
            }}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-amber-300" />
            <span>TEST RIDE</span>
          </button>

          {!isOwned ? (
            <button
              type="button"
              data-testid="showroom-buy-btn"
              disabled={!canAffordBike}
              onClick={() => setConfirmTarget({ type: 'bike', bikeId: activeId })}
              className={`flex items-center gap-1.5 px-4 sm:px-5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-extrabold border transition ${
                canAffordBike
                  ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-200 cursor-pointer'
                  : 'bg-slate-900 text-slate-500 border-slate-700 cursor-not-allowed'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              <span>BUY {spec.unlockCost.toLocaleString()} DA</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="showroom-equip-btn"
              disabled={isEquipped}
              onClick={() => {
                hapticTick();
                audioEngine.playClick();
                onSelectBike(activeId);
              }}
              className={`flex items-center gap-1.5 px-4 sm:px-5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-extrabold border transition ${
                isEquipped
                  ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/60 cursor-default'
                  : 'bg-[#007A3D] hover:bg-emerald-600 text-white border-emerald-400 cursor-pointer'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>{isEquipped ? 'EQUIPPED' : 'EQUIP'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Confirmation Dialog before buying bike or premium finish */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xs rounded-2xl bg-[#0B121D] border border-emerald-500/50 p-4 shadow-2xl">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display font-extrabold text-lg text-white">Confirm Purchase</h3>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 mb-4">
              {confirmTarget.type === 'bike'
                ? `Buy ${BIKES[confirmTarget.bikeId].name} for ${BIKES[confirmTarget.bikeId].unlockCost.toLocaleString()} DA?`
                : `Unlock ${confirmTarget.finish} finish for ${confirmTarget.costDA.toLocaleString()} DA?`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="showroom-confirm-buy"
                disabled={
                  confirmTarget.type === 'bike'
                    ? dinars < BIKES[confirmTarget.bikeId].unlockCost
                    : dinars < confirmTarget.costDA
                }
                onClick={handleConfirmPurchase}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-extrabold text-white cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes showroomBikeEnter {
          from { opacity: 0; transform: translateX(34px) scale(0.96); }
          to { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes idleBreath {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-3px); }
        }
        @keyframes engineVibe {
          0% { transform: translate(0px, 0px); }
          25% { transform: translate(1px, -1px); }
          50% { transform: translate(-1px, 1px); }
          75% { transform: translate(1px, 0.5px); }
          100% { transform: translate(0px, -0.5px); }
        }
      `}</style>
    </div>
  );
};
