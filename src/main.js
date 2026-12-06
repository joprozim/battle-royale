// Ilha Laranja — battle royale de navegador (protótipo contra bots).
import * as THREE from 'three';
import { MAP_RADIUS, BOT_COUNT, PLAYER_HP, WEAPONS, ZONE_PHASES, BOT_NAMES, BOT_COLORS } from './config.js';
import { clamp, lerp, rand, choice, distXZ, resolveCollisions, groundHeight, rayVsAABB, distPointSegment, hasLineOfSight } from './utils.js';
import { buildWorld } from './world.js';
import { makeCharacter } from './character.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { unlockAudio, sfx } from './audio.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatioCap = Math.min(window.devicePixelRatio || 1, 1.6);
renderer.setPixelRatio(pixelRatioCap);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 950);
const world = buildWorld(scene);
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
for (let i = 0; i < 36; i++) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0 }));
  line.frustumCulled = false;
  scene.add(line);
  tracers.push({ line, life: 0 });
}
let tracerIdx = 0;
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
let airdropSchedule = [70, 200];
let camYaw = 0, camPitch = 0.32;
let prevFiring = false;
let menuAngle = 0;

const input = new Input(canvas, onAction);

function refreshColliders() {
  allColliders = world.colliders.concat(barriers.map((b) => b.collider));
}

function findSpawn(others) {
  for (let tries = 0; tries < 80; tries++) {
    const a = rand(0, Math.PI * 2);
    const r = rand(40, 272);
    const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
    const inside = world.colliders.some((c) => p.x > c.minX - 1 && p.x < c.maxX + 1 && p.z > c.minZ - 1 && p.z < c.maxZ + 1);
    if (inside) continue;
    if (others.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 21)) continue;
    return p;
  }
  return { x: rand(-60, 60), z: rand(-60, 60) };
}

function makeCombatant(name, isPlayer, color, spawn) {
  const parts = makeCharacter(color, isPlayer, name);
  parts.group.position.set(spawn.x, 0, spawn.z);
  dynamicGroup.add(parts.group);
  return {
    name, isPlayer, parts,
    pos: new THREE.Vector3(spawn.x, 0, spawn.z),
    velY: 0, yaw: rand(0, Math.PI * 2), hp: PLAYER_HP, shield: 0, alive: true,
    weapons: [{ id: 'pistola', mag: WEAPONS.pistola.pente }],
    current: 0,
    reserve: { pistola: 48, leve: 60, sub: 72, rifle: 48, escopeta: 18, sniper: 10 },
    heals: 1, barrierCharges: 2,
    fireCd: 0, reloadT: 0, healT: 0, kills: 0, damageDealt: 0, updateAcc: 0,
    // IA
    target: null, enemy: null, thinkT: rand(0, 0.3), strafeDir: 1, strafeT: 0,
    burstPause: 0, walkPhase: rand(0, 6), stuckT: 0, lastPos: null,
  };
}

const LOOT_STYLE = {
  arma:    { color: 0xffd23f, geo: new THREE.BoxGeometry(0.95, 0.22, 0.3) },
  municao: { color: 0xffb703, geo: new THREE.BoxGeometry(0.45, 0.3, 0.45) },
  cura:    { color: 0xffffff, geo: new THREE.BoxGeometry(0.55, 0.4, 0.55) },
  placa:   { color: 0xff7b1c, geo: new THREE.BoxGeometry(0.8, 0.55, 0.14) },
  colete:  { color: 0x3fa7ff, geo: new THREE.BoxGeometry(0.6, 0.7, 0.3) },
};
const lootMats = {};
for (const [k, v] of Object.entries(LOOT_STYLE)) {
  lootMats[k] = new THREE.MeshLambertMaterial({ color: v.color, emissive: v.color, emissiveIntensity: 0.35 });
}

