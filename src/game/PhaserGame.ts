import Phaser from 'phaser';
import { audioEngine } from './audio';
import { computeEnvironmentState } from './environment';
import {
  computeBikeStats,
  computeRacePlacement,
  createAiRacers,
  createInitialPlayerRaceState,
  RACE_LENGTH_M,
  stepAiRacers,
  stepPlayerRacePhysics,
} from './physics';
import { generateAllGameTextures } from './textures';
import type {
  AiRacer,
  BikeModelId,
  HudSnapshot,
  InputState,
  PlayerRaceState,
  RiderStyleId,
  RunSummary,
  UpgradeLevels,
} from './types';
import { multiplayerClient } from '../multiplayer/client';
import type { RaceStartPayload } from '../multiplayer/protocol';
import type { DecodedRemoteRacer } from '../multiplayer/sync';

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

// 4-lane zoomed-in highway (y = 408..720)
const LANE_Y = [458, 530, 602, 674];
const LANE_SPACING = 72;
const PIXELS_PER_METER = 24;
const PLAYER_BASE_X = 240;

// Zoomed-in motorcycle scale so player bike + rider occupy ~35-42% of screen width (~450-510px)
const RACE_CHASSIS_SCALE = 0.78;
const WHEEL_PNG_RADIUS_PX = 49;

interface BikeRigGeometry {
  chassisKey: string;
  wheelKey: string;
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
    wheelKey: 'wheel_tmax',
    rearX: 99,
    rearY: 244,
    rearRadius: 79,
    frontX: 555,
    frontY: 247,
    frontRadius: 77,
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
    wheelKey: 'wheel_driver',
    rearX: 107,
    rearY: 246,
    rearRadius: 84,
    frontX: 487,
    frontY: 247,
    frontRadius: 85,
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
    wheelKey: 'wheel_driver',
    rearX: 95,
    rearY: 251,
    rearRadius: 79,
    frontX: 474,
    frontY: 256,
    frontRadius: 78,
    seatX: 202,
    seatY: 90,
    headlightX: 444,
    headlightY: 118,
    tailX: 44,
    tailY: 96,
    riderLeanDeg: -5.5,
    riderScaleMult: 1.06,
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

const RIDER_RIG_SPECS: Record<RiderStyleId, RiderRigGeometry> = {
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

interface BikeVisualRig {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  headlightBeam: Phaser.GameObjects.Triangle;
  headlightPool: Phaser.GameObjects.Image;
  taillightGlow: Phaser.GameObjects.Image;
  rearWheel: Phaser.GameObjects.Image;
  frontWheel: Phaser.GameObjects.Image;
  rearCaliper: Phaser.GameObjects.Image;
  frontCaliper: Phaser.GameObjects.Image;
  chassis: Phaser.GameObjects.Image;
  rider: Phaser.GameObjects.Image;
  bikeId: BikeModelId;
  riderStyle: RiderStyleId;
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
  x: number;
  y: number;
  len: number;
  speedMult: number;
  alpha: number;
}

export interface GameControllerCallbacks {
  onLoadProgress: (progress: number) => void;
  onReady: () => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunFinished: (summary: RunSummary) => void;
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

    this.load.image('wheel_tmax', '/assets/sprites/wheel_tmax.png');
    this.load.image('wheel_driver', '/assets/sprites/wheel_driver.png');

    this.load.image('rider_track_blue', '/assets/sprites/rider_track_blue.png');
    this.load.image('rider_track_black', '/assets/sprites/rider_track_black.png');
    this.load.image('rider_red_racing', '/assets/sprites/rider_red_racing.png');

    this.load.image('standing_track_blue', '/assets/sprites/standing_track_blue.png');
    this.load.image('standing_track_black', '/assets/sprites/standing_track_black.png');
    this.load.image('standing_vest_blue', '/assets/sprites/standing_vest_blue.png');
  }

  public create(): void {
    this.callbacks.onLoadProgress(0.88);
    generateAllGameTextures(this);
    this.callbacks.onLoadProgress(1);
    this.scene.start('HighwayScene');
  }
}

class HighwayScene extends Phaser.Scene {
  private callbacks: GameControllerCallbacks;
  private mode: 'showcase' | 'garage' | 'playing' | 'paused' | 'ended' = 'showcase';
  private bikeId: BikeModelId = 'driver_rr';
  private riderStyle: RiderStyleId = 'track_blue';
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
  private maqamMonument!: Phaser.GameObjects.Image;
  private forestTile!: Phaser.GameObjects.TileSprite;
  private ruralTile!: Phaser.GameObjects.TileSprite;
  private modernTile!: Phaser.GameObjects.TileSprite;

  // Roadside Infrastructure, Streetlamps & 4-Lane Asphalt
  private barrierTile!: Phaser.GameObjects.TileSprite;
  private streetlampTile!: Phaser.GameObjects.TileSprite;
  private streetlampGlows: Phaser.GameObjects.Image[] = [];
  private highwayTile!: Phaser.GameObjects.TileSprite;
  private roadAmbientOverlay!: Phaser.GameObjects.Rectangle;
  private skyAmbientOverlay!: Phaser.GameObjects.Rectangle;
  private speedLinesGfx!: Phaser.GameObjects.Graphics;
  private speedLines: SpeedLine[] = [];
  private finishLineGfx!: Phaser.GameObjects.Graphics;

