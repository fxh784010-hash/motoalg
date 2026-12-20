import { HIGHWAY_LANES } from './physics';
import { CRASH_DURATION_SEC, hashRoomSeed } from './policeChase';
import type { AiRacer, CrashState, PlayerRaceState, PoliceVanState } from './types';

// Exact traffic van tuning constants
export const TRAFFIC_VAN_CHANCE = 0.40; // 40% of races have a van (set forceVan in debug overlay for 1.0)
export const TRAFFIC_VAN_SECOND_CHANCE = 0.20; // 20% chance of a second van later in the same race
export const TRAFFIC_VAN_MIN_RATIO = 0.10;
export const TRAFFIC_VAN_MAX_RATIO = 0.70;
export const TRAFFIC_VAN_END_MARGIN_M = 300; // never in last 300 m
export const TRAFFIC_VAN_SPAWN_AHEAD_M = 400; // spawns far ahead off screen on the right
export const TRAFFIC_VAN_MIN_KMH = 60;
export const TRAFFIC_VAN_MAX_KMH = 110;
export const TRAFFIC_VAN_SIDE_CRASH_KMH = 25; // lower crash threshold than bike-to-bike
export const TRAFFIC_VAN_AI_AVOID_DIST_M = 120;
export const TRAFFIC_VAN_AI_FAIL_CHANCE = 0.05; // 5% chance per rival to fail avoidance
export const TRAFFIC_VAN_WHEEL_RADIUS_M = 0.34;
export const TRAFFIC_VAN_HALF_LEN_M = 7.2; // solid heavy panel van hitbox (longer than bike)
export const TRAFFIC_VAN_HALF_LANE = 0.62;
export const TRAFFIC_VAN_POOL_SIZE = 2;

export type TrafficVanColor = 'silver' | 'white';

export interface TrafficVanSpawnEntry {
  spawned: boolean;
  triggerDistanceM: number;
  laneSlot: number;
  color: TrafficVanColor;
  speedKmh: number;
}

export interface TrafficVanPlan {
  active: boolean;
  seed: number;
  entries: TrafficVanSpawnEntry[];
}

export interface TrafficVanState {
  id: number;
  active: boolean;
  color: TrafficVanColor;
  distanceM: number;
  lanePos: number;
  baseLane: number;
  driftPhase: number;
  cruiseSpeedMps: number;
  speedMps: number;
  wheelSpinRad: number;
  suspensionPhase: number;
  brakeTimer: number;
  isBraking: boolean;
  hornPlayed: boolean;
  aiFailRolledIds: number[];
  aiFailTargetIds: number[];
}

export interface TrafficVanPool {
  slots: TrafficVanState[];
  nextId: number;
}

