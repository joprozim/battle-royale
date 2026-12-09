// Personagem low-poly montado com caixas (visual próprio, sem assets externos).
// 1.4: rosto com olhos/boca, cabelo ou boné variado, mochila, colete, tênis,
// pernas e braços articulados (animação de correr/pular) e arma detalhada.
// 5.8: escala tipo Free Fire — modelo base de 2,00 m x CHAR_SCALE.
// Para aumentar/diminuir o personagem depois, ajuste SÓ CHAR_SCALE
// (e STAND_HEIGHT/CROUCH_HEIGHT em config.js na mesma proporção).
// 3.0: rosto/roupa refinados (brilho nos olhos, sobrancelha, nariz,
// laterais do cabelo, gola, mangas, bolsos/zíper, cadarço/sola) com
// geometrias compartilhadas e materiais já existentes — proporções,
// altura e hitbox iguais.
export const CHAR_SCALE = 0.97; // 5.8.1: 2,00 m x 0,97 = 1,94 m — presença maior na tela (porta de 2,05 m ainda passa)
export const CHAR_HEIGHT = 2.0 * CHAR_SCALE;
import * as THREE from 'three';
import { getTexture } from './textures.js?v=5.8.1.1.1.1.1';

// Geometrias compartilhadas (não alocar por personagem).
const torsoGeo = new THREE.BoxGeometry(0.68, 0.78, 0.38); // 4.0 ombros heroicos
const vestGeo = new THREE.BoxGeometry(0.74, 0.54, 0.46);
const beltGeo = new THREE.BoxGeometry(0.64, 0.14, 0.4);
const backpackGeo = new THREE.BoxGeometry(0.46, 0.58, 0.26);
const backpackFlapGeo = new THREE.BoxGeometry(0.48, 0.16, 0.28);
const legGeo = new THREE.BoxGeometry(0.27, 0.74, 0.32);
const shoeGeo = new THREE.BoxGeometry(0.27, 0.13, 0.42);
const headGeo = new THREE.BoxGeometry(0.44, 0.46, 0.44); // 4.0 cabeça legível
const eyeGeo = new THREE.BoxGeometry(0.07, 0.09, 0.03);
const mouthGeo = new THREE.BoxGeometry(0.14, 0.04, 0.03);
const capGeo = new THREE.BoxGeometry(0.46, 0.15, 0.46);
const brimGeo = new THREE.BoxGeometry(0.42, 0.05, 0.3);
const hairTopGeo = new THREE.BoxGeometry(0.44, 0.16, 0.44);
const hairBackGeo = new THREE.BoxGeometry(0.44, 0.34, 0.12);
const mohawkGeo = new THREE.BoxGeometry(0.12, 0.3, 0.46);
const bandanaGeo = new THREE.BoxGeometry(0.45, 0.14, 0.45);
const armGeo = new THREE.BoxGeometry(0.21, 0.6, 0.21);
const handGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const gunBodyGeo = new THREE.BoxGeometry(0.1, 0.16, 0.78);
const gunBarrelGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.34, 6);
const gunMagGeo = new THREE.BoxGeometry(0.08, 0.26, 0.12);
const gunSightGeo = new THREE.BoxGeometry(0.06, 0.1, 0.16);
const gunStockGeo = new THREE.BoxGeometry(0.09, 0.18, 0.24);
const blobGeo = new THREE.CircleGeometry(0.64, 20);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false });
// 3.0: peças de detalhe compartilhadas por todos os personagens.
const eyeShineGeo = new THREE.BoxGeometry(0.022, 0.03, 0.012);
const browGeo = new THREE.BoxGeometry(0.3, 0.032, 0.03);
const noseGeo = new THREE.BoxGeometry(0.07, 0.12, 0.05);
const hairSideGeo = new THREE.BoxGeometry(0.07, 0.36, 0.4);
const collarGeo = new THREE.BoxGeometry(0.46, 0.09, 0.42);
const cuffGeo = new THREE.BoxGeometry(0.215, 0.15, 0.215);
const zipperGeo = new THREE.BoxGeometry(0.05, 0.5, 0.03);
const pocketGeo = new THREE.BoxGeometry(0.17, 0.15, 0.045);
const soleGeo = new THREE.BoxGeometry(0.29, 0.05, 0.44);
const laceGeo = new THREE.BoxGeometry(0.17, 0.03, 0.16);
const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

const SKIN_TONES = [0xf2c49b, 0xe8b088, 0xc68642, 0x8d5524, 0xffdbac, 0xa0663a];
const HAIR_COLORS = [0x2b2118, 0x4a3220, 0x111111, 0x8a5a2b, 0xd9b36c, 0x555555];
const PANTS_COLORS = [0x33566b, 0x3a3f4a, 0x5d4a36, 0x2e4a3a, 0x4a3355, 0x6b3333];
const ESTILOS = ['bone', 'cabelo', 'moicano', 'bandana', 'capacete'];
// 3.4: personagens especiais (silhueta própria, não é só cor). Bots
// ganham um deles em ~10% dos casos; jogador desbloqueia na loja.
const ESTILOS_ESPECIAIS = ['cavaleiro', 'mech', 'ninja', 'exploradora', 'fenix', 'elfo', 'boneco', 'rena', 'noelmal', 'noelouro']; // 3.5 natalinos

// Variação determinística dos bots (mesmo nome/cor = mesmo visual).
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

// Nome flutuante do bot (canvas pequeno, sem assets externos).
function makeNameSprite(name) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.strokeText(name, 128, 44);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name, 128, 44);
  const tex = new THREE.CanvasTexture(cv);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(2.2, 0.55, 1);
  sprite.position.y = 2.55; // 5.8: nome acima da cabeça de 1,80 m
  sprite.visible = false;
  return sprite;
}

