export type GameScreenState =
  | 'loading'
  | 'title'
  | 'garage'
  | 'playing'
  | 'paused'
  | 'victory'
  | 'gameover';

export type BikeModelId = 'driver_rr' | 'driver_sport' | 'tmax';

export type RiderStyleId = 'track_black' | 'track_blue' | 'vest_blue';

export interface UpgradeLevels {
  engine: number; // 1..4
  cvt: number; // 1..4
  tires: number; // 1..4
  brakes: number; // 1..4
  oil: number; // 1..4
}

export interface BikeModelSpec {
  id: BikeModelId;
  name: string;
  tagline: string;
  unlockCost: number;
  baseTopSpeedKmh: number;
  baseAccel: number;
  baseBalance: number;
  baseWheelieEase: number;
  wheelRadiusM: number;
  maxDialKmh: number;
  defaultRiderStyle: RiderStyleId;
}

export type AudioProfileId = 'tmax' | 'driver_rr' | 'vms' | 'peugeot_103';

export interface AudioVolumeSettings {
  master: number; // 0..1
  engine: number; // 0..1
  exhaustPops: number; // 0..1
  startupShutdown: number; // 0..1
  effects: number; // 0..1
  profileOverride: 'auto' | AudioProfileId;
}

export interface GarageSaveData {
  dinars: number;
  bestTimeSec: number | null;
  wins: number;
  unlockedBikes: BikeModelId[];
  selectedBike: BikeModelId;
  selectedRider: RiderStyleId;
  upgrades: Record<BikeModelId, UpgradeLevels>;
  muted: boolean;
  audio: AudioVolumeSettings;
}

export interface BikeStats {
  maxSpeedKmh: number;
  maxSpeedMps: number;
  accelRate: number;
  brakeRate: number;
  laneSpeed: number;
  wheelieRiseRate: number;
  wheelieMaxAngle: number;
  suspensionStiffness: number;
  suspensionDamp: number;
  wheelRadiusM: number;
  maxDialKmh: number;
}

export interface InputState {
  accelerate: boolean;
  brake: boolean;
  laneUp: boolean;
  laneDown: boolean;
  wheelieHeld: boolean;
  throttle?: number; // 0..1 analog pedal pressure
  brakePressure?: number; // 0..1 progressive brake pressure
  steerAxis?: number; // -1 (left/upper lane) .. +1 (right/lower lane)
}

export interface PlayerRaceState {
  distanceM: number;
  speedMps: number;
  speedKmh: number;
  lanePos: number; // 0 (top lane) to 3 (bottom lane)
  laneVel: number;
  wheelieAngle: number; // degrees 0..42 (positive = front wheel lifted)
  leanPitch: number; // degrees (-4 brake dive, +3 accel squat)
  suspensionOffset: number;
  suspensionVel: number;
  wheelSpinRad: number;
  rearWheelSpinRad: number;
  isWheelie: boolean;
  isBraking: boolean;
  isBurnout: boolean;
  burnoutIntensity: number; // 0..1
  throttleRamp: number; // 0..1 smooth analog throttle build
  brakeRamp: number; // 0..1 smooth progressive brake build
  steerAngleDeg: number; // visual handlebar/lean feedback
  wheelieTimer: number;
  wheelieScore: number;
  topSpeedKmh: number;
  justTouchedDownStrength: number;
}

export interface AiRacer {
  id: number;
  name: string;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  distanceM: number;
  lanePos: number;
  targetLane: number;
  speedMps: number;
  basePaceMps: number;
  laneDecisionTimer: number;
  wheelieTimer: number;
  wheelieAngle: number;
  wheelSpinRad: number;
  suspensionPhase: number;
}

export interface RunSummary {
  placement: number; // 1..4
  totalRacers: number;
  bikeId: BikeModelId;
  distanceM: number;
  raceLengthM: number;
  timeSec: number;
  topSpeedKmh: number;
  wheelieScore: number;
  dinarsEarned: number;
  isNewBest: boolean;
}

export interface HudSnapshot {
  speedKmh: number;
  maxDialKmh: number;
  rpmRatio: number;
  distanceM: number;
  raceLengthM: number;
  position: number;
  totalRacers: number;
  timeSec: number;
  isWheelie: boolean;
  wheelieScore: number;
  calloutText: string;
}
