// Texturas procedurais compartilhadas (3.0): desenhadas uma vez em canvas
// 256×256 e reaproveitadas por personagem, veículos, avião, loot e boss.
// Nenhum download externo; cache por nome para não duplicar na GPU.
// Detalhe extra (trama, manchas, riscos, rebites, veios, brilho) é só
// desenho 2D na criação: custo zero por frame, FPS preservado.
import * as THREE from 'three';

const cache = new Map();
const SIZE = 256;

// RNG determinístico: mesma textura em todo carregamento.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function speckle(ctx, size, colors, n, rMin, rMax, seed = 11) {
  const rnd = rng(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    const r = rMin + rnd() * (rMax - rMin);
    ctx.beginPath(); ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2); ctx.fill();
  }
}

// Manchas grandes e suaves (sujeira/desgaste) com bordas difusas.
function blotches(ctx, size, colors, n, seed) {
  const rnd = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = rnd() * size, y = rnd() * size, r = 18 + rnd() * 52;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, colors[Math.floor(rnd() * colors.length)]);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
}

// Riscos finos aleatórios (arranhões de uso).
function scratches(ctx, size, n, seed, alpha = 0.16) {
  const rnd = rng(seed);
  ctx.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    const x = rnd() * size, y = rnd() * size;
    const a = rnd() * Math.PI * 2, len = 8 + rnd() * 42;
    ctx.strokeStyle = rnd() < 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
}

// Rebite/prego com brilho no canto superior esquerdo.
function rivet(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(55,68,82,.75)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.38, 0, Math.PI * 2); ctx.fill();
}

