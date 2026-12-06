// Personagem low-poly montado com caixas (visual próprio, sem assets externos).
// Altura total 1,90 m (modelo base de 2,00 m x escala 0,95) — versão 1.3.
export const CHAR_HEIGHT = 1.90;
export const CHAR_SCALE = 0.95;
import * as THREE from 'three';

const skinMat = new THREE.MeshLambertMaterial({ color: 0xf2c49b });
const pantsMat = new THREE.MeshLambertMaterial({ color: 0x33566b });
const gunMat = new THREE.MeshLambertMaterial({ color: 0x2b2b30 });
const torsoGeo = new THREE.BoxGeometry(0.62, 0.78, 0.36);
const legsGeo = new THREE.BoxGeometry(0.52, 0.72, 0.34);
const headGeo = new THREE.BoxGeometry(0.4, 0.42, 0.4);
const capGeo = new THREE.BoxGeometry(0.46, 0.14, 0.46);
const armGeo = new THREE.BoxGeometry(0.18, 0.62, 0.18);
const gunGeo = new THREE.BoxGeometry(0.09, 0.14, 0.72);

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
  sprite.position.y = 2.72;
  sprite.visible = false;
  return sprite;
}

export function makeCharacter(shirtColor, isPlayer = false, name = '', visualScale = 1) {
  const group = new THREE.Group();
  // visualScale: variação leve de altura dos bots (hitbox continua igual).
  group.scale.setScalar(CHAR_SCALE * visualScale);
  const shirtMat = new THREE.MeshLambertMaterial({ color: shirtColor });

  const legs = new THREE.Mesh(legsGeo, pantsMat);
  legs.position.y = 0.36;
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = 1.08;
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.68;
  const cap = new THREE.Mesh(capGeo, shirtMat);
  cap.position.y = 1.93;

  const armL = new THREE.Mesh(armGeo, shirtMat);
  armL.position.set(-0.42, 1.12, 0);
  const armR = new THREE.Mesh(armGeo, shirtMat);
  armR.position.set(0.42, 1.16, -0.18);
  armR.rotation.x = -1.25; // braço apontando para a frente (-Z local)

  const gun = new THREE.Mesh(gunGeo, gunMat);
  gun.position.set(0.42, 1.34, -0.55);

  for (const part of [legs, torso, head, cap, armL, armR, gun]) {
    part.castShadow = true;
    group.add(part);
  }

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

  return { group, legs, torso, armL, gun, hpSprite, nameSprite };
}
