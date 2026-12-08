// Ilha Laranja 5.4 — cliente online: conta com save principal NO
// APARELHO (servidor é cópia/backup que nunca apaga nada), amigos+party,
// matchmaking com ilha de espera 3D, convite por link e relay de
// partida via WebSocket. Heartbeat com timeout próprio de pong: se a
// internet cair (Wi-Fi desligado) na espera/partida, congela, tenta
// reconectar ~30s e sai pro lobby — nunca continua jogando offline.
// Servidor oficial no Render embutido: clicar ONLINE já conecta sozinho.
// Termux/outro só pelo "servidor avançado" (server/README-TERMUX.md).
// Solo continua funcionando sem servidor; aqui nada trava o lobby se o
// servidor estiver offline: mensagem clara e volta.
const $ = (id) => document.getElementById(id);
export const OFFICIAL_SERVER = 'wss://ilha-laranja-server-m6wc.onrender.com';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class OnlineClient {
  // hooks: { getSkinId(), onMatchStart(data), onEvent(msg), onLeaveMatch() }
  constructor(hooks) {
    this.hooks = hooks;
    this.ws = null;
    this.connected = false;
    this.connecting = null;
    this.profile = null;
    this.friends = [];
    this.room = null;
    this.inMatch = false;
    this.reconnectTries = 0;
    this.wantReconnect = false;
    this.pendingJoin = null; // código de sala vindo do link de convite
    this.connectFailed = false;
    this.switching = false;
    this.save = null; // 5.0 save da conta vindo do servidor (null = convidado/sem conta)
    this.party = null; // 5.0 grupo de amigos {leaderId, members}
    this.lastMsgAt = 0;
    this.heartbeatTimer = null;
    this.heartbeatMs = 2000; // 5.1 ping a cada 2s
    this.pongTimeoutMs = 6000; // 5.1 sem pong/mensagem há >6s = caiu
    this.connectionLost = false; // caiu durante espera/partida (congelado)
    this.lostDeadline = 0;
    this.intentionalLeave = false;
    this.restoring = false;
    // Endereço salvo manualmente antes (Termux/outro) é respeitado;
    // sem nada salvo, usa o servidor oficial embutido.
    const savedServer = localStorage.getItem('ilha-server') || '';
    this.serverUrl = savedServer || OFFICIAL_SERVER;
    this.customServer = !!savedServer && this.normalizeUrl(savedServer) !== OFFICIAL_SERVER;
    this.token = localStorage.getItem('ilha-token') || '';
    this.savedName = localStorage.getItem('ilha-name') || '';
    // 5.4 login persistente: conta lembrada neste aparelho + segredo do
    // aparelho. Ao abrir o jogo conecta e restaura sozinho; se o Render
    // resetou e a conta sumiu, recria com o mesmo nome/ID sem fricção.
    try { this.savedAccount = JSON.parse(localStorage.getItem('ilha-account') || 'null'); } catch { this.savedAccount = null; }
    this.deviceSecret = localStorage.getItem('ilha-device') || '';
    if (!this.deviceSecret) {
      this.deviceSecret = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem('ilha-device', this.deviceSecret); } catch { /* ignora */ }
    }
    this.isOwner = false;
    this.hasOwner = null;
    this.restoringSession = false;
    // 5.1: Wi-Fi desligado dispara 'offline' na hora (nem espera o pong).
    globalThis.addEventListener?.('offline', () => this.handleNetworkDown());
    globalThis.addEventListener?.('online', () => {
      if (this.connectionLost) this.setStatus('📡 Internet voltou! Reconectando…', true);
    });
    this.bindUI();
    this.readInviteLink();
    this.render();
    // 5.4: já tem conta lembrada? Conecta e restaura o login sozinho ao
    // abrir (sem precisar abrir o painel Online nem criar conta de novo).
    if ((this.token || this.savedAccount?.name || this.savedName) && !localStorage.getItem('ilha-logged-out')) {
      setTimeout(() => { this.restoreSession(); }, 400);
    }
  }

  // ---------- convite por link: ?sala=CODIGO&servidor=wss://... ----------
  readInviteLink() {
    try {
      const q = new URLSearchParams(location.search);
      const sala = q.get('sala');
      const servidor = q.get('servidor');
      if (servidor) this.setServer(servidor);
      if (sala) {
        this.pendingJoin = sala.toUpperCase();
        // Abre direto na tela online e tenta entrar (convidado se preciso).
        setTimeout(() => { this.openPanel(); this.connectAndJoin(); }, 350);
      }
    } catch { /* link estranho: ignora */ }
  }

  inviteLink() {
    if (!this.room) return '';
    const base = location.origin + location.pathname;
    return `${base}?sala=${encodeURIComponent(this.room.code)}&servidor=${encodeURIComponent(this.serverUrl)}`;
  }

  // ---------- conexão ----------
  normalizeUrl(raw) {
    let u = (raw || '').trim();
    if (!u) return '';
    if (!/^wss?:\/\//i.test(u)) {
      // Aceita colar o link https do túnel ou só o IP/host.
      if (/^https:\/\//i.test(u)) u = 'wss://' + u.slice(8);
      else if (/^http:\/\//i.test(u)) u = 'ws://' + u.slice(7);
      else u = (location.protocol === 'https:' && !/^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u) ? 'wss://' : 'ws://') + u;
    }
    return u.replace(/\/+$/, '');
  }

  // Define o servidor: oficial não precisa salvar (fica embutido e pode
  // mudar numa versão futura); endereço manual/convite fica salvo.
  setServer(raw) {
    const url = this.normalizeUrl(raw) || OFFICIAL_SERVER;
    if (url !== this.normalizeUrl(this.serverUrl)) {
      // Troca de servidor: perfil/sala do antigo não valem no novo.
      this.profile = null; this.friends = []; this.room = null; this.inMatch = false;
      if (this.ws) { this.switching = true; try { this.ws.close(); } catch { /* ignora */ } this.ws = null; this.connected = false; }
    }
    this.serverUrl = url;
    this.customServer = url !== OFFICIAL_SERVER;
    if (this.customServer) localStorage.setItem('ilha-server', url);
    else localStorage.removeItem('ilha-server');
    this.connectFailed = false;
    this.render();
    return url;
  }

  failConnect(text) {
    this.connectFailed = true;
    this.setStatus(text, true);
    this.render();
  }

  connect() {
    if (this.connected && this.ws?.readyState === 1) return Promise.resolve(true);
    if (this.connecting) return this.connecting;
    const url = this.normalizeUrl(this.serverUrl) || OFFICIAL_SERVER;
    this.serverUrl = url;
    this.customServer = url !== OFFICIAL_SERVER;
    if (this.customServer) localStorage.setItem('ilha-server', url);
    else localStorage.removeItem('ilha-server');
    this.connectFailed = false;
    const isRender = /\.onrender\.com(?::\d+)?(?:\/|$)/i.test(url);
    this.setStatus(isRender ? '🔌 Conectando… servidor pode demorar ~1min pra acordar.' : '🔌 Conectando no servidor…');
    this.render();
    this.connecting = new Promise((resolve) => {
      let settled = false;
      let ws;
      const done = (ok) => { if (!settled) { settled = true; if (!ws || this.connectingWs === ws) { this.connecting = null; this.connectingWs = null; } resolve(ok); } };
      try { ws = new WebSocket(url); } catch { this.failConnect('❌ Endereço inválido. Confira em “servidor avançado” e tente de novo — o modo SOLO continua funcionando.'); done(false); return; }
      this.ws = ws;
      this.connectingWs = ws;
      const timeout = setTimeout(() => {
        if (ws.readyState !== 1) {
          try { ws.close(); } catch { /* ignora */ }
          this.failConnect(isRender ? '❌ O servidor ainda não acordou. Toque em “Tentar de novo” daqui a pouco — você pode jogar SOLO enquanto isso.' : '❌ Servidor não respondeu. Ele está ligado no Termux? O túnel está aberto? Você pode jogar SOLO enquanto isso.');
          done(false);
        }
      }, isRender ? 75000 : 8000);
      ws.onopen = () => {
        clearTimeout(timeout);
        this.connected = true;
        this.connectFailed = false;
        this.lastMsgAt = Date.now();
        this.startHeartbeat();
        this.setStatus('🟢 Conectado ao servidor!');
        if (this.token) this.send({ t: 'auth', token: this.token });
        this.render();
        done(true);
      };
      ws.onmessage = (ev) => {
        this.lastMsgAt = Date.now();
        let msg; try { msg = JSON.parse(ev.data); } catch { return; }
        this.handle(msg);
      };
      ws.onclose = () => {
        clearTimeout(timeout);
        if (this.ws && this.ws !== ws) return; // socket antigo já descartado (5.1)
        this.stopHeartbeat();
        if (this.switching) { this.switching = false; if (!settled) done(false); return; }
        const was = this.connected;
        this.connected = false;
        if (this.ws === ws) this.ws = null;
        this.render();
        if (!settled) {
          // Falha ao conectar (ex.: reconectando): quem chamou decide.
          if (!this.connectionLost) this.failConnect('❌ Não consegui conectar no servidor. Toque em “Tentar de novo” — o modo SOLO continua funcionando.');
          done(false); return;
        }
        // 5.0: caiu durante espera/partida = congela e reconecta por ~30s.
        if (was && (this.inMatch || this.room) && !this.intentionalLeave) {
          this.beginConnectionLost();
        } else if (was) {
          this.failConnect('🔴 Desconectado do servidor. Toque em “Tentar de novo” — o modo SOLO continua funcionando.');
          this.room = null; this.inMatch = false;
          this.hideWait();
          this.render();
        }
      };
      ws.onerror = () => { /* onclose trata */ };
    });
    this.render();
    return this.connecting;
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) {
      try { this.ws.send(JSON.stringify(obj)); return true; } catch { return false; }
    }
    return false;
  }

  // 5.1 heartbeat à prova de Wi-Fi desligado: ping a cada 2s e timeout
  // PRÓPRIO de pong (>6s sem nenhuma mensagem = conexão morta). O bug da
  // 5.0: ela só chamava ws.close() e esperava o onclose — sem rede, o
  // onclose de um socket morto pode nunca disparar, então nada congelava.
  // Agora quem detecta é o relógio do cliente e o fluxo de queda roda
  // direto, sem depender de evento do socket.
  startHeartbeat() {
    this.stopHeartbeat();
    let lastPingAt = 0;
    this.heartbeatTimer = setInterval(() => {
      if (!this.connected) return;
      const now = Date.now();
      if (now - lastPingAt >= this.heartbeatMs) {
        lastPingAt = now;
        this.send({ t: 'ping' });
      }
      if ((this.inMatch || this.room) && now - this.lastMsgAt > this.pongTimeoutMs) {
        this.handleNetworkDown();
      }
    }, 500);
  }
  stopHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }
  // Queda detectada (timeout de pong, evento offline ou socket fechou):
  // descarta o socket morto e entra no fluxo congela+reconecta na hora.
  handleNetworkDown() {
    if (this.intentionalLeave || this.connectionLost) return;
    const wasInGame = this.inMatch || this.room;
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    this.stopHeartbeat();
    if (ws) { try { ws.close(); } catch { /* socket morto: ignora */ } }
    if (wasInGame) {
      this.beginConnectionLost();
    } else if (ws) {
      this.failConnect('🔴 Desconectado do servidor. Toque em “Tentar de novo” — o modo SOLO continua funcionando.');
      this.render();
    }
  }
  beginConnectionLost() {
    if (this.connectionLost) return;
    this.connectionLost = true;
    this.restoring = true;
    this.lostDeadline = Date.now() + 30000;
    this.setStatus('📡 Conexão perdida! Tentando reconectar…', true);
    this.hooks.onConnectionLost?.();
    const attempt = async () => {
      if (!this.connectionLost) return;
      if (Date.now() > this.lostDeadline) {
        this.connectionLost = false;
        this.restoring = false;
        this.room = null; this.inMatch = false; this.wantReconnect = false;
        this.hideWait();
        this.failConnect('📡 Sem conexão: você saiu da partida. O modo SOLO continua funcionando.');
        this.hooks.onConnectionDead?.();
        this.render();
        return;
      }
      const ok = await this.connect();
      if (!this.connectionLost) return;
      if (ok && this.token) {
        // Espera authOk + restore (room/matchStart) chegarem.
        await new Promise((r) => setTimeout(r, 2500));
        if (!this.connectionLost) return;
      }
      if (this.connectionLost) setTimeout(attempt, 2000);
    };
    setTimeout(attempt, 600);
  }
  markReconnected() {
    if (!this.connectionLost) return;
    this.connectionLost = false;
    this.restoring = false;
    this.reconnectTries = 0;
    this.setStatus('🟢 Reconectado!');
    this.hooks.onReconnected?.();
  }
  get serverSaveActive() {
    // Conta (não convidado) com save no servidor = economia é do servidor.
    return !!(this.profile && !this.profile.guest && this.save);
  }

  // ---------- mensagens do servidor ----------
  handle(msg) {
    switch (msg.t) {
      case 'authOk': {
        this.profile = msg.profile;
        this.friends = msg.friends || [];
        if (msg.party !== undefined) this.party = msg.party;
        // 5.1 save principal é o do aparelho: mescla com a cópia do
        // servidor (nunca reduz nada) e devolve o mesclado como backup.
        // needSave: servidor sem cópia (resetou?) — manda o local inteiro.
        if (msg.save) {
          this.save = msg.save;
          const merged = this.hooks.onSave?.(msg.save, {});
          if (merged && JSON.stringify(merged) !== JSON.stringify(msg.save)) {
            this.send({ t: 'saveMerge', save: merged });
          }
        } else if (msg.needSave && this.hooks.getLocalSave) {
          this.send({ t: 'saveMigrate', save: this.hooks.getLocalSave() });
        }
        if (this.profile?.guest) this.save = null;
        if (msg.token) { this.token = msg.token; localStorage.setItem('ilha-token', msg.token); }
        if (msg.profile?.name) { this.savedName = msg.profile.name; localStorage.setItem('ilha-name', this.savedName); }
        // 5.4 conta lembrada + coroa só do dono
        this.isOwner = !!msg.isOwner;
        if (msg.hasOwner !== undefined) this.hasOwner = !!msg.hasOwner;
        if (msg.profile && !msg.profile.guest) {
          try { localStorage.removeItem('ilha-logged-out'); } catch { /* ignora */ }
          this.savedAccount = { name: msg.profile.name, code: msg.profile.code };
          try { localStorage.setItem('ilha-account', JSON.stringify(this.savedAccount)); } catch { /* ignora */ }
          if (this.isOwner) { try { localStorage.setItem('ilha-owner-code', msg.profile.code); } catch { /* ignora */ } }
        }
        this.setStatus(`👋 Olá, ${esc(msg.profile.name)}! Código ${esc(msg.profile.code)}`);
        this.hooks.onProfile?.(msg.profile, { isOwner: this.isOwner, hasOwner: this.hasOwner });
        this.render();
        if (this.pendingJoin) { const code = this.pendingJoin; this.pendingJoin = null; this.joinRoom(code); }
        break;
      }
      case 'error': {
        if (msg.code === 'session_expired' || /sess[aã]o|token/i.test(msg.msg || '')) {
          // 5.4 token morreu (Render resetou?): restaura pelo aparelho,
          // sem apagar a conta lembrada nem pedir criar conta de novo.
          this.token = ''; localStorage.removeItem('ilha-token');
          if (!this.profile && (this.savedAccount?.name || this.savedName) && this.connected && !this._deviceTried && !localStorage.getItem('ilha-logged-out')) {
            this._deviceTried = true;
            this.send({ t: 'deviceLogin', name: this.savedAccount?.name || this.savedName, restoreCode: this.savedAccount?.code, deviceSecret: this.deviceSecret });
            break;
          }
          this.profile = null; this.render();
        }
        this.setStatus(`⚠️ ${esc(msg.msg || 'Algo deu errado.')}`, true);
        break;
      }
      case 'loggedOut':
        this.render();
        break;
      case 'friends':
        this.friends = msg.list || [];
        this.renderFriends();
        break;
      case 'saveSync': {
        this.save = msg.save;
        if (msg.msg) this.setStatus(esc(msg.msg));
        const merged = this.hooks.onSave?.(msg.save, { msg: msg.msg, reward: msg.reward });
        // Devolve o mesclado só se ele tiver algo a mais que a cópia do
        // servidor (e não em resposta a um merge, pra não virar loop).
        if (!msg.merged && merged && JSON.stringify(merged) !== JSON.stringify(msg.save)) {
          this.send({ t: 'saveMerge', save: merged });
        }
        this.render();
        break;
      }
      case 'party':
        this.party = msg.party;
        this.renderParty();
        break;
      case 'partyInvited': {
        this.setStatus(`🎉 ${esc(msg.fromName)} te convidou pro grupo!`);
        const el = $('online-invite-banner');
        if (el) {
          el.classList.remove('hidden');
          el.innerHTML = `🎉 <b>${esc(msg.fromName)}</b> te convidou pro grupo! <button id="online-party-accept" type="button">Entrar no grupo</button>`;
          $('online-party-accept')?.addEventListener('click', () => { el.classList.add('hidden'); this.send({ t: 'partyAccept', fromId: msg.fromId }); });
        }
        break;
      }
      case 'partyInviteSent':
        this.setStatus('🎉 Convite de grupo enviado!');
        break;
      case 'waitState':
        this.hooks.onWaitState?.(msg);
        break;
      case 'room':
        this.room = msg.room;
        this.wantReconnect = true;
        this.intentionalLeave = false;
        this.markReconnected();
        this.renderWait();
        this.hooks.onRoom?.(msg.room);
        break;
      case 'matchStart': {
        const restored = this.restoring && this.inMatch;
        this.inMatch = true;
        this.wantReconnect = true;
        this.intentionalLeave = false;
        this.hideWait();
        this.markReconnected();
        const botNames = (msg.botNames && msg.botNames.length) ? msg.botNames : (this.room?.slots || []).filter((s) => s.kind === 'bot').map((s) => s.name);
        this.hooks.onMatchStart({ ...msg, botNames, myId: this.profile?.id, profile: this.profile, restored });
        break;
      }
      case 'leftRoom':
        this.room = null; this.inMatch = false; this.hideWait(); this.render();
        this.hooks.onLeftRoom?.();
        break;
      case 'invited': {
        this.setStatus(`💌 ${esc(msg.fromName)} te convidou para a sala ${esc(msg.roomCode)}!`);
        const el = $('online-invite-banner');
        if (el) {
          el.classList.remove('hidden');
          el.innerHTML = `💌 <b>${esc(msg.fromName)}</b> te convidou! <button id="online-invite-accept" type="button">Entrar na sala ${esc(msg.roomCode)}</button>`;
          $('online-invite-accept')?.addEventListener('click', () => { el.classList.add('hidden'); this.joinRoom(msg.roomCode); });
        }
        break;
      }
      case 'hostChanged':
        if (this.room) this.room.hostId = msg.hostId;
        this.hooks.onEvent(msg);
        this.renderWait();
        break;
      case 'adminStatus':
        this.hasOwner = !!msg.hasOwner;
        if (msg.isOwner !== undefined) this.isOwner = !!msg.isOwner;
        this.hooks.onAdmin?.(msg);
        break;
      case 'adminResult':
      case 'adminExec':
      case 'adminGrant':
        this.hooks.onAdmin?.(msg);
        break;
      case 'announce':
        this.hooks.onAnnounce?.(msg);
        break;
      default:
        // Eventos de partida (state/shot/hit/botState/death/loot/...) vão pro jogo.
        this.hooks.onEvent(msg);
    }
  }

  // ---------- ações ----------
  // 5.4 restaura a sessão salva (token; se morreu, segredo do aparelho).
  async restoreSession() {
    if (this.profile || this.restoringSession) return !!this.profile;
    if (!this.token && !this.savedAccount?.name && !this.savedName) return false;
    if (localStorage.getItem('ilha-logged-out')) return false;
    this.restoringSession = true;
    try {
      if (!await this.connect()) return false;
      // connect() já mandou auth com token; espera o authOk.
      for (let i = 0; i < 40 && !this.profile; i++) await new Promise((r) => setTimeout(r, 100));
      if (!this.profile && (this.savedAccount?.name || this.savedName) && this.connected) {
        this.send({ t: 'deviceLogin', name: this.savedAccount?.name || this.savedName, restoreCode: this.savedAccount?.code, deviceSecret: this.deviceSecret });
        for (let i = 0; i < 40 && !this.profile; i++) await new Promise((r) => setTimeout(r, 100));
      }
      return !!this.profile;
    } finally { this.restoringSession = false; }
  }

  logout() {
    this.send({ t: 'logout' });
    this.profile = null; this.friends = []; this.party = null; this.save = null;
    this.isOwner = false; this.token = ''; this.savedAccount = null;
    localStorage.removeItem('ilha-token');
    localStorage.removeItem('ilha-account');
    localStorage.removeItem('ilha-owner-code');
    try { localStorage.setItem('ilha-logged-out', '1'); } catch { /* ignora */ }
    this.setStatus('🚪 Você saiu da conta neste aparelho.');
    this.hooks.onProfile?.(null);
    this.render();
  }

  async ensureAuth() {
    if (!await this.connect()) return false;
    if (this.profile) return true;
    if (this.token || this.savedAccount?.name || this.savedName) {
      // 5.4 sessão salva: restaura (token ou aparelho) antes de convidado.
      if (await this.restoreSession()) return true;
    }
    // Sem conta ainda: entra como convidado com o nome salvo/digitado.
    const name = ($('online-name')?.value || this.savedName || 'Jogador').trim() || 'Jogador';
    this.send({ t: 'guest', name });
    // Espera o authOk chegar (até 3s).
    for (let i = 0; i < 30 && !this.profile; i++) await new Promise((r) => setTimeout(r, 100));
    return !!this.profile;
  }

  async connectAndJoin() {
    if (await this.ensureAuth() && this.pendingJoin) {
      const code = this.pendingJoin; this.pendingJoin = null;
      this.joinRoom(code);
    }
  }

  async queue() {
    if (this.room && !this.inMatch) { this.hooks.onEnterWait?.(); return; }
    if (!await this.ensureAuth()) return;
    this.setStatus('🔎 Procurando partida…');
    this.intentionalLeave = false;
    this.send({ t: 'queue', skin: this.hooks.getSkinId() });
    this.hooks.onEnterWait?.();
  }

  async joinRoom(code) {
    if (!await this.ensureAuth()) return;
    this.setStatus(`🚪 Entrando na sala ${esc(code)}…`);
    this.intentionalLeave = false;
    this.send({ t: 'joinRoom', code: String(code).toUpperCase(), skin: this.hooks.getSkinId() });
    this.hooks.onEnterWait?.();
  }

  leaveRoom() {
    this.intentionalLeave = true;
    this.connectionLost = false;
    this.send({ t: 'leaveRoom' });
    this.room = null; this.inMatch = false; this.wantReconnect = false;
    this.hideWait(); this.render();
  }

  // 5.1 economia/party: valida/backup no servidor se der (retorna false se offline; o save local já valeu).
  economy(t, data = {}) {
    if (!this.connected) return false; // 5.1 save local é principal: sem servidor, vale o aparelho
    return this.send({ t, ...data });
  }
  sendWaitState(x, z, yaw) {
    this.send({ t: 'waitState', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, yaw: Math.round(yaw * 100) / 100 });
  }

  // ---------- UI ----------
  panelIsOpen() {
    return !!document.getElementById('lobby-panel')?.classList.contains('open')
      && !document.getElementById('panel-online')?.classList.contains('hidden');
  }

  // Abrir o painel ONLINE já conecta sozinho no servidor (oficial ou salvo).
  autoConnect() {
    if (!this.connected && !this.connecting) this.connect();
  }

  openPanel() {
    if (!this.panelIsOpen()) document.querySelector('[data-panel="online"]')?.click();
    this.autoConnect();
  }

  setStatus(text, isError = false) {
    const el = $('online-status');
    if (el) { el.innerHTML = text; el.classList.toggle('online-error', !!isError); }
    const w = $('wait-status');
    if (w && isError) w.innerHTML = text;
  }

  showWait() { $('online-wait')?.classList.remove('hidden'); this.renderWait(); }
  hideWait() { $('online-wait')?.classList.add('hidden'); }

  renderWait() {
    const box = $('online-wait');
    if (!box || box.classList.contains('hidden')) return;
    const room = this.room;
    const title = $('wait-title');
    const list = $('wait-list');
    const count = $('wait-count');
    if (!room) {
      if (title) title.textContent = '🔎 Procurando partida…';
      if (count) count.textContent = 'Conectando na ilha de espera';
      if (list) list.innerHTML = '';
      return;
    }
    const isHost = this.profile && room.hostId === this.profile.id;
    if (title) title.textContent = room.state === 'countdown' ? `⏳ Começando em ${room.countdown ?? ''}…` : '🏝️ Ilha de espera';
    if (count) count.innerHTML = `Sala <b>${esc(room.code)}</b> · 👥 ${room.humans} jogadores · 🤖 ${room.bots} bots · ${room.humans + room.bots}/${room.total}` +
      (room.state === 'waiting' ? '<br>Players e bots vão entrando… convide um amigo pelo link!' : '');
    if (list) {
      const humans = room.slots.filter((s) => s.kind === 'human');
      const bots = room.slots.filter((s) => s.kind === 'bot');
      list.innerHTML =
        humans.map((s) => `<div class="wait-slot human">${s.id === room.hostId ? '👑' : '🧑'} ${esc(s.name)}${this.profile && s.id === this.profile.id ? ' (você)' : ''}</div>`).join('') +
        bots.slice(0, 40).map((s) => `<div class="wait-slot bot">🤖 ${esc(s.name)}</div>`).join('') +
        (bots.length > 40 ? `<div class="wait-slot bot">🤖 +${bots.length - 40} bots…</div>` : '');
    }
    const startBtn = $('wait-start');
    if (startBtn) startBtn.style.display = isHost && room.state === 'waiting' ? '' : 'none';
    const linkEl = $('wait-link');
    if (linkEl) linkEl.value = this.inviteLink();
  }

  renderFriends() {
    const el = $('online-friends');
    if (!el) return;
    if (!this.friends.length) { el.innerHTML = '<p class="panel-tip">Nenhum amigo ainda. Adicione pelo ID (IL-XXXXXX) ou pelo nome dele!</p>'; return; }
    el.innerHTML = this.friends.map((f) => `
      <div class="friend-row">
        <span>${f.online ? '🟢' : '⚪'} <b>${esc(f.name)}</b> <small>${esc(f.code)} · Nv. ${f.level ?? 1}</small></span>
        ${f.online ? `<button type="button" class="friend-party" data-friend="${esc(f.id)}">🎉 Grupo</button>` : ''}
        ${f.online && this.room ? `<button type="button" class="friend-invite" data-friend="${esc(f.id)}">💌 Sala</button>` : ''}
      </div>`).join('');
    el.querySelectorAll('.friend-invite').forEach((b) => b.addEventListener('click', () => {
      this.send({ t: 'invite', friendId: b.dataset.friend });
      this.setStatus('💌 Convite enviado!');
    }));
    el.querySelectorAll('.friend-party').forEach((b) => b.addEventListener('click', () => {
      this.send({ t: 'partyInvite', friendId: b.dataset.friend });
    }));
  }

  renderParty() {
    const el = $('online-party');
    if (!el) return;
    if (!this.party || !this.party.members?.length) {
      el.innerHTML = '<p class="panel-tip">🎉 Grupo: convide um amigo online (botão Grupo) e o líder procura a partida pra todo mundo cair junto.</p>';
      return;
    }
    const isLeader = this.profile && this.party.leaderId === this.profile.id;
    el.innerHTML = `<b>🎉 Seu grupo (${this.party.members.length}/4)</b>` +
      this.party.members.map((m) => `<div class="friend-row"><span>${m.online ? '🟢' : '⚪'} ${m.leader ? '👑' : '🧑'} <b>${esc(m.name)}</b>${this.profile && m.id === this.profile.id ? ' (você)' : ''}</span></div>`).join('') +
      `<p class="panel-tip">${isLeader ? 'Você é o líder: toque PROCURAR e o grupo cai junto na ilha de espera!' : 'O líder 👑 procura a partida pra todo mundo.'}</p>` +
      '<button type="button" id="online-party-leave">🚪 Sair do grupo</button>';
    $('online-party-leave')?.addEventListener('click', () => this.send({ t: 'partyLeave' }));
  }

  render() {
    this.renderParty();
    const addr = $('online-server');
    if (addr && document.activeElement !== addr) addr.value = this.serverUrl;
    const nameEl = $('online-name');
    if (nameEl && !nameEl.value) nameEl.value = this.savedName;
    const prof = $('online-profile');
    if (prof) {
      if (this.profile) {
        const st = this.profile.stats || {};
        prof.innerHTML = `🧑 <b>${esc(this.profile.name)}</b> · 🆔 ID <b>${esc(this.profile.code)}</b> · Nv. ${this.profile.level ?? 1}` +
          (this.profile.guest ? ' · <i>convidado</i>' : '') +
          `<br><small>Partidas ${st.matches ?? 0} · Vitórias ${st.wins ?? 0} · Eliminações ${st.kills ?? 0} · Melhor #${st.best ?? '—'}</small>`;
      } else {
        prof.innerHTML = 'Sem conta ainda: crie uma (nome + PIN opcional) ou jogue como convidado.';
      }
    }
    $('online-logout')?.classList.toggle('hidden', !(this.profile && !this.profile.guest));
    const dot = $('online-dot');
    if (dot) dot.textContent = this.connected ? '🟢 servidor conectado' : (this.connecting ? '🟡 conectando…' : '🔴 servidor desligado');
    $('online-retry')?.classList.toggle('hidden', !(this.connectFailed && !this.connected && !this.connecting));
    this.renderFriends();
    this.renderWait();
  }

  bindUI() {
    const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);
    on('online-server', 'change', (e) => { this.setServer(e.target.value.trim()); });
    on('online-connect', 'click', async () => {
      this.setServer($('online-server')?.value.trim() || this.serverUrl);
      if (await this.connect() && !this.profile && !this.token) this.setStatus('🟢 Conectado! Crie sua conta ou entre como convidado.');
      this.render();
    });
    on('online-retry', 'click', () => { this.connect(); });
    on('online-advanced-toggle', 'click', () => {
      const box = $('online-advanced');
      const show = box?.classList.contains('hidden');
      box?.classList.toggle('hidden', !show);
      $('online-advanced-toggle')?.setAttribute('aria-expanded', String(!!show));
      this.render();
    });
    on('online-official', 'click', async () => {
      this.setServer(OFFICIAL_SERVER);
      if (await this.connect() && !this.profile && !this.token) this.setStatus('🟢 Conectado no servidor oficial! Crie sua conta ou entre como convidado.');
      this.render();
    });
    // Botão lateral "Online" do lobby: se o painel abriu, conecta sozinho.
    // (Este listener roda depois do toggle de painel registrado no main.js.)
    document.querySelector('[data-panel="online"]')?.addEventListener('click', () => {
      if (this.panelIsOpen()) this.autoConnect();
    });
    const creds = () => ({ name: ($('online-name')?.value || '').trim(), pin: ($('online-pin')?.value || '').trim() });
    on('online-register', 'click', async () => {
      const { name, pin } = creds();
      if (name.length < 2) { this.setStatus('⚠️ Escolha um nome com pelo menos 2 letras.', true); return; }
      if (pin && !/^\d{4,8}$/.test(pin)) { this.setStatus('⚠️ PIN precisa ter de 4 a 8 números (ou deixe vazio).', true); return; }
      this._deviceTried = false;
      if (await this.connect()) this.send({ t: 'register', name, pin: pin || undefined, deviceSecret: this.deviceSecret, restoreCode: this.savedAccount && this.savedAccount.name.toLowerCase() === name.toLowerCase() ? this.savedAccount.code : undefined });
    });
    on('online-login', 'click', async () => {
      const { name, pin } = creds();
      this._deviceTried = false;
      if (await this.connect()) this.send({ t: 'login', name, pin, deviceSecret: this.deviceSecret });
    });
    on('online-guest', 'click', async () => {
      const { name } = creds();
      if (await this.connect()) this.send({ t: 'guest', name: name || 'Jogador' });
    });
    on('online-logout', 'click', () => this.logout());
    on('online-rename', 'click', () => {
      const name = ($('online-name')?.value || '').trim();
      if (name.length >= 2 && this.profile) this.send({ t: 'profile', name });
    });
    on('online-play', 'click', () => this.queue());
    on('online-join', 'click', () => {
      const code = ($('online-room-code')?.value || '').trim().toUpperCase();
      if (code) this.joinRoom(code);
      else this.setStatus('⚠️ Digite o código da sala do seu amigo.', true);
    });
    on('online-friend-add', 'click', async () => {
      const code = ($('online-friend-code')?.value || '').trim(); // 5.2 ID ou nome
      if (!code) return;
      if (await this.ensureAuth()) this.send({ t: 'friendAdd', code });
    });
    on('wait-start', 'click', () => this.send({ t: 'startNow' }));
    on('wait-leave', 'click', () => this.leaveRoom());
    on('wait-copy', 'click', async () => {
      const link = this.inviteLink();
      try { await navigator.clipboard.writeText(link); this.setStatus('🔗 Link de convite copiado! Manda pro seu amigo.'); }
      catch { $('wait-link')?.select(); this.setStatus('🔗 Copie o link da caixinha e mande pro seu amigo.'); }
    });
    on('btn-online', 'click', () => { this.openPanel(); });
  }
}