function spawnLoot() {
  const points = world.lootPoints.slice();
  // embaralha
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [points[i], points[j]] = [points[j], points[i]];
  }
  for (const p of points) {
    const roll = Math.random();
    let type = 'municao';
    if (roll < 0.34) type = 'arma';
    else if (roll < 0.56) type = 'municao';
    else if (roll < 0.74) type = 'cura';
    else if (roll < 0.90) type = 'placa';
    else type = 'colete';
    const mesh = new THREE.Mesh(LOOT_STYLE[type].geo, lootMats[type]);
    mesh.position.set(p.x, 0.55, p.z);
    mesh.rotation.y = rand(0, Math.PI);
    dynamicGroup.add(mesh);
    lootItems.push({
      type, mesh, taken: false,
      weaponId: type === 'arma' ? choice(['leve', 'leve', 'sub', 'sub', 'rifle', 'rifle', 'escopeta', 'sniper']) : null,
      pos: { x: p.x, z: p.z }, phase: rand(0, Math.PI * 2),
    });
  }
}

function resetMatch() {
  while (dynamicGroup.children.length) dynamicGroup.remove(dynamicGroup.children[0]);
  bots = []; lootItems = []; barriers = [];
  refreshColliders();
  shotsOnMap = [];
  airdrops = [];
  airdropSchedule = [70, 200];
  matchTime = 0;
  endTimer = -1;

  const spawns = [];
  const playerSpawn = findSpawn(spawns);
  spawns.push(playerSpawn);
  player = makeCombatant('Você', true, 0xff7b1c, playerSpawn);
  camYaw = Math.atan2(-playerSpawn.x, -playerSpawn.z); // olhando para o centro
  camPitch = 0.30;
  player.yaw = camYaw;

  for (let i = 0; i < BOT_COUNT; i++) {
    const s = findSpawn(spawns);
    spawns.push(s);
    bots.push(makeCombatant(BOT_NAMES[i % BOT_NAMES.length], false, BOT_COLORS[i % BOT_COLORS.length], s));
  }

  spawnLoot();

  zone = {
    x: 0, z: 0, r: 294, phase: 0, mode: 'espera',
    timer: ZONE_PHASES[0].espera,
    fromX: 0, fromZ: 0, fromR: 294, toX: 0, toZ: 0, toR: ZONE_PHASES[0].raio,
    dano: ZONE_PHASES[0].dano,
  };
  zoneMesh.visible = true;
  hud.clearFeed();
}

function startMatch() {
  unlockAudio();
  resetMatch();
  gameState = 'playing';
  input.active = true;
  document.getElementById('menu').classList.add('hidden');
  document.getElementById('end-screen').classList.add('hidden');
  hud.show();
  hud.centerMessage('🏝️ 50 jogadores! Seja o último de pé!', 2.6);
  if (!input.isTouch) canvas.requestPointerLock?.();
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
  document.getElementById('end-stats').textContent =
    `Eliminações: ${player.kills} · Dano causado: ${Math.round(player.damageDealt)} · Tempo de partida: ${Math.floor(matchTime / 60)}:${String(Math.floor(matchTime % 60)).padStart(2, '0')}`;
  document.getElementById('end-screen').classList.remove('hidden');
  hud.hide();
  if (won) sfx.win(); else sfx.lose();
}

function aliveCount() {
  return (player.alive ? 1 : 0) + bots.filter((b) => b.alive).length;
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
  if (action === 'jump') tryJump(player);
  else if (action === 'reload') startReload(player);
  else if (action === 'swap') swapWeapon(player);
  else if (action === 'weapon1') { player.current = 0; player.reloadT = 0; }
  else if (action === 'weapon2' && player.weapons[1]) { player.current = 1; player.reloadT = 0; }
  else if (action === 'barrier') placeBarrier(player, camYaw);
  else if (action === 'heal') startHeal(player);
}

function tryJump(c) {
  const g = groundHeight(c.pos, c.pos.y, allColliders);
  if (c.pos.y <= g + 0.05) c.velY = 8.4;
}

function swapWeapon(c) {
  if (c.weapons.length < 2) return;
  c.current = 1 - c.current;
  c.reloadT = 0;
  if (c.isPlayer) hud.toast(weaponDef(c).nome);
}

