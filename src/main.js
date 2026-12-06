// Ilha Laranja — battle royale de navegador (protótipo contra bots).
import * as THREE from 'three';
import { MAP_RADIUS, BOT_COUNT, PLAYER_HP, WEAPONS, ZONE_PHASES, BOT_NAMES, BOT_COLORS, CROUCH_HEIGHT, STAND_HEIGHT, CROUCH_SPEED_MULT, CROUCH_SPREAD_MULT, BOSS_COUNT, BOSS_HP, BOSS_HEIGHT } from './config.js?v=2.5';
import { clamp, lerp, rand, choice, distXZ, resolveCollisions, groundHeight, rayVsAABB, distPointSegment, hasLineOfSight, segmentSegmentClosest } from './utils.js?v=2.5';
import { getTexture } from './textures.js?v=2.5';
import { buildWorld } from './world.js?v=2.5';
import { makeCharacter } from './character.js?v=2.5';
import { createVehicles, syncVehicle } from './vehicles.js?v=2.5';
import { buildLobby, LOBBY_POS } from './lobby.js?v=2.5';
import { Input } from './input.js?v=2.5';
import { Hud } from './hud.js?v=2.5';
import { unlockAudio, sfx } from './audio.js?v=2.5';
import { SKINS, getSkin, loadShop, saveShop, buyOrEquip, awardMatch } from './shop.js?v=2.5';
import { PASS_PRICE, PASS_LEVELS, passReward, loadPass, savePass, passLevel, passProgress, buyPass, claimReward, recordMatch } from './pass.js?v=2.5';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
// Celular começa com pixel ratio menor (a qualidade adaptativa ajusta depois).
const maxPixelRatio = Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.25 : 1.6);
let pixelRatioCap = maxPixelRatio;
renderer.setPixelRatio(pixelRatioCap);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1500);
const world = buildWorld(scene);
const shopState = loadShop(); // loja de skins (moedas salvas no aparelho)
saveShop(shopState); // trava a migração 1.4->2.0 (bônus de 60.000 uma vez só)
const passState = loadPass(); // passe de batalha + estatísticas
const lobby = buildLobby(scene, getSkin(shopState.equipada)); // lobby 3D com a skin equipada
lobby.setEmote(passState.emote);
const hud = new Hud();

const dynamicGroup = new THREE.Group();
scene.add(dynamicGroup);

// Zona visual (cilindro translúcido)
const zoneMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, 70, 48, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x7b2ff7, transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false }),
);
zoneMesh.position.y = 35;
zoneMesh.visible = false;
scene.add(zoneMesh);

// Tracers reutilizáveis
const tracers = [];
for (let i = 0; i < 52; i++) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0 }));
  line.frustumCulled = false;
  scene.add(line);
  tracers.push({ line, life: 0 });
}
let tracerIdx = 0;
// Explosões do lança-granadas (pool reutilizável)
const explosions = [];
for (let i = 0; i < 6; i++) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xff8c3a, transparent: true, opacity: 0 }),
  );
  mesh.visible = false;
  scene.add(mesh);
  explosions.push({ mesh, life: 0, maxR: 5.5 });
}
let explosionIdx = 0;
function spawnTracer(from, to, color = 0xffe28a) {
  const t = tracers[tracerIdx++ % tracers.length];
  const pos = t.line.geometry.attributes.position;
  pos.setXYZ(0, from.x, from.y, from.z);
  pos.setXYZ(1, to.x, to.y, to.z);
  pos.needsUpdate = true;
  t.line.material.color.setHex(color);
  t.line.material.opacity = 0.95;
  t.life = 0.08;
}

// ---------- Estado da partida ----------
let gameState = 'menu'; // menu | playing | ended
let player = null;
let bots = [];
let lootItems = [];
let barriers = [];
let allColliders = world.colliders.slice();
let zone = null;
let matchTime = 0;
let endTimer = -1;
let shotsOnMap = [];
let airdrops = [];
let airdropSchedule = [100, 290, 480]; // 2.5: mapa maior
let camYaw = 0, camPitch = 0.32;
let prevFiring = false;
let menuAngle = 0;
let plane = null; // rota/estado do avião da abertura
let vehicles = [];      // buggies estacionados nas estradas
let drivingCar = null;  // veículo que o jogador está dirigindo (ou null)
let nearCar = null;     // veículo perto do jogador (para mostrar o botão)
const vehicleBtn = document.getElementById('btn-vehicle');
let lastVehicleToggle = 0;
if (vehicleBtn) vehicleBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault(); onAction('vehicle');
});
// (2.5: removido listener duplicado da tecla E — o Input já mapeia E->vehicle)
let dropSoundT = 0;
let matchAwarded = false; // moedas da partida já pagas?
let adsT = 0;              // 0..1 quanto a mira ADS está aberta
// 2.1: mira que atira sozinha (pedido do usuário) — ao mirar (ADS) com a
// mira sobre um inimigo visível, dispara automaticamente. Ligável nos
// Ajustes, padrão ligado, salvo no aparelho.
let autoFireAim = true;
try { autoFireAim = localStorage.getItem('ilha-autofire') !== '0'; } catch { /* padrão ligado */ }
let smokes = [];           // nuvens de fumaça ativas {mesh,x,z,t}
let bosses = [];           // 2.2: bosses (não contam nos 100 vivos)
let targetList = [];       // bots+bosses p/ tiros/mira sem alocar arrays
let lastHurtFx = -9;       // throttle do flash/som de dano (zona ticka todo frame)
let startingMatch = false; // trava clique duplo no JOGAR durante a transição
let planeCamYaw = 0, planeCamPitch = 0.35; // câmera orbitável no avião (2.2)

const input = new Input(canvas, onAction);

// Grade espacial de colisores: em vez de varrer ~660 caixas por personagem
// a cada frame, só olhamos as células vizinhas. É o maior ganho de FPS.
const GRID_CELL = 24;
let colliderGrid = new Map();
function refreshColliders() {
  allColliders = world.colliders.concat(barriers.map((b) => b.collider));
  colliderGrid = new Map();
  for (const c of allColliders) {
    const cx1 = Math.floor(c.minX / GRID_CELL), cx2 = Math.floor(c.maxX / GRID_CELL);
    const cz1 = Math.floor(c.minZ / GRID_CELL), cz2 = Math.floor(c.maxZ / GRID_CELL);
    for (let cx = cx1; cx <= cx2; cx++) {
      for (let cz = cz1; cz <= cz2; cz++) {
        const key = cx + ',' + cz;
        let arr = colliderGrid.get(key);
        if (!arr) { arr = []; colliderGrid.set(key, arr); }
        arr.push(c);
      }
    }
  }
}
const _nearColliders = [];
let colliderQueryId = 0;
// 2.5 otimização: dedupe por carimbo no colisor (O(n)) em vez de
// includes() dentro do laço (O(n²)) — chamado dezenas de vezes/frame.
function collidersNear(x, z, r = 2, excludeCar = null) {
  _nearColliders.length = 0;
  const qid = ++colliderQueryId;
  const cx1 = Math.floor((x - r) / GRID_CELL), cx2 = Math.floor((x + r) / GRID_CELL);
  const cz1 = Math.floor((z - r) / GRID_CELL), cz2 = Math.floor((z + r) / GRID_CELL);
  for (let cx = cx1; cx <= cx2; cx++) {
    for (let cz = cz1; cz <= cz2; cz++) {
      const arr = colliderGrid.get(cx + ',' + cz);
      if (arr) for (const c of arr) {
        if (c._q !== qid) { c._q = qid; _nearColliders.push(c); }
      }
    }
  }
  for (const car of vehicles) {
    if (car === excludeCar) continue;
    if (Math.hypot(car.x - x, car.z - z) < r + 3.4 && car.collider._q !== qid) {
      car.collider._q = qid;
      _nearColliders.push(car.collider);
    }
  }
  return _nearColliders;
}
// Grade das portas das casas: bot procurando porta não varre ~250 portas.
const DOOR_CELL = 70;
const doorGrid = new Map();
for (const d of world.houseDoors) {
  const key = Math.floor(d.ix / DOOR_CELL) + ',' + Math.floor(d.iz / DOOR_CELL);
  let arr = doorGrid.get(key);
  if (!arr) { arr = []; doorGrid.set(key, arr); }
  arr.push(d);
}
function nearestHouseDoor(x, z) {
  let best = null, bestD = Infinity;
  const cx = Math.floor(x / DOOR_CELL), cz = Math.floor(z / DOOR_CELL);
  for (let ring = 0; ring <= 2 && !best; ring++) {
    for (let ix = cx - ring; ix <= cx + ring; ix++) {
      for (let iz = cz - ring; iz <= cz + ring; iz++) {
        if (ring && Math.abs(ix - cx) !== ring && Math.abs(iz - cz) !== ring) continue;
        const arr = doorGrid.get(ix + ',' + iz);
        if (!arr) continue;
        for (const d of arr) {
          const dd = Math.hypot(d.ix - x, d.iz - z);
          if (dd < bestD) { bestD = dd; best = d; }
        }
      }
    }
  }
  return best;
}
// Libera GPU dos objetos da partida anterior (personagens, loot, veículos,
// avião, placas...). Geometrias/texturas compartilhadas só perdem o buffer
// da GPU e são recriadas no próximo desenho — sem vazamento entre partidas.
function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
    for (const m of mats) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
  });
}
function clearDynamicGroup() {
  for (const child of [...dynamicGroup.children]) {
    dynamicGroup.remove(child);
    disposeObject(child);
  }
}
// Colisores ao longo de um segmento (tiros / linha de visão).
function collidersAlongSegment(a, b) {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(len / 18));
  const seen = new Set();
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const x = a.x + (b.x - a.x) * (i / steps);
    const z = a.z + (b.z - a.z) * (i / steps);
    for (const c of collidersNear(x, z, 6)) {
      if (!seen.has(c)) { seen.add(c); out.push(c); }
    }
  }
  return out;
}

function makeCombatant(name, isPlayer, color, spawn, skin = null) {
  const parts = makeCharacter(color, isPlayer, name, isPlayer ? 1 : rand(0.97, 1.03), skin);
  parts.group.position.set(spawn.x, 0, spawn.z);
  dynamicGroup.add(parts.group);
  return {
    name, isPlayer, parts,
    pos: new THREE.Vector3(spawn.x, 0, spawn.z),
    velY: 0, yaw: rand(0, Math.PI * 2), hp: PLAYER_HP, shield: 0, alive: true,
    weapons: [{ id: 'pistola', mag: WEAPONS.pistola.pente }],
    current: 0,
    reserve: { pistola: 96, leve: 120, sub: 144, rifle: 96, escopeta: 36, sniper: 20, pesado: 80, besta: 36, granadas: 16, giratoria: 160, plasma: 48, ourofuzil: 72, ourosniper: 18 },
    crouch: false, crouchT: 0, // 2.2: agachar
    heals: 1, bigHeals: 0, energy: 0, speedT: 0, barrierCharges: 2, smokes: 1,
    fireCd: 0, reloadT: 0, healT: 0, healAmount: 45, kills: 0, damageDealt: 0, updateAcc: 0, recoilT: 0,
    // Salto de paraquedas: 'plane' | 'falling' | 'chute' | 'landed'
    dropState: 'landed', fallVel: 0, dropVX: 0, dropVZ: 0,
    dropTarget: null, jumpAt: 0, chute: null, shadowOn: true,
    // IA
    target: null, enemy: null, thinkT: rand(0, 0.3), strafeDir: 1, strafeT: 0,
    burstPause: 0, walkPhase: rand(0, 6), stuckT: 0, lastPos: null,
  };
}

// ---------- Avião e salto de paraquedas ----------
const PLANE_ALT = 150;   // altura do avião
const CHUTE_ALT = 52;    // paraquedas abre sozinho aqui (2.2: queda mais rápida)
const PLANE_SPEED = 56;  // m/s cruzando a ilha

function makePlaneMesh() {
  const g = new THREE.Group();
  const fans = [], lights = [];
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xf4f6f8, map: getTexture('metal') });
  const orangeMat = new THREE.MeshLambertMaterial({ color: 0xff7b1c, map: getTexture('metal') });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x33566b, map: getTexture('metal') });
  // Fuselagem apontando para -Z local (frente do avião)
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.7, 26, 14), bodyMat);
  fuselage.rotation.x = Math.PI / 2;
  g.add(fuselage);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.05, 5.5, 14), orangeMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -15.5;
  g.add(nose);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.14, 2.14, 3.2, 14), orangeMat);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.z = 4;
  g.add(stripe);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(34, 0.45, 4.6), darkMat);
  wing.position.set(0, -0.4, -2);
  g.add(wing);
  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 3), darkMat);
  tailWing.position.set(0, 1.6, 12.4);
  g.add(tailWing);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 4), orangeMat);
  fin.position.set(0, 3.4, 12.2);
  g.add(fin);
  for (const sx of [-8.5, 8.5]) {
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 4.4, 10), darkMat);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(sx, -1.5, -2.6);
    g.add(engine);
    // 2.2: turbina com hélice girando na frente do motor
    const fan = new THREE.Group();
    fan.position.set(sx, -1.5, -4.95);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.0, 0.06),
        new THREE.MeshLambertMaterial({ color: 0x222a33 }));
      blade.rotation.z = (i / 3) * Math.PI;
      fan.add(blade);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), orangeMat);
    fan.add(hub);
    g.add(fan);
    fans.push(fan);
  }
  // 2.2: janelinhas ao longo da fuselagem + cabine de vidro
  const winMat = new THREE.MeshBasicMaterial({ color: 0x9fe3ff });
  for (let i = 0; i < 11; i++) {
    for (const side of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.8), winMat);
      win.position.set(side * 2.08, 0.55, -9.5 + i * 1.9);
      g.add(win);
    }
  }
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.6), winMat);
  cockpit.position.set(0, 1.15, -12.6);
  cockpit.rotation.x = 0.35;
  g.add(cockpit);
  // Pontas de asa laranja + luzes piscando (vermelha/verde/branca)
  for (const sx of [-16.6, 16.6]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 4.6), orangeMat);
    tip.position.set(sx, -0.25, -2);
    g.add(tip);
  }
  for (const [lx, ly, lz, col] of [[-17.4, -0.2, -2, 0xff3040], [17.4, -0.2, -2, 0x37d67a], [0, 6.2, 12.2, 0xffffff]]) {
    const lampMat = new THREE.MeshBasicMaterial({ color: col });
    lampMat.userData.base = new THREE.Color(col);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), lampMat);
    lamp.position.set(lx, ly, lz);
    g.add(lamp);
    lights.push(lampMat);
  }
  // 2.5: pintura mais caprichada — faixa laranja lateral, barriga azul,
  // cauda afunilada, winglets, portas e disco translúcido das hélices.
  for (const side of [-1, 1]) {
    const cheatline = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 19), orangeMat);
    cheatline.position.set(side * 2.1, -0.05, -1.5);
    g.add(cheatline);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.55, 0.85), darkMat);
    door.position.set(side * 2.08, 0.05, -10.8);
    g.add(door);
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.7, 2.2), orangeMat);
    winglet.position.set(side * 17.1, 0.55, -2);
    winglet.rotation.z = side * -0.22;
    g.add(winglet);
    const intake = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.18, 8, 16), orangeMat);
    intake.position.set(side * 8.5, -1.5, -4.82);
    g.add(intake);
    const propDisc = new THREE.Mesh(new THREE.CircleGeometry(1.18, 20),
      new THREE.MeshBasicMaterial({ color: 0xdfe9f2, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    propDisc.position.set(side * 8.5, -1.5, -5.02);
    g.add(propDisc);
  }
  const belly = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.35, 17, 12), darkMat);
  belly.rotation.x = Math.PI / 2;
  belly.position.set(0, -0.72, 2.5);
  belly.scale.set(0.82, 1, 1);
  g.add(belly);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.55, 5.2, 12), orangeMat);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.z = 15.2;
  g.add(tailCone);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3040 });
  beaconMat.userData.base = new THREE.Color(0xff3040);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), beaconMat);
  beacon.position.set(0, 2.25, 1.5);
  g.add(beacon);
  lights.push(beaconMat);
  g.rotation.order = 'YXZ'; // yaw da rota + balanço suave sem torcer
  g.userData.fans = fans;
  g.userData.lights = lights;
  return g;
}

