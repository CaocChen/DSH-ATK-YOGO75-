import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  YOGO_SCREEN_QUERY,
  YogoScreenSession,
  isYogoScreenInterface,
} from '../lib/atk-yogo-screen.js';
import { ScreenController } from '../lib/screen-controller.js';

const PRODUCT = { ...YOGO_SCREEN_QUERY, product: 'ATK YOGO 75 PRO Dongle', path: 'fake-yogo-path' };

function makeOriginalConfig() {
  const config = Buffer.alloc(64);
  Buffer.from('0000045a030000c8645a00000122010100ff000000015a030100ff000000051e02', 'hex').copy(config);
  return config;
}

class FakeHidDevice extends EventEmitter {
  constructor(config) {
    super();
    this.config = Buffer.from(config);
    this.writes = [];
    this.frameChunks = [];
    this.frames = [];
    this.closed = false;
    this.failOnFrame = false;
    this.delay = false;
    this.handshakeAttempts = 0;
    this.dropHandshakes = 0;
    this.powerAttempts = 0;
    this.dropPowerReplies = 0;
    this.batteryPercent = 64;
    this.powerFlag = 0;
  }

  _reply(packet, data = Buffer.alloc(0)) {
    const response = Buffer.alloc(32, 0);
    const command = packet[2];
    const seq = packet[6];
    response[0] = 0xaa;
    response[1] = command;
    response[2] = 0;
    response[4] = packet[5];
    response[5] = seq;
    response[7] = 0x55;
    if (command === 20) response[4] = packet[5];
    data.copy(response, 8, 0, Math.min(data.length, 24));
    this.emit('data', response);
  }

  async write(packet) {
    if (this.closed) throw new Error('closed handle');
    this.writes.push(Buffer.from(packet));
    const command = packet[2];
    const offset = packet[3] | (packet[4] << 8);
    const seq = packet[6];
    if (command === 16) {
      this.handshakeAttempts++;
      if (this.dropHandshakes > 0) {
        this.dropHandshakes--;
        return;
      }
      this._reply(packet);
    } else if (command === 20) {
      const length = packet[5];
      this._reply(packet, this.config.subarray(offset, offset + length));
    } else if (command === 47 || command === 61) {
      this._reply(packet);
    } else if (command === 21) {
      const length = packet[5];
      packet.copy(this.config, offset, 9, 9 + length);
      this._reply(packet);
    } else if (command === 48) {
      this.powerAttempts++;
      if (this.dropPowerReplies > 0) {
        this.dropPowerReplies--;
        return;
      }
      this._reply(packet, Buffer.from([this.batteryPercent, this.powerFlag]));
    } else if (command === 59) {
      if (this.failOnFrame) throw new Error('simulated HID write failure');
      this.frameChunks.push({ offset, bytes: packet.subarray(9, 33) });
      if (offset === 96) {
        const frame = Buffer.alloc(108);
        for (const chunk of this.frameChunks) chunk.bytes.copy(frame, chunk.offset, 0, Math.min(24, 108 - chunk.offset));
        this.frames.push(frame);
        this.frameChunks = [];
      }
    }
    void seq;
  }

  async close() {
    this.closed = true;
  }
}

function makeHid(device) {
  return {
    devicesAsync: async () => [PRODUCT],
    HIDAsync: {
      open: async path => {
        assert.equal(path, PRODUCT.path);
        return device;
      },
    },
  };
}

