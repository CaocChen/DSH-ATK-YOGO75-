import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  DISPLAY_STATES,
  FRAME_BYTES,
  STATE_ANIMATION_IDS,
  STATE_VISUAL_DEFAULTS,
  SUCCESS_FLASH_MS,
  normalizeHexColor,
  normalizeVisualState,
  renderFrame,
} from '../lib/animations.js';

test('every display state produces a complete 6×6 RGB frame', () => {
  for (const state of DISPLAY_STATES) {
    for (const elapsed of [0, 125, 750, 2000]) {
      const frame = renderFrame(state, elapsed);
      assert.equal(frame.length, FRAME_BYTES);
      assert.ok(frame instanceof Uint8Array);
      assert.ok(frame.every(value => Number.isInteger(value) && value >= 0 && value <= 255));
      assert.ok(frame.some(value => value > 0));
    }
  }
});

test('coding is a red terminal: lines type in, scroll up, fade with age, and blink the cursor', () => {
  const typedEarly = renderFrame('coding', 80);
  const typedLater = renderFrame('coding', 300);
  const beforeScroll = renderFrame('coding', 600);
  const afterScroll = renderFrame('coding', 1240);
  assert.notDeepEqual(typedEarly, typedLater);

  let red = 0, green = 0, blue = 0;
  for (let i = 0; i < FRAME_BYTES; i += 3) {
    red += beforeScroll[i]; green += beforeScroll[i + 1]; blue += beforeScroll[i + 2];
  }
  assert.ok(red > green * 2.5, `red=${red} green=${green}`);
  assert.ok(red > blue * 3, `red=${red} blue=${blue}`);

  const lit = (frame, x, y) => frame[(y * 6 + x) * 3] > 80;
  const barPixels = (frame, y) => Array.from({ length: 5 }, (_, x) => frame[(y * 6 + x) * 3] > 200 && frame[(y * 6 + x) * 3 + 2] < 70)
    .filter(Boolean).length;
  assert.ok(barPixels(typedLater, 5) > barPixels(typedEarly, 5), 'the newest line should type in from the left');

  // 600ms and 1240ms are the same phase in consecutive 640ms cycles:
  // every row moved up exactly one position.
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      assert.equal(lit(afterScroll, x, y), lit(beforeScroll, x, y + 1), `row ${y} did not scroll from row ${y + 1}`);
    }
  }

  const rowMaxRed = (frame, y) => Math.max(...Array.from({ length: 6 }, (_, x) => frame[(y * 6 + x) * 3]));
  assert.ok(rowMaxRed(beforeScroll, 0) < rowMaxRed(beforeScroll, 5), 'older top rows should be dimmer');

  const pixel = (frame, x, y, channel) => frame[(y * 6 + x) * 3 + channel];
  assert.ok(pixel(typedEarly, 1, 5, 0) > 150, 'cursor should follow the one-pixel typed prefix');
  assert.ok(pixel(typedLater, 3, 5, 0) > 150, 'cursor should follow the three-pixel typed prefix');
  assert.ok(pixel(renderFrame('coding', 1140), 5, 5, 0) < 20, 'cursor blink-off frame should be dark');
  assert.ok(pixel(beforeScroll, 5, 5, 0) > 150, 'cursor blink-on frame should be bright');
  assert.equal(beforeScroll.length, 108);
});

test('listening orb moves and is clearly richer than the idle screen', () => {
  const a = renderFrame('listening', 0);
  const b = renderFrame('listening', 380);
  const idle = renderFrame('idle', 380, {
    animation: 'breathe',
    color: STATE_VISUAL_DEFAULTS.idle.color,
  });
  assert.notDeepEqual(a, b);
  const energy = frame => frame.reduce((sum, value) => sum + value, 0);
  assert.ok(energy(a) > energy(idle) * 2);
  let colourful = 0;
  for (let i = 0; i < FRAME_BYTES; i += 3) {
    const r = a[i], g = a[i + 1], bl = a[i + 2];
    if (Math.max(r, g, bl) - Math.min(r, g, bl) > 50 && Math.max(r, g, bl) > 100) colourful++;
  }
  assert.ok(colourful >= 4, `expected multiple colourful orb pixels, got ${colourful}`);
});

test('success and error states use green and red cues respectively', () => {
  const success = renderFrame('success', 260);
  const error = renderFrame('error', 150);
  let greenMax = 0, redMax = 0;
  for (let i = 0; i < FRAME_BYTES; i += 3) {
    if (success[i + 1] > success[i] && success[i + 1] > success[i + 2]) greenMax++;
    if (error[i] > error[i + 1] * 2 && error[i] > error[i + 2] * 2) redMax++;
  }
  assert.ok(greenMax >= 6);
  assert.ok(redMax >= 10);
});

test('animation rendering is deterministic for a given elapsed time', () => {
  for (const state of DISPLAY_STATES) {
    const hash = value => createHash('sha256').update(renderFrame(state, value)).digest('hex');
    assert.equal(hash(900), hash(900));
  }
});

