// Utilidades matemáticas e de colisão (sem dependências).
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];

// RNG determinístico para o mapa ser igual em toda partida.
export function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Distância no plano XZ entre dois pontos {x,z}.
export const distXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Colisor AABB: {minX,maxX,minZ,maxZ,top}
// Empurra um círculo (x,z,raio) para fora das caixas mais altas que os pés.
export function resolveCollisions(pos, radius, feetY, colliders) {
  for (const c of colliders) {
    if (c.floor) continue; // laje de prédio: só sustenta, não empurra
    if (feetY > c.top - 0.35) continue; // está em cima / pulando por cima
    if (c.bottom && feetY + 1.7 < c.bottom) continue; // lintel/janela acima da cabeça
    const nx = clamp(pos.x, c.minX, c.maxX);
    const nz = clamp(pos.z, c.minZ, c.maxZ);
    const dx = pos.x - nx, dz = pos.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    if (d2 > 0.000001) {
      const d = Math.sqrt(d2);
      pos.x = nx + (dx / d) * radius;
      pos.z = nz + (dz / d) * radius;
    } else {
      // Centro dentro da caixa: sai pelo lado mais próximo.
      const left = pos.x - c.minX, right = c.maxX - pos.x;
      const back = pos.z - c.minZ, front = c.maxZ - pos.z;
      const m = Math.min(left, right, back, front);
      if (m === left) pos.x = c.minX - radius;
      else if (m === right) pos.x = c.maxX + radius;
      else if (m === back) pos.z = c.minZ - radius;
      else pos.z = c.maxZ + radius;
    }
  }
}

// Altura do chão sob (x,z): topo da caixa mais alta em que os pés já estão perto.
export function groundHeight(pos, feetY, colliders) {
  let g = 0;
  for (const c of colliders) {
    if (pos.x >= c.minX && pos.x <= c.maxX && pos.z >= c.minZ && pos.z <= c.maxZ) {
      if (c.top <= feetY + 0.45 && c.top > g) g = c.top;
    }
  }
  return g;
}

// Interseção raio x AABB (slab). Retorna t (distância) ou Infinity.
// origin/dir são objetos {x,y,z} com dir normalizado.
export function rayVsAABB(o, d, c, maxDist) {
  let tmin = 0, tmax = maxDist;
  const axes = [
    [o.x, d.x, c.minX, c.maxX],
    [o.y, d.y, c.bottom || 0, c.top],
    [o.z, d.z, c.minZ, c.maxZ],
  ];
  for (const [oo, dd, lo, hi] of axes) {
    if (Math.abs(dd) < 1e-8) {
      if (oo < lo || oo > hi) return Infinity;
    } else {
      let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}

// Distância de um ponto a um segmento (para acertar personagens).
export function distPointSegment(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz || 1;
  const t = clamp((apx * abx + apy * aby + apz * abz) / len2, 0, 1);
  const cx = a.x + abx * t, cy = a.y + aby * t, cz = a.z + abz * t;
  return { dist: Math.hypot(p.x - cx, p.y - cy, p.z - cz), t };
}

// Linha de visão livre entre dois pontos 3D?
export function hasLineOfSight(a, b, colliders) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.001) return true;
  const d = { x: dx / len, y: dy / len, z: dz / len };
  for (const c of colliders) {
    if (c.top < 1.2) continue; // caixas baixas não bloqueiam a visão
    const t = rayVsAABB(a, d, c, len);
    if (t < len - 0.6) return false;
  }
  return true;
}
