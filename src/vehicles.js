// Veículos do Ilha Laranja (2.0): buggy, moto rápida e picape resistente,
// feitos de primitivas e estacionados nas estradas do mapa gigante.
// Só o jogador dirige; bots não dirigem.
// Convenção de yaw igual à dos personagens: frente = (-sin(yaw), -cos(yaw)).
import * as THREE from 'three';
import { getTexture } from './textures.js?v=5.8.1.1.1.1.1';

const CAR_COLORS = [0xff7b1c, 0x21e6ff, 0xff2bd6, 0xffd23f, 0x8dff9a, 0xff5252, 0x4ce4ff, 0xf4f6f8, 0x9b59b6, 0x2ecc71];

// Tipos de veículo: velocidade, aceleração, câmera e tamanho próprios.
export const VEHICLE_TYPES = {
  // 5.8: veículos ~15% menores; halfW/halfL/top = visual real do modelo.
  buggy:  { nome: 'Buggy', emoji: '🚗', maxSpeed: 23, reverse: 7, accel: 15, brake: 26, turn: 1.65, camDist: 8.3, camH: 2.2, enterR: 5.0, exitOff: 2.7, radius: 1.85, halfW: 1.26, halfL: 2.25, top: 2.20, engine: 1, ram: 18 },
  moto:   { nome: 'Moto', emoji: '🏍️', maxSpeed: 31, reverse: 5, accel: 21, brake: 30, turn: 2.15, camDist: 6.7, camH: 1.9, enterR: 3.7, exitOff: 1.8, radius: 0.8, halfW: 0.40, halfL: 1.33, top: 1.31, engine: 1.5, ram: 11 },
  picape: { nome: 'Picape', emoji: '🛻', maxSpeed: 20, reverse: 7, accel: 12, brake: 24, turn: 1.35, camDist: 9.4, camH: 2.5, enterR: 5.4, exitOff: 3.0, radius: 2.0, halfW: 1.24, halfL: 2.63, top: 2.12, engine: 0.8, ram: 26 },
  // 3.4: carros novos distintos (modelo/som/handling próprios).
  esportivo: { nome: 'Esportivo Neon', emoji: '🏎️', maxSpeed: 38, reverse: 9, accel: 26, brake: 34, turn: 1.9, camDist: 8.6, camH: 2.0, enterR: 4.8, exitOff: 2.9, radius: 1.7, halfW: 1.25, halfL: 3.05, top: 1.24, engine: 1.6, ram: 9 },
  caminhao: { nome: 'Caminhão Laranja', emoji: '🚚', maxSpeed: 17, reverse: 6, accel: 9, brake: 20, turn: 1.0, camDist: 12.2, camH: 3.2, enterR: 6.2, exitOff: 3.8, radius: 2.8, halfW: 1.76, halfL: 4.14, top: 3.57, engine: 0.62, ram: 48 },
  quadriciclo: { nome: 'Quadriciclo', emoji: '🛞', maxSpeed: 27, reverse: 6, accel: 20, brake: 28, turn: 2.5, camDist: 7.2, camH: 2.0, enterR: 4.0, exitOff: 2.2, radius: 1.15, halfW: 0.72, halfL: 1.56, top: 1.25, engine: 1.35, ram: 13 },
};