function makeParachute(color) {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(2.7, 1.6, 12, 1, true),
    new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }),
  );
  canopy.position.y = 3.6;
  g.add(canopy);
  // 2.2: faixa laranja no paraquedas + mochila do paraquedas nas costas
  const band = new THREE.Mesh(
    new THREE.ConeGeometry(2.15, 0.7, 12, 1, true),
    new THREE.MeshLambertMaterial({ color: 0xff7b1c, side: THREE.DoubleSide }),
  );
  band.position.y = 3.35;
  g.add(band);
  const cordMat = new THREE.LineBasicMaterial({ color: 0xffffff });
  const pts = [];
  for (const [cx, cz] of [[-2.4, 0], [2.4, 0], [0, -2.4], [0, 2.4]]) {
    pts.push(new THREE.Vector3(cx, 3.0, cz), new THREE.Vector3(0, 1.6, 0));
  }
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), cordMat));
  g.visible = false;
  return g;
}

// Rota aleatória cruzando a ilha; bots saltam espalhados ao longo dela.
function setupDrop() {
  const angle = rand(0, Math.PI * 2);
  const dirX = Math.cos(angle), dirZ = Math.sin(angle);
  const perpX = -dirZ, perpZ = dirX;
  const offset = rand(-300, 300);
  const halfRoute = 1020; // 2.5: rota cobre o mapa 1700
  const startX = -dirX * halfRoute + perpX * offset;
  const startZ = -dirZ * halfRoute + perpZ * offset;
  const group = makePlaneMesh();
  group.position.set(startX, PLANE_ALT, startZ);
  group.rotation.y = Math.atan2(-dirX, -dirZ);
  const planeYaw = group.rotation.y;
  scene.add(group);
  plane = {
    group, dirX, dirZ, perpX, perpZ, startX, startZ,
    endX: dirX * halfRoute + perpX * offset,
    endZ: dirZ * halfRoute + perpZ * offset,
    t: 0, duration: (halfRoute * 2) / PLANE_SPEED, gone: false, yaw: planeYaw,
    x: startX, z: startZ,
  };
  dropSoundT = 0;
  camera.far = 2100;
  camera.updateProjectionMatrix();

  player.dropState = 'plane';
  player.pos.set(startX, PLANE_ALT, startZ);
  player.parts.group.visible = false;
  camYaw = Math.atan2(-dirX, -dirZ);
  camPitch = 0.42;
  planeCamYaw = Math.atan2(-dirX, -dirZ); // câmera ATRÁS do avião (2.5: sinal corrigido; arrastar orbita)
  planeCamPitch = 0.35;
  player.yaw = camYaw;

  // Ordem de salto embaralhada para os bots caírem espalhados.
  const order = bots.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  bots.forEach((bot, i) => {
    const f = 0.04 + 0.9 * (order[i] / Math.max(1, bots.length - 1)) + rand(-0.015, 0.015);
    bot.jumpAt = plane.duration * clamp(f, 0.02, 0.96);
    const jx = startX + dirX * PLANE_SPEED * bot.jumpAt;
    const jz = startZ + dirZ * PLANE_SPEED * bot.jumpAt;
    let tx = jx + perpX * rand(-285, 285) + dirX * rand(-90, 90);
    let tz = jz + perpZ * rand(-285, 285) + dirZ * rand(-90, 90);
    const rr = Math.hypot(tx, tz);
    if (rr > 748) { tx *= 748 / rr; tz *= 748 / rr; }
    bot.dropTarget = { x: tx, z: tz };
    bot.dropState = 'plane';
    bot.pos.set(startX, PLANE_ALT, startZ);
    bot.parts.group.visible = false;
  });
}

function jumpFromPlane(c) {
  if (!plane || c.dropState !== 'plane') return;
  c.dropState = 'falling';
  c.pos.set(plane.x, PLANE_ALT - 3, plane.z);
  c.fallVel = -3;
  c.dropVX = plane.dirX * PLANE_SPEED * 0.55;
  c.dropVZ = plane.dirZ * PLANE_SPEED * 0.55;
  c.parts.group.visible = true;
  c.parts.group.position.copy(c.pos);
  c.parts.group.rotation.x = -0.95; // deitado no ar
  if (c.isPlayer) {
    if (drivingCar) { drivingCar.speed = 0; drivingCar = null; }
  sfx.engineStop();
  hud.setDrop('', false);
    sfx.wind(true);
    hud.centerMessage('🪂 Você pulou! Mire onde quer pousar', 2.2);
  }
}

function landCombatant(c) {
  c.dropState = 'landed';
  c.fallVel = 0;
  c.velY = 0;
  c.dropVX = 0; c.dropVZ = 0;
  if (c.chute) c.chute.visible = false;
  c.parts.group.rotation.x = 0;
  c.parts.group.position.set(c.pos.x, c.pos.y, c.pos.z);
  if (c.isPlayer) {
    hud.setDrop('', false);
    hud.centerMessage('🪂 Você pousou! Pegue loot e sobreviva!', 2.4);
    sfx.land();
    camera.far = 1280; // depois do pouso, desenha menos longe = mais FPS (mapa 1700)
    camera.updateProjectionMatrix();
    prevFiring = input.firing;
  }
}

// Física da queda (queda livre -> paraquedas -> chão).
// desiredVX/VZ = velocidade horizontal que o controle/IA quer.
function updateDropPhysics(c, dt, desiredVX, desiredVZ) {
  const inChute = c.dropState === 'chute';
  const targetFall = inChute ? -9.5 : -52; // 2.2: queda livre bem mais rápida
  const accel = inChute ? 30 : 72;
  c.fallVel += clamp(targetFall - c.fallVel, -accel * dt, accel * dt);
  const blend = Math.min(1, dt * (inChute ? 2.6 : 1.5));
  c.dropVX += (desiredVX - c.dropVX) * blend;
  c.dropVZ += (desiredVZ - c.dropVZ) * blend;
  c.pos.x += c.dropVX * dt;
  c.pos.z += c.dropVZ * dt;
  const r = Math.hypot(c.pos.x, c.pos.z);
  if (r > MAP_RADIUS) { c.pos.x *= MAP_RADIUS / r; c.pos.z *= MAP_RADIUS / r; }
  c.pos.y += c.fallVel * dt;

  if (!inChute && c.pos.y <= CHUTE_ALT) {
    c.dropState = 'chute';
    if (!c.chute) {
      c.chute = makeParachute(c.isPlayer ? passState.paraquedas : 0xf4f6f8);
      c.parts.group.add(c.chute);
    }
    c.chute.visible = true;
    c.parts.group.rotation.x = -0.12;
    if (c.isPlayer) { sfx.chute(); hud.toast('🪂 Paraquedas aberto!'); }
  }

  const g = groundHeight(c.pos, c.pos.y, collidersNear(c.pos.x, c.pos.z, 2));
  if (c.pos.y <= g + 0.02 && c.fallVel < 0) {
    c.pos.y = g;
    landCombatant(c);
    return;
  }
  c.parts.group.position.set(c.pos.x, c.pos.y, c.pos.z);
  c.parts.group.rotation.y = c.yaw;
  if (c.parts.nameSprite) c.parts.nameSprite.visible = distXZ(c.pos, player.pos) < 90;
  if (c.parts.hpSprite) c.parts.hpSprite.visible = false;
}

function updatePlane(dt) {
  if (!plane) return;
  plane.t += dt;
  plane.x = plane.startX + plane.dirX * PLANE_SPEED * plane.t;
  plane.z = plane.startZ + plane.dirZ * PLANE_SPEED * plane.t;
  // 2.5: voo suave (sobe/desce e balança de leve, sem tremer a câmera)
  plane.group.position.set(plane.x, PLANE_ALT + Math.sin(plane.t * 0.65) * 1.25, plane.z);
  plane.group.rotation.y = plane.yaw;
  plane.group.rotation.z = Math.sin(plane.t * 0.48) * 0.035;
  plane.group.rotation.x = Math.sin(plane.t * 0.8) * 0.012;
  // 2.2: hélices girando e luzes piscando
  for (const fan of plane.group.userData.fans || []) fan.rotation.z += dt * 38;
  const blink = Math.sin(plane.t * 7) > 0;
  for (const lm of plane.group.userData.lights || []) lm.color.copy(lm.userData.base).multiplyScalar(blink ? 1 : 0.25);

  dropSoundT -= dt;
  if (player.dropState === 'plane' && dropSoundT <= 0) { sfx.plane(); dropSoundT = 1.35; }
  else if ((player.dropState === 'falling' || player.dropState === 'chute') && dropSoundT <= 0) {
    sfx.wind(player.dropState === 'falling'); dropSoundT = player.dropState === 'falling' ? 0.7 : 1.6;
  }

  for (const bot of bots) {
    if (bot.alive && bot.dropState === 'plane' && plane.t >= bot.jumpAt) jumpFromPlane(bot);
  }
  if (player.alive && player.dropState === 'plane') {
    player.pos.set(plane.x, PLANE_ALT, plane.z);
    if (plane.t >= plane.duration - 0.4) jumpFromPlane(player); // fim da rota
  }
  if (!plane.gone && plane.t > plane.duration + 5) {
    plane.gone = true;
    scene.remove(plane.group);
    disposeObject(plane.group);
  }
}

// Câmera e controle do jogador durante avião/queda/paraquedas.
function updatePlayerDrop(dt) {
  const look = input.consumeLook();
  if (player.dropState === 'plane') {
    const alt = Math.round(PLANE_ALT);
    hud.setDrop(`✈️ Altitude ${alt} m · arraste p/ olhar em volta · pule quando quiser!`, true);
    // 2.2: arrastar na tela / mouse orbita a câmera ao redor do avião
    const sensP = input.isTouch ? 0.0052 : 0.0032;
    planeCamYaw -= look.dx * sensP;
    planeCamPitch = clamp(planeCamPitch + look.dy * sensP, -0.25, 1.15);
    const distP = 40;
    const camGoal = new THREE.Vector3(
      plane.x + Math.sin(planeCamYaw) * Math.cos(planeCamPitch) * distP,
      PLANE_ALT + Math.sin(planeCamPitch) * distP + 4,
      plane.z + Math.cos(planeCamYaw) * Math.cos(planeCamPitch) * distP,
    );
    if (camera.position.distanceTo(camGoal) > 90) camera.position.copy(camGoal);
    else camera.position.lerp(camGoal, 1 - Math.exp(-dt * 11));
    camera.lookAt(plane.x + plane.dirX * 18, PLANE_ALT - 8, plane.z + plane.dirZ * 18);
    world.sun.position.set(plane.x + 90, PLANE_ALT + 120, plane.z + 60);
    world.sun.target.position.set(plane.x, 0, plane.z);
    return;
  }
  const sens = input.isTouch ? 0.0039 : 0.0023;
  camYaw -= look.dx * sens;
  camPitch = clamp(camPitch + look.dy * sens, -0.5, 1.15);
  player.yaw = camYaw;
  const mv = input.moveVector();
  const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
  const maxSpeed = player.dropState === 'chute' ? 16 : 31; // 2.2: controla melhor a queda
  const desiredVX = (-sin * mv.y + cos * mv.x) * maxSpeed;
  const desiredVZ = (-cos * mv.y - sin * mv.x) * maxSpeed;
  updateDropPhysics(player, dt, desiredVX, desiredVZ);
  if (player.dropState === 'landed') return;
  hud.setDrop(
    player.dropState === 'chute'
      ? `🪂 Paraquedas · ${Math.max(0, Math.round(player.pos.y))} m`
      : `🪂 Queda livre · ${Math.max(0, Math.round(player.pos.y))} m`,
    false,
  );
  const back = player.dropState === 'chute' ? 8.5 : 10.5;
  const dropCamGoal = new THREE.Vector3(
    player.pos.x + Math.sin(camYaw) * back,
    player.pos.y + 4.2,
    player.pos.z + Math.cos(camYaw) * back,
  );
  if (camera.position.distanceTo(dropCamGoal) > 45) camera.position.copy(dropCamGoal);
  else camera.position.lerp(dropCamGoal, 1 - Math.exp(-dt * 12));
  camera.lookAt(
    player.pos.x - Math.sin(camYaw) * 14,
    player.pos.y - 6,
    player.pos.z - Math.cos(camYaw) * 14,
  );
  world.sun.position.set(player.pos.x + 90, 140, player.pos.z + 60);
  world.sun.target.position.set(player.pos.x, 0, player.pos.z);
}


// ---------- BOSSES (2.2) ----------
// Robôs gigantes laranja/preto com coroa dourada. Não contam nos 100
// vivos, aparecem 👑 no minimapa e dropam arma de OURO ultra mega rara.
const BOSS_DEFS = [
  { name: '👑 ROBÔ LARANJA', weaponId: 'ourofuzil' },
  { name: '👑 TITÃ DA ILHA', weaponId: 'ourosniper' },
  { name: '👑 GUARDIÃO DOURADO', weaponId: 'ourofuzil' },
];

function makeBossMesh() {
  const g = new THREE.Group();
  g.scale.setScalar(1.12); // 2.3: boss ~3,9 m
  const orange = new THREE.MeshLambertMaterial({ color: 0xff7b1c, map: getTexture('metal') });
  const black = new THREE.MeshLambertMaterial({ color: 0x1c2129, map: getTexture('metal') });
  const gold = new THREE.MeshLambertMaterial({ color: 0xffd23f, map: getTexture('gold'), emissive: 0xaa7700, emissiveIntensity: 0.5 });
  const add = (geo, material, x, y, z, parent = g) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  // Pernas grossas articuladas (pivô no quadril) — altura total ~3,5 m
  const makeLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.42 * side, 1.55, 0);
    add(new THREE.BoxGeometry(0.55, 1.45, 0.65), black, 0, -0.72, 0, pivot);
    add(new THREE.BoxGeometry(0.62, 0.3, 0.95), orange, 0, -1.42, -0.1, pivot);
    g.add(pivot);
    return pivot;
  };
  const legL = makeLeg(-1), legR = makeLeg(1);
  // Tronco blindado com núcleo brilhante
  add(new THREE.BoxGeometry(1.7, 1.35, 1.0), orange, 0, 2.25, 0);
  add(new THREE.BoxGeometry(1.85, 0.5, 1.1), black, 0, 1.72, 0);
  const core = add(new THREE.SphereGeometry(0.34, 12, 9),
    new THREE.MeshBasicMaterial({ color: 0xff3040 }), 0, 2.35, -0.55);
  // Ombreiras com canhões
  const cannons = [];
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.85, 0.7, 1.0), black, 1.18 * side, 2.85, 0);
    const cannon = add(new THREE.CylinderGeometry(0.16, 0.2, 1.5, 9), black, 1.18 * side, 3.05, -0.85);
    cannon.rotation.x = Math.PI / 2;
    cannons.push(cannon);
    const tip = add(new THREE.SphereGeometry(0.17, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd23f }), 1.18 * side, 3.05, -1.62);
    cannons.push(tip);
  }
  // Braços articulados
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(1.18 * side, 2.6, 0);
    add(new THREE.BoxGeometry(0.5, 1.25, 0.55), orange, 0, -0.62, 0, pivot);
    add(new THREE.BoxGeometry(0.58, 0.5, 0.6), black, 0, -1.35, 0, pivot);
    g.add(pivot);
    return pivot;
  };
  const armL = makeArm(-1), armR = makeArm(1);
  // Cabeça com olhos vermelhos + coroa de ouro
  add(new THREE.BoxGeometry(0.85, 0.7, 0.8), black, 0, 3.25, 0);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.16, 0.12, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xff2038 }), 0.2 * side, 3.32, -0.42);
  }
  add(new THREE.CylinderGeometry(0.42, 0.48, 0.3, 8), gold, 0, 3.72, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(new THREE.ConeGeometry(0.13, 0.42, 5), gold, Math.cos(a) * 0.4, 4.02, Math.sin(a) * 0.4);
  }
  return { group: g, legL, legR, armL, armR, core };
}

