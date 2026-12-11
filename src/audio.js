// Sons curtos sintetizados via WebAudio (nenhum arquivo externo).
let ctx = null;
let master = null; // 7.0: ganho master + compressor (tiro+explosão não clipam)
let noiseBuffer = null; // 7.0: ruído pré-renderizado de 1 s (sem alocar por tiro)
let lastFarShotAt = -1; // 3.1: teto global de tiros distantes audíveis

export function unlockAudio() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.18;
      master = ctx.createGain(); master.gain.value = 0.92;
      master.connect(comp).connect(ctx.destination);
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const nd = noiseBuffer.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

// 3.2: saída com pan estéreo (direção do som) quando o navegador suporta.
function out(pan = 0) {
  const dest = master || ctx.destination;
  if (!pan || !ctx.createStereoPanner) return dest;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(dest);
  return p;
}
function tone(freq, dur, type = 'square', vol = 0.12, slideTo = null, pan = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), ctx.currentTime + dur);
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(out(pan));
  o.start();
  o.stop(ctx.currentTime + dur);
}

function noise(dur, vol = 0.18, freq = 1800, pan = 0) {
  if (!ctx || !noiseBuffer) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  src.playbackRate.value = 0.85 + Math.random() * 0.3;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq;
  const g = ctx.createGain();
  const t0 = ctx.currentTime;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter).connect(g).connect(out(pan));
  src.start(t0, Math.random() * 0.8, dur + 0.05);
}

// Motor do veículo: oscilador contínuo com ganho baixo (começa/para fácil).
let engineOsc = null, engineGain = null, engineFilter = null, engineBase = 55;
// 3.4: motor com assinatura por veículo (esportivo agudo, caminhão grave
// quadrado, quadriciclo "tec-tec", moto fina, picape pesada).
function engineStart(kind = 'buggy') {
  if (!ctx || engineOsc) return;
  const prof = {
    buggy: [55, 'sawtooth', 0.045], moto: [82, 'sawtooth', 0.038],
    picape: [46, 'sawtooth', 0.05], esportivo: [96, 'sawtooth', 0.042],
    caminhao: [34, 'square', 0.055], quadriciclo: [68, 'square', 0.04],
  }[kind] || [55, 'sawtooth', 0.045];
  engineBase = prof[0];
  engineOsc = ctx.createOscillator();
  engineOsc.type = prof[1];
  engineOsc.frequency.value = engineBase;
  engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 320;
  engineGain = ctx.createGain();
  engineGain.gain.value = prof[2];
  engineOsc.connect(engineFilter).connect(engineGain).connect(master || ctx.destination);
  engineOsc.start();
}
function engineSet(rpm) { // rpm 0..1 (já multiplicado pelo fator do tipo)
  if (!engineOsc) return;
  engineOsc.frequency.value = engineBase + rpm * engineBase * 1.75;
  engineFilter.frequency.value = 320 + rpm * 520;
}
function engineStop() {
  if (!engineOsc) return;
  try { engineOsc.stop(); } catch { /* já parado */ }
  engineOsc = null; engineGain = null; engineFilter = null;
}