// skin (loja, só jogador): {camisa, calca, bone, cabelo, estilo, mochila,
// colete, tenis, arma, brilho}. Bots ganham aparência variada automática.
export function makeCharacter(shirtColor, isPlayer = false, name = '', visualScale = 1, skin = null) {
  const group = new THREE.Group();
  // visualScale: variação leve de altura dos bots (hitbox continua igual).
  group.scale.setScalar(CHAR_SCALE * visualScale);

  const r1 = hashSeed(name + ':' + shirtColor);
  const r2 = hashSeed(shirtColor + ':' + name + ':2');
  const r3 = hashSeed(name + ':3:' + shirtColor);
  const look = skin || {
    camisa: shirtColor,
    calca: PANTS_COLORS[Math.floor(r1 * PANTS_COLORS.length)],
    bone: shirtColor,
    cabelo: HAIR_COLORS[Math.floor(r2 * HAIR_COLORS.length)],
    pele: SKIN_TONES[Math.floor(r3 * SKIN_TONES.length)],
    estilo: r1 > 0.90
      ? ESTILOS_ESPECIAIS[Math.floor(r2 * ESTILOS_ESPECIAIS.length) % ESTILOS_ESPECIAIS.length]
      : ESTILOS[Math.floor(r1 * 7 + r2 * 3) % ESTILOS.length],
    mochila: PANTS_COLORS[Math.floor(r2 * PANTS_COLORS.length)],
    colete: 0x3c4148,
    tenis: [0xffffff, 0x222222, 0xff5252, 0x21e6ff][Math.floor(r3 * 4)],
    arma: 0x2b2b30,
    brilho: 0,
  };

  // 2.2: roupas texturizadas (tecido na camisa/calça, camuflagem no
  // colete/mochila) — textura clara tingida pela cor da skin/bot.
  const mats = { // 4.0 Standard: cor viva + leve brilho
    camisa: new THREE.MeshStandardMaterial({ color: look.camisa, map: getTexture('fabric'), roughness: 0.62 }),
    calca: new THREE.MeshStandardMaterial({ color: look.calca, map: getTexture('fabric') }),
    pele: new THREE.MeshStandardMaterial({ color: look.pele ?? 0xf2c49b }),
    bone: new THREE.MeshStandardMaterial({ color: look.bone }),
    cabelo: new THREE.MeshStandardMaterial({ color: look.cabelo }),
    mochila: new THREE.MeshStandardMaterial({ color: look.mochila, map: getTexture('camo') }),
    colete: new THREE.MeshStandardMaterial({ color: look.colete, map: getTexture('camo') }),
    tenis: new THREE.MeshStandardMaterial({ color: look.tenis }),
    arma: new THREE.MeshStandardMaterial({ color: look.arma, roughness: 0.32, metalness: 0.45 }),
    escuro: new THREE.MeshStandardMaterial({ color: 0x1c1c20 }),
  };

  const add = (parent, geo, material, x, y, z, shadow = false) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.userData.shadowPart = shadow;
    parent.add(m);
    return m;
  };

  // Pernas articuladas (pivô no quadril) + tênis
  const makeLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.16 * side, 0.8, 0);
    add(pivot, legGeo, mats.calca, 0, -0.37, 0, true);
    add(pivot, shoeGeo, mats.tenis, 0, -0.74, -0.05);
    add(pivot, soleGeo, whiteMat, 0, -0.78, -0.05);   // 3.0: sola branca
    add(pivot, laceGeo, whiteMat, 0, -0.66, -0.13);   // 3.0: cadarços
    group.add(pivot);
    return pivot;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // Tronco, colete, cinto e mochila (frente do personagem = -Z local)
  const torso = add(group, torsoGeo, mats.camisa, 0, 1.12, 0, true);
  add(group, vestGeo, mats.colete, 0, 1.16, 0, true);
  // 3.0: gola, zíper central e bolsos do colete (frente = -Z local)
  add(group, collarGeo, mats.bone, 0, 1.5, 0);
  add(group, zipperGeo, mats.escuro, 0, 1.16, -0.225);
  add(group, pocketGeo, mats.mochila, -0.18, 1.0, -0.225);
  add(group, pocketGeo, mats.mochila, 0.18, 1.0, -0.225);
  add(group, beltGeo, mats.escuro, 0, 0.78, 0);
  add(group, backpackGeo, mats.mochila, 0, 1.14, 0.33, true);
  add(group, backpackFlapGeo, mats.colete, 0, 1.38, 0.33);
  // 4.0: ombreiras, logo laranja nas costas (o que o jogador vê) e listra
  const logoMat = new THREE.MeshStandardMaterial({ color: 0xff7b1c, emissive: 0xa84800, emissiveIntensity: 0.7, roughness: 0.5 });
  for (const side of [-1, 1]) {
    const pad = add(group, new THREE.SphereGeometry(0.17, 9, 6), mats.bone, 0.42 * side, 1.48, 0); // sem sombra: LOD esconde longe
    pad.scale.set(1, 0.72, 1);
  }
  add(group, new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14), logoMat, 0, 1.2, 0.48).rotation.x = Math.PI / 2;
  add(group, new THREE.BoxGeometry(0.48, 0.09, 0.03), logoMat, 0, 0.94, 0.47);

  // Cabeça com rosto
  const head = add(group, headGeo, mats.pele, 0, 1.7, 0, true);
  add(group, eyeGeo, mats.escuro, -0.11, 1.75, -0.23);
  add(group, eyeGeo, mats.escuro, 0.11, 1.75, -0.23);
  // 3.0: brilho nos olhos, sobrancelha e nariz
  add(group, eyeShineGeo, whiteMat, -0.115, 1.765, -0.232);
  add(group, eyeShineGeo, whiteMat, 0.085, 1.765, -0.232);
  add(group, browGeo, mats.cabelo, 0, 1.84, -0.23);
  add(group, noseGeo, mats.pele, 0, 1.66, -0.235);
  add(group, mouthGeo, mats.escuro, 0, 1.57, -0.23);
  // 2.2: óculos escuros (jogador sempre; ~40% dos bots, determinístico).
  // 2.5: guardado para sumir na skin Papai Noel (barba/gorro aparecem).
  let glasses = null;
  if (isPlayer || r2 < 0.4) {
    glasses = add(group, new THREE.BoxGeometry(0.38, 0.1, 0.05),
      new THREE.MeshBasicMaterial({ color: 0x101418 }), 0, 1.74, -0.22);
  }

  // Estilos de cabeça (só um visível; topo em ~2,00 m do modelo base)
  const estilos = {};
  const capGroup = new THREE.Group();
  add(capGroup, capGeo, mats.bone, 0, 1.93, 0, true);
  add(capGroup, brimGeo, mats.bone, 0, 1.88, -0.34);
  estilos.bone = capGroup;
  const hairGroup = new THREE.Group();
  add(hairGroup, hairTopGeo, mats.cabelo, 0, 1.92, 0.02, true);
  add(hairGroup, hairBackGeo, mats.cabelo, 0, 1.78, 0.18);
  // 3.0: laterais do cabelo descendo ao lado do rosto
  add(hairGroup, hairSideGeo, mats.cabelo, -0.215, 1.76, 0.02);
  add(hairGroup, hairSideGeo, mats.cabelo, 0.215, 1.76, 0.02);
  estilos.cabelo = hairGroup;
  const mohawkGroup = new THREE.Group();
  add(mohawkGroup, mohawkGeo, mats.cabelo, 0, 1.86, 0, true);
  estilos.moicano = mohawkGroup;
  const bandanaGroup = new THREE.Group();
  add(bandanaGroup, bandanaGeo, mats.bone, 0, 1.9, 0, true);
  add(bandanaGroup, hairBackGeo, mats.cabelo, 0, 1.72, 0.18);
  add(bandanaGroup, hairSideGeo, mats.cabelo, -0.215, 1.7, 0.02);
  add(bandanaGroup, hairSideGeo, mats.cabelo, 0.215, 1.7, 0.02);
  estilos.bandana = bandanaGroup;
  // 2.0: capacete com viseira (skins do passe/astronauta e alguns bots)
  const helmetGroup = new THREE.Group();
  const helmet = add(helmetGroup, new THREE.SphereGeometry(0.3, 12, 9), mats.bone, 0, 1.76, 0, true);
  helmet.scale.set(1, 0.92, 1);
  add(helmetGroup, new THREE.BoxGeometry(0.42, 0.16, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x9fe3ff }), 0, 1.74, -0.27);
  estilos.capacete = helmetGroup;
  // 2.5: Papai Noel — gorro vermelho caído com faixa/pompom brancos,
  // barba e bigode brancos. O restante da roupa fica em santaParts.
  const santaWhite = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const santaRed = new THREE.MeshStandardMaterial({ color: 0xc62828 });
  const santaBlack = new THREE.MeshStandardMaterial({ color: 0x171717 });
  const santaGold = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xaa7700, emissiveIntensity: 0.45 });
  const noelGroup = new THREE.Group();
  add(noelGroup, new THREE.CylinderGeometry(0.24, 0.26, 0.13, 12), santaWhite, 0, 1.92, 0, true);
  const santaHat = add(noelGroup, new THREE.ConeGeometry(0.23, 0.44, 12), santaRed, 0.08, 2.14, 0.03, true);
  santaHat.rotation.z = -0.42;
  add(noelGroup, new THREE.SphereGeometry(0.09, 10, 8), santaWhite, 0.26, 2.3, 0.03);
  const beard = add(noelGroup, new THREE.ConeGeometry(0.24, 0.52, 10), santaWhite, 0, 1.38, -0.19, true);
  beard.rotation.x = Math.PI;
  beard.scale.set(1, 1, 0.62);
  add(noelGroup, new THREE.BoxGeometry(0.34, 0.09, 0.08), santaWhite, 0, 1.58, -0.23);
  add(noelGroup, new THREE.BoxGeometry(0.44, 0.42, 0.1), santaWhite, 0, 1.72, 0.19);
  estilos.noel = noelGroup;

  // ---- 3.4: personagens especiais (cabeça + acessórios de silhueta) ----
  // charParts[estilo] = peças fora da cabeça (escudo, asas, katana...),
  // ligadas/desligadas junto com o estilo em applySkinToCharacter.
  const charParts = {};
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc7d2dc, map: getTexture('metal') });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x45525e, map: getTexture('metal') });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff7b1c, emissive: 0x903c00, emissiveIntensity: 0.35 });
  const glowCyan = new THREE.MeshBasicMaterial({ color: 0x53f2ff });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x7a4a2b, map: getTexture('camo') });
  const mkParts = (key) => { const g = new THREE.Group(); g.visible = false; group.add(g); charParts[key] = [g]; return g; };

  // 🛡️ Cavaleiro: elmo fechado com pluma laranja, escudo e espada nas costas
  const cavGroup = new THREE.Group();
  const helm = add(cavGroup, new THREE.CylinderGeometry(0.27, 0.3, 0.52, 12), steelMat, 0, 1.76, 0, true);
  add(cavGroup, new THREE.SphereGeometry(0.27, 12, 8), steelMat, 0, 2.0, 0, true);
  add(cavGroup, new THREE.BoxGeometry(0.3, 0.07, 0.05), mats.escuro, 0, 1.8, -0.28); // viseira
  add(cavGroup, new THREE.BoxGeometry(0.05, 0.3, 0.05), darkSteel, 0, 1.62, -0.29); // nasal
  const plume = add(cavGroup, new THREE.BoxGeometry(0.09, 0.34, 0.62), orangeMat, 0, 2.22, 0.1, true);
  plume.rotation.x = 0.35;
  estilos.cavaleiro = cavGroup;
  const cavParts = mkParts('cavaleiro');
  const shield = add(cavParts, new THREE.BoxGeometry(0.58, 0.8, 0.09), steelMat, -0.12, 1.18, 0.5, true);
  shield.rotation.z = 0.1;
  add(cavParts, new THREE.BoxGeometry(0.16, 0.62, 0.04), orangeMat, -0.12, 1.18, 0.56);
  add(cavParts, new THREE.BoxGeometry(0.42, 0.16, 0.04), orangeMat, -0.12, 1.3, 0.56);
  const sword = add(cavParts, new THREE.BoxGeometry(0.07, 1.05, 0.03), steelMat, 0.3, 1.35, 0.46, true);
  sword.rotation.z = -0.5;
  add(cavParts, new THREE.BoxGeometry(0.3, 0.06, 0.06), orangeMat, 0.52, 1.82, 0.46);
  for (const side of [-1, 1]) {
    const pauldron = add(cavParts, new THREE.SphereGeometry(0.21, 10, 7), steelMat, 0.44 * side, 1.5, 0, true);
    pauldron.scale.set(1, 0.72, 1);
  }

  // 🦾 Mech: capacete robô, olhos luminosos, antenas, reator no peito
  const mechGroup = new THREE.Group();
  add(mechGroup, new THREE.BoxGeometry(0.5, 0.5, 0.5), darkSteel, 0, 1.74, 0, true);
  add(mechGroup, new THREE.BoxGeometry(0.54, 0.14, 0.54), steelMat, 0, 1.98, 0, true);
  add(mechGroup, new THREE.BoxGeometry(0.11, 0.07, 0.04), glowCyan, -0.12, 1.78, -0.26);
  add(mechGroup, new THREE.BoxGeometry(0.11, 0.07, 0.04), glowCyan, 0.12, 1.78, -0.26);
  add(mechGroup, new THREE.BoxGeometry(0.24, 0.05, 0.04), mats.escuro, 0, 1.58, -0.26); // boca grade
  for (const side of [-1, 1]) {
    const ant = add(mechGroup, new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), steelMat, 0.24 * side, 2.2, 0.05);
    ant.rotation.z = -0.22 * side;
    add(mechGroup, new THREE.SphereGeometry(0.06, 8, 6), glowCyan, 0.3 * side, 2.48, 0.05);
    add(mechGroup, new THREE.BoxGeometry(0.1, 0.3, 0.34), darkSteel, 0.3 * side, 1.72, 0); // orelhas/sensores
  }
  estilos.mech = mechGroup;
  const mechParts = mkParts('mech');
  const reactor = add(mechParts, new THREE.CylinderGeometry(0.17, 0.17, 0.08, 14), glowCyan, 0, 1.24, -0.26);
  reactor.rotation.x = Math.PI / 2;
  add(mechParts, new THREE.TorusGeometry(0.2, 0.045, 6, 14), steelMat, 0, 1.24, -0.26);
  for (const side of [-1, 1]) {
    add(mechParts, new THREE.BoxGeometry(0.34, 0.3, 0.42), darkSteel, 0.5 * side, 1.52, 0, true); // ombreiras
    add(mechParts, new THREE.BoxGeometry(0.24, 0.26, 0.26), steelMat, 0.42 * side, 0.7, 0, true); // punhos de robô
  }
  for (const side of [-1, 1]) { // tanques nas costas
    const tank = add(mechParts, new THREE.CylinderGeometry(0.14, 0.14, 0.72, 10), steelMat, 0.2 * side, 1.22, 0.48, true);
    add(mechParts, new THREE.SphereGeometry(0.07, 8, 6), glowCyan, 0.2 * side, 1.62, 0.48);
    void tank;
  }

  // 🥷 Ninja: capuz, máscara, lenço longo e katana nas costas
  const ninjaMat = new THREE.MeshStandardMaterial({ color: 0x23232e, map: getTexture('fabric') });
  const ninjaGroup = new THREE.Group();
  const hood = add(ninjaGroup, new THREE.SphereGeometry(0.31, 12, 9), ninjaMat, 0, 1.78, 0.02, true);
  hood.scale.set(1, 1.02, 1.05);
  add(ninjaGroup, new THREE.BoxGeometry(0.34, 0.11, 0.05), mats.pele, 0, 1.78, -0.26); // faixa dos olhos
  add(ninjaGroup, new THREE.BoxGeometry(0.4, 0.26, 0.06), ninjaMat, 0, 1.56, -0.24); // máscara
  const scarf = add(ninjaGroup, new THREE.BoxGeometry(0.2, 0.85, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xc62828 }), 0.22, 1.28, 0.3, true);
  scarf.rotation.x = 0.3; scarf.rotation.z = -0.14;
  estilos.ninja = ninjaGroup;
  const ninjaParts = mkParts('ninja');
  const katana = add(ninjaParts, new THREE.CylinderGeometry(0.035, 0.035, 1.15, 7), mats.escuro, 0.05, 1.32, 0.47, true);
  katana.rotation.z = 0.62;
  const katanaHandle = add(ninjaParts, new THREE.CylinderGeometry(0.045, 0.045, 0.3, 7),
    new THREE.MeshStandardMaterial({ color: 0xc62828 }), -0.28, 1.78, 0.47);
  katanaHandle.rotation.z = 0.62;
  add(ninjaParts, new THREE.BoxGeometry(0.68, 0.13, 0.44),
    new THREE.MeshStandardMaterial({ color: 0xc62828 }), 0, 0.92, 0); // faixa na cintura

  // 🧭 Exploradora: chapéu de aba larga, mochila grande, binóculo
  const expGroup = new THREE.Group();
  add(expGroup, new THREE.CylinderGeometry(0.46, 0.48, 0.06, 16), leatherMat, 0, 1.94, 0, true); // aba
  add(expGroup, new THREE.CylinderGeometry(0.26, 0.3, 0.3, 12), leatherMat, 0, 2.08, 0, true); // copa
  add(expGroup, new THREE.CylinderGeometry(0.31, 0.32, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: 0x5d3a1a }), 0, 1.98, 0); // faixa do chapéu
  add(expGroup, hairBackGeo, mats.cabelo, 0, 1.7, 0.2);
  add(expGroup, hairSideGeo, mats.cabelo, -0.215, 1.68, 0.02);
  add(expGroup, hairSideGeo, mats.cabelo, 0.215, 1.68, 0.02);
  estilos.exploradora = expGroup;
  const expParts = mkParts('exploradora');
  add(expParts, new THREE.BoxGeometry(0.62, 0.82, 0.4), leatherMat, 0, 1.16, 0.46, true); // mochilão
  const roll = add(expParts, new THREE.CylinderGeometry(0.15, 0.15, 0.66, 10),
    new THREE.MeshStandardMaterial({ color: 0x2e7d6b }), 0, 1.66, 0.46, true);
  roll.rotation.z = Math.PI / 2; // saco de dormir enrolado
  const mapRoll = add(expParts, new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8),
    new THREE.MeshStandardMaterial({ color: 0xf2e3c1 }), 0.38, 1.1, 0.42);
  mapRoll.rotation.z = 0.25; // mapa enrolado
  for (const side of [-1, 1]) { // binóculo no peito
    const tube = add(expParts, new THREE.CylinderGeometry(0.07, 0.085, 0.22, 9), mats.escuro, 0.1 * side, 1.18, -0.3);
    tube.rotation.x = Math.PI / 2 - 0.25;
  }
  add(expParts, new THREE.BoxGeometry(0.2, 0.24, 0.12), leatherMat, -0.36, 0.82, -0.1); // pochete

  // 🔥 Fênix: asas de fogo em camadas, crista e cauda de penas
  const fenixGroup = new THREE.Group();
  const crestColors = [0xffd23f, 0xff8f00, 0xff5722];
  crestColors.forEach((c, i) => {
    const crest = add(fenixGroup, new THREE.ConeGeometry(0.09, 0.44 - i * 0.06, 7),
      new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5 }),
      (i - 1) * 0.13, 2.12, 0.08, true);
    crest.rotation.x = 0.45;
  });
  add(fenixGroup, hairBackGeo, mats.cabelo, 0, 1.72, 0.19);
  estilos.fenix = fenixGroup;
  const fenixParts = mkParts('fenix');
  for (const side of [-1, 1]) {
    crestColors.forEach((c, i) => {
      const wing = add(fenixParts, new THREE.BoxGeometry(0.95 - i * 0.16, 0.34 - i * 0.05, 0.06),
        new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55 }),
        side * (0.55 + i * 0.1), 1.62 - i * 0.3, 0.42 + i * 0.05, true);
      wing.rotation.z = side * (0.72 - i * 0.3);
      wing.rotation.y = -side * 0.28;
    });
    const tail = add(fenixParts, new THREE.BoxGeometry(0.16, 0.8, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xff8f00, emissive: 0xff6d00, emissiveIntensity: 0.45 }),
      side * 0.16, 0.62, 0.34, true);
    tail.rotation.x = 0.4; tail.rotation.z = side * 0.18;
  }

  // ---- 3.5 estilos natalinos (silhueta própria, não recolor) ----
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x1e7d46 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc62828 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff });
  const brownMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, map: getTexture('camo') });
  const darkRedMat = new THREE.MeshStandardMaterial({ color: 0x2a0a12 });
  const greyBeardMat = new THREE.MeshStandardMaterial({ color: 0x3a3a42 });
  const glowRed = new THREE.MeshBasicMaterial({ color: 0xff2038 });
  // 🧝 Elfo: gorro pontudo verde com sino, orelhas pontudas, gola de sinos
  const elfoGroup = new THREE.Group();
  const elfoHat = add(elfoGroup, new THREE.ConeGeometry(0.23, 0.52, 10), greenMat, 0.07, 2.17, 0, true);
  elfoHat.rotation.z = -0.35;
  add(elfoGroup, new THREE.CylinderGeometry(0.28, 0.3, 0.13, 12), redMat, 0, 1.94, 0, true);
  add(elfoGroup, new THREE.SphereGeometry(0.07, 8, 6), santaGold, 0.26, 2.38, 0);
  for (const side of [-1, 1]) {
    const ear = add(elfoGroup, new THREE.ConeGeometry(0.09, 0.42, 7), mats.pele, 0.34 * side, 1.82, 0, true);
    ear.rotation.z = -1.15 * side;
  }
  estilos.elfo = elfoGroup;
  const elfoParts = mkParts('elfo');
  for (let i = 0; i < 5; i++) add(elfoParts, new THREE.SphereGeometry(0.06, 8, 6), santaGold, (i - 2) * 0.14, 1.46 - Math.abs(i - 2) * 0.03, -0.26);
  add(elfoParts, new THREE.BoxGeometry(0.5, 0.62, 0.34), redMat, 0, 1.14, 0.44, true); // saco de presentes
  add(elfoParts, new THREE.BoxGeometry(0.54, 0.1, 0.38), santaGold, 0, 1.14, 0.44);
  // ⛄ Boneco de neve: cabeça/tronco de neve, nariz cenoura, cartola, cachecol
  const bonecoGroup = new THREE.Group();
  add(bonecoGroup, new THREE.SphereGeometry(0.34, 14, 11), snowMat, 0, 1.76, 0, true);
  const carrot = add(bonecoGroup, new THREE.ConeGeometry(0.07, 0.42, 8),
    new THREE.MeshStandardMaterial({ color: 0xff7b1c }), 0, 1.74, -0.48, true);
  carrot.rotation.x = -Math.PI / 2;
  add(bonecoGroup, new THREE.CylinderGeometry(0.42, 0.42, 0.05, 14), mats.escuro, 0, 2.02, 0, true);
  add(bonecoGroup, new THREE.CylinderGeometry(0.26, 0.26, 0.34, 14), mats.escuro, 0, 2.2, 0, true);
  add(bonecoGroup, new THREE.CylinderGeometry(0.27, 0.27, 0.09, 14), redMat, 0, 2.08, 0);
  estilos.boneco = bonecoGroup;
  const bonecoParts = mkParts('boneco');
  const belly = add(bonecoParts, new THREE.SphereGeometry(0.46, 14, 11), snowMat, 0, 1.08, 0, true);
  belly.scale.set(1, 1.05, 0.82);
  for (let i = 0; i < 3; i++) add(bonecoParts, new THREE.SphereGeometry(0.055, 8, 6), mats.escuro, 0, 1.28 - i * 0.2, -0.4);
  add(bonecoParts, new THREE.TorusGeometry(0.3, 0.09, 8, 16), redMat, 0, 1.5, 0).rotation.x = Math.PI / 2;
  add(bonecoParts, new THREE.BoxGeometry(0.16, 0.5, 0.05), redMat, 0.24, 1.18, -0.34);
  // 🦌 Rena: galhada ramificada, focinho + nariz vermelho brilhante, coleira de sino
  const renaGroup = new THREE.Group();
  add(renaGroup, new THREE.BoxGeometry(0.34, 0.26, 0.34), brownMat, 0, 1.62, -0.3, true);
  add(renaGroup, new THREE.SphereGeometry(0.1, 10, 8), glowRed, 0, 1.66, -0.52);
  for (const side of [-1, 1]) {
    const main = add(renaGroup, new THREE.CylinderGeometry(0.035, 0.05, 0.78, 7), brownMat, 0.3 * side, 2.28, 0.02, true);
    main.rotation.z = -0.5 * side;
    for (let i = 0; i < 3; i++) {
      const branch = add(renaGroup, new THREE.CylinderGeometry(0.025, 0.035, 0.4 - i * 0.07, 6), brownMat,
        (0.36 + i * 0.13) * side, 2.34 + i * 0.17, 0.02);
      branch.rotation.z = -1.05 * side;
    }
    const ear = add(renaGroup, new THREE.ConeGeometry(0.11, 0.34, 7), brownMat, 0.36 * side, 1.92, 0, true);
    ear.rotation.z = -0.9 * side;
  }
  estilos.rena = renaGroup;
  const renaParts = mkParts('rena');
  add(renaParts, new THREE.TorusGeometry(0.32, 0.07, 8, 16), redMat, 0, 1.48, 0).rotation.x = Math.PI / 2;
  add(renaParts, new THREE.SphereGeometry(0.11, 10, 8), santaGold, 0, 1.34, -0.3);
  add(renaParts, new THREE.BoxGeometry(0.56, 0.4, 0.12), redMat, 0, 1.16, 0.44, true); // manta do trenó
  // 👹 Papai Noel do Mal: gorro rasgado escuro, barba cinza, olhos vermelhos, chifres
  const malGroup = new THREE.Group();
  add(malGroup, new THREE.CylinderGeometry(0.25, 0.27, 0.13, 12), greyBeardMat, 0, 1.93, 0, true);
  const malHat = add(malGroup, new THREE.ConeGeometry(0.24, 0.5, 10), darkRedMat, 0.1, 2.17, 0.03, true);
  malHat.rotation.z = -0.55;
  add(malGroup, new THREE.SphereGeometry(0.1, 8, 6), glowRed, 0.42, 2.46, 0.03);
  const malBeard = add(malGroup, new THREE.ConeGeometry(0.26, 0.62, 10), greyBeardMat, 0, 1.33, -0.19, true);
  malBeard.rotation.x = Math.PI; malBeard.scale.set(1, 1, 0.62);
  for (const side of [-1, 1]) {
    add(malGroup, new THREE.BoxGeometry(0.1, 0.07, 0.04), glowRed, 0.12 * side, 1.78, -0.24);
    const horn = add(malGroup, new THREE.ConeGeometry(0.09, 0.46, 7), greyBeardMat, 0.3 * side, 2.08, 0, true);
    horn.rotation.z = -0.55 * side;
  }
  estilos.noelmal = malGroup;
  const malParts = mkParts('noelmal');
  add(malParts, new THREE.BoxGeometry(0.62, 0.78, 0.4), darkRedMat, 0, 1.14, 0.46, true); // saco sombrio
  add(malParts, new THREE.OctahedronGeometry(0.16, 0), glowRed, 0, 1.24, -0.3); // cristal do peito
  for (const side of [-1, 1]) {
    const spike = add(malParts, new THREE.ConeGeometry(0.14, 0.5, 7), greyBeardMat, 0.5 * side, 1.66, 0, true);
    spike.rotation.z = -0.5 * side;
  }
  // 🎅✨ Noel Lendário (evento): gorro com estrela, barba longa, saco dourado
  const ouroGroup = new THREE.Group();
  add(ouroGroup, new THREE.CylinderGeometry(0.25, 0.27, 0.14, 12), santaWhite, 0, 1.93, 0, true);
  const ouroHat = add(ouroGroup, new THREE.ConeGeometry(0.24, 0.48, 12), santaRed, 0.09, 2.16, 0.03, true);
  ouroHat.rotation.z = -0.42;
  add(ouroGroup, new THREE.OctahedronGeometry(0.17, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }), 0.38, 2.48, 0.03);
  const ouroBeard = add(ouroGroup, new THREE.ConeGeometry(0.26, 0.66, 10), santaWhite, 0, 1.31, -0.19, true);
  ouroBeard.rotation.x = Math.PI; ouroBeard.scale.set(1, 1, 0.62);
  add(ouroGroup, new THREE.BoxGeometry(0.36, 0.1, 0.08), santaWhite, 0, 1.6, -0.24);
  estilos.noelouro = ouroGroup;
  const ouroParts = mkParts('noelouro');
  add(ouroParts, new THREE.BoxGeometry(0.62, 0.8, 0.42), greenMat, 0, 1.14, 0.46, true); // sacão
  add(ouroParts, new THREE.BoxGeometry(0.66, 0.12, 0.46), santaGold, 0, 1.14, 0.46);
  add(ouroParts, new THREE.OctahedronGeometry(0.15, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }), 0, 1.3, -0.3);
  for (const side of [-1, 1]) add(ouroParts, new THREE.SphereGeometry(0.09, 8, 6), santaGold, 0.48 * side, 1.52, 0);

  for (const [key, g] of Object.entries(estilos)) {
    g.visible = key === (look.estilo || 'bone');
    group.add(g);
  }
  for (const [key, arr] of Object.entries(charParts)) {
    for (const g of arr) g.visible = key === (look.estilo || 'bone');
  }
  if (glasses && ['noel', 'cavaleiro', 'mech', 'ninja', 'boneco', 'rena', 'noelmal', 'noelouro'].includes(look.estilo)) glasses.visible = false;

  // Braços articulados (pivô no ombro) + mãos
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.42 * side, 1.42, 0);
    add(pivot, armGeo, mats.camisa, 0, -0.3, 0, true);
    add(pivot, cuffGeo, mats.bone, 0, -0.5, 0); // 3.0: manga/punho
    add(pivot, new THREE.BoxGeometry(0.23, 0.07, 0.23), mats.bone, 0, -0.18, 0); // 4.0 listra do braço
    add(pivot, handGeo, mats.pele, 0, -0.64, 0);
    group.add(pivot);
    return pivot;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  armR.rotation.x = -1.25; // braço direito apontando para a frente (-Z local)

  // 5.2: arma na mão MUDA de verdade por tipo. Um grupo configurável
  // (peças compartilhadas, sem alocar por troca): corpo/cano/pente/mira/
  // coronha mudam de escala e extras (cano duplo, tambor, arco da besta,
  // tubo do lança-granadas, sino, cristal) ligam/desligam por arma.
  const gun = new THREE.Group();
  gun.position.set(0.42, 1.36, -0.58);
  const gunAccentMat = new THREE.MeshBasicMaterial({ color: 0xff8c2e });
  const gunParts = {
    body: add(gun, gunBodyGeo, mats.arma, 0, 0, 0, true),
    barrel: add(gun, gunBarrelGeo, mats.escuro, 0, 0.03, -0.52),
    barrel2: add(gun, gunBarrelGeo, mats.escuro, 0.07, 0.03, -0.52),
    mag: add(gun, gunMagGeo, mats.escuro, 0, -0.18, -0.08),
    sight: add(gun, gunSightGeo, mats.escuro, 0, 0.13, -0.12),
    dot: add(gun, new THREE.BoxGeometry(0.05, 0.05, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xff3040 }), 0, 0.21, -0.12),
    stock: add(gun, gunStockGeo, mats.arma, 0, -0.02, 0.48),
    accent: add(gun, new THREE.BoxGeometry(0.115, 0.05, 0.6), gunAccentMat, 0, -0.045, -0.05),
    drum: add(gun, new THREE.CylinderGeometry(0.17, 0.17, 0.14, 12), mats.escuro, 0, -0.2, -0.05),
    bowL: add(gun, new THREE.BoxGeometry(0.62, 0.05, 0.05), mats.arma, -0.34, 0.02, -0.62),
    bowR: add(gun, new THREE.BoxGeometry(0.62, 0.05, 0.05), mats.arma, 0.34, 0.02, -0.62),
    bell: add(gun, new THREE.ConeGeometry(0.14, 0.22, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd23f }), 0, 0.2, -0.3),
    crystal: add(gun, new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshBasicMaterial({ color: 0x21e6ff }), 0, 0.16, -0.25),
  };
  gunParts.barrel.rotation.x = Math.PI / 2;
  gunParts.barrel2.rotation.x = Math.PI / 2;
  gunParts.drum.rotation.z = Math.PI / 2;
  gunParts.bowL.rotation.y = 0.5;
  gunParts.bowR.rotation.y = -0.5;
  group.add(gun);

  // 2.5: detalhes da roupa do Papai Noel (faixa branca central, barra,
  // cinto preto com fivela dourada, punhos brancos e botas pretas).
  // Criados uma vez e ligados/desligados pela skin, sem custo nas outras.
  const santaParts = [];
  const santaAdd = (parent, geo, material, x, y, z) => {
    const part = add(parent, geo, material, x, y, z);
    part.visible = false;
    santaParts.push(part);
    return part;
  };
  santaAdd(group, new THREE.BoxGeometry(0.16, 0.78, 0.05), santaWhite, 0, 1.12, -0.24);
  santaAdd(group, new THREE.BoxGeometry(0.7, 0.16, 0.48), santaWhite, 0, 0.76, 0);
  santaAdd(group, new THREE.BoxGeometry(0.72, 0.18, 0.5), santaBlack, 0, 0.91, 0);
  santaAdd(group, new THREE.BoxGeometry(0.24, 0.15, 0.06), santaGold, 0, 0.91, -0.27);
  santaAdd(armL, new THREE.BoxGeometry(0.23, 0.16, 0.23), santaWhite, 0, -0.55, 0);
  santaAdd(armR, new THREE.BoxGeometry(0.23, 0.16, 0.23), santaWhite, 0, -0.55, 0);
  santaAdd(legL, new THREE.BoxGeometry(0.3, 0.24, 0.46), santaBlack, 0, -0.7, -0.05);
  santaAdd(legR, new THREE.BoxGeometry(0.3, 0.24, 0.46), santaBlack, 0, -0.7, -0.05);

  // Barra de vida flutuante (só bots, aparece quando machucado)
  let hpSprite = null;
  if (!isPlayer) {
    hpSprite = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x37d67a, depthTest: false }));
    hpSprite.scale.set(0.95, 0.12, 1);
    hpSprite.position.y = 2.28;
    hpSprite.visible = false;
    group.add(hpSprite);
  }
  let nameSprite = null;
  if (!isPlayer && name) {
    nameSprite = makeNameSprite(name);
    group.add(nameSprite);
  }

  // 2.0: detalhes extras no jogador/lobby; 2.2 estende luvas/joelheiras
  // para metade dos bots (poucas peças, FPS preservado).
  if (isPlayer || r1 < 0.5) {
    const gloveGeo = new THREE.BoxGeometry(0.19, 0.14, 0.19);
    add(armL, gloveGeo, mats.escuro, 0, -0.66, 0);
    add(armR, gloveGeo, mats.escuro, 0, -0.66, 0);
    const kneeGeo = new THREE.BoxGeometry(0.27, 0.2, 0.08);
    add(legL, kneeGeo, mats.colete, 0, -0.42, -0.17);
    add(legR, kneeGeo, mats.colete, 0, -0.42, -0.17);
    add(group, new THREE.BoxGeometry(0.7, 0.1, 0.46), mats.bone, 0, 1.46, 0); // faixa do peito
  }
  // 2.3: sombra de contato suave sob os pés (sensação de escala/peso).
  const blob = new THREE.Mesh(blobGeo, blobMat);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  blob.userData.keepDetail = true;
  group.add(blob);
  // 3.2 LOD: peças pequenas (rosto, bolsos, cadarço, mira da arma...) só
  // desenham de perto — de longe são pixels e custam draw call por bot.
  // Skin/estilo ficam fora (visibilidade deles é da skin, não do LOD).
  const santaSet = new Set(santaParts);
  const estiloSet = new Set([...Object.values(estilos), ...Object.values(charParts).flat()]);
  const detailParts = [];
  group.traverse((o) => {
    if (!o.isMesh || o.castShadow || o.userData.keepDetail || santaSet.has(o)) return;
    let p = o.parent, inEstilo = false;
    while (p) { if (estiloSet.has(p)) { inEstilo = true; break; } p = p.parent; }
    if (!inEstilo && o !== glasses) detailParts.push(o);
  });
  // 5.7: malhas do boneco de caixas (tudo menos arma, sombra de contato
  // e sprites) — escondidas quando o modelo detalhado assume, e
  // restauradas exatamente como estavam se ele sair (fallback).
  const boxMeshes = [];
  group.traverse((o) => {
    if (!o.isMesh || o === blob) return;
    let p = o.parent, inGun = false;
    while (p) { if (p === gun) { inGun = true; break; } p = p.parent; }
    if (!inGun) boxMeshes.push(o);
  });
  const parts = { group, legL, legR, torso, head, armL, armR, gun, gunParts, gunAccentMat, weaponId: null, mats, estilos, santaParts, charParts, glasses, hpSprite, nameSprite, detailParts, detailOn: true, baseScale: CHAR_SCALE * visualScale, boxMeshes, detailed: null, wantDetailed: false, skinId: skin ? skin.id : null, skinDetailed: !!(skin && skin.detalhado) };
  setWeaponModel(parts, 'pistola');
  if (skin) applySkinToCharacter(parts, skin);
  return parts;
}


