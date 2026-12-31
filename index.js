/**
 * Host half of the ATK YOGO 75 Pro × DeepSeek Harness bridge.
 *
 * It owns the dot-matrix hardware through node-hid, derives display states from
 * DSH agent lifecycle events, and exposes a tiny same-host HTTP bridge for the
 * browser half (microphone capture, PTT keys and draft insertion).
 */

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISPLAY_STATES, SUCCESS_FLASH_MS } from './lib/animations.js';
import { SystemIdleProbe } from './lib/idle-probe.js';
import { ScreenController } from './lib/screen-controller.js';
import {
  applySettingsPatch,
  defaultSettingsView,
  normalizeConfig,
  settingsView,
  validateSettingsPatch,
} from './lib/settings.js';

const require = createRequire(import.meta.url);
const hid = require('./vendor/node_modules/node-hid');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const inject = ['agents', 'webServer'];

export const API_PREFIX = '/api/atk-yogo-75-pro';
const MAX_BODY_BYTES = 64 * 1024;
const VOICE_LISTEN_LIMIT_MS = 135_000;
const VOICE_TRANSCRIBE_LIMIT_MS = 60_000;
const ERROR_FLASH_MS = 1_900;

function logInfo(line) {
  console.info(`[atk-yogo-75-pro] ${line}`);
}

function logWarn(line) {
  console.warn(`[atk-yogo-75-pro] ${line}`);
}

function jsonReply(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': String(body.length),
  });
  res.end(body);
}

function isAllowedWriteOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin fetches from a custom shell may omit it
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'dsh-app:' || parsed.protocol === 'file:') return true;
    const host = typeof req.headers.host === 'string' ? req.headers.host.toLowerCase() : '';
    return host !== '' && parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

async function readJsonBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > MAX_BODY_BYTES) throw new Error('request body is too large');
    chunks.push(buffer);
  }
  if (bytes === 0) return {};
  const value = JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON body must be an object');
  return value;
}

function safeText(value, max = 240) {
  return typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max) : '';
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} rawConfig
 */
