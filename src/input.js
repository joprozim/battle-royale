// Entrada unificada: teclado/mouse no PC e toque no celular.
import { clamp } from './utils.js';

export class Input {
  constructor(canvas, onAction) {
    this.canvas = canvas;
    this.onAction = onAction;
    this.keys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.firing = false;
    this.fireHeld = false;
    this.joyX = 0;   // -1..1 (direita)
    this.joyY = 0;   // -1..1 (frente)
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    if (this.isTouch) document.body.classList.add('touch');
    this.active = false;
    this.bindKeyboard();
    this.bindMouse();
    this.bindTouch();
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (!this.active) return;
      const map = {
        Space: 'jump', KeyR: 'reload', KeyQ: 'swap', Digit1: 'weapon1', Digit2: 'weapon2',
        KeyF: 'barrier', KeyH: 'heal', Digit4: 'heal',
      };
      if (map[e.code]) this.onAction(map[e.code]);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.firing = false; });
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
      if (e.button === 0) { this.firing = true; this.fireHeld = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.firing = false; this.fireHeld = false; }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  bindTouch() {
    const joy = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    let joyId = null, lookId = null, lookLast = null, fireId = null, fireLast = null;

    const setKnob = (dx, dy) => {
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };

    joy.addEventListener('pointerdown', (e) => {
      joyId = e.pointerId;
      joy.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    joy.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyId) return;
      const r = joy.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy), max = r.width / 2 - 6;
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      this.joyX = dx / max;
      this.joyY = -dy / max;
      setKnob(dx, dy);
    });
    const joyEnd = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null; this.joyX = 0; this.joyY = 0; setKnob(0, 0);
    };
    joy.addEventListener('pointerup', joyEnd);
    joy.addEventListener('pointercancel', joyEnd);

    // Arrastar no canvas (lado direito) gira a câmera.
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || e.pointerType === 'mouse') return;
      lookId = e.pointerId;
      lookLast = { x: e.clientX, y: e.clientY };
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId || !lookLast) return;
      this.lookDX += (e.clientX - lookLast.x) * 2.4;
      this.lookDY += (e.clientY - lookLast.y) * 2.4;
      lookLast = { x: e.clientX, y: e.clientY };
    });
    const lookEnd = (e) => { if (e.pointerId === lookId) { lookId = null; lookLast = null; } };
    this.canvas.addEventListener('pointerup', lookEnd);
    this.canvas.addEventListener('pointercancel', lookEnd);

    // Botão de atirar: segurar atira e arrastar mira ao mesmo tempo.
    const fireBtn = document.getElementById('btn-fire');
    fireBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      fireId = e.pointerId;
      fireLast = { x: e.clientX, y: e.clientY };
      this.firing = true; this.fireHeld = true;
      fireBtn.setPointerCapture(e.pointerId);
    });
    fireBtn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== fireId || !fireLast) return;
      this.lookDX += (e.clientX - fireLast.x) * 2.0;
      this.lookDY += (e.clientY - fireLast.y) * 2.0;
      fireLast = { x: e.clientX, y: e.clientY };
    });
    const fireEnd = (e) => {
      if (e.pointerId !== fireId) return;
      fireId = null; this.firing = false; this.fireHeld = false;
    };
    fireBtn.addEventListener('pointerup', fireEnd);
    fireBtn.addEventListener('pointercancel', fireEnd);

    document.querySelectorAll('.tbtn[data-action]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.active) this.onAction(btn.dataset.action);
      });
    });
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
