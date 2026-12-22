import { HIGHWAY_LANES } from './physics';
import type {
  AiRacer,
  ArrestPhase,
  BikeModelId,
  ChaseTrafficBike,
  CrashState,
  PlayerRaceState,
  PoliceVanState,
  RiderStyleId,
} from './types';

// Exact tuning constants for the Police random race event & collisions
export const POLICE_CHANCE = 0.30;
export const POLICE_TRIGGER_MIN_RATIO = 0.15;
export const POLICE_TRIGGER_MAX_RATIO = 0.70;
export const POLICE_SIREN_LEAD_SEC = 3.0;
export const POLICE_TOP_SPEED_KMH = 235;
export const POLICE_TOP_SPEED_MPS = POLICE_TOP_SPEED_KMH / 3.6;
export const POLICE_WHEEL_RADIUS_M = 0.34;
export const BUST_LOW_SPEED_KMH = 6;
export const BUST_LOW_SPEED_SEC = 1.2;
export const BUST_PROXIMITY_M = 10;
export const BUST_ESCAPE_SPEED_KMH = 200;
export const CRASH_REL_SPEED_KMH = 45;
export const CRASH_DURATION_SEC = 2.5;
export const WHEELIE_FLIP_ANGLE_DEG = 56;
export const WHEELIE_FLIP_HOLD_SEC = 0.20;
export const FIRST_SENTENCE_SEC = 120; // 2:00 first arrest
export const REPEAT_SENTENCE_SEC = 180; // 3:00 repeat arrest in same session
export const BAIL_COST_DA = 300; // per remaining minute (rounded up)
export const ARREST_SEQUENCE_DURATION_SEC = 2.3;

export const POLICE_ALERT_RANGE_M = 75;
export const POLICE_VIGNETTE_RANGE_M = 34;

export interface PoliceEventPlan {
  active: boolean;
  triggerDistanceM: number;
  seed: number;
}

