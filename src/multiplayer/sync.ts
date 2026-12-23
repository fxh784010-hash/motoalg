import type {
  BikeClass,
  BikeCustomization,
  BikeModelId,
  PlayerRaceState,
  RiderStyleId,
} from '../game/types';
import {
  type CompactClientMotionState,
  type CompactServerRacerState,
  MOTION_FLAG_ARRESTED,
  MOTION_FLAG_BRAKING,
  MOTION_FLAG_BURNOUT,
  MOTION_FLAG_FINISHED,
  MOTION_FLAG_HELMET_OFF,
  MOTION_FLAG_WHEELIE,
  MP_INTERPOLATION_DELAY_MS,
  MP_MAX_EXTRAPOLATION_MS,
  MP_RACE_LENGTH_M,
  MP_STATE_SEND_INTERVAL_MS,
} from './protocol';

function q2(n: number): number {
  return Math.round(n * 100) / 100;
}

function q1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function packMotionState(
  player: PlayerRaceState,
  throttle: number,
  brakePressure: number,
  nowMs: number,
  arrested = false,
  helmetOn = true
): CompactClientMotionState {
  let flags = 0;
  if (player.isWheelie) flags |= MOTION_FLAG_WHEELIE;
  if (player.isBraking) flags |= MOTION_FLAG_BRAKING;
  if (player.distanceM >= MP_RACE_LENGTH_M) flags |= MOTION_FLAG_FINISHED;
  if (player.isBurnout) flags |= MOTION_FLAG_BURNOUT;
  if (arrested) flags |= MOTION_FLAG_ARRESTED;
  if (!helmetOn) flags |= MOTION_FLAG_HELMET_OFF;

  return {
    d: q2(Math.max(0, player.distanceM)),
    v: q2(Math.max(0, player.speedMps)),
    l: q2(clamp(player.lanePos, 0, 3)),
    w: q1(clamp(player.wheelieAngle, 0, 45)),
    p: q1(clamp(player.leanPitch, -10, 10)),
    s: q1(clamp(player.steerAngleDeg, -45, 45)),
    t: q2(clamp(throttle, 0, 1)),
    b: q2(clamp(brakePressure, 0, 1)),
    f: flags,
    ws: Math.max(0, Math.round(player.wheelieScore)),
    ts: Math.round(nowMs),
  };
}

export function shouldSendMotionUpdate(
  prev: CompactClientMotionState | null,
  next: CompactClientMotionState,
  nowMs: number,
  lastSentMs: number
): boolean {
  if (!prev) return true;
  if (prev.f !== next.f) return true; // immediate push on wheelie/brake/finish transition
  if (nowMs - lastSentMs >= MP_STATE_SEND_INTERVAL_MS) return true;
  return false;
}

export interface DecodedRemoteRacer {
  playerId: string;
  nickname: string;
  bikeId: BikeModelId;
  bikeClass?: BikeClass;
  customization?: BikeCustomization;
  riderStyle: RiderStyleId;
  distanceM: number;
  speedMps: number;
  speedKmh: number;
  lanePos: number;
  wheelieAngle: number;
  leanPitch: number;
  steerAngleDeg: number;
  throttle: number;
  brakePressure: number;
  isWheelie: boolean;
  isBraking: boolean;
  isBurnout: boolean;
  finished: boolean;
  arrested: boolean;
  helmetOn: boolean;
  wheelSpinRad: number;
  rearWheelSpinRad: number;
}

interface SnapshotSample {
  serverTimeMs: number;
  state: CompactServerRacerState;
}

interface RemoteTrack {
  playerId: string;
  nickname: string;
  bikeId: BikeModelId;
  bikeClass?: BikeClass;
  customization?: BikeCustomization;
  riderStyle: RiderStyleId;
  helmetOn?: boolean;
  samples: SnapshotSample[];
  wheelSpinRad: number;
  rearWheelSpinRad: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Maintains snapshot ring buffers per remote racer for smooth entity interpolation
 * plus bounded dead-reckoning extrapolation on transient packet jitter.
 */
export class RemoteSyncInterpolator {
  private tracks = new Map<string, RemoteTrack>();
  private readonly maxSamples = 18;

  public clear(): void {
    this.tracks.clear();
  }

