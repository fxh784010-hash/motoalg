import {
  BIKES,
  CLASS_MAX_DIAL_KMH,
  getBikeAudioProfileId,
  getSameClassBikeIds,
  randomRivalCustomization,
} from './bikes';
import { getBikeSpec } from './storage';
import type {
  AiRacer,
  BikeModelId,
  BikeStats,
  InputState,
  PlayerRaceState,
  UpgradeLevels,
} from './types';

export const RACE_LENGTH_M = 3000;
export const HIGHWAY_LANES = 4;
export const WHEELIE_BALANCE_MIN_DEG = 26;
export const WHEELIE_BALANCE_MAX_DEG = 44;

export function computeLaneDepthScale(lanePos: number): number {
  const t = Math.max(0, Math.min(1, lanePos / (HIGHWAY_LANES - 1)));
  return 0.90 + t * 0.10;
}

export function computeBikeStats(bikeId: BikeModelId, upgrades: Partial<UpgradeLevels>): BikeStats {
  const spec = getBikeSpec(bikeId);
  const eng = Math.max(1, Math.min(4, upgrades.engine ?? 1)) - 1;
  const cvt = Math.max(1, Math.min(4, upgrades.cvt ?? 1)) - 1;
  const tires = Math.max(1, Math.min(4, upgrades.tires ?? 1)) - 1;
  const brakes = Math.max(1, Math.min(4, upgrades.brakes ?? 1)) - 1;
  const oil = Math.max(1, Math.min(4, upgrades.oil ?? 1)) - 1;

  const isMoped = spec.bikeClass === 'Moped';
  const maxSpeedKmh = spec.baseTopSpeedKmh + eng * (isMoped ? 3 : 8) + cvt * (isMoped ? 1 : 3) + oil * (isMoped ? 1 : 2);
  const accelBoost = isMoped ? 0.8 : 2.0;
  const dialScale = CLASS_MAX_DIAL_KMH[spec.bikeClass] ?? spec.maxDialKmh;

  return {
    maxSpeedKmh,
    maxSpeedMps: maxSpeedKmh / 3.6,
    accelRate: spec.baseAccel + eng * accelBoost + cvt * accelBoost + oil * 0.8,
    brakeRate: 28 + (spec.baseBraking / 100) * 20 + brakes * 6.5,
    laneSpeed: 4.5 + (spec.baseBalance / 100) * 1.1 + tires * 0.55,
    wheelieRiseRate: 26 + (spec.baseWheelieEase / 100) * 32 + cvt * 3.5,
    wheelieMaxAngle: isMoped ? 34 : 40,
    suspensionStiffness: 170 + tires * 15,
    suspensionDamp: 15 + tires * 2,
    wheelRadiusM: spec.wheelRadiusM,
    maxDialKmh: dialScale,
    weightKg: spec.weightKg,
    gears: spec.gears,
  };
}

export function createInitialPlayerRaceState(): PlayerRaceState {
  return {
    distanceM: 0,
    speedMps: 10, // smooth rolling launch once PLAY is pressed
    speedKmh: 36,
    lanePos: 2, // second from bottom on 4-lane highway
    laneVel: 0,
    wheelieAngle: 0,
    leanPitch: 0,
    suspensionOffset: 0,
    suspensionVel: 0,
    wheelieVelDeg: 0,
    riderLeanDeg: 0,
    riderLeanVel: 0,
    laneRollDeg: 0,
    inWheelieBalanceZone: false,
    wheelSpinRad: 0,
    rearWheelSpinRad: 0,
    isWheelie: false,
    isBraking: false,
    isBurnout: false,
    burnoutIntensity: 0,
    throttleRamp: 0,
    brakeRamp: 0,
    steerAngleDeg: 0,
    wheelieTimer: 0,
    wheelieScore: 0,
    topSpeedKmh: 36,
    justTouchedDownStrength: 0,
  };
}

