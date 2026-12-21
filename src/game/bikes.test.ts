import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  BIKES,
  BIKE_ORDER,
  BODY_COLORS,
  CLASS_MAX_DIAL_KMH,
  CLASS_RACE_DISTANCE_M,
  customizationCacheKey,
  getDefaultCustomization,
  getMaxDialForBikeClass,
  getRaceLengthForBike,
  getSameClassBikeIds,
  LIVERIES,
  normalizeCustomization,
  PAINT_FINISHES,
  RIM_COLORS,
  WILAYA_CODES,
} from './bikes';
import { computeBikeStats, createAiRacers } from './physics';
import { loadSaveData } from './storage';

test('all 6 bikes exist in BIKES config with expected classes, prices, dial scales, and race distances', () => {
  assert.deepEqual(
    [...BIKE_ORDER].sort(),
    ['driver_rr', 'driver_sport', 'naked_triple', 'peugeot_vogue', 'sym_fiddle3', 'tmax']
  );

  assert.equal(CLASS_MAX_DIAL_KMH.Moped, 80);
  assert.equal(CLASS_MAX_DIAL_KMH.Scooter, 140);
  assert.equal(CLASS_MAX_DIAL_KMH.Naked, 280);
  assert.equal(CLASS_MAX_DIAL_KMH['Maxi-scooter'], 280);

  assert.equal(CLASS_RACE_DISTANCE_M.Moped, 1000);
  assert.equal(CLASS_RACE_DISTANCE_M.Scooter, 2000);
  assert.equal(CLASS_RACE_DISTANCE_M.Naked, 3000);
  assert.equal(CLASS_RACE_DISTANCE_M['Maxi-scooter'], 3000);

  assert.equal(BIKES.tmax.unlockCost, 0);
  assert.equal(BIKES.tmax.bikeClass, 'Maxi-scooter');

  assert.equal(BIKES.sym_fiddle3.bikeClass, 'Scooter');
  assert.equal(BIKES.sym_fiddle3.unlockCost, 1200);
  assert.equal(BIKES.sym_fiddle3.baseTopSpeedKmh, 105);
  assert.equal(BIKES.sym_fiddle3.baseBalance, 80);
  assert.equal(BIKES.sym_fiddle3.baseWheelieEase, 40);
  assert.equal(BIKES.sym_fiddle3.isNew, true);

  assert.equal(BIKES.naked_triple.bikeClass, 'Naked');
  assert.equal(BIKES.naked_triple.unlockCost, 4500);
  assert.equal(BIKES.naked_triple.baseTopSpeedKmh, 235);
  assert.equal(BIKES.naked_triple.baseBalance, 60);
  assert.equal(BIKES.naked_triple.baseWheelieEase, 85);
  assert.equal(BIKES.naked_triple.gears, 6);
  assert.equal(BIKES.naked_triple.isNew, true);

  assert.equal(BIKES.peugeot_vogue.bikeClass, 'Moped');
  assert.equal(BIKES.peugeot_vogue.unlockCost, 300);
  assert.equal(BIKES.peugeot_vogue.baseTopSpeedKmh, 55);
  assert.equal(BIKES.peugeot_vogue.baseBalance, 90);
  assert.equal(BIKES.peugeot_vogue.baseWheelieEase, 25);
  assert.equal(BIKES.peugeot_vogue.specialTag, 'legendary Algerian moped');
  assert.equal(BIKES.peugeot_vogue.isNew, true);

  assert.equal(getRaceLengthForBike('peugeot_vogue'), 1000);
  assert.equal(getRaceLengthForBike('sym_fiddle3'), 2000);
  assert.equal(getRaceLengthForBike('naked_triple'), 3000);
  assert.equal(getRaceLengthForBike('tmax'), 3000);

  assert.equal(getMaxDialForBikeClass('peugeot_vogue'), 80);
  assert.equal(getMaxDialForBikeClass('sym_fiddle3'), 140);
  assert.equal(getMaxDialForBikeClass('naked_triple'), 280);
  assert.equal(getMaxDialForBikeClass('tmax'), 280);
});

