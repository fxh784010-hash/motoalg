import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_HUD_LAYOUT,
  HUD_CONTROL_ORDER,
  HUD_MAX_OPACITY,
  HUD_MAX_SCALE,
  HUD_MIN_OPACITY,
  HUD_MIN_SCALE,
  clampControlLayout,
  doControlsOverlap,
  getMinAllowedScale,
  normalizeHudLayout,
  resolveNonOverlappingPosition,
} from './hudLayout';

test('default HUD layout keeps all 7 controls inside bounds with no overlaps', () => {
  for (let i = 0; i < HUD_CONTROL_ORDER.length; i++) {
    const idA = HUD_CONTROL_ORDER[i];
    const a = DEFAULT_HUD_LAYOUT.controls[idA];
    assert.ok(a.xPct > 0 && a.xPct < 100, `${idA} xPct out of range`);
    assert.ok(a.yPct > 0 && a.yPct < 100, `${idA} yPct out of range`);
    assert.equal(a.scale, 1);
    assert.equal(a.opacity, 1);
    for (let j = i + 1; j < HUD_CONTROL_ORDER.length; j++) {
      const idB = HUD_CONTROL_ORDER[j];
      const b = DEFAULT_HUD_LAYOUT.controls[idB];
      assert.equal(
        doControlsOverlap(idA, a, idB, b, 1280, 720, 0),
        false,
        `default controls overlap: ${idA} vs ${idB}`
      );
    }
  }
});

test('clampControlLayout enforces safe margins, scale bounds, opacity bounds, and >=48px touch targets', () => {
  const clamped = clampControlLayout(
    'steer',
    { xPct: -20, yPct: 140, scale: 0.1, opacity: 0.05 },
    1280,
    720
  );
  assert.ok(clamped.xPct > 4);
  assert.ok(clamped.yPct < 96);
  assert.ok(clamped.scale >= HUD_MIN_SCALE && clamped.scale >= getMinAllowedScale('steer'));
  assert.equal(clamped.opacity, HUD_MIN_OPACITY);

  const clampedHi = clampControlLayout(
    'pause',
    { xPct: 120, yPct: -10, scale: 3, opacity: 2 },
    1280,
    720
  );
  assert.ok(clampedHi.xPct < 99);
  assert.ok(clampedHi.yPct > 1);
  assert.equal(clampedHi.scale, HUD_MAX_SCALE);
  assert.equal(clampedHi.opacity, HUD_MAX_OPACITY);
  assert.ok(48 * getMinAllowedScale('pause') >= 47.9, 'pause touch target must stay >=48px');
});

test('resolveNonOverlappingPosition pushes dragged control cleanly away from neighbors', () => {
  const brakePos = DEFAULT_HUD_LAYOUT.controls.brake;
  const resolved = resolveNonOverlappingPosition(
    DEFAULT_HUD_LAYOUT,
    'steer',
    { xPct: brakePos.xPct, yPct: brakePos.yPct },
    1280,
    720
  );
  assert.equal(
    doControlsOverlap('steer', resolved, 'brake', brakePos, 1280, 720, 0),
    false,
    'resolved steer should not overlap brake'
  );
});

test('normalizeHudLayout handles corrupted or partial saved data safely', () => {
  const fromNull = normalizeHudLayout(null);
  assert.equal(fromNull.customized, false);
  assert.deepEqual(fromNull.controls, DEFAULT_HUD_LAYOUT.controls);

  const partial = normalizeHudLayout({
    customized: true,
    controls: {
      gas: { xPct: 80, yPct: 70, scale: 1.25, opacity: 0.8 },
    },
  });
  assert.equal(partial.customized, true);
  assert.equal(partial.controls.gas.xPct, 80);
  assert.equal(partial.controls.gas.scale, 1.25);
  assert.equal(partial.controls.gas.opacity, 0.8);
  assert.equal(partial.controls.steer.xPct, DEFAULT_HUD_LAYOUT.controls.steer.xPct);
});
