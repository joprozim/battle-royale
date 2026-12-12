// HUD em DOM + minimapa 2D em canvas.
import { MAP_RADIUS, CITY } from './config.js?v=7.0.1';

const $ = (id) => document.getElementById(id);
const clampHud = (v, min, max) => Math.max(min, Math.min(max, v));

// 2.4: identifica a tela (resolução CSS, orientação, densidade e tipo de
// ponteiro) e devolve uma escala única para a HUD inteira. Função pura para
// poder ser simulada fora do navegador nas faixas principais de aparelho.
export function classifyHudViewport(width, height, dpr = 1, coarsePointer = false) {
  const w = Math.max(1, Math.round(width || 1));
  const h = Math.max(1, Math.round(height || 1));
  const shortSide = Math.min(w, h);
  const longSide = Math.max(w, h);
  const portrait = h >= w;
  let category = 'desktop';
  if (shortSide <= 430) category = 'phone-small';
  else if (shortSide <= 600) category = 'phone-large';
  else if (shortSide <= 900 || coarsePointer) category = 'tablet';
  // Botões uniformes (2.4.1): no celular paisagem, ação 48–54px,
  // atirar ~68px, itens ~42px — grade total (ação+atirar) fica abaixo de
  // 40% da altura útil mesmo com a barra do navegador (~330px).
  // Retrato é mais estreito: botões um pouco menores para o cluster
  // inteiro caber na metade direita da tela.
  const button = Math.round(portrait ? clampHud(shortSide * 0.125, 38, 50) : clampHud(shortSide * 0.135, 40, 58));
  const fireButton = Math.round(portrait ? clampHud(shortSide * 0.16, 50, 64) : clampHud(shortSide * 0.175, 54, 78));
  const itemButton = Math.round(portrait ? clampHud(shortSide * 0.10, 30, 40) : clampHud(shortSide * 0.11, 33, 46));
  const joystick = Math.round(clampHud(shortSide * 0.26, 80, 120));
  const minimap = category === 'desktop'
    ? 150
    : Math.round(clampHud(shortSide * (portrait ? 0.28 : 0.24), 76, 132));
  return {
    width: w, height: h, dpr: Math.max(1, dpr || 1), coarsePointer: !!coarsePointer,
    shortSide, longSide, portrait,
    orientation: portrait ? 'portrait' : 'landscape',
    category, button, fireButton, itemButton, joystick, minimap,
    gap: Math.max(6, Math.round(button * 0.18)),
    scale: Number((button / 56).toFixed(3)),
  };
}

function applyHudLayout() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
  const layout = classifyHudViewport(
    window.visualViewport?.width || window.innerWidth,
    window.visualViewport?.height || window.innerHeight,
    window.devicePixelRatio || 1,
    coarse,
  );
  const root = document.documentElement;
  root.dataset.hudSize = layout.category;
  root.dataset.hudOrientation = layout.orientation;
  root.dataset.hudViewport = `${layout.width}x${layout.height}@${layout.dpr}`;
  root.style.setProperty('--hud-scale', String(layout.scale));
  root.style.setProperty('--btn-size', `${layout.button}px`);
  root.style.setProperty('--fire-size', `${layout.fireButton}px`);
  root.style.setProperty('--item-size', `${layout.itemButton}px`);
  root.style.setProperty('--joy-size', `${layout.joystick}px`);
  root.style.setProperty('--minimap-size', `${layout.minimap}px`);
  root.style.setProperty('--hud-gap', `${layout.gap}px`);
  document.body.classList.toggle('hud-portrait', layout.portrait);
  document.body.classList.toggle('hud-landscape', !layout.portrait);
  document.body.classList.toggle('hud-phone', layout.category.startsWith('phone'));
  return layout;
}