// 5.2: modelo da arma segurada por tipo — tamanho/cor/cano/extras.
// cfg: [corpoZ, corpoY, canoZ, canoR, pente, mira, coronha, corFaixa, extras]
const WEAPON_MODELS = {
  pistola:    [0.42, 0.8, 0.35, 0.8, 0.55, 0.5, 0,    0xffe28a, ''],
  leve:       [0.95, 1.15, 0.8, 1.1, 1.5, 0.8, 0.8,  0xffc46b, 'drum'],
  sub:        [0.62, 0.95, 0.55, 0.9, 1.35, 0.7, 0.45, 0xffe28a, ''],
  rifle:      [1.05, 1.0, 1.15, 1.0, 1.1, 1.0, 1.0,  0xffd23f, ''],
  escopeta:   [0.95, 1.35, 1.05, 1.9, 0.7, 0.6, 1.0,  0xffb37a, ''],
  sniper:     [1.25, 0.9, 2.1, 0.85, 0.7, 2.2, 1.15, 0xbfe9ff, ''],
  pesado:     [1.2, 1.3, 1.35, 1.35, 1.25, 1.3, 1.1, 0xff9a3d, ''],
  besta:      [0.85, 0.8, 0.5, 0.7, 0, 1.4, 0.8,    0xd8f7c3, 'bow'],
  granadas:   [0.8, 1.7, 0.75, 3.1, 1.1, 0.9, 0.7,  0xff6b4a, ''],
  giratoria:  [1.0, 1.45, 1.0, 1.5, 0, 0.7, 0.6,    0xff8a5c, 'drum'],
  plasma:     [1.1, 1.1, 1.25, 1.15, 0.9, 1.4, 0.9, 0x21e6ff, 'crystal'],
  dupla:      [0.82, 1.25, 0.9, 1.55, 0, 0.5, 1.0,   0xff6d00, 'double'],
  dmr:        [1.18, 0.95, 1.6, 0.95, 0.85, 1.8, 1.05, 0x8dff9a, ''],
  sino:       [0.66, 1.0, 0.6, 1.0, 1.3, 0.7, 0.5,  0xffd23f, 'bell'],
  gelo:       [1.15, 1.0, 1.55, 1.0, 0.8, 1.9, 1.0, 0xbfefff, 'crystal'],
  carabina:   [1.0, 1.0, 1.2, 1.0, 1.0, 1.3, 1.0,   0xa8e063, ''],
  maldicao:   [1.12, 1.2, 1.3, 1.2, 1.2, 1.4, 1.0,  0xff2038, 'crystal'],
  ourofuzil:  [1.1, 1.1, 1.3, 1.1, 1.25, 1.3, 1.05, 0xffd23f, 'bell'],
  ourosniper: [1.3, 0.95, 2.3, 0.9, 0.75, 2.5, 1.2, 0xffe98a, 'crystal'],
};
export function setWeaponModel(parts, weaponId) {
  if (!parts || !parts.gunParts || parts.weaponId === weaponId) return;
  parts.weaponId = weaponId;
  const cfg = WEAPON_MODELS[weaponId] || WEAPON_MODELS.rifle;
  const [bodyZ, bodyY, barrelZ, barrelR, mag, sight, stock, accent, extra] = cfg;
  const g = parts.gunParts;
  g.body.scale.set(1, bodyY, bodyZ);
  g.barrel.scale.set(barrelR, barrelZ, barrelR);
  g.barrel.position.z = -0.39 * bodyZ - 0.17 * barrelZ;
  g.barrel2.visible = extra === 'double';
  g.barrel2.scale.copy(g.barrel.scale);
  g.barrel2.position.set(0.07, 0.03, g.barrel.position.z);
  g.barrel.position.x = extra === 'double' ? -0.07 : 0;
  g.mag.visible = mag > 0;
  g.mag.scale.set(1, mag, 1);
  g.mag.position.y = -0.08 - 0.13 * mag;
  g.sight.scale.set(1, sight, 1 + sight * 0.35);
  g.sight.position.y = 0.08 + 0.05 * sight;
  g.dot.position.y = g.sight.position.y + 0.08 * sight;
  g.stock.visible = stock > 0;
  g.stock.scale.set(1, 1, stock);
  g.stock.position.z = 0.39 * bodyZ + 0.12 * stock;
  g.accent.scale.set(1, 1, bodyZ);
  if (parts.gunAccentMat) parts.gunAccentMat.color.setHex(accent);
  g.drum.visible = extra === 'drum';
  g.bowL.visible = g.bowR.visible = extra === 'bow';
  g.bell.visible = extra === 'bell';
  g.crystal.visible = extra === 'crystal';
  if (g.crystal.visible) g.crystal.material.color.setHex(accent);
  if (!(parts.detailed && parts.detailed.active)) parts.gun.position.z = -0.42 - 0.16 * bodyZ; // 5.7: no osso da mão a posição é fixa
}