export function hashRoomSeed(seedText: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollPoliceEvent(seed: number, raceLengthM: number): PoliceEventPlan {
  const rng = mulberry32(seed);
  const active = rng() < POLICE_CHANCE;
  const ratio =
    POLICE_TRIGGER_MIN_RATIO + rng() * (POLICE_TRIGGER_MAX_RATIO - POLICE_TRIGGER_MIN_RATIO);
  return {
    active,
    triggerDistanceM: Math.round(raceLengthM * ratio),
    seed: seed >>> 0,
  };
}

export function computeBailCostDa(remainingSec: number): number {
  if (remainingSec <= 0) return 0;
  const remainingMinutesRoundedUp = Math.ceil(remainingSec / 60);
  return BAIL_COST_DA * remainingMinutesRoundedUp;
}

export function formatPrisonShort(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface PoliceChaseState {
  vans: PoliceVanState[];
  traffic: ChaseTrafficBike[];
  crash: CrashState;
  lowSpeedTimer: number;
  proximityBustTimer: number;
  arrestPhase: ArrestPhase;
  arrestTimer: number;
  nearestPoliceDistM: number;
  timesArrested: number;
  nextTrafficId: number;
  bumpCooldown: number;
  hadCrashThisFrame: boolean;
  crashImpactXOffsetM: number;
  crashImpactLane: number;
}

const TRAFFIC_MODELS: { bikeId: BikeModelId; riderStyle: RiderStyleId }[] = [
  { bikeId: 'driver_sport', riderStyle: 'fx_black' },
  { bikeId: 'driver_rr', riderStyle: 'fx_red' },
  { bikeId: 'tmax', riderStyle: 'fx_blue' },
  { bikeId: 'naked_triple', riderStyle: 'fx_green' },
  { bikeId: 'sym_fiddle3', riderStyle: 'fx_white' },
];

export function createIdleCrashState(): CrashState {
  return {
    active: false,
    timer: 0,
    reason: 'none',
    angleDeg: 0,
    spinVelDeg: 0,
    heightPx: 0,
    velY: 0,
    slideSpeedMps: 0,
    laneVel: 0,
    justCrashed: false,
    riderOffsetX: 0,
    riderOffsetY: 0,
    riderVx: 0,
    riderVy: 0,
    riderAngleDeg: 0,
    riderSpinVel: 0,
    riderLaneVel: 0,
    riderLaneOffset: 0,
    holdGripTimer: 0,
  };
}

export function createInitialChaseState(timesArrested = 0): PoliceChaseState {
  // Two police vans start close behind the player in different lanes
  const vans: PoliceVanState[] = [
    {
      id: 1,
      distanceM: -26,
      lanePos: 2,
      targetLane: 2,
      speedMps: 18,
      wheelSpinRad: 0,
      suspensionPhase: 0,
      isBraking: false,
      laneDecisionTimer: 0.9,
      targetStopOffsetM: 12.5, // stops ahead of player on arrest
    },
    {
      id: 2,
      distanceM: -42,
      lanePos: 1,
      targetLane: 1,
      speedMps: 17,
      wheelSpinRad: 0,
      suspensionPhase: 1.8,
      isBraking: false,
      laneDecisionTimer: 1.5,
      targetStopOffsetM: -13.5, // stops behind player on arrest
    },
  ];

  // Seed endless rival traffic bikes ahead across varying lanes & speeds
  const traffic: ChaseTrafficBike[] = [];
  let nextId = 1;
  const seedOffsets = [32, 58, 88, 122, 160, 198];
  const seedLanes = [0, 2, 1, 3, 0, 2];
  for (let i = 0; i < seedOffsets.length; i++) {
    const model = TRAFFIC_MODELS[i % TRAFFIC_MODELS.length];
    const paceKmh = 68 + ((i * 23) % 72);
    traffic.push({
      id: nextId++,
      bikeId: model.bikeId,
      riderStyle: model.riderStyle,
      distanceM: seedOffsets[i],
      lanePos: seedLanes[i],
      speedMps: paceKmh / 3.6,
      wheelSpinRad: 0,
      suspensionPhase: i * 1.1,
      crashed: false,
      crashTimer: 0,
      crashAngleDeg: 0,
      crashSpinVel: 0,
      crashHeightPx: 0,
      crashVelY: 0,
      crashSlideMps: 0,
      crashLaneVel: 0,
    });
  }

  return {
    vans,
    traffic,
    crash: createIdleCrashState(),
    lowSpeedTimer: 0,
    proximityBustTimer: 0,
    arrestPhase: 'none',
    arrestTimer: 0,
    nearestPoliceDistM: 26,
    timesArrested,
    nextTrafficId: nextId,
    bumpCooldown: 0,
    hadCrashThisFrame: false,
    crashImpactXOffsetM: 0,
    crashImpactLane: 2,
  };
}

export function createInitialChaseStateAt(
  timesArrested: number,
  playerDistanceM: number,
  playerLanePos: number,
  playerSpeedMps: number
): PoliceChaseState {
  const base = createInitialChaseState(timesArrested);
  base.traffic = [];
  const laneA = Math.max(0, Math.min(HIGHWAY_LANES - 1, Math.round(playerLanePos)));
  const laneB = laneA >= HIGHWAY_LANES - 1 ? laneA - 1 : laneA + 1;
  base.vans[0].distanceM = playerDistanceM - 24;
  base.vans[0].lanePos = laneA;
  base.vans[0].targetLane = laneA;
  base.vans[0].speedMps = Math.min(POLICE_TOP_SPEED_MPS, Math.max(18, playerSpeedMps + 8));
  base.vans[1].distanceM = playerDistanceM - 38;
  base.vans[1].lanePos = laneB;
  base.vans[1].targetLane = laneB;
  base.vans[1].speedMps = Math.min(POLICE_TOP_SPEED_MPS, Math.max(17, playerSpeedMps + 6));
  base.nearestPoliceDistM = 24;
  return base;
}

export function getSentenceSeconds(arrestCountInSession: number): number {
  return arrestCountInSession <= 1 ? FIRST_SENTENCE_SEC : REPEAT_SENTENCE_SEC;
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function stepTrafficBikes(
  state: PoliceChaseState,
  player: PlayerRaceState,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  for (const bike of state.traffic) {
    if (bike.crashed) {
      bike.crashTimer = Math.max(0, bike.crashTimer - dt);
      bike.crashSlideMps = Math.max(0, bike.crashSlideMps - 14 * dt);
      bike.distanceM += bike.crashSlideMps * dt;
      bike.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, bike.lanePos + bike.crashLaneVel * dt));
      bike.crashLaneVel *= Math.pow(0.2, dt);

      // Bounce and settle on side
      if (bike.crashHeightPx > 0 || bike.crashVelY > 0) {
        bike.crashVelY -= 420 * dt;
        bike.crashHeightPx += bike.crashVelY * dt;
        if (bike.crashHeightPx <= 0) {
          bike.crashHeightPx = 0;
          bike.crashVelY = Math.abs(bike.crashVelY) > 65 ? -bike.crashVelY * 0.35 : 0;
        }
      }
      if (Math.abs(bike.crashAngleDeg) < 88) {
        bike.crashAngleDeg += bike.crashSpinVel * dt;
        bike.crashSpinVel *= Math.pow(0.25, dt);
        if (Math.abs(bike.crashAngleDeg) >= 82 && bike.crashHeightPx <= 2) {
          bike.crashAngleDeg = Math.sign(bike.crashAngleDeg || 1) * 86;
          bike.crashSpinVel = 0;
        }
      }
      continue;
    }

    bike.distanceM += bike.speedMps * dt;
    bike.wheelSpinRad = (bike.wheelSpinRad + (bike.speedMps / 0.25) * dt) % (Math.PI * 2);
    bike.suspensionPhase += dt * 7.5;
  }

  // Recycle any traffic bike far behind the player so the endless highway stays lively
  let maxAheadM = player.distanceM + 45;
  for (const b of state.traffic) {
    if (b.distanceM > maxAheadM) maxAheadM = b.distanceM;
  }

  for (const bike of state.traffic) {
    if (bike.distanceM < player.distanceM - 48) {
      const id = state.nextTrafficId++;
      const model = TRAFFIC_MODELS[id % TRAFFIC_MODELS.length];
      bike.id = id;
      bike.bikeId = model.bikeId;
      bike.riderStyle = model.riderStyle;
      bike.distanceM = maxAheadM + 28 + ((id * 19) % 34);
      maxAheadM = bike.distanceM;
      bike.lanePos = (id * 3 + Math.round(player.lanePos + 1)) % HIGHWAY_LANES;
      // Vary speeds from slow commuters to brisk cruisers
      bike.speedMps = (62 + ((id * 29) % 88)) / 3.6;
      bike.crashed = false;
      bike.crashTimer = 0;
      bike.crashAngleDeg = 0;
      bike.crashSpinVel = 0;
      bike.crashHeightPx = 0;
      bike.crashVelY = 0;
      bike.crashSlideMps = 0;
      bike.crashLaneVel = 0;
    }
  }
}

export function stepPoliceVans(
  state: PoliceChaseState,
  player: PlayerRaceState,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  if (state.arrestPhase === 'arresting' || state.arrestPhase === 'arrested') {
    // Arrest choreography: one van stops in front of the player, one right behind
    for (const van of state.vans) {
      const targetDist = player.distanceM + van.targetStopOffsetM;
      const distError = targetDist - van.distanceM;
      const desiredSpeed = Math.max(0, Math.min(POLICE_TOP_SPEED_MPS, distError * 2.4));
      van.isBraking = desiredSpeed < van.speedMps - 0.8 || (Math.abs(distError) < 2.2 && van.speedMps > 0.5);
      van.speedMps += (desiredSpeed - van.speedMps) * Math.min(1, 3.6 * dt);
      if (Math.abs(distError) < 0.35 && van.speedMps < 0.6) {
        van.speedMps = 0;
      }
      van.distanceM += van.speedMps * dt;
      van.wheelSpinRad = (van.wheelSpinRad + (van.speedMps / POLICE_WHEEL_RADIUS_M) * dt) % (Math.PI * 2);
      van.suspensionPhase += dt * (van.speedMps > 1 ? 8.5 : 1.5);
      van.lanePos += (player.lanePos - van.lanePos) * Math.min(1, 2.5 * dt);
    }
    state.nearestPoliceDistM = 0;
    return;
  }

  let nearest = Infinity;

  for (let i = 0; i < state.vans.length; i++) {
    const van = state.vans[i];
    const gapBehind = player.distanceM - van.distanceM; // positive = player ahead

    // Lead van chases tightly & cuts off; support van shadows an adjacent lane
    const desiredGap = i === 0 ? 5.5 : 14.5;
    const error = gapBehind - desiredGap;

    let targetSpeedMps: number;
    if (gapBehind > 30) {
      // Far behind: sprint toward top speed (~235 km/h)
      targetSpeedMps = POLICE_TOP_SPEED_MPS;
    } else if (gapBehind > 6) {
      // Closing in: match player speed plus pursuit margin, capped at 235 km/h
      targetSpeedMps = Math.min(
        POLICE_TOP_SPEED_MPS,
        Math.max(player.speedMps + Math.min(14, error * 0.55), 14)
      );
    } else if (gapBehind >= -4) {
      // Very close: match player speed closely to box them in
      targetSpeedMps = Math.min(POLICE_TOP_SPEED_MPS, Math.max(0, player.speedMps + error * 0.35));
    } else {
      // Overshot ahead: brake to stay beside/block player
      targetSpeedMps = Math.max(0, player.speedMps - 8);
    }

    // If player crashed, vans rush in and brake next to player
    if (state.crash.active) {
      targetSpeedMps = gapBehind > 9 ? Math.min(POLICE_TOP_SPEED_MPS, 32) : 0;
    }

    const prevSpeed = van.speedMps;
    if (van.speedMps < targetSpeedMps) {
      const accel = 16.5;
      van.speedMps = Math.min(targetSpeedMps, van.speedMps + accel * dt);
      van.isBraking = false;
    } else {
      const decel = 22.0;
      van.speedMps = Math.max(targetSpeedMps, van.speedMps - decel * dt);
      van.isBraking = prevSpeed - van.speedMps > 0.12 && van.speedMps > 1;
    }

    van.distanceM += van.speedMps * dt;
    van.wheelSpinRad = (van.wheelSpinRad + (van.speedMps / POLICE_WHEEL_RADIUS_M) * dt) % (Math.PI * 2);
    van.suspensionPhase += dt * (4 + Math.min(10, van.speedMps * 0.18));

    // Lane cut-off AI: move between lanes to cut off player when closing
    van.laneDecisionTimer -= dt;
    if (van.laneDecisionTimer <= 0) {
      van.laneDecisionTimer = 0.75 + i * 0.35;
      const pLane = Math.round(player.lanePos);
      if (i === 0) {
        van.targetLane = pLane;
      } else {
        // Support van flanks adjacent lane or cuts in if close
        if (Math.abs(gapBehind) < 22) {
          van.targetLane = pLane >= HIGHWAY_LANES - 1 ? pLane - 1 : pLane + 1;
        } else {
          van.targetLane = Math.max(0, Math.min(HIGHWAY_LANES - 1, pLane + (player.laneVel >= 0 ? 1 : -1)));
        }
      }
    }

    // Smooth lane steering
    const laneSpeed = gapBehind < 24 ? 2.4 : 1.7;
    const laneDiff = van.targetLane - van.lanePos;
    const step = Math.sign(laneDiff) * Math.min(Math.abs(laneDiff), laneSpeed * dt);
    van.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, van.lanePos + step));

    // Avoid vans stacking on top of each other
    if (i === 1) {
      const lead = state.vans[0];
      if (Math.abs(van.distanceM - lead.distanceM) < 11 && Math.abs(van.lanePos - lead.lanePos) < 0.7) {
        van.targetLane = lead.lanePos > 1.5 ? Math.max(0, Math.round(lead.lanePos) - 1) : Math.min(HIGHWAY_LANES - 1, Math.round(lead.lanePos) + 1);
      }
    }

    const d = Math.abs(player.distanceM - van.distanceM);
    if (d < nearest) nearest = d;
  }

  state.nearestPoliceDistM = Number.isFinite(nearest) ? nearest : 99;
}

