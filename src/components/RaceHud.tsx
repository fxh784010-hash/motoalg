import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Pause,
  Radio,
  Siren,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { POLICE_VIGNETTE_RANGE_M } from '../game/policeChase';
import { radioEngine } from '../game/radio';
import type { HudControlId, HudLayoutConfig } from '../game/hudLayout';
import type { HudSnapshot, InputState } from '../game/types';
import type { ConnectionStatus } from '../multiplayer/client';
import { RadioPanel } from './RadioPanel';
import { ServerStatusDot } from './ServerStatusDot';
import { SpeedometerDial } from './SpeedometerDial';

interface RaceHudProps {
  hud: HudSnapshot;
  muted: boolean;
  mpConnStatus: ConnectionStatus;
  hudLayout?: HudLayoutConfig;
  onPause: () => void;
  onOpenAudio: () => void;
  onToggleMute: () => void;
  onToggleSiren?: () => void;
  onToggleFullscreen: () => void;
  onAnalogControl: (
    patch: Partial<Pick<InputState, 'throttle' | 'brakePressure' | 'steerAxis' | 'wheelieHeld'>>
  ) => void;
}

function formatPlace(pos: number): string {
  if (pos === 1) return '1ST';
  if (pos === 2) return '2ND';
  if (pos === 3) return '3RD';
  return `${pos}TH`;
}