// Recolore o personagem com uma skin da loja (lobby e partida).
export function applySkinToCharacter(parts, skin) {
  if (!parts || !skin) return;
  parts.skinId = skin.id;
  parts.skinDetailed = !!skin.detalhado;
  const m = parts.mats;
  m.camisa.color.setHex(skin.camisa);
  m.calca.color.setHex(skin.calca);
  m.bone.color.setHex(skin.bone);
  m.cabelo.color.setHex(skin.cabelo);
  m.mochila.color.setHex(skin.mochila);
  m.colete.color.setHex(skin.colete);
  m.tenis.color.setHex(skin.tenis);
  m.arma.color.setHex(skin.arma);
  const brilho = skin.brilho || 0;
  m.arma.emissive.setHex(brilho);
  m.arma.emissiveIntensity = brilho ? 0.55 : 0;
  m.camisa.emissive.setHex(brilho);
  m.camisa.emissiveIntensity = brilho ? 0.22 : 0;
  for (const [key, g] of Object.entries(parts.estilos)) {
    g.visible = key === (skin.estilo || 'bone');
  }
  const isSanta = ['noel', 'noelouro', 'noelmal'].includes(skin.estilo) || skin.id === 'noel'; // 3.5 roupa santa acompanha variantes
  for (const part of parts.santaParts || []) part.visible = isSanta;
  // 3.4: acessórios de silhueta acompanham o estilo da skin equipada.
  for (const [key, arr] of Object.entries(parts.charParts || {})) {
    for (const g of arr) g.visible = key === (skin.estilo || 'bone');
  }
  if (parts.glasses) {
    parts.glasses.visible = !isSanta && !['cavaleiro', 'mech', 'ninja', 'boneco', 'rena'].includes(skin.estilo);
  }
  // 5.8.1: trocar de skin com o modelo novo ativo NÃO pode religar peça
  // das caixas por cima dele (bloco branco no lobby). Guarda a intenção
  // em _boxVisible e mantém tudo escondido enquanto o GLB assume.
  if (parts.detailed && parts.detailed.active) {
    for (const o of parts.boxMeshes) {
      o.userData._boxVisible = o.visible;
      o.visible = false;
    }
  }
}