export function triggerPlayerCrash(
  state: PoliceChaseState,
  player: PlayerRaceState,
  reason: 'collision' | 'wheelie_flip',
  sideDir = 1
): void {
  if (state.crash.active) return;
  state.crash = {
    active: true,
    timer: CRASH_DURATION_SEC,
    reason,
    angleDeg: reason === 'wheelie_flip' ? -Math.max(46, player.wheelieAngle) : 10 * sideDir,
    spinVelDeg: reason === 'wheelie_flip' ? -240 : 210 * sideDir,
    heightPx: reason === 'wheelie_flip' ? 24 : 34,
    velY: reason === 'wheelie_flip' ? 165 : 220,
    slideSpeedMps: Math.max(5, player.speedMps * 0.58),
    laneVel: sideDir * 0.85,
    justCrashed: true,
    riderOffsetX: 8,
    riderOffsetY: 42,
    riderVx: Math.max(60, player.speedMps * 5.2),
    riderVy: reason === 'wheelie_flip' ? 235 : 275,
    riderAngleDeg: reason === 'wheelie_flip' ? -40 : 25 * sideDir,
    riderSpinVel: reason === 'wheelie_flip' ? -390 : 360 * sideDir,
    riderLaneVel: -sideDir * 0.55,
    riderLaneOffset: 0,
    holdGripTimer: reason === 'wheelie_flip' ? WHEELIE_FLIP_HOLD_SEC : 0,
  };
  state.hadCrashThisFrame = true;
  state.crashImpactXOffsetM = 0;
  state.crashImpactLane = player.lanePos;
  player.isWheelie = false;
  player.isBurnout = false;
  player.wheelieAngle = 0;
}