export function stepPlayerRacePhysics(
  player: PlayerRaceState,
  input: InputState,
  stats: BikeStats,
  rawDt: number,
  allowWheelieOverflip = false
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  player.justTouchedDownStrength = 0;

  // 1. Progressive throttle, progressive braking, smooth coasting & stationary burnout
  const rawThrottle = Math.max(0, Math.min(1, input.throttle ?? (input.accelerate ? 1 : 0)));
  const rawBrake = Math.max(0, Math.min(1, input.brakePressure ?? (input.brake ? 1 : 0)));

  // Stationary / low-speed burnout: holding both brake and throttle together locks front brake & spins rear tire
  const doingBurnout = rawBrake > 0.25 && rawThrottle > 0.22 && player.speedMps < 2.2;

  if (doingBurnout) {
    player.brakeRamp = Math.min(1, player.brakeRamp + 4.0 * dt);
    player.throttleRamp = Math.min(rawThrottle, player.throttleRamp + 2.4 * dt);
    player.isBraking = true;
    player.isBurnout = true;
    player.speedMps = Math.max(0, player.speedMps - stats.brakeRate * 1.35 * dt);
    player.burnoutIntensity = Math.max(0.25, Math.min(1, player.throttleRamp));
  } else if (rawBrake > 0.02) {
    // Progressive brake bite: light tap gives gentle slowdown; holding/dragging smoothly builds stopping power
    const targetBrake = rawBrake;
    if (player.brakeRamp < targetBrake) {
      player.brakeRamp = Math.min(targetBrake, player.brakeRamp + 2.3 * dt);
    } else {
      player.brakeRamp = Math.max(targetBrake, player.brakeRamp - 4.2 * dt);
    }
    player.throttleRamp = Math.max(0, player.throttleRamp - 4.8 * dt);
    player.isBraking = true;
    player.isBurnout = false;
    player.burnoutIntensity = 0;
    const brakeCurve = 0.22 + 0.78 * Math.pow(player.brakeRamp, 1.15);
    player.speedMps = Math.max(0, player.speedMps - stats.brakeRate * brakeCurve * dt);
  } else if (rawThrottle > 0.02) {
    player.brakeRamp = Math.max(0, player.brakeRamp - 5.5 * dt);
    // Smooth progressive throttle ramp: light tap stays gentle, sustained press builds progressively toward target
    const targetThrottle = rawThrottle;
    if (player.throttleRamp < targetThrottle) {
      player.throttleRamp = Math.min(targetThrottle, player.throttleRamp + 1.55 * dt);
    } else {
      player.throttleRamp = Math.max(targetThrottle, player.throttleRamp - 3.0 * dt);
    }
    player.isBraking = false;
    player.isBurnout = false;
    player.burnoutIntensity = 0;

    // Non-linear progressive torque curve (gentle low-end engagement, strong mid/top pull)
    const progressiveThrottle = Math.pow(player.throttleRamp, 1.35);
    const ratio = Math.min(1, player.speedMps / stats.maxSpeedMps);
    const torque = 1.15 - 0.6 * ratio * ratio;
    const wheelieSlipstream = player.isWheelie ? 1.03 : 1.0;
    player.speedMps += stats.accelRate * progressiveThrottle * torque * wheelieSlipstream * dt;
  } else {
    // Smooth release decay + aerodynamic coasting slowdown (naturally stops cleanly without jerks)
    player.brakeRamp = Math.max(0, player.brakeRamp - 4.5 * dt);
    player.throttleRamp = Math.max(0, player.throttleRamp - 2.6 * dt);
    player.isBraking = false;
    player.isBurnout = false;
    player.burnoutIntensity = 0;
    const drag = player.speedMps > 0.1 ? 1.85 + 0.045 * player.speedMps : 0;
    player.speedMps = Math.max(0, player.speedMps - drag * dt);
  }

  if (player.speedMps > stats.maxSpeedMps) {
    player.speedMps = Math.max(stats.maxSpeedMps, player.speedMps - 18 * dt);
  }

  player.speedKmh = Math.round(player.speedMps * 3.6);
  if (player.speedKmh > player.topSpeedKmh) {
    player.topSpeedKmh = player.speedKmh;
  }

  player.distanceM += player.speedMps * dt;

  // Front wheel strictly tracks forward ground velocity (0 when speed === 0);
  // Rear wheel spins fast during stationary burnout or matches ground velocity when rolling.
  const groundSpinStep = (player.speedMps / stats.wheelRadiusM) * dt;
  if (player.speedMps > 0.02) {
    player.wheelSpinRad = (player.wheelSpinRad + groundSpinStep) % (Math.PI * 2);
  }
  if (player.isBurnout) {
    const burnoutSpinRate = 24 + player.burnoutIntensity * 42;
    player.rearWheelSpinRad = (player.rearWheelSpinRad + burnoutSpinRate * dt) % (Math.PI * 2);
  } else if (player.speedMps > 0.02) {
    player.rearWheelSpinRad = (player.rearWheelSpinRad + groundSpinStep) % (Math.PI * 2);
  } else {
    player.rearWheelSpinRad = player.wheelSpinRad;
  }

  // 2. Smooth 4-lane highway steering (0 = top lane .. 3 = bottom lane)
  const keyDir = (input.laneDown ? 1 : 0) - (input.laneUp ? 1 : 0);
  const steerInput = Math.max(-1, Math.min(1, (input.steerAxis ?? 0) + keyDir));
  player.steerAngleDeg += (steerInput * 34 - player.steerAngleDeg) * Math.min(1, 14 * dt);

  if (Math.abs(steerInput) > 0.03) {
    const desiredVel = steerInput * stats.laneSpeed;
    player.laneVel += (desiredVel - player.laneVel) * Math.min(1, 14 * dt);
  } else {
    player.laneVel += (0 - player.laneVel) * Math.min(1, 12 * dt);
  }

  player.lanePos += player.laneVel * dt;
  if (player.lanePos < 0) {
    player.lanePos = 0;
    player.laneVel = Math.max(0, player.laneVel);
  } else if (player.lanePos > HIGHWAY_LANES - 1) {
    player.lanePos = HIGHWAY_LANES - 1;
    player.laneVel = Math.min(0, player.laneVel);
  }

  // 3. Physical Wheelie spring + angular velocity model around REAR wheel contact point
  const canWheelie = input.wheelieHeld && player.speedKmh >= 22 && rawBrake < 0.05;
  const prevAngle = player.wheelieAngle;
  let wheelieVel = player.wheelieVelDeg ?? 0;

  if (canWheelie) {
    player.wheelieTimer += dt;
    if (allowWheelieOverflip) {
      // Smooth spring torque lifts front wheel into balance zone (26°–44°), then gradually tips backward if held too long
      const targetAngle = player.wheelieAngle < 38 ? 42 : 66;
      const springK = player.wheelieAngle < 36 ? 26 : 11;
      const damp = player.wheelieAngle < 36 ? 7.2 : 5.4;
      const accelTorque = (targetAngle - player.wheelieAngle) * springK + (stats.wheelieRiseRate - 48) * 1.4;
      wheelieVel += (accelTorque - damp * wheelieVel) * dt;
      player.wheelieAngle = Math.max(0, Math.min(64, player.wheelieAngle + wheelieVel * dt));
    } else {
      const targetAngle = stats.wheelieMaxAngle - 4;
      const accelTorque = (targetAngle - player.wheelieAngle) * 28;
      wheelieVel += (accelTorque - 7.8 * wheelieVel) * dt;
      player.wheelieAngle = Math.max(0, Math.min(stats.wheelieMaxAngle + 2, player.wheelieAngle + wheelieVel * dt));
    }

    if (player.wheelieAngle >= 14) {
      player.isWheelie = true;
      const inBalance =
        player.wheelieAngle >= WHEELIE_BALANCE_MIN_DEG &&
        player.wheelieAngle <= WHEELIE_BALANCE_MAX_DEG;
      player.inWheelieBalanceZone = inBalance;
      const balanceMult = inBalance ? 1.35 : 1.0;
      player.wheelieScore += Math.max(15, player.speedKmh * 0.45) * balanceMult * dt;
    } else {
      player.isWheelie = false;
      player.inWheelieBalanceZone = false;
    }
  } else {
    player.isWheelie = false;
    player.inWheelieBalanceZone = false;
    if (player.wheelieAngle > 0 || Math.abs(wheelieVel) > 0.1) {
      // Gravity pulls front wheel back down onto asphalt with a physical bounce instead of a snap
      const gravityTorque = -165 - player.wheelieAngle * 5.2;
      wheelieVel += (gravityTorque - 3.6 * wheelieVel) * dt;
      player.wheelieAngle += wheelieVel * dt;
      if (player.wheelieAngle <= 0) {
        const impactVel = Math.abs(wheelieVel);
        player.wheelieAngle = 0;
        if (prevAngle > 0.2 && impactVel > 28) {
          player.justTouchedDownStrength = Math.min(1, 0.35 + impactVel / 220);
          player.suspensionVel += Math.min(155, 65 + impactVel * 0.42);
        }
        wheelieVel = impactVel > 45 ? impactVel * 0.14 : 0;
      }
    } else {
      wheelieVel = 0;
    }
  }
  player.wheelieVelDeg = wheelieVel;

  // 4. Acceleration squat / Brake fork dive, road bumps & spring-damper suspension
  let targetPitch = 0;
  if (player.isBurnout) targetPitch = -2.4 * player.burnoutIntensity;
  else if (rawBrake > 0.05 && player.speedMps > 2) targetPitch = -5.8 * Math.max(0.35, player.brakeRamp);
  else if (rawThrottle > 0.05 && !canWheelie) targetPitch = 3.2 * player.throttleRamp;
  player.leanPitch += (targetPitch - player.leanPitch) * Math.min(1, 11 * dt);

  // Subtle lane-change roll/bank (few degrees into turn)
  const targetRoll = Math.max(-7.5, Math.min(7.5, player.laneVel * 1.45));
  const curRoll = player.laneRollDeg ?? 0;
  player.laneRollDeg = curRoll + (targetRoll - curRoll) * Math.min(1, 12 * dt);

  // Delayed spring for rider torso lean (forward on accel, back on braking)
  const targetRiderLean =
    player.isBurnout
      ? -6
      : rawThrottle > 0.05
        ? 9.5 * player.throttleRamp
        : rawBrake > 0.05 && player.speedMps > 2
          ? -10.5 * player.brakeRamp
          : player.wheelieAngle * 0.18;
  const rLean = player.riderLeanDeg ?? 0;
  let rVel = player.riderLeanVel ?? 0;
  rVel += ((targetRiderLean - rLean) * 78 - 11.5 * rVel) * dt;
  player.riderLeanVel = rVel;
  player.riderLeanDeg = Math.max(-16, Math.min(16, rLean + rVel * dt));

  const springForce = -stats.suspensionStiffness * player.suspensionOffset;
  const dampForce = -stats.suspensionDamp * player.suspensionVel;
  const burnoutVib = player.isBurnout ? Math.sin(player.rearWheelSpinRad * 1.7) * 35 : 0;
  // Deterministic subtle asphalt bump impulses proportional to ground speed
  const speedRatio = Math.min(1, player.speedMps / Math.max(1, stats.maxSpeedMps));
  const bumpWave =
    (Math.sin(player.distanceM * 1.35) * 0.55 + Math.sin(player.distanceM * 3.17) * 0.45) *
    28 *
    speedRatio;
  // Fork compression impulse when braking hard / rear squat when accelerating hard
  const loadTransfer = player.isBraking && player.speedMps > 2
    ? 48 * player.brakeRamp
    : rawThrottle > 0.15 && !canWheelie
      ? -24 * player.throttleRamp
      : 0;
  player.suspensionVel += (springForce + dampForce + burnoutVib + bumpWave + loadTransfer) * dt;
  player.suspensionOffset += player.suspensionVel * dt;
  player.suspensionOffset = Math.max(-6, Math.min(10, player.suspensionOffset));
}