export class Hud {
  constructor() {
    this.els = {
      hud: $('hud'), alive: $('alive'), kills: $('kills'),
      zoneText: $('zone-text'), zoneBox: $('zone-box'), feed: $('feed'),
      hpBar: $('hp-bar'), hpText: $('hp-text'), shieldBar: $('shield-bar'),
      heals: $('heals'), barriers: $('barriers'), bigHeals: $('big-heals'), energy: $('energy'),
      weaponName: $('weapon-name'), mag: $('mag'), reserve: $('reserve'),
      reloadText: $('reload-text'), toast: $('toast'), centerMsg: $('center-msg'),
      hitmarker: $('hitmarker'), vignette: $('damage-vignette'),
      crosshair: $('crosshair'), dropBox: $('drop-box'), btnDrop: $('btn-drop'),
      scope: $('scope'), smokes: $('smokes'),
      minimap: $('minimap'), dmgLayer: $('damage-numbers'),
      bossBar: $('boss-bar'), bossName: $('boss-name'), bossFill: $('boss-fill'),
      btnHeal: $('btn-heal'), btnBarrier: $('btn-barrier'),
      btnSmoke: $('btn-smoke'), btnEnergy: $('btn-energy'),
      btnGrenade: $('btn-grenade'), grenades: $('grenades'),
      launchpads: $('launchpads'), cells: $('cells'), btnLaunch: $('btn-launch'),
      dmgArc: $('damage-arc'), killBanner: $('kill-banner'),
      soundLayer: $('sound-indicators'), flashFx: $('flash-fx'),
      compass: $('compass-strip'), reloadWrap: $('reload-wrap'), reloadBar: $('reload-bar'),
      healWrap: $('heal-wrap'), healBar: $('heal-bar'),
    };
    // 2.4: escala da HUD conforme a tela; recalcula ao girar/redimensionar.
    this.layout = applyHudLayout();
    const relayout = () => { this.layout = applyHudLayout(); };
    window.addEventListener('resize', relayout, { passive: true });
    window.addEventListener('orientationchange', relayout, { passive: true });
    window.visualViewport?.addEventListener('resize', relayout, { passive: true });
    this.toastTimer = 0;
    this.centerTimer = 0;
    this.hitTimer = 0;
    this.killTimer = 0;
    this.arcTimer = 0;
    this.flashTimer = 0;
    // 3.2: pool fixo de indicadores de som (sem criar DOM por tiro).
    this.soundPool = [];
    if (this.els.soundLayer) {
      for (let i = 0; i < 8; i++) {
        const d = document.createElement('div');
        d.className = 'sound-ind';
        d.style.display = 'none';
        this.els.soundLayer.appendChild(d);
        this.soundPool.push(d);
      }
    }
  }

  // Caixa do salto (avião/queda/paraquedas) + botão PULAR.
  setDrop(text, showButton = false) {
    if (this._dropText !== text) {
      this._dropText = text;
      this.els.dropBox.textContent = text || '';
      this.els.dropBox.classList.toggle('hidden', !text);
    }
    if (this._dropBtn !== showButton) {
      this._dropBtn = showButton;
      this.els.btnDrop.classList.toggle('hidden', !showButton);
    }
  }

  show() { this.els.hud.classList.remove('hidden'); }
  hide() { this.els.hud.classList.add('hidden'); }

