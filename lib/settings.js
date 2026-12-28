/**
 * Pure configuration helpers shared by the host, the settings UI endpoint and
 * the tests. User-facing preferences live under `states`, `screenEnabled`,
 * `voiceEnabled` and `sendOnRelease`; the trigger keys remain root fields.
 */

import {
  DISPLAY_STATES,
  STATE_VISUAL_DEFAULTS,
  normalizeVisualState,
} from './animations.js';

export const DEFAULT_FRAME_RATE = 12;
export const MIN_FRAME_RATE = 6;
export const MAX_FRAME_RATE = 20;

function normalizeKey(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const key = value.trim();
  if (key === '') return '';
  return /^[A-Za-z0-9]{1,24}$/.test(key) ? key : fallback;
}

function normalizeFrameRate(value, fallback = DEFAULT_FRAME_RATE) {
  const requested = Number(value);
  return Number.isFinite(requested)
    ? Math.max(MIN_FRAME_RATE, Math.min(MAX_FRAME_RATE, Math.round(requested)))
    : fallback;
}

/** Fill all six states, preserving valid per-field choices and repairing bad ones. */
export function normalizeStates(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  const states = {};
  for (const state of DISPLAY_STATES) {
    states[state] = normalizeVisualState(state, value[state]);
  }
  return states;
}

export function defaultSettings() {
  return {
    screenEnabled: true,
    voiceEnabled: true,
    sendOnRelease: true,
    frameRate: DEFAULT_FRAME_RATE,
    states: normalizeStates(),
  };
}

export function normalizeConfig(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    pushToTalkKey: normalizeKey(value.pushToTalkKey ?? value.pttKey, 'F8') || 'F8',
    cancelKey: normalizeKey(value.cancelKey, 'F9'),
    screenEnabled: value.screenEnabled !== false,
    voiceEnabled: value.voiceEnabled !== false,
    sendOnRelease: value.sendOnRelease !== false,
    frameRate: normalizeFrameRate(value.frameRate),
    states: normalizeStates(value.states),
  };
}

/** Public settings payload — never includes the two trigger keys. */
export function settingsView(config) {
  const normalized = normalizeConfig(config);
  return {
    screenEnabled: normalized.screenEnabled,
    voiceEnabled: normalized.voiceEnabled,
    sendOnRelease: normalized.sendOnRelease,
    frameRate: normalized.frameRate,
    states: normalized.states,
  };
}

/** Defaults for the reset button, leaving the trigger aliases untouched. */
export function defaultSettingsView() {
  return defaultSettings();
}

/**
 * Merge a saved settings payload onto an existing normalized config.
 * Unknown or malformed entries are dropped/repaired by normalizeConfig; the
 * resulting object is always the complete raw config to write.
 */
export function applySettingsPatch(config, patch) {
  const current = normalizeConfig(config);
  const value = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  const patchStates = value.states && typeof value.states === 'object' && !Array.isArray(value.states)
    ? value.states : {};
  const states = {};
  for (const state of DISPLAY_STATES) {
    const base = current.states[state] || STATE_VISUAL_DEFAULTS[state];
    const incoming = patchStates[state];
    states[state] = normalizeVisualState(state, {
      ...base,
      ...(incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? incoming : {}),
    });
  }
  return normalizeConfig({
    ...current,
    screenEnabled: typeof value.screenEnabled === 'boolean' ? value.screenEnabled : current.screenEnabled,
    voiceEnabled: typeof value.voiceEnabled === 'boolean' ? value.voiceEnabled : current.voiceEnabled,
    sendOnRelease: typeof value.sendOnRelease === 'boolean' ? value.sendOnRelease : current.sendOnRelease,
    frameRate: value.frameRate !== undefined ? value.frameRate : current.frameRate,
    states,
  });
}

/** Basic structural validation for POST bodies; malformed data gets a 400. */
export function validateSettingsPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return 'settings payload must be an object';
  for (const key of ['screenEnabled', 'voiceEnabled', 'sendOnRelease']) {
    if (patch[key] !== undefined && typeof patch[key] !== 'boolean') return `${key} must be a boolean`;
  }
  if (patch.frameRate !== undefined) {
    const rate = Number(patch.frameRate);
    if (!Number.isFinite(rate) || rate < MIN_FRAME_RATE || rate > MAX_FRAME_RATE) {
      return `frameRate must be between ${MIN_FRAME_RATE} and ${MAX_FRAME_RATE}`;
    }
  }
  if (patch.states !== undefined) {
    if (!patch.states || typeof patch.states !== 'object' || Array.isArray(patch.states)) {
      return 'states must be an object';
    }
    for (const state of DISPLAY_STATES) {
      const entry = patch.states[state];
      if (entry === undefined) continue;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return `states.${state} must be an object`;
      if (entry.animation !== undefined && typeof entry.animation !== 'string') return `states.${state}.animation must be a string`;
      if (entry.color !== undefined && typeof entry.color !== 'string') return `states.${state}.color must be a string`;
    }
  }
  return null;
}
