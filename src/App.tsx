import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { GarageOverlay } from './components/GarageOverlay';
import { HudLayoutEditor } from './components/HudLayoutEditor';
import { LoadingOverlay } from './components/LoadingOverlay';
import { MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import { PrisonScreen } from './components/PrisonScreen';
import { RaceHud } from './components/RaceHud';
import { ShowroomOverlay } from './components/ShowroomOverlay';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { audioEngine } from './game/audio';
import {
  getDefaultCustomization,
  normalizeCustomization,
  PAINT_FINISHES,
} from './game/bikes';
import {
  DEFAULT_HUD_LAYOUT,
  loadHudLayout,
  loadLowQuality,
  resetHudLayout,
  saveHudLayout,
  saveLowQuality,
  type HudLayoutConfig,
} from './game/hudLayout';
import { FxMotoPhaserController } from './game/PhaserGame';
import { RACE_LENGTH_M } from './game/physics';
import { getSentenceSeconds } from './game/policeChase';
import {
  BIKE_MODELS,
  clearPrisonState,
  getBikeSpec,
  getUpgradeCost,
  loadPrisonState,
  loadSaveData,
  persistPrisonState,
  persistSaveData,
} from './game/storage';
import {
  attemptBuyRiderSkin,
  RIDER_SKIN_CONFIG,
  validateOwnedRiders,
} from './game/riderSkins';
import { multiplayerClient, type ConnectionStatus } from './multiplayer/client';
import type {
  AudioVolumeSettings,
  BikeCustomization,
  BikeModelId,
  ChaseRunSummary,
  GameScreenState,
  GarageSaveData,
  HudSnapshot,
  InputState,
  PaintFinish,
  PersistedPrisonState,
  RiderSkinId,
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
  const [chaseSummary, setChaseSummary] = useState<ChaseRunSummary | null>(
    () => loadPrisonState()?.summary ?? null
  );
  const [prisonState, setPrisonState] = useState<PersistedPrisonState | null>(() =>
    loadPrisonState()
  );
  const [prisonRemainingSec, setPrisonRemainingSec] = useState<number>(() => {
    const p = loadPrisonState();
    return p ? Math.max(0, (p.releaseAtMs - Date.now()) / 1000) : 0;
  });
  const [timesArrested, setTimesArrested] = useState(() => loadPrisonState()?.timesArrested ?? 0);
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [hudEditorOpen, setHudEditorOpen] = useState(false);
  const [hudLayout, setHudLayout] = useState<HudLayoutConfig>(() => loadHudLayout());
  const [lowQuality, setLowQuality] = useState<boolean>(() => loadLowQuality());
  const [mpModalOpen, setMpModalOpen] = useState(false);
  const [isMultiplayerRace, setIsMultiplayerRace] = useState(false);
  const [headlightOn, setHeadlightOn] = useState(true);
  const [debugOverlayOpen, setDebugOverlayOpen] = useState(false);
  const [forceTrafficVan, setForceTrafficVan] = useState(false);
  const [showAnchors, setShowAnchors] = useState(false);
  const [debugStats, setDebugStats] = useState({ fps: 60, frameMs: 16.6, steps: 2, dpr: 1 });
  const [mpConnStatus, setMpConnStatus] = useState<ConnectionStatus>(
    () => multiplayerClient.getState().status
  );
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );

  const isPortraitRef = useRef(isPortrait);
  isPortraitRef.current = isPortrait;
  const resumeAfterAudioRef = useRef(false);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const saveRef = useRef(saveData);
  saveRef.current = saveData;
  const isMpRaceRef = useRef(isMultiplayerRace);
  isMpRaceRef.current = isMultiplayerRace;
  const timesArrestedRef = useRef(timesArrested);
  timesArrestedRef.current = timesArrested;
  const prisonRemainingRef = useRef(prisonRemainingSec);
  prisonRemainingRef.current = prisonRemainingSec;

  useEffect(() => {
    const bodyState = screen === 'victory' ? 'gameover' : screen;
    document.body.dataset.state = bodyState;
  }, [screen]);

  // Keep prison remaining countdown synced with persisted releaseAtMs across screens
  useEffect(() => {
    if (!prisonState) {
      setPrisonRemainingSec(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, (prisonState.releaseAtMs - Date.now()) / 1000);
      setPrisonRemainingSec(left);
      if (left <= 0) {
        clearPrisonState();
        setPrisonState(null);
      }
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [prisonState]);

  // Poll FPS / frame-time stats only while the hidden debug overlay is toggled ON
  useEffect(() => {
    if (!debugOverlayOpen) return;
    const poll = () => {
      const s = controllerRef.current?.getDebugStats();
      if (s) setDebugStats(s);
    };
    poll();
    const timer = window.setInterval(poll, 250);
    return () => window.clearInterval(timer);
  }, [debugOverlayOpen]);

  // Detect portrait orientation, auto-pause game & auto-resume when rotated back to landscape
  useEffect(() => {
    const syncOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth;
      setIsPortrait(portrait);
      controllerRef.current?.setOrientationPaused(portrait);
    };
    syncOrientation();
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    window.visualViewport?.addEventListener('resize', syncOrientation);
    return () => {
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
      window.visualViewport?.removeEventListener('resize', syncOrientation);
    };
  }, []);

  const startRace = useCallback(() => {
    if (isPortraitRef.current || prisonRemainingRef.current > 0) return;
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const active = document.activeElement as HTMLElement | null;
    active?.blur?.();
    audioEngine.unlock();
    const { selectedBike, selectedRider, upgrades, customizations } = saveRef.current;
    if (isMpRaceRef.current) {
      multiplayerClient.leaveRoom();
      setIsMultiplayerRace(false);
    }
    setRunSummary(null);
    setChaseSummary(null);
    setHud(INITIAL_HUD);
    setScreen('playing');
    ctrl.startRace(
      selectedBike,
      selectedRider,
      upgrades[selectedBike],
      timesArrestedRef.current,
      '',
      customizations[selectedBike] ?? getDefaultCustomization(selectedBike)
    );
  }, []);

  const handleArrested = useCallback((summary: ChaseRunSummary) => {
    const nextArrests = Math.max(1, summary.timesArrested);
    const sentenceSec = getSentenceSeconds(nextArrests);
    const nextPrison: PersistedPrisonState = {
      releaseAtMs: Date.now() + sentenceSec * 1000,
      timesArrested: nextArrests,
      summary: { ...summary, timesArrested: nextArrests },
    };
    persistPrisonState(nextPrison);
    setPrisonState(nextPrison);
    setPrisonRemainingSec(sentenceSec);
    setTimesArrested(nextArrests);
    setChaseSummary(nextPrison.summary);
    if (isMpRaceRef.current) {
      multiplayerClient.leaveRoom();
      setIsMultiplayerRace(false);
    }
    setScreen('prison');
  }, []);

  const handlePrisonRelease = useCallback(() => {
    audioEngine.playClick();
    clearPrisonState();
    setPrisonState(null);
    setPrisonRemainingSec(0);
    const s = saveRef.current;
    setViewingBike(s.selectedBike);
    controllerRef.current?.enterShowcase(
      s.selectedBike,
      s.selectedRider,
      s.customizations[s.selectedBike]
    );
    setScreen('title');
  }, []);

  const handlePayBail = useCallback((costDa: number) => {
    audioEngine.playClick();
    if (costDa <= 0 || saveRef.current.dinars < costDa) return;
    const updated: GarageSaveData = {
      ...saveRef.current,
      dinars: saveRef.current.dinars - costDa,
    };
    persistSaveData(updated);
    setSaveData(updated);
    clearPrisonState();
    setPrisonState(null);
    setPrisonRemainingSec(0);
    setViewingBike(updated.selectedBike);
    controllerRef.current?.enterShowcase(
      updated.selectedBike,
      updated.selectedRider,
      updated.customizations[updated.selectedBike]
    );
    setScreen('title');
  }, []);

  const handleToggleSiren = useCallback(() => {
    audioEngine.playClick();
    const next = !audioEngine.isSirenEnabled();
    controllerRef.current?.setSirenEnabled(next);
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
          multiplayerClient.connect(
            s.selectedBike,
            s.selectedRider,
            s.customizations[s.selectedBike],
            s.helmetEnabled
          );
        }
        const activePrison = loadPrisonState();
        if (activePrison) {
          setPrisonState(activePrison);
          setPrisonRemainingSec(Math.max(0, (activePrison.releaseAtMs - Date.now()) / 1000));
          setTimesArrested(activePrison.timesArrested);
          setChaseSummary(activePrison.summary);
          setViewingBike(s.selectedBike);
          ctrl.enterShowcase(
            s.selectedBike,
            s.selectedRider,
            s.customizations[s.selectedBike]
          );
          setScreen('prison');
        } else if (autostart) {
          setScreen('playing');
          ctrl.startRace(
            s.selectedBike,
            s.selectedRider,
            s.upgrades[s.selectedBike],
            0,
            '',
            s.customizations[s.selectedBike]
          );
        } else {
          setViewingBike(s.selectedBike);
          ctrl.enterShowcase(
            s.selectedBike,
            s.selectedRider,
            s.customizations[s.selectedBike]
          );
          setScreen('title');
        }
        ctrl.setHelmetEnabled(s.helmetEnabled);
        ctrl.setLowQuality(loadLowQuality());
        ctrl.setOrientationPaused(window.innerHeight > window.innerWidth);
      },
      onHudUpdate: (snapshot) => setHud(snapshot),
      onRunFinished: handleRunFinished,
      onArrested: handleArrested,
      onTestRideFinished: () => {
        const s = saveRef.current;
        controllerRef.current?.enterShowcase(
          s.selectedBike,
          s.selectedRider,
          s.customizations[s.selectedBike]
        );
        setScreen('showroom');
      },
    });

    controllerRef.current = ctrl;

    const unsubMpState = multiplayerClient.subscribe((mp) => {
      setMpConnStatus(mp.status);
    });
    const unsubRaceStart = multiplayerClient.onRaceStart((raceStart) => {
      if (prisonRemainingRef.current > 0) return;
      const c = controllerRef.current;
      if (!c) return;
      const { selectedBike, selectedRider, upgrades, customizations } = saveRef.current;
      const myId = multiplayerClient.getState().identity.playerId;
      audioEngine.unlock();
      setMpModalOpen(false);
      setRunSummary(null);
      setHud(INITIAL_HUD);
      setIsMultiplayerRace(true);
      setScreen('playing');
      c.startMultiplayerRace(
        selectedBike,
        selectedRider,
        upgrades[selectedBike],
        raceStart,
        myId,
        timesArrestedRef.current,
        customizations[selectedBike] ?? getDefaultCustomization(selectedBike)
      );
    });
    const unsubPlayerArrested = multiplayerClient.onPlayerArrested((player) => {
      controllerRef.current?.showRaceNotice(`${player.nickname} تم القبض عليه 🚔`, 3.5);
    });
    const unsubRaceResults = multiplayerClient.onRaceResults(() => {
      controllerRef.current?.endMultiplayerRace();
      setIsMultiplayerRace(false);
      setScreen(prisonRemainingRef.current > 0 ? 'prison' : 'title');
      if (prisonRemainingRef.current <= 0) {
        setMpModalOpen(true);
      }
    });

    return () => {
      unsubMpState();
      unsubRaceStart();
      unsubPlayerArrested();
      unsubRaceResults();
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [handleRunFinished, handleArrested]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPortraitRef.current) return;
      const current = screenRef.current;

      if (current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startRace();
        return;
      }

      if (current === 'test_ride' && e.code === 'Escape') {
        e.preventDefault();
        const s = saveRef.current;
        controllerRef.current?.enterShowcase(
          s.selectedBike,
          s.selectedRider,
          s.customizations[s.selectedBike]
        );
        setScreen('showroom');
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

  const handleToggleLowQuality = useCallback(() => {
    audioEngine.playClick();
    setLowQuality((prev) => {
      const next = !prev;
      saveLowQuality(next);
      controllerRef.current?.setLowQuality(next);
      return next;
    });
  }, []);

  const handleToggleHelmet = useCallback(() => {
    audioEngine.playClick();
    const current = saveRef.current;
    const nextEnabled = !current.helmetEnabled;
    const next: GarageSaveData = { ...current, helmetEnabled: nextEnabled };
    saveRef.current = next;
    setSaveData(next);
    persistSaveData(next);
    controllerRef.current?.setHelmetEnabled(nextEnabled);
    multiplayerClient.setHelmetEnabled(nextEnabled);
  }, []);

  const handleOpenHudEditor = useCallback(() => {
    audioEngine.playClick();
    setAudioModalOpen(false);
    setHudEditorOpen(true);
  }, []);

  const handleSaveHudLayout = useCallback((nextLayout: HudLayoutConfig) => {
    audioEngine.playClick();
    const saved = nextLayout.customized ? saveHudLayout(nextLayout) : resetHudLayout();
    setHudLayout(saved);
    setHudEditorOpen(false);
    if (resumeAfterAudioRef.current && screenRef.current === 'playing') {
      resumeAfterAudioRef.current = false;
      controllerRef.current?.setPaused(false);
    }
  }, []);

  const handleCancelHudEditor = useCallback(() => {
    audioEngine.playClick();
    setHudEditorOpen(false);
    if (resumeAfterAudioRef.current && screenRef.current === 'playing') {
      resumeAfterAudioRef.current = false;
      controllerRef.current?.setPaused(false);
    }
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
    controllerRef.current?.enterGarage(
      id,
      saveRef.current.selectedRider,
      saveRef.current.customizations[id]
    );
  }, []);

  const handleUnlockOrSelectBike = useCallback((id: BikeModelId) => {
    audioEngine.playClick();
    setSaveData((prev) => {
      const unlocked = prev.unlockedBikes.includes(id);
      if (unlocked) {
        const next = { ...prev, selectedBike: id };
        persistSaveData(next);
        controllerRef.current?.enterGarage(id, next.selectedRider, next.customizations[id]);
        return next;
      }
      const spec = getBikeSpec(id);
      if (prev.dinars < spec.unlockCost) return prev;
      audioEngine.playPurchase();
      const next: GarageSaveData = {
        ...prev,
        dinars: prev.dinars - spec.unlockCost,
        unlockedBikes: [...prev.unlockedBikes, id],
        selectedBike: id,
      };
      persistSaveData(next);
      controllerRef.current?.enterGarage(id, next.selectedRider, next.customizations[id]);
      return next;
    });
  }, []);

  const isBuyingRiderRef = useRef(false);

  const handlePreviewRider = useCallback(
    (skinId: RiderSkinId) => {
      audioEngine.playClick();
      controllerRef.current?.enterGarage(
        viewingBike,
        skinId,
        saveRef.current.customizations[viewingBike]
      );
    },
    [viewingBike]
  );

  const handleSelectRider = useCallback(
    (skinId: RiderSkinId) => {
      audioEngine.playClick();
      const current = saveRef.current;
      const owned = validateOwnedRiders(current.ownedRiders);
      if (!owned.includes(skinId)) return;
      const next: GarageSaveData = { ...current, ownedRiders: owned, selectedRider: skinId };
      saveRef.current = next;
      setSaveData(next);
      persistSaveData(next);
      controllerRef.current?.enterGarage(
        viewingBike,
        skinId,
        next.customizations[viewingBike]
      );
      multiplayerClient.syncBikeSelection(
        viewingBike,
        skinId,
        next.customizations[viewingBike],
        next.helmetEnabled
      );
    },
    [viewingBike]
  );

  const handleBuyRider = useCallback(
    (skinId: RiderSkinId): { ok: boolean; error?: string } => {
      if (isBuyingRiderRef.current) {
        return { ok: false, error: 'Purchase already in progress.' };
      }
      isBuyingRiderRef.current = true;
      try {
        const current = saveRef.current;
        const result = attemptBuyRiderSkin(
          {
            dinars: current.dinars,
            ownedRiders: validateOwnedRiders(current.ownedRiders),
            selectedRider: (current.selectedRider as RiderSkinId) ?? 'fx_black',
          },
          skinId,
          false
        );
        if (!result.ok) {
          if (result.reason === 'insufficient_funds') {
            const entry = RIDER_SKIN_CONFIG[skinId];
            return {
              ok: false,
              error: `Not enough DA. Need ${entry.price} DA, you have ${current.dinars} DA.`,
            };
          }
          if (result.reason === 'already_owned') {
            return { ok: false, error: 'You already own this rider.' };
          }
          return { ok: false, error: 'Could not complete purchase.' };
        }
        audioEngine.playPurchase();
        const next: GarageSaveData = {
          ...current,
          dinars: result.dinars,
          ownedRiders: result.ownedRiders,
          selectedRider: result.selectedRider,
        };
        saveRef.current = next;
        setSaveData(next);
        persistSaveData(next);
        controllerRef.current?.enterGarage(
          viewingBike,
          result.selectedRider,
          next.customizations[viewingBike]
        );
        multiplayerClient.syncBikeSelection(
          viewingBike,
          result.selectedRider,
          next.customizations[viewingBike],
          next.helmetEnabled
        );
        return { ok: true };
      } finally {
        isBuyingRiderRef.current = false;
      }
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
    controllerRef.current?.enterShowcase(
      s.selectedBike,
      s.selectedRider,
      s.customizations[s.selectedBike]
    );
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
          controllerRef.current?.enterShowcase(
            nextModel.id,
            updated.selectedRider,
            updated.customizations[nextModel.id]
          );
          return updated;
        }
        controllerRef.current?.enterShowcase(
          nextModel.id,
          prev.selectedRider,
          prev.customizations[nextModel.id]
        );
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

  const handleOpenShowroom = useCallback(() => {
    audioEngine.playClick();
    if (isMpRaceRef.current) {
      multiplayerClient.leaveRoom();
      setIsMultiplayerRace(false);
    }
    const s = saveRef.current;
    setViewingBike(s.selectedBike);
    setScreen('showroom');
  }, []);

  const handleSelectShowroomBike = useCallback((bikeId: BikeModelId) => {
    audioEngine.playClick();
    setViewingBike(bikeId);
    setSaveData((prev) => {
      if (!prev.unlockedBikes.includes(bikeId)) return prev;
      const next = { ...prev, selectedBike: bikeId };
      persistSaveData(next);
      multiplayerClient.syncBikeSelection(
        bikeId,
        next.selectedRider,
        next.customizations[bikeId]
      );
      return next;
    });
  }, []);

  const handleBuyBike = useCallback((bikeId: BikeModelId) => {
    setSaveData((prev) => {
      if (prev.unlockedBikes.includes(bikeId)) return prev;
      const spec = getBikeSpec(bikeId);
      if (prev.dinars < spec.unlockCost) return prev;
      audioEngine.playPurchase();
      const next: GarageSaveData = {
        ...prev,
        dinars: prev.dinars - spec.unlockCost,
        unlockedBikes: [...prev.unlockedBikes, bikeId],
        selectedBike: bikeId,
      };
      persistSaveData(next);
      multiplayerClient.syncBikeSelection(
        bikeId,
        next.selectedRider,
        next.customizations[bikeId]
      );
      return next;
    });
    setViewingBike(bikeId);
  }, []);

  const handleBuyFinish = useCallback((finish: PaintFinish) => {
    const finishSpec = PAINT_FINISHES.find((f) => f.id === finish);
    if (!finishSpec) return;
    setSaveData((prev) => {
      if (prev.unlockedFinishes.includes(finish)) return prev;
      if (prev.dinars < finishSpec.costDA) return prev;
      audioEngine.playPurchase();
      const next: GarageSaveData = {
        ...prev,
        dinars: prev.dinars - finishSpec.costDA,
        unlockedFinishes: [...prev.unlockedFinishes, finish],
      };
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleUpdateCustomization = useCallback(
    (bikeId: BikeModelId, nextCustom: BikeCustomization) => {
      const normalized = normalizeCustomization(bikeId, nextCustom);
      setSaveData((prev) => {
        const next: GarageSaveData = {
          ...prev,
          customizations: {
            ...prev.customizations,
            [bikeId]: normalized,
          },
        };
        persistSaveData(next);
        if (next.selectedBike === bikeId) {
          multiplayerClient.syncBikeSelection(bikeId, next.selectedRider, normalized);
        }
        return next;
      });
    },
    []
  );

  const handleTestRide = useCallback((bikeId: BikeModelId) => {
    if (isPortraitRef.current) return;
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    audioEngine.unlock();
    const s = saveRef.current;
    setHud(INITIAL_HUD);
    setScreen('test_ride');
    ctrl.startTestRide(
      bikeId,
      s.selectedRider,
      s.upgrades[bikeId],
      s.customizations[bikeId] ?? getDefaultCustomization(bikeId)
    );
  }, []);

  const handleExitTestRide = useCallback(() => {
    audioEngine.playClick();
    const s = saveRef.current;
    controllerRef.current?.enterShowcase(
      s.selectedBike,
      s.selectedRider,
      s.customizations[s.selectedBike]
    );
    setScreen('showroom');
  }, []);

  const handleOpenGarage = useCallback(() => {
    audioEngine.playClick();
    if (isMpRaceRef.current) {
      multiplayerClient.leaveRoom();
      setIsMultiplayerRace(false);
    }
    const s = saveRef.current;
    setViewingBike(s.selectedBike);
    controllerRef.current?.enterGarage(
      s.selectedBike,
      s.selectedRider,
      s.customizations[s.selectedBike]
    );
    setScreen('garage');
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    if (prisonRemainingRef.current > 0) return;
    audioEngine.playClick();
    setMpModalOpen(true);
  }, []);

  return (
    <main
      className="relative w-screen h-screen overflow-hidden"
      style={{
        background: screen === 'garage' ? '#090C11' : '#0B1218',
      }}
    >
      <div
        ref={mountRef}
        data-testid="phaser-canvas-mount"
        className="w-full h-full flex items-center justify-center"
      />

      {debugOverlayOpen && (
        <div
          data-testid="debug-fps-overlay"
          className="fixed top-[116px] left-2 z-50 rounded-md bg-black/80 border border-emerald-400/50 px-2.5 py-1.5 font-mono-num text-[11px] leading-tight text-emerald-300 flex flex-col gap-1"
        >
          <div className="pointer-events-none">{debugStats.fps} FPS · {debugStats.frameMs.toFixed(1)} ms</div>
          <div className="pointer-events-none text-slate-300">steps/f {debugStats.steps} · DPR {debugStats.dpr.toFixed(1)}</div>
          <button
            type="button"
            data-testid="debug-force-van-toggle"
            onClick={() => {
              setForceTrafficVan((prev) => {
                const next = !prev;
                controllerRef.current?.setForceTrafficVan(next);
                return next;
              });
            }}
            className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide border transition cursor-pointer ${
              forceTrafficVan
                ? 'bg-amber-500/30 border-amber-400 text-amber-200'
                : 'bg-slate-800/80 border-slate-600 text-slate-300 hover:border-slate-400'
            }`}
          >
            force van: {forceTrafficVan ? 'ON (1.0)' : 'OFF (0.4)'}
          </button>
          <button
            type="button"
            data-testid="debug-show-anchors-toggle"
            onClick={() => {
              setShowAnchors((prev) => {
                const next = !prev;
                controllerRef.current?.setShowAnchors(next);
                return next;
              });
            }}
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide border transition cursor-pointer ${
              showAnchors
                ? 'bg-cyan-500/30 border-cyan-400 text-cyan-200'
                : 'bg-slate-800/80 border-slate-600 text-slate-300 hover:border-slate-400'
            }`}
          >
            show anchors: {showAnchors ? 'ON' : 'OFF'}
          </button>
        </div>
      )}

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
          prisonRemainingSec={prisonRemainingSec}
          onPlay={startRace}
          onBrowseShowcaseBike={handleBrowseShowcaseBike}
          onOpenShowroom={handleOpenShowroom}
          onOpenGarage={handleOpenGarage}
          onOpenMultiplayer={handleOpenMultiplayer}
          onOpenAudio={handleOpenAudio}
          onToggleMute={handleToggleMute}
          onToggleHeadlight={handleToggleHeadlight}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleDebug={() => setDebugOverlayOpen((prev) => !prev)}
        />
      )}

      {screen === 'showroom' && (
        <ShowroomOverlay
          dinars={saveData.dinars}
          unlockedBikes={saveData.unlockedBikes}
          selectedBike={saveData.selectedBike}
          unlockedFinishes={saveData.unlockedFinishes}
          customizations={saveData.customizations}
          onClose={handleReturnToTitle}
          onSelectBike={handleSelectShowroomBike}
          onBuyBike={handleBuyBike}
          onBuyFinish={handleBuyFinish}
          onUpdateCustomization={handleUpdateCustomization}
          onTestRide={handleTestRide}
        />
      )}

      {screen === 'garage' && (
        <GarageOverlay
          saveData={saveData}
          viewingBike={viewingBike}
          mpConnStatus={mpConnStatus}
          prisonRemainingSec={prisonRemainingSec}
          onBrowseBike={handleBrowseBike}
          onUnlockOrSelectBike={handleUnlockOrSelectBike}
          onPreviewRider={handlePreviewRider}
          onSelectRider={handleSelectRider}
          onBuyRider={handleBuyRider}
          onToggleHelmet={handleToggleHelmet}
          onBuyUpgrade={handleBuyUpgrade}
          onOpenAudio={handleOpenAudio}
          onOpenMultiplayer={handleOpenMultiplayer}
          onBack={handleReturnToTitle}
          onStartRace={startRace}
        />
      )}

      {(screen === 'playing' || screen === 'test_ride') && (
        <>
          <RaceHud
            hud={screen === 'test_ride' ? { ...hud, noticeText: '', calloutText: '' } : hud}
            muted={saveData.muted}
            mpConnStatus={mpConnStatus}
            hudLayout={hudLayout}
            onPause={() => {
              if (screen === 'test_ride') {
                handleExitTestRide();
              } else {
                controllerRef.current?.setPaused(true);
                setScreen('paused');
              }
            }}
            onOpenAudio={handleOpenAudio}
            onToggleMute={handleToggleMute}
            onToggleSiren={handleToggleSiren}
            onToggleFullscreen={handleToggleFullscreen}
            onAnalogControl={handleAnalogControl}
          />
          {screen === 'test_ride' && (
            <button
              type="button"
              onClick={handleExitTestRide}
              className="fixed top-3 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-lg bg-[#0B121C]/90 hover:bg-[#152236] border border-emerald-400/70 text-emerald-200 text-xs font-extrabold tracking-wider uppercase shadow-lg cursor-pointer"
            >
              {hud.noticeText || 'TEST RIDE'} · EXIT
            </button>
          )}
        </>
      )}

      {screen === 'prison' && prisonState && (
        <PrisonScreen
          releaseAtMs={prisonState.releaseAtMs}
          summary={prisonState.summary}
          dinars={saveData.dinars}
          onRelease={handlePrisonRelease}
          onPayBail={handlePayBail}
          onShowResults={() => setScreen('chase_results')}
        />
      )}

      {(screen === 'paused' || screen === 'victory' || screen === 'chase_results') && (
        <StatusModal
          mode={screen}
          isMultiplayer={isMultiplayerRace}
          summary={runSummary}
          chaseSummary={chaseSummary}
          prisonRemainingSec={prisonRemainingSec}
          onResume={() => {
            controllerRef.current?.setPaused(false);
            setScreen('playing');
          }}
          onBackToPrison={() => setScreen('prison')}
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
          lowQuality={lowQuality}
          helmetEnabled={saveData.helmetEnabled}
          onToggleLowQuality={handleToggleLowQuality}
          onToggleHelmet={handleToggleHelmet}
          onOpenHudEditor={handleOpenHudEditor}
          onToggleMute={handleToggleMute}
          onChangeSettings={handleChangeAudioSettings}
          onClose={handleCloseAudio}
        />
      )}

      {hudEditorOpen && (
        <HudLayoutEditor
          initialLayout={hudLayout ?? DEFAULT_HUD_LAYOUT}
          onSave={handleSaveHudLayout}
          onCancel={handleCancelHudEditor}
        />
      )}

      {mpModalOpen && (
        <MultiplayerLobbyModal
          selectedBike={saveData.selectedBike}
          selectedRider={saveData.selectedRider}
          selectedCustomization={saveData.customizations[saveData.selectedBike]}
          onClose={() => {
            audioEngine.playClick();
            setMpModalOpen(false);
          }}
        />
      )}

      {isPortrait && (
        <div
          data-testid="portrait-rotate-overlay"
          dir="rtl"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-[#0B1218] text-white px-6 text-center select-none"
        >
          <div className="w-24 h-24 rounded-3xl border-2 border-amber-400/80 bg-slate-900/90 flex items-center justify-center">
            <svg
              viewBox="0 0 64 64"
              className="w-14 h-14 text-amber-300"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <g className="origin-center -rotate-12">
                <rect x="21" y="11" width="22" height="42" rx="4" />
                <circle cx="32" cy="46" r="1.8" fill="currentColor" stroke="none" />
              </g>
              <path d="M10 30a22 22 0 0 1 11-18" className="animate-pulse" />
              <polyline points="15 11 21 12 19 18" className="animate-pulse" />
              <path d="M54 34a22 22 0 0 1-11 18" className="animate-pulse" />
              <polyline points="49 53 43 52 45 46" className="animate-pulse" />
            </svg>
          </div>
          <p className="text-3xl font-extrabold tracking-wide text-white">
            دوّر هاتفك للعب
          </p>
        </div>
      )}
    </main>
  );
}