// Som de tiro por arma (1.4): cada arma tem uma assinatura própria.
function shotFor(id) {
  switch (id) {
    case 'sub': noise(0.05, 0.11, 3200); break;
    case 'leve': noise(0.06, 0.13, 2400); break;
    case 'rifle': noise(0.1, 0.17, 2100); break;
    case 'pesado': noise(0.14, 0.2, 1500); tone(90, 0.1, 'triangle', 0.12, 55); break;
    case 'escopeta': noise(0.22, 0.24, 900); tone(70, 0.18, 'triangle', 0.16, 45); break;
    case 'sniper': noise(0.28, 0.22, 3600); tone(1400, 0.16, 'sine', 0.05, 500); break;
    case 'besta': tone(620, 0.12, 'triangle', 0.1, 180); noise(0.05, 0.04, 2600); break;
    case 'giratoria': noise(0.04, 0.10, 1900); break;
    case 'plasma': tone(1500, 0.14, 'sawtooth', 0.07, 320); noise(0.06, 0.05, 4200); break;
    case 'granadas': tone(160, 0.18, 'triangle', 0.18, 60); noise(0.12, 0.14, 700); break;
    case 'dupla': noise(0.3, 0.27, 750); tone(58, 0.24, 'triangle', 0.19, 40); setTimeout(() => noise(0.08, 0.1, 1600), 130); break; // 3.4: estrondo duplo + clique
    case 'dmr': noise(0.16, 0.2, 2900); tone(980, 0.1, 'sine', 0.06, 420); break; // 3.4: estalo seco de precisão
    case 'sino': noise(0.05, 0.10, 3000); tone(2093, 0.14, 'sine', 0.06, 1568); break; // 3.5 sino tilintando
    case 'gelo': noise(0.16, 0.18, 3800); tone(2637, 0.2, 'sine', 0.07, 1319); break; // estalo de gelo
    case 'carabina': noise(0.12, 0.19, 2300); tone(180, 0.08, 'triangle', 0.1, 90); break;
    case 'maldicao': noise(0.1, 0.2, 1600); tone(196, 0.22, 'sawtooth', 0.1, 98); tone(185, 0.22, 'square', 0.05, 92); break; // dissonante sombrio
    case 'ourofuzil': noise(0.09, 0.18, 2800); tone(1568, 0.12, 'sine', 0.07, 1046); break; // brilho dourado
    case 'ourosniper': noise(0.3, 0.24, 3800); tone(2093, 0.2, 'sine', 0.08, 784); break;
    default: noise(0.09, 0.16, 2600); // pistola
  }
}