// 4.2: no ADS a cabeça/acessórios grandes (gorro, barba, capacete, asas)
// ficam translúcidos pra nunca tampar o centro/mira. Materiais clonados
// só no jogador, na primeira chamada; bots nunca chamam isto.
export function setCharacterAdsFade(parts, adsT) {
  if (!parts) return;
  // 5.7: modelo detalhado some inteiro no ADS (material próprio da
  // instância) — cabeça/capuz nunca tampam a mira.
  if (parts.detailed && parts.detailed.active) {
    const op = 1 - 0.88 * Math.max(0, Math.min(1, adsT));
    for (const m of parts.detailed.materials) {
      m.transparent = true;
      m.opacity = op;
      m.depthWrite = op > 0.6;
    }
    return;
  }
  if (!parts._adsFade) {
    const meshes = [];
    const collect = (root) => root && root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    collect(parts.head);
    for (const g of Object.values(parts.estilos || {})) collect(g);
    for (const arr of Object.values(parts.charParts || {})) for (const g of arr) collect(g);
    if (parts.glasses) collect(parts.glasses);
    parts._adsFade = meshes.map((o) => {
      o.material = o.material.clone();
      o.material.transparent = true;
      return o;
    });
  }
  const op = 1 - 0.88 * Math.max(0, Math.min(1, adsT));
  for (const o of parts._adsFade) {
    o.material.opacity = op;
    o.material.depthWrite = op > 0.6;
  }
}

