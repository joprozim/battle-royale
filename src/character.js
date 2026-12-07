// Personagem low-poly montado com caixas (visual próprio, sem assets externos).
// 1.4: rosto com olhos/boca, cabelo ou boné variado, mochila, colete, tênis,
// pernas e braços articulados (animação de correr/pular) e arma detalhada.
// 2.3: altura total 2,10 m (modelo base de 2,00 m x escala 1,05, +10%);
// hitbox/headshot não mudaram.
// 3.0: rosto/roupa refinados (brilho nos olhos, sobrancelha, nariz,
// laterais do cabelo, gola, mangas, bolsos/zíper, cadarço/sola) com
// geometrias compartilhadas e materiais já existentes — proporções,
// altura e hitbox iguais.
export const CHAR_HEIGHT = 2.10;
export const CHAR_SCALE = 1.05;
import * as THREE from 'three';
import { getTexture } from './textures.js?v=3.3';

// Geometrias compartilhadas (não alocar por personagem).
const torsoGeo = new THREE.BoxGeometry(0.62, 0.78, 0.36);
const vestGeo = new THREE.BoxGeometry(0.68, 0.54, 0.44);
const beltGeo = new THREE.BoxGeometry(0.64, 0.14, 0.4);
const backpackGeo = new THREE.BoxGeometry(0.46, 0.58, 0.26);
const backpackFlapGeo = new THREE.BoxGeometry(0.48, 0.16, 0.28);
const legGeo = new THREE.BoxGeometry(0.25, 0.74, 0.3);
const shoeGeo = new THREE.BoxGeometry(0.27, 0.13, 0.42);
const headGeo = new THREE.BoxGeometry(0.4, 0.42, 0.4);
const eyeGeo = new THREE.BoxGeometry(0.07, 0.09, 0.03);
const mouthGeo = new THREE.BoxGeometry(0.14, 0.04, 0.03);
const capGeo = new THREE.BoxGeometry(0.46, 0.15, 0.46);
const brimGeo = new THREE.BoxGeometry(0.42, 0.05, 0.3);
const hairTopGeo = new THREE.BoxGeometry(0.44, 0.16, 0.44);
const hairBackGeo = new THREE.BoxGeometry(0.44, 0.34, 0.12);
const mohawkGeo = new THREE.BoxGeometry(0.12, 0.3, 0.46);
const bandanaGeo = new THREE.BoxGeometry(0.45, 0.14, 0.45);
const armGeo = new THREE.BoxGeometry(0.18, 0.6, 0.18);
const handGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const gunBodyGeo = new THREE.BoxGeometry(0.1, 0.16, 0.78);
const gunBarrelGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.34, 6);
const gunMagGeo = new THREE.BoxGeometry(0.08, 0.26, 0.12);
const gunSightGeo = new THREE.BoxGeometry(0.06, 0.1, 0.16);
const gunStockGeo = new THREE.BoxGeometry(0.09, 0.18, 0.24);
const blobGeo = new THREE.CircleGeometry(0.58, 20);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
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
  sprite.position.y = 2.95;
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
    estilo: ESTILOS[Math.floor(r1 * 7 + r2 * 3) % ESTILOS.length],
    mochila: PANTS_COLORS[Math.floor(r2 * PANTS_COLORS.length)],
    colete: 0x3c4148,
    tenis: [0xffffff, 0x222222, 0xff5252, 0x21e6ff][Math.floor(r3 * 4)],
    arma: 0x2b2b30,
    brilho: 0,
  };

  // 2.2: roupas texturizadas (tecido na camisa/calça, camuflagem no
  // colete/mochila) — textura clara tingida pela cor da skin/bot.
  const mats = {
    camisa: new THREE.MeshLambertMaterial({ color: look.camisa, map: getTexture('fabric') }),
    calca: new THREE.MeshLambertMaterial({ color: look.calca, map: getTexture('fabric') }),
    pele: new THREE.MeshLambertMaterial({ color: look.pele ?? 0xf2c49b }),
    bone: new THREE.MeshLambertMaterial({ color: look.bone }),
    cabelo: new THREE.MeshLambertMaterial({ color: look.cabelo }),
    mochila: new THREE.MeshLambertMaterial({ color: look.mochila, map: getTexture('camo') }),
    colete: new THREE.MeshLambertMaterial({ color: look.colete, map: getTexture('camo') }),
    tenis: new THREE.MeshLambertMaterial({ color: look.tenis }),
    arma: new THREE.MeshLambertMaterial({ color: look.arma }),
    escuro: new THREE.MeshLambertMaterial({ color: 0x1c1c20 }),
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

  // Cabeça com rosto
  const head = add(group, headGeo, mats.pele, 0, 1.7, 0, true);
  add(group, eyeGeo, mats.escuro, -0.1, 1.74, -0.21);
  add(group, eyeGeo, mats.escuro, 0.1, 1.74, -0.21);
  // 3.0: brilho nos olhos, sobrancelha e nariz
  add(group, eyeShineGeo, whiteMat, -0.115, 1.765, -0.232);
  add(group, eyeShineGeo, whiteMat, 0.085, 1.765, -0.232);
  add(group, browGeo, mats.cabelo, 0, 1.825, -0.21);
  add(group, noseGeo, mats.pele, 0, 1.66, -0.215);
  add(group, mouthGeo, mats.escuro, 0, 1.58, -0.21);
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
  const santaWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const santaRed = new THREE.MeshLambertMaterial({ color: 0xc62828 });
  const santaBlack = new THREE.MeshLambertMaterial({ color: 0x171717 });
  const santaGold = new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0xaa7700, emissiveIntensity: 0.45 });
  const noelGroup = new THREE.Group();
  add(noelGroup, new THREE.CylinderGeometry(0.27, 0.29, 0.16, 12), santaWhite, 0, 1.93, 0, true);
  const santaHat = add(noelGroup, new THREE.ConeGeometry(0.3, 0.62, 12), santaRed, 0.1, 2.22, 0.03, true);
  santaHat.rotation.z = -0.42;
  add(noelGroup, new THREE.SphereGeometry(0.13, 10, 8), santaWhite, 0.34, 2.42, 0.03);
  const beard = add(noelGroup, new THREE.ConeGeometry(0.3, 0.72, 10), santaWhite, 0, 1.28, -0.2, true);
  beard.rotation.x = Math.PI;
  beard.scale.set(1, 1, 0.62);
  add(noelGroup, new THREE.BoxGeometry(0.34, 0.09, 0.08), santaWhite, 0, 1.58, -0.23);
  add(noelGroup, new THREE.BoxGeometry(0.44, 0.42, 0.1), santaWhite, 0, 1.72, 0.19);
  estilos.noel = noelGroup;
  for (const [key, g] of Object.entries(estilos)) {
    g.visible = key === (look.estilo || 'bone');
    group.add(g);
  }

  // Braços articulados (pivô no ombro) + mãos
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.42 * side, 1.42, 0);
    add(pivot, armGeo, mats.camisa, 0, -0.3, 0, true);
    add(pivot, cuffGeo, mats.bone, 0, -0.5, 0); // 3.0: manga/punho
    add(pivot, handGeo, mats.pele, 0, -0.64, 0);
    group.add(pivot);
    return pivot;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  armR.rotation.x = -1.25; // braço direito apontando para a frente (-Z local)

  // Arma detalhada na mão direita
  const gun = new THREE.Group();
  gun.position.set(0.42, 1.36, -0.58);
  add(gun, gunBodyGeo, mats.arma, 0, 0, 0, true);
  const barrel = add(gun, gunBarrelGeo, mats.escuro, 0, 0.03, -0.52);
  barrel.rotation.x = Math.PI / 2;
  add(gun, gunMagGeo, mats.escuro, 0, -0.18, -0.08);
  add(gun, gunSightGeo, mats.escuro, 0, 0.13, -0.12);
  // 2.0: mira red dot brilhante em cima da arma
  add(gun, new THREE.BoxGeometry(0.05, 0.05, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xff3040 }), 0, 0.21, -0.12);
  add(gun, gunStockGeo, mats.arma, 0, -0.02, 0.48);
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
    hpSprite.scale.set(1.1, 0.14, 1);
    hpSprite.position.y = 2.35;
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
  const estiloSet = new Set(Object.values(estilos));
  const detailParts = [];
  group.traverse((o) => {
    if (!o.isMesh || o.castShadow || o.userData.keepDetail || santaSet.has(o)) return;
    let p = o.parent, inEstilo = false;
    while (p) { if (estiloSet.has(p)) { inEstilo = true; break; } p = p.parent; }
    if (!inEstilo && o !== glasses) detailParts.push(o);
  });
  const parts = { group, legL, legR, torso, head, armL, armR, gun, mats, estilos, santaParts, glasses, hpSprite, nameSprite, detailParts, detailOn: true, baseScale: CHAR_SCALE * visualScale };
  if (skin) applySkinToCharacter(parts, skin);
  return parts;
}

// Recolore o personagem com uma skin da loja (lobby e partida).
export function applySkinToCharacter(parts, skin) {
  if (!parts || !skin) return;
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
  const isSanta = skin.estilo === 'noel' || skin.id === 'noel';
  for (const part of parts.santaParts || []) part.visible = isSanta;
  if (parts.glasses) parts.glasses.visible = !isSanta;
}
