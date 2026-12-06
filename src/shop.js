// Loja do lobby (1.4): skins de personagem/arma compradas com moedas do
// jogo (sem dinheiro real). Moedas são ganhas jogando: eliminações,
// posição final e tempo de sobrevivência. Tudo salvo no localStorage.

export const SHOP_KEY = 'ilha-laranja-loja-v1';
export const START_COINS = 1500;

export const SKINS = [
  {
    id: 'laranja', nome: 'Laranja Clássico', emoji: '🟧', preco: 0,
    camisa: 0xff7b1c, calca: 0x33566b, bone: 0xff7b1c, cabelo: 0x3a2a1a,
    estilo: 'bone', mochila: 0x8a5a2b, colete: 0x4a4a52, tenis: 0xffffff,
    arma: 0x2b2b30, brilho: 0,
  },
  {
    id: 'praia', nome: 'Praia Tropical', emoji: '🏖️', preco: 400,
    camisa: 0x00bfa5, calca: 0xf4e3c1, bone: 0xe53935, cabelo: 0x2b2118,
    estilo: 'bandana', mochila: 0xff8a65, colete: 0x00897b, tenis: 0xffffff,
    arma: 0x795548, brilho: 0,
  },
  {
    id: 'camuflado', nome: 'Camuflado', emoji: '🌿', preco: 600,
    camisa: 0x4a6741, calca: 0x3d4a2f, bone: 0x556b2f, cabelo: 0x1c1c14,
    estilo: 'bandana', mochila: 0x6b7c4f, colete: 0x2f3a26, tenis: 0x2b2b26,
    arma: 0x4a5d3a, brilho: 0,
  },
  {
    id: 'neon', nome: 'Neon Cyber', emoji: '💠', preco: 800,
    camisa: 0x00e5ff, calca: 0x141428, bone: 0xff2bd6, cabelo: 0x101018,
    estilo: 'bone', mochila: 0x7b2ff7, colete: 0x10101e, tenis: 0x00e5ff,
    arma: 0x00e5ff, brilho: 0x00e5ff,
  },
  {
    id: 'robo', nome: 'Robô de Aço', emoji: '🤖', preco: 1500,
    camisa: 0x90a4ae, calca: 0x37474f, bone: 0x546e7a, cabelo: 0x263238,
    estilo: 'cabelo', mochila: 0x263238, colete: 0x455a64, tenis: 0x00e5ff,
    arma: 0x607d8b, brilho: 0x00bcd4,
  },
  {
    id: 'galaxia', nome: 'Galáxia', emoji: '🌌', preco: 1800,
    camisa: 0x3b1d8f, calca: 0x12082e, bone: 0x7b2ff7, cabelo: 0x00e5ff,
    estilo: 'moicano', mochila: 0x1d0b4f, colete: 0x24104f, tenis: 0xff2bd6,
    arma: 0x7b2ff7, brilho: 0x7b2ff7,
  },
  {
    id: 'ouro', nome: 'Ouro Lendário', emoji: '👑', preco: 2500,
    camisa: 0xffc107, calca: 0x8a6d00, bone: 0xffd54f, cabelo: 0x5d4037,
    estilo: 'bone', mochila: 0xb8860b, colete: 0x6d5200, tenis: 0xffe082,
    arma: 0xffc107, brilho: 0xffaa00,
  },
];

export function getSkin(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

function defaultState() {
  return { moedas: START_COINS, owned: ['laranja'], equipada: 'laranja' };
}

export function loadShop(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(SHOP_KEY);
    if (!raw) return defaultState();
    const data = JSON.parse(raw);
    const owned = Array.isArray(data.owned)
      ? data.owned.filter((id) => SKINS.some((s) => s.id === id))
      : [];
    if (!owned.includes('laranja')) owned.unshift('laranja');
    return {
      moedas: Math.max(0, Math.floor(Number(data.moedas) || 0)),
      owned,
      equipada: owned.includes(data.equipada) ? data.equipada : 'laranja',
    };
  } catch {
    return defaultState();
  }
}

export function saveShop(state, storage = globalThis.localStorage) {
  try {
    if (storage) storage.setItem(SHOP_KEY, JSON.stringify(state));
  } catch { /* sem storage: joga sem salvar */ }
}

// Compra (se não tiver) e equipa a skin. Retorna {ok, msg}.
export function buyOrEquip(state, id) {
  const skin = getSkin(id);
  if (state.owned.includes(id)) {
    state.equipada = id;
    return { ok: true, msg: `${skin.emoji} ${skin.nome} equipada!` };
  }
  if (state.moedas < skin.preco) {
    return { ok: false, msg: `Faltam ${skin.preco - state.moedas} moedas para a ${skin.nome}. Jogue para ganhar mais!` };
  }
  state.moedas -= skin.preco;
  state.owned.push(id);
  state.equipada = id;
  return { ok: true, msg: `🎉 Comprou e equipou: ${skin.emoji} ${skin.nome}!` };
}

// Recompensa de fim de partida: eliminações + posição + sobrevivência.
export function matchReward({ kills = 0, position = 50, won = false, seconds = 0 } = {}) {
  let total = kills * 40 + Math.floor(seconds / 60) * 10;
  if (won) total += 500;
  else if (position <= 3) total += 250;
  else if (position <= 10) total += 120;
  else if (position <= 25) total += 50;
  else total += 20;
  return total;
}

export function awardMatch(state, result) {
  const amount = matchReward(result);
  state.moedas += amount;
  return amount;
}