export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const activeAgents = new Set();
  for (const agent of ctx.agents.list()) {
    if (agent?.status === 'running') activeAgents.add(agent);
  }

  const idleProbe = new SystemIdleProbe(
    path.join(__dirname, 'vendor', 'idle-probe', 'IdleProbe.exe'),
    { info: logInfo, warn: logWarn },
  );
  const screen = new ScreenController({
    hid,
    frameRate: config.frameRate,
    initialState: activeAgents.size > 0 ? 'coding' : 'idle',
    reconnectMs: 2000,
    visuals: config.states,
    idleProbe,
    info: logInfo,
    warn: logWarn,
  });

  /** @type {{phase: 'idle'|'listening'|'transcribing', source: string|null, startedAt: number|null, owner: string|null}} */
  let voice = { phase: 'idle', source: null, startedAt: null, owner: null };
  /** @type {{state: 'success'|'error', until: number}|null} */
  let transient = null;
  let transientTimer;
  let voiceTimer;
  let revision = 1;
  let lastOutcome = '';

  const displayState = () => {
    if (transient) return transient.state;
    if (voice.phase === 'listening') return 'listening';
    if (voice.phase === 'transcribing') return 'transcribing';
    return activeAgents.size > 0 ? 'coding' : 'idle';
  };

  const refresh = () => {
    const next = displayState();
    if (config.screenEnabled && DISPLAY_STATES.includes(next)) screen.setState(next);
    revision++;
  };

  const clearTransient = () => {
    if (transientTimer) clearTimeout(transientTimer);
    transientTimer = undefined;
    transient = null;
  };

  const flash = (state, milliseconds) => {
    if (transientTimer) clearTimeout(transientTimer);
    transient = { state, until: Date.now() + milliseconds };
    transientTimer = setTimeout(() => {
      transientTimer = undefined;
      transient = null;
      refresh();
    }, milliseconds);
    refresh();
  };

  const clearVoiceTimer = () => {
    if (voiceTimer) clearTimeout(voiceTimer);
    voiceTimer = undefined;
  };

  const armVoiceTimer = milliseconds => {
    clearVoiceTimer();
    voiceTimer = setTimeout(() => {
      voiceTimer = undefined;
      if (voice.phase !== 'idle') {
        voice = { phase: 'idle', source: null, startedAt: null, owner: null };
        lastOutcome = '语音会话超时，已自动结束';
        refresh();
      }
    }, milliseconds);
  };

  const resetVoice = () => {
    clearVoiceTimer();
    voice = { phase: 'idle', source: null, startedAt: null, owner: null };
  };

  const screenSnapshot = () => {
    if (config.screenEnabled) return screen.snapshot();
    return {
      connected: false,
      disabled: true,
      desiredState: displayState(),
      frameRate: config.frameRate,
      framesSent: 0,
      lastFrameAt: 0,
      error: null,
      device: null,
      sleeping: false,
      sleepingSince: null,
      idleMs: null,
      idleBlankMs: 0,
    };
  };

  const batterySnapshot = () => {
    if (config.screenEnabled) return screen.batterySnapshot();
    return {
      available: false,
      percent: null,
      charging: false,
      powerFlag: null,
      updatedAt: null,
      error: null,
    };
  };

  const snapshot = () => ({
    ok: true,
    revision,
    now: Date.now(),
    desiredState: displayState(),
    activeAgents: activeAgents.size,
    voice: {
      phase: voice.phase,
      source: voice.source,
      startedAt: voice.startedAt,
    },
    triggers: {
      pushToTalk: config.pushToTalkKey,
      cancel: config.cancelKey,
    },
    config: settingsView(config),
    battery: batterySnapshot(),
    screen: screenSnapshot(),
    lastOutcome,
  });

  const ptt = body => {
    const action = safeText(body.action, 24);
    const source = safeText(body.source, 24) || 'keyboard';
    const clientId = safeText(body.clientId, 96) || 'browser';
    if (action === 'down') {
      if (!config.voiceEnabled) return { accepted: false, reason: 'voice-disabled' };
      if (voice.phase !== 'idle') return { accepted: false, reason: 'busy', voice: voice.phase };
      clearTransient();
      voice = { phase: 'listening', source, startedAt: Date.now(), owner: clientId };
      lastOutcome = '';
      armVoiceTimer(VOICE_LISTEN_LIMIT_MS);
      refresh();
      return { accepted: true };
    }
    if (action === 'up') {
      if (voice.phase !== 'listening') return { accepted: false, reason: 'not-listening' };
      if (voice.owner && voice.owner !== clientId) return { accepted: false, reason: 'not-owner' };
      voice.phase = 'transcribing';
      armVoiceTimer(VOICE_TRANSCRIBE_LIMIT_MS);
      refresh();
      return { accepted: true };
    }
    if (action === 'cancel') {
      if (voice.phase === 'idle') return { accepted: false, reason: 'idle' };
      if (voice.owner && voice.owner !== clientId) return { accepted: false, reason: 'not-owner' };
      resetVoice();
      lastOutcome = '';
      refresh();
      return { accepted: true };
    }
    return { accepted: false, reason: 'unknown-action' };
  };

  const clientOutcome = body => {
    const outcome = safeText(body.outcome, 24);
    const message = safeText(body.message, 240);
    const clientId = safeText(body.clientId, 96) || 'browser';
    if (voice.phase !== 'idle' && voice.owner && voice.owner !== clientId) {
      return { accepted: false, reason: 'not-owner' };
    }
    lastOutcome = message || (outcome === 'success' ? '已插入草稿' : '');
    resetVoice();
    clearTransient();
    if (outcome === 'success') {
      transient = { state: 'success', until: Date.now() + SUCCESS_FLASH_MS };
      transientTimer = setTimeout(() => {
        transientTimer = undefined;
        transient = null;
        refresh();
      }, SUCCESS_FLASH_MS);
      refresh();
    } else if (outcome === 'error') {
      transient = { state: 'error', until: Date.now() + ERROR_FLASH_MS };
      transientTimer = setTimeout(() => {
        transientTimer = undefined;
        transient = null;
        refresh();
      }, ERROR_FLASH_MS);
      refresh();
    } else {
      refresh();
    }
    return { accepted: true };
  };

  const handler = async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!url.pathname.startsWith(`${API_PREFIX}/`)) return jsonReply(res, 404, { ok: false, error: 'not found' });
      const action = url.pathname.slice(API_PREFIX.length + 1).replace(/\/+$/, '');
      if (action === 'state') {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.setHeader('allow', 'GET, HEAD');
          return jsonReply(res, 405, { ok: false, error: 'method not allowed' });
        }
      const state = snapshot();
        if (req.method === 'HEAD') {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return res.end();
        }
        return jsonReply(res, 200, state);
      }
      if (action === 'settings' && (req.method === 'GET' || req.method === 'HEAD')) {
        const editor = ctx.get('configEditor');
        const editable = Boolean(ctx.fiber.entry && editor);
        const payload = {
          ok: true,
          editable,
          settings: settingsView(config),
          defaults: defaultSettingsView(),
          triggers: { pushToTalk: config.pushToTalkKey, cancel: config.cancelKey },
        };
        if (req.method === 'HEAD') {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return res.end();
        }
        return jsonReply(res, 200, payload);
      }
      if (action !== 'ptt' && action !== 'client-state' && action !== 'settings') {
        return jsonReply(res, 404, { ok: false, error: 'not found' });
      }
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST');
        return jsonReply(res, 405, { ok: false, error: 'method not allowed' });
      }
      if (!isAllowedWriteOrigin(req)) return jsonReply(res, 403, { ok: false, error: 'origin is not allowed' });
      let body;
      try {
        body = await readJsonBody(req);
      } catch (error) {
        return jsonReply(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
      }
      if (action === 'ptt') {
        const result = ptt(body);
        return jsonReply(res, 200, { ok: true, ...result, state: snapshot() });
      }
      if (action === 'client-state') {
        const result = clientOutcome(body);
        return jsonReply(res, 200, { ok: true, ...result, state: snapshot() });
      }
      if (action === 'settings') {
        const problem = validateSettingsPatch(body);
        if (problem) return jsonReply(res, 400, { ok: false, error: problem });
        const editor = ctx.get('configEditor');
        const entry = ctx.fiber.entry;
        if (!editor || !entry) {
          return jsonReply(res, 503, { ok: false, error: 'configuration cannot be saved in this profile' });
        }
        const nextConfig = applySettingsPatch(config, body);
        try {
          await editor.edit(entry, () => ({ ...nextConfig, states: structuredClone(nextConfig.states) }));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logWarn(`Saving settings failed: ${message}`);
          return jsonReply(res, 409, { ok: false, error: message });
        }
        return jsonReply(res, 200, { ok: true, applied: true, settings: settingsView(nextConfig) });
      }
      return jsonReply(res, 404, { ok: false, error: 'not found' });
    } catch (error) {
      logWarn(`HTTP handler failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      if (!res.headersSent) return jsonReply(res, 500, { ok: false, error: 'internal error' });
      res.end();
    }
  };

  ctx.effect(() => {
    if (config.screenEnabled) {
      screen.start();
      screen.loopPromise?.catch(error => logWarn(`screen loop: ${error?.message ?? error}`));
    }
    return () => {
      clearTransient();
      clearVoiceTimer();
      return screen.stop();
    };
  }, 'atk-yogo: screen lifecycle');

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    auth: 'anonymous',
    handler,
  }), 'atk-yogo: bridge routes');

  ctx.on('agent/created', payload => {
    const agent = payload?.agent;
    if (agent?.status === 'running' && !activeAgents.has(agent)) {
      activeAgents.add(agent);
      refresh();
    }
  });

  ctx.on('agent/status', payload => {
    const agent = payload?.agent;
    if (!agent) return;
    if (payload.status === 'running') {
      if (!activeAgents.has(agent)) {
        activeAgents.add(agent);
        refresh();
      }
    } else if (activeAgents.delete(agent)) {
      refresh();
    }
  });

  ctx.on('agent/disposed', payload => {
    if (payload?.agent && activeAgents.delete(payload.agent)) refresh();
  });

  ctx.on('agent/error', () => {
    flash('error', ERROR_FLASH_MS);
  });

  // Make startup facts visible immediately (and make disposal safe in tests).
  refresh();
}