test('unknown state falls back to idle instead of failing the render loop', () => {
  assert.deepEqual(renderFrame('made-up', 120), renderFrame('idle', 120));
});

test('every selectable animation renders a valid frame and differs from its siblings', () => {
  for (const state of DISPLAY_STATES) {
    const first = renderFrame(state, 470, { animation: STATE_ANIMATION_IDS[state][0], color: '#2bb7a3' });
    for (const animation of STATE_ANIMATION_IDS[state]) {
      const frame = renderFrame(state, 470, { animation, color: '#2bb7a3' });
      assert.equal(frame.length, FRAME_BYTES);
      assert.ok(frame.every(value => Number.isInteger(value) && value >= 0 && value <= 255));
      if (animation === 'off') assert.ok(frame.every(value => value === 0), `${state}/off should be dark`);
      if (animation !== STATE_ANIMATION_IDS[state][0]) {
        assert.notDeepEqual(frame, first, `${state}/${animation} should differ from ${STATE_ANIMATION_IDS[state][0]}`);
      }
    }
  }
});

test('a state color changes the rendered light without breaking the animation', () => {
  const blue = renderFrame('idle', 320, { animation: 'breathe', color: '#245cff' });
  const red = renderFrame('idle', 320, { animation: 'breathe', color: '#ff2a20' });
  const total = (frame, channel) => frame.reduce((sum, value, i) => sum + (i % 3 === channel ? value : 0), 0);
  assert.ok(total(blue, 2) > total(blue, 0) * 2, 'blue choice should produce a blue-dominant frame');
  assert.ok(total(red, 0) > total(red, 2) * 2, 'red choice should produce a red-dominant frame');

  const terminal = renderFrame('coding', 600, { animation: 'terminal', color: '#21d68a' });
  const redTerminal = renderFrame('coding', 600, { animation: 'terminal', color: STATE_VISUAL_DEFAULTS.coding.color });
  assert.notDeepEqual(terminal, redTerminal);
});

test('visual settings are normalized per state and malformed values fall back safely', () => {
  assert.equal(normalizeHexColor('ABC123'), '#abc123');
  assert.equal(normalizeHexColor('not-a-color', '#010203'), '#010203');
  assert.deepEqual(normalizeVisualState('idle', { animation: 'rain', color: '#ABCDEF' }), {
    animation: STATE_VISUAL_DEFAULTS.idle.animation, color: '#abcdef',
  });
  assert.deepEqual(normalizeVisualState('coding', { animation: 'rain', color: 'oops' }), {
    animation: 'rain', color: STATE_VISUAL_DEFAULTS.coding.color,
  });
  assert.deepEqual(normalizeVisualState('unknown', undefined), STATE_VISUAL_DEFAULTS.idle);
});

test('the success animation loops its 1.25 s flash for the settings preview', () => {
  assert.equal(SUCCESS_FLASH_MS, 1250);
  const early = renderFrame('success', 250, { animation: 'ripple', color: '#32d38a' });
  const wrapped = renderFrame('success', 250 + SUCCESS_FLASH_MS, { animation: 'ripple', color: '#32d38a' });
  assert.deepEqual(wrapped, early);
  // The old preview stayed black after the one-shot fade; the late frame must
  // still show the beginning of the pulse.
  const late = renderFrame('success', 1750, { animation: 'ripple', color: '#32d38a' });
  assert.ok(late.some(value => value > 60), 'success preview should not stay dark after one cycle');
  assert.ok(late.some((value, i) => i % 3 === 1 && value > late[i - 1] && value > late[i + 1]));
});

test('idle offers a swimming blue whale modeled on the ASCII Whale plugin', () => {
  assert.equal(STATE_VISUAL_DEFAULTS.idle.animation, 'whale');
  assert.equal(STATE_VISUAL_DEFAULTS.idle.color, '#4d6bfe');
  assert.ok(STATE_ANIMATION_IDS.idle.includes('whale'));
  const a = renderFrame('idle', 120, { animation: 'whale', color: STATE_VISUAL_DEFAULTS.idle.color });
  const b = renderFrame('idle', 760, { animation: 'whale', color: STATE_VISUAL_DEFAULTS.idle.color });
  assert.notDeepEqual(a, b);
  const blueTotal = frame => frame.reduce((sum, value, i) => sum + (i % 3 === 2 ? value : 0), 0);
  const redTotal = frame => frame.reduce((sum, value, i) => sum + (i % 3 === 0 ? value : 0), 0);
  assert.ok(blueTotal(a) > redTotal(a) * 2, 'default whale should use the DeepSeek blue color');
  assert.ok(a.some(value => value > 100), 'whale body should be visibly lit');
  // The eye is an intentional dark cell near the rounded head.
  // At 120 ms the whale has drifted to column 1 and bobbed down one row:
  // its eye (local x=1, y=2) lands at screen (x=2, y=3).
  const eye = (3 * 6 + 2) * 3;
  assert.ok(a[eye] < 40, 'the whale should keep a dark eye pixel');
});