function startHeal(c) {
  if (c.heals <= 0 || c.healT > 0 || c.hp >= PLAYER_HP) {
    if (c.isPlayer && c.heals <= 0) hud.toast('Sem curas! Pegue caixas brancas.');
    return;
  }
  c.heals--;
  c.healT = 3;
  if (c.isPlayer) { sfx.heal(); hud.toast('Curando…'); }
}

function placeBarrier(c, yaw) {
  if (c.barrierCharges <= 0) {
    if (c.isPlayer) hud.toast('Sem placas de espuma! Pegue as laranjas.');
    return;
  }
  c.barrierCharges--;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const x = c.pos.x + fx * 1.8, z = c.pos.z + fz * 1.8;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 1.6, 0.22),
    new THREE.MeshLambertMaterial({ color: 0xff7b1c, emissive: 0xcc5500, emissiveIntensity: 0.25 }),
  );
  mesh.position.set(x, c.pos.y + 0.8, z);
  mesh.rotation.y = yaw;
  mesh.castShadow = true;
  dynamicGroup.add(mesh);
  // AABB aproximada da placa girada
  const ex = Math.abs(Math.cos(yaw)) * 1.15 + Math.abs(Math.sin(yaw)) * 0.11;
  const ez = Math.abs(Math.sin(yaw)) * 1.15 + Math.abs(Math.cos(yaw)) * 0.11;
  const barrier = {
    mesh, hp: 130, expires: matchTime + 25,
    collider: { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, top: c.pos.y + 1.6 },
  };
  barrier.collider.barrier = barrier;
  barriers.push(barrier);
  refreshColliders();
  if (c.isPlayer) sfx.barrier();
}

// ---------- Dano e morte ----------
function damage(target, amount, attacker, headshot = false) {
  if (!target.alive || gameState !== 'playing') return;
  let rest = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, rest);
    target.shield -= absorbed;
    rest -= absorbed;
  }
  target.hp -= rest;
  if (attacker) attacker.damageDealt += amount;
  if (target.isPlayer) { hud.damageFlash(); sfx.hurt(); }
  if (attacker && attacker.isPlayer && !target.isPlayer) { hud.hit(); hud.damageNumber(amount, headshot); sfx.hit(); }
  if (target.hp <= 0) kill(target, attacker, headshot);
}

