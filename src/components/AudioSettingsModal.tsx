import React, { useEffect, useState } from 'react';
import {
  Flame,
  Gauge,
  LayoutGrid,
  Power,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { audioEngine, type AudioSystemStatus } from '../game/audio';
import {
  AUDIO_PROFILE_LIST,
  AUDIO_PROFILES,
  AUDIO_SLOT_LABELS,
  resolveAudioProfileId,
} from '../game/audioProfiles';
import type { AudioProfileId, AudioVolumeSettings, BikeModelId } from '../game/types';

interface AudioSettingsModalProps {
  selectedBike: BikeModelId;
  muted: boolean;
  settings: AudioVolumeSettings;
  lowQuality: boolean;
  helmetEnabled: boolean;
  onToggleLowQuality: () => void;
  onToggleHelmet: () => void;
  onOpenHudEditor: () => void;
  onToggleMute: () => void;
  onChangeSettings: (patch: Partial<AudioVolumeSettings>) => void;
  onClose: () => void;
}

export const AudioSettingsModal: React.FC<AudioSettingsModalProps> = ({
  selectedBike,
  muted,
  settings,
  lowQuality,
  helmetEnabled,
  onToggleLowQuality,
  onToggleHelmet,
  onOpenHudEditor,
  onToggleMute,
  onChangeSettings,
  onClose,
}) => {
  const [status, setStatus] = useState<AudioSystemStatus>(() => audioEngine.getStatusSnapshot());
  const [inspectProfile, setInspectProfile] = useState<AudioProfileId>(() =>
    resolveAudioProfileId(selectedBike, settings.profileOverride)
  );
  const [showSlots, setShowSlots] = useState(false);

  useEffect(() => {
    audioEngine.unlock();
    return audioEngine.subscribe(setStatus);
  }, []);

  const inspected = AUDIO_PROFILES[inspectProfile];
  const wavCount = status.decodedUrls.length;

  const sliders: {
    key: keyof Omit<AudioVolumeSettings, 'profileOverride'>;
    label: string;
    value: number;
  }[] = [
    { key: 'master', label: 'Master Volume', value: settings.master },
    { key: 'engine', label: 'Engine (Idle / Accel / RPM)', value: settings.engine },
    { key: 'exhaustPops', label: 'Exhaust Pops', value: settings.exhaustPops },
    { key: 'startupShutdown', label: 'Startup & Shutdown', value: settings.startupShutdown },
    { key: 'effects', label: 'Effects & Landings', value: settings.effects },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Motorcycle Audio Settings"
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[#0B121C] border-2 border-slate-700 rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.8)] p-4 sm:p-5 text-slate-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="font-display font-extrabold italic text-2xl tracking-wide text-white leading-none">
                MOTORCYCLE AUDIO
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                4 Independent Engine Profiles · {wavCount}/3 WAV SFX Loaded
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute all audio' : 'Mute all audio'}
              className={`h-9 px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                muted
                  ? 'bg-rose-950/80 border-rose-500/70 text-rose-200'
                  : 'bg-[#121D2D] border-slate-600 text-slate-100 hover:bg-[#1A283D]'
              }`}
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
              <span>{muted ? 'MUTED' : 'ACTIVE'}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onClose();
              }}
              aria-label="Close audio settings"
              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Master & Individual Volume Sliders */}
        <div className="mt-4 space-y-2.5 bg-[#101926] border border-slate-800 rounded-xl p-3.5">
          {sliders.map((s) => (
            <label key={s.key} className="block">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className={s.key === 'master' ? 'font-bold text-white' : 'text-slate-300 font-medium'}>
                  {s.label}
                </span>
                <span className="font-mono-num text-emerald-400 font-bold">
                  {Math.round(s.value * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label={s.label}
                min={0}
                max={1}
                step={0.05}
                value={s.value}
                onChange={(e) => onChangeSettings({ [s.key]: parseFloat(e.target.value) })}
                className="w-full accent-emerald-400 cursor-pointer h-1.5"
              />
            </label>
          ))}
        </div>

        {/* Controls & Graphics */}
        <div className="mt-3 bg-[#101926] border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenHudEditor();
            }}
            className="h-10 px-3.5 rounded-lg bg-[#152438] hover:bg-[#1C304A] border border-sky-400/70 text-sky-200 text-xs font-bold flex items-center gap-2 cursor-pointer transition"
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Customize HUD</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="settings-helmet-toggle"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHelmet();
            }}
            aria-pressed={helmetEnabled}
            className={`h-10 px-3.5 rounded-lg border text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
              helmetEnabled
                ? 'bg-emerald-950/85 border-emerald-400 text-emerald-200'
                : 'bg-[#0C141F] border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            <span>Helmet: {helmetEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLowQuality();
            }}
            aria-pressed={lowQuality}
            className={`h-10 px-3.5 rounded-lg border text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
              lowQuality
                ? 'bg-emerald-950/85 border-emerald-400 text-emerald-200'
                : 'bg-[#0C141F] border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            <span>Low Graphics (60 FPS): {lowQuality ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        {/* Engine Profile Selector & Sound Test Bench */}
        <div className="mt-4 bg-[#101926] border border-slate-800 rounded-xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Active Engine Sound Profile
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeSettings({ profileOverride: 'auto' });
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition ${
                settings.profileOverride === 'auto'
                  ? 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                  : 'bg-[#141F2E] border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              Auto (Match Bike)
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AUDIO_PROFILE_LIST.map((profile) => {
              const isSelectedOverride = settings.profileOverride === profile.id;
              const isInspected = inspectProfile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setInspectProfile(profile.id);
                    onChangeSettings({ profileOverride: profile.id });
                  }}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition ${
                    isSelectedOverride || isInspected
                      ? 'bg-[#152438] border-sky-400 text-white'
                      : 'bg-[#0C141F] border-slate-700/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-bold italic text-base text-white">
                      {profile.displayName}
                    </span>
                    {isSelectedOverride && (
                      <span className="text-[10px] font-bold uppercase text-emerald-400">ON</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    {profile.characterSummary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Interactive Test Bench for Selected Profile */}
          <div className="mt-3 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-semibold text-slate-200">
                Audition: <span className="text-amber-300">{inspected.displayName}</span>
              </span>
              <span className="text-[11px] text-slate-400">{status.lastEvent}</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  audioEngine.previewProfileAction(inspectProfile, 'start');
                }}
                className="py-2 px-2.5 rounded-lg bg-[#007A3D] hover:bg-[#008F48] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Start / Idle</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  audioEngine.previewProfileAction(inspectProfile, 'rev');
                }}
                className="py-2 px-2.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Gauge className="w-3.5 h-3.5" />
                <span>Accel / High RPM</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  audioEngine.previewProfileAction(inspectProfile, 'decel_pop');
                }}
                className="py-2 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Decel + Pop</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  audioEngine.previewProfileAction(inspectProfile, 'shutdown');
                }}
                className="py-2 px-2.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Shutdown</span>
              </button>
            </div>
          </div>
        </div>

        {/* Dedicated Per-Motorcycle Audio Asset Slots Disclosure */}
        <div className="mt-3">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setShowSlots((prev) => !prev);
            }}
            aria-expanded={showSlots}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#101926] border border-slate-800 hover:border-slate-700 text-xs text-slate-300 cursor-pointer"
          >
            <span>{inspected.displayName} Audio Asset Slots (Temporary WAV SFX)</span>
            <span className="text-sky-400 font-semibold">{showSlots ? 'Hide' : 'Inspect'}</span>
          </button>

          {showSlots && (
            <div className="mt-2 bg-[#0D1520] border border-slate-800 rounded-lg p-3 space-y-1.5">
              <p className="text-[11px] text-amber-300/90 mb-2">
                {inspected.placeholderNotice}. Ready to swap per-slot recordings without changing game code.
              </p>
              {AUDIO_SLOT_LABELS.map(({ key, label }) => {
                const slot = inspected.slots[key];
                const isLoaded = status.decodedUrls.includes(slot.url);
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-slate-800/70 last:border-0"
                  >
                    <span className="text-slate-200 font-medium">{label}</span>
                    <span className="text-slate-400 truncate max-w-[230px]">
                      {slot.placeholderSourceLabel}
                      {isLoaded ? ' · Ready' : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
