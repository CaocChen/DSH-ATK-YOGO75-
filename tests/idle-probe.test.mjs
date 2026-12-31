import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { SystemIdleProbe } from '../lib/idle-probe.js';

const EXE = fileURLToPath(new URL('../vendor/idle-probe/IdleProbe.exe', import.meta.url));

test('bundled Windows idle probe reports idle time and stops', { skip: process.platform !== 'win32' }, async () => {
  const logs = [];
  const probe = new SystemIdleProbe(EXE, {
    staleMs: 2000,
    info: line => logs.push(line),
    warn: line => logs.push(`warn: ${line}`),
  });
  probe.start();
  try {
    const started = Date.now();
    while (!Number.isFinite(probe.currentIdleMs()) && Date.now() - started < 3000) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(Number.isFinite(probe.currentIdleMs()), true, logs.join('\n'));
    assert.ok(probe.currentIdleMs() >= 0);
    await new Promise(resolve => setTimeout(resolve, 550));
    assert.equal(Number.isFinite(probe.currentIdleMs()), true);
    assert.ok(logs.some(line => /system idle probe ready/.test(line)));
  } finally {
    await probe.stop();
  }
  assert.equal(probe.currentIdleMs(), null);
});
