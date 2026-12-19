import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { GarageOverlay } from './components/GarageOverlay';
import { LoadingOverlay } from './components/LoadingOverlay';
import { MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import { RaceHud } from './components/RaceHud';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { audioEngine } from './game/audio';
import { FxMotoPhaserController } from './game/PhaserGame';
import { RACE_LENGTH_M } from './game/physics';
import {
  BIKE_MODELS,
  getBikeSpec,
  getUpgradeCost,
  loadSaveData,
  persistSaveData,
} from './game/storage';
import { multiplayerClient, type ConnectionStatus } from './multiplayer/client';
import type {
  AudioVolumeSettings,
  BikeModelId,
  GameScreenState,
  GarageSaveData,
  HudSnapshot,
  InputState,
  RiderStyleId,
  RunSummary,
  UpgradeLevels,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 36,
  maxDialKmh: 180,
  rpmRatio: 0.2,
  distanceM: 0,
  raceLengthM: RACE_LENGTH_M,
  position: 4,
  totalRacers: 4,
  timeSec: 0,
  isWheelie: false,
  wheelieScore: 0,
  calloutText: '',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<FxMotoPhaserController | null>(null);

  const [screen, setScreen] = useState<GameScreenState>('loading');
  const [loadProgress, setLoadProgress] = useState(0.1);
  const [saveData, setSaveData] = useState<GarageSaveData>(() => loadSaveData());
  const [viewingBike, setViewingBike] = useState<BikeModelId>(() => loadSaveData().selectedBike);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [mpModalOpen, setMpModalOpen] = useState(false);
  const [isMultiplayerRace, setIsMultiplayerRace] = useState(false);
  const [headlightOn, setHeadlightOn] = useState(true);
  const [mpConnStatus, setMpConnStatus] = useState<ConnectionStatus>(
    () => multiplayerClient.getState().status
  );

  const resumeAfterAudioRef = useRef(false);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const saveRef = useRef(saveData);
  saveRef.current = saveData;
  const isMpRaceRef = useRef(isMultiplayerRace);
  isMpRaceRef.current = isMultiplayerRace;

  useEffect(() => {
    const bodyState = screen === 'victory' ? 'gameover' : screen;
    document.body.dataset.state = bodyState;
  }, [screen]);

  const startRace = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const active = document.activeElement as HTMLElement | null;
    active?.blur?.();
    audioEngine.unlock();
    const { selectedBike, selectedRider, upgrades } = saveRef.current;
    if (isMpRaceRef.current) {
      multiplayerClient.leaveRoom();
      setIsMultiplayerRace(false);
    }
    setRunSummary(null);
    setHud(INITIAL_HUD);
    setScreen('playing');
    ctrl.startRace(selectedBike, selectedRider, upgrades[selectedBike]);
  }, []);

  const handleRunFinished = useCallback((summary: RunSummary) => {
    setSaveData((prev) => {
      const nextBestTime =
        prev.bestTimeSec === null || summary.timeSec < prev.bestTimeSec
          ? summary.timeSec
          : prev.bestTimeSec;

      const updated: GarageSaveData = {
        ...prev,
        dinars: prev.dinars + summary.dinarsEarned,
        wins: prev.wins + (summary.placement === 1 ? 1 : 0),
        bestTimeSec: nextBestTime,
      };
      persistSaveData(updated);
      return updated;
    });
    setRunSummary(summary);
    setScreen('victory');
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;

    const initialSave = loadSaveData();
    audioEngine.setMuted(initialSave.muted);
    audioEngine.setVolumeSettings(initialSave.audio);
    audioEngine.installGestureUnlocker();
    audioEngine.preloadAllAssets();

    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';

    const ctrl = new FxMotoPhaserController(mountRef.current, {
      onLoadProgress: (p) => setLoadProgress(p),
      onReady: () => {
        const s = saveRef.current;
        if (multiplayerClient.getState().serverConfigured) {
          multiplayerClient.connect(s.selectedBike, s.selectedRider);
        }
        if (autostart) {
          setScreen('playing');
          ctrl.startRace(s.selectedBike, s.selectedRider, s.upgrades[s.selectedBike]);
        } else {
          setViewingBike(s.selectedBike);
          ctrl.enterShowcase(s.selectedBike, s.selectedRider);
          setScreen('title');
        }
      },
      onHudUpdate: (snapshot) => setHud(snapshot),
      onRunFinished: handleRunFinished,
    });

    controllerRef.current = ctrl;

    const unsubMpState = multiplayerClient.subscribe((mp) => {
      setMpConnStatus(mp.status);
    });
    const unsubRaceStart = multiplayerClient.onRaceStart((raceStart) => {
      const c = controllerRef.current;
      if (!c) return;
      const { selectedBike, selectedRider, upgrades } = saveRef.current;
      const myId = multiplayerClient.getState().identity.playerId;
      audioEngine.unlock();
      setMpModalOpen(false);
      setRunSummary(null);
      setHud(INITIAL_HUD);
      setIsMultiplayerRace(true);
      setScreen('playing');
      c.startMultiplayerRace(selectedBike, selectedRider, upgrades[selectedBike], raceStart, myId);
    });
    const unsubRaceResults = multiplayerClient.onRaceResults(() => {
      controllerRef.current?.endMultiplayerRace();
      setIsMultiplayerRace(false);
      setScreen('title');
      setMpModalOpen(true);
    });

    return () => {
      unsubMpState();
      unsubRaceStart();
      unsubRaceResults();
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [handleRunFinished]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const current = screenRef.current;

      if (current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startRace();
        return;
      }

      if (current === 'playing' && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        controllerRef.current?.setPaused(true);
        setScreen('paused');
        return;
      }

      if (current === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        controllerRef.current?.setPaused(false);
        setScreen('playing');
        return;
      }

      if (e.code === 'KeyM') {
        setSaveData((prev) => {
          const next = { ...prev, muted: !prev.muted };
          audioEngine.setMuted(next.muted);
          persistSaveData(next);
          return next;
        });
      }

      if (e.code === 'KeyR' && !isMpRaceRef.current && (current === 'playing' || current === 'paused')) {
        e.preventDefault();
        startRace();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startRace]);

  const handleToggleMute = useCallback(() => {
    audioEngine.playClick();
    setSaveData((prev) => {
      const next = { ...prev, muted: !prev.muted };
      audioEngine.setMuted(next.muted);
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleOpenAudio = useCallback(() => {
    audioEngine.playClick();
    if (screenRef.current === 'playing') {
      controllerRef.current?.setPaused(true);
      resumeAfterAudioRef.current = true;
    } else {
      resumeAfterAudioRef.current = false;
    }
    setAudioModalOpen(true);
  }, []);

  const handleCloseAudio = useCallback(() => {
    audioEngine.playClick();
    setAudioModalOpen(false);
    if (resumeAfterAudioRef.current && screenRef.current === 'playing') {
      resumeAfterAudioRef.current = false;
      controllerRef.current?.setPaused(false);
    }
  }, []);

  const handleChangeAudioSettings = useCallback((patch: Partial<AudioVolumeSettings>) => {
    audioEngine.setVolumeSettings(patch);
    setSaveData((prev) => {
      const next: GarageSaveData = {
        ...prev,
        audio: {
          ...prev.audio,
          ...patch,
        },
      };
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    audioEngine.playClick();
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleBrowseBike = useCallback((id: BikeModelId) => {
    audioEngine.playClick();
    setViewingBike(id);
    controllerRef.current?.enterGarage(id, saveRef.current.selectedRider);
  }, []);

  const handleUnlockOrSelectBike = useCallback((id: BikeModelId) => {
    audioEngine.playClick();
    setSaveData((prev) => {
      const unlocked = prev.unlockedBikes.includes(id);
      if (unlocked) {
        const next = { ...prev, selectedBike: id };
        persistSaveData(next);
        controllerRef.current?.enterGarage(id, next.selectedRider);
        return next;
      }
      const spec = getBikeSpec(id);
      if (prev.dinars < spec.unlockCost) return prev;
      const next: GarageSaveData = {
        ...prev,
        dinars: prev.dinars - spec.unlockCost,
        unlockedBikes: [...prev.unlockedBikes, id],
        selectedBike: id,
      };
      persistSaveData(next);
      controllerRef.current?.enterGarage(id, next.selectedRider);
      return next;
    });
  }, []);

  const handleSelectRider = useCallback(
    (style: RiderStyleId) => {
      audioEngine.playClick();
      setSaveData((prev) => {
        const next = { ...prev, selectedRider: style };
        persistSaveData(next);
        return next;
      });
      controllerRef.current?.enterGarage(viewingBike, style);
    },
    [viewingBike]
  );

  const handleBuyUpgrade = useCallback((bikeId: BikeModelId, key: keyof UpgradeLevels) => {
    audioEngine.playClick();
    setSaveData((prev) => {
      if (!prev.unlockedBikes.includes(bikeId)) return prev;
      const bikeUpgrades = prev.upgrades[bikeId];
      const level = bikeUpgrades[key];
      const cost = getUpgradeCost(key, level);
      if (cost <= 0 || prev.dinars < cost) return prev;

      const next: GarageSaveData = {
        ...prev,
        dinars: prev.dinars - cost,
        upgrades: {
          ...prev.upgrades,
          [bikeId]: {
            ...bikeUpgrades,
            [key]: level + 1,
          },
        },
      };
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleAnalogControl = useCallback(
    (patch: Partial<Pick<InputState, 'throttle' | 'brakePressure' | 'steerAxis' | 'wheelieHeld'>>) => {
      controllerRef.current?.setAnalogControl(patch);
    },
    []
  );

  const handleReturnToTitle = useCallback(() => {
    audioEngine.playClick();
    if (isMpRaceRef.current) {
      multiplayerClient.leaveRoom();
      setIsMultiplayerRace(false);
    }
    const s = saveRef.current;
    setViewingBike(s.selectedBike);
    controllerRef.current?.enterShowcase(s.selectedBike, s.selectedRider);
    setScreen('title');
  }, []);

  const handleBrowseShowcaseBike = useCallback(
    (dir: -1 | 1) => {
      audioEngine.playClick();
      const idx = BIKE_MODELS.findIndex((b) => b.id === viewingBike);
      const nextIdx = (idx + dir + BIKE_MODELS.length) % BIKE_MODELS.length;
      const nextModel = BIKE_MODELS[nextIdx];
      setViewingBike(nextModel.id);

      setSaveData((prev) => {
        if (prev.unlockedBikes.includes(nextModel.id)) {
          const updated = { ...prev, selectedBike: nextModel.id };
          persistSaveData(updated);
          controllerRef.current?.enterShowcase(nextModel.id, updated.selectedRider);
          return updated;
        }
        controllerRef.current?.enterShowcase(nextModel.id, prev.selectedRider);
        return prev;
      });
    },
    [viewingBike]
  );

  const handleToggleHeadlight = useCallback(() => {
    audioEngine.playClick();
    setHeadlightOn((prev) => {
      const next = !prev;
      controllerRef.current?.setShowcaseHeadlight(next);
      return next;
    });
  }, []);

  const handleOpenGarage = useCallback(() => {
    audioEngine.playClick();
    if (isMpRaceRef.current) {
      multiplayerClient.leaveRoom();
      setIsMultiplayerRace(false);
    }
    const s = saveRef.current;
    setViewingBike(s.selectedBike);
    controllerRef.current?.enterGarage(s.selectedBike, s.selectedRider);
    setScreen('garage');
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    audioEngine.playClick();
    setMpModalOpen(true);
  }, []);

  return (
    <main
      className="relative w-screen h-screen overflow-hidden"
      style={{
        background:
          screen === 'garage'
            ? 'linear-gradient(to bottom, #090C11 0%, #090C11 66%, #161B23 66%, #161B23 100%)'
            : screen === 'playing' || screen === 'paused' || screen === 'victory'
              ? 'linear-gradient(to bottom, #1349B2 0%, #1349B2 58%, #232830 58%, #232830 100%)'
              : 'linear-gradient(to bottom, transparent 0%, transparent 68%, #282C34 68%, #282C34 100%), linear-gradient(to right, #5D633B 0%, #5D633B 74%, #0B193D 74%, #0B193D 100%)',
      }}
    >
      <div
        ref={mountRef}
        data-testid="phaser-canvas-mount"
        className="w-full h-full flex items-center justify-center"
      />

      {isMultiplayerRace && screen === 'playing' && mpConnStatus === 'reconnecting' && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-lg bg-amber-950/90 border border-amber-400/80 text-xs font-bold text-amber-200 pointer-events-none">
          Network interrupted — Reconnecting to server...
        </div>
      )}

      {screen === 'loading' && <LoadingOverlay progress={loadProgress} />}

      {screen === 'title' && (
        <TitleOverlay
          dinars={saveData.dinars}
          wins={saveData.wins}
          bestTimeSec={saveData.bestTimeSec}
          selectedBike={viewingBike}
          unlockedCount={saveData.unlockedBikes.length}
          totalBikes={BIKE_MODELS.length}
          isSelectedBikeUnlocked={saveData.unlockedBikes.includes(viewingBike)}
          muted={saveData.muted}
          headlightOn={headlightOn}
          mpConnStatus={mpConnStatus}
          onPlay={startRace}
          onBrowseShowcaseBike={handleBrowseShowcaseBike}
          onOpenGarage={handleOpenGarage}
          onOpenMultiplayer={handleOpenMultiplayer}
          onOpenAudio={handleOpenAudio}
          onToggleMute={handleToggleMute}
          onToggleHeadlight={handleToggleHeadlight}
          onToggleFullscreen={handleToggleFullscreen}
        />
      )}

      {screen === 'garage' && (
        <GarageOverlay
          saveData={saveData}
          viewingBike={viewingBike}
          mpConnStatus={mpConnStatus}
          onBrowseBike={handleBrowseBike}
          onUnlockOrSelectBike={handleUnlockOrSelectBike}
          onSelectRider={handleSelectRider}
          onBuyUpgrade={handleBuyUpgrade}
          onOpenAudio={handleOpenAudio}
          onOpenMultiplayer={handleOpenMultiplayer}
          onBack={handleReturnToTitle}
          onStartRace={startRace}
        />
      )}

      {screen === 'playing' && (
        <RaceHud
          hud={hud}
          muted={saveData.muted}
          mpConnStatus={mpConnStatus}
          onPause={() => {
            controllerRef.current?.setPaused(true);
            setScreen('paused');
          }}
          onOpenAudio={handleOpenAudio}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={handleToggleFullscreen}
          onAnalogControl={handleAnalogControl}
        />
      )}

      {(screen === 'paused' || screen === 'victory') && (
        <StatusModal
          mode={screen}
          isMultiplayer={isMultiplayerRace}
          summary={runSummary}
          onResume={() => {
            controllerRef.current?.setPaused(false);
            setScreen('playing');
          }}
          onRestart={startRace}
          onOpenAudio={handleOpenAudio}
          onOpenGarage={handleOpenGarage}
          onMainMenu={handleReturnToTitle}
        />
      )}

      {audioModalOpen && (
        <AudioSettingsModal
          selectedBike={saveData.selectedBike}
          muted={saveData.muted}
          settings={saveData.audio}
          onToggleMute={handleToggleMute}
          onChangeSettings={handleChangeAudioSettings}
          onClose={handleCloseAudio}
        />
      )}

      {mpModalOpen && (
        <MultiplayerLobbyModal
          selectedBike={saveData.selectedBike}
          selectedRider={saveData.selectedRider}
          onClose={() => {
            audioEngine.playClick();
            setMpModalOpen(false);
          }}
        />
      )}
    </main>
  );
}
