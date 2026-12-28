/**
 * Procedural 6×6 RGB animations for the ATK YOGO 75 Pro pixel screen.
 * A frame is 36 pixels in row-major RGB order: 108 bytes, top-left first.
 *
 * Every state has a small animation registry and a configurable primary color.
 * `renderFrame(state, elapsedMs, visual)` is pure; the browser preview uses the
 * same registry and formulas.
 */

export const SCREEN_SIZE = 6;
export const FRAME_BYTES = SCREEN_SIZE * SCREEN_SIZE * 3;
export const DISPLAY_STATES = Object.freeze([
  'idle', 'coding', 'listening', 'transcribing', 'success', 'error',
]);
/** The host keeps the success flash for this long; the preview loops the same pulse. */
export const SUCCESS_FLASH_MS = 1_250;

export const STATE_VISUAL_DEFAULTS = Object.freeze({
  idle: Object.freeze({ animation: 'whale', color: '#4d6bfe' }),
  coding: Object.freeze({ animation: 'terminal', color: '#f03a22' }),
  listening: Object.freeze({ animation: 'orb', color: '#9b4dff' }),
  transcribing: Object.freeze({ animation: 'orbit', color: '#4a70ff' }),
  success: Object.freeze({ animation: 'ripple', color: '#32d38a' }),
  error: Object.freeze({ animation: 'cross', color: '#ff3529' }),
});

export const STATE_ANIMATION_IDS = Object.freeze({
  idle: Object.freeze(['whale', 'breathe', 'twinkle', 'wave', 'solid', 'off']),
  coding: Object.freeze(['terminal', 'rain', 'flow', 'solid']),
  listening: Object.freeze(['orb', 'wave', 'rings', 'solid']),
  transcribing: Object.freeze(['orbit', 'scan', 'rings', 'solid']),
  success: Object.freeze(['ripple', 'sparkle', 'solid', 'off']),
  error: Object.freeze(['cross', 'stripes', 'blink', 'solid']),
});

const clamp = (value, low = 0, high = 255) => Math.max(low, Math.min(high, value));
const clampByte = value => Math.round(clamp(value));
const gaussian = (value, width) => Math.exp(-(value * value) / (width * width));

export function normalizeHexColor(value, fallback = '#ffffff') {
  if (typeof value === 'string') {
    const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
    if (match) return `#${match[1].toLowerCase()}`;
  }
  return normalizeHexColor(fallback, '#ffffff');
}

export function isAnimationAllowed(state, animation) {
  return typeof animation === 'string'
    && (STATE_ANIMATION_IDS[state] || STATE_ANIMATION_IDS.idle).includes(animation);
}

/** Normalize one state's visual settings, filling any omitted field from its default. */
export function normalizeVisualState(state, raw) {
  const key = Object.prototype.hasOwnProperty.call(STATE_VISUAL_DEFAULTS, state) ? state : 'idle';
  const fallback = STATE_VISUAL_DEFAULTS[key];
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    animation: isAnimationAllowed(key, value.animation) ? value.animation : fallback.animation,
    color: normalizeHexColor(value.color, fallback.color),
  };
}

function hexToRgb(hex) {
  const normalized = normalizeHexColor(hex);
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ];
}

function rgbToHsl([r, g, b]) {
  const rr = r / 255, gg = g / 255, bb = b / 255;
  const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rr) h = ((gg - bb) / d + (gg < bb ? 6 : 0));
  else if (max === gg) h = (bb - rr) / d + 2;
  else h = (rr - gg) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function shiftHue(rgb, degrees) {
  const [h, s, l] = rgbToHsl(rgb);
  return hslToRgb([h + degrees, s, l]);
}

function mix(a, b, weight) {
  const w = clamp(weight, 0, 1);
  return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
}

