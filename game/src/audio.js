let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let windNoise = null;
let windGain = null;
let muted = false;

export function initAudio() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engineOsc.frequency.value = 80;
    engineOsc.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();

    // wind noise via buffer
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    windNoise = ctx.createBufferSource();
    windNoise.buffer = buf;
    windNoise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    windNoise.connect(filter);
    filter.connect(windGain);
    windGain.connect(master);
    windNoise.start();
  } catch (e) {
    ctx = null;
  }
}

export function setMuted(v) { muted = !!v; if (master) master.gain.value = muted ? 0 : 0.35; }
export function isMuted() { return muted; }
export function toggleMute() { setMuted(!muted); return muted; }

export function updateAudio(flight, weather) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (engineOsc) {
    engineOsc.frequency.setTargetAtTime(70 + flight.speed * 180 + flight.throttle * 40, t, 0.1);
    engineGain.gain.setTargetAtTime(0.05 + flight.speed * 0.18 + (flight.boost > 0 ? 0.12 : 0), t, 0.1);
  }
  if (windGain) {
    windGain.gain.setTargetAtTime((weather.wind + weather.gust * 0.5) * 0.25, t, 0.2);
  }
}

export function chime(freq = 880, dur = 0.18) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.25, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start(); o.stop(ctx.currentTime + dur);
}

export function thump() {
  if (!ctx || muted) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.setValueAtTime(120, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.25);
  g.gain.setValueAtTime(0.3, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
  o.connect(g); g.connect(master);
  o.start(); o.stop(ctx.currentTime + 0.3);
}

export function stinger(win) {
  if (!ctx || muted) return;
  const notes = win ? [523, 659, 784, 1046] : [392, 330, 262, 196];
  notes.forEach((n, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = win ? 'triangle' : 'sawtooth';
    o.frequency.value = n;
    const start = ctx.currentTime + i * 0.12;
    g.gain.setValueAtTime(0.2, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
    o.connect(g); g.connect(master);
    o.start(start); o.stop(start + 0.25);
  });
}