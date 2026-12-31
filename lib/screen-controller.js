/**
 * Reconnecting render loop around the ATK YOGO 75 Pro dot screen.
 *
 * Power management:
 * - unchanged frames are not resent (except a slow refresh hold);
 * - after `idleBlankMs` without system input the screen is actively blanked
 *   once, then all frame and battery HID traffic stops so the keyboard
 *   firmware can enter its own sleep;
 * - any new input resumes streaming with the latest DSH state.
 */

import { DISPLAY_STATES, renderFrame } from './animations.js';
import { YogoScreenSession } from './atk-yogo-screen.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const BATTERY_POLL_MS = 60_000;
export const IDLE_BLANK_MS = 180_000;
export const STATIC_FRAME_HOLD_MS = 60_000;
export const SLEEP_POLL_MS = 500;
const BLACK_FRAME = Buffer.from(renderFrame('idle', 0, { animation: 'off' }));

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function emptyBattery() {
  return { percent: null, charging: false, powerFlag: null, updatedAt: 0, error: null };
}

export class ScreenController {
  /**
   * @param {object} options
   * @param {object} options.hid - node-hid module or test double.
   * @param {number} [options.frameRate=12]
   * @param {string} [options.initialState='idle']
   * @param {Record<string, {animation?: string, color?: string}>} [options.visuals]
   * @param {number} [options.reconnectMs=2000]
   * @param {number} [options.batteryPollMs=60000]
   * @param {object} [options.sessionOptions]
   * @param {object} [options.idleProbe] - { start(), stop(), currentIdleMs() }
   * @param {number} [options.idleBlankMs=180000] - 0 disables idle blanking.
   * @param {number} [options.staticHoldMs=60000]
   * @param {number} [options.sleepPollMs=500]
   * @param {(line: string) => void} [options.info]
   * @param {(line: string) => void} [options.warn]
   */
  constructor({
    hid,
    frameRate = 12,
    initialState = 'idle',
    reconnectMs = 2000,
    visuals = {},
    batteryPollMs = BATTERY_POLL_MS,
    sessionOptions = {},
    idleProbe,
    idleBlankMs = IDLE_BLANK_MS,
    staticHoldMs = STATIC_FRAME_HOLD_MS,
    sleepPollMs = SLEEP_POLL_MS,
    info,
    warn,
  }) {
    if (!DISPLAY_STATES.includes(initialState)) throw new Error(`Unknown display state: ${initialState}`);
    this.hid = hid;
    this.frameRate = Math.max(4, Math.min(24, Number(frameRate) || 12));
    this.state = initialState;
    this.stateSince = Date.now();
    this.reconnectMs = reconnectMs;
    this.info = info ?? (() => {});
    this.warn = warn ?? (() => {});
    this.visuals = visuals && typeof visuals === 'object' ? visuals : {};
    const poll = Number(batteryPollMs);
    this.batteryPollMs = Number.isFinite(poll) && poll >= 0 ? poll : BATTERY_POLL_MS;
    const blankAfter = Number(idleBlankMs);
    this.idleBlankMs = Number.isFinite(blankAfter) && blankAfter >= 0 ? blankAfter : IDLE_BLANK_MS;
    const hold = Number(staticHoldMs);
    this.staticHoldMs = Number.isFinite(hold) && hold > 0 ? hold : STATIC_FRAME_HOLD_MS;
    const sleepPoll = Number(sleepPollMs);
    this.sleepPollMs = Number.isFinite(sleepPoll) && sleepPoll >= 4 ? sleepPoll : SLEEP_POLL_MS;
    this.idleProbe = idleProbe;
    this.sessionOptions = sessionOptions && typeof sessionOptions === 'object' ? sessionOptions : {};
    this.battery = emptyBattery();
    this.lastBatteryAt = 0;
    this.session = undefined;
    this.running = false;
    this.loopPromise = undefined;
    this.nextConnectAt = 0;
    this.framesSent = 0;
    this.lastFrameAt = 0;
    this.lastError = null;
    this.lastActivityAt = Date.now();
    this.sleeping = false;
    this.sleepingSince = 0;
    this.lastFrame = undefined;
    this.lastFrameSentAt = 0;
    this.forceFrame = true;
    this._sleepTimer = undefined;
    this._sleepResolve = undefined;
  }

