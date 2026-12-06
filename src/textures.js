// Texturas procedurais compartilhadas (2.2): desenhadas uma vez em canvas
// e reaproveitadas por personagem, veículos, avião, loot e boss.
// Nenhum download externo; cache por nome para não duplicar na GPU.
import * as THREE from 'three';

const cache = new Map();

function speckle(ctx, size, colors, n, rMin, rMax, seed = 11) {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    const r = rMin + rnd() * (rMax - rMin);
    ctx.beginPath(); ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2); ctx.fill();
  }
}

const DRAW = {
  // Tecido claro (tingido pela cor do material): trama fina xadrez.
  fabric: (c, z) => {
    c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, z, z);
    c.fillStyle = 'rgba(0,0,0,.10)';
    for (let i = 0; i < z; i += 4) { c.fillRect(i, 0, 1, z); c.fillRect(0, i, z, 1); }
    speckle(c, z, ['rgba(255,255,255,.25)', 'rgba(0,0,0,.06)'], 220, 0.6, 1.6);
  },
  // Camuflagem em tons de cinza (tingida pela cor do colete/mochila).
  camo: (c, z) => {
    c.fillStyle = '#cfcfcf'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#8f8f8f', '#a8a8a8', '#6f6f6f', '#e2e2e2'], 90, 7, 20, 23);
    speckle(c, z, ['rgba(0,0,0,.12)'], 160, 1, 3, 29);
  },
  // Metal escovado com rebites (veículos, avião, barris, boss).
  metal: (c, z) => {
    c.fillStyle = '#e8ecef'; c.fillRect(0, 0, z, z);
    for (let i = 0; i < z; i += 3) {
      c.fillStyle = i % 6 ? 'rgba(255,255,255,.16)' : 'rgba(90,105,120,.14)';
      c.fillRect(0, i, z, 1);
    }
    c.fillStyle = 'rgba(70,85,100,.55)';
    for (const [x, y] of [[8, 8], [z - 8, 8], [8, z - 8], [z - 8, z - 8]]) {
      c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill();
    }
  },
  // Ouro brilhante das armas ultra raras de boss.
  gold: (c, z) => {
    const grad = c.createLinearGradient(0, 0, z, z);
    grad.addColorStop(0, '#ffe98a'); grad.addColorStop(0.45, '#f5b921');
    grad.addColorStop(0.7, '#fff3b0'); grad.addColorStop(1, '#d98e04');
    c.fillStyle = grad; c.fillRect(0, 0, z, z);
    speckle(c, z, ['rgba(255,255,255,.75)', 'rgba(160,95,0,.35)'], 260, 0.6, 2.2, 37);
  },
  // Madeira com tábuas (caixas de loot, cercas).
  crate: (c, z) => {
    c.fillStyle = '#d9b57e'; c.fillRect(0, 0, z, z);
    for (let x = 0; x < z; x += 21) { c.fillStyle = 'rgba(110,75,40,.5)'; c.fillRect(x, 0, 2, z); }
    c.strokeStyle = 'rgba(90,58,28,.8)'; c.lineWidth = 7; c.strokeRect(3, 3, z - 6, z - 6);
    speckle(c, z, ['rgba(110,75,40,.18)'], 140, 1, 2.6, 41);
  },
};

export function getTexture(name) {
  if (cache.has(name)) return cache.get(name);
  const draw = DRAW[name] || DRAW.fabric;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  draw(cv.getContext('2d'), 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  cache.set(name, tex);
  return tex;
}
