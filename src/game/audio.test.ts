import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDIO_PROFILES,
  AUDIO_SLOT_LABELS,
  computeBusGains,
  computeEngineMix,
  DEFAULT_AUDIO_VOLUME_SETTINGS,
  resolveAudioProfileId,
  TEMP_WAV_ASSETS,
} from './audioProfiles';

test('seven motorcycle audio profiles exist (4 base + 3 derived) with all 7 separate asset slots', () => {
  assert.deepEqual(Object.keys(AUDIO_PROFILES).sort(), [
    'driver_rr',
    'naked_triple',
    'peugeot_103',
    'peugeot_vogue',
    'sym_fiddle3',
    'tmax',
    'vms',
  ]);

  for (const profile of Object.values(AUDIO_PROFILES)) {
    for (const { key } of AUDIO_SLOT_LABELS) {
      const slot = profile.slots[key];
      assert.ok(slot, `missing ${key} slot on ${profile.id}`);
      assert.equal(slot.isTemporaryPlaceholder, true);
      assert.ok(slot.url.startsWith('/assets/aistudio/'));
      assert.ok(slot.clipEndSec > slot.clipStartSec);
    }
  }

  // Verify the three uploaded WAV files actually exist in public/assets/aistudio
  for (const url of Object.values(TEMP_WAV_ASSETS)) {
    const filePath = path.join(process.cwd(), 'public', url.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `expected audio asset on disk: ${filePath}`);
  }
});

test('audio profiles are acoustically differentiated: TMAX deep, DRIVER RR sporty, VMS midrange, Peugeot 103 light moped', () => {
  const tmax = AUDIO_PROFILES.tmax;
  const driver = AUDIO_PROFILES.driver_rr;
  const vms = AUDIO_PROFILES.vms;
  const moped = AUDIO_PROFILES.peugeot_103;

  assert.ok(tmax.lowShelfDb > driver.lowShelfDb);
  assert.ok(tmax.pitchAtIdle < vms.pitchAtIdle);
  assert.ok(vms.pitchAtIdle < driver.pitchAtIdle);
  assert.ok(driver.pitchAtIdle < moped.pitchAtIdle);

  assert.ok(driver.driveAmount > tmax.driveAmount);
  assert.ok(moped.highPassHz > driver.highPassHz);
  assert.ok(moped.pitchAtRedline > driver.pitchAtRedline);
});

test('engine DSP mix transitions smoothly across idle, acceleration, high RPM, and deceleration', () => {
  const profile = AUDIO_PROFILES.driver_rr;

  const idle = computeEngineMix(profile, {
    speedKmh: 0,
    maxSpeedKmh: 160,
    throttle: 0,
    brakePressure: 0,
    isWheelie: false,
  });
  assert.ok(idle.idleGain > 0.8);
  assert.equal(idle.highRpmGain, 0);
  assert.equal(idle.decelGain, 0);

  const accel = computeEngineMix(profile, {
    speedKmh: 85,
    maxSpeedKmh: 160,
    throttle: 1,
    brakePressure: 0,
    isWheelie: false,
  });
  assert.ok(accel.accelGain > 0.5);
  assert.ok(accel.playbackRateScale > idle.playbackRateScale);
  assert.ok(accel.filterCutoffHz > idle.filterCutoffHz);

  const highRpm = computeEngineMix(profile, {
    speedKmh: 158,
    maxSpeedKmh: 160,
    throttle: 1,
    brakePressure: 0,
    isWheelie: true,
  });
  assert.ok(highRpm.highRpmGain > 0.85);
  assert.ok(highRpm.rpmNormalized > 0.9);

  const decel = computeEngineMix(profile, {
    speedKmh: 110,
    maxSpeedKmh: 160,
    throttle: 0,
    brakePressure: 0.7,
    isWheelie: false,
  });
  assert.ok(decel.decelGain > 0.7);
  assert.ok(decel.brakeSquealGain > 0.1);
  assert.ok(decel.filterCutoffHz < highRpm.filterCutoffHz);

  const burnout = computeEngineMix(profile, {
    speedKmh: 0,
    maxSpeedKmh: 160,
    throttle: 0.9,
    brakePressure: 0.85,
    isWheelie: false,
    isBurnout: true,
    burnoutIntensity: 0.85,
  });
  assert.ok(burnout.rpmNormalized > 0.75);
  assert.ok(burnout.burnoutScreechGain > 0.6);
  assert.equal(idle.idlePulseDepth > 0.1, true);
  assert.equal(burnout.idlePulseDepth, 0);
});