// ---------- 5.7: personagem detalhado animado (GLB do Mixamo) ----------
// Carrega em segundo plano sem travar o jogo: até ficar pronto (ou se
// falhar) vale o boneco de caixas. O asset vai em base64
// (assets/personagem.glb.b64) porque a publicação pelo conector do
// GitHub só aceita arquivos de texto — decodifica aqui e usa
// GLTFLoader.parse. Clones skinned via SkeletonUtils compartilham
// geometria/textura; material é clonado por instância (fade do ADS).
let detailedState = 'idle'; // idle | loading | ready | failed
let detailedTemplate = null;
let detailedClips = null;
let skeletonClone = null;
const detailedQueue = new Set();

export function detailedReady() { return detailedState === 'ready'; }

export function preloadDetailedCharacter() {
  if (detailedState !== 'idle') return;
  detailedState = 'loading';
  (async () => {
    try {
      const [{ GLTFLoader }, skel] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/utils/SkeletonUtils.js'),
      ]);
      skeletonClone = skel.clone;
      const url = new URL('../assets/personagem.glb.b64?v=5.8.1.1.1.1.1', import.meta.url);
      const res = await fetch(url);
      if (!res.ok) throw new Error('asset ' + res.status);
      const b64 = (await res.text()).replace(/\s+/g, '');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const gltf = await new Promise((resolve, reject) => {
        new GLTFLoader().parse(bytes.buffer, '', resolve, reject);
      });
      detailedTemplate = gltf.scene;
      detailedClips = gltf.animations;
      detailedState = 'ready';
      for (const parts of [...detailedQueue]) {
        detailedQueue.delete(parts);
        if (parts.wantDetailed) enableDetailed(parts);
      }
    } catch (err) {
      detailedState = 'failed'; // fallback total: caixas para sempre
      detailedQueue.clear();
      console.warn('[5.7] personagem detalhado indisponível, usando caixas:', err);
    }
  })();
}

