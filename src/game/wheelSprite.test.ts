import assert from 'node:assert/strict';
import test from 'node:test';
import { BIKE_ORDER } from './bikes';
import {
  CALIPER_CANVAS_SIZE,
  CALIPER_CENTER_PX,
  CALIPER_ROTOR_RADIUS_PX,
  computeWheelAngularSpeed,
  WHEEL_CANVAS_SIZE,
  WHEEL_CENTER_PX,
  WHEEL_DESIGNS,
  WHEEL_OUTER_RADIUS_PX,
} from './wheelSprite';

test('WHEEL_DESIGNS covers all 6 bikes with valid radii and model-specific styles', () => {
  for (const id of BIKE_ORDER) {
    const spec = WHEEL_DESIGNS[id];
    assert.ok(spec, `missing wheel design for ${id}`);
    assert.ok(spec.spokeCount >= 5);
    assert.ok(spec.tireRatio > 0.1 && spec.tireRatio < 0.35);
    assert.match(spec.defaultRimHex, /^#[0-9a-fA-F]{6}$/);
    assert.match(spec.barrelHex, /^#[0-9a-fA-F]{6}$/);
    assert.match(spec.caliperAccentHex, /^#[0-9a-fA-F]{6}$/);
  }
  assert.equal(WHEEL_DESIGNS.peugeot_vogue.brakeStyle, 'drum');
  assert.equal(WHEEL_DESIGNS.tmax.brakeStyle, 'wave_disc');
  assert.equal(WHEEL_DESIGNS.naked_triple.brakeStyle, 'wave_disc');
});

test('wheel and caliper canvases are mathematically centered and dead-round', () => {
  assert.equal(WHEEL_CENTER_PX, WHEEL_CANVAS_SIZE / 2);
  assert.ok(WHEEL_OUTER_RADIUS_PX < WHEEL_CENTER_PX);
  assert.equal(CALIPER_CENTER_PX, CALIPER_CANVAS_SIZE / 2);
  assert.ok(CALIPER_ROTOR_RADIUS_PX < CALIPER_CENTER_PX);
});

test('computeWheelAngularSpeed obeys exact rolling physics omega = v / r', () => {
  assert.equal(computeWheelAngularSpeed(0, 0.3), 0);
  assert.ok(Math.abs(computeWheelAngularSpeed(30, 0.3) - 100) < 1e-9);
  assert.ok(Math.abs(computeWheelAngularSpeed(15, 0.25) - 60) < 1e-9);
  // Clamps zero/tiny radius safely instead of dividing by zero
  assert.ok(Number.isFinite(computeWheelAngularSpeed(20, 0)));
});
