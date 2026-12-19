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

export function computeBikeStats(bikeId: BikeModelId, upgrades: Partial<UpgradeLevels>): BikeStats {
  const spec = getBikeSpec(bikeId);
  const eng = Math.max(1, Math.min(4, upgrades.engine ?? 1)) - 1;
  const cvt = Math.max(1, Math.min(4, upgrades.cvt ?? 1)) - 1;
  const tires = Math.max(1, Math.min(4, upgrades.tires ?? 1)) - 1;
  const brakes = Math.max(1, Math.min(4, upgrades.brakes ?? 1)) - 1;
  const oil = Math.max(1, Math.min(4, upgrades.oil ?? 1)) - 1;

  const maxSpeedKmh = spec.baseTopSpeedKmh + eng * 10 + cvt * 4 + oil * 2;
  return {
    maxSpeedKmh,
    maxSpeedMps: maxSpeedKmh / 3.6,
    accelRate: spec.baseAccel + eng * 2.5 + cvt * 2.5 + oil * 1.2,
    brakeRate: 42 + brakes * 7,
    laneSpeed: 4.8 + tires * 0.65,
    wheelieRiseRate: 48 + (spec.baseWheelieEase - 80) * 0.8 + cvt * 4,
    wheelieMaxAngle: 40,
    suspensionStiffness: 180 + tires * 15,
    suspensionDamp: 16 + tires * 2,
    wheelRadiusM: spec.wheelRadiusM,
    maxDialKmh: Math.max(spec.maxDialKmh, Math.ceil((maxSpeedKmh + 15) / 20) * 20),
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
  rawDt: number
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

  // 3. Dedicated Wheelie control (smooth rise, natural touchdown)
  const canWheelie = input.wheelieHeld && player.speedKmh >= 22 && rawBrake < 0.05;
  const prevAngle = player.wheelieAngle;

  if (canWheelie) {
    const targetAngle = stats.wheelieMaxAngle - 4;
    player.wheelieAngle += (targetAngle - player.wheelieAngle) * Math.min(1, (stats.wheelieRiseRate / 10) * dt);
    player.wheelieTimer += dt;
    if (player.wheelieAngle >= 14) {
      player.isWheelie = true;
      player.wheelieScore += Math.max(15, player.speedKmh * 0.45) * dt;
    } else {
      player.isWheelie = false;
    }
  } else {
    player.isWheelie = false;
    if (player.wheelieAngle > 0) {
      const dropSpeed = Math.max(38, player.wheelieAngle * 4.2);
      player.wheelieAngle = Math.max(0, player.wheelieAngle - dropSpeed * dt);
      if (prevAngle > 2.5 && player.wheelieAngle <= 2.5) {
        player.justTouchedDownStrength = 0.55;
        player.suspensionVel += 95;
      }
    }
  }

  // 4. Acceleration squat / Brake fork dive & spring-damper suspension
  let targetPitch = 0;
  if (player.isBurnout) targetPitch = -2.4 * player.burnoutIntensity;
  else if (rawBrake > 0.05 && player.speedMps > 2) targetPitch = -5.2 * Math.max(0.35, player.brakeRamp);
  else if (rawThrottle > 0.05 && !canWheelie) targetPitch = 2.8 * player.throttleRamp;
  player.leanPitch += (targetPitch - player.leanPitch) * Math.min(1, 10 * dt);

  const springForce = -stats.suspensionStiffness * player.suspensionOffset;
  const dampForce = -stats.suspensionDamp * player.suspensionVel;
  const burnoutVib = player.isBurnout ? Math.sin(player.rearWheelSpinRad * 1.7) * 35 : 0;
  player.suspensionVel += (springForce + dampForce + burnoutVib) * dt;
  player.suspensionOffset += player.suspensionVel * dt;
  player.suspensionOffset = Math.max(-6, Math.min(10, player.suspensionOffset));
}

export function createAiRacers(playerBikeId: BikeModelId): AiRacer[] {
  const candidates: { bikeId: BikeModelId; name: string; riderStyle: AiRacer['riderStyle']; paceKmh: number }[] = [
    { bikeId: 'tmax', name: 'Karim', riderStyle: 'track_black', paceKmh: 164 },
    { bikeId: 'driver_sport', name: 'Yacine', riderStyle: 'vest_blue', paceKmh: 154 },
    { bikeId: 'driver_rr', name: 'Amine', riderStyle: 'track_blue', paceKmh: 146 },
    { bikeId: 'driver_sport', name: 'Sofiane', riderStyle: 'track_black', paceKmh: 138 },
  ];

  // Pick 3 AI rivals prioritizing the other models so all uploaded motorcycles are showcased
  const others = candidates.filter((c) => c.bikeId !== playerBikeId);
  const same = candidates.filter((c) => c.bikeId === playerBikeId);
  const rivals = [...others, ...same].slice(0, 3);
  const startLanes = [0, 1, 3];

  return rivals.map((r, idx) => ({
    id: idx + 1,
    name: r.name,
    bikeId: r.bikeId,
    riderStyle: r.riderStyle,
    distanceM: 4 + idx * 4.5,
    lanePos: startLanes[idx],
    targetLane: startLanes[idx],
    speedMps: 9.5,
    basePaceMps: r.paceKmh / 3.6,
    laneDecisionTimer: 1.5 + idx * 0.9,
    wheelieTimer: idx === 0 ? 2.2 : 4.5,
    wheelieAngle: 0,
    wheelSpinRad: 0,
    suspensionPhase: idx * 1.3,
  }));
}

export function stepAiRacers(
  racers: AiRacer[],
  player: PlayerRaceState,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return;

  for (const r of racers) {
    // Competitive pack pacing keeps rivals visible and thrilling across the 4-lane highway
    const gap = player.distanceM - r.distanceM;
    const rubberBand = gap >= 0
      ? Math.min(7.5, gap * 0.14)
      : Math.max(-11.5, gap * 0.22);
    const targetSpeed = Math.max(18, r.basePaceMps + rubberBand);

    if (r.speedMps < targetSpeed) {
      r.speedMps = Math.min(targetSpeed, r.speedMps + 13.5 * dt);
    } else {
      r.speedMps = Math.max(targetSpeed, r.speedMps - 14 * dt);
    }

    r.distanceM += r.speedMps * dt;
    r.wheelSpinRad = (r.wheelSpinRad + (r.speedMps / 0.25) * dt) % (Math.PI * 2);
    r.suspensionPhase += dt * 7;

    // Gentle lane changes to race cleanly without crowding player
    r.laneDecisionTimer -= dt;
    if (r.laneDecisionTimer <= 0) {
      r.laneDecisionTimer = 2.4 + (r.id % 3) * 0.8;
      const candidate = (Math.round(r.lanePos) + (r.id % 2 === 0 ? 1 : -1) + HIGHWAY_LANES) % HIGHWAY_LANES;
      // Avoid steering directly into the player's current lane if close longitudinally
      if (Math.abs(r.distanceM - player.distanceM) < 8 && Math.abs(candidate - player.lanePos) < 0.7) {
        r.targetLane = (candidate + 1) % HIGHWAY_LANES;
      } else {
        r.targetLane = candidate;
      }
    }

    r.lanePos += (r.targetLane - r.lanePos) * Math.min(1, 2.2 * dt);

    // Occasional brief celebratory wheelie by AI riders
    r.wheelieTimer -= dt;
    if (r.wheelieTimer <= 0) {
      r.wheelieTimer = 5.5 + r.id * 1.4;
    }
    const aiDoingWheelie = r.wheelieTimer > 4.2 && r.speedMps > 25;
    const desiredAiWheelie = aiDoingWheelie ? 24 : 0;
    r.wheelieAngle += (desiredAiWheelie - r.wheelieAngle) * Math.min(1, 6 * dt);

    // Gentle longitudinal bump separation if player clips right behind an AI bike in the same lane
    const distDiff = Math.abs(r.distanceM - player.distanceM);
    const laneDiff = Math.abs(r.lanePos - player.lanePos);
    if (distDiff < 2.2 && laneDiff < 0.45) {
      // Softly nudge AI bike slightly away laterally or match pace without crashing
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
