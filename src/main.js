// Ilha Laranja — battle royale de navegador (protótipo contra bots).
import * as THREE from 'three';
import { MAP_RADIUS, BOT_COUNT, PLAYER_HP, HEADSHOT_MULT, VEST_SHIELD, WEAPONS, ZONE_PHASES, BOT_NAMES, BOT_COLORS, CROUCH_HEIGHT, STAND_HEIGHT, CROUCH_SPEED_MULT, CROUCH_SPREAD_MULT, BOSS_COUNT, BOSS_HP, BOSS_HEIGHT, CITY, inCity } from './config.js?v=7.0.1';
import { clamp, lerp, rand, choice, distXZ, resolveCollisions, groundHeight, rayVsAABB, distPointSegment, hasLineOfSight, segmentSegmentClosest, seededRng } from './utils.js?v=7.0.1';
import { botVsBot, skillFromRoll, shouldEngage, firePlan, botFightCooldown, separationVector, detourPoint, isStuckProgress } from './pacing.js?v=7.0.1';
import { OnlineClient } from './online.js?v=7.0.1';
import { AdminPanel } from './admin.js?v=7.0.1';
import { WaitIsland } from './waitisland.js?v=7.0.1';
import { getTexture } from './textures.js?v=7.0.1';
import { buildWorld } from './world.js?v=7.0.1';
import { makeCharacter , setCharacterAdsFade, setWeaponModel, preloadDetailedCharacter, enableDetailed, disableDetailed, updateDetailed, detailedReady } from './character.js?v=7.0.1';
import { createVehicles, syncVehicle, makeVehicleMesh, VEHICLE_TYPES } from './vehicles.js?v=7.0.1';
import { buildLobby, LOBBY_POS } from './lobby.js?v=7.0.1';
import { Input } from './input.js?v=7.0.1';
import { Hud } from './hud.js?v=7.0.1';
import { unlockAudio, sfx } from './audio.js?v=7.0.1';
import { SKINS, getSkin, loadShop, saveShop, buyOrEquip, awardMatch } from './shop.js?v=7.0.1';
import { PASS_PRICE, PASS_LEVELS, passReward, loadPass, savePass, passLevel, passProgress, buyPass, claimReward, recordMatch, addPassXp } from './pass.js?v=7.0.1';
import { loadProgress, saveProgress, rollPeriods, missionsOf, recordMatchProgress, claimMission, kdOf, accuracyOf } from './progress.js?v=7.0.1';
import { GRENADES, GRENADE_ORDER, grenadeDamage, flashStrength, flashDuration, barrierHit, barrierTint, BARRIER_HP, SLIDE, slideSpeed, canSlide, vaultable, soundIndicator, hitmarkerKind } from './combat.js?v=7.0.1';
import { loadNatal, saveNatal, addPresents, claimEventSkin, canClaimEventSkin, rollSanta, santaGift, evilDrop, natalForced, isSantaDay, PRESENT_GOAL, PRESENTS_PER_MATCH, EVIL_HP, EVIL_DMG_PLAYER, EVIL_MELEE_PLAYER, SANTA_POS } from './natal.js?v=7.0.1';
import { RARITIES, rollRarity, rarityOf, rarityScore, ATTACHMENTS, ATTACHMENT_IDS, attachmentFits, attachmentBetter, effWeapon, attachmentIcons, BACKPACKS, backpackCaps, roomFor, autoLootAccept, PING_KINDS, QUICK_CHAT, pingKindFor, PING_TTL } from './loot.js?v=7.0.1';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
// Celular começa com pixel ratio menor (a qualidade adaptativa ajusta depois).
const maxPixelRatio = Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.25 : 1.6);
let pixelRatioCap = maxPixelRatio;
renderer.setPixelRatio(pixelRatioCap);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; // 4.0 sombra suave
// 4.0 reformulação visual: ACES + sRGB = cor de jogo mobile (quente/viva)
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1500);
// 5.9: dois mapas em grupos — só o escolhido renderiza; layout/colisores
// idênticos (mesma seed), então online sincroniza sem tocar no servidor.
let selectedMap = 'ilha';
try { const m = localStorage.getItem('ilha-mapa'); if (['deserto', 'neon'].includes(m)) selectedMap = m; } catch { /* padrão ilha */ }
let currentMap = selectedMap;
const worlds = {};
// 7.0 otimização: só o mapa escolhido monta no boot; os outros montam
// sob demanda ao trocar (antes os 2 mundos inteiros iam pra memória).
function ensureWorld(id) {
  if (worlds[id]) return worlds[id];
  const group = new THREE.Group();
  group.visible = id === currentMap;
  scene.add(group);
  worlds[id] = buildWorld(group, undefined, id);
  worlds[id].group = group;
  if (id === 'deserto') applyDesertPlacements(worlds[id]);
  if (id === 'neon') applyNeonPlacements(worlds[id]);
  return worlds[id];
}
let world = null; // montado abaixo, depois das tabelas de peças dos kits
const MAP_SKY = { ilha: 0xcfe9f4, deserto: 0xf2cf9e, neon: 0x332a6e }; // 7.0.1: céu neon mais claro
function applyMapSky() {
  scene.background = new THREE.Color(MAP_SKY[currentMap]);
  scene.fog = new THREE.Fog(MAP_SKY[currentMap], currentMap === 'neon' ? 380 : currentMap === 'deserto' ? 420 : 460, 1650);
}
applyMapSky();
renderer.toneMappingExposure = currentMap === 'neon' ? 1.38 : 1.12; // 7.0.1: boot direto na Cidade Neon também clareia
// 5.9 peças baixadas (CC0): KayKit City Builder Bits (Kay Lousberg) +
// Low Poly City Kit (kayquer/kit-cidade-lowpoly), mescladas num GLB leve
// (assets/deserto-kits.glb.b64, ~1,4 MB). 5.9.1: Shuriken World Kits
// (Wild West + Desert Ruins, licença própria: uso em jogo ok, sem
// redistribuir os arquivos soltos) mesclado/decimado em
// assets/deserto-shuriken.glb.b64 (~1,2 MB). Visual carrega sob demanda
// ao escolher o deserto; colisores/loot entram já (online igual p/ todos).
const KIT_PLACEMENTS = [
  // Vila Adobe (-140,140): prédios KayKit em volta da praça seca
  ['kaykit_building_A_withoutBase', -162, 122, 0.4, 6], ['kaykit_building_B_withoutBase', -140, 116, 0, 6],
  ['kaykit_building_C_withoutBase', -118, 122, -0.4, 6], ['kaykit_building_D_withoutBase', -164, 148, 1.2, 6],
  ['kaykit_building_E_withoutBase', -116, 148, -1.2, 6], ['kaykit_building_F_withoutBase', -152, 166, 2.6, 6],
  ['kaykit_building_G_withoutBase', -128, 166, -2.6, 6], ['kaykit_building_H_withoutBase', -140, 140, 0.8, 5],
  ['kaykit_watertower', -104, 132, 0, 14], ['kaykit_streetlight', -150, 132, 0, 6],
  ['kaykit_streetlight', -130, 132, 0, 6], ['kaykit_dumpster', -124, 156, 0.5, 5],
  ['kaykit_bench', -146, 152, 0, 6], ['kaykit_box_A', -134, 150, 0.3, 6], ['kaykit_box_B', -132, 152, 1, 6],
  // Refinaria anexa (520,-300) + posto na estrada (300,60)
  ['cidade_silos_graos', 500, -316, 0.3, 6], ['cidade_estacao_gas', 532, -292, -0.5, 6],
  ['cidade_galpao', 512, -272, 0, 7], ['cidade_oficina', 544, -318, 0.9, 6],
  ['cidade_caixa_dagua', 486, -288, 0, 7], ['cidade_posto_combustivel', 300, 84, 0, 8],
  ['cidade_loja_simples', 322, 62, -1.57, 8], ['cidade_mercado', 282, 58, 1.57, 8],
  // Fazenda (-520,-140), pedreira + solar (140,-520), igreja (-300,-60)
  ['cidade_sede_sitio', -532, -152, 0.4, 6], ['cidade_curral_leiteria', -500, -124, -0.3, 6],
  ['cidade_telheiro_madeira', -548, -120, 1.1, 7], ['cidade_poco_artesiano', -514, -162, 0, 6],
  ['cidade_pedreira', 124, -532, 0.2, 6], ['cidade_usina_solar', 162, -502, -0.4, 6],
  ['cidade_igreja_matriz', -312, -72, 0.5, 6], ['cidade_cemiterio', -282, -44, -0.2, 6],
  ['cidade_olaria', -470, 470, 0.7, 6], ['cidade_hotel', 140, 140, -0.6, 7],
  ['kaykit_watertower', 60, -140, 0, 14], ['cidade_caixa_dagua', -60, 300, 0, 7],
];
const KIT_SIZE = { // footprint x altura aprox. na escala 1 (medido nos kits)
  kaykit_building_A_withoutBase: [1.5, 1.55], kaykit_building_B_withoutBase: [1.6, 1.55],
  kaykit_building_C_withoutBase: [1.3, 2.25], kaykit_building_D_withoutBase: [1.6, 2.25],
  kaykit_building_E_withoutBase: [2, 2.25], kaykit_building_F_withoutBase: [2, 2.25],
  kaykit_building_G_withoutBase: [2, 2.25], kaykit_building_H_withoutBase: [2, 2.95],
  kaykit_watertower: [0.5, 0.67], kaykit_streetlight: [0.3, 0.96], kaykit_dumpster: [0.6, 0.32],
  kaykit_bench: [0.4, 0.1], kaykit_box_A: [0.2, 0.18], kaykit_box_B: [0.15, 0.17],
  cidade_silos_graos: [4, 2.97], cidade_estacao_gas: [4, 1.83], cidade_galpao: [2, 1.11],
  cidade_oficina: [2, 1.13], cidade_caixa_dagua: [2, 2.8], cidade_posto_combustivel: [1.9, 1.14],
  cidade_loja_simples: [1.9, 1], cidade_mercado: [1.9, 0.93], cidade_sede_sitio: [4, 1.12],
  cidade_curral_leiteria: [4, 0.89], cidade_telheiro_madeira: [1.45, 0.81], cidade_poco_artesiano: [2, 1.76],
  cidade_pedreira: [6, 2], cidade_usina_solar: [6, 1.5], cidade_igreja_matriz: [4, 2.64],
  cidade_cemiterio: [4, 1.37], cidade_olaria: [4, 2.17], cidade_hotel: [1.9, 3.48],
};
// 5.9.1 Shuriken: Vila Western (-170,440) + Ruínas (-80,-300).
// [id, x, z, ry, lootRaro] — escala já em metros no asset (personagem 1,94 m).
const SHURIKEN_PLACEMENTS = [
  ['shuriken_saloon', -196, 424, 0, true], ['shuriken_sheriff', -178, 424, 0, false],
  ['shuriken_store', -158, 424, 0, true], ['shuriken_blacksmith', -196, 456, Math.PI, false],
  ['shuriken_station', -172, 458, Math.PI, false], ['shuriken_watertower', -150, 456, 0, false],
  ['shuriken_wagon', -178, 442, 0.4, false], ['shuriken_mine', -222, 452, 0.6, true],
  ['shuriken_pyramid', -112, -318, 0, true], ['shuriken_sphinx', -38, -292, 0, true],
  ['shuriken_colossi', -82, -262, 0, true], ['shuriken_mudhouse', -142, -272, 0.3, false],
  ['shuriken_bazaar', -28, -332, -0.4, false], ['shuriken_well', -72, -288, 0, false],
];
const SHURIKEN_SIZE = { // [largura, profundidade, altura] em metros (medido)
  shuriken_saloon: [10, 19, 8.5], shuriken_sheriff: [8.3, 8.2, 5.6],
  shuriken_store: [12, 11.8, 6.3], shuriken_blacksmith: [9.3, 3.8, 4.3],
  shuriken_station: [11.9, 8.7, 4.9], shuriken_watertower: [5.6, 8.4, 9.1],
  shuriken_wagon: [2.4, 5.4, 2.7], shuriken_mine: [11.2, 12.3, 4.8],
  shuriken_pyramid: [41.3, 44.7, 16.9], shuriken_sphinx: [19.2, 35.5, 11.6],
  shuriken_colossi: [27.6, 18.8, 11.3], shuriken_mudhouse: [13.8, 10.1, 7],
  shuriken_bazaar: [8.4, 6.7, 3.7], shuriken_well: [7.6, 7.2, 3.7],
};
function applyDesertPlacements(w) {
for (const [id, x, z, , sc] of KIT_PLACEMENTS) {
  const [fw, fh] = KIT_SIZE[id] || [2, 2];
  const half = fw * sc * 0.42;
  if (fh * sc > 1.2) w.colliders.push({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, top: fh * sc });
  w.lootPoints.push({ x: x + half + 2.2, z, cidade: id.startsWith('kaykit_building') });
}
for (const [id, x, z, , raro] of SHURIKEN_PLACEMENTS) {
  const [sw, sd, sh] = SHURIKEN_SIZE[id];
  w.colliders.push({ minX: x - sw * 0.42, maxX: x + sw * 0.42, minZ: z - sd * 0.42, maxZ: z + sd * 0.42, top: sh });
  w.lootPoints.push({ x: x + sw * 0.42 + 2.4, z, cidade: raro });
  if (raro) w.lootPoints.push({ x: x - sw * 0.42 - 2.4, z: z + 3, cidade: true });
}
}
// 7.0 Cidade Neon: peças dos kits baixados (ver README/créditos).
// [id, x, z, ry, escala, raro] — colisores/loot entram no boot do mapa.
// 7.0 kits Cidade Neon: GameShipKit Neon City (sample grátis) + Kenney
// City Industrial/Roads/Train/Modular Space (CC0), mesclados em
// assets/cidade-neon-kits.glb.b64 (~1,4 MB, 55 peças). Créditos no README.
const NEON_PLACEMENTS = [
  ['gameship__Skyscraper_A', 405, -170, 0.3, 0.55, 1],
  ['gameship__Apartment_A', 55, -330, 0.2, 0.7, 1],
  ['gameship__ShopRow_A', 215, -345, 0, 0.8, 1],
  ['gameship__Skyscraper_A', -285, 505, 0.5, 0.4, 0],
  ['gameship__Apartment_A', -55, 520, -0.3, 0.55, 0],
  ['gameship__ShopRow_A', -120, -375, 0.1, 0.7, 1],
  ['kenney-lab__room-small', 150, -318, 0, 1, 1],
  ['kenney-lab__gate-lasers', 168, -318, 1.57, 1, 1],
  ['kenney-lab__corridor', 132, -318, 1.57, 1, 0],
  ['kenney-lab__corridor-corner', 132, -306, 0, 1, 0],
  ['kenney-lab__gate-door', 186, -318, 1.57, 1, 0],
  ['kenney-lab__room-small', 255, -322, 0.4, 0.8, 1],
  ['gameship__HoloPillar', -150, 425, 0, 1, 0],
  ['gameship__HoloPillar', -190, 425, 0, 1, 0],
  ['gameship__VendingMachine', -155, 455, 0.6, 1, 0],
  ['gameship__VendingMachine', -185, 455, -0.6, 1, 0],
  ['gameship__Barrier', -160, 432, 0.3, 1, 0],
  ['gameship__Barrier', -180, 432, -0.3, 1, 0],
  ['gameship__Taxi', -140, 465, 0.8, 1, 0],
  ['gameship__SportsCar_Black', -202, 462, -0.5, 1, 0],
  ['kenney-industrial__windmill', -215, 420, 0.4, 7, 0],
  ['kenney-industrial__water-tower', -125, 420, 0, 6, 0],
  ['kenney-train__train-tram-modern', -80, -282, 1.57, 3, 1],
  ['kenney-train__train-electric-subway-a', -105, -318, 1.57, 3, 0],
  ['kenney-train__train-carriage-container-blue', -52, -318, 1.57, 3, 0],
  ['kenney-train__railroad-straight', -80, -292, 1.57, 6, 0],
  ['kenney-train__railroad-straight', -56, -292, 1.57, 6, 0],
  ['kenney-train__railroad-straight', -104, -292, 1.57, 6, 0],
  ['kenney-industrial__building-a', 30, -140, 0.3, 11, 1],
  ['kenney-industrial__building-c', 28, -190, -0.2, 11, 0],
  ['kenney-industrial__building-e', 32, -240, 0.5, 11, 0],
  ['kenney-industrial__chimney-large', 8, -165, 0, 10, 0],
  ['kenney-industrial__detail-tank-large', 12, -215, 0.4, 8, 0],
  ['kenney-industrial__shipping-container-a', 45, -120, 0.2, 6, 0],
  ['kenney-industrial__shipping-container-b', 45, -132, -0.1, 6, 0],
  ['kenney-industrial__shipping-container-a', 45, -144, 0.5, 6, 0],
  ['gameship__StreetLight', 100, -40, 0, 0.8, 0],
  ['gameship__StreetLight', 330, -40, 0, 0.8, 0],
  ['gameship__HoloPillar', 215, -35, 0, 1.2, 0],
  ['gameship__Taxi', 120, -28, 1.2, 1, 0],
  ['gameship__SportsCar_Black', 310, -30, -1.1, 1, 0],
  ['gameship__VendingMachine', 240, -38, 0, 1, 0],
];
const NEON_SIZE = {"gameship__Apartment_A": [35.031, 40.822, 33.909], "gameship__Barrier": [2.4, 0.85, 0.52], "gameship__HoloPillar": [1.4, 3.775, 1.4], "gameship__ShopRow_A": [26.2, 17.762, 22.648], "gameship__Skyscraper_A": [29.102, 114.736, 29.102], "gameship__SportsCar_Black": [2.48, 1.23, 4.707], "gameship__StreetLight": [8.0, 8.1, 8.0], "gameship__Taxi": [2.34, 1.8, 4.809], "gameship__VendingMachine": [1.1, 2.0, 0.87], "kenney-industrial__building-a": [2.084, 1.47, 1.242], "kenney-industrial__building-c": [1.876, 1.25, 2.108], "kenney-industrial__building-e": [1.684, 1.65, 1.29], "kenney-industrial__chimney-large": [1.08, 1.7, 1.08], "kenney-industrial__detail-tank-large": [1.508, 0.962, 1.648], "kenney-industrial__shipping-container-a": [0.373, 0.348, 0.823], "kenney-industrial__shipping-container-b": [0.373, 0.348, 0.823], "kenney-industrial__water-tower": [0.852, 2.142, 0.832], "kenney-industrial__windmill": [0.605, 2.314, 1.127], "kenney-lab__corridor": [4.0, 4.25, 4.0], "kenney-lab__corridor-corner": [4.0, 4.25, 4.0], "kenney-lab__gate-door": [4.2, 4.621, 1.4], "kenney-lab__gate-lasers": [4.2, 4.621, 1.4], "kenney-lab__room-small": [12.0, 4.25, 12.0], "kenney-train__railroad-straight": [1.0, 0.1, 4.0], "kenney-train__train-carriage-container-blue": [1.0, 1.359, 2.7], "kenney-train__train-electric-subway-a": [1.35, 1.571, 2.6], "kenney-train__train-tram-modern": [1.128, 2.301, 2.687]}; // id -> [largura, altura, profundidade] (manifesto dos kits)
function applyNeonPlacements(w) {
  for (const [id, x, z, , sc, raro] of NEON_PLACEMENTS) {
    const [fw, fh, fd] = NEON_SIZE[id] || [4, 6, 4];
    const hw = fw * sc * 0.42, hd = fd * sc * 0.42;
    if (fh * sc > 1.2) w.colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, top: fh * sc });
    w.lootPoints.push({ x: x + hw + 2.4, z, cidade: !!raro });
    if (raro) w.lootPoints.push({ x: x - hw - 2.4, z: z + 3, cidade: true });
  }
}
world = ensureWorld(currentMap);
const kitsState = { deserto: 'idle', neon: 'idle' };
function loadMapKits(mapId) {
  if (kitsState[mapId] !== 'idle') return;
  kitsState[mapId] = 'loading';
  (async () => {
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const loader = new GLTFLoader();
      const templates = {};
      // 5.9.1: dois assets (kits CC0 + Shuriken), carregados em paralelo.
      await Promise.all((mapId === 'neon' ? ['cidade-neon-kits'] : ['deserto-kits', 'deserto-shuriken']).map(async (asset) => {
        const res = await fetch(new URL(`../assets/${asset}.glb.b64?v=7.0.1`, import.meta.url));
        if (!res.ok) throw new Error('asset ' + res.status);
        const bin = atob((await res.text()).replace(/\s+/g, ''));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const gltf = await new Promise((resolve, reject) => loader.parse(bytes.buffer, '', resolve, reject));
        gltf.scene.traverse((o) => { if (o.isMesh) templates[o.name] = o; });
      }));
      const place = (id, x, z, ry, sc) => {
        const t = templates[id];
        if (!t) return;
        const mesh = new THREE.Mesh(t.geometry, t.material);
        mesh.position.set(x, id.startsWith('kaykit_building') ? -0.55 : 0, z);
        mesh.rotation.y = ry;
        mesh.scale.setScalar(sc);
        mesh.castShadow = true; mesh.receiveShadow = true;
        worlds[mapId].group.add(mesh);
      };
      if (mapId === 'neon') {
        for (const [id, x, z, ry, sc] of NEON_PLACEMENTS) place(id, x, z, ry, sc);
      } else {
        for (const [id, x, z, ry, sc] of KIT_PLACEMENTS) place(id, x, z, ry, sc);
        for (const [id, x, z, ry] of SHURIKEN_PLACEMENTS) place(id, x, z, ry, 1);
      }
      kitsState[mapId] = 'ready';
    } catch (e) { kitsState[mapId] = 'failed'; console.warn('kits do mapa não carregaram', e); }
  })();
}
if (currentMap !== 'ilha') loadMapKits(currentMap);
function setMap(id, save = true) {
  if (!['ilha', 'deserto', 'neon'].includes(id)) return;
  ensureWorld(id);
  currentMap = id;
  if (save) {
    selectedMap = id;
    try { localStorage.setItem('ilha-mapa', id); } catch { /* sem salvar */ }
  }
  for (const k of Object.keys(worlds)) worlds[k].group.visible = k === id;
  try { lobby.setMapTheme(id); } catch { /* boot: lobby ainda montando */ } // 6.0
  world = worlds[id];
  applyMapSky();
  renderer.toneMappingExposure = id === 'neon' ? 1.38 : 1.12; // 7.0.1: Cidade Neon mais clara sem estourar os outros mapas
  if (id !== 'ilha') loadMapKits(id);
  if (typeof hud !== 'undefined') hud.mapId = id;
  document.querySelectorAll('.map-btn').forEach((b) => b.classList.toggle('active', b.dataset.map === id));
  const detail = document.getElementById('mode-detail');
  if (detail) detail.textContent = id === 'neon'
    ? 'Cidade Neon 1700×1700 · laboratório, parque e estação · 100 jogadores 🤖'
    : id === 'deserto'
      ? 'Deserto 1700×1700 · refinaria, vila western e ruínas · 100 jogadores 🤖'
      : 'Ilha 1700×1700 · 100 jogadores · bots pros 🤖';
  const title = document.getElementById('big-map-head')?.querySelector('b');
  if (title) title.textContent = id === 'neon' ? '🗺️ Mapa da Cidade Neon' : id === 'deserto' ? '🗺️ Mapa do Deserto Laranja' : '🗺️ Mapa da Ilha Laranja';
  const legend = document.getElementById('big-map-legend');
  if (legend) legend.textContent = id === 'neon'
    ? '🟧 você · ⚪ zona · 🟡 próxima zona · 🧪 Laboratório · 🎡 Parque Neon · 🚈 Estação · 👑 boss'
    : id === 'deserto'
      ? '🟧 você · ⚪ zona · 🟡 próxima zona · 🏭 Refinaria · 🤠 Vila Western · 🔺 Ruínas · 👑 boss'
      : '🟧 você · ⚪ zona · 🟡 próxima zona · 🏙️ Nova Laranja · 📍 marcadores · 👑 boss';
  try { refreshColliders(); } catch { /* boot: colisores ainda montando */ }
}
const shopState = loadShop(); // loja de skins (moedas salvas no aparelho)
saveShop(shopState); // trava a migração 1.4->2.0 (bônus de 60.000 uma vez só)
const passState = loadPass(); // passe de batalha + estatísticas
savePass(passState); // 3.5: trava a migração de XP (nível preservado) de uma vez
// 3.5 evento de Natal: presentes salvos no aparelho; ?natal=1 força 20/12+.
const natalState = loadNatal();
const natalForce = natalForced(window.location.search);
// 3.4: missões + estatísticas (migra as estatísticas antigas do passe
// sem apagar nada; saldo/skins/passe ficam como estavam).
const progressState = loadProgress(localStorage, passState.stats);
rollPeriods(progressState);
saveProgress(progressState);
// Contadores da partida atual que alimentam missões/estatísticas.
let matchTrack = { lootRaro: 0, lootCidade: 0, dirigirSeg: 0, boss: 0 };
let cityAmbAcc = 0;
const lobby = buildLobby(scene, getSkin(shopState.equipada)); // lobby 3D com a skin equipada
preloadDetailedCharacter(); // 5.7: modelo animado carrega em 2º plano (fallback = caixas)
lobby.setEmote(passState.emote);
const hud = new Hud();
hud.mapId = currentMap;
document.querySelectorAll('.map-btn').forEach((b) => {
  b.classList.toggle('active', b.dataset.map === currentMap);
  b.addEventListener('click', () => { setMap(b.dataset.map); hud.toast(b.dataset.map === 'neon' ? '🌆 Mapa: Cidade Neon' : b.dataset.map === 'deserto' ? '🏜️ Mapa: Deserto Laranja' : '🏝️ Mapa: Ilha Laranja'); });
});
setMap(currentMap); // sincroniza seletor/detalhe/legenda com o salvo

const dynamicGroup = new THREE.Group();
scene.add(dynamicGroup);

// Zona visual (cilindro translúcido)
// 4.0: parede da zona com degradê + listras subindo (shader barato)
// 4.0.1: BackSide (só a parede distante, nunca tinge personagem/câmera
// perto da borda) + alpha baixo e roxo dessaturado — antes DoubleSide
// com alpha .34-.50 lavava o solo/horizonte de lilás e deixava o
// personagem rosa quando a parede ficava entre câmera e jogador.
const zoneMat = new THREE.ShaderMaterial({
  transparent: true, side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform float uTime;varying vec2 vUv;void main(){float stripes=smoothstep(.75,1.,sin((vUv.y*22.-uTime*1.4)*6.2831)*.5+.5);float a=mix(.15,.025,vUv.y)+stripes*.07*(1.-vUv.y);vec3 c=mix(vec3(.52,.38,1.),vec3(.30,.72,1.),vUv.y);gl_FragColor=vec4(c,a);}',
});
const zoneMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 70, 48, 1, true), zoneMat);
zoneMesh.position.y = 35;
zoneMesh.visible = false;
scene.add(zoneMesh);

// Tracers reutilizáveis
const tracers = [];
for (let i = 0; i < 52; i++) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  line.frustumCulled = false;
  line.visible = false; // 7.0: tracer parado não desenha (52 draw calls a menos)
  scene.add(line);
  tracers.push({ line, life: 0 });
}
let tracerIdx = 0;
// 3.2: pool de partículas de impacto (Points único, teto fixo de 260 —
// impacto/muzzle/cápsula sem alocar objeto por tiro).
const PARTICLE_MAX = 420; // 5.2 pool maior p/ efeitos novos (ainda teto fixo)
const particlePos = new Float32Array(PARTICLE_MAX * 3);
const particleCol = new Float32Array(PARTICLE_MAX * 3);
const particleVel = new Float32Array(PARTICLE_MAX * 3);
const particleLife = new Float32Array(PARTICLE_MAX);
let particleIdx = 0;
const particleGeo = new THREE.BufferGeometry();
particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3).setUsage(THREE.DynamicDrawUsage));
particleGeo.setAttribute('color', new THREE.BufferAttribute(particleCol, 3).setUsage(THREE.DynamicDrawUsage));
let particleColorDirty = false; // 7.0: cor só sobe pra GPU quando nasce partícula
const particlePoints = new THREE.Points(particleGeo, new THREE.PointsMaterial({
  size: 0.22, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending,
}));
particlePoints.frustumCulled = false;
scene.add(particlePoints);
const _pColor = new THREE.Color();
function spawnParticles(at, color, n = 7, speed = 3.2, life = 0.42, up = 1.6) {
  _pColor.setHex(color);
  for (let k = 0; k < n; k++) {
    const i = particleIdx++ % PARTICLE_MAX;
    particlePos.set([at.x, at.y, at.z], i * 3);
    particleCol.set([_pColor.r, _pColor.g, _pColor.b], i * 3);
    particleVel.set([(Math.random() - 0.5) * speed, Math.random() * up, (Math.random() - 0.5) * speed], i * 3);
    particleLife[i] = life * (0.6 + Math.random() * 0.7);
  }
  particleColorDirty = true;
}
// 5.2: explosão de partículas coloridas (confete/fogos/lendário/vitória).
// Quantidade cai com a qualidade adaptativa pra não derrubar o FPS.
function spawnBurst(at, colors, n = 26, speed = 4.2, life = 0.8, up = 3.2) {
  const scale = (typeof qualityLevel === 'number' && qualityLevel >= 2) ? 0.45 : 1;
  const total = Math.max(4, Math.round(n * scale));
  for (let i = 0; i < total; i++) {
    spawnParticles(at, colors[i % colors.length], 1, speed, life, up);
  }
}
function updateParticles(dt) {
  let any = false;
  for (let i = 0; i < PARTICLE_MAX; i++) {
    if (particleLife[i] <= 0) continue;
    any = true;
    particleLife[i] -= dt;
    particleVel[i * 3 + 1] -= 9.5 * dt;
    particlePos[i * 3] += particleVel[i * 3] * dt;
    particlePos[i * 3 + 1] += particleVel[i * 3 + 1] * dt;
    particlePos[i * 3 + 2] += particleVel[i * 3 + 2] * dt;
    if (particleLife[i] <= 0) particlePos[i * 3 + 1] = -50;
  }
  if (any) {
    particleGeo.attributes.position.needsUpdate = true;
    if (particleColorDirty) { particleGeo.attributes.color.needsUpdate = true; particleColorDirty = false; }
  }
}
// Flash do cano (pool de 4 esferas aditivas) + cápsulas ejetadas (pool 20).
const muzzles = [];
for (let i = 0; i < 4; i++) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  mesh.visible = false;
  scene.add(mesh);
  muzzles.push({ mesh, life: 0 });
}
let muzzleIdx = 0;
// 4.0: 2 luzes pontuais reutilizáveis p/ flash do cano iluminar o cenário
const muzzleLights = [];
for (let i = 0; i < 2; i++) {
  const l = new THREE.PointLight(0xffc46b, 0, 13, 1.9);
  scene.add(l); muzzleLights.push(l);
}
let muzzleLightIdx = 0;
function spawnMuzzle(at, color = 0xffd23f) {
  const ml = muzzleLights[muzzleLightIdx++ % muzzleLights.length];
  ml.position.copy(at); ml.color.setHex(color); ml.intensity = 60;
  const m = muzzles[muzzleIdx++ % muzzles.length];
  m.mesh.position.copy(at);
  m.mesh.material.color.setHex(color);
  m.mesh.scale.setScalar(0.8 + Math.random() * 0.9);
  m.mesh.material.opacity = 0.9;
  m.mesh.visible = true;
  m.life = 0.045;
}
const shells = [];
const shellGeo = new THREE.BoxGeometry(0.035, 0.035, 0.09);
const shellMat = new THREE.MeshBasicMaterial({ color: 0xd8a928 });
for (let i = 0; i < 20; i++) {
  const mesh = new THREE.Mesh(shellGeo, shellMat);
  mesh.visible = false;
  scene.add(mesh);
  shells.push({ mesh, vel: new THREE.Vector3(), life: 0 });
}
let shellIdx = 0;
function ejectShell(c) {
  const sh = shells[shellIdx++ % shells.length];
  const tip = gunTip(c);
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  sh.mesh.position.set(tip.x, tip.y + 0.08, tip.z);
  sh.vel.set(rx * (1.1 + Math.random() * 0.5), 1.7 + Math.random() * 0.5, rz * (1.1 + Math.random() * 0.5));
  sh.mesh.visible = true;
  sh.life = 0.65;
}
function updateJuice(dt) {
  updateParticles(dt);
  for (const ml of muzzleLights) ml.intensity = Math.max(0, ml.intensity - dt * 1400);
  for (const m of muzzles) {
    if (m.life <= 0) continue;
    m.life -= dt;
    m.mesh.material.opacity = Math.max(0, m.life / 0.045) * 0.9;
    if (m.life <= 0) m.mesh.visible = false;
  }
  for (const sh of shells) {
    if (sh.life <= 0) continue;
    sh.life -= dt;
    sh.vel.y -= 12 * dt;
    sh.mesh.position.addScaledVector(sh.vel, dt);
    sh.mesh.rotation.x += dt * 14;
    if (sh.life <= 0) sh.mesh.visible = false;
  }
}
// 3.2: registra som p/ indicador visual + pan (só perto; longe nem entra).
function pushSound(x, z, kind) {
  if (!player) return;
  const d = Math.hypot(x - player.pos.x, z - player.pos.z);
  const range = kind === 'step' ? 26 : kind === 'vehicle' ? 70 : kind === 'explosion' ? 130 : 95;
  if (d > range) return;
  soundEvents.push({ x, z, kind, t: matchTime });
  if (soundEvents.length > 24) soundEvents.splice(0, soundEvents.length - 24);
}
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
  t.line.visible = true;
  t.life = 0.11; // 5.2 tracer um tiquinho mais visível
}