export function createAiRacers(playerBikeId: BikeModelId, seed = 1): AiRacer[] {
  const sameClass = getSameClassBikeIds(playerBikeId);
  const names = ['Karim', 'Yacine', 'Amine', 'Sofiane', 'Mehdi', 'Nabil'];
  const styles: AiRacer['riderStyle'][] = ['fx_black', 'fx_red', 'fx_blue', 'fx_green', 'fx_white'];
  const startLanes = [0, 1, 3];
  const playerSpec = BIKES[playerBikeId] ?? BIKES.tmax;
  const paceOffsets = [0.96, 0.91, 0.86];

  const safeSeed = Math.abs(Math.floor(seed));
  return [0, 1, 2].map((idx) => {
    // Pick rivals strictly from the same class as the player's selected bike
    const bikeId = sameClass[(idx + (sameClass.length > 1 ? 1 : 0)) % sameClass.length];
    const spec = BIKES[bikeId] ?? playerSpec;
    const basePaceKmh = Math.max(24, spec.baseTopSpeedKmh * paceOffsets[idx]);
    const launchSpeedMps = Math.min(9.5, basePaceKmh / 3.6 * 0.55);

    return {
      id: idx + 1,
      name: names[(idx + safeSeed) % names.length],
      bikeId,
      riderStyle: styles[(idx * 2 + safeSeed) % styles.length],
      customization: randomRivalCustomization(bikeId, seed * 13 + idx * 7 + 3),
      audioProfileId: getBikeAudioProfileId(bikeId),
      distanceM: 4 + idx * 4.5,
      lanePos: startLanes[idx],
      laneVel: 0,
      targetLane: startLanes[idx],
      speedMps: launchSpeedMps,
      basePaceMps: basePaceKmh / 3.6,
      laneDecisionTimer: 1.5 + idx * 0.9,
      wheelieTimer: idx === 0 ? 2.2 : 4.5,
      wheelieAngle: 0,
      wheelieVelDeg: 0,
      leanPitch: 0,
      suspensionOffset: 0,
      suspensionVel: 0,
      riderLeanDeg: 0,
      laneRollDeg: 0,
      wheelRadiusM: spec.wheelRadiusM,
      paceWavePhase: idx * 2.1,
      wheelSpinRad: 0,
      suspensionPhase: idx * 1.3,
    };
  });
}