function spawnBosses() {
  bosses = [];
  const baseAngle = rand(0, Math.PI * 2);
  for (let i = 0; i < BOSS_COUNT; i++) {
    const def = BOSS_DEFS[i % BOSS_DEFS.length];
    const a = baseAngle + (i / BOSS_COUNT) * Math.PI * 2 + rand(-0.4, 0.4);
    // 2.5: espalha pelo mapa maior e evita nascer dentro de casa/prédio
    let x = 0, z = 0;
    for (let tries = 0; tries < 24; tries++) {
      const r = rand(210, 540);
      x = Math.cos(a + rand(-0.25, 0.25)) * r;
      z = Math.sin(a + rand(-0.25, 0.25)) * r;
      const blocked = collidersNear(x, z, 2).some((c) => !c.floor && c.top > 2.4 &&
        x > c.minX - 1.4 && x < c.maxX + 1.4 && z > c.minZ - 1.4 && z < c.maxZ + 1.4);
      if (!blocked) break;
    }
    const parts = makeBossMesh();
    parts.group.position.set(x, 0, z);
    dynamicGroup.add(parts.group);
    bosses.push({
      name: def.name, isBoss: true, isPlayer: false, weaponId: def.weaponId,
      parts, pos: new THREE.Vector3(x, 0, z), velY: 0,
      yaw: rand(0, Math.PI * 2), hp: BOSS_HP, maxHp: BOSS_HP, shield: 0,
      alive: true, dropState: 'landed', crouch: false, crouchT: 0,
      fireCd: rand(0.5, 1.5), meleeCd: 0, walkPhase: rand(0, 6),
      damageDealt: 0, kills: 0, recoilT: 0, updateAcc: 0, roared: false,
    });
  }
}

function dropGoldWeapon(boss) {
  const def = WEAPONS[boss.weaponId];
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.42, 0.55),
    new THREE.MeshLambertMaterial({ color: 0xffd23f, map: getTexture('gold'), emissive: 0xcc8800, emissiveIntensity: 0.85 }),
  );
  group.add(mesh);
  // Partículas douradas orbitando a arma (brilho de ultra rara)
  const sparks = [];
  for (let i = 0; i < 9; i++) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xffe98a }));
    group.add(sp);
    sparks.push(sp);
  }
  group.position.set(boss.pos.x, 1.0, boss.pos.z);
  dynamicGroup.add(group);
  const item = {
    type: 'armaouro', mesh: group, sparks, taken: false, weaponId: boss.weaponId,
    pos: { x: boss.pos.x, z: boss.pos.z }, baseY: 1.0, phase: rand(0, Math.PI * 2), inside: false,
  };
  lootItems.push(item);
  addLootToGrid(item);
  hud.centerMessage(`👑 ${def.nome} ULTRA MEGA RARA dropou do boss!`, 3.2);
}

function killBoss(boss, attacker) {
  boss.alive = false;
  boss.hp = 0;
  boss.parts.group.rotation.x = -Math.PI / 2;
  boss.parts.group.position.y = 0.6;
  if (attacker && attacker !== boss) attacker.kills++;
  hud.feed(`👑 ${attacker ? attacker.name : 'A zona'} derrotou ${boss.name}!`);
  sfx.bossDown();
  dropGoldWeapon(boss);
  // Bônus de cura/placas junto do drop
  for (const type of ['kitmedico', 'placa']) {
    const mesh = new THREE.Mesh(LOOT_STYLE[type].geo, lootMats[type]);
    mesh.scale.setScalar(1.18); // 2.3: loot maior
    const ox = boss.pos.x + rand(-2.4, 2.4), oz = boss.pos.z + rand(-2.4, 2.4);
    mesh.position.set(ox, boss.pos.y + 0.68, oz);
    dynamicGroup.add(mesh);
    const it = { type, mesh, taken: false, weaponId: null, pos: { x: ox, z: oz }, baseY: boss.pos.y + 0.68, phase: rand(0, 6), inside: false };
    lootItems.push(it);
    addLootToGrid(it);
  }
}

function updateBoss(boss, dt) {
  if (!boss.alive) return;
  if (boss.fireCd > 0) boss.fireCd -= dt;
  if (boss.meleeCd > 0) boss.meleeCd -= dt;
  const dPlayer = distXZ(boss.pos, player.pos);
  // Longe: só caminha devagar rumo à zona (otimização); perto: luta.
  let target = null, targetD = Infinity;
  if (dPlayer < 240) {
    const consider = (c) => {
      if (!c.alive || c.dropState !== 'landed') return;
      const d = distXZ(boss.pos, c.pos);
      if (d < targetD) { targetD = d; target = c; }
    };
    consider(player);
    for (const b of bots) consider(b);
    if (targetD > 78) target = null;
  }
  if (target && dPlayer < 95 && !boss.roared) {
    boss.roared = true;
    sfx.bossRoar();
    hud.toast(`👑 ${boss.name} está perto! Derrote pra pegar a arma de OURO!`);
  }
  let dirX = 0, dirZ = 0, speed = 0;
  if (target) {
    boss.yaw = Math.atan2(-(target.pos.x - boss.pos.x), -(target.pos.z - boss.pos.z));
    const toX = (target.pos.x - boss.pos.x) / (targetD || 1);
    const toZ = (target.pos.z - boss.pos.z) / (targetD || 1);
    if (targetD > 30) { dirX = toX; dirZ = toZ; speed = 3.6; }
    else if (targetD < 13) { dirX = -toX * 0.5; dirZ = -toZ * 0.5; speed = 2.2; }
    else { dirX = -toZ * 0.7; dirZ = toX * 0.7; speed = 2.4; } // gira em volta
    // Tiro de canhão (dano alto, cadência lenta)
    if (boss.fireCd <= 0 && targetD < 72) {
      const a = new THREE.Vector3(boss.pos.x, boss.pos.y + 2.9, boss.pos.z);
      const b = new THREE.Vector3(target.pos.x, target.pos.y + 1.1, target.pos.z);
      if (hasLineOfSight(a, b, collidersAlongSegment(a, b)) && !smokeBlocks(a, b)) {
        boss.fireCd = rand(0.85, 1.25);
        boss.recoilT = 0.2;
        const hitChance = clamp(0.62 - targetD / 160 - (target.isPlayer && target.crouchT > 0.5 ? 0.12 : 0), 0.18, 0.58);
        if (Math.random() < hitChance) {
          spawnTracer(a, b, 0xffd23f);
          damage(target, target.isPlayer ? rand(9, 14) : rand(15, 22), boss);
        } else {
          const miss = b.clone();
          miss.x += rand(-2.2, 2.2); miss.y += rand(-0.4, 1.4); miss.z += rand(-2.2, 2.2);
          spawnTracer(a, miss, 0xffd23f);
        }
        if (dPlayer < 90) sfx.shotFar();
        shotsOnMap.push({ x: boss.pos.x, z: boss.pos.z, t: matchTime });
      } else {
        boss.fireCd = 0.3;
      }
    }
    // Pancada de perto
    if (targetD < 4.2 && boss.meleeCd <= 0) {
      boss.meleeCd = 1.4;
      damage(target, target.isPlayer ? 18 : 30, boss);
      if (target.isPlayer) hud.centerMessage('👊 O boss te acertou uma pancada!', 1.4);
    }
  } else {
    // Patrulha lenta / foge da zona
    const distZone = Math.hypot(boss.pos.x - zone.x, boss.pos.z - zone.z);
    const gx = distZone > zone.r * 0.85 ? zone.x : boss.pos.x + Math.sin(boss.walkPhase * 0.05) * 40;
    const gz = distZone > zone.r * 0.85 ? zone.z : boss.pos.z + Math.cos(boss.walkPhase * 0.05) * 40;
    const dx = gx - boss.pos.x, dz = gz - boss.pos.z, d = Math.hypot(dx, dz);
    if (d > 3) { dirX = dx / d; dirZ = dz / d; speed = distZone > zone.r ? 4.4 : 1.5; boss.yaw = Math.atan2(-dx, -dz); }
  }
  // Movimento + colisão (raio grande) + animação pesada
  if (speed > 0) {
    boss.pos.x += dirX * speed * dt;
    boss.pos.z += dirZ * speed * dt;
    const r = Math.hypot(boss.pos.x, boss.pos.z);
    if (r > MAP_RADIUS) { boss.pos.x *= MAP_RADIUS / r; boss.pos.z *= MAP_RADIUS / r; }
    resolveCollisions(boss.pos, 1.05, boss.pos.y, collidersNear(boss.pos.x, boss.pos.z, 4), BOSS_HEIGHT);
  }
  const g = groundHeight(boss.pos, boss.pos.y, collidersNear(boss.pos.x, boss.pos.z, 3));
  boss.pos.y = g;
  boss.walkPhase += dt * (speed > 0 ? speed * 1.25 : 0.6);
  const swing = Math.sin(boss.walkPhase);
  boss.parts.legL.rotation.x = swing * (speed > 0 ? 0.55 : 0.05);
  boss.parts.legR.rotation.x = -swing * (speed > 0 ? 0.55 : 0.05);
  boss.parts.armL.rotation.x = -swing * 0.4 - (boss.recoilT > 0 ? 0.5 : 0);
  boss.parts.armR.rotation.x = swing * 0.4 - (boss.recoilT > 0 ? 0.5 : 0);
  if (boss.recoilT > 0) boss.recoilT -= dt;
  const bob = speed > 0 ? Math.abs(Math.sin(boss.walkPhase)) * 0.09 : Math.sin(matchTime * 1.6 + boss.walkPhase) * 0.03;
  boss.parts.group.position.set(boss.pos.x, boss.pos.y + bob, boss.pos.z);
  boss.parts.group.rotation.y = boss.yaw;
  boss.parts.group.visible = dPlayer < 330;
  if (boss.parts.core) {
    const pulse = 1 + Math.sin(matchTime * 5 + boss.walkPhase) * 0.18;
    boss.parts.core.scale.setScalar(pulse);
  }
  // Zona machuca o boss também (devagar)
  if (Math.hypot(boss.pos.x - zone.x, boss.pos.z - zone.z) > zone.r) {
    damage(boss, zone.dano * 1.6 * dt, null);
  }
}

const LOOT_STYLE = {
  arma:    { color: 0xffd23f, geo: new THREE.BoxGeometry(1.2, 0.28, 0.38) },
  municao: { color: 0xffb703, geo: new THREE.BoxGeometry(0.58, 0.38, 0.58) },
  cura:    { color: 0xffffff, geo: new THREE.BoxGeometry(0.7, 0.5, 0.7) },
  placa:   { color: 0xff7b1c, geo: new THREE.BoxGeometry(1.0, 0.7, 0.18) },
  colete:  { color: 0x3fa7ff, geo: new THREE.BoxGeometry(0.76, 0.88, 0.38) },
  fumaca:  { color: 0xb8c4ce, geo: new THREE.CylinderGeometry(0.3, 0.3, 0.62, 9) },
  kitmedico: { color: 0xff5c5c, geo: new THREE.BoxGeometry(0.95, 0.62, 0.95) },
  energetico: { color: 0x00e676, geo: new THREE.CylinderGeometry(0.26, 0.26, 0.78, 9) },
  municaogrande: { color: 0xff8f00, geo: new THREE.BoxGeometry(0.95, 0.6, 0.95) },
};
const lootMats = {};
for (const [k, v] of Object.entries(LOOT_STYLE)) {
  lootMats[k] = new THREE.MeshLambertMaterial({ color: v.color, emissive: v.color, emissiveIntensity: 0.55 });
}

// Grade do loot: pegar item só olha as células vizinhas, não os ~250 itens.
let lootGrid = new Map();
const LOOT_CELL = 18;
function addLootToGrid(item) {
  const key = Math.floor(item.pos.x / LOOT_CELL) + ',' + Math.floor(item.pos.z / LOOT_CELL);
  let arr = lootGrid.get(key);
  if (!arr) { arr = []; lootGrid.set(key, arr); }
  arr.push(item);
}
function lootNear(x, z, r) {
  const out = [];
  const cx1 = Math.floor((x - r) / LOOT_CELL), cx2 = Math.floor((x + r) / LOOT_CELL);
  const cz1 = Math.floor((z - r) / LOOT_CELL), cz2 = Math.floor((z + r) / LOOT_CELL);
  for (let cx = cx1; cx <= cx2; cx++) {
    for (let cz = cz1; cz <= cz2; cz++) {
      const arr = lootGrid.get(cx + ',' + cz);
      if (arr) out.push(...arr);
    }
  }
  return out;
}

function spawnLoot() {
  lootGrid = new Map();
  const points = world.lootPoints.slice();
  // embaralha
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [points[i], points[j]] = [points[j], points[i]];
  }
  for (const p of points) {
    const roll = Math.random();
    let type = 'municao';
    if (roll < 0.27) type = 'arma';
    else if (roll < 0.55) type = 'municao';        // 2.1: MUITO mais munição
    else if (roll < 0.63) type = 'municaogrande';
    else if (roll < 0.75) type = 'cura';
    else if (roll < 0.79) type = 'kitmedico';
    else if (roll < 0.88) type = 'placa';
    else if (roll < 0.94) type = 'colete';
    else if (roll < 0.97) type = 'fumaca';
    else type = 'energetico';
    const mesh = new THREE.Mesh(LOOT_STYLE[type].geo, lootMats[type]);
    mesh.scale.setScalar(1.18); // 2.3: loot maior
    mesh.position.set(p.x, (p.y || 0) + 0.68, p.z);
    mesh.rotation.y = rand(0, Math.PI);
    mesh.visible = false; // updateLoot liga só o loot perto (FPS)
    dynamicGroup.add(mesh);
    const item = {
      type, mesh, taken: false,
      weaponId: type === 'arma' ? choice(['leve', 'leve', 'sub', 'sub', 'rifle', 'rifle', 'escopeta', 'pesado', 'besta', 'sniper', 'granadas', 'giratoria', 'plasma', 'leve', 'sub']) : null,
      pos: { x: p.x, z: p.z }, baseY: (p.y || 0) + 0.68, phase: rand(0, Math.PI * 2), inside: !!p.inside,
    };
    lootItems.push(item);
    addLootToGrid(item);
  }
}

