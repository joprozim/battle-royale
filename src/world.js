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
  scene.fog = new THREE.Fog(0x8fd3f4, 170, 560);
  scene.add(new THREE.HemisphereLight(0xd8f2ff, 0x5d8a4a, 0.95));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.65);
  sun.position.set(120, 180, 80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -80; sun.shadow.camera.right = 80;
  sun.shadow.camera.top = 80; sun.shadow.camera.bottom = -80;
  sun.shadow.camera.far = 460;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  scene.add(sun.target);

  // Água, areia e grama
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), mat(0x1b7fb8));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.4;
  scene.add(water);

  const sand = new THREE.Mesh(new THREE.CylinderGeometry(318, 328, 2.4, 48), mat(0xe8d29a));
  sand.position.y = -1.2;
  sand.receiveShadow = true;
  scene.add(sand);

  const grass = new THREE.Mesh(new THREE.CircleGeometry(308, 52), mat(0x67b34d));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = 0.02;
  grass.receiveShadow = true;
  scene.add(grass);

  // Manchas de grama de outro tom (instanciadas, sem colisão)
  const patches = [];
  for (let i = 0; i < 240; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 296;
    patches.push({ x: Math.cos(a) * r, y: 0.045, z: Math.sin(a) * r, rx: -Math.PI / 2, s: 5 + rng() * 13 });
  }
  const patchMesh = instanced(new THREE.CircleGeometry(1, 10), mat(0x5aa544), patches);
  patchMesh.castShadow = false;
  scene.add(patchMesh);

  // Estradas de terra cruzando a ilha
  const roadMat = mat(0xb99a68);
  for (const [w, d, x, z] of [[580, 10, 0, 0], [10, 580, 0, 0], [430, 8, -50, 140], [8, 430, 150, -40], [380, 8, 40, -170], [8, 380, -170, 30]]) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), roadMat);
    road.position.set(x, 0.035, z);
    road.receiveShadow = true;
    scene.add(road);
  }

  // Faixas centrais das estradas principais (instanciadas, sem colisão)
  const dashes = [];
  for (let t = -276; t <= 276; t += 9) {
    if (Math.abs(t) > 7) {
      dashes.push({ x: t, y: 0.085, z: 0, sx: 3.4, sy: 0.03, sz: 0.45 });
      dashes.push({ x: 0, y: 0.085, z: t, sx: 0.45, sy: 0.03, sz: 3.4 });
    }
  }
  const dashMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xf7ead2), dashes);
  dashMesh.castShadow = false;
  scene.add(dashMesh);

  // Nuvens baixas instanciadas (deriva leve no loop principal)
  const cloudTransforms = [];
  for (let i = 0; i < 38; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 330;
    const s = 9 + rng() * 16;
    cloudTransforms.push({ x: Math.cos(a) * r, y: 68 + rng() * 42, z: Math.sin(a) * r, sx: s, sy: s * 0.24, sz: s * 0.55, ry: rng() * Math.PI });
  }
  const clouds = instanced(new THREE.SphereGeometry(1, 10, 7),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, fog: false }), cloudTransforms);
  clouds.castShadow = false;
  clouds.receiveShadow = false;
  scene.add(clouds);

  // ---- Vilarejos: casas instanciadas (corpo + telhado) ----
  // Pontos de interesse da 1.0: vilarejos espalhados pela ilha maior.
  const villages = [
    { x: -150, z: -120, n: 9 }, { x: 140, z: -150, n: 8 }, { x: -120, z: 150, n: 8 },
    { x: 165, z: 125, n: 7 }, { x: 0, z: -14, n: 7 }, { x: -225, z: 14, n: 5 },
    { x: 225, z: -10, n: 5 }, { x: -40, z: -225, n: 6 }, { x: 55, z: 230, n: 6 },
    { x: -215, z: -195, n: 5 }, { x: 215, z: 200, n: 5 }, { x: 190, z: -215, n: 4 },
  ];
  const houseBodies = [], houseRoofs = [], houseColors = [];
  const houseFoundations = [], houseDoors = [], houseWindows = [];
  // 1.4: cada vilarejo/bairro tem paleta própria de casas e telhados.
  const palettes = [
    [0xf6e3c5, 0xf9c784, 0xffe8a3], [0xcfe3f2, 0xa8cbe8, 0xdfe7e2],
    [0xf4d8cd, 0xf2a65a, 0xffc4a3], [0xd8f0d0, 0xa8d8a8, 0xf6e3c5],
    [0xf6e3c5, 0xf2a65a, 0xffe8a3], [0xe8d8f2, 0xc4a8e0, 0xf4d8cd],
    [0xd0ecec, 0xa8d8d8, 0xcfe3f2], [0xf9c784, 0xf6e3c5, 0xffd9a0],
    [0xf4d8cd, 0xe8b4b8, 0xf6e3c5], [0xdfe7e2, 0xb8c8c0, 0xcfe3f2],
    [0xffe8a3, 0xf9c784, 0xf2a65a], [0xcfe3f2, 0xd8f0d0, 0xdfe7e2],
  ];
  const roofPalettes = [
    [0xc8553d, 0xa63d2a], [0x33566b, 0x588157], [0xa63d2a, 0x7f5539],
    [0x588157, 0x3a6b4a], [0xc8553d, 0x7f5539], [0x6b4a8a, 0x4a3355],
    [0x2e7d8a, 0x33566b], [0xc8553d, 0xa63d2a], [0x8a4a5d, 0xa63d2a],
    [0x5d6d7e, 0x33566b], [0xa63d2a, 0xc8553d], [0x588157, 0x33566b],
  ];
  const roofColors = [];
  const placed = [];
  const tooClose = (x, z, d) => placed.some((p) => Math.hypot(p.x - x, p.z - z) < d);

  villages.forEach((v, villageIdx) => {
    for (let i = 0; i < v.n; i++) {
      let x = 0, z = 0, ok = false;
      for (let tries = 0; tries < 24 && !ok; tries++) {
        x = v.x + (rng() - 0.5) * 80;
        z = v.z + (rng() - 0.5) * 80;
        ok = Math.hypot(x, z) < 284 && !tooClose(x, z, 20) && Math.abs(x) > 12 && Math.abs(z) > 12;
      }
      if (!ok) continue;
      placed.push({ x, z });
      const w = 8.4 + rng() * 4.6, d = 8.4 + rng() * 4.6, h = 4.1 + rng() * 2.1; // 1.3: casas ~20% maiores
      houseBodies.push({ x, y: h / 2, z, sx: w, sy: h, sz: d });
      const palette = palettes[villageIdx % palettes.length];
      houseColors.push(palette[Math.floor(rng() * palette.length)]);
      const roofsOfVillage = roofPalettes[villageIdx % roofPalettes.length];
      roofColors.push(roofsOfVillage[Math.floor(rng() * roofsOfVillage.length)]);
      houseRoofs.push({ x, y: h + 1.55, z, ry: Math.PI / 4, sx: w * 0.8, sy: 3.1, sz: d * 0.8 });
      // Fundação, porta (lado +X, onde fica o loot) e janelas nas faces ±Z
      houseFoundations.push({ x, y: 0.18, z, sx: w + 0.5, sy: 0.36, sz: d + 0.5 });
      houseDoors.push({ x: x + w / 2 + 0.04, y: 1.18, z, sx: 0.09, sy: 2.36, sz: 1.15 });
      for (const side of [-1, 1]) {
        for (const off of [-0.24, 0.24]) {
          houseWindows.push({ x: x + off * w, y: h * 0.6, z: z + side * (d / 2 + 0.04), sx: 1.25, sy: 1.1, sz: 0.09 });
        }
      }
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: h });
      // Loot na porta e nos fundos da casa
      lootPoints.push({ x: x + w / 2 + 2.0, z });
      lootPoints.push({ x: x - w / 2 - 2.0, z: z + (rng() - 0.5) * d });
    }
  });
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), houseBodies, houseColors));
  const roofs = instanced(new THREE.ConeGeometry(1, 1, 4), mat(0xffffff), houseRoofs, roofColors);
  scene.add(roofs);
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x9a8f7d), houseFoundations));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x6b4423), houseDoors));
  const windowsMesh = instanced(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xbfe9ff }), houseWindows);
  windowsMesh.castShadow = false;
  scene.add(windowsMesh);

  // ---- Farol (marco central da ilha) ----
  const lighthouse = new THREE.Group();
  const lhX = 26, lhZ = -34;
  const stripeColors = [0xf4f4f4, 0xff7b1c, 0xf4f4f4, 0xff7b1c];
  stripeColors.forEach((c, i) => {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(3.55 - i * 0.37, 3.9 - i * 0.37, 5.05, 14), mat(c));
    seg.position.y = 2.52 + i * 5.05;
    seg.castShadow = true;
    lighthouse.add(seg);
  });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.72, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe98a }));
  lamp.position.y = 22.0;
  lighthouse.add(lamp);
  const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(2.65, 2.5, 12), mat(0x33566b));
  lhRoof.position.y = 24.5;
  lighthouse.add(lhRoof);
  lighthouse.position.set(lhX, 0, lhZ);
  scene.add(lighthouse);
  colliders.push({ minX: lhX - 3.8, maxX: lhX + 3.8, minZ: lhZ - 3.8, maxZ: lhZ + 3.8, top: 20.2 });
  lootPoints.push({ x: lhX + 6.3, z: lhZ }, { x: lhX - 6.3, z: lhZ + 3 });

  // ---- Árvores instanciadas ----
  const trunks = [], canopies = [], canopyColors = [];
  for (let i = 0; i < 280; i++) {
    const a = rng() * Math.PI * 2, r = 18 + Math.sqrt(rng()) * 278;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (tooClose(x, z, 9) || Math.abs(x) < 8 || Math.abs(z) < 8) continue;
    const s = 0.95 + rng() * 0.8;
    trunks.push({ x, y: 1.1 * s, z, sx: 0.42 * s, sy: 2.2 * s, sz: 0.42 * s });
    canopies.push({ x, y: (2.2 + 1.7) * s, z, sx: 1.9 * s, sy: 3.6 * s, sz: 1.9 * s });
    canopyColors.push([0x2e7d32, 0x388e3c, 0x43a047, 0x558b2f][Math.floor(rng() * 4)]);
    colliders.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42, top: 2.7 * s });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.65, 1, 7), mat(0x7a5230), trunks));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 9), mat(0xffffff), canopies, canopyColors));

  // ---- Caixas e barris (cobertura baixa) ----
  const crates = [], barrels = [];
  for (let i = 0; i < 160; i++) {
    const near = placed.length && rng() < 0.65 ? placed[Math.floor(rng() * placed.length)] : null;
    const x = near ? near.x + (rng() - 0.5) * 26 : (rng() - 0.5) * 2 * (half - 22);
    const z = near ? near.z + (rng() - 0.5) * 26 : (rng() - 0.5) * 2 * (half - 22);
    if (Math.hypot(x, z) > 294) continue;
    const s = 1.35 + rng() * 0.85;
    const stack = rng() < 0.3 ? 2 : 1;
    for (let k = 0; k < stack; k++) {
      crates.push({ x, y: s / 2 + k * s, z, ry: rng() * 0.6, s });
    }
    colliders.push({ minX: x - s / 2, maxX: x + s / 2, minZ: z - s / 2, maxZ: z + s / 2, top: s * stack });
    if (rng() < 0.5) lootPoints.push({ x: x + s, z: z + s * 0.6 });
  }
  for (let i = 0; i < 64; i++) {
    const x = (rng() - 0.5) * 2 * (half - 26), z = (rng() - 0.5) * 2 * (half - 26);
    if (Math.hypot(x, z) > 292) continue;
    barrels.push({ x, y: 0.78, z, sx: 0.74, sy: 1.55, sz: 0.74 });
    colliders.push({ minX: x - 0.55, maxX: x + 0.55, minZ: z - 0.55, maxZ: z + 0.55, top: 1.55 });
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xb07a45), crates));
  scene.add(instanced(new THREE.CylinderGeometry(0.72, 0.72, 1, 10), mat(0x3f6d8e), barrels));

  // ---- Pedras ----
  const rocks = [];
  for (let i = 0; i < 85; i++) {
    const a = rng() * Math.PI * 2, r = 24 + Math.sqrt(rng()) * 268;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (tooClose(x, z, 9)) continue;
    const s = 1.25 + rng() * 2.3;
    rocks.push({ x, y: s * 0.42, z, ry: rng() * Math.PI, sx: s, sy: s * 0.85, sz: s });
    colliders.push({ minX: x - s * 0.62, maxX: x + s * 0.62, minZ: z - s * 0.62, maxZ: z + s * 0.62, top: s * 0.85 });
  }
  scene.add(instanced(new THREE.DodecahedronGeometry(1, 0), mat(0x8d99a6), rocks));

  // Pontos de loot espalhados pelo campo
  for (let i = 0; i < 55; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 285;
    lootPoints.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
  }


  // ---- Torre de observação (marco novo da 1.0) ----
  const tower = new THREE.Group();
  const twX = -165, twZ = 205;
  for (const [ox, oz] of [[-3.0, -3.0], [3.0, -3.0], [-3.0, 3.0], [3.0, 3.0]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 17.2, 0.8), mat(0x7a5230));
    leg.position.set(ox, 8.6, oz);
    leg.castShadow = true;
    tower.add(leg);
  }
  const deck = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.8, 9.8), mat(0xb07a45));
  deck.position.y = 17.5;
  deck.castShadow = true;
  tower.add(deck);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(6.3, 3.7, 6.3), mat(0xf2a65a));
  cabin.position.y = 19.7;
  cabin.castShadow = true;
  tower.add(cabin);
  const twRoof = new THREE.Mesh(new THREE.ConeGeometry(5.3, 2.8, 4), mat(0xc8553d));
  twRoof.position.y = 22.9;
  twRoof.rotation.y = Math.PI / 4;
  tower.add(twRoof);
  tower.position.set(twX, 0, twZ);
  scene.add(tower);
  colliders.push({ minX: twX - 3.5, maxX: twX + 3.5, minZ: twZ - 3.5, maxZ: twZ + 3.5, top: 17.9 });
  lootPoints.push({ x: twX + 7, z: twZ }, { x: twX - 7, z: twZ + 4 }, { x: twX, z: twZ - 8 });

  // ---- 1.4: pontos novos do mapa (praça, mercado, píer, postes, placas) ----
  // Praça da Fonte (36, 36): disco, fonte com colisor, bancos e postes.
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(17, 28), mat(0xd9c9a3));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(36, 0.06, 36);
  plaza.receiveShadow = true;
  scene.add(plaza);
  const fountainBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 1.1, 18), mat(0x9a8f7d));
  fountainBase.position.set(36, 0.55, 36);
  fountainBase.castShadow = true;
  scene.add(fountainBase);
  const fountainWater = new THREE.Mesh(new THREE.CircleGeometry(3.8, 18),
    new THREE.MeshBasicMaterial({ color: 0x3fb6e8 }));
  fountainWater.rotation.x = -Math.PI / 2;
  fountainWater.position.set(36, 1.12, 36);
  scene.add(fountainWater);
  const fountainPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 3.2, 10), mat(0xb8ab90));
  fountainPillar.position.set(36, 2.2, 36);
  fountainPillar.castShadow = true;
  scene.add(fountainPillar);
  const fountainTop = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x9fe3ff }));
  fountainTop.position.set(36, 4.1, 36);
  scene.add(fountainTop);
  colliders.push({ minX: 36 - 4.4, maxX: 36 + 4.4, minZ: 36 - 4.4, maxZ: 36 + 4.4, top: 1.1 });
  const benches = [];
  for (const [bx, bz, ry] of [[26, 36, Math.PI / 2], [46, 36, Math.PI / 2], [36, 26, 0], [36, 46, 0]]) {
    benches.push({ x: bx, y: 0.55, z: bz, ry, sx: 3.2, sy: 0.5, sz: 1.0 });
    colliders.push({ minX: bx - 1.4, maxX: bx + 1.4, minZ: bz - 0.7, maxZ: bz + 0.7, top: 0.8 });
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x8a6a42), benches));
  lootPoints.push({ x: 36, z: 28 }, { x: 28, z: 44 }, { x: 44, z: 44 }, { x: 44, z: 28 });

  // Mercado Laranja (-42, 58): barracas com toldo colorido e balcão (colisor).
  const stallCounters = [], stallAwnings = [], awningColors = [];
  const awningPalette = [0xff7b1c, 0xe53935, 0x00bfa5, 0xffd23f, 0x7b2ff7, 0x21e6ff];
  for (let i = 0; i < 6; i++) {
    const sx = -54 + (i % 3) * 12;
    const sz = 50 + Math.floor(i / 3) * 16;
    stallCounters.push({ x: sx, y: 0.65, z: sz, sx: 5.2, sy: 1.3, sz: 2.6 });
    stallAwnings.push({ x: sx, y: 3.1, z: sz, rx: 0.28, sx: 6.2, sy: 0.18, sz: 4.2 });
    awningColors.push(awningPalette[i % awningPalette.length]);
    colliders.push({ minX: sx - 2.6, maxX: sx + 2.6, minZ: sz - 1.3, maxZ: sz + 1.3, top: 1.3 });
    lootPoints.push({ x: sx, z: sz + 3.4 });
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xb07a45), stallCounters));
  const awnings = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), stallAwnings, awningColors);
  awnings.castShadow = true;
  scene.add(awnings);
  const marketSign = new THREE.Mesh(new THREE.BoxGeometry(10, 1.6, 0.3), mat(0xff7b1c));
  marketSign.position.set(-42, 4.6, 44);
  marketSign.castShadow = true;
  scene.add(marketSign);
  lootPoints.push({ x: -42, z: 58 }, { x: -42, z: 44 });

  // Píer na praia sul (120, 278 -> 304): deck baixo andável (topo 0,4 m,
  // sobe com o degrau normal), postes na água e loot na ponta.
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(7, 0.4, 27), mat(0x9a7348));
  pierDeck.position.set(120, 0.2, 291);
  pierDeck.receiveShadow = true;
  pierDeck.castShadow = true;
  scene.add(pierDeck);
  colliders.push({ minX: 120 - 3.5, maxX: 120 + 3.5, minZ: 291 - 13.5, maxZ: 291 + 13.5, top: 0.4 });
  const pierPosts = [];
  for (const pz of [282, 290, 298, 303]) {
    pierPosts.push({ x: 117, y: 0.4, z: pz, sx: 0.45, sy: 2.4, sz: 0.45 });
    pierPosts.push({ x: 123, y: 0.4, z: pz, sx: 0.45, sy: 2.4, sz: 0.45 });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 7), mat(0x6b4a2b), pierPosts));
  lootPoints.push({ x: 120, z: 300 }, { x: 120, z: 294 }, { x: 117.5, z: 297 });

  // Postes de luz ao longo das estradas principais (fora da pista).
  const lampPoles = [], lampHeads = [];
  for (let t = -252; t <= 252; t += 36) {
    if (Math.abs(t) < 14) continue;
    for (const side of [-1, 1]) {
      lampPoles.push({ x: t, y: 2.6, z: side * 7.5, sx: 0.32, sy: 5.2, sz: 0.32 });
      lampHeads.push({ x: t, y: 5.35, z: side * 7.5, s: 0.55 });
      lampPoles.push({ x: side * 7.5, y: 2.6, z: t, sx: 0.32, sy: 5.2, sz: 0.32 });
      lampHeads.push({ x: side * 7.5, y: 5.35, z: t, s: 0.55 });
      colliders.push({ minX: t - 0.3, maxX: t + 0.3, minZ: side * 7.5 - 0.3, maxZ: side * 7.5 + 0.3, top: 5.2 });
      colliders.push({ minX: side * 7.5 - 0.3, maxX: side * 7.5 + 0.3, minZ: t - 0.3, maxZ: t + 0.3, top: 5.2 });
    }
  }
  // Postes da praça e do mercado
  for (const [lx, lz] of [[24, 24], [48, 24], [24, 48], [48, 48], [-56, 44], [-28, 44], [-56, 72], [-28, 72]]) {
    lampPoles.push({ x: lx, y: 2.6, z: lz, sx: 0.32, sy: 5.2, sz: 0.32 });
    lampHeads.push({ x: lx, y: 5.35, z: lz, s: 0.55 });
    colliders.push({ minX: lx - 0.3, maxX: lx + 0.3, minZ: lz - 0.3, maxZ: lz + 0.3, top: 5.2 });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.6, 1, 7), mat(0x39485c), lampPoles));
  const lampHeadMesh = instanced(new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), lampHeads);
  lampHeadMesh.castShadow = false;
  scene.add(lampHeadMesh);

  // Placas de sinalização nos cruzamentos e entradas dos vilarejos.
  const signPosts = [], signBoards = [], signColors = [];
  const signSpots = [
    [14, 14], [-14, 14], [14, -14], [-14, -14],
    [-118, -92], [112, -122], [-92, 122], [138, 98], [24, 202], [-68, -198],
  ];
  signSpots.forEach(([sx, sz], i) => {
    signPosts.push({ x: sx, y: 1.5, z: sz, sx: 0.28, sy: 3.0, sz: 0.28 });
    signBoards.push({ x: sx, y: 3.1, z: sz, ry: (i % 4) * Math.PI / 4, sx: 3.4, sy: 1.1, sz: 0.16 });
    signColors.push([0xff7b1c, 0x21e6ff, 0xffd23f, 0x2ecc71][i % 4]);
    colliders.push({ minX: sx - 0.3, maxX: sx + 0.3, minZ: sz - 0.3, maxZ: sz + 0.3, top: 3.0 });
  });
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 7), mat(0x6b4a2b), signPosts));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), signBoards, signColors));

  // Vegetação extra: arbustos e flores (sem colisão, só visual instanciado).
  const bushes = [], bushColors = [];
  for (let i = 0; i < 170; i++) {
    const a = rng() * Math.PI * 2, r = 16 + Math.sqrt(rng()) * 278;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 7 || Math.abs(z) < 7) continue;
    const s = 0.8 + rng() * 1.3;
    bushes.push({ x, y: s * 0.45, z, sx: s, sy: s * 0.75, sz: s });
    bushColors.push([0x2e7d32, 0x43a047, 0x66bb6a, 0x558b2f][Math.floor(rng() * 4)]);
  }
  scene.add(instanced(new THREE.SphereGeometry(1, 8, 6), mat(0xffffff), bushes, bushColors));
  const flowers = [], flowerColors = [];
  for (let i = 0; i < 230; i++) {
    const a = rng() * Math.PI * 2, r = 12 + Math.sqrt(rng()) * 282;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 6 || Math.abs(z) < 6) continue;
    flowers.push({ x, y: 0.32, z, s: 0.28 + rng() * 0.22 });
    flowerColors.push([0xff4081, 0xffd23f, 0xffffff, 0xff7b1c, 0xba68c8][Math.floor(rng() * 5)]);
  }
  const flowerMesh = instanced(new THREE.SphereGeometry(1, 7, 5), mat(0xffffff), flowers, flowerColors);
  flowerMesh.castShadow = false;
  scene.add(flowerMesh);

  // Palmeiras na faixa da praia (anel externo), com colisor no tronco.
  const palmTrunks = [], palmTops = [];
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + rng() * 0.12;
    const r = 286 + rng() * 14;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const lean = (rng() - 0.5) * 0.3;
    palmTrunks.push({ x, y: 3.1, z, rz: lean, sx: 0.5, sy: 6.2, sz: 0.5 });
    palmTops.push({ x: x - lean * 6.0, y: 6.5, z, sx: 2.6, sy: 1.1, sz: 2.6 });
    colliders.push({ minX: x - 0.45, maxX: x + 0.45, minZ: z - 0.45, maxZ: z + 0.45, top: 6.2 });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.42, 0.62, 1, 7), mat(0x8a6a42), palmTrunks));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 8), mat(0x3f9e4d), palmTops));


  return { colliders, lootPoints, sun, clouds };
}