// Pontos nas estradas do mapa 1700x1700 (2.5): {x, z, yaw, tipo}
export const VEHICLE_SPOTS = [
  { x: 35, z: 5, yaw: -Math.PI / 2, tipo: 'buggy' },
  { x: -83, z: -5, yaw: Math.PI / 2, tipo: 'moto' },
  { x: 177, z: 4, yaw: Math.PI / 2, tipo: 'picape' },
  { x: -224, z: 5, yaw: -Math.PI / 2, tipo: 'buggy' },
  { x: 354, z: -5, yaw: Math.PI / 2, tipo: 'moto' },
  { x: -389, z: 4, yaw: -Math.PI / 2, tipo: 'picape' },
  { x: 5, z: 142, yaw: 0, tipo: 'moto' },
  { x: -5, z: -201, yaw: Math.PI, tipo: 'buggy' },
  { x: 4, z: 330, yaw: 0, tipo: 'picape' },
  { x: -4, z: -378, yaw: Math.PI, tipo: 'moto' },
  { x: 5, z: -507, yaw: 0, tipo: 'buggy' },
  { x: -5, z: 507, yaw: Math.PI, tipo: 'buggy' },
  { x: 293, z: -130, yaw: 0, tipo: 'buggy' },
  { x: -333, z: 112, yaw: Math.PI, tipo: 'moto' },
  { x: 142, z: -333, yaw: Math.PI / 2, tipo: 'picape' },
  { x: -165, z: 274, yaw: -Math.PI / 2, tipo: 'buggy' },
  { x: 83, z: 274, yaw: Math.PI / 2, tipo: 'moto' },
  { x: -189, z: -333, yaw: -Math.PI / 2, tipo: 'buggy' },
  { x: 354, z: 177, yaw: 0, tipo: 'moto' },
  { x: -295, z: -295, yaw: Math.PI / 2, tipo: 'picape' },
  { x: 496, z: 5, yaw: Math.PI / 2, tipo: 'picape' },
  { x: -507, z: -5, yaw: -Math.PI / 2, tipo: 'moto' },
  { x: 661, z: 5, yaw: Math.PI / 2, tipo: 'buggy' },
  { x: -661, z: -5, yaw: -Math.PI / 2, tipo: 'picape' },
  { x: 5, z: 661, yaw: 0, tipo: 'moto' },
  { x: -5, z: -661, yaw: Math.PI, tipo: 'buggy' },
  { x: 380, z: 212, yaw: 0, tipo: 'moto' },
  { x: -432, z: -212, yaw: Math.PI, tipo: 'picape' },
  { x: 680, z: 4, yaw: Math.PI / 2, tipo: 'moto' },
  { x: -680, z: -4, yaw: -Math.PI / 2, tipo: 'buggy' },
  { x: 4, z: 680, yaw: 0, tipo: 'picape' },
  { x: -4, z: -680, yaw: Math.PI, tipo: 'moto' },
  { x: 391, z: 430, yaw: 0, tipo: 'buggy' },
  { x: -444, z: -430, yaw: Math.PI, tipo: 'picape' },
  // 3.4: Nova Laranja — estacionamento e avenidas da cidade
  { x: 318, z: -66, yaw: Math.PI / 2, tipo: 'esportivo' },
  { x: 330, z: -66, yaw: Math.PI / 2, tipo: 'esportivo' },
  { x: 342, z: -66, yaw: Math.PI / 2, tipo: 'quadriciclo' },
  { x: 324, z: -86, yaw: 0, tipo: 'caminhao' },
  { x: 215, z: -128, yaw: 0, tipo: 'esportivo' },
  { x: 130, z: -196, yaw: 0.02, tipo: 'caminhao' },
  { x: 300, z: -196, yaw: -0.05, tipo: 'quadriciclo' },
  { x: 262, z: -165, yaw: Math.PI / 2, tipo: 'esportivo' },
  { x: 168, z: -100, yaw: Math.PI / 2, tipo: 'quadriciclo' },
  // 3.4: espalhados pela ilha
  { x: 8, z: -468, yaw: 0.03, tipo: 'esportivo' },
  { x: -240, z: 8, yaw: Math.PI / 2, tipo: 'caminhao' },
  { x: 420, z: 210, yaw: 0.7, tipo: 'quadriciclo' },
  { x: -460, z: -260, yaw: -0.5, tipo: 'quadriciclo' },
  { x: 96, z: 520, yaw: 0.1, tipo: 'caminhao' },
];

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.22, ...opts }); // 4.0 pintura com brilho
// 5.8: buggy ~4,5 m de comprimento, proporcional ao personagem de 1,80 m.
export const BUGGY_SCALE = 1.07;

function makeWheel(r = 0.42, w = 0.32) {
  const pivot = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 10), mat(0x1c2733));
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  pivot.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.48, w + 0.04, 8), mat(0xd9e2e8));
  hub.rotation.z = Math.PI / 2;
  pivot.add(hub);
  return pivot;
}