test('all 6 bikes have extracted sprite assets and masks on disk', () => {
  for (const id of BIKE_ORDER) {
    const dir = path.join(process.cwd(), 'public', 'bikes', id);
    for (const f of ['body.png', 'wheel.png', 'paint_mask.png', 'rim_mask.png']) {
      assert.ok(fs.existsSync(path.join(dir, f)), `missing asset: ${id}/${f}`);
    }
  }
});

test('customization presets, normalization, and cache keys behave safely', () => {
  assert.equal(BODY_COLORS.length, 8);
  assert.equal(PAINT_FINISHES.length, 4);
  assert.equal(RIM_COLORS.length, 6);
  assert.equal(LIVERIES.length, 6);
  assert.equal(WILAYA_CODES.length, 58);

  const def = getDefaultCustomization('naked_triple');
  const norm = normalizeCustomization('naked_triple', {
    color: 'INVALID',
    finish: 'chrome',
    rimColor: 'gold',
    livery: 'algerian_flag',
    racingNumber: '9999',
    wilaya: '16',
  });
  assert.equal(norm.color, def.color);
  assert.equal(norm.finish, 'chrome');
  assert.equal(norm.rimColor, 'gold');
  assert.equal(norm.livery, 'algerian_flag');

  const k1 = customizationCacheKey('naked_triple', def);
  const k2 = customizationCacheKey('naked_triple', norm);
  assert.notEqual(k1, k2);

  // Cache key must ignore legacy racingNumber / wilaya fields
  const withLegacy = { ...norm, racingNumber: '03', wilaya: '31' };
  const withoutLegacy = { ...norm };
  delete withoutLegacy.racingNumber;
  delete withoutLegacy.wilaya;
  assert.equal(
    customizationCacheKey('naked_triple', withLegacy),
    customizationCacheKey('naked_triple', withoutLegacy)
  );
});

test('single-player rivals always spawn from the same class with random customizations', () => {
  for (const bikeId of BIKE_ORDER) {
    const playerClass = BIKES[bikeId].bikeClass;
    const allowedIds = new Set(getSameClassBikeIds(bikeId));
    const rivals = createAiRacers(bikeId, 12345);
    assert.equal(rivals.length, 3);
    for (const r of rivals) {
      assert.ok(allowedIds.has(r.bikeId), `${r.bikeId} not in class ${playerClass}`);
      assert.equal(BIKES[r.bikeId].bikeClass, playerClass);
      assert.ok(r.customization);
      assert.ok(r.audioProfileId);
    }
  }
});

test('computeBikeStats honors class dial scale and moped-safe upgrade gains', () => {
  const stockUpgrades = { engine: 1, cvt: 1, tires: 1, brakes: 1, oil: 1 };
  const maxUpgrades = { engine: 5, cvt: 5, tires: 5, brakes: 5, oil: 5 };

  const vogueStock = computeBikeStats('peugeot_vogue', stockUpgrades);
  const vogueMax = computeBikeStats('peugeot_vogue', maxUpgrades);
  assert.equal(vogueStock.maxDialKmh, 80);
  assert.ok(vogueMax.maxSpeedKmh <= 80 && vogueMax.maxSpeedKmh > vogueStock.maxSpeedKmh);

  const symStock = computeBikeStats('sym_fiddle3', stockUpgrades);
  assert.equal(symStock.maxDialKmh, 140);

  const nakedStock = computeBikeStats('naked_triple', stockUpgrades);
  assert.equal(nakedStock.maxDialKmh, 280);
  assert.equal(nakedStock.gears, 6);
  assert.ok(nakedStock.maxSpeedKmh >= 230);
});

test('loadSaveData safely defaults TMAX + driver_rr unlocked and populates customizations', () => {
  const save = loadSaveData();
  assert.ok(save.unlockedBikes.includes('tmax'));
  assert.ok(save.unlockedBikes.includes('driver_rr'));
  assert.ok(save.unlockedFinishes.includes('gloss'));
  assert.ok(save.unlockedFinishes.includes('matte'));
  for (const id of BIKE_ORDER) {
    assert.ok(save.customizations[id], `missing default customization for ${id}`);
  }
});
