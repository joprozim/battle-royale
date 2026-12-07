// Ritmo da partida (3.0): bots inteligentes/estratégicos e partida de
// 8–12 min sem os 99 bots se matarem fora de tela nos primeiros minutos.
// Módulo PURO (sem THREE, sem DOM): importável no navegador e no Node
// (a simulação em tests/pacing-sim.mjs usa exatamente estas funções).
//
// Como o main.js deve usar:
// - Ao nascer, cada bot sorteia skillFromRoll(Math.random()) e guarda
//   react/aimMult/burstPause/aggression para mirar e atirar.
// - Antes de encarar um inimigo, botThink consulta shouldEngage(...):
//   'avoid' = segue lootando/patrulhando, 'retreat' = foge e se cura.
// - Em dano bot -> bot, aplica botVsBot({t, alive, distToPlayer}):
//   dano *= dmgScale; se lethal === false, o HP do alvo não cai abaixo
//   de 1 (ele recua machucado em vez de morrer fora de tela).
// Dano do jogador, de boss e da zona NÃO passa por aqui: é sempre letal.

// Curva-alvo de vivos (jogador + bots) por segundo desde o pouso.
// É um PISO-alvo para mortes fora de tela: enquanto os vivos estão no
// orçamento ou abaixo dele, bot-vs-bot longe do jogador não mata (a
// partida estaria rápida demais); acima do orçamento, pode matar (a
// partida estaria lenta demais). Perto do jogador e no fim, sempre mata.
export const ALIVE_BUDGET_POINTS = Object.freeze([
  [0, 100], [60, 94], [120, 84], [240, 66], [360, 48],
  [480, 32], [600, 20], [720, 12], [810, 6], [900, 2],
]);

export const NEAR_PLAYER_DIST = 90;   // m: luta visível, quase normal
export const FAR_PLAYER_DIST = 160;   // m: fora de tela, dano bem menor
export const FINAL_ALIVE = 12;        // vivos: reta final, tudo letal
export const MATCH_TARGET_SEC = Object.freeze([480, 720]); // 8–12 min

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Orçamento de vivos no tempo t (s desde o pouso), com interpolação
// suave (smoothstep) e monotônica entre os pontos da curva.
export function aliveBudget(tSec) {
  const t = Math.max(0, tSec || 0);
  const pts = ALIVE_BUDGET_POINTS;
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, v0] = pts[i - 1];
      const [t1, v1] = pts[i];
      const u = (t - t0) / (t1 - t0);
      const s = u * u * (3 - 2 * u); // smoothstep: sem quinas na curva
      return v0 + (v1 - v0) * s;
    }
  }
  return pts[pts.length - 1][1];
}

// Dano bot-vs-bot conforme distância do jogador e ritmo da partida.
// Retorna { dmgScale, lethal }:
// - perto do jogador (< 90 m): luta quase normal e letal (ele vê);
// - longe (> 160 m): dano bem reduzido (ninguém vê, não decide a partida);
// - fora de tela com vivos <= orçamento: não letal e dano ainda menor
//   (preserva a população; o bot machucado recua e se cura);
// - reta final (vivos <= 12): tudo letal, mesmo longe.
export function botVsBot({ t = 0, alive = 100, distToPlayer = Infinity } = {}) {
  const dist = distToPlayer == null ? Infinity : distToPlayer;
  // Escala base pela distância: 0,92 perto -> 0,38 longe, suave no meio.
  let dmgScale;
  if (dist <= NEAR_PLAYER_DIST) dmgScale = 0.92;
  else if (dist >= FAR_PLAYER_DIST) dmgScale = 0.38;
  else {
    const u = (dist - NEAR_PLAYER_DIST) / (FAR_PLAYER_DIST - NEAR_PLAYER_DIST);
    dmgScale = 0.92 + (0.38 - 0.92) * (u * u * (3 - 2 * u));
  }
  if (alive <= FINAL_ALIVE) {
    // Reta final sem proteção: dano quase normal mesmo longe do jogador.
    return { dmgScale: Math.max(dmgScale, 0.85), lethal: true };
  }
  if (dist <= NEAR_PLAYER_DIST) return { dmgScale, lethal: true };
  // Fora de tela: só mata se houver vivos acima do orçamento-alvo.
  const lethal = alive > aliveBudget(t);
  if (!lethal) dmgScale *= 0.6; // machuca pouco: força recuo/cura, não morte
  return { dmgScale, lethal };
}