  update(state, dt) {
    const e = this.els;
    e.alive.textContent = state.alive;
    e.kills.textContent = state.kills;
    const hp = Math.max(0, Math.ceil(state.hp));
    e.hpBar.style.width = `${hp}%`;
    e.hpBar.classList.toggle('low', hp <= 35);
    e.hpText.textContent = hp;
    e.shieldBar.style.width = `${Math.max(0, Math.min(100, state.shield * (100 / 60)))}%`; // colete 60 (buff 2.2)
    e.heals.textContent = state.heals;
    e.barriers.textContent = state.barriers;
    e.weaponName.textContent = state.weaponName;
    e.weaponName.classList.toggle('gold-weapon', !!state.weaponGold); // 👑 arma de ouro
    if (state.weaponRarityCss) e.weaponName.style.color = state.weaponRarityCss; // 3.3 raridade
    // Barra de vida do boss próximo (2.2)
    if (e.bossBar) {
      const boss = state.boss || null;
      e.bossBar.classList.toggle('hidden', !boss);
      if (boss) {
        e.bossName.textContent = boss.name;
        e.bossFill.style.width = `${Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))}%`;
      }
    }
    e.mag.textContent = state.mag;
    e.mag.classList.toggle('low-mag', !!state.lowMag); // 7.0 pente baixo em vermelho
    e.reserve.textContent = `/ ${state.reserve}`;
    e.reloadText.classList.toggle('hidden', !state.reloading);
    if (e.reloadWrap) { // 7.0 barra de recarga
      e.reloadWrap.classList.toggle('hidden', !state.reloading);
      if (state.reloading) e.reloadBar.style.width = `${Math.round((state.reloadFrac || 0) * 100)}%`;
    }
    if (e.healWrap) { // 7.0 barra de cura
      const healing = (state.healFrac || 0) > 0;
      e.healWrap.classList.toggle('hidden', !healing);
      if (healing) e.healBar.style.width = `${Math.round(state.healFrac * 100)}%`;
    }
    e.hpBar.classList.toggle('critical', hp <= 22); // 7.0 pulso de HP crítico
    if (state.spreadPx) { // 7.0 mira abre com a dispersão real
      const px = `${Math.round(state.spreadPx)}px`;
      if (this._spreadPx !== px) { this._spreadPx = px; e.crosshair.style.width = px; e.crosshair.style.height = px; }
    }
    if (e.compass && typeof state.heading === 'number') { // 7.0 bússola
      const deg = Math.round(((-state.heading * 180 / Math.PI) % 360 + 360) % 360);
      if (this._compassDeg !== deg) {
        this._compassDeg = deg;
        const names = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
        const parts = [];
        for (let off = -45; off <= 45; off += 15) {
          const d = ((deg + off) % 360 + 360) % 360;
          parts.push(d % 45 === 0 ? names[d / 45] : '·');
        }
        e.compass.textContent = parts.join(' ');
      }
    }
    e.zoneText.textContent = state.zoneText;
    e.zoneBox.classList.toggle('warn', state.zoneWarn);
    e.crosshair.classList.toggle('firing', !!state.firing);
    e.crosshair.classList.toggle('ads', !!state.ads);
    e.crosshair.classList.toggle('target', !!state.target); // 4.2 vermelho sobre inimigo
    if (e.scope) e.scope.classList.toggle('hidden', !state.scope);
    if (e.smokes) e.smokes.textContent = state.smokes ?? 0;
    if (e.bigHeals) e.bigHeals.textContent = state.bigHeals ?? 0;
    if (e.energy) e.energy.textContent = state.energy ?? 0;
    // Itens zerados ficam apagados (continuam no lugar, sem bagunçar a grade).
    e.btnHeal?.classList.toggle('empty', (state.heals ?? 0) + (state.bigHeals ?? 0) <= 0);
    e.btnBarrier?.classList.toggle('empty', (state.barriers ?? 0) <= 0);
    e.btnSmoke?.classList.toggle('empty', (state.smokes ?? 0) <= 0);
    e.btnEnergy?.classList.toggle('empty', (state.energy ?? 0) <= 0);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) e.toast.classList.add('hidden');
    }
    if (this.centerTimer > 0) {
      this.centerTimer -= dt;
      if (this.centerTimer <= 0) e.centerMsg.classList.add('hidden');
    }
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) e.hitmarker.classList.remove('show');
    }
    if (this.killTimer > 0) {
      this.killTimer -= dt;
      if (this.killTimer <= 0 && e.killBanner) e.killBanner.classList.add('hidden');
    }
    if (this.arcTimer > 0) {
      this.arcTimer -= dt;
      if (this.arcTimer <= 0 && e.dmgArc) e.dmgArc.style.opacity = '0';
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (e.flashFx) e.flashFx.style.opacity = String(Math.max(0, Math.min(1, this.flashTimer / 1.6)));
    }
    if (e.grenades) e.grenades.textContent = state.grenades ?? 0;
    e.btnGrenade?.classList.toggle('empty', (state.grenadeTotal ?? 0) <= 0);
    if (e.launchpads) e.launchpads.textContent = state.launchpads ?? 0; // 3.4
    if (e.cells) e.cells.textContent = state.cells ?? 0;
    e.btnLaunch?.classList.toggle('empty', (state.launchpads ?? 0) <= 0);
  }

  toast(text) {
    this.els.toast.textContent = text;
    this.els.toast.classList.remove('hidden');
    this.toastTimer = 2.2;
  }

  centerMessage(text, seconds = 2.6) {
    this.els.centerMsg.textContent = text;
    this.els.centerMsg.classList.remove('hidden');
    this.centerTimer = seconds;
  }

  // Número de dano flutuante perto da mira (3.2: kill ganha destaque).
  damageNumber(amount, headshot = false, killed = false) {
    if (!this.els.dmgLayer) return;
    const div = document.createElement('div');
    div.className = 'dmg-number' + (killed ? ' kill' : headshot ? ' headshot' : '');
    div.textContent = Math.round(amount);
    div.style.left = `calc(50% + ${Math.round((Math.random() - 0.5) * 90)}px)`;
    div.style.top = `calc(46% + ${Math.round((Math.random() - 0.5) * 40)}px)`;
    this.els.dmgLayer.appendChild(div);
    setTimeout(() => div.remove(), 750);
    while (this.els.dmgLayer.children.length > 8) this.els.dmgLayer.firstChild.remove();
  }

  feed(text) {
    const div = document.createElement('div');
    div.textContent = text;
    this.els.feed.prepend(div);
    while (this.els.feed.children.length > 5) this.els.feed.lastChild.remove();
    setTimeout(() => div.remove(), 5200);
  }

  clearFeed() { this.els.feed.innerHTML = ''; }

  // 3.2: hitmarker por tipo — branco normal, amarelo headshot,
  // vermelho kill, cinza placa. Som distinto vai no main/audio.
  hit(kind = 'hit') {
    const e = this.els.hitmarker;
    e.className = 'show ' + kind;
    e.textContent = kind === 'kill' ? '☠' : '✕';
    this.hitTimer = kind === 'kill' ? 0.42 : 0.16;
  }

  // Confirmação de kill (banner curto acima da mira).
  killConfirm(text) {
    if (!this.els.killBanner) return;
    this.els.killBanner.textContent = text;
    this.els.killBanner.classList.remove('hidden');
    this.killTimer = 2.0;
  }

  // Arco direcional: de onde veio o dano (0 = frente, + = direita).
  damageDirection(angle, strength = 1) {
    if (!this.els.dmgArc) return;
    this.els.dmgArc.style.transform =
      `translate(-50%,-50%) rotate(${Math.round(angle * 180 / Math.PI)}deg)`;
    this.els.dmgArc.style.opacity = String(0.35 + 0.65 * Math.min(1, strength));
    this.arcTimer = 0.85;
  }

  // Indicadores visuais de som na borda do centro (tiro/passos/veículo).
  // list: [{angle, strength, kind}] já filtrado por alcance no main.
  soundIndicators(list) {
    for (let i = 0; i < this.soundPool.length; i++) {
      const el = this.soundPool[i];
      const s = list[i];
      if (!s) { el.style.display = 'none'; continue; }
      const R = 118; // px do centro: fora da mira, dentro da visão
      const x = Math.sin(s.angle) * R;
      const y = -Math.cos(s.angle) * R * 0.72;
      el.style.display = 'flex';
      el.style.transform = `translate(calc(-50% + ${Math.round(x)}px), calc(-50% + ${Math.round(y)}px))`;
      el.style.opacity = String(0.35 + 0.65 * s.strength);
      el.textContent = s.kind === 'step' ? '👣' : s.kind === 'vehicle' ? '🚗' : s.kind === 'explosion' ? '💥' : '🔫';
      el.className = 'sound-ind ' + s.kind;
    }
  }

  // Flashbang: tela branca que clareia conforme o tempo passa.
  flashBlind(seconds) {
    this.flashTimer = Math.max(this.flashTimer, seconds);
    if (this.els.flashFx) this.els.flashFx.style.opacity = '1';
  }

  damageFlash() {
    this.els.vignette.style.opacity = '1';
    setTimeout(() => { this.els.vignette.style.opacity = '0'; }, 130);
  }

  drawMinimap(player, yaw, zone, shots, airdrop = null, plane = null, vehicles = null, bosses = null, pings = null, santa = null) {
    const c = this.els.minimap;
    const ctx = c.getContext('2d');
    const S = c.width;
    const scale = S / (MAP_RADIUS * 2.15);
    const toMap = (x, z) => [S / 2 + x * scale, S / 2 + z * scale];
    ctx.clearRect(0, 0, S, S);
    // Ilha / Deserto (5.9)
    const desertMap = this.mapId === 'deserto';
    const neonMap = this.mapId === 'neon';
    ctx.fillStyle = neonMap ? '#23234a' : desertMap ? '#eec98e' : '#67b34d';
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, MAP_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();
    // 3.4: Nova Laranja no minimapa (área cinza + nome)
    {
      const [cx0, cy0] = toMap(CITY.minX, CITY.minZ);
      const [cx1, cy1] = toMap(CITY.maxX, CITY.maxZ);
      ctx.fillStyle = neonMap ? 'rgba(70,40,120,.95)' : desertMap ? 'rgba(150,110,80,.9)' : 'rgba(120,130,140,.85)';
      ctx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 1;
      for (const sx of [130, 215, 300]) {
        const [lx] = toMap(sx, 0);
        ctx.beginPath(); ctx.moveTo(lx, cy0); ctx.lineTo(lx, cy1); ctx.stroke();
      }
      for (const sz of [-100, -165, -230]) {
        const [, ly] = toMap(0, sz);
        ctx.beginPath(); ctx.moveTo(cx0, ly); ctx.lineTo(cx1, ly); ctx.stroke();
      }
      // 7.0.1: rótulo curto numa só linha, dentro de pílula escura centrada
      // no retângulo da cidade (24x20 px no minimapa de 150 px): o texto
      // "LABORATÓRIO" em 2 linhas estourava o retângulo e se sobrepunha.
      const mapLabel = (text, x, y, font = '900 8px system-ui, sans-serif') => {
        ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = 'rgba(8,8,24,.72)';
        ctx.fillRect(x - w / 2, y - 6, w, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, x, y + 0.5);
        ctx.textBaseline = 'alphabetic';
      };
      mapLabel(neonMap ? '🧪 LAB' : desertMap ? '🏭 REF' : '🏙️ NOVA', (cx0 + cx1) / 2, (cy0 + cy1) / 2);
      if (desertMap) { const [ox, oy] = toMap(36, 36); mapLabel('🌴 OÁSIS', ox, oy, '900 8px system-ui, sans-serif'); }
      if (neonMap) { const [px2, py2] = toMap(-170, 440); mapLabel('🎡 PARQUE', px2, py2, '900 8px system-ui, sans-serif'); const [ex, ey] = toMap(-80, -300); mapLabel('🚈 ESTAÇÃO', ex, ey, '900 8px system-ui, sans-serif'); }
    }
    // Zona atual
    const [zx, zy] = toMap(zone.x, zone.z);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(zx, zy, zone.r * scale, 0, Math.PI * 2);
    ctx.stroke();
    // Próxima zona
    if (zone.nextR && Math.abs(zone.nextR - zone.r) > 1) {
      const [nx, ny] = toMap(zone.nextX, zone.nextZ);
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(nx, ny, zone.nextR * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Tiros recentes próximos
    ctx.fillStyle = '#ff4040';
    for (const s of shots) {
      const [sx, sy] = toMap(s.x, s.z);
      ctx.beginPath();
      ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
      ctx.fill(); ctx.strokeStyle='rgba(0,0,0,.7)'; ctx.lineWidth=1; ctx.stroke(); // 4.2
    }
    // Airdrop
    if (airdrop) {
      const [ax, ay] = toMap(airdrop.x, airdrop.z);
      ctx.fillStyle = '#ffd23f';
      ctx.strokeStyle = '#7a4d00';
      ctx.lineWidth = 1.4;
      ctx.fillRect(ax - 5, ay - 5, 10, 10);
      ctx.strokeRect(ax - 5, ay - 5, 10, 10);
    }
    // Rota do avião (linha tracejada) e posição atual dele
    if (plane) {
      const [x1, y1] = toMap(plane.x1, plane.z1);
      const [x2, y2] = toMap(plane.x2, plane.z2);
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
      if (plane.active) {
        const [ax, ay] = toMap(plane.x, plane.z);
        ctx.font = '15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('✈️', ax, ay + 5);
      }
    }
    // Veículos estacionados / dirigidos
    if (vehicles) {
      ctx.strokeStyle = '#7a4d00';
      ctx.lineWidth = 1.2;
      for (const v of vehicles) {
        const [vx, vy] = toMap(v.x, v.z);
        // buggy amarelo, moto rosa, picape azul
        ctx.fillStyle = { moto: '#ff2bd6', picape: '#21e6ff', esportivo: '#ff1744', caminhao: '#ff7b1c', quadriciclo: '#76ff03' }[v.tipo] || '#ffd23f'; // 3.4
        ctx.fillRect(vx - 2.5, vy - 2.5, 5, 5);
        ctx.strokeRect(vx - 2.5, vy - 2.5, 5, 5); // 4.2 menor
      }
    }
    // Bosses vivos (👑 no minimapa — 2.2)
    if (bosses) {
      ctx.font = '13px system-ui, sans-serif'; // 4.2
      ctx.textAlign = 'center';
      for (const b of bosses) {
        if (!b.alive) continue;
        const [bx, by] = toMap(b.pos.x, b.pos.z);
        ctx.fillText(b.minimapIcon || '👑', bx, by + 6); // 3.5 👹 Noel do Mal
      }
    }
    // 3.5: Papai Noel bonzinho 🎅 (a partir de 20/12)
    if (santa && santa.alive) {
      const [sx, sy] = toMap(santa.pos.x, santa.pos.z);
      ctx.font = '13px system-ui, sans-serif'; // 4.2
      ctx.textAlign = 'center';
      ctx.fillText('🎅', sx, sy + 6);
    }
    // 3.3: pings contextuais
    if (pings) {
      ctx.font = '12px system-ui, sans-serif'; // 4.2
      ctx.textAlign = 'center';
      const icons = { inimigo: '⚔️', perigo: '⚠️', loot: '📦', ir: '📍' };
      for (const p of pings) {
        const [mx, my] = toMap(p.x, p.z);
        ctx.fillText(icons[p.kind] || '📍', mx, my + 5);
      }
    }
    // Jogador (seta na direção da câmera)
    const [px, py] = toMap(player.x, player.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-yaw);
    // yaw=0 olha para -Z (norte do mapa, para cima)
    ctx.fillStyle = '#ff7b1c';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
