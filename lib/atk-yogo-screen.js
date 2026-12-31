/**
 * ATK YOGO 75 Pro dot-screen transport.
 *
 * The keyboard exposes the screen as a 32-byte raw-HID collection
 * (usage page 0xFF60 / usage 0x61). The command layout mirrors the protocol
 * used by ATK HUB 3.x: an 0xAA-framed request in the report payload and a
 * 0xAA-framed response whose data starts at byte 8.
 *
 * This module owns the dot screen and reads keyboard power info. It never
 * writes keymaps or firmware, and never sends the adjacent reset command.
 */

import { FRAME_BYTES, SCREEN_SIZE } from './animations.js';

export const YOGO_SCREEN_QUERY = Object.freeze({
  vendorId: 0x373b,
  productId: 0x11ff,
  usagePage: 0xff60,
  usage: 0x61,
  reportSize: 32,
});

export const YOGO_PRODUCT_PATTERN = /ATK\s+YOGO\s+75\s+PRO/i;

/**
 * Match the exact Pro dongle's raw-HID screen collection, never another ATK
 * keyboard or a similarly named receiver.
 */
export function isYogoScreenInterface(device) {
  return Boolean(device)
    && device.vendorId === YOGO_SCREEN_QUERY.vendorId
    && device.productId === YOGO_SCREEN_QUERY.productId
    && device.usagePage === YOGO_SCREEN_QUERY.usagePage
    && device.usage === YOGO_SCREEN_QUERY.usage
    && YOGO_PRODUCT_PATTERN.test(String(device.product ?? ''));
}

const CMD = Object.freeze({
  handshake: 16,
  readConfig: 20,
  writeConfigChunk: 21,
  writeConfigBegin: 47,
  powerInfo: 48, // read-only battery / power status; never probe 49 (factory reset)
  writeFrameChunk: 59,
  modeCommit: 61,
});

const HANDSHAKE_INTERVAL_MS = 3500;
const HANDSHAKE_RETRY_MS = 1000;
const HANDSHAKE_TIMEOUT_MS = 1000;
const COMMAND_TIMEOUT_MS = 1500;

function delayError(message) {
  return new Error(message);
}

export class YogoScreenSession {
  /**
   * Discover and open the one matching ATK YOGO 75 Pro screen interface.
   * @param {object} hid - the node-hid module (or a test double).
   * @returns {Promise<YogoScreenSession>}
   */
  static async open(hid, options = {}) {
    const devices = await hid.devicesAsync();
    const matches = devices.filter(isYogoScreenInterface);
    if (matches.length === 0) throw delayError('ATK YOGO 75 Pro screen interface was not found');
    if (matches.length > 1) throw delayError('More than one ATK YOGO 75 Pro screen interface is connected');
    const device = await hid.HIDAsync.open(matches[0].path);
    return new YogoScreenSession(device, matches[0], options);
  }

  constructor(device, info, options = {}) {
    this.device = device;
    this.info = info;
    this.sequence = 0;
    this.pending = new Map();
    this.lastHandshakeAt = 0;
    this.nextHandshakeAt = 0;
    this.handshakeMisses = 0;
    this.lastHandshakeError = null;
    this.handshakeIntervalMs = options.handshakeIntervalMs ?? HANDSHAKE_INTERVAL_MS;
    this.handshakeRetryMs = options.handshakeRetryMs ?? HANDSHAKE_RETRY_MS;
    this.handshakeTimeoutMs = options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS;
    this.commandTimeoutMs = options.commandTimeoutMs ?? COMMAND_TIMEOUT_MS;
    this.originalConfig = undefined;
    this.active = false;
    this.closed = false;
    this.failed = undefined;
    this._receive = this._receive.bind(this);
    this.device.on('data', this._receive);
    this.device.on('error', error => this._fail(error));
  }

  _fail(error) {
    this.failed = error instanceof Error ? error : new Error(String(error));
    this._rejectPending(this.failed);
  }

  _rejectPending(error) {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    this.pending.clear();
  }

  _receive(input) {
    let report = input;
    if (report.length >= 2 && report[0] === 0 && report[1] === 0xaa) report = report.subarray(1);
    if (report.length < 8 || report[0] !== 0xaa) return;
    const sequence = report.readUInt16LE(5);
    const entry = this.pending.get(sequence);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(sequence);
    if (report[2] === 0xff) entry.reject(new Error(`ATK screen rejected command ${report[1]}`));
    else entry.resolve(report);
  }