// ---------- Estado da partida ----------
let gameState = 'menu'; // menu | wait (ilha de espera) | playing | spectate (5.1 assistindo) | ended
let waitIsland = null; // 5.0 ilha de espera 3D (criada sob demanda)
let waitCamYaw = 0;
let waitSendAcc = 0;
let netFrozen = false; // 5.0 conexão caiu: congela espera/partida online
// 5.2 menu do dono: efeitos locais autorizados pelo servidor (adminExec).
const adminFx = { god: false, speed: 1, jump: 1, zonePaused: false };
let adminPanel = null;
let natalStartPresentes = 0; // presentes no início da partida (delta = coletados)
let player = null;
let bots = [];
let lootItems = [];
let barriers = [];
let explosiveBarrels = []; // 4.1 barris vermelhos atiráveis
const launchPads = []; // 3.4 trampolins colocados no chão
let allColliders = world.colliders.slice();
let zone = null;
let matchTime = 0;
let endTimer = -1;
let shotsOnMap = [];
let airdrops = [];
let airdropSchedule = [100, 290, 480]; // 2.5: mapa maior
let airdropPoints = []; // 3.0: pontos semeados do airdrop online
let camYaw = 0, camPitch = 0.14; // 5.9: pitch inicial leve (horizonte reto)
let prevFiring = false;
let menuAngle = 0;
let lobbyDragYaw = 0; // 6.0: arrastar no lobby gira a câmera do herói
{
  let dragId = null, dragX = 0;
  const menuEl = () => document.getElementById('menu');
  window.addEventListener('pointerdown', (e) => {
    if (gameState !== 'menu') return;
    if (e.target.closest('button, input, select, #lobby-panel, #admin-panel')) return;
    if (menuEl()?.classList.contains('hidden')) return;
    dragId = e.pointerId; dragX = e.clientX;
  });
  window.addEventListener('pointermove', (e) => {
    if (dragId !== e.pointerId || gameState !== 'menu') return;
    lobbyDragYaw = Math.max(-1.15, Math.min(1.15, lobbyDragYaw - (e.clientX - dragX) * 0.006));
    dragX = e.clientX;
  });
  const endDrag = (e) => { if (dragId === e.pointerId) dragId = null; };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
}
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
let grenadeProjectiles = []; // 3.2: granadas voando {type,mesh,pos,vel,fuse,attacker}
let firePools = [];        // 3.2: poças incendiárias {x,z,y,t,attacker,mesh}
let soundEvents = [];      // 3.2: sons recentes p/ indicador visual {x,z,kind,t}
let pings = [];            // 3.3: marcadores {kind,x,y,z,t,mesh,from}
let invOpen = false;       // 3.3: painel de inventário aberto?
let autoLootMode = 'tudo'; // 3.3: tudo | melhor | manual (Ajustes)
try { const m = localStorage.getItem('ilha-autoloot'); if (['tudo','melhor','manual'].includes(m)) autoLootMode = m; } catch { /* padrão */ }
let lastKiller = null;     // 3.2: quem matou o jogador {name, weapon}
let lastKillerEntity = null; // 5.1: entidade do assassino (p/ assistir)
let spectateTarget = null;   // 5.1: quem a câmera está assistindo
let leanT = 0;             // 3.2: inclinação suave -1..1
let recoilKick = 0;        // 3.2: coice visual da câmera
let bosses = [];           // 2.2: bosses (não contam nos 100 vivos)
let santaNpc = null;       // 3.5 Papai Noel bonzinho (NPC, fora dos alvos)
let santaGiftGiven = false; // presente do Noel: 1x por partida
let targetList = [];       // bots+bosses p/ tiros/mira sem alocar arrays
let lastHurtFx = -9;       // throttle do flash/som de dano (zona ticka todo frame)
let startingMatch = false; // trava clique duplo no JOGAR durante a transição
let planeCamYaw = 0, planeCamPitch = 0.35; // câmera orbitável no avião (2.2)
// 3.0 ONLINE: estado da partida em rede. Solo = net.active false e nada muda.
// Host simula os bots e manda snapshot; humanos trocam estado/eventos.
const net = {
  active: false, host: false, myId: null, seed: 0, roster: [], botNames: [],
  elapsed: 0, takenLoot: new Set(), deadHumans: new Set(), deadBots: new Set(),
  sendAcc: 0, snapAcc: 0, resultSent: false,
};
let online = null; // OnlineClient (criado no fim, com a UI do lobby)
let worldRng = null; // RNG semeado do mundo online (loot/boss/avião/zona iguais p/ todos)
const mr = () => (worldRng ? worldRng() : Math.random());
const mrand = (a, b) => a + mr() * (b - a);
const mchoice = (arr) => arr[Math.floor(mr() * arr.length)];

const input = new Input(canvas, onAction);

// Grade espacial de colisores: em vez de varrer ~660 caixas por personagem
// a cada frame, só olhamos as células vizinhas. É o maior ganho de FPS.
const GRID_CELL = 24;
let colliderGrid = new Map();
function refreshColliders() {
  allColliders = world.colliders.concat(barriers.map((b) => b.collider), explosiveBarrels.map((b) => b.collider));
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
    if (obj.userData && obj.userData.detailedShared) return; // 5.7: geometria/textura do template detalhado são reutilizadas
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
  const parts = makeCharacter(color, isPlayer, name, isPlayer ? 1 : rand(0.978, 1.022), skin); // 5.8.1: bots 1,90–1,98 m (mesma base do jogador)
  parts.group.position.set(spawn.x, 0, spawn.z);
  dynamicGroup.add(parts.group);
  return {
    name, isPlayer, parts,
    pos: new THREE.Vector3(spawn.x, 0, spawn.z),
    velY: 0, yaw: rand(0, Math.PI * 2), hp: PLAYER_HP, shield: 0, alive: true,
    weapons: [mkWeapon('pistola')], backpack: 0, // 3.3: mochila Nv.0-3
    current: 0,
    reserve: { pistola: 96, leve: 120, sub: 144, rifle: 96, escopeta: 36, sniper: 20, pesado: 80, besta: 36, granadas: 16, giratoria: 160, plasma: 48, dupla: 12, dmr: 30, sino: 96, gelo: 24, carabina: 54, maldicao: 60, ourofuzil: 72, ourosniper: 18 },
    crouch: false, crouchT: 0, // 2.2: agachar
    heals: 1, bigHeals: 0, energy: 0, speedT: 0, barrierCharges: 2, smokes: 1,
    launchpads: 0, cells: 0, launchCd: 0, ramCd: 0, // 3.4 itens novos
    grenades: { frag: 1, flash: 0, fire: 0 }, grenadeType: 'frag', grenadeCd: 0, // 3.2 utilitários
    slideT: 0, slideCd: 0, slideDirX: 0, slideDirZ: 0, vaultT: 0, vaultDirX: 0, vaultDirZ: 0, // 3.2 movimento
    blindT: 0, leanT: 0, damageTaken: 0, shotsFired: 0, shotsHit: 0, stepAcc: 0,
    fireCd: 0, reloadT: 0, healT: 0, healAmount: 55, kills: 0, damageDealt: 0, updateAcc: 0, recoilT: 0,
    // Salto de paraquedas: 'plane' | 'falling' | 'chute' | 'landed'
    dropState: 'landed', fallVel: 0, dropVX: 0, dropVZ: 0,
    dropTarget: null, jumpAt: 0, chute: null, shadowOn: true,
    // IA (3.0: habilidade/estado estratégico por bot)
    target: null, enemy: null, thinkT: rand(0, 0.3), strafeDir: 1, strafeT: 0,
    burstPause: 0, walkPhase: rand(0, 6), stuckT: 0, lastPos: null, detour: null, detourSide: Math.random() < 0.5 ? -1 : 1, progT: 0, progDist: null, progTarget: null,
    skill: skillFromRoll(Math.random()), state: 'loot', reactT: 0, enemySince: 0,
    burstLeft: 0, barrierCd: 0, smokeCd: 0, peekT: rand(0, 1), coverPoint: null,
    nextBotEngageAt: 0, // 5.6: respiro entre brigas bot-vs-bot (pacing.botFightCooldown)
    lastSeen: null, lastSeenT: -99, lootPicked: 0, weaponUpgrades: 0, itemsUsed: 0,
    // 3.0 online
    isRemote: false, netId: null, botIndex: -1, netTarget: null, netSpeed: 0, vehIdx: -1,
  };
}

// ---------- Avião e salto de paraquedas ----------
const PLANE_ALT = 300;   // 4.1: avião bem alto estilo BR (era 150)
const CHUTE_ALT = 68;    // 4.1: paraquedas abre aqui
const PLANE_SPEED = 64;  // m/s cruzando a ilha

function makePlaneMesh() {
  const g = new THREE.Group();
  const fans = [], lights = [];
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, map: getTexture('metal'), roughness: 0.32, metalness: 0.25 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff7b1c, map: getTexture('metal'), roughness: 0.38, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f6f8b, map: getTexture('metal'), roughness: 0.4, metalness: 0.25 });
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
    new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.6 }),
  );
  canopy.position.y = 3.6;
  g.add(canopy);
  // 2.2: faixa laranja no paraquedas + mochila do paraquedas nas costas
  const band = new THREE.Mesh(
    new THREE.ConeGeometry(2.15, 0.7, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xff7b1c, side: THREE.DoubleSide, roughness: 0.6 }),
  );
  // 4.0: gomos coloridos no paraquedas (branco/teal alternando)
  for (let i = 0; i < 6; i++) {
    const gore = new THREE.Mesh(
      new THREE.ConeGeometry(2.72, 1.62, 2, 1, true, i * Math.PI / 3, Math.PI / 6),
      new THREE.MeshStandardMaterial({ color: i % 2 ? 0xffffff : 0x0e9bb5, side: THREE.DoubleSide, roughness: 0.6 }),
    );
    gore.position.y = 3.6;
    g.add(gore);
  }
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
  const angle = mrand(0, Math.PI * 2);
  const dirX = Math.cos(angle), dirZ = Math.sin(angle);
  const perpX = -dirZ, perpZ = dirX;
  const offset = mrand(-300, 300);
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
  camera.near = 1.2; camera.far = 2600; // 4.1: near alto no voo = depth preciso, sem piscar
  camera.updateProjectionMatrix();

  player.dropState = 'plane';
  player.pos.set(startX, PLANE_ALT, startZ);
  // 5.3: reabriu o jogo no meio da partida online — volta onde estava
  // (posição/HP/queda do último estado guardado no servidor), visível.
  const you = net.active ? net.restoreYou : null;
  if (you && you.alive !== false && you.drop && you.drop !== 'plane') {
    player.dropState = you.drop;
    player.pos.set(you.x, Math.max(you.y || 0, 0), you.z);
    if (Number.isFinite(you.hp)) player.hp = clamp(you.hp, 1, PLAYER_HP);
    if (Number.isFinite(you.shield)) player.shield = clamp(you.shield, 0, 100);
    player.yaw = you.yaw || 0;
    player.fallVel = you.drop === 'landed' ? 0 : -9;
    if (you.drop === 'landed') player.pos.y = groundHeight(player.pos, 30, collidersNear(player.pos.x, player.pos.z, 3));
    player.parts.group.visible = true;
    player.parts.group.position.copy(player.pos);
    player.parts.group.rotation.set(you.drop === 'falling' ? -0.95 : you.drop === 'chute' ? -0.12 : 0, player.yaw, 0);
    if (you.drop === 'landed') { camera.near = 0.1; camera.far = 1280; camera.updateProjectionMatrix(); }
  } else if (net.active && net.elapsed > 0) {
    // Entrou no meio (convite): avião já está voando há net.elapsed segundos.
    plane.t = net.elapsed;
    plane.x = startX + dirX * PLANE_SPEED * plane.t;
    plane.z = startZ + dirZ * PLANE_SPEED * plane.t;
    if (net.elapsed >= plane.duration) {
      // Avião já foi: cai de paraquedas num ponto da ilha.
      const a = mrand(0, Math.PI * 2), rr = mrand(60, 420);
      player.dropState = 'falling';
      player.pos.set(Math.cos(a) * rr, 260, Math.sin(a) * rr);
      player.fallVel = -9;
    }
  }
  // 5.3 BUG do personagem invisível: aqui tinha visible=false sem
  // condição, apagando quem entrou caindo no meio da partida.
  player.parts.group.visible = player.dropState !== 'plane';
  if (player.dropState !== 'plane') player.parts.group.position.copy(player.pos);
  camYaw = Math.atan2(-dirX, -dirZ);
  camPitch = 0.14; // 5.9: ao pousar, enquadramento TPS padrão
  planeCamYaw = Math.atan2(-dirX, -dirZ); // câmera ATRÁS do avião (2.5: sinal corrigido; arrastar orbita)
  planeCamPitch = 0.35;
  if (player.dropState === 'plane') player.yaw = camYaw; else camYaw = player.yaw;

  // Ordem de salto embaralhada para os bots caírem espalhados.
  const order = bots.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(mr() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  bots.forEach((bot, i) => {
    if (bot.isRemote) { // humano remoto: quem manda é o estado que ele envia
      bot.dropState = 'plane';
      bot.pos.set(startX, PLANE_ALT, startZ);
      bot.parts.group.visible = false;
      return;
    }
    const f = 0.04 + 0.9 * (order[i] / Math.max(1, bots.length - 1)) + mrand(-0.015, 0.015);
    bot.jumpAt = plane.duration * clamp(f, 0.02, 0.96);
    const jx = startX + dirX * PLANE_SPEED * bot.jumpAt;
    const jz = startZ + dirZ * PLANE_SPEED * bot.jumpAt;
    // 3.1 bot pro: escolhe um ponto de loot/casa alcançável no glide em
    // vez de pousar no meio do nada. Amostra determinística (online igual
    // p/ todos), prefere loot dentro de casa e evita a água/borda.
    let tx = jx + perpX * mrand(-240, 240) + dirX * mrand(-70, 70);
    let tz = jz + perpZ * mrand(-240, 240) + dirZ * mrand(-70, 70);
    let bestScore = Infinity;
    const pts = world?.lootPoints || [];
    for (let k = 0; k < 46 && pts.length; k++) {
      const pt = pts[Math.floor(mr() * pts.length)];
      const pr = Math.hypot(pt.x, pt.z);
      if (pr > 742 || (pt.y || 0) > 0.5) continue;
      const dJump = Math.hypot(pt.x - jx, pt.z - jz);
      if (dJump > 430) continue;
      // 3.4: Nova Laranja é hot drop — ~40% dos bots preferem a cidade
      // (loot melhor), o resto espalha p/ não virar massacre na abertura.
      const cityBonus = pt.cidade ? (i % 5 < 2 ? -170 : 45) : 0;
      const score = dJump - (pt.inside ? 95 : 0) + cityBonus + mr() * 130;
      if (score < bestScore) { bestScore = score; tx = pt.x + mrand(-7, 7); tz = pt.z + mrand(-7, 7); }
    }
    const rr = Math.hypot(tx, tz);
    if (rr > 742) { tx *= 742 / rr; tz *= 742 / rr; }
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
    camera.near = 0.1; camera.far = 1280; // pousado: near baixo p/ arma/parede perto
    camera.updateProjectionMatrix();
    camPitch = clamp(camPitch, -0.05, 0.20); // 5.9: pouso sem mergulhar a câmera
    prevFiring = input.firing;
  }
}

// Física da queda (queda livre -> paraquedas -> chão).
// desiredVX/VZ = velocidade horizontal que o controle/IA quer.
function updateDropPhysics(c, dt, desiredVX, desiredVZ) {
  const inChute = c.dropState === 'chute';
  const targetFall = inChute ? -10.5 : -64; // 4.1: de 300m sem ficar chato (~4s livre + ~6s paraquedas)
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
    if (bot.alive && !bot.isRemote && bot.dropState === 'plane' && plane.t >= bot.jumpAt) jumpFromPlane(bot);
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
    const distP = 46;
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
  const maxSpeed = player.dropState === 'chute' ? 18 : 38; // 4.1: glide maior de 300m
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
  // 4.1 sensação de queda: FOV abre na queda livre + partículas de vento
  const fovGoal = player.dropState === 'chute' ? 70 : 78;
  camera.fov += (fovGoal - camera.fov) * Math.min(1, dt * 3);
  camera.updateProjectionMatrix();
  if (player.dropState === 'falling' && Math.random() < dt * 22) {
    spawnParticles({ x: player.pos.x + rand(-2.5, 2.5), y: player.pos.y + rand(-1, 2), z: player.pos.z + rand(-2.5, 2.5) }, 0xffffff, 1, 0.4, 0.35, 6);
  }
  const back = player.dropState === 'chute' ? 9.5 : 11.5;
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
  const orange = new THREE.MeshStandardMaterial({ color: 0xff7b1c, map: getTexture('metal'), roughness: 0.38, metalness: 0.2 });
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
  const baseAngle = mrand(0, Math.PI * 2);
  for (let i = 0; i < BOSS_COUNT; i++) {
    const def = BOSS_DEFS[i % BOSS_DEFS.length];
    const a = baseAngle + (i / BOSS_COUNT) * Math.PI * 2 + mrand(-0.4, 0.4);
    // 2.5: espalha pelo mapa maior e evita nascer dentro de casa/prédio
    let x = 0, z = 0;
    for (let tries = 0; tries < 24; tries++) {
      const r = mrand(210, 540);
      x = Math.cos(a + mrand(-0.25, 0.25)) * r;
      z = Math.sin(a + mrand(-0.25, 0.25)) * r;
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
      yaw: mrand(0, Math.PI * 2), hp: BOSS_HP, maxHp: BOSS_HP, shield: 0, bossIndex: i, netTarget: null,
      alive: true, dropState: 'landed', crouch: false, crouchT: 0,
      fireCd: rand(0.5, 1.5), meleeCd: 0, walkPhase: rand(0, 6),
      damageDealt: 0, kills: 0, recoilT: 0, updateAcc: 0, roared: false,
    });
  }
}


// ---------- 3.5 EVENTO DE NATAL ----------
// Presentes espalhados (determinísticos online: mesmos pontos/ids pela
// seed; coleta relay pelo 'loot' que já existe). Só o jogador coleta —
// bot não rouba presente do evento.
function spawnPresents() {
  const points = world.lootPoints.slice();
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(mr() * (i + 1));
    [points[i], points[j]] = [points[j], points[i]];
  }
  const ribbonGeo = new THREE.BoxGeometry(0.78, 0.78, 0.18);
  const ribbonMat = new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0xaa7700, emissiveIntensity: 0.6 });
  for (let i = 0; i < Math.min(PRESENTS_PER_MATCH, points.length); i++) {
    const pt = points[i];
    const item = spawnLootItem('presente', pt.x + 1.6, pt.y || 0, pt.z + 1.2, {
      rarity: 'epico', inside: !!pt.inside, cidade: !!pt.cidade, id: 'presente' + i, rotY: mrand(0, Math.PI),
    });
    item.mesh.add(new THREE.Mesh(ribbonGeo, ribbonMat)); // fita dourada
  }
}
// A partir de 20/12 (ou ?natal=1): 70% Papai Noel bonzinho na Praça,
// 30% Papai Noel do Mal (boss fortíssimo). Roll sempre consome o RNG
// semeado p/ online todo mundo ver o mesmo Noel.
function spawnSanta() {
  santaNpc = null;
  santaGiftGiven = false;
  const kind = rollSanta(mr(), new Date(), natalForce);
  if (!kind) return;
  if (kind === 'mal') {
    const skin = getSkin('noel_mal');
    const parts = makeCharacter(skin.camisa, false, '', 1.75, skin); // 5.8.1: Noel do Mal mantém o tamanho visual
    if (parts.hpSprite) parts.hpSprite.visible = false;
    if (parts.nameSprite) parts.nameSprite.visible = false;
    parts.group.position.set(SANTA_POS.x, 0, SANTA_POS.z);
    dynamicGroup.add(parts.group);
    bosses.push({
      name: '👹 PAPAI NOEL DO MAL', isBoss: true, isEvilSanta: true, minimapIcon: '👹',
      isPlayer: false, weaponId: 'maldicao',
      parts, pos: new THREE.Vector3(SANTA_POS.x, 0, SANTA_POS.z), velY: 0,
      yaw: mrand(0, Math.PI * 2), hp: EVIL_HP, maxHp: EVIL_HP, shield: 0,
      bossIndex: 3, netTarget: null,
      alive: true, dropState: 'landed', crouch: false, crouchT: 0,
      fireCd: rand(0.5, 1.5), meleeCd: 0, walkPhase: rand(0, 6),
      damageDealt: 0, kills: 0, recoilT: 0, updateAcc: 0, roared: false,
      dmgPlayer: EVIL_DMG_PLAYER, dmgBot: [22, 32], meleePlayer: EVIL_MELEE_PLAYER, meleeBot: 40,
    });
    return;
  }
  const skin = getSkin('noel');
  const parts = makeCharacter(skin.camisa, false, '', 1.22, skin); // 5.8.1: Noel mantém o tamanho visual
  if (parts.hpSprite) parts.hpSprite.visible = false;
  if (parts.nameSprite) parts.nameSprite.visible = false;
  if (parts.gun) parts.gun.visible = false; // bonzinho não anda armado
  parts.group.position.set(SANTA_POS.x, 0, SANTA_POS.z);
  dynamicGroup.add(parts.group);
  santaNpc = {
    name: '🎅 Papai Noel', isSanta: true, alive: true, parts,
    pos: new THREE.Vector3(SANTA_POS.x, 0, SANTA_POS.z), yaw: 2.6, wavePhase: 0,
  };
}
// Noel bonzinho: acena, olha pro jogador e entrega o presente 1x/partida.
function updateSanta(dt) {
  if (!santaNpc || !santaNpc.alive || !player) return;
  const d = distXZ(santaNpc.pos, player.pos);
  santaNpc.parts.group.visible = d < 330;
  santaNpc.wavePhase += dt * 3.2;
  santaNpc.parts.armR.rotation.x = -2.6 + Math.sin(santaNpc.wavePhase) * 0.45; // acenando
  santaNpc.parts.armL.rotation.x = Math.sin(santaNpc.wavePhase * 0.5) * 0.12;
  if (d < 60) santaNpc.yaw = Math.atan2(-(player.pos.x - santaNpc.pos.x), -(player.pos.z - santaNpc.pos.z));
  santaNpc.parts.group.rotation.y = santaNpc.yaw;
  santaNpc.parts.group.position.y = Math.abs(Math.sin(santaNpc.wavePhase * 0.5)) * 0.05;
  if (santaGiftGiven || !player.alive || player.dropState !== 'landed' || d > 4.6) return;
  santaGiftGiven = true;
  const gift = santaGift();
  // Arma natalina lendária (substitui o slot mais fraco se preciso)
  const w = mkWeapon(gift.weaponId, gift.rarity);
  w.att = { grip: 'grip', carregador: 'carregador' };
  w.mag = effWeapon(WEAPONS[gift.weaponId], w).pente;
  const same = player.weapons.findIndex((x) => x.id === gift.weaponId);
  if (same >= 0) { player.weapons[same] = w; player.current = same; }
  else if (player.weapons.length < 2) { player.weapons.push(w); player.current = player.weapons.length - 1; }
  else {
    const weak = weaponValue(player.weapons[0]) <= weaponValue(player.weapons[1]) ? 0 : 1;
    player.weapons[weak] = w; player.current = weak;
  }
  player.reserve[gift.weaponId] = (player.reserve[gift.weaponId] || 0) + WEAPONS[gift.weaponId].pente * 2;
  player.bigHeals += addCapped(player, 'kit', player.bigHeals, gift.kits);
  player.barrierCharges += addCapped(player, 'placa', player.barrierCharges, gift.placas);
  player.cells = (player.cells || 0) + addCapped(player, 'celula', player.cells || 0, gift.celulas);
  addPresents(natalState, gift.presentes);
  saveNatal(natalState);
  sfx.santaHo(); sfx.bell();
  hud.centerMessage('🎅 Ho ho ho! Papai Noel te deu: 🔔 Sino de Natal LENDÁRIO + kits + placas + 3 presentes!', 3.6);
  spawnParticles({ x: santaNpc.pos.x, y: 2.2, z: santaNpc.pos.z }, 0xffd23f, 22, 3.4, 0.7, 2.6);
  updateNatalUI();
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
  group.add(rarityBeam('lendario')); // 3.3: feixe dourado de lendário
  group.position.set(boss.pos.x, 1.0, boss.pos.z);
  dynamicGroup.add(group);
  const item = {
    type: 'armaouro', mesh: group, sparks, taken: false, weaponId: boss.weaponId, rarity: 'lendario',
    pos: { x: boss.pos.x, z: boss.pos.z }, baseY: 1.0, phase: rand(0, Math.PI * 2), inside: false,
    id: 'gold' + boss.bossIndex,
  };
  lootItems.push(item);
  addLootToGrid(item);
  hud.centerMessage(boss.isEvilSanta ? `👹 ${def.nome} LENDÁRIA dropou do Papai Noel do Mal!` : `👑 ${def.nome} ULTRA MEGA RARA dropou do boss!`, 3.2);
}