export function stepCrashPhysics(
  state: PoliceChaseState,
  player: PlayerRaceState,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.crash.justCrashed = false;
  if (!state.crash.active || dt <= 0) return;

  const c = state.crash;
  c.timer = Math.max(0, c.timer - dt);
  c.slideSpeedMps = Math.max(0, c.slideSpeedMps - 14.5 * dt);
  player.speedMps = c.slideSpeedMps;
  player.speedKmh = Math.round(player.speedMps * 3.6);
  player.distanceM += player.speedMps * dt;
  player.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, player.lanePos + c.laneVel * dt));
  c.laneVel *= Math.pow(0.18, dt);

  // Thrown arc + asphalt bounce
  if (c.heightPx > 0 || c.velY > 0) {
    c.velY -= 470 * dt;
    c.heightPx += c.velY * dt;
    if (c.heightPx <= 0) {
      c.heightPx = 0;
      c.velY = Math.abs(c.velY) > 70 ? -c.velY * 0.34 : 0;
    }
  }

  // Spin into lying-on-side posture (~86 deg)
  c.angleDeg += c.spinVelDeg * dt;
  c.spinVelDeg *= Math.pow(0.22, dt);
  if (c.heightPx <= 2 && Math.abs(c.angleDeg) >= 78) {
    c.angleDeg = Math.sign(c.angleDeg || -1) * 86;
    c.spinVelDeg = 0;
  }

  // During wheelie_flip hold window (~0.2 s), rider stays gripping the bars before being thrown backwards
  if ((c.holdGripTimer ?? 0) > 0) {
    c.holdGripTimer = Math.max(0, (c.holdGripTimer ?? 0) - dt);
    c.riderOffsetX = 0;
    c.riderOffsetY = 0;
    c.riderLaneOffset = 0;
    c.riderAngleDeg = c.angleDeg;
    if (c.holdGripTimer <= 0) {
      // Throw rider backwards off the bike on release
      c.riderVx = Math.max(18, c.slideSpeedMps * 1.4 - 65);
      c.riderVy = 250;
      c.riderSpinVel = -410;
    }
  } else {
    // Detached rider tumbles, bounces & slides independently across the asphalt
    c.riderVx = Math.max(0, (c.riderVx ?? 0) - 180 * dt);
    c.riderOffsetX = Math.max(-180, Math.min(240, (c.riderOffsetX ?? 0) + ((c.riderVx ?? 0) - c.slideSpeedMps * 4.5) * dt));
    c.riderLaneOffset = Math.max(-0.9, Math.min(0.9, (c.riderLaneOffset ?? 0) + (c.riderLaneVel ?? 0) * dt));
    c.riderLaneVel = (c.riderLaneVel ?? 0) * Math.pow(0.22, dt);
    if ((c.riderOffsetY ?? 0) > 0 || (c.riderVy ?? 0) > 0) {
      c.riderVy = (c.riderVy ?? 0) - 540 * dt;
      c.riderOffsetY = (c.riderOffsetY ?? 0) + (c.riderVy ?? 0) * dt;
      if (c.riderOffsetY <= 0) {
        c.riderOffsetY = 0;
        c.riderVy = Math.abs(c.riderVy) > 80 ? -c.riderVy * 0.36 : 0;
      }
    }
    c.riderAngleDeg = (c.riderAngleDeg ?? 0) + (c.riderSpinVel ?? 0) * dt;
    c.riderSpinVel = (c.riderSpinVel ?? 0) * Math.pow(0.28, dt);
  }

  if (c.timer <= 0) {
    // Recover upright and keep rolling slowly (still vulnerable if police already close!)
    c.active = false;
    c.reason = 'none';
    c.angleDeg = 0;
    c.heightPx = 0;
    c.velY = 0;
    c.spinVelDeg = 0;
    c.riderOffsetX = 0;
    c.riderOffsetY = 0;
    c.riderVx = 0;
    c.riderVy = 0;
    c.riderAngleDeg = 0;
    c.riderSpinVel = 0;
    c.riderLaneVel = 0;
    c.riderLaneOffset = 0;
    player.speedMps = Math.max(player.speedMps, 4.5);
    player.speedKmh = Math.round(player.speedMps * 3.6);
    player.wheelieAngle = 0;
  }
}