function buildDetailed(parts) {
  const root = skeletonClone(detailedTemplate);
  root.rotation.y = Math.PI; // modelo olha +Z; frente do jogo é -Z local
  const materials = [];
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false; // skinned: bounding sphere do bind pose engana
      o.material = o.material.clone();
      o.userData.detailedShared = true; // geometria/textura do template: não descartar
      materials.push(o.material);
    }
  });
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clip of detailedClips) {
    const action = mixer.clipAction(clip);
    action.enabled = true;
    actions[clip.name] = action;
  }
  if (actions.jump) { actions.jump.setLoop(THREE.LoopOnce); actions.jump.clampWhenFinished = true; }
  if (actions.fire) { actions.fire.setLoop(THREE.LoopOnce); actions.fire.clampWhenFinished = true; }
  const handBone = root.getObjectByName('mixamorigRightHand') || null;
  return { root, mixer, actions, materials, handBone, current: null, active: false };
}

// Liga o modelo detalhado neste personagem (cria o clone na 1ª vez e
// reutiliza depois). Se o asset ainda não chegou, entra na fila e liga
// sozinho quando ficar pronto — enquanto isso, caixas.
export function enableDetailed(parts) {
  if (!parts) return false;
  parts.wantDetailed = true;
  if (detailedState !== 'ready') {
    if (detailedState === 'idle') preloadDetailedCharacter();
    if (detailedState === 'loading') detailedQueue.add(parts);
    return false;
  }
  if (!parts.detailed) parts.detailed = buildDetailed(parts);
  const d = parts.detailed;
  if (d.active) return true;
  d.active = true;
  for (const o of parts.boxMeshes) {
    o.userData._boxVisible = o.visible;
    o.visible = false;
  }
  parts.group.add(d.root);
  d.root.visible = true;
  // Arma no osso da mão direita: orientação calibrada na pose de mira
  // (cano para a frente do personagem); nas outras poses segue a mão.
  if (parts.gun && d.handBone) {
    const q = new THREE.Quaternion(0.3629, 0.6597, -0.5398, 0.3764);
    parts.gun.quaternion.copy(q);
    parts.gun.position.copy(new THREE.Vector3(0, -0.04, 0.08).applyQuaternion(q));
    parts.gun.scale.setScalar(1);
    d.handBone.add(parts.gun);
  }
  if (!d.current && d.actions.idle) {
    d.current = 'idle';
    d.actions.idle.reset().play();
  }
  return true;
}

