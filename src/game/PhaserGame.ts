import Phaser from 'phaser';
import { audioEngine } from './audio';
import {
  BIKE_WHEEL_GEOMETRY,
  getCachedPaintedBike,
  preloadAllBikeAssets,
  renderCustomizedBike,
  type PaintedBikeTextures,
} from './bikePainter';
import {
  BIKES,
  BIKE_ORDER,
  customizationCacheKey,
  getBikeAudioProfileId,
  getDefaultCustomization,
  getRaceLengthForBike,
  getRimHex,
} from './bikes';
import { computeEnvironmentState } from './environment';
import {
  computeBikeStats,
  computeLaneDepthScale,
  computeRacePlacement,
  createAiRacers,
  createInitialPlayerRaceState,
  RACE_LENGTH_M,
  stepAiRacers,
  stepPlayerRacePhysics,
} from './physics';
import {
  checkAiRaceCollisions,
  checkBustedCondition,
  checkRemoteRaceCollisions,
  createIdleCrashState,
  createInitialChaseStateAt,
  hashRoomSeed,
  POLICE_ALERT_RANGE_M,
  POLICE_SIREN_LEAD_SEC,
  rollPoliceEvent,
  stepPlayerCrash,
  stepPoliceVans,
  type PoliceChaseState,
  type PoliceEventPlan,
} from './policeChase';
import {
  checkTrafficVanCollisions,
  createTrafficVanPool,
  createTrafficVanSeed,
  resetTrafficVanPool,
  rollTrafficVanPlan,
  spawnTrafficVan,
  stepTrafficVans,
  TRAFFIC_VAN_POOL_SIZE,
  type TrafficVanPlan,
  type TrafficVanPool,
  type TrafficVanState,
} from './trafficVan';
import {
  BIKE_ANCHORS,
  computeRiderIKPose,
  type BoneSegment,
  type RiderIKResult,
} from './riderIk';
import {
  PRO_RIDER_BIKE_ANCHORS,
  PRO_RIDER_CONFIG,
  computeProRiderTransform,
  createProRiderSpringState,
  selectProRiderPose,
  stepProRiderSpring,
  type ProRiderPoseName,
  type ProRiderSpringState,
} from './proRiderConfig';
import {
  ensureProRiderLoaded,
  ensureRiderSkinLoaded,
  getProRiderManifest,
  getProRiderPoseKey,
  getProRiderVisorSheenKey,
  getRiderGloveOriginRatio,
  getRiderPartKeys,
  getRiderShoeOriginRatio,
  isProRiderReady,
  isRiderAtlasReady,
  RIDER_PART_PAD_PX,
  registerAllRiderPartTextures,
  registerVisorSheenTexture,
  registerWhiteHelmetTexture,
} from './riderParts';
import {
  DEFAULT_RIDER_SKIN,
  getLegacyFallbackStyle,
  isProRiderSkin,
  isRiderSkinId,
  resolveSkinForRender,
  RIDER_SKIN_CONFIG,
} from './riderSkins';
import {
  CALIPER_ROTOR_RADIUS_PX,
  getCircularWheelBlurCanvas,
  getCircularWheelCanvas,
  getFixedCaliperCanvas,
  WHEEL_OUTER_RADIUS_PX,
} from './wheelSprite';
import {
  createWheelieTrickState,
  resetWheelieTrickState,
  stepWheelieTrickState,
  type WheelieTrickState,
} from './wheelieTricks';
import { generateAllGameTextures } from './textures';
import type {
  AiRacer,
  BikeCustomization,
  BikeModelId,
  ChaseRunSummary,
  CrashState,
  HudSnapshot,
  InputState,
  PlayerRaceState,
  PoliceEventPhase,
  RiderSkinId,
  RiderStyleId,
  RunSummary,
  UpgradeLevels,
} from './types';
import { multiplayerClient } from '../multiplayer/client';
import type { RaceStartPayload } from '../multiplayer/protocol';
import type { DecodedRemoteRacer } from '../multiplayer/sync';

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 576;
export const DECORATIVE_CARS_ENABLED = false;

// Single wide 5-lane road (y = 260..576, ~55% of 576):
//   - y = 260..312: 1 extra empty far strip next to the guardrail (reserved for future use)
//   - y = 312..317: solid white separator line
//   - y = 317..566: 4 race lanes (bikes strictly clamped to [0, 3])
const LANE_Y = [356, 418, 480, 542];
const LANE_SPACING = 62;
const PIXELS_PER_METER = 24;
const PLAYER_BASE_X = 240;

// Zoomed-in motorcycle scale so player bike + rider occupy ~35-42% of screen width (~450-510px)
const RACE_CHASSIS_SCALE = 0.78;
const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.05;
const HUD_EMIT_INTERVAL_SEC = 0.10;

interface DebugStats {
  fps: number;
  frameMs: number;
  steps: number;
  dpr: number;
}

interface PlayerRenderSnap {
  distanceM: number;
  lanePos: number;
  wheelSpinRad: number;
  rearWheelSpinRad: number;
  wheelieAngle: number;
  leanPitch: number;
  suspensionOffset: number;
  steerAngleDeg: number;
  riderLeanDeg: number;
  laneRollDeg: number;
  speedKmh: number;
  trickExtraPitchDeg: number;
}

interface AiRenderSnap {
  id: number;
  distanceM: number;
  lanePos: number;
  wheelSpinRad: number;
  wheelieAngle: number;
  leanPitch: number;
  suspensionOffset: number;
  riderLeanDeg: number;
  laneRollDeg: number;
  crashAngleDeg: number;
  crashHeightPx: number;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngleRad(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return a + diff * t;
}

function lerpColorHex(c1: number, c2: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 255;
  const g1 = (c1 >> 8) & 255;
  const b1 = c1 & 255;
  const r2 = (c2 >> 16) & 255;
  const g2 = (c2 >> 8) & 255;
  const b2 = c2 & 255;
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return (r << 16) | (g << 8) | b;
}

function computeBikeTint(env: {
  sunsetAlpha: number;
  twilightAlpha: number;
  nightAlpha: number;
}): number {
  let tint = 0xffffff;
  if (env.sunsetAlpha > 0.01) {
    tint = lerpColorHex(tint, 0xffcca0, Math.min(1, env.sunsetAlpha * 0.85));
  }
  if (env.twilightAlpha > 0.01) {
    tint = lerpColorHex(tint, 0xb5c4e8, Math.min(1, env.twilightAlpha * 0.9));
  }
  if (env.nightAlpha > 0.01) {
    tint = lerpColorHex(tint, 0x8fa9d8, Math.min(1, env.nightAlpha));
  }
  return tint;
}

// Exact measured pixel coordinates for extracted right-facing Algerian police Sprinter sprites
const POLICE_VAN_BODY_W = 1122;
const POLICE_VAN_BODY_H = 506;
const POLICE_VAN_FRONT_WHEEL_X = 901;
const POLICE_VAN_FRONT_WHEEL_Y = 431;
const POLICE_VAN_REAR_WHEEL_X = 211.5;
const POLICE_VAN_REAR_WHEEL_Y = 431;
const POLICE_VAN_WHEEL_R = 77;
const POLICE_VAN_BEACON_X = 641.5;
const POLICE_VAN_BEACON_Y = 21;
const POLICE_VAN_HEADLIGHT_X = 1066;
const POLICE_VAN_HEADLIGHT_Y = 282;
const POLICE_VAN_TAILLIGHT_X = 38;
const POLICE_VAN_TAILLIGHT_Y = 270;
const POLICE_VAN_SCALE = 0.50; // ~561px long — imposing ~1.9x bike chassis while keeping both vans readable on screen

// Extracted high-res Fiat Doblo / Berlingo panel van sprites (1734x704 body, 300x300 wheels)
const TRAFFIC_VAN_BODY_W = 1734;
const TRAFFIC_VAN_REAR_WHEEL_X = 295.2;
const TRAFFIC_VAN_REAR_WHEEL_Y = 557.1;
const TRAFFIC_VAN_FRONT_WHEEL_X = 1432.8;
const TRAFFIC_VAN_FRONT_WHEEL_Y = 558.2;
const TRAFFIC_VAN_WHEEL_R = 144.5;
const TRAFFIC_VAN_WHEEL_CANVAS_HALF = 150;
const TRAFFIC_VAN_HEADLIGHT_X = 1601;
const TRAFFIC_VAN_HEADLIGHT_Y = 316;
const TRAFFIC_VAN_TAILLIGHT_X = 52;
const TRAFFIC_VAN_TAILLIGHT_Y = 309;
const TRAFFIC_VAN_SCALE = 0.39; // ~676px long (~2.3x bike length)

interface BikeRigGeometry {
  chassisKey: string;
  wheelKey: string;
  bodyScaleMult?: number;
  wheelTexRadiusPx?: number;
  rearX: number;
  rearY: number;
  rearRadius: number;
  frontX: number;
  frontY: number;
  frontRadius: number;
  seatX: number;
  seatY: number;
  headlightX: number;
  headlightY: number;
  tailX: number;
  tailY: number;
  riderLeanDeg: number;
  riderScaleMult: number;
}

const BIKE_RIG_SPECS: Record<BikeModelId, BikeRigGeometry> = {
  tmax: {
    chassisKey: 'chassis_tmax',
    wheelKey: 'wheel_2d_tmax',
    ...BIKE_WHEEL_GEOMETRY.tmax,
    seatX: 268,
    seatY: 102,
    headlightX: 570,
    headlightY: 115,
    tailX: 74,
    tailY: 86,
    riderLeanDeg: -2.0,
    riderScaleMult: 1.08,
  },
  driver_rr: {
    chassisKey: 'chassis_driver_rr',
    wheelKey: 'wheel_2d_driver_rr',
    ...BIKE_WHEEL_GEOMETRY.driver_rr,
    seatX: 212,
    seatY: 92,
    headlightX: 445,
    headlightY: 82,
    tailX: 56,
    tailY: 100,
    riderLeanDeg: -6.5,
    riderScaleMult: 1.07,
  },
  driver_sport: {
    chassisKey: 'chassis_driver_sport',
    wheelKey: 'wheel_2d_driver_sport',
    ...BIKE_WHEEL_GEOMETRY.driver_sport,
    seatX: 202,
    seatY: 90,
    headlightX: 444,
    headlightY: 118,
    tailX: 44,
    tailY: 96,
    riderLeanDeg: -5.5,
    riderScaleMult: 1.06,
  },
  sym_fiddle3: {
    chassisKey: 'chassis_sym_fiddle3',
    wheelKey: 'wheel_2d_sym_fiddle3',
    bodyScaleMult: 0.80,
    wheelTexRadiusPx: WHEEL_OUTER_RADIUS_PX,
    ...BIKE_WHEEL_GEOMETRY.sym_fiddle3,
    seatX: 230,
    seatY: 150,
    headlightX: 498,
    headlightY: 72,
    tailX: 26,
    tailY: 200,
    riderLeanDeg: 0,
    riderScaleMult: 1.04,
  },
  naked_triple: {
    chassisKey: 'chassis_naked_triple',
    wheelKey: 'wheel_2d_naked_triple',
    bodyScaleMult: 1.0,
    wheelTexRadiusPx: WHEEL_OUTER_RADIUS_PX,
    ...BIKE_WHEEL_GEOMETRY.naked_triple,
    seatX: 236,
    seatY: 128,
    headlightX: 476,
    headlightY: 114,
    tailX: 92,
    tailY: 96,
    riderLeanDeg: -5.5,
    riderScaleMult: 1.06,
  },
  peugeot_vogue: {
    chassisKey: 'chassis_peugeot_vogue',
    wheelKey: 'wheel_2d_peugeot_vogue',
    bodyScaleMult: 1.0,
    wheelTexRadiusPx: WHEEL_OUTER_RADIUS_PX,
    ...BIKE_WHEEL_GEOMETRY.peugeot_vogue,
    seatX: 216,
    seatY: 102,
    headlightX: 474,
    headlightY: 88,
    tailX: 26,
    tailY: 150,
    riderLeanDeg: 0,
    riderScaleMult: 1.02,
  },
};

interface RiderRigGeometry {
  mountedKey: string;
  standingKey: string;
  width: number;
  height: number;
  hipX: number;
  hipY: number;
}

const RIDER_RIG_SPECS: Record<'track_blue' | 'track_black' | 'vest_blue', RiderRigGeometry> = {
  track_blue: {
    mountedKey: 'rider_track_blue',
    standingKey: 'standing_track_blue',
    width: 180,
    height: 266,
    hipX: 38,
    hipY: 144,
  },
  track_black: {
    mountedKey: 'rider_track_black',
    standingKey: 'standing_track_black',
    width: 161,
    height: 265,
    hipX: 35,
    hipY: 142,
  },
  vest_blue: {
    mountedKey: 'rider_red_racing',
    standingKey: 'standing_vest_blue',
    width: 157,
    height: 263,
    hipX: 33,
    hipY: 138,
  },
};

interface RiderIKSprites {
  visible: boolean;
  isAtlasSkin: boolean;
  farThigh: Phaser.GameObjects.Image;
  farShin: Phaser.GameObjects.Image;
  farShoe: Phaser.GameObjects.Image;
  farUpperArm: Phaser.GameObjects.Image;
  farForearm: Phaser.GameObjects.Image;
  farGlove: Phaser.GameObjects.Image;
  nearThigh: Phaser.GameObjects.Image;
  nearShin: Phaser.GameObjects.Image;
  nearShoe: Phaser.GameObjects.Image;
  pelvis: Phaser.GameObjects.Image;
  torso: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  helmet: Phaser.GameObjects.Image;
  nearUpperArm: Phaser.GameObjects.Image;
  nearForearm: Phaser.GameObjects.Image;
  nearGlove: Phaser.GameObjects.Image;
}

interface BikeVisualRig {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  rearWheelShadow: Phaser.GameObjects.Image;
  frontWheelShadow: Phaser.GameObjects.Image;
  headlightBeam: Phaser.GameObjects.Triangle;
  headlightPool: Phaser.GameObjects.Image;
  taillightGlow: Phaser.GameObjects.Image;
  taillightReflection: Phaser.GameObjects.Image;
  rearWheel: Phaser.GameObjects.Image;
  frontWheel: Phaser.GameObjects.Image;
  rearWheelBlur: Phaser.GameObjects.Image;
  frontWheelBlur: Phaser.GameObjects.Image;
  rearCaliper: Phaser.GameObjects.Image;
  frontCaliper: Phaser.GameObjects.Image;
  chassis: Phaser.GameObjects.Image;
  riderIk: RiderIKSprites;
  proSprite: Phaser.GameObjects.Image;
  proSpriteFade: Phaser.GameObjects.Image;
  proHelmet: Phaser.GameObjects.Image;
  proHelmetVisor: Phaser.GameObjects.Image;
  proSpring: ProRiderSpringState;
  proVisible: boolean;
  helmetOn: boolean;
  anchorDebugGfx: Phaser.GameObjects.Graphics;
  crashRider: Phaser.GameObjects.Image;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
  customizationKey?: string;
  paintSeq: number;
}

interface BurnoutSmokeParticle {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  baseAlpha: number;
}

interface BurnoutSkidMark {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  age: number;
  life: number;
}

interface SpeedLine {
  rect: Phaser.GameObjects.Rectangle;
  x: number;
  y: number;
  len: number;
  speedMult: number;
  baseAlpha: number;
  isWindDust: boolean;
}

interface PoliceVanVisualRig {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  roadBlueGlow: Phaser.GameObjects.Image;
  headlightBeam: Phaser.GameObjects.Triangle;
  headlightPool: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  rearWheel: Phaser.GameObjects.Image;
  frontWheel: Phaser.GameObjects.Image;
  taillightGlow: Phaser.GameObjects.Image;
  beaconGlow: Phaser.GameObjects.Image;
}

interface TrafficVanVisualRig {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  rearWheelShadow: Phaser.GameObjects.Image;
  frontWheelShadow: Phaser.GameObjects.Image;
  headlightBeam: Phaser.GameObjects.Triangle;
  headlightPool: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  rearWheel: Phaser.GameObjects.Image;
  frontWheel: Phaser.GameObjects.Image;
  taillightGlow: Phaser.GameObjects.Image;
  activeColor: 'silver' | 'white';
}

interface CrashSparkParticle {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

export interface GameControllerCallbacks {
  onLoadProgress: (progress: number) => void;
  onReady: () => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunFinished: (summary: RunSummary) => void;
  onArrested?: (summary: ChaseRunSummary) => void;
  onTestRideFinished?: () => void;
}

class PreloadScene extends Phaser.Scene {
  private callbacks: GameControllerCallbacks;

  constructor(callbacks: GameControllerCallbacks) {
    super('PreloadScene');
    this.callbacks = callbacks;
  }

  public preload(): void {
    this.load.on('progress', (value: number) => {
      this.callbacks.onLoadProgress(0.15 + value * 0.65);
    });

    // Extracted transparent motorcycle & rider sprites
    this.load.image('chassis_tmax', '/assets/sprites/chassis_tmax.png');
    this.load.image('chassis_driver_rr', '/assets/sprites/chassis_driver_rr.png');
    this.load.image('chassis_driver_sport', '/assets/sprites/chassis_driver_sport.png');

    // New showroom motorcycles (clean extracted body & symmetric wheel sprites)
    this.load.image('chassis_sym_fiddle3', '/bikes/sym_fiddle3/body.png');
    this.load.image('wheel_sym_fiddle3', '/bikes/sym_fiddle3/wheel.png');
    this.load.image('chassis_naked_triple', '/bikes/naked_triple/body.png');
    this.load.image('wheel_naked_triple', '/bikes/naked_triple/wheel.png');
    this.load.image('chassis_peugeot_vogue', '/bikes/peugeot_vogue/body.png');
    this.load.image('wheel_peugeot_vogue', '/bikes/peugeot_vogue/wheel.png');

    this.load.image('wheel_tmax', '/assets/sprites/wheel_tmax.png');
    this.load.image('wheel_driver', '/assets/sprites/wheel_driver.png');

    this.load.image('rider_track_blue', '/assets/sprites/rider_track_blue.png');
    this.load.image('rider_track_black', '/assets/sprites/rider_track_black.png');
    this.load.image('rider_red_racing', '/assets/sprites/rider_red_racing.png');

    // Race helmets drawn over head_plain for FX atlas characters during races
    this.load.image('helmet_black_red', '/assets/sprites/helmet_black_red.png');
    this.load.image('helmet_red_white', '/assets/sprites/helmet_red_white.png');
    this.load.image('helmet_blue_white', '/assets/sprites/helmet_blue_white.png');
    this.load.image('helmet_green_black', '/assets/sprites/helmet_green_black.png');

    // Extracted Algerian police Sprinter van & rotating wheel sprites
    this.load.image('police_van_body', '/assets/sprites/police_van_body.png');
    this.load.image('police_van_wheel', '/assets/sprites/police_van_wheel.png');

    // Extracted high-res silver/white panel van traffic obstacle (3 separate layers)
    this.load.image('traffic_van_body_silver', '/assets/sprites/traffic_van_body_silver.png');
    this.load.image('traffic_van_body_white', '/assets/sprites/traffic_van_body_white.png');
    this.load.image('traffic_van_wheel_rear', '/assets/sprites/traffic_van_wheel_rear.png');
    this.load.image('traffic_van_wheel_front', '/assets/sprites/traffic_van_wheel_front.png');
  }

  public create(): void {
    this.callbacks.onLoadProgress(0.88);
    generateAllGameTextures(this);
    // Register dead-round 256x256 vector wheels, matching blur discs & non-rotating calipers
    for (const id of BIKE_ORDER) {
      const wheelKey = `wheel_2d_${id}`;
      const blurKey = `wheel_2d_blur_${id}`;
      const calKey = `caliper_2d_${id}`;
      if (!this.textures.exists(wheelKey)) {
        this.textures.addCanvas(wheelKey, getCircularWheelCanvas(id));
      }
      if (!this.textures.exists(blurKey)) {
        this.textures.addCanvas(blurKey, getCircularWheelBlurCanvas(id));
      }
      if (!this.textures.exists(calKey)) {
        this.textures.addCanvas(calKey, getFixedCaliperCanvas(id));
      }
    }
    // Register legacy fallback rider part textures + white matching helmet texture
    registerAllRiderPartTextures(this);
    registerWhiteHelmetTexture(this);
    registerVisorSheenTexture(this);
    // Warm paint masks in the background so showroom/race customization renders smoothly
    void preloadAllBikeAssets();
    this.callbacks.onLoadProgress(1);
    this.scene.start('HighwayScene');
  }
}

class HighwayScene extends Phaser.Scene {
  private callbacks: GameControllerCallbacks;
  private mode: 'showcase' | 'garage' | 'playing' | 'paused' | 'ended' = 'showcase';
  private bikeId: BikeModelId = 'tmax';
  private riderStyle: RiderStyleId = DEFAULT_RIDER_SKIN;
  private playerCustomization: BikeCustomization = getDefaultCustomization('tmax');
  private upgrades: UpgradeLevels = { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 };
  private showcaseHeadlightOn = true;

  // Dynamic Sky & Atmosphere layers
  private skyDay!: Phaser.GameObjects.Image;
  private skySunset!: Phaser.GameObjects.Image;
  private skyTwilight!: Phaser.GameObjects.Image;
  private skyNight!: Phaser.GameObjects.Image;
  private moonStars!: Phaser.GameObjects.Image;
  private sunGlow!: Phaser.GameObjects.Image;
  private cloudTile!: Phaser.GameObjects.TileSprite;

  // Multi-zone Algerian Landscapes
  private coastalTile!: Phaser.GameObjects.TileSprite;
  private algiersTile!: Phaser.GameObjects.TileSprite;
  private algiersLightsTile!: Phaser.GameObjects.TileSprite;
  private bridgeTile!: Phaser.GameObjects.TileSprite;
  private maqamMonument!: Phaser.GameObjects.Image;
  private forestTile!: Phaser.GameObjects.TileSprite;
  private ruralTile!: Phaser.GameObjects.TileSprite;
  private modernTile!: Phaser.GameObjects.TileSprite;

  // Roadside Infrastructure, Streetlamps & 4-Lane Asphalt
  private barrierTile!: Phaser.GameObjects.TileSprite;
  private streetlampTile!: Phaser.GameObjects.TileSprite;
  private streetlampGlows: Phaser.GameObjects.Image[] = [];
  private highwayTile!: Phaser.GameObjects.TileSprite;
  private foregroundKerbTile!: Phaser.GameObjects.TileSprite;
  private roadAmbientOverlay!: Phaser.GameObjects.Rectangle;
  private skyAmbientOverlay!: Phaser.GameObjects.Rectangle;
  private vignetteOverlay!: Phaser.GameObjects.Image;
  private speedLines: SpeedLine[] = [];
  private finishLineGfx!: Phaser.GameObjects.Graphics;