function killBoss(boss, attacker) {
  boss.alive = false;
  spectateOnDeath(boss, attacker && attacker !== boss ? attacker : null);
  boss.hp = 0;
  boss.parts.group.rotation.x = -Math.PI / 2;
  boss.parts.group.position.y = 0.6;
  if (attacker && attacker !== boss) attacker.kills++;
  if (attacker && attacker.isPlayer) matchTrack.boss++; // 3.4 missão de boss
  hud.feed(`👑 ${attacker ? attacker.name : 'A zona'} derrotou ${boss.name}!`);
  sfx.bossDown();
  if (net.active && online && net.host) {
    online.send({ t: 'botDeath', bot: 1000 + boss.bossIndex, killerName: attacker ? attacker.name : 'A zona' });
  }
  dropGoldWeapon(boss);
  if (boss.isEvilSanta) {
    // 3.5 pedido do usuário: 7 kits médicos + presentes bônus no chão
    const drop = evilDrop();
    sfx.evilLaugh();
    hud.centerMessage('👹 Papai Noel do Mal derrotado! 7 kits médicos + presentes no chão!', 3.4);
    for (let i = 0; i < drop.kits; i++) {
      const a = (i / drop.kits) * Math.PI * 2;
      spawnLootItem('kitmedico', boss.pos.x + Math.cos(a) * 2.6, boss.pos.y, boss.pos.z + Math.sin(a) * 2.6, {});
    }
    for (let i = 0; i < drop.presentes; i++) {
      const a = (i / drop.presentes) * Math.PI * 2 + 0.5;
      spawnLootItem('presente', boss.pos.x + Math.cos(a) * 3.6, boss.pos.y, boss.pos.z + Math.sin(a) * 3.6,
        { rarity: 'epico', id: 'presente-mal' + i });
    }
    return;
  }
  // Bônus de cura/placas junto do drop
  for (const type of ['kitmedico', 'placa']) {
    const mesh = new THREE.Mesh(LOOT_STYLE[type].geo, lootMats[type]);
    mesh.scale.setScalar(0.95); // 5.8: loot menor
    const ox = boss.pos.x + rand(-2.4, 2.4), oz = boss.pos.z + rand(-2.4, 2.4);
    mesh.position.set(ox, boss.pos.y + 0.50, oz);
    dynamicGroup.add(mesh);
    const it = { type, mesh, taken: false, weaponId: null, pos: { x: ox, z: oz }, baseY: boss.pos.y + 0.50, phase: rand(0, 6), inside: false };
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
    if (boss.isEvilSanta) {
      sfx.evilLaugh();
      hud.centerMessage('👹 É O PAPAI NOEL DO MAL! Muito forte — mate pra pegar 7 kits + Maldição de Natal!', 3.4);
    } else {
      sfx.bossRoar();
      hud.toast(`👑 ${boss.name} está perto! Derrote pra pegar a arma de OURO!`);
    }
  }
  let dirX = 0, dirZ = 0, speed = 0;
  if (target) {
    boss.yaw = Math.atan2(-(target.pos.x - boss.pos.x), -(target.pos.z - boss.pos.z));
    const toX = (target.pos.x - boss.pos.x) / (targetD || 1);
    const toZ = (target.pos.z - boss.pos.z) / (targetD || 1);
    if (targetD > 30) { dirX = toX; dirZ = toZ; speed = boss.isEvilSanta ? 4.6 : 3.6; }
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
          damage(target, target.isPlayer ? rand(...(boss.dmgPlayer || [7, 11])) : rand(...(boss.dmgBot || [13, 19])), boss);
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
      damage(target, target.isPlayer ? (boss.meleePlayer || 14) : (boss.meleeBot || 24), boss);
      if (target.isPlayer) hud.centerMessage(boss.isEvilSanta ? '👹 O Papai Noel do Mal te acertou uma pancada!' : '👊 O boss te acertou uma pancada!', 1.4);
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
  granadafrag: { color: 0x4a6b4a, geo: new THREE.SphereGeometry(0.34, 9, 7) },
  granadaflash: { color: 0xf2f2f2, geo: new THREE.CylinderGeometry(0.24, 0.24, 0.66, 9) },
  granadafire: { color: 0xff5a1c, geo: new THREE.CylinderGeometry(0.26, 0.26, 0.7, 9) },
  acessorio: { color: 0x9be7ff, geo: new THREE.BoxGeometry(0.62, 0.34, 0.62) },
  mochila: { color: 0x8a5a2b, geo: new THREE.BoxGeometry(0.78, 1.0, 0.5) },
  caixamorte: { color: 0x5d4037, geo: new THREE.BoxGeometry(1.5, 0.9, 1.1) },
  trampolim: { color: 0x00e5ff, geo: new THREE.CylinderGeometry(0.62, 0.72, 0.3, 12) }, // 3.4 launch pad
  celula: { color: 0x69f0ae, geo: new THREE.BoxGeometry(0.5, 0.78, 0.5) }, // 3.4 célula de escudo
  presente: { color: 0xe53935, geo: new THREE.BoxGeometry(0.72, 0.72, 0.72) }, // 3.5 presente do evento
};
const lootMats = {};
for (const [k, v] of Object.entries(LOOT_STYLE)) {
  lootMats[k] = new THREE.MeshStandardMaterial({ color: v.color, emissive: v.color, emissiveIntensity: 0.55, roughness: 0.45 });
}
// 3.3: material por raridade (cache compartilhado, sem alocar por item).
const rarityMats = {};
function lootMaterial(type, rarity) {
  if (!rarity || rarity === 'comum') return lootMats[type];
  const key = type + ':' + rarity;
  if (!rarityMats[key]) {
    const rc = RARITIES[rarity].cor;
    const tinted = ['arma', 'acessorio', 'mochila'].includes(type);
    rarityMats[key] = new THREE.MeshStandardMaterial({
      color: tinted ? rc : LOOT_STYLE[type].color,
      emissive: rc, emissiveIntensity: rarity === 'lendario' ? 0.95 : 0.7, roughness: 0.4,
    });
  }
  return rarityMats[key];
}
const BEAM_GEO = new THREE.CylinderGeometry(0.34, 0.5, 8, 10, 1, true);
const LOOT_RING_GEO = new THREE.RingGeometry(0.52, 0.74, 20);
const lootRingMats = {};
function lootRingMat(type, rarity) {
  const key = type + ':' + rarity;
  if (!lootRingMats[key]) {
    const c = rarity && rarity !== 'comum' ? RARITIES[rarity].cor : LOOT_STYLE[type].color;
    lootRingMats[key] = new THREE.MeshBasicMaterial({
      color: c, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending,
    });
  }
  return lootRingMats[key];
}
const beamMats = {};
function rarityBeam(rarity) {
  if (!beamMats[rarity]) {
    beamMats[rarity] = new THREE.MeshBasicMaterial({
      color: RARITIES[rarity].cor, transparent: true, opacity: 0.30,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
  }
  const beam = new THREE.Mesh(BEAM_GEO, beamMats[rarity]);
  beam.position.y = 3.6;
  return beam;
}
// Cria um item de loot no mundo (spawn inicial, drop, morte, boss).
function spawnLootItem(type, x, y, z, opts = {}) {
  const rarity = opts.rarity || 'comum';
  const mesh = new THREE.Mesh(LOOT_STYLE[type].geo, lootMaterial(type, rarity));
  mesh.scale.setScalar(type === 'caixamorte' ? 0.8 : 0.95); // 5.8
  mesh.position.set(x, y + 0.50, z); // 5.8: flutua a 0,50 m
  mesh.rotation.y = opts.rotY ?? rand(0, Math.PI);
  mesh.visible = false; // updateLoot liga só o loot perto (FPS)
  if (RARITIES[rarity].feixe) mesh.add(rarityBeam(rarity)); // épico/lendário: feixe de luz
  // 4.0: anel brilhante no chão sob todo loot (lê de longe, cor do item)
  const ring = new THREE.Mesh(LOOT_RING_GEO, lootRingMat(type, rarity));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.38;
  mesh.add(ring);
  dynamicGroup.add(mesh);
  const item = {
    type, mesh, taken: false, rarity,
    weaponId: opts.weaponId || null, attId: opts.attId || null,
    backpackLevel: opts.backpackLevel || 0, amt: opts.amt || 1,
    label: opts.label || null,
    pos: { x, z }, baseY: y + 0.50, phase: rand(0, Math.PI * 2), inside: !!opts.inside, cidade: !!opts.cidade,
    id: opts.id,
  };
  lootItems.push(item);
  addLootToGrid(item);
  return item;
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
    const j = Math.floor(mr() * (i + 1));
    [points[i], points[j]] = [points[j], points[i]];
  }
  let lootId = 0;
  for (const p of points) {
    const roll = mr();
    let type = 'municao';
    // 3.4: Nova Laranja = loot melhor (mais arma/acessório, raridade alta)
    if (p.cidade && roll < 0.34) type = 'arma';
    else if (p.cidade && roll < 0.44) type = 'acessorio';
    else if (roll < 0.25) type = 'arma';
    else if (roll < 0.48) type = 'municao';        // 2.1: MUITO mais munição
    else if (roll < 0.545) type = 'municaogrande';
    else if (roll < 0.645) type = 'cura';
    else if (roll < 0.68) type = 'kitmedico';
    else if (roll < 0.75) type = 'placa';
    else if (roll < 0.805) type = 'colete';
    else if (roll < 0.83) type = 'fumaca';
    else if (roll < 0.855) type = 'granadafrag';   // 3.2 utilitários
    else if (roll < 0.87) type = 'granadaflash';
    else if (roll < 0.885) type = 'granadafire';
    else if (roll < 0.905) type = 'energetico';
    else if (roll < 0.925) type = 'trampolim';     // 3.4 launch pad portátil
    else if (roll < 0.945) type = 'celula';        // 3.4 célula de escudo
    else if (roll < 0.985) type = 'acessorio';     // 3.3: mira/grip/supressor…
    else type = 'mochila';                          // 3.3: Nv.1/2/3
    const rarity = rollRarity(mr(), p.cidade ? 'cidade' : 'chao'); // 3.4 hot drop
    spawnLootItem(type, p.x, p.y || 0, p.z, {
      rarity, inside: !!p.inside, cidade: !!p.cidade, id: lootId++, rotY: mrand(0, Math.PI),
      weaponId: type === 'arma' ? mchoice(p.cidade
        ? ['rifle', 'rifle', 'pesado', 'dmr', 'dupla', 'plasma', 'sniper', 'giratoria', 'besta', 'granadas', 'leve', 'sub', 'gelo', 'carabina', 'sino']
        : ['leve', 'leve', 'sub', 'sub', 'rifle', 'rifle', 'escopeta', 'dupla', 'dmr', 'pesado', 'besta', 'sniper', 'granadas', 'giratoria', 'plasma', 'leve', 'sub', 'sino', 'carabina', 'gelo']) : null,
      attId: type === 'acessorio' ? mchoice(['reddot', 'reddot', 'mira2x', 'mira4x', 'carregador', 'carregador', 'grip', 'grip', 'supressor', 'coronha']) : null,
      backpackLevel: type === 'mochila' ? (mr() < 0.55 ? 1 : mr() < 0.71 ? 2 : 3) : 0,
    });
  }
}
function resetMatch() {
  clearDynamicGroup(); // 2.5: libera GPU da partida anterior (sem vazamento)
  bots = []; lootItems = []; barriers = []; explosiveBarrels = []; bosses = []; targetList = []; santaNpc = null; santaGiftGiven = false;
  lootVisible = [];
  refreshColliders();
  shotsOnMap = [];
  airdrops = [];
  // Online o relógio conta desde o avião: airdrops deslocam +45s.
  airdropSchedule = net.active ? [145, 335, 525] : [100, 290, 480];
  airdropPoints = [];
  worldRng = net.active ? seededRng(net.seed >>> 0) : null;
  if (net.active) {
    // Pontos de airdrop iguais em todos os clientes (seed da sala).
    for (const rr of [520, 340, 180]) {
      const a = mrand(0, Math.PI * 2), d = mrand(0, rr);
      airdropPoints.push({ x: Math.cos(a) * d, z: Math.sin(a) * d });
    }
  }
  smokes = [];
  for (const p of pings) { dynamicGroup.remove(p.mesh); disposeObject(p.mesh); }
  pings = [];
  setInventory(false);
  grenadeProjectiles = [];
  firePools = [];
  soundEvents = [];
  lastKiller = null;
  lastKillerEntity = null;
  spectateTarget = null;
  document.body.classList.remove('spectating');
  document.getElementById('spectate-bar')?.classList.add('hidden');
  leanT = 0;
  recoilKick = 0;
  particleLife.fill(0);
  for (let i = 0; i < PARTICLE_MAX; i++) particlePos[i * 3 + 1] = -50;
  particleGeo.attributes.position.needsUpdate = true;
  adsT = 0;
  prevFiring = false;
  input.firing = false; input.mouseFiring = false;
  input.aimTouch = false; input.aimKey = false; input.aimMouse = false;
  if (input.syncAiming) input.syncAiming();
  matchTime = 0;
  endTimer = -1;
  matchAwarded = false;
  matchTrack = { lootRaro: 0, lootCidade: 0, dirigirSeg: 0, boss: 0 }; // 3.4
  natalStartPresentes = natalState.presentes; // 5.0 delta p/ servidor
  launchPads.length = 0;
  for (const t of tracers) { t.life = 0; t.line.material.opacity = 0; t.line.visible = false; }
  for (const fx of explosions) { fx.life = 0; fx.mesh.visible = false; }

  if (plane && !plane.gone) { scene.remove(plane.group); disposeObject(plane.group); }
  plane = null;
  const skin = getSkin(shopState.equipada);
  const myName = net.active && online?.profile?.name ? online.profile.name : 'Você';
  player = makeCombatant(myName, true, skin.camisa, { x: 0, z: 0 }, skin);
  player.netId = net.myId;
  const botSkins = SKINS.filter((sk) => !sk.passe && !sk.evento); // 3.5 skin do evento é só de quem resgata
  const santaSkin = getSkin('noel');
  // 3.0 online: humanos remotos entram no lugar de bots (total continua 100).
  const remotes = net.active ? net.roster.filter((r) => r.id !== net.myId) : [];
  for (const r of remotes) {
    const rSkin = r.skin ? getSkin(r.skin) : null;
    const c = makeCombatant(r.name || 'Jogador', false, rSkin ? rSkin.camisa : 0x3498db, { x: 0, z: 0 }, rSkin);
    c.isRemote = true;
    c.netId = r.id;
    c.netTarget = { x: 0, y: 300, z: 0, yaw: 0, hp: PLAYER_HP, shield: 0, drop: 'plane', crouch: false, weapon: 'pistola', alive: true, veh: -1 };
    bots.push(c);
  }
  const botTotal = BOT_COUNT + 1 - 1 - remotes.length; // 99 - remotos
  for (let i = 0; i < botTotal; i++) {
    // Visual/habilidade por índice com RNG próprio: mesmo bot em todo cliente,
    // independente de quantos humanos entraram.
    const brng = net.active ? seededRng((net.seed ^ (i * 7919 + 13)) >>> 0) : Math.random;
    const skin = i % 23 === 7 ? santaSkin
      : brng() < 0.28 ? getSkin('techwear') // 5.8.1: parte dos bots com o personagem novo
      : brng() < 0.34 ? botSkins[Math.floor(brng() * botSkins.length)] : null;
    const name = net.botNames[i] || BOT_NAMES[(i + (net.active ? Math.abs(net.seed) % 37 : 0)) % BOT_NAMES.length];
    const c = makeCombatant(name, false, BOT_COLORS[i % BOT_COLORS.length], { x: 0, z: 0 }, skin);
    c.botIndex = i;
    c.skill = skillFromRoll(brng());
    c.yaw = brng() * Math.PI * 2;
    bots.push(c);
  }

  spawnLoot();
  spawnBosses(); // 2.2: 3 bosses com arma de ouro
  spawnPresents(); // 3.5 presentes do evento de Natal
  spawnSanta(); // 3.5 Papai Noel (bom ou do mal) a partir de 20/12
  targetList = bots.concat(bosses);
  if (drivingCar) { sfx.engineStop(); drivingCar = null; }
  nearCar = null;
  vehicles = createVehicles(dynamicGroup); // buggies nas estradas
  spawnFixedProps(); // 4.1 pads fixos + barris explosivos
  setupDrop(); // todo mundo começa no avião e pula de paraquedas

  zone = {
    x: 0, z: 0, r: 780, phase: 0, mode: 'espera',
    timer: ZONE_PHASES[0].espera + (net.active ? 35 : 0), // online: tempo do avião/queda
    fromX: 0, fromZ: 0, fromR: 780, toX: 0, toZ: 0, toR: ZONE_PHASES[0].raio,
    dano: ZONE_PHASES[0].dano,
  };
  zoneMesh.visible = true;
  hud.clearFeed();
  if (net.active) {
    // Entrou no meio: loot já pego e quem já morreu continua fora.
    for (const item of lootItems) if (net.takenLoot.has(item.id)) { item.taken = true; item.mesh.visible = false; }
    for (const c of bots) {
      const dead = c.isRemote ? net.deadHumans.has(c.netId) : net.deadBots.has(c.botIndex);
      if (dead) {
        c.alive = false; c.hp = 0; c.dropState = 'landed';
        c.parts.group.visible = false;
        if (c.netTarget) c.netTarget.alive = false;
      }
    }
    matchTime = net.elapsed || 0;
    net.resultSent = false;
  }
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
  hud.centerMessage(net.active
    ? `🌐 Online! ${net.roster.length} jogadores + bots = 100 no avião!`
    : '✈️ 100 jogadores no avião! Pule quando quiser!', 2.6);
  if (!input.isTouch) canvas.requestPointerLock?.();
}

// 2.5: transição suave lobby->avião (fade rápido + trava clique duplo).
// O reset pesado roda depois do fade, sem travar no clique.
function startMatchWithTransition() {
  setMap(selectedMap); // 5.9 solo no mapa escolhido no lobby
  // Botão solo: garante que nenhuma partida online vaze para o solo.
  if (net.active) { online?.leaveRoom(); net.active = false; net.roster = []; }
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
  document.getElementById('end-title').textContent = won ? 'VITÓRIA!' : `#${position} de 100`;
  document.getElementById('end-detail').textContent = won
    ? 'Você foi o último de pé na Ilha Laranja!'
    : lastKiller
      ? `Eliminado por ${lastKiller.name} (${lastKiller.weapon}) · #${position} de 100`
      : `Você caiu na ilha · #${position} de 100 — a próxima é sua.`;
  let reward = 0, xpGain = 0, passLvl = passLevel(passState);
  const serverSave = !!(online && online.serverSaveActive);
  if (!matchAwarded) {
    matchAwarded = true;
    // 5.1 save principal é o do aparelho: recompensa/XP/missões valem
    // LOCAL na hora, com ou sem servidor. Se logado, o resultado também
    // vai pro servidor como cópia/backup validada (merge nunca reduz,
    // então não duplica nem apaga — mesmo se o servidor resetar).
    reward = awardMatch(shopState, { kills: player.kills, position, won, seconds: matchTime });
    const rec = recordMatch(passState, { kills: player.kills, position, won, seconds: matchTime });
    xpGain = rec.xp; passLvl = rec.level;
    const completed = recordMatchProgress(progressState, {
      kills: player.kills, position, won, seconds: matchTime,
      dano: player.damageDealt, tiros: player.shotsFired, acertos: player.shotsHit,
      lootRaro: matchTrack.lootRaro, lootCidade: matchTrack.lootCidade,
      dirigirSeg: matchTrack.dirigirSeg, boss: matchTrack.boss,
    });
    saveShop(shopState);
    savePass(passState);
    saveProgress(progressState);
    saveNatal(natalState);
    updateShopUI();
    updatePassUI();
    updateProgressUI();
    updateNatalUI();
    if (completed.length) {
      setTimeout(() => {
        hud.toast(`🎯 Missão completa: ${completed[0].icone} ${completed[0].nome} — resgate no lobby!`);
        sfx.missionDone();
      }, 900);
    }
    if (serverSave) {
      const now = new Date();
      const dk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
      const wk = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
      const resultData = {
        position, kills: player.kills, won, seconds: Math.round(matchTime),
        dano: Math.round(player.damageDealt), tiros: player.shotsFired, acertos: player.shotsHit,
        lootRaro: matchTrack.lootRaro, lootCidade: matchTrack.lootCidade,
        dirigirSeg: Math.round(matchTrack.dirigirSeg), boss: matchTrack.boss,
        presentes: Math.max(0, natalState.presentes - natalStartPresentes),
        dateKey: dk, weekKey: wk,
      };
      if (net.active) {
        net.resultSent = true;
        online.send({ t: 'result', ...resultData });
      } else if (!online.send({ t: 'soloResult', ...resultData })) {
        try { localStorage.setItem('ilha-pending-result', JSON.stringify(resultData)); } catch { /* ignora */ }
      }
    }
  }
  const acc = player.shotsFired ? Math.round((player.shotsHit / player.shotsFired) * 100) : 0;
  document.getElementById('end-stats').textContent =
    `Eliminações: ${player.kills} · Dano causado: ${Math.round(player.damageDealt)} · Dano recebido: ${Math.round(player.damageTaken || 0)} · Precisão: ${acc}% · Tempo: ${Math.floor(matchTime / 60)}:${String(Math.floor(matchTime % 60)).padStart(2, '0')}` +
    ` · 🪙 +${reward.toLocaleString('pt-BR')} moedas · ⭐ +${xpGain} XP do passe (Nv. ${passLvl})` + (serverSave ? ' · ☁️ backup no servidor' : '');
  if (net.active && online && !net.resultSent && !serverSave) {
    net.resultSent = true;
    online.send({ t: 'result', position, kills: player.kills, won });
  }
  document.getElementById('end-screen').classList.remove('hidden');
  const specBtn = document.getElementById('btn-spectate');
  if (specBtn) {
    const canWatch = !won && ((lastKillerEntity && lastKillerEntity.alive) || aliveCount() > 0);
    specBtn.style.display = canWatch ? '' : 'none';
    specBtn.textContent = lastKillerEntity && lastKillerEntity.alive
      ? `👁️ ASSISTIR ${lastKillerEntity.name}` : '👁️ ASSISTIR A PARTIDA';
  }
  hud.setDrop('', false);
  if (plane && !plane.gone) { plane.gone = true; scene.remove(plane.group); disposeObject(plane.group); }
  hud.hide();
  if (won) {
    sfx.win();
    // 5.2 fogos da vitória ao redor do campeão
    for (let i = 0; i < 3; i++) {
      spawnBurst({ x: player.pos.x + rand(-4, 4), y: player.pos.y + 4 + i * 1.6, z: player.pos.z + rand(-4, 4) },
        [0xffd23f, 0xff2bd6, 0x21e6ff, 0x8dff9a], 30, 5.2, 1.1, 2.6);
    }
  } else sfx.lose();
}

// Volta para o lobby (loja, skins) sem recarregar a página.
function returnToLobby() {
  closeBigMap();
  spectateTarget = null;
  document.body.classList.remove('spectating');
  document.getElementById('spectate-bar')?.classList.add('hidden');
  if (net.active) { online?.leaveRoom(); net.active = false; net.roster = []; }
  exitWaitUI();
  netFrozen = false;
  document.getElementById('conn-lost')?.classList.add('hidden');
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
  updateProgressUI();
}

function aliveCount() {
  let n = player && player.alive ? 1 : 0;
  for (const b of bots) if (b.alive) n++;
  return n;
}

// ---------- Ações do jogador ----------
function currentWeapon(c) { return c.weapons[c.current]; }
// 5.2: arma na mão acompanha a arma atual (jogador, bots e remotos online).
function syncGunModel(c) {
  if (c && c.parts && c.weapons && c.weapons[c.current]) {
    setWeaponModel(c.parts, c.weapons[c.current].id);
  }
}
function weaponDef(c) { return WEAPONS[currentWeapon(c).id]; }
// 3.3: instância de arma com raridade + acessórios por slot.
function mkWeapon(id, rarity = 'comum') {
  return { id, mag: WEAPONS[id].pente, rarity, att: {} };
}
// Stats efetivos (raridade + acessórios) da arma atual de c.
function effDef(c) { const w = currentWeapon(c); return effWeapon(WEAPONS[w.id], w); }
function weaponLabel(w) {
  const def = WEAPONS[w.id];
  const r = RARITIES[rarityOf(w)];
  const att = attachmentIcons(w);
  return `${def.icone} ${def.nome}${rarityOf(w) !== 'comum' ? ' · ' + r.nome : ''}${att ? ' ' + att : ''}`;
}

function startReload(c) {
  const w = currentWeapon(c);
  const def = effDef(c); // 3.3: carregador estendido/coronha contam
  if (c.reloadT > 0 || w.mag >= def.pente || c.reserve[w.id] <= 0) return;
  c.reloadT = def.recarga;
  c.reloadTotal = def.recarga; // 7.0 barra de recarga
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
  if (drivingCar) { // 7.0 buzina no botão de ping enquanto dirige
    if (action === 'ping') { sfx.horn(1, 0); pushSound(player.pos.x, player.pos.z, 'vehicle'); }
    return;
  }
  if (action === 'crouch') {
    // 3.2: agachar correndo = slide; parado/devagar = agachar normal.
    const mv = input.moveVector();
    const g = groundHeight(player.pos, player.pos.y, collidersNear(player.pos.x, player.pos.z, 2));
    if (canSlide({ running: input.running, moving: mv.magnitude, grounded: player.pos.y <= g + 0.05, cooldown: player.slideCd, crouching: player.crouch })) {
      const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
      startSlide(player, -sin * mv.y + cos * mv.x, -cos * mv.y - sin * mv.x);
    } else player.crouch = !player.crouch;
  }
  else if (action === 'grenade') throwGrenade(player);
  else if (action === 'grenadeCycle') cycleGrenade(player);
  else if (action === 'jump') {
    const mv = input.moveVector();
    const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
    tryJump(player, -sin * mv.y + cos * mv.x, -cos * mv.y - sin * mv.x);
  }
  else if (action === 'reload') startReload(player);
  else if (action === 'swap') swapWeapon(player);
  else if (action === 'weapon1') { player.current = 0; player.reloadT = 0; }
  else if (action === 'weapon2' && player.weapons[1]) { player.current = 1; player.reloadT = 0; }
  else if (action === 'barrier') placeBarrier(player, camYaw);
  else if (action === 'heal') startHeal(player);
  else if (action === 'smoke') throwSmoke(player);
  else if (action === 'energy') useEnergy(player);
  else if (action === 'ping') playerPing(); // 3.3
  else if (action === 'inventory') setInventory(!invOpen); // 3.3
  else if (action === 'chat') quickChat(); // 3.3
  else if (action === 'launch') placeLaunchPad(player); // 3.4
  else if (action === 'shieldcell') useShieldCell(player); // 3.4
}

// 3.2: slide — impulso na direção do movimento, corpo baixo, cooldown.
function startSlide(c, dirX, dirZ) {
  const len = Math.hypot(dirX, dirZ);
  if (len < 0.1 || c.slideCd > 0) return false;
  c.slideDirX = dirX / len; c.slideDirZ = dirZ / len;
  c.slideT = SLIDE.duracao;
  c.slideCd = SLIDE.duracao + SLIDE.cooldown;
  c.crouch = true;
  if (c.isPlayer) sfx.slide();
  return true;
}

// 3.2: pulo normal; perto de obstáculo baixo (cerca/caixa/banco) na
// direção do movimento vira vault — sobe e passa por cima correndo.
function tryJump(c, dirX = null, dirZ = null) {
  const g = groundHeight(c.pos, c.pos.y, collidersNear(c.pos.x, c.pos.z, 2));
  if (c.pos.y > g + 0.05 && !(c.coyoteT > 0 && c.velY <= 1)) { // 7.0 coyote
    if (c.isPlayer) { c.jumpBufferT = 0.12; c.jumpBufX = dirX; c.jumpBufZ = dirZ; } // 7.0 buffer
    return;
  }
  c.coyoteT = 0; c.jumpBufferT = 0;
  let dx = dirX, dz = dirZ;
  if (dx === null || Math.hypot(dx, dz) < 0.1) { dx = -Math.sin(c.yaw); dz = -Math.cos(c.yaw); }
  const len = Math.hypot(dx, dz) || 1;
  dx /= len; dz /= len;
  const aheadX = c.pos.x + dx * 1.15, aheadZ = c.pos.z + dz * 1.15;
  const low = collidersNear(aheadX, aheadZ, 1.4).some((col) =>
    !col.floor && !col.barrier && vaultable(col.top, col.bottom || 0, c.pos.y) &&
    aheadX > col.minX - 0.35 && aheadX < col.maxX + 0.35 &&
    aheadZ > col.minZ - 0.35 && aheadZ < col.maxZ + 0.35);
  c.crouch = false; // pular levanta (2.2)
  c.slideT = 0;
  if (low) {
    c.velY = 6.3;
    c.vaultT = 0.42;
    c.vaultDirX = dx; c.vaultDirZ = dz;
    if (c.isPlayer) sfx.vault();
  } else {
    c.velY = 7.8 * (c.isPlayer ? adminFx.jump : 1); // 5.8: pulo proporcional (5.2: dono)
  }
}

function swapWeapon(c) {
  if (c.weapons.length < 2) return;
  c.current = 1 - c.current;
  c.reloadT = 0;
  if (c.isPlayer) hud.toast(weaponLabel(currentWeapon(c)));
}

function startHeal(c) {
  if (c.healT > 0 || c.hp >= PLAYER_HP) return;
  // Kit médico grande cura tudo (prioriza se estiver bem machucado)
  if (c.bigHeals > 0 && (c.hp < 55 || c.heals <= 0)) {
    c.bigHeals--; c.healT = 3.8; c.healTotal = 3.8; c.healAmount = 100; // buff 2.2: kit mais rápido
    if (c.isPlayer) { sfx.heal(); hud.toast('🩺 Kit médico grande… curando tudo!'); }
    return;
  }
  if (c.heals <= 0) {
    if (c.isPlayer) hud.toast('Sem curas! Pegue caixas brancas/vermelhas.');
    return;
  }
  c.heals--;
  c.healT = 2.4; c.healTotal = 2.4;
  c.healAmount = 55; // buff 2.2: cura 45->55 e mais rápida
  if (c.isPlayer) { sfx.heal(); hud.toast('Curando…'); }
}
function useEnergy(c) {
  if (c.energy <= 0) { if (c.isPlayer) hud.toast('Sem energético! Pegue latinhas verdes.'); return; }
  c.energy--;
  c.speedT = 14; // buff 2.2
  if (c.isPlayer) { sfx.pickup(); hud.toast('⚡ Energético! Correndo rápido por 14s'); }
}

// 3.4: trampolim portátil — coloca no chão, quem pisar voa (jogador/bot).
function placeLaunchPad(c) {
  if (!c.alive || c.dropState !== 'landed' || (c.launchpads || 0) <= 0) return false;
  c.launchpads--;
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.75, 0.32, 14),
    new THREE.MeshLambertMaterial({ color: 0x263238, map: getTexture('metal') }));
  base.position.y = 0.16;
  group.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.17, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.36;
  group.add(ring);
  const y = groundHeight(c.pos, c.pos.y, collidersNear(c.pos.x, c.pos.z, 2));
  group.position.set(c.pos.x, y, c.pos.z);
  dynamicGroup.add(group);
  launchPads.push({ x: c.pos.x, z: c.pos.z, y, mesh: group, ring, life: 45, phase: rand(0, 6) });
  if (c.isPlayer) { sfx.pickup(); hud.toast('🌀 Trampolim colocado — pise nele pra voar!'); }
  return true;
}
function updateLaunchPads(dt) {
  for (let i = launchPads.length - 1; i >= 0; i--) {
    const pad = launchPads[i];
    pad.life -= dt;
    pad.phase += dt * 5;
    pad.ring.scale.setScalar(1 + Math.sin(pad.phase) * 0.08);
    if (pad.life <= 0) {
      dynamicGroup.remove(pad.mesh);
      disposeObject(pad.mesh);
      launchPads.splice(i, 1);
      continue;
    }
    for (const c of [player, ...bots]) {
      if (!c.alive || c.dropState !== 'landed' || (c.launchCd || 0) > 0) continue;
      if (Math.abs(c.pos.y - pad.y) > 1.2) continue;
      if (Math.hypot(c.pos.x - pad.x, c.pos.z - pad.z) > 2.1) continue;
      c.velY = pad.fixed ? 21 : 17.5; // pad fixo voa mais alto
      c.launchCd = 1.6;
      spawnParticles({ x: pad.x, y: pad.y + 0.4, z: pad.z }, 0x00e5ff, 12, 2.2, 1.6, 0.7);
      if (c.isPlayer) sfx.launchPad();
    }
  }
  if (player.launchCd > 0) player.launchCd -= dt;
  for (const b of bots) if (b.launchCd > 0) b.launchCd -= dt;
}
// 3.4: célula de escudo — +40 de escudo na hora (teto 100 com colete).
function useShieldCell(c) {
  if (!c.alive || (c.cells || 0) <= 0 || c.shield >= 100) return false;
  c.cells--;
  c.shield = Math.min(100, c.shield + 40);
  spawnParticles({ x: c.pos.x, y: c.pos.y + 1.1, z: c.pos.z }, 0x69f0ae, 10, 1.6, 1.2, 0.6);
  if (c.isPlayer) { sfx.shieldCell(); hud.toast(`🔋 Escudo +40 (agora ${Math.round(c.shield)})`); }
  return true;
}

// 4.1: pads fixos nos POIs + barris explosivos (determinísticos, sem relay)
const FIXED_PADS = [[58, 24], [215, -140], [44, -44], [-180, 180], [320, 240], [-340, -260]];
const BARREL_SPOTS = [[64, 10], [228, -118], [36, -70], [-160, 160], [300, 220], [-320, -240], [120, 320], [-420, 60]];
function spawnFixedProps() {
  for (const [x, z] of FIXED_PADS) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.36, 16),
      new THREE.MeshLambertMaterial({ color: 0x263238, map: getTexture('metal') }));
    base.position.y = 0.18; group.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.2, 8, 22),
      new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.42; group.add(ring);
    group.position.set(x, 0, z);
    dynamicGroup.add(group);
    launchPads.push({ x, z, y: 0, mesh: group, ring, life: Infinity, phase: rand(0, 6), fixed: true });
  }
  for (const [x, z] of BARREL_SPOTS) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.15, 12), // 5.8: barril 1,15 x Ø0,8
      new THREE.MeshStandardMaterial({ color: 0xd62828, map: getTexture('metal'), roughness: 0.45, emissive: 0x550000, emissiveIntensity: 0.35 }));
    mesh.position.set(x, 0.575, z); mesh.castShadow = true;
    dynamicGroup.add(mesh);
    const barrel = { isBarrel: true, x, z, hp: 30, mesh,
      collider: { minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4, minY: 0, maxY: 1.15 } };
    barrel.collider.barrel = barrel;
    explosiveBarrels.push(barrel);
  }
  refreshColliders();
}
function damageBarrel(barrel, amount, attacker = null) {
  barrel.hp -= amount;
  if (barrel.hp > 0) return;
  explosiveBarrels = explosiveBarrels.filter((b) => b !== barrel);
  dynamicGroup.remove(barrel.mesh); disposeObject(barrel.mesh);
  refreshColliders();
  explodeAt({ x: barrel.x, y: 0.6, z: barrel.z }, { dano: 55, explosivo: { raio: 7 } }, attacker);
  // reação em cadeia
  for (const b of [...explosiveBarrels]) {
    if (Math.hypot(b.x - barrel.x, b.z - barrel.z) < 8) damageBarrel(b, 999, attacker);
  }
}
function placeBarrier(c, yaw) {
  if (c.barrierCharges <= 0) {
    if (c.isPlayer) hud.toast('Sem placas de espuma! Pegue as laranjas.');
    return;
  }
  c.barrierCharges--;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const x = c.pos.x + fx * 2.0, z = c.pos.z + fz * 2.0;
  spawnBarrierAt(x, c.pos.y, z, yaw, c.isPlayer ? passState.placa : 0xff7b1c);
  if (net.active && online && (c.isPlayer || net.host)) {
    online.send({ t: 'barrier', x, y: c.pos.y, z, yaw });
  }
  if (c.isPlayer) sfx.barrier();
}
function spawnBarrierAt(x, baseY, z, yaw, color = 0xff7b1c) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 1.65, 0.26), // 5.8: placa 2,4 x 1,65 (cobre agachado)
    new THREE.MeshLambertMaterial({ color, emissive: 0xcc5500, emissiveIntensity: 0.25 }),
  );
  mesh.position.set(x, baseY + 0.825, z);
  mesh.rotation.y = yaw;
  mesh.castShadow = true;
  dynamicGroup.add(mesh);
  // AABB aproximada da placa girada
  const ex = Math.abs(Math.cos(yaw)) * 1.2 + Math.abs(Math.sin(yaw)) * 0.13;
  const ez = Math.abs(Math.sin(yaw)) * 1.2 + Math.abs(Math.cos(yaw)) * 0.13;
  // 3.2: barra de HP flutuante — dá pra ver quanto a placa aguenta.
  const hpBar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffb36b, depthTest: false }));
  hpBar.scale.set(1.9, 0.15, 1);
  hpBar.position.set(x, baseY + 1.88, z);
  dynamicGroup.add(hpBar);
  const barrier = {
    mesh, hpBar, baseColor: color, hp: BARRIER_HP, expires: matchTime + 25,
    collider: { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, top: baseY + 1.65, bottom: baseY },
  };
  barrier.collider.barrier = barrier;
  barriers.push(barrier);
  refreshColliders();
}

// ---------- Granada de fumaça (2.0) ----------
function throwSmoke(c) {
  if (c.smokes <= 0) { if (c.isPlayer) hud.toast('Sem fumaça! Pegue latinhas cinza.'); return; }
  c.smokes--;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const x = c.pos.x + fx * 7, z = c.pos.z + fz * 7;
  spawnSmokeAt(x, c.pos.y, z);
  if (net.active && online && c.isPlayer) online.send({ t: 'smoke', x, y: c.pos.y, z });
  sfx.barrier();
  if (c.isPlayer) hud.toast('💨 Fumaça lançada!');
}
function spawnSmokeAt(x, baseY, z) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(6.5, 14, 10),
    new THREE.MeshLambertMaterial({ color: 0xd7dee6, transparent: true, opacity: 0.82 }),
  );
  mesh.position.set(x, baseY + 3.2, z); // 2.5: respeita telhado/2º andar
  mesh.scale.y = 0.72;
  dynamicGroup.add(mesh);
  smokes.push({ mesh, x, y: baseY + 2.2, z, t: 14 });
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

// ---------- 3.2: granadas frag / flash / incendiária ----------
function cycleGrenade(c) {
  const i = GRENADE_ORDER.indexOf(c.grenadeType);
  for (let k = 1; k <= 3; k++) {
    const next = GRENADE_ORDER[(i + k) % 3];
    if (c.grenades[next] > 0) { c.grenadeType = next; break; }
  }
  if (c.isPlayer) hud.toast(`${GRENADES[c.grenadeType].icone} ${GRENADES[c.grenadeType].nome} ×${c.grenades[c.grenadeType]} (B joga)`);
}
// Joga a granada selecionada. Jogador mira com a câmera; bot mira num alvo.
function throwGrenade(c, target = null) {
  const type = c.grenades[c.grenadeType] > 0 ? c.grenadeType
    : GRENADE_ORDER.find((t) => c.grenades[t] > 0);
  if (!type) {
    if (c.isPlayer) hud.toast('Sem granadas! Pegue 💣✨🔥 no loot.');
    return false;
  }
  c.grenadeType = type;
  c.grenades[type]--;
  c.grenadeCd = 2.6;
  const from = new THREE.Vector3(c.pos.x, c.pos.y + 1.43, c.pos.z); // 5.8.1
  let vel;
  if (c.isPlayer) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    vel = dir.multiplyScalar(17.5);
    vel.y += 4.6;
  } else if (target) {
    const dx = target.pos.x - c.pos.x, dz = target.pos.z - c.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const speed = clamp(d * 0.92, 8, 19);
    vel = new THREE.Vector3((dx / d) * speed, clamp(d * 0.42, 3.5, 8.5), (dz / d) * speed);
  } else {
    vel = new THREE.Vector3(-Math.sin(c.yaw) * 13, 5.5, -Math.cos(c.yaw) * 13);
  }
  spawnGrenadeProjectile(type, from, vel, c);
  if (net.active && online && (c.isPlayer || net.host)) {
    online.send({ t: 'grenade', kind: type, x: from.x, y: from.y, z: from.z, vx: vel.x, vy: vel.y, vz: vel.z, bot: c.isPlayer ? null : c.botIndex });
  }
  if (c.isPlayer) { sfx.throwNade(); hud.toast(`${GRENADES[type].icone} ${GRENADES[type].nome} lançada!`); }
  return true;
}
function spawnGrenadeProjectile(type, from, vel, attacker) {
  const def = GRENADES[type];
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.17, 9, 7),
    new THREE.MeshLambertMaterial({ color: def.cor, emissive: def.cor, emissiveIntensity: 0.35 }));
  mesh.position.copy(from);
  dynamicGroup.add(mesh);
  grenadeProjectiles.push({
    type, mesh, pos: from.clone(), vel: vel.clone(),
    fuse: def.fuse, attacker, spin: rand(6, 11),
  });
}
function updateGrenades(dt) {
  for (let i = grenadeProjectiles.length - 1; i >= 0; i--) {
    const g = grenadeProjectiles[i];
    g.fuse -= dt;
    g.vel.y -= 17.5 * dt;
    g.pos.addScaledVector(g.vel, dt);
    // Quica no chão/telhado e perde força; parede rebate simples.
    const ground = groundHeight(g.pos, g.pos.y, collidersNear(g.pos.x, g.pos.z, 1.5));
    if (g.pos.y < ground + 0.17) {
      g.pos.y = ground + 0.17;
      if (Math.abs(g.vel.y) > 1.4) g.vel.y *= -0.42;
      else g.vel.y = 0;
      g.vel.x *= 0.72; g.vel.z *= 0.72;
    }
    for (const col of collidersNear(g.pos.x, g.pos.z, 1.2)) {
      if (col.floor || col.barrier) continue;
      if (g.pos.x > col.minX && g.pos.x < col.maxX && g.pos.z > col.minZ && g.pos.z < col.maxZ &&
          g.pos.y > (col.bottom || 0) && g.pos.y < col.top) {
        g.vel.x *= -0.45; g.vel.z *= -0.45;
        g.pos.x += g.vel.x * dt * 2; g.pos.z += g.vel.z * dt * 2;
        break;
      }
    }
    g.mesh.position.copy(g.pos);
    g.mesh.rotation.x += g.spin * dt;
    if (g.fuse <= 0) {
      grenadeProjectiles.splice(i, 1);
      dynamicGroup.remove(g.mesh);
      disposeObject(g.mesh);
      detonateGrenade(g);
    }
  }
  // Poças incendiárias: dano por segundo em quem ficar dentro.
  for (let i = firePools.length - 1; i >= 0; i--) {
    const f = firePools[i];
    f.t -= dt;
    if (Math.random() < dt * 22) {
      spawnParticles({ x: f.x + rand(-3.4, 3.4), y: f.y + 0.3, z: f.z + rand(-3.4, 3.4) },
        Math.random() < 0.5 ? 0xff5a1c : 0xffb36b, 2, 0.7, 0.55, 2.6);
    }
    for (const c of [player, ...targetList]) {
      if (!c.alive || c.dropState !== 'landed') continue;
      if (Math.hypot(c.pos.x - f.x, c.pos.z - f.z) < GRENADES.fire.raio && Math.abs(c.pos.y - f.y) < 2.4) {
        damage(c, grenadeDamage('fire', 0) * dt, f.attacker);
      }
    }
    if (f.t <= 0) {
      firePools.splice(i, 1);
      dynamicGroup.remove(f.mesh);
      disposeObject(f.mesh);
    }
  }
}
function detonateGrenade(g) {
  const def = GRENADES[g.type];
  const at = g.pos;
  const dPlayer = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
  const ind = soundIndicator({ dx: at.x - player.pos.x, dz: at.z - player.pos.z, camYaw, kind: 'explosion' });
  if (g.type === 'frag') {
    explodeAt(at, { dano: def.dano, grenade: true, explosivo: { raio: def.raio } }, g.attacker);
    spawnParticles(at, 0xff8c3a, 22, 6.5, 0.6, 4.2);
    spawnParticles(at, 0x555f6a, 12, 3.4, 0.9, 3.0);
    pushSound(at.x, at.z, 'explosion');
  } else if (g.type === 'flash') {
    spawnParticles(at, 0xffffff, 18, 5.5, 0.4, 2.4);
    sfx.flashBang(ind ? ind.strength : 0.25, ind ? ind.pan : 0);
    pushSound(at.x, at.z, 'explosion');
    for (const c of [player, ...bots]) {
      if (!c.alive || c.dropState !== 'landed') continue;
      const d = Math.hypot(c.pos.x - at.x, c.pos.z - at.z);
      if (d > def.raio) continue;
      const eye = { x: c.pos.x, y: c.pos.y + 1.48, z: c.pos.z }; // 5.8.1 olho
      if (!hasLineOfSight(eye, at, collidersAlongSegment(eye, at))) continue;
      // Olhando pra flash cega mais; de costas quase nada.
      const fx = c.isPlayer ? -Math.sin(camYaw) : -Math.sin(c.yaw);
      const fz = c.isPlayer ? -Math.cos(camYaw) : -Math.cos(c.yaw);
      const facing = d > 0.1 ? (fx * (at.x - c.pos.x) + fz * (at.z - c.pos.z)) / d : 1;
      const dur = flashDuration(flashStrength(d, facing));
      if (dur <= 0) continue;
      c.blindT = Math.max(c.blindT || 0, dur);
      if (c.isPlayer) hud.flashBlind(dur);
    }
  } else if (g.type === 'fire') {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(def.raio, 20),
      new THREE.MeshBasicMaterial({ color: 0xff5a1c, transparent: true, opacity: 0.55, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, at.y + 0.06, at.z);
    dynamicGroup.add(mesh);
    firePools.push({ x: at.x, z: at.z, y: at.y, t: def.duracao, attacker: g.attacker, mesh });
    spawnParticles(at, 0xff5a1c, 20, 4.6, 0.7, 3.4);
    sfx.fireNade(ind ? ind.strength : 0.3, ind ? ind.pan : 0);
    pushSound(at.x, at.z, 'explosion');
  }
  void dPlayer;
}

// ---------- Dano e morte ----------
function damage(target, amount, attacker, headshot = false) {
  if (target.isPlayer && adminFx.god) return; // 5.2 invencível do dono
  if (!target.alive || (gameState !== 'playing' && gameState !== 'spectate') || target.dropState !== 'landed') return;
  // 3.0 online: quem aplica o dano é a vítima (humano remoto) ou o host (bot/boss).
  if (net.active && online && target.isRemote) {
    if (attacker && attacker.isPlayer) {
      online.send({ t: 'hit', targetId: target.netId, dmg: Math.round(amount * 10) / 10, head: !!headshot, weapon: currentWeapon(player).id });
      attacker.damageDealt += amount;
      hud.hit(hitmarkerKind({ headshot })); hud.damageNumber(amount, headshot);
      if (headshot) sfx.hitHead(); else sfx.hit();
    } else if (net.host && attacker && !attacker.isPlayer) {
      online.send({ t: 'dmg', targetId: target.netId, dmg: Math.round(amount * 10) / 10, fromName: attacker.name, head: !!headshot });
    }
    return;
  }
  if (net.active && online && !net.host && !target.isPlayer && attacker && attacker.isPlayer) {
    // Não-host atirando em bot/boss: host aplica e devolve no snapshot.
    const idx = target.isBoss ? 1000 + target.bossIndex : target.botIndex;
    online.send({ t: 'botHit', bot: idx, dmg: Math.round(amount * 10) / 10, head: !!headshot });
    attacker.damageDealt += amount;
    hud.hit(hitmarkerKind({ headshot })); hud.damageNumber(amount, headshot);
    if (headshot) sfx.hitHead(); else sfx.hit();
    return;
  }
  // 3.0 ritmo: bot-vs-bot longe do jogador é lento e nem sempre letal,
  // para a partida durar 8-12 min em vez de massacre no 1º minuto.
  if (attacker && !attacker.isPlayer && !attacker.isRemote && !attacker.isBoss &&
      !target.isPlayer && !target.isRemote && !target.isBoss) {
    const dP = Math.min(distXZ(attacker.pos, player.pos), distXZ(target.pos, player.pos));
    const pace = botVsBot({ t: matchTime, alive: aliveCount(), distToPlayer: dP });
    amount *= pace.dmgScale;
    if (!pace.lethal) {
      const afterShield = Math.max(0, amount - target.shield);
      if (target.hp - afterShield <= 0) amount = Math.max(0, target.shield + target.hp - 8);
      if (amount <= 0) return;
    }
  }
  const shieldBefore = target.shield;
  let rest = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, rest);
    target.shield -= absorbed;
    rest -= absorbed;
  }
  target.hp -= rest;
  if (shieldBefore > 0 && target.shield <= 0 && target.alive) { // 7.0 quebra de escudo audível/visível
    spawnBurst({ x: target.pos.x, y: target.pos.y + 1.25, z: target.pos.z }, [0x3fa7ff, 0xbfe3ff], 12, 3.4, 0.5, 2.2);
    if (target.isPlayer) { sfx.shieldBreak(); hud.centerMessage('🛡️ Escudo quebrou!', 1.1); }
    else if (attacker && attacker.isPlayer) sfx.shieldBreak();
  }
  if (attacker) attacker.damageDealt += amount;
  target.damageTaken = (target.damageTaken || 0) + amount;
  const killed = target.hp <= 0;
  if (target.isPlayer) {
    // 3.2: guarda quem/arma p/ tela de morte + arco direcional do dano.
    if (attacker && attacker !== target) {
      lastKiller = {
        name: attacker.name,
        weapon: attacker.weapons ? WEAPONS[currentWeapon(attacker).id].nome : 'explosão',
      };
      if (attacker.pos) lastKillerEntity = attacker; // 5.1 assistir quem matou
      if (attacker.pos) {
        const ind = soundIndicator({
          dx: attacker.pos.x - player.pos.x, dz: attacker.pos.z - player.pos.z, camYaw, kind: 'shot',
        });
        if (ind) hud.damageDirection(ind.angle, Math.min(1, amount / 22));
      }
    } else if (!attacker) {
      lastKiller = { name: 'A zona', weapon: 'zona' };
      lastKillerEntity = null;
    }
    if (matchTime - lastHurtFx > 0.35) {
      // Zona chama damage() todo frame: sem throttle era flash/som contínuo.
      lastHurtFx = matchTime;
      hud.damageFlash(); sfx.hurt();
    }
  }
  if (attacker && attacker.isPlayer && !target.isPlayer) {
    hud.hit(hitmarkerKind({ headshot, killed }));
    hud.damageNumber(amount, headshot, killed);
    if (killed) sfx.hitKill(); else if (headshot) sfx.hitHead(); else sfx.hit();
    spawnParticles(
      { x: target.pos.x, y: target.pos.y + (headshot ? 1.85 : 1.15), z: target.pos.z },
      killed ? 0xff5040 : 0xffd23f, killed ? 14 : 6, 3.0, 0.45, 2.0);
  }
  if (target.hp <= 0) { if (target.isBoss) killBoss(target, attacker); else kill(target, attacker, headshot); }
}