export function checkChaseCollisions(
  state: PoliceChaseState,
  player: PlayerRaceState,
  rawDt: number
): 'none' | 'bump' | 'crash' {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.hadCrashThisFrame = false;
  if (state.bumpCooldown > 0) state.bumpCooldown = Math.max(0, state.bumpCooldown - dt);
  if (state.crash.active || state.arrestPhase !== 'none') return 'none';

  // 1. Check wheelie flipping too far backwards
  if (player.wheelieAngle >= WHEELIE_FLIP_ANGLE_DEG) {
    triggerPlayerCrash(state, player, 'wheelie_flip', -1);
    return 'crash';
  }

  // 2. Check rival traffic bike collisions
  for (const bike of state.traffic) {
    if (bike.crashed) continue;
    const distDiff = Math.abs(bike.distanceM - player.distanceM);
    const laneDiff = Math.abs(bike.lanePos - player.lanePos);
    if (distDiff < 4.6 && laneDiff < 0.56) {
      const relSpeedKmh = Math.abs(player.speedMps - bike.speedMps) * 3.6;
      const sideDir = player.lanePos <= bike.lanePos ? -1 : 1;

      if (relSpeedKmh > CRASH_REL_SPEED_KMH) {
        // High relative speed -> BOTH bikes get thrown, spin, bounce & lie on their side for ~2.5s
        bike.crashed = true;
        bike.crashTimer = CRASH_DURATION_SEC;
        bike.crashAngleDeg = -sideDir * 14;
        bike.crashSpinVel = -sideDir * 240;
        bike.crashHeightPx = 30;
        bike.crashVelY = 235;
        bike.crashSlideMps = Math.max(6, (player.speedMps + bike.speedMps) * 0.45);
        bike.crashLaneVel = -sideDir * 1.15;

        triggerPlayerCrash(state, player, 'collision', sideDir);
        state.crashImpactXOffsetM = (bike.distanceM - player.distanceM) * 0.5;
        state.crashImpactLane = (bike.lanePos + player.lanePos) * 0.5;
        return 'crash';
      } else if (state.bumpCooldown <= 0) {
        // Light bump -> push sideways without crashing
        state.bumpCooldown = 0.25;
        player.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, player.lanePos + sideDir * 0.34));
        player.laneVel = sideDir * 2.4;
        bike.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, bike.lanePos - sideDir * 0.36));
        player.speedMps = Math.max(2, player.speedMps - 2.2);
        return 'bump';
      }
    }
  }

  return 'none';
}

