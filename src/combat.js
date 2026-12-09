// 3.2: regras puras de sensação de combate/movimento/utilitários.
// Sem THREE/DOM: dá pra testar em Node (tests/combat-sim.mjs) e o main.js
// só aplica o resultado no mundo. Nada aqui muda o TTK da 3.1.

export const GRENADES = {
  frag:  { nome: 'Granada frag',      icone: '💣', fuse: 1.15, raio: 7.5, dano: 58, cor: 0x3a4a3a },
  flash: { nome: 'Granada flash',     icone: '✨', fuse: 0.85, raio: 17,  dano: 0,  cor: 0xf2f2f2 },
  fire:  { nome: 'Granada incendiária', icone: '🔥', fuse: 0.95, raio: 4.6, dano: 15, duracao: 6, cor: 0xff5a1c },
};
export const GRENADE_ORDER = ['frag', 'flash', 'fire'];

// Dano da frag por distância: cheio no centro, cai até 18% na borda e
// zera fora do raio. Nunca mata de 100 HP num acerto só fora do centro.
export function grenadeDamage(type, dist) {
  const def = GRENADES[type];
  if (!def || dist > def.raio) return 0;
  if (type === 'fire') return def.dano; // DPS enquanto estiver no fogo
  const k = Math.max(0, 1 - dist / def.raio);
  return def.dano * (0.18 + 0.82 * k * k);
}

// Flash: força 0..1 por distância e se está olhando pra explosão
// (facingDot = cosseno entre olhar e direção da flash; -1 = de costas).
export function flashStrength(dist, facingDot = 1) {
  const def = GRENADES.flash;
  if (dist > def.raio) return 0;
  const byDist = 1 - dist / def.raio;
  const byFacing = 0.25 + 0.75 * Math.max(0, (facingDot + 1) / 2);
  return Math.min(1, byDist * 1.25) * byFacing;
}
export function flashDuration(strength) {
  return strength <= 0.05 ? 0 : 0.6 + strength * 2.6; // 0,6–3,2 s
}

// Placa de cobertura destrutível: HP visível por faixas e dano aplicado.
// Retorna { hp, destroyed, frac } sem mutar o objeto recebido.
export const BARRIER_HP = 180;
export function barrierHit(barrier, amount) {
  const hp = Math.max(0, (barrier?.hp ?? BARRIER_HP) - Math.max(0, amount || 0));
  return { hp, destroyed: hp <= 0, frac: hp / BARRIER_HP };
}
export function barrierTint(frac) {
  // 1 = íntegra (laranja vivo), 0 = prestes a quebrar (cinza queimado)
  const f = Math.max(0, Math.min(1, frac));
  return { r: 0.45 + 0.55 * f, g: 0.32 + 0.28 * f, b: 0.28 - 0.17 * f, crack: f < 0.45 };
}

// Slide: impulso inicial que decai; altura de agachado durante o deslize.
export const SLIDE = { duracao: 0.68, velInicial: 10.6, velFinal: 4.6, cooldown: 0.55 };
export function slideSpeed(tLeft) {
  const k = Math.max(0, Math.min(1, tLeft / SLIDE.duracao)); // 1 no início
  return SLIDE.velFinal + (SLIDE.velInicial - SLIDE.velFinal) * k * k;
}
export function canSlide({ running, moving, grounded, cooldown = 0, crouching = false }) {
  return !!running && moving > 0.55 && !!grounded && cooldown <= 0 && !crouching;
}

// Vault: obstáculo baixo à frente (cerca/caixa/banco) que dá pra pular
// por cima correndo, em vez de travar. Parede/casa/placa não entram.
export function vaultable(top, bottom, feetY) {
  const h = top - Math.max(bottom || 0, feetY || 0);
  return h >= 0.42 && h <= 1.30 && (bottom || 0) <= (feetY || 0) + 0.35; // 5.8: vault máx. p/ personagem de 1,80 m
}

// Indicador visual de som: ângulo relativo à câmera (0 = frente,
// + = direita) e força por distância/tipo. Longe demais = invisível,
// pra não virar radar nem poluir a tela (acessibilidade, não cheat).
export const SOUND_RANGE = { shot: 95, step: 26, vehicle: 70, explosion: 130 };
export function soundIndicator({ dx, dz, camYaw, kind = 'shot' }) {
  const dist = Math.hypot(dx, dz);
  const range = SOUND_RANGE[kind] ?? 80;
  if (dist > range || dist < 0.01) return null;
  // Frente da câmera = (-sin yaw, -cos yaw); direita = (cos yaw, -sin yaw)
  const fwd = (-Math.sin(camYaw) * dx - Math.cos(camYaw) * dz) / dist;
  const right = (Math.cos(camYaw) * dx - Math.sin(camYaw) * dz) / dist;
  return {
    angle: Math.atan2(right, fwd), // radianos, 0 frente, + direita
    dist,
    strength: Math.max(0.15, 1 - dist / range),
    pan: Math.max(-1, Math.min(1, right)),
  };
}

// Hitmarker: tipo pelo resultado do acerto.
export function hitmarkerKind({ headshot = false, killed = false, barrier = false } = {}) {
  if (killed) return 'kill';
  if (headshot) return 'headshot';
  if (barrier) return 'barrier';
  return 'hit';
}