// ---------- 5.1 assistir quem matou (spectate) ----------
function viewPos() { return (gameState === 'spectate' && spectateTarget) ? spectateTarget.pos : player.pos; }
function updateSpectateBar() {
  const el = document.getElementById('spectate-name');
  if (el && spectateTarget) el.textContent = `👁️ Assistindo ${spectateTarget.name} · ${aliveCount()} vivos`;
}
function startSpectate() {
  const target = (lastKillerEntity && lastKillerEntity.alive && lastKillerEntity.pos)
    ? lastKillerEntity
    : bots.find((b) => b.alive && b.dropState === 'landed');
  if (!target) return false;
  spectateTarget = target;
  gameState = 'spectate';
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('spectate-bar')?.classList.remove('hidden');
  document.body.classList.add('spectating');
  hud.show();
  input.active = true; // arrastar gira a câmera ao redor do assassino
  input.firing = false; input.mouseFiring = false;
  camYaw = target.yaw || 0;
  updateSpectateBar();
  hud.centerMessage(`👁️ Assistindo ${target.name}`, 2.2);
  return true;
}
function stopSpectateToEnd() {
  spectateTarget = null;
  gameState = 'ended';
  document.body.classList.remove('spectating');
  document.getElementById('spectate-bar')?.classList.add('hidden');
  document.getElementById('end-screen').classList.remove('hidden');
  hud.hide();
}
// Assassino assistido morreu: segue quem matou ele, ou volta pra tela final.
function spectateOnDeath(dead, attacker) {
  if (gameState !== 'spectate' || spectateTarget !== dead) return;
  if (attacker && attacker.alive && attacker.pos && !attacker.isPlayer) {
    spectateTarget = attacker;
    updateSpectateBar();
    hud.centerMessage(`👁️ Agora assistindo ${attacker.name}`, 2.2);
  } else {
    hud.centerMessage('👁️ Quem você assistia caiu!', 2.2);
    stopSpectateToEnd();
  }
}
function updateSpectate(dt) {
  if (!spectateTarget || !spectateTarget.alive) { stopSpectateToEnd(); return; }
  if (aliveCount() <= 1) {
    hud.centerMessage(`🏆 ${spectateTarget.name} venceu a partida!`, 3);
    stopSpectateToEnd();
    return;
  }
  const look = input.consumeLook();
  camYaw -= look.dx * 0.005;
  camPitch = clamp(camPitch + look.dy * 0.004, -0.15, 0.9);
  const t = spectateTarget;
  if (t.parts?.group) t.parts.group.visible = true;
  const back = 3.9; // 5.8: espectador proporcional
  const goal = new THREE.Vector3(
    t.pos.x + Math.sin(camYaw) * back,
    t.pos.y + 2.0 + camPitch * 1.9,
    t.pos.z + Math.cos(camYaw) * back,
  );
  if (camera.position.distanceTo(goal) > 40) camera.position.copy(goal);
  else camera.position.lerp(goal, 1 - Math.exp(-dt * 10));
  if (camera.position.y < 0.5) camera.position.y = 0.5;
  camera.lookAt(t.pos.x, t.pos.y + 1.3, t.pos.z);
  updateSpectateBar();
}

function kill(target, attacker, headshot = false, fromNet = false) {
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
  spectateOnDeath(target, attacker && attacker !== target ? attacker : null);
  if (attacker && attacker.isPlayer && !target.isPlayer) {
    hud.killConfirm(`☠ Você eliminou ${target.name}${headshot ? ' 🎯 HEADSHOT' : ''} · ${aliveCount()} vivos`);
  }
  if (net.active && online && !fromNet) {
    if (target.isPlayer) {
      online.send({ t: 'death', killerId: attacker?.netId || null, killerName: attacker && attacker !== target ? attacker.name : 'A zona', head: !!headshot });
    } else if (!target.isRemote && net.host) {
      online.send({ t: 'botDeath', bot: target.botIndex, killerName: attacker && attacker !== target ? attacker.name : 'A zona' });
    }
  }
  // 3.3: caixa da morte legível — arma (com raridade), curas e itens do
  // morto em volta da caixa (solo; online o loot é o semeado p/ todos).
  if (!net.active && !target.isPlayer && !target.isBoss) {
    const parts = [];
    const best = target.weapons?.slice().sort((a, b) => weaponValue(b) - weaponValue(a))[0];
    if (best && best.id !== 'pistola') {
      spawnLootItem('arma', target.pos.x + rand(-1.4, 1.4), target.pos.y, target.pos.z + rand(-1.4, 1.4),
        { weaponId: best.id, rarity: rarityOf(best) });
      parts.push(weaponLabel(best));
    }
    if (target.heals > 0) { spawnLootItem('cura', target.pos.x + rand(-1.6, 1.6), target.pos.y, target.pos.z + rand(-1.6, 1.6), { amt: Math.min(2, target.heals) }); parts.push(`${Math.min(2, target.heals)} cura`); }
    if (target.bigHeals > 0) { spawnLootItem('kitmedico', target.pos.x + rand(-1.6, 1.6), target.pos.y, target.pos.z + rand(-1.6, 1.6), {}); parts.push('kit médico'); }
    if (target.barrierCharges >= 2) { spawnLootItem('placa', target.pos.x + rand(-1.6, 1.6), target.pos.y, target.pos.z + rand(-1.6, 1.6), {}); parts.push('placas'); }
    if (target.backpack > 0) { spawnLootItem('mochila', target.pos.x + rand(-1.6, 1.6), target.pos.y, target.pos.z + rand(-1.6, 1.6), { backpackLevel: target.backpack }); parts.push(BACKPACKS[target.backpack].nome); }
    spawnLootItem('caixamorte', target.pos.x, target.pos.y, target.pos.z,
      { label: `Caixa de ${target.name}: ${parts.length ? parts.join(' · ') : 'quase nada'}` });
  }
  if (target.isPlayer) {
    if (attacker && attacker !== target && attacker.pos) lastKillerEntity = attacker;
    endTimer = 1.4;
    hud.centerMessage('💀 Você foi eliminado!', 2.4);
  } else if (player.alive && aliveCount() === 1) {
    endTimer = 1.2;
    hud.centerMessage('🏆 Último de pé!', 2.4);
  }
}

// ---------- 3.3: ping contextual + chat rápido ----------
const PING_GEO = new THREE.ConeGeometry(0.55, 1.5, 4);
function placePing(kind, x, y, z, fromName = null, sendNet = true) {
  if (!PING_KINDS[kind]) kind = 'ir';
  const def = PING_KINDS[kind];
  const mesh = new THREE.Mesh(PING_GEO, new THREE.MeshBasicMaterial({ color: def.cor, transparent: true, opacity: 0.92, depthTest: false }));
  mesh.rotation.x = Math.PI; // ponta pra baixo, flutuando sobre o ponto
  mesh.position.set(x, y + 2.6, z);
  mesh.renderOrder = 5;
  dynamicGroup.add(mesh);
  // Um ping por pessoa: o novo substitui o antigo do mesmo autor.
  for (let i = pings.length - 1; i >= 0; i--) {
    if (pings[i].from === fromName) { dynamicGroup.remove(pings[i].mesh); disposeObject(pings[i].mesh); pings.splice(i, 1); }
  }
  pings.push({ kind, x, y, z, t: matchTime, mesh, from: fromName });
  sfx.ping();
  if (fromName && fromName !== player.name) hud.feed(`${def.icone} ${fromName}: ${def.nome}`);
  if (sendNet && net.active && online) online.send({ t: 'ping', kind, x, y, z });
  // Solo/host: bots próximos reagem de forma plausível ao ping do jogador.
  if (fromName === player.name && (!net.active || net.host)) {
    let reacted = 0;
    for (const bot of bots) {
      if (!bot.alive || bot.isRemote || bot.dropState !== 'landed') continue;
      const d = Math.hypot(bot.pos.x - x, bot.pos.z - z);
      if (kind === 'inimigo' || kind === 'perigo') {
        if (d < 62) { // recua do perigo / procura cobertura
          const ax = bot.pos.x - x, az = bot.pos.z - z, al = Math.hypot(ax, az) || 1;
          bot.target = { x: bot.pos.x + (ax / al) * 20, z: bot.pos.z + (az / al) * 20 };
          bot.afterDoor = null; bot.crouch = true; reacted++;
        }
      } else if (d < 90 && reacted < 3) { // loot/ir: os mais perto vão olhar
        bot.target = { x, z }; bot.afterDoor = null; reacted++;
      }
    }
    return reacted;
  }
  return 0;
}
function updatePings(dt) {
  for (let i = pings.length - 1; i >= 0; i--) {
    const p = pings[i];
    if (matchTime - p.t > PING_TTL) {
      dynamicGroup.remove(p.mesh); disposeObject(p.mesh); pings.splice(i, 1);
      continue;
    }
    p.mesh.position.y = p.y + 2.6 + Math.sin(matchTime * 4 + i) * 0.22;
    p.mesh.rotation.y += dt * 2.6;
    p.mesh.material.opacity = matchTime - p.t > PING_TTL - 1.5 ? 0.45 : 0.92;
  }
}
// Ping do jogador: o que a mira está vendo decide o tipo (inimigo > loot
// raro+ > ponto no chão/parede). Alcance 160 m.
function playerPing() {
  if (!player.alive || player.dropState !== 'landed') return;
  const origin = camera.position.clone();
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const MAXD = 160;
  const rayEnd = origin.clone().addScaledVector(dir, MAXD);
  let bestT = MAXD;
  for (const c of collidersAlongSegment(origin, rayEnd)) {
    const t = rayVsAABB(origin, dir, c, bestT);
    if (t < bestT) bestT = t;
  }
  if (dir.y < -0.001) {
    const tG = -origin.y / dir.y;
    if (tG > 0 && tG < bestT) bestT = tG;
  }
  // Inimigo na mira?
  for (const bot of targetList) {
    if (!bot.alive || bot.dropState !== 'landed') continue;
    const feet = new THREE.Vector3(bot.pos.x, bot.pos.y + 0.18, bot.pos.z);
    const head = new THREE.Vector3(bot.pos.x, bot.pos.y + (bot.isBoss ? 3.6 : 1.72), bot.pos.z); // 5.8.1
    const hit = segmentSegmentClosest(origin, rayEnd, feet, head);
    if (hit.dist < 1.15 && hit.t * MAXD < bestT + 2) {
      placePing('inimigo', bot.pos.x, bot.pos.y, bot.pos.z, player.name);
      hud.toast(`⚔️ Inimigo marcado: ${bot.name}!`);
      return;
    }
  }
  const point = origin.clone().addScaledVector(dir, Math.min(bestT, MAXD));
  // Loot raro+ perto do ponto mirado?
  let lootKind = null;
  for (const item of lootNear(point.x, point.z, 6)) {
    if (!item.taken && rarityScore(item.rarity) >= 1 &&
        Math.hypot(item.pos.x - point.x, item.pos.z - point.z) < 5) { lootKind = item.rarity; break; }
  }
  const kind = pingKindFor({ lootRarity: lootKind });
  placePing(kind, point.x, Math.max(0, point.y), point.z, player.name);
  hud.toast(`${PING_KINDS[kind].icone} ${PING_KINDS[kind].nome}`);
}
let quickChatIdx = 0;
function quickChat(idx = null) {
  const i = idx === null ? (quickChatIdx++ % QUICK_CHAT.length) : idx;
  const phrase = QUICK_CHAT[i];
  if (!phrase) return;
  hud.feed(`💬 ${player.name}: ${phrase}`);
  sfx.ping();
  if (net.active && online) online.send({ t: 'chat', phrase: i });
}

// ---------- 3.3: inventário / mochila ----------
function inventoryCounts(c) {
  return {
    cura: c.heals, kit: c.bigHeals, placa: c.barrierCharges, fumaca: c.smokes,
    energetico: c.energy, granada: c.grenades.frag + c.grenades.flash + c.grenades.fire,
    trampolim: c.launchpads || 0, celula: c.cells || 0,
  };
}
function setInventory(open) {
  invOpen = !!open;
  const panel = document.getElementById('inventory-panel');
  if (!panel) return;
  panel.classList.toggle('hidden', !invOpen);
  if (invOpen) {
    renderInventory();
    if (document.pointerLockElement) document.exitPointerLock?.();
  }
}
function renderInventory() {
  const body = document.getElementById('inventory-body');
  if (!body || !player) return;
  const caps = backpackCaps(player.backpack);
  const counts = inventoryCounts(player);
  const rows = [
    ['cura', '🧰 Cura', counts.cura, caps.cura],
    ['kitmedico', '🩺 Kit médico grande', counts.kit, caps.kit],
    ['placa', '🟧 Placas de espuma', counts.placa, caps.placa],
    ['fumaca', '💨 Fumaça', counts.fumaca, caps.fumaca],
    ['energetico', '⚡ Energético', counts.energetico, caps.energetico],
    ['granadafrag', `💣 Granadas (frag ${player.grenades.frag} · flash ${player.grenades.flash} · fogo ${player.grenades.fire})`, counts.granada, caps.granada],
    ['trampolim', '🌀 Trampolim (L coloca)', counts.trampolim, caps.trampolim],
    ['celula', '🔋 Célula de escudo (U usa)', counts.celula, caps.celula],
  ];
  const weaponsHtml = player.weapons.map((w, i) => {
    const r = RARITIES[rarityOf(w)];
    const atts = Object.values(w.att || {}).filter(Boolean)
      .map((id) => `${ATTACHMENTS[id].icone} ${ATTACHMENTS[id].nome}`).join(' · ') || 'sem acessórios';
    return `<div class="inv-weapon" style="border-color:${r.corCss}"><b style="color:${r.corCss}">${i + 1}. ${weaponLabel(w)}</b><small>${atts} · pente ${w.mag}/${effWeapon(WEAPONS[w.id], w).pente} · reserva ${player.reserve[w.id]}</small></div>`;
  }).join('');
  body.innerHTML = `
    <div class="inv-head">🎒 ${BACKPACKS[player.backpack].nome} <small>(capacidade dos itens abaixo)</small></div>
    ${weaponsHtml}
    ${rows.map(([kind, label, n, cap]) => `
      <div class="inv-row"><span>${label}</span><b>${n}/${cap}</b>
      <button type="button" class="inv-drop" data-drop="${kind}" ${n <= 0 ? 'disabled' : ''}>Dropar</button></div>`).join('')}
    <div class="inv-chat">${QUICK_CHAT.map((p, i) => `<button type="button" class="inv-chat-btn" data-chat="${i}">${p}</button>`).join('')}</div>
    <p class="panel-tip">P = ping contextual · I = inventário · Y = chat rápido. Auto-loot nos Ajustes do lobby.</p>`;
  body.querySelectorAll('[data-drop]').forEach((btn) => {
    btn.addEventListener('click', () => { dropItem(btn.dataset.drop); renderInventory(); });
  });
  body.querySelectorAll('[data-chat]').forEach((btn) => {
    btn.addEventListener('click', () => quickChat(parseInt(btn.dataset.chat, 10)));
  });
}
// Dropar 1 unidade no chão (vira loot normal, com raridade comum).
function dropItem(kind) {
  if (!player.alive || player.dropState !== 'landed') return false;
  let amt = 1;
  if (kind === 'cura') { if (player.heals <= 0) return false; player.heals--; }
  else if (kind === 'kitmedico') { if (player.bigHeals <= 0) return false; player.bigHeals--; }
  else if (kind === 'placa') { if (player.barrierCharges <= 0) return false; amt = Math.min(2, player.barrierCharges); player.barrierCharges -= amt; }
  else if (kind === 'fumaca') { if (player.smokes <= 0) return false; player.smokes--; }
  else if (kind === 'energetico') { if (player.energy <= 0) return false; player.energy--; }
  else if (kind === 'trampolim') { if ((player.launchpads || 0) <= 0) return false; player.launchpads--; }
  else if (kind === 'celula') { if ((player.cells || 0) <= 0) return false; player.cells--; }
  else if (kind === 'granadafrag') {
    const g = ['frag', 'flash', 'fire'].find((k) => player.grenades[k] > 0);
    if (!g) return false;
    player.grenades[g]--;
    kind = g === 'frag' ? 'granadafrag' : g === 'flash' ? 'granadaflash' : 'granadafire';
  } else return false;
  spawnLootItem(kind, player.pos.x + rand(-1.2, 1.2), player.pos.y, player.pos.z + rand(-1.2, 1.2), { amt: kind === 'placa' ? amt / 2 : amt }); // placa no chão vale 2 cargas
  hud.toast('Item dropado no chão');
  return true;
}

// ---------- Tiros ----------
function gunTip(c) {
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
  return new THREE.Vector3(c.pos.x + fx * 0.6, c.pos.y + 1.19 - 0.39 * (c.crouchT || 0), c.pos.z + fz * 0.6); // 5.8.1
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
  spawnBurst(point, [0xff8c3a, 0xffd23f, 0x555f6a], 24, 6.5, 0.65, 4.2); // 5.2
  sfx.explosion();
  let acertou = false;
  for (const c of [player, ...targetList]) {
    if (!c.alive || c.dropState !== 'landed') continue;
    const d = Math.hypot(c.pos.x - point.x, (c.pos.y + 1) - point.y, c.pos.z - point.z);
    if (d > raio) continue;
    const base = def.grenade ? grenadeDamage('frag', d)
      : def.dano * clamp(1 - d / (raio * 1.25), 0.25, 1);
    const factor = c.isPlayer && attacker && !attacker.isPlayer ? 0.45 : 1;
    damage(c, base * factor, attacker);
    if (attacker && attacker.isPlayer && !c.isPlayer) acertou = true;
  }
  for (const b of barriers.slice()) {
    const cx = (b.collider.minX + b.collider.maxX) / 2;
    const cz = (b.collider.minZ + b.collider.maxZ) / 2;
    if (Math.hypot(cx - point.x, cz - point.z) < raio) damageBarrier(b, def.dano, attacker);
  }
  if (acertou) hud.hit();
}

function playerShoot() {
  const w = currentWeapon(player);
  const def = effDef(player); // 3.3: raridade/acessórios no dano/dispersão/silêncio
  if (player.reloadT > 0 || player.fireCd > 0) return;
  if (w.mag <= 0) { sfx.dryFire(); startReload(player); player.fireCd = 0.3; return; } // 7.0 clique seco
  w.mag--;
  // Carrega o resto do cooldown: cadência real mesmo em FPS baixo.
  player.fireCd = Math.max(player.fireCd, -def.cadencia) + def.cadencia;
  player.healT = 0;
  player.recoilT = 0.14;
  player.bloom = Math.min(1, (player.bloom || 0) + 0.16); // 7.0 dispersão dinâmica
  player.shotsFired++;
  // 3.2 juice: coice de câmera por arma, flash do cano e cápsula ejetada.
  recoilKick = Math.min(0.055, recoilKick + (def.dano >= 40 ? 0.045 : def.projeteis ? 0.04 : 0.016) * (w.att?.grip ? 0.65 : 1)); // grip = menos coice
  spawnMuzzle(gunTip(player), def.cor);
  ejectShell(player);
  sfx.shotFor(w.id);
  if (!def.silenciosa) shotsOnMap.push({ x: player.pos.x, z: player.pos.z, t: matchTime });

  const origin = camera.position.clone();
  const pellets = def.projeteis || 1;
  let lastHitPoint = null;
  for (let i = 0; i < pellets; i++) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const moveSpread = 1 + clamp(Math.hypot(player.velX || 0, player.velZ || 0) / 7, 0, 1) * 0.55 * (1 - adsT)
      + (player.pos.y > 0.4 ? 0.7 : 0);
    const disp = def.dispersao * (1 - 0.68 * adsT) * (player.crouchT > 0.5 ? CROUCH_SPREAD_MULT : 1) * (player.blindT > 0 ? 3.2 : 1)
      * (1 + (player.bloom || 0) * 1.5 * (1 - 0.72 * adsT)) * moveSpread; // 7.0 bloom/movimento/ar; ADS parado = precisão de antes
    dir.x += rand(-disp, disp);
    dir.y += rand(-disp, disp);
    dir.z += rand(-disp, disp);
    dir.normalize();

    let bestT = def.alcance;
    let hitBot = null, hitHead = false, hitBarrier = null;
    const rayEnd = origin.clone().addScaledVector(dir, def.alcance);
    for (const c of collidersAlongSegment(origin, rayEnd)) {
      const t = rayVsAABB(origin, dir, c, bestT);
      if (t < bestT) { bestT = t; hitBot = null; hitBarrier = c.barrier || c.barrel || null; }
    }
    if (dir.y < -0.001) {
      const tGround = -origin.y / dir.y;
      if (tGround > 0 && tGround < bestT) { bestT = tGround; hitBot = null; hitBarrier = null; }
    }
    // 2.2: acerto no corpo INTEIRO (cápsula pés->cabeça), bots e bosses.
    for (const bot of targetList) {
      if (!bot.alive || bot.dropState !== 'landed') continue;
      const topY = bot.isBoss ? BOSS_HEIGHT - 0.25 : 1.72 - 0.51 * (bot.crouchT || 0); // 5.8.1: cápsula p/ 1,94 m
      const feet = new THREE.Vector3(bot.pos.x, bot.pos.y + 0.15, bot.pos.z);
      const head = new THREE.Vector3(bot.pos.x, bot.pos.y + topY, bot.pos.z);
      const hit = segmentSegmentClosest(origin, rayEnd, feet, head);
      const radius = bot.isBoss ? 1.23 : 0.54; // 5.8.1: raio da hitbox
      const tDist = hit.t * def.alcance;
      if (hit.dist < radius && tDist < bestT && tDist > 0.5) {
        bestT = tDist;
        hitBot = bot;
        hitBarrier = null;
        hitHead = !bot.isBoss && hit.pointB.y > bot.pos.y + 1.38 - 0.51 * (bot.crouchT || 0); // 5.8.1: headshot
      }
    }
    const hitPoint = origin.clone().addScaledVector(dir, bestT);
    lastHitPoint = hitPoint;
    spawnTracer(gunTip(player), hitPoint, def.cor);
    // Impacto: faísca na parede/chão/placa (no corpo vai no damage()).
    if (!hitBot && bestT < def.alcance) {
      spawnParticles(hitPoint, hitBarrier ? 0xff7b1c : 0xd8cfc0, 5, 2.6, 0.38, 1.8);
    }
    if (hitBot) player.shotsHit = Math.min(player.shotsFired, player.shotsHit + (i === 0 ? 1 : 0));
    if (def.explosivo) {
      explodeAt(hitPoint, def, player);
    } else if (hitBot) {
      const falloff = clamp(1 - Math.max(0, bestT - 35) / 140, 0.55, 1);
      damage(hitBot, def.dano * falloff * (hitHead ? HEADSHOT_MULT : 1), player, hitHead);
    } else if (hitBarrier?.isBarrel) {
      damageBarrel(hitBarrier, def.dano, player);
    } else if (hitBarrier) {
      damageBarrier(hitBarrier, def.dano, player);
    }
  }
  if (net.active && online && lastHitPoint) {
    online.send({ t: 'shot', to: [lastHitPoint.x, lastHitPoint.y, lastHitPoint.z], weapon: w.id });
  }
  if (w.mag === 0) startReload(player);
}

function removeBarrier(barrier) {
  dynamicGroup.remove(barrier.mesh);
  disposeObject(barrier.mesh);
  if (barrier.hpBar) { dynamicGroup.remove(barrier.hpBar); disposeObject(barrier.hpBar); }
  barriers = barriers.filter((b) => b !== barrier);
  refreshColliders();
}
// 3.2: dano na placa atualiza HP visível/tinta; destruída solta partículas.
function damageBarrier(barrier, amount, attacker = null) {
  const r = barrierHit(barrier, amount);
  barrier.hp = r.hp;
  const tint = barrierTint(r.frac);
  barrier.mesh.material.color.setRGB(tint.r, tint.g, tint.b);
  barrier.mesh.material.emissiveIntensity = 0.25 * r.frac;
  if (barrier.hpBar) {
    barrier.hpBar.scale.x = 1.9 * r.frac;
    barrier.hpBar.material.color.setHex(r.frac > 0.45 ? 0xffb36b : 0xff4030);
  }
  if (attacker && attacker.isPlayer) { hud.hit('barrier'); sfx.hitBarrier(); }
  if (r.destroyed) {
    spawnParticles(barrier.mesh.position, 0xff7b1c, 16, 4.2, 0.6, 2.6);
    removeBarrier(barrier);
    if (attacker && attacker.isPlayer) hud.toast('🟧 Placa destruída!');
  }
  return r.destroyed;
}

function botShoot(bot, enemy) {
  const w = currentWeapon(bot);
  const def = effDef(bot); // 3.3: bot também se beneficia de raridade/acessório
  if (w.mag <= 0) { startReload(bot); return; }
  w.mag--;
  bot.fireCd = def.cadencia * rand(1.05, 1.45) / Math.min(1.18, bot.skill?.aimMult || 1);
  bot.recoilT = 0.14;
  const d = distXZ(bot.pos, enemy.pos);
  // 3.1: rajadas por contexto (pacing.firePlan). Longe do jogador, bot vs
  // bot atira rajadas curtas e silenciosas com pausas longas — acaba o
  // barulho de tiro o tempo todo sem mudar o ritmo de mortes (botVsBot).
  const plan = firePlan({
    distToPlayer: distXZ(bot.pos, player.pos),
    enemyIsPlayer: !!enemy.isPlayer, isBoss: !!enemy.isBoss,
    aggression: bot.skill?.aggression ?? 0.5,
  });
  bot.burstLeft = (bot.burstLeft || 0) - 1;
  if (bot.burstLeft <= 0) {
    bot.burstLeft = Math.round(rand(plan.burst[0], plan.burst[1]));
    bot.burstPause = rand(plan.pause[0], plan.pause[1]);
  }
  if (plan.audible && !def.silenciosa) {
    // 3.2: volume/pan pela posição real + ícone direcional (perto só).
    const ind = soundIndicator({ dx: bot.pos.x - player.pos.x, dz: bot.pos.z - player.pos.z, camYaw, kind: 'shot' });
    if (ind) {
      sfx.shotFar(plan.soundGain * clamp(1 - ind.dist / 110, 0.2, 1), ind.pan);
      pushSound(bot.pos.x, bot.pos.z, 'shot');
    }
    shotsOnMap.push({ x: bot.pos.x, z: bot.pos.z, t: matchTime });
  }
  if (plan.tracer && d < 90) spawnMuzzle(gunTip(bot), def.cor);

  const chest = new THREE.Vector3(enemy.pos.x, enemy.pos.y + (enemy.isBoss ? 2.2 : 1.00 - 0.37 * (enemy.crouchT || 0)), enemy.pos.z); // 5.8.1
  // 3.1: mira de pro (reação/consistência), teto anti-aimbot por distância.
  let hitChance = (0.60 - d / 165) * (bot.skill?.aimMult || 1);
  if (enemy.isPlayer && input.moveVector().magnitude > 0.4) hitChance -= 0.14;
  if (enemy.isPlayer && input.running) hitChance -= 0.09;
  if (enemy.crouchT > 0.5) hitChance -= 0.12; // agachado = alvo menor (2.2)
  if (enemy.slideT > 0) hitChance -= 0.13; // 3.2: deslizando é difícil acertar
  if (bot.blindT > 0) hitChance *= 0.22; // 3.2: flashbang cegou o bot
  if (w.att?.grip) hitChance += 0.04; // 3.3: grip
  if (w.att?.mira) hitChance += 0.03; // 3.3: mira
  if (enemy.state === 'cover') hitChance -= 0.07;
  hitChance = clamp(hitChance, 0.08, d < 18 ? 0.58 : 0.50);

  if (net.active && online && net.host) {
    online.send({ t: 'shot', bot: bot.botIndex, to: [chest.x, chest.y, chest.z], weapon: w.id });
  }
  if (Math.random() < hitChance) {
    if (plan.tracer) spawnTracer(gunTip(bot), chest, def.cor || 0xffb37a);
    if (def.explosivo) {
      explodeAt(chest, def, bot);
    } else {
      // 3.1 TTK justo: bot acerta mais, mas cada tiro no jogador dói menos.
      const factor = enemy.isPlayer ? (['besta', 'pesado', 'sniper', 'dupla', 'dmr'].includes(w.id) ? 0.42 : 0.50) : 0.92; // 3.4 armas pesadas
      const head = !enemy.isBoss && Math.random() < (bot.skill?.nome === 'elite' ? 0.10 : bot.skill?.nome === 'veterano' ? 0.06 : 0.03);
      const dmg = def.dano * factor * rand(0.88, 1.12) * (head ? HEADSHOT_MULT : 1);
      damage(enemy, dmg, bot, head);
    }
  } else {
    const miss = chest.clone();
    miss.x += rand(-1.6, 1.6); miss.y += rand(-0.5, 1.1); miss.z += rand(-1.6, 1.6);
    if (plan.tracer) spawnTracer(gunTip(bot), miss, def.cor || 0xffb37a);
    if (def.explosivo) explodeAt(miss, def, bot);
  }
  if (w.mag === 0) startReload(bot);
}