function kill(target, attacker, headshot = false) {
  target.alive = false;
  target.hp = 0;
  target.parts.group.rotation.x = -Math.PI / 2; // cai no chão
  target.parts.group.position.y = target.pos.y + 0.25;
  if (target.parts.hpSprite) target.parts.hpSprite.visible = false;
  if (target.parts.nameSprite) target.parts.nameSprite.visible = false;
  if (attacker && attacker !== target) attacker.kills++;
  const who = attacker ? attacker.name : 'A zona';
  hud.feed(`${who} eliminou ${target.name}${headshot ? ' 🎯' : ''} · ${aliveCount()} vivos`);
  // Solta uma cura onde caiu
  if (!target.isPlayer && Math.random() < 0.7) {
    const mesh = new THREE.Mesh(LOOT_STYLE.cura.geo, lootMats.cura);
    mesh.position.set(target.pos.x, 0.55, target.pos.z);
    dynamicGroup.add(mesh);
    lootItems.push({ type: 'cura', mesh, taken: false, weaponId: null, pos: { x: target.pos.x, z: target.pos.z }, phase: 0 });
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
  return new THREE.Vector3(c.pos.x + fx * 0.7, c.pos.y + 1.35, c.pos.z + fz * 0.7);
}

function playerShoot() {
  const w = currentWeapon(player);
  const def = WEAPONS[w.id];
  if (player.reloadT > 0 || player.fireCd > 0) return;
  if (w.mag <= 0) { startReload(player); player.fireCd = 0.3; return; }
  w.mag--;
  player.fireCd = def.cadencia;
  player.healT = 0;
  sfx.shot();
  shotsOnMap.push({ x: player.pos.x, z: player.pos.z, t: matchTime });

  const origin = camera.position.clone();
  const pellets = def.projeteis || 1;
  for (let i = 0; i < pellets; i++) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    dir.x += rand(-def.dispersao, def.dispersao);
    dir.y += rand(-def.dispersao, def.dispersao);
    dir.z += rand(-def.dispersao, def.dispersao);
    dir.normalize();

    let bestT = def.alcance;
    let hitBot = null, hitHead = false, hitBarrier = null;
    for (const c of allColliders) {
      const t = rayVsAABB(origin, dir, c, bestT);
      if (t < bestT) { bestT = t; hitBot = null; hitBarrier = c.barrier || null; }
    }
    if (dir.y < -0.001) {
      const tGround = -origin.y / dir.y;
      if (tGround > 0 && tGround < bestT) { bestT = tGround; hitBot = null; hitBarrier = null; }
    }
    const rayEnd = origin.clone().addScaledVector(dir, def.alcance);
    for (const bot of bots) {
      if (!bot.alive) continue;
      const feet = new THREE.Vector3(bot.pos.x, bot.pos.y + 0.25, bot.pos.z);
      const head = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.78, bot.pos.z);
      const { dist, t } = distPointSegment(feet, origin, rayEnd);
      const distHead = distPointSegment(head, origin, rayEnd).dist;
      const tDist = t * def.alcance;
      if ((dist < 0.5 || distHead < 0.34) && tDist < bestT && tDist > 0.5) {
        bestT = tDist;
        hitBot = bot;
        hitBarrier = null;
        hitHead = distHead < 0.34 && origin.y + dir.y * tDist > bot.pos.y + 1.42;
      }
    }
    const hitPoint = origin.clone().addScaledVector(dir, bestT);
    spawnTracer(gunTip(player), hitPoint);
    if (hitBot) {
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
  barriers = barriers.filter((b) => b !== barrier);
  refreshColliders();
}

function botShoot(bot, enemy) {
  const w = currentWeapon(bot);
  const def = WEAPONS[w.id];
  if (w.mag <= 0) { startReload(bot); return; }
  w.mag--;
  bot.fireCd = def.cadencia * rand(1.15, 1.7);
  if (Math.random() < 0.22) bot.burstPause = rand(0.35, 0.9);
  const d = distXZ(bot.pos, enemy.pos);
  if (d < 85) sfx.shotFar();
  shotsOnMap.push({ x: bot.pos.x, z: bot.pos.z, t: matchTime });

  const chest = new THREE.Vector3(enemy.pos.x, enemy.pos.y + 1.15, enemy.pos.z);
  let hitChance = 0.52 - d / 150;
  if (enemy.isPlayer && input.moveVector().magnitude > 0.4) hitChance -= 0.13;
  if (enemy.isPlayer && input.running) hitChance -= 0.08;
  hitChance = clamp(hitChance, 0.10, 0.5);

  if (Math.random() < hitChance) {
    spawnTracer(gunTip(bot), chest, 0xffb37a);
    const dmg = def.dano * (enemy.isPlayer ? 0.62 : 0.9) * rand(0.85, 1.15);
    damage(enemy, dmg, bot);
  } else {
    const miss = chest.clone();
    miss.x += rand(-1.6, 1.6); miss.y += rand(-0.5, 1.1); miss.z += rand(-1.6, 1.6);
    spawnTracer(gunTip(bot), miss, 0xffb37a);
  }
  if (w.mag === 0) startReload(bot);
}

// ---------- Loot ----------
function tryPickup(c, item) {
  if (item.type === 'arma') {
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
    if (c.isPlayer) hud.toast(`Pegou: ${WEAPONS[id].nome}`);
  } else if (item.type === 'municao') {
    c.reserve[currentWeapon(c).id] += 30;
    if (c.isPlayer) hud.toast('+30 de munição');
  } else if (item.type === 'cura') {
    c.heals++;
    if (c.isPlayer) hud.toast('+1 cura (H para usar)');
  } else if (item.type === 'placa') {
    c.barrierCharges += 2;
    if (c.isPlayer) hud.toast('+2 placas de espuma (F)');
  } else if (item.type === 'colete') {
    if (c.shield >= 50) return false;
    c.shield = 50;
    if (c.isPlayer) hud.toast('Colete equipado (+50 de escudo)');
  }
  if (c.isPlayer) sfx.pickup();
  return true;
}

function updateLoot(dt) {
  const everyone = [player, ...bots].filter((c) => c.alive);
  for (const item of lootItems) {
    if (item.taken) continue;
    item.phase += dt * 2.4;
    item.mesh.position.y = 0.55 + Math.sin(item.phase) * 0.12;
    item.mesh.rotation.y += dt * 1.6;
    for (const c of everyone) {
      if (Math.hypot(c.pos.x - item.pos.x, c.pos.z - item.pos.z) < 1.7) {
        if (tryPickup(c, item)) {
          item.taken = true;
          item.mesh.visible = false;
        }
        break;
      }
    }
  }
}

// ---------- Airdrop (caixa de suprimentos) ----------
function spawnAirdrop() {
  const a = rand(0, Math.PI * 2);
  const rr = rand(0, Math.max(10, zone.r * 0.7));
  const x = zone.x + Math.cos(a) * rr;
  const z = zone.z + Math.sin(a) * rr;
  const group = new THREE.Group();
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 1.4, 1.7),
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
      if (!c.alive) continue;
      if (Math.hypot(c.pos.x - drop.x, c.pos.z - drop.z) < 2.4) {
        drop.taken = true;
        drop.group.visible = false;
        const id = Math.random() < 0.5 ? 'sniper' : 'rifle';
        if (!c.weapons.some((w) => w.id === id)) {
          if (c.weapons.length < 2) c.weapons.push({ id, mag: WEAPONS[id].pente });
          else c.weapons[c.current] = { id, mag: WEAPONS[id].pente };
          c.current = c.weapons.findIndex((w) => w.id === id);
        }
        c.reserve[id] += WEAPONS[id].pente * 2;
        c.heals += 2;
        c.barrierCharges += 3;
        c.shield = 50;
        if (c.isPlayer) {
          hud.toast(`📦 Airdrop: ${WEAPONS[id].nome} + curas + placas + colete!`);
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
    if (!c.alive) continue;
    if (Math.hypot(c.pos.x - zone.x, c.pos.z - zone.z) > zone.r) {
      damage(c, zone.dano * dt, null);
    }
  }
}

function zoneHudText() {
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
  resolveCollisions(c.pos, 0.42, c.pos.y, allColliders);
  // Gravidade / chão
  const g = groundHeight(c.pos, c.pos.y, allColliders);
  c.velY -= 23 * dt;
  c.pos.y += c.velY * dt;
  if (c.pos.y <= g) { c.pos.y = g; c.velY = 0; }
  // Visual
  c.walkPhase += dt * (moving > 0 ? moving * 1.7 : 0);
  const bob = moving > 0 ? Math.abs(Math.sin(c.walkPhase)) * 0.07 : 0;
  c.parts.group.position.set(c.pos.x, c.pos.y + bob, c.pos.z);
  c.parts.group.rotation.y = c.yaw;
  c.parts.armL.rotation.x = moving > 0 ? Math.sin(c.walkPhase) * 0.7 : 0;
  c.parts.legs.rotation.x = moving > 0 ? Math.sin(c.walkPhase) * 0.22 : 0;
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
    if (c.healT <= 0) c.hp = Math.min(PLAYER_HP, c.hp + 45);
  }
}

