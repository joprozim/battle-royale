// Veículos do Ilha Laranja: buggies simples feitos de primitivas,
// estacionados nas estradas. Só o jogador dirige; bots não dirigem.
// Convenção de yaw igual à dos personagens: frente = (-sin(yaw), -cos(yaw)).
import * as THREE from 'three';

const CAR_COLORS = [0xff7b1c, 0x21e6ff, 0xff2bd6, 0xffd23f, 0x8dff9a, 0xff5252, 0x4ce4ff, 0xf4f6f8, 0x9b59b6, 0x2ecc71];

// Pontos nas estradas (fora das casas/árvores): {x, z, yaw}
export const VEHICLE_SPOTS = [
  { x: 24, z: 4, yaw: -Math.PI / 2 },
  { x: -46, z: -4, yaw: Math.PI / 2 },
  { x: 96, z: 3, yaw: Math.PI / 2 },
  { x: -120, z: 4, yaw: -Math.PI / 2 },
  { x: 3.5, z: 80, yaw: 0 },
  { x: -3.5, z: -110, yaw: Math.PI },
  { x: 146, z: -70, yaw: 0 },
  { x: -174, z: 60, yaw: Math.PI },
  { x: 80, z: -166, yaw: Math.PI / 2 },
  { x: -90, z: 144, yaw: -Math.PI / 2 },
  { x: 44, z: -30, yaw: 0 },
];

const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });
// Buggy 12% maior na 1.3: ~4,7 m de comprimento, proporcional ao personagem de 1,90 m.
export const BUGGY_SCALE = 1.12;

function makeWheel() {
  const pivot = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 10), mat(0x1c2733));
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  pivot.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 8), mat(0xd9e2e8));
  hub.rotation.z = Math.PI / 2;
  pivot.add(hub);
  return pivot;
}

export function makeBuggyMesh(color) {
  const g = new THREE.Group();
  g.scale.setScalar(BUGGY_SCALE);
  const bodyMat = mat(color);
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

export function updateVehicleCollider(car) {
  // AABB aproximado pela silhueta girada (meia-largura 1.29, meio-comprimento 2.46)
  const c = Math.abs(Math.cos(car.yaw)), s = Math.abs(Math.sin(car.yaw));
  const ex = c * 1.29 + s * 2.46;
  const ez = s * 1.29 + c * 2.46;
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
    const { group, wheels } = makeBuggyMesh(color);
    parent.add(group);
    const car = {
      group, wheels, color,
      x: spot.x, z: spot.z, yaw: spot.yaw,
      speed: 0, steer: 0,
      collider: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, top: 1.74 },
    };
    syncVehicle(car);
    return car;
  });
  return cars;
}