export interface RaceCollisionOutcome {
  type: 'none' | 'bump' | 'crash';
  impactXOffsetM: number;
  impactLane: number;
  reason: 'collision' | 'wheelie_flip' | 'none';
  nextBumpCooldown: number;
}

export function applyPlayerCrash(
  crash: CrashState,
  player: PlayerRaceState,
  reason: 'collision' | 'wheelie_flip',
  sideDir = 1
): void {
  if (crash.active) return;
  crash.active = true;
  crash.timer = CRASH_DURATION_SEC;
  crash.reason = reason;
  crash.angleDeg = reason === 'wheelie_flip' ? -Math.max(46, player.wheelieAngle) : 10 * sideDir;
  crash.spinVelDeg = reason === 'wheelie_flip' ? -240 : 210 * sideDir;
  crash.heightPx = reason === 'wheelie_flip' ? 24 : 34;
  crash.velY = reason === 'wheelie_flip' ? 165 : 220;
  crash.slideSpeedMps = Math.max(5, player.speedMps * 0.58);
  crash.laneVel = sideDir * 0.85;
  crash.justCrashed = true;
  crash.riderOffsetX = 8;
  crash.riderOffsetY = 42;
  crash.riderVx = Math.max(60, player.speedMps * 5.2);
  crash.riderVy = reason === 'wheelie_flip' ? 235 : 275;
  crash.riderAngleDeg = reason === 'wheelie_flip' ? -40 : 25 * sideDir;
  crash.riderSpinVel = reason === 'wheelie_flip' ? -390 : 360 * sideDir;
  crash.riderLaneVel = -sideDir * 0.55;
  crash.riderLaneOffset = 0;
  crash.holdGripTimer = reason === 'wheelie_flip' ? WHEELIE_FLIP_HOLD_SEC : 0;
  player.isWheelie = false;
  player.isBurnout = false;
  player.wheelieAngle = 0;
}