async function waitFor(predicate, timeoutMs = 2000) {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for condition');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

test('device matching is limited to the exact YOGO 75 Pro raw-HID screen collection', () => {
  assert.equal(isYogoScreenInterface(PRODUCT), true);
  assert.equal(isYogoScreenInterface({ ...PRODUCT, productId: 0x119b }), false);
  assert.equal(isYogoScreenInterface({ ...PRODUCT, product: 'ATK YOGO 75' }), false);
  assert.equal(isYogoScreenInterface({ ...PRODUCT, product: 'ATK V75X Keyboard' }), false);
  assert.equal(isYogoScreenInterface({ ...PRODUCT, usagePage: 0xff00 }), false);
  assert.equal(isYogoScreenInterface({ ...PRODUCT, usage: 0x62 }), false);
  assert.equal(isYogoScreenInterface(undefined), false);
});

test('session enters custom mode, writes complete rows, and restores the exact original config', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const session = await YogoScreenSession.open(makeHid(fake));
  await session.start();
  assert.equal(fake.config[30], 6);
  assert.equal(fake.config[29], 0);
  assert.equal(fake.writes.filter(p => p[2] === 61).length, 1);
  assert.ok(fake.writes.some(p => p[2] === 47));

  const frame = Uint8Array.from({ length: 108 }, (_, i) => (i * 7) % 256);
  await session.writeFrame(frame);
  assert.equal(fake.frames.length, 1);
  assert.deepEqual([...fake.frames[0]], [...frame]);
  const framePackets = fake.writes.filter(p => p[2] === 59);
  assert.deepEqual(framePackets.map(p => p[3] | (p[4] << 8)), [0, 24, 48, 72, 96]);
  assert.ok(framePackets.every(p => p[5] === 24));
  assert.equal(framePackets.at(-1).subarray(21, 33).every(byte => byte === 0), true);

  await session.stop();
  assert.equal(fake.closed, true);
  assert.deepEqual([...fake.config], [...original]);
  assert.equal(fake.writes.filter(p => p[2] === 61).length, 2);
});

test('session rejects frames with the wrong byte count before sending anything', async () => {
  const fake = new FakeHidDevice(makeOriginalConfig());
  const session = await YogoScreenSession.open(makeHid(fake));
  await session.start();
  await assert.rejects(() => session.writeFrame(new Uint8Array(107)), /108 RGB bytes/);
  assert.equal(fake.writes.filter(p => p[2] === 59).length, 0);
  await session.stop();
});

test('session retries restoring the original config after a mismatched readback', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const session = await YogoScreenSession.open(makeHid(fake));
  await session.start();
  const realRead = session._readConfig.bind(session);
  let reads = 0;
  session._readConfig = async () => {
    const config = await realRead();
    reads++;
    if (reads === 1) {
      const wrong = Buffer.from(config);
      wrong[30] = 6;
      return wrong;
    }
    return config;
  };
  await session.stop();
  assert.equal(reads, 2);
  assert.equal(fake.closed, true);
  assert.deepEqual([...fake.config], [...original]);
});

test('screen controller sends animation frames, tracks state, and restores on stop', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const controller = new ScreenController({
    hid: makeHid(fake),
    frameRate: 24,
    initialState: 'idle',
    reconnectMs: 50,
  });
  controller.start();
  await new Promise(resolve => setTimeout(resolve, 150));
  controller.setState('coding');
  await new Promise(resolve => setTimeout(resolve, 160));
  const during = controller.snapshot();
  assert.equal(during.connected, true);
  assert.equal(during.desiredState, 'coding');
  assert.ok(during.framesSent >= 3, `expected several frames, got ${during.framesSent}`);
  await controller.stop();
  const after = controller.snapshot();
  assert.equal(after.connected, false);
  assert.equal(fake.closed, true);
  assert.deepEqual([...fake.config], [...original]);
  assert.ok(fake.frames.length >= 3);
});

test('unplugged device does not throw from the controller and is reported as disconnected', async () => {
  const hid = {
    devicesAsync: async () => [],
    HIDAsync: { open: async () => { throw new Error('must not open'); } },
  };
  const controller = new ScreenController({ hid, frameRate: 20, reconnectMs: 30 });
  controller.start();
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(controller.snapshot().connected, false);
  await controller.stop();
  assert.equal(controller.running, false);
});

test('screen controller renders each state with its configured visual settings', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const controller = new ScreenController({
    hid: makeHid(fake),
    frameRate: 24,
    initialState: 'idle',
    reconnectMs: 50,
    visuals: {
      idle: { animation: 'solid', color: '#123456' },
      coding: { animation: 'solid', color: '#abcdef' },
    },
  });
  controller.start();
  await new Promise(resolve => setTimeout(resolve, 150));
  await controller.stop();
  assert.ok(fake.frames.length >= 1);
  // solid #123456 at 86% brightness: rgb(15, 45, 74)
  assert.deepEqual([...fake.frames.at(-1).subarray(0, 3)], [15, 45, 74]);
  assert.deepEqual([...original], [...makeOriginalConfig()]);
});

