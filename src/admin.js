// Ilha Laranja 5.4 — menu ADMIN/DONO (só pro dono, e só ele VÊ o 👑).
// Quadradinho escondido por padrão: aparece só se a conta logada for a
// dona (servidor confirma isOwner), após login admin neste aparelho, ou
// — se o servidor resetou e não há dono — pra conta que já foi dona
// neste aparelho redefinir o código. Jogador normal nem vê o botão.
// A proteção de verdade continua sendo o servidor: sem o código do
// dono, ele recusa todo comando.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class AdminPanel {
  // hooks: { getOnline(), skins: [{id,nome}], weapons: {id:{nome,icone}} }
  constructor(hooks) {
    this.hooks = hooks;
    this.isAdmin = false;
    this.hasOwner = null;
    this.isOwner = false;
    this.profile = null;
    this.build();
    this.updateVisibility();
  }

  build() {
    const btn = document.createElement('button');
    btn.id = 'admin-btn';
    btn.type = 'button';
    btn.textContent = '👑';
    btn.title = 'Menu do dono';
    btn.setAttribute('aria-label', 'Abrir menu do dono (admin)');
    btn.classList.add('hidden'); // 5.4 só o dono vê
    document.body.appendChild(btn);
    this.btn = btn;

    // 5.5: camada atrás do painel — toque fora fecha e nada atrás recebe.
    const backdrop = document.createElement('div');
    backdrop.id = 'admin-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); this.close();
    });
    document.body.appendChild(backdrop);
    this.backdrop = backdrop;

    const panel = document.createElement('div');
    panel.id = 'admin-panel';
    panel.className = 'hidden';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Menu do dono');
    const skinOpts = (this.hooks.skins || []).map((s) => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('');
    const weaponOpts = Object.entries(this.hooks.weapons || {})
      .map(([id, w]) => `<option value="${esc(id)}">${esc(w.icone || '')} ${esc(w.nome)}</option>`).join('');
    panel.innerHTML = `
      <div class="admin-head">
        <b>👑 MENU DO DONO</b>
        <button id="admin-close" type="button" aria-label="Fechar menu do dono">✕</button>
      </div>
      <p id="admin-status" class="admin-tip">Conectando no servidor pra verificar o dono…</p>
      <div id="admin-auth">
        <label class="admin-label" for="admin-code">Código do dono (só você sabe)</label>
        <div class="admin-row">
          <input id="admin-code" type="password" maxlength="64" placeholder="código do dono" autocomplete="off">
        </div>
        <div class="admin-row wrap">
          <button id="admin-setup" type="button">👑 Definir código (1ª vez)</button>
          <button id="admin-login" type="button">🔑 Entrar como dono</button>
          <button id="admin-logout" type="button" class="hidden">🚪 Sair do admin</button>
        </div>
        <p class="admin-tip">1ª vez: entre numa <b>conta</b> (Online → Criar conta), invente um código forte e toque em <b>Definir código</b>. Depois é só <b>Entrar como dono</b>. Se o servidor resetar, defina de novo. Nunca compartilhe!</p>
      </div>
      <div id="admin-body" class="hidden">
        <h3>🎁 Dar pra jogador</h3>
        <label class="admin-label" for="admin-target">Alvo (vazio = você · ID IL-XXXXXX ou nome)</label>
        <input id="admin-target" type="text" maxlength="24" placeholder="Ex.: IL-ABC123 ou nome dele" autocomplete="off">
        <div class="admin-row">
          <input id="admin-coins" type="number" min="0" max="1000000" placeholder="🪙 moedas">
          <input id="admin-presents" type="number" min="0" max="1000" placeholder="🎁 presentes">
          <input id="admin-xp" type="number" min="0" max="100000" placeholder="⭐ XP">
        </div>
        <div class="admin-grid">
          <button data-cmd="give" type="button">🎁 Dar</button>
          <button data-cmd="give10k" type="button">🪙 +10.000 pra mim</button>
          <button data-cmd="give100k" type="button">🪙 +100.000 pra mim</button>
        </div>
        <div class="admin-row">
          <select id="admin-skin">${skinOpts}</select>
          <input id="admin-level" type="number" min="1" max="100" placeholder="Nv. passe">
        </div>
        <div class="admin-grid">
          <button data-cmd="unlockSkin" type="button">🔓 Liberar skin</button>
          <button data-cmd="unlockPass" type="button">🎟️ Liberar passe</button>
          <button data-cmd="unlockLevel" type="button">⭐ Liberar nível</button>
        </div>
        <h3>🦸 Você na partida</h3>
        <div class="admin-grid">
          <button data-cmd="heal" type="button">❤️ Curar tudo</button>
          <button data-cmd="shield" type="button">🛡️ Escudo cheio</button>
          <button data-cmd="god" type="button">😇 Invencível liga/desliga</button>
          <button data-cmd="speed" type="button">💨 Velocidade x2/x1</button>
          <button data-cmd="jump" type="button">🦘 Pulo gigante liga/desliga</button>
          <button data-cmd="fullItems" type="button">🎒 Itens cheios</button>
        </div>
        <h3>🌀 Teleporte</h3>
        <div class="admin-grid">
          <button data-cmd="tpCidade" type="button">🏙️ Cidade</button>
          <button data-cmd="tpPraca" type="button">🎄 Praça</button>
          <button data-cmd="tpZona" type="button">🌀 Centro da zona</button>
          <button data-cmd="tpAleatorio" type="button">🎲 Aleatório</button>
        </div>
        <h3>✨ Spawnar perto de você</h3>
        <div class="admin-row"><select id="admin-weapon">${weaponOpts}</select></div>
        <div class="admin-grid">
          <button data-cmd="spawnLoot" type="button">📦 Loot bom</button>
          <button data-cmd="spawnWeapon" type="button">👑 Arma lendária no chão</button>
          <button data-cmd="giveWeapon" type="button">🔫 Pegar arma escolhida</button>
          <button data-cmd="spawnVehicle" type="button">🏎️ Esportivo neon</button>
          <button data-cmd="spawnBoss" type="button">👹 Boss</button>
          <button data-cmd="spawnEvil" type="button">🎅 Papai Noel do Mal</button>
        </div>
        <h3>🌍 Partida e festa</h3>
        <div class="admin-grid">
          <button data-cmd="zonePause" type="button">⏸️ Pausar zona liga/desliga</button>
          <button data-cmd="zoneClose" type="button">🌀 Fechar zona agora</button>
          <button data-cmd="killBots" type="button">☠️ Matar todos os bots</button>
          <button data-cmd="timeSkip" type="button">⏩ +1 min de partida</button>
          <button data-cmd="confetti" type="button">🎉 Confete</button>
          <button data-cmd="fireworks" type="button">🎆 Fogos</button>
          <button data-cmd="coinrain" type="button">🪙 Chuva de moedas</button>
        </div>
        <h3>🌐 Servidor</h3>
        <div class="admin-row"><input id="admin-announce" type="text" maxlength="140" placeholder="Anúncio pra todo mundo online" autocomplete="off"></div>
        <div class="admin-grid">
          <button data-cmd="announce" type="button">📣 Anunciar</button>
          <button data-cmd="list" type="button">👥 Quem tá online</button>
          <button data-cmd="kick" type="button">👢 Expulsar alvo</button>
          <button data-cmd="ban" type="button">🚫 Banir alvo</button>
          <button data-cmd="unban" type="button">✅ Desbanir alvo</button>
        </div>
        <div id="admin-list"></div>
      </div>`;
    document.body.appendChild(panel);
    this.panel = panel;
    this.statusEl = panel.querySelector('#admin-status');
    this.bodyEl = panel.querySelector('#admin-body');
    this.listEl = panel.querySelector('#admin-list');

    btn.addEventListener('click', () => this.toggle());
    panel.querySelector('#admin-close').addEventListener('click', () => this.close());
    panel.querySelector('#admin-setup').addEventListener('click', () => this.auth('adminSetup'));
    panel.querySelector('#admin-login').addEventListener('click', () => this.auth('adminLogin'));
    panel.querySelector('#admin-logout').addEventListener('click', () => {
      this.online()?.send({ t: 'adminLogout' });
    });
    panel.querySelectorAll('[data-cmd]').forEach((b) => {
      b.addEventListener('click', () => this.command(b.dataset.cmd));
    });
  }

  online() { return this.hooks.getOnline?.() || null; }

  // 5.4 quem pode ver o 👑
  canSeeCrown() {
    if (this.isAdmin || this.isOwner) return true;
    const online = this.online();
    const prof = this.profile || online?.profile;
    let ownerCode = '';
    try { ownerCode = localStorage.getItem('ilha-owner-code') || ''; } catch { /* ignora */ }
    const myCode = prof?.code || online?.savedAccount?.code || '';
    // Servidor sem dono (1ª vez ou resetou): conta logada vê o 👑 pra
    // definir o código — senão o próprio dono ficaria trancado fora.
    // Depois que existe dono, só ele vê.
    if (this.hasOwner === false && prof && !prof.guest) return true;
    if (!ownerCode || !myCode || ownerCode !== myCode) return false;
    // Já foi dono neste aparelho: vê enquanto o servidor não disser que
    // existe OUTRO dono (reset = hasOwner false/null -> pode redefinir).
    return this.hasOwner !== true;
  }
  updateVisibility() {
    const show = this.canSeeCrown();
    this.btn?.classList.toggle('hidden', !show);
    if (!show && this.open) this.close();
  }
  // Chamado quando o login restaura/muda (main -> onProfile).
  onAuth(profile, info = {}) {
    this.profile = profile;
    if (info.isOwner !== undefined) this.isOwner = !!info.isOwner;
    if (info.hasOwner !== undefined && info.hasOwner !== null) this.hasOwner = !!info.hasOwner;
    if (this.isOwner && profile?.code) {
      try { localStorage.setItem('ilha-owner-code', profile.code); } catch { /* ignora */ }
    }
    if (!profile) { this.isAdmin = false; this.isOwner = false; }
    this.updateVisibility();
  }
  val(id) { return this.panel.querySelector(id)?.value?.trim() || ''; }
  num(id) { const n = Number(this.val(id)); return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0; }

  setStatus(text) { if (this.statusEl) this.statusEl.innerHTML = text; }

  async toggle() {
    const opening = this.panel.classList.contains('hidden');
    this.panel.classList.toggle('hidden', !opening);
    document.body.classList.toggle('admin-open', opening);
    if (!opening) return;
    const online = this.online();
    if (!online) { this.setStatus('⚠️ Online ainda carregando…'); return; }
    this.setStatus('🔌 Conectando no servidor pra verificar o dono…');
    const ok = await online.connect();
    if (!ok) {
      this.setStatus('❌ Servidor fora do ar (ele dorme no Render grátis — espera ~1 min e tenta de novo). O menu do dono precisa do servidor pra validar o código.');
      return;
    }
    if (!online.profile) await online.ensureAuth();
    online.send({ t: 'adminStatus' });
    this.refresh();
  }
  close() {
    this.panel.classList.add('hidden');
    document.body.classList.remove('admin-open');
  }
  get open() { return !this.panel.classList.contains('hidden'); }

  refresh() {
    const online = this.online();
    this.bodyEl.classList.toggle('hidden', !this.isAdmin);
    this.panel.querySelector('#admin-logout')?.classList.toggle('hidden', !this.isAdmin);
    this.panel.querySelector('#admin-setup')?.classList.toggle('hidden', this.hasOwner === true);
    this.panel.querySelector('#admin-login')?.classList.toggle('hidden', this.hasOwner === false);
    if (this.isAdmin) this.setStatus('👑 Você é o dono — comandos liberados pelo servidor.');
    else if (this.hasOwner === false) this.setStatus('👑 Nenhum dono definido neste servidor ainda. Defina seu código abaixo (1ª vez).');
    else if (this.hasOwner === true) this.setStatus('🔒 Menu do dono trancado. Digite o código do dono pra entrar.');
    else if (online?.connected) this.setStatus('🔌 Conectado. Verificando o dono…');
    const prof = online?.profile;
    if (prof && prof.guest && !this.isAdmin) {
      this.setStatus(this.statusEl.innerHTML + '<br>⚠️ Você está como <b>convidado</b>: pra definir o código, crie/entre numa conta no painel Online.');
    }
  }

  async auth(t) {
    const online = this.online();
    if (!online) return;
    const code = this.val('#admin-code');
    if (code.length < 6) { this.setStatus('⚠️ Código precisa ter pelo menos 6 caracteres.'); return; }
    if (!await online.connect()) { this.setStatus('❌ Servidor fora do ar — espera ele acordar e tenta de novo.'); return; }
    if (!online.profile) await online.ensureAuth();
    online.send({ t, code });
    this.panel.querySelector('#admin-code').value = '';
  }

  command(kind) {
    const online = this.online();
    if (!online || !online.connected) { this.setStatus('❌ Sem conexão com o servidor — o servidor precisa validar o comando.'); return; }
    if (!this.isAdmin) { this.setStatus('🔒 Entre como dono primeiro (código acima).'); return; }
    const target = this.val('#admin-target');
    const send = (cmd, extra = {}) => online.send({ t: 'adminCmd', cmd, target, ...extra });
    switch (kind) {
      case 'give': send('give', { moedas: this.num('#admin-coins'), presentes: this.num('#admin-presents'), xp: this.num('#admin-xp') }); break;
      case 'give10k': online.send({ t: 'adminCmd', cmd: 'give', target: 'eu', moedas: 10000 }); break;
      case 'give100k': online.send({ t: 'adminCmd', cmd: 'give', target: 'eu', moedas: 100000 }); break;
      case 'unlockSkin': send('unlock', { skin: this.val('#admin-skin') }); break;
      case 'unlockPass': send('unlock', { pass: true }); break;
      case 'unlockLevel': send('unlock', { level: this.num('#admin-level') }); break;
      case 'announce': send('announce', { text: this.val('#admin-announce') }); break;
      case 'tpCidade': send('teleport', { place: 'cidade' }); break;
      case 'tpPraca': send('teleport', { place: 'praca' }); break;
      case 'tpZona': send('teleport', { place: 'zona' }); break;
      case 'tpAleatorio': send('teleport', { place: 'aleatorio' }); break;
      case 'spawnWeapon': send('spawnWeapon', { weapon: this.val('#admin-weapon') }); break;
      case 'giveWeapon': send('giveWeapon', { weapon: this.val('#admin-weapon') }); break;
      case 'spawnVehicle': send('spawnVehicle', { vehicle: 'esportivo' }); break;
      default: send(kind); break;
    }
    // Comandos de partida fecham o painel pra ver o efeito (lobby fica aberto).
    if (!['give', 'give10k', 'give100k', 'unlockSkin', 'unlockPass', 'unlockLevel', 'list', 'announce', 'kick', 'ban', 'unban'].includes(kind)) {
      this.close();
    }
  }

  // Mensagens do servidor (via online.js -> main -> aqui).
  onServerMsg(msg) {
    if (msg.t === 'adminStatus') {
      this.hasOwner = !!msg.hasOwner;
      this.isAdmin = !!msg.isAdmin;
      if (msg.isOwner !== undefined) this.isOwner = !!msg.isOwner;
      const prof = this.online()?.profile;
      if ((this.isAdmin || this.isOwner) && prof?.code) {
        try { localStorage.setItem('ilha-owner-code', prof.code); } catch { /* ignora */ }
      }
      this.updateVisibility();
      this.refresh();
    } else if (msg.t === 'adminResult') {
      this.setStatus(esc(msg.msg || ''));
      if (Array.isArray(msg.players)) {
        this.listEl.innerHTML =
          msg.players.map((p) => `<div class="admin-player">${p.banned ? '🚫' : '🟢'} <b>${esc(p.name)}</b> <small>${esc(p.code)}${p.guest ? ' · convidado' : ''}${p.room ? ` · sala ${esc(p.room)} (${esc(p.roomState || '')})` : ''}</small></div>`).join('') +
          (msg.rooms?.length ? msg.rooms.map((r) => `<div class="admin-player">🏝️ Sala <b>${esc(r.code)}</b> <small>${esc(r.state)} · ${r.humans} jogadores + ${r.bots} bots</small></div>`).join('') : '');
      }
      this.refresh();
      if (msg.msg) this.setStatus(esc(msg.msg));
    }
  }
}