test('master and individual volume settings compute correctly and mute silences master cleanly', () => {
  const custom = {
    ...DEFAULT_AUDIO_VOLUME_SETTINGS,
    master: 0.6,
    engine: 0.9,
    exhaustPops: 0.4,
    startupShutdown: 0.75,
    effects: 0.5,
  };

  const active = computeBusGains(custom, false);
  assert.equal(active.master, 0.6);
  assert.equal(active.engine, 0.9);
  assert.equal(active.exhaustPops, 0.4);
  assert.equal(active.startupShutdown, 0.75);
  assert.equal(active.effects, 0.5);

  const muted = computeBusGains(custom, true);
  assert.equal(muted.master, 0);
  assert.equal(muted.engine, 0.9);
});

test('resolveAudioProfileId maps all 6 bikes accurately and honors manual profile override', () => {
  assert.equal(resolveAudioProfileId('tmax', 'auto'), 'tmax');
  assert.equal(resolveAudioProfileId('driver_rr', 'auto'), 'driver_rr');
  assert.equal(resolveAudioProfileId('driver_sport', 'auto'), 'vms');
  assert.equal(resolveAudioProfileId('sym_fiddle3', 'auto'), 'sym_fiddle3');
  assert.equal(resolveAudioProfileId('naked_triple', 'auto'), 'naked_triple');
  assert.equal(resolveAudioProfileId('peugeot_vogue', 'auto'), 'peugeot_vogue');
  assert.equal(resolveAudioProfileId('tmax', 'vms'), 'vms');
  assert.equal(resolveAudioProfileId('tmax', 'peugeot_103'), 'peugeot_103');
});

test('derived audio profiles inherit existing WAV assets and model 6-speed shifts, CVT hold, and limiter bounce', () => {
  assert.equal(AUDIO_PROFILES.peugeot_vogue.derivedFrom, 'peugeot_103');
  assert.equal(AUDIO_PROFILES.sym_fiddle3.derivedFrom, 'tmax');
  assert.equal(AUDIO_PROFILES.naked_triple.derivedFrom, 'driver_rr');
  assert.equal(AUDIO_PROFILES.naked_triple.transform?.gearCount, 6);

  const g1 = computeEngineMix(AUDIO_PROFILES.naked_triple, {
    speedKmh: 40,
    maxSpeedKmh: 235,
    throttle: 1,
    brakePressure: 0,
    isWheelie: false,
  });
  const g5 = computeEngineMix(AUDIO_PROFILES.naked_triple, {
    speedKmh: 195,
    maxSpeedKmh: 235,
    throttle: 1,
    brakePressure: 0,
    isWheelie: false,
  });
  assert.ok((g5.gearIndex ?? 0) > (g1.gearIndex ?? 0));

  const cvtLow = computeEngineMix(AUDIO_PROFILES.sym_fiddle3, {
    speedKmh: 30,
    maxSpeedKmh: 105,
    throttle: 1,
    brakePressure: 0,
    isWheelie: false,
  });
  const cvtMid = computeEngineMix(AUDIO_PROFILES.sym_fiddle3, {
    speedKmh: 75,
    maxSpeedKmh: 105,
    throttle: 1,
    brakePressure: 0,
    isWheelie: false,
  });
  assert.ok(cvtMid.rpmNormalized >= cvtLow.rpmNormalized - 0.05);

  const limA = computeEngineMix(AUDIO_PROFILES.naked_triple, {
    speedKmh: 230,
    maxSpeedKmh: 235,
    throttle: 1,
    brakePressure: 0,
    isWheelie: true,
    timeSec: 0.0,
  });
  const limB = computeEngineMix(AUDIO_PROFILES.naked_triple, {
    speedKmh: 230,
    maxSpeedKmh: 235,
    throttle: 1,
    brakePressure: 0,
    isWheelie: true,
    timeSec: 0.05,
  });
  assert.ok(limA.rpmNormalized > 0.8 && limB.rpmNormalized > 0.8);
});