function resetMatch() {
  clearDynamicGroup(); // 2.5: libera GPU da partida anterior (sem vazamento)
  bots = []; lootItems = []; barriers = []; bosses = []; targetList = [];
  lootVisible = [];
  refreshColliders();
  shotsOnMap = [];
  airdrops = [];
  airdropSchedule = [100, 290, 480];
  smokes = [];
  adsT = 0;
  prevFiring = false;
  input.firing = false; input.mouseFiring = false;
  input.aimTouch = false; input.aimKey = false; input.aimMouse = false;
  if (input.syncAiming) input.syncAiming();
  matchTime = 0;
  endTimer = -1;
  matchAwarded = false;
  for (const t of tracers) { t.life = 0; t.line.material.opacity = 0; }
  for (const fx of explosions) { fx.life = 0; fx.mesh.visible = false; }

  if (plane && !plane.gone) { scene.remove(plane.group); disposeObject(plane.group); }
  plane = null;
  const skin = getSkin(shopState.equipada);
  player = makeCombatant('Você', true, skin.camisa, { x: 0, z: 0 }, skin);
  const botSkins = SKINS.filter((sk) => !sk.passe);
  const santaSkin = getSkin('noel');
  for (let i = 0; i < BOT_COUNT; i++) {
    // ~1/3 dos bots usa skin da loja; o resto, cores variadas.
    // 2.5: alguns bots garantidos de Papai Noel 🎅 pela ilha.
    const skin = i % 23 === 7 ? santaSkin
      : Math.random() < 0.34 ? botSkins[Math.floor(Math.random() * botSkins.length)] : null;
    bots.push(makeCombatant(BOT_NAMES[i % BOT_NAMES.length], false, BOT_COLORS[i % BOT_COLORS.length], { x: 0, z: 0 }, skin));
  }

  spawnLoot();
  spawnBosses(); // 2.2: 3 bosses com arma de ouro
  targetList = bots.concat(bosses);
  if (drivingCar) { sfx.engineStop(); drivingCar = null; }
  nearCar = null;
  vehicles = createVehicles(dynamicGroup); // buggies nas estradas
  setupDrop(); // todo mundo começa no avião e pula de paraquedas

  zone = {
    x: 0, z: 0, r: 780, phase: 0, mode: 'espera',
    timer: ZONE_PHASES[0].espera,
    fromX: 0, fromZ: 0, fromR: 780, toX: 0, toZ: 0, toR: ZONE_PHASES[0].raio,
    dano: ZONE_PHASES[0].dano,
  };
  zoneMesh.visible = true;
  hud.clearFeed();
}

function startMatch() {
  unlockAudio();
  dynamicGroup.visible = true;
  resetMatch();
  gameState = 'playing';
  input.active = true;
  document.getElementById('menu').classList.add('hidden');
  lobby.setVisible(false);
  document.getElementById('end-screen').classList.add('hidden');
  hud.show();
  hud.centerMessage('✈️ 100 jogadores no avião! Pule quando quiser!', 2.6);
  if (!input.isTouch) canvas.requestPointerLock?.();
}

// 2.5: transição suave lobby->avião (fade rápido + trava clique duplo).
// O reset pesado roda depois do fade, sem travar no clique.
function startMatchWithTransition() {
  if (startingMatch) return;
  startingMatch = true;
  const fade = document.getElementById('fade');
  const playBtn = document.getElementById('btn-play');
  if (playBtn) playBtn.disabled = true;
  if (fade) fade.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try { startMatch(); } finally {
      if (fade) fade.classList.remove('on');
      if (playBtn) playBtn.disabled = false;
      startingMatch = false;
    }
  }));
}

function endMatch(won, position) {
  gameState = 'ended';
  input.active = false;
  input.firing = false;
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('end-emoji').textContent = won ? '🏆' : '💀';
  document.getElementById('end-title').textContent = won ? 'VITÓRIA!' : `#${position} de ${BOT_COUNT + 1}`;
  document.getElementById('end-detail').textContent = won
    ? 'Você foi o último de pé na Ilha Laranja!'
    : 'Você caiu na ilha… mas a próxima partida é sua.';
  let reward = 0, xpGain = 0, passLvl = passLevel(passState);
  if (!matchAwarded) {
    matchAwarded = true;
    reward = awardMatch(shopState, { kills: player.kills, position, won, seconds: matchTime });
    const rec = recordMatch(passState, { kills: player.kills, position, won, seconds: matchTime });
    xpGain = rec.xp; passLvl = rec.level;
    saveShop(shopState);
    savePass(passState);
    updateShopUI();
    updatePassUI();
  }
  document.getElementById('end-stats').textContent =
    `Eliminações: ${player.kills} · Dano causado: ${Math.round(player.damageDealt)} · Tempo: ${Math.floor(matchTime / 60)}:${String(Math.floor(matchTime % 60)).padStart(2, '0')} · 🪙 +${reward.toLocaleString('pt-BR')} moedas · ⭐ +${xpGain} XP do passe (Nv. ${passLvl})`;
  document.getElementById('end-screen').classList.remove('hidden');
  hud.setDrop('', false);
  if (plane && !plane.gone) { plane.gone = true; scene.remove(plane.group); disposeObject(plane.group); }
  hud.hide();
  if (won) sfx.win(); else sfx.lose();
}

// Volta para o lobby (loja, skins) sem recarregar a página.
function returnToLobby() {
  gameState = 'menu';
  input.active = false;
  input.firing = false; input.mouseFiring = false;
  input.aimTouch = false; input.aimKey = false; input.aimMouse = false;
  if (input.syncAiming) input.syncAiming();
  adsT = 0;
  if (drivingCar) { sfx.engineStop(); drivingCar = null; }
  if (plane && !plane.gone) { plane.gone = true; scene.remove(plane.group); disposeObject(plane.group); }
  dynamicGroup.visible = false;
  zoneMesh.visible = false;
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('menu').classList.remove('hidden');
  lobby.setVisible(true);
  hud.hide();
  hud.setDrop('', false);
  updateShopUI();
  updatePassUI();
}

function aliveCount() {
  let n = player && player.alive ? 1 : 0;
  for (const b of bots) if (b.alive) n++;
  return n;
}

// ---------- Ações do jogador ----------
function currentWeapon(c) { return c.weapons[c.current]; }
function weaponDef(c) { return WEAPONS[currentWeapon(c).id]; }

function startReload(c) {
  const w = currentWeapon(c);
  const def = WEAPONS[w.id];
  if (c.reloadT > 0 || w.mag >= def.pente || c.reserve[w.id] <= 0) return;
  c.reloadT = def.recarga;
  if (c.isPlayer) sfx.reload();
}

function onAction(action) {
  if (gameState !== 'playing' || !player.alive) return;
  if (player.dropState === 'plane') {
    if (action === 'jump' || action === 'barrier') jumpFromPlane(player);
    return;
  }
  if (player.dropState !== 'landed') return; // caindo: sem atirar/usar item
  if (action === 'vehicle') { toggleVehicle(); return; }
  if (drivingCar) return; // dirigindo: sem atirar, curar, placa ou pular
  if (action === 'crouch') { player.crouch = !player.crouch; }
  else if (action === 'jump') tryJump(player);
  else if (action === 'reload') startReload(player);
  else if (action === 'swap') swapWeapon(player);
  else if (action === 'weapon1') { player.current = 0; player.reloadT = 0; }
  else if (action === 'weapon2' && player.weapons[1]) { player.current = 1; player.reloadT = 0; }
  else if (action === 'barrier') placeBarrier(player, camYaw);
  else if (action === 'heal') startHeal(player);
  else if (action === 'smoke') throwSmoke(player);
  else if (action === 'energy') useEnergy(player);
}

function tryJump(c) {
  const g = groundHeight(c.pos, c.pos.y, collidersNear(c.pos.x, c.pos.z, 2));
  if (c.pos.y <= g + 0.05) { c.velY = 8.8; c.crouch = false; } // pular levanta (2.2)
}

function swapWeapon(c) {
  if (c.weapons.length < 2) return;
  c.current = 1 - c.current;
  c.reloadT = 0;
  if (c.isPlayer) hud.toast(`${weaponDef(c).icone} ${weaponDef(c).nome}`);
}

function startHeal(c) {
  if (c.healT > 0 || c.hp >= PLAYER_HP) return;
  // Kit médico grande cura tudo (prioriza se estiver bem machucado)
  if (c.bigHeals > 0 && (c.hp < 55 || c.heals <= 0)) {
    c.bigHeals--; c.healT = 3.8; c.healAmount = 100; // buff 2.2: kit mais rápido
    if (c.isPlayer) { sfx.heal(); hud.toast('🩺 Kit médico grande… curando tudo!'); }
    return;
  }
  if (c.heals <= 0) {
    if (c.isPlayer) hud.toast('Sem curas! Pegue caixas brancas/vermelhas.');
    return;
  }
  c.heals--;
  c.healT = 2.4;
  c.healAmount = 55; // buff 2.2: cura 45->55 e mais rápida
  if (c.isPlayer) { sfx.heal(); hud.toast('Curando…'); }
}
function useEnergy(c) {
  if (c.energy <= 0) { if (c.isPlayer) hud.toast('Sem energético! Pegue latinhas verdes.'); return; }
  c.energy--;
  c.speedT = 14; // buff 2.2
  if (c.isPlayer) { sfx.pickup(); hud.toast('⚡ Energético! Correndo rápido por 14s'); }
}

function placeBarrier(c, yaw) {
  if (c.barrierCharges <= 0) {
    if (c.isPlayer) hud.toast('Sem placas de espuma! Pegue as laranjas.');
    return;
  }
  c.barrierCharges--;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const x = c.pos.x + fx * 2.0, z = c.pos.z + fz * 2.0;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 2.0, 0.26), // 2.3: placa maior
    new THREE.MeshLambertMaterial({ color: c.isPlayer ? passState.placa : 0xff7b1c, emissive: 0xcc5500, emissiveIntensity: 0.25 }),
  );
  mesh.position.set(x, c.pos.y + 0.9, z);
  mesh.rotation.y = yaw;
  mesh.castShadow = true;
  dynamicGroup.add(mesh);
  // AABB aproximada da placa girada
  const ex = Math.abs(Math.cos(yaw)) * 1.45 + Math.abs(Math.sin(yaw)) * 0.13;
  const ez = Math.abs(Math.sin(yaw)) * 1.45 + Math.abs(Math.cos(yaw)) * 0.13;
  const barrier = {
    mesh, hp: 180, expires: matchTime + 25, // buff 2.2: placa 150->180 HP
    collider: { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, top: c.pos.y + 1.9, bottom: c.pos.y },
  };
  barrier.collider.barrier = barrier;
  barriers.push(barrier);
  refreshColliders();
  if (c.isPlayer) sfx.barrier();
}

// ---------- Granada de fumaça (2.0) ----------
function throwSmoke(c) {
  if (c.smokes <= 0) { if (c.isPlayer) hud.toast('Sem fumaça! Pegue latinhas cinza.'); return; }
  c.smokes--;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const x = c.pos.x + fx * 7, z = c.pos.z + fz * 7;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(6.5, 14, 10),
    new THREE.MeshLambertMaterial({ color: 0xd7dee6, transparent: true, opacity: 0.82 }),
  );
  mesh.position.set(x, c.pos.y + 3.2, z); // 2.5: respeita telhado/2º andar
  mesh.scale.y = 0.72;
  dynamicGroup.add(mesh);
  smokes.push({ mesh, x, y: c.pos.y + 2.2, z, t: 14 });
  sfx.barrier();
  if (c.isPlayer) hud.toast('💨 Fumaça lançada!');
}
function updateSmokes(dt) {
  for (let i = smokes.length - 1; i >= 0; i--) {
    const sm = smokes[i];
    sm.t -= dt;
    if (sm.t < 2.5) sm.mesh.material.opacity = Math.max(0, sm.t / 2.5) * 0.82;
    if (sm.t <= 0) {
      dynamicGroup.remove(sm.mesh);
      disposeObject(sm.mesh);
      smokes.splice(i, 1);
    }
  }
}
// A linha a->b passa por alguma nuvem de fumaça?
function smokeBlocks(a, b) {
  for (const sm of smokes) {
    const { dist, t } = distPointSegment({ x: sm.x, y: sm.y || 2.2, z: sm.z }, a, b);
    if (dist < 6.2 && t > 0.05 && t < 0.95) return true;
  }
  return false;
}

// ---------- Dano e morte ----------
function damage(target, amount, attacker, headshot = false) {
  if (!target.alive || gameState !== 'playing' || target.dropState !== 'landed') return;
  let rest = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, rest);
    target.shield -= absorbed;
    rest -= absorbed;
  }
  target.hp -= rest;
  if (attacker) attacker.damageDealt += amount;
  if (target.isPlayer && matchTime - lastHurtFx > 0.35) {
    // Zona chama damage() todo frame: sem throttle era flash/som contínuo.
    lastHurtFx = matchTime;
    hud.damageFlash(); sfx.hurt();
  }
  if (attacker && attacker.isPlayer && !target.isPlayer) { hud.hit(); hud.damageNumber(amount, headshot); sfx.hit(); }
  if (target.hp <= 0) { if (target.isBoss) killBoss(target, attacker); else kill(target, attacker, headshot); }
}

function kill(target, attacker, headshot = false) {
  if (target.isPlayer && drivingCar) {
    drivingCar.speed = 0; drivingCar = null;
    sfx.engineStop();
    target.parts.group.visible = true;
  }
  target.alive = false;
  target.hp = 0;
  target.parts.group.rotation.x = -Math.PI / 2; // cai no chão
  target.parts.group.position.y = target.pos.y + 0.25;
  if (target.parts.hpSprite) target.parts.hpSprite.visible = false;
  if (target.parts.nameSprite) target.parts.nameSprite.visible = false;
  if (attacker && attacker !== target) attacker.kills++;
  const who = attacker && attacker !== target ? attacker.name : (attacker === target ? 'A explosão' : 'A zona');
  hud.feed(`${who} eliminou ${target.name}${headshot ? ' 🎯' : ''} · ${aliveCount()} vivos`);
  // Solta uma cura onde caiu
  if (!target.isPlayer && Math.random() < 0.7) {
    const mesh = new THREE.Mesh(LOOT_STYLE.cura.geo, lootMats.cura);
    mesh.position.set(target.pos.x, target.pos.y + 0.68, target.pos.z);
    dynamicGroup.add(mesh);
    const dropItem = { type: 'cura', mesh, taken: false, weaponId: null, pos: { x: target.pos.x, z: target.pos.z }, baseY: target.pos.y + 0.68, phase: 0, inside: false };
    lootItems.push(dropItem);
    addLootToGrid(dropItem);
  }
  if (target.isPlayer) {
    endTimer = 1.4;
    hud.centerMessage('💀 Você foi eliminado!', 2.4);
  } else if (player.alive && aliveCount() === 1) {
    endTimer = 1.2;
    hud.centerMessage('🏆 Último de pé!', 2.4);
  }
}

// ---------- Tiros ----------
function gunTip(c) {
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
  return new THREE.Vector3(c.pos.x + fx * 0.7, c.pos.y + 1.28 - 0.42 * (c.crouchT || 0), c.pos.z + fz * 0.7);
}

