'use strict';

// Ilha Laranja 5.2 — servidor multiplayer (Node + WebSocket).
// 5.1: save principal fica NO APARELHO do jogador; aqui fica uma
// cópia/backup mesclada (merge pega o maior/melhor dos dois, nunca
// apaga/reduz) + validação anti-abuso de compras/recompensas. Se este
// servidor resetar (Render free), o aparelho restaura tudo ao entrar.
// Party de amigos, ilha de
// espera 3D (posições relayadas e limitadas), heartbeat curto e
// anti-hack razoável (velocidade/teleporte, cadência, dano por arma,
// recompensa calculada no servidor).
// Pensado para rodar no celular via Termux: só depende do pacote "ws".
// Contas/amigos/estatísticas ficam em data.json (ao lado deste arquivo),
// com PIN guardado só como hash scrypt+salt e token só como hash SHA-256.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');

const TOTAL_PLAYERS = 100;
const MAX_MESSAGE_BYTES = 64 * 1024;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem I, L, O, 0, 1 (confundem)

// Nomes dos bots (pt-BR), estáveis por índice: bot 0 é sempre o mesmo nome.
const BOT_NAMES = [
  'ZéTrovão', 'MariaFumaça', 'CapitãoCoco', 'DonaOnça', 'PedroPedra',
  'LuluLimão', 'RafaRelâmpago', 'BiaBrisa', 'TioTubarão', 'NinaNeon',
  'GutoGoiaba', 'FêFoguete', 'CaduCacto', 'JuJabuticaba', 'LeoLagarto',
  'MimiMaré', 'OttoOnda', 'PriPimenta', 'ViniVento', 'SaraSol',
  'TomTomate', 'IvoIlha', 'GabiGaivota', 'HugoHorizonte', 'LiaLaranja',
  'MaxMaracujá', 'NandaNuvem', 'EnzoEspuma', 'ClaraCoral', 'DaviDuna',
  'BentoBarco', 'AliceAreia', 'CaioCanoa', 'DudaDourada', 'EliEstrela',
  'FábioFarol', 'GigiGirassol', 'HeitorHélice', 'IrisIlhabela', 'JoãoJangada',
  'KikiKiwi', 'LucasLagoa', 'MaluMangue', 'NoahNavio', 'OlíviaOceano',
  'PabloPraia', 'QueilaQuiosque', 'RuiRio', 'SofiaSurf', 'TheoTartaruga',
  'UlaUva', 'VictorVeleiro', 'XandeXaréu', 'YasminYasmin', 'ZecaZangão',
  'AmoraAzul', 'BrenoBrisa', 'CeciCaju', 'DarioDendê', 'ElisaEspuma',
  'FelipeFumaça', 'GildaGolfinho', 'HenriqueHorizonte', 'IaraIemanjá', 'JorgeJangada',
  'KaiqueKite', 'LarissaLuar', 'MuriloMaré', 'NicolauNáufrago', 'OtávioOnda',
  'PaulaPalmeira', 'RenanRemo', 'SueliSereia', 'TiagoTsunami', 'ValentinaVela',
  'WesleyWindsurf', 'XimenaXícara', 'YuriYoga', 'ZildaZumbi', 'ArthurArraia',
  'BeatrizBarco', 'CésarCaranguejo', 'DeniseDuna', 'EduardoEspadarte', 'FernandaFarol',
  'GustavoGaivota', 'HelenaHibisco', 'IgorIlha', 'JanainaJangada', 'KleberKite',
  'LorenaLagoa', 'MarcosMaracujá', 'NatáliaNuvem', 'OscarOceano', 'PatríciaPraia',
  'RodrigoRemo', 'SimoneSol', 'TalesTartaruga', 'VanessaVento', 'WillianWave',
  'YagoYasmin', 'ZuleicaZangão', 'AndréAreia', 'BrunaBrisa', 'CarlosCoco',
  'DanielaDourada', 'EliasEstrela', 'FláviaFoguete', 'GabrielGaivota', 'HildaHorizonte',
];


// ---------- 5.0 catálogo/economia (espelho de src/shop.js|pass.js|progress.js) ----------
// O servidor é a fonte da verdade do save da conta: preço/recompensa que o
// cliente mandar NÃO vale; vale esta tabela.
const SKIN_PRICES = {
  laranja: 0, noel: 45000, praia: 12000, camuflado: 20000, neon: 55000,
  robo: 90000, galaxia: 130000, ouro: 220000, pirata: 38000, samurai: 150000,
  astronauta: 260000, exploradora: 75000, ninja: 120000, cavaleiro: 200000,
  mech: 340000, fenix: 420000, elfo: 95000, boneco: 160000, rena: 240000,
  noel_mal: 380000,
};
const SKIN_EVENT = new Set(['noel_lendario']);
const SKIN_PASS = new Set(['passe_bronze', 'passe_prata', 'passe_diamante', 'passe_elfo', 'passe_boneco', 'passe_rena', 'passe_lenda']);
const PASS_PRICE = 300000;
const PASS_LEVELS = 100;
const xpForLevel = (level) => 600 + Math.max(0, level - 1) * 25;
function passLevelOf(xp) {
  let level = 1, rest = Math.max(0, xp || 0);
  while (level < PASS_LEVELS && rest >= xpForLevel(level)) { rest -= xpForLevel(level); level++; }
  return level;
}
const PASS_SKIN_LEVEL = { 10: 'passe_bronze', 25: 'passe_elfo', 35: 'passe_prata', 50: 'passe_boneco', 70: 'passe_diamante', 85: 'passe_rena', 100: 'passe_lenda' };
const PASS_EMOTES = ['danca', 'giro', 'pulo', 'aceno', 'sino', 'neve'];
const PASS_TITLES = ['Novato da Ilha', 'Sobrevivente', 'Caçador de Loot', 'Rei do Píer', 'Mestre do Buggy', 'Sniper Laranja', 'Lenda da Zona', 'Campeão da Ilha', '🎄 Espírito Natalino', '👹 Caçador do Noel do Mal'];
const PASS_CHUTE = [0xff2bd6, 0x21e6ff, 0xffd23f, 0x2ecc71, 0x7b2ff7, 0x111111];
const PASS_BARRIER = [0x21e6ff, 0xff2bd6, 0xffd23f, 0x2ecc71, 0xf4f6f8, 0x7b2ff7];
function passRewardOf(level) {
  if (PASS_SKIN_LEVEL[level]) return { tipo: 'skin', id: PASS_SKIN_LEVEL[level] };
  if (level % 10 === 0) return { tipo: 'moedas', moedas: 3000 + level * 120 };
  if (level % 10 === 8) return { tipo: 'emote', id: PASS_EMOTES[Math.floor(level / 10) % PASS_EMOTES.length] };
  if (level % 10 === 5) return { tipo: 'paraquedas', cor: PASS_CHUTE[Math.floor(level / 10) % PASS_CHUTE.length] };
  if (level % 10 === 7) return { tipo: 'placa', cor: PASS_BARRIER[Math.floor(level / 10) % PASS_BARRIER.length] };
  if (level % 10 === 3) return { tipo: 'titulo', id: PASS_TITLES[Math.min(PASS_TITLES.length - 1, Math.floor(level / 13))] };
  return { tipo: 'moedas', moedas: 500 + level * 70 };
}
const DAILY_MISSIONS = [
  { id: 'd_abates', tipo: 'kills', meta: 5, moedas: 900, xp: 120 },
  { id: 'd_top10', tipo: 'top10', meta: 1, moedas: 800, xp: 100 },
  { id: 'd_dano', tipo: 'dano', meta: 600, moedas: 700, xp: 90 },
  { id: 'd_loot', tipo: 'lootRaro', meta: 3, moedas: 700, xp: 90 },
  { id: 'd_cidade', tipo: 'lootCidade', meta: 5, moedas: 800, xp: 100 },
  { id: 'd_dirigir', tipo: 'dirigirSeg', meta: 60, moedas: 600, xp: 80 },
  { id: 'd_sobreviver', tipo: 'sobreviverSeg', meta: 480, moedas: 700, xp: 90 },
  { id: 'd_partidas', tipo: 'partidas', meta: 3, moedas: 600, xp: 80 },
];
const WEEKLY_MISSIONS = [
  { id: 's_abates', tipo: 'kills', meta: 40, moedas: 5000, xp: 600 },
  { id: 's_top10', tipo: 'top10', meta: 5, moedas: 4500, xp: 550 },
  { id: 's_vitoria', tipo: 'vitoria', meta: 1, moedas: 6000, xp: 700 },
  { id: 's_boss', tipo: 'boss', meta: 2, moedas: 5000, xp: 600 },
  { id: 's_dano', tipo: 'dano', meta: 6000, moedas: 4500, xp: 550 },
  { id: 's_cidade', tipo: 'lootCidade', meta: 30, moedas: 4500, xp: 550 },
];
function dailyMissionsFor(dateKey) {
  let h = 2166136261;
  const str = 'dia:' + dateKey;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  const pool = DAILY_MISSIONS.slice();
  const out = [];
  let seed = h >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  while (out.length < 4 && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}
// Recompensa de partida calculada NO SERVIDOR (mesma fórmula da economia 3.4).
function matchRewardOf({ kills = 0, position = 100, won = false, seconds = 0 } = {}) {
  let total = kills * 250 + Math.floor(seconds / 60) * 120;
  if (won) total += 9000;
  else if (position <= 5) total += 5500;
  else if (position <= 15) total += 3200;
  else if (position <= 40) total += 1500;
  else total += 600;
  return total;
}
function matchXpOf({ kills = 0, position = 100, won = false, seconds = 0 } = {}) {
  let xp = kills * 90 + Math.floor(seconds / 60) * 45;
  if (won) xp += 700;
  else if (position <= 5) xp += 420;
  else if (position <= 15) xp += 260;
  else if (position <= 40) xp += 140;
  else xp += 50;
  return xp;
}
// Dano/cadência por arma (src/config.js) p/ teto anti-hack.
const WEAPON_STATS = {
  pistola: [11, 0.21], leve: [7, 0.09], sub: [6, 0.065], rifle: [12, 0.16],
  escopeta: [7, 0.78], sniper: [52, 1.35], pesado: [19, 0.24], besta: [42, 0.75],
  granadas: [32, 1.1], giratoria: [4, 0.045], plasma: [23, 0.30], dupla: [9, 0.95],
  dmr: [34, 0.42], sino: [8, 0.075], gelo: [36, 0.50], carabina: [16, 0.21],
  maldicao: [24, 0.16], ourofuzil: [20, 0.11], ourosniper: [82, 1.05],
};
const BOT_WAIT_SKINS = ['laranja', 'praia', 'camuflado', 'neon', 'pirata', 'exploradora', 'elfo', 'ninja', 'robo', 'noel'];
// Posição inicial determinística na ilha de espera (espiral dourada, raio < 22).
function waitSpawnPos(index) {
  const a = index * 2.39996;
  const r = 3 + 19 * Math.sqrt((index % 100) / 100);
  return { x: Math.round(Math.cos(a) * r * 10) / 10, z: Math.round(Math.sin(a) * r * 10) / 10, yaw: Math.round(((a + Math.PI) % (Math.PI * 2)) * 100) / 100 };
}

// ---------- utilidades ----------

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

// Nome de jogador: 2-16 caracteres, só letras/números/espaço/_/-/.
function sanitizeName(value) {
  if (typeof value !== 'string') return null;
  const clean = value
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _.\-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(clean).slice(0, 16).join('').trim();
  return Array.from(chars).length >= 2 ? chars : null;
}

// Texto curto livre (nome de quem matou, arma de bot etc.), sem HTML/controle.
function sanitizeText(value, maxLen = 32) {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
}

function sanitizeSkin(value) {
  if (typeof value !== 'string') return null;
  const skin = value.trim();
  return /^[A-Za-z0-9_-]{1,32}$/.test(skin) ? skin : null;
}

function sanitizeWeapon(value) {
  if (typeof value === 'string') return sanitizeText(value, 32) || null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function sanitizeVeh(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return sanitizeText(value, 32) || null;
  return null;
}

// Dano sempre entre 1 e 120; inválido vira null (mensagem descartada).
function clampDamage(value) {
  const n = finiteNumber(value);
  if (n === null) return null;
  return clamp(Math.round(n), 1, 120);
}

// Ponto do mapa: raio horizontal <= 820, altura 0..170.
function cleanPoint(xValue, yValue, zValue) {
  let x = finiteNumber(xValue);
  let y = finiteNumber(yValue);
  let z = finiteNumber(zValue);
  if (x === null || y === null || z === null) return null;
  const radius = Math.hypot(x, z);
  if (radius > 820) {
    x = (x / radius) * 820;
    z = (z / radius) * 820;
  }
  y = clamp(y, 0, 170);
  return { x: round3(x), y: round3(y), z: round3(z) };
}

function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  const point = cleanPoint(s.x, s.y, s.z);
  if (!point) return null;
  const hp = finiteNumber(s.hp);
  const shield = finiteNumber(s.shield);
  const yaw = finiteNumber(s.yaw);
  return {
    x: point.x,
    y: point.y,
    z: point.z,
    yaw: yaw === null ? 0 : round3(yaw),
    hp: hp === null ? 100 : clamp(Math.round(hp), 0, 100),
    shield: shield === null ? 0 : clamp(Math.round(shield), 0, 100),
    weapon: sanitizeWeapon(s.weapon),
    crouch: !!s.crouch,
    drop: ['plane', 'falling', 'chute', 'landed'].includes(s.drop) ? s.drop : 'landed',
    alive: s.alive !== false,
    veh: sanitizeVeh(s.veh),
  };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
}

function verifyPin(pin, account) {
  if (!account.pinHash || !account.pinSalt) return true; // conta sem PIN
  const candidate = Buffer.from(hashPin(pin ?? '', account.pinSalt), 'hex');
  const expected = Buffer.from(account.pinHash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function levelFromStats(stats) {
  const xp = (stats.matches || 0) * 100 + (stats.wins || 0) * 500 + (stats.kills || 0) * 20;
  return 1 + Math.floor(Math.sqrt(xp / 100));
}

function emptyStats() {
  return { matches: 0, wins: 0, kills: 0, best: 0 };
}

function randomCode(length) {
  let out = '';
  for (let i = 0; i < length; i++) out += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
  return out;
}

function normalizePlayerCode(value) {
  if (typeof value !== 'string') return null;
  let code = value.trim().toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(code)) code = 'IL-' + code;
  return /^IL-[A-Z0-9]{6}$/.test(code) ? code : null;
}

function localIps() {
  const ips = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) ips.push(entry.address);
    }
  }
  return ips;
}

