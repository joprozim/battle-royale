// Loja do lobby (2.0): skins compradas com moedas do jogo (sem dinheiro
// real). Economia reescalada na 2.0 para o passe de batalha de 800.000
// moedas ser alcançável jogando: partidas pagam dezenas de milhares.
// Quem já tinha a loja da 1.4 ganha um bônus único de migração.
export const SHOP_KEY = 'ilha-laranja-loja-v1';
export const START_COINS = 60000;
export const MIGRATION_BONUS = 60000;

export const SKINS = [
  {
    id: 'laranja', nome: 'Laranja Clássico', emoji: '🟧', preco: 0,
    camisa: 0xff7b1c, calca: 0x33566b, bone: 0xff7b1c, cabelo: 0x3a2a1a,
    estilo: 'bone', mochila: 0x8a5a2b, colete: 0x4a4a52, tenis: 0xffffff,
    arma: 0x2b2b30, brilho: 0,
  },
  {
    id: 'noel', nome: 'Papai Noel', emoji: '🎅', preco: 55000,
    camisa: 0xc62828, calca: 0xb71c1c, bone: 0xc62828, cabelo: 0xffffff,
    estilo: 'noel', mochila: 0x2e7d32, colete: 0xc62828, tenis: 0x171717,
    arma: 0xffd23f, brilho: 0xffb300,
  },
  {
    id: 'praia', nome: 'Praia Tropical', emoji: '🏖️', preco: 16000,
    camisa: 0x00bfa5, calca: 0xf4e3c1, bone: 0xe53935, cabelo: 0x2b2118,
    estilo: 'bandana', mochila: 0xff8a65, colete: 0x00897b, tenis: 0xffffff,
    arma: 0x795548, brilho: 0,
  },
  {
    id: 'camuflado', nome: 'Camuflado', emoji: '🌿', preco: 24000,
    camisa: 0x4a6741, calca: 0x3d4a2f, bone: 0x556b2f, cabelo: 0x1c1c14,
    estilo: 'bandana', mochila: 0x6b7c4f, colete: 0x2f3a26, tenis: 0x2b2b26,
    arma: 0x4a5d3a, brilho: 0,
  },
  {
    id: 'neon', nome: 'Neon Cyber', emoji: '💠', preco: 32000,
    camisa: 0x00e5ff, calca: 0x141428, bone: 0xff2bd6, cabelo: 0x101018,
    estilo: 'bone', mochila: 0x7b2ff7, colete: 0x10101e, tenis: 0x00e5ff,
    arma: 0x00e5ff, brilho: 0x00e5ff,
  },
  {
    id: 'robo', nome: 'Robô de Aço', emoji: '🤖', preco: 60000,
    camisa: 0x90a4ae, calca: 0x37474f, bone: 0x546e7a, cabelo: 0x263238,
    estilo: 'cabelo', mochila: 0x263238, colete: 0x455a64, tenis: 0x00e5ff,
    arma: 0x607d8b, brilho: 0x00bcd4,
  },
  {
    id: 'galaxia', nome: 'Galáxia', emoji: '🌌', preco: 72000,
    camisa: 0x3b1d8f, calca: 0x12082e, bone: 0x7b2ff7, cabelo: 0x00e5ff,
    estilo: 'moicano', mochila: 0x1d0b4f, colete: 0x24104f, tenis: 0xff2bd6,
    arma: 0x7b2ff7, brilho: 0x7b2ff7,
  },
  {
    id: 'ouro', nome: 'Ouro Lendário', emoji: '👑', preco: 100000,
    camisa: 0xffc107, calca: 0x8a6d00, bone: 0xffd54f, cabelo: 0x5d4037,
    estilo: 'bone', mochila: 0xb8860b, colete: 0x6d5200, tenis: 0xffe082,
    arma: 0xffc107, brilho: 0xffaa00,
  },
  {
    id: 'pirata', nome: 'Pirata da Ilha', emoji: '🏴‍☠️', preco: 45000,
    camisa: 0x263238, calca: 0x4e342e, bone: 0x111111, cabelo: 0x1c1c14,
    estilo: 'bandana', mochila: 0x6d4c41, colete: 0x37474f, tenis: 0x212121,
    arma: 0xffd54f, brilho: 0,
  },
  {
    id: 'samurai', nome: 'Samurai Laranja', emoji: '⚔️', preco: 85000,
    camisa: 0xb71c1c, calca: 0x212121, bone: 0x212121, cabelo: 0x111111,
    estilo: 'moicano', mochila: 0x4a148c, colete: 0x311b92, tenis: 0xeeeeee,
    arma: 0xe0e0e0, brilho: 0xff5252,
  },
  {
    id: 'astronauta', nome: 'Astronauta', emoji: '🚀', preco: 120000,
    camisa: 0xf5f5f5, calca: 0xe0e0e0, bone: 0xff7b1c, cabelo: 0x333333,
    estilo: 'capacete', mochila: 0x90a4ae, colete: 0xcfd8dc, tenis: 0xff7b1c,
    arma: 0x21e6ff, brilho: 0x21e6ff,
  },
  // Skins exclusivas do passe de batalha (não vendem na loja)
  {
    id: 'passe_bronze', nome: 'Passe Bronze', emoji: '🥉', preco: 0, passe: true,
    camisa: 0xcd7f32, calca: 0x5d4037, bone: 0xa9713f, cabelo: 0x2b2118,
    estilo: 'bone', mochila: 0x795548, colete: 0x6d4c41, tenis: 0xffe0b2,
    arma: 0xcd7f32, brilho: 0,
  },
  {
    id: 'passe_prata', nome: 'Passe Prata', emoji: '🥈', preco: 0, passe: true,
    camisa: 0xc0c0c0, calca: 0x455a64, bone: 0xe0e0e0, cabelo: 0x263238,
    estilo: 'capacete', mochila: 0x78909c, colete: 0x546e7a, tenis: 0xffffff,
    arma: 0xe0e0e0, brilho: 0xb0bec5,
  },
  {
    id: 'passe_diamante', nome: 'Passe Diamante', emoji: '💎', preco: 0, passe: true,
    camisa: 0x4dd0e1, calca: 0x006064, bone: 0x00e5ff, cabelo: 0xe0f7fa,
    estilo: 'moicano', mochila: 0x00838f, colete: 0x004d40, tenis: 0xe0f7fa,
    arma: 0x00e5ff, brilho: 0x00e5ff,
  },
  {
    id: 'passe_lenda', nome: 'Lenda Laranja', emoji: '🔥', preco: 0, passe: true,
    camisa: 0xff5722, calca: 0x1a1a2e, bone: 0xffd23f, cabelo: 0xff7b1c,
    estilo: 'capacete', mochila: 0xff2bd6, colete: 0x2b2b30, tenis: 0xffd23f,
    arma: 0xffd23f, brilho: 0xff7b1c,
  },
];

