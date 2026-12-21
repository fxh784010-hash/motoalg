import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  LogOut,
  Plus,
  RefreshCw,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { BIKES, BIKE_CLASS_LABELS_AR } from '../game/bikes';
import { getBikeSpec } from '../game/storage';
import type { BikeCustomization, BikeModelId, RiderStyleId } from '../game/types';
import {
  multiplayerClient,
  type MultiplayerClientState,
} from '../multiplayer/client';
import type { MatchSize } from '../multiplayer/protocol';

interface MultiplayerLobbyModalProps {
  selectedBike: BikeModelId;
  selectedRider: RiderStyleId;
  selectedCustomization?: BikeCustomization;
  onClose: () => void;
}

export const MultiplayerLobbyModal: React.FC<MultiplayerLobbyModalProps> = ({
  selectedBike,
  selectedRider,
  selectedCustomization,
  onClose,
}) => {
  const [mp, setMp] = useState<MultiplayerClientState>(() => multiplayerClient.getState());
  const [nicknameDraft, setNicknameDraft] = useState(
    () => multiplayerClient.getState().identity.nickname
  );
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyRoomCode = (code: string) => {
    void navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  useEffect(() => {
    const initial = multiplayerClient.getState();
    if ((initial.status === 'disconnected' || initial.status === 'error') && initial.serverConfigured) {
      multiplayerClient.connect(selectedBike, selectedRider, selectedCustomization);
    }
    return multiplayerClient.subscribe((next) => {
      setMp(next);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isConnected = mp.status === 'connected';
  const myPlayer = mp.room?.players.find((p) => p.playerId === mp.identity.playerId) ?? null;

  const statusBadge = (() => {
    switch (mp.status) {
      case 'connected':
        return {
          label: 'Connected to Server',
          cls: 'bg-emerald-950/85 border-emerald-500/70 text-emerald-300',
          icon: <Wifi className="w-4 h-4 text-emerald-400" />,
        };
      case 'connecting':
        return {
          label: 'Connecting...',
          cls: 'bg-sky-950/85 border-sky-500/70 text-sky-300',
          icon: <RefreshCw className="w-4 h-4 text-sky-400 animate-spin" />,
        };
      case 'reconnecting':
        return {
          label: `Reconnecting (#${mp.reconnectAttempt})...`,
          cls: 'bg-amber-950/85 border-amber-500/70 text-amber-300',
          icon: <RefreshCw className="w-4 h-4 text-amber-400 animate-spin" />,
        };
      case 'error':
        return {
          label: 'Server Unreachable',
          cls: 'bg-rose-950/85 border-rose-500/70 text-rose-300',
          icon: <AlertTriangle className="w-4 h-4 text-rose-400" />,
        };
      case 'disconnected':
        return {
          label: 'Disconnected',
          cls: 'bg-slate-900 border-slate-600 text-slate-300',
          icon: <WifiOff className="w-4 h-4 text-slate-400" />,
        };
      default:
        return {
          label: 'Server Not Configured',
          cls: 'bg-amber-950/70 border-amber-500/60 text-amber-200',
          icon: <WifiOff className="w-4 h-4 text-amber-400" />,
        };
    }
  })();

  const handleSaveAndConnect = (e: React.FormEvent) => {
    e.preventDefault();
    multiplayerClient.setNickname(nicknameDraft);
    if (mp.serverConfigured) {
      multiplayerClient.connect(selectedBike, selectedRider, selectedCustomization);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Online Multiplayer"
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[#0B121C] border-2 border-slate-700 rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-4 sm:p-6 text-slate-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="font-display font-extrabold italic text-2xl tracking-wide text-white leading-none">
                ONLINE MULTIPLAYER
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Real-Time Algiers Highway Racing · 2P &amp; 4P Lobbies
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${statusBadge.cls}`}>
              {statusBadge.icon}
              <span>{statusBadge.label}</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close multiplayer"
              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Honest Error / Cold-Start Notice Box */}
        {(mp.errorMessage || mp.status === 'connecting') && (
          <div
            className={`mt-3 px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              mp.errorMessage
                ? 'bg-rose-950/70 border-rose-500/60 text-rose-200'
                : 'bg-sky-950/60 border-sky-500/50 text-sky-200'
            }`}
          >
            <span>
              {mp.errorMessage ||
                'Connecting to online server (first wake-up may take up to 50 seconds if idle)...'}
            </span>
            {mp.errorMessage && (
              <button
                type="button"
                onClick={() => multiplayerClient.clearError()}
                className="text-rose-300 hover:text-white font-semibold shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* Rider Identity & Connection Controls (Server endpoint hidden & protected) */}
        <form
          onSubmit={handleSaveAndConnect}
          className="mt-4 bg-[#101926] border border-slate-800 rounded-xl p-3.5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <label className="block flex-1">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                Rider Name
              </span>
              <input
                type="text"
                maxLength={16}
                value={nicknameDraft}
                onChange={(e) => {
                  setNicknameDraft(e.target.value);
                  multiplayerClient.setNickname(e.target.value);
                }}
                placeholder="Your rider name"
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#0A1018] border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </label>

            <div className="flex items-center gap-2 shrink-0">
              {isConnected || mp.status === 'connecting' || mp.status === 'reconnecting' ? (
                <button
                  type="button"
                  onClick={() => multiplayerClient.disconnect()}
                  className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer transition"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!mp.serverConfigured}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition"
                >
                  Reconnect
                </button>
              )}
            </div>
          </div>

          <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span>
              Selected Bike:{' '}
              <span className="text-white font-semibold">{getBikeSpec(selectedBike).name}</span>{' '}
              <span className="text-emerald-300 font-semibold">
                ({BIKE_CLASS_LABELS_AR[BIKES[selectedBike].bikeClass]})
              </span>
            </span>
            <span>
              Rider ID: <span className="font-mono-num text-slate-300">{mp.identity.playerId}</span>
            </span>
          </div>
        </form>

        {/* Service Unavailable Notice */}
        {mp.status === 'unconfigured' && (
          <div className="mt-3 px-3.5 py-3 rounded-xl bg-[#101926] border border-amber-500/40 text-xs text-slate-300 space-y-1">
            <div className="font-bold text-amber-300">Online Service Unavailable</div>
            <p className="leading-relaxed text-slate-300">
              Online racing service is not configured in this build. Single-player highway racing remains fully playable offline.
            </p>
          </div>
        )}

        {/* Active Race Results Table */}
        {mp.results && (
          <div className="mt-4 bg-[#101926] border border-emerald-500/60 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-extrabold italic text-xl text-emerald-300">
                OFFICIAL ONLINE RESULTS
              </h3>
              <button
                type="button"
                onClick={() => multiplayerClient.leaveRoom()}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
              >
                Leave Room
              </button>
            </div>
            <div className="space-y-1.5">
              {mp.results.map((r) => (
                <div
                  key={r.playerId}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0A111A] border border-slate-800 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-display font-extrabold italic text-base text-amber-400 w-7">
                      #{r.placement}
                    </span>
                    <div>
                      <div className="font-bold text-white">
                        {r.nickname}{' '}
                        {r.playerId === mp.identity.playerId && (
                          <span className="text-emerald-400">(You)</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {getBikeSpec(r.bikeId).name} ·{' '}
                        {BIKE_CLASS_LABELS_AR[r.bikeClass ?? BIKES[r.bikeId].bikeClass]} · {r.topSpeedKmh} km/h · {r.wheelieScore} pts
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-num font-bold text-slate-200">
                    {r.timeSec !== null ? `${r.timeSec.toFixed(2)}s` : `${Math.round(r.distanceM)}m`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active Room View */}
        {mp.room ? (
          <div className="mt-4 bg-[#101926] border border-sky-500/60 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] uppercase tracking-widest text-slate-400">
                  Room Code · {mp.room.maxPlayers} Players
                </div>
                <div className="flex items-center gap-2">
                  <div className="font-display font-extrabold italic text-3xl text-sky-300 tracking-wider">
                    {mp.room.roomCode}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyRoomCode(mp.room!.roomCode)}
                    aria-label="Copy room code"
                    className="px-2 py-1 rounded-md bg-[#162336] hover:bg-[#1E304A] border border-slate-600 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer transition"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {mp.countdown && (
                <div className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-display font-extrabold italic text-2xl">
                  START IN {mp.countdown.secondsLeft}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    multiplayerClient.syncBikeSelection(
                      selectedBike,
                      selectedRider,
                      selectedCustomization
                    )
                  }
                  className="px-3 py-2 rounded-lg bg-[#162336] hover:bg-[#1E304A] border border-slate-600 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Sync Current Bike
                </button>
                <button
                  type="button"
                  onClick={() => multiplayerClient.leaveRoom()}
                  className="px-3 py-2 rounded-lg bg-rose-900/70 hover:bg-rose-800 border border-rose-500/60 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {mp.room.players.map((p) => (
                <div
                  key={p.playerId}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0A111A] border border-slate-800"
                >
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <span>{p.nickname}</span>
                      {p.playerId === mp.identity.playerId && (
                        <span className="text-[10px] font-bold uppercase text-sky-400">(You)</span>
                      )}
                      {!p.connected && (
                        <span className="text-[10px] font-bold uppercase text-amber-400">
                          Reconnecting...
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      Lane {p.laneSlot + 1} · {getBikeSpec(p.bikeId).name} ·{' '}
                      <span className="text-emerald-300">
                        {BIKE_CLASS_LABELS_AR[p.bikeClass ?? BIKES[p.bikeId].bikeClass]}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${
                      p.ready
                        ? 'bg-emerald-950/90 border border-emerald-500/60 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {p.ready && <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{p.ready ? 'READY' : 'WAITING'}</span>
                  </div>
                </div>
              ))}
            </div>

            {mp.room.phase === 'lobby' && myPlayer && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-400">
                  Race begins automatically once at least 2 players are Ready (or room fills).
                </span>
                <button
                  type="button"
                  onClick={() => multiplayerClient.setReady(!myPlayer.ready)}
                  className={`px-5 py-2.5 rounded-lg font-display font-extrabold italic text-lg tracking-wider cursor-pointer transition ${
                    myPlayer.ready
                      ? 'bg-amber-600 hover:bg-amber-500 text-slate-950'
                      : 'bg-[#007A3D] hover:bg-[#008F48] text-white border border-white/60'
                  }`}
                >
                  {myPlayer.ready ? 'CANCEL READY' : 'READY TO RACE'}
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Matchmaking + Create/Join Controls (Only enabled when truly connected to server) */
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Automatic Matchmaking */}
            <div className="bg-[#101926] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>Automatic Matchmaking</span>
              </div>

              {mp.matchmaking.searching ? (
                <div className="p-3 rounded-lg bg-[#0A111A] border border-sky-500/50 space-y-2">
                  <div className="text-xs font-semibold text-sky-300">
                    Searching {mp.matchmaking.mode}-Player Race...
                  </div>
                  <div className="text-xs text-slate-300 font-mono-num">
                    Server Queue: {mp.matchmaking.queuedCount} / {mp.matchmaking.neededCount}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Waiting for real players to join the queue (no bots).
                  </div>
                  <button
                    type="button"
                    onClick={() => multiplayerClient.leaveMatchmaking()}
                    className="w-full py-2 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Cancel Search
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {([2, 4] as MatchSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      disabled={!isConnected}
                      onClick={() =>
                        multiplayerClient.joinMatchmaking(
                          size,
                          selectedBike,
                          selectedRider,
                          selectedCustomization
                        )
                      }
                      className="py-2.5 px-3 rounded-lg bg-[#007A3D] hover:bg-[#008F48] disabled:opacity-40 text-white font-display font-bold italic text-base tracking-wide cursor-pointer disabled:cursor-not-allowed transition"
                    >
                      {size}P MATCH
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Room Creation & Joining */}
            <div className="bg-[#101926] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Plus className="w-4 h-4 text-sky-400" />
                <span>Private Room</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {([2, 4] as MatchSize[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    disabled={!isConnected}
                    onClick={() =>
                      multiplayerClient.createRoom(
                        size,
                        selectedBike,
                        selectedRider,
                        selectedCustomization
                      )
                    }
                    className="py-2 px-3 rounded-lg bg-[#162336] hover:bg-[#1E304A] disabled:opacity-40 border border-slate-600 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition"
                  >
                    Create {size}P Room
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isConnected && joinCode.trim()) {
                    multiplayerClient.joinRoom(
                      joinCode,
                      selectedBike,
                      selectedRider,
                      selectedCustomization
                    );
                  }
                }}
                className="flex items-center gap-2 pt-0.5"
              >
                <input
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                  disabled={!isConnected}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0A1018] border border-slate-700 text-xs font-mono-num uppercase text-white disabled:opacity-45 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={!isConnected || !joinCode.trim()}
                  className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed shrink-0 transition"
                >
                  Join
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