// ---------- servidor ----------

function createGameServer(options = {}) {
  const dataFile = options.dataFile || process.env.DATA_FILE || path.join(__dirname, 'data.json');
  const graceMs = options.graceMs ?? 60_000; // vaga mantida após desconectar
  const botIntervalMs = options.botIntervalMs ?? 1_200;

  const accountsById = new Map();
  const accountsByName = new Map(); // nome minúsculo -> conta
  const accountsByCode = new Map();
  const guestsById = new Map();
  const guestsByCode = new Map();
  const online = new Map(); // playerId -> conexão atual
  const rooms = new Map(); // código -> sala
  const playerRoom = new Map(); // playerId -> código da sala
  const ephemeralFriends = new Map(); // playerId -> Set (amizades com convidado)
  const authAttempts = new Map(); // ip -> timestamps
  const parties = new Map(); // partyId -> {id, leaderId, members:Set}
  const playerParty = new Map(); // playerId -> partyId
  let owner = null; // 5.2 dono/admin: {salt,hash,playerId,code,createdAt} (código só em hash scrypt)
  const bannedGuestCodes = new Set();

  // ----- persistência (data.json, escrita atômica) -----

  function indexAccount(account) {
    accountsById.set(account.id, account);
    accountsByName.set(account.name.toLowerCase(), account);
    accountsByCode.set(account.code, account);
  }

  function loadData() {
    let raw;
    try {
      raw = fs.readFileSync(dataFile, 'utf8');
    } catch {
      return; // primeira vez: sem arquivo ainda
    }
    try {
      const data = JSON.parse(raw);
      if (data.owner && typeof data.owner.salt === 'string' && typeof data.owner.hash === 'string') owner = data.owner;
      for (const account of data.accounts || []) {
        account.stats = { ...emptyStats(), ...(account.stats || {}) };
        account.friends = Array.isArray(account.friends) ? account.friends : [];
        account.tokenHashes = Array.isArray(account.tokenHashes) ? account.tokenHashes : [];
        account.guest = false;
        account.save = account.save ? sanitizeSave(account.save) : null;
        indexAccount(account);
      }
    } catch (err) {
      const backup = dataFile + '.corrompido-' + Date.now();
      try { fs.renameSync(dataFile, backup); } catch { /* segue sem backup */ }
      console.error(`⚠️ data.json ilegível (${err.message}); movido para ${backup} e começando do zero.`);
    }
  }

  function saveData() {
    const payload = JSON.stringify({ version: 2, owner, accounts: [...accountsById.values()] }, null, 2);
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const tmp = `${dataFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, payload);
    fs.renameSync(tmp, dataFile); // atômico no mesmo sistema de arquivos
  }



  // ----- 5.0 save da conta no servidor -----
  function defaultSave() {
    return {
      moedas: 3000, owned: ['laranja'], equipada: 'laranja',
      pass: { owned: false, xp: 0, claimed: [], titulo: '', emote: 'aceno', paraquedas: 0xff7b1c, placa: 0xff7b1c },
      progress: {
        daily: { date: '', prog: {}, claimed: [] },
        weekly: { week: '', prog: {}, claimed: [] },
        stats: { partidas: 0, vitorias: 0, top10: 0, abates: 0, mortes: 0, dano: 0, tiros: 0, acertos: 0, tempoSeg: 0, melhorPosicao: 100, historico: [] },
      },
      natal: { presentes: 0, skinResgatada: false, totalColetados: 0 },
    };
  }
  const capInt = (v, lo, hi, dflt = 0) => {
    const n = finiteNumber(v);
    return n === null ? dflt : clamp(Math.floor(n), lo, hi);
  };
  // Sanitiza save vindo do cliente (migração única) ou do disco, com tetos
  // anti-abuso: cliente modificado não injeta moeda/skin/xp infinito.
  function sanitizeSave(input) {
    const base = defaultSave();
    if (!input || typeof input !== 'object') return base;
    const owned = Array.isArray(input.owned)
      ? [...new Set(input.owned.filter((id) => typeof id === 'string' && (id in SKIN_PRICES || SKIN_EVENT.has(id) || SKIN_PASS.has(id))))]
      : [];
    if (!owned.includes('laranja')) owned.unshift('laranja');
    const passIn = input.pass && typeof input.pass === 'object' ? input.pass : {};
    const progIn = input.progress && typeof input.progress === 'object' ? input.progress : {};
    const statsIn = progIn.stats && typeof progIn.stats === 'object' ? progIn.stats : {};
    const bucket = (b) => ({
      date: typeof b?.date === 'string' ? b.date.slice(0, 10) : '',
      week: typeof b?.week === 'string' ? b.week.slice(0, 10) : '',
      prog: (b && typeof b.prog === 'object' && b.prog)
        ? Object.fromEntries(Object.entries(b.prog).filter(([k]) => /^[a-z_]{3,20}$/.test(k)).slice(0, 20).map(([k, v]) => [k, capInt(v, 0, 100000)]))
        : {},
      claimed: Array.isArray(b?.claimed) ? [...new Set(b.claimed.filter((id) => typeof id === 'string' && /^[a-z_]{3,20}$/.test(id)))].slice(0, 20) : [],
    });
    const daily = bucket(progIn.daily); delete daily.week;
    const weekly = bucket(progIn.weekly); delete weekly.date;
    const natalIn = input.natal && typeof input.natal === 'object' ? input.natal : {};
    return {
      moedas: capInt(input.moedas, 0, 3000000, 3000),
      owned,
      equipada: owned.includes(input.equipada) ? input.equipada : 'laranja',
      pass: {
        owned: !!passIn.owned,
        xp: capInt(passIn.xp, 0, 250000),
        claimed: Array.isArray(passIn.claimed) ? [...new Set(passIn.claimed.filter((n) => Number.isInteger(n) && n >= 1 && n <= PASS_LEVELS))] : [],
        titulo: typeof passIn.titulo === 'string' ? passIn.titulo.slice(0, 40) : '',
        emote: PASS_EMOTES.includes(passIn.emote) ? passIn.emote : 'aceno',
        paraquedas: capInt(passIn.paraquedas, 0, 0xffffff, 0xff7b1c),
        placa: capInt(passIn.placa, 0, 0xffffff, 0xff7b1c),
      },
      progress: {
        daily, weekly,
        stats: {
          partidas: capInt(statsIn.partidas, 0, 100000), vitorias: capInt(statsIn.vitorias, 0, 100000),
          top10: capInt(statsIn.top10, 0, 100000), abates: capInt(statsIn.abates, 0, 1000000),
          mortes: capInt(statsIn.mortes, 0, 100000), dano: capInt(statsIn.dano, 0, 100000000),
          tiros: capInt(statsIn.tiros, 0, 10000000), acertos: capInt(statsIn.acertos, 0, 10000000),
          tempoSeg: capInt(statsIn.tempoSeg, 0, 100000000),
          melhorPosicao: capInt(statsIn.melhorPosicao, 1, 100, 100),
          historico: Array.isArray(statsIn.historico) ? statsIn.historico.slice(0, 10).map((h) => ({
            pos: capInt(h?.pos, 1, 100, 100), kills: capInt(h?.kills, 0, 99),
            won: !!h?.won, seg: capInt(h?.seg, 0, 3600),
            data: typeof h?.data === 'string' ? h.data.slice(0, 10) : '',
          })) : [],
        },
      },
      natal: {
        presentes: capInt(natalIn.presentes, 0, 100000),
        skinResgatada: !!natalIn.skinResgatada,
        totalColetados: capInt(natalIn.totalColetados, 0, 100000),
      },
    };
  }

  // 5.1 merge de saves: maior/melhor dos dois, NUNCA reduz/apaga.
  // É o que garante: servidor resetou -> aparelho restaura; aparelho
  // trocou -> servidor devolve; login jamais zera progresso.
  function mergeSaves(a, b) {
    const A = sanitizeSave(a); const B = sanitizeSave(b);
    const union = (x, y) => [...new Set([...(x || []), ...(y || [])])];
    const bucket = (x, y, key) => {
      // Períodos diferentes: vale o mais recente; mesmo período: max+união.
      if ((x[key] || '') !== (y[key] || '')) return (x[key] || '') > (y[key] || '') ? x : y;
      const prog = { ...x.prog };
      for (const [k, v] of Object.entries(y.prog || {})) prog[k] = Math.max(prog[k] || 0, v);
      return { [key]: x[key], prog, claimed: union(x.claimed, y.claimed) };
    };
    const stA = A.progress.stats; const stB = B.progress.stats;
    const stats = {};
    for (const k of Object.keys(stA)) {
      if (k === 'historico') stats.historico = (stA.historico.length >= stB.historico.length ? stA : stB).historico;
      else if (k === 'melhorPosicao') stats.melhorPosicao = Math.min(stA.melhorPosicao, stB.melhorPosicao);
      else stats[k] = Math.max(stA[k] || 0, stB[k] || 0);
    }
    const owned = union(A.owned, B.owned);
    return sanitizeSave({
      moedas: Math.max(A.moedas, B.moedas),
      owned,
      equipada: owned.includes(B.equipada) ? B.equipada : A.equipada,
      pass: {
        owned: A.pass.owned || B.pass.owned,
        xp: Math.max(A.pass.xp, B.pass.xp),
        claimed: union(A.pass.claimed, B.pass.claimed),
        titulo: B.pass.titulo || A.pass.titulo,
        emote: B.pass.emote !== 'aceno' ? B.pass.emote : A.pass.emote,
        paraquedas: B.pass.paraquedas, placa: B.pass.placa,
      },
      progress: {
        daily: bucket(A.progress.daily, B.progress.daily, 'date'),
        weekly: bucket(A.progress.weekly, B.progress.weekly, 'week'),
        stats,
      },
      natal: {
        presentes: Math.max(A.natal.presentes, B.natal.presentes),
        skinResgatada: A.natal.skinResgatada || B.natal.skinResgatada,
        totalColetados: Math.max(A.natal.totalColetados, B.natal.totalColetados),
      },
    });
  }
  function ensureSave(player) {
    if (player.guest) return null;
    if (!player.save) { player.save = defaultSave(); saveData(); }
    return player.save;
  }
  function sendSave(conn, player, extra = {}) {
    if (player.guest) return;
    send(conn, { t: 'saveSync', save: ensureSave(player), ...extra });
  }
  // Data do cliente (missões resetam na data local dele): aceita ±1 dia do UTC.
  function validDateKey(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const t = Date.parse(value + 'T12:00:00Z');
    if (!Number.isFinite(t) || Math.abs(t - Date.now()) > 36 * 3600 * 1000) return null;
    return value;
  }
  function rollSavePeriods(save, dateKey, weekKey) {
    if (dateKey && save.progress.daily.date !== dateKey) save.progress.daily = { date: dateKey, prog: {}, claimed: [] };
    if (weekKey && save.progress.weekly.week !== weekKey) save.progress.weekly = { week: weekKey, prog: {}, claimed: [] };
  }
  // Aplica resultado de partida ao save (recompensa calculada aqui).
  function applyResultToSave(player, r) {
    const save = ensureSave(player);
    if (!save) return null;
    rollSavePeriods(save, r.dateKey, r.weekKey);
    const rewardCoins = matchRewardOf(r);
    const rewardXp = matchXpOf(r);
    save.moedas = Math.min(3000000, save.moedas + rewardCoins);
    save.pass.xp = Math.min(250000, save.pass.xp + rewardXp);
    const st = save.progress.stats;
    st.partidas++; if (r.won) st.vitorias++; else st.mortes++;
    if (r.position <= 10) st.top10++;
    st.abates += r.kills; st.dano += r.dano; st.tiros += r.tiros; st.acertos += r.acertos;
    st.tempoSeg += r.seconds;
    st.melhorPosicao = Math.min(st.melhorPosicao, r.position);
    st.historico.unshift({ pos: r.position, kills: r.kills, won: r.won, seg: r.seconds, data: r.dateKey || '' });
    st.historico = st.historico.slice(0, 10);
    const feed = {
      kills: r.kills, top10: r.position <= 10 ? 1 : 0, dano: r.dano,
      lootRaro: r.lootRaro, lootCidade: r.lootCidade, dirigirSeg: r.dirigirSeg,
      boss: r.boss, sobreviverSeg: r.seconds, vitoria: r.won ? 1 : 0, partidas: 1,
    };
    const applyBucket = (defs, bucketObj) => {
      for (const def of defs) bucketObj.prog[def.id] = (bucketObj.prog[def.id] || 0) + Math.max(0, feed[def.tipo] || 0);
    };
    if (save.progress.daily.date) applyBucket(dailyMissionsFor(save.progress.daily.date), save.progress.daily);
    applyBucket(WEEKLY_MISSIONS, save.progress.weekly);
    if (r.presentes > 0) {
      save.natal.presentes += r.presentes;
      save.natal.totalColetados += r.presentes;
    }
    saveData();
    return { rewardCoins, rewardXp };
  }
  function cleanResult(msg, maxSeconds) {
    const position = capInt(msg.position, 1, TOTAL_PLAYERS, TOTAL_PLAYERS);
    return {
      position,
      kills: capInt(msg.kills, 0, 99),
      won: position === 1,
      seconds: capInt(msg.seconds, 0, maxSeconds),
      dano: capInt(msg.dano, 0, 20000), tiros: capInt(msg.tiros, 0, 5000),
      acertos: capInt(msg.acertos, 0, 5000),
      lootRaro: capInt(msg.lootRaro, 0, 200), lootCidade: capInt(msg.lootCidade, 0, 300),
      dirigirSeg: capInt(msg.dirigirSeg, 0, 1800), boss: capInt(msg.boss, 0, 10),
      presentes: capInt(msg.presentes, 0, 70),
      dateKey: validDateKey(msg.dateKey), weekKey: validDateKey(msg.weekKey),
    };
  }

  loadData();

  // ----- jogadores / amigos -----

  function getPlayer(id) {
    return accountsById.get(id) || guestsById.get(id) || null;
  }

  function publicProfile(player) {
    return {
      id: player.id,
      code: player.code,
      name: player.name,
      level: levelFromStats(player.stats),
      stats: { ...player.stats },
      guest: !!player.guest,
    };
  }

  function friendsIds(player) {
    const ids = new Set(player.friends || []);
    const extra = ephemeralFriends.get(player.id);
    if (extra) for (const id of extra) ids.add(id);
    ids.delete(player.id);
    return [...ids];
  }

  function friendsList(player) {
    return friendsIds(player)
      .map((id) => getPlayer(id))
      .filter(Boolean)
      .map((friend) => ({
        id: friend.id,
        code: friend.code,
        name: friend.name,
        online: online.has(friend.id),
        level: levelFromStats(friend.stats),
      }));
  }

  function notifyFriends(playerId) {
    const player = getPlayer(playerId);
    if (!player) return;
    for (const friendId of friendsIds(player)) {
      const conn = online.get(friendId);
      const friend = getPlayer(friendId);
      if (conn && friend) send(conn, { t: 'friends', list: friendsList(friend) });
    }
  }

  function newPlayerCode() {
    let code;
    do {
      code = 'IL-' + randomCode(6);
    } while (accountsByCode.has(code) || guestsByCode.has(code));
    return code;
  }

  function issueToken(player) {
    const token = crypto.randomBytes(32).toString('base64url');
    const hash = hashToken(token);
    if (player.guest) {
      player.tokenHash = hash;
    } else {
      player.tokenHashes = [...(player.tokenHashes || []), hash].slice(-10);
      saveData();
    }
    return token;
  }

  // ----- salas -----

  function getPlayerRoom(playerId) {
    const code = playerRoom.get(playerId);
    return code ? rooms.get(code) || null : null;
  }

  function sortedMembers(room) {
    return [...room.humans.values()].sort((a, b) => a.joinOrder - b.joinOrder);
  }

  function countdownSeconds(room) {
    if (room.state !== 'countdown' || !room.countdownEndsAt) return null;
    return Math.max(0, Math.ceil((room.countdownEndsAt - Date.now()) / 1000));
  }

  function roomPayload(room) {
    const slots = sortedMembers(room).map((member) => ({
      kind: 'human',
      id: member.id,
      name: member.name,
      skin: member.skin ?? null,
      x: member.wait?.x ?? 0, z: member.wait?.z ?? 0, yaw: member.wait?.yaw ?? 0,
    }));
    for (let i = 0; i < room.botCount; i++) {
      const pos = waitSpawnPos(i + 7);
      slots.push({
        kind: 'bot', id: i, name: BOT_NAMES[i % BOT_NAMES.length],
        skin: BOT_WAIT_SKINS[(i + (room.seed % 10)) % BOT_WAIT_SKINS.length],
        x: pos.x, z: pos.z, yaw: pos.yaw,
      });
    }
    return {
      t: 'room',
      room: {
        code: room.code,
        hostId: room.hostId,
        state: room.state === 'countdown' ? 'countdown' : 'waiting',
        countdown: countdownSeconds(room),
        seed: room.seed,
        slots,
        humans: room.humans.size,
        bots: room.botCount,
        total: TOTAL_PLAYERS,
      },
    };
  }

  function matchStartPayload(room, forId = null) {
    const elapsed = room.startedAt
      ? Math.max(0, Math.round(((Date.now() - room.startedAt) / 1000) * 10) / 10)
      : 0;
    return {
      t: 'matchStart',
      seed: room.seed,
      roomCode: room.code,
      hostId: room.hostId,
      roster: sortedMembers(room).map((member) => ({
        id: member.id,
        name: member.name,
        skin: member.skin ?? null,
      })),
      elapsed,
      // Nomes dos bots na ordem dos slots (índice = bot), para quem
      // entra no meio da partida ver os mesmos nomes de todo mundo.
      botNames: Array.from({ length: room.botCount }, (_, i) => BOT_NAMES[i % BOT_NAMES.length]),
      takenLoot: [...room.takenLoot],
      deadHumans: [...room.deadHumans],
      deadBots: [...room.deadBots],
      // 5.3: quem reabre o jogo no meio da partida volta onde estava
      // (posição/HP/estado de queda guardados do último 'state'), em vez
      // de renascer caindo invisível. you=null em partida nova.
      you: forId ? (room.humans.get(forId)?.lastState || null) : null,
      youDead: forId ? room.deadHumans.has(forId) : false,
    };
  }

  function broadcastToRoom(room, msg, exceptId = null) {
    for (const member of room.humans.values()) {
      if (member.conn && member.id !== exceptId) send(member.conn, msg);
    }
  }

  function broadcastRoom(room) {
    broadcastToRoom(room, roomPayload(room));
  }

  function fillBots(room) {
    room.botCount = Math.max(0, TOTAL_PLAYERS - room.humans.size);
  }

  function destroyRoom(room) {
    if (room.botTimer) clearInterval(room.botTimer);
    if (room.countdownTimer) clearInterval(room.countdownTimer);
    room.botTimer = null;
    room.countdownTimer = null;
    for (const member of room.humans.values()) {
      if (member.graceTimer) clearTimeout(member.graceTimer);
      if (playerRoom.get(member.id) === room.code) playerRoom.delete(member.id);
    }
    rooms.delete(room.code);
  }

  function promoteHost(room, notify) {
    const members = sortedMembers(room);
    const next = members.find((member) => member.conn) || members[0] || null;
    room.hostId = next ? next.id : null;
    if (notify && next && room.state !== 'ended') {
      broadcastToRoom(room, { t: 'hostChanged', hostId: room.hostId });
    }
  }

  function checkMatchEnded(room) {
    if (room.state !== 'playing' || room.humans.size === 0) return;
    const allDead = [...room.humans.keys()].every((id) => room.deadHumans.has(id));
    if (allDead) room.state = 'ended';
  }

  function scheduleGrace(room, member) {
    if (member.graceTimer) clearTimeout(member.graceTimer);
    member.graceTimer = setTimeout(() => {
      member.graceTimer = null;
      if (member.conn) return; // reconectou
      if (room.humans.get(member.id) !== member) return;
      removeHuman(room, member.id);
    }, graceMs);
    if (member.graceTimer.unref) member.graceTimer.unref();
  }

  function addHuman(room, player, skin, conn) {
    const existing = room.humans.get(player.id);
    if (existing) {
      existing.conn = conn;
      existing.name = player.name;
      existing.disconnectedAt = null;
      if (skin !== undefined) existing.skin = skin;
      if (existing.graceTimer) {
        clearTimeout(existing.graceTimer);
        existing.graceTimer = null;
      }
      playerRoom.set(player.id, room.code);
      return existing;
    }

    // Humano entrando substitui um bot (o de maior índice, para os
    // índices dos bots restantes continuarem contíguos).
    if (room.botCount > 0) {
      room.botCount -= 1;
      const retiredBot = room.botCount;
      if (room.state === 'playing') {
        const wasDead = room.deadBots.has(retiredBot);
        room.deadBots.add(retiredBot);
        if (!wasDead) broadcastToRoom(room, { t: 'botDeath', bot: retiredBot, killerName: '' });
      }
    }

    const member = {
      id: player.id,
      name: player.name,
      skin: skin ?? null,
      wait: waitSpawnPos(room.joinSeq),
      lastState: null,
      conn,
      disconnectedAt: null,
      graceTimer: null,
      joinOrder: room.joinSeq++,
    };
    room.humans.set(player.id, member);
    playerRoom.set(player.id, room.code);
    if (!room.hostId) room.hostId = player.id;
    return member;
  }

  function removeHuman(room, playerId) {
    const member = room.humans.get(playerId);
    if (!member) return false;
    if (member.graceTimer) clearTimeout(member.graceTimer);
    room.humans.delete(playerId);
    if (playerRoom.get(playerId) === room.code) playerRoom.delete(playerId);

    if (room.humans.size === 0) {
      destroyRoom(room);
      return true;
    }

    const wasHost = room.hostId === playerId;
    if (room.state === 'playing' && !room.deadHumans.has(playerId)) {
      room.deadHumans.add(playerId);
      broadcastToRoom(room, { t: 'death', id: playerId, killerName: '', head: false });
      checkMatchEnded(room);
    }
    if (wasHost) promoteHost(room, true);
    if (room.state === 'waiting' || room.state === 'countdown') {
      if (room.state === 'countdown') fillBots(room); // mantém 100 na largada
      broadcastRoom(room);
      scheduleBotFill(room);
    }
    return true;
  }

  function leaveCurrentRoom(conn, sendLeft) {
    const room = getPlayerRoom(conn.playerId);
    if (room) removeHuman(room, conn.playerId);
    if (sendLeft) send(conn, { t: 'leftRoom' });
  }

  function scheduleBotFill(room) {
    if (room.botTimer || room.state !== 'waiting') return;
    room.botTimer = setInterval(() => {
      if (room.state !== 'waiting' || !rooms.has(room.code)) {
        clearInterval(room.botTimer);
        room.botTimer = null;
        return;
      }
      if (room.humans.size === 0) {
        destroyRoom(room);
        return;
      }
      const total = room.humans.size + room.botCount;
      if (total < TOTAL_PLAYERS) {
        // Bots entram aos poucos: 2-5 a cada ~1,2s.
        room.botCount += Math.min(TOTAL_PLAYERS - total, 2 + crypto.randomInt(0, 4));
      }
      broadcastRoom(room);
      if (room.humans.size + room.botCount >= TOTAL_PLAYERS) startCountdown(room, 5, false);
    }, botIntervalMs);
    if (room.botTimer.unref) room.botTimer.unref();
  }

  function startCountdown(room, seconds, fill) {
    if (room.state === 'playing' || room.state === 'ended') return;
    if (fill) fillBots(room);
    room.state = 'countdown';
    room.countdownEndsAt = Date.now() + seconds * 1000;
    room.lastCountdownSent = null;
    if (room.botTimer) {
      clearInterval(room.botTimer);
      room.botTimer = null;
    }
    broadcastRoom(room);
    room.lastCountdownSent = countdownSeconds(room);
    if (room.countdownTimer) clearInterval(room.countdownTimer);
    room.countdownTimer = setInterval(() => {
      if (!rooms.has(room.code)) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
        return;
      }
      if (room.countdownEndsAt - Date.now() <= 0) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
        startMatch(room);
        return;
      }
      const secs = countdownSeconds(room);
      if (secs !== room.lastCountdownSent) {
        room.lastCountdownSent = secs;
        broadcastRoom(room);
      }
    }, 200);
    if (room.countdownTimer.unref) room.countdownTimer.unref();
  }

  function startMatch(room) {
    if (room.humans.size === 0) {
      destroyRoom(room);
      return;
    }
    fillBots(room);
    room.state = 'playing';
    room.startedAt = Date.now();
    room.countdownEndsAt = null;
    const payload = matchStartPayload(room);
    for (const member of room.humans.values()) {
      if (member.conn) send(member.conn, payload);
    }
  }

  function createRoom(player, skin, conn) {
    let code;
    do {
      code = randomCode(5);
    } while (rooms.has(code));
    const room = {
      code,
      seed: crypto.randomInt(1, 2147483647),
      state: 'waiting',
      hostId: player.id,
      humans: new Map(),
      botCount: 0,
      createdAt: Date.now(),
      startedAt: null,
      countdownEndsAt: null,
      countdownTimer: null,
      botTimer: null,
      lastCountdownSent: null,
      takenLoot: new Set(),
      deadHumans: new Set(),
      deadBots: new Set(),
      resultRecorded: new Set(),
      joinSeq: 0,
    };
    rooms.set(code, room);
    addHuman(room, player, skin, conn);
    scheduleBotFill(room);
    return room;
  }

  // ----- conexão / autenticação -----

  function send(conn, msg) {
    if (conn && conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(JSON.stringify(msg));
    }
  }

  function sendError(conn, msg, code) {
    send(conn, { t: 'error', msg, ...(code ? { code } : {}) });
  }
  // 5.4: quem é o dono (conta que definiu o código) — cliente só mostra
  // o 👑 pra essa conta; jogador normal nem vê o quadradinho.
  function isOwnerPlayer(player) {
    return !!(owner && player && !player.guest && player.id === owner.playerId);
  }

  function sendAuthOk(conn, player) {
    send(conn, {
      t: 'authOk',
      profile: publicProfile(player),
      token: conn.token,
      friends: friendsList(player),
      // 5.0: save da conta vem do servidor; needSave = conta antiga sem
      // save ainda (cliente manda o save local 1x pra migrar, com tetos).
      save: player.guest ? null : (player.save || null),
      needSave: !player.guest && !player.save,
      party: partyPayload(player.id),
      // 5.4 coroa só do dono + login persistente
      isOwner: isOwnerPlayer(player),
      hasOwner: !!owner,
      isAdmin: !!conn.isAdmin,
    });
  }

  function restoreRoom(conn, player) {
    const room = getPlayerRoom(player.id);
    if (!room) return;
    const member = room.humans.get(player.id);
    if (!member) {
      playerRoom.delete(player.id);
      return;
    }
    member.conn = conn;
    member.name = player.name;
    member.disconnectedAt = null;
    if (member.graceTimer) {
      clearTimeout(member.graceTimer);
      member.graceTimer = null;
    }
    if (room.state === 'waiting' || room.state === 'countdown') {
      broadcastRoom(room);
    } else if (room.state === 'playing') {
      send(conn, matchStartPayload(room, player.id)); // volta pra partida onde estava (5.3)
    } else {
      removeHuman(room, player.id); // partida encerrada: libera pro lobby
      send(conn, { t: 'leftRoom' });
    }
  }

  function completeAuth(conn, player, token) {
    if (conn.playerId && conn.playerId !== player.id) detachConnPlayer(conn);
    const previous = online.get(player.id);
    conn.playerId = player.id;
    conn.token = token;
    online.set(player.id, conn);
    if (previous && previous !== conn) {
      try { previous.ws.close(4001, 'sessão substituída'); } catch { /* já fechou */ }
    }
    sendAuthOk(conn, player);
    restoreRoom(conn, player);
    notifyFriends(player.id);
    const party = parties.get(playerParty.get(player.id));
    if (party) broadcastParty(party);
  }

  // Socket caiu ou trocou de conta: mantém a vaga por graceMs.
  function detachConnPlayer(conn) {
    const playerId = conn.playerId;
    if (!playerId) return;
    if (online.get(playerId) === conn) online.delete(playerId);
    const room = getPlayerRoom(playerId);
    const member = room ? room.humans.get(playerId) : null;
    if (room && member && member.conn === conn) {
      member.conn = null;
      member.disconnectedAt = Date.now();
      scheduleGrace(room, member);
    }
    conn.playerId = null;
    conn.token = null;
    notifyFriends(playerId);
    const party = parties.get(playerParty.get(playerId));
    if (party) broadcastParty(party);
  }

  function authRateOk(conn) {
    const now = Date.now();
    const attempts = (authAttempts.get(conn.ip) || []).filter((t) => now - t < 60_000);
    if (attempts.length >= 60) {
      authAttempts.set(conn.ip, attempts);
      return false;
    }
    attempts.push(now);
    authAttempts.set(conn.ip, attempts);
    return true;
  }

  // 5.4 login persistente: segredo do aparelho (guardado só como hash).
  // Render grátis reseta o disco a cada deploy: a conta some, o token
  // morre e o login por nome+PIN falha ("criar conta de novo" toda vez).
  // Com o segredo do aparelho, o cliente recria/restaura a MESMA conta
  // (mesmo nome e mesmo ID) sozinho, sem pedir nada pro jogador.
  function deviceHashOf(msg) {
    const s = typeof msg.deviceSecret === 'string' ? msg.deviceSecret : '';
    return s.length >= 16 && s.length <= 128 ? hashToken('device:' + s) : null;
  }
  function bindDevice(account, msg) {
    const h = deviceHashOf(msg);
    if (h && account.deviceHash !== h) { account.deviceHash = h; saveData(); }
  }
  function createAccount(name, msg) {
    const hasPin = msg.pin !== undefined && msg.pin !== null && msg.pin !== '';
    // Restaura o ID antigo se estiver livre (servidor resetou).
    const wanted = normalizePlayerCode(typeof msg.restoreCode === 'string' ? msg.restoreCode : '');
    const code = wanted && !accountsByCode.has(wanted) && !guestsByCode.has(wanted) ? wanted : newPlayerCode();
    const account = {
      id: crypto.randomUUID(), code, name,
      pinSalt: null, pinHash: null, tokenHashes: [], friends: [],
      stats: emptyStats(), guest: false, save: null, createdAt: Date.now(),
      deviceHash: deviceHashOf(msg),
    };
    if (hasPin) {
      account.pinSalt = crypto.randomBytes(16).toString('hex');
      account.pinHash = hashPin(String(msg.pin), account.pinSalt);
    }
    indexAccount(account);
    return account;
  }

  function handleRegister(conn, msg) {
    const name = sanitizeName(msg.name);
    if (!name) return sendError(conn, 'Nome inválido: use de 2 a 16 letras ou números.');
    const hasPin = msg.pin !== undefined && msg.pin !== null && msg.pin !== '';
    if (hasPin && !/^\d{4,8}$/.test(String(msg.pin))) {
      return sendError(conn, 'PIN inválido: use de 4 a 8 dígitos (ou deixe vazio).');
    }
    if (accountsByName.has(name.toLowerCase())) {
      return sendError(conn, 'Esse nome já está em uso. Faça login ou escolha outro nome.');
    }
    const account = createAccount(name, msg);
    const token = issueToken(account); // também salva o data.json
    completeAuth(conn, account, token);
  }

  function handleLogin(conn, msg) {
    const name = sanitizeName(msg.name);
    const account = name ? accountsByName.get(name.toLowerCase()) : null;
    if (!account || !verifyPin(msg.pin, account)) {
      return sendError(conn, 'Nome ou PIN incorretos.');
    }
    if (account.banned) return sendError(conn, 'Conta banida pelo dono.');
    bindDevice(account, msg); // 5.4 este aparelho fica lembrado
    const token = issueToken(account);
    completeAuth(conn, account, token);
  }

  // 5.4 restauração silenciosa pelo segredo do aparelho: conta existe e
  // segredo bate = entra; conta sumiu (reset) = recria com mesmo nome/ID.
  function handleDeviceLogin(conn, msg) {
    const name = sanitizeName(msg.name);
    const hash = deviceHashOf(msg);
    if (!name || !hash) return sendError(conn, 'Sessão expirada, entre de novo.', 'session_expired');
    const account = accountsByName.get(name.toLowerCase());
    if (!account) {
      const restored = createAccount(name, msg);
      const token = issueToken(restored);
      return completeAuth(conn, restored, token);
    }
    if (account.banned) return sendError(conn, 'Conta banida pelo dono.');
    if (account.deviceHash !== hash) {
      return sendError(conn, 'Sessão expirada, entre de novo.', 'session_expired');
    }
    const token = issueToken(account);
    completeAuth(conn, account, token);
  }

  function handleLogout(conn) {
    const player = getPlayer(conn.playerId);
    if (player && !player.guest && conn.token) {
      const hash = hashToken(conn.token);
      player.tokenHashes = (player.tokenHashes || []).filter((h) => h !== hash);
      player.deviceHash = null; // sair da conta esquece este aparelho
      saveData();
    }
    conn.isAdmin = false;
    detachConnPlayer(conn);
    send(conn, { t: 'loggedOut' });
  }

  function handleGuest(conn, msg) {
    const name = sanitizeName(msg.name);
    if (!name) return sendError(conn, 'Nome inválido: use de 2 a 16 letras ou números.');
    const guest = {
      id: crypto.randomUUID(),
      code: newPlayerCode(),
      name,
      friends: [],
      stats: emptyStats(),
      guest: true,
      tokenHash: null,
      createdAt: Date.now(),
    };
    if (bannedGuestCodes.has(guest.code)) return sendError(conn, 'Conta banida pelo dono.');
    guestsById.set(guest.id, guest);
    guestsByCode.set(guest.code, guest);
    const token = issueToken(guest); // sessão efêmera: nada vai pro data.json
    completeAuth(conn, guest, token);
  }

  function handleAuth(conn, msg) {
    if (typeof msg.token !== 'string' || !msg.token) {
      return sendError(conn, 'Sessão expirada, entre de novo.', 'session_expired');
    }
    const hash = hashToken(msg.token);
    let player = null;
    for (const account of accountsById.values()) {
      if ((account.tokenHashes || []).includes(hash)) { player = account; break; }
    }
    if (!player) {
      for (const guest of guestsById.values()) {
        if (guest.tokenHash === hash) { player = guest; break; }
      }
    }
    if (!player) return sendError(conn, 'Sessão expirada, entre de novo.', 'session_expired');
    if (player.banned) return sendError(conn, 'Conta banida pelo dono.');
    completeAuth(conn, player, msg.token);
  }

  function handleRename(conn, msg) {
    const player = getPlayer(conn.playerId);
    const name = sanitizeName(msg.name);
    if (!name) return sendError(conn, 'Nome inválido: use de 2 a 16 letras ou números.');
    if (!player.guest) {
      const taken = accountsByName.get(name.toLowerCase());
      if (taken && taken.id !== player.id) {
        return sendError(conn, 'Esse nome já está em uso. Escolha outro nome.');
      }
      accountsByName.delete(player.name.toLowerCase());
      player.name = name;
      accountsByName.set(name.toLowerCase(), player);
      saveData();
    } else {
      player.name = name;
    }
    const room = getPlayerRoom(player.id);
    const member = room ? room.humans.get(player.id) : null;
    if (member) {
      member.name = name;
      if (room.state === 'waiting' || room.state === 'countdown') broadcastRoom(room);
    }
    sendAuthOk(conn, player);
    notifyFriends(player.id);
  }

  function handleFriendAdd(conn, msg) {
    const player = getPlayer(conn.playerId);
    // 5.2: amigo pelo ID (IL-XXXXXX) OU pelo nome do personagem.
    const raw = typeof msg.code === 'string' ? msg.code.trim() : '';
    const code = normalizePlayerCode(raw);
    let target = code ? accountsByCode.get(code) || guestsByCode.get(code) : null;
    if (!target && raw) {
      const name = sanitizeName(raw);
      if (name) {
        target = accountsByName.get(name.toLowerCase()) || null;
        if (!target) {
          const matches = [...guestsById.values()].filter((g) => g.name.toLowerCase() === name.toLowerCase());
          if (matches.length === 1) target = matches[0];
          else if (matches.length > 1) return sendError(conn, 'Tem mais de um convidado com esse nome — peça o ID IL-XXXXXX dele.');
        }
      }
    }
    if (!target) return sendError(conn, 'Jogador não encontrado: confira o ID IL-XXXXXX ou o nome exato.');
    if (target.id === player.id) return sendError(conn, 'Você não pode adicionar a si mesmo.');
    if (!friendsIds(player).includes(target.id)) {
      if (!player.guest && !target.guest) {
        player.friends.push(target.id);
        target.friends.push(player.id);
        saveData();
      } else {
        // Amizade com convidado é efêmera (não persiste conta de convidado).
        for (const [a, b] of [[player.id, target.id], [target.id, player.id]]) {
          if (!ephemeralFriends.has(a)) ephemeralFriends.set(a, new Set());
          ephemeralFriends.get(a).add(b);
        }
      }
    }
    send(conn, { t: 'friends', list: friendsList(player) });
    const targetConn = online.get(target.id);
    if (targetConn) send(targetConn, { t: 'friends', list: friendsList(target) });
  }


  // ----- 5.0 party (grupo de amigos no lobby) -----
  function partyPayload(playerId) {
    const party = parties.get(playerParty.get(playerId));
    if (!party) return null;
    return {
      id: party.id, leaderId: party.leaderId,
      members: [...party.members].map((id) => {
        const m = getPlayer(id);
        return m ? { id: m.id, name: m.name, code: m.code, online: online.has(id), leader: id === party.leaderId } : null;
      }).filter(Boolean),
    };
  }
  function broadcastParty(party) {
    for (const id of party.members) {
      const conn = online.get(id);
      if (conn) send(conn, { t: 'party', party: partyPayload(id) });
    }
  }
  function leaveParty(playerId, notify = true) {
    const party = parties.get(playerParty.get(playerId));
    if (!party) return;
    party.members.delete(playerId);
    playerParty.delete(playerId);
    if (party.members.size === 0) { parties.delete(party.id); return; }
    if (party.leaderId === playerId) party.leaderId = [...party.members][0];
    if (notify) broadcastParty(party);
  }
  function handlePartyInvite(conn, msg) {
    const player = getPlayer(conn.playerId);
    if (typeof msg.friendId !== 'string' || !friendsIds(player).includes(msg.friendId)) {
      return sendError(conn, 'Esse jogador não é seu amigo.');
    }
    const friendConn = online.get(msg.friendId);
    if (!friendConn) return sendError(conn, 'Amigo offline no momento.');
    const myParty = parties.get(playerParty.get(player.id));
    if (myParty && myParty.members.size >= 4) return sendError(conn, 'Grupo cheio (máx. 4).');
    send(friendConn, { t: 'partyInvited', fromId: player.id, fromName: player.name });
    send(conn, { t: 'partyInviteSent', friendId: msg.friendId });
  }
  function handlePartyAccept(conn, msg) {
    const player = getPlayer(conn.playerId);
    const leader = typeof msg.fromId === 'string' ? getPlayer(msg.fromId) : null;
    if (!leader || !friendsIds(player).includes(leader.id)) return sendError(conn, 'Convite inválido.');
    leaveParty(player.id);
    let party = parties.get(playerParty.get(leader.id));
    if (!party) {
      party = { id: crypto.randomUUID(), leaderId: leader.id, members: new Set([leader.id]) };
      parties.set(party.id, party);
      playerParty.set(leader.id, party.id);
    }
    if (party.members.size >= 4) return sendError(conn, 'Grupo cheio (máx. 4).');
    party.members.add(player.id);
    playerParty.set(player.id, party.id);
    broadcastParty(party);
  }
  function handlePartyLeave(conn) {
    leaveParty(conn.playerId);
    send(conn, { t: 'party', party: null });
  }

  // ----- 5.0 economia validada no servidor -----
  function economyGuard(conn) {
    const player = getPlayer(conn.playerId);
    if (player.guest) { sendError(conn, 'Crie uma conta pra salvar moedas/skins no servidor. Convidado salva só no aparelho.'); return null; }
    return { player, save: ensureSave(player) };
  }
  // 5.1 saveMigrate/saveMerge: mescla a cópia do aparelho com a do
  // servidor (maior/melhor dos dois). Nunca apaga: se o servidor
  // resetou, o aparelho restaura tudo aqui; tetos do sanitize valem.
  function handleSaveMigrate(conn, msg) {
    const player = getPlayer(conn.playerId);
    if (player.guest) return;
    player.save = player.save ? mergeSaves(player.save, msg.save) : sanitizeSave(msg.save);
    saveData();
    sendSave(conn, player, { merged: true });
  }
  function handleBuySkin(conn, msg) {
    const g = economyGuard(conn); if (!g) return;
    const { player, save } = g;
    const id = typeof msg.id === 'string' ? msg.id : '';
    if (save.owned.includes(id)) { save.equipada = id; saveData(); return sendSave(conn, player, { msg: 'Skin equipada!' }); }
    if (SKIN_PASS.has(id)) return sendError(conn, 'Skin exclusiva do passe de batalha!');
    if (SKIN_EVENT.has(id)) return sendError(conn, 'Skin do evento de Natal: resgate no painel 🎄.');
    if (!(id in SKIN_PRICES)) return sendError(conn, 'Skin não encontrada.');
    const price = SKIN_PRICES[id];
    if (save.moedas < price) { sendSave(conn, player); return sendError(conn, `Faltam ${price - save.moedas} moedas (saldo do servidor).`); }
    save.moedas -= price;
    save.owned.push(id);
    save.equipada = id;
    saveData();
    sendSave(conn, player, { msg: '🎉 Skin comprada e equipada (validado no servidor)!' });
  }
  function handleEquipSkin(conn, msg) {
    const g = economyGuard(conn); if (!g) return;
    if (!g.save.owned.includes(msg.id)) return sendError(conn, 'Você não tem essa skin na conta.');
    g.save.equipada = msg.id;
    saveData();
    sendSave(conn, g.player);
  }
  function handleBuyPass(conn) {
    const g = economyGuard(conn); if (!g) return;
    const { player, save } = g;
    if (save.pass.owned) return sendError(conn, 'Você já tem o passe!');
    if (save.moedas < PASS_PRICE) { sendSave(conn, player); return sendError(conn, `Faltam ${PASS_PRICE - save.moedas} moedas pro passe (saldo do servidor).`); }
    save.moedas -= PASS_PRICE;
    save.pass.owned = true;
    saveData();
    sendSave(conn, player, { msg: '🎉 Passe ativado no servidor!' });
  }
  function handleClaimPass(conn, msg) {
    const g = economyGuard(conn); if (!g) return;
    const { player, save } = g;
    const level = msg.level;
    if (!Number.isInteger(level) || level < 1 || level > PASS_LEVELS) return sendError(conn, 'Nível inválido.');
    if (!save.pass.owned) return sendError(conn, 'Compre o passe pra resgatar.');
    if (level > passLevelOf(save.pass.xp)) return sendError(conn, `Alcance o nível ${level} jogando.`);
    if (save.pass.claimed.includes(level)) return sendError(conn, 'Recompensa já resgatada.');
    const r = passRewardOf(level);
    save.pass.claimed.push(level);
    if (r.tipo === 'moedas') save.moedas = Math.min(3000000, save.moedas + r.moedas);
    else if (r.tipo === 'skin' && !save.owned.includes(r.id)) save.owned.push(r.id);
    else if (r.tipo === 'titulo') save.pass.titulo = r.id;
    else if (r.tipo === 'emote') save.pass.emote = r.id;
    else if (r.tipo === 'paraquedas') save.pass.paraquedas = r.cor;
    else if (r.tipo === 'placa') save.pass.placa = r.cor;
    saveData();
    sendSave(conn, player, { msg: `🎁 Nível ${level} resgatado no servidor!` });
  }
  function handleClaimMission(conn, msg) {
    const g = economyGuard(conn); if (!g) return;
    const { player, save } = g;
    rollSavePeriods(save, validDateKey(msg.dateKey), validDateKey(msg.weekKey));
    const daily = save.progress.daily.date ? dailyMissionsFor(save.progress.daily.date).find((d) => d.id === msg.id) : null;
    const weekly = WEEKLY_MISSIONS.find((d) => d.id === msg.id);
    const def = daily || weekly;
    if (!def) return sendError(conn, 'Missão não encontrada (pode ter virado o dia).');
    const bucketObj = daily ? save.progress.daily : save.progress.weekly;
    if (bucketObj.claimed.includes(def.id)) return sendError(conn, 'Recompensa já resgatada.');
    if ((bucketObj.prog[def.id] || 0) < def.meta) { sendSave(conn, player); return sendError(conn, 'Missão ainda não completa no servidor.'); }
    bucketObj.claimed.push(def.id);
    save.moedas = Math.min(3000000, save.moedas + def.moedas);
    save.pass.xp = Math.min(250000, save.pass.xp + def.xp);
    saveData();
    sendSave(conn, player, { msg: `🎯 Missão resgatada: +${def.moedas} moedas e +${def.xp} XP!` });
  }
  function handleClaimNatal(conn, msg) {
    const g = economyGuard(conn); if (!g) return;
    const { player, save } = g;
    if (save.natal.skinResgatada) return sendError(conn, 'Skin de Natal já resgatada!');
    if (save.natal.presentes < 100) return sendError(conn, `Faltam ${100 - save.natal.presentes} presentes no servidor.`);
    const now = new Date();
    const santaDay = !!msg.force || (now.getMonth() === 11 && now.getDate() >= 20);
    if (!santaDay) return sendError(conn, 'A skin libera dia 20/12.');
    save.natal.skinResgatada = true;
    if (!save.owned.includes('noel_lendario')) save.owned.push('noel_lendario');
    saveData();
    sendSave(conn, player, { msg: '🎅✨ Skin Papai Noel Lendário liberada no servidor!' });
  }
  function handleSoloResult(conn, msg) {
    const player = getPlayer(conn.playerId);
    if (player.guest) return; // convidado: save local, nada no servidor
    const now = Date.now();
    // Anti-farm: no máximo 1 resultado solo a cada 45s por conta.
    if (player.lastSoloResultAt && now - player.lastSoloResultAt < 45_000) {
      return sendError(conn, 'Resultado solo muito rápido — aguarde um pouco.');
    }
    player.lastSoloResultAt = now;
    const r = cleanResult(msg, 1500);
    const out = applyResultToSave(player, r);
    if (out) sendSave(conn, player, { reward: out });
  }

  // ----- matchmaking / salas (controle) -----

  function handleQueue(conn, msg) {
    const player = getPlayer(conn.playerId);
    const skin = sanitizeSkin(msg.skin);
    // 5.0 party: só o líder procura; o grupo inteiro cai na mesma sala.
    const party = parties.get(playerParty.get(player.id));
    if (party && party.members.size > 1) {
      if (party.leaderId !== player.id) {
        return sendError(conn, 'Você está num grupo: o líder 👑 procura a partida pra todo mundo.');
      }
      const members = [...party.members].map((id) => getPlayer(id)).filter((m) => m && online.has(m.id));
      let room = [...rooms.values()]
        .filter((rm) => rm.state === 'waiting' && rm.humans.size + members.length <= TOTAL_PLAYERS)
        .sort((a, b) => (b.humans.size + b.botCount) - (a.humans.size + a.botCount) || a.createdAt - b.createdAt)[0];
      if (!room) room = createRoom(player, skin, conn);
      for (const m of members) {
        const mConn = online.get(m.id);
        const current = getPlayerRoom(m.id);
        if (current && current !== room) leaveCurrentRoom(mConn, false);
        if (!room.humans.has(m.id)) addHuman(room, m, m.id === player.id ? skin : (msg.skins?.[m.id] ? sanitizeSkin(msg.skins[m.id]) : null), mConn);
        else { const mem = room.humans.get(m.id); mem.conn = mConn; if (m.id === player.id) mem.skin = skin; }
      }
      scheduleBotFill(room);
      broadcastRoom(room);
      return;
    }
    const current = getPlayerRoom(player.id);
    if (current && (current.state === 'waiting' || current.state === 'countdown')) {
      const member = current.humans.get(player.id);
      if (member) {
        member.skin = skin;
        member.conn = conn;
      }
      broadcastRoom(current);
      return;
    }
    if (current) leaveCurrentRoom(conn, false);

    // Sala em espera mais cheia com vaga humana; senão, cria uma nova.
    const candidates = [...rooms.values()]
      .filter((room) => room.state === 'waiting' && room.humans.size < TOTAL_PLAYERS)
      .sort((a, b) =>
        (b.humans.size + b.botCount) - (a.humans.size + a.botCount) ||
        b.humans.size - a.humans.size ||
        a.createdAt - b.createdAt);
    const room = candidates[0] || createRoom(player, skin, conn);
    if (candidates[0]) {
      addHuman(room, player, skin, conn);
      scheduleBotFill(room);
    }
    broadcastRoom(room);
  }

  function handleJoinRoom(conn, msg) {
    const player = getPlayer(conn.playerId);
    const skin = sanitizeSkin(msg.skin);
    const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
    const room = rooms.get(code);
    if (!room) return sendError(conn, 'Sala não encontrada. Confira o código.');

    const current = getPlayerRoom(player.id);
    if (current === room) {
      const member = room.humans.get(player.id);
      if (member) {
        member.skin = skin;
        member.conn = conn;
      }
      if (room.state === 'playing') send(conn, matchStartPayload(room, player.id));
      else if (room.state === 'ended') sendError(conn, 'Essa partida já terminou.');
      else broadcastRoom(room);
      return;
    }
    if (room.state === 'ended') return sendError(conn, 'Essa partida já terminou.');
    if (room.humans.size >= TOTAL_PLAYERS) {
      return sendError(conn, 'Sala cheia: já tem 100 jogadores humanos.');
    }
    if (current) leaveCurrentRoom(conn, false);
    addHuman(room, player, skin, conn);
    if (room.state === 'playing') {
      // Entrou no meio substituindo um bot: recebe o estado da partida.
      send(conn, matchStartPayload(room, player.id));
    } else {
      scheduleBotFill(room);
      broadcastRoom(room);
    }
  }

  function handleStartNow(conn) {
    const room = getPlayerRoom(conn.playerId);
    if (!room || (room.state !== 'waiting' && room.state !== 'countdown')) {
      return sendError(conn, 'Você não está numa sala em espera.');
    }
    if (room.hostId !== conn.playerId) {
      return sendError(conn, 'Só o host pode começar a partida agora.');
    }
    startCountdown(room, 3, true); // bots completam até 100 na hora
  }

  function handleInvite(conn, msg) {
    const player = getPlayer(conn.playerId);
    const room = getPlayerRoom(player.id);
    if (!room || (room.state !== 'waiting' && room.state !== 'countdown')) {
      return sendError(conn, 'Entre numa sala em espera para convidar amigos.');
    }
    if (typeof msg.friendId !== 'string' || !friendsIds(player).includes(msg.friendId)) {
      return sendError(conn, 'Esse jogador não é seu amigo.');
    }
    const friendConn = online.get(msg.friendId);
    if (!friendConn) return sendError(conn, 'Amigo offline no momento.');
    send(friendConn, { t: 'invited', fromName: player.name, roomCode: room.code });
  }

  // ----- relay dentro da partida -----

  function playingRoom(conn) {
    const room = getPlayerRoom(conn.playerId);
    return room && room.state === 'playing' ? room : null;
  }

  function sendToMember(room, playerId, msg) {
    const member = room.humans.get(playerId);
    if (member && member.conn) send(member.conn, msg);
  }

  function validBotIndex(room, value) {
    return Number.isInteger(value) && ((value >= 0 && value < room.botCount) || (value >= 1000 && value < 1004)); // 1000+ = boss (3.5: 1003 = Papai Noel do Mal)
  }

  function handleResult(conn, msg) {
    const player = getPlayer(conn.playerId);
    const room = getPlayerRoom(player.id);
    if (!room || room.state === 'waiting' || room.state === 'countdown') {
      return sendError(conn, 'Nenhuma partida em andamento para registrar resultado.');
    }
    if (!room.resultRecorded.has(player.id)) {
      room.resultRecorded.add(player.id); // 1x por partida por jogador
      const elapsed = room.startedAt ? (Date.now() - room.startedAt) / 1000 + 60 : 1800;
      const r = cleanResult(msg, Math.min(1800, Math.max(60, elapsed)));
      player.stats.matches += 1;
      if (r.won) player.stats.wins += 1;
      player.stats.kills += r.kills;
      if (player.stats.best === 0 || r.position < player.stats.best) player.stats.best = r.position;
      if (r.won && room.state === 'playing') room.state = 'ended';
      if (!player.guest) {
        // 5.0: recompensa/XP/missões/presentes calculados e salvos aqui.
        const out = applyResultToSave(player, r);
        saveData();
        if (out) sendSave(conn, player, { reward: out });
      }
    }
    sendAuthOk(conn, player);
  }

  // 5.0 ilha de espera: posição do jogador esperando (sem dano, sem arma).
  function handleWaitState(conn, msg) {
    const room = getPlayerRoom(conn.playerId);
    if (!room || (room.state !== 'waiting' && room.state !== 'countdown')) return;
    const member = room.humans.get(conn.playerId);
    if (!member) return;
    let x = finiteNumber(msg.x), z = finiteNumber(msg.z);
    const yaw = finiteNumber(msg.yaw);
    if (x === null || z === null) return;
    const radius = Math.hypot(x, z);
    if (radius > 24) { x = (x / radius) * 24; z = (z / radius) * 24; }
    // Anti-teleporte na espera: no máximo ~14 m/s desde a última posição.
    const now = Date.now();
    const prev = member.wait || { x: 0, z: 0 };
    const dt = Math.max(0.05, (now - (member.waitAt || now)) / 1000);
    const dist = Math.hypot(x - prev.x, z - prev.z);
    const maxDist = 14 * dt + 1.5;
    if (dist > maxDist) {
      x = prev.x + ((x - prev.x) / dist) * maxDist;
      z = prev.z + ((z - prev.z) / dist) * maxDist;
    }
    member.wait = { x: round3(x), z: round3(z), yaw: yaw === null ? prev.yaw || 0 : round3(yaw) };
    member.waitAt = now;
    broadcastToRoom(room, { t: 'waitState', id: conn.playerId, ...member.wait }, conn.playerId);
  }

  function handleGameplay(conn, msg) {
    const player = getPlayer(conn.playerId);
    if (msg.t === 'result') return handleResult(conn, msg);
    const room = playingRoom(conn);
    if (!room) return; // relay só dentro de sala em partida

    switch (msg.t) {
      case 'state': {
        const s = cleanState(msg.s);
        if (!s) break;
        // 5.0 anti-teleporte/velocidade: no chão, no máximo ~18 m/s
        // (corrida+energético+slide); de veículo ~50 m/s. Queda/avião
        // não limita (velocidade vertical/horizontal do salto é alta).
        const member = room.humans.get(player.id);
        const now = Date.now();
        if (member) {
          const prev = member.lastState;
          if (prev && prev.drop === 'landed' && s.drop === 'landed') {
            const dt = Math.max(0.05, (now - prev.at) / 1000);
            const maxSpeed = (s.veh !== null && s.veh !== -1 && s.veh !== false) ? 50 : 18;
            const dist = Math.hypot(s.x - prev.x, s.z - prev.z);
            const maxDist = maxSpeed * dt + 2;
            if (dist > maxDist) {
              s.x = round3(prev.x + ((s.x - prev.x) / dist) * maxDist);
              s.z = round3(prev.z + ((s.z - prev.z) / dist) * maxDist);
              member.speedStrikes = (member.speedStrikes || 0) + 1;
            }
          }
          member.lastState = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, hp: s.hp, shield: s.shield, drop: s.drop, alive: s.alive, weapon: s.weapon, at: now }; // 5.3 restauração
        }
        broadcastToRoom(room, { t: 'state', id: player.id, s }, player.id);
        break;
      }
      case 'shot': {
        // 5.0 cadência: tiro mais rápido que a arma permite é descartado
        // (tiro de bot do host não passa por aqui como jogador).
        if (!Number.isInteger(msg.bot)) {
          const prevStats = WEAPON_STATS[conn.lastShotWeapon];
          const now = Date.now();
          if (prevStats && conn.lastShotAt && now - conn.lastShotAt < prevStats[1] * 650) break;
          conn.lastShotAt = now;
          conn.lastShotWeapon = msg.weapon;
        }
        if (!Array.isArray(msg.to) || msg.to.length !== 3) break;
        const point = cleanPoint(msg.to[0], msg.to[1], msg.to[2]);
        if (point) {
          const relay = {
            t: 'shot',
            id: player.id,
            to: [point.x, point.y, point.z],
            weapon: sanitizeWeapon(msg.weapon),
          };
          // Tiro de bot (só o host manda): preserva o índice do bot.
          if (player.id === room.hostId && Number.isInteger(msg.bot) && msg.bot >= 0 && msg.bot < TOTAL_PLAYERS) {
            relay.bot = msg.bot;
          }
          broadcastToRoom(room, relay, player.id);
        }
        break;
      }
      case 'hit': {
        let dmg = clampDamage(msg.dmg);
        if (dmg === null || typeof msg.targetId !== 'string') break;
        // 5.0 teto de dano por arma (raridade +12% e headshot x1.45 inclusos).
        const wstats = WEAPON_STATS[msg.weapon];
        if (wstats) dmg = Math.min(dmg, Math.ceil(wstats[0] * 1.45 * 1.12) + 2);
        if (msg.targetId === player.id || !room.humans.has(msg.targetId)) break;
        sendToMember(room, msg.targetId, {
          t: 'hit',
          fromId: player.id,
          fromName: player.name,
          dmg,
          head: !!msg.head,
        });
        break;
      }
      case 'botHit': {
        let dmg = clampDamage(msg.dmg);
        if (dmg === null || !validBotIndex(room, msg.bot)) break;
        const bwstats = WEAPON_STATS[msg.weapon];
        if (bwstats) dmg = Math.min(dmg, Math.ceil(bwstats[0] * 1.45 * 1.12) + 2);
        sendToMember(room, room.hostId, {
          t: 'botHit',
          fromId: player.id,
          fromName: player.name,
          bot: msg.bot,
          dmg,
          head: !!msg.head,
        });
        break;
      }
      case 'botState': {
        if (player.id !== room.hostId || !Array.isArray(msg.bots)) break;
        const matchTime = finiteNumber(msg.matchTime);
        broadcastToRoom(room, {
          t: 'botState',
          bots: msg.bots.slice(0, TOTAL_PLAYERS),
          zone: msg.zone ?? null,
          matchTime: matchTime === null ? 0 : clamp(matchTime, 0, 3600),
        }, player.id);
        break;
      }
      case 'dmg': {
        if (player.id !== room.hostId) break;
        const dmg = clampDamage(msg.dmg);
        if (dmg === null || typeof msg.targetId !== 'string' || !room.humans.has(msg.targetId)) break;
        sendToMember(room, msg.targetId, {
          t: 'dmg',
          fromName: sanitizeText(msg.fromName) || 'Bot',
          dmg,
          head: !!msg.head,
        });
        break;
      }
      case 'death': {
        if (room.deadHumans.has(player.id)) break;
        room.deadHumans.add(player.id);
        broadcastToRoom(room, {
          t: 'death',
          id: player.id,
          killerName: sanitizeText(msg.killerName),
          head: !!msg.head,
        }, player.id);
        checkMatchEnded(room);
        break;
      }
      case 'botDeath': {
        if (player.id !== room.hostId || !validBotIndex(room, msg.bot)) break;
        if (room.deadBots.has(msg.bot)) break;
        room.deadBots.add(msg.bot);
        broadcastToRoom(room, {
          t: 'botDeath',
          bot: msg.bot,
          killerName: sanitizeText(msg.killerName),
        }, player.id);
        break;
      }
      case 'loot': {
        const id = msg.id;
        if (typeof id !== 'string' && typeof id !== 'number') break;
        if (typeof id === 'string' && (id.length === 0 || id.length > 64)) break;
        if (typeof id === 'number' && !Number.isFinite(id)) break;
        if (room.takenLoot.has(id)) break;
        room.takenLoot.add(id);
        broadcastToRoom(room, { t: 'loot', id, fromId: player.id }, player.id);
        break;
      }
      case 'barrier': {
        const point = cleanPoint(msg.x, msg.y, msg.z);
        if (!point) break;
        const yaw = finiteNumber(msg.yaw);
        broadcastToRoom(room, {
          t: 'barrier',
          fromId: player.id,
          x: point.x,
          y: point.y,
          z: point.z,
          yaw: yaw === null ? 0 : round3(yaw),
        }, player.id);
        break;
      }
      case 'smoke': {
        const point = cleanPoint(msg.x, msg.y, msg.z);
        if (!point) break;
        broadcastToRoom(room, {
          t: 'smoke',
          fromId: player.id,
          x: point.x,
          y: point.y,
          z: point.z,
        }, player.id);
        break;
      }
      case 'grenade': {
        // 3.2: utilitário frag/flash/incendiária (tipo validado, velocidade
        // limitada no cliente; dano continua vítima/host aplica).
        if (!['frag', 'flash', 'fire'].includes(msg.kind)) break;
        const point = cleanPoint(msg.x, msg.y, msg.z);
        if (!point) break;
        const num = (v, lo, hi) => {
          const n = finiteNumber(v);
          return n === null ? 0 : Math.max(lo, Math.min(hi, round3(n)));
        };
        broadcastToRoom(room, {
          t: 'grenade',
          fromId: player.id,
          kind: msg.kind,
          x: point.x, y: point.y, z: point.z,
          vx: num(msg.vx, -22, 22), vy: num(msg.vy, -5, 14), vz: num(msg.vz, -22, 22),
          bot: Number.isInteger(msg.bot) && msg.bot >= 0 && msg.bot < 200 ? msg.bot : null,
        }, player.id);
        break;
      }
      case 'ping': {
        // 3.3: ping contextual (tipo validado, ponto limitado).
        if (!['inimigo', 'perigo', 'loot', 'ir'].includes(msg.kind)) break;
        const point = cleanPoint(msg.x, msg.y, msg.z);
        if (!point) break;
        broadcastToRoom(room, {
          t: 'ping', id: player.id, kind: msg.kind,
          x: point.x, y: point.y, z: point.z,
        }, player.id);
        break;
      }
      case 'chat': {
        // 3.3: chat rápido — só índice de frase pronta (sem texto livre).
        const phrase = finiteNumber(msg.phrase);
        if (phrase === null || phrase < 0 || phrase > 5 || !Number.isInteger(phrase)) break;
        broadcastToRoom(room, {
          t: 'chat', id: player.id, fromName: player.name, phrase,
        }, player.id);
        break;
      }
      default:
        break;
    }
  }

  // ----- 5.2 ADMIN/DONO -----
  // Segurança: o código do dono NUNCA fica no cliente nem em texto puro
  // aqui — só hash scrypt+salt no data.json. Sem login admin nesta
  // conexão, todo adminCmd é recusado pelo servidor (esconder botão
  // não é a proteção). Render free resetou o disco? owner volta a null
  // e o dono define o código de novo na primeira vez.
  const ADMIN_GAMEPLAY_CMDS = new Set([
    'heal', 'shield', 'god', 'speed', 'jump', 'teleport', 'spawnLoot',
    'spawnWeapon', 'giveWeapon', 'spawnVehicle', 'spawnBoss', 'spawnEvil',
    'zonePause', 'zoneClose', 'killBots', 'confetti', 'fireworks',
    'coinrain', 'timeSkip', 'fullItems',
  ]);
  function sendAdminStatus(conn) {
    send(conn, { t: 'adminStatus', hasOwner: !!owner, isAdmin: !!conn.isAdmin, isOwner: isOwnerPlayer(getPlayer(conn.playerId)) });
  }
  function adminResult(conn, msg, extra = {}) {
    send(conn, { t: 'adminResult', msg, ...extra });
  }
  function findPlayerByRef(ref) {
    if (typeof ref !== 'string' || !ref.trim()) return null;
    const raw = ref.trim();
    if (raw.toLowerCase() === 'eu') return null; // tratado pelo chamador
    const code = normalizePlayerCode(raw);
    if (code) return accountsByCode.get(code) || guestsByCode.get(code) || null;
    const name = sanitizeName(raw);
    if (!name) return null;
    const byName = accountsByName.get(name.toLowerCase());
    if (byName) return byName;
    const guests = [...guestsById.values()].filter((g) => g.name.toLowerCase() === name.toLowerCase());
    return guests.length === 1 ? guests[0] : null;
  }
  function handleAdminSetup(conn, msg) {
    const player = getPlayer(conn.playerId);
    if (owner) return sendError(conn, 'O dono já foi definido neste servidor. Use o código do dono pra entrar.');
    if (!player || player.guest) return sendError(conn, 'Crie/entre numa CONTA (não convidado) antes de definir o código do dono.');
    const code = typeof msg.code === 'string' ? msg.code : '';
    if (code.length < 6 || code.length > 64) return sendError(conn, 'Código do dono precisa ter de 6 a 64 caracteres. Guarde bem!');
    const salt = crypto.randomBytes(16).toString('hex');
    owner = { salt, hash: hashPin(code, salt), playerId: player.id, code: player.code, createdAt: Date.now() };
    saveData();
    conn.isAdmin = true;
    sendAdminStatus(conn);
    adminResult(conn, '👑 Código do dono definido! Você é o admin deste servidor. Não compartilhe o código.');
  }
  function handleAdminLogin(conn, msg) {
    if (!owner) return sendError(conn, 'Nenhum dono definido ainda — defina o código do dono primeiro.');
    const now = Date.now();
    conn.adminAttempts = (conn.adminAttempts || []).filter((t) => now - t < 60_000);
    if (conn.adminAttempts.length >= 5) return sendError(conn, 'Muitas tentativas de código do dono. Espere 1 minuto.');
    conn.adminAttempts.push(now);
    const code = typeof msg.code === 'string' ? msg.code : '';
    const candidate = Buffer.from(hashPin(code, owner.salt), 'hex');
    const expected = Buffer.from(owner.hash, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
      return sendError(conn, 'Código do dono incorreto.');
    }
    conn.isAdmin = true;
    sendAdminStatus(conn);
    adminResult(conn, '👑 Bem-vindo, dono! Menu admin desbloqueado nesta sessão.');
  }
  function xpTotalForLevelServer(level) {
    let total = 0;
    for (let l = 1; l < Math.min(PASS_LEVELS, Math.max(1, level)); l++) total += xpForLevel(l);
    return total;
  }
  function handleAdminCmd(conn, msg) {
    if (!conn.isAdmin) return sendError(conn, '⛔ Comando recusado: só o dono (com o código) pode usar o menu admin.');
    const player = getPlayer(conn.playerId);
    const cmd = typeof msg.cmd === 'string' ? msg.cmd : '';
    const targetRef = typeof msg.target === 'string' ? msg.target.trim() : '';
    const target = (!targetRef || targetRef.toLowerCase() === 'eu') ? player : findPlayerByRef(targetRef);
    // Comandos de gameplay: servidor autoriza e devolve pro cliente do
    // dono executar na partida dele (solo ou online como host).
    if (ADMIN_GAMEPLAY_CMDS.has(cmd)) {
      const exec = {
        t: 'adminExec', cmd,
        value: finiteNumber(msg.value),
        place: sanitizeText(msg.place, 24),
        weapon: sanitizeWeapon(msg.weapon),
        vehicle: sanitizeText(msg.vehicle, 24),
      };
      if (['confetti', 'fireworks', 'coinrain'].includes(cmd)) {
        const room = getPlayerRoom(player.id);
        if (room) broadcastToRoom(room, exec);
        else send(conn, exec);
      } else send(conn, exec);
      return;
    }
    switch (cmd) {
      case 'list': {
        const players = [...online.entries()].map(([id]) => {
          const p = getPlayer(id);
          const room = getPlayerRoom(id);
          return p ? { name: p.name, code: p.code, guest: !!p.guest, banned: !!p.banned, room: room ? room.code : null, roomState: room ? room.state : null } : null;
        }).filter(Boolean);
        const roomList = [...rooms.values()].map((r) => ({
          code: r.code, state: r.state, humans: r.humans.size, bots: r.botCount,
        }));
        return adminResult(conn, `🌐 ${players.length} online · ${roomList.length} sala(s)`, { players, rooms: roomList });
      }
      case 'announce': {
        const text = sanitizeText(msg.text, 140);
        if (!text) return sendError(conn, 'Escreva o anúncio primeiro.');
        for (const c of online.values()) send(c, { t: 'announce', text, from: player.name });
        return adminResult(conn, '📣 Anúncio enviado pra todo mundo online!');
      }
      case 'give': {
        if (!target) return sendError(conn, 'Jogador alvo não encontrado (ID IL-XXXXXX ou nome exato).');
        const moedas = capInt(msg.moedas, 0, 1000000);
        const presentes = capInt(msg.presentes, 0, 1000);
        const xp = capInt(msg.xp, 0, 100000);
        if (!moedas && !presentes && !xp) return sendError(conn, 'Informe quanto dar (moedas/presentes/XP).');
        if (!target.guest) {
          const save = ensureSave(target);
          save.moedas = Math.min(3000000, save.moedas + moedas);
          save.natal.presentes += presentes;
          save.natal.totalColetados += presentes;
          save.pass.xp = Math.min(250000, save.pass.xp + xp);
          saveData();
          const tc = online.get(target.id);
          if (tc) sendSave(tc, target, { msg: `👑 O dono te deu ${moedas ? moedas.toLocaleString('pt-BR') + ' moedas ' : ''}${presentes ? presentes + ' presentes ' : ''}${xp ? xp + ' XP' : ''}`.trim() });
        }
        const tc = online.get(target.id);
        if (tc) send(tc, { t: 'adminGrant', moedas, presentes, xp });
        return adminResult(conn, `🎁 Dado pra ${target.name} (${target.code}): ${moedas} moedas, ${presentes} presentes, ${xp} XP.`);
      }
      case 'unlock': {
        if (!target) return sendError(conn, 'Jogador alvo não encontrado (ID IL-XXXXXX ou nome exato).');
        if (target.guest) return sendError(conn, 'Convidado não tem save no servidor — peça pra ele criar conta.');
        const save = ensureSave(target);
        const skin = sanitizeSkin(msg.skin);
        let what = [];
        if (skin && (skin in SKIN_PRICES || SKIN_EVENT.has(skin) || SKIN_PASS.has(skin))) {
          if (!save.owned.includes(skin)) save.owned.push(skin);
          what.push('skin ' + skin);
        }
        if (msg.pass) { save.pass.owned = true; what.push('passe'); }
        const level = capInt(msg.level, 0, PASS_LEVELS);
        if (level > 1) { save.pass.xp = Math.max(save.pass.xp, xpTotalForLevelServer(level)); what.push('nível ' + level); }
        if (!what.length) return sendError(conn, 'Escolha uma skin válida, passe ou nível.');
        saveData();
        const tc = online.get(target.id);
        if (tc) sendSave(tc, target, { msg: `👑 O dono liberou pra você: ${what.join(', ')}!` });
        return adminResult(conn, `🔓 Liberado pra ${target.name}: ${what.join(', ')}.`);
      }
      case 'kick':
      case 'ban':
      case 'unban': {
        if (!target) return sendError(conn, 'Jogador alvo não encontrado (ID IL-XXXXXX ou nome exato).');
        if (target.id === player.id) return sendError(conn, 'Você não pode fazer isso consigo mesmo, dono.');
        if (owner && target.id === owner.playerId && cmd !== 'unban') return sendError(conn, 'Esse é o dono — não dá pra expulsar/banir.');
        if (cmd === 'unban') {
          target.banned = false;
          if (target.code) bannedGuestCodes.delete(target.code);
          if (!target.guest) saveData();
          return adminResult(conn, `✅ ${target.name} (${target.code}) desbanido.`);
        }
        if (cmd === 'ban') {
          target.banned = true;
          if (target.code) bannedGuestCodes.add(target.code);
          if (!target.guest) saveData();
        }
        const tc = online.get(target.id);
        if (tc) {
          send(tc, { t: 'announce', text: cmd === 'ban' ? '🚫 Você foi banido pelo dono.' : '👢 Você foi expulso pelo dono.', from: 'dono' });
          leaveCurrentRoom(tc, true);
          detachConnPlayer(tc);
          try { tc.ws.close(4003, cmd === 'ban' ? 'banido' : 'expulso'); } catch { /* já fechou */ }
        }
        return adminResult(conn, cmd === 'ban'
          ? `🚫 ${target.name} (${target.code}) banido.`
          : `👢 ${target.name} (${target.code}) expulso.`);
      }
      default:
        return sendError(conn, 'Comando admin desconhecido.');
    }
  }

  // ----- despacho de mensagens -----

  const RATE_LIMITS = { state: 20, hit: 24, shot: 24, botState: 8, ping: 5, chat: 3, waitState: 12 }; // por segundo
  const GAMEPLAY_TYPES = new Set([
    'state', 'shot', 'hit', 'botHit', 'botState', 'dmg', 'death',
    'botDeath', 'loot', 'barrier', 'smoke', 'grenade', 'result', 'ping', 'chat',
  ]);

  function allowRate(conn, key, limit) {
    const now = Date.now();
    const bucket = (conn.buckets.get(key) || []).filter((t) => now - t < 1000);
    if (bucket.length >= limit) {
      conn.buckets.set(key, bucket);
      return false;
    }
    bucket.push(now);
    conn.buckets.set(key, bucket);
    return true;
  }

  function handleMessage(conn, raw) {
    if (raw.length > MAX_MESSAGE_BYTES) return sendError(conn, 'Mensagem grande demais.');
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return sendError(conn, 'Mensagem inválida.');
    }
    if (!msg || typeof msg.t !== 'string') return sendError(conn, 'Mensagem inválida.');
    if (!allowRate(conn, 'all', 120)) return; // anti-flood geral: descarta
    const limit = RATE_LIMITS[msg.t];
    if (limit && !allowRate(conn, msg.t, limit)) return;

    switch (msg.t) {
      case 'ping':
        // Sem kind = teste de conexão; com kind = ping contextual da partida.
        if (!msg.kind) return send(conn, { t: 'pong' });
        break;
      case 'register':
      case 'login':
      case 'guest':
      case 'auth':
      case 'deviceLogin': {
        if (!authRateOk(conn)) return sendError(conn, 'Muitas tentativas, espere um pouco.');
        if (msg.t === 'register') return handleRegister(conn, msg);
        if (msg.t === 'login') return handleLogin(conn, msg);
        if (msg.t === 'deviceLogin') return handleDeviceLogin(conn, msg);
        if (msg.t === 'guest') return handleGuest(conn, msg);
        return handleAuth(conn, msg);
      }
      default:
        break;
    }

    if (!conn.playerId) return sendError(conn, 'Faça login primeiro.');

    switch (msg.t) {
      case 'logout':
        return handleLogout(conn);
      case 'profile':
        return handleRename(conn, msg);
      case 'friendAdd':
        return handleFriendAdd(conn, msg);
      case 'friends':
        return send(conn, { t: 'friends', list: friendsList(getPlayer(conn.playerId)) });
      case 'queue':
        return handleQueue(conn, msg);
      case 'joinRoom':
        return handleJoinRoom(conn, msg);
      case 'leaveRoom':
        return leaveCurrentRoom(conn, true);
      case 'startNow':
        return handleStartNow(conn);
      case 'invite':
        return handleInvite(conn, msg);
      case 'waitState':
        return handleWaitState(conn, msg);
      case 'partyInvite':
        return handlePartyInvite(conn, msg);
      case 'partyAccept':
        return handlePartyAccept(conn, msg);
      case 'partyLeave':
        return handlePartyLeave(conn);
      case 'saveMigrate':
      case 'saveMerge':
        return handleSaveMigrate(conn, msg);
      case 'buySkin':
        return handleBuySkin(conn, msg);
      case 'equipSkin':
        return handleEquipSkin(conn, msg);
      case 'buyPass':
        return handleBuyPass(conn);
      case 'claimPass':
        return handleClaimPass(conn, msg);
      case 'claimMission':
        return handleClaimMission(conn, msg);
      case 'claimNatal':
        return handleClaimNatal(conn, msg);
      case 'soloResult':
        return handleSoloResult(conn, msg);
      case 'adminStatus':
        return sendAdminStatus(conn);
      case 'adminSetup':
        return handleAdminSetup(conn, msg);
      case 'adminLogin':
        return handleAdminLogin(conn, msg);
      case 'adminLogout':
        conn.isAdmin = false;
        return sendAdminStatus(conn);
      case 'adminCmd':
        return handleAdminCmd(conn, msg);
      default:
        if (GAMEPLAY_TYPES.has(msg.t)) return handleGameplay(conn, msg);
        return sendError(conn, 'Mensagem desconhecida.');
    }
  }

  // ----- HTTP (health) + WebSocket -----

  const httpServer = http.createServer((req, res) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch { /* usa '/' */ }
    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(JSON.stringify({
        ok: true,
        game: 'ilha-laranja',
        version: '5.4',
        rooms: rooms.size,
        players: online.size,
      }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'não encontrado' }));
  });

  const wss = new WebSocketServer({ server: httpServer, maxPayload: MAX_MESSAGE_BYTES });

  wss.on('connection', (ws, req) => {
    const conn = {
      ws,
      playerId: null,
      token: null,
      ip: req.socket.remoteAddress || '',
      buckets: new Map(),
      isAlive: true,
      isAdmin: false,
      adminAttempts: [],
    };
    ws._conn = conn;
    ws.on('pong', () => { conn.isAlive = true; });
    ws.on('message', (data) => {
      try {
        handleMessage(conn, data);
      } catch (err) {
        console.error('Erro ao tratar mensagem:', err);
        sendError(conn, 'Erro interno do servidor.');
      }
    });
    ws.on('close', () => detachConnPlayer(conn));
    ws.on('error', () => { /* close cuida da limpeza */ });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const conn = ws._conn;
      if (!conn) continue;
      if (!conn.isAlive) {
        ws.terminate();
        continue;
      }
      conn.isAlive = false;
      ws.ping();
    }
  }, 10_000); // 5.0 heartbeat curto: queda detectada em ~10-20s no servidor
  if (heartbeat.unref) heartbeat.unref();

  function listen(port, host = '0.0.0.0') {
    if (port === undefined) port = process.env.PORT !== undefined ? Number(process.env.PORT) : 8080;
    return new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        const address = httpServer.address();
        const actualPort = address && typeof address === 'object' ? address.port : port;
        if (options.log !== false) {
          console.log('🏝️  Ilha Laranja 5.2 — servidor no ar (save seguro/party/espera 3D)!');
          console.log(`   Neste aparelho:  ws://localhost:${actualPort}`);
          for (const ip of localIps()) {
            console.log(`   Na mesma Wi-Fi:  ws://${ip}:${actualPort}`);
          }
          console.log(`   Teste no navegador: http://localhost:${actualPort}/`);
          console.log(`   Internet (outra sessão do Termux): cloudflared tunnel --url http://localhost:${actualPort}`);
          console.log('   (o cliente usa o endereço wss://... que o túnel mostrar)');
        }
        resolve(address);
      });
    });
  }

  async function close() {
    clearInterval(heartbeat);
    for (const room of [...rooms.values()]) destroyRoom(room);
    for (const ws of wss.clients) ws.terminate();
    await new Promise((resolve) => wss.close(() => resolve()));
    await new Promise((resolve) => httpServer.close(() => resolve()));
  }

  return { httpServer, wss, rooms, listen, close };
}

if (require.main === module) {
  const app = createGameServer();
  app.listen().catch((err) => {
    console.error('❌ Não consegui subir o servidor:', err.message);
    process.exit(1);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, async () => {
      console.log('\n👋 Servidor desligando...');
      await app.close();
      process.exit(0);
    });
  }
}

module.exports = { createGameServer, BOT_NAMES };
