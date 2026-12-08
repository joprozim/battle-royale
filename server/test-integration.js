'use strict';

// Teste de integração do servidor do Ilha Laranja 3.0.
// Sobe o servidor de verdade (processo separado, porta efêmera, data.json
// temporário) e joga o fluxo com 3 clientes WebSocket:
// registrar 2 contas + login + convidado, amigo por código, queue na mesma
// sala, terceiro entra pelo código, bots preenchem, host dá startNow,
// matchStart igual pra todos, relays (state/shot/hit/botHit/botState/...),
// morte, desconectar e reconectar com token voltando pra sala, resultado
// contando 1x só e sala encerrada recusando entrada.
//
// Rodar: npm install && node test-integration.js   (ou: npm test)

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');

let checks = 0;
function check(condition, message) {
  checks += 1;
  assert.ok(condition, message);
  console.log(`  ✓ ${message}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Client {
  constructor(label, url) {
    this.label = label;
    this.messages = [];
    this.waiters = [];
    this.ws = new WebSocket(url);
    this.ws.on('message', (data) => {
      const msg = JSON.parse(data.toString('utf8'));
      this.messages.push(msg);
      this.waiters = this.waiters.filter((waiter) => !waiter.tryResolve(msg));
    });
  }

  static async connect(label, url) {
    const client = new Client(label, url);
    await new Promise((resolve, reject) => {
      client.ws.once('open', resolve);
      client.ws.once('error', reject);
    });
    return client;
  }

  send(msg) {
    this.ws.send(JSON.stringify(msg));
  }

  waitFor(predicate, description, timeoutMs = 10_000) {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const waiter = {
        tryResolve: (msg) => {
          if (!predicate(msg)) return false;
          clearTimeout(timer);
          resolve(msg);
          return true;
        },
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error(`${this.label}: tempo esgotado esperando ${description}. Recebido: ${JSON.stringify(this.messages.map((m) => m.t))}`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  count(predicate) {
    return this.messages.filter(predicate).length;
  }

  async close() {
    if (this.ws.readyState === WebSocket.CLOSED) return;
    const closed = new Promise((resolve) => this.ws.once('close', resolve));
    this.ws.close();
    await Promise.race([closed, sleep(1000)]);
    try { this.ws.terminate(); } catch { /* já fechou */ }
  }
}

async function startServer(dataFile) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: __dirname,
    env: { ...process.env, PORT: '0', DATA_FILE: dataFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`servidor não subiu. stdout=${stdout} stderr=${stderr}`)), 10_000);
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      const match = stdout.match(/ws:\/\/localhost:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`servidor saiu com código ${code}. stdout=${stdout} stderr=${stderr}`));
    });
  });
  return { child, port };
}

async function main() {
  const startedAt = Date.now();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ilha-laranja-test-'));
  const dataFile = path.join(tmpDir, 'data.json');
  const { child, port } = await startServer(dataFile);
  const url = `ws://127.0.0.1:${port}`;
  const clients = [];
  const connect = async (label) => {
    const client = await Client.connect(label, url);
    clients.push(client);
    return client;
  };

  try {
    console.log(`Servidor de teste em ${url} (data temporário em ${dataFile})`);

    console.log('Health HTTP:');
    const health = await (await fetch(`http://127.0.0.1:${port}/`)).json();
    check(health.ok === true && health.game === 'ilha-laranja', 'GET / responde {ok:true, game:"ilha-laranja"}');
    check(health.rooms === 0 && health.players === 0, 'health começa com 0 salas e 0 jogadores');

    console.log('Contas: registrar 2 + login + convidado:');
    let ana = await connect('Ana');
    ana.send({ t: 'register', name: 'AnaTeste', pin: '1234' });
    const anaAuth = await ana.waitFor((m) => m.t === 'authOk', 'authOk da Ana');
    check(/^IL-[A-Z0-9]{6}$/.test(anaAuth.profile.code), `Ana ganhou código de jogador ${anaAuth.profile.code}`);
    check(anaAuth.profile.level === 1 && anaAuth.profile.guest === false, 'Ana nível 1, conta registrada');
    check(typeof anaAuth.token === 'string' && anaAuth.token.length >= 20, 'Ana recebeu token de sessão');
    const anaId = anaAuth.profile.id;

    const beto = await connect('Beto');
    beto.send({ t: 'register', name: 'BetoTeste', pin: '5678' });
    const betoAuth = await beto.waitFor((m) => m.t === 'authOk', 'authOk do Beto');
    const betoId = betoAuth.profile.id;
    const betoToken = betoAuth.token;
    check(betoAuth.profile.code !== anaAuth.profile.code, 'códigos de jogador são únicos');

    // Login de verdade: fecha o socket da Ana e entra com nome+PIN.
    await ana.close();
    await sleep(250);
    ana = await connect('Ana (login)');
    ana.send({ t: 'login', name: 'anatestE', pin: '1234' }); // nome é case-insensitive
    const anaLogin = await ana.waitFor((m) => m.t === 'authOk', 'authOk do login da Ana');
    check(anaLogin.profile.id === anaId, 'login com nome+PIN voltou na mesma conta');

    console.log('5.1 save seguro: migração/merge com tetos + economia validada:');
    check(anaLogin.needSave === true && anaLogin.save === null, 'conta antiga sem save pede migração (needSave)');
    ana.send({ t: 'saveMigrate', save: {
      moedas: 999999999, owned: ['laranja', 'fenix', 'hack_inventado'], equipada: 'fenix',
      pass: { owned: true, xp: 999999, claimed: [10] },
      natal: { presentes: 150, skinResgatada: false, totalColetados: 150 },
    } });
    const anaSave = await ana.waitFor((m) => m.t === 'saveSync', 'saveSync da migração');
    check(anaSave.save.moedas === 3000000, 'moedas migradas com teto anti-hack (3.000.000)');
    check(!anaSave.save.owned.includes('hack_inventado') && anaSave.save.owned.includes('fenix'), 'skin inventada filtrada na migração');
    check(anaSave.save.pass.xp === 250000, 'XP do passe com teto na migração');
    ana.send({ t: 'saveMigrate', save: { moedas: 1, owned: ['laranja'], equipada: 'laranja' } });
    const anaSave2 = await ana.waitFor((m) => m.t === 'saveSync' && m.merged === true && m.save.moedas === 3000000, 'merge sem reduzir');
    check(!!anaSave2 && anaSave2.save.owned.includes('fenix'), 'merge com save menor NÃO apaga/reduz o backup (maior/melhor dos dois)');
    ana.send({ t: 'buySkin', id: 'mech' });
    const anaBuy = await ana.waitFor((m) => m.t === 'saveSync' && m.save.owned.includes('mech'), 'compra da Mech');
    check(anaBuy.save.moedas === 3000000 - 340000 && anaBuy.save.equipada === 'mech', 'compra validada no servidor (preço da tabela, saldo debitado)');
    ana.send({ t: 'claimPass', level: 25 });
    const anaPass = await ana.waitFor((m) => m.t === 'saveSync' && m.save.owned.includes('passe_elfo'), 'resgate passe Nv.25');
    check(anaPass.save.pass.claimed.includes(25), 'recompensa do passe resgatada no servidor');
    ana.send({ t: 'claimNatal', force: true });
    const anaNatal = await ana.waitFor((m) => m.t === 'saveSync' && m.save.owned.includes('noel_lendario'), 'resgate Natal');
    check(anaNatal.save.natal.skinResgatada === true, 'skin de Natal resgatada com presentes do servidor');
    // 5.1: aparelho com save maior restaura backup (servidor "resetado")
    ana.send({ t: 'saveMerge', save: { moedas: 10, owned: ['laranja', 'ninja'], equipada: 'ninja', natal: { presentes: 999, skinResgatada: true, totalColetados: 999 } } });
    const anaMerge = await ana.waitFor((m) => m.t === 'saveSync' && m.merged === true && m.save.owned.includes('ninja'), 'merge restaura do aparelho');
    check(anaMerge.save.moedas >= 3000000 - 340000 && anaMerge.save.owned.includes('mech') && anaMerge.save.natal.presentes === 999,
      'merge pega o maior/melhor: moedas/skins do servidor + skin/presentes do aparelho');

    const caio = await connect('Caio');
    caio.send({ t: 'guest', name: 'CaioTeste' });
    const caioAuth = await caio.waitFor((m) => m.t === 'authOk', 'authOk do convidado');
    const caioId = caioAuth.profile.id;
    check(caioAuth.profile.guest === true && /^IL-/.test(caioAuth.profile.code), 'convidado tem sessão efêmera com código');

    console.log('Amigos por código:');
    ana.send({ t: 'friendAdd', code: betoAuth.profile.code });
    const anaFriends = await ana.waitFor(
      (m) => m.t === 'friends' && m.list.some((f) => f.id === betoId),
      'lista de amigos da Ana com o Beto',
    );
    check(anaFriends.list.find((f) => f.id === betoId).online === true, 'Beto aparece online para a Ana');
    const betoFriends = await beto.waitFor(
      (m) => m.t === 'friends' && m.list.some((f) => f.id === anaId),
      'lista de amigos do Beto com a Ana',
    );
    check(betoFriends.list.some((f) => f.id === anaId), 'amizade é mútua (Beto também vê a Ana)');

    console.log('5.0 party: convidar amigo pro grupo do lobby:');
    ana.send({ t: 'partyInvite', friendId: betoId });
    const partyInv = await beto.waitFor((m) => m.t === 'partyInvited', 'convite de party');
    check(partyInv.fromId === anaId, 'amigo recebeu convite de party');
    beto.send({ t: 'partyAccept', fromId: anaId });
    const partyMsg = await ana.waitFor((m) => m.t === 'party' && m.party && m.party.members.length === 2, 'party com 2');
    check(partyMsg.party.leaderId === anaId, 'Ana é a líder do grupo');
    beto.send({ t: 'queue', skin: 'praia' });
    const leaderErr = await beto.waitFor((m) => m.t === 'error' && /líder/.test(m.msg), 'não-líder não procura sozinho');
    check(!!leaderErr, 'não-líder não procura partida sozinho (grupo junto)');
    beto.send({ t: 'partyLeave' });
    await ana.waitFor((m) => m.t === 'party' && m.party && m.party.members.length === 1, 'party após sair');
    ana.send({ t: 'partyLeave' });
    await sleep(200);
    check(true, 'sair do grupo funciona');

    console.log('Matchmaking: queue dos dois na mesma sala, terceiro pelo código:');
    ana.send({ t: 'queue', skin: 'noel' });
    const anaRoom = await ana.waitFor((m) => m.t === 'room', 'sala da Ana');
    const roomCode = anaRoom.room.code;
    check(roomCode.length === 5, `sala criada com código curto ${roomCode}`);
    check(anaRoom.room.hostId === anaId && anaRoom.room.humans === 1, 'Ana é a host da sala nova');
    check(anaRoom.room.slots[0].skin === 'noel', 'skin da Ana guardada no slot');

    ana.send({ t: 'invite', friendId: betoId });
    const invited = await beto.waitFor((m) => m.t === 'invited', 'convite pro Beto');
    check(invited.roomCode === roomCode && invited.fromName === 'AnaTeste', 'amigo online recebeu convite com o código da sala');

    beto.send({ t: 'queue', skin: 'praia' });
    const betoRoom = await beto.waitFor((m) => m.t === 'room' && m.room.humans === 2, 'sala do Beto com 2 humanos');
    check(betoRoom.room.code === roomCode, 'queue do Beto caiu na MESMA sala da Ana');

    caio.send({ t: 'joinRoom', code: roomCode, skin: 'samurai' });
    const caioRoom = await caio.waitFor((m) => m.t === 'room' && m.room.humans === 3, 'sala do Caio com 3 humanos');
    check(caioRoom.room.code === roomCode, 'terceiro entrou pelo código da sala');

    console.log('Bots preenchendo a ilha de espera:');
    const filled = await ana.waitFor(
      (m) => m.t === 'room' && m.room.bots >= 3,
      'bots entrando aos poucos',
      8_000,
    );
    check(filled.room.slots.length === filled.room.humans + filled.room.bots, `slots = humanos + bots (${filled.room.humans}+${filled.room.bots})`);
    check(filled.room.total === 100, 'total da sala é 100');
    const botSlot = filled.room.slots.find((s) => s.kind === 'bot');
    check(botSlot && typeof botSlot.name === 'string' && botSlot.name.length > 0, `bot tem nome pt-BR (${botSlot && botSlot.name})`);

    beto.send({ t: 'startNow' });
    const notHost = await beto.waitFor((m) => m.t === 'error' && /host/i.test(m.msg), 'erro de startNow de não-host');
    check(/host/i.test(notHost.msg), 'só o host pode dar startNow');

    console.log('Host dá startNow: countdown 3s e matchStart igual pra todos:');
    ana.send({ t: 'startNow' });
    const countdown = await ana.waitFor(
      (m) => m.t === 'room' && m.room.state === 'countdown',
      'countdown da sala',
    );
    check(countdown.room.countdown >= 1 && countdown.room.countdown <= 3, `countdown de ${countdown.room.countdown}s`);
    check(countdown.room.bots === 97 && countdown.room.slots.length === 100, 'bots completaram até 100 na hora do start');

    const [anaStart, betoStart, caioStart] = await Promise.all([
      ana.waitFor((m) => m.t === 'matchStart', 'matchStart da Ana', 8_000),
      beto.waitFor((m) => m.t === 'matchStart', 'matchStart do Beto', 8_000),
      caio.waitFor((m) => m.t === 'matchStart', 'matchStart do Caio', 8_000),
    ]);
    check(anaStart.seed === betoStart.seed && betoStart.seed === caioStart.seed, `seed igual pra todos (${anaStart.seed})`);
    check(anaStart.roster.length === 3, 'roster com os 3 humanos');
    check(anaStart.hostId === anaId && anaStart.roomCode === roomCode, 'matchStart traz host e código da sala');
    check(anaStart.roster.find((r) => r.id === anaId).skin === 'noel', 'skin vai no roster');
    check(Array.isArray(anaStart.botNames) && anaStart.botNames.length === 97, `matchStart traz botNames com 97 nomes (${anaStart.botNames[0]}, ${anaStart.botNames[1]}, ...)`);
    check(JSON.stringify(anaStart.botNames) === JSON.stringify(caioStart.botNames), 'botNames iguais pra todos');

    caio.send({ t: 'ping' });
    await caio.waitFor((m) => m.t === 'pong', 'pong do Caio');
    check(true, 'ping responde pong');

    console.log('Relay dentro da partida:');
    beto.send({
      t: 'state',
      s: { x: 5000, y: 999, z: 0, yaw: 1.5, hp: 250, shield: 40, weapon: 'fuzil', crouch: false, drop: true, alive: true, veh: null },
    });
    const stateAtAna = await ana.waitFor((m) => m.t === 'state' && m.id === betoId, 'state do Beto na Ana');
    await caio.waitFor((m) => m.t === 'state' && m.id === betoId, 'state do Beto no Caio');
    check(stateAtAna.s.x === 820 && stateAtAna.s.y === 170 && stateAtAna.s.hp === 100, 'state validado/clampado (raio 820, y 170, hp 100)');
    await sleep(300);
    check(beto.count((m) => m.t === 'state' && m.id === betoId) === 0, 'state não ecoa pro próprio remetente');

    ana.send({ t: 'shot', to: [10, 2, 10], weapon: 'fuzil', bot: 7 });
    const botShot = await beto.waitFor((m) => m.t === 'shot' && m.bot === 7, 'tiro de bot do host');
    check(botShot.id === anaId && botShot.weapon === 'fuzil', 'shot do host preserva o campo bot (índice 7)');
    beto.send({ t: 'shot', to: [0, 1, 0], weapon: 'pistola' });
    const humanShot = await ana.waitFor((m) => m.t === 'shot' && m.id === betoId, 'tiro humano do Beto');
    check(humanShot.bot === undefined, 'shot humano não ganha campo bot');

    console.log('5.0 anti-hack: teleporte e cadência:');
    beto.send({ t: 'state', s: { x: 100, y: 1, z: 0, yaw: 0, hp: 90, shield: 0, weapon: 'pistola', drop: 'landed', alive: true, veh: -1 } });
    await sleep(120);
    beto.send({ t: 'state', s: { x: 100, y: 1, z: 0, yaw: 0, hp: 77, shield: 0, weapon: 'pistola', drop: 'landed', alive: true, veh: -1 } });
    const clampedState = await ana.waitFor((m) => m.t === 'state' && m.id === betoId && m.s.hp === 77, 'state clampado');
    check(clampedState.s.x > 700, `teleporte negado: posição relayada clampada (x=${clampedState.s.x}, tentou ir pra 100)`);
    beto.send({ t: 'shot', to: [0, 1, 0], weapon: 'sniper' });
    await sleep(60);
    beto.send({ t: 'shot', to: [0, 1, 0], weapon: 'sniper' });
    await sleep(350);
    check(ana.count((m) => m.t === 'shot' && m.id === betoId && m.weapon === 'sniper') === 1, 'cadência: 2º tiro de sniper rápido demais foi descartado');

    ana.send({ t: 'hit', targetId: betoId, dmg: 999, head: true, weapon: 'sniper' });
    const hit = await beto.waitFor((m) => m.t === 'hit', 'hit na vítima');
    check(hit.fromId === anaId && hit.dmg === 87 && hit.head === true, 'hit chega só na vítima, dano com teto da arma (sniper 52 x1.45 x1.12 +2 = 87)');
    await sleep(300);
    check(caio.count((m) => m.t === 'hit') === 0, 'terceiro não recebe o hit');

    beto.send({ t: 'botHit', bot: 0, dmg: 30, head: false });
    const botHit = await ana.waitFor((m) => m.t === 'botHit', 'botHit no host');
    check(botHit.bot === 0 && botHit.fromId === betoId && botHit.dmg === 30, 'botHit chega no host');
    await sleep(300);
    check(caio.count((m) => m.t === 'botHit') === 0 && beto.count((m) => m.t === 'botHit') === 0, 'botHit NÃO chega nos outros (só host)');

    ana.send({ t: 'botState', bots: [[0, 10, 1, 20, 100], [1, -5, 1, 8, 80]], zone: { x: 0, z: 0, r: 500 }, matchTime: 42 });
    const botState = await beto.waitFor((m) => m.t === 'botState' && m.matchTime === 42, 'botState do host');
    await caio.waitFor((m) => m.t === 'botState' && m.matchTime === 42, 'botState no Caio');
    check(botState.bots.length === 2 && botState.zone.r === 500, 'botState do host é relayado pros outros');
    beto.send({ t: 'botState', bots: [], zone: null, matchTime: 999 });
    await sleep(300);
    check(ana.count((m) => m.t === 'botState' && m.matchTime === 999) === 0, 'botState de não-host é ignorado');

    ana.send({ t: 'dmg', targetId: betoId, dmg: 25, fromName: anaStart.botNames[0], head: false });
    const dmg = await beto.waitFor((m) => m.t === 'dmg', 'dano de bot no Beto');
    check(dmg.dmg === 25 && dmg.fromName === anaStart.botNames[0], 'dmg (bot machucou humano) só do host, direto na vítima');

    ana.send({ t: 'botDeath', bot: 1, killerName: 'AnaTeste' });
    await beto.waitFor((m) => m.t === 'botDeath' && m.bot === 1, 'botDeath relayado');
    check(true, 'botDeath do host é relayado');

    beto.send({ t: 'loot', id: 'loot-1' });
    await ana.waitFor((m) => m.t === 'loot' && m.id === 'loot-1', 'loot relayado');
    caio.send({ t: 'barrier', x: 5, y: 1, z: 5, yaw: 0.5 });
    await ana.waitFor((m) => m.t === 'barrier' && m.fromId === caioId, 'barrier relayada');
    caio.send({ t: 'smoke', x: 6, y: 1, z: 6 });
    await ana.waitFor((m) => m.t === 'smoke' && m.fromId === caioId, 'smoke relayada');
    check(true, 'loot, barrier e smoke são relayados na sala');
    // 3.3: ping contextual + chat rápido (frase pronta por índice)
    caio.send({ t: 'ping', kind: 'inimigo', x: 10, y: 1, z: -20 });
    const pingMsg = await ana.waitFor((m) => m.t === 'ping', 'ping relayado');
    check(pingMsg.kind === 'inimigo' && pingMsg.id === caioId, 'ping relayado com tipo e autor');
    caio.send({ t: 'chat', phrase: 2 });
    const chatMsg = await ana.waitFor((m) => m.t === 'chat', 'chat relayado');
    check(chatMsg.phrase === 2 && chatMsg.fromName, 'chat rápido relayado com nome');

    caio.send({ t: 'death', killerId: anaId, killerName: 'AnaTeste', head: true });
    const death = await ana.waitFor((m) => m.t === 'death' && m.id === caioId, 'morte do Caio');
    await beto.waitFor((m) => m.t === 'death' && m.id === caioId, 'morte do Caio no Beto');
    check(death.killerName === 'AnaTeste' && death.head === true, 'death da vítima é relayada pros outros');

    console.log('Desconectar e reconectar com token volta pra sala:');
    await beto.close();
    await sleep(400);
    const betoBack = await connect('Beto (reconexão)');
    betoBack.send({ t: 'auth', token: betoToken });
    const betoReAuth = await betoBack.waitFor((m) => m.t === 'authOk', 'authOk da reconexão');
    check(betoReAuth.profile.id === betoId, 'token reconecta na mesma conta');
    const betoReStart = await betoBack.waitFor((m) => m.t === 'matchStart', 'matchStart da reconexão');
    check(betoReStart.seed === anaStart.seed && betoReStart.roomCode === roomCode, 'reconexão volta pra mesma sala/partida');
    check(betoReStart.elapsed > 0, `matchStart da reconexão traz elapsed (${betoReStart.elapsed}s)`);
    check(betoReStart.deadHumans.includes(caioId), 'reconexão sabe quem já morreu (deadHumans)');
    check(betoReStart.deadBots.includes(1), 'reconexão sabe dos bots mortos (deadBots)');
    check(betoReStart.takenLoot.includes('loot-1'), 'reconexão sabe do loot pego (takenLoot)');
    check(betoReStart.botNames.length === 97 && betoReStart.botNames[0] === anaStart.botNames[0], 'reconexão recebe os mesmos botNames');
    check(betoReStart.you && betoReStart.you.hp === 77 && betoReStart.you.drop === 'landed' && betoReStart.you.x > 700, '5.3 reconexão traz posição/HP guardados (you) pra voltar onde estava');
    check(betoReStart.youDead === false, '5.3 reconexão sabe que você não morreu (youDead=false)');

    betoBack.send({
      t: 'state',
      s: { x: 1, y: 1, z: 1, yaw: 0, hp: 55, shield: 0, weapon: 'pistola', crouch: true, drop: false, alive: true, veh: null },
    });
    await ana.waitFor((m) => m.t === 'state' && m.id === betoId && m.s.hp === 55, 'state do Beto reconectado');
    check(true, 'jogador reconectado volta a relayar state na sala');

    console.log('Resultado conta 1x por partida e encerra a sala:');
    betoBack.send({ t: 'result', position: 2, kills: 3, won: false });
    const betoResult = await betoBack.waitFor(
      (m) => m.t === 'authOk' && m.profile.stats.matches === 1,
      'stats do Beto após resultado',
    );
    check(betoResult.profile.stats.kills === 3 && betoResult.profile.stats.best === 2, 'stats atualizadas (1 partida, 3 kills, melhor posição 2)');
    betoBack.send({ t: 'result', position: 1, kills: 99, won: true });
    await sleep(400);
    const betoStats = betoBack.messages.filter((m) => m.t === 'authOk').at(-1).profile.stats;
    check(betoStats.matches === 1 && betoStats.kills === 3 && betoStats.wins === 0, 'segundo result na mesma partida NÃO conta de novo');

    ana.send({ t: 'result', position: 1, kills: 5, won: true });
    const anaResult = await ana.waitFor(
      (m) => m.t === 'authOk' && m.profile.stats.wins === 1,
      'vitória da Ana',
    );
    check(anaResult.profile.stats.matches === 1 && anaResult.profile.stats.best === 1, 'vitória registrada nas stats da Ana');

    console.log('5.0 recompensa calculada no servidor + compra sem saldo + solo:');
    const betoSave = betoBack.messages.filter((m) => m.t === 'saveSync').at(-1);
    check(betoSave && betoSave.save.moedas === 9250, `recompensa online no servidor: 3000 + 6250 = ${betoSave && betoSave.save.moedas}`);
    betoBack.send({ t: 'buySkin', id: 'praia' });
    const noCoins = await betoBack.waitFor((m) => m.t === 'error' && /Faltam/.test(m.msg), 'compra sem saldo');
    check(!!noCoins, 'compra sem saldo recusada pelo servidor');
    betoBack.send({ t: 'soloResult', position: 1, kills: 0, seconds: 600, dano: 0, tiros: 0, acertos: 0 });
    const betoSolo = await betoBack.waitFor((m) => m.t === 'saveSync' && m.reward && m.reward.rewardCoins === 10200, 'recompensa solo');
    check(betoSolo.save.moedas === 19450, 'resultado solo creditado pelo servidor (fórmula dele)');
    betoBack.send({ t: 'soloResult', position: 1, kills: 99, seconds: 600 });
    const farmErr = await betoBack.waitFor((m) => m.t === 'error' && /muito rápido/.test(m.msg), 'anti-farm solo');
    check(!!farmErr, 'anti-farm: resultado solo repetido rápido é recusado');
    betoBack.send({ t: 'buySkin', id: 'praia' });
    const betoBuy = await betoBack.waitFor((m) => m.t === 'saveSync' && m.save.owned.includes('praia'), 'compra Praia');
    check(betoBuy.save.moedas === 19450 - 12000, 'compra com saldo do servidor debitou certo');
    betoBack.send({ t: 'claimMission', id: 'd_abates' });
    const missionErr = await betoBack.waitFor((m) => m.t === 'error' && /Missão/.test(m.msg), 'missão incompleta');
    check(!!missionErr, 'resgate de missão incompleta recusado pelo servidor');

    const duda = await connect('Duda');
    duda.send({ t: 'guest', name: 'DudaTeste' });
    await duda.waitFor((m) => m.t === 'authOk', 'authOk da Duda');
    duda.send({ t: 'joinRoom', code: roomCode });
    const endedError = await duda.waitFor((m) => m.t === 'error', 'erro ao entrar em sala encerrada');
    check(/terminou/.test(endedError.msg), `sala encerrada recusa entrada ("${endedError.msg}")`);

    console.log('5.0 party procura junto + ilha de espera (waitState):');
    duda.send({ t: 'friendAdd', code: caioAuth.profile.code });
    await duda.waitFor((m) => m.t === 'friends' && m.list.some((f) => f.id === caioId), 'Duda amiga do Caio');
    duda.send({ t: 'partyInvite', friendId: caioId });
    await caio.waitFor((m) => m.t === 'partyInvited', 'Caio convidado pra party');
    caio.send({ t: 'partyAccept', fromId: duda.messages.find((m) => m.t === 'authOk').profile.id });
    await duda.waitFor((m) => m.t === 'party' && m.party && m.party.members.length === 2, 'party Duda+Caio');
    duda.send({ t: 'queue', skin: 'laranja' });
    const dudaRoom = await duda.waitFor((m) => m.t === 'room' && m.room.humans === 2, 'sala da party');
    const caioRoom2 = await caio.waitFor((m) => m.t === 'room' && m.room.code === dudaRoom.room.code, 'Caio na mesma sala da party');
    check(caioRoom2.room.humans === 2, 'líder procurou e o grupo caiu JUNTO na ilha de espera');
    check(dudaRoom.room.slots.every((sl) => typeof sl.x === 'number' && typeof sl.z === 'number'), 'slots da espera trazem posição 3D (humanos e bots)');
    duda.send({ t: 'waitState', x: 24, z: 0, yaw: 1 });
    const waitRelay = await caio.waitFor((m) => m.t === 'waitState', 'waitState relayado');
    check(Math.hypot(waitRelay.x, waitRelay.z) < 10, `waitState com anti-teleporte (relayado x=${waitRelay.x})`);
    duda.send({ t: 'leaveRoom' });
    caio.send({ t: 'leaveRoom' });
    await sleep(300);


    console.log('5.2 amigo por nome + admin/dono:');
    duda.send({ t: 'friendAdd', code: 'AnaTeste' });
    const dudaFriendsByName = await duda.waitFor((m) => m.t === 'friends' && m.list.some((f) => f.name === 'AnaTeste'), 'amigo por nome');
    check(!!dudaFriendsByName, 'adicionar amigo pelo NOME funciona (além do ID)');
    duda.send({ t: 'adminCmd', cmd: 'give', target: 'eu', moedas: 999999 });
    const adminDenied = await duda.waitFor((m) => m.t === 'error' && /recusado/.test(m.msg), 'admin recusado sem código');
    check(!!adminDenied, 'adminCmd sem código do dono é RECUSADO pelo servidor');
    ana.send({ t: 'adminStatus' });
    const st0 = await ana.waitFor((m) => m.t === 'adminStatus', 'adminStatus inicial');
    check(st0.hasOwner === false && st0.isAdmin === false, 'servidor novo: nenhum dono definido');
    ana.send({ t: 'adminSetup', code: 'dono-teste-123' });
    const st1 = await ana.waitFor((m) => m.t === 'adminStatus' && m.isAdmin === true, 'dono definido');
    check(st1.hasOwner === true, 'primeira vez: dono define o código e vira admin');
    caio.send({ t: 'adminLogin', code: 'errado-errado' });
    const wrongCode = await caio.waitFor((m) => m.t === 'error' && /incorreto/.test(m.msg), 'código errado');
    check(!!wrongCode, 'código do dono errado é recusado');
    caio.send({ t: 'adminLogin', code: 'dono-teste-123' });
    await caio.waitFor((m) => m.t === 'adminStatus' && m.isAdmin === true, 'login admin');
    check(true, 'código do dono correto desbloqueia admin');
    caio.send({ t: 'adminLogout' });
    ana.send({ t: 'adminCmd', cmd: 'give', target: 'BetoTeste', moedas: 5000, presentes: 7, xp: 100 });
    const grant = await betoBack.waitFor((m) => m.t === 'adminGrant' && m.moedas === 5000, 'adminGrant pro Beto');
    check(grant.presentes === 7 && grant.xp === 100, 'admin deu moedas/presentes/XP por nome');
    ana.send({ t: 'adminCmd', cmd: 'announce', text: 'Evento no servidor!' });
    const ann = await duda.waitFor((m) => m.t === 'announce' && /Evento/.test(m.text), 'anúncio global');
    check(!!ann, 'anúncio global chega pra todo mundo online');
    ana.send({ t: 'adminCmd', cmd: 'list' });
    const lst = await ana.waitFor((m) => m.t === 'adminResult' && Array.isArray(m.players), 'lista admin');
    check(lst.players.length >= 4 && lst.players.every((pl) => /^IL-/.test(pl.code)), 'lista de jogadores online com ID IL-XXXXXX');
    ana.send({ t: 'adminCmd', cmd: 'heal' });
    const exec = await ana.waitFor((m) => m.t === 'adminExec' && m.cmd === 'heal', 'adminExec autorizado');
    check(!!exec, 'comando de gameplay autorizado volta como adminExec');
    ana.send({ t: 'adminCmd', cmd: 'kick', target: 'DudaTeste' });
    await ana.waitFor((m) => m.t === 'adminResult' && /expulso/.test(m.msg), 'kick da Duda');
    await sleep(300);
    check(true, 'kick por nome expulsou o jogador');

    console.log('5.4 coroa só do dono + login persistente:');
    check(st0.isOwner === false, 'antes de definir: isOwner=false');
    check(st1.isOwner === true, 'conta que definiu o código: isOwner=true (só ela vê o 👑)');
    caio.send({ t: 'adminStatus' });
    const stDuda = await caio.waitFor((m) => m.t === 'adminStatus' && m.hasOwner === true && m.isAdmin === false, 'adminStatus do Caio');
    check(stDuda.isOwner === false && stDuda.isAdmin === false, 'jogador normal: hasOwner=true mas isOwner=false (nem vê o 👑)');
    // Conta nova com segredo do aparelho + ID restaurado (pós-reset)
    let eva = await connect('Eva (aparelho)');
    eva.send({ t: 'register', name: 'EvaTeste', pin: '9999', deviceSecret: 'segredo-aparelho-eva-123456', restoreCode: 'IL-EVA123' });
    const evaAuth = await eva.waitFor((m) => m.t === 'authOk', 'authOk da Eva');
    check(evaAuth.profile.code === 'IL-EVA123', 'restoreCode livre é honrado (mesmo ID após reset do servidor)');
    check(evaAuth.isOwner === false && evaAuth.hasOwner === true, 'authOk traz isOwner/hasOwner pra esconder o 👑');
    const evaToken = evaAuth.token;
    await eva.close();
    // Token inválido -> erro com código session_expired (cliente restaura)
    let evaBad = await connect('Eva (token morto)');
    evaBad.send({ t: 'auth', token: 'token-que-nao-existe-1234567890' });
    const expired = await evaBad.waitFor((m) => m.t === 'error', 'sessão expirada');
    check(expired.code === 'session_expired', 'token morto devolve code=session_expired');
    evaBad.send({ t: 'deviceLogin', name: 'EvaTeste', restoreCode: 'IL-EVA123', deviceSecret: 'segredo-errado-123456789' });
    const devWrong = await evaBad.waitFor((m) => m.t === 'error' && m.code === 'session_expired', 'deviceLogin errado');
    check(!!devWrong, 'segredo do aparelho errado é recusado');
    await evaBad.close();
    // Restauração silenciosa pelo aparelho: mesma conta, mesmo ID
    eva = await connect('Eva (restaurada)');
    eva.send({ t: 'deviceLogin', name: 'EvaTeste', restoreCode: 'IL-EVA123', deviceSecret: 'segredo-aparelho-eva-123456' });
    const evaBack = await eva.waitFor((m) => m.t === 'authOk', 'deviceLogin da Eva');
    check(evaBack.profile.id === evaAuth.profile.id && evaBack.profile.code === 'IL-EVA123', 'deviceLogin restaura a MESMA conta/ID sem criar conta de novo');
    // Sair da conta invalida o token e esquece o aparelho
    const evaToken2 = evaBack.token;
    eva.send({ t: 'logout' });
    await eva.waitFor((m) => m.t === 'loggedOut', 'logout da Eva');
    await eva.close();
    let evaOut = await connect('Eva (pós-logout)');
    evaOut.send({ t: 'auth', token: evaToken2 });
    const afterLogout = await evaOut.waitFor((m) => m.t === 'error' && m.code === 'session_expired', 'token pós-logout');
    check(!!afterLogout, 'logout invalida o token da sessão');
    await evaOut.close();
    check(!!evaToken, 'token original da Eva existia');

    console.log('Persistência segura no data.json:');
    const rawData = fs.readFileSync(dataFile, 'utf8');
    const data = JSON.parse(rawData);
    check(data.accounts.length === 3, 'data.json tem as 3 contas (convidado não persiste)');
    check(data.accounts.every((a) => a.pinHash && a.pinSalt && !('pin' in a)), 'PIN guardado só como hash scrypt+salt');
    check(!rawData.includes(betoToken) && !rawData.includes(anaLogin.token) && !rawData.includes('segredo-aparelho-eva'), 'token/segredo do aparelho guardados só como hash');
    check(!!data.owner && !!data.owner.hash && !rawData.includes('dono-teste-123'), 'código do dono guardado só como hash scrypt+salt');

    const healthEnd = await (await fetch(`http://127.0.0.1:${port}/`)).json();
    check(healthEnd.rooms === 1 && healthEnd.players === 3, `health final: ${healthEnd.rooms} sala, ${healthEnd.players} jogadores online`);

    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`\n✅ Teste de integração passou: ${checks} verificações em ${seconds}s (sala ${roomCode}, seed ${anaStart.seed}, roster 3, 97 bots).`);
  } finally {
    for (const client of clients) await client.close();
    child.kill('SIGTERM');
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(2000)]);
    try { child.kill('SIGKILL'); } catch { /* já saiu */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`\n❌ Teste de integração falhou após ${checks} verificações:`);
  console.error(err);
  process.exit(1);
});
