// Entrada unificada: teclado/mouse no PC e toque no celular.
//
// Toque: cada dedo é rastreado pelo seu pointerId num mapa, com um papel
// (joystick, olhar ou atirar). Os eventos de mover/soltar são ouvidos no
// window — não no botão — então segurar o botão de atirar e arrastar o dedo
// para fora dele continua atirando e girando a mira, ao mesmo tempo em que
// outro dedo usa o joystick e um terceiro ajusta a mira arrastando a tela.
import { clamp } from './utils.js?v=5.8.1.1.1.1.1';

const LOOK_FACTOR = 2.0;  // multiplicador do arrasto de olhar no celular
const FIRE_FACTOR = 2.0;  // idem arrastando com o dedo no botão de atirar
// 5.5: qualquer coisa dentro destes contêineres é UI de verdade — o toque
// é dela (rolar painel, digitar, clicar), nunca da câmera nem do jogo atrás.
const UI_SELECTOR = [
  '#admin-panel', '#admin-backdrop', '#lobby-panel', '#panel-backdrop',
  '#inventory-panel', '#big-map', '#end-screen', '#conn-lost', '#menu',
  '#online-wait', '#online-invite-banner', '#spectate-bar', '#wait-hud',
  'button', 'input', 'select', 'textarea', 'a', 'label',
  '#minimap', '#joystick', '.tbtn',
].join(',');
const isUiTarget = (el) => !!(el && el.closest && el.closest(UI_SELECTOR));

export class Input {
  constructor(canvas, onAction) {
    this.canvas = canvas;
    this.onAction = onAction;
    this.keys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.firing = false;
    this.fireHeld = false;
    this.mouseFiring = false;
    this.aiming = false;      // mira ADS (botão direito/tecla/botão touch)
    this.aimTouch = false;
    this.aimKey = false;
    this.aimMouse = false;
    this.joyX = 0;   // -1..1 (direita)
    this.joyY = 0;   // -1..1 (frente)
    this.pointers = new Map(); // pointerId -> { role, lastX, lastY, el }
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    if (this.isTouch) document.body.classList.add('touch');
    this.active = false;
    // Sensibilidade da mira touch (ajustável no menu, salva no aparelho).
    this.touchSens = 1;
    try {
      const saved = parseFloat(localStorage.getItem('ilha-sens'));
      if (saved >= 0.6 && saved <= 1.6) this.touchSens = saved;
    } catch { /* sem localStorage: usa o padrão */ }
    this.bindKeyboard();
    this.bindMouse();
    this.bindTouch();
    this.bindSensSlider();
  }

  bindSensSlider() {
    const slider = document.getElementById('sens-range');
    if (!slider) return;
    slider.value = String(Math.round(this.touchSens * 100));
    slider.addEventListener('input', () => {
      this.touchSens = clamp(parseInt(slider.value, 10) / 100 || 1, 0.6, 1.6);
      try { localStorage.setItem('ilha-sens', String(this.touchSens)); } catch { /* ignora */ }
    });
  }

  syncAiming() {
    this.aiming = !!(this.aimTouch || this.aimKey || this.aimMouse);
  }

