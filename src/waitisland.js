// Ilha Laranja 5.0 — ILHA DE ESPERA 3D (spawn island estilo BR):
// ao procurar partida o jogador cai numa ilhazinha, anda com
// joystick/WASD, vê jogadores e bots entrando (avatar+nome+skin),
// contador X/100 e contagem regressiva. NINGUÉM toma dano aqui:
// sem armas, sem tiro — só esperar o avião. Cena separada e leve;
// avatares detalhados limitados (humanos primeiro, bots completam).
import * as THREE from 'three';
import { makeCharacter, enableDetailed, updateDetailed } from './character.js?v=5.8.1.1.1.1.1';
import { getSkin } from './shop.js?v=5.8.1.1.1.1.1';

const MAX_AVATARS = 56;
const BOT_COLORS = [0xe74c3c, 0x3498db, 0x9b59b6, 0x1abc9c, 0xf1c40f, 0xe67e22, 0xec87bf, 0x2ecc71];

export class WaitIsland {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0xbfe8ff, 60, 220);
    this.avatars = new Map(); // chave -> avatar
    this.me = null;
    this.t = 0;
    this.buildIsland();
  }

  buildIsland() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xcfefff, 0x8a6a42, 1.15));
    const sun = new THREE.DirectionalLight(0xffe3b3, 2.4);
    sun.position.set(40, 60, 25);
    s.add(sun);
    const mat = (color, rough = 0.9) => new THREE.MeshStandardMaterial({ color, roughness: rough });
    // Água turquesa + areia + grama (discos)
    const water = new THREE.Mesh(new THREE.CircleGeometry(160, 40), mat(0x19b8c9, 0.35));
    water.rotation.x = -Math.PI / 2; water.position.y = -0.55; s.add(water);
    const sand = new THREE.Mesh(new THREE.CircleGeometry(27, 40), mat(0xf4e3c1));
    sand.rotation.x = -Math.PI / 2; sand.position.y = -0.08; s.add(sand);
    const grass = new THREE.Mesh(new THREE.CircleGeometry(23.5, 40), mat(0x58c94e));
    grass.rotation.x = -Math.PI / 2; grass.position.y = 0.0; s.add(grass);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(7, 32), mat(0xffb066));
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.03; s.add(plaza);
    // Laranja gigante no centro (símbolo da ilha)
    const orange = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 18), mat(0xff7b1c, 0.55));
    orange.position.y = 3.4; s.add(orange);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.4, 8), mat(0x2e9e4f));
    leaf.position.set(0.5, 5.8, 0); leaf.rotation.z = -0.5; s.add(leaf);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 8), mat(0x7a4a2b));
    trunk.position.y = 1.2; s.add(trunk);
    // Palmeiras simples ao redor
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * 20, z = Math.sin(a) * 20;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 4.6, 7), mat(0x8a5a2b));
      t.position.set(x, 2.3, z); t.rotation.z = Math.cos(a) * 0.14; s.add(t);
      for (let k = 0; k < 5; k++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.2, 5), mat(0x2fae57));
        const fa = (k / 5) * Math.PI * 2;
        frond.position.set(x + Math.cos(fa) * 1.1, 5.0, z + Math.sin(fa) * 1.1);
        frond.rotation.set(Math.sin(fa) * 1.15, 0, -Math.cos(fa) * 1.15);
        s.add(frond);
      }
    }
    // Caixas de loot decorativas + nuvens
    for (const [x, z, c] of [[9, 6, 0xffb300], [-11, 4, 0x8a5a2b], [6, -12, 0x4a6741], [-8, -10, 0xff7b1c]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), mat(c));
      crate.position.set(x, 0.75, z); crate.rotation.y = x; s.add(crate);
    }
    for (let i = 0; i < 7; i++) {
      const cloud = new THREE.Mesh(new THREE.SphereGeometry(3 + (i % 3), 12, 8),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.9 }));
      cloud.scale.y = 0.45;
      cloud.position.set(-70 + i * 22, 26 + (i % 3) * 4, -55 + (i % 4) * 18);
      s.add(cloud);
    }
    // Arco de boas-vindas
    const archMat = mat(0xff7b1c, 0.5);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5.4, 8), archMat);
      post.position.set(side * 4.2, 2.7, 14); s.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.7, 0.7), archMat);
    beam.position.set(0, 5.5, 14); s.add(beam);
  }

  makeAvatar(key, name, skinId, isMe, botIndex = -1) {
    const skin = skinId ? getSkin(skinId) : null;
    const color = skin ? skin.camisa : BOT_COLORS[Math.abs(botIndex) % BOT_COLORS.length];
    const parts = makeCharacter(color, isMe, isMe ? '' : name, 1, skin);
    if (parts.gun) parts.gun.visible = false; // espera sem arma: ninguém se mata
    if (parts.hpSprite) parts.hpSprite.visible = false;
    this.scene.add(parts.group);
    const av = {
      key, parts, x: 0, z: 10, yaw: Math.PI, tx: 0, tz: 10, tyaw: Math.PI,
      walkPhase: Math.random() * 6, bot: botIndex >= 0, botIndex,
      wanderT: Math.random() * 4, wx: 0, wz: 10,
    };
    this.avatars.set(key, av);
    return av;
  }

  // Sincroniza avatares com os slots da sala (humanos + bots entrando).
  syncRoom(room, myId, mySkinId, myName) {
    if (!room) return;
    const seen = new Set();
    const humans = room.slots.filter((sl) => sl.kind === 'human');
    const bots = room.slots.filter((sl) => sl.kind === 'bot');
    const showBots = bots.slice(0, Math.max(0, MAX_AVATARS - humans.length));
    for (const sl of [...humans, ...showBots]) {
      const isMe = sl.kind === 'human' && sl.id === myId;
      const key = sl.kind === 'human' ? `h:${sl.id}` : `b:${sl.id}`;
      seen.add(key);
      let av = this.avatars.get(key);
      if (!av) {
        av = this.makeAvatar(key, sl.name, isMe ? mySkinId : sl.skin, isMe, sl.kind === 'bot' ? sl.id : -1);
        av.x = sl.x ?? 0; av.z = sl.z ?? 10; av.yaw = sl.yaw ?? Math.PI;
        av.tx = av.x; av.tz = av.z; av.tyaw = av.yaw;
        av.wx = av.x; av.wz = av.z;
      }
      av.parts.group.visible = true;
      if (isMe) this.me = av;
      else if (sl.kind === 'human' && typeof sl.x === 'number') {
        av.tx = sl.x; av.tz = sl.z; av.tyaw = sl.yaw ?? av.tyaw;
      }
    }
    for (const [key, av] of this.avatars) {
      if (!seen.has(key)) av.parts.group.visible = false;
    }
  }

  remoteState(msg) {
    const av = this.avatars.get(`h:${msg.id}`);
    if (!av) return;
    av.tx = msg.x; av.tz = msg.z; av.tyaw = msg.yaw ?? av.tyaw;
  }

  reset() {
    for (const av of this.avatars.values()) av.parts.group.visible = false;
    this.me = null;
  }

  // move: {x,y,magnitude} do input; camYaw: direção da câmera.
  // Retorna posição do jogador (pra mandar waitState pro servidor).
  update(dt, move, camYaw, camera, running) {
    this.t += dt;
    let moved = false;
    if (this.me) {
      const speed = running ? 8.6 : 6.0;
      if (move && move.magnitude > 0.08) {
        const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
        const dx = -sin * move.y + cos * move.x;
        const dz = -cos * move.y - sin * move.x;
        const len = Math.hypot(dx, dz) || 1;
        this.me.x += (dx / len) * speed * move.magnitude * dt;
        this.me.z += (dz / len) * speed * move.magnitude * dt;
        const r = Math.hypot(this.me.x, this.me.z);
        if (r > 23) { this.me.x *= 23 / r; this.me.z *= 23 / r; }
        this.me.yaw = Math.atan2(dx / len, dz / len);
        moved = true;
      }
      this.me.tx = this.me.x; this.me.tz = this.me.z; this.me.tyaw = this.me.yaw;
    }
    for (const av of this.avatars.values()) {
      if (!av.parts.group.visible) continue;
      if (av.bot) {
        // Bots passeiam pela ilha (visual local determinístico-ish).
        av.wanderT -= dt;
        const dW = Math.hypot(av.wx - av.x, av.wz - av.z);
        if (av.wanderT <= 0 || dW < 0.6) {
          av.wanderT = 2.5 + ((av.botIndex * 37 + Math.floor(this.t)) % 5);
          const a = ((av.botIndex * 2.39996) + this.t * 0.11) % (Math.PI * 2);
          const r = 6 + ((av.botIndex * 13) % 15);
          av.wx = Math.cos(a) * r; av.wz = Math.sin(a) * r;
        }
        const dx = av.wx - av.x, dz = av.wz - av.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.4) {
          const sp = Math.min(3.2, d);
          av.x += (dx / d) * sp * dt;
          av.z += (dz / d) * sp * dt;
          av.yaw = Math.atan2(dx / d, dz / d);
          av.moving = true;
        } else av.moving = false;
      } else if (av !== this.me) {
        const k = 1 - Math.exp(-dt * 9);
        const px = av.x, pz = av.z;
        av.x += (av.tx - av.x) * k;
        av.z += (av.tz - av.z) * k;
        let dy = ((av.tyaw - av.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        av.yaw += dy * k;
        av.moving = dt > 0 && Math.hypot(av.x - px, av.z - pz) / dt > 0.5;
      } else {
        av.moving = moved;
      }
      av.walkPhase += dt * (av.moving ? 9 : 0);
      const swing = av.moving ? Math.sin(av.walkPhase) : 0;
      const bob = av.moving ? Math.abs(Math.sin(av.walkPhase)) * 0.07 : Math.sin(this.t * 2 + av.walkPhase) * 0.015;
      av.parts.group.position.set(av.x, bob, av.z);
      av.parts.group.rotation.y = av.yaw;
      if (av.parts.skinDetailed) {
        enableDetailed(av.parts);
        updateDetailed(av.parts, dt, av.moving ? 'run' : 'idle', av.moving ? 5 : 0);
        if (av.parts.gun) av.parts.gun.visible = false;
      }
      av.parts.legL.rotation.x = swing * 0.75;
      av.parts.legR.rotation.x = -swing * 0.75;
      av.parts.armL.rotation.x = -swing * 0.6;
      av.parts.armR.rotation.x = swing * 0.6;
      if (av.parts.nameSprite) av.parts.nameSprite.visible = true;
    }
    if (this.me && camera) {
      const back = 7.5;
      const cx = this.me.x + Math.sin(camYaw) * back;
      const cz = this.me.z + Math.cos(camYaw) * back;
      camera.position.set(cx, 4.2, cz);
      camera.lookAt(this.me.x, 1.7, this.me.z);
    }
    return this.me ? { x: this.me.x, z: this.me.z, yaw: this.me.yaw, moved } : null;
  }
}
