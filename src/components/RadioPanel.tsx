import React, { useEffect, useRef, useState } from 'react';
import {
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { radioEngine, type RadioState } from '../game/radio';

interface RadioPanelProps {
  onClose: () => void;
}

export const RadioPanel: React.FC<RadioPanelProps> = ({ onClose }) => {
  const [radio, setRadio] = useState<RadioState>(() => radioEngine.getState());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return radioEngine.subscribe(setRadio);
  }, []);

  const currentTrack = radio.tracks[radio.currentIndex] ?? null;

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      radioEngine.addLocalFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div
      className="pointer-events-auto w-[290px] sm:w-[336px] bg-[#0B121C]/95 border border-slate-700/90 rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.65)] p-3.5 text-slate-100"
      role="region"
      aria-label="In-game Radio"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Music className="w-4 h-4 text-emerald-400" />
          <span className="font-display font-bold tracking-wider text-base uppercase">Radio</span>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,audio/mpeg,audio/*"
            multiple
            onChange={handleFilesSelected}
            className="hidden"
          />
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              fileInputRef.current?.click();
            }}
            className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Add MP3</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close radio"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="w-7 h-7 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Now Playing Title */}
      <div className="mt-2.5 bg-[#121B28] border border-slate-800 rounded-lg px-3 py-2">
        <div className="text-[10px] uppercase tracking-widest text-slate-400 font-semibold">
          Now Playing
        </div>
        <div className="text-sm font-semibold text-white truncate mt-0.5">
          {currentTrack ? currentTrack.title : 'No track loaded'}
        </div>
      </div>

      {/* Transport + Volume Controls */}
      <div className="mt-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Previous track"
            disabled={radio.tracks.length === 0}
            onClick={(e) => {
              e.currentTarget.blur();
              radioEngine.prevTrack();
            }}
            className="w-9 h-9 rounded-lg bg-[#141F2E] hover:bg-[#1C2C40] disabled:opacity-40 border border-slate-700 flex items-center justify-center text-white transition cursor-pointer disabled:cursor-not-allowed"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={radio.isPlaying ? 'Pause radio' : 'Play radio'}
            disabled={radio.tracks.length === 0}
            onClick={(e) => {
              e.currentTarget.blur();
              radioEngine.togglePlay();
            }}
            className="w-10 h-9 rounded-lg bg-[#007A3D] hover:bg-[#008F48] disabled:opacity-40 border border-emerald-400/50 flex items-center justify-center text-white transition cursor-pointer disabled:cursor-not-allowed"
          >
            {radio.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Next track"
            disabled={radio.tracks.length === 0}
            onClick={(e) => {
              e.currentTarget.blur();
              radioEngine.nextTrack();
            }}
            className="w-9 h-9 rounded-lg bg-[#141F2E] hover:bg-[#1C2C40] disabled:opacity-40 border border-slate-700 flex items-center justify-center text-white transition cursor-pointer disabled:cursor-not-allowed"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        {/* Volume Slider */}
        <div className="flex items-center gap-1.5 flex-1">
          <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="range"
            aria-label="Radio volume"
            min={0}
            max={1}
            step={0.05}
            value={radio.volume}
            onChange={(e) => radioEngine.setVolume(parseFloat(e.target.value))}
            className="w-full accent-emerald-400 cursor-pointer h-1.5"
          />
        </div>
      </div>

      {/* Playlist / Empty State */}
      <div className="mt-3 border-t border-slate-800 pt-2.5">
        {radio.tracks.length === 0 ? (
          <div className="py-3 px-2 text-center bg-[#101824] rounded-lg border border-dashed border-slate-700/80">
            <p className="text-xs text-slate-300 font-medium">Your playlist is empty</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Select MP3 files from your device to play while racing.
            </p>
          </div>
        ) : (
          <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5">
            {radio.tracks.map((track, idx) => {
              const active = idx === radio.currentIndex;
              return (
                <div
                  key={track.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition ${
                    active
                      ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
                      : 'bg-[#111A27] border border-transparent hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      radioEngine.playIndex(idx);
                    }}
                    className="flex-1 text-left truncate font-medium cursor-pointer"
                  >
                    {idx + 1}. {track.title}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Remove ${track.title}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      radioEngine.removeTrack(track.id);
                    }}
                    className="text-slate-400 hover:text-rose-400 p-0.5 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