export function stepPlayerCrash(
  crash: CrashState,
  player: PlayerRaceState,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  crash.justCrashed = false;
  if (!crash.active || dt <= 0) return;

  crash.timer = Math.max(0, crash.timer - dt);
  crash.slideSpeedMps = Math.max(0, crash.slideSpeedMps - 14.5 * dt);
  player.speedMps = crash.slideSpeedMps;
  player.speedKmh = Math.round(player.speedMps * 3.6);
  player.distanceM += player.speedMps * dt;
  player.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, player.lanePos + crash.laneVel * dt));
  crash.laneVel *= Math.pow(0.18, dt);

  if (crash.heightPx > 0 || crash.velY > 0) {
    crash.velY -= 470 * dt;
    crash.heightPx += crash.velY * dt;
    if (crash.heightPx <= 0) {
      crash.heightPx = 0;
      crash.velY = Math.abs(crash.velY) > 70 ? -crash.velY * 0.34 : 0;
    }
  }

  crash.angleDeg += crash.spinVelDeg * dt;
  crash.spinVelDeg *= Math.pow(0.22, dt);
  if (crash.heightPx <= 2 && Math.abs(crash.angleDeg) >= 78) {
    crash.angleDeg = Math.sign(crash.angleDeg || -1) * 86;
    crash.spinVelDeg = 0;
  }

  if ((crash.holdGripTimer ?? 0) > 0) {
    crash.holdGripTimer = Math.max(0, (crash.holdGripTimer ?? 0) - dt);
    crash.riderOffsetX = 0;
    crash.riderOffsetY = 0;
    crash.riderLaneOffset = 0;
    crash.riderAngleDeg = crash.angleDeg;
    if (crash.holdGripTimer <= 0) {
      crash.riderVx = Math.max(18, crash.slideSpeedMps * 1.4 - 65);
      crash.riderVy = 250;
      crash.riderSpinVel = -410;
    }
  } else {
    crash.riderVx = Math.max(0, (crash.riderVx ?? 0) - 180 * dt);
    crash.riderOffsetX = Math.max(-180, Math.min(240, (crash.riderOffsetX ?? 0) + ((crash.riderVx ?? 0) - crash.slideSpeedMps * 4.5) * dt));
    crash.riderLaneOffset = Math.max(-0.9, Math.min(0.9, (crash.riderLaneOffset ?? 0) + (crash.riderLaneVel ?? 0) * dt));
    crash.riderLaneVel = (crash.riderLaneVel ?? 0) * Math.pow(0.22, dt);
    if ((crash.riderOffsetY ?? 0) > 0 || (crash.riderVy ?? 0) > 0) {
      crash.riderVy = (crash.riderVy ?? 0) - 540 * dt;
      crash.riderOffsetY = (crash.riderOffsetY ?? 0) + (crash.riderVy ?? 0) * dt;
      if (crash.riderOffsetY <= 0) {
        crash.riderOffsetY = 0;
        crash.riderVy = Math.abs(crash.riderVy) > 80 ? -crash.riderVy * 0.36 : 0;
      }
    }
    crash.riderAngleDeg = (crash.riderAngleDeg ?? 0) + (crash.riderSpinVel ?? 0) * dt;
    crash.riderSpinVel = (crash.riderSpinVel ?? 0) * Math.pow(0.28, dt);
  }

  if (crash.timer <= 0) {
    crash.active = false;
    crash.reason = 'none';
    crash.angleDeg = 0;
    crash.heightPx = 0;
    crash.velY = 0;
    crash.spinVelDeg = 0;
    crash.riderOffsetX = 0;
    crash.riderOffsetY = 0;
    crash.riderVx = 0;
    crash.riderVy = 0;
    crash.riderAngleDeg = 0;
    crash.riderSpinVel = 0;
    crash.riderLaneVel = 0;
    crash.riderLaneOffset = 0;
    player.speedMps = Math.max(player.speedMps, 4.5);
    player.speedKmh = Math.round(player.speedMps * 3.6);
    player.wheelieAngle = 0;
  }
}

export function checkAiRaceCollisions(
  crash: CrashState,
  player: PlayerRaceState,
  racers: AiRacer[],
  bumpCooldown: number,
  rawDt: number
): RaceCollisionOutcome {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const nextCd = Math.max(0, bumpCooldown - dt);
  if (crash.active) {
    return { type: 'none', impactXOffsetM: 0, impactLane: player.lanePos, reason: 'none', nextBumpCooldown: nextCd };
  }

  if (player.wheelieAngle >= WHEELIE_FLIP_ANGLE_DEG) {
    applyPlayerCrash(crash, player, 'wheelie_flip', -1);
    return { type: 'crash', impactXOffsetM: 0, impactLane: player.lanePos, reason: 'wheelie_flip', nextBumpCooldown: nextCd };
  }

  for (const r of racers) {
    if (r.crashed) continue;
    const distDiff = Math.abs(r.distanceM - player.distanceM);
    const laneDiff = Math.abs(r.lanePos - player.lanePos);
    if (distDiff < 4.6 && laneDiff < 0.56) {
      const relSpeedKmh = Math.abs(player.speedMps - r.speedMps) * 3.6;
      const sideDir = player.lanePos <= r.lanePos ? -1 : 1;

      if (relSpeedKmh > CRASH_REL_SPEED_KMH) {
        r.crashed = true;
        r.crashTimer = CRASH_DURATION_SEC;
        r.crashAngleDeg = -sideDir * 14;
        r.crashSpinVel = -sideDir * 240;
        r.crashHeightPx = 30;
        r.crashVelY = 235;
        r.crashSlideMps = Math.max(6, (player.speedMps + r.speedMps) * 0.45);
        r.crashLaneVel = -sideDir * 1.15;

        applyPlayerCrash(crash, player, 'collision', sideDir);
        return {
          type: 'crash',
          impactXOffsetM: (r.distanceM - player.distanceM) * 0.5,
          impactLane: (r.lanePos + player.lanePos) * 0.5,
          reason: 'collision',
          nextBumpCooldown: 0.3,
        };
      } else if (nextCd <= 0) {
        player.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, player.lanePos + sideDir * 0.34));
        player.laneVel = sideDir * 2.4;
        r.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, r.lanePos - sideDir * 0.36));
        player.speedMps = Math.max(2, player.speedMps - 2.2);
        return {
          type: 'bump',
          impactXOffsetM: (r.distanceM - player.distanceM) * 0.5,
          impactLane: (r.lanePos + player.lanePos) * 0.5,
          reason: 'none',
          nextBumpCooldown: 0.25,
        };
      }
    }
  }

  return { type: 'none', impactXOffsetM: 0, impactLane: player.lanePos, reason: 'none', nextBumpCooldown: nextCd };
}

