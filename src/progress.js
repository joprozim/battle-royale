// 3.4: missões (diárias/semanais) + estatísticas de perfil.
// Regras puras, sem DOM/THREE: testável em Node (tests/progress-sim.mjs).
// Progresso salvo no aparelho; reset por data LOCAL (dia/semana do jogador).
// Missões são a fonte principal de moedas da economia 3.4 — a partida paga
// pouco de propósito (ver shop.matchReward) para desbloquear ser conquista.

export const PROGRESS_KEY = 'ilha-laranja-progresso-v1';

// tipo = campo do resultado da partida que alimenta a missão:
// kills, top10 (0/1), dano, lootRaro, lootCidade, dirigirSeg, boss,
// sobreviverSeg, vitoria (0/1), partidas (1 por partida).
export const DAILY_MISSIONS = [
  { id: 'd_abates',    icone: '🎯', nome: 'Elimine 5 jogadores',            tipo: 'kills',        meta: 5,    moedas: 900,  xp: 120 },
  { id: 'd_top10',     icone: '🏅', nome: 'Chegue ao Top 10',               tipo: 'top10',        meta: 1,    moedas: 800,  xp: 100 },
  { id: 'd_dano',      icone: '💥', nome: 'Cause 600 de dano',              tipo: 'dano',         meta: 600,  moedas: 700,  xp: 90 },
  { id: 'd_loot',      icone: '💎', nome: 'Pegue 3 itens raros ou melhores', tipo: 'lootRaro',    meta: 3,    moedas: 700,  xp: 90 },
  { id: 'd_cidade',    icone: '🏙️', nome: 'Pegue 5 itens em Nova Laranja',  tipo: 'lootCidade',   meta: 5,    moedas: 800,  xp: 100 },
  { id: 'd_dirigir',   icone: '🚗', nome: 'Dirija por 60 segundos',         tipo: 'dirigirSeg',   meta: 60,   moedas: 600,  xp: 80 },
  { id: 'd_sobreviver', icone: '⏱️', nome: 'Sobreviva 8 minutos no total',  tipo: 'sobreviverSeg', meta: 480, moedas: 700,  xp: 90 },
  { id: 'd_partidas',  icone: '🎮', nome: 'Jogue 3 partidas',               tipo: 'partidas',     meta: 3,    moedas: 600,  xp: 80 },
];
export const WEEKLY_MISSIONS = [
  { id: 's_abates',  icone: '☠️', nome: 'Elimine 40 jogadores',        tipo: 'kills',    meta: 40,   moedas: 5000, xp: 600 },
  { id: 's_top10',   icone: '🏆', nome: 'Chegue ao Top 10 em 5 partidas', tipo: 'top10', meta: 5,    moedas: 4500, xp: 550 },
  { id: 's_vitoria', icone: '👑', nome: 'Vença 1 partida',             tipo: 'vitoria',  meta: 1,    moedas: 6000, xp: 700 },
  { id: 's_boss',    icone: '👹', nome: 'Derrote 2 bosses',            tipo: 'boss',     meta: 2,    moedas: 5000, xp: 600 },
  { id: 's_dano',    icone: '🔥', nome: 'Cause 6.000 de dano',         tipo: 'dano',     meta: 6000, moedas: 4500, xp: 550 },
  { id: 's_cidade',  icone: '🌆', nome: 'Pegue 30 itens em Nova Laranja', tipo: 'lootCidade', meta: 30, moedas: 4500, xp: 550 },
];
// Diárias do dia: 4 sorteadas deterministicamente pela data (todo mundo
// vê as mesmas no mesmo dia, sem servidor).
export function dailyMissionsFor(dateKey) {
  let h = 2166136261;
  const s = 'dia:' + dateKey;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  const pool = DAILY_MISSIONS.slice();
  const out = [];
  let seed = h >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  while (out.length < 4 && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}
export function dateKeyOf(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
// Semana local: segunda-feira da semana como chave.
export function weekKeyOf(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (d.getDay() + 6) % 7; // seg=0
  d.setDate(d.getDate() - dow);
  return dateKeyOf(d);
}

function emptyStats() {
  return {
    partidas: 0, vitorias: 0, top10: 0, abates: 0, mortes: 0, dano: 0,
    tiros: 0, acertos: 0, tempoSeg: 0, melhorPosicao: 100, historico: [],
  };
}
export function defaultProgress() {
  return {
    daily: { date: '', prog: {}, claimed: [] },
    weekly: { week: '', prog: {}, claimed: [] },
    stats: emptyStats(),
    migrado: false,
  };
}
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
export function loadProgress(storage = globalThis.localStorage, legacyStats = null) {
  const base = defaultProgress();
  try {
    const raw = storage && storage.getItem(PROGRESS_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const st = { ...emptyStats(), ...(d.stats || {}) };
      for (const k of Object.keys(emptyStats())) if (k !== 'historico') st[k] = num(st[k], emptyStats()[k]);
      st.historico = Array.isArray(st.historico) ? st.historico.slice(0, 10) : [];
      return {
        daily: { date: d.daily?.date || '', prog: d.daily?.prog || {}, claimed: d.daily?.claimed || [] },
        weekly: { week: d.weekly?.week || '', prog: d.weekly?.prog || {}, claimed: d.weekly?.claimed || [] },
        stats: st,
        migrado: !!d.migrado,
      };
    }
  } catch { /* cai na migração abaixo */ }
  // Migração: estatísticas antigas viviam no passe (partidas/vitórias/
  // eliminações/melhor posição). Semeia sem apagar nada de ninguém.
  if (legacyStats && (legacyStats.partidas || 0) > 0) {
    base.stats.partidas = num(legacyStats.partidas);
    base.stats.vitorias = num(legacyStats.vitorias);
    base.stats.abates = num(legacyStats.eliminacoes);
    base.stats.mortes = Math.max(0, base.stats.partidas - base.stats.vitorias);
    base.stats.melhorPosicao = num(legacyStats.melhorPosicao, 100) || 100;
    base.migrado = true;
  }
  return base;
}
export function saveProgress(state, storage = globalThis.localStorage) {
  try { if (storage) storage.setItem(PROGRESS_KEY, JSON.stringify(state)); } catch { /* sem storage */ }
}
// Garante que diária/semanal são do período atual (reset ao virar o dia).
export function rollPeriods(state, now = new Date()) {
  const dk = dateKeyOf(now), wk = weekKeyOf(now);
  if (state.daily.date !== dk) state.daily = { date: dk, prog: {}, claimed: [] };
  if (state.weekly.week !== wk) state.weekly = { week: wk, prog: {}, claimed: [] };
  return state;
}
export function missionsOf(state, now = new Date()) {
  rollPeriods(state, now);
  const mk = (def, bucket, periodo) => ({
    ...def, periodo,
    progresso: Math.min(def.meta, Math.floor(bucket.prog[def.id] || 0)),
    completa: (bucket.prog[def.id] || 0) >= def.meta,
    resgatada: bucket.claimed.includes(def.id),
  });
  return {
    diarias: dailyMissionsFor(state.daily.date).map((d) => mk(d, state.daily, 'diaria')),
    semanais: WEEKLY_MISSIONS.map((d) => mk(d, state.weekly, 'semanal')),
  };
}
// Registra o fim de uma partida: estatísticas + progresso das missões.
// result: {kills, position, won, seconds, dano, tiros, acertos, lootRaro,
// lootCidade, dirigirSeg, boss}
// Retorna missões que COMPLETARAM nesta partida (p/ avisar o jogador).
export function recordMatchProgress(state, result = {}, now = new Date()) {
  rollPeriods(state, now);
  const st = state.stats;
  const position = Math.max(1, Math.min(100, Math.floor(num(result.position, 100))));
  const won = !!result.won || position === 1;
  st.partidas++;
  if (won) st.vitorias++; else st.mortes++;
  if (position <= 10) st.top10++;
  st.abates += Math.max(0, Math.floor(num(result.kills)));
  st.dano += Math.max(0, Math.round(num(result.dano)));
  st.tiros += Math.max(0, Math.floor(num(result.tiros)));
  st.acertos += Math.max(0, Math.floor(num(result.acertos)));
  st.tempoSeg += Math.max(0, Math.round(num(result.seconds)));
  st.melhorPosicao = Math.min(st.melhorPosicao, position);
  st.historico.unshift({
    pos: position, kills: Math.max(0, Math.floor(num(result.kills))), won,
    seg: Math.round(num(result.seconds)), data: dateKeyOf(now),
  });
  st.historico = st.historico.slice(0, 10);

  const feed = {
    kills: num(result.kills), top10: position <= 10 ? 1 : 0,
    dano: Math.round(num(result.dano)), lootRaro: num(result.lootRaro),
    lootCidade: num(result.lootCidade), dirigirSeg: Math.round(num(result.dirigirSeg)),
    boss: num(result.boss), sobreviverSeg: Math.round(num(result.seconds)),
    vitoria: won ? 1 : 0, partidas: 1,
  };
  const completed = [];
  const apply = (defs, bucket) => {
    for (const def of defs) {
      const before = bucket.prog[def.id] || 0;
      const after = before + Math.max(0, feed[def.tipo] || 0);
      bucket.prog[def.id] = after;
      if (before < def.meta && after >= def.meta && !bucket.claimed.includes(def.id)) {
        completed.push(def);
      }
    }
  };
  apply(dailyMissionsFor(state.daily.date), state.daily);
  apply(WEEKLY_MISSIONS, state.weekly);
  return completed;
}
// Resgata recompensa de missão completa. Quem credita moedas/XP é o main
// (loja/passe) — aqui só marca e devolve os valores.
export function claimMission(state, id, now = new Date()) {
  rollPeriods(state, now);
  const daily = dailyMissionsFor(state.daily.date).find((d) => d.id === id);
  const weekly = WEEKLY_MISSIONS.find((d) => d.id === id);
  const def = daily || weekly;
  if (!def) return { ok: false, msg: 'Missão não encontrada (pode ter virado o dia).' };
  const bucket = daily ? state.daily : state.weekly;
  if (bucket.claimed.includes(id)) return { ok: false, msg: 'Recompensa já resgatada.' };
  if ((bucket.prog[id] || 0) < def.meta) return { ok: false, msg: 'Missão ainda não completa.' };
  bucket.claimed.push(id);
  return { ok: true, def, moedas: def.moedas, xp: def.xp, msg: `${def.icone} ${def.nome}: +${def.moedas.toLocaleString('pt-BR')} moedas e +${def.xp} XP!` };
}
export function kdOf(stats) {
  return stats.mortes > 0 ? stats.abates / stats.mortes : stats.abates;
}
export function accuracyOf(stats) {
  return stats.tiros > 0 ? Math.round((stats.acertos / stats.tiros) * 100) : 0;
}