const scale = (rgb, factor) => [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
const background = (rgb, factor = 0.033) => [1 + rgb[0] * factor, 1 + rgb[1] * factor, 1 + rgb[2] * factor];

function setPixel(out, x, y, r, g, b) {
  const i = (y * SCREEN_SIZE + x) * 3;
  out[i] = clampByte(r);
  out[i + 1] = clampByte(g);
  out[i + 2] = clampByte(b);
}

function setRgb(out, x, y, rgb) {
  setPixel(out, x, y, rgb[0], rgb[1], rgb[2]);
}

function forEachPixel(callback) {
  for (let y = 0; y < SCREEN_SIZE; y++) {
    for (let x = 0; x < SCREEN_SIZE; x++) callback(x, y);
  }
}

/* ---------- shared primitives ---------- */

function renderSolid(out, color) {
  const rgb = scale(color, 0.86);
  forEachPixel((x, y) => setRgb(out, x, y, rgb));
}

function renderBlack(out) {
  forEachPixel((x, y) => setPixel(out, x, y, 0, 0, 0));
}

/* ---------- idle ---------- */

const WHALE_BODY = Object.freeze([
  Object.freeze([2, 3]),          // rounded back / small dorsal hump
  Object.freeze([1, 2, 3]),       // upper body
  Object.freeze([0, 2, 3]),       // head and body; x=1 is the dark eye
  Object.freeze([1, 2, 3]),       // lower body
  Object.freeze([2, 3]),          // belly
]);

/**
 * A tiny DeepSeek-blue humpback inspired by the ASCII Whale plugin: rounded
 * head, plump body, fluted tail and a little blowhole spout. It drifts one
 * column, bobs between two rows and flaps its tail so it reads as swimming
 * even on a 6×6 matrix.
 */
function renderWhale(out, t, color) {
  const bg = background(color, 0.018);
  forEachPixel((x, y) => setRgb(out, x, y, bg));

  const drift = Math.round((Math.sin(t * 1.15 + 0.8) + 1) / 2);
  const bob = Math.sin(t * 1.45 + 0.3) > 0.25 ? 1 : 0;
  const tailShift = Math.round(Math.sin(t * 4.6));
  const highlight = mix(color, [237, 246, 255], 0.38);
  const light = mix(color, [237, 246, 255], 0.16);
  const mid = mix(color, [255, 255, 255], 0.06);
  const shade = [highlight, light, mid, scale(color, 0.9), scale(color, 0.76)];

  for (let y = 0; y < WHALE_BODY.length; y++) {
    for (const x of WHALE_BODY[y]) setRgb(out, drift + x, y + bob, shade[y]);
  }
  // Tail root stays attached at row 2; the paired flukes sweep one row up
  // and down around it.
  for (const ty of [1, 2, 3]) {
    const tailShade = ty === 1 ? light : ty === 2 ? mid : scale(color, 0.9);
    setRgb(out, drift + 4, ty + tailShift + bob, tailShade);
  }
  setRgb(out, drift + 4, 2 + bob, mid);

  // Blowhole spout: a short bright puff above the head.
  const puff = Math.pow(Math.max(0, Math.sin(t * 2.2 + 0.4)), 6);
  if (puff > 0.12) {
    const bright = mix(color, [224, 239, 255], 0.5);
    setRgb(out, drift + 1, 0, mix(bg, bright, Math.min(1, puff * 1.35)));
  }

  // A slow wake bubble trails behind the tail when there is a free column.
  if (drift === 0) {
    const wake = 0.22 + 0.22 * Math.sin(t * 2.7 + 1.1);
    if (wake > 0.1) setRgb(out, 5, 5, mix(bg, light, wake));
  }
}

function renderBreathe(out, t, color) {
  const breath = 0.5 + 0.5 * Math.sin(t * 1.7);
  const pulse = 0.16 + 0.84 * breath;
  forEachPixel((x, y) => {
    const dx = x - 2.5, dy = y - 2.5;
    const glow = Math.exp(-(dx * dx + dy * dy) / 2.7);
    const amount = 0.035 + glow * pulse * 0.62;
    setRgb(out, x, y, [1 + color[0] * amount, 2 + color[1] * amount, 3 + color[2] * amount]);
  });
}

const TWINKLE_STARS = Object.freeze([
  [0, 1, 0.0], [3, 0, 1.1], [5, 2, 2.4], [1, 4, 0.7], [4, 3, 3.2], [2, 5, 1.8], [5, 5, 2.8],
]);

function renderTwinkle(out, t, color, speed = 1) {
  const base = scale(color, 0.055);
  forEachPixel((x, y) => setRgb(out, x, y, [base[0] + 1, base[1] + 1, base[2] + 2]));
  const bright = mix(color, [255, 255, 255], 0.34);
  for (const [x, y, offset] of TWINKLE_STARS) {
    const pulse = Math.pow(0.5 + 0.5 * Math.sin(t * (1.8 + (offset % 1.1)) * speed + offset), 3);
    const rgb = mix(base, bright, pulse);
    setRgb(out, x, y, rgb);
  }
}

function renderGentleWave(out, t, color) {
  forEachPixel((x, y) => {
    const wave = Math.pow(0.5 + 0.5 * Math.sin((x + y * 0.7) * 0.85 - t * 1.9), 2.1);
    const amount = 0.055 + 0.6 * wave;
    setRgb(out, x, y, [1 + color[0] * amount, 2 + color[1] * amount, 3 + color[2] * amount]);
  });
}

/* ---------- coding ---------- */

const TERMINAL_CYCLE_MS = 640;
const TERMINAL_TYPE_FRACTION = 0.62;
const TERMINAL_CURSOR_BLINK_MS = 150;
const TERMINAL_LINE_LENGTHS = Object.freeze([6, 5, 4, 6, 3, 5, 6, 4, 5, 2, 6, 5, 4, 6, 3, 5]);
const TERMINAL_ROW_BRIGHTNESS = [0.78, 0.83, 0.88, 0.93, 0.97, 1.0];

function terminalLineLength(index) {
  const count = TERMINAL_LINE_LENGTHS.length;
  return TERMINAL_LINE_LENGTHS[((index % count) + count) % count];
}

/** ATK HUB "终端"-style red log: lines type in, then the whole log scrolls up. */
function renderTerminal(out, t, color) {
  const milliseconds = t * 1000;
  const cycle = Math.floor(milliseconds / TERMINAL_CYCLE_MS);
  const phase = (milliseconds % TERMINAL_CYCLE_MS) / TERMINAL_CYCLE_MS;
  const targetLength = terminalLineLength(cycle);
  const typed = phase < TERMINAL_TYPE_FRACTION
    ? Math.min(targetLength, Math.floor(phase * targetLength / TERMINAL_TYPE_FRACTION + 1e-9))
    : targetLength;
  const cursorColumn = Math.min(5, typed);
  const cursorOn = phase < TERMINAL_TYPE_FRACTION
    || Math.floor(milliseconds / TERMINAL_CURSOR_BLINK_MS) % 2 === 0;
  const cursor = mix(color, [255, 255, 255], 0.58);
  const bg = background(color, 0.03);
  forEachPixel((x, y) => {
    const barLength = y < 5 ? terminalLineLength(cycle - 5 + y) : typed;
    if (x < barLength) setRgb(out, x, y, scale(color, TERMINAL_ROW_BRIGHTNESS[y]));
    else if (y === SCREEN_SIZE - 1 && x === cursorColumn && cursorOn) setRgb(out, x, y, cursor);
    else setRgb(out, x, y, bg);
  });
}

/** Old diagonal comet flow, now tinted by the state's primary color. */
function renderFlow(out, t, color) {
  const phase = (t / 2.4) % 1;
  const bg = background(color, 0.035);
  const highlight = mix(color, [255, 255, 255], 0.28);
  forEachPixel((x, y) => {
    const travel = (x * 0.72 + y * 0.28) / 5;
    const p = (travel - phase + 1) % 1;
    const distance = Math.min(p, 1 - p);
    const halo = gaussian(distance, 0.23);
    const head = gaussian(distance, 0.085);
    const tail = p > 0.64 ? Math.pow((p - 0.64) / 0.36, 1.9) : 0;
    const sparkle = 0.88 + 0.12 * Math.sin(t * 3.1 + x * 1.7 + y * 0.9);
    const amount = Math.min(1, 0.1 * halo + 0.55 * tail + 0.95 * head) * sparkle;
    const accent = head * 0.24 * sparkle;
    setRgb(out, x, y, [
      bg[0] + color[0] * amount + (highlight[0] - color[0]) * accent,
      bg[1] + color[1] * amount + (highlight[1] - color[1]) * accent,
      bg[2] + color[2] * amount + (highlight[2] - color[2]) * accent,
    ]);
  });
}

/** Columns of falling bright droplets — terminal data rain. */
function renderRain(out, t, color) {
  const bg = background(color, 0.025);
  forEachPixel((x, y) => setRgb(out, x, y, bg));
  const highlight = mix(color, [255, 255, 255], 0.45);
  for (let x = 0; x < SCREEN_SIZE; x++) {
    const speed = 2.0 + (x % 3) * 0.42;
    const head = ((t * speed + x * 1.37) % 8) - 1;
    for (let y = 0; y < SCREEN_SIZE; y++) {
      const behind = head - y;
      if (behind < 0 || behind > 3.5) continue;
      const tail = behind <= 0.65 ? 1 : Math.pow(1 - (behind - 0.65) / 2.9, 1.55);
      const rgb = mix(scale(color, Math.max(0.15, 0.9 - behind * 0.22)), highlight, behind <= 0.65 ? 0.65 : 0);
      setRgb(out, x, y, [
        bg[0] + rgb[0] * tail,
        bg[1] + rgb[1] * tail,
        bg[2] + rgb[2] * tail,
      ]);
    }
  }
}

/* ---------- listening / transcribing ---------- */

function renderOrb(out, t, color, variant) {
  const listening = variant === 'listening';
  const phase = listening ? t : t * 1.9 + 1.7;
  const directions = listening ? [1.35, -1.05, 0.82] : [1.9, -1.55, 1.35];
  const baseAngles = listening ? [0.2, 2.35, 4.5] : [1.3, 3.5, 5.4];
  const radii = listening
    ? [0.95 + 0.28 * Math.sin(t * 1.8), 0.86 + 0.25 * Math.sin(t * 1.5 + 1.2), 0.92 + 0.25 * Math.cos(t * 1.7)]
    : [0.95 + 0.22 * Math.sin(t * 2.4), 0.9 + 0.2 * Math.cos(t * 2.1), 0.88 + 0.24 * Math.sin(t * 2.7 + 1.4)];
  const palettes = listening
    ? [shiftHue(color, -42), color, shiftHue(color, 50)]
    : [shiftHue(color, -30), color, shiftHue(color, 36)];
  const lobes = palettes.map((lobeColor, i) => ({
    x: 2.5 + radii[i] * Math.cos(baseAngles[i] + directions[i] * phase),
    y: 2.5 + radii[i] * Math.sin(baseAngles[i] + directions[i] * phase),
    color: lobeColor,
  }));
  const breath = listening ? 0.9 + 0.1 * Math.sin(t * 2.8) : 0.86 + 0.14 * Math.sin(t * 4.6);
  const swirl = listening ? 0.26 : 0.34;
  const bg = background(color, 0.03);
  forEachPixel((x, y) => {
    const dx = x - 2.5, dy = y - 2.5;
    const r = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const orb = 1 / (1 + Math.exp((r - 2.72) * 3.6));
    let sumR = 0, sumG = 0, sumB = 0;
    for (const lobe of lobes) {
      const weight = Math.exp(-((x - lobe.x) ** 2 + (y - lobe.y) ** 2) / 1.05);
      sumR += weight * lobe.color[0];
      sumG += weight * lobe.color[1];
      sumB += weight * lobe.color[2];
    }
    const ripple = 0.5 + 0.5 * Math.sin(angle * 3 + r * 1.9 - phase * 2.2);
    const center = Math.exp(-(r * r) / 3.1);
    const core = center * (listening ? 0.72 : 1.05);
    sumR = sumR * (1 - swirl) + (sumR * 0.38 + 255 * 0.38) * ripple * swirl + core * 105;
    sumG = sumG * (1 - swirl) + (sumG * 0.38 + 255 * 0.38) * ripple * swirl + core * 140;
    sumB = sumB * (1 - swirl) + (sumB * 0.38 + 255 * 0.38) * ripple * swirl + core * 190;
    const R = 255 * (1 - Math.exp(-(sumR * breath) / 235));
    const G = 255 * (1 - Math.exp(-(sumG * breath) / 235));
    const B = 255 * (1 - Math.exp(-(sumB * breath) / 235));
    setPixel(out, x, y, bg[0] + R * orb, bg[1] + G * orb, bg[2] + B * orb);
  });
  if (!listening) {
    const satellite = Math.max(0, Math.min(SCREEN_SIZE - 1, Math.round(2.5 + 2.0 * Math.cos(t * 4.3))));
    const satelliteY = Math.max(0, Math.min(SCREEN_SIZE - 1, Math.round(2.5 + 2.0 * Math.sin(t * 4.3))));
    const dot = mix(color, [255, 255, 255], 0.68);
    const i = (satelliteY * SCREEN_SIZE + satellite) * 3;
    out[i] = clampByte(Math.max(out[i], dot[0]));
    out[i + 1] = clampByte(Math.max(out[i + 1], dot[1]));
    out[i + 2] = clampByte(Math.max(out[i + 2], dot[2]));
  }
}

/** Audio equalizer bars rising from the bottom edge. */
function renderBars(out, t, color) {
  const bg = background(color, 0.035);
  const highlight = mix(color, [255, 255, 255], 0.32);
  forEachPixel((x, y) => setRgb(out, x, y, bg));
  for (let x = 0; x < SCREEN_SIZE; x++) {
    const wave = 0.5 + 0.5 * Math.sin(t * 4.4 + x * 0.95 + 0.6 * Math.sin(t * 2.0 + x * 1.7));
    const height = 1.15 + 3.3 * wave;
    for (let y = 0; y < SCREEN_SIZE; y++) {
      const amount = clamp(height - (5 - y), 0, 1);
      if (amount <= 0) continue;
      const rgb = amount >= 0.8 ? mix(color, highlight, (amount - 0.8) * 1.7) : scale(color, 0.86 + 0.14 * amount);
      setRgb(out, x, y, [bg[0] + rgb[0] * amount, bg[1] + rgb[1] * amount, bg[2] + rgb[2] * amount]);
    }
  }
}

/** Concentric ripple rings; `fast` adds a rotating hot spot for transcription. */
function renderRings(out, t, color, fast = false) {
  const bg = background(color, 0.03);
  const highlight = mix(color, [255, 255, 255], 0.38);
  forEachPixel((x, y) => {
    const dx = x - 2.5, dy = y - 2.5;
    const d = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const speed = fast ? 5.4 : 3.5;
    const wave = Math.pow(Math.max(0, Math.sin(d * (fast ? 2.6 : 2.2) - t * speed + (fast ? angle : 0))), 1.8);
    const mask = 1 / (1 + Math.exp((d - 3.05) * 3.6));
    const center = Math.exp(-(d * d) / (fast ? 1.2 : 1.8)) * (0.25 + 0.2 * Math.sin(t * 3.4));
    const amount = (wave * 0.95 + center) * mask;
    const rgb = mix(scale(color, 0.92), highlight, Math.min(0.9, amount * 0.72));
    const shade = fast ? 0.72 + 0.2 * Math.sin(angle + t * 2.2) : 0.82 + 0.15 * Math.sin(angle * 2 - t);
    setRgb(out, x, y, [
      bg[0] + rgb[0] * amount * shade,
      bg[1] + rgb[1] * amount * shade,
      bg[2] + rgb[2] * amount * shade,
    ]);
  });
  if (fast) {
    const sx = Math.max(0, Math.min(5, Math.round(2.5 + 2.05 * Math.cos(t * 3.7))));
    const sy = Math.max(0, Math.min(5, Math.round(2.5 + 2.05 * Math.sin(t * 3.7))));
    setRgb(out, sx, sy, mix(color, [255, 255, 255], 0.82));
  }
}

/** A horizontal scan bar travelling down the panel with a short fading trail. */
function renderScan(out, t, color) {
  const bg = background(color, 0.03);
  const highlight = mix(color, [255, 255, 255], 0.5);
  const pos = ((t * 2.25) % 7.4) - 0.9;
  forEachPixel((x, y) => {
    const ahead = pos - y;
    let amount = 0;
    if (ahead >= 0) {
      amount = Math.exp(-(ahead * ahead) / 0.75);
      if (ahead > 1.0) amount = Math.max(amount, 0.32 * Math.exp(-Math.pow((ahead - 1) / 1.8, 2)));
    }
    const rgb = mix(scale(color, 0.85), highlight, Math.min(1, amount * 0.75));
    setRgb(out, x, y, [bg[0] + rgb[0] * amount, bg[1] + rgb[1] * amount, bg[2] + rgb[2] * amount]);
  });
}

/* ---------- success / error ---------- */

function renderRipple(out, t, color) {
  // The real state is a one-shot flash that lives for SUCCESS_FLASH_MS. Loop
  // that same window here so the settings card keeps demonstrating the
  // animation instead of freezing on its faded-out end frame.
  const cycle = SUCCESS_FLASH_MS / 1000;
  const time = ((t % cycle) + cycle) % cycle;
  const progress = Math.min(1, time / 0.95);
  const radius = 0.45 + 3.35 * progress;
  const fade = 1 - Math.max(0, Math.min(1, (time - 0.82) / 0.55));
  const bg = background(color, 0.035);
  const highlight = mix(color, [255, 255, 255], 0.2);
  forEachPixel((x, y) => {
    const d = Math.hypot(x - 2.5, y - 2.5);
    const ring = gaussian(d - radius, 0.58) * fade;
    const afterglow = gaussian(d, 2.1) * (1 - progress) * 0.62 * fade;
    const rgb = mix(scale(color, 0.82), highlight, ring * 0.5);
    setRgb(out, x, y, [
      bg[0] + rgb[0] * (ring + afterglow * 0.75),
      bg[1] + rgb[1] * (ring + afterglow * 0.75),
      bg[2] + rgb[2] * (ring + afterglow * 0.75),
    ]);
  });
}

function renderCross(out, t, color) {
  const pulse = 0.62 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(t * 9.5), 0.7);
  const bg = background(color, 0.04);
  forEachPixel((x, y) => {
    const onX = x === y || x + y === SCREEN_SIZE - 1;
    const edge = x === 0 || y === 0 || x === 5 || y === 5;
    if (onX) {
      setRgb(out, x, y, [
        color[0] * pulse + bg[0],
        color[1] * pulse + bg[1],
        color[2] * pulse + bg[2],
      ]);
    } else {
      const dim = edge ? 0.08 : 0.03;
      setRgb(out, x, y, [bg[0] * (1 + dim * 2) * pulse, bg[1] * (1 + dim * 2) * pulse, bg[2] * (1 + dim * 2) * pulse]);
    }
  });
}