  // Indoors Home Garage Room + Dark Spotlight Showroom Garage
  private homeGarageBg!: Phaser.GameObjects.Image;
  private garageBackdrop!: Phaser.GameObjects.Graphics;
  private garageStudioLabel!: Phaser.GameObjects.Text;
  private lastPlayerIk: RiderIKResult | null = null;

  // Pooled Tire Burnout Smoke, Skid Marks & Crash Sparks (zero per-frame allocations)
  private smokePool: BurnoutSmokeParticle[] = [];
  private skidPool: BurnoutSkidMark[] = [];
  private sparkPool: CrashSparkParticle[] = [];
  private smokeCursor = 0;
  private skidCursor = 0;
  private sparkCursor = 0;
  private burnoutEmitAccum = 0;

  // Bike & Police Van rigs
  private playerRig!: BikeVisualRig;
  private aiRigs = new Map<number, BikeVisualRig>();
  private trafficRigs: BikeVisualRig[] = [];
  private policeVanRigs: PoliceVanVisualRig[] = [];
  private trafficVanRigs: TrafficVanVisualRig[] = [];
  private remoteRigs = new Map<
    string,
    { rig: BikeVisualRig; label: Phaser.GameObjects.Text }
  >();

  // Simulation state
  private raceMode: 'single' | 'multiplayer' = 'single';
  private activeRaceLengthM = RACE_LENGTH_M;
  private mpRaceLengthM = RACE_LENGTH_M;
  private isTestRide = false;
  private testRideTimerSec = 0;
  private mpPlayerId = '';
  private mpRemotes: DecodedRemoteRacer[] = [];
  private mpFinishNotified = false;
  private mpMenuOpen = false;
  private orientationPaused = false;
  private forceTrafficVan = false;
  private showAnchors = false;
  private lastPlayerHandErrorPx = 0;
  private trafficVanPlan: TrafficVanPlan = { active: false, seed: 0, entries: [] };
  private trafficVanPool: TrafficVanPool = createTrafficVanPool();
  private closestTrafficDistM = 9999;
  private closestTrafficRelSpeedMps = 0;
  private player: PlayerRaceState = createInitialPlayerRaceState();
  private playerCrash: CrashState = createIdleCrashState();
  private bumpCooldown = 0;
  private aiRacers: AiRacer[] = [];
  private chaseState: PoliceChaseState | null = null;
  private policeEventPlan: PoliceEventPlan = { active: false, triggerDistanceM: 0, seed: 0 };
  private policePhase: PoliceEventPhase = 'idle';
  private policeEventTriggered = false;
  private sirenLeadTimer = 0;
  private arrestNotified = false;
  private sessionArrestCount = 0;
  private announcedArrestedIds = new Set<string>();
  private noticeText = '';
  private noticeTimer = 0;
  private runElapsedSec = 0;
  private hudEmitTimer = 0;
  private scrollMeters = 0;
  private monumentWorldX = 960;
  private calloutText = '';
  private calloutTimer = 0;
  private policeBrakeSmokeAccum = 0;
  private tireDustAccum = 0;
  private crashSparkAccum = 0;
  private scrapeSparkAccum = 0;
  private playerTrickState: WheelieTrickState = createWheelieTrickState();
  private lowQuality = false;
  private helmetEnabled = true;
  private proAvailablePosesCache = new Map<RiderSkinId, ProRiderPoseName[]>();

  // Fixed-timestep 1/120 s accumulator + render interpolation & performance telemetry
  private physicsAccum = 0;
  private avgFrameMs = 16.67;
  private lastStepsPerFrame = 1;
  private prevPlayerSnap: PlayerRenderSnap | null = null;
  private prevAiSnaps = new Map<number, AiRenderSnap>();
  private camZoom = 1.0;
  private camShakeX = 0;
  private camShakeY = 0;
  private baseScrollX = 0;
  private baseScrollY = 0;
  private playerSurgeX = 0;

  // Input state (supports both analog touch pedals/handlebar and keyboard)
  private keyInput: Record<string, boolean> = {};
  private touchInput: InputState = {
    accelerate: false,
    brake: false,
    laneUp: false,
    laneDown: false,
    wheelieHeld: false,
    throttle: 0,
    brakePressure: 0,
    steerAxis: 0,
  };

  constructor(callbacks: GameControllerCallbacks) {
    super('HighwayScene');
    this.callbacks = callbacks;
  }

  public getDebugStats(): DebugStats {
    const fps = this.avgFrameMs > 0.1 ? Math.round(1000 / this.avgFrameMs) : 60;
    return {
      fps: Math.min(240, Math.max(1, fps)),
      frameMs: this.avgFrameMs,
      steps: this.lastStepsPerFrame,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
    };
  }

  public create(): void {
    this.buildScenery();
    this.buildHomeAndGarageLayers();
    this.buildBurnoutPools();
    this.buildTrafficVanPool();
    this.playerRig = this.createBikeRig(this.bikeId, this.riderStyle);
    this.bindKeyboardListeners();
    this.syncViewportCover();
    const onResize = () => this.syncViewportCover();
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
    });
    audioEngine.installGestureUnlocker();
    audioEngine.preloadAllAssets();
    this.enterShowcase(this.bikeId, this.riderStyle);
    this.callbacks.onReady();
  }

  private getViewBounds(): { left: number; width: number; top: number; height: number } {
    return { left: 0, width: GAME_WIDTH, top: 0, height: GAME_HEIGHT };
  }

  private syncViewportCover(): void {
    // Fixed 1280x576 logical frame scaled via Phaser.Scale.FIT (letterboxed, never stretched)
    this.baseScrollX = 0;
    this.baseScrollY = 0;
    this.cameras.main.setScroll(0, 0);

    const { left, width, top, height } = this.getViewBounds();
    const skyH = 272;

    const coverBg = (img: Phaser.GameObjects.Image) => {
      const sx = width / img.width;
      const sy = height / img.height;
      const sc = Math.max(sx, sy);
      img.setPosition(GAME_WIDTH * 0.5, GAME_HEIGHT * 0.5).setOrigin(0.5, 0.5).setScale(sc);
    };

    if (this.skyDay) {
      this.skyDay.setPosition(left, top).setDisplaySize(width, skyH);
      this.skySunset.setPosition(left, top).setDisplaySize(width, skyH);
      this.skyTwilight.setPosition(left, top).setDisplaySize(width, skyH);
      this.skyNight.setPosition(left, top).setDisplaySize(width, skyH);
      this.moonStars.setPosition(left, top).setDisplaySize(width, 232);
      this.cloudTile.setPosition(left, 34).setSize(width, 148);
      this.coastalTile.setPosition(left, 92).setSize(width, 170);
      this.algiersTile.setPosition(left, 52).setSize(width, 210);
      this.algiersLightsTile.setPosition(left, 52).setSize(width, 210);
      this.bridgeTile.setPosition(left, 152).setSize(width, 110);
      this.forestTile.setPosition(left, 42).setSize(width, 220);
      this.ruralTile.setPosition(left, 62).setSize(width, 200);
      this.modernTile.setPosition(left, 42).setSize(width, 220);
      this.skyAmbientOverlay.setPosition(left, top).setSize(width, 260);
      this.streetlampTile.setPosition(left, 32).setSize(width, 230);
      this.barrierTile.setPosition(left, 230).setSize(width, 32);
      this.highwayTile.setPosition(left, 260).setSize(width, 316);
      this.foregroundKerbTile.setPosition(left, GAME_HEIGHT - 12).setSize(width, 12);
      this.roadAmbientOverlay.setPosition(left, 260).setSize(width, 316);
      this.vignetteOverlay.setPosition(left, top).setDisplaySize(width, height);
    }

    if (this.homeGarageBg) {
      coverBg(this.homeGarageBg);
    }
    if (this.garageBackdrop) {
      this.garageBackdrop.clear();
      this.garageBackdrop.fillStyle(0x090c11, 1);
      this.garageBackdrop.fillRect(left, top, width, height);
      this.garageBackdrop.fillStyle(0x161c26, 0.9);
      this.garageBackdrop.fillRect(420, 214, 355, 164);
      this.garageBackdrop.fillStyle(0x0d121a, 0.95);
      this.garageBackdrop.fillRect(435, 228, 325, 136);
      this.garageBackdrop.fillStyle(0x161b23, 1);
      this.garageBackdrop.fillRect(left, 392, width, height - 392);
      this.garageBackdrop.fillStyle(0x26303d, 0.75);
      this.garageBackdrop.fillRect(left, 392, width, 4);
      this.garageBackdrop.fillStyle(0x280c12, 0.72);
      this.garageBackdrop.fillRoundedRect(795, 96, 230, 64, 10);
      this.garageBackdrop.lineStyle(2, 0xdc2626, 0.55);
      this.garageBackdrop.strokeRoundedRect(795, 96, 230, 64, 10);
      this.garageBackdrop.fillStyle(0xe2e8f0, 0.92);
      this.garageBackdrop.fillRoundedRect(535, 58, 96, 12, 6);
      this.garageBackdrop.fillStyle(0xffffff, 0.085);
      this.garageBackdrop.beginPath();
      this.garageBackdrop.moveTo(548, 70);
      this.garageBackdrop.lineTo(618, 70);
      this.garageBackdrop.lineTo(845, 456);
      this.garageBackdrop.lineTo(315, 456);
      this.garageBackdrop.closePath();
      this.garageBackdrop.fillPath();
      this.garageBackdrop.fillStyle(0xffffff, 0.06);
      this.garageBackdrop.fillEllipse(583, 456, 460, 48);
    }
  }