// ---------- Bots ----------
function botThink(bot) {
  const everyone = [player, ...bots].filter((c) => c.alive && c !== bot);
  let nearest = null, nearestD = Infinity;
  for (const c of everyone) {
    const d = distXZ(bot.pos, c.pos);
    if (d < nearestD) { nearestD = d; nearest = c; }
  }
  bot.enemy = null;
  if (nearest && nearestD < 62) {
    const a = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.5, bot.pos.z);
    const b = new THREE.Vector3(nearest.pos.x, nearest.pos.y + 1.2, nearest.pos.z);
    if (hasLineOfSight(a, b, allColliders)) bot.enemy = nearest;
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
    const lootNear = lootItems.filter((i) => !i.taken && Math.hypot(i.pos.x - bot.pos.x, i.pos.z - bot.pos.z) < 70);
    if (lootNear.length && Math.random() < 0.75) {
      const item = choice(lootNear);
      bot.target = { x: item.pos.x, z: item.pos.z };
    } else {
      const a = rand(0, Math.PI * 2), rr = rand(0, zone.r * 0.8);
      bot.target = { x: zone.x + Math.cos(a) * rr, z: zone.z + Math.sin(a) * rr };
    }
  }
}

function updateBot(bot, dt) {
  if (!bot.alive) return;
  tickTimers(bot, dt);
  bot.thinkT -= dt;
  if (bot.thinkT <= 0) {
    bot.thinkT = rand(0.18, 0.34);
    botThink(bot);
  }

  let dirX = 0, dirZ = 0, speed = 4.6;
  const enemy = bot.enemy && bot.enemy.alive ? bot.enemy : null;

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
      const b = new THREE.Vector3(enemy.pos.x, enemy.pos.y + 1.2, enemy.pos.z);
      if (hasLineOfSight(a, b, allColliders)) botShoot(bot, enemy);
    }
  } else if (bot.target) {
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
  for (const bot of bots) {
    if (!bot.alive) continue;
    const chest = { x: bot.pos.x, y: bot.pos.y + 1.15, z: bot.pos.z };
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
    if (!hasLineOfSight(head, chest, allColliders)) continue;
    if (!best || angle < best.angle) best = { angle, yawDiff, pitchDiff };
  }
  if (!best) return;
  const step = Math.min(best.angle, best.angle * 5 * dt, 1.0 * dt);
  const k = step / best.angle;
  camYaw += best.yawDiff * k;
  camPitch = clamp(camPitch + best.pitchDiff * k, -0.85, 1.05);
}

