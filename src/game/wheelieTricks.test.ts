import assert from 'node:assert/strict';
import test from 'node:test';
import { BIKE_ORDER } from './bikes';
import {
  ALL_WHEELIE_TRICKS,
  createWheelieTrickState,
  getCompatibleTricks,
  pickNextTrick,
  stepWheelieTrickState,
  TRICK_SWITCH_SEC,
  TRICK_TRANSITION_SEC,
} from './wheelieTricks';

test('all 7 wheelie tricks exist and compatibility matches bike frames', () => {
  assert.equal(ALL_WHEELIE_TRICKS.length, 7);
  assert.equal(getCompatibleTricks('naked_triple').length, 7);
  assert.ok(!getCompatibleTricks('tmax').includes('legs_over_bars'));
  assert.ok(!getCompatibleTricks('sym_fiddle3').includes('legs_over_bars'));
  assert.ok(!getCompatibleTricks('peugeot_vogue').includes('legs_over_bars'));
  assert.ok(!getCompatibleTricks('peugeot_vogue').includes('stand_on_seat'));
});

test('pickNextTrick never repeats the same trick twice in a row', () => {
  for (const bikeId of BIKE_ORDER) {
    let last = null;
    for (let i = 0; i < 100; i++) {
      const rngVal = (i * 0.37) % 1;
      const next = pickNextTrick(bikeId, last, () => rngVal);
      if (last !== null) {
        assert.notEqual(next, last, `${bikeId} repeated trick ${next} at step ${i}`);
      }
      assert.ok(getCompatibleTricks(bikeId).includes(next));
      last = next;
    }
  }
});

test('trick transitions ease smoothly in ~0.30s, recover safely mid-trick, and auto-switch after 3.0s', () => {
  const s = createWheelieTrickState();
  // Enter wheelie
  stepWheelieTrickState(s, 'naked_triple', 24, true, 0.05, () => 0.1);
  assert.ok(s.activeTrick !== null);
  const firstTrick = s.activeTrick;
  assert.ok(s.blend > 0 && s.blend < 1);

  // Release mid-trick -> blends cleanly back down to 0 and clears activeTrick
  for (let i = 0; i < 12; i++) {
    stepWheelieTrickState(s, 'naked_triple', 0, false, 0.05, () => 0.5);
  }
  assert.equal(s.blend, 0);
  assert.equal(s.activeTrick, null);

  // Hold wheelie long enough to trigger 3.0 s auto-switch
  stepWheelieTrickState(s, 'naked_triple', 26, true, 0.05, () => 0.0);
  const heldTrick = s.activeTrick;
  assert.notEqual(heldTrick, firstTrick, 'new wheelie should not immediately repeat last trick');

  const stepsForSwitch = Math.ceil((TRICK_SWITCH_SEC + 0.2) / 0.05);
  for (let i = 0; i < stepsForSwitch; i++) {
    stepWheelieTrickState(s, 'naked_triple', 26, true, 0.05, () => 0.42);
  }
  assert.ok(s.activeTrick !== null && s.activeTrick !== heldTrick, 'should auto-switch after 3s');
  assert.equal(Number(s.blend), 1);
  assert.ok(TRICK_TRANSITION_SEC >= 0.25 && TRICK_TRANSITION_SEC <= 0.35);
});

test('twelve_oclock adds capped visual-only pitch and triggers scrape sparks when steep', () => {
  const s = createWheelieTrickState();
  s.activeTrick = 'twelve_oclock';
  s.lastTrick = 'twelve_oclock';
  s.blend = 1;
  s.switchBlend = 1;
  s.wasWheelieActive = true;

  stepWheelieTrickState(s, 'naked_triple', 36, true, 0.05, () => 0.5);
  assert.ok(s.extraPitchDeg > 0);
  assert.ok(36 + s.extraPitchDeg <= 56 + 1e-6);
  assert.equal(s.emitScrapeSparks, true);

  // At low wheelie angle, sparks stay off
  stepWheelieTrickState(s, 'naked_triple', 12, true, 0.05, () => 0.5);
  assert.equal(s.emitScrapeSparks, false);
});