export const sfx = {
  engineStart, engineSet, engineStop, shotFor,
  explosion: () => { noise(0.55, 0.3, 480); tone(60, 0.5, 'triangle', 0.22, 34); },
  coin: () => { tone(988, 0.09, 'sine', 0.12); setTimeout(() => tone(1319, 0.16, 'sine', 0.12), 80); },
  shot: () => noise(0.09, 0.16, 2600),
  // 3.1: no máximo 1 tiro distante audível a cada 0,35 s (antes eram
  // dezenas por segundo com 99 bots) e volume conforme a distância.
  // 3.2: tiro distante com direção (pan) — perto soa mais alto e do lado
  // certo; o teto de 0,35 s da 3.1 continua (sem barulho constante).
  shotFar: (gain = 1, pan = 0) => {
    if (!ctx || gain <= 0) return;
    const now = ctx.currentTime;
    if (now - lastFarShotAt < 0.35) return;
    lastFarShotAt = now;
    noise(0.07, 0.085 * Math.min(1, gain), 1100, pan);
  },
  step: (gain = 1, pan = 0) => noise(0.045, 0.05 * Math.min(1, gain), 420, pan),
  vehicleFar: (gain = 1, pan = 0) => tone(72, 0.22, 'sawtooth', 0.035 * Math.min(1, gain), 64, pan),
  hitHead: () => { tone(1320, 0.07, 'sine', 0.13); tone(1760, 0.05, 'sine', 0.07); },
  hitKill: () => { tone(880, 0.08, 'triangle', 0.14); setTimeout(() => tone(1319, 0.14, 'triangle', 0.14), 65); },
  hitBarrier: () => noise(0.05, 0.08, 700),
  slide: () => noise(0.32, 0.10, 650),
  vault: () => noise(0.10, 0.07, 900),
  throwNade: () => tone(520, 0.12, 'sine', 0.06, 300),
  flashBang: (gain = 1, pan = 0) => { noise(0.16, 0.20 * Math.min(1, gain), 5200, pan); tone(3200, 0.5, 'sine', 0.05 * Math.min(1, gain), 2600, pan); },
  fireNade: (gain = 1, pan = 0) => noise(0.5, 0.14 * Math.min(1, gain), 600, pan),
  hit: () => tone(880, 0.06, 'sine', 0.10),
  shieldBreak: () => { noise(0.14, 0.16, 3400); tone(1568, 0.16, 'sine', 0.1, 620); }, // 7.0 escudo quebrou
  dryFire: () => { tone(1900, 0.03, 'square', 0.05); noise(0.03, 0.05, 3000); }, // 7.0 clique seco sem munição
  crash: (gain = 1) => { noise(0.28, 0.22 * Math.min(1, gain), 520); tone(64, 0.26, 'triangle', 0.16 * Math.min(1, gain), 40); }, // 7.0 batida de veículo
  zoneWarn: () => { tone(660, 0.16, 'sine', 0.1); setTimeout(() => tone(660, 0.16, 'sine', 0.1), 200); }, // 7.0 zona vai encolher
  hurt: () => tone(160, 0.14, 'sawtooth', 0.12, 90),
  ping: () => { tone(1175, 0.09, 'sine', 0.12); setTimeout(() => tone(1568, 0.12, 'sine', 0.10), 70); },
  pickup: () => { tone(660, 0.07, 'sine', 0.10); setTimeout(() => tone(990, 0.09, 'sine', 0.10), 60); },
  reload: () => { tone(300, 0.05, 'square', 0.07); setTimeout(() => tone(460, 0.05, 'square', 0.07), 140); },
  barrier: () => tone(220, 0.16, 'triangle', 0.16, 440),
  heal: () => tone(520, 0.35, 'sine', 0.09, 780),
  zone: () => tone(440, 0.4, 'sine', 0.10, 330),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.14), i * 160)),
  plane: () => { noise(1.3, 0.09, 420); tone(74, 1.2, 'sawtooth', 0.045, 66); },
  wind: (fast = false) => noise(fast ? 0.7 : 0.85, fast ? 0.17 : 0.11, fast ? 1500 : 950), // 2.2: vento forte na queda livre
  bossRoar: () => { tone(82, 0.7, 'sawtooth', 0.16, 55); tone(123, 0.6, 'square', 0.08, 73); },
  bossDown: () => { noise(0.7, 0.28, 420); [392, 523, 659, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.14), i * 140)); },
  chute: () => { noise(0.35, 0.15, 1500); tone(392, 0.22, 'triangle', 0.09, 587); },
  land: () => tone(150, 0.16, 'triangle', 0.13, 80),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.32, 'triangle', 0.13), i * 200)),
  // 3.4: áudios novos (procedurais, volume equilibrado com o resto).
  missionDone: () => [659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.13), i * 110)),
  buy: () => { tone(1319, 0.1, 'sine', 0.12); setTimeout(() => tone(1760, 0.16, 'sine', 0.12), 85); setTimeout(() => noise(0.12, 0.05, 5200), 150); },
  legendary: () => [1046, 1319, 1568, 2093].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sine', 0.1), i * 95)),
  launchPad: () => { tone(240, 0.34, 'sine', 0.14, 980); noise(0.2, 0.06, 1200); },
  shieldCell: () => { tone(520, 0.3, 'sine', 0.1, 1040); setTimeout(() => tone(1568, 0.18, 'sine', 0.08), 160); },
  horn: (gain = 1, pan = 0) => { tone(370, 0.34, 'square', 0.045 * Math.min(1, gain), null, pan); tone(466, 0.34, 'square', 0.04 * Math.min(1, gain), null, pan); },
  // Ambiente de Nova Laranja: trânsito distante + buzina rara, bem baixo.
  // 3.5 Natal procedural: sino, presente, ho-ho-ho e risada do mal.
  bell: () => [1568, 2093, 1568].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'sine', 0.1), i * 130)),
  present: () => { tone(1319, 0.1, 'sine', 0.11); setTimeout(() => tone(1760, 0.14, 'sine', 0.11), 70); setTimeout(() => tone(2093, 0.2, 'sine', 0.1), 150); },
  santaHo: () => [392, 330, 392, 330].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.16, f * 0.82), i * 210)),
  evilLaugh: () => [262, 247, 233, 220, 196].forEach((f, i) => setTimeout(() => { tone(f, 0.3, 'sawtooth', 0.13, f * 0.8); tone(f * 1.06, 0.3, 'square', 0.05, f * 0.85); }, i * 230)),
  cityAmbience: () => {
    noise(1.6, 0.028, 380);
    if (Math.random() < 0.4) setTimeout(() => sfx.horn(0.55, Math.random() * 1.6 - 0.8), 500 + Math.random() * 700);
  },
};