  syncFiring() {
    let firing = this.mouseFiring;
    if (!firing) {
      for (const p of this.pointers.values()) {
        if (p.role === 'fire') { firing = true; break; }
      }
    }
    this.firing = firing;
    this.fireHeld = firing;
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      // 5.5: digitando num campo, a tecla é do campo — nada de pular,
      // trocar arma ou perder o espaço enquanto escreve nome/anúncio.
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
        if (e.code === 'Escape') t.blur();
        return;
      }
      if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (!this.active) return;
      if (e.code === 'KeyV' || e.code === 'ShiftRight') { this.aimKey = true; this.syncAiming(); }
      const map = {
        Space: 'jump', KeyR: 'reload', KeyQ: 'swap', Digit1: 'weapon1', Digit2: 'weapon2',
        KeyF: 'barrier', KeyH: 'heal', Digit4: 'heal', KeyE: 'vehicle', KeyG: 'smoke', KeyT: 'energy',
        KeyC: 'crouch', ControlLeft: 'crouch', // 2.2: agachar (correndo = slide 3.2)
        KeyB: 'grenade', KeyN: 'grenadeCycle', // 3.2: utilitários
        KeyP: 'ping', KeyI: 'inventory', Tab: 'inventory', KeyY: 'chat', // 3.3
        KeyL: 'launch', KeyU: 'shieldcell', // 3.4 trampolim/célula
      };
      if (map[e.code]) this.onAction(map[e.code]);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyV' || e.code === 'ShiftRight') { this.aimKey = false; this.syncAiming(); }
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseFiring = false;
      this.aimTouch = false; this.aimKey = false; this.aimMouse = false;
      this.syncAiming();
      this.pointers.clear();
      this.joyX = 0; this.joyY = 0;
      if (this.setKnob) this.setKnob(0, 0);
      document.querySelectorAll('.tbtn.pressed').forEach((b) => b.classList.remove('pressed'));
      this.syncFiring();
    });
  }

  bindMouse() {
    document.addEventListener('mousemove', (e) => {
      if (!this.active || document.pointerLockElement !== this.canvas) return;
      this.lookDX += e.movementX;
      this.lookDY += e.movementY;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.active || this.isTouch) return;
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock?.();
        return;
      }
      if (e.button === 0) { this.mouseFiring = true; this.syncFiring(); }
      if (e.button === 2) { this.aimMouse = true; this.syncAiming(); } // botão direito = mira ADS
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.mouseFiring = false; this.syncFiring(); }
      if (e.button === 2) { this.aimMouse = false; this.syncAiming(); }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  bindTouch() {
    const joy = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    const setKnob = (dx, dy) => {
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    this.setKnob = setKnob;

    const capture = (el, id) => {
      try { el.setPointerCapture(id); } catch { /* window ouve mesmo sem captura */ }
    };

    // Joystick (polegar esquerdo).
    joy.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      this.pointers.set(e.pointerId, { role: 'joystick', lastX: e.clientX, lastY: e.clientY, el: joy });
      capture(joy, e.pointerId);
      this.updateJoystick(e);
    });

    // Arrastar na tela gira a câmera/mira. 5.5: ouvido no WINDOW, não só
    // no canvas — HUD decorativa (vida, arma, avisos) e qualquer área
    // livre viram arrasto de câmera; só UI de verdade (botão, painel,
    // input, minimapa, joystick) fica de fora. Antes, dedo que começava
    // sobre elemento da HUD simplesmente não pegava ("às vezes pega").
    // Vários dedos podem olhar ao mesmo tempo; nenhum cancela tiro ou
    // joystick (papel por pointerId, botões registram antes no bubble).
    window.addEventListener('pointerdown', (e) => {
      if (!this.active || e.pointerType === 'mouse') return;
      if (this.pointers.has(e.pointerId) || isUiTarget(e.target)) return;
      e.preventDefault();
      this.pointers.set(e.pointerId, { role: 'look', lastX: e.clientX, lastY: e.clientY, el: this.canvas });
      capture(this.canvas, e.pointerId);
    });

    // Botões de atirar (direito grande e lateral esquerdo): segurar atira
    // sem parar e arrastar o mesmo dedo mira, mesmo fora do botão.
    document.querySelectorAll('.fire-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        e.preventDefault();
        this.pointers.set(e.pointerId, { role: 'fire', lastX: e.clientX, lastY: e.clientY, el: btn });
        btn.classList.add('pressed');
        capture(btn, e.pointerId);
        this.syncFiring();
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // Botão de mira ADS (touch): segurar mira com zoom; arrastar ajusta.
    const aimBtn = document.getElementById('btn-aim');
    if (aimBtn) {
      aimBtn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        e.preventDefault();
        this.pointers.set(e.pointerId, { role: 'aim', lastX: e.clientX, lastY: e.clientY, el: aimBtn });
        aimBtn.classList.add('pressed');
        capture(aimBtn, e.pointerId);
        this.aimTouch = true;
        this.syncAiming();
      });
      aimBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // Botões de ação (pular, recarregar etc.): disparam ao tocar.
    document.querySelectorAll('.tbtn[data-action]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        e.preventDefault();
        this.pointers.set(e.pointerId, { role: 'action', lastX: e.clientX, lastY: e.clientY, el: btn });
        btn.classList.add('pressed');
        capture(btn, e.pointerId);
        if (this.active) this.onAction(btn.dataset.action);
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // Mover/soltar ouvidos no window: o dedo pode sair do botão, passar
    // sobre outros elementos ou perder a captura sem perder o controle.
    window.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      if (e.pointerType !== 'mouse') e.preventDefault();
      // 5.5: eventos agrupados do navegador (coalesced) somados — arrasto
      // rápido não perde pedaço do movimento entre um frame e outro.
      let dx = 0, dy = 0;
      const events = (e.getCoalescedEvents && e.getCoalescedEvents()) || [e];
      for (const ev of events.length ? events : [e]) {
        dx += ev.clientX - p.lastX;
        dy += ev.clientY - p.lastY;
        p.lastX = ev.clientX;
        p.lastY = ev.clientY;
      }
      if (p.role === 'joystick') {
        this.updateJoystick(e);
      } else if (p.role === 'look') {
        this.lookDX += dx * LOOK_FACTOR * this.touchSens;
        this.lookDY += dy * LOOK_FACTOR * this.touchSens;
      } else if (p.role === 'fire') {
        this.lookDX += dx * FIRE_FACTOR * this.touchSens;
        this.lookDY += dy * FIRE_FACTOR * this.touchSens;
      } else if (p.role === 'aim') {
        this.lookDX += dx * 1.1 * this.touchSens;
        this.lookDY += dy * 1.1 * this.touchSens;
      }
    }, { passive: false });

    const endPointer = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      this.pointers.delete(e.pointerId);
      if (p.role === 'joystick') {
        // Só zera se nenhum outro dedo assumiu o joystick.
        let still = false;
        for (const q of this.pointers.values()) if (q.role === 'joystick') still = true;
        if (!still) { this.joyX = 0; this.joyY = 0; setKnob(0, 0); }
      }
      if (p.role === 'aim') {
        let stillAim = false;
        for (const q of this.pointers.values()) if (q.role === 'aim') stillAim = true;
        if (!stillAim) { this.aimTouch = false; this.syncAiming(); }
      }
      if (p.el && p.el.classList) {
        let stillOnEl = false;
        for (const q of this.pointers.values()) if (q.el === p.el) stillOnEl = true;
        if (!stillOnEl) p.el.classList.remove('pressed');
      }
      this.syncFiring();
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    // Cinto e suspensório contra o navegador roubar o gesto (rolagem/zoom)
    // no meio da partida, o que cancelaria os ponteiros. 5.5: SÓ para
    // gesto do jogo (canvas/controles/dedo com papel ativo) — dentro de
    // painel/modal/input o touchmove é livre pra rolar e digitar. Antes
    // o preventDefault global travava o scroll do admin/inventário na
    // partida (input.active continuava true com o painel aberto).
    document.addEventListener('touchmove', (e) => {
      if (!this.active || isUiTarget(e.target)) return;
      e.preventDefault();
    }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  updateJoystick(e) {
    const joy = document.getElementById('joystick');
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy), max = r.width / 2 - 6;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    this.joyX = dx / max;
    this.joyY = -dy / max;
    this.setKnob(dx, dy);
  }

  // Vetor de movimento desejado: x = lado, y = frente (-1..1)
  moveVector() {
    let x = this.joyX, y = this.joyY;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, magnitude: clamp(len, 0, 1) };
  }

  // 3.2: inclinar (lean) segurando Z/X no PC — Q/E já são trocar arma/
  // veículo, então lean não rouba tecla existente. Touch: sem botão novo
  // (cluster intacto); slide/vault cobrem o movimento no celular.
  get lean() {
    return (this.keys.has('KeyX') ? 1 : 0) - (this.keys.has('KeyZ') ? 1 : 0);
  }

  get running() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ||
      Math.hypot(this.joyX, this.joyY) > 0.92;
  }

  consumeLook() {
    const d = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = 0; this.lookDY = 0;
    return d;
  }
}
