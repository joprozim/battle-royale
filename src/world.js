// Mapa low-poly próprio: ilha com vilarejos, árvores, caixas e um farol.
import * as THREE from 'three';
import { seededRng } from './utils.js';
import { MAP_SIZE } from './config.js';

const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });

function instanced(geo, material, transforms, colors = null) {
  const mesh = new THREE.InstancedMesh(geo, material, transforms.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  transforms.forEach((t, i) => {
    e.set(t.rx || 0, t.ry || 0, t.rz || 0);
    q.setFromEuler(e);
    m.compose(
      new THREE.Vector3(t.x, t.y, t.z),
      q,
      new THREE.Vector3(t.sx ?? t.s ?? 1, t.sy ?? t.s ?? 1, t.sz ?? t.s ?? 1),
    );
    mesh.setMatrixAt(i, m);
    if (colors) mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildWorld(scene) {
  const rng = seededRng(20261206);
  const colliders = [];
  const lootPoints = [];
  const half = MAP_SIZE / 2;

  // Céu, névoa e luzes
  scene.background = new THREE.Color(0x8fd3f4);
  scene.fog = new THREE.Fog(0x8fd3f4, 130, 340);
  scene.add(new THREE.HemisphereLight(0xd8f2ff, 0x5d8a4a, 0.95));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.65);
  sun.position.set(90, 140, 60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
  sun.shadow.camera.far = 340;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  scene.add(sun.target);

  // Água, areia e grama
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), mat(0x1b7fb8));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.4;
  scene.add(water);

  const sand = new THREE.Mesh(new THREE.CylinderGeometry(188, 196, 2.4, 40), mat(0xe8d29a));
  sand.position.y = -1.2;
  sand.receiveShadow = true;
  scene.add(sand);

  const grass = new THREE.Mesh(new THREE.CircleGeometry(178, 44), mat(0x67b34d));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = 0.02;
  grass.receiveShadow = true;
  scene.add(grass);

  // Manchas de grama de outro tom (instanciadas, sem colisão)
  const patches = [];
  for (let i = 0; i < 90; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 168;
    patches.push({ x: Math.cos(a) * r, y: 0.045, z: Math.sin(a) * r, rx: -Math.PI / 2, s: 4 + rng() * 11 });
  }
  const patchMesh = instanced(new THREE.CircleGeometry(1, 10), mat(0x5aa544), patches);
  patchMesh.castShadow = false;
  scene.add(patchMesh);

  // Estradas de terra cruzando a ilha
  const roadMat = mat(0xb99a68);
  for (const [w, d, x, z] of [[330, 9, 0, 0], [9, 330, 0, 0], [240, 7, -30, 82], [7, 240, 86, -24]]) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), roadMat);
    road.position.set(x, 0.035, z);
    road.receiveShadow = true;
    scene.add(road);
  }

  // ---- Vilarejos: casas instanciadas (corpo + telhado) ----
  const villages = [
    { x: -88, z: -70, n: 8 }, { x: 82, z: -88, n: 7 }, { x: -70, z: 88, n: 7 },
    { x: 96, z: 74, n: 6 }, { x: 0, z: -8, n: 6 }, { x: -128, z: 8, n: 4 }, { x: 128, z: -6, n: 4 },
  ];
  const houseBodies = [], houseRoofs = [], houseColors = [];
  const palette = [0xf6e3c5, 0xf9c784, 0xf2a65a, 0xdfe7e2, 0xf4d8cd, 0xcfe3f2, 0xffe8a3];
  const roofColors = [0xc8553d, 0xa63d2a, 0x7f5539, 0x588157];
  const placed = [];
  const tooClose = (x, z, d) => placed.some((p) => Math.hypot(p.x - x, p.z - z) < d);

  for (const v of villages) {
    for (let i = 0; i < v.n; i++) {
      let x = 0, z = 0, ok = false;
      for (let tries = 0; tries < 24 && !ok; tries++) {
        x = v.x + (rng() - 0.5) * 64;
        z = v.z + (rng() - 0.5) * 64;
        ok = Math.hypot(x, z) < 158 && !tooClose(x, z, 17) && Math.abs(x) > 8 && Math.abs(z) > 8;
      }
      if (!ok) continue;
      placed.push({ x, z });
      const w = 7 + rng() * 4, d = 7 + rng() * 4, h = 3.4 + rng() * 1.8;
      houseBodies.push({ x, y: h / 2, z, sx: w, sy: h, sz: d });
      houseColors.push(palette[Math.floor(rng() * palette.length)]);
      houseRoofs.push({ x, y: h + 1.35, z, ry: Math.PI / 4, sx: w * 0.78, sy: 2.7, sz: d * 0.78 });
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: h });
      // Loot na porta e nos fundos da casa
      lootPoints.push({ x: x + w / 2 + 1.6, z });
      lootPoints.push({ x: x - w / 2 - 1.6, z: z + (rng() - 0.5) * d });
    }
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), houseBodies, houseColors));
  const roofs = instanced(new THREE.ConeGeometry(1, 1, 4), mat(0xffffff), houseRoofs,
    houseRoofs.map((_, i) => roofColors[i % roofColors.length]));
  scene.add(roofs);

  // ---- Farol (marco central da ilha) ----
  const lighthouse = new THREE.Group();
  const lhX = 26, lhZ = -34;
  const stripeColors = [0xf4f4f4, 0xff7b1c, 0xf4f4f4, 0xff7b1c];
  stripeColors.forEach((c, i) => {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(3.1 - i * 0.32, 3.4 - i * 0.32, 4.4, 14), mat(c));
    seg.position.y = 2.2 + i * 4.4;
    seg.castShadow = true;
    lighthouse.add(seg);
  });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe98a }));
  lamp.position.y = 19.2;
  lighthouse.add(lamp);
  const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.2, 12), mat(0x33566b));
  lhRoof.position.y = 21.4;
  lighthouse.add(lhRoof);
  lighthouse.position.set(lhX, 0, lhZ);
  scene.add(lighthouse);
  colliders.push({ minX: lhX - 3.3, maxX: lhX + 3.3, minZ: lhZ - 3.3, maxZ: lhZ + 3.3, top: 17.6 });
  lootPoints.push({ x: lhX + 5.5, z: lhZ }, { x: lhX - 5.5, z: lhZ + 3 });

  // ---- Árvores instanciadas ----
  const trunks = [], canopies = [], canopyColors = [];
  for (let i = 0; i < 130; i++) {
    const a = rng() * Math.PI * 2, r = 18 + Math.sqrt(rng()) * 150;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (tooClose(x, z, 8) || Math.abs(x) < 7 || Math.abs(z) < 7) continue;
    const s = 0.8 + rng() * 0.7;
    trunks.push({ x, y: 1.1 * s, z, sx: 0.42 * s, sy: 2.2 * s, sz: 0.42 * s });
    canopies.push({ x, y: (2.2 + 1.7) * s, z, sx: 1.9 * s, sy: 3.6 * s, sz: 1.9 * s });
    canopyColors.push([0x2e7d32, 0x388e3c, 0x43a047, 0x558b2f][Math.floor(rng() * 4)]);
    colliders.push({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, top: 2.4 * s });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.65, 1, 7), mat(0x7a5230), trunks));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 9), mat(0xffffff), canopies, canopyColors));

  // ---- Caixas e barris (cobertura baixa) ----
  const crates = [], barrels = [];
  for (let i = 0; i < 85; i++) {
    const near = placed.length && rng() < 0.65 ? placed[Math.floor(rng() * placed.length)] : null;
    const x = near ? near.x + (rng() - 0.5) * 26 : (rng() - 0.5) * 2 * (half - 22);
    const z = near ? near.z + (rng() - 0.5) * 26 : (rng() - 0.5) * 2 * (half - 22);
    if (Math.hypot(x, z) > 166) continue;
    const s = 1.1 + rng() * 0.7;
    const stack = rng() < 0.3 ? 2 : 1;
    for (let k = 0; k < stack; k++) {
      crates.push({ x, y: s / 2 + k * s, z, ry: rng() * 0.6, s });
    }
    colliders.push({ minX: x - s / 2, maxX: x + s / 2, minZ: z - s / 2, maxZ: z + s / 2, top: s * stack });
    if (rng() < 0.5) lootPoints.push({ x: x + s, z: z + s * 0.6 });
  }
  for (let i = 0; i < 34; i++) {
    const x = (rng() - 0.5) * 2 * (half - 26), z = (rng() - 0.5) * 2 * (half - 26);
    if (Math.hypot(x, z) > 164) continue;
    barrels.push({ x, y: 0.65, z, sx: 0.62, sy: 1.3, sz: 0.62 });
    colliders.push({ minX: x - 0.45, maxX: x + 0.45, minZ: z - 0.45, maxZ: z + 0.45, top: 1.3 });
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xb07a45), crates));
  scene.add(instanced(new THREE.CylinderGeometry(0.72, 0.72, 1, 10), mat(0x3f6d8e), barrels));

  // ---- Pedras ----
  const rocks = [];
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2, r = 24 + Math.sqrt(rng()) * 142;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (tooClose(x, z, 9)) continue;
    const s = 1 + rng() * 1.9;
    rocks.push({ x, y: s * 0.42, z, ry: rng() * Math.PI, sx: s, sy: s * 0.85, sz: s });
    colliders.push({ minX: x - s * 0.62, maxX: x + s * 0.62, minZ: z - s * 0.62, maxZ: z + s * 0.62, top: s * 0.85 });
  }
  scene.add(instanced(new THREE.DodecahedronGeometry(1, 0), mat(0x8d99a6), rocks));

  // Pontos de loot espalhados pelo campo
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 155;
    lootPoints.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
  }

  return { colliders, lootPoints, sun };
}