  public removeMissing(validIds: Set<string>): void {
    for (const id of this.tracks.keys()) {
      if (!validIds.has(id)) {
        this.tracks.delete(id);
      }
    }
  }

  public setRacerMeta(
    playerId: string,
    nickname: string,
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    bikeClass?: BikeClass,
    customization?: BikeCustomization,
    helmetOn?: boolean
  ): void {
    const existing = this.tracks.get(playerId);
    if (existing) {
      existing.nickname = nickname;
      existing.bikeId = bikeId;
      existing.bikeClass = bikeClass;
      existing.customization = customization;
      existing.riderStyle = riderStyle;
      if (typeof helmetOn === 'boolean') existing.helmetOn = helmetOn;
    } else {
      this.tracks.set(playerId, {
        playerId,
        nickname,
        bikeId,
        bikeClass,
        customization,
        riderStyle,
        helmetOn,
        samples: [],
        wheelSpinRad: 0,
        rearWheelSpinRad: 0,
      });
    }
  }

  public pushSnapshot(serverTimeMs: number, state: CompactServerRacerState): void {
    let track = this.tracks.get(state.id);
    if (!track) {
      track = {
        playerId: state.id,
        nickname: state.id.slice(0, 8),
        bikeId: 'driver_rr',
        riderStyle: 'fx_black',
        samples: [],
        wheelSpinRad: 0,
        rearWheelSpinRad: 0,
      };
      this.tracks.set(state.id, track);
    }

    const last = track.samples[track.samples.length - 1];
    if (last && serverTimeMs <= last.serverTimeMs) {
      // Idempotent overwrite if duplicate timestamp arrives
      if (serverTimeMs === last.serverTimeMs) {
        last.state = state;
      }
      return;
    }

    track.samples.push({ serverTimeMs, state });
    if (track.samples.length > this.maxSamples) {
      track.samples.shift();
    }
  }