export function makeBuggyMesh(color) {
  const g = new THREE.Group();
  g.scale.setScalar(BUGGY_SCALE);
  const bodyMat = mat(color, { map: getTexture('metal') }); // 2.2: metal texturizado
  // Chassi (comprimento no eixo Z, frente para -Z)
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.62, 4.2), bodyMat);
  body.position.y = 0.68;
  body.castShadow = true;
  g.add(body);
  // Capô inclinado na frente
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.34, 1.1), bodyMat);
  hood.position.set(0, 0.92, -1.7);
  hood.rotation.x = 0.22;
  hood.castShadow = true;
  g.add(hood);
  // Cabine aberta com para-brisa
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 1.9), mat(0x27364a));
  cabin.position.set(0, 1.12, 0.35);
  g.add(cabin);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.75, 0.08),
    new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.75 }));
  windshield.position.set(0, 1.55, -0.62);
  windshield.rotation.x = -0.3;
  g.add(windshield);
  // Santo-antônio atrás
  const barGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.15, 6);
  for (const sx of [-0.8, 0.8]) {
    const bar = new THREE.Mesh(barGeo, mat(0x39485c));
    bar.position.set(sx, 1.45, 1.25);
    g.add(bar);
  }
  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.7, 6), mat(0x39485c));
  topBar.rotation.z = Math.PI / 2;
  topBar.position.set(0, 2.0, 1.25);
  g.add(topBar);
  // Faróis
  const lightGeo = new THREE.BoxGeometry(0.34, 0.2, 0.1);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0 });
  for (const sx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(lightGeo, lightMat);
    hl.position.set(sx, 0.82, -2.12);
    g.add(hl);
  }
  // Rodas (pivôs na frente giram com a direção)
  const wheels = {};
  const defs = { fl: [-1.02, -1.42], fr: [1.02, -1.42], rl: [-1.02, 1.42], rr: [1.02, 1.42] };
  for (const [key, [wx, wz]] of Object.entries(defs)) {
    const w = makeWheel();
    w.position.set(wx, 0.42, wz);
    g.add(w);
    wheels[key] = w;
  }
  return { group: g, wheels };
}


export function makeMotoMesh(color) {
  const g = new THREE.Group();
  g.scale.setScalar(0.94); // 5.8
  const bodyMat = mat(color, { map: getTexture('metal') }); // 2.2: metal texturizado
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 1.15), bodyMat);
  tank.position.set(0, 0.82, -0.15); tank.castShadow = true; g.add(tank);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.95), mat(0x1c2733));
  seat.position.set(0, 0.92, 0.55); g.add(seat);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.05, 6), mat(0x9aa7b4));
  fork.position.set(0, 0.72, -0.95); fork.rotation.x = 0.42; g.add(fork);
  const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.85, 6), mat(0x39485c));
  bars.rotation.z = Math.PI / 2; bars.position.set(0, 1.18, -0.78); g.add(bars);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.7 }));
  shield.position.set(0, 1.12, -1.02); shield.rotation.x = -0.35; g.add(shield);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.1),
    new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
  head.position.set(0, 0.92, -1.18); g.add(head);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.9, 8), mat(0xb8c4ce));
  exhaust.rotation.x = Math.PI / 2; exhaust.position.set(0.28, 0.42, 0.55); g.add(exhaust);
  const wheels = {};
  const front = makeWheel(0.4, 0.16); front.position.set(0, 0.4, -1.05); g.add(front);
  const rear = makeWheel(0.42, 0.2); rear.position.set(0, 0.42, 0.95); g.add(rear);
  wheels.fl = wheels.fr = front; wheels.rl = wheels.rr = rear;
  return { group: g, wheels };
}

export function makePicapeMesh(color) {
  const g = new THREE.Group();
  g.scale.setScalar(0.94); // 5.8
  const bodyMat = mat(color, { map: getTexture('metal') }); // 2.2: metal texturizado
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.85, 5.6), bodyMat);
  body.position.y = 0.85; body.castShadow = true; g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.0, 2.1), bodyMat);
  cabin.position.set(0, 1.75, -0.7); cabin.castShadow = true; g.add(cabin);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.62, 1.9),
    new THREE.MeshBasicMaterial({ color: 0x9fd4ef, transparent: true, opacity: 0.85 }));
  glass.position.set(0, 1.92, -0.7); g.add(glass);
  // Caçamba aberta atrás
  for (const sx of [-1.08, 1.08]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 2.3), bodyMat);
    side.position.set(sx, 1.45, 1.55); g.add(side);
  }
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.62, 0.14), bodyMat);
  tailgate.position.set(0, 1.45, 2.72); g.add(tailgate);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 1.2), mat(0xb07a45));
  crate.position.set(-0.4, 1.55, 1.7); crate.castShadow = true; g.add(crate);
  const lightGeo = new THREE.BoxGeometry(0.4, 0.24, 0.1);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0 });
  for (const sx of [-0.78, 0.78]) {
    const hl = new THREE.Mesh(lightGeo, lightMat);
    hl.position.set(sx, 0.95, -2.82); g.add(hl);
  }
  const wheels = {};
  const defs = { fl: [-1.12, -1.85], fr: [1.12, -1.85], rl: [-1.12, 1.85], rr: [1.12, 1.85] };
  for (const [key, [wx, wz]] of Object.entries(defs)) {
    const w = makeWheel(0.52, 0.4);
    w.position.set(wx, 0.52, wz);
    g.add(w);
    wheels[key] = w;
  }
  return { group: g, wheels };
}