// Explosão do lança-granadas: dano em área com queda por distância,
// atinge bots, jogador (cuidado!) e placas de espuma.
function explodeAt(point, def, attacker) {
  const raio = def.explosivo.raio;
  const fx = explosions[explosionIdx++ % explosions.length];
  fx.mesh.position.set(point.x, Math.max(0.8, point.y), point.z);
  fx.mesh.scale.setScalar(0.6);
  fx.mesh.material.opacity = 0.85;
  fx.mesh.visible = true;
  fx.life = 0.32;
  fx.maxR = raio;
  sfx.explosion();
  let acertou = false;
  for (const c of [player, ...targetList]) {
    if (!c.alive || c.dropState !== 'landed') continue;
    const d = Math.hypot(c.pos.x - point.x, (c.pos.y + 1) - point.y, c.pos.z - point.z);
    if (d > raio) continue;
    const falloff = clamp(1 - d / (raio * 1.25), 0.25, 1);
    const factor = c.isPlayer && attacker && !attacker.isPlayer ? 0.55 : 1;
    damage(c, def.dano * falloff * factor, attacker);
    if (attacker && attacker.isPlayer && !c.isPlayer) acertou = true;
  }
  for (const b of barriers.slice()) {
    const cx = (b.collider.minX + b.collider.maxX) / 2;
    const cz = (b.collider.minZ + b.collider.maxZ) / 2;
    if (Math.hypot(cx - point.x, cz - point.z) < raio) {
      b.hp -= def.dano;
      if (b.hp <= 0) removeBarrier(b);
    }
  }
  if (acertou) hud.hit();
}

function playerShoot() {
  const w = currentWeapon(player);
  const def = WEAPONS[w.id];
  if (player.reloadT > 0 || player.fireCd > 0) return;
  if (w.mag <= 0) { startReload(player); player.fireCd = 0.3; return; }
  w.mag--;
  // Carrega o resto do cooldown: cadência real mesmo em FPS baixo.
  player.fireCd = Math.max(player.fireCd, -def.cadencia) + def.cadencia;
  player.healT = 0;
  player.recoilT = 0.14;
  sfx.shotFor(w.id);
  if (!def.silenciosa) shotsOnMap.push({ x: player.pos.x, z: player.pos.z, t: matchTime });

  const origin = camera.position.clone();
  const pellets = def.projeteis || 1;
  for (let i = 0; i < pellets; i++) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const disp = def.dispersao * (1 - 0.68 * adsT) * (player.crouchT > 0.5 ? CROUCH_SPREAD_MULT : 1); // mirando/agachado = mais preciso
    dir.x += rand(-disp, disp);
    dir.y += rand(-disp, disp);
    dir.z += rand(-disp, disp);
    dir.normalize();

    let bestT = def.alcance;
    let hitBot = null, hitHead = false, hitBarrier = null;
    const rayEnd = origin.clone().addScaledVector(dir, def.alcance);
    for (const c of collidersAlongSegment(origin, rayEnd)) {
      const t = rayVsAABB(origin, dir, c, bestT);
      if (t < bestT) { bestT = t; hitBot = null; hitBarrier = c.barrier || null; }
    }
    if (dir.y < -0.001) {
      const tGround = -origin.y / dir.y;
      if (tGround > 0 && tGround < bestT) { bestT = tGround; hitBot = null; hitBarrier = null; }
    }
    // 2.2: acerto no corpo INTEIRO (cápsula pés->cabeça), bots e bosses.
    for (const bot of targetList) {
      if (!bot.alive || bot.dropState !== 'landed') continue;
      const topY = bot.isBoss ? BOSS_HEIGHT - 0.25 : 1.87 - 0.55 * (bot.crouchT || 0); // 2.3: cápsula do corpo maior
      const feet = new THREE.Vector3(bot.pos.x, bot.pos.y + 0.18, bot.pos.z);
      const head = new THREE.Vector3(bot.pos.x, bot.pos.y + topY, bot.pos.z);
      const hit = segmentSegmentClosest(origin, rayEnd, feet, head);
      const radius = bot.isBoss ? 1.23 : 0.57;
      const tDist = hit.t * def.alcance;
      if (hit.dist < radius && tDist < bestT && tDist > 0.5) {
        bestT = tDist;
        hitBot = bot;
        hitBarrier = null;
        hitHead = !bot.isBoss && hit.pointB.y > bot.pos.y + 1.49 - 0.55 * (bot.crouchT || 0); // headshot recalibrado 2.3
      }
    }
    const hitPoint = origin.clone().addScaledVector(dir, bestT);
    spawnTracer(gunTip(player), hitPoint, def.cor);
    if (def.explosivo) {
      explodeAt(hitPoint, def, player);
    } else if (hitBot) {
      const falloff = clamp(1 - Math.max(0, bestT - 35) / 140, 0.55, 1);
      damage(hitBot, def.dano * falloff * (hitHead ? 1.8 : 1), player, hitHead);
    } else if (hitBarrier) {
      hitBarrier.hp -= def.dano;
      hud.hit();
      if (hitBarrier.hp <= 0) removeBarrier(hitBarrier);
    }
  }
  if (w.mag === 0) startReload(player);
}

function removeBarrier(barrier) {
  dynamicGroup.remove(barrier.mesh);
  disposeObject(barrier.mesh);
  barriers = barriers.filter((b) => b !== barrier);
  refreshColliders();
}

function botShoot(bot, enemy) {
  const w = currentWeapon(bot);
  const def = WEAPONS[w.id];
  if (w.mag <= 0) { startReload(bot); return; }
  w.mag--;
  bot.fireCd = def.cadencia * rand(1.15, 1.7);
  bot.recoilT = 0.14;
  if (Math.random() < 0.22) bot.burstPause = rand(0.35, 0.9);
  const d = distXZ(bot.pos, enemy.pos);
  if (d < 85 && !def.silenciosa) sfx.shotFar();
  if (!def.silenciosa) shotsOnMap.push({ x: bot.pos.x, z: bot.pos.z, t: matchTime });

  const chest = new THREE.Vector3(enemy.pos.x, enemy.pos.y + (enemy.isBoss ? 2.2 : 1.09 - 0.4 * (enemy.crouchT || 0)), enemy.pos.z);
  let hitChance = 0.52 - d / 150;
  if (enemy.isPlayer && input.moveVector().magnitude > 0.4) hitChance -= 0.13;
  if (enemy.isPlayer && input.running) hitChance -= 0.08;
  if (enemy.crouchT > 0.5) hitChance -= 0.11; // agachado = alvo menor (2.2)
  hitChance = clamp(hitChance, 0.10, 0.5);

  if (Math.random() < hitChance) {
    spawnTracer(gunTip(bot), chest, def.cor || 0xffb37a);
    if (def.explosivo) {
      explodeAt(chest, def, bot);
    } else {
      // Armas pesadas de bot machucam um pouco menos o jogador (justo).
      const factor = enemy.isPlayer ? (w.id === 'besta' || w.id === 'pesado' ? 0.5 : 0.62) : 0.9;
      const dmg = def.dano * factor * rand(0.85, 1.15);
      damage(enemy, dmg, bot);
    }
  } else {
    const miss = chest.clone();
    miss.x += rand(-1.6, 1.6); miss.y += rand(-0.5, 1.1); miss.z += rand(-1.6, 1.6);
    spawnTracer(gunTip(bot), miss, def.cor || 0xffb37a);
    if (def.explosivo) explodeAt(miss, def, bot);
  }
  if (w.mag === 0) startReload(bot);
}

// ---------- Loot ----------
function tryPickup(c, item) {
  if (item.type === 'armaouro') {
    // 👑 Ultra mega rara: sempre pega (substitui a atual se preciso)
    const id = item.weaponId;
    if (c.weapons.some((w) => w.id === id)) {
      c.reserve[id] += WEAPONS[id].pente * 2;
    } else if (c.weapons.length < 2) {
      c.weapons.push({ id, mag: WEAPONS[id].pente });
      c.current = c.weapons.length - 1;
    } else {
      c.weapons[c.current] = { id, mag: WEAPONS[id].pente };
    }
    c.reserve[id] += WEAPONS[id].pente;
    if (c.isPlayer) hud.toast(`👑 Pegou a ${WEAPONS[id].nome} ULTRA MEGA RARA!`);
  } else if (item.type === 'arma') {
    const id = item.weaponId;
    if (c.weapons.some((w) => w.id === id)) {
      c.reserve[id] += WEAPONS[id].pente;
    } else if (c.weapons.length < 2) {
      c.weapons.push({ id, mag: WEAPONS[id].pente });
      c.current = c.weapons.length - 1;
    } else if (WEAPONS[id].nivel > weaponDef(c).nivel) {
      c.weapons[c.current] = { id, mag: WEAPONS[id].pente };
    } else {
      return false; // já tem arma melhor; deixa no chão
    }
    if (c.isPlayer) hud.toast(`Pegou: ${WEAPONS[id].icone} ${WEAPONS[id].nome}`);
  } else if (item.type === 'municao') {
    c.reserve[currentWeapon(c).id] += 45;
    if (c.isPlayer) hud.toast('+45 de munição');
  } else if (item.type === 'municaogrande') {
    for (const id of Object.keys(c.reserve)) c.reserve[id] += WEAPONS[id].pente;
    if (c.isPlayer) hud.toast('🧰 Caixa de munição grande! Todas as armas abastecidas');
  } else if (item.type === 'kitmedico') {
    c.bigHeals++;
    if (c.isPlayer) hud.toast('+1 kit médico grande (H cura tudo)');
  } else if (item.type === 'energetico') {
    c.energy++;
    if (c.isPlayer) hud.toast('+1 energético (T para correr rápido)');
  } else if (item.type === 'cura') {
    c.heals++;
    if (c.isPlayer) hud.toast('+1 cura (H para usar)');
  } else if (item.type === 'placa') {
    c.barrierCharges += 2;
    if (c.isPlayer) hud.toast('+2 placas de espuma (F)');
  } else if (item.type === 'fumaca') {
    c.smokes++;
    if (c.isPlayer) hud.toast('+1 granada de fumaça (G)');
  } else if (item.type === 'colete') {
    if (c.shield >= 60) return false;
    c.shield = 60; // buff 2.2: colete 50 -> 60
    if (c.isPlayer) hud.toast('Colete equipado (+60 de escudo)');
  }
  if (c.isPlayer) sfx.pickup();
  return true;
}

let lootVisAcc = 1, lootVisible = [], lootBotParity = 0;
function updateLoot(dt) {
  // 2.1 otimização: visibilidade do loot recalculada a ~7 Hz pela grade
  // espacial (só itens a <175 m); animação só nos visíveis.
  lootVisAcc += dt;
  if (lootVisAcc >= 0.15) {
    lootVisAcc = 0;
    for (const item of lootVisible) item.mesh.visible = false;
    lootVisible = lootNear(player.pos.x, player.pos.z, 175)
      .filter((i) => !i.taken && Math.hypot(i.pos.x - player.pos.x, i.pos.z - player.pos.z) < 175);
    for (const item of lootVisible) item.mesh.visible = true;
  }
  for (const item of lootVisible) {
    if (item.taken) { item.mesh.visible = false; continue; }
    item.phase += dt * 2.4;
    item.mesh.position.y = (item.baseY || 0.68) + Math.sin(item.phase) * 0.14;
    item.mesh.rotation.y += dt * 1.6;
    if (item.sparks) { // brilho orbitando a arma de ouro
      item.sparks.forEach((sp, i) => {
        const a = item.phase * 1.7 + (i / item.sparks.length) * Math.PI * 2;
        sp.position.set(Math.cos(a) * 1.05, Math.sin(item.phase * 2.3 + i) * 0.42, Math.sin(a) * 1.05);
      });
    }
  }
  // Coleta: cada um só olha as células vizinhas, sem alocar array por
  // bot/frame (2.5). Bots alternam metade por frame; jogador todo frame.
  const tryFor = (c) => {
    if (!c.alive || c.dropState !== 'landed') return;
    const cx1 = Math.floor((c.pos.x - 3) / LOOT_CELL), cx2 = Math.floor((c.pos.x + 3) / LOOT_CELL);
    const cz1 = Math.floor((c.pos.z - 3) / LOOT_CELL), cz2 = Math.floor((c.pos.z + 3) / LOOT_CELL);
    for (let cx = cx1; cx <= cx2; cx++) {
      for (let cz = cz1; cz <= cz2; cz++) {
        const arr = lootGrid.get(cx + ',' + cz);
        if (!arr) continue;
        for (const item of arr) {
          if (item.taken) continue;
          if (Math.hypot(c.pos.x - item.pos.x, c.pos.z - item.pos.z) < 1.85 && Math.abs(c.pos.y - ((item.baseY || 0.68) - 0.68)) < 2.2) {
            if (tryPickup(c, item)) {
              item.taken = true;
              item.mesh.visible = false;
            }
          }
        }
      }
    }
  };
  tryFor(player);
  lootBotParity = 1 - lootBotParity;
  for (let i = lootBotParity; i < bots.length; i += 2) tryFor(bots[i]);
}

// ---------- Airdrop (caixa de suprimentos) ----------
function spawnAirdrop() {
  // 2.5: tenta cair em lugar alcançável (não dentro de casa/prédio/água)
  let x = zone.x, z = zone.z;
  for (let tries = 0; tries < 16; tries++) {
    const a = rand(0, Math.PI * 2);
    const rr = rand(0, Math.max(10, zone.r * 0.7));
    x = zone.x + Math.cos(a) * rr;
    z = zone.z + Math.sin(a) * rr;
    const rrMap = Math.hypot(x, z);
    if (rrMap > MAP_RADIUS - 24) { x *= (MAP_RADIUS - 24) / rrMap; z *= (MAP_RADIUS - 24) / rrMap; }
    const blocked = collidersNear(x, z, 2).some((c) => !c.floor && c.top > 2.4 &&
      x > c.minX - 1.6 && x < c.maxX + 1.6 && z > c.minZ - 1.6 && z < c.maxZ + 1.6);
    if (!blocked) break;
  }
  const group = new THREE.Group();
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 1.6, 1.95),
    new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0xaa7700, emissiveIntensity: 0.45 }),
  );
  crate.castShadow = true;
  group.add(crate);
  const chute = new THREE.Mesh(
    new THREE.ConeGeometry(2.1, 1.1, 10, 1, true),
    new THREE.MeshLambertMaterial({ color: 0xff7b1c, side: THREE.DoubleSide }),
  );
  chute.position.y = 2.4;
  group.add(chute);
  group.position.set(x, 65, z);
  dynamicGroup.add(group);
  airdrops.push({ group, chute, x, z, y: 65, landed: false, taken: false });
  hud.centerMessage('📦 Um airdrop está caindo! Veja o minimapa', 3);
  sfx.zone();
}