export const RaceHud: React.FC<RaceHudProps> = ({
  hud,
  muted,
  mpConnStatus,
  hudLayout,
  onPause,
  onOpenAudio,
  onToggleMute,
  onToggleSiren,
  onToggleFullscreen,
  onAnalogControl,
}) => {
  const [radioOpen, setRadioOpen] = useState(false);
  const [radioPlaying, setRadioPlaying] = useState(false);

  // Interactive visual control states for smooth cockpit animation
  const [steerAxis, setSteerAxis] = useState(0);
  const [throttleVal, setThrottleVal] = useState(0);
  const [brakeVal, setBrakeVal] = useState(0);
  const [wheelieActive, setWheelieActive] = useState(false);

  const steerRef = useRef<HTMLDivElement | null>(null);
  const steerPointerId = useRef<number | null>(null);
  const throttlePointerId = useRef<number | null>(null);
  const brakePointerId = useRef<number | null>(null);
  const wheeliePointerId = useRef<number | null>(null);

  useEffect(() => {
    return radioEngine.subscribe((s) => setRadioPlaying(s.isPlaying));
  }, []);

  useEffect(() => {
    return () => {
      onAnalogControl({ throttle: 0, brakePressure: 0, steerAxis: 0, wheelieHeld: false });
    };
  }, [onAnalogControl]);

  const progressPct = Math.min(100, Math.max(0, (hud.distanceM / hud.raceLengthM) * 100));

  // Virtual Handlebar / Steering Wheel Pointer Handlers
  const computeSteerFromPointer = (clientX: number) => {
    const el = steerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const dx = clientX - cx;
    const maxTravel = Math.max(24, rect.width * 0.36);
    const axis = Math.max(-1, Math.min(1, dx / maxTravel));
    setSteerAxis(axis);
    onAnalogControl({ steerAxis: axis });
  };

  const handleSteerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    steerPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    computeSteerFromPointer(e.clientX);
  };

  const handleSteerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerId.current !== e.pointerId) return;
    computeSteerFromPointer(e.clientX);
  };

  const handleSteerRelease = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerId.current !== e.pointerId) return;
    steerPointerId.current = null;
    setSteerAxis(0);
    onAnalogControl({ steerAxis: 0 });
  };

  // Progressive Analog Accelerator Throttle Pedal Handlers (0.28..1.0 vertical drag + progressive physics ramp)
  const computeThrottleFromPointer = (el: HTMLButtonElement, clientY: number) => {
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    const val = Math.max(0.28, Math.min(1, 0.28 + ratio * 0.72));
    setThrottleVal(val);
    onAnalogControl({ throttle: val });
  };

  const handleThrottleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    throttlePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    computeThrottleFromPointer(e.currentTarget, e.clientY);
  };

  const handleThrottleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (throttlePointerId.current !== e.pointerId) return;
    computeThrottleFromPointer(e.currentTarget, e.clientY);
  };

  const handleThrottleRelease = () => {
    throttlePointerId.current = null;
    setThrottleVal(0);
    onAnalogControl({ throttle: 0 });
  };

  // Progressive Red Motorcycle Brake Control Handlers (0.30..1.0 vertical drag + progressive physics ramp)
  const computeBrakeFromPointer = (el: HTMLButtonElement, clientY: number) => {
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    const val = Math.max(0.32, Math.min(1, 0.32 + ratio * 0.68));
    setBrakeVal(val);
    onAnalogControl({ brakePressure: val });
  };

  const handleBrakeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    brakePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    computeBrakeFromPointer(e.currentTarget, e.clientY);
  };

  const handleBrakeMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (brakePointerId.current !== e.pointerId) return;
    computeBrakeFromPointer(e.currentTarget, e.clientY);
  };

  const handleBrakeRelease = () => {
    brakePointerId.current = null;
    setBrakeVal(0);
    onAnalogControl({ brakePressure: 0 });
  };

  // Wheelie Stickman Button Handlers
  const handleWheelieDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    wheeliePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setWheelieActive(true);
    onAnalogControl({ wheelieHeld: true });
  };

  const handleWheelieRelease = () => {
    wheeliePointerId.current = null;
    setWheelieActive(false);
    onAnalogControl({ wheelieHeld: false });
  };

  const handlebarAngle = steerAxis * 36;
  const isChase = Boolean(hud.isPoliceChase);
  const isSirenIncoming = hud.policeEventPhase === 'siren_incoming';
  const showPoliceUi = isChase || isSirenIncoming;
  const policeDistM = hud.policeDistanceM ?? 99;
  const showVignette =
    (isChase && (policeDistM <= POLICE_VIGNETTE_RANGE_M || hud.arrestPhase === 'arresting')) ||
    isSirenIncoming;
  const isArresting = isChase && hud.arrestPhase === 'arresting';
  const useCustomLayout = Boolean(hudLayout?.customized);
  const customStyle = (id: HudControlId, extraTransform = ''): React.CSSProperties | undefined => {
    if (!useCustomLayout || !hudLayout) return undefined;
    const c = hudLayout.controls[id];
    return {
      position: 'fixed',
      left: `${c.xPct}%`,
      top: `${c.yPct}%`,
      opacity: c.opacity,
      transform: `translate(-50%, -50%) scale(${c.scale})${extraTransform ? ` ${extraTransform}` : ''}`,
      zIndex: 25,
    };
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Lightweight Flashing Blue Screen Edge Vignette when police vans are close */}
      {showVignette && (
        <div
          className="fixed inset-0 pointer-events-none z-10 animate-pulse"
          style={{
            background: isArresting
              ? 'radial-gradient(ellipse at center, rgba(37,99,235,0) 42%, rgba(37,99,235,0.52) 100%)'
              : 'radial-gradient(ellipse at center, rgba(59,130,246,0) 52%, rgba(59,130,246,0.34) 100%)',
          }}
        />
      )}

      {/* Top Perimeter Dashboard */}
      <div className="relative z-20 flex items-start justify-between gap-3">
        {/* Top-Left Telemetry & Minimal Icon Utility Bar */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-[#0A1019]/90 border border-slate-700/80 rounded-lg px-3 py-1.5 shadow-xl flex items-baseline gap-1.5">
              <span
                data-testid="hud-position"
                className="font-display font-extrabold italic text-2xl sm:text-3xl text-amber-400 leading-none"
              >
                {formatPlace(hud.position)}
              </span>
              <span className="text-xs text-slate-400 font-mono-num">/ {hud.totalRacers}</span>
            </div>

            <div className="bg-[#0A1019]/90 border border-slate-700/80 rounded-lg px-3 py-1.5 shadow-xl min-w-[146px] sm:min-w-[196px]">
              <div className="flex items-center justify-between gap-3 text-[11px] sm:text-xs font-mono-num text-slate-200 mb-1">
                <span data-testid="hud-distance">
                  {hud.distanceM} / {hud.raceLengthM} m
                </span>
                <span data-testid="hud-timer" className="text-slate-300">
                  {hud.timeSec.toFixed(1)}s
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-400" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            {showPoliceUi && (
              <div
                data-testid="police-distance-alert"
                className={`bg-[#0B1521]/92 border-2 rounded-lg px-3 py-1.5 shadow-xl flex items-center gap-2 ${
                  hud.policeAlertActive || isSirenIncoming
                    ? 'border-blue-400 animate-pulse text-blue-300'
                    : 'border-slate-700/80 text-slate-200'
                }`}
              >
                <span
                  dir="rtl"
                  className="font-display font-extrabold text-sm sm:text-base tracking-wide whitespace-nowrap"
                >
                  {isSirenIncoming ? '🚨 صوت صفارة الشرطة' : `🚨 الشرطة خلفك ${policeDistM} م`}
                </span>
              </div>
            )}
          </div>

          {/* Minimal Dashboard Utility Icons */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setRadioOpen((prev) => !prev);
              }}
              aria-label="Toggle radio"
              aria-expanded={radioOpen}
              tabIndex={-1}
              style={customStyle('radio')}
              className={`h-9 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold tracking-wide transition cursor-pointer ${
                radioOpen || radioPlaying
                  ? 'bg-emerald-950/90 border-emerald-400/75 text-emerald-300'
                  : 'bg-[#0A1019]/88 hover:bg-[#131E2E] border-slate-700/80 text-slate-100'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>RADIO</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenAudio();
              }}
              aria-label="Audio settings"
              tabIndex={-1}
              className="w-9 h-9 rounded-lg bg-[#0A1019]/88 hover:bg-[#131E2E] border border-slate-700/80 flex items-center justify-center text-emerald-400 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              tabIndex={-1}
              className="w-9 h-9 rounded-lg bg-[#0A1019]/88 hover:bg-[#131E2E] border border-slate-700/80 flex items-center justify-center text-white cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {showPoliceUi && onToggleSiren && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleSiren();
                }}
                aria-label={hud.sirenMuted ? 'Enable siren' : 'Mute siren'}
                tabIndex={-1}
                className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition ${
                  hud.sirenMuted
                    ? 'bg-[#0A1019]/88 border-slate-700/80 text-slate-500'
                    : 'bg-blue-950/90 border-blue-400/80 text-blue-300'
                }`}
              >
                <Siren className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause race"
              tabIndex={-1}
              style={customStyle('pause')}
              className="w-9 h-9 rounded-lg bg-[#0A1019]/88 hover:bg-[#131E2E] border border-slate-700/80 flex items-center justify-center text-white cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              aria-label="Toggle fullscreen"
              tabIndex={-1}
              className="hidden sm:flex w-9 h-9 rounded-lg bg-[#0A1019]/88 hover:bg-[#131E2E] border border-slate-700/80 items-center justify-center text-white cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>

          {radioOpen && (
            <div className="mt-1">
              <RadioPanel onClose={() => setRadioOpen(false)} />
            </div>
          )}
        </div>

        {/* Center-Top Active Callout / Online Arrest Notice / Arrest Banner */}
        <div className="mt-2 flex flex-col items-center gap-2 pointer-events-none">
          {hud.noticeText && (
            <div
              dir="rtl"
              data-testid="race-notice-toast"
              className="px-4 py-1.5 rounded-lg bg-[#0B1521]/92 border border-blue-400/80 text-white text-sm sm:text-base font-bold shadow-xl whitespace-nowrap"
            >
              {hud.noticeText}
            </div>
          )}
          {isArresting ? (
            <div className="px-5 py-2.5 rounded-xl bg-[#0B1521]/92 border-2 border-blue-400 shadow-2xl animate-pulse">
              <span
                dir="rtl"
                className="font-display font-extrabold text-2xl sm:text-4xl tracking-wide text-white"
              >
                قف! الشرطة قبضت عليك
              </span>
            </div>
          ) : hud.calloutText ? (
            <span className="font-display font-extrabold italic text-3xl sm:text-4xl tracking-wider text-amber-300 hud-text-outline">
              {hud.calloutText}
            </span>
          ) : null}
        </div>

        {/* Upper-Right Live Corner Server Dot + Realistic Circular Speedometer */}
        <div className="shrink-0 flex items-start gap-2">
          <ServerStatusDot status={mpConnStatus} compact />
          <div style={customStyle('speedometer')}>
            <SpeedometerDial speedKmh={hud.speedKmh} maxDialKmh={hud.maxDialKmh} />
          </div>
        </div>
      </div>

      {/* Bottom Commercial Dark Cockpit Controls */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Virtual Motorcycle Handlebar Steering + Red Progressive Brake Control */}
        <div className="pointer-events-auto flex items-end gap-3 sm:gap-4">
          {/* Virtual Steering Handlebar */}
          <div
            ref={steerRef}
            role="slider"
            aria-label="Motorcycle handlebar steering"
            aria-valuemin={-100}
            aria-valuemax={100}
            aria-valuenow={Math.round(steerAxis * 100)}
            onPointerDown={handleSteerDown}
            onPointerMove={handleSteerMove}
            onPointerUp={handleSteerRelease}
            onPointerCancel={handleSteerRelease}
            style={customStyle('steer')}
            className="touch-control relative w-[116px] h-[116px] sm:w-[134px] sm:h-[134px] rounded-full bg-[#0B111A]/92 border-2 border-slate-600/80 shadow-[0_10px_28px_rgba(0,0,0,0.65)] flex items-center justify-center cursor-grab active:cursor-grabbing"
          >
            <svg viewBox="0 0 120 120" className="w-full h-full pointer-events-none">
              <defs>
                <radialGradient id="steerBezel" cx="50%" cy="42%" r="54%">
                  <stop offset="0%" stopColor="#1B2432" />
                  <stop offset="100%" stopColor="#090E15" />
                </radialGradient>
                <linearGradient id="barMetal" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#94A3B8" />
                  <stop offset="50%" stopColor="#E2E8F0" />
                  <stop offset="100%" stopColor="#64748B" />
                </linearGradient>
              </defs>

              <circle cx="60" cy="60" r="54" fill="url(#steerBezel)" stroke="#334155" strokeWidth="1.5" />

              {/* Left / Right Turn Indicator Arcs */}
              <path
                d="M 18 60 A 42 42 0 0 1 42 22"
                fill="none"
                stroke={steerAxis < -0.1 ? '#38BDF8' : '#334155'}
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <path
                d="M 102 60 A 42 42 0 0 0 78 22"
                fill="none"
                stroke={steerAxis > 0.1 ? '#38BDF8' : '#334155'}
                strokeWidth="3.5"
                strokeLinecap="round"
              />

              {/* Rotating Motorcycle Handlebar & Grips */}
              <g transform={`rotate(${handlebarAngle} 60 62)`}>
                {/* Fork Triple-Clamp Center Stem */}
                <circle cx="60" cy="62" r="11" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
                <circle cx="60" cy="62" r="4" fill="#E2E8F0" />

                {/* Sculpted Bar Tube */}
                <path
                  d="M 22 52 Q 42 48 60 58 Q 78 48 98 52"
                  fill="none"
                  stroke="url(#barMetal)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />

                {/* Left & Right Rubber Textured Grips */}
                <rect x="11" y="45" width="18" height="11" rx="4" fill="#0F172A" stroke="#475569" strokeWidth="1.2" transform="rotate(-12 20 50)" />
                <rect x="91" y="45" width="18" height="11" rx="4" fill="#0F172A" stroke="#475569" strokeWidth="1.2" transform="rotate(12 100 50)" />

                {/* Brake & Clutch Lever Silhouettes */}
                <path d="M 24 58 L 15 64" stroke="#CBD5E1" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M 96 58 L 105 64" stroke="#CBD5E1" strokeWidth="2.4" strokeLinecap="round" />
              </g>

              <text
                x="60"
                y="102"
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="8.5"
                fontWeight="700"
                letterSpacing="1.6"
              >
                ◀ STEER ▶
              </text>
            </svg>
          </div>

          {/* Realistic Red Progressive Motorcycle Brake Control */}
          <button
            type="button"
            aria-label="Brake"
            onPointerDown={handleBrakeDown}
            onPointerMove={handleBrakeMove}
            onPointerUp={handleBrakeRelease}
            onPointerCancel={handleBrakeRelease}
            className="touch-control relative w-[86px] h-[82px] sm:w-[98px] sm:h-[92px] rounded-xl bg-gradient-to-b from-[#3A1118] to-[#1A080C] border-2 border-rose-500/80 shadow-[0_8px_22px_rgba(0,0,0,0.6)] flex flex-col items-center justify-between py-2 px-2 transition-transform cursor-pointer"
            style={{
              ...customStyle(
                'brake',
                brakeVal > 0 ? `translateY(2px) scale(${0.99 - brakeVal * 0.03})` : 'translateY(0)'
              ),
              ...(useCustomLayout
                ? {}
                : {
                    transform:
                      brakeVal > 0 ? `translateY(2px) scale(${0.99 - brakeVal * 0.03})` : 'translateY(0) scale(1)',
                  }),
              boxShadow:
                brakeVal > 0
                  ? '0 0 22px rgba(244, 63, 94, 0.55), inset 0 2px 8px rgba(0,0,0,0.6)'
                  : '0 8px 22px rgba(0,0,0,0.6)',
            }}
          >
            <div className="w-full h-1 rounded-full bg-rose-950/90 overflow-hidden">
              <div
                className="h-full bg-rose-400"
                style={{ width: `${Math.round(brakeVal * 100)}%` }}
              />
            </div>
            <svg viewBox="0 0 80 44" className="w-16 h-9 pointer-events-none">
              <rect x="8" y="8" width="64" height="26" rx="6" fill="#B91C1C" stroke="#FCA5A5" strokeWidth="1.5" />
              <line x1="18" y1="14" x2="62" y2="14" stroke="#450A0A" strokeWidth="3" strokeLinecap="round" />
              <line x1="18" y1="21" x2="62" y2="21" stroke="#450A0A" strokeWidth="3" strokeLinecap="round" />
              <line x1="18" y1="28" x2="62" y2="28" stroke="#450A0A" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <span className="text-[11px] font-display font-bold tracking-widest text-rose-200 leading-none">
              BRAKE
            </span>
          </button>
        </div>

        {/* Bottom-Right: Illustrated Stickman Wheelie Button + Large Realistic Accelerator Throttle Pedal */}
        <div className="pointer-events-auto flex items-end gap-3 sm:gap-4">
          {/* Illustrated Stickman-on-Motorcycle Wheelie Button */}
          <button
            type="button"
            aria-label="Wheelie"
            onPointerDown={handleWheelieDown}
            onPointerUp={handleWheelieRelease}
            onPointerCancel={handleWheelieRelease}
            className={`touch-control relative w-[88px] h-[82px] sm:w-[98px] sm:h-[90px] rounded-xl border-2 flex flex-col items-center justify-center transition-transform cursor-pointer ${
              wheelieActive
                ? 'bg-gradient-to-b from-amber-500/35 to-[#1E1608] border-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.55)]'
                : 'bg-gradient-to-b from-[#161F2D] to-[#0B1018] border-amber-400/75 shadow-[0_8px_22px_rgba(0,0,0,0.6)]'
            }`}
            style={{
              ...customStyle(
                'wheelie',
                wheelieActive ? 'translateY(2px) scale(0.96)' : 'translateY(0)'
              ),
              ...(useCustomLayout
                ? {}
                : {
                    transform: wheelieActive ? 'translateY(2px) scale(0.96)' : 'translateY(0) scale(1)',
                  }),
            }}
          >
            <svg viewBox="0 0 84 56" className="w-16 h-11 pointer-events-none">
              {/* Road baseline */}
              <line x1="8" y1="50" x2="76" y2="50" stroke="#475569" strokeWidth="2" strokeLinecap="round" />
              {/* Rear Wheel grounded + Front Wheel lifted high */}
              <circle cx="24" cy="42" r="7.5" fill="none" stroke="#F8FAFC" strokeWidth="2.8" />
              <circle cx="64" cy="20" r="7.2" fill="none" stroke="#FBBF24" strokeWidth="2.8" />
              {/* Motorcycle Frame & Forks at Wheelie Angle */}
              <path
                d="M 24 42 L 42 30 L 56 23 L 64 20 M 42 30 L 32 28 L 24 42"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Stickman Rider performing Wheelie (Head, Lean-back Torso, Arms gripping bars, Leg on peg) */}
              <circle cx="35" cy="11" r="4.2" fill="#F8FAFC" />
              <path
                d="M 35 16 L 34 28 L 41 34 L 38 40 M 35 20 L 51 22"
                fill="none"
                stroke="#F8FAFC"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-[11px] font-display font-extrabold italic tracking-widest text-amber-300 leading-none">
              WHEELIE
            </span>
          </button>

          {/* Large Realistic Motorcycle Accelerator Throttle Pedal */}
          <button
            type="button"
            aria-label="Accelerate"
            onPointerDown={handleThrottleDown}
            onPointerMove={handleThrottleMove}
            onPointerUp={handleThrottleRelease}
            onPointerCancel={handleThrottleRelease}
            className="touch-control relative w-[90px] h-[120px] sm:w-[104px] sm:h-[136px] rounded-2xl bg-gradient-to-b from-[#1D2634] to-[#0B1018] border-2 border-emerald-400/85 shadow-[0_12px_28px_rgba(0,0,0,0.68)] flex flex-col items-center justify-between py-2.5 px-2 transition-transform cursor-pointer"
            style={{
              ...customStyle(
                'gas',
                throttleVal > 0
                  ? `perspective(260px) rotateX(${Math.round(throttleVal * 16)}deg) scale(0.97)`
                  : 'perspective(260px) rotateX(0deg)'
              ),
              ...(useCustomLayout
                ? {}
                : {
                    transform:
                      throttleVal > 0
                        ? `perspective(260px) rotateX(${Math.round(throttleVal * 16)}deg) scale(0.97)`
                        : 'perspective(260px) rotateX(0deg) scale(1)',
                  }),
              boxShadow:
                throttleVal > 0
                  ? '0 0 26px rgba(16, 185, 129, 0.52), inset 0 3px 10px rgba(0,0,0,0.6)'
                  : '0 12px 28px rgba(0,0,0,0.68)',
            }}
          >
            {/* Throttle Intensity LED Strip */}
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-lime-300 transition-opacity"
                style={{ width: `${Math.round(throttleVal * 100)}%` }}
              />
            </div>

            {/* Illustrated Ribbed Metallic Motorcycle Throttle Pedal */}
            <svg viewBox="0 0 64 84" className="w-14 h-20 pointer-events-none">
              <defs>
                <linearGradient id="pedalPlate" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#64748B" />
                  <stop offset="50%" stopColor="#334155" />
                  <stop offset="100%" stopColor="#1E293B" />
                </linearGradient>
              </defs>
              {/* Pedal Outer Machined Plate */}
              <path
                d="M 14 4 L 50 4 L 54 78 L 10 78 Z"
                fill="url(#pedalPlate)"
                stroke="#94A3B8"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              {/* Anti-slip Rubber Grip Ribs */}
              {[14, 24, 34, 44, 54, 64].map((ry) => (
                <rect
                  key={ry}
                  x="16"
                  y={ry}
                  width="32"
                  height="5"
                  rx="2.5"
                  fill={throttleVal > 0 ? '#10B981' : '#0F172A'}
                  opacity={throttleVal > 0 ? 0.85 : 0.9}
                />
              ))}
              {/* Lower Pivot Pin */}
              <circle cx="32" cy="74" r="3" fill="#CBD5E1" />
            </svg>

            <span className="font-display font-extrabold italic text-base sm:text-lg tracking-widest text-emerald-300 leading-none">
              GAS
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
