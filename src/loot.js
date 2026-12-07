// 3.3: regras puras de decisão — raridade, acessórios, mochila, ping e
// auto-loot. Sem THREE/DOM: testável em Node (tests/loot-sim.mjs); o
// main.js só aplica no mundo. Nada aqui quebra o TTK da 3.1: raridade
// lendária é +12% de dano (rifle 12 -> 13,4 = continua 8 tiros p/ 100 HP,
// era 9; com colete 160 HP: 12 tiros, era 14).

export const RARITIES = {
  comum:    { nome: 'Comum',    ordem: 0, cor: 0xb8c4ce, corCss: '#b8c4ce', danoMult: 1.00, feixe: false },
  raro:     { nome: 'Raro',     ordem: 1, cor: 0x3fa7ff, corCss: '#3fa7ff', danoMult: 1.04, feixe: false },
  epico:    { nome: 'Épico',    ordem: 2, cor: 0xb45cff, corCss: '#c77dff', danoMult: 1.08, feixe: true },
  lendario: { nome: 'Lendário', ordem: 3, cor: 0xffc21c, corCss: '#ffd23f', danoMult: 1.12, feixe: true },
};
export const RARITY_ORDER = ['comum', 'raro', 'epico', 'lendario'];

// Distribuição por fonte. Chão: lendário é evento (1,2%). Airdrop e boss
// puxam pra cima. `roll` 0..1 (RNG semeado no online = igual p/ todos).
const RARITY_TABLES = {
  chao:    [['comum', 0.62], ['raro', 0.86], ['epico', 0.988], ['lendario', 1]],
  airdrop: [['raro', 0.30], ['epico', 0.80], ['lendario', 1]],
  boss:    [['epico', 0.45], ['lendario', 1]],
  morte:   [['comum', 0.45], ['raro', 0.78], ['epico', 0.96], ['lendario', 1]],
  // 3.4: Nova Laranja paga o risco do hot drop (lendário 5% no chão).
  cidade:  [['comum', 0.38], ['raro', 0.72], ['epico', 0.95], ['lendario', 1]],
};
export function rollRarity(roll, source = 'chao') {
  const table = RARITY_TABLES[source] || RARITY_TABLES.chao;
  const r = Math.max(0, Math.min(0.999999, roll || 0));
  for (const [name, upTo] of table) if (r < upTo) return name;
  return 'comum';
}
export function rarityOf(itemOrWeapon) {
  const r = itemOrWeapon?.rarity;
  return RARITIES[r] ? r : 'comum';
}
export function rarityScore(rarity) { return RARITIES[rarityOf({ rarity })].ordem; }

// ---------- Acessórios ----------
// slot: onde encaixa (1 por slot/arma). efeito aplicado em effWeapon().
export const ATTACHMENTS = {
  reddot:     { nome: 'Mira red dot',        icone: '🔴', slot: 'mira',       zoom: 1.7 },
  mira2x:     { nome: 'Mira 2x',             icone: '🔍', slot: 'mira',       zoom: 2.0 },
  mira4x:     { nome: 'Mira 4x',             icone: '🔭', slot: 'mira',       zoom: 3.2 },
  carregador: { nome: 'Carregador estendido', icone: '🧱', slot: 'carregador', penteMult: 1.5 },
  grip:       { nome: 'Grip vertical',       icone: '✊', slot: 'grip',       dispersaoMult: 0.72 },
  supressor:  { nome: 'Supressor',           icone: '🤫', slot: 'supressor',  silenciosa: true },
  coronha:    { nome: 'Coronha tática',      icone: '🎯', slot: 'coronha',    recargaMult: 0.78, dispersaoMult: 0.88 },
};
export const ATTACHMENT_IDS = Object.keys(ATTACHMENTS);
// Armas que aceitam cada slot (escopeta/besta/lança não têm mira/supressor).
export function attachmentFits(attId, weaponId) {
  const att = ATTACHMENTS[attId];
  if (!att || !weaponId) return false;
  if (weaponId === 'granadas' || weaponId === 'besta') return att.slot === 'carregador' || att.slot === 'coronha';
  if (weaponId === 'escopeta' || weaponId === 'dupla') return att.slot !== 'mira' && att.slot !== 'supressor';
  if (attId === 'mira4x') return ['rifle', 'pesado', 'plasma', 'sniper', 'dmr', 'ourosniper', 'ourofuzil'].includes(weaponId);
  return true;
}
// Mira melhor = zoom maior; acessório igual/pior no slot não substitui.
export function attachmentBetter(attId, currentId) {
  if (!currentId) return true;
  const a = ATTACHMENTS[attId], b = ATTACHMENTS[currentId];
  if (!a || !b) return false;
  if (a.slot === 'mira') return (a.zoom || 0) > (b.zoom || 0);
  return attId !== currentId;
}