const DRAW = {
  // Tecido claro (tingido pela cor do material): trama fina nos dois
  // sentidos, costuras tracejadas e manchas leves de desgaste.
  fabric: (c, z) => {
    c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, z, z);
    for (let i = 0; i < z; i += 3) {
      c.fillStyle = i % 6 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.20)';
      c.fillRect(i, 0, 1, z);
      c.fillRect(0, i, z, 1);
    }
    blotches(c, z, ['rgba(120,110,90,.10)', 'rgba(255,255,255,.14)'], 14, 17);
    speckle(c, z, ['rgba(255,255,255,.25)', 'rgba(0,0,0,.06)'], 700, 0.6, 1.8, 11);
    // Costura dupla tracejada perto das bordas
    c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1.6; c.setLineDash([7, 5]);
    c.strokeRect(9, 9, z - 18, z - 18);
    c.setLineDash([]);
  },
  // Camuflagem em tons de cinza (tingida pela cor do colete/mochila):
  // manchas orgânicas sobrepostas com contorno e grão por cima.
  camo: (c, z) => {
    c.fillStyle = '#cfcfcf'; c.fillRect(0, 0, z, z);
    const rnd = rng(23);
    const tones = ['#8f8f8f', '#a8a8a8', '#6f6f6f', '#e2e2e2', '#7d7d7d'];
    for (let i = 0; i < 64; i++) {
      const x = rnd() * z, y = rnd() * z, r = 14 + rnd() * 34;
      c.fillStyle = tones[Math.floor(rnd() * tones.length)];
      c.beginPath();
      // Bolha irregular: raio variando ao redor do centro
      for (let k = 0; k <= 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const rr = r * (0.62 + rnd() * 0.55);
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.72;
        if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill();
    }
    blotches(c, z, ['rgba(0,0,0,.08)'], 10, 29);
    speckle(c, z, ['rgba(0,0,0,.12)', 'rgba(255,255,255,.10)'], 650, 0.8, 2.6, 31);
    scratches(c, z, 26, 37, 0.10);
  },
  // Metal escovado com painéis e rebites (veículos, avião, barris, boss).
  metal: (c, z) => {
    c.fillStyle = '#e8ecef'; c.fillRect(0, 0, z, z);
    for (let i = 0; i < z; i += 2) {
      c.fillStyle = i % 6 ? 'rgba(255,255,255,.15)' : 'rgba(90,105,120,.13)';
      c.fillRect(0, i, z, 1);
    }
    blotches(c, z, ['rgba(105,120,135,.13)', 'rgba(255,255,255,.16)'], 12, 41);
    // Juntas dos painéis (linha escura + reflexo ao lado)
    for (const p of [z / 2]) {
      c.fillStyle = 'rgba(70,85,100,.45)'; c.fillRect(p - 1, 0, 2, z); c.fillRect(0, p - 1, z, 2);
      c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(p + 1, 0, 1, z); c.fillRect(0, p + 1, z, 1);
    }
    c.strokeStyle = 'rgba(70,85,100,.5)'; c.lineWidth = 3; c.strokeRect(2, 2, z - 4, z - 4);
    // Rebites ao longo das bordas e das juntas
    for (let i = 16; i < z; i += 32) {
      rivet(c, i, 13, 3.4); rivet(c, i, z - 13, 3.4);
      rivet(c, 13, i, 3.4); rivet(c, z - 13, i, 3.4);
      rivet(c, i, z / 2 - 13, 3); rivet(c, z / 2 - 13, i, 3);
    }
    scratches(c, z, 42, 43, 0.18);
  },
  // Ouro brilhante das armas ultra raras de boss: degradê, faixas de
  // reflexo diagonal, gravação fina e faíscas em cruz.
  gold: (c, z) => {
    const grad = c.createLinearGradient(0, 0, z, z);
    grad.addColorStop(0, '#ffe98a'); grad.addColorStop(0.35, '#f5b921');
    grad.addColorStop(0.52, '#fff6c0'); grad.addColorStop(0.68, '#e8a80c');
    grad.addColorStop(1, '#c47f04');
    c.fillStyle = grad; c.fillRect(0, 0, z, z);
    // Faixas de brilho diagonal
    c.save();
    c.translate(z / 2, z / 2); c.rotate(-0.6);
    for (const [x, w, a] of [[-150, 46, 0.20], [-40, 20, 0.30], [70, 58, 0.16], [165, 16, 0.26]]) {
      c.fillStyle = `rgba(255,255,235,${a})`;
      c.fillRect(x, -z, w, z * 2);
    }
    c.restore();
    // Linhas gravadas discretas
    c.strokeStyle = 'rgba(150,90,0,.30)'; c.lineWidth = 1.4;
    for (let i = 24; i < z; i += 36) {
      c.beginPath(); c.moveTo(i, 0); c.lineTo(i - 30, z); c.stroke();
    }
    speckle(c, z, ['rgba(255,255,255,.8)', 'rgba(160,95,0,.35)'], 800, 0.6, 2.2, 47);
    // Faíscas em cruz
    const rnd = rng(53);
    c.strokeStyle = 'rgba(255,255,245,.9)'; c.lineWidth = 1.6;
    for (let i = 0; i < 26; i++) {
      const x = rnd() * z, y = rnd() * z, r = 3 + rnd() * 6;
      c.beginPath();
      c.moveTo(x - r, y); c.lineTo(x + r, y);
      c.moveTo(x, y - r); c.lineTo(x, y + r);
      c.stroke();
    }
  },
  // Madeira com tábuas (caixas de loot, cercas): veios ondulados por
  // tábua, nós, pregos nas pontas e moldura reforçada.
  crate: (c, z) => {
    c.fillStyle = '#d9b57e'; c.fillRect(0, 0, z, z);
    const plankW = z / 6;
    const rnd = rng(59);
    for (let p = 0; p < 6; p++) {
      const x0 = p * plankW;
      // Tom levemente diferente por tábua
      c.fillStyle = p % 2 ? 'rgba(120,82,42,.10)' : 'rgba(255,240,210,.12)';
      c.fillRect(x0, 0, plankW, z);
      // Veios verticais ondulados
      for (let v = 0; v < 7; v++) {
        const vx = x0 + 4 + rnd() * (plankW - 8);
        c.strokeStyle = `rgba(110,75,40,${0.16 + rnd() * 0.22})`;
        c.lineWidth = 1 + rnd() * 1.4;
        c.beginPath(); c.moveTo(vx, 0);
        for (let y = 0; y <= z; y += 32) {
          c.lineTo(vx + Math.sin(y * 0.05 + v * 1.7) * 2.4, y);
        }
        c.stroke();
      }
      // Nó ocasional na tábua
      if (rnd() < 0.75) {
        const kx = x0 + plankW * (0.3 + rnd() * 0.4), ky = rnd() * z;
        for (let r = 7; r > 1; r -= 2) {
          c.strokeStyle = 'rgba(95,62,30,.55)'; c.lineWidth = 1.6;
          c.beginPath(); c.ellipse(kx, ky, r * 0.72, r, 0, 0, Math.PI * 2); c.stroke();
        }
        c.fillStyle = 'rgba(70,45,22,.8)';
        c.beginPath(); c.ellipse(kx, ky, 2, 2.8, 0, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = 'rgba(90,58,28,.65)'; c.fillRect(x0, 0, 2.4, z);
      // Pregos nas pontas da tábua
      rivet(c, x0 + plankW / 2, 15, 3.2);
      rivet(c, x0 + plankW / 2, z - 15, 3.2);
    }
    blotches(c, z, ['rgba(110,75,40,.12)'], 10, 61);
    speckle(c, z, ['rgba(110,75,40,.18)', 'rgba(255,245,220,.16)'], 520, 0.8, 2.6, 67);
    scratches(c, z, 30, 71, 0.12);
    // Moldura da caixa com reflexo interno
    c.strokeStyle = 'rgba(90,58,28,.85)'; c.lineWidth = 13; c.strokeRect(7, 7, z - 14, z - 14);
    c.strokeStyle = 'rgba(255,240,210,.35)'; c.lineWidth = 2.4; c.strokeRect(15, 15, z - 30, z - 30);
  },
};

export function getTexture(name) {
  if (cache.has(name)) return cache.get(name);
  const draw = DRAW[name] || DRAW.fabric;
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  draw(cv.getContext('2d'), SIZE);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4; // 3.0: menos borrão em ângulo rasante, custo baixo
  cache.set(name, tex);
  return tex;
}