  /** Change the visual state; the next changed frame is sent without waiting. */
  setState(state) {
    if (!DISPLAY_STATES.includes(state)) throw new Error(`Unknown display state: ${state}`);
    this.lastActivityAt = Date.now();
    if (state === this.state) return;
    this.state = state;
    this.stateSince = Date.now();
    this.forceFrame = true;
  }

  /** Start rendering. Safe to call once; stop() owns the returned lifecycle. */
  start() {
    if (this.running) return;
    this.running = true;
    this.lastActivityAt = Date.now();
    if (this.idleBlankMs > 0 && this.idleProbe?.start) {
      try {
        this.idleProbe.start();
      } catch (error) {
        this.warn(`system idle probe failed: ${errorMessage(error)}`);
      }
    }
    this.loopPromise = this._run();
  }

  /** Stop rendering, restore the pre-takeover configuration and close the HID handle. */
  async stop() {
    if (!this.running) {
      if (this.loopPromise) await this.loopPromise.catch(() => {});
      return;
    }
    this.running = false;
    if (this._sleepTimer) clearTimeout(this._sleepTimer);
    this._sleepResolve?.();
    await this.loopPromise.catch(error => this.warn(`ATK YOGO screen loop stopped unexpectedly: ${errorMessage(error)}`));
  }

  _snapshotDevice() {
    if (!this.session) return null;
    return {
      product: this.session.info?.product ?? 'ATK YOGO 75 PRO',
      vendorId: '0x373b',
      productId: '0x11ff',
      usagePage: '0xff60',
      usage: '0x61',
    };
  }

  snapshot() {
    return {
      connected: Boolean(this.session),
      desiredState: this.state,
      frameRate: this.frameRate,
      framesSent: this.framesSent,
      lastFrameAt: this.lastFrameAt,
      error: this.lastError,
      device: this._snapshotDevice(),
      sleeping: Boolean(this.sleeping),
      sleepingSince: this.sleeping ? this.sleepingSince : null,
      idleMs: Math.round(this._idleMs(Date.now())),
      idleBlankMs: this.idleBlankMs,
    };
  }

  batterySnapshot() {
    return {
      available: Boolean(this.session) && this.battery.percent !== null,
      percent: this.battery.percent,
      charging: this.battery.charging,
      powerFlag: this.battery.powerFlag,
      updatedAt: this.battery.updatedAt || null,
      error: this.battery.error,
    };
  }

  async _connect() {
    if (Date.now() < this.nextConnectAt) return;
    this.nextConnectAt = Date.now() + this.reconnectMs;
    let session;
    try {
      session = await YogoScreenSession.open(this.hid, this.sessionOptions);
      await session.start();
      this.session = session;
      this.battery = emptyBattery();
      this.lastBatteryAt = 0;
      this.lastError = null;
      this.stateSince = Date.now();
      this.lastActivityAt = Date.now();
      this.lastFrame = undefined;
      this.lastFrameSentAt = 0;
      this.forceFrame = true;
      this.sleeping = false;
      this.sleepingSince = 0;
      this.info(`ATK YOGO 75 Pro screen connected (${session.info?.product ?? 'YOGO 75 PRO'})`);
    } catch (error) {
      const message = errorMessage(error);
      if (session) await session.close().catch(() => {});
      if (/was not found/i.test(message)) this.lastError = null;
      else this.lastError = message;
    }
  }

  async _loseSession(reason) {
    const session = this.session;
    this.session = undefined;
    this.battery = emptyBattery();
    this.lastBatteryAt = 0;
    this.lastError = reason;
    this.nextConnectAt = Date.now() + this.reconnectMs;
    this.sleeping = false;
    this.sleepingSince = 0;
    this.lastFrame = undefined;
    this.lastFrameSentAt = 0;
    this.forceFrame = true;
    this.warn(`ATK YOGO 75 Pro screen unavailable: ${reason}`);
    if (session) await session.close().catch(() => {});
  }

  async _pollBattery() {
    this.lastBatteryAt = Date.now();
    const session = this.session;
    if (!session) return;
    try {
      const power = await session.readPower();
      if (this.session !== session) return;
      this.battery = {
        percent: power.percent,
        charging: power.charging,
        powerFlag: power.powerFlag,
        updatedAt: Date.now(),
        error: null,
      };
    } catch (error) {
      if (this.session !== session) return;
      // Battery polling is best-effort; keep the last good reading and the
      // screen session alive. Real HID failures still surface on the next frame.
      this.battery = { ...this.battery, error: errorMessage(error) };
    }
  }