// ---------- Loot ----------
// 3.3: valor comparável de uma instância de arma (tier + raridade + acessórios).
function weaponValue(w) {
  if (!w) return -1;
  return WEAPONS[w.id].nivel * 10 + rarityScore(w.rarity) * 3 +
    Object.values(w.att || {}).filter(Boolean).length * 2;
}
function fullToast(c) {
  if (!c.isPlayer) return;
  if (matchTime - (c._fullT || -9) < 2.5) return;
  c._fullT = matchTime;
  hud.toast('🎒 Mochila cheia! Pegue uma mochila maior ou drope algo (I)');
}
// Soma respeitando o teto da mochila; retorna quanto coube.
function addCapped(c, kind, current, amt) {
  const add = Math.min(amt, roomFor(c.backpack || 0, kind, current));
  return Math.max(0, add);
}
function tryPickup(c, item) {
  const rarity = rarityOf(item);
  const rName = rarity !== 'comum' ? ` (${RARITIES[rarity].nome})` : '';
  if (item.type === 'caixamorte') return false; // só o conteúdo em volta pega
  if (item.type === 'presente') { // 3.5 evento: só jogador, conta salvo
    if (!c.isPlayer) return false;
    const faltam = addPresents(natalState, item.amt || 1);
    saveNatal(natalState);
    sfx.present();
    hud.toast(faltam > 0
      ? `🎁 Presente coletado! ${Math.min(natalState.presentes, PRESENT_GOAL)}/${PRESENT_GOAL} — faltam ${faltam}`
      : '🎁 100 presentes! Resgate a skin 🎅 no painel 🎄 Natal (libera dia 20/12)!');
    updateNatalUI();
    return true;
  }
  if (item.type === 'armaouro') {
    // 👑 Ultra mega rara: sempre pega (substitui a atual se preciso).
    // 3.3: vem lendária e com grip + carregador estendido de fábrica.
    const id = item.weaponId;
    const gold = mkWeapon(id, 'lendario');
    gold.att = { grip: 'grip', carregador: 'carregador' };
    gold.mag = effWeapon(WEAPONS[id], gold).pente;
    if (c.weapons.some((w) => w.id === id)) {
      c.reserve[id] += WEAPONS[id].pente * 2;
    } else if (c.weapons.length < 2) {
      c.weapons.push(gold);
      c.current = c.weapons.length - 1;
    } else {
      if (!net.active) { const old = c.weapons[c.current]; spawnLootItem('arma', c.pos.x + 1.1, c.pos.y, c.pos.z + 0.6, { weaponId: old.id, rarity: rarityOf(old) }); }
      c.weapons[c.current] = gold;
    }
    c.reserve[id] += WEAPONS[id].pente;
    if (c.isPlayer) hud.toast(`👑 Pegou a ${WEAPONS[id].nome} LENDÁRIA ULTRA MEGA RARA!`);
  } else if (item.type === 'arma') {
    const id = item.weaponId;
    const fresh = mkWeapon(id, rarity);
    const sameIdx = c.weapons.findIndex((w) => w.id === id);
    if (sameIdx >= 0) {
      // Mesma arma: só troca se a do chão for melhor (raridade); senão munição.
      if (weaponValue(fresh) > weaponValue(c.weapons[sameIdx])) {
        fresh.att = c.weapons[sameIdx].att || {}; // acessórios migram
        fresh.mag = Math.max(fresh.mag, c.weapons[sameIdx].mag);
        c.weapons[sameIdx] = fresh;
        c.current = sameIdx;
        if (c.isPlayer) hud.toast(`⬆️ ${weaponLabel(fresh)} — upgrade de raridade!`);
      } else {
        const add = addCapped(c, 'municao', c.reserve[id], WEAPONS[id].pente);
        if (add <= 0) { fullToast(c); return false; }
        c.reserve[id] += add;
        if (c.isPlayer) hud.toast(`+${add} de munição (${WEAPONS[id].nome})`);
      }
    } else if (c.weapons.length < 2) {
      c.weapons.push(fresh);
      c.current = c.weapons.length - 1;
      if (c.isPlayer) hud.toast(`Pegou: ${weaponLabel(fresh)}`);
    } else {
      // Substitui o slot mais fraco se a nova valer mais (tier+raridade).
      const weak = weaponValue(c.weapons[0]) <= weaponValue(c.weapons[1]) ? 0 : 1;
      if (weaponValue(fresh) > weaponValue(c.weapons[weak])) {
        if (!net.active) { const old = c.weapons[weak]; spawnLootItem('arma', c.pos.x + 1.1, c.pos.y, c.pos.z + 0.6, { weaponId: old.id, rarity: rarityOf(old) }); } // 7.0 arma trocada cai no chão (solo)
        c.weapons[weak] = fresh;
        c.current = weak;
        c.weaponUpgrades = (c.weaponUpgrades || 0) + 1;
        if (c.isPlayer) hud.toast(`Pegou: ${weaponLabel(fresh)}`);
      } else return false; // já tem armas melhores; deixa no chão
    }
  } else if (item.type === 'acessorio') {
    const att = ATTACHMENTS[item.attId];
    if (!att) return false;
    // Encaixa automático: arma atual primeiro, depois a outra.
    const order = [c.current, 1 - c.current].filter((i) => c.weapons[i]);
    let fitted = null;
    for (const i of order) {
      const w = c.weapons[i];
      if (attachmentFits(item.attId, w.id) && attachmentBetter(item.attId, w.att?.[att.slot])) {
        w.att = w.att || {};
        w.att[att.slot] = item.attId;
        fitted = w;
        break;
      }
    }
    if (!fitted) {
      if (c.isPlayer && matchTime - (c._fullT || -9) > 2.5) {
        c._fullT = matchTime;
        hud.toast(`${att.icone} ${att.nome} não encaixa/melhor nas suas armas`);
      }
      return false;
    }
    if (c.isPlayer) hud.toast(`${att.icone} ${att.nome}${rName} encaixado em ${WEAPONS[fitted.id].nome}!`);
  } else if (item.type === 'mochila') {
    if ((item.backpackLevel || 0) <= (c.backpack || 0)) return false;
    c.backpack = item.backpackLevel;
    if (c.isPlayer) hud.toast(`🎒 ${BACKPACKS[c.backpack].nome}${rName}! Capacidade maior`);
  } else if (item.type === 'municao') {
    const id = currentWeapon(c).id;
    const add = addCapped(c, 'municao', c.reserve[id], 45);
    if (add <= 0) { fullToast(c); return false; }
    c.reserve[id] += add;
    if (c.isPlayer) hud.toast(`+${add} de munição${rName}`);
  } else if (item.type === 'municaogrande') {
    let total = 0;
    for (const id of Object.keys(c.reserve)) {
      const add = addCapped(c, 'municao', c.reserve[id], WEAPONS[id].pente);
      c.reserve[id] += add; total += add;
    }
    if (total <= 0) { fullToast(c); return false; }
    if (c.isPlayer) hud.toast('🧰 Caixa de munição grande! Todas as armas abastecidas');
  } else if (item.type === 'kitmedico') {
    const add = addCapped(c, 'kit', c.bigHeals, item.amt || 1);
    if (add <= 0) { fullToast(c); return false; }
    c.bigHeals += add;
    if (c.isPlayer) hud.toast(`+${add} kit médico grande (H cura tudo)`);
  } else if (item.type === 'energetico') {
    const add = addCapped(c, 'energetico', c.energy, item.amt || 1);
    if (add <= 0) { fullToast(c); return false; }
    c.energy += add;
    if (c.isPlayer) hud.toast(`+${add} energético (T para correr rápido)`);
  } else if (item.type === 'cura') {
    const add = addCapped(c, 'cura', c.heals, item.amt || 1);
    if (add <= 0) { fullToast(c); return false; }
    c.heals += add;
    if (c.isPlayer) hud.toast(`+${add} cura${rName} (H para usar)`);
  } else if (item.type === 'placa') {
    const add = addCapped(c, 'placa', c.barrierCharges, (item.amt || 1) * 2);
    if (add <= 0) { fullToast(c); return false; }
    c.barrierCharges += add;
    if (c.isPlayer) hud.toast(`+${add} placas de espuma (F)`);
  } else if (item.type === 'fumaca') {
    const add = addCapped(c, 'fumaca', c.smokes, item.amt || 1);
    if (add <= 0) { fullToast(c); return false; }
    c.smokes += add;
    if (c.isPlayer) hud.toast(`+${add} granada de fumaça (G)`);
  } else if (item.type === 'granadafrag' || item.type === 'granadaflash' || item.type === 'granadafire') {
    const kind = item.type === 'granadafrag' ? 'frag' : item.type === 'granadaflash' ? 'flash' : 'fire';
    const total = c.grenades.frag + c.grenades.flash + c.grenades.fire;
    const add = addCapped(c, 'granada', total, item.amt || 1);
    if (add <= 0) { fullToast(c); return false; }
    c.grenades[kind] += add;
    if (c.grenades[c.grenadeType] <= 0) c.grenadeType = kind;
    if (c.isPlayer) hud.toast(`${GRENADES[kind].icone} +${add} ${GRENADES[kind].nome} (B joga · N troca)`);
  } else if (item.type === 'colete') {
    if (c.shield >= VEST_SHIELD) return false;
    c.shield = VEST_SHIELD;
    if (c.isPlayer) hud.toast(`Colete equipado (+60 de escudo)${rName}`);
  } else if (item.type === 'trampolim') { // 3.4 launch pad portátil
    const add = addCapped(c, 'trampolim', c.launchpads || 0, item.amt || 1);
    if (add <= 0) { fullToast(c); return false; }
    c.launchpads = (c.launchpads || 0) + add;
    if (c.isPlayer) hud.toast(`🌀 +${add} trampolim (L ou botão 🌀 coloca no chão e voa!)`);
  } else if (item.type === 'celula') { // 3.4 célula de escudo
    const add = addCapped(c, 'celula', c.cells || 0, item.amt || 1);
    if (add <= 0) { fullToast(c); return false; }
    c.cells = (c.cells || 0) + add;
    if (c.isPlayer) hud.toast(`🔋 +${add} célula de escudo (U = +40 de escudo)`);
  } else return false;
  c.lootPicked = (c.lootPicked || 0) + 1;
  if (c.isPlayer) {
    // 3.4: contadores de missão + som especial de lendário
    if (item.rarity && item.rarity !== 'comum') matchTrack.lootRaro++;
    if (item.cidade) matchTrack.lootCidade++;
    if (item.rarity === 'lendario') {
      sfx.legendary();
      spawnBurst({ x: c.pos.x, y: c.pos.y + 1.3, z: c.pos.z }, [0xffd23f, 0xfff3b0, 0xff8c2e], 30, 3.6, 0.9, 3.4); // 5.2
    } else sfx.pickup();
  }
  return true;
}
// 3.3: o item é upgrade de verdade p/ c? (auto-loot melhor/manual)
function isUpgradeFor(c, item) {
  if (item.type === 'armaouro' || item.type === 'presente') return true;
  if (item.type === 'mochila') return (item.backpackLevel || 0) > (c.backpack || 0);
  if (item.type === 'acessorio') {
    const att = ATTACHMENTS[item.attId];
    return !!att && c.weapons.some((w) => attachmentFits(item.attId, w.id) &&
      attachmentBetter(item.attId, w.att?.[att.slot]));
  }
  if (item.type === 'arma') {
    const fresh = mkWeapon(item.weaponId, rarityOf(item));
    if (c.weapons.length < 2 && !c.weapons.some((w) => w.id === item.weaponId)) return true;
    return c.weapons.some((w) => weaponValue(fresh) > weaponValue(w));
  }
  if (item.type === 'colete') return c.shield < VEST_SHIELD;
  return false;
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
    item.mesh.position.y = (item.baseY || 0.50) + Math.sin(item.phase) * 0.12;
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
          if (Math.hypot(c.pos.x - item.pos.x, c.pos.z - item.pos.z) < 1.85 && Math.abs(c.pos.y - ((item.baseY || 0.50) - 0.50)) < 2.2) {
            if (item.type === 'caixamorte') {
              if (c.isPlayer && item.label && matchTime - (c._boxT || -9) > 4) {
                c._boxT = matchTime;
                hud.toast(`📦 ${item.label}`);
              }
              continue;
            }
            // 3.3: auto-loot configurável (só jogador; bot loota pela IA).
            if (c.isPlayer && !autoLootAccept(autoLootMode, {
              type: item.type, rarity: item.rarity, isUpgrade: isUpgradeFor(c, item),
            })) continue;
            if (tryPickup(c, item)) {
              item.taken = true;
              item.mesh.visible = false;
              if (net.active && online && item.id !== undefined && (c.isPlayer || net.host)) {
                online.send({ t: 'loot', id: item.id });
              }
            }
          }
        }
      }
    }
  };
  tryFor(player);
  // Online não-host: bots/remotos não coletam localmente (host manda o evento).
  if (!net.active || net.host) {
    lootBotParity = 1 - lootBotParity;
    for (let i = lootBotParity; i < bots.length; i += 2) {
      if (!bots[i].isRemote) tryFor(bots[i]);
    }
  }
}