export interface TrafficVanCollisionOutcome {
  type: 'none' | 'rear_crash' | 'side_crash' | 'side_bump' | 'ai_crash' | 'police_bump';
  impactXOffsetM: number;
  impactLane: number;
  triggerHorn: boolean;
  nextBumpCooldown: number;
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

export function createTrafficVanSeed(roomSeedText?: string): number {
  if (roomSeedText) return hashRoomSeed(`traffic_van:${roomSeedText}`);
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/**
 * Rolls once at the start of each race using a deterministic seed (shared by the room online).
 * - 40% chance of having a van (100% when debug forceVan is enabled).
 * - Trigger lies in [10%, 70%] of raceLengthM, never inside the last 300 m.
 * - 20% chance of a second van spawning later.
 * - Color is 50/50 silver or white; speed is constant 60..110 km/h.
 */
export function rollTrafficVanPlan(
  seed: number,
  raceLengthM: number,
  forceVan = false
): TrafficVanPlan {
  const rng = mulberry32(seed);
  const chance = forceVan ? 1.0 : TRAFFIC_VAN_CHANCE;
  const active = rng() < chance;
  if (!active) {
    return { active: false, seed: seed >>> 0, entries: [] };
  }

  const maxAllowedDist = Math.max(
    raceLengthM * TRAFFIC_VAN_MIN_RATIO + 20,
    Math.min(raceLengthM * TRAFFIC_VAN_MAX_RATIO, raceLengthM - TRAFFIC_VAN_END_MARGIN_M - 80)
  );
  const minDist = Math.min(raceLengthM * TRAFFIC_VAN_MIN_RATIO, maxAllowedDist);

  const makeEntry = (triggerDistanceM: number): TrafficVanSpawnEntry => ({
    spawned: false,
    triggerDistanceM: Math.round(triggerDistanceM),
    laneSlot: Math.floor(rng() * HIGHWAY_LANES) % HIGHWAY_LANES,
    color: rng() < 0.5 ? 'silver' : 'white',
    speedKmh: Math.round(
      TRAFFIC_VAN_MIN_KMH + rng() * (TRAFFIC_VAN_MAX_KMH - TRAFFIC_VAN_MIN_KMH)
    ),
  });

  const firstDist = minDist + rng() * Math.max(0, maxAllowedDist - minDist);
  const entries: TrafficVanSpawnEntry[] = [makeEntry(firstDist)];

  // 20% chance of a second van later (still well before the last 300 m)
  if (rng() < TRAFFIC_VAN_SECOND_CHANCE) {
    const secondMin = firstDist + 480;
    if (secondMin < raceLengthM - TRAFFIC_VAN_END_MARGIN_M - 80) {
      const secondMax = Math.min(
        raceLengthM * 0.78,
        raceLengthM - TRAFFIC_VAN_END_MARGIN_M - 80
      );
      const secondDist = secondMin + rng() * Math.max(0, secondMax - secondMin);
      entries.push(makeEntry(secondDist));
    }
  }

  return { active: true, seed: seed >>> 0, entries };
}

export function createTrafficVanPool(): TrafficVanPool {
  const slots: TrafficVanState[] = [];
  for (let i = 0; i < TRAFFIC_VAN_POOL_SIZE; i++) {
    slots.push({
      id: 0,
      active: false,
      color: 'silver',
      distanceM: -9999,
      lanePos: 1,
      baseLane: 1,
      driftPhase: 0,
      cruiseSpeedMps: 22,
      speedMps: 22,
      wheelSpinRad: 0,
      suspensionPhase: i * 1.7,
      brakeTimer: 0,
      isBraking: false,
      hornPlayed: false,
      aiFailRolledIds: [],
      aiFailTargetIds: [],
    });
  }
  return { slots, nextId: 1 };
}

export function resetTrafficVanPool(pool: TrafficVanPool): void {
  for (const s of pool.slots) {
    s.active = false;
    s.brakeTimer = 0;
    s.isBraking = false;
    s.hornPlayed = false;
    s.aiFailRolledIds.length = 0;
    s.aiFailTargetIds.length = 0;
  }
}

export function spawnTrafficVan(
  pool: TrafficVanPool,
  entry: TrafficVanSpawnEntry,
  playerDistanceM: number,
  playerLanePos: number,
  raceLengthM: number
): TrafficVanState | null {
  const slot = pool.slots.find((s) => !s.active);
  if (!slot) return null;

  // Never spawn inside the lane the player occupies at that exact moment
  let lane = Math.max(0, Math.min(HIGHWAY_LANES - 1, entry.laneSlot));
  const playerLaneRounded = Math.round(playerLanePos);
  if (lane === playerLaneRounded) {
    lane = (lane + 1) % HIGHWAY_LANES;
  }

  const spawnDist = Math.min(
    playerDistanceM + TRAFFIC_VAN_SPAWN_AHEAD_M,
    Math.max(playerDistanceM + 120, raceLengthM - TRAFFIC_VAN_END_MARGIN_M)
  );
  const cruiseMps = entry.speedKmh / 3.6;

  slot.id = pool.nextId++;
  slot.active = true;
  slot.color = entry.color;
  slot.distanceM = spawnDist;
  slot.lanePos = lane;
  slot.baseLane = lane;
  slot.driftPhase = slot.id * 1.3;
  slot.cruiseSpeedMps = cruiseMps;
  slot.speedMps = cruiseMps;
  slot.wheelSpinRad = 0;
  slot.suspensionPhase = slot.id * 0.9;
  slot.brakeTimer = 0;
  slot.isBraking = false;
  slot.hornPlayed = false;
  slot.aiFailRolledIds.length = 0;
  slot.aiFailTargetIds.length = 0;
  return slot;
}

/**
 * Steps pooled traffic vans:
 * - Constant speed (60..110 km/h) with 1s braking recovery after a hit.
 * - Very slight natural lane drift clamped strictly within race lanes [0, 3].
 * - Wheels rotate with (van speed - road/player speed) so they slow down or spin backward when overtaken.
 * - Removes van back to pool once overtaken well past the left edge of the screen.
 */
export function stepTrafficVans(
  pool: TrafficVanPool,
  plan: TrafficVanPlan,
  player: PlayerRaceState,
  raceLengthM: number,
  rawDt: number
): { passedCloseHorn: boolean; closestDistM: number; closestRelSpeedMps: number } {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  let passedCloseHorn = false;
  let closestDistM = 9999;
  let closestRelSpeedMps = 0;

  // Check scheduled race spawns
  if (plan.active && player.distanceM < raceLengthM - TRAFFIC_VAN_END_MARGIN_M) {
    for (const entry of plan.entries) {
      if (!entry.spawned && player.distanceM >= entry.triggerDistanceM) {
        entry.spawned = true;
        spawnTrafficVan(pool, entry, player.distanceM, player.lanePos, raceLengthM);
      }
    }
  }

  for (const van of pool.slots) {
    if (!van.active) continue;

    // Braking state after being rear-ended / hit
    if (van.brakeTimer > 0) {
      van.brakeTimer = Math.max(0, van.brakeTimer - dt);
      van.isBraking = true;
      const targetBrake = Math.max(4, van.cruiseSpeedMps * 0.62);
      van.speedMps += (targetBrake - van.speedMps) * Math.min(1, 5.5 * dt);
    } else {
      van.isBraking = false;
      van.speedMps += (van.cruiseSpeedMps - van.speedMps) * Math.min(1, 2.2 * dt);
    }

    van.distanceM += van.speedMps * dt;

    // Subtle organic lane drift (stays strictly inside the 4 race lanes)
    van.driftPhase += dt * 0.85;
    const driftTarget = Math.max(
      0,
      Math.min(HIGHWAY_LANES - 1, van.baseLane + Math.sin(van.driftPhase) * 0.09)
    );
    van.lanePos += (driftTarget - van.lanePos) * Math.min(1, 2.5 * dt);

    // Wheel rotation relative to road scroll (van speed minus player/road speed)
    const relSpeedMps = van.speedMps - player.speedMps;
    van.wheelSpinRad =
      (van.wheelSpinRad + (relSpeedMps / TRAFFIC_VAN_WHEEL_RADIUS_M) * dt) % (Math.PI * 2);
    van.suspensionPhase += dt * (4.0 + Math.min(9, van.speedMps * 0.18));

    const dx = van.distanceM - player.distanceM;
    const absDx = Math.abs(dx);
    if (absDx < Math.abs(closestDistM)) {
      closestDistM = dx;
      closestRelSpeedMps = relSpeedMps;
    }

    // Double horn when passing VERY close to the van
    if (!van.hornPlayed && absDx < 11 && Math.abs(van.lanePos - player.lanePos) < 1.15) {
      van.hornPlayed = true;
      passedCloseHorn = true;
    }

    // Despawn back into pool well past the left side of the screen
    if (dx < -110) {
      van.active = false;
    }
  }

  return { passedCloseHorn, closestDistM, closestRelSpeedMps };
}

function triggerRearEndCrash(
  crash: CrashState,
  player: PlayerRaceState,
  van: TrafficVanState
): void {
  const sideDir = player.lanePos <= van.lanePos ? -1 : 1;
  crash.active = true;
  crash.timer = CRASH_DURATION_SEC;
  crash.reason = 'collision';
  crash.justCrashed = true;
  crash.angleDeg = -18;
  crash.spinVelDeg = 285 * sideDir;
  crash.heightPx = 38;
  crash.velY = 260;
  // Bike stops almost instantly on rear-end impact
  const impactSpeed = Math.max(8, player.speedMps);
  crash.slideSpeedMps = Math.min(4.2, impactSpeed * 0.16);
  crash.laneVel = sideDir * 1.4;
  // Rider thrown forward OVER the van with a spin
  crash.riderOffsetX = 12;
  crash.riderOffsetY = 48;
  crash.riderVx = Math.min(460, 260 + impactSpeed * 5.2);
  crash.riderVy = 325;
  crash.riderAngleDeg = -25;
  crash.riderSpinVel = 640;
  crash.riderLaneVel = sideDir * 0.45;
  crash.riderLaneOffset = 0;

  player.speedMps = Math.min(player.speedMps * 0.12, 2.0);
  player.speedKmh = Math.round(player.speedMps * 3.6);
  player.wheelieAngle = 0;
  player.isWheelie = false;
  player.isBraking = true;

  van.brakeTimer = 1.0;
  van.isBraking = true;
}

function triggerSideCrash(
  crash: CrashState,
  player: PlayerRaceState,
  van: TrafficVanState,
  sideDir: number
): void {
  crash.active = true;
  crash.timer = CRASH_DURATION_SEC;
  crash.reason = 'collision';
  crash.justCrashed = true;
  crash.angleDeg = sideDir * 16;
  crash.spinVelDeg = sideDir * 265;
  crash.heightPx = 34;
  crash.velY = 240;
  crash.slideSpeedMps = Math.max(5, player.speedMps * 0.48);
  crash.laneVel = sideDir * 2.1;
  crash.riderOffsetX = 0;
  crash.riderOffsetY = 26;
  crash.riderVx = Math.max(95, player.speedMps * 3.0);
  crash.riderVy = 250;
  crash.riderAngleDeg = sideDir * 20;
  crash.riderSpinVel = sideDir * 440;
  crash.riderLaneVel = sideDir * 1.1;
  crash.riderLaneOffset = 0;

  player.wheelieAngle = 0;
  player.isWheelie = false;
  van.baseLane = Math.max(0, Math.min(HIGHWAY_LANES - 1, van.baseLane - sideDir * 0.08));
  van.brakeTimer = 0.65;
  van.isBraking = true;
}

/**
 * Checks solid traffic van collisions against:
 *  - Player bike (rear-end instant stop + throw rider over van; side hit crash above ~25 km/h)
 *  - Rival AI bikes (95% steer to avoid within ~120 m, 5% fail and crash into it!)
 *  - Police vans (solid nudge/brake, never ghost through)
 */
export function checkTrafficVanCollisions(
  pool: TrafficVanPool,
  playerCrash: CrashState,
  player: PlayerRaceState,
  aiRacers: AiRacer[],
  policeVans: PoliceVanState[],
  bumpCooldown: number,
  rawDt: number,
  rng: () => number = Math.random
): TrafficVanCollisionOutcome {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  let nextCd = Math.max(0, bumpCooldown - dt);
  let result: TrafficVanCollisionOutcome = {
    type: 'none',
    impactXOffsetM: 0,
    impactLane: player.lanePos,
    triggerHorn: false,
    nextBumpCooldown: nextCd,
  };

  for (const van of pool.slots) {
    if (!van.active) continue;

    // 1. Rival AI avoidance (~120 m ahead) + 5% fail chance + solid collision
    for (const r of aiRacers) {
      if (r.crashed) continue;
      const aheadM = van.distanceM - r.distanceM;
      const laneGap = Math.abs(van.lanePos - r.lanePos);

      if (aheadM > 0 && aheadM < TRAFFIC_VAN_AI_AVOID_DIST_M && laneGap < 0.82) {
        if (!van.aiFailRolledIds.includes(r.id)) {
          van.aiFailRolledIds.push(r.id);
          if (rng() < TRAFFIC_VAN_AI_FAIL_CHANCE) {
            van.aiFailTargetIds.push(r.id);
          }
        }
        const willFail = van.aiFailTargetIds.includes(r.id);
        if (!willFail) {
          // Steer cleanly to an adjacent free lane away from the van
          const candidateUp = Math.round(van.lanePos) - 1;
          const candidateDown = Math.round(van.lanePos) + 1;
          if (candidateUp >= 0 && (r.lanePos <= van.lanePos || candidateDown >= HIGHWAY_LANES)) {
            r.targetLane = candidateUp;
          } else {
            r.targetLane = Math.min(HIGHWAY_LANES - 1, candidateDown);
          }
          r.laneDecisionTimer = Math.max(r.laneDecisionTimer, 0.9);
        }
      }

      if (Math.abs(aheadM) < TRAFFIC_VAN_HALF_LEN_M && laneGap < TRAFFIC_VAN_HALF_LANE) {
        const sideDir = r.lanePos <= van.lanePos ? -1 : 1;
        r.crashed = true;
        r.crashTimer = CRASH_DURATION_SEC;
        r.crashAngleDeg = -sideDir * 22;
        r.crashSpinVel = sideDir * 320;
        r.crashHeightPx = 38;
        r.crashVelY = 260;
        r.crashSlideMps = Math.max(3, r.speedMps * 0.22);
        r.crashLaneVel = sideDir * 1.4;
        van.brakeTimer = 1.0;
        van.isBraking = true;
        if (result.type === 'none' && Math.abs(van.distanceM - player.distanceM) < 95) {
          result = {
            type: 'ai_crash',
            impactXOffsetM: van.distanceM - player.distanceM,
            impactLane: van.lanePos,
            triggerHorn: true,
            nextBumpCooldown: nextCd,
          };
        }
      }
    }

    // 2. Police vans vs solid traffic van
    for (const pv of policeVans) {
      const dx = pv.distanceM - van.distanceM;
      const laneGap = Math.abs(pv.lanePos - van.lanePos);
      if (Math.abs(dx) < TRAFFIC_VAN_HALF_LEN_M + 3.2 && laneGap < TRAFFIC_VAN_HALF_LANE + 0.14) {
        const sideDir = pv.lanePos <= van.lanePos ? -1 : 1;
        if (dx < 0) {
          pv.speedMps = Math.min(pv.speedMps, Math.max(4, van.speedMps - 2));
          pv.isBraking = true;
          pv.targetLane = Math.max(0, Math.min(HIGHWAY_LANES - 1, Math.round(van.lanePos + sideDir)));
        } else {
          pv.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, pv.lanePos + sideDir * 0.28));
        }
        van.brakeTimer = Math.max(van.brakeTimer, 0.5);
      }
    }

    // 3. Player bike vs solid traffic van
    if (!playerCrash.active) {
      const dx = player.distanceM - van.distanceM;
      const absDx = Math.abs(dx);
      const laneGap = Math.abs(player.lanePos - van.lanePos);
      if (absDx < TRAFFIC_VAN_HALF_LEN_M && laneGap < TRAFFIC_VAN_HALF_LANE) {
        const isRearEnd = dx < -1.8 && player.speedMps > van.speedMps - 1.5;
        const sideDir = player.lanePos <= van.lanePos ? -1 : 1;
        const relSpeedKmh = Math.abs(player.speedMps - van.speedMps) * 3.6;

        if (isRearEnd) {
          triggerRearEndCrash(playerCrash, player, van);
          nextCd = 0.4;
          return {
            type: 'rear_crash',
            impactXOffsetM: (van.distanceM - player.distanceM) * 0.5,
            impactLane: van.lanePos,
            triggerHorn: true,
            nextBumpCooldown: nextCd,
          };
        }

        // Side hit: push sideways strongly, wobble heavily, crash above ~25 km/h
        if (relSpeedKmh > TRAFFIC_VAN_SIDE_CRASH_KMH) {
          triggerSideCrash(playerCrash, player, van, sideDir);
          nextCd = 0.35;
          return {
            type: 'side_crash',
            impactXOffsetM: (van.distanceM - player.distanceM) * 0.5,
            impactLane: (van.lanePos + player.lanePos) * 0.5,
            triggerHorn: true,
            nextBumpCooldown: nextCd,
          };
        } else if (nextCd <= 0) {
          player.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, player.lanePos + sideDir * 0.46));
          player.laneVel = sideDir * 3.6;
          player.steerAngleDeg = sideDir * 16;
          player.laneRollDeg = sideDir * 11;
          player.speedMps = Math.max(2, player.speedMps - 2.6);
          van.baseLane = Math.max(0, Math.min(HIGHWAY_LANES - 1, van.baseLane - sideDir * 0.06));
          van.brakeTimer = 0.45;
          van.isBraking = true;
          nextCd = 0.25;
          return {
            type: 'side_bump',
            impactXOffsetM: (van.distanceM - player.distanceM) * 0.5,
            impactLane: (van.lanePos + player.lanePos) * 0.5,
            triggerHorn: true,
            nextBumpCooldown: nextCd,
          };
        }
      }
    }
  }

  result.nextBumpCooldown = nextCd;
  return result;
}
