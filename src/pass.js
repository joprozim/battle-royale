// Passe de batalha da Ilha Laranja (2.0): 100 níveis, custa 800.000
// moedas DO JOGO (sem dinheiro real). XP vem das partidas (eliminações,
// posição e sobrevivência). Recompensas: moedas, skins exclusivas,
// cores de paraquedas/placa, títulos e emotes do lobby. localStorage.

export const PASS_KEY = 'ilha-laranja-passe-v1';
export const PASS_PRICE = 800000;
export const PASS_LEVELS = 100;
export const XP_PER_LEVEL = 1000;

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
];
const EMOTES = [
  ['danca', '💃 Dança da Ilha'], ['giro', '🌀 Giro Radical'],
  ['pulo', '🦘 Pulo Maluco'], ['aceno', '👋 Aceno Clássico'],
];

// Recompensa de cada nível (1..100), gerada de forma determinística.
export function passReward(level) {
  if (level === 10) return { tipo: 'skin', id: 'passe_bronze', nome: '🥉 Skin Passe Bronze' };
  if (level === 35) return { tipo: 'skin', id: 'passe_prata', nome: '🥈 Skin Passe Prata' };
  if (level === 70) return { tipo: 'skin', id: 'passe_diamante', nome: '💎 Skin Passe Diamante' };
  if (level === 100) return { tipo: 'skin', id: 'passe_lenda', nome: '🔥 Skin Lenda Laranja' };
  if (level % 10 === 0) {
    const [id, nome] = EMOTES[(level / 10 - 1) % EMOTES.length];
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
  const moedas = 5000 + level * 350;
  return { tipo: 'moedas', moedas, nome: `🪙 ${moedas.toLocaleString('pt-BR')} moedas` };
}

function defaultState() {
  return {
    owned: false, xp: 0, claimed: [],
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
    return {
      owned: !!d.owned,
      xp: Math.max(0, Math.floor(Number(d.xp) || 0)),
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
  return Math.min(PASS_LEVELS, Math.floor(state.xp / XP_PER_LEVEL) + 1);
}
export function passProgress(state) {
  const level = passLevel(state);
  if (level >= PASS_LEVELS) return { level, into: XP_PER_LEVEL, need: XP_PER_LEVEL };
  return { level, into: state.xp % XP_PER_LEVEL, need: XP_PER_LEVEL };
}

// XP de uma partida: eliminação vale muito, posição e sobrevivência contam.
export function matchXp({ kills = 0, position = 100, won = false, seconds = 0 } = {}) {
  let xp = kills * 120 + Math.floor(seconds / 60) * 60;
  if (won) xp += 900;
  else if (position <= 5) xp += 550;
  else if (position <= 15) xp += 350;
  else if (position <= 40) xp += 180;
  else xp += 60;
  return xp;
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