// 3.4: helpers dos modelos novos (mesma convenção: frente -Z).
const paintMat = (color) => mat(color, { map: getTexture('metal') });
function addBox(group, material, sx, sy, sz, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  group.add(m);
  return m;
}
function addWheel(group, x, y, z, r, w) {
  const pivot = makeWheel(r, w);
  pivot.position.set(x, y, z);
  group.add(pivot);
  return pivot;
}
const wheelsObj = (arr) => {
  const o = { fl: arr[0], fr: arr[1], rl: arr[2], rr: arr[3] };
  arr.slice(4).forEach((w, i) => { o['extra' + i] = w; });
  return o;
};

// 3.4 🏎️ Esportivo Neon: baixo, largo, aerofólio e neon embaixo.
function buildEsportivo(color) {
  const group = new THREE.Group();
  group.scale.setScalar(0.83); // 5.8
  const wheels = [];
  const body = paintMat(color);
  const dark = new THREE.MeshStandardMaterial({ color: 0x14181d, map: getTexture('metal') });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ef, transparent: true, opacity: 0.72 });
  const neon = new THREE.MeshBasicMaterial({ color });
  addBox(group, body, 2.9, 0.5, 5.9, 0, 0.55, 0); // corpo baixo e largo
  const nose = addBox(group, body, 2.6, 0.34, 1.5, 0, 0.42, -3.1);
  nose.rotation.x = 0.16; // bico inclinado
  addBox(group, dark, 2.7, 0.3, 0.5, 0, 0.32, -3.55); // para-choque/grade
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xfff6c9 }), 0.62, 0.18, 0.1, -0.95, 0.62, -3.62); // faróis
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xfff6c9 }), 0.62, 0.18, 0.1, 0.95, 0.62, -3.62);
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xff2244 }), 2.3, 0.16, 0.1, 0, 0.72, 2.98); // lanterna inteira
  const cabin = addBox(group, glass, 2.1, 0.62, 2.6, 0, 1.08, 0.35);
  cabin.rotation.x = -0.06;
  addBox(group, body, 2.2, 0.14, 2.2, 0, 1.42, 0.5); // teto
  addBox(group, dark, 0.16, 0.5, 0.5, -1.15, 1.05, 2.7); // suportes do aerofólio
  addBox(group, dark, 0.16, 0.5, 0.5, 1.15, 1.05, 2.7);
  const wing = addBox(group, body, 3.0, 0.12, 0.85, 0, 1.36, 2.85);
  wing.rotation.x = -0.14;
  addBox(group, neon, 3.0, 0.09, 6.0, 0, 0.16, 0); // neon embaixo
  addBox(group, dark, 0.5, 0.22, 0.7, 0, 0.5, 3.15); // escapamento central
  for (const [x, z] of [[-1.32, -2.05], [1.32, -2.05], [-1.32, 2.05], [1.32, 2.05]]) {
    wheels.push(addWheel(group, x, 0.46, z, 0.46, 0.42));
  }
  return { group, wheels: wheelsObj(wheels) };
}

// 3.4 🚚 Caminhão Laranja: cabine alta + baú enorme com faixa da ilha.
function buildCaminhao(color) {
  const group = new THREE.Group();
  group.scale.setScalar(0.87); // 5.8
  const wheels = [];
  const body = paintMat(color);
  const dark = new THREE.MeshStandardMaterial({ color: 0x263238, map: getTexture('metal') });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ef, transparent: true, opacity: 0.78 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, map: getTexture('wall') });
  addBox(group, dark, 3.4, 0.5, 9.2, 0, 0.75, 0); // chassi
  addBox(group, body, 3.6, 1.7, 2.2, 0, 1.85, -3.5); // cabine
  addBox(group, glass, 3.3, 1.0, 0.12, 0, 2.35, -4.62); // para-brisa
  addBox(group, body, 3.7, 0.5, 2.3, 0, 2.95, -3.5); // teto da cabine
  addBox(group, dark, 3.5, 0.6, 0.4, 0, 0.95, -4.7); // para-choque
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xfff6c9 }), 0.7, 0.34, 0.1, -1.25, 1.35, -4.72);
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xfff6c9 }), 0.7, 0.34, 0.1, 1.25, 1.35, -4.72);
  addBox(group, dark, 0.14, 0.7, 0.4, -1.95, 2.5, -4.3); // retrovisores
  addBox(group, dark, 0.14, 0.7, 0.4, 1.95, 2.5, -4.3);
  addBox(group, boxMat, 3.8, 2.9, 6.4, 0, 2.45, 1.3); // baú
  addBox(group, paintMat(0xff7b1c), 3.86, 0.85, 6.46, 0, 2.2, 1.3); // faixa laranja
  addBox(group, dark, 3.86, 0.3, 6.46, 0, 3.95, 1.3); // borda do teto
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xff2244 }), 0.6, 0.3, 0.1, -1.4, 1.1, 4.56);
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xff2244 }), 0.6, 0.3, 0.1, 1.4, 1.1, 4.56);
  for (const [x, z] of [[-1.6, -3.4], [1.6, -3.4], [-1.6, 1.9], [1.6, 1.9], [-1.6, 3.5], [1.6, 3.5]]) {
    wheels.push(addWheel(group, x, 0.62, z, 0.62, 0.5));
  }
  return { group, wheels: wheelsObj(wheels) };
}