  private buildScenery(): void {
    // 1. Stacked Sky Layers for Continuous Day -> Afternoon -> Sunset -> Twilight -> Night transitions
    this.skyDay = this.add.image(0, 0, 'sky_day').setOrigin(0, 0).setDepth(0);
    this.skySunset = this.add.image(0, 0, 'sky_sunset').setOrigin(0, 0).setDepth(0.2).setAlpha(0);
    this.skyTwilight = this.add.image(0, 0, 'sky_twilight').setOrigin(0, 0).setDepth(0.4).setAlpha(0);
    this.skyNight = this.add.image(0, 0, 'sky_night').setOrigin(0, 0).setDepth(0.6).setAlpha(0);

    // 2. Night Stars & Moon + Daytime Sun Glow + Atmospheric Clouds
    this.moonStars = this.add.image(0, 0, 'moon_stars').setOrigin(0, 0).setDepth(0.8).setAlpha(0);
    this.sunGlow = this.add.image(155, 68, 'sun_glow').setDepth(1.0);
    this.cloudTile = this.add
      .tileSprite(0, 34, GAME_WIDTH, 148, 'cloud_layer_hd')
      .setOrigin(0, 0)
      .setDepth(1.4);

    // 3. Algerian Environment Parallax Zones (horizon ~40% = y=230..260)
    this.coastalTile = this.add
      .tileSprite(0, 92, GAME_WIDTH, 170, 'zone_sea_coastal')
      .setOrigin(0, 0)
      .setDepth(2.0);

    this.algiersTile = this.add
      .tileSprite(0, 52, GAME_WIDTH, 210, 'zone_algiers_skyline')
      .setOrigin(0, 0)
      .setDepth(2.2)
      .setAlpha(0);

    this.algiersLightsTile = this.add
      .tileSprite(0, 52, GAME_WIDTH, 210, 'zone_algiers_lights')
      .setOrigin(0, 0)
      .setDepth(2.3)
      .setAlpha(0);

    // Algiers viaduct / cable-stayed bridge parallax layer (0.40x)
    this.bridgeTile = this.add
      .tileSprite(0, 152, GAME_WIDTH, 110, 'zone_algiers_bridge')
      .setOrigin(0, 0)
      .setDepth(2.9)
      .setAlpha(0.92);

    this.maqamMonument = this.add
      .image(960, 258, 'maqam_echahid_hd')
      .setOrigin(0.5, 1)
      .setScale(0.76)
      .setDepth(2.4);

    this.forestTile = this.add
      .tileSprite(0, 42, GAME_WIDTH, 220, 'zone_mountains_forest')
      .setOrigin(0, 0)
      .setDepth(2.6)
      .setAlpha(0);

    this.ruralTile = this.add
      .tileSprite(0, 62, GAME_WIDTH, 200, 'zone_rural_countryside')
      .setOrigin(0, 0)
      .setDepth(2.7)
      .setAlpha(0);

    this.modernTile = this.add
      .tileSprite(0, 42, GAME_WIDTH, 220, 'zone_modern_highway')
      .setOrigin(0, 0)
      .setDepth(2.8)
      .setAlpha(0);

    // Sky ambient tint for sunset/night depth
    this.skyAmbientOverlay = this.add
      .rectangle(0, 0, GAME_WIDTH, 260, 0x050b18, 0)
      .setOrigin(0, 0)
      .setDepth(3.1);

    // 4. Pooled Wind / Speed Streak Lines & Wind Particles (activate strongly above ~150 km/h)
    this.speedLines = [];
    for (let i = 0; i < 20; i++) {
      const isWindDust = i >= 12;
      const len = isWindDust ? 22 + (i % 3) * 16 : 95 + (i % 4) * 52;
      const h = isWindDust ? 2 : 2.5;
      const y = isWindDust ? 320 + ((i * 47) % 230) : 34 + ((i * 37) % 180);
      const x = (i * 130) % (GAME_WIDTH + 240);
      const rect = this.add
        .rectangle(x, y, len, h, isWindDust ? 0xe2e8f0 : 0xffffff, 0)
        .setOrigin(0, 0.5)
        .setDepth(isWindDust ? 58 : 3.4);
      this.speedLines.push({
        rect,
        x,
        y,
        len,
        speedMult: isWindDust ? 1.35 + (i % 3) * 0.25 : 0.95 + (i % 3) * 0.25,
        baseAlpha: isWindDust ? 0.22 : 0.16 + (i % 3) * 0.1,
        isWindDust,
      });
    }

    // 5. Highway Streetlight Poles + Low Far-Edge Steel Guardrail
    this.streetlampTile = this.add
      .tileSprite(0, 32, GAME_WIDTH, 230, 'streetlamp_tile')
      .setOrigin(0, 0)
      .setDepth(3.6);

    this.barrierTile = this.add
      .tileSprite(0, 230, GAME_WIDTH, 32, 'roadside_barrier_hd')
      .setOrigin(0, 0)
      .setDepth(4.0);

    // 6. Single Wide 5-Lane Road (y = 260..576, ~55% of 576 logical height)
    this.highwayTile = this.add
      .tileSprite(0, 260, GAME_WIDTH, 316, 'highway_4lane')
      .setOrigin(0, 0)
      .setDepth(5.0);

    // Subtle night darkening over the asphalt so headlights & streetlamps pop brightly
    this.roadAmbientOverlay = this.add
      .rectangle(0, 260, GAME_WIDTH, 316, 0x030712, 0)
      .setOrigin(0, 0)
      .setDepth(5.5);

    // Streetlight illumination cones pooled along highway edge (active from dusk into night)
    for (let i = 0; i < 6; i++) {
      const glow = this.add
        .image(i * 320, 52, 'streetlamp_glow')
        .setOrigin(0.5, 0)
        .setDepth(6.0)
        .setAlpha(0);
      this.streetlampGlows.push(glow);
    }

    // Fast foreground kerb strip at bottom edge (kept thin so bottom lane tires stay fully visible)
    this.foregroundKerbTile = this.add
      .tileSprite(0, GAME_HEIGHT - 12, GAME_WIDTH, 12, 'foreground_kerb_strip')
      .setOrigin(0, 0)
      .setDepth(56);

    // Subtle global edge vignette over the whole scene
    this.vignetteOverlay = this.add
      .image(0, 0, 'screen_vignette')
      .setOrigin(0, 0)
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setDepth(70)
      .setAlpha(0.72);

    // 7. Checkered Asphalt Finish Line strip across the 4 race lanes (y = 317..566)
    this.finishLineGfx = this.add.graphics().setDepth(6.5).setVisible(false);
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 2; col++) {
        this.finishLineGfx.fillStyle((row + col) % 2 === 0 ? 0xffffff : 0x111827, 0.95);
        this.finishLineGfx.fillRect(col * 18, row * 21, 18, 21);
      }
    }
  }

  private buildHomeAndGarageLayers(): void {
    // 1. Indoors Home Garage Room (visible on Title / Home screen)
    this.homeGarageBg = this.add
      .image(0, 0, 'home_garage_room')
      .setOrigin(0, 0)
      .setDepth(38)
      .setVisible(false);

    // 2. Dark Spotlight Garage Showroom (visible on Garage customization screen)
    this.garageBackdrop = this.add.graphics().setDepth(40).setVisible(false);
    this.garageBackdrop.fillStyle(0x090c11, 1);
    this.garageBackdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Subtle glowing wall window bay + studio workbench silhouette
    this.garageBackdrop.fillStyle(0x161c26, 0.9);
    this.garageBackdrop.fillRect(420, 278, 355, 192);
    this.garageBackdrop.fillStyle(0x0d121a, 0.95);
    this.garageBackdrop.fillRect(435, 294, 325, 160);

    // Floor & rim highlight
    this.garageBackdrop.fillStyle(0x161b23, 1);
    this.garageBackdrop.fillRect(0, 480, GAME_WIDTH, 240);
    this.garageBackdrop.fillStyle(0x26303d, 0.75);
    this.garageBackdrop.fillRect(0, 480, GAME_WIDTH, 4);

    // Red neon studio backing box framed cleanly above rider shoulder & clear of side panels
    this.garageBackdrop.fillStyle(0x280c12, 0.72);
    this.garageBackdrop.fillRoundedRect(795, 130, 230, 68, 10);
    this.garageBackdrop.lineStyle(2, 0xdc2626, 0.55);
    this.garageBackdrop.strokeRoundedRect(795, 130, 230, 68, 10);

    // Overhead white LED fixture & volumetric spotlight cone
    this.garageBackdrop.fillStyle(0xe2e8f0, 0.92);
    this.garageBackdrop.fillRoundedRect(535, 84, 96, 12, 6);

    this.garageBackdrop.fillStyle(0xffffff, 0.085);
    this.garageBackdrop.beginPath();
    this.garageBackdrop.moveTo(548, 96);
    this.garageBackdrop.lineTo(618, 96);
    this.garageBackdrop.lineTo(845, 550);
    this.garageBackdrop.lineTo(315, 550);
    this.garageBackdrop.closePath();
    this.garageBackdrop.fillPath();

    this.garageBackdrop.fillStyle(0xffffff, 0.06);
    this.garageBackdrop.fillEllipse(583, 550, 460, 52);

    this.garageStudioLabel = this.add
      .text(910, 128, 'FX HAMZA\nALGIERS GARAGE', {
        fontFamily: "'Barlow Condensed', sans-serif",
        fontSize: '21px',
        fontStyle: 'bold italic',
        color: '#F87171',
        align: 'center',
      })
      .setOrigin(0.5, 0.5)
      .setAlpha(0.82)
      .setDepth(41)
      .setVisible(false);
  }

  private buildBurnoutPools(): void {
    for (let i = 0; i < 40; i++) {
      const sprite = this.add
        .image(0, 0, 'tire_smoke_puff')
        .setDepth(42)
        .setVisible(false);
      this.smokePool.push({
        sprite,
        active: false,
        vx: -140,
        vy: -35,
        age: 0,
        life: 0.7,
        startScale: 0.45,
        endScale: 1.85,
        baseAlpha: 0.55,
      });
    }
    for (let i = 0; i < 18; i++) {
      const sprite = this.add
        .image(0, 0, 'burnout_skid')
        .setOrigin(0.5, 0.5)
        .setDepth(13)
        .setVisible(false);
      this.skidPool.push({
        sprite,
        active: false,
        vx: -90,
        age: 0,
        life: 0.5,
      });
    }
    for (let i = 0; i < 36; i++) {
      const sprite = this.add
        .image(0, 0, 'crash_spark')
        .setOrigin(0.5, 0.5)
        .setDepth(62)
        .setVisible(false);
      this.sparkPool.push({
        sprite,
        active: false,
        vx: 0,
        vy: 0,
        age: 0,
        life: 0.35,
      });
    }
  }

  private clearBurnoutPools(): void {
    this.burnoutEmitAccum = 0;
    this.policeBrakeSmokeAccum = 0;
    for (const p of this.smokePool) {
      p.active = false;
      p.sprite.setVisible(false);
    }
    for (const s of this.skidPool) {
      s.active = false;
      s.sprite.setVisible(false);
    }
    for (const sp of this.sparkPool) {
      sp.active = false;
      sp.sprite.setVisible(false);
    }
  }

  private emitCrashSparks(x: number, y: number, lanePos: number, count = 20): void {
    if (this.sparkPool.length === 0) return;
    const actualCount = this.lowQuality ? Math.max(1, Math.round(count * 0.4)) : count;
    for (let i = 0; i < actualCount; i++) {
      const sp = this.sparkPool[this.sparkCursor % this.sparkPool.length];
      this.sparkCursor++;
      const angle = Math.random() * Math.PI * 2;
      const speed = 130 + Math.random() * 290;
      sp.active = true;
      sp.age = 0;
      sp.life = 0.25 + Math.random() * 0.28;
      sp.vx = Math.cos(angle) * speed - 60;
      sp.vy = Math.sin(angle) * speed - 110;
      sp.sprite
        .setPosition(x + (Math.random() - 0.5) * 28, y + (Math.random() - 0.5) * 20)
        .setScale(0.75 + Math.random() * 0.75)
        .setAngle(Phaser.Math.RadToDeg(angle))
        .setAlpha(1)
        .setDepth(45 + lanePos * 8)
        .setVisible(true);
    }
  }

  private emitBurnoutSmoke(
    rearGroundX: number,
    groundY: number,
    lanePos: number,
    intensity: number,
    speedMps: number
  ): void {
    if (this.lowQuality && intensity < 0.32) return;
    if (this.smokePool.length > 0) {
      const p = this.smokePool[this.smokeCursor % this.smokePool.length];
      this.smokeCursor++;
      p.active = true;
      p.age = 0;
      p.life = 0.52 + Math.random() * 0.28;
      p.vx = -(95 + speedMps * 8 + Math.random() * 75);
      p.vy = -(22 + Math.random() * 38);
      p.startScale = 0.42 + intensity * 0.24;
      p.endScale = 1.65 + intensity * 0.95;
      p.baseAlpha = 0.36 + intensity * 0.34;
      p.sprite
        .setPosition(rearGroundX - 10 + (Math.random() - 0.5) * 14, groundY - 8 + (Math.random() - 0.5) * 8)
        .setScale(p.startScale)
        .setAlpha(p.baseAlpha)
        .setAngle(Math.random() * 360)
        .setDepth(21 + lanePos * 8)
        .setVisible(true);
    }

    if (this.skidPool.length > 0 && Math.random() < 0.72) {
      const sk = this.skidPool[this.skidCursor % this.skidPool.length];
      this.skidCursor++;
      sk.active = true;
      sk.age = 0;
      sk.life = 0.48;
      sk.vx = -(85 + speedMps * PIXELS_PER_METER * 0.5);
      sk.sprite
        .setPosition(rearGroundX - 8, groundY)
        .setScale(1 + intensity * 0.6, 1)
        .setAlpha(0.45 + intensity * 0.35)
        .setDepth(13 + lanePos * 8)
        .setVisible(true);
    }
  }

  private stepBurnoutPools(dt: number, scrollSpeedMps: number): void {
    for (const p of this.smokePool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.setVisible(false);
        continue;
      }
      const t = p.age / p.life;
      p.sprite.x += (p.vx - scrollSpeedMps * 4) * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.setScale(Phaser.Math.Linear(p.startScale, p.endScale, t));
      p.sprite.setAlpha(p.baseAlpha * (1 - t) * (1 - t * 0.5));
    }

    for (const sk of this.skidPool) {
      if (!sk.active) continue;
      sk.age += dt;
      if (sk.age >= sk.life) {
        sk.active = false;
        sk.sprite.setVisible(false);
        continue;
      }
      const t = sk.age / sk.life;
      sk.sprite.x += (sk.vx - scrollSpeedMps * PIXELS_PER_METER * 0.5) * dt;
      sk.sprite.setAlpha(0.65 * (1 - t));
    }

    for (const sp of this.sparkPool) {
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.life) {
        sp.active = false;
        sp.sprite.setVisible(false);
        continue;
      }
      const t = sp.age / sp.life;
      sp.vy += 640 * dt;
      sp.sprite.x += (sp.vx - scrollSpeedMps * 6) * dt;
      sp.sprite.y += sp.vy * dt;
      sp.sprite.setAngle(Phaser.Math.RadToDeg(Math.atan2(sp.vy, sp.vx)));
      sp.sprite.setAlpha(1 - t * t);
    }
  }

  private createPoliceVanRig(): PoliceVanVisualRig {
    const s = POLICE_VAN_SCALE;
    const shadow = this.add.ellipse(0, 0, 620 * s * 1.65, 44, 0x05070a, 0.56).setDepth(14);
    const roadBlueGlow = this.add
      .image(0, 0, 'police_road_glow')
      .setOrigin(0.5, 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(14.6)
      .setAlpha(0);

    const headlightPool = this.add
      .image(0, 0, 'headlight_pool')
      .setOrigin(0.15, 0.5)
      .setDepth(14.5)
      .setAlpha(0);

    const headlightBeam = this.add
      .triangle(0, 0, 0, -8, 420, -82, 420, 66, 0xe0f2fe, 0.22)
      .setOrigin(0, 0.5)
      .setDepth(15);

    const container = this.add.container(-900, LANE_Y[2]).setDepth(20);
    const body = this.add
      .image(0, 0, 'police_van_body')
      .setOrigin(0, 0)
      .setScale(s)
      .setPosition(-POLICE_VAN_REAR_WHEEL_X * s, -POLICE_VAN_REAR_WHEEL_Y * s);

    const rearWheel = this.add
      .image(0, 0, 'police_van_wheel')
      .setOrigin(0.5, 0.5)
      .setScale((POLICE_VAN_WHEEL_R / 80) * s);

    const frontWheel = this.add
      .image(
        (POLICE_VAN_FRONT_WHEEL_X - POLICE_VAN_REAR_WHEEL_X) * s,
        (POLICE_VAN_FRONT_WHEEL_Y - POLICE_VAN_REAR_WHEEL_Y) * s,
        'police_van_wheel'
      )
      .setOrigin(0.5, 0.5)
      .setScale((POLICE_VAN_WHEEL_R / 80) * s);

    const taillightGlow = this.add
      .image(
        (POLICE_VAN_TAILLIGHT_X - POLICE_VAN_REAR_WHEEL_X) * s,
        (POLICE_VAN_TAILLIGHT_Y - POLICE_VAN_REAR_WHEEL_Y) * s,
        'taillight_glow'
      )
      .setOrigin(0.5, 0.5)
      .setScale(1.15)
      .setAlpha(0);

    const beaconGlow = this.add
      .image(
        (POLICE_VAN_BEACON_X - POLICE_VAN_REAR_WHEEL_X) * s,
        (POLICE_VAN_BEACON_Y - POLICE_VAN_REAR_WHEEL_Y) * s,
        'police_beacon_glow'
      )
      .setOrigin(0.5, 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.95)
      .setAlpha(0.5);

    container.add([body, rearWheel, frontWheel, taillightGlow, beaconGlow]);

    return {
      container,
      shadow,
      roadBlueGlow,
      headlightBeam,
      headlightPool,
      body,
      rearWheel,
      frontWheel,
      taillightGlow,
      beaconGlow,
    };
  }

  private positionPoliceVanRig(
    rig: PoliceVanVisualRig,
    rearAxleScreenX: number,
    lanePos: number,
    wheelSpinRad: number,
    bouncePx: number,
    headlightIntensity: number,
    isBraking: boolean,
    beaconFlash01: number,
    nightFactor: number,
    tintColor = 0xffffff
  ): void {
    const depthScale = computeLaneDepthScale(lanePos);
    const s = POLICE_VAN_SCALE * depthScale;
    const laneY = LANE_Y[0] + lanePos * LANE_SPACING;
    const groundY = laneY + 20;
    const wheelRpx = POLICE_VAN_WHEEL_R * s;
    const axleY = groundY - wheelRpx;
    const centerDx = ((POLICE_VAN_FRONT_WHEEL_X - POLICE_VAN_REAR_WHEEL_X) * s) * 0.5;
    const bodyWidthHalf = (POLICE_VAN_BODY_W * s) * 0.5 - POLICE_VAN_REAR_WHEEL_X * s;

    const { left, width } = this.getViewBounds();
    const visible = rearAxleScreenX > left - 720 && rearAxleScreenX < left + width + 680;
    rig.container.setVisible(visible);
    rig.shadow.setVisible(visible);
    rig.roadBlueGlow.setVisible(visible);
    rig.headlightBeam.setVisible(visible);
    rig.headlightPool.setVisible(visible);
    if (!visible) return;

    rig.container.setPosition(rearAxleScreenX, axleY).setScale(depthScale).setDepth(20 + lanePos * 8 + 1);
    rig.body.setTint(tintColor);
    rig.rearWheel.setTint(tintColor);
    rig.frontWheel.setTint(tintColor);
    rig.rearWheel.rotation = wheelSpinRad;
    rig.frontWheel.rotation = wheelSpinRad;
    rig.body.y = -POLICE_VAN_REAR_WHEEL_Y * s + bouncePx;
    rig.taillightGlow.y = (POLICE_VAN_TAILLIGHT_Y - POLICE_VAN_REAR_WHEEL_Y) * s + bouncePx;
    rig.beaconGlow.y = (POLICE_VAN_BEACON_Y - POLICE_VAN_REAR_WHEEL_Y) * s + bouncePx;

    // Single BLUE roof beacon flashing bright blue / dim blue (stronger at night)
    const bright = 0.25 + beaconFlash01 * (0.75 + nightFactor * 0.25);
    rig.beaconGlow.setAlpha(Math.min(1, bright)).setScale(0.75 + beaconFlash01 * 0.65);

    // Soft blue glow cast onto road and nearby objects (stronger at night)
    rig.roadBlueGlow
      .setPosition(rearAxleScreenX + bodyWidthHalf, groundY - 4)
      .setScale(1.0 + beaconFlash01 * 0.35, 0.85 + beaconFlash01 * 0.28)
      .setAlpha((0.18 + beaconFlash01 * 0.42) * (0.55 + nightFactor * 0.9))
      .setDepth(14.8 + lanePos * 8);

    // Brake light flare
    rig.taillightGlow.setAlpha(isBraking ? 0.95 : Math.max(0, (headlightIntensity - 0.35) * 0.65));

    // Grounded van shadow
    rig.shadow
      .setPosition(rearAxleScreenX + centerDx, groundY + 3)
      .setDepth(14 + lanePos * 8);

    // Night headlights
    const hlX = rearAxleScreenX + (POLICE_VAN_HEADLIGHT_X - POLICE_VAN_REAR_WHEEL_X) * s;
    const hlY = axleY + (POLICE_VAN_HEADLIGHT_Y - POLICE_VAN_REAR_WHEEL_Y) * s + bouncePx;
    rig.headlightBeam
      .setPosition(hlX, hlY)
      .setAngle(6)
      .setAlpha(0.06 + headlightIntensity * 0.48)
      .setDepth(16 + lanePos * 8);
    rig.headlightPool
      .setPosition(rearAxleScreenX + (POLICE_VAN_BODY_W - POLICE_VAN_REAR_WHEEL_X) * s + 10, groundY - 6)
      .setScale(1.18)
      .setAlpha(Math.max(0, headlightIntensity - 0.14) * 0.92)
      .setDepth(14.6 + lanePos * 8);
  }

  private buildTrafficVanPool(): void {
    const s = TRAFFIC_VAN_SCALE;
    const wheelScale = (TRAFFIC_VAN_WHEEL_R / TRAFFIC_VAN_WHEEL_CANVAS_HALF) * s;
    for (let i = 0; i < TRAFFIC_VAN_POOL_SIZE; i++) {
      const shadow = this.add.ellipse(0, 0, TRAFFIC_VAN_BODY_W * s * 0.94, 42, 0x05070a, 0.52).setDepth(13.9).setVisible(false);
      const rearWheelShadow = this.add
        .image(0, 0, 'contact_shadow_soft')
        .setOrigin(0.5, 0.5)
        .setDepth(14.2)
        .setAlpha(0.8)
        .setVisible(false);
      const frontWheelShadow = this.add
        .image(0, 0, 'contact_shadow_soft')
        .setOrigin(0.5, 0.5)
        .setDepth(14.2)
        .setAlpha(0.8)
        .setVisible(false);
      const headlightPool = this.add
        .image(0, 0, 'headlight_pool')
        .setOrigin(0.12, 0.5)
        .setDepth(14.4)
        .setAlpha(0)
        .setVisible(false);
      const headlightBeam = this.add
        .triangle(0, 0, 0, -9, 440, -78, 440, 72, 0xfef9c3, 0.24)
        .setOrigin(0, 0.5)
        .setDepth(15)
        .setAlpha(0)
        .setVisible(false);

      const container = this.add.container(-1200, LANE_Y[1]).setDepth(20).setVisible(false);
      const body = this.add
        .image(0, 0, 'traffic_van_body_silver')
        .setOrigin(0, 0)
        .setScale(s)
        .setPosition(-TRAFFIC_VAN_REAR_WHEEL_X * s, -TRAFFIC_VAN_REAR_WHEEL_Y * s);
      const rearWheel = this.add
        .image(0, 0, 'traffic_van_wheel_rear')
        .setOrigin(0.5, 0.5)
        .setScale(wheelScale);
      const frontWheel = this.add
        .image(
          (TRAFFIC_VAN_FRONT_WHEEL_X - TRAFFIC_VAN_REAR_WHEEL_X) * s,
          (TRAFFIC_VAN_FRONT_WHEEL_Y - TRAFFIC_VAN_REAR_WHEEL_Y) * s,
          'traffic_van_wheel_front'
        )
        .setOrigin(0.5, 0.5)
        .setScale(wheelScale);
      const taillightGlow = this.add
        .image(
          (TRAFFIC_VAN_TAILLIGHT_X - TRAFFIC_VAN_REAR_WHEEL_X) * s,
          (TRAFFIC_VAN_TAILLIGHT_Y - TRAFFIC_VAN_REAR_WHEEL_Y) * s,
          'taillight_glow'
        )
        .setOrigin(0.5, 0.5)
        .setScale(1.3)
        .setAlpha(0);

      container.add([body, rearWheel, frontWheel, taillightGlow]);
      this.trafficVanRigs.push({
        container,
        shadow,
        rearWheelShadow,
        frontWheelShadow,
        headlightBeam,
        headlightPool,
        body,
        rearWheel,
        frontWheel,
        taillightGlow,
        activeColor: 'silver',
      });
    }
  }

  private hideTrafficVans(): void {
    for (const rig of this.trafficVanRigs) {
      rig.container.setVisible(false);
      rig.shadow.setVisible(false);
      rig.rearWheelShadow.setVisible(false);
      rig.frontWheelShadow.setVisible(false);
      rig.headlightBeam.setVisible(false);
      rig.headlightPool.setVisible(false);
    }
  }

  private positionTrafficVanRig(
    rig: TrafficVanVisualRig,
    van: TrafficVanState,
    rearAxleScreenX: number,
    headlightIntensity: number,
    tintColor: number
  ): void {
    const depthScale = computeLaneDepthScale(van.lanePos);
    const s = TRAFFIC_VAN_SCALE * depthScale;
    const laneY = LANE_Y[0] + van.lanePos * LANE_SPACING;
    const groundY = laneY + 19;
    const wheelRpx = TRAFFIC_VAN_WHEEL_R * s;
    const axleY = groundY - wheelRpx;
    const wheelbasePx = (TRAFFIC_VAN_FRONT_WHEEL_X - TRAFFIC_VAN_REAR_WHEEL_X) * s;
    const centerDx = wheelbasePx * 0.5;
    const { left, width } = this.getViewBounds();
    const visible = van.active && rearAxleScreenX > left - 820 && rearAxleScreenX < left + width + 780;

    rig.container.setVisible(visible);
    rig.shadow.setVisible(visible);
    rig.rearWheelShadow.setVisible(visible);
    rig.frontWheelShadow.setVisible(visible);
    rig.headlightBeam.setVisible(visible);
    rig.headlightPool.setVisible(visible);
    if (!visible) return;

    if (rig.activeColor !== van.color) {
      rig.activeColor = van.color;
      rig.body.setTexture(van.color === 'white' ? 'traffic_van_body_white' : 'traffic_van_body_silver');
    }

    // Small suspension bounce + tiny diesel idle vibration
    const bouncePx = Math.sin(van.suspensionPhase) * (van.speedMps > 2 ? 2.1 : 0.7);
    const idleVibPx = Math.sin(this.time.now * 0.055 + van.id) * 0.55;

    rig.container.setPosition(rearAxleScreenX, axleY).setScale(depthScale).setDepth(20 + van.lanePos * 8 + 1.2);
    rig.body.setTint(tintColor).setPosition(-TRAFFIC_VAN_REAR_WHEEL_X * TRAFFIC_VAN_SCALE, -TRAFFIC_VAN_REAR_WHEEL_Y * TRAFFIC_VAN_SCALE + bouncePx + idleVibPx);
    rig.rearWheel.setTint(tintColor).setRotation(van.wheelSpinRad);
    rig.frontWheel.setTint(tintColor).setRotation(van.wheelSpinRad);
    rig.taillightGlow.y = (TRAFFIC_VAN_TAILLIGHT_Y - TRAFFIC_VAN_REAR_WHEEL_Y) * TRAFFIC_VAN_SCALE + bouncePx + idleVibPx;

    // Red taillight glow at night; bright flare when braking after impact
    const nightTail = Math.max(0, (headlightIntensity - 0.3) * 0.72);
    rig.taillightGlow.setAlpha(van.isBraking ? 0.98 : nightTail);

    // Body shadow + soft contact shadows under both wheels
    rig.shadow
      .setPosition(rearAxleScreenX + centerDx + 18 * depthScale, groundY + 3)
      .setScale(depthScale)
      .setDepth(13.9 + van.lanePos * 8);
    rig.rearWheelShadow
      .setPosition(rearAxleScreenX, groundY + 1)
      .setScale(depthScale * 1.12, depthScale * 0.78)
      .setDepth(14.2 + van.lanePos * 8);
    rig.frontWheelShadow
      .setPosition(rearAxleScreenX + wheelbasePx, groundY + 1)
      .setScale(depthScale * 1.12, depthScale * 0.78)
      .setDepth(14.2 + van.lanePos * 8);

    // Night headlight cone & road glow pool
    const hlX = rearAxleScreenX + (TRAFFIC_VAN_HEADLIGHT_X - TRAFFIC_VAN_REAR_WHEEL_X) * s;
    const hlY = axleY + (TRAFFIC_VAN_HEADLIGHT_Y - TRAFFIC_VAN_REAR_WHEEL_Y) * s + bouncePx;
    const beamAlpha = Math.max(0, headlightIntensity - 0.14) * 0.52;
    rig.headlightBeam
      .setPosition(hlX, hlY)
      .setAngle(7)
      .setAlpha(beamAlpha)
      .setDepth(16 + van.lanePos * 8);
    rig.headlightPool
      .setPosition(rearAxleScreenX + (TRAFFIC_VAN_BODY_W - TRAFFIC_VAN_REAR_WHEEL_X) * s + 12, groundY - 5)
      .setScale(1.25 * depthScale)
      .setAlpha(Math.max(0, headlightIntensity - 0.18) * 0.88)
      .setDepth(14.5 + van.lanePos * 8);
  }

  private createBikeRig(bikeId: BikeModelId, riderStyle: RiderStyleId): BikeVisualRig {
    const shadow = this.add.ellipse(0, 0, 380, 30, 0x05070a, 0.34).setDepth(13.8);
    const rearWheelShadow = this.add
      .image(0, 0, 'contact_shadow_soft')
      .setOrigin(0.5, 0.5)
      .setDepth(14.1)
      .setAlpha(0.76);
    const frontWheelShadow = this.add
      .image(0, 0, 'contact_shadow_soft')
      .setOrigin(0.5, 0.5)
      .setDepth(14.1)
      .setAlpha(0.76);

    const taillightReflection = this.add
      .image(0, 0, 'taillight_reflection')
      .setOrigin(0.85, 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(14.3)
      .setAlpha(0);

    const headlightPool = this.add
      .image(0, 0, 'headlight_pool')
      .setOrigin(0.15, 0.5)
      .setDepth(14.5)
      .setAlpha(0);

    const headlightBeam = this.add
      .triangle(0, 0, 0, -6, 390, -72, 390, 56, 0xfef9c3, 0.16)
      .setOrigin(0, 0.5)
      .setDepth(15);

    const container = this.add.container(PLAYER_BASE_X, LANE_Y[2]).setDepth(20);

    const rearWheel = this.add.image(0, 0, `wheel_2d_${bikeId}`).setOrigin(0.5, 0.5);
    const frontWheel = this.add.image(250, 0, `wheel_2d_${bikeId}`).setOrigin(0.5, 0.5);
    const rearWheelBlur = this.add.image(0, 0, `wheel_2d_blur_${bikeId}`).setOrigin(0.5, 0.5).setAlpha(0);
    const frontWheelBlur = this.add.image(250, 0, `wheel_2d_blur_${bikeId}`).setOrigin(0.5, 0.5).setAlpha(0);
    const rearCaliper = this.add.image(0, 0, `caliper_2d_${bikeId}`).setOrigin(0.5, 0.5);
    const frontCaliper = this.add.image(250, 0, `caliper_2d_${bikeId}`).setOrigin(0.5, 0.5);
    const chassis = this.add.image(0, 0, 'chassis_driver_rr').setOrigin(0, 0).setScale(RACE_CHASSIS_SCALE);
    const taillightGlow = this.add.image(0, 0, 'taillight_glow').setOrigin(0.5, 0.5).setAlpha(0);

    // Jointed 2-bone IK rider (far limbs behind chassis, pelvis + torso + head + helmet + near limbs in front)
    const fallbackKeys = getRiderPartKeys(getLegacyFallbackStyle(riderStyle));
    const riderIk: RiderIKSprites = {
      visible: true,
      isAtlasSkin: false,
      farThigh: this.add.image(0, 0, fallbackKeys.farThigh),
      farShin: this.add.image(0, 0, fallbackKeys.farShin),
      farShoe: this.add.image(0, 0, fallbackKeys.farShoe),
      farUpperArm: this.add.image(0, 0, fallbackKeys.farUpperArm),
      farForearm: this.add.image(0, 0, fallbackKeys.farForearm),
      farGlove: this.add.image(0, 0, fallbackKeys.farGlove).setOrigin(0.5, 0.5),
      nearThigh: this.add.image(0, 0, fallbackKeys.thigh),
      nearShin: this.add.image(0, 0, fallbackKeys.shin),
      nearShoe: this.add.image(0, 0, fallbackKeys.shoe),
      pelvis: this.add.image(0, 0, fallbackKeys.pelvis).setVisible(false),
      torso: this.add.image(0, 0, fallbackKeys.torso),
      head: this.add.image(0, 0, fallbackKeys.head),
      helmet: this.add.image(0, 0, fallbackKeys.helmetKey).setFlipX(true).setVisible(false),
      nearUpperArm: this.add.image(0, 0, fallbackKeys.upperArm),
      nearForearm: this.add.image(0, 0, fallbackKeys.forearm),
      nearGlove: this.add.image(0, 0, fallbackKeys.glove).setOrigin(0.5, 0.5),
    };
    const proSpriteFade = this.add.image(0, 0, fallbackKeys.torso).setVisible(false);
    const proSprite = this.add.image(0, 0, fallbackKeys.torso).setVisible(false);
    const proHelmet = this.add.image(0, 0, fallbackKeys.helmetKey).setFlipX(true).setVisible(false);
    const proVisorKey = this.textures.exists(getProRiderVisorSheenKey())
      ? getProRiderVisorSheenKey()
      : fallbackKeys.helmetKey;
    const proHelmetVisor = this.add.image(0, 0, proVisorKey).setVisible(false);
    const anchorDebugGfx = this.add.graphics();

    container.add([
      // 1) Far arm, far leg (behind bike)
      riderIk.farUpperArm,
      riderIk.farForearm,
      riderIk.farGlove,
      riderIk.farThigh,
      riderIk.farShin,
      riderIk.farShoe,
      // 2) Bike (spinning wheels, motion-blur discs, fixed calipers, chassis, taillight)
      rearWheel,
      frontWheel,
      rearWheelBlur,
      frontWheelBlur,
      rearCaliper,
      frontCaliper,
      chassis,
      taillightGlow,
      // 2b) Rigid-pose anime pro rider (single sharp sprite + separate helmet & visor sheen)
      proSpriteFade,
      proSprite,
      proHelmet,
      proHelmetVisor,
      // 3) Near leg (under hoodie hem), torso, pelvis (hidden), head + helmet, near arm, near hand over grip
      riderIk.nearThigh,
      riderIk.nearShin,
      riderIk.nearShoe,
      riderIk.torso,
      riderIk.pelvis,
      riderIk.head,
      riderIk.helmet,
      riderIk.nearUpperArm,
      riderIk.nearForearm,
      riderIk.nearGlove,
      anchorDebugGfx,
    ]);

    const crashRider = this.add
      .image(0, 0, 'rider_track_blue')
      .setOrigin(0.5, 0.5)
      .setDepth(24)
      .setVisible(false);

    const rig: BikeVisualRig = {
      container,
      shadow,
      rearWheelShadow,
      frontWheelShadow,
      headlightBeam,
      headlightPool,
      taillightGlow,
      taillightReflection,
      rearWheel,
      frontWheel,
      rearWheelBlur,
      frontWheelBlur,
      rearCaliper,
      frontCaliper,
      chassis,
      riderIk,
      proSprite,
      proSpriteFade,
      proHelmet,
      proHelmetVisor,
      proSpring: createProRiderSpringState('seated'),
      proVisible: false,
      helmetOn: true,
      anchorDebugGfx,
      crashRider,
      bikeId,
      riderStyle,
      paintSeq: 0,
    };
    this.updateRigAppearance(rig, bikeId, riderStyle);
    return rig;
  }

  private getChassisScale(bikeId: BikeModelId): number {
    return RACE_CHASSIS_SCALE * (BIKE_RIG_SPECS[bikeId].bodyScaleMult ?? 1);
  }

  private registerPaintedTextures(painted: PaintedBikeTextures): { bodyKey: string; wheelKey: string } {
    const bodyKey = `painted_body_${painted.cacheKey}`;
    const wheelKey = `painted_wheel_${painted.cacheKey}`;
    if (!this.textures.exists(bodyKey)) {
      this.textures.addCanvas(bodyKey, painted.bodyCanvas);
    }
    if (!this.textures.exists(wheelKey)) {
      this.textures.addCanvas(wheelKey, painted.wheelCanvas);
    }
    return { bodyKey, wheelKey };
  }

  private ensureCustomBlurTexture(bikeId: BikeModelId, rimHex?: string): string {
    if (!rimHex) return `wheel_2d_blur_${bikeId}`;
    const key = `wheel_2d_blur_${bikeId}_${rimHex.replace('#', '')}`;
    if (!this.textures.exists(key)) {
      this.textures.addCanvas(key, getCircularWheelBlurCanvas(bikeId, rimHex));
    }
    return key;
  }

  private applyCustomizationToRig(
    rig: BikeVisualRig,
    bikeId: BikeModelId,
    customization?: BikeCustomization
  ): void {
    const spec = BIKE_RIG_SPECS[bikeId];
    const bikeDef = BIKES[bikeId];
    const wheelKeyBase = `wheel_2d_${bikeId}`;
    const blurKeyBase = `wheel_2d_blur_${bikeId}`;
    if (!customization) {
      rig.customizationKey = undefined;
      rig.paintSeq++;
      rig.chassis.setTexture(spec.chassisKey);
      rig.rearWheel.setTexture(wheelKeyBase);
      rig.frontWheel.setTexture(wheelKeyBase);
      rig.rearWheelBlur.setTexture(blurKeyBase);
      rig.frontWheelBlur.setTexture(blurKeyBase);
      return;
    }

    const isPlainStock =
      customization.color.toLowerCase() === bikeDef.defaultColor.toLowerCase() &&
      customization.finish === 'gloss' &&
      customization.rimColor === bikeDef.defaultRimColor &&
      customization.livery === 'stock';

    if (isPlainStock) {
      rig.customizationKey = undefined;
      rig.paintSeq++;
      rig.chassis.setTexture(spec.chassisKey);
      rig.rearWheel.setTexture(wheelKeyBase);
      rig.frontWheel.setTexture(wheelKeyBase);
      rig.rearWheelBlur.setTexture(blurKeyBase);
      rig.frontWheelBlur.setTexture(blurKeyBase);
      return;
    }

    const key = customizationCacheKey(bikeId, customization);
    if (rig.customizationKey === key) return;

    const overrideRimHex =
      customization.rimColor === bikeDef.defaultRimColor ? undefined : getRimHex(customization.rimColor);
    const blurKey = this.ensureCustomBlurTexture(bikeId, overrideRimHex);

    const seq = ++rig.paintSeq;
    const cached = getCachedPaintedBike(bikeId, customization);
    if (cached) {
      const { bodyKey, wheelKey } = this.registerPaintedTextures(cached);
      rig.customizationKey = key;
      rig.chassis.setTexture(bodyKey);
      rig.rearWheel.setTexture(wheelKey);
      rig.frontWheel.setTexture(wheelKey);
      rig.rearWheelBlur.setTexture(blurKey);
      rig.frontWheelBlur.setTexture(blurKey);
      return;
    }

    void renderCustomizedBike(bikeId, customization).then((painted) => {
      if (!painted || !rig.chassis.active || rig.paintSeq !== seq || rig.bikeId !== bikeId) return;
      const { bodyKey, wheelKey } = this.registerPaintedTextures(painted);
      rig.customizationKey = key;
      rig.chassis.setTexture(bodyKey);
      rig.rearWheel.setTexture(wheelKey);
      rig.frontWheel.setTexture(wheelKey);
      rig.rearWheelBlur.setTexture(blurKey);
      rig.frontWheelBlur.setTexture(blurKey);
    });
  }

  private applyRiderPartTextures(ik: RiderIKSprites, riderStyle: RiderStyleId, helmetOn = true): void {
    const resolvedSkin = resolveSkinForRender(riderStyle);
    const useAtlas = isRiderAtlasReady(resolvedSkin);
    const k = useAtlas
      ? getRiderPartKeys(resolvedSkin)
      : getRiderPartKeys(getLegacyFallbackStyle(riderStyle));

    ik.isAtlasSkin = useAtlas;
    ik.farThigh.setTexture(k.farThigh);
    ik.farShin.setTexture(k.farShin);
    ik.farShoe.setTexture(k.farFootPeg);
    ik.farUpperArm.setTexture(k.farUpperArm);
    ik.farForearm.setTexture(k.farForearm);
    ik.farGlove.setTexture(k.farGlove);
    ik.nearThigh.setTexture(k.thigh);
    ik.nearShin.setTexture(k.shin);
    ik.nearShoe.setTexture(k.footPeg);
    ik.pelvis.setTexture(k.pelvis).setVisible(false);
    ik.torso.setTexture(k.torso);
    const headKey = useAtlas
      ? (helmetOn ? k.headNeck : (this.mode === 'garage' ? k.headHoodie : k.head))
      : k.head;
    ik.head.setTexture(headKey);
    const helmetKey = this.textures.exists(k.helmetKey) ? k.helmetKey : 'helmet_black_red';
    ik.helmet.setTexture(helmetKey).setFlipX(true).setVisible(useAtlas && helmetOn && ik.visible);
    ik.nearUpperArm.setTexture(k.upperArm);
    ik.nearForearm.setTexture(k.forearm);
    ik.nearGlove.setTexture(k.glove);
  }

  private forEachRiderPart(ik: RiderIKSprites, fn: (img: Phaser.GameObjects.Image) => void): void {
    fn(ik.farThigh);
    fn(ik.farShin);
    fn(ik.farShoe);
    fn(ik.farUpperArm);
    fn(ik.farForearm);
    fn(ik.farGlove);
    fn(ik.nearThigh);
    fn(ik.nearShin);
    fn(ik.nearShoe);
    fn(ik.pelvis);
    fn(ik.torso);
    fn(ik.head);
    fn(ik.helmet);
    fn(ik.nearUpperArm);
    fn(ik.nearForearm);
    fn(ik.nearGlove);
  }

  private placeLimbSegment(
    img: Phaser.GameObjects.Image,
    seg: BoneSegment,
    boneScale: number,
    pad = RIDER_PART_PAD_PX
  ): void {
    const w = Math.max(1, img.width);
    img
      .setOrigin(pad / w, 0.5)
      .setPosition(seg.start.x, seg.start.y)
      .setScale(boneScale, boneScale)
      .setAngle(seg.angleDeg);
  }

  private applyRiderIKPoseToRig(
    rig: BikeVisualRig,
    ik: RiderIKResult,
    tintColor: number
  ): void {
    const r = rig.riderIk;
    const k = ik.boneScale;
    const effectiveStyle: RiderStyleId = r.isAtlasSkin
      ? resolveSkinForRender(rig.riderStyle)
      : getLegacyFallbackStyle(rig.riderStyle);
    const pKeys = getRiderPartKeys(effectiveStyle);
    const shoeOrig = getRiderShoeOriginRatio(effectiveStyle);
    const gloveOrig = getRiderGloveOriginRatio(effectiveStyle);
    const isGarageMode = this.mode === 'garage';

    // Swap hand_grip vs hand_fist dynamically; atlas skins always use trimmed flat-sole sneaker (no stray peg bracket)
    const wantNearGlove = ik.nearHandLockedToGrip ? pKeys.glove : pKeys.handFist;
    const wantFarGlove = ik.farHandLockedToGrip ? pKeys.farGlove : pKeys.farHandFist;
    const wantNearFoot = r.isAtlasSkin ? pKeys.shoe : (ik.nearFootLockedToPeg ? pKeys.footPeg : pKeys.shoe);
    const wantFarFoot = r.isAtlasSkin ? pKeys.farShoe : (ik.farFootLockedToPeg ? pKeys.farFootPeg : pKeys.farShoe);
    const wantHead = r.isAtlasSkin
      ? (rig.helmetOn ? pKeys.headNeck : (isGarageMode ? pKeys.headHoodie : pKeys.head))
      : pKeys.head;

    if (r.nearGlove.texture.key !== wantNearGlove) r.nearGlove.setTexture(wantNearGlove);
    if (r.farGlove.texture.key !== wantFarGlove) r.farGlove.setTexture(wantFarGlove);
    if (r.nearShoe.texture.key !== wantNearFoot) r.nearShoe.setTexture(wantNearFoot);
    if (r.farShoe.texture.key !== wantFarFoot) r.farShoe.setTexture(wantFarFoot);
    if (r.head.texture.key !== wantHead) r.head.setTexture(wantHead);

    this.placeLimbSegment(r.farUpperArm, ik.farUpperArm, k);
    this.placeLimbSegment(r.farForearm, ik.farForearm, k);
    r.farGlove
      .setOrigin(
        ik.farHandLockedToGrip ? gloveOrig.x : 0.30,
        ik.farHandLockedToGrip ? gloveOrig.y : 0.50
      )
      .setPosition(ik.farGlovePos.x, ik.farGlovePos.y)
      .setScale(r.isAtlasSkin ? k : k * 0.90, r.isAtlasSkin ? k : k * 0.90)
      .setAngle(r.isAtlasSkin && ik.farHandLockedToGrip ? 0 : ik.farGloveAngleDeg);

    this.placeLimbSegment(r.farThigh, ik.farThigh, k);
    this.placeLimbSegment(r.farShin, ik.farShin, k);
    r.farShoe
      .setOrigin(shoeOrig.x, shoeOrig.y)
      .setPosition(ik.farShoePos.x, ik.farShoePos.y)
      .setScale(r.isAtlasSkin ? k : k * 0.94, r.isAtlasSkin ? k : k * 0.94)
      .setAngle(ik.farShoeAngleDeg);

    this.placeLimbSegment(r.nearThigh, ik.nearThigh, k);
    this.placeLimbSegment(r.nearShin, ik.nearShin, k);
    r.nearShoe
      .setOrigin(shoeOrig.x, shoeOrig.y)
      .setPosition(ik.nearShoePos.x, ik.nearShoePos.y)
      .setScale(k, k)
      .setAngle(ik.nearShoeAngleDeg);

    // Torso (hoodie) rooted at hip joint, single uniform scale k
    r.torso
      .setOrigin(RIDER_PART_PAD_PX / Math.max(1, r.torso.width), 0.5)
      .setPosition(ik.hip.x, ik.hip.y)
      .setScale(r.isAtlasSkin ? k : ik.torsoScale, r.isAtlasSkin ? k : ik.torsoScale)
      .setAngle(ik.torsoAngleDeg);

    // Front-view pelvis shorts (118x106) protrude awkwardly behind the side-view saddle
    // and duplicate the leg waistband; torso hem + thigh top overlap cleanly at ik.hip.
    r.pelvis.setVisible(false);

    r.head
      .setOrigin(r.isAtlasSkin ? 0.50 : 0.46, r.isAtlasSkin ? 0.87 : 0.86)
      .setPosition(ik.headPos.x, ik.headPos.y)
      .setScale(r.isAtlasSkin ? k : k * 1.14, r.isAtlasSkin ? k : k * 1.14)
      .setAngle(ik.headAngleDeg);

    // When Helmet ON, draw the matching racing helmet over neck-only head so ZERO hair pokes out
    if (r.isAtlasSkin && rig.helmetOn && r.visible) {
      const helmetKey = this.textures.exists(pKeys.helmetKey) ? pKeys.helmetKey : 'helmet_black_red';
      if (r.helmet.texture.key !== helmetKey) r.helmet.setTexture(helmetKey);
      const liftUp = 7 * k;
      const headRad = (ik.headAngleDeg * Math.PI) / 180;
      r.helmet
        .setVisible(true)
        .setFlipX(true)
        .setOrigin(0.50, 0.80)
        .setPosition(
          ik.headPos.x + Math.sin(headRad) * liftUp,
          ik.headPos.y - Math.cos(headRad) * liftUp
        )
        .setScale(k, k)
        .setAngle(ik.headAngleDeg);
    } else {
      r.helmet.setVisible(false);
    }

    this.placeLimbSegment(r.nearUpperArm, ik.nearUpperArm, k);
    this.placeLimbSegment(r.nearForearm, ik.nearForearm, k);
    r.nearGlove
      .setOrigin(
        ik.nearHandLockedToGrip ? gloveOrig.x : 0.30,
        ik.nearHandLockedToGrip ? gloveOrig.y : 0.50
      )
      .setPosition(ik.nearGlovePos.x, ik.nearGlovePos.y)
      .setScale(r.isAtlasSkin ? k : k * 0.96, r.isAtlasSkin ? k : k * 0.96)
      .setAngle(r.isAtlasSkin && ik.nearHandLockedToGrip ? 0 : ik.nearGloveAngleDeg);

    if (rig === this.playerRig) {
      this.lastPlayerIk = ik;
    }

    this.forEachRiderPart(r, (img) => img.setTint(tintColor));
  }

  private getProAvailablePoses(skinId: RiderSkinId): ProRiderPoseName[] {
    const cached = this.proAvailablePosesCache.get(skinId);
    if (cached) return cached;
    const manifest = getProRiderManifest(skinId);
    if (!manifest) return [];
    const list = Object.keys(manifest.frames) as ProRiderPoseName[];
    this.proAvailablePosesCache.set(skinId, list);
    return list;
  }

  private applyProRiderToRig(
    rig: BikeVisualRig,
    dtSec: number,
    speedKmh: number,
    wheelieAngleDeg: number,
    isBraking: boolean,
    steerDeg: number,
    sprungOffsetPx: number,
    tintColor: number,
    trickState: WheelieTrickState | null
  ): boolean {
    const skinId = resolveSkinForRender(rig.riderStyle);
    const manifest = getProRiderManifest(skinId);
    if (!manifest) return false;

    const availablePoses = this.getProAvailablePoses(skinId);
    if (availablePoses.length === 0) return false;

    const targetPose = selectProRiderPose({
      availablePoses,
      bikeId: rig.bikeId,
      speedKmh,
      wheelieAngleDeg,
      activeTrick: trickState?.activeTrick ?? null,
      currentPose: rig.proSpring.activePose,
    });

    const motion = stepProRiderSpring(rig.proSpring, {
      dtSec,
      targetPose,
      speedKmh,
      isBraking,
      steerDeg,
      wheelieAngleDeg,
      suspensionOffsetPx: sprungOffsetPx,
      paused: this.orientationPaused || this.mode === 'paused',
      lowQuality: this.lowQuality,
    });

    const activeFrame = manifest.frames[motion.activePose] ?? manifest.frames.seated;
    if (!activeFrame) return false;

    const s = this.getChassisScale(rig.bikeId);
    const hKey = this.textures.exists(RIDER_SKIN_CONFIG[skinId].helmetKey)
      ? RIDER_SKIN_CONFIG[skinId].helmetKey
      : 'helmet_black_red';
    const hTex = this.textures.get(hKey);
    const hSrc = hTex?.getSourceImage() as { width?: number; height?: number } | undefined;
    const hW = hSrc?.width && hSrc.width > 0 ? hSrc.width : 128;
    const hH = hSrc?.height && hSrc.height > 0 ? hSrc.height : 128;
    const hAspect = hW / Math.max(1, hH);

    const tf = computeProRiderTransform(
      rig.bikeId,
      activeFrame,
      s,
      sprungOffsetPx,
      motion.leanDeg,
      motion.bobOffsetPx,
      hAspect
    );

    const activeTexKey = getProRiderPoseKey(skinId, motion.activePose, rig.helmetOn);
    if (rig.proSprite.texture.key !== activeTexKey && this.textures.exists(activeTexKey)) {
      rig.proSprite.setTexture(activeTexKey);
    }

    // Strictly uniform scale (scaleX === scaleY); subtle rotational hair breeze when Helmet OFF
    const flutterRot =
      !rig.helmetOn && !this.lowQuality && speedKmh > PRO_RIDER_CONFIG.hairFlutter.startSpeedKmh
        ? motion.hairFlutterSkewRad * 0.28
        : 0;

    rig.proSprite
      .setOrigin(activeFrame.hips.x, activeFrame.hips.y)
      .setPosition(tf.x, tf.y)
      .setScale(tf.uniformScale, tf.uniformScale)
      .setRotation(tf.rotationRad + flutterRot)
      .setTint(tintColor)
      .setAlpha(motion.blend)
      .setVisible(rig.proVisible);

    // Smooth 0.3s pose crossfade using cached previous pose sprite (zero allocations)
    const prevFrame = motion.prevPose !== motion.activePose ? manifest.frames[motion.prevPose] : undefined;
    if (rig.proVisible && prevFrame && motion.blend < 0.995) {
      const prevTexKey = getProRiderPoseKey(skinId, motion.prevPose, rig.helmetOn);
      if (rig.proSpriteFade.texture.key !== prevTexKey && this.textures.exists(prevTexKey)) {
        rig.proSpriteFade.setTexture(prevTexKey);
      }
      const ptf = computeProRiderTransform(
        rig.bikeId,
        prevFrame,
        s,
        sprungOffsetPx,
        motion.leanDeg,
        motion.bobOffsetPx,
        hAspect
      );
      rig.proSpriteFade
        .setOrigin(prevFrame.hips.x, prevFrame.hips.y)
        .setPosition(ptf.x, ptf.y)
        .setScale(ptf.uniformScale, ptf.uniformScale)
        .setRotation(ptf.rotationRad)
        .setTint(tintColor)
        .setAlpha(1 - motion.blend)
        .setVisible(true);
    } else {
      rig.proSpriteFade.setVisible(false);
    }

    // Separate helmet + visor sheen locked strictly to head anchor & rotation
    if (rig.proVisible && rig.helmetOn) {
      if (rig.proHelmet.texture.key !== hKey) {
        rig.proHelmet.setTexture(hKey);
      }
      const helmetScale = tf.helmetWidthPx / hW;
      const helmetDisplayH = hH * helmetScale;
      rig.proHelmet
        .setFlipX(true)
        .setOrigin(0.5, 0.56)
        .setPosition(tf.helmetX, tf.helmetY)
        .setScale(helmetScale, helmetScale)
        .setRotation(tf.helmetRotationRad)
        .setTint(tintColor)
        .setAlpha(1)
        .setVisible(true);

      const visorKey = getProRiderVisorSheenKey();
      const showSheen =
        !(this.lowQuality && PRO_RIDER_CONFIG.lowQuality.disableVisorSheen) &&
        this.textures.exists(visorKey);
      if (showSheen) {
        if (rig.proHelmetVisor.texture.key !== visorKey) {
          rig.proHelmetVisor.setTexture(visorKey);
        }
        const cos = Math.cos(tf.helmetRotationRad);
        const sin = Math.sin(tf.helmetRotationRad);
        const dx = tf.helmetWidthPx * 0.16;
        const dy = -helmetDisplayH * 0.04;
        const visorScale = (tf.helmetWidthPx * 0.56) / 96;
        rig.proHelmetVisor
          .setOrigin(0.5, 0.5)
          .setPosition(tf.helmetX + dx * cos - dy * sin, tf.helmetY + dx * sin + dy * cos)
          .setScale(visorScale, visorScale)
          .setRotation(tf.helmetRotationRad)
          .setAlpha(0.9)
          .setVisible(true);
      } else {
        rig.proHelmetVisor.setVisible(false);
      }
    } else {
      rig.proHelmet.setVisible(false);
      rig.proHelmetVisor.setVisible(false);
    }

    if (rig === this.playerRig) {
      this.lastPlayerHandErrorPx = 0;
    }

    // Minimal anchor debug overlay for rigid anime riders when toggled via debug menu / F9
    if (this.showAnchors && rig.proVisible) {
      const b = PRO_RIDER_BIKE_ANCHORS[rig.bikeId];
      const gd = rig.anchorDebugGfx;
      gd.clear();
      const dot = (x: number, y: number, color: number, radius = 6) => {
        gd.fillStyle(color, 1);
        gd.lineStyle(2, 0x000000, 1);
        gd.fillCircle(x, y, radius);
        gd.strokeCircle(x, y, radius);
      };
      dot((b.seat.x - b.rearWheelContact.x) * s, (b.seat.y - b.rearWheelContact.y) * s + sprungOffsetPx, 0x06b6d4, 6);
      dot((b.grip.x - b.rearWheelContact.x) * s, (b.grip.y - b.rearWheelContact.y) * s + sprungOffsetPx, 0x22c55e, 6);
      dot((b.footrest.x - b.rearWheelContact.x) * s, (b.footrest.y - b.rearWheelContact.y) * s + sprungOffsetPx, 0xf97316, 6);
      dot(0, 0, 0xe879f9, 7);
      dot(tf.helmetX, tf.helmetY, 0xfde047, 5);
    } else {
      rig.anchorDebugGfx.clear();
    }

    return true;
  }

  private updateRigAppearance(
    rig: BikeVisualRig,
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    rig.bikeId = bikeId;
    rig.riderStyle = riderStyle;
    if (rig === this.playerRig) {
      rig.helmetOn = this.helmetEnabled;
    }

    const spec = BIKE_RIG_SPECS[bikeId];
    const pivot = BIKE_ANCHORS[bikeId].rearWheelContact;
    const riderSpec = RIDER_RIG_SPECS[getLegacyFallbackStyle(riderStyle)];
    const s = this.getChassisScale(bikeId);
    const wheelKey = `wheel_2d_${bikeId}`;
    const blurKey = `wheel_2d_blur_${bikeId}`;
    const calKey = `caliper_2d_${bikeId}`;

    rig.rearWheel.setTexture(wheelKey);
    rig.frontWheel.setTexture(wheelKey);
    rig.rearWheelBlur.setTexture(blurKey);
    rig.frontWheelBlur.setTexture(blurKey);
    rig.rearCaliper.setTexture(calKey);
    rig.frontCaliper.setTexture(calKey);
    rig.chassis.setTexture(spec.chassisKey).setOrigin(0, 0).setScale(s);
    this.applyRiderPartTextures(rig.riderIk, riderStyle, rig.helmetOn);
    rig.crashRider
      .setTexture(riderSpec.mountedKey)
      .setOrigin(0.5, 0.5)
      .setScale(s * spec.riderScaleMult * 0.92);

    // Every child inside rig.container uses pivot = rearWheelContact as (0, 0)
    const rwx = (spec.rearX - pivot.x) * s;
    const rwy = (spec.rearY - pivot.y) * s;
    const fwx = (spec.frontX - pivot.x) * s;
    const fwy = (spec.frontY - pivot.y) * s;

    const rearScale = (spec.rearRadius / WHEEL_OUTER_RADIUS_PX) * s;
    const frontScale = (spec.frontRadius / WHEEL_OUTER_RADIUS_PX) * s;
    rig.rearWheel.setPosition(rwx, rwy).setScale(rearScale);
    rig.frontWheel.setPosition(fwx, fwy).setScale(frontScale);
    rig.rearWheelBlur.setPosition(rwx, rwy).setScale(rearScale);
    rig.frontWheelBlur.setPosition(fwx, fwy).setScale(frontScale);

    // Scale non-rotating brake caliper / drum stay accurately to hug each rotor edge
    const rearRotorR = spec.rearRadius * 0.44;
    const frontRotorR = spec.frontRadius * 0.44;
    rig.rearCaliper.setPosition(rwx, rwy).setScale((rearRotorR / CALIPER_ROTOR_RADIUS_PX) * s).setRotation(0);
    rig.frontCaliper.setPosition(fwx, fwy).setScale((frontRotorR / CALIPER_ROTOR_RADIUS_PX) * s).setRotation(0);

    rig.chassis.setPosition(-pivot.x * s, -pivot.y * s);
    rig.taillightGlow.setPosition((spec.tailX - pivot.x) * s, (spec.tailY - pivot.y) * s);

    // Lazy-load FX character atlas on demand (original IK atlas OR rigid-pose anime atlas)
    const targetSkin = resolveSkinForRender(riderStyle);
    if (isProRiderSkin(targetSkin)) {
      rig.proSpring = createProRiderSpringState('seated');
      if (isProRiderReady(targetSkin)) {
        this.setRigRiderVisible(rig, rig.proVisible || rig.riderIk.visible);
        this.applyProRiderToRig(rig, 0, 0, 0, false, 0, 0, 0xffffff, null);
      } else {
        void ensureProRiderLoaded(this, targetSkin).then((loaded) => {
          if (!loaded || !rig.container.active || resolveSkinForRender(rig.riderStyle) !== targetSkin) {
            return;
          }
          if (rig === this.playerRig) {
            rig.helmetOn = this.helmetEnabled;
          }
          const wantVis = this.mode !== 'showcase';
          this.setRigRiderVisible(rig, wantVis);
          this.applyProRiderToRig(rig, 0, 0, 0, false, 0, 0, 0xffffff, null);
        });
      }
    } else {
      if (isRiderSkinId(targetSkin) && !isRiderAtlasReady(targetSkin)) {
        void ensureRiderSkinLoaded(this, targetSkin).then((loaded) => {
          if (!loaded || !rig.container.active || resolveSkinForRender(rig.riderStyle) !== targetSkin) {
            return;
          }
          this.applyRiderPartTextures(rig.riderIk, rig.riderStyle, rig.helmetOn);
          const refreshedIk = computeRiderIKPose({
            bikeId: rig.bikeId,
            riderStyle: rig.riderStyle,
            wheelieAngleDeg: 0,
            leanPitchDeg: 0,
            springLeanDeg: 0,
            speedKmh: 0,
            steerDeg: 0,
            sprungOffsetPx: 0,
            chassisScale: this.getChassisScale(rig.bikeId),
          });
          this.applyRiderIKPoseToRig(rig, refreshedIk, 0xffffff);
          this.drawAnchorDebug(rig, refreshedIk);
        });
      }

      const initIk = computeRiderIKPose({
        bikeId,
        riderStyle,
        wheelieAngleDeg: 0,
        leanPitchDeg: 0,
        springLeanDeg: 0,
        speedKmh: 0,
        steerDeg: 0,
        sprungOffsetPx: 0,
        chassisScale: s,
      });
      this.applyRiderIKPoseToRig(rig, initIk, 0xffffff);
    }

    if (customization) {
      this.applyCustomizationToRig(rig, bikeId, customization);
    }
  }

  private setRigRiderVisible(rig: BikeVisualRig, visible: boolean): void {
    const resolvedSkin = resolveSkinForRender(rig.riderStyle);
    const usePro = isProRiderSkin(resolvedSkin) && isProRiderReady(resolvedSkin);

    if (usePro) {
      rig.proVisible = visible;
      rig.riderIk.visible = false;
      this.forEachRiderPart(rig.riderIk, (img) => img.setVisible(false));
      if (!visible) {
        rig.proSprite.setVisible(false);
        rig.proSpriteFade.setVisible(false);
        rig.proHelmet.setVisible(false);
        rig.proHelmetVisor.setVisible(false);
        rig.anchorDebugGfx.clear();
      } else {
        rig.proSprite.setVisible(true);
        if (!rig.helmetOn) {
          rig.proHelmet.setVisible(false);
          rig.proHelmetVisor.setVisible(false);
        }
      }
      return;
    }

    rig.proVisible = false;
    rig.proSprite.setVisible(false);
    rig.proSpriteFade.setVisible(false);
    rig.proHelmet.setVisible(false);
    rig.proHelmetVisor.setVisible(false);

    rig.riderIk.visible = visible;
    this.forEachRiderPart(rig.riderIk, (img) => {
      if (img === rig.riderIk.pelvis) {
        img.setVisible(false);
      } else if (img === rig.riderIk.helmet) {
        img.setVisible(visible && rig.riderIk.isAtlasSkin && rig.helmetOn);
      } else {
        img.setVisible(visible);
      }
    });
    if (!visible) {
      rig.anchorDebugGfx.clear();
    }
  }

  private drawAnchorDebug(rig: BikeVisualRig, ik: RiderIKResult): void {
    const gd = rig.anchorDebugGfx;
    gd.clear();
    if (!this.showAnchors || !rig.riderIk.visible) return;

    const line = (x1: number, y1: number, x2: number, y2: number, color: number, width = 2.5) => {
      gd.lineStyle(width, color, 0.95);
      gd.beginPath();
      gd.moveTo(x1, y1);
      gd.lineTo(x2, y2);
      gd.strokePath();
    };
    const dot = (x: number, y: number, color: number, radius = 6) => {
      gd.fillStyle(color, 1);
      gd.lineStyle(2, 0x000000, 1);
      gd.fillCircle(x, y, radius);
      gd.strokeCircle(x, y, radius);
    };

    // Skeleton bone lines (far limbs dimmed, near limbs crisp)
    line(ik.farUpperArm.start.x, ik.farUpperArm.start.y, ik.farUpperArm.end.x, ik.farUpperArm.end.y, 0x94a3b8, 2);
    line(ik.farForearm.start.x, ik.farForearm.start.y, ik.farForearm.end.x, ik.farForearm.end.y, 0x94a3b8, 2);
    line(ik.farThigh.start.x, ik.farThigh.start.y, ik.farThigh.end.x, ik.farThigh.end.y, 0x94a3b8, 2);
    line(ik.farShin.start.x, ik.farShin.start.y, ik.farShin.end.x, ik.farShin.end.y, 0x94a3b8, 2);

    line(ik.hip.x, ik.hip.y, ik.shoulder.x, ik.shoulder.y, 0xfacc15, 3);
    line(ik.shoulder.x, ik.shoulder.y, ik.headPos.x, ik.headPos.y, 0xfde047, 2.5);
    line(ik.nearUpperArm.start.x, ik.nearUpperArm.start.y, ik.nearUpperArm.end.x, ik.nearUpperArm.end.y, 0x38bdf8, 3);
    line(ik.nearForearm.start.x, ik.nearForearm.start.y, ik.nearForearm.end.x, ik.nearForearm.end.y, 0x22c55e, 3);
    line(ik.nearThigh.start.x, ik.nearThigh.start.y, ik.nearThigh.end.x, ik.nearThigh.end.y, 0xfb923c, 3);
    line(ik.nearShin.start.x, ik.nearShin.start.y, ik.nearShin.end.x, ik.nearShin.end.y, 0xf97316, 3);

    // Bike anchors (in the single pivot transform stack)
    dot(ik.seat.x, ik.seat.y, 0x06b6d4, 6); // bike.SEAT = cyan
    dot(ik.grip.x, ik.grip.y, 0x22c55e, 6); // bike.GRIP = green
    dot(ik.footpeg.x, ik.footpeg.y, 0xf97316, 6); // bike.FOOTPEG = orange
    dot(ik.pivot.x, ik.pivot.y, 0xe879f9, 7); // REAR WHEEL CONTACT pivot = magenta

    // Rider joints & IK end effectors
    dot(ik.hip.x, ik.hip.y, 0xfacc15, 4.5);
    dot(ik.shoulder.x, ik.shoulder.y, 0x38bdf8, 4.5);
    dot(ik.headPos.x, ik.headPos.y, 0xfde047, 4);
    dot(ik.nearUpperArm.end.x, ik.nearUpperArm.end.y, 0x7dd3fc, 4);
    dot(ik.nearThigh.end.x, ik.nearThigh.end.y, 0xfdba74, 4);
    dot(ik.nearForearm.end.x, ik.nearForearm.end.y, 0x86efac, 4);
    dot(ik.nearShin.end.x, ik.nearShin.end.y, 0xfb923c, 4);
    dot(ik.nearGlovePos.x, ik.nearGlovePos.y, 0xffffff, 4.5);
    dot(ik.nearShoePos.x, ik.nearShoePos.y, 0xfef08a, 4.5);

    if (ik.nearHandLockedToGrip && ik.nearHandGripErrorPx > 6) {
      line(ik.nearGlovePos.x, ik.nearGlovePos.y, ik.grip.x, ik.grip.y, 0xef4444, 5);
    }
  }

  private positionBikeRig(
    rig: BikeVisualRig,
    screenX: number,
    lanePos: number,
    wheelSpinRad: number,
    wheelieAngle: number,
    leanPitch: number,
    suspensionOffset: number,
    depthOffset = 0,
    speedKmh = 90,
    headlightIntensity = 0.16,
    isBraking = false,
    steerDeg = 0,
    rigScale = 1.0,
    rearWheelSpinRad = wheelSpinRad,
    extras?: {
      dtSec?: number;
      helmetOn?: boolean;
      riderLeanDeg?: number;
      laneRollDeg?: number;
      tintColor?: number;
      alpha?: number;
      airHeightPx?: number;
      isBurnout?: boolean;
      trickState?: WheelieTrickState | null;
      crashRiderPose?: {
        x: number;
        y: number;
        angleDeg: number;
        lanePos: number;
        alpha: number;
      } | null;
    }
  ): void {
    const spec = BIKE_RIG_SPECS[rig.bikeId];
    const pivot = BIKE_ANCHORS[rig.bikeId].rearWheelContact;
    const s = this.getChassisScale(rig.bikeId);
    const depthScale = computeLaneDepthScale(lanePos);
    const effectiveScale = rigScale * depthScale;
    const laneY = LANE_Y[0] + lanePos * LANE_SPACING;
    const groundY = laneY + 18;
    const laneRollDeg = extras?.laneRollDeg ?? 0;
    const totalAngleDeg = -wheelieAngle - leanPitch;
    const isWheelie = wheelieAngle >= 14;
    const airHeightPx = extras?.airHeightPx ?? 0;
    const alpha = extras?.alpha ?? 1;
    const tintColor = extras?.tintColor ?? 0xffffff;
    const landingBouncePx = extras?.trickState?.landingBouncePx ?? 0;
    const sprungOffsetPx = suspensionOffset * 0.46 + landingBouncePx;

    // ONE transform stack: container origin (0, 0) IS the rear wheel contact point on the asphalt!
    // Subtle squash on Y simulates 2D side-view roll/bank into lane changes
    const rollSquashY = 1 - Math.min(0.055, Math.abs(laneRollDeg) * 0.006);
    rig.container.setScale(effectiveScale, effectiveScale * rollSquashY);
    rig.container.setPosition(screenX, groundY - airHeightPx);
    rig.container.setAngle(totalAngleDeg + laneRollDeg * 0.16);
    rig.container.setDepth(20 + lanePos * 8 + depthOffset);
    rig.container.setAlpha(alpha);

    // Time-of-day color grading tint on bike, wheels & non-rotating brake calipers
    rig.chassis.setTint(tintColor);
    rig.rearWheel.setTint(tintColor);
    rig.frontWheel.setTint(tintColor);
    rig.rearWheelBlur.setTint(tintColor);
    rig.frontWheelBlur.setTint(tintColor);
    rig.rearCaliper.setTint(tintColor);
    rig.frontCaliper.setTint(tintColor);

    rig.rearWheel.rotation = rearWheelSpinRad;
    rig.frontWheel.rotation = wheelSpinRad;
    rig.rearWheelBlur.rotation = rearWheelSpinRad * 0.42;
    rig.frontWheelBlur.rotation = wheelSpinRad * 0.42;
    // Calipers NEVER spin with the wheel!
    rig.rearCaliper.rotation = 0;
    rig.frontCaliper.rotation = 0;

    // Crossfade crisp spokes -> matching circular blur disc between 95 and 130 km/h
    const speedBlur = Math.max(0, Math.min(1, (speedKmh - 95) / 35));
    const rearBlurAlpha = extras?.isBurnout ? 0.85 : speedBlur;
    rig.rearWheelBlur.setAlpha(rearBlurAlpha);
    rig.frontWheelBlur.setAlpha(speedBlur);
    rig.rearWheel.setAlpha(1 - rearBlurAlpha * 0.72);
    rig.frontWheel.setAlpha(1 - speedBlur * 0.72);

    // Suspension compresses sprung chassis, taillight, AND rider anchors identically (wheels stay planted)
    rig.chassis.y = -pivot.y * s + sprungOffsetPx;
    rig.taillightGlow.y = (spec.tailY - pivot.y) * s + sprungOffsetPx;

    // Brake light flares bright red on braking & glows softly at night
    const tailAlpha = isBraking ? 0.95 : Math.max(0, (headlightIntensity - 0.32) * 0.68);
    rig.taillightGlow.setAlpha(tailAlpha);

    // Dual wheel contact shadows + soft stretched body shadow
    const wheelbasePx = (spec.frontX - spec.rearX) * s * effectiveScale;
    const centerDx = wheelbasePx * 0.5;
    const speedStretch = 1 + Math.min(0.45, speedKmh / 420);
    const airFade = Math.max(0.22, 1 - airHeightPx / 120);
    const frontLiftPx = Math.max(0, Math.sin(Phaser.Math.DegToRad(Math.max(0, wheelieAngle))) * wheelbasePx);
    const frontLiftFade = Math.max(0.18, 1 - frontLiftPx / 185);

    rig.rearWheelShadow
      .setPosition(screenX, groundY + 1)
      .setScale(effectiveScale * 0.86 * speedStretch * airFade, effectiveScale * 0.62 * airFade)
      .setAlpha(0.76 * airFade * alpha)
      .setDepth(14.1 + lanePos * 8 + depthOffset);

    rig.frontWheelShadow
      .setPosition(screenX + wheelbasePx * Math.cos(Phaser.Math.DegToRad(totalAngleDeg)), groundY + 1)
      .setScale(
        effectiveScale * 0.82 * speedStretch * airFade * frontLiftFade,
        effectiveScale * 0.58 * airFade * frontLiftFade
      )
      .setAlpha(0.74 * airFade * frontLiftFade * alpha)
      .setDepth(14.1 + lanePos * 8 + depthOffset);

    rig.shadow
      .setPosition(screenX + centerDx - wheelieAngle * 0.9, groundY + 2 + steerDeg * 0.08)
      .setScale(Math.max(0.62, effectiveScale * speedStretch * (1 - wheelieAngle * 0.0055) * airFade), effectiveScale * airFade)
      .setAlpha(0.36 * airFade * alpha)
      .setDepth(13.8 + lanePos * 8 + depthOffset);

    // Night road reflection of taillight stretching behind the rear wheel
    rig.taillightReflection
      .setPosition(screenX - 4, groundY - 2)
      .setScale(effectiveScale * (isBraking ? 1.25 : 0.95), effectiveScale * 0.9)
      .setAlpha((isBraking ? 0.42 : 0) + Math.max(0, headlightIntensity - 0.25) * 0.55)
      .setDepth(14.3 + lanePos * 8 + depthOffset);

    // Headlight beam + asphalt pool derived directly from the SAME pivot transform
    const hlRelX = (spec.headlightX - pivot.x) * s * effectiveScale;
    const hlRelY = ((spec.headlightY - pivot.y) * s + sprungOffsetPx) * effectiveScale * rollSquashY;
    const rad = Phaser.Math.DegToRad(totalAngleDeg + laneRollDeg * 0.16);
    const hlX = screenX + Math.cos(rad) * hlRelX - Math.sin(rad) * hlRelY;
    const hlY = (groundY - airHeightPx) + Math.sin(rad) * hlRelX + Math.cos(rad) * hlRelY;
    rig.headlightBeam.setPosition(hlX, hlY);
    rig.headlightBeam.setAngle(totalAngleDeg + 7);
    rig.headlightBeam.setAlpha(((isWheelie ? 0.14 : 0.08) + headlightIntensity * 0.44) * alpha);
    rig.headlightBeam.setDepth(16 + lanePos * 8 + depthOffset);

    rig.headlightPool.setPosition(screenX + centerDx * 2.05, groundY - 8);
    rig.headlightPool.setScale(effectiveScale * (isWheelie ? 0.65 : 1.08));
    rig.headlightPool.setAlpha(
      (isWheelie ? headlightIntensity * 0.25 : Math.max(0, headlightIntensity - 0.16) * 0.92) * alpha
    );
    rig.headlightPool.setDepth(14.5 + lanePos * 8 + depthOffset);

    // Separated rider sprite during crash (after optional 0.2s wheelie_flip hold window)
    const crashRiderPose = extras?.crashRiderPose ?? null;
    if (crashRiderPose) {
      this.setRigRiderVisible(rig, false);
      rig.crashRider
        .setVisible(true)
        .setPosition(crashRiderPose.x, crashRiderPose.y)
        .setAngle(crashRiderPose.angleDeg)
        .setScale(s * spec.riderScaleMult * 0.92 * computeLaneDepthScale(crashRiderPose.lanePos))
        .setTint(tintColor)
        .setAlpha(crashRiderPose.alpha)
        .setDepth(22 + crashRiderPose.lanePos * 8 + depthOffset);
    } else {
      rig.crashRider.setVisible(false);
      if (typeof extras?.helmetOn === 'boolean') {
        rig.helmetOn = extras.helmetOn;
      }
      const resolvedSkin = resolveSkinForRender(rig.riderStyle);
      const usePro = isProRiderSkin(resolvedSkin) && isProRiderReady(resolvedSkin);
      if (usePro) {
        this.setRigRiderVisible(rig, true);
        this.applyProRiderToRig(
          rig,
          extras?.dtSec ?? 0,
          speedKmh,
          wheelieAngle,
          isBraking,
          steerDeg,
          sprungOffsetPx,
          tintColor,
          extras?.trickState ?? null
        );
      } else {
        // Jointed 14-segment 2-bone analytical IK rider in ONE transform stack:
        // hands wrap grips, feet stay planted on pegs, smooth 7 pro wheelie tricks!
        const ik = computeRiderIKPose({
          bikeId: rig.bikeId,
          riderStyle: rig.riderStyle,
          wheelieAngleDeg: wheelieAngle,
          leanPitchDeg: leanPitch,
          springLeanDeg: extras?.riderLeanDeg ?? 0,
          speedKmh,
          steerDeg,
          sprungOffsetPx,
          chassisScale: s,
          animTimeSec: this.time.now * 0.001,
          trickState: extras?.trickState ?? null,
        });
        this.applyRiderIKPoseToRig(rig, ik, tintColor);
        if (rig === this.playerRig) {
          this.lastPlayerHandErrorPx = ik.nearHandLockedToGrip ? ik.nearHandGripErrorPx : 0;
        }
        this.drawAnchorDebug(rig, ik);
      }
    }
  }

  private bindKeyboardListeners(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.code === 'F9' || e.code === 'KeyJ') && !e.repeat) {
        this.setShowAnchors(!this.showAnchors);
      }
      this.keyInput[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keyInput[e.code] = false;
    };
    const clearKeys = () => {
      this.keyInput = {};
      this.clearTouchInputs();
    };

    const onVisibility = () => {
      if (document.hidden) clearKeys();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', onVisibility);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  private clearTouchInputs(): void {
    this.touchInput = {
      accelerate: false,
      brake: false,
      laneUp: false,
      laneDown: false,
      wheelieHeld: false,
      throttle: 0,
      brakePressure: 0,
      steerAxis: 0,
    };
  }

  public setTouchControl(control: keyof InputState, active: boolean): void {
    if (control === 'throttle' || control === 'brakePressure' || control === 'steerAxis') return;
    this.touchInput[control] = active;
  }

  public setAnalogControl(
    patch: Partial<Pick<InputState, 'throttle' | 'brakePressure' | 'steerAxis' | 'wheelieHeld'>>
  ): void {
    Object.assign(this.touchInput, patch);
  }

  public clearAllInputs(): void {
    this.keyInput = {};
    this.clearTouchInputs();
  }

  private destroyBikeRig(rig: BikeVisualRig): void {
    rig.container.destroy();
    rig.shadow.destroy();
    rig.rearWheelShadow.destroy();
    rig.frontWheelShadow.destroy();
    rig.taillightReflection.destroy();
    rig.headlightBeam.destroy();
    rig.headlightPool.destroy();
    rig.crashRider.destroy();
  }

  private setBikeRigVisible(rig: BikeVisualRig, visible: boolean): void {
    rig.container.setVisible(visible);
    rig.shadow.setVisible(visible);
    rig.rearWheelShadow.setVisible(visible);
    rig.frontWheelShadow.setVisible(visible);
    rig.taillightReflection.setVisible(visible);
    rig.headlightBeam.setVisible(visible);
    rig.headlightPool.setVisible(visible);
    if (!visible) rig.crashRider.setVisible(false);
  }

  private clearAiRigs(): void {
    for (const rig of this.aiRigs.values()) {
      this.destroyBikeRig(rig);
    }
    this.aiRigs.clear();

    for (const rig of this.trafficRigs) {
      this.destroyBikeRig(rig);
    }
    this.trafficRigs = [];

    for (const van of this.policeVanRigs) {
      van.container.destroy();
      van.shadow.destroy();
      van.roadBlueGlow.destroy();
      van.headlightBeam.destroy();
      van.headlightPool.destroy();
    }
    this.policeVanRigs = [];

    for (const item of this.remoteRigs.values()) {
      this.destroyBikeRig(item.rig);
      item.label.destroy();
    }
    this.remoteRigs.clear();
    this.mpRemotes = [];
  }

  private setWorldVisible(visible: boolean): void {
    this.skyDay.setVisible(visible);
    this.skySunset.setVisible(visible);
    this.skyTwilight.setVisible(visible);
    this.skyNight.setVisible(visible);
    this.moonStars.setVisible(visible);
    this.sunGlow.setVisible(visible);
    this.cloudTile.setVisible(visible);
    this.coastalTile.setVisible(visible);
    this.algiersTile.setVisible(visible);
    this.algiersLightsTile.setVisible(visible);
    this.bridgeTile.setVisible(visible);
    this.maqamMonument.setVisible(visible);
    this.forestTile.setVisible(visible);
    this.ruralTile.setVisible(visible);
    this.modernTile.setVisible(visible);
    this.skyAmbientOverlay.setVisible(visible);
    for (const line of this.speedLines) line.rect.setVisible(visible);
    this.streetlampTile.setVisible(visible);
    this.barrierTile.setVisible(visible);
    this.highwayTile.setVisible(visible);
    this.foregroundKerbTile.setVisible(visible);
    this.roadAmbientOverlay.setVisible(visible);
    this.vignetteOverlay.setVisible(visible);
    for (const glow of this.streetlampGlows) glow.setVisible(visible);
  }

  public setShowcaseHeadlight(on: boolean): void {
    this.showcaseHeadlightOn = on;
    if (this.mode === 'showcase') {
      this.applyShowcasePose();
    }
  }

  private applyShowcasePose(): void {
    const spec = BIKE_RIG_SPECS[this.bikeId];
    const pivot = BIKE_ANCHORS[this.bikeId].rearWheelContact;
    const baseS = this.getChassisScale(this.bikeId);
    const showcaseScale = 1.04;
    const effective = baseS * showcaseScale;
    const centerDx = ((spec.frontX - spec.rearX) * effective) * 0.5;
    const groundY = 472;
    const bikeScreenX = 505 - centerDx;

    this.playerRig.container.setScale(showcaseScale);
    this.playerRig.container.setPosition(bikeScreenX, groundY);
    this.playerRig.container.setAngle(0);
    this.playerRig.container.setDepth(50);
    this.playerRig.rearWheel.rotation = 0;
    this.playerRig.frontWheel.rotation = 0;
    this.playerRig.chassis.y = -pivot.y * baseS;

    const wheelbasePx = (spec.frontX - spec.rearX) * effective;
    this.playerRig.shadow
      .setPosition(bikeScreenX + centerDx, groundY + 4)
      .setScale(showcaseScale * 1.06, showcaseScale)
      .setAlpha(0.38)
      .setDepth(45)
      .setVisible(true);
    this.playerRig.rearWheelShadow
      .setPosition(bikeScreenX, groundY + 2)
      .setScale(showcaseScale * 0.9, showcaseScale * 0.65)
      .setAlpha(0.75)
      .setDepth(45.2)
      .setVisible(true);
    this.playerRig.frontWheelShadow
      .setPosition(bikeScreenX + wheelbasePx, groundY + 2)
      .setScale(showcaseScale * 0.85, showcaseScale * 0.6)
      .setAlpha(0.72)
      .setDepth(45.2)
      .setVisible(true);
    this.playerRig.taillightReflection.setVisible(false);
    this.playerRig.rearWheelBlur.setAlpha(0);
    this.playerRig.frontWheelBlur.setAlpha(0);
    this.playerRig.rearWheel.setAlpha(1);
    this.playerRig.frontWheel.setAlpha(1);
    this.playerRig.crashRider.setVisible(false);
    this.playerRig.container.setAlpha(1);
    this.playerRig.chassis.clearTint();
    this.playerRig.rearWheel.clearTint();
    this.playerRig.frontWheel.clearTint();

    const hlX = bikeScreenX + (spec.headlightX - pivot.x) * effective;
    const hlY = groundY + (spec.headlightY - pivot.y) * effective;
    this.playerRig.headlightBeam
      .setPosition(hlX, hlY)
      .setAngle(7)
      .setAlpha(this.showcaseHeadlightOn ? 0.34 : 0)
      .setDepth(48)
      .setVisible(this.showcaseHeadlightOn);

    this.playerRig.headlightPool
      .setPosition(bikeScreenX + centerDx * 2.15, groundY - 6)
      .setScale(showcaseScale * 1.1)
      .setAlpha(this.showcaseHeadlightOn ? 0.65 : 0)
      .setDepth(46)
      .setVisible(this.showcaseHeadlightOn);

    this.playerRig.taillightGlow.setAlpha(this.showcaseHeadlightOn ? 0.35 : 0);
    this.setRigRiderVisible(this.playerRig, false);
  }

  public enterShowcase(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    const wasActiveRace = this.mode === 'playing' || this.mode === 'paused';
    this.mode = 'showcase';
    this.isTestRide = false;
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.playerCustomization = customization ?? getDefaultCustomization(bikeId);
    this.cameras.main.setBackgroundColor(0x1b2028);
    this.setWorldVisible(false);
    this.homeGarageBg.setVisible(true);
    this.garageBackdrop.setVisible(false);
    this.garageStudioLabel.setVisible(false);
    this.finishLineGfx.setVisible(false);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.hideTrafficVans();
    resetTrafficVanPool(this.trafficVanPool);

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle, this.playerCustomization);
    this.player = createInitialPlayerRaceState();
    this.applyShowcasePose();

    audioEngine.stopRemoteEngines();
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();
    audioEngine.stopEngine(wasActiveRace);
  }

  public enterGarage(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    const wasActiveRace = this.mode === 'playing' || this.mode === 'paused';
    this.mode = 'garage';
    this.isTestRide = false;
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.playerCustomization = customization ?? getDefaultCustomization(bikeId);
    this.cameras.main.setBackgroundColor(0x090c11);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.finishLineGfx.setVisible(false);
    this.setWorldVisible(false);
    this.homeGarageBg.setVisible(false);
    this.garageBackdrop.setVisible(true);
    this.garageStudioLabel.setVisible(true);

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle, this.playerCustomization);
    const garageScale = 0.80;
    const spec = BIKE_RIG_SPECS[bikeId];
    const pivot = BIKE_ANCHORS[bikeId].rearWheelContact;
    const baseS = this.getChassisScale(bikeId);
    const centerDx = ((spec.frontX - spec.rearX) * baseS * garageScale) * 0.5;
    this.playerRig.container.setScale(garageScale);
    this.playerRig.container.setPosition(578 - centerDx, 456);
    this.playerRig.container.setAngle(0);
    this.playerRig.container.setDepth(50);
    this.playerRig.rearWheel.rotation = 0;
    this.playerRig.frontWheel.rotation = 0;
    this.playerRig.chassis.y = -pivot.y * baseS;

    const wheelbasePx = (spec.frontX - spec.rearX) * baseS * garageScale;
    this.playerRig.shadow
      .setPosition(578, 458)
      .setScale(garageScale, garageScale)
      .setAlpha(0.4)
      .setDepth(45)
      .setVisible(true);
    this.playerRig.rearWheelShadow
      .setPosition(578 - centerDx, 456)
      .setScale(garageScale * 0.85, garageScale * 0.6)
      .setAlpha(0.76)
      .setDepth(45.2)
      .setVisible(true);
    this.playerRig.frontWheelShadow
      .setPosition(578 - centerDx + wheelbasePx, 456)
      .setScale(garageScale * 0.8, garageScale * 0.56)
      .setAlpha(0.74)
      .setDepth(45.2)
      .setVisible(true);
    this.playerRig.taillightReflection.setVisible(false);
    this.playerRig.rearWheelBlur.setAlpha(0);
    this.playerRig.frontWheelBlur.setAlpha(0);
    this.playerRig.rearWheel.setAlpha(1);
    this.playerRig.frontWheel.setAlpha(1);
    this.playerRig.crashRider.setVisible(false);
    this.playerRig.container.setAlpha(1);
    this.playerRig.chassis.clearTint();
    this.playerRig.rearWheel.clearTint();
    this.playerRig.frontWheel.clearTint();
    this.playerRig.headlightBeam.setVisible(false);
    this.playerRig.headlightPool.setVisible(false);
    this.playerRig.taillightGlow.setAlpha(0);
    this.playerRig.helmetOn = this.helmetEnabled;
    this.setRigRiderVisible(this.playerRig, true);
    const garageSkin = resolveSkinForRender(riderStyle);
    if (isProRiderSkin(garageSkin) && isProRiderReady(garageSkin)) {
      this.applyProRiderToRig(this.playerRig, 0, 0, 0, false, 0, 0, 0xffffff, null);
    } else {
      const garageIk = computeRiderIKPose({
        bikeId,
        riderStyle,
        wheelieAngleDeg: 0,
        leanPitchDeg: 0,
        springLeanDeg: 0,
        speedKmh: 0,
        steerDeg: 0,
        sprungOffsetPx: 0,
        chassisScale: baseS,
      });
      this.applyRiderIKPoseToRig(this.playerRig, garageIk, 0xffffff);
      this.drawAnchorDebug(this.playerRig, garageIk);
    }

    this.cameras.main.setZoom(1).setScroll(this.baseScrollX, this.baseScrollY);
    this.hideTrafficVans();
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();
    audioEngine.stopEngine(wasActiveRace);
  }

  public startNewRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    timesArrestedInSession = 0,
    releaseMessage = '',
    customization?: BikeCustomization
  ): void {
    this.raceMode = 'single';
    this.isTestRide = false;
    this.testRideTimerSec = 0;
    this.activeRaceLengthM = getRaceLengthForBike(bikeId);
    this.mpRaceLengthM = this.activeRaceLengthM;
    this.mpFinishNotified = false;
    this.mpMenuOpen = false;
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.playerCustomization = customization ?? getDefaultCustomization(bikeId);
    this.upgrades = { ...upgrades };
    this.cameras.main.setBackgroundColor(0x1349b2);
    this.setWorldVisible(true);
    this.homeGarageBg.setVisible(false);
    this.garageBackdrop.setVisible(false);
    this.garageStudioLabel.setVisible(false);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.clearAllInputs();
    this.playerCrash = createIdleCrashState();
    resetWheelieTrickState(this.playerTrickState);
    this.scrapeSparkAccum = 0;
    this.bumpCooldown = 0;
    this.chaseState = null;
    this.policePhase = 'idle';
    this.policeEventTriggered = false;
    this.sirenLeadTimer = 0;
    this.arrestNotified = false;
    this.sessionArrestCount = timesArrestedInSession;
    this.announcedArrestedIds.clear();
    this.noticeText = '';
    this.noticeTimer = 0;
    this.policeEventPlan = rollPoliceEvent(
      (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
      this.activeRaceLengthM
    );
    resetTrafficVanPool(this.trafficVanPool);
    this.hideTrafficVans();
    this.closestTrafficDistM = 9999;
    this.trafficVanPlan = rollTrafficVanPlan(
      createTrafficVanSeed(),
      this.activeRaceLengthM,
      this.forceTrafficVan
    );
    audioEngine.stopRemoteEngines();
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle, this.playerCustomization);
    this.playerRig.container.setScale(1.0);
    this.setBikeRigVisible(this.playerRig, true);
    this.setRigRiderVisible(this.playerRig, true);

    this.player = createInitialPlayerRaceState();
    this.aiRacers = createAiRacers(bikeId);
    for (const r of this.aiRacers) {
      const rig = this.createBikeRig(r.bikeId, r.riderStyle);
      if (r.customization) {
        this.applyCustomizationToRig(rig, r.bikeId, r.customization);
      }
      this.aiRigs.set(r.id, rig);
    }

    this.physicsAccum = 0;
    this.prevPlayerSnap = null;
    this.prevAiSnaps.clear();
    this.camZoom = 1.0;
    this.playerSurgeX = 0;
    this.runElapsedSec = 0;
    this.hudEmitTimer = 0;
    this.scrollMeters = 0;
    this.monumentWorldX = 960;
    this.calloutText = releaseMessage || 'GO!';
    this.calloutTimer = releaseMessage ? 3.2 : 1.0;
    this.mode = 'playing';

    this.syncViewportCover();
    audioEngine.startEngine(bikeId);
    this.emitHud();
  }

  /**
   * 10-second free test ride on an empty highway (no AI rivals, no police, no traffic vans).
   * Returns straight to Showroom once finished.
   */
  public startTestRide(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    customization?: BikeCustomization
  ): void {
    this.raceMode = 'single';
    this.isTestRide = true;
    this.testRideTimerSec = 10;
    this.activeRaceLengthM = getRaceLengthForBike(bikeId);
    this.mpRaceLengthM = this.activeRaceLengthM;
    this.mpFinishNotified = false;
    this.mpMenuOpen = false;
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.playerCustomization = customization ?? getDefaultCustomization(bikeId);
    this.upgrades = { ...upgrades };
    this.cameras.main.setBackgroundColor(0x1349b2);
    this.setWorldVisible(true);
    this.homeGarageBg.setVisible(false);
    this.garageBackdrop.setVisible(false);
    this.garageStudioLabel.setVisible(false);
    this.finishLineGfx.setVisible(false);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.clearAllInputs();
    this.playerCrash = createIdleCrashState();
    resetWheelieTrickState(this.playerTrickState);
    this.scrapeSparkAccum = 0;
    this.bumpCooldown = 0;
    this.chaseState = null;
    this.policePhase = 'idle';
    this.policeEventTriggered = true;
    this.policeEventPlan = { active: false, triggerDistanceM: 0, seed: 0 };
    this.sirenLeadTimer = 0;
    this.arrestNotified = false;
    this.announcedArrestedIds.clear();
    this.noticeText = 'TEST RIDE · 10s';
    this.noticeTimer = 10;
    resetTrafficVanPool(this.trafficVanPool);
    this.hideTrafficVans();
    this.closestTrafficDistM = 9999;
    this.trafficVanPlan = { active: false, seed: 0, entries: [] };
    audioEngine.stopRemoteEngines();
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle, this.playerCustomization);
    this.playerRig.container.setScale(1.0);
    this.setBikeRigVisible(this.playerRig, true);
    this.setRigRiderVisible(this.playerRig, true);

    this.player = createInitialPlayerRaceState();
    this.aiRacers = [];

    this.physicsAccum = 0;
    this.prevPlayerSnap = null;
    this.prevAiSnaps.clear();
    this.camZoom = 1.0;
    this.playerSurgeX = 0;
    this.runElapsedSec = 0;
    this.hudEmitTimer = 0;
    this.scrollMeters = 0;
    this.monumentWorldX = 960;
    this.calloutText = 'TEST RIDE';
    this.calloutTimer = 1.4;
    this.mode = 'playing';

    this.syncViewportCover();
    audioEngine.startEngine(bikeId);
    this.emitHud();
  }

  public startMultiplayerRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    raceStart: RaceStartPayload,
    localPlayerId: string,
    timesArrestedInSession = 0,
    customization?: BikeCustomization
  ): void {
    this.raceMode = 'multiplayer';
    this.isTestRide = false;
    this.testRideTimerSec = 0;
    this.mpRaceLengthM = raceStart.raceLengthM || getRaceLengthForBike(bikeId);
    this.activeRaceLengthM = this.mpRaceLengthM;
    this.mpPlayerId = localPlayerId;
    this.mpFinishNotified = false;
    this.mpMenuOpen = false;
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.playerCustomization = customization ?? getDefaultCustomization(bikeId);
    this.upgrades = { ...upgrades };
    this.cameras.main.setBackgroundColor(0x1349b2);
    this.setWorldVisible(true);
    this.homeGarageBg.setVisible(false);
    this.garageBackdrop.setVisible(false);
    this.garageStudioLabel.setVisible(false);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.clearAllInputs();
    this.playerCrash = createIdleCrashState();
    resetWheelieTrickState(this.playerTrickState);
    this.scrapeSparkAccum = 0;
    this.bumpCooldown = 0;
    this.chaseState = null;
    this.policePhase = 'idle';
    this.policeEventTriggered = false;
    this.sirenLeadTimer = 0;
    this.arrestNotified = false;
    this.sessionArrestCount = timesArrestedInSession;
    this.announcedArrestedIds.clear();
    this.noticeText = '';
    this.noticeTimer = 0;
    // Shared room seed guarantees every player in the room rolls the same police event & distance
    const roomSeedText = `${raceStart.roomCode}:${raceStart.startAtServerMs}`;
    const roomSeed = hashRoomSeed(roomSeedText);
    this.policeEventPlan = rollPoliceEvent(roomSeed, this.mpRaceLengthM);
    resetTrafficVanPool(this.trafficVanPool);
    this.hideTrafficVans();
    this.closestTrafficDistM = 9999;
    this.trafficVanPlan = rollTrafficVanPlan(
      createTrafficVanSeed(roomSeedText),
      this.mpRaceLengthM,
      this.forceTrafficVan
    );
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle, this.playerCustomization);
    this.playerRig.container.setScale(1.0);
    this.setBikeRigVisible(this.playerRig, true);
    this.setRigRiderVisible(this.playerRig, true);

    this.player = createInitialPlayerRaceState();
    const localSlot = raceStart.players.find((p) => p.playerId === localPlayerId);
    this.player.lanePos = localSlot ? Math.max(0, Math.min(3, localSlot.laneSlot)) : 2;
    this.player.speedMps = 4;
    this.player.speedKmh = 14;

    this.aiRacers = [];
    for (const p of raceStart.players) {
      if (p.playerId === localPlayerId) continue;
      const rig = this.createBikeRig(p.bikeId, p.riderStyle);
      if (p.customization) {
        this.applyCustomizationToRig(rig, p.bikeId, p.customization);
      }
      const label = this.add
        .text(0, 0, p.nickname, {
          fontFamily: "'Plus Jakarta Sans', sans-serif",
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#F8FAFC',
          backgroundColor: '#09111BCC',
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5, 1)
        .setDepth(60);
      this.remoteRigs.set(p.playerId, { rig, label });
    }

    this.physicsAccum = 0;
    this.prevPlayerSnap = null;
    this.prevAiSnaps.clear();
    this.camZoom = 1.0;
    this.playerSurgeX = 0;
    this.runElapsedSec = 0;
    this.hudEmitTimer = 0;
    this.scrollMeters = 0;
    this.monumentWorldX = 960;
    this.calloutText = 'ONLINE GO!';
    this.calloutTimer = 1.2;
    this.mode = 'playing';

    this.syncViewportCover();
    audioEngine.startEngine(bikeId);
    this.emitHud();
  }

  public showRaceNotice(text: string, durationSec = 3.2): void {
    this.noticeText = text;
    this.noticeTimer = durationSec;
    this.emitHud();
  }

  public setSirenEnabled(enabled: boolean): void {
    audioEngine.setSirenEnabled(enabled);
    this.emitHud();
  }

  public endMultiplayerRace(): void {
    this.mode = 'ended';
    this.mpMenuOpen = false;
    audioEngine.stopRemoteEngines();
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();
    audioEngine.stopEngine(true);
    audioEngine.playVictory();
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.raceMode === 'multiplayer' && this.mode === 'playing') {
      this.mpMenuOpen = paused;
      this.clearAllInputs();
      return;
    }
    if (paused && this.mode === 'playing') {
      this.mode = 'paused';
      audioEngine.stopSiren();
      audioEngine.setRacePaused(true);
    } else if (!paused && this.mode === 'paused') {
      this.mode = 'playing';
      this.clearAllInputs();
      if (!this.orientationPaused) {
        audioEngine.startEngine(this.bikeId);
        audioEngine.setRacePaused(false);
      }
    }
  }

  public setOrientationPaused(paused: boolean): void {
    if (this.orientationPaused === paused) return;
    this.orientationPaused = paused;
    this.clearAllInputs();
    if (paused) {
      audioEngine.stopSiren();
      audioEngine.stopTrafficVanAudio();
      audioEngine.setRacePaused(true);
    } else if (this.mode === 'playing') {
      audioEngine.startEngine(this.bikeId);
      audioEngine.setRacePaused(false);
    }
  }

  public setLowQuality(enabled: boolean): void {
    this.lowQuality = enabled;
  }

  public setHelmetEnabled(enabled: boolean): void {
    this.helmetEnabled = enabled;
    if (!this.playerRig) return;
    this.playerRig.helmetOn = enabled;
    const resolvedSkin = resolveSkinForRender(this.playerRig.riderStyle);
    if (isProRiderSkin(resolvedSkin) && isProRiderReady(resolvedSkin)) {
      if (this.mode !== 'showcase') {
        this.setRigRiderVisible(this.playerRig, true);
        this.applyProRiderToRig(this.playerRig, 0, 0, 0, false, 0, 0, 0xffffff, null);
      }
    } else {
      this.applyRiderPartTextures(this.playerRig.riderIk, this.playerRig.riderStyle, enabled);
      if (this.mode !== 'showcase' && this.lastPlayerIk) {
        this.applyRiderIKPoseToRig(this.playerRig, this.lastPlayerIk, 0xffffff);
      }
    }
  }

  public setForceTrafficVan(enabled: boolean): void {
    this.forceTrafficVan = enabled;
    // If toggled ON during an active race, immediately roll & spawn a van ahead for effortless testing
    if (enabled && this.mode === 'playing') {
      const targetLen = this.raceMode === 'multiplayer' ? this.mpRaceLengthM : RACE_LENGTH_M;
      const plan = rollTrafficVanPlan(createTrafficVanSeed(), targetLen, true);
      if (plan.entries[0]) {
        plan.entries[0].spawned = true;
        const van = spawnTrafficVan(
          this.trafficVanPool,
          plan.entries[0],
          this.player.distanceM,
          this.player.lanePos,
          targetLen
        );
        // Bring closer so debug tester sees it on-screen right away
        if (van) {
          van.distanceM = this.player.distanceM + 22;
          van.speedMps = Math.min(van.speedMps, 70 / 3.6);
        }
      }
      this.trafficVanPlan = plan;
    }
  }

  public setShowAnchors(enabled: boolean): void {
    this.showAnchors = enabled;
    if (this.playerRig && this.lastPlayerIk) {
      this.drawAnchorDebug(this.playerRig, this.lastPlayerIk);
    }
  }

  public getLastPlayerHandErrorPx(): number {
    return this.lastPlayerHandErrorPx;
  }

  private capturePlayerSnap(): PlayerRenderSnap {
    return {
      distanceM: this.player.distanceM,
      lanePos: this.player.lanePos,
      wheelSpinRad: this.player.wheelSpinRad,
      rearWheelSpinRad: this.player.rearWheelSpinRad,
      wheelieAngle: this.player.wheelieAngle,
      leanPitch: this.player.leanPitch,
      suspensionOffset: this.player.suspensionOffset,
      steerAngleDeg: this.player.steerAngleDeg,
      riderLeanDeg: this.player.riderLeanDeg ?? 0,
      laneRollDeg: this.player.laneRollDeg ?? 0,
      speedKmh: this.player.speedKmh,
      trickExtraPitchDeg: this.playerTrickState.extraPitchDeg,
    };
  }

  private captureAiSnaps(): void {
    this.prevAiSnaps.clear();
    for (const r of this.aiRacers) {
      this.prevAiSnaps.set(r.id, {
        id: r.id,
        distanceM: r.distanceM,
        lanePos: r.lanePos,
        wheelSpinRad: r.wheelSpinRad,
        wheelieAngle: r.wheelieAngle,
        leanPitch: r.leanPitch ?? 0,
        suspensionOffset: r.suspensionOffset ?? 0,
        riderLeanDeg: r.riderLeanDeg ?? 0,
        laneRollDeg: r.laneRollDeg ?? 0,
        crashAngleDeg: r.crashAngleDeg ?? 0,
        crashHeightPx: r.crashHeightPx ?? 0,
      });
    }
  }

  public update(_time: number, rawDeltaMs: number): void {
    // Track rolling frame time for hidden FPS debug overlay
    const clampedMs = Math.min(Math.max(rawDeltaMs, 0.5), 50);
    this.avgFrameMs = this.avgFrameMs * 0.9 + clampedMs * 0.1;

    const dt = Math.min(rawDeltaMs / 1000, MAX_FRAME_DT);

    if (this.orientationPaused || this.mode === 'paused' || this.mode === 'ended') {
      return;
    }

    if (this.mode === 'garage') {
      const gSkin = resolveSkinForRender(this.playerRig.riderStyle);
      if (isProRiderSkin(gSkin) && isProRiderReady(gSkin)) {
        this.applyProRiderToRig(this.playerRig, dt, 0, 0, false, 0, 0, 0xffffff, null);
      }
      return;
    }

    if (this.mode === 'showcase') {
      this.updateShowcase(dt);
      return;
    }

    this.runElapsedSec += dt;
    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      if (this.calloutTimer === 0) this.calloutText = '';
    }
    if (this.noticeTimer > 0) {
      this.noticeTimer = Math.max(0, this.noticeTimer - dt);
      if (this.noticeTimer === 0) this.noticeText = '';
    }

    const input: InputState =
      this.raceMode === 'multiplayer' && this.mpMenuOpen
        ? {
            accelerate: false,
            brake: false,
            laneUp: false,
            laneDown: false,
            wheelieHeld: false,
            throttle: 0,
            brakePressure: 0,
            steerAxis: 0,
          }
        : {
            accelerate: Boolean(
              this.keyInput['ArrowRight'] || this.keyInput['KeyD'] || this.touchInput.accelerate
            ),
            brake: Boolean(
              this.keyInput['ArrowLeft'] || this.keyInput['KeyA'] || this.touchInput.brake
            ),
            laneUp: Boolean(
              this.keyInput['ArrowUp'] || this.keyInput['KeyW'] || this.touchInput.laneUp
            ),
            laneDown: Boolean(
              this.keyInput['ArrowDown'] || this.keyInput['KeyS'] || this.touchInput.laneDown
            ),
            wheelieHeld: Boolean(
              this.keyInput['ShiftLeft'] ||
                this.keyInput['ShiftRight'] ||
                this.keyInput['KeyE'] ||
                this.keyInput['Space'] ||
                this.touchInput.wheelieHeld
            ),
            throttle:
              this.keyInput['ArrowRight'] || this.keyInput['KeyD']
                ? 1
                : this.touchInput.throttle ?? (this.touchInput.accelerate ? 1 : 0),
            brakePressure:
              this.keyInput['ArrowLeft'] || this.keyInput['KeyA']
                ? 1
                : this.touchInput.brakePressure ?? (this.touchInput.brake ? 1 : 0),
            steerAxis: this.touchInput.steerAxis ?? 0,
          };

    const stats = computeBikeStats(this.bikeId, this.upgrades);
    const isArresting = this.policePhase === 'arresting' || this.policePhase === 'arrested';

    // Fixed-timestep 1/120 s physics accumulator with render interpolation snapshots
    this.physicsAccum += dt;
    let steps = 0;
    const maxSteps = 8;

    while (this.physicsAccum >= FIXED_DT && steps < maxSteps) {
      this.prevPlayerSnap = this.capturePlayerSnap();
      this.captureAiSnaps();
      this.physicsAccum -= FIXED_DT;
      steps++;

      // 1. Player physics & crash state (enabled in ALL modes: RACE and ONLINE)
      if (isArresting && this.chaseState) {
        this.player.speedMps = Math.max(0, this.player.speedMps - 28 * FIXED_DT);
        this.player.speedKmh = Math.round(this.player.speedMps * 3.6);
        this.player.distanceM += this.player.speedMps * FIXED_DT;
        this.player.isBraking = this.player.speedMps > 0.5;
        this.player.isWheelie = false;
        this.player.wheelieAngle = Math.max(0, this.player.wheelieAngle - 90 * FIXED_DT);
        stepPoliceVans(this.chaseState, this.player, FIXED_DT);
        this.chaseState.arrestTimer = Math.max(0, this.chaseState.arrestTimer - FIXED_DT);
        audioEngine.updateSiren(1, true, FIXED_DT);

        if (this.chaseState.arrestTimer <= 0 && !this.arrestNotified) {
          this.arrestNotified = true;
          this.policePhase = 'arrested';
          this.chaseState.arrestPhase = 'arrested';
          this.mode = 'ended';
          audioEngine.stopSiren();
          audioEngine.stopRemoteEngines();
          audioEngine.stopEngine(true);
          if (this.raceMode === 'multiplayer') {
            multiplayerClient.notifyArrested(this.player);
          }
          this.emitHud();
          this.callbacks.onArrested?.({
            bikeId: this.bikeId,
            distanceSurvivedM: Math.round(this.player.distanceM),
            topSpeedKmh: this.player.topSpeedKmh,
            timesArrested: this.chaseState.timesArrested,
            elapsedSec: Number(this.runElapsedSec.toFixed(1)),
          });
          return;
        }
      } else {
        if (this.playerCrash.active) {
          stepPlayerCrash(this.playerCrash, this.player, FIXED_DT);
          resetWheelieTrickState(this.playerTrickState);
        } else {
          // Allow backward wheelie flip crash in ALL modes
          stepPlayerRacePhysics(this.player, input, stats, FIXED_DT, true);
          // Visual-only pro wheelie tricks (zero physics, speed, or score change!)
          stepWheelieTrickState(
            this.playerTrickState,
            this.bikeId,
            this.player.wheelieAngle,
            this.player.isWheelie,
            FIXED_DT
          );
        }

        if (this.raceMode === 'single') {
          stepAiRacers(this.aiRacers, this.player, FIXED_DT);
          const hit = checkAiRaceCollisions(
            this.playerCrash,
            this.player,
            this.aiRacers,
            this.bumpCooldown,
            FIXED_DT
          );
          this.bumpCooldown = hit.nextBumpCooldown;
          this.handleCollisionFeedback(hit.type, hit.impactXOffsetM, hit.impactLane, hit.reason);
        } else {
          const hit = checkRemoteRaceCollisions(
            this.playerCrash,
            this.player,
            this.mpRemotes.filter((r) => !r.arrested),
            this.bumpCooldown,
            FIXED_DT
          );
          this.bumpCooldown = hit.nextBumpCooldown;
          this.handleCollisionFeedback(hit.type, hit.impactXOffsetM, hit.impactLane, hit.reason);
        }

        // 2b. Step & collide pooled panel traffic van (solid obstacle for player, AI rivals, and police vans)
        if (!this.isTestRide) {
          const activeRaceLen = this.activeRaceLengthM;
          const vanStep = stepTrafficVans(
            this.trafficVanPool,
            this.trafficVanPlan,
            this.player,
            activeRaceLen,
            FIXED_DT
          );
        this.closestTrafficDistM = vanStep.closestDistM;
        this.closestTrafficRelSpeedMps = vanStep.closestRelSpeedMps;
        if (vanStep.passedCloseHorn) {
          audioEngine.playVanHorn();
        }
        const vanHit = checkTrafficVanCollisions(
          this.trafficVanPool,
          this.playerCrash,
          this.player,
          this.raceMode === 'single' ? this.aiRacers : [],
          this.chaseState ? this.chaseState.vans : [],
          this.bumpCooldown,
          FIXED_DT
        );
        this.bumpCooldown = vanHit.nextBumpCooldown;
        if (vanHit.triggerHorn) {
          audioEngine.playVanHorn();
        }
        if (vanHit.type === 'rear_crash' || vanHit.type === 'side_crash') {
          audioEngine.playMetalImpact();
          this.handleCollisionFeedback('crash', vanHit.impactXOffsetM, vanHit.impactLane, 'collision');
        } else if (vanHit.type === 'side_bump') {
          this.handleCollisionFeedback('bump', vanHit.impactXOffsetM, vanHit.impactLane, 'none');
        } else if (vanHit.type === 'ai_crash') {
          audioEngine.playMetalImpact();
          const impactX = this.player.distanceM + vanHit.impactXOffsetM;
          this.emitCrashSparks(PLAYER_BASE_X + (impactX - this.player.distanceM) * PIXELS_PER_METER, LANE_Y[0] + vanHit.impactLane * LANE_SPACING - 10, vanHit.impactLane, 20);
        }
        }

        // 2. Random Police Event inside ANY race (single or multiplayer, max 1 per race)
        if (!this.isTestRide && this.policePhase === 'idle' && !this.policeEventTriggered && this.policeEventPlan.active) {
          const sirenLeadDistM = Math.max(40, this.player.speedMps * POLICE_SIREN_LEAD_SEC);
          if (this.player.distanceM >= this.policeEventPlan.triggerDistanceM - sirenLeadDistM) {
            this.policeEventTriggered = true;
            this.policePhase = 'siren_incoming';
            this.sirenLeadTimer = POLICE_SIREN_LEAD_SEC;
            this.calloutText = '🚨 الشرطة قادمة!';
            this.calloutTimer = 2.6;
          }
        } else if (this.policePhase === 'siren_incoming') {
          this.sirenLeadTimer = Math.max(0, this.sirenLeadTimer - FIXED_DT);
          const progress = 1 - this.sirenLeadTimer / POLICE_SIREN_LEAD_SEC;
          audioEngine.updateSiren(0.2 + progress * 0.55, true, FIXED_DT);
          if (this.sirenLeadTimer <= 0) {
            this.policePhase = 'chasing';
            this.chaseState = createInitialChaseStateAt(
              this.sessionArrestCount,
              this.player.distanceM,
              this.player.lanePos,
              this.player.speedMps
            );
            this.policeVanRigs = [this.createPoliceVanRig(), this.createPoliceVanRig()];
            this.calloutText = 'اهرب من الشرطة!';
            this.calloutTimer = 1.8;
          }
        } else if (this.policePhase === 'chasing' && this.chaseState) {
          this.chaseState.crash = this.playerCrash;
          stepPoliceVans(this.chaseState, this.player, FIXED_DT);
          const bustedNow = checkBustedCondition(this.chaseState, this.player, FIXED_DT);
          if (bustedNow) {
            this.policePhase = 'arresting';
            this.calloutText = 'قف! الشرطة قبضت عليك';
            this.calloutTimer = 3.0;
            audioEngine.updateSiren(1, true, FIXED_DT);
          } else {
            const proximity = Math.max(0, Math.min(1, 1 - this.chaseState.nearestPoliceDistM / 95));
            audioEngine.updateSiren(proximity, true, FIXED_DT);
          }
        }
      }

      if (this.player.justTouchedDownStrength > 0) {
        audioEngine.playTouchdown(this.player.justTouchedDownStrength);
      }
    }

    this.lastStepsPerFrame = steps;
    const alpha = Math.max(0, Math.min(1, this.physicsAccum / FIXED_DT));

    // Multiplayer network sync once per render frame
    if (this.raceMode === 'multiplayer' && !isArresting) {
      multiplayerClient.sendMotionUpdate(
        this.player,
        input.throttle ?? 0,
        input.brakePressure ?? 0
      );
      this.mpRemotes = multiplayerClient.getInterpolatedRemotes(dt);
      for (const r of this.mpRemotes) {
        if (r.arrested && !this.announcedArrestedIds.has(r.playerId)) {
          this.announcedArrestedIds.add(r.playerId);
          this.showRaceNotice(`${r.nickname} تم القبض عليه 🚔`, 3.5);
        }
      }
      audioEngine.updateRemoteEngines(
        this.mpRemotes.map((r) => ({
          bikeId: r.bikeId,
          audioProfileId: getBikeAudioProfileId(r.bikeId),
          distanceM: r.distanceM,
          speedKmh: r.speedKmh,
          maxSpeedKmh: computeBikeStats(r.bikeId, {
            engine: 1,
            cvt: 1,
            tires: 1,
            brakes: 1,
            oil: 1,
          }).maxSpeedKmh,
          throttle: r.throttle,
          brakePressure: r.brakePressure,
          isWheelie: r.isWheelie,
          isBurnout: r.isBurnout,
        })),
        this.player.distanceM,
        true
      );
    }

    audioEngine.updateEngine({
      speedKmh: this.player.speedKmh,
      maxSpeedKmh: stats.maxSpeedKmh,
      throttle:
        this.playerCrash.active || isArresting
          ? 0
          : Math.max(input.throttle ?? 0, this.player.throttleRamp * 0.85),
      brakePressure: Math.max(input.brakePressure ?? 0, this.player.brakeRamp),
      isWheelie: this.player.isWheelie,
      isBurnout: this.player.isBurnout,
      burnoutIntensity: this.player.burnoutIntensity,
      justTouchedDownStrength: this.player.justTouchedDownStrength,
      active: true,
    });
    audioEngine.updateTrafficVanAudio(
      this.closestTrafficDistM,
      this.closestTrafficRelSpeedMps,
      this.mode === 'playing' && !isArresting
    );

    const pPrev = this.prevPlayerSnap;
    const renderPlayer: PlayerRenderSnap = pPrev
      ? {
          distanceM: lerpNum(pPrev.distanceM, this.player.distanceM, alpha),
          lanePos: lerpNum(pPrev.lanePos, this.player.lanePos, alpha),
          wheelSpinRad: lerpAngleRad(pPrev.wheelSpinRad, this.player.wheelSpinRad, alpha),
          rearWheelSpinRad: lerpAngleRad(pPrev.rearWheelSpinRad, this.player.rearWheelSpinRad, alpha),
          wheelieAngle: lerpNum(pPrev.wheelieAngle, this.player.wheelieAngle, alpha),
          leanPitch: lerpNum(pPrev.leanPitch, this.player.leanPitch, alpha),
          suspensionOffset: lerpNum(pPrev.suspensionOffset, this.player.suspensionOffset, alpha),
          steerAngleDeg: lerpNum(pPrev.steerAngleDeg, this.player.steerAngleDeg, alpha),
          riderLeanDeg: lerpNum(pPrev.riderLeanDeg, this.player.riderLeanDeg ?? 0, alpha),
          laneRollDeg: lerpNum(pPrev.laneRollDeg, this.player.laneRollDeg ?? 0, alpha),
          speedKmh: lerpNum(pPrev.speedKmh, this.player.speedKmh, alpha),
          trickExtraPitchDeg: lerpNum(pPrev.trickExtraPitchDeg, this.playerTrickState.extraPitchDeg, alpha),
        }
      : this.capturePlayerSnap();

    this.scrollMeters = renderPlayer.distanceM;
    this.renderHighwayWorld(dt, renderPlayer, alpha);
    this.stepBurnoutPools(dt, this.player.speedMps);

    if (this.isTestRide) {
      this.testRideTimerSec = Math.max(0, this.testRideTimerSec - dt);
      this.noticeText = `TEST RIDE · ${Math.ceil(this.testRideTimerSec)}s`;
      this.noticeTimer = 1;
      if (this.testRideTimerSec <= 0) {
        this.isTestRide = false;
        this.mode = 'ended';
        audioEngine.stopEngine(true);
        this.callbacks.onTestRideFinished?.();
        return;
      }
    } else if (this.raceMode === 'single') {
      if (this.player.distanceM >= this.activeRaceLengthM && !isArresting) {
        this.finishRace();
        return;
      }
    } else if (
      this.raceMode === 'multiplayer' &&
      this.player.distanceM >= this.mpRaceLengthM &&
      !this.mpFinishNotified &&
      !isArresting
    ) {
      this.mpFinishNotified = true;
      this.calloutText = 'FINISHED!';
      this.calloutTimer = 4.0;
      audioEngine.stopSiren();
      multiplayerClient.notifyFinish(
        Number(this.runElapsedSec.toFixed(2)),
        this.player.topSpeedKmh,
        Math.round(this.player.wheelieScore)
      );
    }

    // Throttle HUD text updates to 10 Hz (0.10 s)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= HUD_EMIT_INTERVAL_SEC) {
      this.hudEmitTimer -= HUD_EMIT_INTERVAL_SEC;
      this.emitHud();
    }
  }

  private updateShowcase(_dt: number): void {
    // Subtle 1 px idle engine vibration + breathing suspension in garage home screen
    const idleVib = Math.sin(this.time.now * 0.045) * 0.65;
    this.player.suspensionOffset = Math.sin(this.time.now * 0.003) * 0.45 + idleVib;
    this.playerRig.chassis.y =
      -BIKE_ANCHORS[this.bikeId].rearWheelContact.y * this.getChassisScale(this.bikeId) +
      this.player.suspensionOffset * 0.45;
  }

  private renderHighwayWorld(dt: number, rp: PlayerRenderSnap, interpAlpha: number): void {
    // Active race transitions continuously across all 5 Algerian zones & Day -> Night cycle
    const envDistance = this.mode === 'showcase' ? 280 : rp.distanceM;
    const env = computeEnvironmentState(envDistance, this.activeRaceLengthM);
    const bikeTint = computeBikeTint(env);
    const { left, width } = this.getViewBounds();

    // 1. Sky & Day/Night transitions
    this.skySunset.setAlpha(env.sunsetAlpha + env.afternoonFactor * 0.24);
    this.skyTwilight.setAlpha(env.twilightAlpha);
    this.skyNight.setAlpha(env.nightAlpha);
    this.moonStars.setAlpha(env.starAlpha);
    this.sunGlow.setY(56 + (env.sunY - 92) * 0.62).setAlpha(env.sunAlpha);
    this.cloudTile.setAlpha(0.95 - env.nightAlpha * 0.65);

    // 2. Single master scrollMeters drives ALL parallax layers consistently
    const roadPx = this.scrollMeters * PIXELS_PER_METER;
    this.cloudTile.tilePositionX = roadPx * 0.04 + this.runElapsedSec * 12;
    this.coastalTile.setAlpha(env.coastalAlpha).tilePositionX = roadPx * 0.11;
    this.algiersTile.setAlpha(env.algiersAlpha).tilePositionX = roadPx * 0.24;
    this.algiersLightsTile
      .setAlpha(env.algiersAlpha * env.cityWindowIntensity)
      .tilePositionX = roadPx * 0.24;
    this.bridgeTile.setAlpha(Math.max(0.28, env.coastalAlpha * 0.72 + env.algiersAlpha * 0.65)).tilePositionX =
      roadPx * 0.40;
    this.forestTile.setAlpha(env.forestAlpha).tilePositionX = roadPx * 0.36;
    this.ruralTile.setAlpha(env.ruralAlpha).tilePositionX = roadPx * 0.34;
    this.modernTile.setAlpha(env.modernAlpha).tilePositionX = roadPx * 0.44;

    // Algiers Maqam Echahid passing across coastal/Algiers skyline vista
    this.monumentWorldX -= this.player.speedMps * 2.6 * dt;
    if (this.monumentWorldX < left - 200) {
      this.monumentWorldX = left + width + 440;
    }
    const maqamAlpha = Math.max(env.coastalAlpha * 0.85, env.algiersAlpha);
    this.maqamMonument.setX(this.monumentWorldX).setAlpha(maqamAlpha);

    // Subtle atmospheric dusk/night darkening + edge vignette strength
    this.skyAmbientOverlay.setAlpha(env.ambientDarkness * 0.72);
    this.roadAmbientOverlay.setAlpha(env.ambientDarkness);
    this.vignetteOverlay.setAlpha(0.58 + env.nightAlpha * 0.22);

    // 3. Roadside Guardrail, Streetlights, 4-Lane Asphalt & Fast Foreground Kerb
    this.barrierTile.tilePositionX = roadPx * 0.78;
    this.streetlampTile.tilePositionX = roadPx * 0.78;
    this.highwayTile.tilePositionX = roadPx;
    this.foregroundKerbTile.tilePositionX = roadPx * 1.28;

    // Align warm streetlamp illumination cones with the scrolling streetlamp poles (every 320px)
    const lampScroll = ((roadPx * 0.78) % 320 + 320) % 320;
    const spanStart = Math.floor((left - 160) / 320) * 320;
    for (let i = 0; i < this.streetlampGlows.length; i++) {
      const lx = spanStart + i * 320 + 186 - lampScroll;
      this.streetlampGlows[i]
        .setX(lx)
        .setAlpha(env.streetLightIntensity * (0.45 + env.modernAlpha * 0.35));
    }

    // 4. Pooled Speed Lines & Wind Particles (activate strongly above ~150 km/h)
    const lineIntensity = Math.max(0, Math.min(1, (rp.speedKmh - 85) / 85));
    const windIntensity = Math.max(0, Math.min(1, (rp.speedKmh - 145) / 65));
    for (const line of this.speedLines) {
      const activeAlpha = line.isWindDust ? windIntensity : lineIntensity;
      if (activeAlpha <= 0.02) {
        line.rect.setAlpha(0);
        continue;
      }
      line.x -= (380 + this.player.speedMps * 30) * line.speedMult * dt;
      if (line.x < left - line.len - 40) {
        line.x = left + width + 40;
      }
      line.rect.setPosition(line.x, line.y).setAlpha(line.baseAlpha * activeAlpha);
    }

    // High-speed camera zoom-out (1.00 -> 0.95) & subtle high-speed micro-shake
    const speedRatio01 = Math.max(0, Math.min(1, (rp.speedKmh - 70) / 170));
    const targetZoom = 1.0 - speedRatio01 * 0.05;
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, 5.5 * dt);
    const shakeAmp = Math.max(0, (rp.speedKmh - 140) / 90) * 1.4;
    this.camShakeX = shakeAmp > 0 ? Math.sin(this.time.now * 0.051) * shakeAmp : 0;
    this.camShakeY = shakeAmp > 0 ? Math.cos(this.time.now * 0.067) * shakeAmp * 0.8 : 0;
    this.cameras.main
      .setZoom(this.camZoom)
      .setScroll(this.baseScrollX + this.camShakeX, this.baseScrollY + this.camShakeY);

    // 5. Render Player Motorcycle & Rider (forward surge on accel, back on brake)
    const rigScale = 1.0;
    const isChaseActive =
      (this.policePhase === 'chasing' || this.policePhase === 'arresting' || this.policePhase === 'arrested') &&
      Boolean(this.chaseState);
    const isChaseArrest = this.policePhase === 'arresting' || this.policePhase === 'arrested';
    const targetSurge =
      Math.min(58, Math.max(0, (rp.speedKmh - 36) * 0.34)) +
      this.player.throttleRamp * 22 -
      this.player.brakeRamp * 28;
    this.playerSurgeX += (targetSurge - this.playerSurgeX) * Math.min(1, 6.5 * dt);

    const playerScreenX = isChaseArrest
      ? 550
      : isChaseActive
        ? 645 + this.playerSurgeX * 0.42
        : PLAYER_BASE_X + this.playerSurgeX;

    const idleVibPx = rp.speedKmh < 10 ? Math.sin(this.time.now * 0.05) * 0.9 : 0;
    const crashAngle = this.playerCrash.active ? this.playerCrash.angleDeg : rp.leanPitch;
    const playerAlpha =
      this.playerCrash.active && this.playerCrash.timer < 0.65
        ? Math.sin(this.time.now * 0.032) > 0
          ? 0.95
          : 0.38
        : 1;

    let crashRiderPose: {
      x: number;
      y: number;
      angleDeg: number;
      lanePos: number;
      alpha: number;
    } | null = null;
    // During wheelie_flip hold window (~0.2 s), keep rider gripping the bars inside rig.container!
    const riderStillHoldingBars = this.playerCrash.active && (this.playerCrash.holdGripTimer ?? 0) > 0;
    if (this.playerCrash.active && !riderStillHoldingBars) {
      const rLane = Math.max(0, Math.min(3, rp.lanePos + (this.playerCrash.riderLaneOffset ?? 0)));
      const rGroundY = LANE_Y[0] + rLane * LANE_SPACING + 16;
      crashRiderPose = {
        x: playerScreenX + 80 + (this.playerCrash.riderOffsetX ?? 0),
        y: rGroundY - (this.playerCrash.riderOffsetY ?? 0) - 24,
        angleDeg: this.playerCrash.riderAngleDeg ?? 0,
        lanePos: rLane,
        alpha: playerAlpha,
      };
    }

    const visualWheelieAngle = this.playerCrash.active
      ? 0
      : rp.wheelieAngle + rp.trickExtraPitchDeg;
    this.positionBikeRig(
      this.playerRig,
      playerScreenX,
      rp.lanePos,
      rp.wheelSpinRad,
      visualWheelieAngle,
      crashAngle,
      rp.suspensionOffset + idleVibPx,
      2,
      rp.speedKmh,
      env.headlightIntensity,
      this.player.isBraking,
      rp.steerAngleDeg,
      rigScale,
      rp.rearWheelSpinRad,
      {
        dtSec: dt,
        helmetOn: this.helmetEnabled,
        riderLeanDeg: rp.riderLeanDeg,
        laneRollDeg: rp.laneRollDeg,
        tintColor: bikeTint,
        alpha: playerAlpha,
        airHeightPx: this.playerCrash.active ? this.playerCrash.heightPx : 0,
        isBurnout: this.player.isBurnout,
        trickState: this.playerCrash.active ? null : this.playerTrickState,
        crashRiderPose,
      }
    );
    if (!this.playerCrash.active || riderStillHoldingBars) {
      this.setRigRiderVisible(this.playerRig, true);
    }

    // 12 o'clock wheelie rear tail scrape sparks (pivots strictly on ground!)
    if (!this.playerCrash.active && this.playerTrickState.emitScrapeSparks && rp.speedKmh > 18) {
      const groundYScrape = LANE_Y[0] + rp.lanePos * LANE_SPACING + 18;
      this.scrapeSparkAccum += dt * 32;
      while (this.scrapeSparkAccum >= 1) {
        this.scrapeSparkAccum -= 1;
        this.emitCrashSparks(playerScreenX - 42, groundYScrape - 4, rp.lanePos, 2);
      }
    } else {
      this.scrapeSparkAccum = 0;
    }

    // Tire smoke/dust on burnout, hard accel, braking, wheelie & crash scraping
    const groundYPlayer = LANE_Y[0] + rp.lanePos * LANE_SPACING + 18;
    if (this.playerCrash.active && this.playerCrash.heightPx < 8 && this.player.speedMps > 2.5) {
      this.crashSparkAccum += dt * 26;
      while (this.crashSparkAccum >= 1) {
        this.crashSparkAccum -= 1;
        this.emitCrashSparks(playerScreenX + 85, groundYPlayer - 8, rp.lanePos, 2);
      }
      this.tireDustAccum += dt * 16;
      while (this.tireDustAccum >= 1) {
        this.tireDustAccum -= 1;
        this.emitBurnoutSmoke(playerScreenX + 40, groundYPlayer, rp.lanePos, 0.36, this.player.speedMps);
      }
    } else if (this.player.isBurnout) {
      this.burnoutEmitAccum += dt * (26 + this.player.burnoutIntensity * 20);
      while (this.burnoutEmitAccum >= 1) {
        this.burnoutEmitAccum -= 1;
        this.emitBurnoutSmoke(
          playerScreenX,
          groundYPlayer,
          rp.lanePos,
          this.player.burnoutIntensity,
          this.player.speedMps
        );
      }
    } else {
      this.burnoutEmitAccum = 0;
      const emitDustRate =
        this.player.isBraking && rp.speedKmh > 25
          ? 12 * Math.max(0.4, this.player.brakeRamp)
          : this.player.throttleRamp > 0.72 && rp.speedKmh < 110
            ? 8
            : this.player.isWheelie
              ? 6
              : 0;
      if (emitDustRate > 0) {
        this.tireDustAccum += dt * emitDustRate;
        while (this.tireDustAccum >= 1) {
          this.tireDustAccum -= 1;
          this.emitBurnoutSmoke(playerScreenX - 6, groundYPlayer, rp.lanePos, 0.24, this.player.speedMps);
        }
      } else {
        this.tireDustAccum = 0;
      }
    }

    // 6. Position AI Rivals (singleplayer) or Remote Players (multiplayer)
    if (this.raceMode === 'multiplayer' && this.mode === 'playing') {
      for (const remote of this.mpRemotes) {
        const entry = this.remoteRigs.get(remote.playerId);
        if (!entry) continue;
        const { rig, label } = entry;
        if (rig.bikeId !== remote.bikeId || rig.riderStyle !== remote.riderStyle) {
          this.updateRigAppearance(rig, remote.bikeId, remote.riderStyle, remote.customization);
        } else if (remote.customization) {
          this.applyCustomizationToRig(rig, remote.bikeId, remote.customization);
        }
        const relX = playerScreenX + (remote.distanceM - rp.distanceM) * PIXELS_PER_METER;
        const visible = !remote.arrested && relX > left - 460 && relX < left + width + 460;
        this.setBikeRigVisible(rig, visible);
        label.setVisible(visible);

        if (visible) {
          this.positionBikeRig(
            rig,
            relX,
            remote.lanePos,
            remote.wheelSpinRad,
            remote.wheelieAngle,
            remote.leanPitch,
            0,
            0,
            remote.speedKmh,
            env.headlightIntensity,
            remote.isBraking,
            remote.steerAngleDeg,
            rigScale,
            remote.rearWheelSpinRad,
            {
              dtSec: dt,
              helmetOn: remote.helmetOn ?? true,
              tintColor: bikeTint,
              isBurnout: remote.isBurnout,
            }
          );
          if (remote.isBurnout && Math.random() < 0.45) {
            const groundY = LANE_Y[0] + remote.lanePos * LANE_SPACING + 18;
            this.emitBurnoutSmoke(
              relX,
              groundY,
              remote.lanePos,
              Math.max(0.45, remote.throttle),
              remote.speedMps
            );
          }
          const laneY = LANE_Y[0] + remote.lanePos * LANE_SPACING;
          label.setPosition(relX + 140, laneY - 210).setDepth(30 + remote.lanePos * 8);
        }
      }
    } else {
      for (const r of this.aiRacers) {
        const rig = this.aiRigs.get(r.id);
        if (!rig) continue;
        const prev = this.prevAiSnaps.get(r.id);
        const rDist = prev ? lerpNum(prev.distanceM, r.distanceM, interpAlpha) : r.distanceM;
        const rLane = prev ? lerpNum(prev.lanePos, r.lanePos, interpAlpha) : r.lanePos;
        const rSpin = prev ? lerpAngleRad(prev.wheelSpinRad, r.wheelSpinRad, interpAlpha) : r.wheelSpinRad;
        const rWheelie = prev ? lerpNum(prev.wheelieAngle, r.wheelieAngle, interpAlpha) : r.wheelieAngle;
        const rPitch = prev ? lerpNum(prev.leanPitch, r.leanPitch ?? 0, interpAlpha) : r.leanPitch ?? 0;
        const rSusp = prev
          ? lerpNum(prev.suspensionOffset, r.suspensionOffset ?? 0, interpAlpha)
          : r.suspensionOffset ?? 0;
        const rRiderLean = prev
          ? lerpNum(prev.riderLeanDeg, r.riderLeanDeg ?? 0, interpAlpha)
          : r.riderLeanDeg ?? 0;
        const rRoll = prev ? lerpNum(prev.laneRollDeg, r.laneRollDeg ?? 0, interpAlpha) : r.laneRollDeg ?? 0;

        const relX = playerScreenX + (rDist - rp.distanceM) * PIXELS_PER_METER;
        const visible = relX > left - 460 && relX < left + width + 460;
        this.setBikeRigVisible(rig, visible);
        if (visible) {
          this.positionBikeRig(
            rig,
            relX,
            rLane,
            rSpin,
            r.crashed ? 0 : rWheelie,
            r.crashed ? r.crashAngleDeg ?? 0 : rPitch,
            r.crashed ? -(r.crashHeightPx ?? 0) : rSusp,
            0,
            r.speedMps * 3.6,
            env.headlightIntensity,
            false,
            0,
            rigScale,
            rSpin,
            {
              dtSec: dt,
              helmetOn: true,
              riderLeanDeg: rRiderLean,
              laneRollDeg: rRoll,
              tintColor: bikeTint,
              airHeightPx: r.crashed ? r.crashHeightPx ?? 0 : 0,
            }
          );
        }
      }
    }

    // 6b. Render the two Algerian police Sprinter vans when the random police event is active
    if (isChaseActive && this.chaseState) {
      const chase = this.chaseState;
      const nightFactor = Math.max(env.nightAlpha, env.twilightAlpha * 0.7);
      const flashWave = Math.sin(this.time.now * 0.017) * 0.5 + 0.5;
      const beaconFlash = flashWave > 0.5 ? 1 : 0.16;

      for (let i = 0; i < chase.vans.length; i++) {
        const van = chase.vans[i];
        const rig = this.policeVanRigs[i];
        if (!rig) continue;
        let rearAxleX: number;
        if (isChaseArrest) {
          rearAxleX = i === 0 ? playerScreenX + 415 : playerScreenX - 565;
        } else {
          const gapBehindM = rp.distanceM - van.distanceM;
          const bumperClearancePx = gapBehindM * 14 + (i === 1 ? 75 : 18);
          const vanRearToFrontBumper = (POLICE_VAN_BODY_W - POLICE_VAN_REAR_WHEEL_X) * POLICE_VAN_SCALE;
          rearAxleX = playerScreenX - 88 - vanRearToFrontBumper - bumperClearancePx;
        }
        const bounce = Math.sin(van.suspensionPhase) * (van.speedMps > 2 ? 2.6 : 0.8);
        const phaseOffset = i === 0 ? beaconFlash : 1 - beaconFlash * 0.82;
        this.positionPoliceVanRig(
          rig,
          rearAxleX,
          van.lanePos,
          van.wheelSpinRad,
          bounce,
          env.headlightIntensity,
          van.isBraking,
          phaseOffset,
          nightFactor,
          bikeTint
        );

        if (van.isBraking && van.speedMps > 3 && rearAxleX > left - 300 && rearAxleX < left + width + 200) {
          this.policeBrakeSmokeAccum += dt * 16;
          if (this.policeBrakeSmokeAccum >= 1) {
            this.policeBrakeSmokeAccum -= 1;
            const groundY = LANE_Y[0] + van.lanePos * LANE_SPACING + 20;
            this.emitBurnoutSmoke(rearAxleX, groundY, van.lanePos, 0.52, van.speedMps);
          }
        }
      }
    }

    // 6c. Render pooled silver/white Fiat Doblo / Berlingo traffic vans (in lane order, behind/in front of bikes)
    for (let i = 0; i < this.trafficVanPool.slots.length; i++) {
      const van = this.trafficVanPool.slots[i];
      const rig = this.trafficVanRigs[i];
      if (!rig) continue;
      const vanCenterX = playerScreenX + (van.distanceM - rp.distanceM) * PIXELS_PER_METER;
      const rearToCenterPx =
        ((TRAFFIC_VAN_FRONT_WHEEL_X - TRAFFIC_VAN_REAR_WHEEL_X) *
          TRAFFIC_VAN_SCALE *
          computeLaneDepthScale(van.lanePos)) *
        0.5;
      this.positionTrafficVanRig(rig, van, vanCenterX - rearToCenterPx, env.headlightIntensity, bikeTint);
    }

    // 7. Finish Line Checkered Strip
    if (this.mode === 'playing' && !this.isTestRide) {
      const targetLength = this.activeRaceLengthM;
      const finishScreenX = playerScreenX + (targetLength - rp.distanceM) * PIXELS_PER_METER;
      if (finishScreenX > left - 80 && finishScreenX < left + width + 80) {
        this.finishLineGfx.setVisible(true);
        this.finishLineGfx.setPosition(finishScreenX, 317);
      } else {
        this.finishLineGfx.setVisible(false);
      }
    } else {
      this.finishLineGfx.setVisible(false);
    }
  }

  private handleCollisionFeedback(
    type: 'none' | 'bump' | 'crash',
    impactXOffsetM: number,
    impactLane: number,
    reason: 'collision' | 'wheelie_flip' | 'none'
  ): void {
    if (type === 'crash') {
      audioEngine.playCrash();
      this.cameras.main.shake(280, 0.014);
      const speedSurge = Math.min(68, Math.max(0, (this.player.speedKmh - 36) * 0.42));
      const baseX = this.policePhase === 'chasing' ? 645 + speedSurge * 0.42 : PLAYER_BASE_X + speedSurge;
      const impactX = baseX + impactXOffsetM * PIXELS_PER_METER + 140;
      const impactY = LANE_Y[0] + impactLane * LANE_SPACING - 10;
      this.emitCrashSparks(impactX, impactY, impactLane, 28);
      this.calloutText = reason === 'wheelie_flip' ? 'انقلبت!' : 'حادث!';
      this.calloutTimer = 1.6;
    } else if (type === 'bump') {
      this.cameras.main.shake(90, 0.004);
    }
  }

  private finishRace(): void {
    this.mode = 'ended';
    audioEngine.stopRemoteEngines();
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();
    audioEngine.stopEngine(true);
    audioEngine.playVictory();
    this.emitHud();

    const placement = computeRacePlacement(this.player.distanceM, this.aiRacers);
    const placeReward = [500, 320, 200, 120][placement - 1] ?? 120;
    const wheelieBonus = Math.round(this.player.wheelieScore);
    const dinarsEarned = placeReward + Math.round(wheelieBonus * 0.25);

    this.callbacks.onRunFinished({
      placement,
      totalRacers: this.aiRacers.length + 1,
      bikeId: this.bikeId,
      distanceM: this.activeRaceLengthM,
      raceLengthM: this.activeRaceLengthM,
      timeSec: Number(this.runElapsedSec.toFixed(1)),
      topSpeedKmh: this.player.topSpeedKmh,
      wheelieScore: wheelieBonus,
      dinarsEarned,
      isNewBest: false,
    });
  }

  private emitHud(): void {
    const stats = computeBikeStats(this.bikeId, this.upgrades);
    let position = 1;
    let totalRacers = 1;
    const raceLen = this.activeRaceLengthM;

    if (this.raceMode === 'multiplayer') {
      totalRacers = 1 + this.remoteRigs.size;
      let ahead = 0;
      for (const remote of this.mpRemotes) {
        if (!remote.arrested && remote.distanceM > this.player.distanceM) ahead++;
      }
      position = ahead + 1;
    } else {
      totalRacers = this.aiRacers.length + 1;
      position = computeRacePlacement(this.player.distanceM, this.aiRacers);
    }

    const callout =
      this.calloutTimer > 0
        ? this.calloutText
        : this.player.isBurnout
          ? 'BURNOUT!'
          : this.player.isWheelie
            ? 'WHEELIE!'
            : '';

    const policeActive =
      this.policePhase === 'chasing' ||
      this.policePhase === 'arresting' ||
      this.policePhase === 'arrested';
    const distM = this.chaseState ? Math.max(0, Math.round(this.chaseState.nearestPoliceDistM)) : undefined;

    this.callbacks.onHudUpdate({
      speedKmh: this.player.speedKmh,
      maxDialKmh: stats.maxDialKmh,
      rpmRatio: Math.min(1, Math.max(0.12, this.player.speedKmh / stats.maxSpeedKmh)),
      distanceM: Math.min(raceLen, Math.round(this.player.distanceM)),
      raceLengthM: raceLen,
      position,
      totalRacers,
      timeSec: this.runElapsedSec,
      isWheelie: this.player.isWheelie,
      wheelieScore: Math.round(this.player.wheelieScore),
      calloutText: callout,
      isPoliceChase: policeActive,
      policeEventPhase: this.policePhase,
      policeDistanceM: distM,
      policeAlertActive:
        this.policePhase === 'siren_incoming' ||
        (policeActive && ((distM ?? 99) <= POLICE_ALERT_RANGE_M || this.policePhase !== 'chasing')),
      sirenMuted: !audioEngine.isSirenEnabled(),
      isCrashed: this.playerCrash.active,
      arrestPhase: this.chaseState?.arrestPhase ?? 'none',
      timesArrested: this.chaseState?.timesArrested ?? this.sessionArrestCount,
      noticeText: this.noticeTimer > 0 ? this.noticeText : '',
    });
  }
}

