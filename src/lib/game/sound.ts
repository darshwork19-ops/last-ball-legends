// Stadium audio made live with Web Audio (no files): crowd bed, bat, stumps, cheers, groans,
// plus umpire / announcer calls through the browser's speech synthesis.

export interface AudioSettings {
  master: number; // 0-1
  sfx: number;
  crowd: number;
  voice: boolean;
  muted: boolean;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let crowdBus: GainNode | null = null;
let crowdBed: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
let settings: AudioSettings = { master: 0.8, sfx: 1, crowd: 0.6, voice: true, muted: false };
let noiseBuf: AudioBuffer | null = null;

function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    sfxBus = ctx.createGain();
    crowdBus = ctx.createGain();
    sfxBus.connect(master);
    crowdBus.connect(master);
    master.connect(ctx.destination);
    applyGains();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function applyGains() {
  if (!ctx || !master || !sfxBus || !crowdBus) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(settings.muted ? 0 : settings.master, t, 0.05);
  sfxBus.gain.setTargetAtTime(settings.sfx, t, 0.05);
  crowdBus.gain.setTargetAtTime(settings.crowd, t, 0.05);
}

export function setAudio(s: Partial<AudioSettings>) {
  settings = { ...settings, ...s };
  applyGains();
  if (settings.muted && typeof window !== "undefined") window.speechSynthesis?.cancel();
}

export const audioSettings = () => settings;

function noise(c: AudioContext): AudioBuffer {
  if (noiseBuf) return noiseBuf;
  const len = c.sampleRate * 2;
  noiseBuf = c.createBuffer(1, len, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, opts: { slide?: number; delay?: number; bus?: GainNode | null } = {}) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + (opts.delay ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(opts.bus ?? sfxBus!);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Filtered noise burst with an envelope (attack, hold, release in seconds). */
function burst(opts: { freq: number; q: number; gain: number; attack: number; hold: number; release: number; type?: BiquadFilterType; delay?: number; bus?: GainNode | null; sweepTo?: number }) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + (opts.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = noise(c);
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? "bandpass";
  f.frequency.setValueAtTime(opts.freq, t);
  if (opts.sweepTo) f.frequency.exponentialRampToValueAtTime(opts.sweepTo, t + opts.attack + opts.hold + opts.release);
  f.Q.value = opts.q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain, t + opts.attack);
  g.gain.setValueAtTime(opts.gain, t + opts.attack + opts.hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + opts.attack + opts.hold + opts.release);
  src.connect(f).connect(g).connect(opts.bus ?? sfxBus!);
  src.start(t, Math.random());
  src.stop(t + opts.attack + opts.hold + opts.release + 0.1);
}

// ---------- crowd ----------

export function startCrowd() {
  const c = ac();
  if (!c || crowdBed) return;
  const src = c.createBufferSource();
  src.buffer = noise(c);
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 520;
  filter.Q.value = 0.6;
  const gain = c.createGain();
  gain.gain.value = 0.05;
  // Slow murmur
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  lfo.frequency.value = 0.23;
  lfoGain.gain.value = 0.015;
  lfo.connect(lfoGain).connect(gain.gain);
  lfo.start();
  src.connect(filter).connect(gain).connect(crowdBus!);
  src.start();
  crowdBed = { src, gain, filter };
}

export function stopCrowd() {
  if (!crowdBed) return;
  try {
    crowdBed.src.stop();
  } catch {
    /* already stopped */
  }
  crowdBed = null;
}

/** Raise the crowd bed for a moment (0-1). */
export function crowdSwell(level: number, seconds = 2) {
  const c = ac();
  if (!c || !crowdBed) return;
  const t = c.currentTime;
  const g = crowdBed.gain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0.05 + level * 0.22, t + 0.15);
  g.linearRampToValueAtTime(0.05, t + seconds);
  crowdBed.filter.frequency.setTargetAtTime(520 + level * 500, t, 0.1);
  crowdBed.filter.frequency.setTargetAtTime(520, t + seconds * 0.6, 0.4);
}

// ---------- effects ----------

export const sfx = {
  click: () => tone(880, 0.04, "triangle", 0.06),
  runUp: () => crowdSwell(0.12, 1.5),
  bounce: () => {
    tone(140, 0.05, "sine", 0.18, { slide: 80 });
    burst({ freq: 900, q: 1.5, gain: 0.05, attack: 0.002, hold: 0.01, release: 0.04 });
  },
  bat: (quality: "perfect" | "good" | "edge" | "defend") => {
    const f = quality === "perfect" ? 1900 : quality === "good" ? 1500 : quality === "edge" ? 2600 : 1100;
    const g = quality === "defend" ? 0.25 : quality === "edge" ? 0.18 : 0.45;
    burst({ freq: f, q: 3, gain: g, attack: 0.001, hold: 0.008, release: quality === "edge" ? 0.05 : 0.12 });
    tone(quality === "perfect" ? 620 : 420, 0.09, "triangle", g * 0.6, { slide: 200 });
    if (quality === "perfect") tone(1240, 0.15, "sine", 0.12, { delay: 0.01 });
  },
  stumps: () => {
    burst({ freq: 2400, q: 2, gain: 0.35, attack: 0.001, hold: 0.02, release: 0.25 });
    tone(320, 0.18, "square", 0.08, { slide: 110 });
    tone(1800, 0.08, "triangle", 0.1, { delay: 0.06 });
  },
  catch: () => {
    tone(180, 0.08, "sine", 0.3, { slide: 90 });
    burst({ freq: 400, q: 1, gain: 0.15, attack: 0.001, hold: 0.01, release: 0.06 });
  },
  throwIn: () => tone(260, 0.06, "sine", 0.15, { slide: 120 }),
  cheer: (size: number) => {
    // size 0..1: polite applause .. stadium roar
    const bus = crowdBus;
    burst({ freq: 900 + size * 400, q: 0.5, gain: 0.12 + size * 0.35, attack: 0.08, hold: 0.6 + size * 1.4, release: 1.2, bus });
    burst({ freq: 2600, q: 0.8, gain: 0.05 + size * 0.15, attack: 0.05, hold: 0.4 + size, release: 0.9, bus, delay: 0.1 });
    crowdSwell(size, 2 + size * 2);
  },
  groan: () => burst({ freq: 700, q: 1.2, gain: 0.22, attack: 0.1, hold: 0.25, release: 0.7, sweepTo: 260, bus: crowdBus }),
  appeal: () => burst({ freq: 850, q: 1.5, gain: 0.3, attack: 0.03, hold: 0.45, release: 0.4, sweepTo: 1100, bus: crowdBus }),
  six: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, "sawtooth", 0.05, { delay: 0.15 + i * 0.09 }));
  },
  wicket: () => [392, 311, 262].forEach((f, i) => tone(f, 0.22, "square", 0.05, { delay: 0.2 + i * 0.12 })),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, "triangle", 0.12, { delay: i * 0.12 })),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.3, "sine", 0.1, { delay: i * 0.16 })),
  reward: () => [880, 1175, 1568].forEach((f, i) => tone(f, 0.16, "sine", 0.12, { delay: i * 0.08 })),
  meterTick: () => tone(1400, 0.02, "square", 0.03),
  /** the action replay rolls */
  whoosh: () => tone(420, 0.35, "sine", 0.08, { slide: 140 }),
  // Match Fixed: noir stings
  sting: () => {
    tone(55, 1.6, "sine", 0.16);
    tone(110, 1.3, "sawtooth", 0.035);
    tone(116.5, 1.3, "sawtooth", 0.03, { delay: 0.04 });
    tone(164.8, 1.1, "triangle", 0.04, { delay: 0.1 });
  },
  stamp: () => {
    burst({ freq: 160, q: 0.7, gain: 0.55, attack: 0.002, hold: 0.03, release: 0.22 });
    tone(70, 0.18, "sine", 0.2);
  },
  typeTick: () => tone(1800 + Math.random() * 600, 0.012, "square", 0.018),
  buzz: () => [0, 0.2, 0.55, 0.75].forEach((d) => tone(165, 0.13, "square", 0.04, { delay: d })),
  reveal: () => [196, 233, 294, 392].forEach((f, i) => tone(f, 0.5, "triangle", 0.07, { delay: i * 0.09 })),
  wrongMan: () => [311, 294, 277, 262].forEach((f, i) => tone(f, 0.45, "sawtooth", 0.035, { delay: i * 0.2 })),
};

// ---------- voice ----------

let lastSpoken = 0;
/** Umpire / announcer line through speech synthesis. Skips if muted or off, and never queues a backlog. */
export function say(text: string, opts: { rate?: number; pitch?: number; urgent?: boolean } = {}) {
  if (typeof window === "undefined" || settings.muted || !settings.voice || !window.speechSynthesis) return;
  const now = performance.now();
  if (!opts.urgent && now - lastSpoken < 900) return;
  lastSpoken = now;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = opts.rate ?? 1.05;
  u.pitch = opts.pitch ?? 0.9;
  u.volume = Math.min(1, settings.master * 1.1);
  const en = synth.getVoices().find((v) => /en[-_](IN|GB)/i.test(v.lang)) ?? synth.getVoices().find((v) => v.lang.startsWith("en"));
  if (en) u.voice = en;
  synth.speak(u);
}

/** Call once from a user gesture so audio is allowed to start (iOS/Safari). */
export function unlockAudio() {
  ac();
}