  public sampleAll(estimatedServerTimeMs: number, dtSec: number): DecodedRemoteRacer[] {
    const renderTimeMs = estimatedServerTimeMs - MP_INTERPOLATION_DELAY_MS;
    const result: DecodedRemoteRacer[] = [];

    for (const track of this.tracks.values()) {
      if (track.samples.length === 0) continue;

      const samples = track.samples;
      let decoded: Omit<DecodedRemoteRacer, 'wheelSpinRad' | 'rearWheelSpinRad'>;

      if (renderTimeMs <= samples[0].serverTimeMs || samples.length === 1) {
        const only = samples[samples.length - 1];
        const extraSec = clamp(
          (renderTimeMs - only.serverTimeMs) / 1000,
          0,
          MP_MAX_EXTRAPOLATION_MS / 1000
        );
        const s = only.state;
        const dist = s.d + s.v * extraSec;
        decoded = {
          playerId: track.playerId,
          nickname: track.nickname,
          bikeId: track.bikeId,
          bikeClass: track.bikeClass,
          customization: track.customization,
          riderStyle: track.riderStyle,
          distanceM: dist,
          speedMps: s.v,
          speedKmh: Math.round(s.v * 3.6),
          lanePos: s.l,
          wheelieAngle: s.w,
          leanPitch: s.p,
          steerAngleDeg: s.s,
          throttle: s.t,
          brakePressure: s.b,
          isWheelie: Boolean(s.f & MOTION_FLAG_WHEELIE),
          isBraking: Boolean(s.f & MOTION_FLAG_BRAKING),
          isBurnout: Boolean(s.f & MOTION_FLAG_BURNOUT),
          finished: Boolean(s.f & MOTION_FLAG_FINISHED),
          arrested: Boolean(s.f & MOTION_FLAG_ARRESTED),
          helmetOn: (s.f & MOTION_FLAG_HELMET_OFF) === 0 && (track.helmetOn ?? true),
        };
      } else {
        const latest = samples[samples.length - 1];
        if (renderTimeMs >= latest.serverTimeMs) {
          // Bounded dead reckoning when awaiting next server snapshot
          const extraSec = clamp(
            (renderTimeMs - latest.serverTimeMs) / 1000,
            0,
            MP_MAX_EXTRAPOLATION_MS / 1000
          );
          const s = latest.state;
          decoded = {
            playerId: track.playerId,
            nickname: track.nickname,
            bikeId: track.bikeId,
            bikeClass: track.bikeClass,
            customization: track.customization,
            riderStyle: track.riderStyle,
            distanceM: s.d + s.v * extraSec,
            speedMps: s.v,
            speedKmh: Math.round(s.v * 3.6),
            lanePos: s.l,
            wheelieAngle: s.w,
            leanPitch: s.p,
            steerAngleDeg: s.s,
            throttle: s.t,
            brakePressure: s.b,
            isWheelie: Boolean(s.f & MOTION_FLAG_WHEELIE),
            isBraking: Boolean(s.f & MOTION_FLAG_BRAKING),
            isBurnout: Boolean(s.f & MOTION_FLAG_BURNOUT),
            finished: Boolean(s.f & MOTION_FLAG_FINISHED),
            arrested: Boolean(s.f & MOTION_FLAG_ARRESTED),
            helmetOn: (s.f & MOTION_FLAG_HELMET_OFF) === 0 && (track.helmetOn ?? true),
          };
        } else {
          // Find bracketing pair [s0, s1] around renderTimeMs
          let i = samples.length - 2;
          while (i > 0 && samples[i].serverTimeMs > renderTimeMs) {
            i--;
          }
          const a = samples[i];
          const b = samples[i + 1];
          const span = Math.max(1, b.serverTimeMs - a.serverTimeMs);
          const alpha = clamp((renderTimeMs - a.serverTimeMs) / span, 0, 1);

          const speedMps = lerp(a.state.v, b.state.v, alpha);
          const flags = alpha >= 0.5 ? b.state.f : a.state.f;

          decoded = {
            playerId: track.playerId,
            nickname: track.nickname,
            bikeId: track.bikeId,
            bikeClass: track.bikeClass,
            customization: track.customization,
            riderStyle: track.riderStyle,
            distanceM: lerp(a.state.d, b.state.d, alpha),
            speedMps,
            speedKmh: Math.round(speedMps * 3.6),
            lanePos: lerp(a.state.l, b.state.l, alpha),
            wheelieAngle: lerp(a.state.w, b.state.w, alpha),
            leanPitch: lerp(a.state.p, b.state.p, alpha),
            steerAngleDeg: lerp(a.state.s, b.state.s, alpha),
            throttle: lerp(a.state.t, b.state.t, alpha),
            brakePressure: lerp(a.state.b, b.state.b, alpha),
            isWheelie: Boolean(flags & MOTION_FLAG_WHEELIE),
            isBraking: Boolean(flags & MOTION_FLAG_BRAKING),
            isBurnout: Boolean(flags & MOTION_FLAG_BURNOUT),
            finished: Boolean(flags & MOTION_FLAG_FINISHED),
            arrested: Boolean(flags & MOTION_FLAG_ARRESTED),
            helmetOn: (flags & MOTION_FLAG_HELMET_OFF) === 0 && (track.helmetOn ?? true),
          };
        }
      }

      const safeDt = Math.max(0, dtSec);
      const groundSpin = (decoded.speedMps / 0.25) * safeDt;
      if (decoded.speedMps > 0.02) {
        track.wheelSpinRad = (track.wheelSpinRad + groundSpin) % (Math.PI * 2);
      }
      if (decoded.isBurnout) {
        track.rearWheelSpinRad =
          (track.rearWheelSpinRad + (24 + decoded.throttle * 40) * safeDt) % (Math.PI * 2);
      } else if (decoded.speedMps > 0.02) {
        track.rearWheelSpinRad = (track.rearWheelSpinRad + groundSpin) % (Math.PI * 2);
      }

      result.push({
        ...decoded,
        wheelSpinRad: track.wheelSpinRad,
        rearWheelSpinRad: track.rearWheelSpinRad,
      });
    }

    return result;
  }
}

export class ServerClockSync {
  private offsetMs = 0;
  private initialized = false;

  public observe(serverTimeMs: number, localTimeMs: number = Date.now()): void {
    const sample = serverTimeMs - localTimeMs;
    if (!this.initialized) {
      this.offsetMs = sample;
      this.initialized = true;
    } else {
      // Gentle smoothing avoids jitter spikes
      this.offsetMs = this.offsetMs * 0.85 + sample * 0.15;
    }
  }

  public nowServerMs(localTimeMs: number = Date.now()): number {
    return localTimeMs + this.offsetMs;
  }
}