// ---------- Airdrop (caixa de suprimentos) ----------
function spawnAirdrop() {
  // 3.0 online: ponto semeado igual p/ todos; solo sorteia perto da zona.
  if (net.active && airdropPoints.length) {
    const pt = airdropPoints.shift();
    return spawnAirdropAt(pt.x, pt.z);
  }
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
  spawnAirdropAt(x, z);
}
function spawnAirdropAt(x, z) {
  const group = new THREE.Group();
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 1.6, 1.95),
    new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xaa7700, emissiveIntensity: 0.45, roughness: 0.45 }),
  );
  crate.castShadow = true;
  group.add(crate);
  const chute = new THREE.Mesh(
    new THREE.ConeGeometry(2.1, 1.1, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xff7b1c, side: THREE.DoubleSide, roughness: 0.6 }),
  );
  chute.position.y = 2.4;
  group.add(chute);
  // 4.0: feixe de luz do airdrop (vê de longe onde vai cair)
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, 70, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff8c2e, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.y = 34;
  group.add(beam);
  group.position.set(x, 65, z);
  dynamicGroup.add(group);
  airdrops.push({ group, chute, x, z, y: 65, landed: false, taken: false, id: 'air' + airdrops.length });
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
      // 4.0: rastro de fumaça laranja enquanto cai
      if (Math.random() < dt * 22) {
        spawnParticles({ x: drop.x, y: drop.y + 1.6, z: drop.z }, 0xff8c2e, 2, 1.2, 0.9, 0.4);
      }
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
      if (!c.alive || c.isRemote || c.dropState !== 'landed') continue;
      if (net.active && !net.host && !c.isPlayer) continue;
      if (Math.hypot(c.pos.x - drop.x, c.pos.z - drop.z) < 2.4) {
        drop.taken = true;
        drop.group.visible = false;
        if (net.active && online) online.send({ t: 'loot', id: drop.id });
        const id = choice(['sniper', 'pesado', 'granadas', 'rifle', 'besta', 'plasma', 'giratoria', 'dmr', 'dupla']); // 3.4
        // 3.3: airdrop = raridade alta + acessório encaixado + mochila Nv.2+.
        const dropWeapon = mkWeapon(id, rollRarity(Math.random(), 'airdrop'));
        const attId = choice(ATTACHMENT_IDS.filter((a) => attachmentFits(a, id)));
        if (attId) dropWeapon.att[ATTACHMENTS[attId].slot] = attId;
        dropWeapon.mag = effWeapon(WEAPONS[id], dropWeapon).pente;
        if (!c.weapons.some((w) => w.id === id)) {
          if (c.weapons.length < 2) c.weapons.push(dropWeapon);
          else c.weapons[c.current] = dropWeapon;
          c.current = c.weapons.findIndex((w) => w.id === id);
        } else {
          const i = c.weapons.findIndex((w) => w.id === id);
          if (weaponValue(dropWeapon) > weaponValue(c.weapons[i])) c.weapons[i] = dropWeapon;
        }
        c.reserve[id] += WEAPONS[id].pente * 2;
        c.heals += addCapped(c, 'cura', c.heals, 2);
        c.bigHeals += addCapped(c, 'kit', c.bigHeals, 1);
        c.energy += addCapped(c, 'energetico', c.energy, 1);
        for (const g of ['frag', 'flash', 'fire']) {
          const total = c.grenades.frag + c.grenades.flash + c.grenades.fire;
          c.grenades[g] += addCapped(c, 'granada', total, 1);
        }
        for (const wid of Object.keys(c.reserve)) c.reserve[wid] += addCapped(c, 'municao', c.reserve[wid], WEAPONS[wid].pente);
        c.barrierCharges += addCapped(c, 'placa', c.barrierCharges, 3);
        c.launchpads = (c.launchpads || 0) + addCapped(c, 'trampolim', c.launchpads || 0, 1); // 3.4
        c.cells = (c.cells || 0) + addCapped(c, 'celula', c.cells || 0, 1);
        if (c.backpack < 2) c.backpack = 2;
        c.shield = 60;
        if (c.isPlayer) {
          hud.toast(`📦 Airdrop: ${weaponLabel(dropWeapon)} + curas + placas + colete + mochila!`);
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
  if (adminFx.zonePaused) { // 5.2 dono pausou a zona
    zoneMesh.position.x = zone.x; zoneMesh.position.z = zone.z;
    zoneMesh.scale.set(zone.r, 1, zone.r);
    return;
  }
  const phase = ZONE_PHASES[zone.phase];
  const prevTimer = zone.timer;
  zone.timer -= dt;
  if (zone.mode === 'espera' && prevTimer > 10 && zone.timer <= 10 && zone.phase < ZONE_PHASES.length - 1
      && player.dropState === 'landed') sfx.zoneWarn(); // 7.0 aviso 10 s antes
  if (zone.mode === 'espera' && zone.timer <= 0 && zone.phase < ZONE_PHASES.length - 1) {
    zone.mode = 'encolhendo';
    zone.timer = phase.encolhe;
    zone.fromX = zone.x; zone.fromZ = zone.z; zone.fromR = zone.r;
    const maxOff = Math.max(0, zone.r - phase.raio) * 0.75;
    const a = mrand(0, Math.PI * 2), off = mrand(0, maxOff);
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
    if (!c.alive || c.isRemote || c.dropState !== 'landed') continue;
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
  const distC = Math.hypot(player.pos.x - zone.x, player.pos.z - zone.z);
  const edge = Math.round(Math.abs(zone.r - distC));
  // 7.0 seta pra borda segura mais próxima (relativa à câmera)
  const angToCenter = Math.atan2(-(zone.x - player.pos.x), -(zone.z - player.pos.z));
  let rel = angToCenter - camYaw;
  rel = ((rel + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const arrow = ['⬆️', '↗️', '➡️', '↘️', '⬇️', '↙️', '⬅️', '↖️'][Math.round(((rel + Math.PI) / (Math.PI / 4))) % 8];
  if (distC > zone.r) return { text: `⚠️ FORA DA ZONA! ${arrow} ${edge}m`, warn: true };
  if (zone.mode === 'encolhendo') return { text: `Zona encolhendo… ${mm} · borda ${edge}m`, warn: true };
  if (zone.phase >= ZONE_PHASES.length - 1) return { text: 'Zona final!', warn: true };
  return { text: `Zona encolhe em ${mm} · borda ${edge}m`, warn: zone.timer <= 10 };
}

// ---------- Movimento comum ----------
function moveCombatant(c, dirX, dirZ, speed, dt) {
  syncGunModel(c); // 5.2
  // 3.2 slide: direção travada e velocidade decaindo por cima do input.
  if (c.slideT > 0) {
    c.slideT -= dt;
    dirX = c.slideDirX; dirZ = c.slideDirZ;
    speed = slideSpeed(Math.max(0, c.slideT));
    c.crouch = true;
    if (c.slideT <= 0) c.crouch = false;
    if (Math.random() < dt * 18) {
      spawnParticles({ x: c.pos.x, y: c.pos.y + 0.15, z: c.pos.z }, 0xcbb590, 1, 1.2, 0.4, 1.0);
    }
  }
  const len = Math.hypot(dirX, dirZ);
  let moving = 0;
  if (c.isPlayer && c.slideT <= 0 && c.vaultT <= 0) {
    // 7.0 inércia leve: acelera/freia suave sem mudar a velocidade máxima
    const wantX = len > 0.01 ? (dirX / len) * speed : 0;
    const wantZ = len > 0.01 ? (dirZ / len) * speed : 0;
    const groundedNow = c.pos.y <= groundHeight(c.pos, c.pos.y, collidersNear(c.pos.x, c.pos.z, 2)) + 0.08;
    const k = 1 - Math.exp(-dt * (groundedNow ? 11 : 3.2));
    c.velX = (c.velX || 0) + (wantX - (c.velX || 0)) * k;
    c.velZ = (c.velZ || 0) + (wantZ - (c.velZ || 0)) * k;
    c.pos.x += c.velX * dt;
    c.pos.z += c.velZ * dt;
    moving = Math.hypot(c.velX, c.velZ);
    if (moving < 0.25 && len <= 0.01) moving = 0;
  } else if (len > 0.01) {
    c.pos.x += (dirX / len) * speed * dt;
    c.pos.z += (dirZ / len) * speed * dt;
    moving = speed;
    if (c.isPlayer) { c.velX = (dirX / len) * speed; c.velZ = (dirZ / len) * speed; }
  }
  // 3.2 vault: empurrão pra frente enquanto passa por cima do obstáculo.
  if (c.vaultT > 0) {
    c.vaultT -= dt;
    c.pos.x += c.vaultDirX * 5.4 * dt;
    c.pos.z += c.vaultDirZ * 5.4 * dt;
    moving = Math.max(moving, 5.4);
  }
  // 3.2: passos de bot perto viram som direcional + ícone (acessibilidade).
  if (!c.isPlayer && moving > 2.5 && c.pos.y <= groundHeight(c.pos, c.pos.y, collidersNear(c.pos.x, c.pos.z, 1)) + 0.1) {
    c.stepAcc = (c.stepAcc || 0) + moving * dt;
    if (c.stepAcc > 3.4) {
      c.stepAcc = 0;
      const ind = soundIndicator({ dx: c.pos.x - player.pos.x, dz: c.pos.z - player.pos.z, camYaw, kind: 'step' });
      if (ind) { sfx.step(ind.strength, ind.pan); pushSound(c.pos.x, c.pos.z, 'step'); }
    }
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
  resolveCollisions(c.pos, 0.39, c.pos.y, nearColliders, bodyH - 0.2); // 5.8.1: raio de colisão
  // Gravidade / chão
  const g = groundHeight(c.pos, c.pos.y, nearColliders);
  const fallSpeed = c.velY;
  const wasAir = c.pos.y > g + 0.12;
  c.velY -= 23 * dt;
  c.pos.y += c.velY * dt;
  if (c.pos.y <= g) {
    c.pos.y = g; c.velY = 0;
    if (c.isPlayer && wasAir && fallSpeed < -5.5) { // 7.0 pouso com dip + poeira
      c.landDipT = 0.18;
      spawnParticles({ x: c.pos.x, y: c.pos.y + 0.12, z: c.pos.z }, currentMap === 'neon' ? 0xff2fd6 : 0xcbb590, 8, 2.2, 0.45, 0.9);
    }
  }
  // 7.0 coyote time: pular logo depois de sair da borda ainda vale
  if (c.pos.y <= g + 0.08) c.coyoteT = 0.12;
  else if (c.coyoteT > 0) c.coyoteT -= dt;
  // 7.0 poeira de passo do jogador correndo
  if (c.isPlayer && moving > 5.4 && c.pos.y <= g + 0.08) {
    c.stepDustAcc = (c.stepDustAcc || 0) + moving * dt;
    if (c.stepDustAcc > 3.1) {
      c.stepDustAcc = 0;
      spawnParticles({ x: c.pos.x, y: c.pos.y + 0.1, z: c.pos.z }, currentMap === 'neon' ? 0x22d3ee : 0xcbb590, 2, 0.9, 0.4, 0.7);
    }
  }
  // Visual
  c.walkPhase += dt * (moving > 0 ? moving * 1.7 : 0);
  const detailedOn = !!(c.parts.detailed && c.parts.detailed.active); // 5.7
  const bob = !detailedOn && moving > 0 ? Math.abs(Math.sin(c.walkPhase)) * 0.09 : 0; // 2.3: balanço de corrida (animação já balança)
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
    // 5.7: com modelo detalhado quem abaixa é a animação crouch, sem esmagar.
    c.parts.group.scale.y = c.parts.baseScale * (detailedOn ? 1 : 1 - 0.34 * c.crouchT);
  }
  if (c.slideT > 0 && !airborne) {
    // Pose de slide: pernas pra frente, tronco inclinado pra trás.
    c.parts.legL.rotation.x = -1.35;
    c.parts.legR.rotation.x = -1.1;
    c.parts.torso.rotation.x = -0.42;
  } else if (c.crouchT > 0.03 && !airborne) {
    c.parts.legL.rotation.x = -1.15 * c.crouchT;
    c.parts.legR.rotation.x = 0.85 * c.crouchT;
    c.parts.torso.rotation.x = 0.38 * c.crouchT;
  } else if (c.parts.torso) {
    c.parts.torso.rotation.x = 0;
  }
  if (c.parts.torso) c.parts.torso.rotation.z = -(c.leanT || 0) * 0.20; // lean
  if (c.isPlayer && c.parts.gun && !detailedOn) {
    const aimK = adsT;
    c.parts.gun.position.set(0.42 - 0.3 * aimK, 1.36 + 0.16 * aimK, -0.58 - 0.12 * aimK);
    c.parts.armL.rotation.x = c.parts.armL.rotation.x * (1 - aimK) + (-1.15) * aimK;
  }
  // 5.7: animação do modelo detalhado conforme o estado.
  if (detailedOn) {
    let mode = 'idle';
    if (airborne || c.dropState === 'falling' || c.dropState === 'chute') mode = 'jump';
    else if (c.slideT > 0 || c.crouchT > 0.5) mode = 'crouch';
    else if (c.recoilT > 0.02) mode = 'fire';
    else if (c.isPlayer && adsT > 0.35) mode = 'aim';
    else if (moving > 0.5) mode = 'run';
    updateDetailed(c.parts, dt, mode, moving);
  }
  if (!c.isPlayer) {
    // Longe demais nem desenha o boneco (49 bots x 7 peças = muito draw call);
    // sombra só de quem está perto.
    const dPlayer = distXZ(c.pos, viewPos());
    c.parts.group.visible = c.alive && dPlayer < 210;
    // 3.2 LOD: detalhe do personagem só até 48 m.
    const wantDetail = dPlayer < 48;
    if (!detailedOn && c.parts.detailOn !== wantDetail && c.parts.detailParts) {
      c.parts.detailOn = wantDetail;
      for (const part of c.parts.detailParts) part.visible = wantDetail;
    }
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
      const need = effWeapon(WEAPONS[w.id], w).pente - w.mag; // 3.3
      const take = Math.min(need, c.reserve[w.id]);
      w.mag += take;
      c.reserve[w.id] -= take;
    }
  }
  if (c.speedT > 0) c.speedT -= dt;
  if (c.grenadeCd > 0) c.grenadeCd -= dt;
  if (c.slideCd > 0) c.slideCd -= dt;
  if (c.blindT > 0) c.blindT -= dt;
  if (c.bloom > 0) c.bloom = Math.max(0, c.bloom - dt * 2.4); // 7.0
  if (c.healT > 0) {
    c.healT -= dt;
    if (c.healT <= 0) c.hp = Math.min(PLAYER_HP, c.hp + (c.healAmount || 45));
  }
}

// ---------- Bots ----------
function botThink(bot) {
  // 3.0: alvo por pontuação (perto + fraco + linha de visão), não só o mais
  // perto; decisão estratégica via pacing.shouldEngage; estados loot/rotate/
  // cover/heal/engage/retreat.
  let best = null, bestScore = Infinity, bestD = Infinity, nearby = 0;
  const eye = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.39, bot.pos.z); // 5.8.1 olho do bot
  const consider = (c) => {
    if (!c.alive || c === bot || c.dropState !== 'landed') return;
    const d = distXZ(bot.pos, c.pos);
    if (d < 48 && !c.isBoss) nearby++;
    if (d > 98) return; // 3.1: bot pro percebe a luta mais longe
    const chest = new THREE.Vector3(c.pos.x, c.pos.y + (c.isBoss ? 2.2 : 1.06), c.pos.z); // 5.8.1
    if (!hasLineOfSight(eye, chest, collidersAlongSegment(eye, chest)) || smokeBlocks(eye, chest)) return;
    const score = d - (100 - Math.min(100, c.hp)) * 0.28 + (c.isBoss ? 46 : 0) + (c.isPlayer || c.isRemote ? -4 : 0);
    if (score < bestScore) { bestScore = score; best = c; bestD = d; }
  };
  consider(player);
  for (const c of bots) consider(c);
  for (const b of bosses) if (b.alive) consider(b);

  const prevEnemy = bot.enemy;
  bot.enemy = null;
  let decision = 'avoid';
  if (best) {
    decision = shouldEngage({
      botHp: bot.hp, enemyHp: best.isBoss ? 100 : best.hp, dist: bestD,
      weaponTier: weaponDef(bot).nivel, matchT: matchTime,
      nearbyEnemies: Math.max(0, nearby - 1), isBoss: !!best.isBoss,
      aggression: bot.skill?.aggression ?? 0.5,
    });
    // 3.1: bot vs bot longe do jogador só encara de perto (confrontos
    // espaçados/estratégicos); na reta final vale tudo de novo.
    if (decision === 'engage' && !best.isPlayer && !best.isBoss && aliveCount() > 12 &&
        distXZ(bot.pos, player.pos) > 160 && bestD > 55) {
      decision = 'avoid';
    }
    // 5.6 respiro entre brigas bot-vs-bot: quando a briga anterior contra
    // bot acabou (alvo trocou/morreu/desengajou), o bot loota/rotaciona/
    // cura por alguns segundos antes de aceitar outra briga contra bot.
    // A MESMA briga em andamento não é interrompida (prevEnemy === best);
    // jogador/boss nunca esperam (decisão acima intacta).
    if (prevEnemy && prevEnemy !== best && !prevEnemy.isPlayer && !prevEnemy.isBoss && !prevEnemy.isRemote) {
      bot.nextBotEngageAt = matchTime + botFightCooldown({
        aggression: bot.skill?.aggression ?? 0.5,
        distToPlayer: distXZ(bot.pos, player.pos), alive: aliveCount(),
      });
    }
    if (decision === 'engage' && !best.isPlayer && !best.isBoss && !best.isRemote &&
        prevEnemy !== best && matchTime < (bot.nextBotEngageAt || 0)) {
      decision = 'avoid';
    }
    bot.lastSeen = { x: best.pos.x, z: best.pos.z };
    bot.lastSeenT = matchTime;
    if (decision === 'engage') {
      bot.enemy = best;
      if (prevEnemy !== best) {
        // Tempo de reação por habilidade: veterano atira antes, novato demora.
        const [rMin, rMax] = bot.skill?.react || [0.35, 0.7];
        bot.reactT = rand(rMin, rMax);
      }
    } else {
      bot.avoidTarget = best; // sabe onde está o perigo p/ recuar/evitar
    }
  }

  const distZone = Math.hypot(bot.pos.x - zone.x, bot.pos.z - zone.z);
  const outsideZone = distZone > zone.r * 0.94;
  const needsLoot = weaponDef(bot).nivel < 3 || bot.shield < VEST_SHIELD || bot.backpack < 2 ||
    bot.heals + bot.bigHeals < 2 || currentWeapon(bot).mag + bot.reserve[currentWeapon(bot).id] < 24;
  // Rotação cedo: se está longe da zona e ela vai fechar, sai antes.
  const rotateEarly = distZone > zone.r * 0.82 && (zone.mode === 'encolhendo' || zone.timer < 45);
  // Estado estratégico (3.1 pro: loota, cura, cobre, recua, rotaciona cedo)
  if (decision === 'retreat' && best) bot.state = 'retreat';
  else if (bot.hp < 55 && bot.heals + bot.bigHeals > 0 && (!bot.enemy || bestD > 38)) bot.state = 'heal';
  else if (bot.enemy && (bot.hp < 68 || currentWeapon(bot).mag === 0)) bot.state = 'cover';
  else if (bot.enemy) bot.state = 'engage';
  else if (outsideZone || rotateEarly) bot.state = 'rotate';
  else if (bot.hearTarget && matchTime < bot.hearUntil) bot.state = 'investigate'; // 7.0 ouviu tiro
  else if (needsLoot && matchTime < 240) bot.state = 'loot';
  else bot.state = 'rotate';

  equipBestWeapon(bot, bot.enemy ? bestD : 30);
  if (bot.state === 'heal' && bot.healT <= 0) { startHeal(bot); bot.itemsUsed++; }
  if ((bot.state === 'cover' || bot.state === 'retreat') && bot.barrierCharges > 0 && bot.barrierCd <= 0) {
    placeBarrier(bot, bot.yaw);
    bot.barrierCd = 14; bot.itemsUsed++;
  }
  if (bot.state === 'retreat' && bot.smokes > 0 && bot.smokeCd <= 0) {
    bot.smokes--; bot.smokeCd = 20; bot.itemsUsed++;
    spawnSmokeAt(bot.pos.x, bot.pos.y, bot.pos.z);
    if (net.active && online && net.host) online.send({ t: 'smoke', x: bot.pos.x, y: bot.pos.y, z: bot.pos.z });
  }
  if ((outsideZone || rotateEarly) && bot.energy > 0 && bot.speedT <= 0 && distZone > zone.r * 0.75) {
    useEnergy(bot); bot.itemsUsed++;
  }
  // 3.4: bot usa célula de escudo em cobertura e trampolim pra fugir/
  // rotacionar (coloca e pisa — o voo é o mesmo do jogador).
  if ((bot.state === 'cover' || bot.state === 'heal') && (bot.cells || 0) > 0 && bot.shield < 55) {
    if (useShieldCell(bot)) bot.itemsUsed++;
  }
  if ((bot.state === 'retreat' || (outsideZone && distZone > zone.r + 55)) &&
      (bot.launchpads || 0) > 0 && (bot.launchCd || 0) <= 0 && bot.pos.y < 1.2) {
    if (placeLaunchPad(bot)) { bot.itemsUsed++; bot.launchCd = 0.01; }
  }
  // 3.2: bot usa utilitário — frag/incendiária em quem está em cobertura,
  // flash pra fugir. Às vezes, não toda hora (cooldown + distância).
  if (bot.grenadeCd <= 0 && best && bestD > 13 && bestD < 38 && bot.blindT <= 0) {
    const enemyCover = best.state === 'cover' || bot.state === 'cover';
    if (decision === 'retreat' && bot.grenades.flash > 0) {
      bot.grenadeType = 'flash';
      if (throwGrenade(bot, best)) bot.itemsUsed++;
    } else if (enemyCover && bot.grenades.fire > 0 && Math.random() < 0.6) {
      bot.grenadeType = 'fire';
      if (throwGrenade(bot, best)) bot.itemsUsed++;
    } else if (bot.grenades.frag > 0 && (enemyCover || best.hp > 55) && Math.random() < 0.55) {
      bot.grenadeType = 'frag';
      if (throwGrenade(bot, best)) bot.itemsUsed++;
    }
  }
  bot.crouch = bot.state === 'cover' || (bot.state === 'heal' && !!bot.enemy);
  if (currentWeapon(bot).mag === 0) startReload(bot);

  // 7.0: bot ouve tiro perto (<=58 m) e investiga o ponto com erro,
  // sem mirar instantâneo; teto de tempo p/ não virar enxame.
  if (!bot.enemy && !outsideZone && matchTime > (bot.nextHearAt || 0)) {
    for (let i = shotsOnMap.length - 1; i >= 0; i--) {
      const sh = shotsOnMap[i];
      if (matchTime - sh.t > 2.5) break;
      const dSh = Math.hypot(sh.x - bot.pos.x, sh.z - bot.pos.z);
      if (dSh > 14 && dSh < 58) {
        bot.hearTarget = { x: sh.x + rand(-9, 9), z: sh.z + rand(-9, 9) };
        bot.hearUntil = matchTime + 7;
        bot.nextHearAt = matchTime + 16;
        if (bot.state === 'loot' || bot.state === 'rotate') bot.state = 'investigate';
        break;
      }
    }
  }
  // Destino conforme o estado
  if (bot.state === 'investigate' && bot.hearTarget && !outsideZone) {
    bot.target = bot.hearTarget;
    if (Math.hypot(bot.pos.x - bot.target.x, bot.pos.z - bot.target.z) < 7) {
      bot.hearTarget = null; bot.state = 'rotate'; bot.target = null;
    }
  } else if (outsideZone || bot.state === 'rotate') {
    if (!bot.target || Math.hypot(bot.pos.x - bot.target.x, bot.pos.z - bot.target.z) < 6 || outsideZone) {
      // Posiciona perto da borda interna da zona (estratégia de rotação),
      // não no centro onde todo mundo se encontra.
      const a = Math.atan2(bot.pos.z - zone.z, bot.pos.x - zone.x) + rand(-0.55, 0.55);
      const rr = Math.min(zone.r * rand(0.5, 0.82), 735);
      bot.target = { x: zone.x + Math.cos(a) * rr, z: zone.z + Math.sin(a) * rr };
      const tr = Math.hypot(bot.target.x, bot.target.z);
      if (tr > 742) { bot.target.x *= 742 / tr; bot.target.z *= 742 / tr; }
      bot.afterDoor = null;
    }
  } else if (bot.state === 'loot' || !bot.target ||
      Math.hypot(bot.pos.x - bot.target.x, bot.pos.z - bot.target.z) < 4 || Math.random() < 0.2) {
    const lootAround = lootNear(bot.pos.x, bot.pos.z, 135)
      .filter((i) => !i.taken && (i.baseY || 0.50) < 1.3 && Math.hypot(i.pos.x - bot.pos.x, i.pos.z - bot.pos.z) < 135)
      .filter((i) => lootValue(bot, i) > 0);
    if (lootAround.length) {
      // 3.1: valor por metro — pega arma melhor/colete/cura de verdade,
      // entra na casa pela porta e não atravessa o mapa por munição.
      const score = (i) => lootValue(bot, i) - Math.hypot(i.pos.x - bot.pos.x, i.pos.z - bot.pos.z) * 0.55;
      lootAround.sort((x, y) => score(y) - score(x));
      const item = lootAround[0];
      const door = item.inside ? nearestHouseDoor(item.pos.x, item.pos.z) : null;
      if (door) {
        bot.target = { x: door.x, z: door.z };
        bot.afterDoor = { x: item.pos.x, z: item.pos.z };
      } else {
        bot.target = { x: item.pos.x, z: item.pos.z };
        bot.afterDoor = null;
      }
    } else if (!bot.target) {
      const a = rand(0, Math.PI * 2), rr = rand(0, zone.r * 0.8);
      bot.target = { x: zone.x + Math.cos(a) * rr, z: zone.z + Math.sin(a) * rr };
    }
  }
}
function lootValue(bot, item) {
  if (item.type === 'armaouro') return 130;
  if (item.type === 'caixamorte') return 0;
  if (item.type === 'mochila') return (item.backpackLevel || 0) > (bot.backpack || 0) ? 72 : 0; // 3.3
  if (item.type === 'acessorio') return isUpgradeFor(bot, item) ? 56 + rarityScore(item.rarity) * 6 : 0; // 3.3
  if (item.type === 'arma') {
    const lvl = WEAPONS[item.weaponId]?.nivel || 1;
    const fresh = mkWeapon(item.weaponId, rarityOf(item));
    const same = bot.weapons.find((w) => w.id === item.weaponId);
    if (same) return weaponValue(fresh) > weaponValue(same) ? 66 + rarityScore(item.rarity) * 9
      : bot.reserve[item.weaponId] < 30 ? 26 : 0;
    const weakVal = Math.min(...bot.weapons.map(weaponValue));
    return bot.weapons.length < 2 ? 58 + lvl * 10 + rarityScore(item.rarity) * 9
      : (weaponValue(fresh) > weakVal ? 52 + lvl * 12 + rarityScore(item.rarity) * 9 : 0);
  }
  if (item.type === 'colete') return bot.shield < VEST_SHIELD ? 78 : 0;
  if (item.type === 'kitmedico') return roomFor(bot.backpack, 'kit', bot.bigHeals) <= 0 ? 0 : bot.bigHeals < 2 ? 62 : 18;
  if (item.type === 'cura') return roomFor(bot.backpack, 'cura', bot.heals) <= 0 ? 0 : bot.hp < 75 ? 66 : bot.heals < 3 ? 42 : 8;
  if (item.type === 'placa') return roomFor(bot.backpack, 'placa', bot.barrierCharges) <= 0 ? 0 : bot.barrierCharges < 4 ? 34 : 8;
  if (item.type === 'fumaca') return roomFor(bot.backpack, 'fumaca', bot.smokes) <= 0 ? 0 : bot.smokes < 2 ? 32 : 8;
  if (item.type === 'energetico') return roomFor(bot.backpack, 'energetico', bot.energy) <= 0 ? 0 : bot.energy < 2 ? 30 : 8;
  if (item.type.startsWith('granada')) {
    const total = bot.grenades.frag + bot.grenades.flash + bot.grenades.fire;
    return roomFor(bot.backpack, 'granada', total) <= 0 ? 0 : total < 3 ? 40 : 10;
  }
  if (item.type === 'trampolim') return roomFor(bot.backpack, 'trampolim', bot.launchpads || 0) <= 0 ? 0 : (bot.launchpads || 0) < 1 ? 44 : 12;
  if (item.type === 'celula') return roomFor(bot.backpack, 'celula', bot.cells || 0) <= 0 ? 0 : bot.shield < VEST_SHIELD ? 52 : 16;
  if (item.type === 'municaogrande') return 38;
  if (item.type === 'municao') {
    const w = currentWeapon(bot);
    return w.mag + bot.reserve[w.id] < 36 ? 40 : 6;
  }
  return 10;
}

// 3.1: bot equipa a arma certa pra distância (longe = tier/alcance,
// perto = cadência/escopeta/sub), sem trocar no meio da recarga.
function equipBestWeapon(bot, enemyDist = 30) {
  if (bot.weapons.length < 2 || bot.reloadT > 0) return;
  let bestIdx = bot.current, bestScore = -Infinity;
  bot.weapons.forEach((w, i) => {
    const d = WEAPONS[w.id];
    let score = d.nivel * 18 + Math.min(30, d.alcance * 0.12) + rarityScore(w.rarity) * 7 + Object.values(w.att || {}).filter(Boolean).length * 4; // 3.3
    if (enemyDist > 55) score += d.alcance * 0.22 + (d.mira || 1) * 8;
    if (enemyDist < 18) score += (1 / Math.max(0.05, d.cadencia)) * 0.55 + (d.projeteis || 0) * 7;
    if (w.mag === 0) score -= 45;
    if (score > bestScore) { bestScore = score; bestIdx = i; }
  });
  if (bestIdx !== bot.current) { bot.current = bestIdx; bot.fireCd = Math.max(bot.fireCd, 0.22); }
}


function updateBot(bot, dt) {
  if (!bot.alive) return;
  if (bot.dropState === 'plane') return; // ainda no avião
  if (bot.dropState !== 'landed') {
    // Caindo: mira no ponto de pouso sorteado na rota.
    const t = bot.dropTarget || { x: bot.pos.x, z: bot.pos.z };
    const dx = t.x - bot.pos.x, dz = t.z - bot.pos.z;
    const d = Math.hypot(dx, dz);
    const maxSpeed = bot.dropState === 'chute' ? 16 : 34;
    const want = d > 3 ? Math.min(maxSpeed, d * 0.55) : 0;
    bot.yaw = Math.atan2(-dx, -dz);
    updateDropPhysics(bot, dt, d > 0.1 ? (dx / d) * want : 0, d > 0.1 ? (dz / d) * want : 0);
    return;
  }
  tickTimers(bot, dt);
  if (bot.barrierCd > 0) bot.barrierCd -= dt;
  if (bot.smokeCd > 0) bot.smokeCd -= dt;
  bot.thinkT -= dt;
  if (bot.thinkT <= 0) {
    bot.thinkT = rand(0.18, 0.34);
    const detourTarget = bot.detour ? bot.target : null;
    botThink(bot);
    if (detourTarget) bot.target = detourTarget; // 5.3 desvio anti-preso manda até contornar
  }

  let dirX = 0, dirZ = 0, speed = 4.6;
  const enemy = bot.enemy && bot.enemy.alive && bot.enemy.dropState === 'landed' ? bot.enemy : null;
  if (bot.reactT > 0) bot.reactT -= dt;

  if (bot.state === 'retreat' && bot.avoidTarget && bot.avoidTarget.alive) {
    // Recua do perigo em direção à zona, sem virar as costas totalmente.
    const t = bot.avoidTarget;
    const dx = bot.pos.x - t.pos.x, dz = bot.pos.z - t.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const zx = zone.x - bot.pos.x, zz = zone.z - bot.pos.z;
    const zd = Math.hypot(zx, zz) || 1;
    dirX = dx / d + (zx / zd) * 0.55;
    dirZ = dz / d + (zz / zd) * 0.55;
    bot.yaw = Math.atan2(-(t.pos.x - bot.pos.x), -(t.pos.z - bot.pos.z));
    speed = 6.1;
    if (d > 55) { bot.state = 'heal'; bot.avoidTarget = null; }
  } else if (bot.healT > 0) {
    speed = 1.2;
  } else if (enemy) {
    const d = distXZ(bot.pos, enemy.pos);
    bot.yaw = Math.atan2(-(enemy.pos.x - bot.pos.x), -(enemy.pos.z - bot.pos.z));
    // Mantém distância de combate e gira em volta (strafe)
    bot.strafeT -= dt;
    if (bot.strafeT <= 0) { bot.strafeT = rand(0.8, 2); bot.strafeDir = Math.random() < 0.5 ? -1 : 1; }
    const toX = (enemy.pos.x - bot.pos.x) / (d || 1);
    const toZ = (enemy.pos.z - bot.pos.z) / (d || 1);
    const cover = bot.state === 'cover';
    const wid = currentWeapon(bot).id;
    const pref = wid === 'escopeta' || wid === 'sub' || wid === 'giratoria' ? 14
      : wid === 'sniper' || wid === 'besta' || wid === 'ourosniper' ? 52 : 27;
    const radial = d > pref + 7 ? 1 : d < pref - 7 ? -0.75 : 0;
    // Peek: em cobertura alterna agachado escondido / strafe pra atirar.
    bot.peekT -= dt;
    if (bot.peekT <= 0) { bot.peekT = rand(0.7, 1.5); bot.strafeDir *= -1; }
    const peekOut = !cover || bot.peekT > 0.45;
    bot.crouch = cover && !peekOut;
    dirX = toX * radial + (-toZ) * bot.strafeDir * (cover ? (peekOut ? 0.85 : 0.12) : 0.9);
    dirZ = toZ * radial + toX * bot.strafeDir * (cover ? (peekOut ? 0.85 : 0.12) : 0.9);
    speed = cover ? 3.6 : 5.3;
    if (d < 16 && (bot.skill?.nome === 'elite' || bot.skill?.nome === 'veterano') && Math.random() < dt * 0.35) tryJump(bot, toX, toZ);
    // 3.2: veterano/elite desliza de lado na troca de tiro.
    if (d < 24 && bot.slideCd <= 0 && (bot.skill?.nome === 'elite' || bot.skill?.nome === 'veterano') && Math.random() < dt * 0.22) {
      startSlide(bot, -toZ * bot.strafeDir, toX * bot.strafeDir);
    }
    if (bot.reactT <= 0 && bot.fireCd <= 0 && bot.burstPause <= 0 && bot.reloadT <= 0 && d < Math.min(92, weaponDef(bot).alcance)) {
      const a = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.39, bot.pos.z); // 5.8.1
      const b = new THREE.Vector3(enemy.pos.x, enemy.pos.y + 0.98, enemy.pos.z);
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
      speed = (distZone > zone.r ? 6.6 : bot.state === 'loot' ? 5.6 : 5.1) * (bot.speedT > 0 ? 1.35 : 1);
    }
  }

  // 3.2: bot sai da poça incendiária em vez de ficar queimando.
  for (const f of firePools) {
    if (Math.hypot(bot.pos.x - f.x, bot.pos.z - f.z) < GRENADES.fire.raio + 1) {
      dirX = bot.pos.x - f.x; dirZ = bot.pos.z - f.z;
      speed = 6.4;
      break;
    }
  }
  // 5.3 separação: bot não anda colado em outro bot/jogador (aglomerado
  // empurrando parede era metade do problema). Só vizinhos bem perto.
  if (dirX || dirZ) {
    const near = [];
    for (const o of bots) {
      if (o === bot || !o.alive || o.dropState !== 'landed') continue;
      const dx = o.pos.x - bot.pos.x, dz = o.pos.z - bot.pos.z;
      if (dx * dx + dz * dz < 7.3) near.push(o.pos);
    }
    if (player.alive && player.dropState === 'landed') {
      const dx = player.pos.x - bot.pos.x, dz = player.pos.z - bot.pos.z;
      if (dx * dx + dz * dz < 7.3) near.push(player.pos);
    }
    if (near.length) {
      const sep = separationVector(bot.pos, near, 2.4);
      dirX += sep.x * 1.6; dirZ += sep.z * 1.6;
      const l = Math.hypot(dirX, dirZ);
      if (l > 0.01) { dirX /= l; dirZ /= l; }
    }
  }
  const beforeX = bot.pos.x, beforeZ = bot.pos.z;
  moveCombatant(bot, dirX, dirZ, speed, dt);
  // 5.3 anti-preso de verdade: além de "não andou", mede o PROGRESSO
  // rumo ao alvo numa janela (deslizar ao longo da parede andava, mas
  // não chegava — e o bot ficava lá pra sempre). Preso = desvio lateral
  // persistente (lado fixo do bot, sem oscilar) guardando o destino
  // final pra retomar depois de contornar.
  const wantMove = !!(dirX || dirZ) && speed > 2;
  const moved = Math.hypot(bot.pos.x - beforeX, bot.pos.z - beforeZ);
  let stuckNow = false;
  if (wantMove && moved < speed * dt * 0.25) {
    bot.stuckT += dt;
    stuckNow = bot.stuckT > 0.45;
  } else bot.stuckT = 0;
  const goal = bot.detour?.final || bot.target;
  if (wantMove && goal && !enemy) {
    const dNow = Math.hypot(goal.x - bot.pos.x, goal.z - bot.pos.z);
    if (bot.progTarget !== goal || bot.progDist === null) {
      bot.progTarget = goal; bot.progDist = dNow; bot.progT = 0;
    } else {
      bot.progT += dt;
      if (bot.progT >= 1.2) {
        if (dNow > 5 && isStuckProgress(bot.progDist, dNow, bot.progT, speed)) stuckNow = true;
        bot.progDist = dNow; bot.progT = 0;
      }
    }
  } else { bot.progDist = null; bot.progTarget = null; bot.progT = 0; }
  if (stuckNow && wantMove) {
    tryJump(bot, dirX, dirZ); // cerca/caixa baixa vira vault
    if (!bot.detour) {
      const final = bot.afterDoor || bot.target;
      // Parede comprida: cada novo desvio vai mais longe lateralmente.
      bot.detourCount = (bot.detourCount || 0) + 1;
      const lateral = Math.min(40, 13 + (bot.detourCount - 1) * 11);
      const wp = detourPoint(bot.pos, dirX, dirZ, bot.detourSide, lateral, 6);
      bot.detour = { x: wp.x, z: wp.z, final, afterDoor: bot.afterDoor, until: matchTime + 6 };
      bot.target = { x: wp.x, z: wp.z };
      bot.afterDoor = null;
    } else {
      // Desvio também travou: troca de lado e tenta mais longe.
      bot.detourSide *= -1;
      const wp = detourPoint(bot.pos, dirX, dirZ, bot.detourSide, 22, 4);
      bot.detour.x = wp.x; bot.detour.z = wp.z; bot.detour.until = matchTime + 6;
      bot.target = { x: wp.x, z: wp.z };
    }
    bot.stuckT = 0; bot.progDist = null; bot.progTarget = null; bot.progT = 0;
  }
  if (bot.detour && (matchTime > bot.detour.until ||
      Math.hypot(bot.pos.x - bot.detour.x, bot.pos.z - bot.detour.z) < 3)) {
    // Contornou: retoma o destino original (loot/porta/zona).
    if (bot.detour.final) bot.target = bot.detour.final;
    if (!bot.detour.final || Math.hypot(bot.pos.x - bot.detour.final.x, bot.pos.z - bot.detour.final.z) < 8) bot.detourCount = 0;
    bot.afterDoor = bot.detour.afterDoor || null;
    bot.detour = null;
    bot.progDist = null; bot.progTarget = null; bot.progT = 0;
  }
}

// Assistência de mira suave (só celular, só enquanto atira/mira): puxa a
// mira devagar para o tronco do bot mais próximo do centro da tela. Não
// trava duro, não mira na cabeça e some se o jogador arrastar para longe.
// 5.9.2: o alvo é calculado para o RAIO DA MIRA (câmera deslocada no
// ombro, convergindo a 12 m à frente do olho), não para o eixo do
// personagem. Antes (eixo + 0,10 rad de pitch fixo) a mira era empurrada
// para fora do bot: erro de 4,4° a 10 m e 7,5° a 50 m (2,6 m pro lado e
// 6,4 m abaixo do peito), pior quanto mais longe — relato do usuário.
function applyAimAssist(dt, lookMag = 0) {
  const eyeY = 1.60 - 0.45 * player.crouchT;
  const head = { x: player.pos.x, y: player.pos.y + eyeY, z: player.pos.z };
  // Mesma geometria da câmera em updatePlayer (ombro/recuo/elevação).
  const camBack = 2.90 - 0.70 * adsT;
  const shoulder = 0.65 + 0.30 * adsT + leanT * 0.53;
  const elev = 0.35 + 0.15 * adsT;
  const CONV = 12; // distância de convergência do lookAt
  let best = null;
  for (const bot of targetList) {
    if (!bot.alive || bot.dropState !== 'landed') continue;
    const chestY = bot.isBoss ? 2.2 : 1.07 - 0.35 * (bot.crouchT || 0);
    const chest = { x: bot.pos.x, y: bot.pos.y + chestY, z: bot.pos.z };
    const dx = chest.x - head.x, dy = chest.y - head.y, dz = chest.z - head.z;
    const horiz = Math.hypot(dx, dz);
    if (horiz < 3 || horiz > 75) continue;
    // Yaw/pitch que colocam o crosshair (raio da câmera) no peito:
    // compensa o ombro lateral e a elevação da câmera na convergência.
    const wantYaw = Math.atan2(-dx, -dz)
      - shoulder * (horiz - CONV) / (horiz * (CONV + camBack));
    let yawDiff = wantYaw - camYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const sinPitch = (elev * (CONV - horiz) / (CONV + camBack) - dy) / horiz;
    const wantPitch = Math.asin(clamp(sinPitch, -0.9, 0.9));
    const pitchDiff = wantPitch - camPitch;
    const angle = Math.hypot(yawDiff, pitchDiff);
    if (angle > 0.16 || angle < 0.002) continue;
    if (!hasLineOfSight(head, chest, collidersAlongSegment(head, chest))) continue;
    if (!best || angle < best.angle) best = { angle, yawDiff, pitchDiff };
  }
  if (!best) return;
  // Arrastando forte = jogador no comando: assist afrouxa em vez de brigar.
  const grip = clamp(1 - lookMag / 26, 0.2, 1);
  const step = Math.min(best.angle, best.angle * 7 * dt, 1.3 * dt) * grip;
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
    resolveCollisions(player.pos, 0.39, 0, collidersNear(player.pos.x, player.pos.z, 3)); // 5.8.1
    player.yaw = car.yaw;
    player.parts.group.visible = true;
    sfx.land();
    hud.centerMessage('🚶 Você desceu do carro', 1.2);
    return;
  }
  const car = nearestVehicle(player.pos.x, player.pos.z, 5.2);
  if (!car || Math.hypot(car.x - player.pos.x, car.z - player.pos.z) > car.stats.enterR) return;
  if (net.active && bots.some((b) => b.isRemote && b.alive && vehicles[b.vehIdx] === car)) {
    hud.toast('🚗 Esse veículo já tem motorista!');
    return;
  }
  drivingCar = car;
  car.speed = 0;
  player.pos.set(car.x, 0, car.z);
  player.yaw = car.yaw;
  player.velY = 0;
  player.parts.group.visible = false; // "dentro" do buggy
  sfx.engineStart(car.tipo); // 3.4: som por veículo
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
    const impact = Math.abs(car.speed);
    car.speed *= impact > 14 ? 0.22 : 0.35; // 7.0 batida proporcional
    if (impact > 4 && matchTime - (car.lastCrashAt || -9) > 0.5) {
      car.lastCrashAt = matchTime;
      sfx.crash(clamp(impact / 22, 0.3, 1));
      recoilKick = Math.min(0.06, recoilKick + impact * 0.0016); // tremida leve
      spawnParticles({ x: car.x, y: 0.7, z: car.z }, 0xcbb590, 10, 3.2, 0.55, 1.8);
      pushSound(car.x, car.z, 'vehicle');
    }
  }
  syncVehicle(car);
  // Rodas giram com a velocidade; dianteiras viram com a direção
  const spin = car.speed * dt / 0.47;
  for (const w of Object.values(car.wheels)) w.rotation.x += spin;
  car.wheels.fl.rotation.y = car.wheels.fr.rotation.y = -car.steer * 0.45;
  matchTrack.dirigirSeg += dt; // 3.4 missão de dirigir
  // 3.4: atropelo — velocidade x peso do veículo (caminhão >> esportivo).
  if (Math.abs(car.speed) > 8) {
    for (const b of bots) {
      if (!b.alive || b.isRemote || b.dropState !== 'landed' || (b.ramCd || 0) > 0) continue;
      if (Math.hypot(b.pos.x - car.x, b.pos.z - car.z) < st.radius + 0.7 && b.pos.y < 1.6) {
        b.ramCd = 1.2;
        damage(b, (st.ram || 16) * clamp(Math.abs(car.speed) / st.maxSpeed, 0.4, 1.15), player);
        car.speed *= st.ram >= 40 ? 0.92 : 0.72; // caminhão nem sente
        hud.hit();
      }
    }
  }
  for (const b of bots) if (b.ramCd > 0) b.ramCd -= dt;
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
    const topY = bot.isBoss ? BOSS_HEIGHT - 0.25 : 1.76 - 0.51 * (bot.crouchT || 0); // 5.8.1
    const feet = new THREE.Vector3(bot.pos.x, bot.pos.y + 0.10, bot.pos.z);
    const head = new THREE.Vector3(bot.pos.x, bot.pos.y + topY, bot.pos.z);
    const hit = segmentSegmentClosest(origin, rayEnd, feet, head);
    const margin = bot.isBoss ? 1.4 : 0.69; // 5.8.1: margem proporcional
    const tDist = hit.t * def.alcance;
    if (hit.dist < margin && tDist > 0.5 && tDist < wallT) {
      const chest = { x: bot.pos.x, y: bot.pos.y + (bot.isBoss ? 2.45 : 1.13), z: bot.pos.z }; // 5.8.1
      const eye = { x: player.pos.x, y: player.pos.y + 1.60 - 0.46 * player.crouchT, z: player.pos.z }; // 5.8.1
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
  if (player.parts) setCharacterAdsFade(player.parts, adsT); // 4.2 gorro/barba translúcidos no ADS
  const sens = (input.isTouch ? 0.0039 : 0.0023) * (1 - 0.45 * adsT);
  camYaw -= look.dx * sens;
  camPitch = clamp(camPitch + look.dy * sens, -0.85, 1.05);
  if (input.isTouch && (input.firing || (autoFireAim && adsT > 0.35)) && player.alive) applyAimAssist(dt, Math.hypot(look.dx, look.dy));

  const mv = input.moveVector();
  const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
  // Frente da câmera no plano: (-sin, -cos); direita: (cos, -sin)
  const dirX = -sin * mv.y + cos * mv.x;
  const dirZ = -cos * mv.y - sin * mv.x;
  if (input.running && mv.y > 0.3) player.crouch = false; // correr levanta
  let speed = input.running && mv.y > 0.3 && adsT < 0.3 && !player.crouch ? 7.0 : 4.9;
  if (player.crouchT > 0.5) speed *= CROUCH_SPEED_MULT; // agachado anda devagar
  if (player.speedT > 0) speed *= 1.35;
  speed *= adminFx.speed; // 5.2 velocidade do dono
  speed *= 1 - 0.38 * adsT; // mirando anda mais devagar
  if (player.healT > 0) speed *= 0.4;
  speed *= mv.magnitude > 0 ? 0.22 + 0.78 * mv.magnitude : 0; // 7.0 toque leve anda leve de verdade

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
    if (player.jumpBufferT > 0) { // 7.0 pulo apertado um pouquinho antes de pousar
      player.jumpBufferT -= dt;
      tryJump(player, player.jumpBufX, player.jumpBufZ);
    }
    if (player.landDipT > 0) player.landDipT -= dt;
    const def = weaponDef(player);
    const wantsFire = firingNow && (def.automatica || !prevFiring);
    if (wantsFire) playerShoot();
    prevFiring = firingNow;
  }

  // Câmera atrás do ombro, com colisão simples
  const head = new THREE.Vector3(player.pos.x, player.pos.y + (drivingCar ? drivingCar.stats.camH : 1.60 - 0.45 * player.crouchT - (player.landDipT > 0 ? Math.sin((player.landDipT / 0.18) * Math.PI) * 0.09 : 0)), player.pos.z); // 7.0 dip de pouso // 5.9: pivô na altura dos olhos/ombros
  const back = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch),
  );
  const right = new THREE.Vector3(cos, 0, -sin);
  // 3.2 lean: inclina suave (Z/X), câmera e tronco acompanham.
  const wantLean = (!drivingCar && player.alive && player.slideT <= 0) ? input.lean : 0;
  leanT += clamp(wantLean - leanT, -dt * 7, dt * 7);
  player.leanT = leanT;
  recoilKick = Math.max(0, recoilKick - dt * 0.22);
  const camBack = drivingCar ? drivingCar.stats.camDist : 2.90 - 0.70 * adsT; // 5.9: recuo 2,90 / ADS 2,20
  const desired = head.clone()
    .addScaledVector(back, camBack)
    .addScaledVector(right, drivingCar ? 0 : 0.65 + 0.30 * adsT + leanT * 0.53) // 5.9: ombro 0,65 / ADS 0,95 (personagem à esquerda da mira)
    .add(new THREE.Vector3(0, 0.35 + 0.15 * adsT, 0)); // 5.9: sobe 0,35 / ADS 0,50 (câmera acima da cabeça no ADS)
  // Zoom da mira (luneta da sniper é a maior)
  const baseFov = camera.aspect < 0.8 ? 74 : 68; // 5.9: FOV TPS padrão
  const zoom = effDef(player).mira || 1.5; // 3.3: mira red dot/2x/4x
  const runFov = (!drivingCar && input.running && mv.y > 0.3 && adsT < 0.2) ? 3.5 : 0; // 7.0 sensação de velocidade
  camera.fov = (baseFov + runFov) / (1 + (zoom - 1) * adsT);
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
  const pitchEff = camPitch - recoilKick; // coice sobe a mira de leve; 5.9: lookAt neutro (sem mergulho)
  const lookAt = head.clone().add(new THREE.Vector3(-Math.sin(camYaw) * Math.cos(pitchEff), -Math.sin(pitchEff), -Math.cos(camYaw) * Math.cos(pitchEff)).multiplyScalar(12));
  camera.lookAt(lookAt);
  if (leanT) camera.rotateZ(-leanT * 0.055);

  // Sombra acompanha o jogador (7.0 snap na grade = sem tremida de sombra)
  const snap = 190 / (world.sun.shadow.mapSize.x || 2048) * 4;
  const sx = Math.round(player.pos.x / snap) * snap;
  const sz = Math.round(player.pos.z / snap) * snap;
  world.sun.position.set(sx + 90, 140, sz + 60);
  world.sun.target.position.set(sx, 0, sz);
}

// ---------- Loop principal ----------

// ---------- 3.0 ONLINE: partida em rede ----------

// ---------- 5.0 ilha de espera 3D ----------
function enterWaitUI() {
  if (!waitIsland) waitIsland = new WaitIsland();
  gameState = 'wait';
  document.getElementById('menu').classList.add('hidden');
  document.getElementById('end-screen').classList.add('hidden');
  lobby.setVisible(false);
  document.body.classList.add('waiting');
  hud.show();
  document.getElementById('wait-hud')?.classList.remove('hidden');
  input.active = true;
  waitCamYaw = Math.PI;
  const title = document.getElementById('wait-hud-title');
  if (title) title.textContent = '🏝️ Ilha de espera — procurando partida…';
  const count = document.getElementById('wait-hud-count');
  if (count) count.textContent = 'Conectando… ninguém se mata aqui, é só esperar o avião ✈️';
}
function exitWaitUI() {
  document.body.classList.remove('waiting');
  document.getElementById('wait-hud')?.classList.add('hidden');
  if (waitIsland) waitIsland.reset();
}
function updateWaitHud(room) {
  if (!room) return;
  const title = document.getElementById('wait-hud-title');
  const count = document.getElementById('wait-hud-count');
  const total = room.humans + room.bots;
  if (title) title.textContent = room.state === 'countdown'
    ? `✈️ Avião saindo em ${room.countdown ?? ''}…`
    : '🏝️ Ilha de espera';
  if (count) count.textContent = `Sala ${room.code} · 👥 ${room.humans} jogadores · 🤖 ${room.bots} bots · ${total}/${room.total} — anda aí, ninguém toma dano aqui!`;
  const startBtn = document.getElementById('wait-hud-start');
  if (startBtn) {
    const isHost = online?.profile && room.hostId === online.profile.id;
    startBtn.style.display = isHost && room.state === 'waiting' ? '' : 'none';
  }
}

function startOnlineMatch(data) {
  if (data.restored && (gameState === 'playing' || gameState === 'spectate' || gameState === 'ended') && net.active) {
    // Reconectou na mesma partida: descongela sem resetar nada.
    netFrozen = false;
    document.getElementById('conn-lost')?.classList.add('hidden');
    if (gameState === 'playing' || gameState === 'spectate') input.active = true;
    hud.centerMessage('🟢 Reconectado! De volta à partida.', 2.2);
    return;
  }
  if (data.youDead && gameState !== 'playing' && gameState !== 'spectate') {
    // 5.3: reabriu depois de já ter morrido naquela partida — lobby
    // limpo, nada de fantasma caindo invisível.
    online?.leaveRoom();
    returnToLobby();
    hud.toast('💀 Você já tinha caído naquela partida. Bora pra próxima!');
    return;
  }
  exitWaitUI();
  net.active = true;
  if (data.hostId === (data.myId || online?.profile?.id)) setMap(selectedMap); // 5.9 mapa do host vale pra sala
  net.restoreYou = data.you || null; // 5.3 posição guardada no servidor
  net.seed = (data.seed >>> 0) || 1;
  net.myId = data.myId || online?.profile?.id || null;
  net.host = data.hostId === net.myId;
  net.roster = data.roster || [];
  net.botNames = data.botNames || [];
  net.elapsed = data.elapsed || 0;
  net.takenLoot = new Set(data.takenLoot || []);
  net.deadHumans = new Set(data.deadHumans || []);
  net.deadBots = new Set(data.deadBots || []);
  net.sendAcc = 0; net.snapAcc = 0;
  unlockAudio();
  dynamicGroup.visible = true;
  resetMatch();
  gameState = 'playing';
  input.active = true;
  document.getElementById('menu').classList.add('hidden');
  lobby.setVisible(false);
  document.getElementById('end-screen').classList.add('hidden');
  hud.show();
  hud.centerMessage(net.host
    ? `🌐 Online! Você é o host 👑 · ${net.roster.length} jogadores + bots = 100`
    : `🌐 Online! ${net.roster.length} jogadores + bots = 100 no avião!`, 3);
  if (!input.isTouch) canvas.requestPointerLock?.();
}

const DROP_CODE = { plane: 0, falling: 1, chute: 2, landed: 3 };
const DROP_NAME = ['plane', 'falling', 'chute', 'landed'];
const r1 = (v) => Math.round(v * 10) / 10;

function netSendState() {
  if (!online || !player) return;
  online.send({
    t: 'state',
    s: {
      x: r1(player.pos.x), y: r1(player.pos.y), z: r1(player.pos.z), yaw: Math.round(player.yaw * 100) / 100,
      hp: Math.max(0, Math.round(player.hp)), shield: Math.round(player.shield),
      weapon: currentWeapon(player).id, crouch: !!player.crouch,
      drop: player.dropState, alive: player.alive,
      veh: drivingCar ? vehicles.indexOf(drivingCar) : -1,
    },
  });
}

