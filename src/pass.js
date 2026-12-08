// Passe de batalha da Ilha Laranja: 100 níveis, moedas DO JOGO (sem
// dinheiro real). XP vem das partidas e das missões (3.4).
// 3.4 ECONOMIA NOVA: preço 800.000 -> 300.000 (a renda caiu ~10x; o
// passe continua sendo a maior conquista, ~1 mês de missões+partidas),
// XP/nível 1000 -> 350 (~1 nível por partida boa; 100 níveis ≈ 100
// partidas) e moedas de recompensa menores (não paga o próximo passe).
// Quem já comprou o passe continua dono, sem pagar diferença.

export const PASS_KEY = 'ilha-laranja-passe-v1';
export const PASS_PRICE = 300000;
export const PASS_LEVELS = 100;
export const XP_PER_LEVEL = 350; // legado 3.4 (só p/ migração)
// 3.5 NÍVEL MAIS DIFÍCIL: curva progressiva — Nv.1->2 pede 600 XP,
// cada nível pede +25 a mais (Nv.50->51: 1.825; Nv.99->100: 3.050).
// Quem já tinha nível NÃO perde: loadPass converte o XP antigo
// preservando nível e fração do progresso (migração única).
export const xpForLevel = (level) => 600 + Math.max(0, level - 1) * 25;
export function xpTotalForLevel(level) {
  let total = 0;
  for (let l = 1; l < Math.min(level, PASS_LEVELS); l++) total += xpForLevel(l);
  return total;
}

const CHUTE_COLORS = [
  [0xff2bd6, 'Paraquedas Rosa Neon'], [0x21e6ff, 'Paraquedas Azul Céu'],
  [0xffd23f, 'Paraquedas Dourado'], [0x2ecc71, 'Paraquedas Verde'],
  [0x7b2ff7, 'Paraquedas Roxo'], [0x111111, 'Paraquedas Preto Furtivo'],
];
const BARRIER_COLORS = [
  [0x21e6ff, 'Placa Azul Neon'], [0xff2bd6, 'Placa Rosa'],
  [0xffd23f, 'Placa Dourada'], [0x2ecc71, 'Placa Verde'],
  [0xf4f6f8, 'Placa Branca'], [0x7b2ff7, 'Placa Roxa'],
];
const TITLES = [
  'Novato da Ilha', 'Sobrevivente', 'Caçador de Loot', 'Rei do Píer',
  'Mestre do Buggy', 'Sniper Laranja', 'Lenda da Zona', 'Campeão da Ilha',
  '🎄 Espírito Natalino', '👹 Caçador do Noel do Mal',
];
const EMOTES = [
  ['danca', '💃 Dança da Ilha'], ['giro', '🌀 Giro Radical'],
  ['pulo', '🦘 Pulo Maluco'], ['aceno', '👋 Aceno Clássico'],
  ['sino', '🔔 Sino de Natal'], ['neve', '❄️ Anjo na Neve'],
];

// Recompensa de cada nível (1..100), gerada de forma determinística.
export function passReward(level) {
  // 3.5 marcos com skin a cada ~15 níveis (antes: 4 skins no passe todo)
  if (level === 10) return { tipo: 'skin', id: 'passe_bronze', nome: '🥉 Skin Passe Bronze', marco: true };
  if (level === 25) return { tipo: 'skin', id: 'passe_elfo', nome: '🧝 Skin Elfo do Passe', marco: true };
  if (level === 35) return { tipo: 'skin', id: 'passe_prata', nome: '🥈 Skin Passe Prata', marco: true };
  if (level === 50) return { tipo: 'skin', id: 'passe_boneco', nome: '⛄ Skin Boneco do Passe', marco: true };
  if (level === 70) return { tipo: 'skin', id: 'passe_diamante', nome: '💎 Skin Passe Diamante', marco: true };
  if (level === 85) return { tipo: 'skin', id: 'passe_rena', nome: '🦌 Skin Rena do Passe', marco: true };
  if (level === 100) return { tipo: 'skin', id: 'passe_lenda', nome: '🔥 Skin Lenda Laranja', marco: true };
  if (level % 10 === 0) { // marco de dezena: baú de moedas maior
    const moedas = 3000 + level * 120;
    return { tipo: 'moedas', moedas, nome: `🎁 Baú: ${moedas.toLocaleString('pt-BR')} moedas`, marco: true };
  }
  if (level % 10 === 8) {
    const [id, nome] = EMOTES[Math.floor(level / 10) % EMOTES.length];
    return { tipo: 'emote', id, nome: `Emote ${nome}` };
  }
  if (level % 10 === 5) {
    const [cor, nome] = CHUTE_COLORS[Math.floor(level / 10) % CHUTE_COLORS.length];
    return { tipo: 'paraquedas', cor, nome: `🪂 ${nome}` };
  }
  if (level % 10 === 7) {
    const [cor, nome] = BARRIER_COLORS[Math.floor(level / 10) % BARRIER_COLORS.length];
    return { tipo: 'placa', cor, nome: `🟧 ${nome}` };
  }
  if (level % 10 === 3) {
    const nome = TITLES[Math.min(TITLES.length - 1, Math.floor(level / 13))];
    return { tipo: 'titulo', id: nome, nome: `🏷️ Título: ${nome}` };
  }
  const moedas = 500 + level * 70; // 3.5 um pouco mais generoso (nível ficou mais difícil) // 3.4: era 5000 + nível*350
  return { tipo: 'moedas', moedas, nome: `🪙 ${moedas.toLocaleString('pt-BR')} moedas` };
}

