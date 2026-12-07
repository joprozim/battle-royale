// Lobby 3D da Ilha Laranja: personagem em destaque numa plataforma na
// praia, buggy ao lado, bandeiras, paraquedas decorativo e avião ao fundo.
// Visual próprio, montado com primitivas (sem assets externos).
import * as THREE from 'three';
import { makeCharacter, applySkinToCharacter } from './character.js?v=3.0';
import { makeBuggyMesh } from './vehicles.js?v=3.0';

const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });
export const LOBBY_POS = { x: 0, z: 742 }; // praia sul do mapa 1700 (2.5)

export function buildLobby(scene, skin = null) {
  const g = new THREE.Group();
  g.position.set(LOBBY_POS.x, 0, LOBBY_POS.z);
  scene.add(g);

  // Céu de pôr do sol (só no lobby; escondido na partida)
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 24, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec3 vP;void main(){float h=clamp(normalize(vP).y*1.6+.18,0.,1.);vec3 c=mix(vec3(1.,.62,.34),vec3(.36,.55,.95),h);c=mix(c,vec3(.16,.28,.62),smoothstep(.5,1.,h));gl_FragColor=vec4(c,1.);}',
    }),
  );
  dome.position.set(0, 0, -120);
  g.add(dome);

  // Plataforma circular com anel laranja brilhante
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.5, 36), mat(0x24404f));
  platform.position.y = 0.25;
  platform.receiveShadow = true;
  g.add(platform);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.35, 0.09, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xff8c2e }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.52;
  g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.3, 36), mat(0x2e5468));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.51;
  disc.receiveShadow = true;
  g.add(disc);
  // 2.5: degraus, segundo anel luminoso e postes de luz do lobby
  for (const [rr, yy] of [[4.35, 0.16], [5.05, 0.07]]) {
    const step = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr + 0.25, 0.18, 40), mat(0x1b3547));
    step.position.y = yy;
    step.receiveShadow = true;
    g.add(step);
  }
  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(4.95, 0.055, 8, 56),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }),
  );
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 0.18;
  g.add(ring2);
  for (const [lx, lz] of [[-5.6, -3.8], [5.6, -3.8], [-5.6, 3.8], [5.6, 3.8]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.6, 7), mat(0x39485c));
    pole.position.set(lx, 1.8, lz);
    g.add(pole);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
    bulb.position.set(lx, 3.72, lz);
    g.add(bulb);
  }
  // Árvore de Natal decorativa do lobby (tema da 2.5, sem pesar)
  const xmas = new THREE.Group();
  const xTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.0, 8), mat(0x6b4a2b));
  xTrunk.position.y = 0.5;
  xmas.add(xTrunk);
  for (const [yy, rr, hh] of [[1.75, 1.45, 2.2], [2.85, 1.05, 1.8], [3.8, 0.68, 1.45]]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rr, hh, 12), mat(0x1e6b34));
    cone.position.y = yy;
    cone.castShadow = true;
    xmas.add(cone);
  }
  const xStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.3),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  xStar.position.y = 4.75;
  xmas.add(xStar);
  const bulbColors = [0xff3040, 0xffd23f, 0x21e6ff, 0xff2bd6, 0x37d67a];
  for (let i = 0; i < 26; i++) {
    const f = i / 26, a = f * Math.PI * 6, rr = 1.32 * (1 - f * 0.72);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 5),
      new THREE.MeshBasicMaterial({ color: bulbColors[i % bulbColors.length] }));
    bulb.position.set(Math.cos(a) * rr, 0.95 + f * 3.35, Math.sin(a) * rr);
    xmas.add(bulb);
  }
  xmas.position.set(8.6, 0, -1.2);
  g.add(xmas);

  // Personagem do jogador em destaque (idle: balança e acena)
  const hero = makeCharacter(skin ? skin.camisa : 0xff7b1c, true, '', 1, skin);
  hero.group.scale.setScalar(1.8); // 2.3: destaque maior na plataforma (~3,6 m)
  hero.group.position.y = 0.5;
  hero.group.rotation.y = Math.PI; // de frente para a câmera (+Z)
  g.add(hero.group);

  // Buggy estacionado ao lado da plataforma
  const buggy = makeBuggyMesh(0xff7b1c);
  buggy.group.position.set(-6.1, 0.05, 1.6);
  buggy.group.rotation.y = 0.7;
  g.add(buggy.group);

  // Caixas de loot decorativas do outro lado
  for (const [x, z, s, ry] of [[5.1, 0.6, 1.3, 0.4], [6.3, 1.9, 0.95, -0.3], [5.4, 0.7, 0.9, 0.9]]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mat(0x8a6a42));
    crate.position.set(x, s / 2 + (s < 1 ? 1.3 : 0), z);
    crate.rotation.y = ry;
    crate.castShadow = true;
    g.add(crate);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(s * 1.04, 0.1, s * 1.04), mat(0xff7b1c));
    lid.position.copy(crate.position);
    lid.position.y += s / 2;
    lid.rotation.y = ry;
    g.add(lid);
  }

  // Bandeiras laranjas em mastros
  const flags = [];
  for (const x of [-7.5, 7.5]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6.4, 6), mat(0xd8dee2));
    pole.position.set(x, 3.2, -2.5);
    g.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.05),
      new THREE.MeshLambertMaterial({ color: 0xff7b1c, side: THREE.DoubleSide }),
    );
    flag.position.set(x + (x < 0 ? 0.98 : -0.98), 5.7, -2.5);
    g.add(flag);
    flags.push(flag);
  }

  // Palmeiras simples
  for (const [x, z, lean] of [[-9.5, -4, 0.16], [9.8, -3, -0.13], [-12, 3, 0.1]]) {
    const palm = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 5.6, 7), mat(0x8a6a42));
    trunk.position.y = 2.8;
    trunk.rotation.z = lean;
    trunk.castShadow = true;
    palm.add(trunk);
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.32, 3.1, 5), mat(0x3f9e4d));
      const a = (i / 6) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 1.25 - lean * 5.4, 5.9, Math.sin(a) * 1.25);
      leaf.rotation.z = Math.cos(a) * 1.15;
      leaf.rotation.x = -Math.sin(a) * 1.15;
      palm.add(leaf);
    }
    palm.position.set(x, 0, z);
    g.add(palm);
  }

  // Paraquedas decorativo aberto atrás da plataforma
  const chute = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.4),
    new THREE.MeshLambertMaterial({ color: 0xff7b1c, side: THREE.DoubleSide }),
  );
  chute.position.set(3.8, 6.4, -6.5);
  g.add(chute);

  // Aviãozinho voando em círculo ao fundo
  const plane = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 9, 10), mat(0xf4f6f8));
  body.rotation.z = Math.PI / 2;
  plane.add(body);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 11), mat(0xff7b1c));
  plane.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 0.18), mat(0xff7b1c));
  tail.position.set(-4.4, 1, 0);
  plane.add(tail);
  g.add(plane);

  // Luz quente do pôr do sol sobre a plataforma
  const warm = new THREE.PointLight(0xffb36b, 900, 60, 1.8);
  warm.position.set(6, 9, 10);
  g.add(warm);

  let t = 0;
  let emote = 'aceno'; // emote do passe de batalha
  return {
    group: g,
    hero,
    setEmote(id) { emote = id || 'aceno'; },
    // Skin equipada na loja aparece na hora no personagem do lobby.
    setSkin(newSkin) { applySkinToCharacter(hero, newSkin); },
    setVisible(v) { g.visible = v; },
    update(dt) {
      t += dt;
      // Emotes do passe: aceno, dança, giro e pulo
      if (emote === 'danca') {
        hero.group.position.y = 0.5 + Math.abs(Math.sin(t * 6)) * 0.16;
        hero.group.rotation.y = Math.PI + Math.sin(t * 3) * 0.7;
        hero.armL.rotation.z = 2.6 + Math.sin(t * 6) * 0.7;
        hero.armR.rotation.z = -2.6 + Math.cos(t * 6) * 0.7;
      } else if (emote === 'giro') {
        hero.group.position.y = 0.5 + Math.abs(Math.sin(t * 3)) * 0.1;
        hero.group.rotation.y = Math.PI + t * 2.4;
        hero.armL.rotation.z = 1.5; hero.armR.rotation.z = -1.5;
      } else if (emote === 'pulo') {
        hero.group.position.y = 0.5 + Math.abs(Math.sin(t * 4.2)) * 0.55;
        hero.group.rotation.y = Math.PI + Math.sin(t * 0.8) * 0.4;
        hero.armL.rotation.z = 2.9; hero.armR.rotation.z = -2.9;
      } else {
        hero.group.position.y = 0.5 + Math.abs(Math.sin(t * 2.2)) * 0.07;
        hero.group.rotation.y = Math.PI + Math.sin(t * 0.55) * 0.32;
        hero.armL.rotation.z = 2.5 + Math.sin(t * 5) * 0.45; // acenando
        hero.armR.rotation.z = 0;
      }
      ring.rotation.z = t * 0.4;
      ring2.rotation.z = -t * 0.28;
      xStar.rotation.y = t * 1.6;
      flags.forEach((f, i) => { f.rotation.y = Math.sin(t * 3 + i * 2) * 0.35; });
      chute.position.y = 6.4 + Math.sin(t * 0.9) * 0.35;
      chute.rotation.z = Math.sin(t * 0.7) * 0.08;
      const a = t * 0.07;
      plane.position.set(Math.cos(a) * 130, 52 + Math.sin(t * 0.5) * 3, -70 + Math.sin(a) * 60);
      plane.rotation.y = -a;
      plane.rotation.z = 0.18;
    },
  };
}