test('a missed heartbeat is retried instead of closing the HID session', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const session = await YogoScreenSession.open(makeHid(fake), {
    handshakeIntervalMs: 25,
    handshakeRetryMs: 20,
    handshakeTimeoutMs: 30,
    commandTimeoutMs: 30,
  });
  await session.start();
  assert.equal(fake.closed, false);
  await new Promise(resolve => setTimeout(resolve, 35));
  const before = fake.handshakeAttempts;
  fake.dropHandshakes = 1;
  await session.writeFrame(new Uint8Array(108));
  assert.equal(fake.handshakeAttempts, before + 1);
  assert.equal(session.handshakeMisses, 1);
  assert.match(session.lastHandshakeError, /timed out/);
  assert.equal(fake.closed, false);
  assert.equal(fake.frames.length, 1);
  await new Promise(resolve => setTimeout(resolve, 25));
  await session.writeFrame(new Uint8Array(108));
  assert.equal(session.handshakeMisses, 0);
  assert.equal(session.lastHandshakeError, null);
  assert.equal(fake.closed, false);
  await session.stop();
  assert.deepEqual([...fake.config], [...original]);
});

test('screen controller stays connected when one heartbeat goes unanswered', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const controller = new ScreenController({
    hid: makeHid(fake),
    frameRate: 40,
    reconnectMs: 500,
    batteryPollMs: 0,
    sessionOptions: {
      handshakeIntervalMs: 20,
      handshakeRetryMs: 15,
      handshakeTimeoutMs: 30,
      commandTimeoutMs: 30,
    },
  });
  controller.start();
  try {
    await waitFor(() => controller.snapshot().connected);
    const framesBefore = controller.snapshot().framesSent;
    const attemptsBefore = fake.handshakeAttempts;
    fake.dropHandshakes = 1;
    await waitFor(() => fake.handshakeAttempts > attemptsBefore);
    await new Promise(resolve => setTimeout(resolve, 45));
    assert.equal(controller.snapshot().connected, true);
    assert.equal(fake.closed, false);
    assert.equal(controller.snapshot().error, null);
    assert.ok(controller.snapshot().framesSent > framesBefore);
  } finally {
    await controller.stop();
  }
  assert.deepEqual([...fake.config], [...original]);
});

test('session reads battery percentage and charging flag from command 48', async () => {
  const fake = new FakeHidDevice(makeOriginalConfig());
  const session = await YogoScreenSession.open(makeHid(fake));
  await session.start();
  fake.batteryPercent = 87;
  fake.powerFlag = 0;
  assert.deepEqual(await session.readPower(), { percent: 87, charging: false, powerFlag: 0 });
  fake.batteryPercent = 42;
  fake.powerFlag = 1;
  assert.deepEqual(await session.readPower(), { percent: 42, charging: true, powerFlag: 1 });
  fake.batteryPercent = 100;
  fake.powerFlag = 2;
  assert.deepEqual(await session.readPower(), { percent: 100, charging: false, powerFlag: 2 });
  fake.batteryPercent = 150;
  fake.powerFlag = 0;
  assert.deepEqual(await session.readPower(), { percent: 100, charging: false, powerFlag: 0 });
  assert.ok(fake.writes.some(packet => packet[2] === 48));
  assert.equal(fake.writes.some(packet => packet[2] === 49), false);
  await session.stop();
});

test('screen controller polls battery and keeps the last reading across a missed reply', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  fake.batteryPercent = 64;
  fake.powerFlag = 0;
  const controller = new ScreenController({
    hid: makeHid(fake),
    frameRate: 30,
    reconnectMs: 500,
    batteryPollMs: 50,
    sessionOptions: {
      handshakeIntervalMs: 20,
      handshakeRetryMs: 15,
      handshakeTimeoutMs: 30,
      commandTimeoutMs: 30,
    },
  });
  controller.start();
  try {
    await waitFor(() => controller.batterySnapshot().available);
    assert.equal(controller.batterySnapshot().percent, 64);
    assert.equal(controller.batterySnapshot().charging, false);
    fake.dropPowerReplies = 1;
    await waitFor(() => Boolean(controller.batterySnapshot().error));
    assert.equal(controller.batterySnapshot().percent, 64);
    assert.equal(controller.snapshot().connected, true);
    fake.batteryPercent = 63;
    fake.powerFlag = 1;
    await waitFor(() => controller.batterySnapshot().percent === 63 && controller.batterySnapshot().charging === true);
    assert.equal(controller.batterySnapshot().error, null);
  } finally {
    await controller.stop();
  }
  assert.deepEqual([...fake.config], [...original]);
});