export function getSkin(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

function defaultState() {
  return { moedas: START_COINS, owned: ['laranja'], equipada: 'laranja', economia2: true };
}

export function loadShop(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(SHOP_KEY);
    if (!raw) return defaultState();
    const data = JSON.parse(raw);
    const owned = Array.isArray(data.owned)
      ? [...new Set(data.owned.filter((id) => SKINS.some((s) => s.id === id)))]
      : [];
    if (!owned.includes('laranja')) owned.unshift('laranja');
    // Migração 1.4 -> 2.0: bônus único para acompanhar a economia nova.
    const bonus = data.economia2 ? 0 : MIGRATION_BONUS;
    return {
      moedas: Math.max(0, Math.floor(Number(data.moedas) || 0)) + bonus,
      owned,
      equipada: owned.includes(data.equipada) ? data.equipada : 'laranja',
      economia2: true,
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
  if (skin.passe && !state.owned.includes(id)) {
    return { ok: false, msg: `${skin.emoji} ${skin.nome} é exclusiva do passe de batalha!` };
  }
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

// Recompensa de fim de partida (economia 2.0, 100 players): eliminações
// + posição + sobrevivência. Vitória paga 120.000; uma partida boa
// (top 15 com eliminações) rende ~50.000 — o passe de 800.000 sai em
// umas 15–25 partidas boas, sem dinheiro real.
export function matchReward({ kills = 0, position = 100, won = false, seconds = 0 } = {}) {
  let total = kills * 4000 + Math.floor(seconds / 60) * 1500;
  if (won) total += 120000;
  else if (position <= 5) total += 70000;
  else if (position <= 15) total += 40000;
  else if (position <= 40) total += 18000;
  else total += 6000;
  return total;
}

export function awardMatch(state, result) {
  const amount = matchReward(result);
  state.moedas += amount;
  return amount;
}