function updateAirdrops(dt) {
  if (airdropSchedule.length && matchTime >= airdropSchedule[0]) {
    airdropSchedule.shift();
    spawnAirdrop();
  }
  for (const drop of airdrops) {
    if (drop.taken) continue;
    if (!drop.landed) {
      drop.y = Math.max(0.75, drop.y - dt * 7.5);
      drop.group.position.y = drop.y;
      drop.group.rotation.y += dt * 0.6;
      if (drop.y <= 0.75) {
        drop.landed = true;
        drop.chute.visible = false;
        hud.toast('📦 O airdrop pousou!');
      }
      continue;
    }
    drop.group.rotation.y += dt * 0.8;
    for (const c of [player, ...bots]) {
      if (!c.alive || c.dropState !== 'landed') continue;
      if (Math.hypot(c.pos.x - drop.x, c.pos.z - drop.z) < 2.4) {
        drop.taken = true;
        drop.group.visible = false;
        const id = choice(['sniper', 'pesado', 'granadas', 'rifle', 'besta', 'plasma', 'giratoria']);
        if (!c.weapons.some((w) => w.id === id)) {
          if (c.weapons.length < 2) c.weapons.push({ id, mag: WEAPONS[id].pente });
          else c.weapons[c.current] = { id, mag: WEAPONS[id].pente };
          c.current = c.weapons.findIndex((w) => w.id === id);
        }
        c.reserve[id] += WEAPONS[id].pente * 2;
        c.heals += 2; c.bigHeals += 1; c.energy += 1;
        for (const wid of Object.keys(c.reserve)) c.reserve[wid] += WEAPONS[wid].pente;
        c.barrierCharges += 3;
        c.shield = 60;
        if (c.isPlayer) {
          hud.toast(`📦 Airdrop: ${WEAPONS[id].icone} ${WEAPONS[id].nome} + curas + placas + colete!`);
          sfx.pickup();
        } else {
          hud.feed(`📦 ${c.name} pegou o airdrop!`);
        }
        break;
      }
    }
  }
}

// ---------- Zona ----------
function updateZone(dt) {
  const phase = ZONE_PHASES[zone.phase];
  zone.timer -= dt;
  if (zone.mode === 'espera' && zone.timer <= 0 && zone.phase < ZONE_PHASES.length - 1) {
    zone.mode = 'encolhendo';
    zone.timer = phase.encolhe;
    zone.fromX = zone.x; zone.fromZ = zone.z; zone.fromR = zone.r;
    const maxOff = Math.max(0, zone.r - phase.raio) * 0.75;
    const a = rand(0, Math.PI * 2), off = rand(0, maxOff);
    zone.toX = zone.x + Math.cos(a) * off;
    zone.toZ = zone.z + Math.sin(a) * off;
    zone.toR = phase.raio;
    hud.centerMessage('🌀 A zona está encolhendo!', 2.4);
    sfx.zone();
  } else if (zone.mode === 'encolhendo') {
    const t = clamp(1 - zone.timer / phase.encolhe, 0, 1);
    zone.x = lerp(zone.fromX, zone.toX, t);
    zone.z = lerp(zone.fromZ, zone.toZ, t);
    zone.r = lerp(zone.fromR, zone.toR, t);
    if (zone.timer <= 0) {
      zone.phase++;
      zone.mode = 'espera';
      zone.timer = ZONE_PHASES[zone.phase].espera;
      zone.dano = ZONE_PHASES[zone.phase].dano;
      if (zone.phase >= ZONE_PHASES.length - 1) hud.centerMessage('⚡ Zona final!', 2.4);
    }
  }
  zoneMesh.position.x = zone.x;
  zoneMesh.position.z = zone.z;
  zoneMesh.scale.set(zone.r, 1, zone.r);

  for (const c of [player, ...bots]) {
    if (!c.alive || c.dropState !== 'landed') continue;
    if (Math.hypot(c.pos.x - zone.x, c.pos.z - zone.z) > zone.r) {
      damage(c, zone.dano * dt, null);
    }
  }
}

function zoneHudText() {
  if (player.dropState === 'plane') return { text: '✈️ No avião — escolha onde pular', warn: false };
  if (player.dropState !== 'landed') return { text: '🪂 Caindo… a zona espera você pousar', warn: false };
  const secs = Math.max(0, Math.ceil(zone.timer));
  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const playerOut = Math.hypot(player.pos.x - zone.x, player.pos.z - zone.z) > zone.r;
  if (playerOut) return { text: '⚠️ FORA DA ZONA! Corra!', warn: true };
  if (zone.mode === 'encolhendo') return { text: `Zona encolhendo… ${mm}`, warn: true };
  if (zone.phase >= ZONE_PHASES.length - 1) return { text: 'Zona final!', warn: true };
  return { text: `Zona encolhe em ${mm}`, warn: false };
}

// ---------- Movimento comum ----------
function moveCombatant(c, dirX, dirZ, speed, dt) {
  const len = Math.hypot(dirX, dirZ);
  let moving = 0;
  if (len > 0.01) {
    c.pos.x += (dirX / len) * speed * dt;
    c.pos.z += (dirZ / len) * speed * dt;
    moving = speed;
  }
  const r = Math.hypot(c.pos.x, c.pos.z);
  if (r > MAP_RADIUS) {
    c.pos.x *= MAP_RADIUS / r;
    c.pos.z *= MAP_RADIUS / r;
  }
  const nearColliders = collidersNear(c.pos.x, c.pos.z, 2.5);
  // 2.2: agachar suaviza (crouchT) e reduz a altura efetiva do corpo
  c.crouchT = clamp((c.crouchT || 0) + ((c.crouch ? 1 : 0) - (c.crouchT || 0)) * Math.min(1, dt * 9), 0, 1);
  const bodyH = STAND_HEIGHT - (STAND_HEIGHT - CROUCH_HEIGHT) * c.crouchT;
  resolveCollisions(c.pos, 0.42, c.pos.y, nearColliders, bodyH - 0.2);
  // Gravidade / chão
  const g = groundHeight(c.pos, c.pos.y, nearColliders);
  c.velY -= 23 * dt;
  c.pos.y += c.velY * dt;
  if (c.pos.y <= g) { c.pos.y = g; c.velY = 0; }
  // Visual
  c.walkPhase += dt * (moving > 0 ? moving * 1.7 : 0);
  const bob = moving > 0 ? Math.abs(Math.sin(c.walkPhase)) * 0.09 : 0; // 2.3: balanço de corrida
  c.parts.group.position.set(c.pos.x, c.pos.y + bob, c.pos.z);
  c.parts.group.rotation.y = c.yaw;
  // Animação 1.4: pernas/braço alternando ao correr, pose no ar ao pular
  // e recuo do braço da arma ao atirar.
  if (c.recoilT > 0) c.recoilT -= dt;
  const airborne = c.pos.y > g + 0.12;
  if (airborne) {
    c.parts.legL.rotation.x = -0.55;
    c.parts.legR.rotation.x = 0.4;
    c.parts.armL.rotation.x = -2.4;
  } else if (moving > 0) {
    const swing = Math.sin(c.walkPhase);
    c.parts.legL.rotation.x = swing * 0.8;
    c.parts.legR.rotation.x = -swing * 0.8;
    c.parts.armL.rotation.x = -swing * 0.65;
  } else {
    c.parts.legL.rotation.x *= 0.8;
    c.parts.legR.rotation.x *= 0.8;
    c.parts.armL.rotation.x *= 0.8;
  }
  c.parts.armR.rotation.x = -1.25 + (c.recoilT > 0 ? c.recoilT * 1.6 : 0);
  // 2.2: pose de agachar (corpo abaixa, pernas dobram) e de mirar (ADS:
  // arma sobe para o centro). Escala Y do modelo acompanha a hitbox.
  if (c.parts.baseScale) {
    c.parts.group.scale.y = c.parts.baseScale * (1 - 0.34 * c.crouchT);
  }
  if (c.crouchT > 0.03 && !airborne) {
    c.parts.legL.rotation.x = -1.15 * c.crouchT;
    c.parts.legR.rotation.x = 0.85 * c.crouchT;
    c.parts.torso.rotation.x = 0.38 * c.crouchT;
  } else if (c.parts.torso) {
    c.parts.torso.rotation.x = 0;
  }
  if (c.isPlayer && c.parts.gun) {
    const aimK = adsT;
    c.parts.gun.position.set(0.42 - 0.3 * aimK, 1.36 + 0.16 * aimK, -0.58 - 0.12 * aimK);
    c.parts.armL.rotation.x = c.parts.armL.rotation.x * (1 - aimK) + (-1.15) * aimK;
  }
  if (!c.isPlayer) {
    // Longe demais nem desenha o boneco (49 bots x 7 peças = muito draw call);
    // sombra só de quem está perto.
    const dPlayer = distXZ(c.pos, player.pos);
    c.parts.group.visible = c.alive && dPlayer < 210;
    const wantShadow = dPlayer < 70;
    if (c.shadowOn !== wantShadow) {
      c.shadowOn = wantShadow;
      c.parts.group.traverse((part) => {
        if (part.isMesh && part.castShadow !== wantShadow && part.userData.shadowPart) {
          part.castShadow = wantShadow;
        }
      });
    }
  }
  if (c.parts.nameSprite) {
    c.parts.nameSprite.visible = c.alive && distXZ(c.pos, player.pos) < 58;
  }
  if (c.parts.hpSprite) {
    const show = c.alive && c.hp < PLAYER_HP && distXZ(c.pos, player.pos) < 65;
    c.parts.hpSprite.visible = show;
    if (show) {
      c.parts.hpSprite.scale.x = 1.1 * clamp(c.hp / PLAYER_HP, 0, 1);
      c.parts.hpSprite.material.color.setHex(c.hp > 45 ? 0x37d67a : 0xe03c31);
    }
  }
  return moving;
}

function tickTimers(c, dt) {
  if (c.fireCd > 0) c.fireCd -= dt;
  if (c.burstPause > 0) c.burstPause -= dt;
  if (c.reloadT > 0) {
    c.reloadT -= dt;
    if (c.reloadT <= 0) {
      const w = currentWeapon(c);
      const need = WEAPONS[w.id].pente - w.mag;
      const take = Math.min(need, c.reserve[w.id]);
      w.mag += take;
      c.reserve[w.id] -= take;
    }
  }
  if (c.healT > 0) {
    c.healT -= dt;
    if (c.healT <= 0) c.hp = Math.min(PLAYER_HP, c.hp + (c.healAmount || 45));
  }
}

// ---------- Bots ----------
function botThink(bot) {
  let nearest = null, nearestD = Infinity;
  const consider = (c) => {
    if (!c.alive || c === bot || c.dropState !== 'landed') return;
    const d = distXZ(bot.pos, c.pos);
    if (d < nearestD) { nearestD = d; nearest = c; }
  };
  consider(player);
  for (const c of bots) consider(c);
  for (const b of bosses) if (b.alive) consider(b); // bots encaram o boss se for o mais perto
  bot.enemy = null;
  if (nearest && nearestD < 62) {
    const a = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.5, bot.pos.z);
    const b = new THREE.Vector3(nearest.pos.x, nearest.pos.y + (nearest.isBoss ? 2.2 : 1.14), nearest.pos.z);
    if (hasLineOfSight(a, b, collidersAlongSegment(a, b)) && !smokeBlocks(a, b)) bot.enemy = nearest;
  }

  const distZone = Math.hypot(bot.pos.x - zone.x, bot.pos.z - zone.z);
  if (bot.hp < 45 && bot.heals > 0 && !bot.enemy && bot.healT <= 0) {
    startHeal(bot);
  }
  if (bot.enemy && bot.hp < 55 && bot.barrierCharges > 0 && Math.random() < 0.35) {
    placeBarrier(bot, bot.yaw);
  }
  if (currentWeapon(bot).mag === 0) startReload(bot);

  // Escolhe destino
  if (distZone > zone.r * 0.92) {
    const a = rand(0, Math.PI * 2), rr = rand(0, zone.r * 0.55);
    bot.target = { x: zone.x + Math.cos(a) * rr, z: zone.z + Math.sin(a) * rr };
  } else if (!bot.target || Math.hypot(bot.pos.x - bot.target.x, bot.pos.z - bot.target.z) < 4 || Math.random() < 0.25) {
    // Vai atrás de loot próximo ou patrulha dentro da zona
    const lootAround = lootNear(bot.pos.x, bot.pos.z, 70)
      .filter((i) => !i.taken && (i.baseY || 0.68) < 1.5 && Math.hypot(i.pos.x - bot.pos.x, i.pos.z - bot.pos.z) < 70);
    if (lootAround.length && Math.random() < 0.75) {
      const item = choice(lootAround);
      const door = item.inside ? nearestHouseDoor(item.pos.x, item.pos.z) : null;
      if (door) {
        // Loot dentro de casa: primeiro vai até a porta, depois entra
        bot.target = { x: door.x, z: door.z };
        bot.afterDoor = { x: item.pos.x, z: item.pos.z };
      } else {
        bot.target = { x: item.pos.x, z: item.pos.z };
        bot.afterDoor = null;
      }
    } else {
      const a = rand(0, Math.PI * 2), rr = rand(0, zone.r * 0.8);
      bot.target = { x: zone.x + Math.cos(a) * rr, z: zone.z + Math.sin(a) * rr };
    }
  }
}

function updateBot(bot, dt) {
  if (!bot.alive) return;
  if (bot.dropState === 'plane') return; // ainda no avião
  if (bot.dropState !== 'landed') {
    // Caindo: mira no ponto de pouso sorteado na rota.
    const t = bot.dropTarget || { x: bot.pos.x, z: bot.pos.z };
    const dx = t.x - bot.pos.x, dz = t.z - bot.pos.z;
    const d = Math.hypot(dx, dz);
    const maxSpeed = bot.dropState === 'chute' ? 13 : 26;
    const want = d > 3 ? Math.min(maxSpeed, d * 0.55) : 0;
    bot.yaw = Math.atan2(-dx, -dz);
    updateDropPhysics(bot, dt, d > 0.1 ? (dx / d) * want : 0, d > 0.1 ? (dz / d) * want : 0);
    return;
  }
  tickTimers(bot, dt);
  bot.thinkT -= dt;
  if (bot.thinkT <= 0) {
    bot.thinkT = rand(0.18, 0.34);
    botThink(bot);
  }

  let dirX = 0, dirZ = 0, speed = 4.6;
  const enemy = bot.enemy && bot.enemy.alive && bot.enemy.dropState === 'landed' ? bot.enemy : null;

  if (bot.healT > 0) {
    speed = 1.2;
  } else if (enemy) {
    const d = distXZ(bot.pos, enemy.pos);
    bot.yaw = Math.atan2(-(enemy.pos.x - bot.pos.x), -(enemy.pos.z - bot.pos.z));
    // Mantém distância de combate e gira em volta (strafe)
    bot.strafeT -= dt;
    if (bot.strafeT <= 0) { bot.strafeT = rand(0.8, 2); bot.strafeDir = Math.random() < 0.5 ? -1 : 1; }
    const toX = (enemy.pos.x - bot.pos.x) / (d || 1);
    const toZ = (enemy.pos.z - bot.pos.z) / (d || 1);
    const radial = d > 26 ? 1 : d < 11 ? -0.7 : 0;
    dirX = toX * radial + (-toZ) * bot.strafeDir * 0.8;
    dirZ = toZ * radial + toX * bot.strafeDir * 0.8;
    speed = 4.9;
    if (bot.fireCd <= 0 && bot.burstPause <= 0 && bot.reloadT <= 0 && d < 68) {
      const a = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.5, bot.pos.z);
      const b = new THREE.Vector3(enemy.pos.x, enemy.pos.y + 1.14, enemy.pos.z);
      if (hasLineOfSight(a, b, collidersAlongSegment(a, b)) && !smokeBlocks(a, b)) botShoot(bot, enemy);
    }
  } else if (bot.target) {
    if (bot.afterDoor && Math.hypot(bot.pos.x - bot.target.x, bot.pos.z - bot.target.z) < 3.2) {
      bot.target = bot.afterDoor; // chegou na porta: entra
      bot.afterDoor = null;
    }
    const dx = bot.target.x - bot.pos.x;
    const dz = bot.target.z - bot.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.5) {
      dirX = dx / d; dirZ = dz / d;
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = targetYaw - bot.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bot.yaw += clamp(diff, -6 * dt, 6 * dt);
      const distZone = Math.hypot(bot.pos.x - zone.x, bot.pos.z - zone.z);
      speed = distZone > zone.r ? 6.4 : 4.7;
    }
  }

  const beforeX = bot.pos.x, beforeZ = bot.pos.z;
  moveCombatant(bot, dirX, dirZ, speed, dt);
  // Se ficou preso numa parede, pula e muda de destino
  if ((dirX || dirZ) && Math.hypot(bot.pos.x - beforeX, bot.pos.z - beforeZ) < speed * dt * 0.25) {
    bot.stuckT += dt;
    if (bot.stuckT > 0.5) {
      tryJump(bot);
      bot.target = null;
      bot.afterDoor = null;
      bot.stuckT = 0;
    }
  } else {
    bot.stuckT = 0;
  }
}