function netSendBotSnapshot() {
  if (!online) return;
  const arr = [];
  for (const b of bots) {
    if (b.isRemote) continue;
    arr[b.botIndex] = [r1(b.pos.x), r1(b.pos.y), r1(b.pos.z), Math.round(b.yaw * 100) / 100,
      Math.max(0, Math.round(b.hp)), b.alive ? 1 : 0, DROP_CODE[b.dropState] ?? 3,
      currentWeapon(b).id, b.crouch ? 1 : 0, Math.round(b.shield)];
  }
  online.send({
    t: 'botState', bots: arr, matchTime: Math.round(matchTime * 10) / 10,
    zone: { x: r1(zone.x), z: r1(zone.z), r: r1(zone.r), phase: zone.phase, mode: zone.mode, timer: Math.round(zone.timer * 10) / 10, dano: zone.dano, map: currentMap }, // 5.9 mapa do host (servidor relaya zone intacto)
    bosses: bosses.map((b) => [r1(b.pos.x), r1(b.pos.z), Math.round(b.yaw * 100) / 100, Math.max(0, Math.round(b.hp)), b.alive ? 1 : 0]),
  });
}

function remoteById(id) { return bots.find((b) => b.isRemote && b.netId === id) || null; }
function botByIndex(i) { return bots.find((b) => !b.isRemote && b.botIndex === i) || null; }

function applyRemoteDeath(c, killerName, head) {
  if (!c || !c.alive) return;
  c.alive = false; c.hp = 0;
  if (c.netTarget) c.netTarget.alive = false;
  c.parts.group.rotation.x = -Math.PI / 2;
  c.parts.group.position.y = c.pos.y + 0.25;
  if (c.parts.hpSprite) c.parts.hpSprite.visible = false;
  if (c.parts.nameSprite) c.parts.nameSprite.visible = false;
  if (killerName) hud.feed(`${killerName} eliminou ${c.name}${head ? ' 🎯' : ''} · ${aliveCount()} vivos`);
  spectateOnDeath(c, bots.find((b) => b.alive && b.name === killerName) || null);
  if (player.alive && aliveCount() === 1) {
    endTimer = 1.2;
    hud.centerMessage('🏆 Último de pé!', 2.4);
  }
}

function onNetEvent(msg) {
  if (!net.active || (gameState !== 'playing' && gameState !== 'spectate')) {
    if (msg.t === 'hostChanged') { net.host = msg.hostId === net.myId; }
    return;
  }
  switch (msg.t) {
    case 'hostChanged': {
      const wasHost = net.host;
      net.host = msg.hostId === net.myId;
      if (net.host && !wasHost) hud.toast('👑 Você virou o host da partida!');
      break;
    }
    case 'state': {
      const c = remoteById(msg.id);
      if (c && msg.s) {
        const first = !c.netTarget || c.dropState === 'plane';
        c.netTarget = { ...msg.s };
        if (first && msg.s.drop !== 'plane') { c.pos.set(msg.s.x, msg.s.y, msg.s.z); }
        c.hp = msg.s.hp; c.shield = msg.s.shield || 0;
        c.crouch = !!msg.s.crouch;
        c.vehIdx = msg.s.veh ?? -1;
        if (msg.s.weapon && WEAPONS[msg.s.weapon] && c.weapons[0].id !== msg.s.weapon) c.weapons[0] = mkWeapon(msg.s.weapon);
        if (msg.s.alive === false && c.alive) applyRemoteDeath(c, 'A zona', false);
      }
      break;
    }
    case 'shot': {
      const to = Array.isArray(msg.to) ? new THREE.Vector3(msg.to[0], msg.to[1], msg.to[2]) : null;
      if (!to) break;
      let from = null;
      if (msg.bot !== undefined && msg.bot !== null) { const b = botByIndex(msg.bot); if (b) from = gunTip(b); }
      else { const c = remoteById(msg.id); if (c) { from = gunTip(c); c.recoilT = 0.14; } }
      if (from) {
        spawnTracer(from, to, WEAPONS[msg.weapon]?.cor || 0xffe28a);
        if (distXZ(from, player.pos) < 85 && !WEAPONS[msg.weapon]?.silenciosa) sfx.shotFar();
        if (!WEAPONS[msg.weapon]?.silenciosa) shotsOnMap.push({ x: from.x, z: from.z, t: matchTime });
      }
      break;
    }
    case 'hit': { // outro humano me acertou: eu aplico o dano
      const attacker = remoteById(msg.fromId) || { name: msg.fromName || 'Jogador', isRemote: true, netId: msg.fromId, kills: 0, damageDealt: 0 };
      damage(player, clamp(msg.dmg || 0, 0, 120), attacker, !!msg.head);
      break;
    }
    case 'dmg': { // bot do host me acertou
      const botAtk = bots.find((b) => b.alive && b.name === msg.fromName);
      damage(player, clamp(msg.dmg || 0, 0, 120), botAtk || { name: msg.fromName || 'Bot', kills: 0, damageDealt: 0 }, !!msg.head);
      break;
    }
    case 'botHit': { // sou host: aplico dano em bot/boss
      if (!net.host) break;
      const attacker = remoteById(msg.fromId);
      if (msg.bot >= 1000) {
        const boss = bosses[msg.bot - 1000];
        if (boss) damage(boss, clamp(msg.dmg || 0, 0, 160), attacker, !!msg.head);
      } else {
        const b = botByIndex(msg.bot);
        if (b) damage(b, clamp(msg.dmg || 0, 0, 160), attacker, !!msg.head);
      }
      break;
    }
    case 'botState': { // snapshot do host (não-host interpola bots/bosses/zona)
      if (net.host) break;
      if (Array.isArray(msg.bots)) {
        for (let i = 0; i < msg.bots.length; i++) {
          const s = msg.bots[i]; if (!s) continue;
          const b = botByIndex(i); if (!b) continue;
          b.netTarget = { x: s[0], y: s[1], z: s[2], yaw: s[3], hp: s[4], alive: !!s[5], drop: DROP_NAME[s[6]] || 'landed', weapon: s[7], crouch: !!s[8], shield: s[9] || 0 };
          b.hp = s[4]; b.shield = s[9] || 0; b.crouch = !!s[8];
          if (s[7] && WEAPONS[s[7]] && b.weapons[0].id !== s[7]) b.weapons[0] = mkWeapon(s[7]);
          if (!s[5] && b.alive) applyRemoteDeath(b, 'A zona', false);
        }
      }
      if (Array.isArray(msg.bosses)) {
        msg.bosses.forEach((s, i) => {
          const boss = bosses[i]; if (!boss || !s) return;
          boss.netTarget = { x: s[0], z: s[1], yaw: s[2] };
          boss.hp = s[3];
          if (!s[4] && boss.alive) killBoss(boss, null);
        });
      }
      if (msg.zone && zone) {
        if (msg.zone.map && msg.zone.map !== currentMap) setMap(msg.zone.map, false); // 5.9 segue o mapa do host
        Object.assign(zone, msg.zone);
        zoneMesh.position.x = zone.x; zoneMesh.position.z = zone.z;
        zoneMesh.scale.set(zone.r, 1, zone.r);
      }
      if (typeof msg.matchTime === 'number' && Math.abs(msg.matchTime - matchTime) > 2.5) {
        matchTime = msg.matchTime; // corrige relógio de quem entrou depois
      }
      break;
    }
    case 'death': {
      const c = remoteById(msg.id);
      if (c) {
        if (msg.killerId === net.myId) {
          player.kills++;
          hud.hit('kill'); sfx.hitKill();
          hud.killConfirm(`☠ Você eliminou ${c.name}${msg.head ? ' 🎯 HEADSHOT' : ''}`);
        }
        applyRemoteDeath(c, msg.killerId === net.myId ? player.name : msg.killerName, msg.head);
      }
      break;
    }
    case 'botDeath': {
      if (msg.bot >= 1000) {
        const boss = bosses[msg.bot - 1000];
        if (boss && boss.alive && !net.host) killBoss(boss, null);
      } else {
        const b = botByIndex(msg.bot);
        if (b && b.alive && !net.host) applyRemoteDeath(b, msg.killerName, false);
      }
      break;
    }
    case 'loot': {
      const item = lootItems.find((i) => i.id === msg.id);
      if (item) { item.taken = true; item.mesh.visible = false; }
      const drop = airdrops.find((d) => d.id === msg.id);
      if (drop) { drop.taken = true; drop.group.visible = false; }
      break;
    }
    case 'barrier':
      spawnBarrierAt(msg.x, msg.y || 0, msg.z, msg.yaw || 0);
      break;
    case 'ping': { // 3.3: marcador de outro humano
      const from = remoteById(msg.id);
      placePing(msg.kind, msg.x || 0, msg.y || 0, msg.z || 0, from ? from.name : 'Jogador', false);
      break;
    }
    case 'chat': { // 3.3: frase pronta de outro humano
      const phrase = QUICK_CHAT[msg.phrase];
      if (phrase) hud.feed(`💬 ${msg.fromName || 'Jogador'}: ${phrase}`);
      break;
    }
    case 'smoke':
      spawnSmokeAt(msg.x, msg.y || 0, msg.z);
      break;
    case 'grenade': {
      // 3.2: granada de outro humano (ou bot do host) voa igual aqui;
      // dano segue as regras de sempre (vítima/host aplica).
      if (!GRENADES[msg.kind]) break;
      const attacker = msg.bot !== null && msg.bot !== undefined
        ? botByIndex(msg.bot)
        : remoteById(msg.id) || { name: 'Jogador', kills: 0, damageDealt: 0 };
      spawnGrenadeProjectile(msg.kind,
        new THREE.Vector3(msg.x || 0, msg.y || 1.5, msg.z || 0),
        new THREE.Vector3(clamp(msg.vx || 0, -22, 22), clamp(msg.vy || 0, -5, 14), clamp(msg.vz || 0, -22, 22)),
        attacker);
      break;
    }
  }
}