  _idleMs(now = Date.now()) {
    try {
      const probed = this.idleProbe?.currentIdleMs?.(now);
      if (Number.isFinite(probed)) return Math.max(0, probed);
    } catch { /* fall back to the quiet-state timer */ }
    return Math.max(0, now - this.lastActivityAt);
  }

  _wait(ms) {
    return new Promise(resolve => {
      this._sleepResolve = resolve;
      this._sleepTimer = setTimeout(() => {
        this._sleepTimer = undefined;
        this._sleepResolve = undefined;
        resolve();
      }, Math.max(1, ms));
    });
  }

  async _enterSleep(session, now) {
    try {
      await session.writeFrame(BLACK_FRAME);
      const sentAt = Date.now();
      this.framesSent++;
      this.lastFrameAt = sentAt;
      this.lastFrameSentAt = sentAt;
      this.lastFrame = BLACK_FRAME;
      this.lastError = null;
    } catch (error) {
      await this._loseSession(errorMessage(error));
      return;
    }
    this.sleeping = true;
    this.sleepingSince = Date.now();
    this.forceFrame = false;
    this.info(`no input for ${Math.round(this._idleMs(now) / 1000)}s: screen blanked and HID streaming paused`);
  }

  _wake(now) {
    this.sleeping = false;
    this.sleepingSince = 0;
    this.stateSince = now;
    this.forceFrame = true;
    this.info('input detected: screen streaming resumed');
  }

  async _renderOnce(now) {
    const session = this.session;
    if (!session) return;
    const frame = Buffer.from(renderFrame(this.state, now - this.stateSince, this.visuals[this.state]));
    const unchanged = Boolean(this.lastFrame) && frame.equals(this.lastFrame);
    const holdExpired = now - this.lastFrameSentAt >= this.staticHoldMs;
    if (this.forceFrame || !unchanged || holdExpired) {
      this.forceFrame = false;
      try {
        await session.writeFrame(frame);
        const sentAt = Date.now();
        this.framesSent++;
        this.lastFrameAt = sentAt;
        this.lastFrameSentAt = sentAt;
        this.lastFrame = frame;
        this.lastError = null;
      } catch (error) {
        await this._loseSession(errorMessage(error));
        return;
      }
    }
    if (this.running && !this.sleeping && this.batteryPollMs > 0
      && Date.now() - this.lastBatteryAt >= this.batteryPollMs) {
      await this._pollBattery();
    }
  }

  async _stopIdleProbe() {
    try {
      await this.idleProbe?.stop?.();
    } catch (error) {
      this.warn(`system idle probe failed to stop: ${errorMessage(error)}`);
    }
  }

  async _run() {
    try {
      while (this.running) {
        const tickStarted = Date.now();
        if (!this.session) await this._connect();
        if (this.session) {
          if (this.idleBlankMs > 0 && this._idleMs(tickStarted) >= this.idleBlankMs) {
            if (!this.sleeping) await this._enterSleep(this.session, tickStarted);
          } else {
            if (this.sleeping) this._wake(tickStarted);
            await this._renderOnce(tickStarted);
          }
        }
        if (!this.running) break;
        const interval = this.sleeping ? this.sleepPollMs : 1000 / this.frameRate;
        await this._wait(Math.max(4, Math.round(interval - (Date.now() - tickStarted))));
      }
    } finally {
      this.running = false;
      await this._restore();
      await this._stopIdleProbe();
    }
  }

  async _restore() {
    const session = this.session;
    this.session = undefined;
    this.sleeping = false;
    this.sleepingSince = 0;
    this.lastFrame = undefined;
    this.lastFrameSentAt = 0;
    this.forceFrame = true;
    if (!session) return;
    try {
      await session.stop();
      this.info('ATK YOGO 75 Pro screen configuration restored');
    } catch (error) {
      const message = errorMessage(error);
      this.lastError = message;
      this.warn(`ATK YOGO 75 Pro screen restore failed: ${message}`);
    }
  }
}

/** Exposed for deterministic tests. */
export { sleep };
