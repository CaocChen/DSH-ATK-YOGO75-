import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySettingsPatch,
  defaultSettingsView,
  normalizeConfig,
  settingsView,
  validateSettingsPatch,
} from '../lib/settings.js';
import {
  DISPLAY_STATES,
  STATE_ANIMATION_IDS,
  STATE_VISUAL_DEFAULTS,
} from '../lib/animations.js';

test('legacy configs gain complete defaults, feature switches and six visual states', () => {
  const config = normalizeConfig({ pushToTalkKey: 'F7', cancelKey: 'F6', sendOnRelease: false });
  assert.equal(config.pushToTalkKey, 'F7');
  assert.equal(config.cancelKey, 'F6');
  assert.equal(config.screenEnabled, true);
  assert.equal(config.voiceEnabled, true);
  assert.equal(config.sendOnRelease, false);
  assert.equal(config.frameRate, 12);
  assert.deepEqual(config.states, STATE_VISUAL_DEFAULTS);
  assert.deepEqual(Object.keys(config.states).sort(), [...DISPLAY_STATES].sort());
});

test('settings patches update toggles and states while preserving trigger keys and other states', () => {
  const base = normalizeConfig({
    pushToTalkKey: 'F7',
    cancelKey: 'F6',
    frameRate: 16,
    states: { coding: { animation: 'rain', color: '#12ab34' } },
  });
  const next = applySettingsPatch(base, {
    screenEnabled: false,
    voiceEnabled: false,
    sendOnRelease: false,
    frameRate: 20,
    states: {
      coding: { animation: 'flow', color: '#abcdef' },
      success: { animation: 'sparkle', color: '#00ff88' },
      error: { animation: 'not-real', color: 'oops' },
    },
  });
  assert.equal(next.pushToTalkKey, 'F7');
  assert.equal(next.cancelKey, 'F6');
  assert.equal(next.screenEnabled, false);
  assert.equal(next.voiceEnabled, false);
  assert.equal(next.sendOnRelease, false);
  assert.equal(next.frameRate, 20);
  assert.deepEqual(next.states.coding, { animation: 'flow', color: '#abcdef' });
  assert.deepEqual(next.states.success, { animation: 'sparkle', color: '#00ff88' });
  assert.deepEqual(next.states.error, STATE_VISUAL_DEFAULTS.error);
  assert.deepEqual(next.states.idle, STATE_VISUAL_DEFAULTS.idle);
});

test('public settings omit trigger keys and expose all animation choices', () => {
  const view = settingsView(normalizeConfig({ pushToTalkKey: 'F7' }));
  assert.equal('pushToTalkKey' in view, false);
  assert.equal('triggers' in view, false);
  assert.deepEqual(view.states, STATE_VISUAL_DEFAULTS);
  assert.equal(view.frameRate, 12);
  const defaults = defaultSettingsView();
  assert.equal(defaults.screenEnabled, true);
  assert.equal(defaults.voiceEnabled, true);
  assert.equal(defaults.sendOnRelease, true);
  assert.deepEqual(defaults.states, STATE_VISUAL_DEFAULTS);
  for (const state of DISPLAY_STATES) {
    assert.deepEqual(Object.keys(STATE_VISUAL_DEFAULTS).includes(state), true);
    assert.ok(Array.isArray(STATE_ANIMATION_IDS[state]));
  }
});

test('settings payload validation rejects wrong shapes before the config editor is called', () => {
  assert.match(validateSettingsPatch(null), /object/);
  assert.match(validateSettingsPatch([]), /object/);
  assert.match(validateSettingsPatch({ screenEnabled: 'yes' }), /screenEnabled/);
  assert.match(validateSettingsPatch({ voiceEnabled: 1 }), /voiceEnabled/);
  assert.match(validateSettingsPatch({ sendOnRelease: null }), /sendOnRelease/);
  assert.match(validateSettingsPatch({ frameRate: 99 }), /frameRate/);
  assert.match(validateSettingsPatch({ states: [] }), /states/);
  assert.match(validateSettingsPatch({ states: { idle: 'twinkle' } }), /states\.idle/);
  assert.equal(validateSettingsPatch({
    screenEnabled: false,
    voiceEnabled: true,
    sendOnRelease: false,
    frameRate: 8,
    states: { coding: { animation: 'terminal', color: '#ff0000' } },
  }), null);
});
