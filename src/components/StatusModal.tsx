import React from 'react';
import { formatPrisonShort } from '../game/policeChase';
import { getBikeSpec } from '../game/storage';
import type { ChaseRunSummary, RunSummary } from '../game/types';

interface StatusModalProps {
  mode: 'paused' | 'victory' | 'chase_results';
  isMultiplayer?: boolean;
  summary: RunSummary | null;
  chaseSummary?: ChaseRunSummary | null;
  prisonRemainingSec?: number;
  onResume?: () => void;
  onBackToPrison?: () => void;
  onRestart: () => void;
  onOpenAudio: () => void;
  onOpenGarage: () => void;
  onMainMenu: () => void;
}

function formatPlace(pos: number): string {
  if (pos === 1) return '1ST PLACE';
  if (pos === 2) return '2ND PLACE';
  if (pos === 3) return '3RD PLACE';
  return `${pos}TH PLACE`;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  mode,
  isMultiplayer = false,
  summary,
  chaseSummary,
  prisonRemainingSec = 0,
  onResume,
  onBackToPrison,
  onRestart,
  onOpenAudio,
  onOpenGarage,
  onMainMenu,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-[#0B1521] border-2 border-slate-600 rounded-xl p-6 shadow-2xl text-center"
      >
        {mode === 'paused' ? (
          <>
            <h2 className="font-display font-extrabold italic text-4xl text-white tracking-wide">
              {isMultiplayer ? 'ONLINE MATCH MENU' : 'RACE PAUSED'}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {isMultiplayer
                ? 'Live multiplayer race continues in real time'
                : 'FX MOTO ALGERIA · FX HAMZA'}
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-3 rounded-lg bg-[#007A3D] hover:bg-[#008F48] text-white font-display font-extrabold italic text-2xl tracking-wider border border-white/70 transition cursor-pointer"
              >
                RESUME
              </button>
              {!isMultiplayer && (
                <button
                  type="button"
                  onClick={onRestart}
                  className="w-full py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-white font-semibold border border-slate-600 transition cursor-pointer"
                >
                  Restart Race
                </button>
              )}
              <button
                type="button"
                onClick={onOpenAudio}
                className="w-full py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-emerald-300 font-semibold border border-slate-600 transition cursor-pointer"
              >
                Audio Settings
              </button>
              {!isMultiplayer && (
                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="w-full py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-amber-300 font-semibold border border-slate-600 transition cursor-pointer"
                >
                  Garage
                </button>
              )}
              <button
                type="button"
                onClick={onMainMenu}
                className="w-full py-2.5 rounded-lg bg-transparent hover:bg-slate-800/60 text-slate-300 font-medium border border-slate-700 transition cursor-pointer"
              >
                {isMultiplayer ? 'Leave Online Match' : 'Main Menu'}
              </button>
            </div>
          </>
        ) : mode === 'chase_results' && chaseSummary ? (
          <>
            <div className="inline-block text-xs font-bold tracking-[0.2em] uppercase mb-1 text-blue-400">
              {`${getBikeSpec(chaseSummary.bikeId).name} · POLICE CHASE`}
            </div>
            <h2
              dir="rtl"
              className="font-display font-extrabold italic text-3xl sm:text-4xl text-white tracking-wide"
            >
              نتائج المطاردة
            </h2>

            <div className="mt-5 grid grid-cols-2 gap-3 text-left">
              <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                <div className="text-[11px] uppercase text-slate-400">Distance Survived</div>
                <div className="font-mono-num text-xl font-bold text-white">
                  {chaseSummary.distanceSurvivedM} m
                </div>
              </div>

              <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                <div className="text-[11px] uppercase text-slate-400">Top Speed</div>
                <div className="font-mono-num text-xl font-bold text-sky-300">
                  {chaseSummary.topSpeedKmh} km/h
                </div>
              </div>

              <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                <div className="text-[11px] uppercase text-slate-400">Times Arrested</div>
                <div className="font-mono-num text-xl font-bold text-amber-400">
                  {chaseSummary.timesArrested}x
                </div>
              </div>

              <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                <div className="text-[11px] uppercase text-slate-400">Survival Time</div>
                <div className="font-mono-num text-xl font-bold text-emerald-400">
                  {chaseSummary.elapsedSec.toFixed(1)}s
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              {prisonRemainingSec > 0 && onBackToPrison ? (
                <button
                  type="button"
                  onClick={onBackToPrison}
                  dir="rtl"
                  className="w-full py-3 rounded-lg bg-blue-900 hover:bg-blue-800 text-white font-display font-extrabold text-xl tracking-wide border border-blue-400/70 transition cursor-pointer"
                >
                  🔒 العودة للسجن ({formatPrisonShort(prisonRemainingSec)})
                </button>
              ) : (
                <button
                  type="button"
                  data-start="true"
                  onClick={onRestart}
                  className="w-full py-3 rounded-lg bg-[#007A3D] hover:bg-[#008F48] text-white font-display font-extrabold italic text-2xl tracking-wider border border-white/70 transition cursor-pointer"
                >
                  PLAY AGAIN
                </button>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-amber-300 font-semibold border border-slate-600 transition cursor-pointer"
                >
                  Garage
                </button>
                <button
                  type="button"
                  onClick={onMainMenu}
                  className="py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-slate-200 font-semibold border border-slate-600 transition cursor-pointer"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="inline-block text-xs font-bold tracking-[0.2em] uppercase mb-1 text-emerald-400">
              {summary ? `${getBikeSpec(summary.bikeId).name} · Algiers Highway` : 'Race Complete'}
            </div>
            <h2 className="font-display font-extrabold italic text-4xl text-white tracking-wide">
              {summary ? formatPlace(summary.placement) : 'FINISH LINE!'}
            </h2>

            {summary && (
              <div className="mt-5 grid grid-cols-2 gap-3 text-left">
                <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                  <div className="text-[11px] uppercase text-slate-400">Finish Time</div>
                  <div className="font-mono-num text-xl font-bold text-white">
                    {summary.timeSec.toFixed(1)}s
                  </div>
                </div>

                <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                  <div className="text-[11px] uppercase text-slate-400">Top Speed</div>
                  <div className="font-mono-num text-xl font-bold text-sky-300">
                    {summary.topSpeedKmh} km/h
                  </div>
                </div>

                <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                  <div className="text-[11px] uppercase text-slate-400">Wheelie Points</div>
                  <div className="font-mono-num text-xl font-bold text-emerald-400">
                    {summary.wheelieScore}
                  </div>
                </div>

                <div className="bg-[#111E2E] border border-slate-700 rounded-lg p-3">
                  <div className="text-[11px] uppercase text-slate-400">Reward</div>
                  <div className="font-mono-num text-xl font-bold text-amber-400">
                    +{summary.dinarsEarned} DA
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="w-full py-3 rounded-lg bg-[#007A3D] hover:bg-[#008F48] text-white font-display font-extrabold italic text-2xl tracking-wider border border-white/70 transition cursor-pointer"
              >
                PLAY AGAIN
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-amber-300 font-semibold border border-slate-600 transition cursor-pointer"
                >
                  Garage
                </button>
                <button
                  type="button"
                  onClick={onMainMenu}
                  className="py-2.5 rounded-lg bg-[#142334] hover:bg-[#1C3147] text-slate-200 font-semibold border border-slate-600 transition cursor-pointer"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