/** Moving diagonal hazard stripes. */
function renderStripes(out, t, color) {
  const pulse = 0.58 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin(t * 7.5), 1.4);
  const bg = background(color, 0.035);
  const shift = Math.floor(t * 5.2);
  forEachPixel((x, y) => {
    if ((x + y + shift) % 3 === 0) setRgb(out, x, y, scale(color, pulse));
    else setRgb(out, x, y, [bg[0] + 2, bg[1] + 2, bg[2] + 2]);
  });
}

/** Whole-panel attention flash; keeps a dim visible base between flashes. */
function renderBlink(out, t, color) {
  const gate = Math.floor(t * 5.3) % 2 === 0 ? 1 : 0.1;
  const bg = background(color, 0.03);
  forEachPixel((x, y) => setRgb(out, x, y, [
    bg[0] + color[0] * 0.9 * gate,
    bg[1] + color[1] * 0.9 * gate,
    bg[2] + color[2] * 0.9 * gate,
  ]));
}

/**
 * Draw one frame for a display state.
 * @param {string} state - one of DISPLAY_STATES.
 * @param {number} elapsedMs - milliseconds since the state became active.
 * @param {{animation?: string, color?: string}} [visual] - per-state animation and color.
 * @returns {Uint8Array} 108 RGB bytes.
 */