test('screen controller blanks once, stops HID traffic while idle, and resumes on input', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  let idleMs = 0;
  const probe = {
    started: 0,
    stopped: 0,
    start() { this.started++; },
    async stop() { this.stopped++; },
    currentIdleMs() { return idleMs; },
  };
  const logs = [];
  const controller = new ScreenController({
    hid: makeHid(fake),
    frameRate: 60,
    initialState: 'idle',
    reconnectMs: 500,
    batteryPollMs: 40,
    idleProbe: probe,
    idleBlankMs: 120,
    sleepPollMs: 10,
    staticHoldMs: 5000,
    info: line => logs.push(line),
    sessionOptions: {
      handshakeIntervalMs: 20,
      handshakeRetryMs: 15,
      handshakeTimeoutMs: 30,
      commandTimeoutMs: 30,
    },
  });
  controller.start();
  try {
    await waitFor(() => controller.snapshot().connected && controller.snapshot().framesSent >= 2);
    assert.equal(probe.started, 1);
    assert.equal(controller.snapshot().sleeping, false);
    idleMs = 5000;
    await waitFor(() => controller.snapshot().sleeping);
    assert.equal(fake.frames.at(-1).every(byte => byte === 0), true);
    assert.equal(fake.writes.some(packet => packet[2] === 49), false);

    const writesAtSleep = fake.writes.length;
    const framesAtSleep = controller.snapshot().framesSent;
    await new Promise(resolve => setTimeout(resolve, 170));
    assert.equal(fake.writes.length, writesAtSleep, 'no HID packets may be sent while sleeping');
    assert.equal(controller.snapshot().framesSent, framesAtSleep);
    assert.equal(controller.snapshot().sleeping, true);

    idleMs = 0;
    await waitFor(() => !controller.snapshot().sleeping);
    await waitFor(() => controller.snapshot().framesSent > framesAtSleep);
    assert.equal(controller.snapshot().connected, true);
    assert.ok(fake.writes.length > writesAtSleep);
    assert.ok(logs.some(line => /blanked and HID streaming paused/.test(line)));
    assert.ok(logs.some(line => /streaming resumed/.test(line)));
  } finally {
    await controller.stop();
  }
  assert.equal(fake.closed, true);
  assert.deepEqual([...fake.config], [...original]);
  assert.equal(probe.stopped, 1);
});

test('screen controller does not resend unchanged static frames', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const controller = new ScreenController({
    hid: makeHid(fake),
    frameRate: 60,
    initialState: 'idle',
    reconnectMs: 500,
    batteryPollMs: 0,
    idleBlankMs: 0,
    staticHoldMs: 5000,
    visuals: {
      idle: { animation: 'solid', color: '#123456' },
      coding: { animation: 'solid', color: '#abcdef' },
    },
  });
  controller.start();
  try {
    await waitFor(() => controller.snapshot().connected && controller.snapshot().framesSent >= 1);
    const sent = controller.snapshot().framesSent;
    assert.equal(sent, 1);
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.equal(controller.snapshot().framesSent, sent);
    assert.equal(fake.frames.length, sent);
    controller.setState('coding');
    await waitFor(() => controller.snapshot().framesSent > sent);
    assert.equal(fake.frames.length, controller.snapshot().framesSent);
  } finally {
    await controller.stop();
  }
  assert.deepEqual([...fake.config], [...original]);
});

test('screen controller falls back to quiet-state sleep when no idle probe is available', async () => {
  const original = makeOriginalConfig();
  const fake = new FakeHidDevice(original);
  const controller = new ScreenController({
    hid: makeHid(fake),
    frameRate: 60,
    initialState: 'idle',
    reconnectMs: 500,
    batteryPollMs: 0,
    idleBlankMs: 70,
    sleepPollMs: 10,
    staticHoldMs: 5000,
    visuals: {
      idle: { animation: 'solid', color: '#123456' },
      coding: { animation: 'solid', color: '#abcdef' },
    },
  });
  controller.start();
  try {
    await waitFor(() => controller.snapshot().sleeping);
    const framesAtSleep = controller.snapshot().framesSent;
    controller.setState('coding');
    await waitFor(() => !controller.snapshot().sleeping);
    await waitFor(() => controller.snapshot().framesSent > framesAtSleep);
    assert.equal(controller.snapshot().connected, true);
  } finally {
    await controller.stop();
  }
  assert.deepEqual([...fake.config], [...original]);
});