  // Indoors Home Garage Room + Dark Spotlight Showroom Garage
  private homeGarageBg!: Phaser.GameObjects.Image;
  private garageBackdrop!: Phaser.GameObjects.Graphics;
  private garageStudioLabel!: Phaser.GameObjects.Text;
  private garageRider!: Phaser.GameObjects.Image;

  // Pooled Tire Burnout Smoke & Skid Marks (zero per-frame allocations)
  private smokePool: BurnoutSmokeParticle[] = [];
  private skidPool: BurnoutSkidMark[] = [];
  private smokeCursor = 0;
  private skidCursor = 0;
  private burnoutEmitAccum = 0;

  // Bike rigs
  private playerRig!: BikeVisualRig;
  private aiRigs = new Map<number, BikeVisualRig>();
  private remoteRigs = new Map<
    string,
    { rig: BikeVisualRig; label: Phaser.GameObjects.Text }
  >();

  // Simulation state
  private raceMode: 'single' | 'multiplayer' = 'single';
  private mpRaceLengthM = RACE_LENGTH_M;
  private mpPlayerId = '';
  private mpRemotes: DecodedRemoteRacer[] = [];
  private mpFinishNotified = false;
  private mpMenuOpen = false;
  private player: PlayerRaceState = createInitialPlayerRaceState();
  private aiRacers: AiRacer[] = [];
  private runElapsedSec = 0;
  private hudEmitTimer = 0;
  private scrollMeters = 0;
  private monumentWorldX = 960;
  private calloutText = '';
  private calloutTimer = 0;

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
    for (let i = 0; i < 12; i++) {
      this.speedLines.push({
        x: (i * 150) % GAME_WIDTH,
        y: 65 + ((i * 47) % 240),
        len: 95 + (i % 4) * 50,
        speedMult: 0.95 + (i % 3) * 0.25,
        alpha: 0.18 + (i % 3) * 0.1,
      });
    }
  }

  public create(): void {
    this.buildScenery();
    this.buildHomeAndGarageLayers();
    this.buildBurnoutPools();
    this.playerRig = this.createBikeRig(this.bikeId, this.riderStyle);
    this.bindKeyboardListeners();
    audioEngine.installGestureUnlocker();
    audioEngine.preloadAllAssets();
    this.enterShowcase(this.bikeId, this.riderStyle);
    this.callbacks.onReady();
  }