export interface RemoteCollisionTarget {
  distanceM: number;
  lanePos: number;
  speedMps: number;
}

/**
 * Online collision check: each client simulates and crashes ITS OWN bike ONLY,
 * using the remote player's reported speed.
 */
export function checkRemoteRaceCollisions(
  crash: CrashState,
  player: PlayerRaceState,
  remotes: RemoteCollisionTarget[],
  bumpCooldown: number,
  rawDt: number
): RaceCollisionOutcome {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const nextCd = Math.max(0, bumpCooldown - dt);
  if (crash.active) {
    return { type: 'none', impactXOffsetM: 0, impactLane: player.lanePos, reason: 'none', nextBumpCooldown: nextCd };
  }

  if (player.wheelieAngle >= WHEELIE_FLIP_ANGLE_DEG) {
    applyPlayerCrash(crash, player, 'wheelie_flip', -1);
    return { type: 'crash', impactXOffsetM: 0, impactLane: player.lanePos, reason: 'wheelie_flip', nextBumpCooldown: nextCd };
  }

  for (const remote of remotes) {
    const distDiff = Math.abs(remote.distanceM - player.distanceM);
    const laneDiff = Math.abs(remote.lanePos - player.lanePos);
    if (distDiff < 4.6 && laneDiff < 0.56) {
      const relSpeedKmh = Math.abs(player.speedMps - remote.speedMps) * 3.6;
      const sideDir = player.lanePos <= remote.lanePos ? -1 : 1;

      if (relSpeedKmh > CRASH_REL_SPEED_KMH) {
        applyPlayerCrash(crash, player, 'collision', sideDir);
        return {
          type: 'crash',
          impactXOffsetM: (remote.distanceM - player.distanceM) * 0.5,
          impactLane: (remote.lanePos + player.lanePos) * 0.5,
          reason: 'collision',
          nextBumpCooldown: 0.3,
        };
      } else if (nextCd <= 0) {
        player.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, player.lanePos + sideDir * 0.34));
        player.laneVel = sideDir * 2.4;
        player.speedMps = Math.max(2, player.speedMps - 2.2);
        return {
          type: 'bump',
          impactXOffsetM: (remote.distanceM - player.distanceM) * 0.5,
          impactLane: (remote.lanePos + player.lanePos) * 0.5,
          reason: 'none',
          nextBumpCooldown: 0.25,
        };
      }
    }
  }

  return { type: 'none', impactXOffsetM: 0, impactLane: player.lanePos, reason: 'none', nextBumpCooldown: nextCd };
}

export function checkBustedCondition(
  state: PoliceChaseState,
  player: PlayerRaceState,
  rawDt: number
): boolean {
  if (state.arrestPhase !== 'none') return false;
  const dt = Math.min(Math.max(rawDt, 0), 0.05);

  // Condition A: speed < 6 km/h for > 1.2s
  if (player.speedKmh < BUST_LOW_SPEED_KMH) {
    state.lowSpeedTimer += dt;
  } else {
    state.lowSpeedTimer = Math.max(0, state.lowSpeedTimer - dt * 1.6);
  }

  if (state.lowSpeedTimer > BUST_LOW_SPEED_SEC) {
    state.arrestPhase = 'arresting';
    state.arrestTimer = ARREST_SEQUENCE_DURATION_SEC;
    state.timesArrested += 1;
    return true;
  }

  // Condition B: police stay within ~10 m while player is slower than ~200 km/h
  if (state.nearestPoliceDistM <= BUST_PROXIMITY_M && player.speedKmh < BUST_ESCAPE_SPEED_KMH) {
    state.proximityBustTimer += dt;
  } else {
    state.proximityBustTimer = Math.max(0, state.proximityBustTimer - dt * 1.4);
  }

  if (state.proximityBustTimer > 1.15) {
    state.arrestPhase = 'arresting';
    state.arrestTimer = ARREST_SEQUENCE_DURATION_SEC;
    state.timesArrested += 1;
    return true;
  }

  return false;
}