function defaultState() {
  return {
    owned: false, xp: 0, claimed: [], xp35: true,
    titulo: '', emote: 'aceno', paraquedas: 0xff7b1c, placa: 0xff7b1c,
    stats: { partidas: 0, vitorias: 0, eliminacoes: 0, melhorPosicao: 100 },
  };
}

export function loadPass(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(PASS_KEY);
    if (!raw) return defaultState();
    const d = JSON.parse(raw);
    const base = defaultState();
    let xp = Math.max(0, Math.floor(Number(d.xp) || 0));
    if (!d.xp35) {
      // Migração 3.4->3.5: preserva o NÍVEL (e a fração até o próximo).
      const oldLevel = Math.min(PASS_LEVELS, Math.floor(xp / XP_PER_LEVEL) + 1);
      const frac = oldLevel >= PASS_LEVELS ? 0 : (xp % XP_PER_LEVEL) / XP_PER_LEVEL;
      xp = xpTotalForLevel(oldLevel) + Math.floor(frac * xpForLevel(oldLevel));
    }
    return {
      owned: !!d.owned,
      xp,
      xp35: true,
      claimed: Array.isArray(d.claimed) ? [...new Set(d.claimed.filter((n) => Number.isInteger(n) && n >= 1 && n <= PASS_LEVELS))] : [],
      titulo: typeof d.titulo === 'string' ? d.titulo : '',
      emote: typeof d.emote === 'string' ? d.emote : base.emote,
      paraquedas: Number(d.paraquedas) || base.paraquedas,
      placa: Number(d.placa) || base.placa,
      stats: { ...base.stats, ...(d.stats || {}) },
    };
  } catch {
    return defaultState();
  }
}

export function savePass(state, storage = globalThis.localStorage) {
  try {
    if (storage) storage.setItem(PASS_KEY, JSON.stringify(state));
  } catch { /* sem storage: joga sem salvar */ }
}

export function passLevel(state) {
  let level = 1, rest = state.xp;
  while (level < PASS_LEVELS && rest >= xpForLevel(level)) { rest -= xpForLevel(level); level++; }
  return level;
}
export function passProgress(state) {
  const level = passLevel(state);
  if (level >= PASS_LEVELS) return { level, into: xpForLevel(PASS_LEVELS - 1), need: xpForLevel(PASS_LEVELS - 1) };
  return { level, into: state.xp - xpTotalForLevel(level), need: xpForLevel(level) };
}

// XP de uma partida: eliminação vale muito, posição e sobrevivência contam.
export function matchXp({ kills = 0, position = 100, won = false, seconds = 0 } = {}) {
  // 3.4: média ~300 XP/partida (≈1 nível), vitória ~1.400 (≈4 níveis).
  let xp = kills * 90 + Math.floor(seconds / 60) * 45;
  if (won) xp += 700;
  else if (position <= 5) xp += 420;
  else if (position <= 15) xp += 260;
  else if (position <= 40) xp += 140;
  else xp += 50;
  return xp;
}
// XP vindo de missão resgatada (progress.js) entra direto no passe.
export function addPassXp(pass, amount) {
  const before = passLevel(pass);
  pass.xp += Math.max(0, Math.floor(amount || 0));
  return { levelUp: passLevel(pass) > before, level: passLevel(pass) };
}

export function buyPass(pass, shop) {
  if (pass.owned) return { ok: false, msg: 'Você já tem o passe de batalha!' };
  if (shop.moedas < PASS_PRICE) {
    return { ok: false, msg: `Faltam ${(PASS_PRICE - shop.moedas).toLocaleString('pt-BR')} moedas para o passe. Jogue para ganhar mais!` };
  }
  shop.moedas -= PASS_PRICE;
  pass.owned = true;
  return { ok: true, msg: '🎉 Passe de batalha ativado! Suba de nível jogando e resgate as recompensas.' };
}

// Resgata a recompensa de um nível já alcançado. Aplica moedas/skin na loja.
export function claimReward(pass, shop, level) {
  if (!Number.isInteger(level) || level < 1 || level > PASS_LEVELS) return { ok: false, msg: 'Nível inválido.' };
  if (!pass.owned) return { ok: false, msg: 'Compre o passe para resgatar recompensas.' };
  if (level > passLevel(pass)) return { ok: false, msg: `Alcance o nível ${level} jogando para resgatar.` };
  if (pass.claimed.includes(level)) return { ok: false, msg: 'Recompensa já resgatada.' };
  const r = passReward(level);
  pass.claimed.push(level);
  if (r.tipo === 'moedas') shop.moedas += r.moedas;
  else if (r.tipo === 'skin' && !shop.owned.includes(r.id)) shop.owned.push(r.id);
  else if (r.tipo === 'titulo') pass.titulo = r.id;
  else if (r.tipo === 'emote') pass.emote = r.id;
  else if (r.tipo === 'paraquedas') pass.paraquedas = r.cor;
  else if (r.tipo === 'placa') pass.placa = r.cor;
  return { ok: true, msg: `🎁 Nível ${level}: ${r.nome} resgatado!`, reward: r };
}

export function recordMatch(pass, { kills = 0, position = 100, won = false, seconds = 0 } = {}) {
  const xp = matchXp({ kills, position, won, seconds });
  const before = passLevel(pass);
  pass.xp += xp;
  pass.stats.partidas++;
  pass.stats.eliminacoes += kills;
  if (won) pass.stats.vitorias++;
  pass.stats.melhorPosicao = Math.min(pass.stats.melhorPosicao, position);
  return { xp, levelUp: passLevel(pass) > before, level: passLevel(pass) };
}
