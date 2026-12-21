import {
  AUDIO_PROFILES,
  type AudioAssetSlot,
  computeBusGains,
  computeEngineMix,
  DEFAULT_AUDIO_VOLUME_SETTINGS,
  type MotorcycleAudioProfile,
  resolveAudioProfileId,
  TEMP_WAV_ASSETS,
} from './audioProfiles';
import type { AudioProfileId, AudioVolumeSettings, BikeModelId } from './types';

export interface EngineTelemetryUpdate {
  speedKmh: number;
  maxSpeedKmh: number;
  throttle: number;
  brakePressure: number;
  isWheelie: boolean;
  isBurnout?: boolean;
  burnoutIntensity?: number;
  justTouchedDownStrength?: number;
  active: boolean;
}

export interface AudioSystemStatus {
  contextState: AudioContextState | 'uninitialized';
  activeProfileId: AudioProfileId;
  engineRunning: boolean;
  enginePaused: boolean;
  currentRpm: number;
  decodedUrls: string[];
  failedUrls: string[];
  lastEvent: string;
  volumeSettings: AudioVolumeSettings;
  muted: boolean;
}

type StatusListener = (status: AudioSystemStatus) => void;

interface LoopLayerNodes {
  source: AudioBufferSourceNode;
  gain: GainNode;
  baseRate: number;
  baseGain: number;
}

interface EngineSessionNodes {
  sessionId: number;
  profile: MotorcycleAudioProfile;
  sessionGain: GainNode;
  hpf: BiquadFilterNode;
  lowShelf: BiquadFilterNode;
  presence: BiquadFilterNode;
  resonantPeak: BiquadFilterNode | null;
  dynamicLpf: BiquadFilterNode;
  idleCadenceGain: GainNode;
  idleLfoOsc: OscillatorNode;
  idleLfoGain: GainNode;
  subOsc: OscillatorNode | null;
  subGain: GainNode | null;
  tireNoiseSource: AudioBufferSourceNode;
  tireFilter: BiquadFilterNode;
  tireGain: GainNode;
  fallbackOsc: OscillatorNode;
  fallbackSub: OscillatorNode;
  fallbackGain: GainNode;
  layers: Partial<Record<'idleLoop' | 'accelLoop' | 'highRpmLoop' | 'decelLoop', LoopLayerNodes>>;
  buffersAttached: boolean;
}

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = Math.max(0, amount) * 18;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = k === 0 ? x : ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

class MotoAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private engineBus: GainNode | null = null;
  private popBus: GainNode | null = null;
  private ignitionBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private activeOneShotVoices = 0;
  private readonly maxVoices = 12;

  private muted = false;
  private volumeSettings: AudioVolumeSettings = { ...DEFAULT_AUDIO_VOLUME_SETTINGS };
  private currentBikeId: BikeModelId = 'driver_rr';
  private activeProfileId: AudioProfileId = 'driver_rr';

  private session: EngineSessionNodes | null = null;
  private sessionCounter = 0;
  private enginePaused = false;
  private currentRpm = 0;
  private lastEvent = 'Ready';

  // Edge detection for realistic exhaust pops & smooth deceleration
  private prevThrottle = 0;
  private prevBraking = false;
  private prevRpmBand = 0;
  private lastPopTimeMs = 0;

  // Cached HTTP & decoded AudioBuffers
  private rawFetchPromises = new Map<string, Promise<ArrayBuffer | null>>();
  private decodedBuffers = new Map<string, AudioBuffer>();
  private loopSliceCache = new Map<string, AudioBuffer>();
  private oneShotSliceCache = new Map<string, AudioBuffer>();
  private tireNoiseBuffer: AudioBuffer | null = null;
  private failedUrls = new Set<string>();
  private decodeInFlight = false;

  private listeners = new Set<StatusListener>();
  private gestureUnlockerInstalled = false;
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private vanIdleVoice: { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode } | null = null;

  public subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatusSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitStatus(): void {
    const snap = this.getStatusSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public getStatusSnapshot(): AudioSystemStatus {
    return {
      contextState: this.ctx ? this.ctx.state : 'uninitialized',
      activeProfileId: this.activeProfileId,
      engineRunning: Boolean(this.session),
      enginePaused: this.enginePaused,
      currentRpm: this.currentRpm,
      decodedUrls: Array.from(this.decodedBuffers.keys()),
      failedUrls: Array.from(this.failedUrls),
      lastEvent: this.lastEvent,
      volumeSettings: { ...this.volumeSettings },
      muted: this.muted,
    };
  }

  public getVolumeSettings(): AudioVolumeSettings {
    return { ...this.volumeSettings };
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyBusVolumes();
    this.emitStatus();
  }

  public setVolumeSettings(partial: Partial<AudioVolumeSettings>): void {
    const prevOverride = this.volumeSettings.profileOverride;
    this.volumeSettings = { ...this.volumeSettings, ...partial };
    this.applyBusVolumes();

    if (partial.profileOverride !== undefined && partial.profileOverride !== prevOverride) {
      const nextProfile = resolveAudioProfileId(
        this.currentBikeId,
        this.volumeSettings.profileOverride
      );
      this.activeProfileId = nextProfile;
      if (this.session) {
        const wasPaused = this.enginePaused;
        this.stopEngine(false);
        this.startEngine(this.currentBikeId);
        if (wasPaused) this.setRacePaused(true);
      }
    }
    this.emitStatus();
  }

  public installGestureUnlocker(): void {
    if (typeof window === 'undefined' || this.gestureUnlockerInstalled) return;
    this.gestureUnlockerInstalled = true;

    const handleGesture = () => {
      this.unlock();
    };

    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('touchstart', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
  }

  public preloadAllAssets(): void {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    const urls = Object.values(TEMP_WAV_ASSETS);
    for (const url of urls) {
      void this.fetchRawAudio(url);
    }
  }

  private fetchRawAudio(url: string): Promise<ArrayBuffer | null> {
    const existing = this.rawFetchPromises.get(url);
    if (existing) return existing;

    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .catch(() => {
        this.failedUrls.add(url);
        this.emitStatus();
        return null;
      });

    this.rawFetchPromises.set(url, promise);
    return promise;
  }

  private ensureContextGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.masterGain = this.ctx.createGain();
      this.masterCompressor =
        typeof this.ctx.createDynamicsCompressor === 'function'
          ? this.ctx.createDynamicsCompressor()
          : null;
      this.engineBus = this.ctx.createGain();
      this.popBus = this.ctx.createGain();
      this.ignitionBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();

      this.engineBus.connect(this.masterGain);
      this.popBus.connect(this.masterGain);
      this.ignitionBus.connect(this.masterGain);
      this.sfxBus.connect(this.masterGain);
      if (this.masterCompressor) {
        this.masterCompressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        this.masterCompressor.knee.setValueAtTime(18, this.ctx.currentTime);
        this.masterCompressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        this.masterCompressor.attack.setValueAtTime(0.006, this.ctx.currentTime);
        this.masterCompressor.release.setValueAtTime(0.14, this.ctx.currentTime);
        this.masterGain.connect(this.masterCompressor);
        this.masterCompressor.connect(this.ctx.destination);
      } else {
        this.masterGain.connect(this.ctx.destination);
      }

      this.applyBusVolumes();
    }

    return this.ctx;
  }

  private applyBusVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.engineBus || !this.popBus || !this.ignitionBus || !this.sfxBus) {
      return;
    }
    const now = this.ctx.currentTime;
    const gains = computeBusGains(this.volumeSettings, this.muted);
    this.masterGain.gain.setTargetAtTime(Math.max(0.0001, gains.master), now, 0.03);
    this.engineBus.gain.setTargetAtTime(gains.engine, now, 0.03);
    this.popBus.gain.setTargetAtTime(gains.exhaustPops, now, 0.03);
    this.ignitionBus.gain.setTargetAtTime(gains.startupShutdown, now, 0.03);
    this.sfxBus.gain.setTargetAtTime(gains.effects, now, 0.03);
  }

  public unlock(): void {
    this.installGestureUnlocker();
    const ctx = this.ensureContextGraph();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        this.emitStatus();
      }).catch(() => {});
    }

    void this.decodeAllPendingBuffers();
  }

  private async decodeAllPendingBuffers(): Promise<void> {
    if (!this.ctx || this.decodeInFlight) return;
    this.decodeInFlight = true;
    try {
      const urls = Object.values(TEMP_WAV_ASSETS);
      await Promise.all(
        urls.map(async (url) => {
          if (!this.ctx || this.decodedBuffers.has(url)) return;
          const raw = await this.fetchRawAudio(url);
          if (!raw || !this.ctx) return;
          try {
            const decoded = await this.ctx.decodeAudioData(raw.slice(0));
            this.decodedBuffers.set(url, decoded);
            this.failedUrls.delete(url);
          } catch {
            this.failedUrls.add(url);
          }
        })
      );

      // Attach decoded loops seamlessly to an active engine session if it started before decode finished
      if (this.session && !this.session.buffersAttached) {
        this.attachWavLoopsToSession(this.session);
      }
      this.emitStatus();
    } finally {
      this.decodeInFlight = false;
    }
  }

  /**
   * Builds a click-free crossfaded looping AudioBuffer from [clipStartSec..clipEndSec].
   */
  private getLoopSliceBuffer(slot: AudioAssetSlot): AudioBuffer | null {
    const src = this.decodedBuffers.get(slot.url);
    if (!src || !this.ctx) return null;

    const key = `loop:${slot.url}:${slot.clipStartSec}:${slot.clipEndSec}:${slot.crossfadeSec}`;
    const cached = this.loopSliceCache.get(key);
    if (cached) return cached;

    const sr = src.sampleRate;
    const total = src.length;
    const startSample = Math.max(0, Math.min(total - 1024, Math.floor(slot.clipStartSec * sr)));
    const endSample = Math.max(startSample + 2048, Math.min(total, Math.floor(slot.clipEndSec * sr)));
    const len = endSample - startSample;
    const fadeSamples = Math.min(Math.floor(len * 0.2), Math.max(128, Math.floor(slot.crossfadeSec * sr)));

    const out = this.ctx.createBuffer(src.numberOfChannels, len, sr);
    for (let ch = 0; ch < src.numberOfChannels; ch++) {
      const srcData = src.getChannelData(ch);
      const outData = out.getChannelData(ch);

      for (let i = 0; i < len; i++) {
        outData[i] = srcData[startSample + i];
      }

      // Equal-power crossfade overlap at loop seam for zero clicks
      const preStart = Math.max(0, startSample - fadeSamples);
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        const tailIdx = len - fadeSamples + i;
        const wrapIdx = Math.min(total - 1, preStart + i);
        outData[tailIdx] = outData[tailIdx] * fadeOut + srcData[wrapIdx] * fadeIn;
      }
    }

    this.loopSliceCache.set(key, out);
    return out;
  }

  /**
   * Builds a clean fade-in/fade-out one-shot AudioBuffer for startup, shutdown, and exhaust pops.
   */
  private getOneShotSliceBuffer(slot: AudioAssetSlot, fadeOutSec = 0.08): AudioBuffer | null {
    const src = this.decodedBuffers.get(slot.url);
    if (!src || !this.ctx) return null;

    const key = `one:${slot.url}:${slot.clipStartSec}:${slot.clipEndSec}:${fadeOutSec}`;
    const cached = this.oneShotSliceCache.get(key);
    if (cached) return cached;

    const sr = src.sampleRate;
    const total = src.length;
    const startSample = Math.max(0, Math.min(total - 512, Math.floor(slot.clipStartSec * sr)));
    const endSample = Math.max(startSample + 512, Math.min(total, Math.floor(slot.clipEndSec * sr)));
    const len = endSample - startSample;
    const fadeInSamples = Math.min(Math.floor(len * 0.12), Math.floor(0.012 * sr));
    const fadeOutSamples = Math.min(Math.floor(len * 0.45), Math.floor(fadeOutSec * sr));

    const out = this.ctx.createBuffer(src.numberOfChannels, len, sr);
    for (let ch = 0; ch < src.numberOfChannels; ch++) {
      const srcData = src.getChannelData(ch);
      const outData = out.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        let env = 1;
        if (i < fadeInSamples) env *= i / Math.max(1, fadeInSamples);
        if (i >= len - fadeOutSamples) env *= (len - i) / Math.max(1, fadeOutSamples);
        outData[i] = srcData[startSample + i] * env;
      }
    }

    this.oneShotSliceCache.set(key, out);
    return out;
  }

  private attachWavLoopsToSession(session: EngineSessionNodes): void {
    if (!this.ctx || session.buffersAttached) return;

    const keys: ('idleLoop' | 'accelLoop' | 'highRpmLoop' | 'decelLoop')[] = [
      'idleLoop',
      'accelLoop',
      'highRpmLoop',
      'decelLoop',
    ];

    const buffers: Partial<Record<(typeof keys)[number], AudioBuffer>> = {};
    for (const k of keys) {
      const buf = this.getLoopSliceBuffer(session.profile.slots[k]);
      if (!buf) return; // wait until all 4 loop slices are decoded
      buffers[k] = buf;
    }

    const now = this.ctx.currentTime;
    for (const k of keys) {
      const slot = session.profile.slots[k];
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buffers[k]!;
      src.loop = true;
      src.playbackRate.setValueAtTime(slot.baseRate, now);
      gain.gain.setValueAtTime(k === 'idleLoop' ? slot.baseGain * 0.85 : 0.0001, now);

      src.connect(gain);
      gain.connect(k === 'idleLoop' ? session.idleCadenceGain : session.hpf);
      src.start(now);

      session.layers[k] = {
        source: src,
        gain,
        baseRate: slot.baseRate,
        baseGain: slot.baseGain,
      };
    }

    session.buffersAttached = true;
    // Fade out minimal fallback oscillator once real decoded WAV loops are running
    session.fallbackGain.gain.setTargetAtTime(0.0001, now, 0.08);
  }

  private getTireNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.tireNoiseBuffer && this.tireNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.tireNoiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.62 + white * 0.38;
      data[i] = last;
    }
    this.tireNoiseBuffer = buf;
    return buf;
  }

  public startEngine(bikeId: BikeModelId = this.currentBikeId): void {
    this.currentBikeId = bikeId;
    this.activeProfileId = resolveAudioProfileId(bikeId, this.volumeSettings.profileOverride);
    this.unlock();

    if (!this.ctx || !this.engineBus) return;
    if (this.session && this.session.profile.id === this.activeProfileId) {
      this.setRacePaused(false);
      return;
    }
    if (this.session) {
      this.stopEngine(false);
    }

    const profile = AUDIO_PROFILES[this.activeProfileId];
    const now = this.ctx.currentTime;
    const sessionId = ++this.sessionCounter;
    this.enginePaused = false;
    this.prevThrottle = 0;
    this.prevBraking = false;
    this.prevRpmBand = 0;

    try {
      const hpf = this.ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.setValueAtTime(profile.highPassHz, now);

      const lowShelf = this.ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.setValueAtTime(115, now);
      lowShelf.gain.setValueAtTime(profile.lowShelfDb, now);

      const presence = this.ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.setValueAtTime(profile.presenceHz, now);
      presence.gain.setValueAtTime(profile.presenceDb, now);
      presence.Q.setValueAtTime(profile.presenceQ, now);

      const dynamicLpf = this.ctx.createBiquadFilter();
      dynamicLpf.type = 'lowpass';
      dynamicLpf.frequency.setValueAtTime(profile.lowPassIdleHz, now);
      dynamicLpf.Q.setValueAtTime(profile.lowPassQ, now);

      const shaper = this.ctx.createWaveShaper();
      shaper.curve = makeDriveCurve(profile.driveAmount);
      shaper.oversample = '2x';

      const sessionGain = this.ctx.createGain();
      const targetVol = 0.95 * (profile.transform?.volumeScale ?? 1.0);
      sessionGain.gain.setValueAtTime(0.0001, now);
      // Smooth startup fade-in into idle
      sessionGain.gain.setTargetAtTime(targetVol, now + 0.1, 0.16);

      // Optional resonant ringing peak for 2-stroke moped / aggressive triple rasp
      let resonantPeak: BiquadFilterNode | null = null;
      if (profile.transform?.resonantBandHz) {
        resonantPeak = this.ctx.createBiquadFilter();
        resonantPeak.type = 'peaking';
        resonantPeak.frequency.setValueAtTime(profile.transform.resonantBandHz, now);
        resonantPeak.Q.setValueAtTime(profile.transform.resonantBandQ ?? 2.6, now);
        resonantPeak.gain.setValueAtTime(profile.transform.resonantBandDb ?? 6.0, now);
      }

      // Natural "tak tak tak" idle cadence / AM firing pulse LFO (fades out cleanly as RPM climbs)
      const idleCadenceGain = this.ctx.createGain();
      idleCadenceGain.gain.setValueAtTime(1.0, now);
      const idleLfoOsc = this.ctx.createOscillator();
      const idleLfoGain = this.ctx.createGain();
      idleLfoOsc.type = 'sine';
      idleLfoOsc.frequency.setValueAtTime(profile.transform?.amFreqHz ?? profile.idleCadenceHz, now);
      idleLfoGain.gain.setValueAtTime(profile.transform?.amDepth ?? profile.idlePulseDepth, now);
      idleLfoOsc.connect(idleLfoGain);
      idleLfoGain.connect(idleCadenceGain.gain);
      idleCadenceGain.connect(hpf);
      idleLfoOsc.start(now);

      // Optional pre-allocated sub-oscillator for 3-cylinder deep growl (zero per-frame allocation)
      let subOsc: OscillatorNode | null = null;
      let subGain: GainNode | null = null;
      if (profile.transform?.subOscLevel && profile.transform.subOscLevel > 0) {
        subOsc = this.ctx.createOscillator();
        subGain = this.ctx.createGain();
        subOsc.type = 'triangle';
        subOsc.frequency.setValueAtTime(42, now);
        subGain.gain.setValueAtTime(0.0001, now);
        subOsc.connect(subGain);
        subGain.connect(dynamicLpf);
        subOsc.start(now);
      }

      // Pooled continuous tire friction / burnout screech channel on sfxBus
      const tireNoiseSource = this.ctx.createBufferSource();
      tireNoiseSource.buffer = this.getTireNoiseBuffer(this.ctx);
      tireNoiseSource.loop = true;
      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.setValueAtTime(1150, now);
      tireFilter.Q.setValueAtTime(2.6, now);
      const tireGain = this.ctx.createGain();
      tireGain.gain.setValueAtTime(0.0001, now);
      tireNoiseSource.connect(tireFilter);
      tireFilter.connect(tireGain);
      if (this.sfxBus) tireGain.connect(this.sfxBus);
      tireNoiseSource.start(now);

      // Gentle standby oscillator active ONLY while WAV buffers finish initial decode
      const fallbackOsc = this.ctx.createOscillator();
      const fallbackSub = this.ctx.createOscillator();
      const fallbackGain = this.ctx.createGain();
      fallbackOsc.type =
        profile.id === 'peugeot_103' || profile.id === 'peugeot_vogue' ? 'sawtooth' : 'triangle';
      const fallbackFreq =
        profile.id === 'tmax'
          ? 48
          : profile.id === 'sym_fiddle3'
            ? 56
            : profile.id === 'naked_triple'
              ? 52
              : profile.id === 'driver_rr'
                ? 66
                : profile.id === 'vms'
                  ? 58
                  : profile.id === 'peugeot_vogue'
                    ? 124
                    : 92;
      fallbackOsc.frequency.setValueAtTime(fallbackFreq, now);
      fallbackSub.type = 'sine';
      fallbackSub.frequency.setValueAtTime(fallbackFreq * 0.5, now);
      fallbackGain.gain.setValueAtTime(0.045, now);

      fallbackOsc.connect(fallbackGain);
      fallbackSub.connect(fallbackGain);
      fallbackGain.connect(idleCadenceGain);
      fallbackOsc.start(now);
      fallbackSub.start(now);

      hpf.connect(lowShelf);
      lowShelf.connect(presence);
      if (resonantPeak) {
        presence.connect(resonantPeak);
        resonantPeak.connect(shaper);
      } else {
        presence.connect(shaper);
      }
      shaper.connect(dynamicLpf);
      dynamicLpf.connect(sessionGain);
      sessionGain.connect(this.engineBus);

      this.session = {
        sessionId,
        profile,
        sessionGain,
        hpf,
        lowShelf,
        presence,
        resonantPeak,
        dynamicLpf,
        idleCadenceGain,
        idleLfoOsc,
        idleLfoGain,
        subOsc,
        subGain,
        tireNoiseSource,
        tireFilter,
        tireGain,
        fallbackOsc,
        fallbackSub,
        fallbackGain,
        layers: {},
        buffersAttached: false,
      };

      this.attachWavLoopsToSession(this.session);
      this.playSlotOneShot(profile.slots.startup, this.ignitionBus, profile.slots.startup.baseRate, 0.55, 0.12);

      this.lastEvent = `${profile.displayName} Engine Started`;
      this.emitStatus();
    } catch {
      // Ignore audio failures in unsupported/headless environments
    }
  }

  public updateEngine(input: EngineTelemetryUpdate): void {
    const s = this.session;
    if (!this.ctx || !s) return;

    const now = this.ctx.currentTime;
    if (!input.active || this.enginePaused || this.muted) {
      s.sessionGain.gain.setTargetAtTime(0.0001, now, 0.06);
      s.tireGain.gain.setTargetAtTime(0.0001, now, 0.05);
      return;
    }

    const targetVol = 0.95 * (s.profile.transform?.volumeScale ?? 1.0);
    s.sessionGain.gain.setTargetAtTime(targetVol, now, 0.08);
    const mix = computeEngineMix(s.profile, { ...input, timeSec: now });
    this.currentRpm = mix.rpmNormalized;

    // Modulate idle "tak tak tak" cadence depth (prominent at idle, smooths out as RPM climbs)
    s.idleLfoGain.gain.setTargetAtTime(mix.idlePulseDepth, now, 0.06);

    // Modulate pre-allocated 3-cyl sub-oscillator for deeper triple rumble
    if (s.subOsc && s.subGain && s.profile.transform?.subOscLevel) {
      s.subOsc.frequency.setTargetAtTime(34 + mix.rpmNormalized * 62, now, 0.05);
      s.subGain.gain.setTargetAtTime(
        s.profile.transform.subOscLevel * (0.35 + mix.rpmNormalized * 0.65) * 0.25,
        now,
        0.06
      );
    }

    // Modulate continuous tire brake friction or stationary burnout screech
    const tireTargetGain = Math.max(mix.brakeSquealGain * 0.18, mix.burnoutScreechGain * 0.24);
    const tireTargetFreq = input.isBurnout
      ? 1420 + (input.burnoutIntensity ?? 0.5) * 620
      : 920 + mix.rpmNormalized * 380;
    s.tireFilter.frequency.setTargetAtTime(tireTargetFreq, now, 0.05);
    s.tireFilter.Q.setTargetAtTime(input.isBurnout ? 3.8 : 2.1, now, 0.06);
    s.tireGain.gain.setTargetAtTime(Math.max(0.0001, tireTargetGain), now, 0.05);

    // Update decoded WAV loop crossfades and continuous RPM pitch without restarting nodes
    if (s.buffersAttached) {
      const { idleLoop, accelLoop, highRpmLoop, decelLoop } = s.layers;
      if (idleLoop) {
        idleLoop.gain.gain.setTargetAtTime(idleLoop.baseGain * mix.idleGain, now, 0.06);
        idleLoop.source.playbackRate.setTargetAtTime(
          idleLoop.baseRate * (0.85 + mix.rpmNormalized * 0.45),
          now,
          0.07
        );
      }
      if (accelLoop) {
        accelLoop.gain.gain.setTargetAtTime(accelLoop.baseGain * mix.accelGain, now, 0.06);
        accelLoop.source.playbackRate.setTargetAtTime(
          accelLoop.baseRate * mix.playbackRateScale,
          now,
          0.055
        );
      }
      if (highRpmLoop) {
        highRpmLoop.gain.gain.setTargetAtTime(highRpmLoop.baseGain * mix.highRpmGain, now, 0.06);
        highRpmLoop.source.playbackRate.setTargetAtTime(
          highRpmLoop.baseRate * (0.82 + mix.rpmNormalized * 0.42),
          now,
          0.055
        );
      }
      if (decelLoop) {
        decelLoop.gain.gain.setTargetAtTime(decelLoop.baseGain * mix.decelGain, now, 0.09);
        decelLoop.source.playbackRate.setTargetAtTime(
          decelLoop.baseRate * (0.76 + mix.rpmNormalized * 0.35),
          now,
          0.11
        );
      }
    } else {
      const baseHz =
        s.profile.id === 'tmax'
          ? 46
          : s.profile.id === 'driver_rr'
            ? 64
            : s.profile.id === 'vms'
              ? 56
              : 88;
      const hz = baseHz * (0.9 + mix.rpmNormalized * 1.4);
      s.fallbackOsc.frequency.setTargetAtTime(hz, now, 0.06);
      s.fallbackSub.frequency.setTargetAtTime(hz * 0.5, now, 0.06);
    }

    s.dynamicLpf.frequency.setTargetAtTime(mix.filterCutoffHz, now, 0.07);

    // Exhaust pop detection (throttle lift-off, heavy brake entry, touchdown, or decel overrun band)
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const throttleChopped = this.prevThrottle > 0.45 && input.throttle < 0.12 && mix.rpmNormalized > 0.4;
    const brakeEntered =
      !input.isBurnout && !this.prevBraking && input.brakePressure > 0.35 && mix.rpmNormalized > 0.48;
    const touchedDown = (input.justTouchedDownStrength ?? 0) > 0.25 && mix.rpmNormalized > 0.35;
    const decelBand = input.throttle < 0.1 && mix.rpmNormalized > 0.32 ? Math.floor(mix.rpmNormalized * 4) : 0;
    const overrunStep = decelBand > 0 && this.prevRpmBand > decelBand;

    const popCooldownMs = s.profile.transform?.decelCrackles ? 190 : 290;
    if ((throttleChopped || brakeEntered || touchedDown || overrunStep) && nowMs - this.lastPopTimeMs > popCooldownMs) {
      this.lastPopTimeMs = nowMs;
      this.triggerExhaustPop(s.profile, mix.rpmNormalized);
    }

    this.prevThrottle = input.throttle;
    this.prevBraking = input.brakePressure > 0.25;
    this.prevRpmBand = decelBand;
  }

  public triggerExhaustPop(
    profile: MotorcycleAudioProfile = AUDIO_PROFILES[this.activeProfileId],
    intensity = 0.75
  ): void {
    if (this.muted || !this.ctx || !this.popBus) return;
    if (computeBusGains(this.volumeSettings, this.muted).exhaustPops <= 0.01) return;
    if (this.activeOneShotVoices >= this.maxVoices) return;

    const now = this.ctx.currentTime;
    const popCount = profile.transform?.decelCrackles && intensity > 0.65 ? 3 : intensity > 0.68 ? 2 : 1;

    for (let i = 0; i < popCount; i++) {
      const delay = i * (0.075 + Math.random() * 0.055);
      const rateJitter =
        profile.popRateMin + Math.random() * (profile.popRateMax - profile.popRateMin);
      const gainScale = profile.popBaseGain * (0.72 + intensity * 0.35) * (i === 0 ? 1 : 0.72);

      // Filtered transient from profile's exhaustPop slot
      const slice = this.getOneShotSliceBuffer(profile.slots.exhaustPop, 0.06);
      if (slice) {
        const src = this.ctx.createBufferSource();
        const bpf = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        src.buffer = slice;
        src.playbackRate.setValueAtTime(rateJitter, now + delay);

        bpf.type = 'bandpass';
        bpf.frequency.setValueAtTime(profile.popFilterHz * (0.9 + Math.random() * 0.25), now + delay);
        bpf.Q.setValueAtTime(1.4, now + delay);

        gain.gain.setValueAtTime(0.0001, now + delay);
        gain.gain.linearRampToValueAtTime(gainScale, now + delay + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.16);

        src.connect(bpf);
        bpf.connect(gain);
        gain.connect(this.popBus);
        this.activeOneShotVoices++;
        src.onended = () => {
          this.activeOneShotVoices = Math.max(0, this.activeOneShotVoices - 1);
        };
        src.start(now + delay);
        src.stop(now + delay + 0.2);
      } else {
        // Fallback crisp synth pop while WAV loads
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(profile.popFilterHz * 0.32, now + delay);
        osc.frequency.exponentialRampToValueAtTime(52, now + delay + 0.08);
        gain.gain.setValueAtTime(gainScale * 0.45, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.09);
        osc.connect(gain);
        gain.connect(this.popBus);
        this.activeOneShotVoices++;
        osc.onended = () => {
          this.activeOneShotVoices = Math.max(0, this.activeOneShotVoices - 1);
        };
        osc.start(now + delay);
        osc.stop(now + delay + 0.1);
      }
    }
  }

  private playSlotOneShot(
    slot: AudioAssetSlot,
    bus: GainNode | null,
    playbackRate: number,
    gainScale: number,
    fadeOutSec: number
  ): void {
    if (!this.ctx || !bus || this.muted) return;
    const slice = this.getOneShotSliceBuffer(slot, fadeOutSec);
    if (!slice) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = slice;
    src.playbackRate.setValueAtTime(playbackRate, now);
    gain.gain.setValueAtTime(Math.max(0.001, slot.baseGain * gainScale), now);

    src.connect(gain);
    gain.connect(bus);
    src.start(now);
  }

  public setRacePaused(paused: boolean): void {
    this.enginePaused = paused;
    if (!this.ctx || !this.session) return;
    const now = this.ctx.currentTime;
    if (paused || this.muted) {
      this.session.sessionGain.gain.setTargetAtTime(0.0001, now, 0.05);
    } else {
      this.session.sessionGain.gain.setTargetAtTime(0.95, now, 0.08);
    }
    this.emitStatus();
  }

  public stopEngine(playShutdownSound = true): void {
    const s = this.session;
    if (!s) return;
    this.session = null;
    this.enginePaused = false;
    this.currentRpm = 0;

    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }

    if (this.ctx) {
      const now = this.ctx.currentTime;
      try {
        s.sessionGain.gain.setTargetAtTime(0.0001, now, 0.06);
        s.tireGain.gain.setTargetAtTime(0.0001, now, 0.05);
        if (playShutdownSound) {
          this.playSlotOneShot(
            s.profile.slots.shutdown,
            this.ignitionBus,
            s.profile.slots.shutdown.baseRate,
            0.55,
            0.35
          );
          this.lastEvent = `${s.profile.displayName} Engine Shutdown`;
        }
      } catch {
        // ignore
      }

      setTimeout(() => {
        try {
          s.idleLfoOsc.stop();
          s.subOsc?.stop();
          s.tireNoiseSource.stop();
          s.fallbackOsc.stop();
          s.fallbackSub.stop();
          for (const layer of Object.values(s.layers)) {
            layer?.source.stop();
          }
          s.sessionGain.disconnect();
          s.tireGain.disconnect();
        } catch {
          // already stopped
        }
      }, 220);
    }
    this.emitStatus();
  }

  /**
   * Used in the Audio Settings test bench so players can audition each profile's
   * Startup, Acceleration/High-RPM rev, Smooth Decel + Exhaust Pops, and Shutdown.
   */
  public previewProfileAction(
    profileId: AudioProfileId,
    action: 'start' | 'rev' | 'decel_pop' | 'shutdown'
  ): void {
    this.unlock();
    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }

    const prevOverride = this.volumeSettings.profileOverride;
    this.volumeSettings = { ...this.volumeSettings, profileOverride: profileId };
    this.activeProfileId = profileId;

    if (action === 'shutdown') {
      if (this.session) {
        this.stopEngine(true);
      } else if (this.ctx) {
        const profile = AUDIO_PROFILES[profileId];
        this.playSlotOneShot(
          profile.slots.shutdown,
          this.ignitionBus,
          profile.slots.shutdown.baseRate,
          0.55,
          0.35
        );
        this.lastEvent = `${profile.displayName} Shutdown Preview`;
      }
      this.volumeSettings = { ...this.volumeSettings, profileOverride: prevOverride };
      this.emitStatus();
      return;
    }

    if (!this.session || this.session.profile.id !== profileId) {
      this.stopEngine(false);
      this.startEngine(profileId === 'tmax' ? 'tmax' : 'driver_rr');
    } else {
      this.setRacePaused(false);
    }

    const profile = AUDIO_PROFILES[profileId];
    if (action === 'start') {
      this.updateEngine({
        speedKmh: 0,
        maxSpeedKmh: 170,
        throttle: 0,
        brakePressure: 0,
        isWheelie: false,
        active: true,
      });
      this.lastEvent = `${profile.displayName} Idle Preview`;
    } else if (action === 'rev') {
      this.updateEngine({
        speedKmh: 162,
        maxSpeedKmh: 170,
        throttle: 1,
        brakePressure: 0,
        isWheelie: true,
        active: true,
      });
      this.lastEvent = `${profile.displayName} High-RPM Rev`;
      this.previewTimer = setTimeout(() => {
        if (!this.session || this.session.profile.id !== profileId) return;
        this.updateEngine({
          speedKmh: 18,
          maxSpeedKmh: 170,
          throttle: 0,
          brakePressure: 0.4,
          isWheelie: false,
          active: true,
        });
      }, 1500);
    } else if (action === 'decel_pop') {
      this.updateEngine({
        speedKmh: 115,
        maxSpeedKmh: 170,
        throttle: 0,
        brakePressure: 0.65,
        isWheelie: false,
        active: true,
      });
      this.triggerExhaustPop(profile, 0.9);
      this.lastEvent = `${profile.displayName} Decel + Exhaust Pop`;
    }

    this.volumeSettings = { ...this.volumeSettings, profileOverride: prevOverride };
    this.emitStatus();
  }

  public playTouchdown(strength: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.sfxBus) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(108, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);

    const vol = Math.min(0.22, 0.06 + strength * 0.14);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playVictory(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.sfxBus) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxBus) return;
      const start = this.ctx.currentTime + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  public playClick(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.sfxBus) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Short synthesized confirmation chime when buying a bike or premium finish.
   */
  public playPurchase(): void {
    if (this.muted) return;
    if (computeBusGains(this.volumeSettings, this.muted).effects <= 0.01) return;
    this.unlock();
    if (!this.ctx || !this.sfxBus) return;

    const now = this.ctx.currentTime;
    const notes = [587.33, 880, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxBus) return;
      const start = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  /**
   * Plays selected bike idle preview softly in Showroom/Garage without interrupting race state.
   */
  public startIdlePreview(bikeId: BikeModelId): void {
    if (this.muted) return;
    this.currentBikeId = bikeId;
    this.activeProfileId = resolveAudioProfileId(bikeId, this.volumeSettings.profileOverride);
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (!this.session || this.session.profile.id !== this.activeProfileId) {
      this.startEngine(bikeId);
    } else {
      this.setRacePaused(false);
    }
    this.updateEngine({
      speedKmh: 0,
      maxSpeedKmh: 160,
      throttle: 0,
      brakePressure: 0,
      isWheelie: false,
      active: true,
    });
  }

  /**
   * Rev burst when tapping or holding the Showroom stage / REV button.
   */
  public revPreviewBurst(bikeId: BikeModelId, held: boolean): void {
    this.unlock();
    if (this.muted) return;
    this.currentBikeId = bikeId;
    this.activeProfileId = resolveAudioProfileId(bikeId, this.volumeSettings.profileOverride);
    if (!this.session || this.session.profile.id !== this.activeProfileId) {
      this.startEngine(bikeId);
    } else {
      this.setRacePaused(false);
    }
    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    const profile = AUDIO_PROFILES[this.activeProfileId];
    if (held) {
      this.updateEngine({
        speedKmh: 135,
        maxSpeedKmh: 160,
        throttle: 1,
        brakePressure: 0,
        isWheelie: true,
        active: true,
      });
    } else {
      this.updateEngine({
        speedKmh: 0,
        maxSpeedKmh: 160,
        throttle: 0,
        brakePressure: 0.25,
        isWheelie: false,
        active: true,
      });
      if (profile.transform?.brapOnRelease || profile.transform?.decelCrackles) {
        this.triggerExhaustPop(profile, 0.85);
      }
    }
  }

  private remoteVoices: {
    osc: OscillatorNode;
    filter: BiquadFilterNode;
    gain: GainNode;
    panner: StereoPannerNode | null;
  }[] = [];

  /**
   * Generates local remote motorcycle engine sounds strictly from synchronized
   * speed, RPM, and throttle telemetry (zero audio streamed over network).
   */
  public updateRemoteEngines(
    remotes: {
      bikeId: BikeModelId;
      audioProfileId?: AudioProfileId;
      distanceM: number;
      speedKmh: number;
      maxSpeedKmh: number;
      throttle: number;
      brakePressure: number;
      isWheelie: boolean;
      isBurnout?: boolean;
    }[],
    playerDistanceM: number,
    active: boolean
  ): void {
    if (!this.ctx || !this.engineBus) return;
    const now = this.ctx.currentTime;

    if (!active || this.muted || this.enginePaused || remotes.length === 0) {
      for (const v of this.remoteVoices) {
        v.gain.gain.setTargetAtTime(0.0001, now, 0.06);
      }
      return;
    }

    // Lazily create 2 lightweight local voices for nearest rivals
    if (this.remoteVoices.length === 0) {
      for (let i = 0; i < 2; i++) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        const panner =
          typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(65, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(520, now);
        filter.Q.setValueAtTime(1.4, now);
        gain.gain.setValueAtTime(0.0001, now);

        osc.connect(filter);
        if (panner) {
          filter.connect(panner);
          panner.connect(gain);
        } else {
          filter.connect(gain);
        }
        gain.connect(this.engineBus);
        osc.start(now);
        this.remoteVoices.push({ osc, filter, gain, panner });
      }
    }

    // Sort nearest 2 remote motorcycles within audible 110m range
    const sorted = [...remotes]
      .map((r) => ({ r, dist: Math.abs(r.distanceM - playerDistanceM) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 2);

    for (let i = 0; i < this.remoteVoices.length; i++) {
      const voice = this.remoteVoices[i];
      const item = sorted[i];
      if (!item || item.dist > 110) {
        voice.gain.gain.setTargetAtTime(0.0001, now, 0.07);
        continue;
      }

      const profileId = item.r.audioProfileId ?? resolveAudioProfileId(item.r.bikeId, 'auto');
      const profile = AUDIO_PROFILES[profileId] ?? AUDIO_PROFILES.tmax;
      const mix = computeEngineMix(profile, {
        speedKmh: item.r.speedKmh,
        maxSpeedKmh: item.r.maxSpeedKmh,
        throttle: item.r.throttle,
        brakePressure: item.r.brakePressure,
        isWheelie: item.r.isWheelie,
        isBurnout: item.r.isBurnout,
        burnoutIntensity: item.r.isBurnout ? Math.max(0.5, item.r.throttle) : 0,
      });

      const baseHz =
        profileId === 'tmax'
          ? 46
          : profileId === 'sym_fiddle3'
            ? 56
            : profileId === 'naked_triple'
              ? 52
              : profileId === 'driver_rr'
                ? 68
                : profileId === 'vms'
                  ? 58
                  : profileId === 'peugeot_vogue'
                    ? 124
                    : 96;
      const prox = Math.max(0, 1 - item.dist / 110);
      const vol = 0.055 * (profile.transform?.volumeScale ?? 1) * prox * prox * (0.55 + mix.rpmNormalized * 0.45);

      voice.osc.frequency.setTargetAtTime(baseHz * (0.85 + mix.rpmNormalized * 1.45), now, 0.07);
      voice.filter.frequency.setTargetAtTime(Math.min(2400, mix.filterCutoffHz * 0.75), now, 0.08);
      voice.gain.gain.setTargetAtTime(Math.max(0.0001, vol), now, 0.07);

      if (voice.panner) {
        const deltaX = item.r.distanceM - playerDistanceM;
        voice.panner.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, deltaX / 45)), now, 0.08);
      }
    }
  }

  public stopRemoteEngines(): void {
    if (!this.ctx || this.remoteVoices.length === 0) return;
    const now = this.ctx.currentTime;
    for (const v of this.remoteVoices) {
      try {
        v.gain.gain.setTargetAtTime(0.0001, now, 0.05);
      } catch {
        // ignore
      }
    }
  }

  private sirenVoice: {
    osc: OscillatorNode;
    filter: BiquadFilterNode;
    gain: GainNode;
    phase: number;
  } | null = null;
  private sirenEnabled = true;

  public isSirenEnabled(): boolean {
    return this.sirenEnabled;
  }

  public setSirenEnabled(enabled: boolean): void {
    this.sirenEnabled = enabled;
    if (!enabled) {
      this.stopSiren();
    }
    this.emitStatus();
  }

  public updateSiren(proximity01: number, active: boolean, dt = 0.016): void {
    if (!active || !this.sirenEnabled || this.muted || this.enginePaused) {
      if (this.sirenVoice && this.ctx) {
        this.sirenVoice.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      }
      return;
    }
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;

    if (!this.sirenVoice) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(660, now);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(980, now);
      filter.Q.setValueAtTime(1.5, now);
      gain.gain.setValueAtTime(0.0001, now);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now);
      this.sirenVoice = { osc, filter, gain, phase: 0 };
    }

    // Classic Algerian police two-tone hi-lo siren (~590Hz / ~835Hz)
    this.sirenVoice.phase = (this.sirenVoice.phase + Math.max(0.008, dt) * 1.45) % 1;
    const freq = this.sirenVoice.phase < 0.5 ? 610 : 845;
    const p = Math.max(0, Math.min(1, proximity01));
    const targetGain = 0.004 + p * p * 0.095;

    this.sirenVoice.osc.frequency.setTargetAtTime(freq, now, 0.018);
    this.sirenVoice.filter.frequency.setTargetAtTime(freq * 1.25, now, 0.03);
    this.sirenVoice.gain.gain.setTargetAtTime(targetGain, now, 0.05);
  }

  public stopSiren(): void {
    if (!this.sirenVoice || !this.ctx) return;
    try {
      this.sirenVoice.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    } catch {
      // ignore
    }
  }

  public playCrash(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;

    // Low chassis thud
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(140, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    thudGain.gain.setValueAtTime(0.32, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    thud.connect(thudGain);
    thudGain.connect(this.sfxBus);
    thud.start(now);
    thud.stop(now + 0.28);

    // Metallic scrape / sparks noise burst
    const len = Math.floor(this.ctx.sampleRate * 0.42);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.4);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, now);
    filter.Q.setValueAtTime(0.9, now);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.24, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxBus);
    noise.start(now);
    noise.stop(now + 0.42);
  }

  /**
   * Short double honk (dual-tone European panel van horn) respecting mute & Effects slider.
   */
  public playVanHorn(): void {
    if (this.muted || computeBusGains(this.volumeSettings, this.muted).effects <= 0.01) return;
    if (!this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const bursts: [number, number][] = [
      [0.0, 0.13],
      [0.20, 0.19],
    ];
    for (const [offset, dur] of bursts) {
      for (const freq of [415, 512]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + offset);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1450, now + offset);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.018);
        gain.gain.setValueAtTime(0.095, now + offset + dur - 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      }
    }
  }

  /**
   * Heavy metallic sheet-panel impact layered with playCrash when colliding with the traffic van.
   */
  public playMetalImpact(): void {
    if (this.muted || computeBusGains(this.volumeSettings, this.muted).effects <= 0.01) return;
    if (!this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (const [freq, endFreq, vol] of [
      [290, 92, 0.24],
      [620, 210, 0.15],
    ]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.18);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq * 1.4, now);
      bp.Q.setValueAtTime(2.2, now);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  /**
   * Subtle low diesel idle hum for the nearest traffic van with a small Doppler shift as you pass.
   */
  public updateTrafficVanAudio(
    closestDistM: number,
    closestRelSpeedMps: number,
    active: boolean
  ): void {
    if (
      !active ||
      this.muted ||
      this.enginePaused ||
      computeBusGains(this.volumeSettings, this.muted).effects <= 0.01 ||
      Math.abs(closestDistM) > 90
    ) {
      this.stopTrafficVanAudio();
      return;
    }
    if (!this.ctx || !this.sfxBus || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (!this.vanIdleVoice) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(62, now);
      const sub = this.ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(31, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(175, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      osc.connect(lp);
      sub.connect(lp);
      lp.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now);
      sub.start(now);
      this.vanIdleVoice = { osc, sub, gain };
    }
    const proximity = Math.max(0, 1 - Math.abs(closestDistM) / 90);
    // Doppler: slightly higher approaching, slightly lower receding
    const sign = closestDistM >= 0 ? 1 : -1;
    const doppler = Math.max(0.84, Math.min(1.18, 1 + sign * Math.min(0.18, Math.abs(closestRelSpeedMps) * 0.004)));
    this.vanIdleVoice.osc.frequency.setTargetAtTime(64 * doppler, now, 0.08);
    this.vanIdleVoice.sub.frequency.setTargetAtTime(32 * doppler, now, 0.08);
    this.vanIdleVoice.gain.gain.setTargetAtTime(0.055 * proximity * proximity, now, 0.08);
  }

  public stopTrafficVanAudio(): void {
    if (!this.vanIdleVoice || !this.ctx) return;
    try {
      this.vanIdleVoice.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
    } catch {
      // ignore
    }
  }
}

export const audioEngine = new MotoAudioEngine();
