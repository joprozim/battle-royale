'use strict';

// Ilha Laranja 3.0 — servidor multiplayer (Node + WebSocket).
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
      for (const account of data.accounts || []) {
        account.stats = { ...emptyStats(), ...(account.stats || {}) };
        account.friends = Array.isArray(account.friends) ? account.friends : [];
        account.tokenHashes = Array.isArray(account.tokenHashes) ? account.tokenHashes : [];
        account.guest = false;
        indexAccount(account);
      }
    } catch (err) {
      const backup = dataFile + '.corrompido-' + Date.now();
      try { fs.renameSync(dataFile, backup); } catch { /* segue sem backup */ }
      console.error(`⚠️ data.json ilegível (${err.message}); movido para ${backup} e começando do zero.`);
    }
  }

  function saveData() {
    const payload = JSON.stringify({ version: 1, accounts: [...accountsById.values()] }, null, 2);
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const tmp = `${dataFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, payload);
    fs.renameSync(tmp, dataFile); // atômico no mesmo sistema de arquivos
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
    }));
    for (let i = 0; i < room.botCount; i++) {
      slots.push({ kind: 'bot', id: i, name: BOT_NAMES[i % BOT_NAMES.length], skin: null });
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

  function matchStartPayload(room) {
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

  function sendError(conn, msg) {
    send(conn, { t: 'error', msg });
  }

  function sendAuthOk(conn, player) {
    send(conn, {
      t: 'authOk',
      profile: publicProfile(player),
      token: conn.token,
      friends: friendsList(player),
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
      send(conn, matchStartPayload(room)); // volta pra partida com o tempo decorrido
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
    const account = {
      id: crypto.randomUUID(),
      code: newPlayerCode(),
      name,
      pinSalt: null,
      pinHash: null,
      tokenHashes: [],
      friends: [],
      stats: emptyStats(),
      guest: false,
      createdAt: Date.now(),
    };
    if (hasPin) {
      account.pinSalt = crypto.randomBytes(16).toString('hex');
      account.pinHash = hashPin(String(msg.pin), account.pinSalt);
    }
    indexAccount(account);
    const token = issueToken(account); // também salva o data.json
    completeAuth(conn, account, token);
  }

  function handleLogin(conn, msg) {
    const name = sanitizeName(msg.name);
    const account = name ? accountsByName.get(name.toLowerCase()) : null;
    if (!account || !verifyPin(msg.pin, account)) {
      return sendError(conn, 'Nome ou PIN incorretos.');
    }
    const token = issueToken(account);
    completeAuth(conn, account, token);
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
    guestsById.set(guest.id, guest);
    guestsByCode.set(guest.code, guest);
    const token = issueToken(guest); // sessão efêmera: nada vai pro data.json
    completeAuth(conn, guest, token);
  }

  function handleAuth(conn, msg) {
    if (typeof msg.token !== 'string' || !msg.token) {
      return sendError(conn, 'Sessão expirada, entre de novo.');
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
    if (!player) return sendError(conn, 'Sessão expirada, entre de novo.');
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
    const code = normalizePlayerCode(msg.code);
    const target = code ? accountsByCode.get(code) || guestsByCode.get(code) : null;
    if (!target) return sendError(conn, 'Código de jogador não encontrado.');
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

  // ----- matchmaking / salas (controle) -----

  function handleQueue(conn, msg) {
    const player = getPlayer(conn.playerId);
    const skin = sanitizeSkin(msg.skin);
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
      if (room.state === 'playing') send(conn, matchStartPayload(room));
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
      send(conn, matchStartPayload(room));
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
      const position = clamp(Math.round(finiteNumber(msg.position) ?? TOTAL_PLAYERS), 1, TOTAL_PLAYERS);
      const kills = clamp(Math.round(finiteNumber(msg.kills) ?? 0), 0, 99);
      const won = !!msg.won;
      player.stats.matches += 1;
      if (won) player.stats.wins += 1;
      player.stats.kills += kills;
      if (player.stats.best === 0 || position < player.stats.best) player.stats.best = position;
      if (won && room.state === 'playing') room.state = 'ended';
      if (!player.guest) saveData();
    }
    sendAuthOk(conn, player);
  }

  function handleGameplay(conn, msg) {
    const player = getPlayer(conn.playerId);
    if (msg.t === 'result') return handleResult(conn, msg);
    const room = playingRoom(conn);
    if (!room) return; // relay só dentro de sala em partida

    switch (msg.t) {
      case 'state': {
        const s = cleanState(msg.s);
        if (s) broadcastToRoom(room, { t: 'state', id: player.id, s }, player.id);
        break;
      }
      case 'shot': {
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
        const dmg = clampDamage(msg.dmg);
        if (dmg === null || typeof msg.targetId !== 'string') break;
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
        const dmg = clampDamage(msg.dmg);
        if (dmg === null || !validBotIndex(room, msg.bot)) break;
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

  // ----- despacho de mensagens -----

  const RATE_LIMITS = { state: 20, hit: 15, shot: 20, botState: 8, ping: 5, chat: 3 }; // por segundo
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
      case 'auth': {
        if (!authRateOk(conn)) return sendError(conn, 'Muitas tentativas, espere um pouco.');
        if (msg.t === 'register') return handleRegister(conn, msg);
        if (msg.t === 'login') return handleLogin(conn, msg);
        if (msg.t === 'guest') return handleGuest(conn, msg);
        return handleAuth(conn, msg);
      }
      default:
        break;
    }

    if (!conn.playerId) return sendError(conn, 'Faça login primeiro.');

    switch (msg.t) {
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
  }, 30_000);
  if (heartbeat.unref) heartbeat.unref();

  function listen(port, host = '0.0.0.0') {
    if (port === undefined) port = process.env.PORT !== undefined ? Number(process.env.PORT) : 8080;
    return new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        const address = httpServer.address();
        const actualPort = address && typeof address === 'object' ? address.port : port;
        if (options.log !== false) {
          console.log('🏝️  Ilha Laranja 3.0 — servidor no ar!');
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