export function renderFrame(state, elapsedMs = 0, visual = {}) {
  const out = new Uint8Array(FRAME_BYTES);
  const key = Object.prototype.hasOwnProperty.call(STATE_VISUAL_DEFAULTS, state) ? state : 'idle';
  const normalized = normalizeVisualState(key, visual);
  const color = hexToRgb(normalized.color);
  const t = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) / 1000;
  const animation = normalized.animation;
  if (animation === 'off') renderBlack(out);
  else if (animation === 'solid') renderSolid(out, color);
  else if (key === 'idle') {
    if (animation === 'whale') renderWhale(out, t, color);
    else if (animation === 'twinkle') renderTwinkle(out, t, color);
    else if (animation === 'wave') renderGentleWave(out, t, color);
    else renderBreathe(out, t, color);
  } else if (key === 'coding') {
    if (animation === 'rain') renderRain(out, t, color);
    else if (animation === 'flow') renderFlow(out, t, color);
    else renderTerminal(out, t, color);
  } else if (key === 'listening') {
    if (animation === 'wave') renderBars(out, t, color);
    else if (animation === 'rings') renderRings(out, t, color, false);
    else renderOrb(out, t, color, 'listening');
  } else if (key === 'transcribing') {
    if (animation === 'scan') renderScan(out, t, color);
    else if (animation === 'rings') renderRings(out, t, color, true);
    else renderOrb(out, t, color, 'transcribing');
  } else if (key === 'success') {
    if (animation === 'sparkle') renderTwinkle(out, t, color, 1.9);
    else renderRipple(out, t, color);
  } else if (key === 'error') {
    if (animation === 'stripes') renderStripes(out, t, color);
    else if (animation === 'blink') renderBlink(out, t, color);
    else renderCross(out, t, color);
  }
  return out;
}

/** Human-readable labels used by diagnostics and tests. */
export const DISPLAY_LABELS = Object.freeze({
  idle: '待机',
  coding: '编码中',
  listening: '聆听中',
  transcribing: '转写中',
  success: '已发送',
  error: '出错了',
});