// Assistência de mira suave (só celular, só enquanto atira): puxa a mira
// devagar para o tronco do bot mais próximo do centro da tela. Não trava,
// não mira na cabeça e some se o jogador arrastar para longe.
function applyAimAssist(dt) {
  const head = { x: player.pos.x, y: player.pos.y + 1.72, z: player.pos.z };
  let best = null;
  for (const bot of targetList) {
    if (!bot.alive || bot.dropState !== 'landed') continue;
    const chest = { x: bot.pos.x, y: bot.pos.y + (bot.isBoss ? 2.2 : 1.15), z: bot.pos.z };
    const dx = chest.x - head.x, dy = chest.y - head.y, dz = chest.z - head.z;
    const horiz = Math.hypot(dx, dz);
    if (horiz < 3 || horiz > 75) continue;
    const wantYaw = Math.atan2(-dx, -dz);
    let yawDiff = wantYaw - camYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    // +0.10 compensa o deslocamento vertical da câmera sobre o ombro.
    const wantPitch = Math.atan2(-dy, horiz) + 0.10;
    const pitchDiff = wantPitch - camPitch;
    const angle = Math.hypot(yawDiff, pitchDiff);
    if (angle > 0.16 || angle < 0.008) continue;
    if (!hasLineOfSight(head, chest, collidersAlongSegment(head, chest))) continue;
    if (!best || angle < best.angle) best = { angle, yawDiff, pitchDiff };
  }
  if (!best) return;
  const step = Math.min(best.angle, best.angle * 5 * dt, 1.0 * dt);
  const k = step / best.angle;
  camYaw += best.yawDiff * k;
  camPitch = clamp(camPitch + best.pitchDiff * k, -0.85, 1.05);
}

// ---------- Jogador e câmera ----------
// ---------- Veículos (buggy, moto, picape) ----------
const _carPos = { x: 0, z: 0 };

function nearestVehicle(x, z, maxDist) {
  let best = null, bestD = maxDist;
  for (const car of vehicles) {
    const d = Math.hypot(car.x - x, car.z - z);
    if (d < bestD) { bestD = d; best = car; }
  }
  return best;
}

function toggleVehicle() {
  const now = performance.now();
  if (now - lastVehicleToggle < 300) return; // evita toggle duplo (tecla E + botão)
  lastVehicleToggle = now;
  if (drivingCar) {
    const car = drivingCar;
    car.speed = 0;
    drivingCar = null;
    sfx.engineStop();
    // Sai pela lateral direita do carro e resolve qualquer colisão
    player.pos.set(
      car.x + Math.cos(car.yaw) * car.stats.exitOff,
      0,
      car.z - Math.sin(car.yaw) * car.stats.exitOff,
    );
    resolveCollisions(player.pos, 0.42, 0, collidersNear(player.pos.x, player.pos.z, 3));
    player.yaw = car.yaw;
    player.parts.group.visible = true;
    sfx.land();
    hud.centerMessage('🚶 Você desceu do carro', 1.2);
    return;
  }
  const car = nearestVehicle(player.pos.x, player.pos.z, 5.2);
  if (!car || Math.hypot(car.x - player.pos.x, car.z - player.pos.z) > car.stats.enterR) return;
  drivingCar = car;
  car.speed = 0;
  player.pos.set(car.x, 0, car.z);
  player.yaw = car.yaw;
  player.velY = 0;
  player.parts.group.visible = false; // "dentro" do buggy
  sfx.engineStart();
  hud.centerMessage(`${car.stats.emoji} Dirigindo ${car.stats.nome}! WASD/joystick acelera e vira · E sai`, 2.2);
}

function updateDriving(mv, dt) {
  const car = drivingCar;
  const st = car.stats;
  // Aceleração / freio / ré (cada veículo tem os seus números)
  if (mv.y > 0.05) {
    car.speed += st.accel * mv.y * dt;
  } else if (mv.y < -0.05) {
    car.speed += (car.speed > 0.5 ? -st.brake : -st.accel * 0.7) * -mv.y * dt;
  } else {
    car.speed -= car.speed * 0.7 * dt; // arrasto natural
    if (Math.abs(car.speed) < 0.05) car.speed = 0;
  }
  car.speed = clamp(car.speed, -st.reverse, st.maxSpeed);
  // Direção: A/D ou joystick inclinado; só vira andando
  const steer = clamp(mv.x, -1, 1);
  car.steer = lerp(car.steer, steer, Math.min(1, dt * 8));
  const turnAuthority = clamp(Math.abs(car.speed) / 9, 0, 1) * (car.speed < 0 ? -1 : 1);
  car.yaw -= car.steer * st.turn * turnAuthority * dt;
  // Move e colide com o mundo (grade espacial, sem o próprio carro)
  const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
  const oldX = car.x, oldZ = car.z;
  car.x += fx * car.speed * dt;
  car.z += fz * car.speed * dt;
  const rr = Math.hypot(car.x, car.z);
  if (rr > MAP_RADIUS - 2) {
    car.x *= (MAP_RADIUS - 2) / rr;
    car.z *= (MAP_RADIUS - 2) / rr;
    car.speed *= 0.5;
  }
  _carPos.x = car.x; _carPos.z = car.z;
  resolveCollisions(_carPos, st.radius, 0, collidersNear(car.x, car.z, 5, car));
  if (_carPos.x !== car.x || _carPos.z !== car.z) {
    car.x = _carPos.x; car.z = _carPos.z;
    car.speed *= 0.35; // bateu: perde velocidade
  }
  syncVehicle(car);
  // Rodas giram com a velocidade; dianteiras viram com a direção
  const spin = car.speed * dt / 0.47;
  for (const w of Object.values(car.wheels)) w.rotation.x += spin;
  car.wheels.fl.rotation.y = car.wheels.fr.rotation.y = -car.steer * 0.45;
  // Jogador "é" o carro para zona, dano, bots e câmera
  player.pos.set(car.x, 0, car.z);
  player.yaw = car.yaw;
  sfx.engineSet(Math.min(1, Math.abs(car.speed) / st.maxSpeed) * st.engine);
  // Câmera alinha atrás do carro quando ele está andando
  if (Math.abs(car.speed) > 1.2) {
    let d = ((car.yaw - camYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    camYaw += d * Math.min(1, dt * 3.5);
  }
  void oldX; void oldZ;
}

// Há um inimigo visível na mira? (auto-fire 2.1, corrigido na 2.2)
// CORREÇÃO: antes media a distância dos PÉS/cabeça até o raio (só
// disparava mirando bem nesses pontos). Agora é raio x cápsula do corpo
// INTEIRO (cabeça, tronco, pernas) com margem generosa; parede e
// fumaça bloqueiam. Vale também para bosses.
function enemyUnderCrosshair() {
  const def = weaponDef(player);
  const origin = camera.position;
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const rayEnd = origin.clone().addScaledVector(dir, def.alcance);
  let wallT = def.alcance;
  for (const c of collidersAlongSegment(origin, rayEnd)) {
    const t = rayVsAABB(origin, dir, c, wallT);
    if (t < wallT) wallT = t;
  }
  if (dir.y < -0.001) {
    const tGround = -origin.y / dir.y;
    if (tGround > 0 && tGround < wallT) wallT = tGround;
  }
  for (const bot of targetList) {
    if (!bot.alive || bot.dropState !== 'landed') continue;
    const topY = bot.isBoss ? BOSS_HEIGHT - 0.25 : 1.9 - 0.55 * (bot.crouchT || 0);
    const feet = new THREE.Vector3(bot.pos.x, bot.pos.y + 0.12, bot.pos.z);
    const head = new THREE.Vector3(bot.pos.x, bot.pos.y + topY, bot.pos.z);
    const hit = segmentSegmentClosest(origin, rayEnd, feet, head);
    const margin = bot.isBoss ? 1.4 : 0.75; // margem generosa (2.2)
    const tDist = hit.t * def.alcance;
    if (hit.dist < margin && tDist > 0.5 && tDist < wallT) {
      const chest = { x: bot.pos.x, y: bot.pos.y + (bot.isBoss ? 2.45 : 1.22), z: bot.pos.z };
      const eye = { x: player.pos.x, y: player.pos.y + 1.72 - 0.5 * player.crouchT, z: player.pos.z };
      if (!smokeBlocks(eye, chest)) return true;
    }
  }
  return false;
}
function updatePlayer(dt) {
  tickTimers(player, dt);
  const look = input.consumeLook();
  // Mira ADS: abre/fecha suave; sensibilidade cai mirando
  const wantAds = input.aiming && !drivingCar && player.alive ? 1 : 0;
  adsT += clamp(wantAds - adsT, -dt * 7, dt * 7);
  const sens = (input.isTouch ? 0.0039 : 0.0023) * (1 - 0.45 * adsT);
  camYaw -= look.dx * sens;
  camPitch = clamp(camPitch + look.dy * sens, -0.85, 1.05);
  if (input.isTouch && (input.firing || (autoFireAim && adsT > 0.35)) && player.alive) applyAimAssist(dt);

  const mv = input.moveVector();
  const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
  // Frente da câmera no plano: (-sin, -cos); direita: (cos, -sin)
  const dirX = -sin * mv.y + cos * mv.x;
  const dirZ = -cos * mv.y - sin * mv.x;
  if (player.speedT > 0) player.speedT -= dt;
  if (input.running && mv.y > 0.3) player.crouch = false; // correr levanta
  let speed = input.running && mv.y > 0.3 && adsT < 0.3 && !player.crouch ? 7.0 : 4.9;
  if (player.crouchT > 0.5) speed *= CROUCH_SPEED_MULT; // agachado anda devagar
  if (player.speedT > 0) speed *= 1.35;
  speed *= 1 - 0.38 * adsT; // mirando anda mais devagar
  if (player.healT > 0) speed *= 0.4;
  speed *= Math.max(mv.magnitude, mv.magnitude > 0 ? 0.45 : 0);

  let firingNow = input.firing && player.alive;
  if (!firingNow && autoFireAim && adsT > 0.35 && !drivingCar && player.alive
      && player.dropState === 'landed' && enemyUnderCrosshair()) {
    firingNow = true; // 🎯 mirando no inimigo = atira sozinho
  }
  if (drivingCar) {
    updateDriving(mv, dt);
    prevFiring = false;
  } else {
    if (firingNow || mv.magnitude > 0.1) player.yaw = camYaw;
    moveCombatant(player, dirX, dirZ, speed, dt);
    const def = weaponDef(player);
    const wantsFire = firingNow && (def.automatica || !prevFiring);
    if (wantsFire) playerShoot();
    prevFiring = firingNow;
  }

  // Câmera atrás do ombro, com colisão simples
  const head = new THREE.Vector3(player.pos.x, player.pos.y + (drivingCar ? drivingCar.stats.camH : 1.78 - 0.55 * player.crouchT), player.pos.z);
  const back = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch),
  );
  const right = new THREE.Vector3(cos, 0, -sin);
  const camBack = drivingCar ? drivingCar.stats.camDist : 3.25 - 1.65 * adsT; // 2.3: câmera bem mais perto do ombro (era 5,4)
  const desired = head.clone()
    .addScaledVector(back, camBack)
    .addScaledVector(right, drivingCar ? 0 : 0.72 - 0.3 * adsT)
    .add(new THREE.Vector3(0, 0.34 - 0.16 * adsT, 0)); // 2.3: câmera mais baixa
  // Zoom da mira (luneta da sniper é a maior)
  const baseFov = camera.aspect < 0.8 ? 76 : 68; // 2.3: FOV menor = personagem maior na tela
  const zoom = weaponDef(player).mira || 1.5;
  camera.fov = baseFov / (1 + (zoom - 1) * adsT);
  camera.updateProjectionMatrix();
  const toCam = desired.clone().sub(head);
  const camDist = toCam.length();
  const camDir = toCam.clone().normalize();
  let allowed = camDist;
  for (const c of collidersNear(player.pos.x, player.pos.z, 9)) {
    const t = rayVsAABB(head, camDir, c, camDist);
    if (t < allowed) allowed = Math.max(0.7, t - 0.25);
  }
  const camTarget = head.clone().addScaledVector(camDir, allowed);
  // 2.3: atraso suave (não enjoativo); teleporte/queda longa = encaixa direto.
  if (camera.position.distanceTo(camTarget) > 9 || drivingCar) camera.position.copy(camTarget);
  else camera.position.lerp(camTarget, 1 - Math.exp(-dt * 14));
  if (camera.position.y < 0.45) camera.position.y = 0.45;
  const lookAt = head.clone().add(new THREE.Vector3(-Math.sin(camYaw) * Math.cos(camPitch), -Math.sin(camPitch) + 0.12, -Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(12));
  camera.lookAt(lookAt);

  // Sombra acompanha o jogador
  world.sun.position.set(player.pos.x + 90, 140, player.pos.z + 60);
  world.sun.target.position.set(player.pos.x, 0, player.pos.z);
}

// ---------- Loop principal ----------
const clock = new THREE.Clock();
let fpsTime = 0, fpsFrames = 0;
let qualityLevel = 0; // 0 = cheio … 3 = leve (FPS baixo)
let goodFpsStreak = 0;
let hudAcc = 1, minimapAcc = 1, vehicleVisAcc = 1;
const fpsEl = document.getElementById('fps');
const showFps = new URLSearchParams(window.location.search).has('fps');
if (showFps && fpsEl) fpsEl.classList.remove('hidden');

function applyQuality() {
  pixelRatioCap = Math.max(1, maxPixelRatio - qualityLevel * 0.22);
  renderer.setPixelRatio(pixelRatioCap);
  const shadowSize = qualityLevel >= 2 ? 512 : 1024;
  if (world.sun.shadow.mapSize.x !== shadowSize) {
    world.sun.shadow.mapSize.set(shadowSize, shadowSize);
    if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; }
  }
  world.sun.castShadow = qualityLevel < 3;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Qualidade adaptativa: FPS baixo reduz pixel ratio e sombra;
  // FPS alto por um tempo restaura. No PC bom nada muda.
  fpsTime += dt; fpsFrames++;
  if (fpsTime > 2) {
    const fps = fpsFrames / fpsTime;
    if (showFps && fpsEl) fpsEl.textContent = `${Math.round(fps)} FPS · qualidade ${3 - qualityLevel}/3`;
    if (fps < 27 && qualityLevel < 3) {
      qualityLevel++;
      goodFpsStreak = 0;
      applyQuality();
    } else if (fps > 56 && qualityLevel > 0) {
      if (++goodFpsStreak >= 3) { qualityLevel--; goodFpsStreak = 0; applyQuality(); }
    } else {
      goodFpsStreak = 0;
    }
    fpsTime = 0; fpsFrames = 0;
  }

  for (const t of tracers) {
    if (t.life > 0) {
      t.life -= dt;
      if (t.life <= 0) t.line.material.opacity = 0;
    }
  }
  for (const fx of explosions) {
    if (fx.life > 0) {
      fx.life -= dt;
      const k = 1 - Math.max(0, fx.life) / 0.32;
      fx.mesh.scale.setScalar(0.6 + k * fx.maxR);
      fx.mesh.material.opacity = 0.85 * (1 - k);
      if (fx.life <= 0) fx.mesh.visible = false;
    }
  }

  if (gameState === 'menu') {
    menuAngle += dt;
    lobby.update(dt);
    const portrait = camera.aspect < 0.9;
    const dist = portrait ? 16.5 : 12;
    camera.position.set(
      LOBBY_POS.x + Math.sin(menuAngle * 0.16) * 2.4,
      portrait ? 3.6 : 3.1,
      LOBBY_POS.z + dist,
    );
    camera.lookAt(LOBBY_POS.x, 1.9, LOBBY_POS.z);
  } else if (gameState === 'playing' || gameState === 'ended') {
    if (gameState === 'playing') {
      updatePlane(dt);
      // Zona/airdrop só contam depois que o jogador pousa (justo para quem
      // espera no avião); bots já pousados lutam e pegam loot normalmente.
      if (player.dropState === 'landed') {
        matchTime += dt;
        updateZone(dt);
        updateAirdrops(dt);
      }
      updateLoot(dt);
      updateSmokes(dt);
      for (const bot of bots) {
        // Performance com 99 bots: longe e fora de combate atualiza em
        // camadas (8 Hz bem longe, 16 Hz longe, todo frame perto).
        if (!bot.alive) {
          if (bot.parts.group.visible && distXZ(bot.pos, player.pos) > 210) bot.parts.group.visible = false;
          continue;
        }
        const dBot = distXZ(bot.pos, player.pos);
        const interval = (!bot.enemy && bot.dropState === 'landed')
          ? (dBot > 300 ? 1 / 8 : dBot > 160 ? 1 / 16 : 0) : 0;
        if (interval > 0) {
          bot.updateAcc += dt;
          if (bot.updateAcc < interval) continue;
          updateBot(bot, Math.min(bot.updateAcc, 0.14));
          bot.updateAcc = 0;
        } else {
          bot.updateAcc = 0;
          updateBot(bot, dt);
        }
      }
      // Bosses: detalhe só perto; longe atualiza a 4 Hz (otimização)
      for (const boss of bosses) {
        if (!boss.alive) continue;
        const dBoss = distXZ(boss.pos, player.pos);
        if (dBoss > 260) {
          boss.updateAcc += dt;
          if (boss.updateAcc < 0.25) continue;
          updateBoss(boss, Math.min(boss.updateAcc, 0.3));
          boss.updateAcc = 0;
        } else {
          boss.updateAcc = 0;
          updateBoss(boss, dt);
        }
      }
      // Placas expiram
      for (let i = barriers.length - 1; i >= 0; i--) {
        if (matchTime > barriers[i].expires) removeBarrier(barriers[i]);
      }
      shotsOnMap = shotsOnMap.filter((s) => matchTime - s.t < 2.5);
      if (endTimer > 0) {
        endTimer -= dt;
        if (endTimer <= 0) {
          if (player.alive) endMatch(true, 1);
          else endMatch(false, aliveCount() + 1);
        }
      }
    }
    if (player) {
      if (gameState === 'playing' && player.alive && player.dropState !== 'landed') updatePlayerDrop(dt);
      else if (gameState === 'playing' && player.alive) updatePlayer(dt);
      else if (gameState === 'playing') {
        // Morto aguardando a tela final: câmera sobe
        camera.position.y += dt * 3;
        camera.lookAt(player.pos.x, player.pos.y + 1, player.pos.z);
      }
      // HUD em DOM a ~20 Hz e minimapa a ~12 Hz: bem menos custo por frame.
      hudAcc += dt; minimapAcc += dt; vehicleVisAcc += dt;
      if (vehicleVisAcc >= 0.25) {
        vehicleVisAcc = 0;
        for (const car of vehicles) {
          car.group.visible = car === drivingCar || Math.hypot(car.x - player.pos.x, car.z - player.pos.z) < 280;
        }
      }
      if (hudAcc >= 0.05) {
      const zt = zoneHudText();
      const w = currentWeapon(player);
      hud.update({
        alive: aliveCount(), kills: player.kills,
        hp: player.hp, shield: player.shield,
        heals: player.heals, barriers: player.barrierCharges,
        weaponName: `${WEAPONS[w.id].icone} ${WEAPONS[w.id].nome} · AUTO` + (player.weapons.length > 1 ? ' ⇄' : ''),
        mag: w.mag, reserve: player.reserve[w.id],
        reloading: player.reloadT > 0,
        zoneText: zt.text, zoneWarn: zt.warn,
        firing: input.firing && player.alive && player.dropState === 'landed',
        ads: adsT > 0.4, scope: adsT > 0.75 && currentWeapon(player).id === 'sniper',
        smokes: player.smokes, bigHeals: player.bigHeals, energy: player.energy,
        weaponGold: !!WEAPONS[w.id].ouro,
        boss: (() => {
          let best = null, bestD = 120;
          for (const b of bosses) {
            if (!b.alive) continue;
            const d = distXZ(b.pos, player.pos);
            if (d < bestD) { bestD = d; best = b; }
          }
          return best ? { name: best.name, hp: best.hp, maxHp: best.maxHp } : null;
        })(),
      }, hudAcc);
      hudAcc = 0;
      // Botão de veículo: aparece perto de um buggy ou enquanto dirige
      if (vehicleBtn) {
        if (drivingCar) {
          vehicleBtn.style.display = 'flex';
          vehicleBtn.textContent = `🚪 SAIR · ${Math.round(Math.abs(drivingCar.speed) * 3.6)} km/h`;
        } else if (player.dropState === 'landed') {
          nearCar = nearestVehicle(player.pos.x, player.pos.z, 5.2);
          const inRange = nearCar && Math.hypot(nearCar.x - player.pos.x, nearCar.z - player.pos.z) < nearCar.stats.enterR;
          vehicleBtn.style.display = inRange ? 'flex' : 'none';
          if (nearCar) vehicleBtn.textContent = `${nearCar.stats.emoji} DIRIGIR ${nearCar.stats.nome.toUpperCase()}`;
        } else {
          vehicleBtn.style.display = 'none';
        }
      }
      }
      if (minimapAcc >= 0.085) {
      minimapAcc = 0;
      hud.drawMinimap(player.pos, camYaw, {
        x: zone.x, z: zone.z, r: zone.r,
        nextX: zone.mode === 'encolhendo' ? zone.toX : null,
        nextZ: zone.toZ, nextR: zone.mode === 'encolhendo' ? zone.toR : null,
      }, shotsOnMap.filter((s) => Math.hypot(s.x - player.pos.x, s.z - player.pos.z) < 90),
      airdrops.find((d) => !d.taken) || null,
      plane && !plane.gone ? {
        x1: plane.startX, z1: plane.startZ, x2: plane.endX, z2: plane.endZ,
        x: plane.x, z: plane.z, active: player.dropState === 'plane',
      } : null,
      vehicles.length ? vehicles : null, bosses);
      }
    }
  }

  if (world.clouds) world.clouds.position.x = Math.sin(performance.now() * 0.00002) * 20;
  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  if (gameState !== 'playing') camera.fov = camera.aspect < 0.8 ? 76 : 68;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);