// ---------- Jogador e câmera ----------
function updatePlayer(dt) {
  tickTimers(player, dt);
  const look = input.consumeLook();
  const sens = input.isTouch ? 0.0039 : 0.0023;
  camYaw -= look.dx * sens;
  camPitch = clamp(camPitch + look.dy * sens, -0.85, 1.05);
  if (input.isTouch && input.firing && player.alive) applyAimAssist(dt);

  const mv = input.moveVector();
  const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
  // Frente da câmera no plano: (-sin, -cos); direita: (cos, -sin)
  const dirX = -sin * mv.y + cos * mv.x;
  const dirZ = -cos * mv.y - sin * mv.x;
  let speed = input.running && mv.y > 0.3 ? 7.0 : 4.9;
  if (player.healT > 0) speed *= 0.4;
  speed *= Math.max(mv.magnitude, mv.magnitude > 0 ? 0.45 : 0);

  const firingNow = input.firing && player.alive;
  if (firingNow || mv.magnitude > 0.1) player.yaw = camYaw;
  moveCombatant(player, dirX, dirZ, speed, dt);

  const def = weaponDef(player);
  const wantsFire = firingNow && (def.automatica || !prevFiring);
  if (wantsFire) playerShoot();
  prevFiring = firingNow;

  // Câmera atrás do ombro, com colisão simples
  const head = new THREE.Vector3(player.pos.x, player.pos.y + 1.72, player.pos.z);
  const back = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch),
  );
  const right = new THREE.Vector3(cos, 0, -sin);
  const desired = head.clone()
    .addScaledVector(back, 5.4)
    .addScaledVector(right, 0.95)
    .add(new THREE.Vector3(0, 0.55, 0));
  const toCam = desired.clone().sub(head);
  const camDist = toCam.length();
  const camDir = toCam.clone().normalize();
  let allowed = camDist;
  for (const c of allColliders) {
    const t = rayVsAABB(head, camDir, c, camDist);
    if (t < allowed) allowed = Math.max(0.7, t - 0.25);
  }
  camera.position.copy(head).addScaledVector(camDir, allowed);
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

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Qualidade adaptativa simples
  fpsTime += dt; fpsFrames++;
  if (fpsTime > 2.5) {
    const fps = fpsFrames / fpsTime;
    if (fps < 28 && pixelRatioCap > 1) {
      pixelRatioCap = Math.max(1, pixelRatioCap - 0.3);
      renderer.setPixelRatio(pixelRatioCap);
    }
    fpsTime = 0; fpsFrames = 0;
  }

  for (const t of tracers) {
    if (t.life > 0) {
      t.life -= dt;
      if (t.life <= 0) t.line.material.opacity = 0;
    }
  }

  if (gameState === 'menu') {
    menuAngle += dt * 0.05;
    camera.position.set(Math.cos(menuAngle) * 165, 72, Math.sin(menuAngle) * 165);
    camera.lookAt(0, 4, 0);
  } else if (gameState === 'playing' || gameState === 'ended') {
    if (gameState === 'playing') {
      matchTime += dt;
      updateZone(dt);
      updateLoot(dt);
      updateAirdrops(dt);
      for (const bot of bots) {
        // Performance com 49 bots: quem está longe e fora de combate
        // atualiza a cada 2 frames com o dobro do dt.
        const far = player && bot.alive && !bot.enemy && distXZ(bot.pos, player.pos) > 150;
        if (far) {
          bot.updateAcc += dt;
          if (bot.updateAcc < 1 / 30) continue;
          updateBot(bot, Math.min(bot.updateAcc, 0.08));
          bot.updateAcc = 0;
        } else {
          bot.updateAcc = 0;
          updateBot(bot, dt);
        }
      }
      // Placas expiram
      for (const b of barriers.slice()) {
        if (matchTime > b.expires) removeBarrier(b);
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
      if (gameState === 'playing' && player.alive) updatePlayer(dt);
      else if (gameState === 'playing') {
        // Morto aguardando a tela final: câmera sobe
        camera.position.y += dt * 3;
        camera.lookAt(player.pos.x, player.pos.y + 1, player.pos.z);
      }
      const zt = zoneHudText();
      const w = currentWeapon(player);
      hud.update({
        alive: aliveCount(), kills: player.kills,
        hp: player.hp, shield: player.shield,
        heals: player.heals, barriers: player.barrierCharges,
        weaponName: WEAPONS[w.id].nome + (player.weapons.length > 1 ? ' ⇄' : ''),
        mag: w.mag, reserve: player.reserve[w.id],
        reloading: player.reloadT > 0,
        zoneText: zt.text, zoneWarn: zt.warn,
        firing: input.firing && player.alive,
      }, dt);
      hud.drawMinimap(player.pos, camYaw, {
        x: zone.x, z: zone.z, r: zone.r,
        nextX: zone.mode === 'encolhendo' ? zone.toX : null,
        nextZ: zone.toZ, nextR: zone.mode === 'encolhendo' ? zone.toR : null,
      }, shotsOnMap.filter((s) => Math.hypot(s.x - player.pos.x, s.z - player.pos.z) < 90),
      airdrops.find((d) => !d.taken) || null);
    }
  }

  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = camera.aspect < 0.8 ? 84 : 72;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);
onResize();

document.getElementById('btn-play').addEventListener('click', startMatch);
document.getElementById('btn-again').addEventListener('click', startMatch);

// Gancho de teste (não afeta a jogabilidade)
window.ILHA = {
  start: startMatch,
  get state() { return gameState; },
  get alive() { return player ? aliveCount() : 0; },
  get playerHp() { return player ? player.hp : 0; },
  get player() { return player; },
  get bots() { return bots; },
  get camYaw() { return camYaw; },
  get camPitch() { return camPitch; },
  get firing() { return input.firing; },
  get airdrops() { return airdrops; },
  input,
};

animate();