// 3.4 🛞 Quadriciclo: sem teto, pneus gordos, guidão e bagageiro.
function buildQuadriciclo(color) {
  const group = new THREE.Group();
  group.scale.setScalar(0.85); // 5.8
  const wheels = [];
  const body = paintMat(color);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c2126, map: getTexture('metal') });
  addBox(group, body, 1.5, 0.42, 2.9, 0, 0.72, 0); // corpo
  const front = addBox(group, body, 1.35, 0.4, 1.1, 0, 0.92, -1.35);
  front.rotation.x = 0.22; // frente inclinada
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xfff6c9 }), 0.72, 0.24, 0.1, 0, 0.98, -1.92); // farol
  addBox(group, dark, 0.85, 0.28, 1.7, 0, 1.02, 0.45); // banco comprido
  addBox(group, dark, 1.7, 0.14, 0.9, 0, 0.42, -1.25); // para-lamas dianteiros
  addBox(group, dark, 1.7, 0.14, 1.0, 0, 0.46, 1.25); // para-lamas traseiros
  addBox(group, dark, 1.3, 0.1, 0.85, 0, 1.18, 1.45); // bagageiro
  const bar = addBox(group, dark, 1.15, 0.09, 0.09, 0, 1.42, -0.85); // guidão
  void bar;
  const column = addBox(group, dark, 0.12, 0.65, 0.12, 0, 1.15, -0.8);
  column.rotation.x = 0.3;
  addBox(group, new THREE.MeshBasicMaterial({ color: 0xff2244 }), 0.5, 0.16, 0.08, 0, 0.85, 1.72);
  for (const [x, z] of [[-0.82, -1.25], [0.82, -1.25], [-0.82, 1.25], [0.82, 1.25]]) {
    wheels.push(addWheel(group, x, 0.44, z, 0.44, 0.46));
  }
  return { group, wheels: wheelsObj(wheels) };
}

export function makeVehicleMesh(tipo, color) {
  if (tipo === 'moto') return makeMotoMesh(color);
  if (tipo === 'picape') return makePicapeMesh(color);
  if (tipo === 'esportivo') return buildEsportivo(color);
  if (tipo === 'caminhao') return buildCaminhao(color);
  if (tipo === 'quadriciclo') return buildQuadriciclo(color);
  return makeBuggyMesh(color);
}

export function updateVehicleCollider(car) {
  // AABB aproximado pela silhueta girada do tipo de veículo
  const st = car.stats || VEHICLE_TYPES.buggy;
  const c = Math.abs(Math.cos(car.yaw)), s = Math.abs(Math.sin(car.yaw));
  const ex = c * st.halfW + s * st.halfL;
  const ez = s * st.halfW + c * st.halfL;
  car.collider.minX = car.x - ex; car.collider.maxX = car.x + ex;
  car.collider.minZ = car.z - ez; car.collider.maxZ = car.z + ez;
}

export function syncVehicle(car) {
  car.group.position.set(car.x, 0, car.z);
  car.group.rotation.y = car.yaw;
  updateVehicleCollider(car);
}

export function createVehicles(parent) {
  const cars = VEHICLE_SPOTS.map((spot, i) => {
    const color = CAR_COLORS[i % CAR_COLORS.length];
    const tipo = spot.tipo || 'buggy';
    const stats = VEHICLE_TYPES[tipo];
    const { group, wheels } = makeVehicleMesh(tipo, color);
    parent.add(group);
    const car = {
      group, wheels, color, tipo, stats,
      x: spot.x, z: spot.z, yaw: spot.yaw,
      speed: 0, steer: 0,
      collider: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, top: stats.top },
    };
    syncVehicle(car);
    return car;
  });
  return cars;
}