export function stepAiRacers(
  racers: AiRacer[],
  player: PlayerRaceState,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  for (const r of racers) {
    if (r.crashed) {
      r.crashTimer = Math.max(0, (r.crashTimer ?? 0) - dt);
      r.crashSlideMps = Math.max(0, (r.crashSlideMps ?? 0) - 14 * dt);
      r.distanceM += (r.crashSlideMps ?? 0) * dt;
      r.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, r.lanePos + (r.crashLaneVel ?? 0) * dt));
      r.crashLaneVel = (r.crashLaneVel ?? 0) * Math.pow(0.2, dt);

      if ((r.crashHeightPx ?? 0) > 0 || (r.crashVelY ?? 0) > 0) {
        r.crashVelY = (r.crashVelY ?? 0) - 420 * dt;
        r.crashHeightPx = (r.crashHeightPx ?? 0) + (r.crashVelY ?? 0) * dt;
        if ((r.crashHeightPx ?? 0) <= 0) {
          r.crashHeightPx = 0;
          r.crashVelY = Math.abs(r.crashVelY ?? 0) > 65 ? -(r.crashVelY ?? 0) * 0.35 : 0;
        }
      }
      if (Math.abs(r.crashAngleDeg ?? 0) < 88) {
        r.crashAngleDeg = (r.crashAngleDeg ?? 0) + (r.crashSpinVel ?? 0) * dt;
        r.crashSpinVel = (r.crashSpinVel ?? 0) * Math.pow(0.25, dt);
        if (Math.abs(r.crashAngleDeg ?? 0) >= 82 && (r.crashHeightPx ?? 0) <= 2) {
          r.crashAngleDeg = Math.sign(r.crashAngleDeg || 1) * 86;
          r.crashSpinVel = 0;
        }
      }
      if ((r.crashTimer ?? 0) <= 0) {
        r.crashed = false;
        r.crashAngleDeg = 0;
        r.crashHeightPx = 0;
        r.crashVelY = 0;
        r.crashSpinVel = 0;
        r.speedMps = Math.max(6, r.crashSlideMps ?? 6);
      }
      continue;
    }

    // Competitive pack pacing with organic speed wave variation so rivals do not feel scripted
    const gap = player.distanceM - r.distanceM;
    const rubberBand = gap >= 0
      ? Math.min(7.5, gap * 0.14)
      : Math.max(-11.5, gap * 0.22);
    const wavePhase = (r.paceWavePhase ?? r.id * 1.7) + dt * (0.45 + (r.id % 3) * 0.14);
    r.paceWavePhase = wavePhase;
    const paceWave = Math.sin(wavePhase) * 2.2 + Math.cos(wavePhase * 0.47) * 1.1;
    const targetSpeed = Math.max(18, r.basePaceMps + rubberBand + paceWave);

    const prevSpeed = r.speedMps;
    if (r.speedMps < targetSpeed) {
      r.speedMps = Math.min(targetSpeed, r.speedMps + 13.5 * dt);
    } else {
      r.speedMps = Math.max(targetSpeed, r.speedMps - 14 * dt);
    }
    const accelMps2 = (r.speedMps - prevSpeed) / Math.max(0.0001, dt);

    r.distanceM += r.speedMps * dt;
    const wheelR = r.wheelRadiusM ?? 0.25;
    r.wheelSpinRad = (r.wheelSpinRad + (r.speedMps / wheelR) * dt) % (Math.PI * 2);
    r.suspensionPhase += dt * (4.5 + Math.min(8, r.speedMps * 0.16));

    // Spring-damper suspension & squat/dive matching player physics
    const bumpWave = (Math.sin(r.distanceM * 1.41 + r.id) * 0.6 + Math.sin(r.distanceM * 3.1) * 0.4) * 22;
    let suspOff = r.suspensionOffset ?? 0;
    let suspVel = r.suspensionVel ?? 0;
    suspVel += (-185 * suspOff - 16 * suspVel + bumpWave - accelMps2 * 1.5) * dt;
    suspOff = Math.max(-5, Math.min(8, suspOff + suspVel * dt));
    r.suspensionOffset = suspOff;
    r.suspensionVel = suspVel;

    const targetLeanPitch = Math.max(-4.5, Math.min(3.0, accelMps2 * 0.22));
    r.leanPitch = (r.leanPitch ?? 0) + (targetLeanPitch - (r.leanPitch ?? 0)) * Math.min(1, 8 * dt);
    const targetRiderLean = Math.max(-8, Math.min(8, accelMps2 * 0.55 + r.wheelieAngle * 0.15));
    r.riderLeanDeg = (r.riderLeanDeg ?? 0) + (targetRiderLean - (r.riderLeanDeg ?? 0)) * Math.min(1, 6 * dt);

    // Gentle lane changes with organic micro-drift to race cleanly without crowding player
    r.laneDecisionTimer -= dt;
    if (r.laneDecisionTimer <= 0) {
      r.laneDecisionTimer = 2.1 + (r.id % 3) * 0.85 + (Math.sin(wavePhase * 1.3) * 0.5 + 0.5) * 0.9;
      const candidate = (Math.round(r.lanePos) + (r.id % 2 === 0 ? 1 : -1) + HIGHWAY_LANES) % HIGHWAY_LANES;
      if (Math.abs(r.distanceM - player.distanceM) < 8 && Math.abs(candidate - player.lanePos) < 0.7) {
        r.targetLane = (candidate + 1) % HIGHWAY_LANES;
      } else {
        r.targetLane = candidate;
      }
    }

    const driftLane = Math.max(0, Math.min(HIGHWAY_LANES - 1, r.targetLane + Math.sin(wavePhase * 0.8) * 0.08));
    const desiredLaneVel = (driftLane - r.lanePos) * 3.0;
    const laneVel = (r.laneVel ?? 0) + (desiredLaneVel - (r.laneVel ?? 0)) * Math.min(1, 8 * dt);
    r.laneVel = laneVel;
    r.lanePos = Math.max(0, Math.min(HIGHWAY_LANES - 1, r.lanePos + laneVel * dt));
    const targetRoll = Math.max(-6.5, Math.min(6.5, laneVel * 1.4));
    r.laneRollDeg = (r.laneRollDeg ?? 0) + (targetRoll - (r.laneRollDeg ?? 0)) * Math.min(1, 10 * dt);

    // Occasional physical wheelie by AI riders (spring damped around rear wheel)
    r.wheelieTimer -= dt;
    if (r.wheelieTimer <= 0) {
      r.wheelieTimer = 5.5 + r.id * 1.4;
    }
    const aiDoingWheelie = r.wheelieTimer > 4.2 && r.speedMps > 25;
    const desiredAiWheelie = aiDoingWheelie ? 24 : 0;
    let wVel = r.wheelieVelDeg ?? 0;
    wVel += ((desiredAiWheelie - r.wheelieAngle) * 24 - 6.8 * wVel) * dt;
    r.wheelieVelDeg = wVel;
    r.wheelieAngle = Math.max(0, r.wheelieAngle + wVel * dt);

    // Gentle longitudinal bump separation if player clips right behind an AI bike in the same lane
    const distDiff = Math.abs(r.distanceM - player.distanceM);
    const laneDiff = Math.abs(r.lanePos - player.lanePos);
    if (distDiff < 2.2 && laneDiff < 0.45) {
      if (r.lanePos >= player.lanePos && r.lanePos < HIGHWAY_LANES - 1) {
        r.targetLane = Math.min(HIGHWAY_LANES - 1, Math.round(r.lanePos) + 1);
      } else if (r.lanePos > 0) {
        r.targetLane = Math.max(0, Math.round(r.lanePos) - 1);
      }
    }
  }
}

export function computeRacePlacement(playerDistanceM: number, racers: AiRacer[]): number {
  let ahead = 0;
  for (const r of racers) {
    if (r.distanceM > playerDistanceM) ahead++;
  }
  return ahead + 1;
}
