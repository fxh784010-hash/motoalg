export type GameScreenState =
  | 'loading'
  | 'title'
  | 'showroom'
  | 'garage'
  | 'playing'
  | 'test_ride'
  | 'paused'
  | 'victory'
  | 'gameover'
  | 'prison'
  | 'chase_results';

export type BikeModelId =
  | 'driver_rr'
  | 'driver_sport'
  | 'tmax'
  | 'sym_fiddle3'
  | 'naked_triple'
  | 'peugeot_vogue';

export type BikeClass = 'Moped' | 'Scooter' | 'Naked' | 'Maxi-scooter';

export type PaintFinish = 'gloss' | 'matte' | 'metallic' | 'chrome';

export type RimColorId = 'gold' | 'black' | 'silver' | 'red' | 'blue' | 'white';

export type LiveryId =
  | 'stock'
  | 'racing_stripes'
  | 'algerian_flag'
  | 'carbon'
  | 'retro_two_tone'
  | 'street_graffiti';

export interface BikeCustomization {
  color: string; // hex #RRGGBB
  finish: PaintFinish;
  rimColor: RimColorId;
  livery: LiveryId;
  /** @deprecated Legacy saved-data field — numbers and plates are no longer rendered on bikes */
  racingNumber?: string;
  /** @deprecated Legacy saved-data field — numbers and plates are no longer rendered on bikes */
  wilaya?: string;
}

export type RiderSkinId =
  | 'fx_black'
  | 'fx_red'
  | 'fx_blue'
  | 'fx_green'
  | 'fx_white'
  | 'fx_pro_black'
  | 'fx_pro_green';

export type RiderStyleId = RiderSkinId | 'track_black' | 'track_blue' | 'vest_blue';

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
  nameAr: string;
  bikeClass: BikeClass;
  tagline: string;
  descriptionAr: string;
  specialTag?: string;
  isNew?: boolean;
  displacement: string;
  transmission: string;
  gears: number;
  unlockCost: number;
  baseTopSpeedKmh: number;
  baseAccel: number;
  baseBalance: number;
  baseWheelieEase: number;
  baseBraking: number;
  weightKg: number;
  wheelRadiusM: number;
  maxDialKmh: number;
  raceDistanceM: number;
  uprightRider?: boolean;
  defaultRiderStyle: RiderStyleId;
  assetDir: string;
  fallbackPhotoUrl: string;
  defaultColor: string;
  defaultRimColor: RimColorId;
  audioProfileId: AudioProfileId;
}

export type AudioProfileId =
  | 'tmax'
  | 'driver_rr'
  | 'vms'
  | 'peugeot_103'
  | 'sym_fiddle3'
  | 'naked_triple'
  | 'peugeot_vogue';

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
  ownedRiders: RiderSkinId[];
  upgrades: Record<BikeModelId, UpgradeLevels>;
  customizations: Record<BikeModelId, BikeCustomization>;
  unlockedFinishes: PaintFinish[];
  muted: boolean;
  helmetEnabled: boolean;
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
  weightKg: number;
  gears: number;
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
  wheelieVelDeg?: number; // angular velocity for physical wheelie spring
  riderLeanDeg?: number; // delayed spring torso lean (forward on accel, back on brake)
  riderLeanVel?: number;
  laneRollDeg?: number; // subtle roll/bank into lane changes
  inWheelieBalanceZone?: boolean;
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
  customization?: BikeCustomization;
  audioProfileId?: AudioProfileId;
  distanceM: number;
  lanePos: number;
  laneVel?: number;
  targetLane: number;
  speedMps: number;
  basePaceMps: number;
  laneDecisionTimer: number;
  wheelieTimer: number;
  wheelieAngle: number;
  wheelieVelDeg?: number;
  leanPitch?: number;
  suspensionOffset?: number;
  suspensionVel?: number;
  riderLeanDeg?: number;
  laneRollDeg?: number;
  wheelRadiusM?: number;
  paceWavePhase?: number;
  wheelSpinRad: number;
  suspensionPhase: number;
  crashed?: boolean;
  crashTimer?: number;
  crashAngleDeg?: number;
  crashSpinVel?: number;
  crashHeightPx?: number;
  crashVelY?: number;
  crashSlideMps?: number;
  crashLaneVel?: number;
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

export type ArrestPhase = 'none' | 'arresting' | 'arrested';

export type PoliceEventPhase = 'idle' | 'siren_incoming' | 'chasing' | 'arresting' | 'arrested';

export interface PersistedPrisonState {
  releaseAtMs: number;
  timesArrested: number;
  summary: ChaseRunSummary;
}

export interface PoliceVanState {
  id: number;
  distanceM: number;
  lanePos: number;
  targetLane: number;
  speedMps: number;
  wheelSpinRad: number;
  suspensionPhase: number;
  isBraking: boolean;
  laneDecisionTimer: number;
  targetStopOffsetM: number; // used during arrest sequence (one ahead, one behind)
}

export interface ChaseTrafficBike {
  id: number;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  distanceM: number;
  lanePos: number;
  speedMps: number;
  wheelSpinRad: number;
  suspensionPhase: number;
  crashed: boolean;
  crashTimer: number;
  crashAngleDeg: number;
  crashSpinVel: number;
  crashHeightPx: number;
  crashVelY: number;
  crashSlideMps: number;
  crashLaneVel: number;
}

export interface CrashState {
  active: boolean;
  timer: number;
  reason: 'collision' | 'wheelie_flip' | 'none';
  angleDeg: number;
  spinVelDeg: number;
  heightPx: number;
  velY: number;
  slideSpeedMps: number;
  laneVel: number;
  justCrashed: boolean;
  // Separated rider tumble state during crash
  riderOffsetX?: number;
  riderOffsetY?: number;
  riderVx?: number;
  riderVy?: number;
  riderAngleDeg?: number;
  riderSpinVel?: number;
  riderLaneVel?: number;
  riderLaneOffset?: number;
  /** Seconds left where rider keeps holding the handlebar grips during wheelie_flip before releasing */
  holdGripTimer?: number;
}

export interface ChaseRunSummary {
  bikeId: BikeModelId;
  distanceSurvivedM: number;
  topSpeedKmh: number;
  timesArrested: number;
  elapsedSec: number;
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
  isPoliceChase?: boolean;
  policeEventPhase?: PoliceEventPhase;
  policeDistanceM?: number;
  policeAlertActive?: boolean;
  sirenMuted?: boolean;
  isCrashed?: boolean;
  arrestPhase?: ArrestPhase;
  timesArrested?: number;
  noticeText?: string;
}
