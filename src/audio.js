// Sons curtos sintetizados via WebAudio (nenhum arquivo externo).
let ctx = null;

export function unlockAudio() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function tone(freq, dur, type = 'square', vol = 0.12, slideTo = null) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), ctx.currentTime + dur);
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + dur);
}

function noise(dur, vol = 0.18, freq = 1800) {
  if (!ctx) return;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start();
}

export const sfx = {
  shot: () => noise(0.09, 0.16, 2600),
  shotFar: () => noise(0.07, 0.05, 900),
  hit: () => tone(880, 0.06, 'sine', 0.10),
  hurt: () => tone(160, 0.14, 'sawtooth', 0.12, 90),
  pickup: () => { tone(660, 0.07, 'sine', 0.10); setTimeout(() => tone(990, 0.09, 'sine', 0.10), 60); },
  reload: () => { tone(300, 0.05, 'square', 0.07); setTimeout(() => tone(460, 0.05, 'square', 0.07), 140); },
  barrier: () => tone(220, 0.16, 'triangle', 0.16, 440),
  heal: () => tone(520, 0.35, 'sine', 0.09, 780),
  zone: () => tone(440, 0.4, 'sine', 0.10, 330),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.14), i * 160)),
  plane: () => { noise(1.3, 0.09, 420); tone(74, 1.2, 'sawtooth', 0.045, 66); },
  wind: () => noise(0.85, 0.11, 950),
  chute: () => { noise(0.35, 0.15, 1500); tone(392, 0.22, 'triangle', 0.09, 587); },
  land: () => tone(150, 0.16, 'triangle', 0.13, 80),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.32, 'triangle', 0.13), i * 200)),
};
