import React, { useEffect, useRef, useState } from 'react';
import { computeBailCostDa, formatCountdown } from '../game/policeChase';
import type { ChaseRunSummary } from '../game/types';

interface PrisonScreenProps {
  releaseAtMs: number;
  summary: ChaseRunSummary;
  dinars: number;
  onRelease: () => void;
  onPayBail: (costDa: number) => void;
  onShowResults: () => void;
}

export const PrisonScreen: React.FC<PrisonScreenProps> = ({
  releaseAtMs,
  summary,
  dinars,
  onRelease,
  onPayBail,
  onShowResults,
}) => {
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, (releaseAtMs - Date.now()) / 1000)
  );
  const [confirmBailOpen, setConfirmBailOpen] = useState(false);
  const bulbRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    let released = false;
    const updateRemaining = () => {
      const left = Math.max(0, (releaseAtMs - Date.now()) / 1000);
      setRemainingSec(left);
      if (left <= 0 && !released) {
        released = true;
        onRelease();
      }
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 150);
    return () => window.clearInterval(timer);
  }, [releaseAtMs, onRelease]);

  // Subtle swinging light bulb pendulum via direct SVG transform (zero React re-renders/frame)
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const deg = Math.sin(t * 1.45) * 6.5;
      bulbRef.current?.setAttribute('transform', `translate(640, 0) rotate(${deg.toFixed(2)})`);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const bailCost = computeBailCostDa(remainingSec);
  const canAffordBail = bailCost > 0 && dinars >= bailCost;

  return (
    <div
      data-testid="prison-screen"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-hidden bg-[#1E242B]"
    >
      {/* Flat Cartoon Prison Cell Interior SVG (thick black outlines, white / police blue / dark grey palette) */}
      <svg
        viewBox="0 0 1280 720"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        {/* Grey Concrete Back Wall */}
        <rect x="0" y="0" width="1280" height="530" fill="#6B7280" />
        {/* Concrete Block Lines */}
        <g stroke="#4B5563" strokeWidth="3" opacity="0.55">
          {[95, 190, 285, 380, 475].map((y) => (
            <line key={y} x1="0" y1={y} x2="1280" y2={y} />
          ))}
          {[160, 360, 560, 760, 960, 1160].map((x) => (
            <line key={`a${x}`} x1={x} y1="0" x2={x} y2="95" />
          ))}
          {[80, 280, 480, 680, 880, 1080].map((x) => (
            <line key={`b${x}`} x1={x} y1="95" x2={x} y2="190" />
          ))}
          {[160, 360, 560, 760, 960, 1160].map((x) => (
            <line key={`c${x}`} x1={x} y1="190" x2={x} y2="285" />
          ))}
          {[80, 280, 480, 680, 880, 1080].map((x) => (
            <line key={`d${x}`} x1={x} y1="285" x2={x} y2="380" />
          ))}
          {[160, 360, 560, 760, 960, 1160].map((x) => (
            <line key={`e${x}`} x1={x} y1="380" x2={x} y2="475" />
          ))}
        </g>

        {/* Subtle Algerian Police Blue Wall Trim Stripe */}
        <rect x="0" y="425" width="1280" height="28" fill="#11528C" stroke="#111827" strokeWidth="4" />

        {/* Dark Concrete Floor */}
        <polygon points="0,530 1280,530 1280,720 0,720" fill="#374151" stroke="#111827" strokeWidth="5" />
        <line x1="0" y1="600" x2="1280" y2="600" stroke="#1F2937" strokeWidth="3" />

        {/* Barred Window with Night Sky, Moon & Stars */}
        <g transform="translate(860, 85)">
          <rect
            x="0"
            y="0"
            width="230"
            height="175"
            rx="12"
            fill="#0B193D"
            stroke="#111827"
            strokeWidth="7"
          />
          {/* Moon */}
          <circle cx="165" cy="58" r="24" fill="#F8FAFC" />
          <circle cx="176" cy="52" r="20" fill="#0B193D" />
          {/* Stars */}
          {[
            [45, 42, 4],
            [92, 32, 3],
            [68, 86, 3.5],
            [125, 108, 3],
            [38, 128, 3],
            [196, 126, 3.5],
          ].map(([cx, cy, r], idx) => (
            <circle key={idx} cx={cx} cy={cy} r={r} fill="#E0F2FE" />
          ))}
          {/* Heavy Steel Bars */}
          {[46, 92, 138, 184].map((bx) => (
            <rect
              key={bx}
              x={bx - 5}
              y="0"
              width="10"
              height="175"
              fill="#4B5563"
              stroke="#111827"
              strokeWidth="4"
            />
          ))}
          <rect x="0" y="82" width="230" height="11" fill="#4B5563" stroke="#111827" strokeWidth="4" />
        </g>

        {/* Left Steel Prison Door */}
        <g transform="translate(82, 155)">
          <rect x="0" y="0" width="210" height="378" rx="6" fill="#475569" stroke="#111827" strokeWidth="7" />
          <rect x="18" y="18" width="174" height="342" fill="#334155" stroke="#111827" strokeWidth="5" />
          {/* Small barred peep window on door */}
          <rect x="58" y="60" width="94" height="66" rx="6" fill="#0F172A" stroke="#111827" strokeWidth="5" />
          <line x1="89" y1="60" x2="89" y2="126" stroke="#64748B" strokeWidth="6" />
          <line x1="121" y1="60" x2="121" y2="126" stroke="#64748B" strokeWidth="6" />
          {/* Heavy Latch Handle */}
          <rect x="150" y="205" width="32" height="16" rx="4" fill="#94A3B8" stroke="#111827" strokeWidth="4" />
        </g>

        {/* Right Bunk Bed (white sheets, blue blanket, thick cartoon outlines) */}
        <g transform="translate(845, 315)">
          {/* Vertical Posts */}
          <rect x="0" y="0" width="18" height="295" fill="#1F2937" stroke="#111827" strokeWidth="5" />
          <rect x="315" y="0" width="18" height="295" fill="#1F2937" stroke="#111827" strokeWidth="5" />
          {/* Top Bunk */}
          <rect x="14" y="62" width="305" height="28" rx="6" fill="#F8FAFC" stroke="#111827" strokeWidth="5" />
          <rect x="14" y="70" width="160" height="22" rx="4" fill="#1D4ED8" stroke="#111827" strokeWidth="4" />
          <rect x="242" y="42" width="68" height="26" rx="10" fill="#E2E8F0" stroke="#111827" strokeWidth="5" />
          <rect x="12" y="88" width="309" height="14" fill="#374151" stroke="#111827" strokeWidth="5" />
          {/* Bottom Bunk */}
          <rect x="14" y="202" width="305" height="30" rx="6" fill="#F8FAFC" stroke="#111827" strokeWidth="5" />
          <rect x="14" y="210" width="195" height="22" rx="4" fill="#11528C" stroke="#111827" strokeWidth="4" />
          <rect x="244" y="182" width="66" height="26" rx="10" fill="#E2E8F0" stroke="#111827" strokeWidth="5" />
          <rect x="12" y="230" width="309" height="16" fill="#374151" stroke="#111827" strokeWidth="5" />
          {/* Ladder */}
          <line x1="88" y1="90" x2="88" y2="230" stroke="#111827" strokeWidth="8" />
          <line x1="126" y1="90" x2="126" y2="230" stroke="#111827" strokeWidth="8" />
          {[126, 162, 198].map((ly) => (
            <line key={ly} x1="88" y1={ly} x2="126" y2={ly} stroke="#111827" strokeWidth="7" />
          ))}
        </g>

        {/* Swinging Hanging Light Bulb */}
        <g ref={bulbRef} transform="translate(640, 0) rotate(0)">
          <line x1="0" y1="0" x2="0" y2="108" stroke="#111827" strokeWidth="6" />
          {/* Warm cone glow */}
          <polygon points="-24,132 24,132 190,560 -190,560" fill="#FEF08A" opacity="0.11" />
          <rect x="-14" y="104" width="28" height="20" rx="4" fill="#475569" stroke="#111827" strokeWidth="4" />
          <circle cx="0" cy="140" r="22" fill="#FEF9C3" stroke="#111827" strokeWidth="5" />
        </g>
      </svg>

      {/* Foreground Dark Rounded Panel matching StatusModal.tsx with Green Accent */}
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-[92%] max-w-md bg-[#0B1521]/95 border-2 border-slate-600 rounded-xl p-5 sm:p-6 shadow-2xl text-center"
      >
        <div
          dir="rtl"
          className="inline-block px-3 py-1 rounded-full bg-blue-950/90 border border-blue-400/70 text-blue-300 text-xs font-bold tracking-wider mb-2"
        >
          الشرطة · السجن #{summary.timesArrested}
        </div>

        <h2
          dir="rtl"
          className="font-display font-extrabold italic text-3xl sm:text-4xl text-white tracking-wide"
        >
          قف! الشرطة قبضت عليك
        </h2>

        <p dir="rtl" className="mt-1 text-xs sm:text-sm text-slate-300">
          {summary.timesArrested <= 1
            ? 'أول توقيف — مدة الحجز دقيقتان'
            : 'توقيف متكرر — مدة الحجز 3 دقائق'}
        </p>

        {/* Big Real-Time Countdown Timer */}
        <div className="my-4 py-4 px-5 rounded-xl bg-[#071019] border-2 border-[#007A3D] shadow-inner">
          <div className="text-[11px] uppercase tracking-[0.22em] text-emerald-400 font-bold mb-1">
            الوقت المتبقي للإفراج
          </div>
          <div
            data-testid="prison-countdown"
            className="font-mono-num text-5xl sm:text-6xl font-extrabold text-white tracking-wider leading-none"
          >
            {formatCountdown(remainingSec)}
          </div>
        </div>

        {/* Compact Run Stats */}
        <div className="grid grid-cols-3 gap-2 text-center mb-4">
          <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-2">
            <div className="text-[10px] uppercase text-slate-400">المسافة</div>
            <div className="font-mono-num text-sm sm:text-base font-bold text-white">
              {summary.distanceSurvivedM} m
            </div>
          </div>
          <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-2">
            <div className="text-[10px] uppercase text-slate-400">أقصى سرعة</div>
            <div className="font-mono-num text-sm sm:text-base font-bold text-sky-300">
              {summary.topSpeedKmh} km/h
            </div>
          </div>
          <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-2">
            <div className="text-[10px] uppercase text-slate-400">القبض</div>
            <div className="font-mono-num text-sm sm:text-base font-bold text-amber-400">
              {summary.timesArrested}x
            </div>
          </div>
        </div>

        {/* Action Buttons — non-skippable: early release is only possible by paying bail */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-testid="prison-bail-btn"
            disabled={!canAffordBail}
            onClick={() => {
              if (canAffordBail) setConfirmBailOpen(true);
            }}
            className={`w-full py-2.5 rounded-lg font-display font-extrabold italic text-xl tracking-wider border transition ${
              canAffordBail
                ? 'bg-[#007A3D] hover:bg-[#008F48] text-white border-white/70 cursor-pointer'
                : 'bg-slate-800/70 text-slate-500 border-slate-700 cursor-not-allowed'
            }`}
          >
            دفع الكفالة ({bailCost} DA)
          </button>

          {!canAffordBail && bailCost > 0 && (
            <div dir="rtl" className="text-[11px] text-rose-300 font-semibold">
              الرصيد غير كافٍ ({dinars.toLocaleString()} DA / {bailCost} DA)
            </div>
          )}

          <button
            type="button"
            onClick={onShowResults}
            className="w-full py-2 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-slate-200 text-sm font-semibold border border-slate-600 transition cursor-pointer"
          >
            النتائج
          </button>
        </div>
      </div>

      {/* In-App Bail Confirmation Dialog (no window.confirm) */}
      {confirmBailOpen && (
        <div
          data-testid="bail-confirm-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            dir="rtl"
            className="w-full max-w-sm bg-[#0B1521] border-2 border-emerald-500/80 rounded-xl p-5 shadow-2xl text-center"
          >
            <h3 className="font-display font-extrabold text-2xl text-white mb-2">
              تأكيد دفع الكفالة
            </h3>
            <p className="text-sm text-slate-300 mb-3">
              سيتم خصم{' '}
              <span className="font-mono-num font-bold text-amber-300">{bailCost} DA</span> من
              رصيدك (<span className="font-mono-num font-bold text-white">{dinars.toLocaleString()} DA</span>)
              للإفراج الفوري.
            </p>
            <div className="grid grid-cols-2 gap-2.5 mt-4">
              <button
                type="button"
                data-testid="bail-confirm-yes"
                disabled={!canAffordBail}
                onClick={() => {
                  if (!canAffordBail) return;
                  setConfirmBailOpen(false);
                  onPayBail(bailCost);
                }}
                className="py-2.5 rounded-lg bg-[#007A3D] hover:bg-[#008F48] disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold border border-white/60 transition cursor-pointer disabled:cursor-not-allowed"
              >
                تأكيد الدفع
              </button>
              <button
                type="button"
                data-testid="bail-confirm-cancel"
                onClick={() => setConfirmBailOpen(false)}
                className="py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-slate-200 font-semibold border border-slate-600 transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
