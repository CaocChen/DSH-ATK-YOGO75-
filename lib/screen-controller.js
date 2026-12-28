/**
 * Reconnecting render loop around the ATK YOGO 75 Pro dot screen.
 */

import { DISPLAY_STATES, renderFrame } from './animations.js';
import { YogoScreenSession } from './atk-yogo-screen.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const BATTERY_POLL_MS = 3000;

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
   * @param {number} [options.batteryPollMs=3000]
   * @param {object} [options.sessionOptions]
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
    this._sleepTimer = undefined;
    this._sleepResolve = undefined;
  }

  /** Change the visual state; the next frame is sent without waiting for a reconnect. */
  setState(state) {
    if (!DISPLAY_STATES.includes(state)) throw new Error(`Unknown display state: ${state}`);
    if (state === this.state) return;
    this.state = state;
    this.stateSince = Date.now();
  }

  /** Start rendering. Safe to call once; stop() owns the returned lifecycle. */
  start() {
    if (this.running) return;
    this.running = true;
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

  _wait(ms) {
    return new Promise(resolve => {
      this._sleepResolve = resolve;
      this._sleepTimer = setTimeout(() => {
        this._sleepResolve = undefined;
        resolve();
      }, Math.max(1, ms));
    });
  }

  async _run() {
    try {
      while (this.running) {
        const tickStarted = Date.now();
        if (!this.session) await this._connect();
        if (this.session) {
          const frame = renderFrame(this.state, tickStarted - this.stateSince, this.visuals[this.state]);
          try {
            await this.session.writeFrame(frame);
            this.framesSent++;
            this.lastFrameAt = Date.now();
            this.lastError = null;
            if (this.running && this.batteryPollMs > 0
              && Date.now() - this.lastBatteryAt >= this.batteryPollMs) {
              await this._pollBattery();
            }
          } catch (error) {
            await this._loseSession(errorMessage(error));
          }
        }
        if (!this.running) break;
        const interval = 1000 / this.frameRate;
        await this._wait(Math.max(4, Math.round(interval - (Date.now() - tickStarted))));
      }
    } finally {
      this.running = false;
      await this._restore();
    }
  }

  async _restore() {
    const session = this.session;
    this.session = undefined;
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