// Níveis de habilidade dos bots (distribuição ~35/40/20/5%).
// react = tempo de reação (s), aimMult multiplica a chance de acerto,
// burstPause = pausa entre rajadas (s), aggression 0..1 alimenta o
// shouldEngage. Poucos elites: eles são o perigo real no fim da partida.
export const SKILL_TIERS = Object.freeze([
  Object.freeze({ nome: 'novato',   peso: 0.35, react: [0.55, 0.95], aimMult: 0.62, burstPause: [0.70, 1.30], aggression: 0.25 }),
  Object.freeze({ nome: 'normal',   peso: 0.40, react: [0.38, 0.65], aimMult: 0.85, burstPause: [0.45, 0.90], aggression: 0.45 }),
  Object.freeze({ nome: 'veterano', peso: 0.20, react: [0.24, 0.42], aimMult: 1.05, burstPause: [0.30, 0.60], aggression: 0.65 }),
  Object.freeze({ nome: 'elite',    peso: 0.05, react: [0.15, 0.28], aimMult: 1.22, burstPause: [0.18, 0.40], aggression: 0.82 }),
]);

// Sorteia o nível a partir de r em [0, 1). Retorna cópia (arrays novos),
// para o bot poder guardar/ajustar sem mexer na tabela compartilhada.
export function skillFromRoll(r) {
  const roll = clamp(r || 0, 0, 0.999999);
  let acc = 0;
  for (const tier of SKILL_TIERS) {
    acc += tier.peso;
    if (roll < acc) {
      return {
        nome: tier.nome,
        react: [...tier.react],
        aimMult: tier.aimMult,
        burstPause: [...tier.burstPause],
        aggression: tier.aggression,
      };
    }
  }
  const last = SKILL_TIERS[SKILL_TIERS.length - 1];
  return { nome: last.nome, react: [...last.react], aimMult: last.aimMult, burstPause: [...last.burstPause], aggression: last.aggression };
}

// Decisão estratégica simples: 'engage' (encara), 'avoid' (evita e segue
// lootando/patrulhando) ou 'retreat' (recua já, para se curar/fugir).
// weaponTier segue o campo `nivel` das armas em config.js (1..6).
export function shouldEngage({
  botHp = 100, enemyHp = 100, dist = 50, weaponTier = 1,
  matchT = 0, nearbyEnemies = 0, isBoss = false, aggression = 0.5,
} = {}) {
  const aggr = clamp(aggression, 0, 1);
  // HP baixo: recua para se curar (só finaliza inimigo quase morto de perto).
  if (botHp <= 28 && !(enemyHp <= 15 && dist <= 25 && aggr >= 0.6)) return 'retreat';
  if (botHp < 42 && enemyHp > botHp + 18) return 'retreat';
  // Boss: fraco não encara; só com HP alto, arma boa e sem plateia.
  if (isBoss) {
    if (botHp < 70 || weaponTier < 3) return botHp < 45 ? 'retreat' : 'avoid';
    if (nearbyEnemies >= 2) return 'avoid';
    return botHp >= 82 && weaponTier >= 4 ? 'engage' : 'avoid';
  }
  // Third-party: cercado, não entra em briga que já tem dono.
  if (nearbyEnemies >= 3) return botHp < 60 ? 'retreat' : 'avoid';
  if (nearbyEnemies === 2 && aggr < 0.7 && enemyHp > 35) return 'avoid';
  // Começo de partida é loot: evita briga longe (principalmente sem arma).
  if (matchT < 75 && dist > 45 && aggr < 0.78 && enemyHp > 40) return 'avoid';
  if (matchT < 45 && dist > 30 && enemyHp > 40) return 'avoid';
  if (weaponTier <= 1 && matchT < 90 && dist > 35 && enemyHp > 40) return 'avoid';
  // Desvantagem clara de HP: não troca tiro perdendo.
  if (botHp + 22 < enemyHp && aggr < 0.68) return 'avoid';
  // Longe demais para a arma: só fuzil de precisão (tier 4+) encara.
  if (dist > 95 && weaponTier < 4) return 'avoid';
  if (dist > 150) return 'avoid';
  // Cauteloso não caça briga longe; agressivo e inimigo fraco, encara.
  if (aggr < 0.3 && dist > 55 && enemyHp > 35) return 'avoid';
  return 'engage';
}
