import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_RIDER_SKIN,
  RIDER_ATLAS_PARTS,
  RIDER_SKIN_CONFIG,
  RIDER_SKIN_ORDER,
  attemptBuyRiderSkin,
  getLegacyFallbackStyle,
  isProRiderSkin,
  isRiderSkinId,
  pickRandomRiderSkin,
  resolveSkinForRender,
  validateOwnedRiders,
  validateSelectedRider,
  type RiderAtlasManifest,
} from './riderSkins';
import type { ProRiderAtlasManifest } from './proRiderConfig';

test('all 7 FX rider skins exist with exact default prices and zero real brands', () => {
  assert.deepEqual(RIDER_SKIN_ORDER, [
    'fx_black',
    'fx_red',
    'fx_blue',
    'fx_green',
    'fx_white',
    'fx_pro_black',
    'fx_pro_green',
  ]);
  assert.equal(RIDER_SKIN_CONFIG.fx_black.price, 0);
  assert.equal(RIDER_SKIN_CONFIG.fx_black.isDefault, true);
  assert.equal(RIDER_SKIN_CONFIG.fx_red.price, 400);
  assert.equal(RIDER_SKIN_CONFIG.fx_blue.price, 400);
  assert.equal(RIDER_SKIN_CONFIG.fx_green.price, 700);
  assert.equal(RIDER_SKIN_CONFIG.fx_white.price, 900);
  assert.equal(RIDER_SKIN_CONFIG.fx_pro_black.price, 600);
  assert.equal(RIDER_SKIN_CONFIG.fx_pro_green.price, 800);

  assert.equal(isProRiderSkin('fx_pro_black'), true);
  assert.equal(isProRiderSkin('fx_pro_green'), true);
  assert.equal(isProRiderSkin('fx_black'), false);

  for (const id of RIDER_SKIN_ORDER) {
    const cfg = RIDER_SKIN_CONFIG[id];
    assert.ok(cfg.name.startsWith('FX '), `skin ${id} name must use original FX brand only`);
    assert.ok(!/lacoste|nike|adidas|puma/i.test(JSON.stringify(cfg)), `skin ${id} must have zero real brands`);
  }
});