  private buildScenery(): void {
    // 1. Stacked Sky Layers for Continuous Day -> Afternoon -> Sunset -> Twilight -> Night transitions
    this.skyDay = this.add.image(0, 0, 'sky_day').setOrigin(0, 0).setDepth(0);
    this.skySunset = this.add.image(0, 0, 'sky_sunset').setOrigin(0, 0).setDepth(0.2).setAlpha(0);
    this.skyTwilight = this.add.image(0, 0, 'sky_twilight').setOrigin(0, 0).setDepth(0.4).setAlpha(0);
    this.skyNight = this.add.image(0, 0, 'sky_night').setOrigin(0, 0).setDepth(0.6).setAlpha(0);

    // 2. Night Stars & Moon + Daytime Sun Glow + Atmospheric Clouds
    this.moonStars = this.add.image(0, 0, 'moon_stars').setOrigin(0, 0).setDepth(0.8).setAlpha(0);
    this.sunGlow = this.add.image(155, 110, 'sun_glow').setDepth(1.0);
    this.cloudTile = this.add
      .tileSprite(0, 74, GAME_WIDTH, 160, 'cloud_layer_hd')
      .setOrigin(0, 0)
      .setDepth(1.4);

    // 3. Algerian Environment Parallax Zones (y = 200..408)
    this.coastalTile = this.add
      .tileSprite(0, 240, GAME_WIDTH, 170, 'zone_sea_coastal')
      .setOrigin(0, 0)
      .setDepth(2.0);

    this.algiersTile = this.add
      .tileSprite(0, 200, GAME_WIDTH, 210, 'zone_algiers_skyline')
      .setOrigin(0, 0)
      .setDepth(2.2)
      .setAlpha(0);

    this.algiersLightsTile = this.add
      .tileSprite(0, 200, GAME_WIDTH, 210, 'zone_algiers_lights')
      .setOrigin(0, 0)
      .setDepth(2.3)
      .setAlpha(0);

    this.maqamMonument = this.add
      .image(960, 404, 'maqam_echahid_hd')
      .setOrigin(0.5, 1)
      .setScale(0.95)
      .setDepth(2.4);

    this.forestTile = this.add
      .tileSprite(0, 192, GAME_WIDTH, 220, 'zone_mountains_forest')
      .setOrigin(0, 0)
      .setDepth(2.6)
      .setAlpha(0);

    this.ruralTile = this.add
      .tileSprite(0, 212, GAME_WIDTH, 200, 'zone_rural_countryside')
      .setOrigin(0, 0)
      .setDepth(2.7)
      .setAlpha(0);

    this.modernTile = this.add
      .tileSprite(0, 192, GAME_WIDTH, 220, 'zone_modern_highway')
      .setOrigin(0, 0)
      .setDepth(2.8)
      .setAlpha(0);

    // Sky ambient tint for sunset/night depth
    this.skyAmbientOverlay = this.add
      .rectangle(0, 0, GAME_WIDTH, 412, 0x050b18, 0)
      .setOrigin(0, 0)
      .setDepth(3.1);

    // 4. Wind / Speed Streak Lines
    this.speedLinesGfx = this.add.graphics().setDepth(3.4);

    // 5. Highway Streetlight Poles + Concrete/Steel Guardrail Barrier
    this.streetlampTile = this.add
      .tileSprite(0, 180, GAME_WIDTH, 230, 'streetlamp_tile')
      .setOrigin(0, 0)
      .setDepth(3.6);

    this.barrierTile = this.add
      .tileSprite(0, 368, GAME_WIDTH, 48, 'roadside_barrier_hd')
      .setOrigin(0, 0)
      .setDepth(4.0);

    // 6. Wide 4-Lane Zoomed Textured Asphalt Highway (y = 408..720)
    this.highwayTile = this.add
      .tileSprite(0, 408, GAME_WIDTH, 312, 'highway_4lane')
      .setOrigin(0, 0)
      .setDepth(5.0);

    // Subtle night darkening over the asphalt so headlights & streetlamps pop brightly
    this.roadAmbientOverlay = this.add
      .rectangle(0, 408, GAME_WIDTH, 312, 0x030712, 0)
      .setOrigin(0, 0)
      .setDepth(5.5);

    // Streetlight illumination cones pooled along highway median (active from dusk into night)
    for (let i = 0; i < 4; i++) {
      const glow = this.add
        .image(i * 320, 200, 'streetlamp_glow')
        .setOrigin(0.5, 0)
        .setDepth(6.0)
        .setAlpha(0);
      this.streetlampGlows.push(glow);
    }

    // 7. Checkered Asphalt Finish Line strip
    this.finishLineGfx = this.add.graphics().setDepth(6.5).setVisible(false);
    for (let row = 0; row < 15; row++) {
      for (let col = 0; col < 2; col++) {
        this.finishLineGfx.fillStyle((row + col) % 2 === 0 ? 0xffffff : 0x111827, 0.95);
        this.finishLineGfx.fillRect(col * 18, row * 20, 18, 20);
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
      .text(910, 164, 'FX HAMZA\nALGIERS GARAGE', {
        fontFamily: "'Barlow Condensed', sans-serif",
        fontSize: '23px',
        fontStyle: 'bold italic',
        color: '#F87171',
        align: 'center',
      })
      .setOrigin(0.5, 0.5)
      .setAlpha(0.82)
      .setDepth(41)
      .setVisible(false);

    const standingSpec = RIDER_RIG_SPECS[this.riderStyle];
    this.garageRider = this.add
      .image(850, 558, standingSpec.standingKey)
      .setOrigin(0.5, 1)
      .setScale(0.86)
      .setDepth(51)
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
  }

  private clearBurnoutPools(): void {
    this.burnoutEmitAccum = 0;
    for (const p of this.smokePool) {
      p.active = false;
      p.sprite.setVisible(false);
    }
    for (const s of this.skidPool) {
      s.active = false;
      s.sprite.setVisible(false);
    }
  }

  private emitBurnoutSmoke(
    rearGroundX: number,
    groundY: number,
    lanePos: number,
    intensity: number,
    speedMps: number
  ): void {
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
  }

  private createBikeRig(bikeId: BikeModelId, riderStyle: RiderStyleId): BikeVisualRig {
    const shadow = this.add.ellipse(0, 0, 380, 38, 0x05070a, 0.54).setDepth(14);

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

    const rearWheel = this.add.image(0, 0, 'wheel_driver').setOrigin(0.5, 0.5);
    const frontWheel = this.add.image(250, 0, 'wheel_driver').setOrigin(0.5, 0.5);
    const rearCaliper = this.add.image(0, 0, 'wheel_caliper').setOrigin(0.5, 0.5);
    const frontCaliper = this.add.image(250, 0, 'wheel_caliper').setOrigin(0.5, 0.5);
    const chassis = this.add.image(0, 0, 'chassis_driver_rr').setOrigin(0, 0).setScale(RACE_CHASSIS_SCALE);
    const taillightGlow = this.add.image(0, 0, 'taillight_glow').setOrigin(0.5, 0.5).setAlpha(0);
    const rider = this.add.image(0, 0, 'rider_track_blue');

    container.add([rearWheel, frontWheel, rearCaliper, frontCaliper, chassis, taillightGlow, rider]);

    const rig: BikeVisualRig = {
      container,
      shadow,
      headlightBeam,
      headlightPool,
      taillightGlow,
      rearWheel,
      frontWheel,
      rearCaliper,
      frontCaliper,
      chassis,
      rider,
      bikeId,
      riderStyle,
    };
    this.updateRigAppearance(rig, bikeId, riderStyle);
    return rig;
  }

  private updateRigAppearance(rig: BikeVisualRig, bikeId: BikeModelId, riderStyle: RiderStyleId): void {
    rig.bikeId = bikeId;
    rig.riderStyle = riderStyle;

    const spec = BIKE_RIG_SPECS[bikeId];
    const riderSpec = RIDER_RIG_SPECS[riderStyle];
    const s = RACE_CHASSIS_SCALE;

    rig.rearWheel.setTexture(spec.wheelKey);
    rig.frontWheel.setTexture(spec.wheelKey);
    rig.chassis.setTexture(spec.chassisKey).setOrigin(0, 0).setScale(s);
    rig.rider
      .setTexture(riderSpec.mountedKey)
      .setOrigin(riderSpec.hipX / riderSpec.width, riderSpec.hipY / riderSpec.height)
      .setScale(s * spec.riderScaleMult);

    rig.rearWheel.setPosition(0, 0).setScale((spec.rearRadius / WHEEL_PNG_RADIUS_PX) * s);
    rig.frontWheel
      .setPosition((spec.frontX - spec.rearX) * s, (spec.frontY - spec.rearY) * s)
      .setScale((spec.frontRadius / WHEEL_PNG_RADIUS_PX) * s);

    const rearCalScale = (spec.rearRadius / 38) * s * 0.92;
    const frontCalScale = (spec.frontRadius / 38) * s * 0.92;
    rig.rearCaliper.setPosition(0, 0).setScale(rearCalScale);
    rig.frontCaliper
      .setPosition((spec.frontX - spec.rearX) * s, (spec.frontY - spec.rearY) * s)
      .setScale(frontCalScale);

    rig.chassis.setPosition(-spec.rearX * s, -spec.rearY * s);
    rig.taillightGlow.setPosition((spec.tailX - spec.rearX) * s, (spec.tailY - spec.rearY) * s);

    rig.rider
      .setPosition((spec.seatX - spec.rearX) * s, (spec.seatY - spec.rearY) * s)
      .setAngle(spec.riderLeanDeg);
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
    rearWheelSpinRad = wheelSpinRad
  ): void {
    const spec = BIKE_RIG_SPECS[rig.bikeId];
    const s = RACE_CHASSIS_SCALE;
    const laneY = LANE_Y[0] + lanePos * LANE_SPACING;
    const rearRadiusPx = spec.rearRadius * s * rigScale;
    const groundY = laneY + 18;
    const axleY = groundY - rearRadiusPx;
    const totalAngleDeg = -wheelieAngle - leanPitch;
    const isWheelie = wheelieAngle >= 14;

    rig.container.setScale(rigScale);
    rig.container.setPosition(screenX, axleY + suspensionOffset * 0.55 * rigScale);
    rig.container.setAngle(totalAngleDeg);
    rig.container.setDepth(20 + lanePos * 8 + depthOffset);

    rig.rearWheel.rotation = rearWheelSpinRad;
    rig.frontWheel.rotation = wheelSpinRad;

    // Suspension bounce compresses sprung body/rider while wheels stay planted on road
    rig.chassis.y = -spec.rearY * s + suspensionOffset * 0.42;
    rig.taillightGlow.y = (spec.tailY - spec.rearY) * s + suspensionOffset * 0.42;
    rig.rider.y = (spec.seatY - spec.rearY) * s + suspensionOffset * 0.72;

    const speedTuckDeg = Math.max(0, Math.min(4.8, (speedKmh - 70) * 0.04));
    const wheelieCounterDeg = wheelieAngle * 0.22;
    const steerBodyTilt = steerDeg * 0.06;
    rig.rider.setAngle(spec.riderLeanDeg - speedTuckDeg + wheelieCounterDeg + steerBodyTilt);

    // Brake light flares bright red on braking & glows softly at night
    const tailAlpha = isBraking ? 0.95 : Math.max(0, (headlightIntensity - 0.35) * 0.65);
    rig.taillightGlow.setAlpha(tailAlpha);

    // Crisp grounded bike shadow shifting subtly with wheelie & lane steering
    const centerDx = ((spec.frontX - spec.rearX) * s * rigScale) * 0.5;
    rig.shadow.setPosition(screenX + centerDx - wheelieAngle * 0.9, groundY + 2 + steerDeg * 0.08);
    rig.shadow.setScale(Math.max(0.68, rigScale * (1 - wheelieAngle * 0.0055)), rigScale);
    rig.shadow.setDepth(14 + lanePos * 8 + depthOffset);

    // Headlight beam + asphalt pool strengthen continuously as twilight/night falls
    const hlRelX = (spec.headlightX - spec.rearX) * s * rigScale;
    const hlRelY = (spec.headlightY - spec.rearY) * s * rigScale;
    const rad = Phaser.Math.DegToRad(totalAngleDeg);
    const hlX = screenX + Math.cos(rad) * hlRelX - Math.sin(rad) * hlRelY;
    const hlY = axleY + Math.sin(rad) * hlRelX + Math.cos(rad) * hlRelY;
    rig.headlightBeam.setPosition(hlX, hlY);
    rig.headlightBeam.setAngle(totalAngleDeg + 7);
    rig.headlightBeam.setAlpha((isWheelie ? 0.14 : 0.08) + headlightIntensity * 0.42);
    rig.headlightBeam.setDepth(16 + lanePos * 8 + depthOffset);

    rig.headlightPool.setPosition(screenX + centerDx * 2.05, groundY - 8);
    rig.headlightPool.setScale(rigScale * (isWheelie ? 0.65 : 1.05));
    rig.headlightPool.setAlpha(isWheelie ? headlightIntensity * 0.25 : Math.max(0, headlightIntensity - 0.18) * 0.85);
    rig.headlightPool.setDepth(14.5 + lanePos * 8 + depthOffset);
  }

  private bindKeyboardListeners(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      this.keyInput[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keyInput[e.code] = false;
    };
    const clearKeys = () => {
      this.keyInput = {};
      this.clearTouchInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearKeys();
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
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

  private clearAiRigs(): void {
    for (const rig of this.aiRigs.values()) {
      rig.container.destroy();
      rig.shadow.destroy();
      rig.headlightBeam.destroy();
      rig.headlightPool.destroy();
    }
    this.aiRigs.clear();

    for (const item of this.remoteRigs.values()) {
      item.rig.container.destroy();
      item.rig.shadow.destroy();
      item.rig.headlightBeam.destroy();
      item.rig.headlightPool.destroy();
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
    this.maqamMonument.setVisible(visible);
    this.forestTile.setVisible(visible);
    this.ruralTile.setVisible(visible);
    this.modernTile.setVisible(visible);
    this.skyAmbientOverlay.setVisible(visible);
    this.speedLinesGfx.setVisible(visible);
    this.streetlampTile.setVisible(visible);
    this.barrierTile.setVisible(visible);
    this.highwayTile.setVisible(visible);
    this.roadAmbientOverlay.setVisible(visible);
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
    const showcaseScale = 1.15;
    const effective = RACE_CHASSIS_SCALE * showcaseScale;
    const rearRadiusPx = spec.rearRadius * effective;
    const centerDx = ((spec.frontX - spec.rearX) * effective) * 0.5;
    const groundY = 582;
    const bikeScreenX = 505 - centerDx;
    const axleY = groundY - rearRadiusPx;

    this.playerRig.container.setScale(showcaseScale);
    this.playerRig.container.setPosition(bikeScreenX, axleY);
    this.playerRig.container.setAngle(0);
    this.playerRig.container.setDepth(50);
    this.playerRig.rearWheel.rotation = 0;
    this.playerRig.frontWheel.rotation = 0;
    this.playerRig.chassis.y = -spec.rearY * RACE_CHASSIS_SCALE;

    this.playerRig.shadow
      .setPosition(bikeScreenX + centerDx, groundY + 4)
      .setScale(showcaseScale * 1.06, showcaseScale)
      .setDepth(45)
      .setVisible(true);

    const hlX = bikeScreenX + (spec.headlightX - spec.rearX) * effective;
    const hlY = axleY + (spec.headlightY - spec.rearY) * effective;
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
    this.playerRig.rider.setVisible(false);
  }

  public enterShowcase(bikeId: BikeModelId, riderStyle: RiderStyleId): void {
    const wasActiveRace = this.mode === 'playing' || this.mode === 'paused';
    this.mode = 'showcase';
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.cameras.main.setBackgroundColor(0x1b2028);
    this.setWorldVisible(false);
    this.homeGarageBg.setVisible(true);
    this.garageBackdrop.setVisible(false);
    this.garageStudioLabel.setVisible(false);
    this.garageRider.setVisible(false);
    this.finishLineGfx.setVisible(false);
    this.clearAiRigs();
    this.clearBurnoutPools();

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle);
    this.player = createInitialPlayerRaceState();
    this.applyShowcasePose();

    audioEngine.stopRemoteEngines();
    audioEngine.stopEngine(wasActiveRace);
  }

  public enterGarage(bikeId: BikeModelId, riderStyle: RiderStyleId): void {
    const wasActiveRace = this.mode === 'playing' || this.mode === 'paused';
    this.mode = 'garage';
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.cameras.main.setBackgroundColor(0x090c11);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.finishLineGfx.setVisible(false);
    this.setWorldVisible(false);
    this.homeGarageBg.setVisible(false);
    this.garageBackdrop.setVisible(true);
    this.garageStudioLabel.setVisible(true);

    const standingSpec = RIDER_RIG_SPECS[riderStyle];
    this.garageRider.setTexture(standingSpec.standingKey).setVisible(true);

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle);
    const garageScale = 0.88;
    const spec = BIKE_RIG_SPECS[bikeId];
    const rearRadiusPx = spec.rearRadius * RACE_CHASSIS_SCALE * garageScale;
    const centerDx = ((spec.frontX - spec.rearX) * RACE_CHASSIS_SCALE * garageScale) * 0.5;
    this.playerRig.container.setScale(garageScale);
    this.playerRig.container.setPosition(578 - centerDx, 548 - rearRadiusPx);
    this.playerRig.container.setAngle(0);
    this.playerRig.container.setDepth(50);
    this.playerRig.rearWheel.rotation = 0;
    this.playerRig.frontWheel.rotation = 0;
    this.playerRig.chassis.y = -spec.rearY * RACE_CHASSIS_SCALE;

    this.playerRig.shadow
      .setPosition(578, 550)
      .setScale(garageScale, garageScale)
      .setDepth(45)
      .setVisible(true);
    this.playerRig.headlightBeam.setVisible(false);
    this.playerRig.headlightPool.setVisible(false);
    this.playerRig.taillightGlow.setAlpha(0);
    this.playerRig.rider.setVisible(false);

    audioEngine.stopEngine(wasActiveRace);
  }

  public startNewRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels
  ): void {
    this.raceMode = 'single';
    this.mpRaceLengthM = RACE_LENGTH_M;
    this.mpFinishNotified = false;
    this.mpMenuOpen = false;
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.upgrades = { ...upgrades };
    this.cameras.main.setBackgroundColor(0x1349b2);
    this.setWorldVisible(true);
    this.homeGarageBg.setVisible(false);
    this.garageBackdrop.setVisible(false);
    this.garageStudioLabel.setVisible(false);
    this.garageRider.setVisible(false);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.clearAllInputs();
    audioEngine.stopRemoteEngines();

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle);
    this.playerRig.container.setScale(1.0);
    this.playerRig.shadow.setVisible(true);
    this.playerRig.headlightBeam.setVisible(true);
    this.playerRig.headlightPool.setVisible(true);
    this.playerRig.rider.setVisible(true);

    this.player = createInitialPlayerRaceState();
    this.aiRacers = createAiRacers(bikeId);
    for (const r of this.aiRacers) {
      this.aiRigs.set(r.id, this.createBikeRig(r.bikeId, r.riderStyle));
    }

    this.runElapsedSec = 0;
    this.hudEmitTimer = 0;
    this.scrollMeters = 0;
    this.monumentWorldX = 960;
    this.calloutText = 'GO!';
    this.calloutTimer = 1.0;
    this.mode = 'playing';

    audioEngine.startEngine(bikeId);
    this.emitHud();
  }

  public startMultiplayerRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    raceStart: RaceStartPayload,
    localPlayerId: string
  ): void {
    this.raceMode = 'multiplayer';
    this.mpRaceLengthM = raceStart.raceLengthM || RACE_LENGTH_M;
    this.mpPlayerId = localPlayerId;
    this.mpFinishNotified = false;
    this.mpMenuOpen = false;
    this.bikeId = bikeId;
    this.riderStyle = riderStyle;
    this.upgrades = { ...upgrades };
    this.cameras.main.setBackgroundColor(0x1349b2);
    this.setWorldVisible(true);
    this.homeGarageBg.setVisible(false);
    this.garageBackdrop.setVisible(false);
    this.garageStudioLabel.setVisible(false);
    this.garageRider.setVisible(false);
    this.clearAiRigs();
    this.clearBurnoutPools();
    this.clearAllInputs();

    this.updateRigAppearance(this.playerRig, bikeId, riderStyle);
    this.playerRig.container.setScale(1.0);
    this.playerRig.shadow.setVisible(true);
    this.playerRig.headlightBeam.setVisible(true);
    this.playerRig.headlightPool.setVisible(true);
    this.playerRig.rider.setVisible(true);

    this.player = createInitialPlayerRaceState();
    const localSlot = raceStart.players.find((p) => p.playerId === localPlayerId);
    this.player.lanePos = localSlot ? Math.max(0, Math.min(3, localSlot.laneSlot)) : 2;
    this.player.speedMps = 4;
    this.player.speedKmh = 14;

    this.aiRacers = [];
    for (const p of raceStart.players) {
      if (p.playerId === localPlayerId) continue;
      const rig = this.createBikeRig(p.bikeId, p.riderStyle);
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

    this.runElapsedSec = 0;
    this.hudEmitTimer = 0;
    this.scrollMeters = 0;
    this.monumentWorldX = 960;
    this.calloutText = 'ONLINE GO!';
    this.calloutTimer = 1.2;
    this.mode = 'playing';

    audioEngine.startEngine(bikeId);
    this.emitHud();
  }

  public endMultiplayerRace(): void {
    this.mode = 'ended';
    this.mpMenuOpen = false;
    audioEngine.stopRemoteEngines();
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
      audioEngine.setRacePaused(true);
    } else if (!paused && this.mode === 'paused') {
      this.mode = 'playing';
      this.clearAllInputs();
      audioEngine.startEngine(this.bikeId);
      audioEngine.setRacePaused(false);
    }
  }