  async _command(command, offset = 0, payload = [], length = payload.length, wait = true, timeoutMs = this.commandTimeoutMs) {
    if (this.failed) throw this.failed;
    if (this.closed) throw new Error('ATK screen session is closed');
    const sequence = this.sequence = this.sequence % 250 + 1;
    const packet = Buffer.alloc(YOGO_SCREEN_QUERY.reportSize + 1);
    packet.set([0, 0xaa, command, offset & 0xff, (offset >> 8) & 0xff,
      length & 0xff, sequence, 0, 0]);
    if (payload.length > 0) packet.set(payload, 9);
    let reply;
    if (wait) {
      reply = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(sequence);
          reject(new Error(`ATK screen command ${command} timed out`));
        }, timeoutMs);
        this.pending.set(sequence, { resolve, reject, timer });
      });
      // Mark the rejection observed if writing the report itself fails.
      reply.catch(() => {});
    }
    try {
      await this.device.write(packet);
    } catch (error) {
      this._fail(error);
      throw error;
    }
    if (!wait) return Buffer.alloc(0);
    return await reply;
  }

  async _handshake() {
    const now = Date.now();
    if (now < this.nextHandshakeAt) return;
    this.lastHandshakeAt = now;
    try {
      await this._command(CMD.handshake, 0, [], 0, true, this.handshakeTimeoutMs);
      this.nextHandshakeAt = Date.now() + this.handshakeIntervalMs;
      this.handshakeMisses = 0;
      this.lastHandshakeError = null;
    } catch (error) {
      // A missed keepalive is not a dead HID handle: the 2.4 GHz dongle can
      // occasionally miss a reply (or the keyboard can be briefly asleep).
      // Keep streaming, retry soon, and let real node-hid errors trigger the
      // controller's reconnect path instead.
      if (!(error instanceof Error) || !/ timed out$/.test(error.message)) throw error;
      this.handshakeMisses++;
      this.lastHandshakeError = error.message;
      this.nextHandshakeAt = Date.now() + this.handshakeRetryMs;
    }
  }

  async _readConfig() {
    await this._handshake();
    const config = Buffer.alloc(64);
    for (const [offset, length] of [[0, 24], [24, 24], [48, 16]]) {
      const reply = await this._command(CMD.readConfig, offset, [], length);
      if (reply.length < 8 + length) throw new Error('ATK screen returned a short configuration');
      reply.copy(config, offset, 8, 8 + length);
    }
    return config;
  }

  async _writeConfig(config) {
    await this._handshake();
    await this._command(CMD.writeConfigBegin);
    for (const [offset, length] of [[0, 24], [24, 24], [48, 16]]) {
      await this._command(CMD.writeConfigChunk, offset, [...config.subarray(offset, offset + length)]);
    }
  }

  /**
   * Preserve the current screen configuration, then enter custom-frame mode.
   * The stored configuration is restored by stop()/close().
   */
  async start() {
    if (this.active) return;
    this.originalConfig = await this._readConfig();
    const next = Buffer.from(this.originalConfig);
    next[29] = 0;
    next[30] = 6; // custom playback mode used by ATK HUB's dot-screen workshop
    if (!next[31]) next[31] = 75;
    await this._command(CMD.modeCommit);
    await this._writeConfig(next);
    this.active = true;
  }

  /**
   * Send one complete 6×6 RGB frame. All five chunks belong to the same frame.
   * @param {Uint8Array} rgb - 108 row-major RGB bytes.
   */
  async writeFrame(rgb) {
    if (!this.active) throw new Error('ATK screen session was not started');
    if (rgb.length !== FRAME_BYTES) throw new Error('ATK screen frame must contain exactly 108 RGB bytes');
    await this._handshake();
    for (let offset = 0; offset < FRAME_BYTES; offset += 24) {
      const chunk = Array.from(rgb.subarray(offset, offset + 24));
      while (chunk.length < 24) chunk.push(0);
      await this._command(CMD.writeFrameChunk, offset, chunk, 24, false);
    }
  }

  /**
   * Read battery percentage and charging flag via CMD 0x30 (48).
   * Data starts at byte 8 after the report-id/magic/header bytes are removed:
   * byte 0 is the percentage, byte 1 is the power flag (0 on battery).
   */
  async readPower() {
    if (!this.active) throw new Error('ATK screen session was not started');
    await this._handshake();
    const reply = await this._command(CMD.powerInfo);
    if (reply.length < 10) throw new Error('ATK power reply was too short');
    const percent = Math.max(0, Math.min(100, reply[8]));
    const powerFlag = reply[9];
    return {
      percent,
      charging: powerFlag !== 0 && percent < 100,
      powerFlag,
    };
  }

  /**
   * Restore the exact screen configuration read before start().
   * Safe to call more than once. The device handle is closed afterwards.
   */
  async stop() {
    if (this.closed) return;
    if (this.active && this.originalConfig) {
      let lastError;
      // A single readback can race a sleepy 2.4G dongle. Retry the whole
      // commit/write/verify sequence so a transient miss cannot leave the
      // screen stuck in custom-frame mode after the plugin exits.
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await this._command(CMD.modeCommit);
          await this._writeConfig(this.originalConfig);
          const verified = await this._readConfig();
          if (!verified.equals(this.originalConfig)) {
            throw new Error('ATK screen configuration did not read back after restore');
          }
          lastError = undefined;
          break;
        } catch (error) {
          lastError = error;
          if (this.closed) break;
          this.lastHandshakeAt = 0;
          this.nextHandshakeAt = 0;
          await new Promise(resolve => setTimeout(resolve, 200));
        }
      }
      if (lastError) {
        await this.close().catch(() => {});
        throw lastError;
      }
      this.active = false;
    }
    await this.close();
  }

  /** Close the HID handle without restoring (used for a vanished device). */
  async close() {
    if (this.closed) return;
    this.closed = true;
    this._rejectPending(new Error('ATK screen session closed'));
    try {
      await this.device.close();
    } catch (error) {
      this.failed ??= error instanceof Error ? error : new Error(String(error));
    }
  }
}

/**
 * Exposed for tests and diagnostics: convert a decoded 6×6 frame back to hex.
 * @param {Uint8Array} rgb
 */
export function frameHex(rgb) {
  if (rgb.length !== SCREEN_SIZE * SCREEN_SIZE * 3) throw new Error('Invalid frame length');
  return Buffer.from(rgb).toString('hex');
}