test('all 7 rider atlas PNGs, JSON manifests, and preview images exist and validate per schema', () => {
  const pubRoot = path.resolve(process.cwd(), 'public');
  for (const id of RIDER_SKIN_ORDER) {
    const cfg = RIDER_SKIN_CONFIG[id];
    const pngPath = path.join(pubRoot, cfg.atlasPng.replace(/^\//, ''));
    const jsonPath = path.join(pubRoot, cfg.atlasJson.replace(/^\//, ''));
    const previewPath = path.join(pubRoot, cfg.previewImg.replace(/^\//, ''));

    assert.ok(fs.existsSync(pngPath), `missing atlas PNG for ${id}: ${pngPath}`);
    assert.ok(fs.existsSync(jsonPath), `missing atlas JSON for ${id}: ${jsonPath}`);
    assert.ok(fs.existsSync(previewPath), `missing preview PNG for ${id}: ${previewPath}`);
    assert.ok(fs.statSync(pngPath).size > 5000, `atlas PNG too small for ${id}`);
    assert.ok(fs.statSync(previewPath).size > 1000, `preview PNG too small for ${id}`);

    const rawText = fs.readFileSync(jsonPath, 'utf8');
    assert.ok(!/lacoste|nike|adidas|puma/i.test(rawText), `manifest ${id} must not contain real brand names`);

    if (isProRiderSkin(id)) {
      const manifest = JSON.parse(rawText) as ProRiderAtlasManifest;
      assert.equal(manifest.id, id);
      assert.equal(manifest.kind, 'rigid_pose_atlas');
      assert.ok(manifest.width > 0 && manifest.height > 0);
      assert.ok(manifest.frames.seated, `rigid pose atlas ${id} must include seated pose`);
      for (const [poseName, f] of Object.entries(manifest.frames)) {
        if (!f) continue;
        assert.ok(f.w > 100 && f.h > 200, `pose ${poseName} in ${id} too small: ${f.w}x${f.h}`);
        assert.ok(
          f.x >= 0 && f.y >= 0 && f.x + f.w <= manifest.width && f.y + f.h <= manifest.height,
          `pose ${poseName} out of bounds in ${id}`
        );
        assert.ok(f.helmetScaleRatio > 0.15 && f.helmetScaleRatio < 0.75, `helmetScaleRatio invalid in ${id}.${poseName}`);
        assert.ok(f.hairClipY > 0.05 && f.hairClipY < 0.35, `hairClipY invalid in ${id}.${poseName}`);
      }
    } else {
      const manifest = JSON.parse(rawText) as RiderAtlasManifest;
      assert.equal(manifest.id, id);
      assert.ok(manifest.width > 0 && manifest.height > 0);
      for (const part of RIDER_ATLAS_PARTS) {
        const f = manifest.frames[part];
        assert.ok(f, `missing frame ${part} in ${id}`);
        assert.ok(f.w > 10 && f.h > 10, `frame ${part} in ${id} too small: ${f.w}x${f.h}`);
        assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= manifest.width && f.y + f.h <= manifest.height, `frame ${part} out of bounds in ${id}`);
      }
    }
  }
});

test('old save migration and corrupted data fall back strictly to fx_black', () => {
  // Missing ownedRiders (old save) -> only fx_black owned
  assert.deepEqual(validateOwnedRiders(undefined), ['fx_black']);
  assert.deepEqual(validateOwnedRiders(null), ['fx_black']);
  assert.deepEqual(validateOwnedRiders('corrupted'), ['fx_black']);
  assert.deepEqual(validateOwnedRiders(['invalid_skin', 123, 'track_blue']), ['fx_black']);

  // Dedupes and preserves valid owned skins + always includes fx_black
  assert.deepEqual(validateOwnedRiders(['fx_pro_green', 'fx_red', 'fx_pro_green', 'bad']), [
    'fx_black',
    'fx_red',
    'fx_pro_green',
  ]);

  // Selected rider validation
  assert.equal(validateSelectedRider('track_blue', ['fx_black']), DEFAULT_RIDER_SKIN);
  assert.equal(validateSelectedRider('vest_blue', ['fx_black', 'fx_red']), DEFAULT_RIDER_SKIN);
  assert.equal(validateSelectedRider('fx_white', ['fx_black', 'fx_red']), DEFAULT_RIDER_SKIN);
  assert.equal(validateSelectedRider('fx_pro_black', ['fx_black', 'fx_red']), DEFAULT_RIDER_SKIN);
  assert.equal(validateSelectedRider('__corrupt__', ['fx_black', 'fx_red']), DEFAULT_RIDER_SKIN);
  assert.equal(validateSelectedRider('fx_red', ['fx_black', 'fx_red']), 'fx_red');
  assert.equal(validateSelectedRider('fx_pro_black', ['fx_black', 'fx_pro_black']), 'fx_pro_black');
});

test('resolveSkinForRender maps legacy IDs cleanly and preserves fx_* IDs', () => {
  assert.equal(resolveSkinForRender('fx_green'), 'fx_green');
  assert.equal(resolveSkinForRender('fx_white'), 'fx_white');
  assert.equal(resolveSkinForRender('fx_pro_black'), 'fx_pro_black');
  assert.equal(resolveSkinForRender('fx_pro_green'), 'fx_pro_green');
  assert.equal(resolveSkinForRender('track_black'), 'fx_black');
  assert.equal(resolveSkinForRender('track_blue'), 'fx_blue');
  assert.equal(resolveSkinForRender('vest_blue'), 'fx_red');
  assert.equal(resolveSkinForRender('garbage'), 'fx_black');
  assert.equal(isRiderSkinId('fx_red'), true);
  assert.equal(isRiderSkinId('fx_pro_green'), true);
  assert.equal(isRiderSkinId('track_blue'), false);
  assert.equal(getLegacyFallbackStyle('fx_black'), 'track_black');
  assert.equal(getLegacyFallbackStyle('fx_red'), 'vest_blue');
  assert.equal(getLegacyFallbackStyle('fx_blue'), 'track_blue');
});

test('attemptBuyRiderSkin deducts DA once, guards double-tap, already-owned, and insufficient funds', () => {
  const initial = { dinars: 1000, ownedRiders: ['fx_black' as const], selectedRider: 'fx_black' as const };

  // In-flight double tap blocked
  const busy = attemptBuyRiderSkin(initial, 'fx_red', true);
  assert.equal(busy.ok, false);
  assert.equal(busy.reason, 'in_flight');
  assert.equal(busy.dinars, 1000);

  // Invalid ID blocked
  const bad = attemptBuyRiderSkin(initial, 'fx_gold', false);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'invalid_skin');
  assert.equal(bad.dinars, 1000);

  // Successful purchase deducts once, adds to owned, selects it
  const buyRed = attemptBuyRiderSkin(initial, 'fx_red', false);
  assert.equal(buyRed.ok, true);
  assert.equal(buyRed.dinars, 600);
  assert.deepEqual(buyRed.ownedRiders, ['fx_black', 'fx_red']);
  assert.equal(buyRed.selectedRider, 'fx_red');

  // Re-buying already-owned skin blocked and deducts nothing
  const dup = attemptBuyRiderSkin(
    { dinars: buyRed.dinars, ownedRiders: buyRed.ownedRiders, selectedRider: buyRed.selectedRider },
    'fx_red',
    false
  );
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'already_owned');
  assert.equal(dup.dinars, 600);

  // Buy anime black cleanly with exact remaining balance
  const buyProBlack = attemptBuyRiderSkin(
    { dinars: buyRed.dinars, ownedRiders: buyRed.ownedRiders, selectedRider: buyRed.selectedRider },
    'fx_pro_black',
    false
  );
  assert.equal(buyProBlack.ok, true);
  assert.equal(buyProBlack.dinars, 0);
  assert.deepEqual(buyProBlack.ownedRiders, ['fx_black', 'fx_red', 'fx_pro_black']);
  assert.equal(buyProBlack.selectedRider, 'fx_pro_black');

  // Insufficient funds deducts nothing
  const broke = attemptBuyRiderSkin(
    { dinars: buyProBlack.dinars, ownedRiders: buyProBlack.ownedRiders, selectedRider: buyProBlack.selectedRider },
    'fx_pro_green',
    false
  );
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, 'insufficient_funds');
  assert.equal(broke.dinars, 0);
  assert.deepEqual(broke.ownedRiders, ['fx_black', 'fx_red', 'fx_pro_black']);
  assert.equal(broke.selectedRider, 'fx_pro_black');
});

test('pickRandomRiderSkin covers all 7 skins regardless of ownership', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 7; i++) {
    seen.add(pickRandomRiderSkin(() => (i + 0.1) / 7));
  }
  assert.equal(seen.size, 7);
  assert.ok(seen.has('fx_white'));
  assert.ok(seen.has('fx_green'));
  assert.ok(seen.has('fx_pro_black'));
  assert.ok(seen.has('fx_pro_green'));
});