  public update(_time: number, rawDeltaMs: number): void {
    const dt = Math.min(rawDeltaMs / 1000, 0.05);

    if (this.mode === 'garage' || this.mode === 'paused' || this.mode === 'ended') {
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
    stepPlayerRacePhysics(this.player, input, stats, dt);

    if (this.raceMode === 'single') {
      stepAiRacers(this.aiRacers, this.player, dt);
    } else {
      multiplayerClient.sendMotionUpdate(
        this.player,
        input.throttle ?? 0,
        input.brakePressure ?? 0
      );
      this.mpRemotes = multiplayerClient.getInterpolatedRemotes(dt);
      audioEngine.updateRemoteEngines(
        this.mpRemotes.map((r) => ({
          bikeId: r.bikeId,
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

    if (this.player.justTouchedDownStrength > 0) {
      audioEngine.playTouchdown(this.player.justTouchedDownStrength);
    }

    audioEngine.updateEngine({
      speedKmh: this.player.speedKmh,
      maxSpeedKmh: stats.maxSpeedKmh,
      throttle: Math.max(input.throttle ?? 0, this.player.throttleRamp * 0.85),
      brakePressure: Math.max(input.brakePressure ?? 0, this.player.brakeRamp),
      isWheelie: this.player.isWheelie,
      isBurnout: this.player.isBurnout,
      burnoutIntensity: this.player.burnoutIntensity,
      justTouchedDownStrength: this.player.justTouchedDownStrength,
      active: true,
    });

    this.scrollMeters = this.player.distanceM;
    this.renderHighwayWorld(dt);
    this.stepBurnoutPools(dt, this.player.speedMps);

    if (this.raceMode === 'single') {
      if (this.player.distanceM >= RACE_LENGTH_M) {
        this.finishRace();
        return;
      }
    } else if (this.player.distanceM >= this.mpRaceLengthM && !this.mpFinishNotified) {
      this.mpFinishNotified = true;
      this.calloutText = 'FINISHED!';
      this.calloutTimer = 4.0;
      multiplayerClient.notifyFinish(
        Number(this.runElapsedSec.toFixed(2)),
        this.player.topSpeedKmh,
        Math.round(this.player.wheelieScore)
      );
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updateShowcase(_dt: number): void {
    // Showcase sits cleanly inside the indoor garage room matching reference composition
    this.player.suspensionOffset = Math.sin(this.time.now * 0.003) * 0.5;
    this.playerRig.chassis.y =
      -BIKE_RIG_SPECS[this.bikeId].rearY * RACE_CHASSIS_SCALE + this.player.suspensionOffset * 0.4;
  }

  private renderHighwayWorld(dt: number): void {
    // Showcase always presents sunny Mediterranean Coastal + Algiers Maqam Echahid vista;
    // Active race transitions continuously across all 5 Algerian zones & Day -> Night cycle!
    const envDistance = this.mode === 'showcase' ? 280 : this.player.distanceM;
    const env = computeEnvironmentState(envDistance, RACE_LENGTH_M);

    // 1. Sky & Day/Night transitions
    this.skySunset.setAlpha(env.sunsetAlpha + env.afternoonFactor * 0.24);
    this.skyTwilight.setAlpha(env.twilightAlpha);
    this.skyNight.setAlpha(env.nightAlpha);
    this.moonStars.setAlpha(env.starAlpha);
    this.sunGlow.setY(env.sunY).setAlpha(env.sunAlpha);
    this.cloudTile.setAlpha(0.95 - env.nightAlpha * 0.65);
    this.cloudTile.tilePositionX += (12 + this.player.speedMps * 0.45) * dt;

    // 2. Parallax Algerian Landscape Zones
    const bgOffset = this.scrollMeters * (PIXELS_PER_METER * 0.22);
    const midOffset = this.scrollMeters * (PIXELS_PER_METER * 0.48);

    this.coastalTile.setAlpha(env.coastalAlpha).tilePositionX = bgOffset;
    this.algiersTile.setAlpha(env.algiersAlpha).tilePositionX = bgOffset * 1.08;
    this.algiersLightsTile
      .setAlpha(env.algiersAlpha * env.cityWindowIntensity)
      .tilePositionX = bgOffset * 1.08;
    this.forestTile.setAlpha(env.forestAlpha).tilePositionX = midOffset * 0.9;
    this.ruralTile.setAlpha(env.ruralAlpha).tilePositionX = midOffset * 0.85;
    this.modernTile.setAlpha(env.modernAlpha).tilePositionX = midOffset * 1.05;

    // Algiers Maqam Echahid passing across coastal/Algiers skyline vista
    this.monumentWorldX -= this.player.speedMps * 2.4 * dt;
    if (this.monumentWorldX < -180) {
      this.monumentWorldX = GAME_WIDTH + 440;
    }
    const maqamAlpha = Math.max(env.coastalAlpha * 0.85, env.algiersAlpha);
    this.maqamMonument.setX(this.monumentWorldX).setAlpha(maqamAlpha);

    // Subtle atmospheric dusk/night darkening
    this.skyAmbientOverlay.setAlpha(env.ambientDarkness * 0.72);
    this.roadAmbientOverlay.setAlpha(env.ambientDarkness);

    // 3. Roadside Guardrail, Streetlights & 4-Lane Asphalt Scrolling
    const roadPx = this.scrollMeters * PIXELS_PER_METER;
    this.barrierTile.tilePositionX = roadPx * 0.78;
    this.streetlampTile.tilePositionX = roadPx * 0.78;
    this.highwayTile.tilePositionX = roadPx;

    // Align warm streetlamp illumination cones with the scrolling streetlamp poles (every 320px at x=140, 460)
    const lampScroll = (roadPx * 0.78) % 320;
    for (let i = 0; i < this.streetlampGlows.length; i++) {
      let lx = i * 320 + 186 - lampScroll;
      if (lx < -160) lx += 1280;
      this.streetlampGlows[i]
        .setX(lx)
        .setAlpha(env.streetLightIntensity * (0.45 + env.modernAlpha * 0.35));
    }

    // 4. Wind / Speed Streak Lines
    this.speedLinesGfx.clear();
    const speedIntensity = Math.max(0, Math.min(1, (this.player.speedKmh - 60) / 100));
    if (speedIntensity > 0.05) {
      for (const line of this.speedLines) {
        line.x -= (340 + this.player.speedMps * 28) * line.speedMult * dt;
        if (line.x < -line.len - 40) {
          line.x = GAME_WIDTH + 40;
        }
        this.speedLinesGfx.fillStyle(0xffffff, line.alpha * speedIntensity);
        this.speedLinesGfx.fillRect(line.x, line.y, line.len, 2.5);
      }
    }

    // 5. Render Player Motorcycle & Rider (Zoomed-in in playing mode: ~35-42% screen width)
    const rigScale = 1.0;
    const speedSurge = Math.min(68, Math.max(0, (this.player.speedKmh - 36) * 0.42));
    const playerScreenX = PLAYER_BASE_X + speedSurge;

    this.positionBikeRig(
      this.playerRig,
      playerScreenX,
      this.player.lanePos,
      this.player.wheelSpinRad,
      this.player.wheelieAngle,
      this.player.leanPitch,
      this.player.suspensionOffset,
      2,
      this.player.speedKmh,
      env.headlightIntensity,
      this.player.isBraking,
      this.player.steerAngleDeg,
      rigScale,
      this.player.rearWheelSpinRad
    );

    if (this.player.isBurnout) {
      this.burnoutEmitAccum += dt * (26 + this.player.burnoutIntensity * 20);
      while (this.burnoutEmitAccum >= 1) {
        this.burnoutEmitAccum -= 1;
        const groundY = LANE_Y[0] + this.player.lanePos * LANE_SPACING + 18;
        this.emitBurnoutSmoke(
          playerScreenX,
          groundY,
          this.player.lanePos,
          this.player.burnoutIntensity,
          this.player.speedMps
        );
      }
    } else {
      this.burnoutEmitAccum = 0;
    }

    // 6. Position AI Rivals (singleplayer) or Synchronized Remote Players (multiplayer)
    if (this.raceMode === 'multiplayer' && this.mode === 'playing') {
      for (const remote of this.mpRemotes) {
        const entry = this.remoteRigs.get(remote.playerId);
        if (!entry) continue;
        const { rig, label } = entry;
        if (rig.bikeId !== remote.bikeId || rig.riderStyle !== remote.riderStyle) {
          this.updateRigAppearance(rig, remote.bikeId, remote.riderStyle);
        }
        const relX = playerScreenX + (remote.distanceM - this.player.distanceM) * PIXELS_PER_METER;
        const visible = relX > -460 && relX < GAME_WIDTH + 460;
        rig.container.setVisible(visible);
        rig.shadow.setVisible(visible);
        rig.headlightBeam.setVisible(visible);
        rig.headlightPool.setVisible(visible);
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
            remote.rearWheelSpinRad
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
        const relX = playerScreenX + (r.distanceM - this.player.distanceM) * PIXELS_PER_METER;
        const visible = relX > -460 && relX < GAME_WIDTH + 460;
        rig.container.setVisible(visible);
        rig.shadow.setVisible(visible);
        rig.headlightBeam.setVisible(visible);
        rig.headlightPool.setVisible(visible);
        if (visible) {
          this.positionBikeRig(
            rig,
            relX,
            r.lanePos,
            r.wheelSpinRad,
            r.wheelieAngle,
            1.5,
            Math.sin(r.suspensionPhase) * 1.3,
            0,
            r.speedMps * 3.6,
            env.headlightIntensity,
            false,
            0,
            rigScale
          );
        }
      }
    }

    // 7. Finish Line Checkered Strip
    if (this.mode === 'playing') {
      const targetLength = this.raceMode === 'multiplayer' ? this.mpRaceLengthM : RACE_LENGTH_M;
      const finishScreenX = playerScreenX + (targetLength - this.player.distanceM) * PIXELS_PER_METER;
      if (finishScreenX > -80 && finishScreenX < GAME_WIDTH + 80) {
        this.finishLineGfx.setVisible(true);
        this.finishLineGfx.setPosition(finishScreenX, 418);
      } else {
        this.finishLineGfx.setVisible(false);
      }
    }
  }

  private finishRace(): void {
    this.mode = 'ended';
    audioEngine.stopRemoteEngines();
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
      distanceM: RACE_LENGTH_M,
      raceLengthM: RACE_LENGTH_M,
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
    const raceLen = this.raceMode === 'multiplayer' ? this.mpRaceLengthM : RACE_LENGTH_M;

    if (this.raceMode === 'multiplayer') {
      totalRacers = 1 + this.remoteRigs.size;
      let ahead = 0;
      for (const remote of this.mpRemotes) {
        if (remote.distanceM > this.player.distanceM) ahead++;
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
      backgroundColor: '#1349B2',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      fps: {
        target: 60,
        forceSetTimeOut: false,
      },
      scene: [preload, this.highwayScene],
    });
  }

  public enterShowcase(bikeId: BikeModelId, riderStyle: RiderStyleId): void {
    this.highwayScene.enterShowcase(bikeId, riderStyle);
  }

  public setShowcaseHeadlight(on: boolean): void {
    this.highwayScene.setShowcaseHeadlight(on);
  }

  public enterGarage(bikeId: BikeModelId, riderStyle: RiderStyleId): void {
    this.highwayScene.enterGarage(bikeId, riderStyle);
  }

  public startRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels
  ): void {
    this.highwayScene.startNewRace(bikeId, riderStyle, upgrades);
  }

  public startMultiplayerRace(
    bikeId: BikeModelId,
    riderStyle: RiderStyleId,
    upgrades: UpgradeLevels,
    raceStart: RaceStartPayload,
    localPlayerId: string
  ): void {
    this.highwayScene.startMultiplayerRace(bikeId, riderStyle, upgrades, raceStart, localPlayerId);
  }

  public endMultiplayerRace(): void {
    this.highwayScene.endMultiplayerRace();
  }

  public setPaused(paused: boolean): void {
    this.highwayScene.setPaused(paused);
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
    audioEngine.stopEngine(false);
    this.game.destroy(true);
  }
}