// Visual interpolado de humano remoto / bot do snapshot (sem física local).
function syncNetVisual(c, dt) {
  syncGunModel(c); // 5.2 arma do remoto muda junto
  const t = c.netTarget;
  if (!t) return;
  const k = 1 - Math.exp(-dt * 10);
  const px = c.pos.x, pz = c.pos.z;
  c.pos.x += (t.x - c.pos.x) * k;
  c.pos.y += ((t.y ?? c.pos.y) - c.pos.y) * k;
  c.pos.z += (t.z - c.pos.z) * k;
  let dy = ((t.yaw - c.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  c.yaw += dy * k;
  c.dropState = t.drop || c.dropState;
  c.crouchT = clamp((c.crouchT || 0) + ((c.crouch ? 1 : 0) - (c.crouchT || 0)) * Math.min(1, dt * 9), 0, 1);
  const speed = dt > 0 ? Math.hypot(c.pos.x - px, c.pos.z - pz) / dt : 0;
  c.netSpeed = speed;
  const driving = c.vehIdx >= 0 && vehicles[c.vehIdx];
  if (driving) {
    const car = vehicles[c.vehIdx];
    car.x = c.pos.x; car.z = c.pos.z; car.yaw = c.yaw;
    syncVehicle(car);
  }
  c.walkPhase += dt * (speed > 0.4 ? Math.min(speed, 8) * 1.7 : 0);
  const detailedOn = !!(c.parts.detailed && c.parts.detailed.active); // 5.7
  const bob = !detailedOn && speed > 0.4 && c.dropState === 'landed' ? Math.abs(Math.sin(c.walkPhase)) * 0.09 : 0;
  c.parts.group.position.set(c.pos.x, c.pos.y + bob, c.pos.z);
  c.parts.group.rotation.y = c.yaw;
  c.parts.group.rotation.x = c.dropState === 'falling' ? -0.95 : c.dropState === 'chute' ? -0.12 : 0;
  if (c.dropState === 'chute' && !c.chute) {
    c.chute = makeParachute(0xf4f6f8);
    c.parts.group.add(c.chute);
  }
  if (c.chute) c.chute.visible = c.dropState === 'chute';
  if (c.alive) {
    const swing = Math.sin(c.walkPhase);
    if (c.dropState !== 'landed') {
      c.parts.legL.rotation.x = -0.55; c.parts.legR.rotation.x = 0.4; c.parts.armL.rotation.x = -2.4;
    } else if (speed > 0.4) {
      c.parts.legL.rotation.x = swing * 0.8;
      c.parts.legR.rotation.x = -swing * 0.8;
      c.parts.armL.rotation.x = -swing * 0.65;
    } else {
      c.parts.legL.rotation.x *= 0.8; c.parts.legR.rotation.x *= 0.8; c.parts.armL.rotation.x *= 0.8;
    }
    if (c.recoilT > 0) c.recoilT -= dt;
    c.parts.armR.rotation.x = -1.25 + (c.recoilT > 0 ? c.recoilT * 1.6 : 0);
    if (c.parts.baseScale) c.parts.group.scale.y = c.parts.baseScale * (detailedOn ? 1 : 1 - 0.34 * c.crouchT);
    if (c.parts.torso) c.parts.torso.rotation.x = 0.38 * c.crouchT;
  }
  const dPlayer = distXZ(c.pos, player.pos);
  c.parts.group.visible = c.alive && !driving && c.dropState !== 'plane' && dPlayer < 260;
  if (detailedOn) {
    let mode = 'idle';
    if (c.dropState !== 'landed') mode = 'jump';
    else if (c.crouchT > 0.5) mode = 'crouch';
    else if (c.recoilT > 0.02) mode = 'fire';
    else if (speed > 0.5) mode = 'run';
    updateDetailed(c.parts, dt, mode, speed);
  }
  const wantDetail = dPlayer < 48;
  if (!detailedOn && c.parts.detailOn !== wantDetail && c.parts.detailParts) {
    c.parts.detailOn = wantDetail;
    for (const part of c.parts.detailParts) part.visible = wantDetail;
  }
  // 3.2: veículo remoto andando perto = som direcional + ícone.
  if (driving && speed > 4 && Math.random() < dt * 1.4) {
    const ind = soundIndicator({ dx: c.pos.x - player.pos.x, dz: c.pos.z - player.pos.z, camYaw, kind: 'vehicle' });
    if (ind) { sfx.vehicleFar(ind.strength, ind.pan); pushSound(c.pos.x, c.pos.z, 'vehicle'); }
  }
  if (c.parts.nameSprite) c.parts.nameSprite.visible = c.alive && dPlayer < 72;
  if (c.parts.hpSprite) {
    const show = c.alive && c.hp < PLAYER_HP && dPlayer < 72;
    c.parts.hpSprite.visible = show;
    if (show) {
      c.parts.hpSprite.scale.x = 1.1 * clamp(c.hp / PLAYER_HP, 0, 1);
      c.parts.hpSprite.material.color.setHex(c.hp > 45 ? 0x37d67a : 0xe03c31);
    }
  }
}

// 5.7: pool do modelo detalhado — jogador sempre; até 10 bots mais
// próximos num raio de 70 m (6 se a qualidade adaptativa caiu). Longe
// continua caixas. Reavalia a cada 0,4 s; clones são reutilizados.
let detailedPoolAcc = 1;
function updateDetailedPool(dt) {
  if (!detailedReady() || !player) return;
  // 5.8.1: modelo novo SÓ na skin Techwear Novo; skin antiga = caixas.
  if (player.alive && player.parts.skinDetailed) enableDetailed(player.parts);
  else if (player.parts.detailed && player.parts.detailed.active) disableDetailed(player.parts);
  // Queda de paraquedas/morte: moveCombatant não roda, avança aqui.
  if (player.parts.detailed && player.parts.detailed.active
      && (player.dropState !== 'landed' || !player.alive)) {
    updateDetailed(player.parts, dt, player.alive ? 'jump' : 'idle', 0);
  }
  detailedPoolAcc += dt;
  if (detailedPoolAcc < 0.4) return;
  detailedPoolAcc = 0;
  const limit = qualityLevel >= 2 ? 6 : 10;
  const near = [];
  for (const b of bots) {
    if (!b.alive || b.dropState === 'plane' || !b.parts.skinDetailed) continue;
    const d = distXZ(b.pos, viewPos());
    if (d < 70) near.push([d, b]);
  }
  near.sort((a, b) => a[0] - b[0]);
  const chosen = new Set(near.slice(0, limit).map(([, b]) => b));
  for (const b of bots) {
    if (chosen.has(b)) enableDetailed(b.parts);
    else if (b.parts.detailed && b.parts.detailed.active) disableDetailed(b.parts);
  }
}

const clock = new THREE.Clock();
let fpsTime = 0, fpsFrames = 0;
let qualityLevel = 0; // 0 = cheio … 3 = leve (FPS baixo)
let goodFpsStreak = 0;
let badFpsStreak = 0; // 3.2 histerese: não oscila a cada janela
let hudAcc = 1, minimapAcc = 1, vehicleVisAcc = 1, soundAcc = 1;
const presentsCountEl = document.getElementById('presents-count');
const fpsEl = document.getElementById('fps');
const showFps = new URLSearchParams(window.location.search).has('fps');
if (showFps && fpsEl) fpsEl.classList.remove('hidden');

function applyQuality() {
  pixelRatioCap = Math.max(1, maxPixelRatio - qualityLevel * 0.22);
  renderer.setPixelRatio(pixelRatioCap);
  const shadowSize = qualityLevel >= 2 ? 512 : qualityLevel === 1 ? 1024 : 2048; // 4.0
  for (const w of Object.values(worlds)) { // 7.0 qualidade vale p/ todos os mapas construídos
    if (!w) continue;
    if (w.sun.shadow.mapSize.x !== shadowSize) {
      w.sun.shadow.mapSize.set(shadowSize, shadowSize);
      if (w.sun.shadow.map) { w.sun.shadow.map.dispose(); w.sun.shadow.map = null; }
    }
    w.sun.castShadow = qualityLevel < 3;
    if (w.detailMeshes) for (const m of w.detailMeshes) m.visible = qualityLevel < 2;
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (netFrozen) {
    // 5.0 sem internet na espera/partida online: congela tudo (não joga
    // offline), só mostra a cena parada atrás do aviso de reconexão.
    renderer.render(gameState === 'wait' && waitIsland ? waitIsland.scene : scene, camera);
    return;
  }

  // Qualidade adaptativa: FPS baixo reduz pixel ratio e sombra;
  // FPS alto por um tempo restaura. No PC bom nada muda.
  fpsTime += dt; fpsFrames++;
  if (fpsTime > 2) {
    const fps = fpsFrames / fpsTime;
    if (showFps && fpsEl) fpsEl.textContent = `${Math.round(fps)} FPS · qualidade ${3 - qualityLevel}/3 · ${renderer.info.render.calls} calls`;
    // 3.2 histerese: 2 janelas ruins seguidas pra baixar, 4 boas pra subir
    // (antes uma janela ruim já derrubava e o FPS oscilava a qualidade).
    if (fps < 27 && qualityLevel < 3) {
      goodFpsStreak = 0;
      if (++badFpsStreak >= 2) { qualityLevel++; badFpsStreak = 0; applyQuality(); }
    } else if (fps > 56 && qualityLevel > 0) {
      badFpsStreak = 0;
      if (++goodFpsStreak >= 4) { qualityLevel--; goodFpsStreak = 0; applyQuality(); }
    } else {
      goodFpsStreak = 0;
      badFpsStreak = 0;
    }
    fpsTime = 0; fpsFrames = 0;
  }

  for (const t of tracers) {
    if (t.life > 0) {
      t.life -= dt;
      if (t.life <= 0) { t.line.material.opacity = 0; t.line.visible = false; }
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

  zoneMat.uniforms.uTime.value += dt;
  if (world.waterFx) { // 4.0 espuma/água viva
    const wt = performance.now() * 0.001;
    world.waterFx.foam.material.opacity = 0.62 + Math.sin(wt * 1.7) * 0.2;
    const fs = 1 + Math.sin(wt * 0.9) * 0.004;
    world.waterFx.foam.scale.set(fs, fs, 1);
    world.waterFx.shallow.material.opacity = 0.44 + Math.sin(wt * 1.2 + 1) * 0.1;
  }
  if (gameState === 'wait' && waitIsland) {
    const look = input.consumeLook();
    waitCamYaw -= look.dx * 0.005;
    const pos = waitIsland.update(dt, input.moveVector(), waitCamYaw, camera, input.running);
    waitSendAcc += dt;
    if (pos && online && waitSendAcc >= 0.1) {
      waitSendAcc = 0;
      online.sendWaitState(pos.x, pos.z, pos.yaw);
    }
  } else if (gameState === 'menu') {
    menuAngle += dt;
    world.sun.position.set(LOBBY_POS.x + 60, 90, LOBBY_POS.z + 45);
    world.sun.target.position.set(LOBBY_POS.x, 0, LOBBY_POS.z);
    lobby.update(dt);
    const portrait = camera.aspect < 0.9;
    // 6.0: câmera bem mais perto (personagem grande) + arrastar gira
    // em volta dele; parallax leve quando ninguém arrasta.
    const dist = portrait ? 10.2 : 8.4;
    const orbit = lobbyDragYaw + Math.sin(menuAngle * 0.22) * 0.14;
    camera.position.set(
      LOBBY_POS.x + Math.sin(orbit) * dist,
      portrait ? 3.0 : 2.7,
      LOBBY_POS.z + Math.cos(orbit) * dist,
    );
    camera.lookAt(LOBBY_POS.x, 2.15, LOBBY_POS.z);
  } else if (gameState === 'playing' || gameState === 'ended' || gameState === 'spectate') {
    if (gameState === 'playing' || gameState === 'spectate') {
      updatePlane(dt);
      if (net.active) {
        // Online: relógio igual p/ todos desde o avião; host manda na zona.
        matchTime += dt;
        if (net.host) updateZone(dt);
        updateAirdrops(dt);
        net.sendAcc += dt;
        if (net.sendAcc >= 0.1) { net.sendAcc = 0; netSendState(); }
        if (net.host) {
          net.snapAcc += dt;
          if (net.snapAcc >= 0.2) { net.snapAcc = 0; netSendBotSnapshot(); }
        }
      } else if (player.dropState === 'landed') {
        // Solo: zona/airdrop só contam depois que o jogador pousa.
        matchTime += dt;
        updateZone(dt);
        updateAirdrops(dt);
      }
      updateLoot(dt);
      updateLaunchPads(dt); // 3.4
      // 3.4: ambiente de Nova Laranja (trânsito distante, bem baixinho)
      cityAmbAcc += dt;
      if (cityAmbAcc > 7) {
        cityAmbAcc = 0;
        if (player.alive && player.dropState === 'landed' && inCity(player.pos.x, player.pos.z, 30)) sfx.cityAmbience();
      }
      updateSmokes(dt);
      updateGrenades(dt);
      for (const bot of bots) {
        if (bot.isRemote || (net.active && !net.host && bot.netTarget)) {
          syncNetVisual(bot, dt); // humano remoto / bot do snapshot do host
          continue;
        }
        if (net.active && !net.host && bot.dropState === 'landed') {
          syncNetVisual(bot, dt); // aguardando 1º snapshot: não simula IA
          continue;
        }
        // Performance com 99 bots: longe e fora de combate atualiza em
        // camadas (8 Hz bem longe, 16 Hz longe, todo frame perto).
        if (!bot.alive) {
          if (bot.parts.group.visible && distXZ(bot.pos, viewPos()) > 210) bot.parts.group.visible = false;
          continue;
        }
        const dBot = distXZ(bot.pos, viewPos());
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
        if (net.active && !net.host) {
          if (boss.alive && boss.netTarget) {
            const k = 1 - Math.exp(-dt * 8);
            boss.pos.x += (boss.netTarget.x - boss.pos.x) * k;
            boss.pos.z += (boss.netTarget.z - boss.pos.z) * k;
            boss.yaw = boss.netTarget.yaw;
            boss.pos.y = groundHeight(boss.pos, boss.pos.y, collidersNear(boss.pos.x, boss.pos.z, 3));
            boss.parts.group.position.set(boss.pos.x, boss.pos.y, boss.pos.z);
            boss.parts.group.rotation.y = boss.yaw;
            boss.parts.group.visible = distXZ(boss.pos, viewPos()) < 330;
          }
          continue;
        }
        if (!boss.alive) continue;
        const dBoss = distXZ(boss.pos, viewPos());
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
      { let wI = 0; for (let i = 0; i < shotsOnMap.length; i++) if (matchTime - shotsOnMap[i].t < 2.5) shotsOnMap[wI++] = shotsOnMap[i]; shotsOnMap.length = wI; } // 7.0 in-place
      updatePings(dt); // 3.3
      updateSanta(dt); // 3.5 Papai Noel bonzinho
      if (endTimer > 0 && gameState === 'playing') {
        endTimer -= dt;
        if (endTimer <= 0) {
          if (player.alive) endMatch(true, 1);
          else endMatch(false, aliveCount() + 1);
        }
      }
    }
    if (player) {
      updateDetailedPool(dt); // 5.7
      if (gameState === 'spectate') updateSpectate(dt);
      else if (gameState === 'playing' && player.alive && player.dropState !== 'landed') updatePlayerDrop(dt);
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
          car.group.visible = car === drivingCar || Math.hypot(car.x - viewPos().x, car.z - viewPos().z) < 280;
        }
      }
      if (hudAcc >= 0.05) {
      const pc = presentsCountEl; // 7.0 cacheado
      if (pc) pc.textContent = `${Math.min(natalState.presentes, PRESENT_GOAL)}/${PRESENT_GOAL}`;
      const zt = zoneHudText();
      const w = currentWeapon(player);
      hud.update({
        alive: aliveCount(), kills: player.kills,
        hp: player.hp, shield: player.shield,
        heals: player.heals, barriers: player.barrierCharges,
        weaponName: `${weaponLabel(w)} · AUTO` + (player.weapons.length > 1 ? ' ⇄' : ''),
        weaponRarityCss: RARITIES[rarityOf(w)].corCss,
        mag: w.mag, reserve: player.reserve[w.id],
        reloading: player.reloadT > 0,
        reloadFrac: player.reloadT > 0 && player.reloadTotal ? 1 - player.reloadT / player.reloadTotal : 0,
        healFrac: player.healT > 0 && player.healTotal ? 1 - player.healT / player.healTotal : 0,
        lowMag: w.mag <= Math.max(2, Math.ceil(effDef(player).pente * 0.22)),
        spreadPx: 16 + (player.bloom || 0) * 22 * (1 - adsT * 0.7) + clamp(Math.hypot(player.velX || 0, player.velZ || 0) / 7, 0, 1) * 8 * (1 - adsT),
        heading: camYaw,
        zoneText: zt.text, zoneWarn: zt.warn,
        firing: input.firing && player.alive && player.dropState === 'landed',
        ads: adsT > 0.4, target: adsT > 0.35 && player.dropState === 'landed' && enemyUnderCrosshair(), // 4.2 mira vermelha no inimigo scope: adsT > 0.75 && (currentWeapon(player).id === 'sniper' || currentWeapon(player).att?.mira === 'mira4x'),
        smokes: player.smokes, bigHeals: player.bigHeals, energy: player.energy,
        grenades: player.grenades[player.grenadeType],
        grenadeTotal: player.grenades.frag + player.grenades.flash + player.grenades.fire,
        launchpads: player.launchpads || 0, cells: player.cells || 0, // 3.4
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
      // 7.0: ícones de som a ~20 Hz com compactação in-place (era 60 Hz
      // alocando filter/map/sort por frame mesmo sem som nenhum).
      soundAcc += dt;
      if (soundAcc >= 0.05) {
        soundAcc = 0;
        let wIdx = 0;
        for (let i = 0; i < soundEvents.length; i++) {
          if (matchTime - soundEvents[i].t < 1.15) soundEvents[wIdx++] = soundEvents[i];
        }
        soundEvents.length = wIdx;
        const inds = [];
        for (const ev of soundEvents) {
          const ind = soundIndicator({ dx: ev.x - player.pos.x, dz: ev.z - player.pos.z, camYaw, kind: ev.kind });
          if (ind) inds.push({ angle: ind.angle, strength: ind.strength * (1 - (matchTime - ev.t) / 1.15), kind: ev.kind });
        }
        inds.sort((a, b) => b.strength - a.strength);
        hud.soundIndicators(inds.slice(0, 6));
      }
      if (minimapAcc >= 0.085) {
      minimapAcc = 0;
      hud.drawMinimap(viewPos(), camYaw, {
        x: zone.x, z: zone.z, r: zone.r,
        nextX: zone.mode === 'encolhendo' ? zone.toX : null,
        nextZ: zone.toZ, nextR: zone.mode === 'encolhendo' ? zone.toR : null,
      }, shotsOnMap.filter((s) => Math.hypot(s.x - player.pos.x, s.z - player.pos.z) < 90).slice(-10), // 4.2 minimapa limpo
      airdrops.find((d) => !d.taken) || null,
      plane && !plane.gone ? {
        x1: plane.startX, z1: plane.startZ, x2: plane.endX, z2: plane.endZ,
        x: plane.x, z: plane.z, active: player.dropState === 'plane',
      } : null,
      vehicles.filter((v) => Math.hypot(v.x - player.pos.x, v.z - player.pos.z) < 240).slice(0, 14), bosses, pings, santaNpc); // 4.2 só veículos perto // 3.5 🎅 no minimapa
      if (bigMapOpen) drawBigMap();
      }
    }
  }

  updateJuice(dt);
  if (world.clouds) world.clouds.position.x = Math.sin(performance.now() * 0.00002) * 20;
  if (world.neonFx) { // 7.0 Cidade Neon viva: roda-gigante, trem e anéis
    const nt = performance.now() * 0.001;
    world.neonFx.wheel.rotation.z = nt * 0.14;
    world.neonFx.tram.position.x = -80 + Math.sin(nt * 0.11) * 42;
    world.neonFx.rings.forEach((r, i) => { r.rotation.z = nt * (0.5 + i * 0.13); r.position.y = 30 + Math.sin(nt * 1.3 + i * 1.7) * 0.9; });
  }
  renderer.render(gameState === 'wait' && waitIsland ? waitIsland.scene : scene, camera);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  if (gameState !== 'playing') camera.fov = camera.aspect < 0.8 ? 74 : 68; // 5.9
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
const closeLobbyPanel = () => {
  lobbyPanel.classList.remove('open');
  for (const b of document.querySelectorAll('[data-panel]')) b.classList.remove('active');
};
document.getElementById('panel-close')?.addEventListener('click', closeLobbyPanel);
// 5.5: tocar fora do painel fecha — e a camada bloqueia o toque de
// atravessar pros botões do lobby atrás dele.
document.getElementById('panel-backdrop')?.addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation(); closeLobbyPanel();
});
document.getElementById('btn-again').addEventListener('click', () => {
  if (net.active && online) {
    // Online: sai da sala encerrada e procura outra partida.
    online.leaveRoom(); net.active = false; net.roster = [];
    returnToLobby();
    online.openPanel();
    online.queue();
  } else startMatchWithTransition();
});
document.getElementById('btn-lobby')?.addEventListener('click', returnToLobby);
document.getElementById('btn-spectate')?.addEventListener('click', () => { unlockAudio(); startSpectate(); });
document.getElementById('btn-spectate-leave')?.addEventListener('click', returnToLobby);

// 5.3 sair da partida durante o jogo (solo e online): toque 1 pede
// confirmação no próprio botão, toque 2 sai pro lobby.
let leaveConfirmUntil = 0;
const btnLeaveMatch = document.getElementById('btn-leave-match');
btnLeaveMatch?.addEventListener('click', () => {
  if (Date.now() < leaveConfirmUntil) {
    leaveConfirmUntil = 0;
    btnLeaveMatch.classList.remove('confirm');
    btnLeaveMatch.textContent = '🚪';
    closeBigMap();
    returnToLobby(); // online: leaveRoom dentro do returnToLobby
    hud.toast('🚪 Você saiu da partida.');
  } else {
    leaveConfirmUntil = Date.now() + 5000;
    btnLeaveMatch.classList.add('confirm');
    btnLeaveMatch.textContent = 'Sair?';
    setTimeout(() => {
      if (Date.now() >= leaveConfirmUntil) {
        btnLeaveMatch.classList.remove('confirm');
        btnLeaveMatch.textContent = '🚪';
      }
    }, 5100);
  }
});

// 5.3 mapa grande: tocar/clicar no minimapa abre; ✕, tocar fora, M ou
// Esc fecham. Desenha jogador, zona/próxima, cidade, pings, boss, drop.
let bigMapOpen = false;
function drawBigMap() {
  const c = document.getElementById('big-map-canvas');
  if (!c || !player || !zone) return;
  const ctx = c.getContext('2d');
  const S = c.width;
  const scale = S / (MAP_RADIUS * 2.15);
  const toMap = (x, z) => [S / 2 + x * scale, S / 2 + z * scale];
  ctx.clearRect(0, 0, S, S);
  const desertMap = currentMap === 'deserto';
  const neonMap = currentMap === 'neon';
  ctx.fillStyle = neonMap ? '#0d0d2e' : desertMap ? '#c98a4e' : '#1d5f7a'; ctx.fillRect(0, 0, S, S); // mar / cânion / noite
  ctx.fillStyle = neonMap ? '#23234a' : desertMap ? '#eec98e' : '#67b34d';
  ctx.beginPath(); ctx.arc(S / 2, S / 2, MAP_RADIUS * scale, 0, Math.PI * 2); ctx.fill();
  const [cx0, cy0] = toMap(CITY.minX, CITY.minZ);
  const [cx1, cy1] = toMap(CITY.maxX, CITY.maxZ);
  ctx.fillStyle = neonMap ? 'rgba(70,40,120,.95)' : desertMap ? 'rgba(150,110,80,.95)' : 'rgba(120,130,140,.9)'; ctx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  { // 7.0.1: encolhe a fonte até o rótulo caber no retângulo da cidade
    const label = neonMap ? '🧪 LABORATÓRIO' : desertMap ? '🏭 REFINARIA' : '🏙️ NOVA LARANJA';
    let fs = 22;
    ctx.font = `900 ${fs}px system-ui, sans-serif`;
    while (fs > 11 && ctx.measureText(label).width > (cx1 - cx0) - 8) { fs -= 1; ctx.font = `900 ${fs}px system-ui, sans-serif`; }
    ctx.fillText(label, (cx0 + cx1) / 2, (cy0 + cy1) / 2 + fs / 3);
  }
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText(neonMap ? '🌆 Centro Neon' : desertMap ? '🌴 Oásis' : '🎄 Praça', ...toMap(0, 120));
  if (neonMap) { ctx.fillText('🎡 Parque Neon', ...toMap(-170, 440)); ctx.fillText('🚈 Estação Neon', ...toMap(-80, -300)); ctx.fillText('🏙️ Bairros Neon', ...toMap(-470, -610)); ctx.fillText('🌉 Ponte Neon', ...toMap(430, 470)); }
  if (desertMap) { ctx.fillText('🏜️ Cânion', ...toMap(-560, -560)); ctx.fillText('🏠 Vila Adobe', ...toMap(-140, 140)); ctx.fillText('🌵 Dunas', ...toMap(430, 470)); ctx.fillText('🤠 Vila Western', ...toMap(-170, 440)); ctx.fillText('🔺 Ruínas', ...toMap(-80, -300)); }
  const [zx, zy] = toMap(zone.x, zone.z);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(zx, zy, zone.r * scale, 0, Math.PI * 2); ctx.stroke();
  if (zone.mode === 'encolhendo' && zone.toR) {
    const [nx, ny] = toMap(zone.toX, zone.toZ);
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(nx, ny, zone.toR * scale, 0, Math.PI * 2); ctx.stroke();
  }
  if (plane && !plane.gone) {
    const [x1, y1] = toMap(plane.startX, plane.startZ);
    const [x2, y2] = toMap(plane.endX, plane.endZ);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 4; ctx.setLineDash([14, 11]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
  }
  const drop = airdrops.find((d) => !d.taken);
  if (drop) {
    const [ax, ay] = toMap(drop.x, drop.z);
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#7a4d00'; ctx.lineWidth = 3;
    ctx.fillRect(ax - 13, ay - 13, 26, 26); ctx.strokeRect(ax - 13, ay - 13, 26, 26);
  }
  ctx.font = '34px system-ui, sans-serif';
  for (const b of bosses) {
    if (!b.alive) continue;
    const [bx, by] = toMap(b.pos.x, b.pos.z);
    ctx.fillText(b.minimapIcon || '👑', bx, by + 12);
  }
  if (santaNpc && santaNpc.alive) {
    const [sx, sy] = toMap(santaNpc.pos.x, santaNpc.pos.z);
    ctx.fillText('🎅', sx, sy + 12);
  }
  const icons = { inimigo: '⚔️', perigo: '⚠️', loot: '📦', ir: '📍' };
  for (const pg of pings) {
    const [mx, my] = toMap(pg.x, pg.z);
    ctx.fillText(icons[pg.kind] || '📍', mx, my + 12);
  }
  const [px, py] = toMap(player.pos.x, player.pos.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(-camYaw);
  ctx.fillStyle = '#ff7b1c'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(16, 17); ctx.lineTo(-16, 17); ctx.closePath();
  ctx.fill(); ctx.stroke(); ctx.restore();
}
function openBigMap() {
  if (gameState !== 'playing' && gameState !== 'spectate') return;
  bigMapOpen = true;
  document.getElementById('big-map')?.classList.remove('hidden');
  drawBigMap();
}
function closeBigMap() {
  bigMapOpen = false;
  document.getElementById('big-map')?.classList.add('hidden');
}
document.getElementById('minimap')?.addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation();
  if (bigMapOpen) closeBigMap(); else openBigMap();
});
document.getElementById('big-map-close')?.addEventListener('click', closeBigMap);
document.getElementById('big-map')?.addEventListener('pointerdown', (e) => {
  if (e.target.id === 'big-map') closeBigMap(); // tocar fora fecha
});
window.addEventListener('keydown', (e) => {
  const t = e.target; // 5.5: digitando, tecla é do campo
  if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  if (e.code === 'KeyM') { if (bigMapOpen) closeBigMap(); else openBigMap(); }
  if (e.code === 'Escape' && bigMapOpen) closeBigMap();
});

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
        : skin.passe ? '🎟️ Passe' : skin.evento ? '🎁 Evento' : `🪙 ${fmtCoins(skin.preco)}`;
      return `<button class="shop-card${equipped ? ' equipped' : ''}${!owned && !afford ? ' cant-afford' : ''}" data-skin="${skin.id}">
        <div class="shop-swatch" style="background:linear-gradient(135deg, ${hex(skin.camisa)} 55%, ${hex(skin.calca)} 55%)">${skin.emoji}</div>
        <div class="shop-name">${skin.nome}</div>
        <div class="shop-tier tier-${(skin.tier || 'Comum').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}">${skin.tier || 'Comum'}</div>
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
  // 5.1 local primeiro: compra/equipar vale no aparelho na hora; o
  // servidor só valida/guarda backup se estiver conectado.
  const result = buyOrEquip(shopState, card.dataset.skin);
  if (result.ok) {
    saveShop(shopState);
    lobby.setSkin(getSkin(shopState.equipada));
    sfx.buy(); // 3.4: som de compra próprio
    if (online && online.serverSaveActive) online.economy('buySkin', { id: card.dataset.skin });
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
      html += `<button class="pass-card ${cls}${r.marco ? ' marco' : ''}" data-pass-level="${lvl}">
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
  const result = buyPass(passState, shopState); // 5.1 local primeiro
  if (result.ok) {
    savePass(passState); saveShop(shopState); sfx.buy();
    if (online && online.serverSaveActive) online.economy('buyPass');
  }
  updateShopUI();
  updatePassUI(result.msg);
});
document.getElementById('pass-grid')?.addEventListener('click', (e) => {
  const card = e.target.closest('[data-pass-level]');
  if (!card) return;
  unlockAudio();
  const result = claimReward(passState, shopState, parseInt(card.dataset.passLevel, 10)); // 5.1 local primeiro
  if (result.ok) {
    savePass(passState); saveShop(shopState); sfx.coin();
    lobby.setEmote(passState.emote);
    updateShopUI();
    if (online && online.serverSaveActive) online.economy('claimPass', { level: parseInt(card.dataset.passLevel, 10) });
  }
  updatePassUI(result.msg);
});
updatePassUI();

// ---------- 3.4: missões + estatísticas (painel do lobby) ----------
function missionRow(m) {
  const pct = Math.round((m.progresso / m.meta) * 100);
  const btn = m.resgatada ? '<span class="mission-done">✅ Resgatada</span>'
    : m.completa ? `<button type="button" class="mission-claim" data-claim="${m.id}">🎁 Resgatar</button>`
      : `<span class="mission-prog">${m.progresso}/${m.meta}</span>`;
  return `<div class="mission-row${m.completa && !m.resgatada ? ' complete' : ''}">
    <div class="mission-main"><b>${m.icone} ${m.nome}</b>
    <small>🪙 ${fmtCoins(m.moedas)} · ⭐ ${m.xp} XP</small>
    <div class="mission-bar"><div style="width:${pct}%"></div></div></div>${btn}</div>`;
}
function updateProgressUI(msg = '') {
  const { diarias, semanais } = missionsOf(progressState);
  const dEl = document.getElementById('missions-daily');
  const wEl = document.getElementById('missions-weekly');
  if (dEl) dEl.innerHTML = diarias.map(missionRow).join('');
  if (wEl) wEl.innerHTML = semanais.map(missionRow).join('');
  const st = progressState.stats;
  const tempo = st.tempoSeg >= 3600
    ? `${Math.floor(st.tempoSeg / 3600)}h ${Math.floor((st.tempoSeg % 3600) / 60)}min`
    : `${Math.floor(st.tempoSeg / 60)}min`;
  const statsEl = document.getElementById('profile-stats');
  if (statsEl) {
    statsEl.innerHTML = [
      ['🎮 Partidas', st.partidas], ['🏆 Vitórias', st.vitorias],
      ['🏅 Top 10', st.top10], ['🎯 Abates', st.abates],
      ['💀 Mortes', st.mortes], ['⚖️ K/D', kdOf(st).toFixed(2)],
      ['💥 Dano total', fmtCoins(st.dano)], ['🎯 Precisão', accuracyOf(st) + '%'],
      ['⏱️ Tempo jogado', tempo], ['🥇 Melhor posição', '#' + st.melhorPosicao],
    ].map(([k, v]) => `<div class="stat-cell"><small>${k}</small><b>${v}</b></div>`).join('');
  }
  const histEl = document.getElementById('profile-history');
  if (histEl) {
    histEl.innerHTML = st.historico.length
      ? st.historico.map((h) => `<div class="history-row"><b>${h.won ? '🏆 VITÓRIA' : '#' + h.pos}</b><span>🎯 ${h.kills} abates · ${Math.floor(h.seg / 60)}:${String(h.seg % 60).padStart(2, '0')}</span><small>${h.data.split('-').reverse().join('/')}</small></div>`).join('')
      : '<p class="panel-tip">Nenhuma partida ainda — joga uma aí! 🪂</p>';
  }
  const msgEl = document.getElementById('missions-msg');
  if (msgEl && msg) msgEl.textContent = msg;
  // Badge no botão Missões quando há recompensa esperando.
  const pending = [...diarias, ...semanais].some((m) => m.completa && !m.resgatada);
  const btn = document.querySelector('[data-panel="missoes"]');
  if (btn) btn.innerHTML = `<span>🎯</span>Missões${pending ? ' <b class="mission-badge">!</b>' : ''}`;
}
document.getElementById('panel-missoes')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-claim]');
  if (!btn) return;
  unlockAudio();
  const result = claimMission(progressState, btn.dataset.claim); // 5.1 local primeiro
  if (result.ok) {
    shopState.moedas += result.moedas;
    const xp = addPassXp(passState, result.xp);
    saveProgress(progressState);
    saveShop(shopState);
    savePass(passState);
    sfx.missionDone();
    updateShopUI();
    updatePassUI(xp.levelUp ? `⭐ Subiu para o Nv. ${xp.level} do passe!` : '');
    if (online && online.serverSaveActive) {
      const now = new Date();
      const dk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
      const wk = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
      online.economy('claimMission', { id: btn.dataset.claim, dateKey: dk, weekKey: wk });
    }
  }
  updateProgressUI(result.msg);
});
updateProgressUI();

// ---------- 3.5 painel do evento de Natal (lobby) ----------
function updateNatalUI(msg = '') {
  const count = document.getElementById('natal-count');
  if (count) count.textContent = `🎁 ${Math.min(natalState.presentes, PRESENT_GOAL)}/${PRESENT_GOAL} presentes`;
  const bar = document.getElementById('natal-bar-fill');
  if (bar) bar.style.width = `${Math.min(100, (natalState.presentes / PRESENT_GOAL) * 100)}%`;
  const btn = document.getElementById('btn-claim-natal');
  if (btn) {
    const check = canClaimEventSkin(natalState, new Date(), natalForce);
    btn.disabled = natalState.skinResgatada;
    btn.textContent = natalState.skinResgatada ? '🎅 Skin de Natal resgatada!'
      : check.ok ? '🎁 Resgatar skin Papai Noel Lendário!'
      : natalState.presentes >= PRESENT_GOAL ? '🔒 Libera dia 20/12'
      : `🎁 Faltam ${PRESENT_GOAL - natalState.presentes} presentes`;
  }
  const msgEl = document.getElementById('natal-msg');
  if (msgEl && msg) msgEl.textContent = msg;
  else if (msgEl && !msg) {
    msgEl.textContent = isSantaDay(new Date(), natalForce)
      ? '🎅 O Papai Noel já está na Praça da árvore gigante! (30% de chance de ser o do Mal 👹)'
      : '🎅 Papai Noel aparece na Praça a partir de 20/12. Presentes já dá pra coletar!';
  }
}
document.getElementById('btn-claim-natal')?.addEventListener('click', () => {
  unlockAudio();
  const result = claimEventSkin(natalState, shopState, new Date(), natalForce); // 5.1 local primeiro
  if (result.ok) {
    saveNatal(natalState); saveShop(shopState);
    sfx.bell(); sfx.legendary();
    updateShopUI();
    if (online && online.serverSaveActive) online.economy('claimNatal', { force: natalForce });
  }
  updateNatalUI(result.msg);
});
updateNatalUI();
// 5.1: save principal é o do APARELHO. O servidor guarda uma cópia/
// backup; ao sincronizar, mescla pegando o maior/melhor dos dois —
// login NUNCA zera/reduz o save local e, se o servidor resetar, o
// aparelho restaura tudo (o mesclado volta pro servidor como backup).
function localSaveSnapshot() {
  return {
    moedas: shopState.moedas, owned: [...shopState.owned], equipada: shopState.equipada,
    pass: {
      owned: passState.owned, xp: passState.xp, claimed: [...passState.claimed],
      titulo: passState.titulo, emote: passState.emote,
      paraquedas: passState.paraquedas, placa: passState.placa,
    },
    progress: JSON.parse(JSON.stringify(progressState)),
    natal: { ...natalState },
  };
}
function mergeSavesLocal(local, server) {
  if (!server) return local;
  const union = (a, b) => [...new Set([...(a || []), ...(b || [])])];
  const bucket = (x, y, key) => {
    x = x || {}; y = y || {};
    if ((x[key] || '') !== (y[key] || '')) return (x[key] || '') > (y[key] || '') ? x : y;
    const prog = { ...(x.prog || {}) };
    for (const [k, v] of Object.entries(y.prog || {})) prog[k] = Math.max(prog[k] || 0, v || 0);
    return { [key]: x[key] || '', prog, claimed: union(x.claimed, y.claimed) };
  };
  const stL = local.progress?.stats || {}; const stS = server.progress?.stats || {};
  const stats = { ...stL };
  for (const k of Object.keys(stS)) {
    if (k === 'historico') stats.historico = (stL.historico?.length || 0) >= (stS.historico?.length || 0) ? (stL.historico || []) : stS.historico;
    else if (k === 'melhorPosicao') stats.melhorPosicao = Math.min(stL.melhorPosicao || 100, stS.melhorPosicao || 100);
    else stats[k] = Math.max(stL[k] || 0, stS[k] || 0);
  }
  const owned = union(local.owned, server.owned);
  return {
    moedas: Math.max(local.moedas || 0, server.moedas || 0),
    owned,
    equipada: owned.includes(local.equipada) ? local.equipada : (server.equipada || 'laranja'),
    pass: {
      owned: !!(local.pass?.owned || server.pass?.owned),
      xp: Math.max(local.pass?.xp || 0, server.pass?.xp || 0),
      claimed: union(local.pass?.claimed, server.pass?.claimed),
      titulo: local.pass?.titulo || server.pass?.titulo || '',
      emote: (local.pass?.emote && local.pass.emote !== 'aceno') ? local.pass.emote : (server.pass?.emote || 'aceno'),
      paraquedas: local.pass?.paraquedas ?? server.pass?.paraquedas,
      placa: local.pass?.placa ?? server.pass?.placa,
    },
    progress: {
      daily: bucket(local.progress?.daily, server.progress?.daily, 'date'),
      weekly: bucket(local.progress?.weekly, server.progress?.weekly, 'week'),
      stats,
    },
    natal: {
      presentes: Math.max(local.natal?.presentes || 0, server.natal?.presentes || 0),
      skinResgatada: !!(local.natal?.skinResgatada || server.natal?.skinResgatada),
      totalColetados: Math.max(local.natal?.totalColetados || 0, server.natal?.totalColetados || 0),
    },
  };
}
function applyServerSave(save, extra = {}) {
  if (!save) return null;
  const merged = mergeSavesLocal(localSaveSnapshot(), save);
  shopState.moedas = merged.moedas;
  shopState.owned = [...merged.owned];
  shopState.equipada = merged.equipada;
  Object.assign(passState, {
    owned: merged.pass.owned, xp: merged.pass.xp, claimed: [...merged.pass.claimed],
    titulo: merged.pass.titulo, emote: merged.pass.emote,
    paraquedas: merged.pass.paraquedas, placa: merged.pass.placa,
  });
  progressState.daily = merged.progress.daily;
  progressState.weekly = merged.progress.weekly;
  progressState.stats = merged.progress.stats;
  Object.assign(natalState, merged.natal);
  saveShop(shopState); savePass(passState); saveProgress(progressState); saveNatal(natalState);
  lobby.setSkin(getSkin(shopState.equipada));
  lobby.setEmote(passState.emote);
  updateShopUI(extra.msg || '');
  updatePassUI(extra.msg || '');
  updateProgressUI(extra.msg || '');
  updateNatalUI(extra.msg || '');
  // Resultado solo pendente (logado sem conexão na hora): envia agora.
  try {
    const pending = localStorage.getItem('ilha-pending-result');
    if (pending && online && online.connected) {
      localStorage.removeItem('ilha-pending-result');
      online.send({ t: 'soloResult', ...JSON.parse(pending) });
    }
  } catch { /* ignora */ }
  return merged; // online.js devolve pro servidor se tiver algo a mais
}

// ---------- 5.2 MENU DO DONO (execução local autorizada) ----------
// Só roda com adminExec vindo do servidor depois do código do dono.
// Solo: tudo funciona. Online: o que mexe em bots/zona/boss vale de
// verdade se o dono for o host; sem ser host, o snapshot do host manda.
function adminToast(text) { hud.toast(text); }
function adminFrontPos(dist = 3.2) {
  return {
    x: player.pos.x - Math.sin(player.yaw) * dist,
    z: player.pos.z - Math.cos(player.yaw) * dist,
  };
}
function adminSpawnBoss(evil = false) {
  const at = adminFrontPos(9);
  if (evil) {
    const skin = getSkin('noel_mal');
    const parts = makeCharacter(skin.camisa, false, '', 1.75, skin); // 5.8.1: Noel do Mal mantém o tamanho visual
    if (parts.hpSprite) parts.hpSprite.visible = false;
    if (parts.nameSprite) parts.nameSprite.visible = false;
    parts.group.position.set(at.x, 0, at.z);
    dynamicGroup.add(parts.group);
    const boss = {
      name: '👹 PAPAI NOEL DO MAL', isBoss: true, isEvilSanta: true, minimapIcon: '👹',
      isPlayer: false, weaponId: 'maldicao', parts,
      pos: new THREE.Vector3(at.x, 0, at.z), velY: 0,
      yaw: rand(0, Math.PI * 2), hp: EVIL_HP, maxHp: EVIL_HP, shield: 0,
      bossIndex: bosses.length, netTarget: null,
      alive: true, dropState: 'landed', crouch: false, crouchT: 0,
      fireCd: 1, meleeCd: 0, walkPhase: 0,
      damageDealt: 0, kills: 0, recoilT: 0, updateAcc: 0, roared: false,
      dmgPlayer: EVIL_DMG_PLAYER, dmgBot: [22, 32], meleePlayer: EVIL_MELEE_PLAYER, meleeBot: 40,
    };
    bosses.push(boss);
    targetList = bots.concat(bosses);
    return boss;
  }
  const def = BOSS_DEFS[bosses.length % BOSS_DEFS.length];
  const parts = makeBossMesh();
  parts.group.position.set(at.x, 0, at.z);
  dynamicGroup.add(parts.group);
  const boss = {
    name: def.name, isBoss: true, isPlayer: false, weaponId: def.weaponId,
    parts, pos: new THREE.Vector3(at.x, 0, at.z), velY: 0,
    yaw: rand(0, Math.PI * 2), hp: BOSS_HP, maxHp: BOSS_HP, shield: 0,
    bossIndex: bosses.length, netTarget: null,
    alive: true, dropState: 'landed', crouch: false, crouchT: 0,
    fireCd: 1, meleeCd: 0, walkPhase: 0,
    damageDealt: 0, kills: 0, recoilT: 0, updateAcc: 0, roared: false,
  };
  bosses.push(boss);
  targetList = bots.concat(bosses);
  return boss;
}
function onAdminMsg(msg) {
  if (msg.t === 'adminStatus' || msg.t === 'adminResult') {
    adminPanel?.onServerMsg(msg);
    return;
  }
  if (msg.t === 'adminGrant') {
    // Presente do dono cai direto no save local (principal) e salva.
    if (msg.moedas) shopState.moedas += msg.moedas;
    if (msg.presentes) addPresents(natalState, msg.presentes);
    if (msg.xp) addPassXp(passState, msg.xp);
    saveShop(shopState); savePass(passState); saveNatal(natalState);
    updateShopUI(); updatePassUI(); updateNatalUI();
    hud.centerMessage(`👑 O dono te deu: ${msg.moedas ? msg.moedas.toLocaleString('pt-BR') + ' moedas ' : ''}${msg.presentes ? msg.presentes + ' presentes ' : ''}${msg.xp ? msg.xp + ' XP' : ''}`.trim(), 3.2);
    if (player) spawnBurst({ x: player.pos.x, y: player.pos.y + 1.6, z: player.pos.z }, [0xffd23f, 0xfff3b0], 26, 3.4, 0.9, 3);
    return;
  }
  if (msg.t !== 'adminExec') return;
  const cmd = msg.cmd;
  const inMatch = player && (gameState === 'playing' || gameState === 'spectate');
  const partyAt = inMatch
    ? { x: player.pos.x, y: player.pos.y + 2.2, z: player.pos.z }
    : { x: 0, y: 3, z: 0 };
  if (cmd === 'confetti') { spawnBurst(partyAt, [0xff2bd6, 0x21e6ff, 0xffd23f, 0x8dff9a, 0xff8c2e], 44, 5, 1.1, 4); adminToast('🎉 Confete do dono!'); return; }
  if (cmd === 'fireworks') {
    for (let i = 0; i < 3; i++) {
      spawnBurst({ x: partyAt.x + rand(-6, 6), y: partyAt.y + 4 + i * 2, z: partyAt.z + rand(-6, 6) },
        [0xffd23f, 0xff2bd6, 0x21e6ff], 34, 5.5, 1.15, 2.4);
    }
    sfx.explosion(); adminToast('🎆 Fogos do dono!'); return;
  }
  if (cmd === 'coinrain') {
    for (let i = 0; i < 4; i++) {
      spawnBurst({ x: partyAt.x + rand(-3, 3), y: partyAt.y + 3.5, z: partyAt.z + rand(-3, 3) },
        [0xffd23f, 0xffb703], 22, 1.6, 1.2, 0.4);
    }
    sfx.pickup(); adminToast('🪙 Chuva de moedas!'); return;
  }
  if (!inMatch || !player.alive) { adminToast('👑 Entre numa partida pra usar isso.'); return; }
  switch (cmd) {
    case 'heal':
      player.hp = PLAYER_HP; player.healT = 0;
      spawnBurst({ x: player.pos.x, y: player.pos.y + 1.2, z: player.pos.z }, [0x69f0ae, 0xffffff], 22, 2.4, 0.8, 2.6);
      adminToast('❤️ Vida cheia, dono!'); break;
    case 'shield':
      player.shield = 100;
      spawnBurst({ x: player.pos.x, y: player.pos.y + 1.2, z: player.pos.z }, [0x21e6ff, 0xbfe9ff], 22, 2.4, 0.8, 2.6);
      adminToast('🛡️ Escudo cheio!'); break;
    case 'god':
      adminFx.god = !adminFx.god;
      adminToast(adminFx.god ? '😇 Invencível LIGADO' : '😇 Invencível desligado'); break;
    case 'speed':
      adminFx.speed = adminFx.speed > 1 ? 1 : 2;
      adminToast(adminFx.speed > 1 ? '💨 Velocidade x2' : '💨 Velocidade normal'); break;
    case 'jump':
      adminFx.jump = adminFx.jump > 1 ? 1 : 2.1;
      adminToast(adminFx.jump > 1 ? '🦘 Pulo gigante LIGADO' : '🦘 Pulo normal'); break;
    case 'fullItems':
      player.heals = Math.max(player.heals, 6);
      player.bigHeals = Math.max(player.bigHeals, 3);
      player.barrierCharges = Math.max(player.barrierCharges, 6);
      player.smokes = Math.max(player.smokes, 4);
      player.energy = Math.max(player.energy, 4);
      player.launchpads = Math.max(player.launchpads || 0, 3);
      player.cells = Math.max(player.cells || 0, 3);
      player.grenades = { frag: Math.max(player.grenades.frag, 4), flash: Math.max(player.grenades.flash, 3), fire: Math.max(player.grenades.fire, 3) };
      for (const id of Object.keys(player.reserve)) player.reserve[id] = Math.max(player.reserve[id], 240);
      adminToast('🎒 Itens e munição cheios!'); break;
    case 'teleport': {
      const spots = {
        cidade: { x: CITY.x, z: CITY.z },
        praca: { x: SANTA_POS.x, z: SANTA_POS.z },
        zona: zone ? { x: zone.x, z: zone.z } : { x: 0, z: 0 },
        aleatorio: { x: rand(-520, 520), z: rand(-520, 520) },
      };
      const to = spots[msg.place] || spots.aleatorio;
      spawnBurst({ x: player.pos.x, y: player.pos.y + 1.2, z: player.pos.z }, [0xc77dff, 0x21e6ff], 26, 3, 0.8, 3);
      player.pos.x = to.x; player.pos.z = to.z;
      player.pos.y = groundHeight(player.pos, 30, collidersNear(to.x, to.z, 3));
      player.velY = 0; player.dropState = 'landed';
      spawnBurst({ x: to.x, y: player.pos.y + 1.2, z: to.z }, [0xc77dff, 0xffd23f], 26, 3, 0.8, 3);
      adminToast('🌀 Teleportado!'); break;
    }
    case 'spawnLoot': {
      const types = ['kitmedico', 'cura', 'placa', 'colete', 'municaogrande', 'celula'];
      types.forEach((type, i) => {
        const a = (i / types.length) * Math.PI * 2;
        spawnLootItem(type, player.pos.x + Math.cos(a) * 2.6, player.pos.y, player.pos.z + Math.sin(a) * 2.6,
          { rarity: 'epico' });
      });
      adminToast('📦 Loot bom ao seu redor!'); break;
    }
    case 'spawnWeapon': {
      const id = WEAPONS[msg.weapon] ? msg.weapon : 'ourofuzil';
      const at = adminFrontPos(2.6);
      spawnLootItem('arma', at.x, player.pos.y, at.z, { weaponId: id, rarity: 'lendario' });
      adminToast(`👑 ${WEAPONS[id].nome} lendária na sua frente!`); break;
    }
    case 'giveWeapon': {
      const id = WEAPONS[msg.weapon] ? msg.weapon : 'ourofuzil';
      const w = mkWeapon(id, 'lendario');
      w.mag = effWeapon(WEAPONS[id], w).pente;
      const same = player.weapons.findIndex((x) => x.id === id);
      if (same >= 0) { player.weapons[same] = w; player.current = same; }
      else if (player.weapons.length < 2) { player.weapons.push(w); player.current = player.weapons.length - 1; }
      else { player.weapons[player.current] = w; }
      player.reserve[id] = Math.max(player.reserve[id] || 0, WEAPONS[id].pente * 6);
      syncGunModel(player);
      spawnBurst({ x: player.pos.x, y: player.pos.y + 1.4, z: player.pos.z }, [0xffd23f, 0xfff3b0], 28, 3.2, 0.9, 3);
      adminToast(`🔫 ${WEAPONS[id].nome} lendária na mão!`); break;
    }
    case 'spawnVehicle': {
      const tipo = VEHICLE_TYPES[msg.vehicle] ? msg.vehicle : 'esportivo';
      const at = adminFrontPos(6);
      const stats = VEHICLE_TYPES[tipo];
      const { group, wheels } = makeVehicleMesh(tipo, 0xffd23f);
      dynamicGroup.add(group);
      const car = {
        group, wheels, color: 0xffd23f, tipo, stats,
        x: at.x, z: at.z, yaw: player.yaw, speed: 0, steer: 0,
        collider: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, top: stats.top },
      };
      syncVehicle(car);
      vehicles.push(car);
      refreshColliders();
      adminToast(`🏎️ ${stats.nome} spawnado!`); break;
    }
    case 'spawnBoss':
      if (net.active && !net.host) { adminToast('👑 Online sem ser host: boss só vale na sua tela.'); }
      adminSpawnBoss(false); adminToast('👹 Boss spawnado na sua frente!'); break;
    case 'spawnEvil':
      if (net.active && !net.host) { adminToast('👑 Online sem ser host: Noel do Mal só vale na sua tela.'); }
      adminSpawnBoss(true); adminToast('🎅 Papai Noel do Mal spawnado!'); break;
    case 'zonePause':
      adminFx.zonePaused = !adminFx.zonePaused;
      adminToast(adminFx.zonePaused ? '⏸️ Zona pausada' : '▶️ Zona andando'); break;
    case 'zoneClose':
      if (zone) {
        zone.mode = 'encolhendo';
        zone.timer = Math.min(zone.timer, 6);
        zone.fromX = zone.x; zone.fromZ = zone.z; zone.fromR = zone.r;
        zone.toR = Math.max(30, zone.r * 0.45);
        zone.toX = zone.x; zone.toZ = zone.z;
      }
      adminToast('🌀 Zona fechando agora!'); break;
    case 'killBots': {
      if (net.active && !net.host) { adminToast('👑 Online sem ser host: quem manda nos bots é o host.'); break; }
      let n = 0;
      for (const b of bots) {
        if (b.alive && !b.isRemote) { kill(b, player); n++; }
      }
      adminToast(`☠️ ${n} bots eliminados pelo dono!`); break;
    }
    case 'timeSkip':
      matchTime += 60;
      if (zone) zone.timer = Math.max(0, zone.timer - 60);
      adminToast('⏩ +1 minuto de partida'); break;
    default:
      break;
  }
}

// 5.1: cliente online (save local principal + backup no servidor, party, espera 3D, desconexão real).
online = new OnlineClient({
  getSkinId: () => shopState.equipada,
  getLocalSave: () => localSaveSnapshot(),
  onSave: (save, extra) => applyServerSave(save, extra),
  onMatchStart: (data) => startOnlineMatch(data),
  onEvent: (msg) => onNetEvent(msg),
  onAdmin: (msg) => onAdminMsg(msg),
  onAnnounce: (msg) => {
    hud.centerMessage(`📣 ${msg.text}`, 4);
    hud.feed(`📣 ${msg.from || 'dono'}: ${msg.text}`);
  },
  onProfile: (profile, info) => {
    const el = document.getElementById('profile-name');
    if (el && profile?.name) el.textContent = profile.name;
    const idEl = document.getElementById('profile-id'); // 5.2 ID único visível
    if (idEl) idEl.textContent = profile?.code ? `🆔 ID: ${profile.code}` : '🆔 ID: entre no Online';
    adminPanel?.onAuth(profile, info || {}); // 5.4 👑 só pro dono
  },
  onEnterWait: () => enterWaitUI(),
  onRoom: (room) => {
    // Party: líder procurou e este cliente foi puxado pra espera junto.
    if (gameState === 'menu' || gameState === 'ended') enterWaitUI();
    if (gameState === 'wait' && waitIsland) {
      waitIsland.syncRoom(room, online.profile?.id, shopState.equipada, online.profile?.name);
      updateWaitHud(room);
    }
  },
  onWaitState: (msg) => { if (waitIsland) waitIsland.remoteState(msg); },
  onLeftRoom: () => { if (gameState === 'wait') returnToLobby(); },
  onConnectionLost: () => {
    netFrozen = true;
    input.active = false;
    document.getElementById('conn-lost')?.classList.remove('hidden');
  },
  onReconnected: () => {
    netFrozen = false;
    document.getElementById('conn-lost')?.classList.add('hidden');
    if (gameState === 'playing' || gameState === 'wait' || gameState === 'spectate') input.active = true;
  },
  onConnectionDead: () => {
    netFrozen = false;
    document.getElementById('conn-lost')?.classList.add('hidden');
    net.active = false; net.roster = [];
    returnToLobby();
    hud.toast('📡 Sem conexão: você saiu da partida online.');
  },
});
adminPanel = new AdminPanel({
  getOnline: () => online,
  skins: SKINS.map((sk) => ({ id: sk.id, nome: sk.nome || sk.id })),
  weapons: WEAPONS,
});
// 5.4 conta lembrada: nome/ID já aparecem no lobby ao abrir, e o 👑 só
// aparece se este aparelho/conta for o dono (servidor confirma no login).
if (online.savedAccount?.code) {
  const idEl = document.getElementById('profile-id');
  if (idEl) idEl.textContent = `🆔 ID: ${online.savedAccount.code}`;
  const nameEl = document.getElementById('profile-name');
  if (nameEl && online.savedAccount.name) nameEl.textContent = online.savedAccount.name;
}
adminPanel.onAuth(online.profile, { isOwner: online.isOwner, hasOwner: online.hasOwner });
document.getElementById('wait-hud-leave')?.addEventListener('click', () => {
  online?.leaveRoom();
  returnToLobby();
});
document.getElementById('wait-hud-start')?.addEventListener('click', () => online?.send({ t: 'startNow' }));
document.getElementById('wait-hud-copy')?.addEventListener('click', async () => {
  const link = online?.inviteLink() || '';
  try { await navigator.clipboard.writeText(link); hud.toast('🔗 Link de convite copiado!'); }
  catch { hud.toast(link || 'Sem sala ainda.'); }
});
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

// Ajuste: auto-loot (3.3)
const autolootSelect = document.getElementById('autoloot-select');
if (autolootSelect) {
  autolootSelect.value = autoLootMode;
  autolootSelect.addEventListener('change', () => {
    autoLootMode = autolootSelect.value;
    try { localStorage.setItem('ilha-autoloot', autoLootMode); } catch { /* ignora */ }
  });
}
document.getElementById('inventory-close')?.addEventListener('click', () => setInventory(false));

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
  throwGrenade, startSlide, tryJump, damageBarrier, spawnGrenadeProjectile,
  tryPickup, placePing, playerPing, setInventory, dropItem, effDef, weaponValue, isUpgradeFor,
  get pings() { return pings; },
  get autoLootMode() { return autoLootMode; },
  set autoLootMode(v) { autoLootMode = v; },
  get barriers() { return barriers; },
  get grenadeProjectiles() { return grenadeProjectiles; },
  get firePools() { return firePools; },
  get leanT() { return leanT; },
  get world() { return world; },
  get metrics() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, worldsBuilt: Object.keys(worlds), kitsState: { ...kitsState } }; },
  get weapons() { return WEAPONS; },
  get airdrops() { return airdrops; },
  get bosses() { return bosses; },
  // 3.5 Natal p/ validação headless
  get natal() { return natalState; },
  get santa() { return santaNpc; },
  get santaGiftGiven() { return santaGiftGiven; },
  updateSanta, updateNatalUI, spawnSanta, spawnPresents,
  get lootItems() { return lootItems; },
  get crouch() { return player ? player.crouch : false; },
  get dropState() { return player ? player.dropState : null; },
  get plane() { return plane; },
  jump: () => { if (player) jumpFromPlane(player); },
  get online() { return online; },
  get adminPanel() { return adminPanel; },
  get adminFx() { return adminFx; },
  onAdminMsg, syncGunModel,
  get waitIsland() { return waitIsland; },
  get lobby() { return lobby; }, // 5.7 validação headless
  get detailedPoolAcc() { return detailedPoolAcc; },
  updateDetailedPool, // 5.7 validação headless
  get netFrozen() { return netFrozen; },
  get spectateTarget() { return spectateTarget; },
  get bigMapOpen() { return bigMapOpen; }, get currentMap() { return currentMap; }, setMap, worlds, openBigMap, closeBigMap, drawBigMap, returnToLobby, startOnlineMatch,
  startSpectate, damagePlayer: (amt, atk) => damage(player, amt, atk),
  forceDisconnect: () => { try { online?.ws?.close(); } catch { /* ignora */ } },
  get renderer() { return renderer; },
  get scene() { return scene; },
  get net() { return net; },
  // 3.4: missões/estatísticas/cidade/itens p/ validação headless
  get progress() { return progressState; },
  get missions() { return missionsOf(progressState); },
  get city() { return world.city; },
  get launchPads() { return launchPads; },
  placeLaunchPad, useShieldCell, updateProgressUI, toggleVehicle, updateDriving,
  input,
};

animate();