export class FxMotoPhaserController {
  private game: Phaser.Game;
  private highwayScene: HighwayScene;

  constructor(parent: HTMLElement, callbacks: GameControllerCallbacks) {
    const preload = new PreloadScene(callbacks);
    this.highwayScene = new HighwayScene(callbacks);

    this.game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent,
      width: GAME_WIDTH,
      height: GAME_HEIGHT,
      backgroundColor: '#0B1218',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      fps: {
        target: 120,
        smoothStep: false,
        forceSetTimeOut: false,
      },
      scene: [preload, this.highwayScene],
    });
  }

  public getDebugStats(): DebugStats {
    return this.highwayScene.getDebugStats();
  }

  public enterShowcase(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    this.highwayScene.enterShowcase(bikeId, riderStyle, customization);
  }

  public setShowcaseHeadlight(on: boolean): void {
    this.highwayScene.setShowcaseHeadlight(on);
  }

  public enterGarage(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    customization?: BikeCustomization
  ): void {
    this.highwayScene.enterGarage(bikeId, riderStyle, customization);
  }

  public startRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    timesArrestedInSession = 0,
    releaseMessage = '',
    customization?: BikeCustomization
  ): void {
    this.highwayScene.startNewRace(
      bikeId,
      riderStyle,
      upgrades,
      timesArrestedInSession,
      releaseMessage,
      customization
    );
  }

  public startTestRide(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    customization?: BikeCustomization
  ): void {
    this.highwayScene.startTestRide(bikeId, riderStyle, upgrades, customization);
  }

  public setSirenEnabled(enabled: boolean): void {
    this.highwayScene.setSirenEnabled(enabled);
  }

  public showRaceNotice(text: string, durationSec = 3.2): void {
    this.highwayScene.showRaceNotice(text, durationSec);
  }

  public startMultiplayerRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    raceStart: RaceStartPayload,
    localPlayerId: string,
    timesArrestedInSession = 0,
    customization?: BikeCustomization
  ): void {
    this.highwayScene.startMultiplayerRace(
      bikeId,
      riderStyle,
      upgrades,
      raceStart,
      localPlayerId,
      timesArrestedInSession,
      customization
    );
  }

  public endMultiplayerRace(): void {
    this.highwayScene.endMultiplayerRace();
  }

  public setPaused(paused: boolean): void {
    this.highwayScene.setPaused(paused);
  }

  public setOrientationPaused(paused: boolean): void {
    this.highwayScene.setOrientationPaused(paused);
  }

  public setForceTrafficVan(enabled: boolean): void {
    this.highwayScene.setForceTrafficVan(enabled);
  }

  public setShowAnchors(enabled: boolean): void {
    this.highwayScene.setShowAnchors(enabled);
  }

  public setLowQuality(enabled: boolean): void {
    this.highwayScene.setLowQuality(enabled);
  }

  public setHelmetEnabled(enabled: boolean): void {
    this.highwayScene.setHelmetEnabled(enabled);
  }

  public getLastPlayerHandErrorPx(): number {
    return this.highwayScene.getLastPlayerHandErrorPx();
  }

  public setTouchControl(control: keyof InputState, active: boolean): void {
    this.highwayScene.setTouchControl(control, active);
  }

  public setAnalogControl(
    patch: Partial<Pick<InputState, 'throttle' | 'brakePressure' | 'steerAxis' | 'wheelieHeld'>>
  ): void {
    this.highwayScene.setAnalogControl(patch);
  }

  public destroy(): void {
    audioEngine.stopRemoteEngines();
    audioEngine.stopSiren();
    audioEngine.stopTrafficVanAudio();
    audioEngine.stopEngine(false);
    this.game.destroy(true);
  }
}