onResize();

document.getElementById('btn-play').addEventListener('click', startMatchWithTransition);
// Botões laterais do lobby: abrem/fecham o painel de informações.
const lobbyPanel = document.getElementById('lobby-panel');
for (const btn of document.querySelectorAll('[data-panel]')) {
  btn.addEventListener('click', () => {
    const id = btn.dataset.panel;
    const section = document.getElementById('panel-' + id);
    const wasOpen = lobbyPanel.classList.contains('open') && section && !section.classList.contains('hidden');
    for (const sec of lobbyPanel.querySelectorAll('.panel-section')) sec.classList.add('hidden');
    if (section) section.classList.remove('hidden');
    lobbyPanel.classList.toggle('open', !wasOpen);
    for (const b of document.querySelectorAll('[data-panel]')) b.classList.toggle('active', !wasOpen && b === btn);
  });
}
document.getElementById('panel-close')?.addEventListener('click', () => {
  lobbyPanel.classList.remove('open');
  for (const b of document.querySelectorAll('[data-panel]')) b.classList.remove('active');
});
document.getElementById('btn-again').addEventListener('click', startMatchWithTransition);
document.getElementById('btn-lobby')?.addEventListener('click', returnToLobby);

// ---------- Loja de skins (1.4) ----------
const fmtCoins = (n) => n.toLocaleString('pt-BR');
function updateShopUI(msg = '') {
  const coinsEl = document.getElementById('coins-value');
  if (coinsEl) coinsEl.textContent = fmtCoins(shopState.moedas);
  const skinsEl = document.getElementById('skins-count');
  if (skinsEl) skinsEl.textContent = shopState.owned.length;
  const shopCoins = document.getElementById('shop-coins');
  if (shopCoins) shopCoins.textContent = fmtCoins(shopState.moedas);
  const grid = document.getElementById('shop-grid');
  if (grid) {
    grid.innerHTML = SKINS.map((skin) => {
      const owned = shopState.owned.includes(skin.id);
      const equipped = shopState.equipada === skin.id;
      const afford = shopState.moedas >= skin.preco;
      const hex = (c) => '#' + c.toString(16).padStart(6, '0');
      const label = equipped ? '✅ Equipada' : owned ? 'Equipar'
        : skin.passe ? '🎟️ Passe' : `🪙 ${fmtCoins(skin.preco)}`;
      return `<button class="shop-card${equipped ? ' equipped' : ''}${!owned && !afford ? ' cant-afford' : ''}" data-skin="${skin.id}">
        <div class="shop-swatch" style="background:linear-gradient(135deg, ${hex(skin.camisa)} 55%, ${hex(skin.calca)} 55%)">${skin.emoji}</div>
        <div class="shop-name">${skin.nome}</div>
        <div class="shop-price">${label}</div>
      </button>`;
    }).join('');
  }
  const msgEl = document.getElementById('shop-msg');
  if (msgEl && msg) msgEl.textContent = msg;
}
document.getElementById('shop-grid')?.addEventListener('click', (e) => {
  const card = e.target.closest('[data-skin]');
  if (!card) return;
  unlockAudio();
  const result = buyOrEquip(shopState, card.dataset.skin);
  if (result.ok) {
    saveShop(shopState);
    lobby.setSkin(getSkin(shopState.equipada));
    sfx.coin();
  }
  updateShopUI(result.msg);
});
updateShopUI();

// ---------- Passe de batalha (2.0) ----------
function updatePassUI(msg = '') {
  const prog = passProgress(passState);
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  set('pass-level', `Nv. ${prog.level}`);
  set('profile-level-num', `Nv. ${prog.level}`);
  set('profile-title', passState.titulo ? `🏷️ ${passState.titulo}` : '');
  const bar = document.getElementById('pass-xp-fill');
  if (bar) bar.style.width = `${Math.round((prog.into / prog.need) * 100)}%`;
  set('pass-xp-text', prog.level >= PASS_LEVELS ? 'Nível máximo! 🏆' : `${prog.into} / ${prog.need} XP para o Nv. ${prog.level + 1}`);
  const buyBtn = document.getElementById('btn-buy-pass');
  if (buyBtn) {
    buyBtn.textContent = passState.owned
      ? '🎟️ Passe ativo!'
      : `🎟️ Comprar passe · 🪙 ${fmtCoins(PASS_PRICE)}`;
    buyBtn.disabled = passState.owned;
    buyBtn.classList.toggle('cant-afford', !passState.owned && shopState.moedas < PASS_PRICE);
  }
  const grid = document.getElementById('pass-grid');
  if (grid) {
    let html = '';
    for (let lvl = 1; lvl <= PASS_LEVELS; lvl++) {
      const r = passReward(lvl);
      const claimed = passState.claimed.includes(lvl);
      const reached = lvl <= prog.level;
      const cls = claimed ? 'claimed' : reached && passState.owned ? 'claimable' : reached ? 'reached' : '';
      const tag = claimed ? '✅' : reached && passState.owned ? 'Resgatar' : `Nv. ${lvl}`;
      html += `<button class="pass-card ${cls}" data-pass-level="${lvl}">
        <div class="pass-lvl">${tag}</div><div class="pass-reward">${r.nome}</div></button>`;
    }
    grid.innerHTML = html;
  }
  const st = passState.stats;
  set('stats-line', `📊 Partidas: ${st.partidas} · Vitórias: ${st.vitorias} · Eliminações: ${st.eliminacoes} · Melhor posição: #${st.melhorPosicao}`);
  const msgEl = document.getElementById('pass-msg');
  if (msgEl && msg) msgEl.textContent = msg;
}
document.getElementById('btn-buy-pass')?.addEventListener('click', () => {
  unlockAudio();
  const result = buyPass(passState, shopState);
  if (result.ok) { savePass(passState); saveShop(shopState); sfx.coin(); }
  updateShopUI();
  updatePassUI(result.msg);
});
document.getElementById('pass-grid')?.addEventListener('click', (e) => {
  const card = e.target.closest('[data-pass-level]');
  if (!card) return;
  unlockAudio();
  const result = claimReward(passState, shopState, parseInt(card.dataset.passLevel, 10));
  if (result.ok) {
    savePass(passState); saveShop(shopState); sfx.coin();
    lobby.setEmote(passState.emote);
    updateShopUI();
  }
  updatePassUI(result.msg);
});
updatePassUI();
const btnDrop = document.getElementById('btn-drop');
btnDrop.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (gameState === 'playing' && player && player.alive) jumpFromPlane(player);
});

// Ajuste: mira que atira sozinha (2.1)
const autofireToggle = document.getElementById('autofire-toggle');
if (autofireToggle) {
  autofireToggle.checked = autoFireAim;
  autofireToggle.addEventListener('change', () => {
    autoFireAim = autofireToggle.checked;
    try { localStorage.setItem('ilha-autofire', autoFireAim ? '1' : '0'); } catch { /* ignora */ }
  });
}

// Gancho de teste (não afeta a jogabilidade)
window.ILHA = {
  start: startMatch,
  get state() { return gameState; },
  get alive() { return player ? aliveCount() : 0; },
  get playerHp() { return player ? player.hp : 0; },
  get player() { return player; },
  get bots() { return bots; },
  get camYaw() { return camYaw; },
  get planeCamYaw() { return planeCamYaw; },
  get planeCamPitch() { return planeCamPitch; },
  updatePlayerDrop, updateBoss, damage, killBoss,
  get camPitch() { return camPitch; },
  get firing() { return input.firing; },
  get shop() { return shopState; },
  get pass() { return passState; },
  get vehicles() { return vehicles; },
  get ads() { return adsT; },
  get autoFireAim() { return autoFireAim; },
  enemyUnderCrosshair,
  get world() { return world; },
  get weapons() { return WEAPONS; },
  get airdrops() { return airdrops; },
  get bosses() { return bosses; },
  get lootItems() { return lootItems; },
  get crouch() { return player ? player.crouch : false; },
  get dropState() { return player ? player.dropState : null; },
  get plane() { return plane; },
  jump: () => { if (player) jumpFromPlane(player); },
  input,
};

animate();
