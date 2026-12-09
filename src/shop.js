// Loja do lobby: skins/personagens comprados com moedas do jogo (sem
// dinheiro real). 3.4 ECONOMIA NOVA: desbloquear estava rápido demais
// (uma vitória pagava uma skin). Agora a partida paga pouco, as MISSÕES
// são a fonte principal e os preços sobem em escada por raridade.
// Migração justa: quem já tinha saldo MANTÉM cada moeda (nada é zerado
// nem reescalado) e quem já comprou continua dono — só o futuro ficou
// mais lento. Jogador novo começa com 3.000 (antes 60.000).
export const SHOP_KEY = 'ilha-laranja-loja-v1';
export const START_COINS = 3000;
export const MIGRATION_BONUS = 6000; // só p/ save pré-2.0 sem economia2

export const SKINS = [
  {
    // 5.8.1: personagem NOVO de verdade (modelo GLB animado), como skin
    // própria — não substitui nenhuma antiga. Grátis e equipada uma vez
    // na migração; quem trocar volta pras caixas da skin escolhida.
    id: 'techwear', nome: 'Techwear Novo', emoji: '🧥', preco: 0, tier: 'Novo', detalhado: true,
    camisa: 0x1c2733, calca: 0x14181f, bone: 0x1c2733, cabelo: 0x3a2a1a,
    estilo: 'bone', mochila: 0x22303f, colete: 0x10151c, tenis: 0x2b2b30,
    arma: 0x2b2b30, brilho: 0x21e6ff,
  },
  {
    id: 'laranja', nome: 'Laranja Clássico', emoji: '🟧', preco: 0, tier: 'Comum',
    camisa: 0xff7b1c, calca: 0x33566b, bone: 0xff7b1c, cabelo: 0x3a2a1a,
    estilo: 'bone', mochila: 0x8a5a2b, colete: 0x4a4a52, tenis: 0xffffff,
    arma: 0x2b2b30, brilho: 0,
  },
  {
    id: 'noel', nome: 'Papai Noel', emoji: '🎅', preco: 45000, tier: 'Rara',
    camisa: 0xc62828, calca: 0xb71c1c, bone: 0xc62828, cabelo: 0xffffff,
    estilo: 'noel', mochila: 0x2e7d32, colete: 0xc62828, tenis: 0x171717,
    arma: 0xffd23f, brilho: 0xffb300,
  },
  {
    id: 'praia', nome: 'Praia Tropical', emoji: '🏖️', preco: 12000, tier: 'Comum',
    camisa: 0x00bfa5, calca: 0xf4e3c1, bone: 0xe53935, cabelo: 0x2b2118,
    estilo: 'bandana', mochila: 0xff8a65, colete: 0x00897b, tenis: 0xffffff,
    arma: 0x795548, brilho: 0,
  },
  {
    id: 'camuflado', nome: 'Camuflado', emoji: '🌿', preco: 20000, tier: 'Comum',
    camisa: 0x4a6741, calca: 0x3d4a2f, bone: 0x556b2f, cabelo: 0x1c1c14,
    estilo: 'bandana', mochila: 0x6b7c4f, colete: 0x2f3a26, tenis: 0x2b2b26,
    arma: 0x4a5d3a, brilho: 0,
  },
  {
    id: 'neon', nome: 'Neon Cyber', emoji: '💠', preco: 55000, tier: 'Rara',
    camisa: 0x00e5ff, calca: 0x141428, bone: 0xff2bd6, cabelo: 0x101018,
    estilo: 'bone', mochila: 0x7b2ff7, colete: 0x10101e, tenis: 0x00e5ff,
    arma: 0x00e5ff, brilho: 0x00e5ff,
  },
  {
    id: 'robo', nome: 'Robô de Aço', emoji: '🤖', preco: 90000, tier: 'Épica',
    camisa: 0x90a4ae, calca: 0x37474f, bone: 0x546e7a, cabelo: 0x263238,
    estilo: 'cabelo', mochila: 0x263238, colete: 0x455a64, tenis: 0x00e5ff,
    arma: 0x607d8b, brilho: 0x00bcd4,
  },
  {
    id: 'galaxia', nome: 'Galáxia', emoji: '🌌', preco: 130000, tier: 'Épica',
    camisa: 0x3b1d8f, calca: 0x12082e, bone: 0x7b2ff7, cabelo: 0x00e5ff,
    estilo: 'moicano', mochila: 0x1d0b4f, colete: 0x24104f, tenis: 0xff2bd6,
    arma: 0x7b2ff7, brilho: 0x7b2ff7,
  },
  {
    id: 'ouro', nome: 'Ouro Lendário', emoji: '👑', preco: 220000, tier: 'Lendária',
    camisa: 0xffc107, calca: 0x8a6d00, bone: 0xffd54f, cabelo: 0x5d4037,
    estilo: 'bone', mochila: 0xb8860b, colete: 0x6d5200, tenis: 0xffe082,
    arma: 0xffc107, brilho: 0xffaa00,
  },
  {
    id: 'pirata', nome: 'Pirata da Ilha', emoji: '🏴‍☠️', preco: 38000, tier: 'Rara',
    camisa: 0x263238, calca: 0x4e342e, bone: 0x111111, cabelo: 0x1c1c14,
    estilo: 'bandana', mochila: 0x6d4c41, colete: 0x37474f, tenis: 0x212121,
    arma: 0xffd54f, brilho: 0,
  },
  {
    id: 'samurai', nome: 'Samurai Laranja', emoji: '⚔️', preco: 150000, tier: 'Épica',
    camisa: 0xb71c1c, calca: 0x212121, bone: 0x212121, cabelo: 0x111111,
    estilo: 'moicano', mochila: 0x4a148c, colete: 0x311b92, tenis: 0xeeeeee,
    arma: 0xe0e0e0, brilho: 0xff5252,
  },
  {
    id: 'astronauta', nome: 'Astronauta', emoji: '🚀', preco: 260000, tier: 'Lendária',
    camisa: 0xf5f5f5, calca: 0xe0e0e0, bone: 0xff7b1c, cabelo: 0x333333,
    estilo: 'capacete', mochila: 0x90a4ae, colete: 0xcfd8dc, tenis: 0xff7b1c,
    arma: 0x21e6ff, brilho: 0x21e6ff,
  },
  // 3.4: PERSONAGENS novos de verdade — silhueta e acessórios próprios
  // (character.js: estilo cavaleiro/mech/ninja/exploradora/fenix), nada de
  // só trocar a cor. Preços em escada: são conquista, não troco.
  {
    id: 'exploradora', nome: 'Exploradora da Ilha', emoji: '🧭', preco: 75000, tier: 'Rara',
    camisa: 0xc2a15c, calca: 0x6b5a3e, bone: 0x8a6a42, cabelo: 0x4a2c14,
    estilo: 'exploradora', mochila: 0x7a4a2b, colete: 0x5d4a2f, tenis: 0x4a3520,
    arma: 0x6b4a2b, brilho: 0,
  },
  {
    id: 'ninja', nome: 'Ninja da Névoa', emoji: '🥷', preco: 120000, tier: 'Épica',
    camisa: 0x23232e, calca: 0x17171f, bone: 0x2e2e3d, cabelo: 0x0d0d12,
    estilo: 'ninja', mochila: 0x23232e, colete: 0x2e2e3d, tenis: 0x111116,
    arma: 0xc0c8d4, brilho: 0x8a93a8,
  },
  {
    id: 'cavaleiro', nome: 'Cavaleiro Laranja', emoji: '🛡️', preco: 200000, tier: 'Épica',
    camisa: 0xb8c4ce, calca: 0x5d6d7e, bone: 0xd7dee6, cabelo: 0x3a2a1a,
    estilo: 'cavaleiro', mochila: 0x8a5a2b, colete: 0x9aa7b4, tenis: 0x4a4a52,
    arma: 0xe8eef4, brilho: 0xff7b1c,
  },
  {
    id: 'mech', nome: 'Mech Sentinela', emoji: '🦾', preco: 340000, tier: 'Lendária',
    camisa: 0x37474f, calca: 0x263238, bone: 0x455a64, cabelo: 0x11181c,
    estilo: 'mech', mochila: 0x263238, colete: 0x546e7a, tenis: 0x171f24,
    arma: 0x21e6ff, brilho: 0x21e6ff,
  },
  {
    id: 'fenix', nome: 'Fênix Solar', emoji: '🔥', preco: 420000, tier: 'Lendária',
    camisa: 0xd84315, calca: 0x4a1408, bone: 0xff8f00, cabelo: 0xffd23f,
    estilo: 'fenix', mochila: 0x6d1b00, colete: 0xbf360c, tenis: 0xffd23f,
    arma: 0xffd23f, brilho: 0xff6d00,
  },
  // 3.5 skins novas distintas (silhueta própria em character.js),
  // escada de preço da economia 3.4; natalinas caras = conquista.
  {
    id: 'elfo', nome: 'Elfo Ajudante', emoji: '🧝', preco: 95000, tier: 'Rara',
    camisa: 0x1e7d46, calca: 0xc62828, bone: 0x1e7d46, cabelo: 0x6d4c41,
    estilo: 'elfo', mochila: 0xc62828, colete: 0x14532d, tenis: 0x8a5a2b,
    arma: 0xffd23f, brilho: 0x37d67a,
  },
  {
    id: 'boneco', nome: 'Boneco de Neve', emoji: '⛄', preco: 160000, tier: 'Épica',
    camisa: 0xf4f9ff, calca: 0xdcecf7, bone: 0x1c1c20, cabelo: 0xffffff,
    estilo: 'boneco', mochila: 0xc62828, colete: 0xe8f2fa, tenis: 0x263238,
    arma: 0xff7b1c, brilho: 0xbfefff,
  },
  {
    id: 'rena', nome: 'Rena Veloz', emoji: '🦌', preco: 240000, tier: 'Épica',
    camisa: 0x8a5a2b, calca: 0x6d4c41, bone: 0x8a5a2b, cabelo: 0x4a3520,
    estilo: 'rena', mochila: 0xc62828, colete: 0x5d4037, tenis: 0x3e2723,
    arma: 0xffd23f, brilho: 0xff3040,
  },
  {
    id: 'noel_mal', nome: 'Papai Noel do Mal', emoji: '👹', preco: 380000, tier: 'Lendária',
    camisa: 0x2a0a12, calca: 0x17060b, bone: 0x4a0e18, cabelo: 0x3a3a42,
    estilo: 'noelmal', mochila: 0x17060b, colete: 0x2a0a12, tenis: 0x0d0d10,
    arma: 0xff2038, brilho: 0xff2038,
  },
  // 3.5 skin do EVENTO de Natal: 100 presentes, resgate só a partir
  // de 20/12 (src/natal.js). Não vende na loja.
  {
    id: 'noel_lendario', nome: 'Papai Noel Lendário', emoji: '🎅', preco: 0, tier: 'Lendária', evento: true,
    camisa: 0xb71c1c, calca: 0x8e1414, bone: 0xb71c1c, cabelo: 0xffffff,
    estilo: 'noelouro', mochila: 0x1e7d46, colete: 0xb71c1c, tenis: 0x171717,
    arma: 0xffd23f, brilho: 0xffd23f,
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
    id: 'passe_elfo', nome: 'Elfo do Passe', emoji: '🧝', preco: 0, passe: true,
    camisa: 0x14532d, calca: 0x8e1414, bone: 0x1e7d46, cabelo: 0x3a2a1a,
    estilo: 'elfo', mochila: 0xffd23f, colete: 0x0f3d22, tenis: 0x171717,
    arma: 0xffd23f, brilho: 0x37d67a,
  },
  {
    id: 'passe_boneco', nome: 'Boneco do Passe', emoji: '⛄', preco: 0, passe: true,
    camisa: 0xe8f2fa, calca: 0xbfefff, bone: 0x7b2ff7, cabelo: 0xffffff,
    estilo: 'boneco', mochila: 0x7b2ff7, colete: 0xd6e9f7, tenis: 0x263238,
    arma: 0x21e6ff, brilho: 0x21e6ff,
  },
  {
    id: 'passe_rena', nome: 'Rena do Passe', emoji: '🦌', preco: 0, passe: true,
    camisa: 0x6d4c41, calca: 0x4a3520, bone: 0x8a5a2b, cabelo: 0x2b2118,
    estilo: 'rena', mochila: 0xffd23f, colete: 0x4a3520, tenis: 0x171717,
    arma: 0xffd23f, brilho: 0xffd23f,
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
  return { moedas: START_COINS, owned: ['laranja', 'techwear'], equipada: 'techwear', economia2: true, economia34: true, techwear581: true };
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
    if (!owned.includes('techwear')) owned.push('techwear'); // 5.8.1: personagem novo grátis p/ todos
    // Migração 1.4 -> 2.0: bônus único para acompanhar a economia nova.
    const bonus = data.economia2 ? 0 : MIGRATION_BONUS;
    return {
      moedas: Math.max(0, Math.floor(Number(data.moedas) || 0)) + bonus,
      owned,
      // 5.8.1: equipa o Techwear Novo UMA vez (migração) p/ ver de
      // imediato; depois a escolha do jogador é respeitada. Moedas e
      // skins existentes ficam intactas.
      equipada: data.techwear581
        ? (owned.includes(data.equipada) ? data.equipada : 'techwear')
        : 'techwear',
      techwear581: true,
      economia2: true,
      // 3.4: saldo antigo é mantido integralmente (sem reescala/confisco).
      economia34: true,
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
  if (skin.evento && !state.owned.includes(id)) {
    return { ok: false, msg: '🎁 Skin do evento: colete 100 presentes e resgate no painel 🎄 Natal a partir de 20/12!' };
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

// Recompensa de fim de partida — ECONOMIA 3.4 (era: vitória 120.000,
// partida boa ~50.000 = skin por partida). Agora: partida média
// (Top ~35, 2 abates, 5 min) ≈ 2.600; boa (Top 10, 5 abates) ≈ 5.400;
// vitória (8 abates, 11 min) ≈ 12.300 — nem a vitória compra a skin
// comum mais barata sozinha. Missões diárias/semanais pagam o resto.
export function matchReward({ kills = 0, position = 100, won = false, seconds = 0 } = {}) {
  let total = kills * 250 + Math.floor(seconds / 60) * 120;
  if (won) total += 9000;
  else if (position <= 5) total += 5500;
  else if (position <= 15) total += 3200;
  else if (position <= 40) total += 1500;
  else total += 600;
  return total;
}

export function awardMatch(state, result) {
  const amount = matchReward(result);
  state.moedas += amount;
  return amount;
}
