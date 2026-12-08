// Evento de Natal 3.5 — lógica pura (testável sem navegador).
// Presentes coletáveis o mês todo; a skin especial só resgata a partir
// de 20/12 (data local do aparelho). Papai Noel (bonzinho ou do mal)
// também só aparece a partir de 20/12. ?natal=1 força o dia 20+ p/ teste.
export const NATAL_KEY = 'ilha-laranja-natal-v1';
export const PRESENT_GOAL = 100;
export const PRESENTS_PER_MATCH = 60;
export const EVIL_CHANCE = 0.30;          // 30% Papai Noel do Mal
export const EVIL_HP = 2400;              // boss normal: 950 — esse é MUITO forte
export const EVIL_DMG_PLAYER = [13, 19];  // tiro (boss normal: 7–11)
export const EVIL_MELEE_PLAYER = 26;      // pancada (boss normal: 14)
export const EVIL_KITS_DROP = 7;          // pedido do usuário: 7 kits médicos
export const EVIL_PRESENTS_DROP = 5;
export const SANTA_GIFT_PRESENTS = 3;
export const SANTA_POS = { x: 66, z: 22 }; // ao lado da árvore gigante da Praça
export const EVENT_SKIN_ID = 'noel_lendario';

// É dia de Papai Noel/resgate? 20/12 em diante (dezembro), data local.
// force = parâmetro ?natal=1 (teste). Fora de dezembro não libera.
export function isSantaDay(date = new Date(), force = false) {
  if (force) return true;
  return date.getMonth() === 11 && date.getDate() >= 20;
}
export function natalForced(search = '') {
  try { return new URLSearchParams(search).get('natal') === '1'; } catch { return false; }
}

function defaultState() {
  return { presentes: 0, skinResgatada: false, totalColetados: 0 };
}
export function loadNatal(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(NATAL_KEY);
    if (!raw) return defaultState();
    const d = JSON.parse(raw);
    return {
      presentes: Math.max(0, Math.floor(Number(d.presentes) || 0)),
      skinResgatada: !!d.skinResgatada,
      totalColetados: Math.max(0, Math.floor(Number(d.totalColetados) || 0)),
    };
  } catch { return defaultState(); }
}
export function saveNatal(state, storage = globalThis.localStorage) {
  try { if (storage) storage.setItem(NATAL_KEY, JSON.stringify(state)); } catch { /* sem storage */ }
}

// Coleta n presentes. Retorna quantos faltam p/ meta (0 = meta batida).
export function addPresents(state, n = 1) {
  const add = Math.max(0, Math.floor(n) || 0);
  state.presentes += add;
  state.totalColetados += add;
  return Math.max(0, PRESENT_GOAL - state.presentes);
}

// Pode resgatar a skin? Precisa 100 presentes E ser 20/12+.
export function canClaimEventSkin(state, date = new Date(), force = false) {
  if (state.skinResgatada) return { ok: false, motivo: 'ja-resgatada' };
  if (state.presentes < PRESENT_GOAL) return { ok: false, motivo: 'faltam-presentes', faltam: PRESENT_GOAL - state.presentes };
  if (!isSantaDay(date, force)) return { ok: false, motivo: 'antes-do-dia-20' };
  return { ok: true };
}
// Resgata: marca e entrega a skin na loja (owned). Idempotente.
export function claimEventSkin(state, shop, date = new Date(), force = false) {
  const check = canClaimEventSkin(state, date, force);
  if (!check.ok) {
    const msg = check.motivo === 'ja-resgatada' ? '🎅 Skin de Natal já resgatada!'
      : check.motivo === 'antes-do-dia-20' ? `🎁 Você tem ${state.presentes} presentes! A skin libera dia 20/12.`
      : `🎁 Faltam ${check.faltam} presentes (${state.presentes}/${PRESENT_GOAL}).`;
    return { ok: false, msg, motivo: check.motivo };
  }
  state.skinResgatada = true;
  if (shop && Array.isArray(shop.owned) && !shop.owned.includes(EVENT_SKIN_ID)) shop.owned.push(EVENT_SKIN_ID);
  return { ok: true, msg: '🎅✨ Skin Papai Noel Lendário liberada! Equipa na loja!', skinId: EVENT_SKIN_ID };
}

// Sorteio do Papai Noel da partida (roll determinístico online via seed).
export function rollSanta(roll, date = new Date(), force = false) {
  if (!isSantaDay(date, force)) return null; // antes de 20/12: ninguém
  return roll < EVIL_CHANCE ? 'mal' : 'bom';
}
// Presente do Papai Noel bonzinho (1x por partida por jogador).
export function santaGift() {
  return { weaponId: 'sino', rarity: 'lendario', kits: 2, placas: 4, celulas: 1, presentes: SANTA_GIFT_PRESENTS };
}
// Drop do Papai Noel do Mal ao morrer.
export function evilDrop() {
  return { weaponId: 'maldicao', kits: EVIL_KITS_DROP, presentes: EVIL_PRESENTS_DROP };
}