// Stats efetivos de uma instância de arma {id, rarity, att:{slot:attId}}.
// def = WEAPONS[id]. Retorna cópia com dano/pente/dispersao/mira/recarga/
// silenciosa ajustados — o resto do jogo continua lendo os mesmos campos.
export function effWeapon(def, weapon) {
  const out = { ...def };
  const rarity = rarityOf(weapon);
  out.rarity = rarity;
  out.dano = def.dano * RARITIES[rarity].danoMult;
  const att = weapon?.att || {};
  for (const attId of Object.values(att)) {
    const a = ATTACHMENTS[attId];
    if (!a) continue;
    if (a.zoom) out.mira = Math.max(def.mira || 1, a.zoom);
    if (a.penteMult) out.pente = Math.round(def.pente * a.penteMult);
    if (a.dispersaoMult) out.dispersao *= a.dispersaoMult;
    if (a.recargaMult) out.recarga *= a.recargaMult;
    if (a.silenciosa) out.silenciosa = true;
  }
  return out;
}
export function attachmentIcons(weapon) {
  const att = weapon?.att || {};
  return Object.values(att).filter(Boolean).map((id) => ATTACHMENTS[id]?.icone || '').join('');
}

// ---------- Mochila / capacidade ----------
// Sem mochila já dá pra jogar (caps generosos); Nv1/2/3 sobem o teto.
// Reserva de munição também tem teto (por arma) — caixa grande não vira
// munição infinita guardada.
export const BACKPACKS = [
  { nivel: 0, nome: 'Sem mochila',   icone: '🎒', caps: { cura: 4, kit: 2, placa: 6, fumaca: 3, energetico: 3, granada: 4, municao: 240, trampolim: 2, celula: 2 } },
  { nivel: 1, nome: 'Mochila Nv.1',  icone: '🎒', caps: { cura: 6, kit: 3, placa: 8, fumaca: 4, energetico: 4, granada: 6, municao: 360, trampolim: 3, celula: 3 } },
  { nivel: 2, nome: 'Mochila Nv.2',  icone: '🎒', caps: { cura: 8, kit: 4, placa: 10, fumaca: 5, energetico: 5, granada: 8, municao: 480, trampolim: 4, celula: 4 } },
  { nivel: 3, nome: 'Mochila Nv.3',  icone: '🎒', caps: { cura: 12, kit: 6, placa: 14, fumaca: 7, energetico: 7, granada: 12, municao: 720, trampolim: 6, celula: 6 } },
];
export function backpackCaps(nivel) {
  return BACKPACKS[Math.max(0, Math.min(3, nivel || 0))].caps;
}
// Quanto de `kind` ainda cabe (current = quanto já tem).
export function roomFor(nivel, kind, current) {
  const cap = backpackCaps(nivel)[kind];
  if (cap === undefined) return Infinity;
  return Math.max(0, cap - (current || 0));
}

// ---------- Auto-loot configurável ----------
// 'tudo' (padrão histórico) | 'melhor' (só upgrade/raro+) | 'manual'
// (nada automático exceto arma de ouro/mochila melhor — decisão do jogador
// andando por cima continua valendo p/ o essencial? Não: manual = só
// pega tocando de novo? Sem botão de pegar, manual vira "só o essencial").
// Na prática: manual só pega arma melhor, mochila melhor e acessório que
// encaixa; consumível fica no chão até trocar o ajuste.
export const AUTOLOOT_MODES = ['tudo', 'melhor', 'manual'];
export function autoLootAccept(mode, info) {
  // info: { type, rarity, isUpgrade } — isUpgrade calculado no main
  // (arma melhor, mochila melhor, acessório que encaixa/melhor).
  if (mode === 'manual') return !!info.isUpgrade;
  if (mode === 'melhor') {
    if (info.isUpgrade) return true;
    return rarityScore(info.rarity) >= 1; // raro+ sempre
  }
  return true;
}

// ---------- Ping contextual ----------
export const PING_KINDS = {
  inimigo: { nome: 'Inimigo aqui!', icone: '⚔️', cor: 0xff4040, corCss: '#ff5040' },
  perigo:  { nome: 'Perigo!',       icone: '⚠️', cor: 0xff8c1a, corCss: '#ff8c1a' },
  loot:    { nome: 'Loot aqui',     icone: '📦', cor: 0xffd23f, corCss: '#ffd23f' },
  ir:      { nome: 'Vamos pra cá',  icone: '📍', cor: 0x21e6ff, corCss: '#21e6ff' },
};
export const QUICK_CHAT = ['⚔️ Inimigo aqui!', '📦 Loot aqui!', '⚠️ Perigo!', '🏃 Vamos rotacionar!', '💉 Preciso de cura!', '👍 Boa!'];
// Classifica o alvo do ping pelo que a mira está vendo.
export function pingKindFor({ enemy = false, lootRarity = null, danger = false } = {}) {
  if (enemy) return 'inimigo';
  if (danger) return 'perigo';
  if (lootRarity) return 'loot';
  return 'ir';
}
export const PING_TTL = 9; // segundos que o marcador fica no mundo/minimapa
