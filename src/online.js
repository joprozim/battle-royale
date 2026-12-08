// Ilha Laranja 3.0 — cliente ONLINE: conta/perfil, amigos, matchmaking,
// ilha de espera, convite por link e relay de partida via WebSocket.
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
    // Endereço salvo manualmente antes (Termux/outro) é respeitado;
    // sem nada salvo, usa o servidor oficial embutido.
    const savedServer = localStorage.getItem('ilha-server') || '';
    this.serverUrl = savedServer || OFFICIAL_SERVER;
    this.customServer = !!savedServer && this.normalizeUrl(savedServer) !== OFFICIAL_SERVER;
    this.token = localStorage.getItem('ilha-token') || '';
    this.savedName = localStorage.getItem('ilha-name') || '';
    this.bindUI();
    this.readInviteLink();
    this.render();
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
        this.reconnectTries = 0;
        this.setStatus('🟢 Conectado ao servidor!');
        if (this.token) this.send({ t: 'auth', token: this.token });
        this.render();
        done(true);
      };
      ws.onmessage = (ev) => {
        let msg; try { msg = JSON.parse(ev.data); } catch { return; }
        this.handle(msg);
      };
      ws.onclose = () => {
        clearTimeout(timeout);
        if (this.switching) { this.switching = false; if (!settled) done(false); return; }
        const was = this.connected;
        this.connected = false;
        this.ws = null;
        this.render();
        if (!settled) { this.failConnect('❌ Não consegui conectar no servidor. Toque em “Tentar de novo” — o modo SOLO continua funcionando.'); done(false); return; }
        if (was && (this.inMatch || this.room) && this.wantReconnect && this.reconnectTries < 6) {
          this.reconnectTries++;
          this.setStatus(`📡 Conexão caiu — tentando reconectar (${this.reconnectTries}/6)… sua vaga fica guardada por 60s.`, true);
          setTimeout(() => this.connect(), 1800 * this.reconnectTries);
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

  // ---------- mensagens do servidor ----------
  handle(msg) {
    switch (msg.t) {
      case 'authOk': {
        this.profile = msg.profile;
        this.friends = msg.friends || [];
        if (msg.token) { this.token = msg.token; localStorage.setItem('ilha-token', msg.token); }
        if (msg.profile?.name) { this.savedName = msg.profile.name; localStorage.setItem('ilha-name', this.savedName); }
        this.setStatus(`👋 Olá, ${esc(msg.profile.name)}! Código ${esc(msg.profile.code)}`);
        this.hooks.onProfile?.(msg.profile);
        this.render();
        if (this.pendingJoin) { const code = this.pendingJoin; this.pendingJoin = null; this.joinRoom(code); }
        break;
      }
      case 'error':
        this.setStatus(`⚠️ ${esc(msg.msg || 'Algo deu errado.')}`, true);
        if (/sess[aã]o|token/i.test(msg.msg || '')) { this.token = ''; localStorage.removeItem('ilha-token'); this.profile = null; this.render(); }
        break;
      case 'friends':
        this.friends = msg.list || [];
        this.renderFriends();
        break;
      case 'room':
        this.room = msg.room;
        this.wantReconnect = true;
        this.renderWait();
        break;
      case 'matchStart': {
        this.inMatch = true;
        this.wantReconnect = true;
        this.hideWait();
        const botNames = (msg.botNames && msg.botNames.length) ? msg.botNames : (this.room?.slots || []).filter((s) => s.kind === 'bot').map((s) => s.name);
        this.hooks.onMatchStart({ ...msg, botNames, myId: this.profile?.id, profile: this.profile });
        break;
      }
      case 'leftRoom':
        this.room = null; this.inMatch = false; this.hideWait(); this.render();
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
      default:
        // Eventos de partida (state/shot/hit/botState/death/loot/...) vão pro jogo.
        this.hooks.onEvent(msg);
    }
  }

  // ---------- ações ----------
  async ensureAuth() {
    if (!await this.connect()) return false;
    if (this.profile) return true;
    if (this.token) {
      // Sessão salva: espera o authOk antes de pensar em convidado.
      for (let i = 0; i < 30 && !this.profile && this.token; i++) await new Promise((r) => setTimeout(r, 100));
      if (this.profile) return true;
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
    if (this.room && !this.inMatch) { this.showWait(); return; }
    if (!await this.ensureAuth()) return;
    this.setStatus('🔎 Procurando partida…');
    this.send({ t: 'queue', skin: this.hooks.getSkinId() });
    this.showWait();
  }

  async joinRoom(code) {
    if (!await this.ensureAuth()) return;
    this.setStatus(`🚪 Entrando na sala ${esc(code)}…`);
    this.send({ t: 'joinRoom', code: String(code).toUpperCase(), skin: this.hooks.getSkinId() });
    this.showWait();
  }

  leaveRoom() {
    this.send({ t: 'leaveRoom' });
    this.room = null; this.inMatch = false; this.wantReconnect = false;
    this.hideWait(); this.render();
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
    if (!this.friends.length) { el.innerHTML = '<p class="panel-tip">Nenhum amigo ainda. Peça o código dele (IL-XXXXXX) e adicione aqui!</p>'; return; }
    el.innerHTML = this.friends.map((f) => `
      <div class="friend-row">
        <span>${f.online ? '🟢' : '⚪'} <b>${esc(f.name)}</b> <small>${esc(f.code)} · Nv. ${f.level ?? 1}</small></span>
        ${f.online && this.room ? `<button type="button" class="friend-invite" data-friend="${esc(f.id)}">💌 Convidar</button>` : ''}
      </div>`).join('');
    el.querySelectorAll('.friend-invite').forEach((b) => b.addEventListener('click', () => {
      this.send({ t: 'invite', friendId: b.dataset.friend });
      this.setStatus('💌 Convite enviado!');
    }));
  }

  render() {
    const addr = $('online-server');
    if (addr && document.activeElement !== addr) addr.value = this.serverUrl;
    const nameEl = $('online-name');
    if (nameEl && !nameEl.value) nameEl.value = this.savedName;
    const prof = $('online-profile');
    if (prof) {
      if (this.profile) {
        const st = this.profile.stats || {};
        prof.innerHTML = `🧑 <b>${esc(this.profile.name)}</b> · código <b>${esc(this.profile.code)}</b> · Nv. ${this.profile.level ?? 1}` +
          (this.profile.guest ? ' · <i>convidado</i>' : '') +
          `<br><small>Partidas ${st.matches ?? 0} · Vitórias ${st.wins ?? 0} · Eliminações ${st.kills ?? 0} · Melhor #${st.best ?? '—'}</small>`;
      } else {
        prof.innerHTML = 'Sem conta ainda: crie uma (nome + PIN opcional) ou jogue como convidado.';
      }
    }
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
      if (await this.connect()) this.send({ t: 'register', name, pin: pin || undefined });
    });
    on('online-login', 'click', async () => {
      const { name, pin } = creds();
      if (await this.connect()) this.send({ t: 'login', name, pin });
    });
    on('online-guest', 'click', async () => {
      const { name } = creds();
      if (await this.connect()) this.send({ t: 'guest', name: name || 'Jogador' });
    });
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
      const code = ($('online-friend-code')?.value || '').trim().toUpperCase();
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
