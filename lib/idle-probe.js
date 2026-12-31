/**
 * Windows system idle-time probe.
 *
 * Spawns the tiny bundled IdleProbe.exe (GetLastInputInfo) and turns its
 * "IDLE <ms>" lines into a live idle-time reading. If the helper is missing or
 * stops, currentIdleMs() returns null and the screen controller uses its
 * no-traffic fallback instead.
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';

const SAMPLE_INTERVAL_MS = 500;
const STALE_AFTER_MS = 3000;

export class SystemIdleProbe {
  /**
   * @param {string} exePath
   * @param {object} [options]
   * @param {(line: string) => void} [options.info]
   * @param {(line: string) => void} [options.warn]
   * @param {number} [options.staleMs]
   */
  constructor(exePath, { info, warn, staleMs = STALE_AFTER_MS } = {}) {
    this.exePath = exePath;
    this.info = info ?? (() => {});
    this.warn = warn ?? (() => {});
    this.staleMs = staleMs;
    this.child = undefined;
    this.lastIdleMs = null;
    this.lastSampleAt = 0;
    this.stopping = false;
  }

  start() {
    if (this.child) return;
    if (!this.exePath || !existsSync(this.exePath)) {
      this.warn('system idle probe is unavailable; falling back to quiet-state sleep timer');
      return;
    }

    let child;
    try {
      child = spawn(this.exePath, [String(SAMPLE_INTERVAL_MS)], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      this.warn(`system idle probe failed to start: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    this.child = child;
    this.lastIdleMs = null;
    this.lastSampleAt = 0;
    this.stopping = false;

    child.once('error', error => {
      if (this.child === child) this.child = undefined;
      this.lastIdleMs = null;
      this.lastSampleAt = 0;
      this.warn(`system idle probe error: ${error instanceof Error ? error.message : String(error)}`);
    });
    child.once('exit', (code, signal) => {
      if (this.child === child) this.child = undefined;
      this.lastIdleMs = null;
      this.lastSampleAt = 0;
      if (!this.stopping) {
        this.warn(`system idle probe exited unexpectedly (code=${code}, signal=${signal})`);
      }
    });
    child.stderr.on('data', chunk => {
      this.warn(`IdleProbe: ${String(chunk).trim()}`);
    });

    const lines = createInterface({ input: child.stdout });
    lines.on('line', raw => {
      const text = raw.trim();
      if (text === 'READY') {
        this.info('system idle probe ready');
        return;
      }
      const match = /^IDLE (\d+)$/.exec(text);
      if (match) {
        this.lastIdleMs = Number(match[1]);
        this.lastSampleAt = Date.now();
      } else if (text.startsWith('ERR')) {
        this.warn(`IdleProbe: ${text}`);
      }
    });
  }

  /**
   * Idle milliseconds extrapolated from the last sample, or null when no
   * fresh sample exists. Never blocks.
   */
  currentIdleMs(now = Date.now()) {
    if (!this.child || this.lastIdleMs === null || !this.lastSampleAt) return null;
    const elapsed = now - this.lastSampleAt;
    if (elapsed > this.staleMs) return null;
    return this.lastIdleMs + Math.max(0, elapsed);
  }

  async stop() {
    const child = this.child;
    this.child = undefined;
    this.lastIdleMs = null;
    this.lastSampleAt = 0;
    if (!child) return;
    this.stopping = true;
    try { child.stdin.end(); } catch { /* ignore */ }
    await new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        finish();
      }, 500);
      child.once('exit', finish);
    });
    this.stopping = false;
  }
}