export function disableDetailed(parts) {
  if (!parts) return;
  parts.wantDetailed = false;
  detailedQueue.delete(parts);
  const d = parts.detailed;
  if (!d || !d.active) return;
  d.active = false;
  d.root.visible = false;
  for (const o of parts.boxMeshes) o.visible = o.userData._boxVisible !== false;
  // Arma volta para o grupo, na posição clássica das caixas.
  if (parts.gun && parts.gun.parent !== parts.group) {
    parts.group.add(parts.gun);
    parts.gun.quaternion.identity();
    parts.gun.position.set(0.42, 1.36, -0.58);
    parts.gun.scale.setScalar(1);
    parts.weaponId = null; // força setWeaponModel a reaplicar o z
  }
  for (const m of d.materials) { m.opacity = 1; m.transparent = false; m.depthWrite = true; }
}

// Avança o mixer e troca de animação com crossFade curto.
// mode: idle | run | jump | crouch | aim | fire. speed = m/s (run).
export function updateDetailed(parts, dt, mode, speed = 0) {
  const d = parts && parts.detailed;
  if (!d || !d.active) return;
  const next = d.actions[mode] ? mode : 'idle';
  if (next !== d.current) {
    const from = d.current ? d.actions[d.current] : null;
    const to = d.actions[next];
    to.reset();
    to.setEffectiveWeight(1);
    to.play();
    if (from && from !== to) from.crossFadeTo(to, next === 'fire' ? 0.05 : 0.16, false);
    d.current = next;
  }
  if (next === 'run') {
    d.actions.run.timeScale = Math.max(0.7, Math.min(1.55, speed / 4.6)); // 5.8: passada da perna menor
  }
  d.mixer.update(dt);
}
