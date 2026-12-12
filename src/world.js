// Mapa low-poly próprio: ilha com vilarejos, árvores, caixas e um farol.
import * as THREE from 'three';
import { seededRng } from './utils.js?v=7.0.1';
import { MAP_SIZE, CITY, inCity } from './config.js?v=7.0.1';

// 4.0: Standard (rugosidade alta) = luz quente com brilho suave do sol.
const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.03, ...opts });
// 4.1 anti-z-fighting: camadas do chão ganham polygonOffset por ordem
const groundMat = (color, layer, opts = {}) => mat(color, { polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 2, ...opts });

// 2.1: texturas procedurais desenhadas em canvas (nenhuma imagem externa).
// Pequenas (128px) e repetidas: visual novo sem custo de download/FPS.
function makeTexture(draw, repeat = 1) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 192;
  draw(cv.getContext('2d'), 192);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8; // 3.2: chão/parede em ângulo rasante sem borrão
  return tex;
}
const speckle = (ctx, size, colors, n, rMin, rMax, seed = 7) => {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    const r = rMin + rnd() * (rMax - rMin);
    ctx.beginPath(); ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2); ctx.fill();
  }
};
const TEX = {
  // 3.2: texturas procedurais mais ricas (folhinhas, ondulações, manchas,
  // AO falso na base da parede, rachaduras) — geradas uma vez e
  // compartilhadas por todo o mapa, sem baixar nenhum asset.
  grass: makeTexture((c, z) => {
    c.fillStyle = '#55b23c'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#49a832', '#68c94e', '#3f982c', '#84dc5e', '#79c94a'], 1500, 1, 3.4);
    let sd = 99; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    c.lineWidth = 1.4;
    for (let i = 0; i < 520; i++) { // tufinhos desenhados
      const x = rnd() * z, y = rnd() * z;
      c.strokeStyle = rnd() < 0.5 ? 'rgba(63,140,50,.8)' : 'rgba(130,204,104,.8)';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 5, y - 4 - rnd() * 5); c.stroke();
    }
    speckle(c, z, ['rgba(90,70,40,.18)'], 130, 2, 6); // terra aparecendo
  }, 1),
  sand: makeTexture((c, z) => {
    c.fillStyle = '#f2d894'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#dcc184', '#f2e2b2', '#cdb276'], 1100, 0.7, 2.2);
    c.strokeStyle = 'rgba(190,160,105,.45)'; c.lineWidth = 2;
    for (let y = 6; y < z; y += 15) { // ondulações da areia
      c.beginPath();
      for (let x = 0; x <= z; x += 12) c.lineTo(x, y + Math.sin(x * 0.09 + y) * 2.6);
      c.stroke();
    }
  }, 40),
  road: makeTexture((c, z) => {
    c.fillStyle = '#b99a68'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#a8895a', '#c8ab7a', '#977a4e', '#8a6f45'], 1100, 1, 3.6);
    c.fillStyle = 'rgba(120,92,58,.35)'; // trilhas de pneu na terra
    c.fillRect(z * 0.22, 0, z * 0.13, z); c.fillRect(z * 0.65, 0, z * 0.13, z);
    speckle(c, z, ['rgba(90,70,45,.4)'], 260, 1.5, 4);
  }, 26),
  asphalt: makeTexture((c, z) => {
    c.fillStyle = '#383d45'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#2f333a', '#474d56', '#565e68', '#262a30'], 1700, 0.7, 2.4);
    let sd = 7; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    c.strokeStyle = 'rgba(20,22,26,.55)'; c.lineWidth = 1.6;
    for (let i = 0; i < 9; i++) { // rachaduras
      let x = rnd() * z, y = rnd() * z;
      c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 44; y += (rnd() - 0.5) * 44; c.lineTo(x, y); }
      c.stroke();
    }
    c.fillStyle = 'rgba(0,0,0,.20)'; c.fillRect(0, 0, z, 5); c.fillRect(0, z - 5, z, 5); // junta
  }, 30),
  wall: makeTexture((c, z) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, z, z);
    c.strokeStyle = 'rgba(120,90,60,.32)'; c.lineWidth = 2;
    for (let y = 0; y <= z; y += 24) { c.beginPath(); c.moveTo(0, y); c.lineTo(z, y); c.stroke(); }
    for (let row = 0; row < 8; row++) for (let x = (row % 2) * 24; x <= z; x += 48) {
      c.beginPath(); c.moveTo(x, row * 24); c.lineTo(x, row * 24 + 24); c.stroke();
    }
    speckle(c, z, ['rgba(0,0,0,.06)', 'rgba(255,255,255,.14)'], 420, 1, 3);
    // Manchas de umidade + AO falso na base (sombra de contato barata)
    const g = c.createLinearGradient(0, z * 0.72, 0, z);
    g.addColorStop(0, 'rgba(70,55,35,0)'); g.addColorStop(1, 'rgba(70,55,35,.38)');
    c.fillStyle = g; c.fillRect(0, z * 0.72, z, z * 0.28);
    speckle(c, z, ['rgba(110,95,70,.14)'], 90, 4, 12);
  }),
  roof: makeTexture((c, z) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, z, z);
    for (let y = 0; y < z; y += 21) {
      c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(0, y + 15, z, 6);
      c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(0, y, z, 4);
      c.fillStyle = 'rgba(0,0,0,.16)'; // juntas verticais desencontradas
      for (let x = ((y / 21) % 2) * 24; x < z; x += 48) c.fillRect(x, y, 3, 21);
    }
    speckle(c, z, ['rgba(0,0,0,.10)', 'rgba(255,255,255,.10)'], 320, 1, 3);
  }),
  wood: makeTexture((c, z) => {
    c.fillStyle = '#cbb590'; c.fillRect(0, 0, z, z);
    let sd = 31; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let x = 0; x < z; x += 27) {
      c.fillStyle = 'rgba(110,75,40,.5)'; c.fillRect(x, 0, 2.6, z);
      c.fillStyle = 'rgba(255,240,210,.18)'; c.fillRect(x + 3, 0, 3, z);
      for (let v = 0; v < 4; v++) { // veios ondulados
        const vx = x + 5 + rnd() * 19;
        c.strokeStyle = `rgba(110,75,40,${0.18 + rnd() * 0.2})`; c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(vx, 0);
        for (let y = 0; y <= z; y += 32) c.lineTo(vx + Math.sin(y * 0.05 + v) * 2.2, y);
        c.stroke();
      }
    }
    speckle(c, z, ['rgba(110,75,40,.16)'], 300, 1, 2.6);
  }),
  concrete: makeTexture((c, z) => {
    c.fillStyle = '#b9bec4'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#a7adb5', '#c9ced4', '#969da6'], 900, 0.8, 2.8);
    c.strokeStyle = 'rgba(90,98,108,.55)'; c.lineWidth = 3;
    c.strokeRect(1, 1, z - 2, z - 2); // junta da placa
    c.beginPath(); c.moveTo(z / 2, 0); c.lineTo(z / 2, z); c.stroke();
    speckle(c, z, ['rgba(80,88,98,.18)'], 90, 3, 9); // manchas
  }),
  metal: makeTexture((c, z) => {
    c.fillStyle = '#dfe5ea'; c.fillRect(0, 0, z, z);
    for (let i = 0; i < z; i += 3) { c.fillStyle = i % 6 ? 'rgba(255,255,255,.18)' : 'rgba(90,105,120,.16)'; c.fillRect(0, i, z, 1); }
    c.fillStyle = 'rgba(70,85,100,.5)';
    for (const [x, y] of [[14, 14], [z - 14, 14], [14, z - 14], [z - 14, z - 14], [z / 2, 14], [z / 2, z - 14]]) { c.beginPath(); c.arc(x, y, 4.6, 0, Math.PI * 2); c.fill(); }
    speckle(c, z, ['rgba(120,80,50,.16)'], 120, 1, 3.4); // ferrugem leve
  }),
  stone: makeTexture((c, z) => {
    c.fillStyle = '#aeb8c2'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#98a4b0', '#c2ccd6', '#8794a2', '#d3dbe3'], 1300, 1, 4.4);
    let sd = 53; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    c.strokeStyle = 'rgba(90,102,116,.4)'; c.lineWidth = 2;
    for (let i = 0; i < 14; i++) { // facetas/rachaduras da pedra
      const x = rnd() * z, y = rnd() * z;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 70, y + (rnd() - 0.5) * 70); c.stroke();
    }
  }),
  leaf: makeTexture((c, z) => {
    c.fillStyle = '#dff0d2'; c.fillRect(0, 0, z, z);
    speckle(c, z, ['#a8d894', '#74bd5e', '#c8ecae', '#4f9e42'], 1700, 1, 3.6);
    speckle(c, z, ['rgba(46,100,40,.35)'], 500, 2, 5); // sombra entre folhas
  }),
  stripes: makeTexture((c, z) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, z, z);
    c.fillStyle = 'rgba(0,0,0,.16)';
    for (let x = 0; x < z; x += 36) c.fillRect(x, 0, 18, z);
    const g = c.createLinearGradient(0, 0, 0, z);
    g.addColorStop(0, 'rgba(255,255,255,.20)'); g.addColorStop(1, 'rgba(0,0,0,.18)');
    c.fillStyle = g; c.fillRect(0, 0, z, z);
  }),
};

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

// 3.0: seed parametrizável (padrão = mapa atual, igual em toda partida;
// outra seed gera outra disposição com o mesmo layout/regras).
// 5.9: segundo mapa "Deserto Laranja" — mesmo layout/colisores/loot da
// ilha (online sincroniza sem servidor novo), tema trocado: areia, céu
// quente, adobe, refinaria no lugar da cidade, oásis, cactos e cânion.
// Branches de tema NÃO mudam a sequência do rng (paridade total).
export function buildWorld(scene, seed = 20261206, mapId = 'ilha') {
  const desert = mapId === 'deserto';
  const neon = mapId === 'neon'; // 7.0 Cidade Neon: mesmo layout, tema noturno
  const rng = seededRng(seed);
  const colliders = [];
  const lootPoints = [];
  const half = MAP_SIZE / 2;

  // Céu, névoa e luzes (3.0: dome com degradê + brilho do sol, névoa
  // combinando com o horizonte e luz um pouco mais quente/viva).
  // Fundo = cor do horizonte, para casar com a névoa se o dome sair de vista.
  scene.background = new THREE.Color(neon ? 0x2a2060 : desert ? 0xf7d9a8 : 0xcfe9f4);
  scene.fog = new THREE.Fog(neon ? 0x332a6e : desert ? 0xf2cf9e : 0xcfe9f4, neon ? 380 : desert ? 420 : 460, 1650); // 4.0.1: névoa azul-clara natural, mais longe
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(1200, 24, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      depthFunc: THREE.LessEqualDepth,
      vertexShader: 'varying vec3 vP;void main(){vP=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: neon
        ? 'varying vec3 vP;void main(){vec3 d=normalize(vP);float h=clamp(d.y*1.5+.10,0.,1.);vec3 c=mix(vec3(.34,.24,.64),vec3(.24,.32,.68),smoothstep(0.,.35,h));c=mix(c,vec3(.11,.11,.32),smoothstep(.35,1.,h));vec3 sd=normalize(vec3(-.45,.62,-.35));float s=max(dot(d,sd),0.);c+=vec3(.55,.75,1.)*pow(s,240.)*1.6;c+=vec3(.9,.95,1.)*smoothstep(.9990,.9996,s)*2.4;float st=step(.9985,fract(sin(dot(floor(d.xz/max(.02,1.-abs(d.y))*90.),vec2(12.9898,78.233)))*43758.5453));c+=vec3(st)*smoothstep(.15,.6,h)*.55;gl_FragColor=vec4(c,1.);}'
        : desert
        ? 'varying vec3 vP;void main(){vec3 d=normalize(vP);float h=clamp(d.y*1.5+.10,0.,1.);vec3 c=mix(vec3(.99,.83,.58),vec3(.98,.66,.38),smoothstep(0.,.30,h));c=mix(c,vec3(.55,.62,.92),smoothstep(.3,1.,h));vec3 sd=normalize(vec3(.55,.58,.36));float s=max(dot(d,sd),0.);c+=vec3(1.,.55,.22)*pow(s,18.)*.5;c+=vec3(1.,.80,.45)*pow(s,180.)*1.8;c+=vec3(1.,.95,.82)*smoothstep(.9993,.9998,s)*2.2;gl_FragColor=vec4(c,1.);}'
        : 'varying vec3 vP;void main(){vec3 d=normalize(vP);float h=clamp(d.y*1.5+.10,0.,1.);vec3 c=mix(vec3(.82,.90,.94),vec3(.45,.80,.97),smoothstep(0.,.30,h));c=mix(c,vec3(.13,.45,.86),smoothstep(.3,1.,h));vec3 sd=normalize(vec3(.55,.58,.36));float s=max(dot(d,sd),0.);c+=vec3(1.,.66,.30)*pow(s,26.)*.34;c+=vec3(1.,.86,.55)*pow(s,220.)*1.5;c+=vec3(1.,.95,.82)*smoothstep(.9993,.9998,s)*2.2;gl_FragColor=vec4(c,1.);}',
    }),
  );
  // gl_Position.z = w prende o dome no plano distante (nunca é cortado
  // pela câmera, mesmo com far curto no chão) e ele desenha primeiro.
  skyDome.renderOrder = -1;
  skyDome.frustumCulled = false;
  scene.add(skyDome);
  scene.add(new THREE.HemisphereLight(neon ? 0xc4d8ff : desert ? 0xffe3b8 : 0xd8f0ff, neon ? 0x6a4a9a : desert ? 0xc98d4e : 0x7fae52, neon ? 2.6 : 1.15));
  const sun = new THREE.DirectionalLight(neon ? 0xd8e8ff : desert ? 0xffc98a : 0xffdfae, neon ? 3.4 : desert ? 3.1 : 2.9);
  sun.position.set(120, 180, 80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -95; sun.shadow.camera.right = 95;
  sun.shadow.camera.top = 95; sun.shadow.camera.bottom = -95;
  sun.shadow.radius = 3;
  sun.shadow.camera.far = 620;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  scene.add(sun.target);

  // Água, areia e grama
  const water = new THREE.Mesh(new THREE.PlaneGeometry(5800, 5800),
    desert ? mat(0xe3b878, { map: TEX.sand }) : new THREE.MeshStandardMaterial({ color: neon ? 0x14508f : 0x0d8fc0, roughness: 0.16, metalness: 0.12, transparent: true, opacity: 0.96, emissive: neon ? 0x1a6ad0 : 0x074a66, emissiveIntensity: neon ? 1.25 : 0.5 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.4;
  scene.add(water);

  const sand = new THREE.Mesh(new THREE.CylinderGeometry(836, 856, 2.4, 72), mat(neon ? 0x60608c : 0xffffff, { map: neon ? TEX.concrete : TEX.sand }));
  sand.position.y = -1.2;
  sand.receiveShadow = true;
  scene.add(sand);

  // 4.0: disco de grama com cor por vértice (ruído em 2 escalas mistura
  // verde vivo, verde seco e areia na borda sem costura dura).
  const grassGeo = (() => {
    const R = 812, STEP = 34, N = Math.ceil((R * 2) / STEP);
    const pos = [], col = [], uv = [], idx = [], grid = new Map();
    const cA = new THREE.Color(neon ? 0x5c5c8e : desert ? 0xe8bd7c : 0x4da838), cB = new THREE.Color(neon ? 0x6e6ea2 : desert ? 0xf2d194 : 0x74c94e);
    const cDry = new THREE.Color(neon ? 0x7c5cb2 : desert ? 0xd99e58 : 0xa8c45a), cSand = new THREE.Color(neon ? 0x4c5c98 : desert ? 0xc98a4e : 0xe8d29a);
    const tmp = new THREE.Color();
    const noise = (x, z) => Math.sin(x * 0.011 + Math.sin(z * 0.007) * 2.1) * 0.5
      + Math.sin(z * 0.017 + Math.sin(x * 0.005) * 1.7) * 0.35
      + Math.sin((x + z) * 0.045) * 0.15;
    for (let iz = 0; iz <= N; iz++) for (let ix = 0; ix <= N; ix++) {
      const x = -R + ix * STEP, z = -R + iz * STEP;
      const r = Math.hypot(x, z);
      if (r > R + STEP * 0.4) continue;
      grid.set(ix + ',' + iz, pos.length / 3);
      pos.push(x, 0, z); uv.push(x / 7.5, z / 7.5);
      const n = noise(x, z) * 0.5 + 0.5;
      tmp.copy(cA).lerp(cB, n);
      if (n > 0.78) tmp.lerp(cDry, (n - 0.78) * 2.2);
      if (r > 748) tmp.lerp(cSand, Math.min(1, (r - 748) / 58));
      col.push(tmp.r, tmp.g, tmp.b);
    }
    for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
      const a = grid.get(ix + ',' + iz), b = grid.get((ix + 1) + ',' + iz);
      const c = grid.get(ix + ',' + (iz + 1)), d = grid.get((ix + 1) + ',' + (iz + 1));
      if (a !== undefined && b !== undefined && c !== undefined) idx.push(a, c, b);
      if (b !== undefined && c !== undefined && d !== undefined) idx.push(b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  })();
  const grass = new THREE.Mesh(grassGeo, mat(0xffffff, { map: neon ? TEX.concrete : desert ? TEX.sand : TEX.grass, vertexColors: true }));
  grass.position.y = 0.02;
  grass.receiveShadow = true;
  scene.add(grass);

  // 2.5: água rasa turquesa + espuma na beira da praia (2 draw calls).
  const shallow = new THREE.Mesh(new THREE.RingGeometry(826, 902, 72),
    new THREE.MeshBasicMaterial({ color: 0x2fe0d8, transparent: true, opacity: 0.5, depthWrite: false }));
  shallow.rotation.x = -Math.PI / 2;
  shallow.position.y = -0.72; shallow.visible = !desert; if (neon) shallow.material.color.set(0x21e6ff);
  scene.add(shallow);
  const foam = new THREE.Mesh(new THREE.RingGeometry(832, 846, 72),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = -0.18; foam.visible = !desert; if (neon) foam.material.color.set(0xff2bd6);
  scene.add(foam);

  // 2.5: montanhas/colinas ao fundo, fora da ilha (instanciadas, sem
  // colisão) para o horizonte não ficar vazio no mapa maior.
  const hills = [], hillColors = [], snowCaps = [];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rng() * 0.12;
    const r = 1280 + rng() * 380;
    const h = 68 + rng() * 82; // abaixo da rota do avião (150 m)
    const w = 150 + rng() * 190;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    hills.push({ x, y: h / 2 - 8, z, ry: rng() * Math.PI, sx: w, sy: h, sz: w * (0.72 + rng() * 0.4) });
    hillColors.push((neon ? [0x36365e, 0x403468, 0x2c406e, 0x4a3678] : desert ? [0xb85c33, 0xc46a3a, 0xa84e2c, 0xd07a44] : [0x6d9db0, 0x74a894, 0x84aeb8, 0x6d9a84])[Math.floor(rng() * 4)]);
    if (h > 128) snowCaps.push({ x, y: h - 18, z, ry: rng() * Math.PI, sx: w * 0.24, sy: 34, sz: w * 0.2 });
  }
  const hillMesh = instanced(new THREE.ConeGeometry(1, 1, 7), mat(0xffffff, { map: TEX.stone }), hills, hillColors);
  hillMesh.castShadow = false; hillMesh.receiveShadow = false;
  scene.add(hillMesh);
  const snowMesh = instanced(new THREE.ConeGeometry(1, 1, 7), mat(neon ? 0x8fd8ff : desert ? 0xe8a468 : 0xf7fbff), snowCaps);
  snowMesh.castShadow = false; snowMesh.receiveShadow = false;
  scene.add(snowMesh);

  // Manchas de grama de outro tom (instanciadas, sem colisão)
  const patches = [];
  for (let i = 0; i < 920; i++) { // 4.2 campo menos chapado
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 782;
    patches.push({ x: Math.cos(a) * r, y: 0.045, z: Math.sin(a) * r, rx: -Math.PI / 2, s: 5 + rng() * 13 });
  }
  const patchMesh = instanced(new THREE.CircleGeometry(1, 10), groundMat(0xffffff, 1),
    patches, patches.map((_, i) => (neon ? [0x4c4c7a, 0x40507e, 0x5c3e88, 0x344a70] : desert ? [0xdfae6e, 0xecc284, 0xd69c54, 0xf2d194] : [0x4da838, 0x68bd46, 0x8fc94e, 0x3f9e34])[i % 4]));
  patchMesh.castShadow = false;
  scene.add(patchMesh);

  // Estradas de terra cruzando a ilha
  // 3.2 otimização: 12 estradas viram 2 meshes instanciadas (avenidas de
  // asfalto com rachadura, ruas de terra com trilha de pneu).
  const avenueT = [], dirtT = [];
  [[1480, 12, 0, 0], [12, 1480, 0, 0], [1165, 10, -126, 367], [10, 1165, 391, -104], [1030, 10, 104, -444], [10, 1030, -444, 79], [885, 9, -394, -394], [9, 885, 473, 379], [850, 9, -522, 522], [9, 850, 570, -364], [760, 8, -610, 120], [8, 760, 610, -120]]
    .forEach(([w, d, x, z], i) => (i < 2 ? avenueT : dirtT).push({ x, y: 0.035, z, sx: w, sy: 0.07, sz: d }));
  const avenueMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(neon ? 0xbcc2e0 : 0xffffff, 2, { map: desert ? TEX.road : TEX.asphalt }), avenueT);
  avenueMesh.castShadow = false;
  scene.add(avenueMesh);
  const dirtMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(0xffffff, 2, { map: TEX.road }), dirtT);
  dirtMesh.castShadow = false;
  scene.add(dirtMesh);

  // 2.5: calçadas claras nas avenidas principais + faixas de pedestres
  // perto do centro/praça/mercado (instanciadas, sem colisão).
  const sidewalks = [];
  for (const side of [-1, 1]) {
    sidewalks.push({ x: 0, y: 0.075, z: side * 7.4, sx: 1480, sy: 0.05, sz: 2.6 });
    sidewalks.push({ x: side * 7.4, y: 0.075, z: 0, sx: 2.6, sy: 0.05, sz: 1480 });
  }
  const sidewalkMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(neon ? 0x64648e : desert ? 0xd8b083 : 0xffffff, 3, { map: TEX.concrete }), sidewalks);
  sidewalkMesh.castShadow = false;
  scene.add(sidewalkMesh);
  const crosswalks = [];
  for (const cx of [-18, 18, 36]) {
    for (let i = -4; i <= 4; i++) crosswalks.push({ x: cx, y: 0.095, z: i * 1.25, sx: 3.2, sy: 0.035, sz: 0.62 });
  }
  for (const cz of [-18, 18, 58]) {
    for (let i = -4; i <= 4; i++) crosswalks.push({ x: i * 1.25, y: 0.095, z: cz, sx: 0.62, sy: 0.035, sz: 3.2 });
  }
  const crosswalkMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(neon ? 0xbfefff : 0xf8f4e8, 4), crosswalks);
  crosswalkMesh.castShadow = false;
  scene.add(crosswalkMesh);

  // Faixas centrais das estradas principais (instanciadas, sem colisão)
  const dashes = [];
  for (let t = -735; t <= 735; t += 9) {
    if (Math.abs(t) > 7) {
      dashes.push({ x: t, y: 0.085, z: 0, sx: 3.4, sy: 0.03, sz: 0.45 });
      dashes.push({ x: 0, y: 0.085, z: t, sx: 0.45, sy: 0.03, sz: 3.4 });
    }
  }
  const dashMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(neon ? 0x21e6ff : 0xffd23f, 4, { emissive: neon ? 0x0e8a9a : 0x664d00, emissiveIntensity: neon ? 1.6 : 0.35 }), dashes);
  dashMesh.castShadow = false;
  scene.add(dashMesh);

  // Nuvens baixas instanciadas (deriva leve no loop principal)
  const cloudTransforms = [];
  for (let i = 0; i < 84; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 890;
    const s = 11 + rng() * 20;
    cloudTransforms.push({ x: Math.cos(a) * r, y: 82 + rng() * 55, z: Math.sin(a) * r, sx: s, sy: s * 0.24, sz: s * 0.55, ry: rng() * Math.PI });
  }
  // 4.0: nuvem em 2 camadas (base quente + topo branco menor) = volume falso.
  const clouds = new THREE.Group();
  const cloudBase = instanced(new THREE.SphereGeometry(1, 7, 5),
    new THREE.MeshBasicMaterial({ color: neon ? 0x6a5a9a : desert ? 0xfff0d8 : 0xffe9d2, transparent: true, opacity: neon ? 0.55 : desert ? 0.5 : 0.75, fog: false }), cloudTransforms);
  cloudBase.castShadow = false; cloudBase.receiveShadow = false;
  clouds.add(cloudBase);
  const cloudTops = cloudTransforms.map((t) => ({ ...t, x: t.x + t.sx * 0.28, y: t.y + t.sy * 0.85, sx: t.sx * 0.62, sy: t.sy * 0.9, sz: t.sz * 0.7 }));
  const cloudTop = instanced(new THREE.SphereGeometry(1, 7, 5),
    new THREE.MeshBasicMaterial({ color: neon ? 0x8a7ac8 : 0xffffff, transparent: true, opacity: neon ? 0.6 : 0.92, fog: false }), cloudTops);
  cloudTop.castShadow = false; cloudTop.receiveShadow = false;
  clouds.add(cloudTop);
  scene.add(clouds);

  // ---- Vilarejos: casas instanciadas (corpo + telhado) ----
  // Pontos de interesse da 1.0: vilarejos espalhados pela ilha maior.
  // 2.1: mapa 1400x1400 — bairros antigos afastados (x1.3), mais casas por
  // bairro e 6 bairros novos perto das bordas (24 no total).
  const villages = [
    { x: -245, z: -195, n: 13 }, { x: 230, z: -245, n: 12 }, { x: -195, z: 245, n: 12 },
    { x: 270, z: 205, n: 11 }, { x: 0, z: -24, n: 11 }, { x: -365, z: 24, n: 9 },
    { x: 365, z: -16, n: 9 }, { x: -65, z: -365, n: 10 }, { x: 90, z: 375, n: 10 },
    { x: -350, z: -315, n: 9 }, { x: 350, z: 325, n: 9 }, { x: 310, z: -350, n: 8 },
    { x: -390, z: 180, n: 8 }, { x: 395, z: 150, n: 8 }, { x: -180, z: -390, n: 8 },
    { x: 190, z: 400, n: 8 }, { x: -400, z: -60, n: 8 }, { x: 410, z: -120, n: 7 },
  ].map((v) => ({ x: Math.round(v.x * 1.52), z: Math.round(v.z * 1.52), n: v.n + 1 })).concat([
    { x: -610, z: -500, n: 8 }, { x: 620, z: -490, n: 8 }, { x: -590, z: 540, n: 8 },
    { x: 600, z: 530, n: 8 }, { x: -110, z: -660, n: 8 }, { x: 180, z: 665, n: 8 },
    // 2.5: 6 bairros novos nos vazios do mapa 1700 (30 no total)
    { x: -660, z: 90, n: 7 }, { x: 665, z: -80, n: 7 }, { x: -250, z: 620, n: 7 },
    { x: 300, z: -625, n: 7 }, { x: -470, z: -610, n: 7 }, { x: 485, z: 600, n: 7 },
  ]);
  // 2.0: casas ENTERÁVEIS — paredes com vão de porta (lado +X), janelas
  // nas laterais, piso, móveis e loot dentro. Colisor por parede.
  const houseWalls = [], wallColors = [], houseRoofs = [], roofColors = [];
  const houseFoundations = [], houseFloors = [], houseGlass = [], openDoors = [];
  const furniture = [], furnitureColors = [];
  // 2.5: acabamento profissional instanciado (molduras, beiral, varanda,
  // degrau, chaminé, tapete e guirlanda de Natal sobre a porta).
  const houseTrim = [], houseEaves = [], housePorches = [], houseChimneys = [];
  const doorColors = [], houseAwnings = [], houseAwningColors = [], houseLamps = []; // 4.0
  const houseRugs = [], rugColors = [], wreaths = [], wreathBerries = [];
  const houseDoors = []; // {x,z} da porta de cada casa (bots usam p/ entrar)
  const palettes = neon ? [ // 7.0 casas escuras com toque neon
    [0x4a4f78, 0x3e4266, 0x5a4482], [0x345a6e, 0x464676, 0x644682],
    [0x51407a, 0x404c70, 0x346474], [0x604478, 0x4a4f78, 0x3e527e],
  ] : desert ? [ // 5.9 adobe: areia/terracota/ocre
    [0xf2d8ae, 0xe8c491, 0xf7e3bc], [0xe8b07d, 0xdda06b, 0xf2cfa0],
    [0xf7e3bc, 0xe8c491, 0xeab98a], [0xdfa06e, 0xf2d8ae, 0xe8b07d],
  ] : [ // 4.0: pastel vivo estilo mobile (laranja/teal/coral)
    [0xffe3b3, 0xffc46b, 0xfff0b8], [0xbfe3f7, 0x8fc7ee, 0xe2f2e4],
    [0xffd2b8, 0xff9e57, 0xffc09a], [0xcdf0c0, 0x93d98a, 0xffe3b3],
    [0xffe3b3, 0xff9e57, 0xfff0b8], [0xe6d2f7, 0xbb93e6, 0xffd2b8],
    [0xb8ecec, 0x7fd8d8, 0xbfe3f7], [0xffc46b, 0xffe3b3, 0xffd98a],
    [0xffd2b8, 0xf2a0b5, 0xffe3b3], [0xe2f2e4, 0xa8d8b8, 0xbfe3f7],
    [0xfff0b8, 0xffc46b, 0xff9e57], [0xbfe3f7, 0xcdf0c0, 0xe2f2e4],
  ];
  const roofPalettes = neon ? [
    [0x2c2c50, 0x383860], [0x483070, 0x384a74], [0x264a68, 0x403060], [0x583a6e, 0x2c406e],
  ] : desert ? [ // 5.9 telha de barro / teto plano ocre
    [0xb85c33, 0xa84e2c], [0xc46a3a, 0xb85c33], [0x9a5a30, 0xb85c33], [0xd07a44, 0xc46a3a],
  ] : [ // 4.0: telhado colorido de verdade
    [0xe0522e, 0xc23b22], [0x1f6f8b, 0x2e9e5b], [0xc23b22, 0x9a5a30],
    [0x2e9e5b, 0x1f7a46], [0xe0522e, 0xff7b1c], [0x7b3fa0, 0x552a75],
    [0x0e9bb5, 0x1f6f8b], [0xe0522e, 0xc23b22], [0xc23b6b, 0xc23b22],
    [0x3f6d8e, 0x1f6f8b], [0xc23b22, 0xe0522e], [0x2e9e5b, 0x1f6f8b],
  ];
  const placed = [];
  const tooClose = (x, z, d) => placed.some((p) => Math.hypot(p.x - x, p.z - z) < d);
  // 2.5: retângulos das casas/prédios + corredor da porta. Árvores, caixas,
  // barris, pedras e cercas não nascem dentro da casa nem tampando a porta
  // (a validação achou caixas/cerca bloqueando 11 portas).
  const houseRects = [];
  const blocksHouseOrDoor = (x, z, pad = 0) => houseRects.some((r) =>
    (x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad) ||
    (x > r.cx && x < r.doorX + 2.6 && Math.abs(z - r.cz) < 1.75 + pad));
  const WT = 0.38; // espessura da parede
  const wall = (x, y, z, sx, sy, sz, color, bottom = 0) => {
    houseWalls.push({ x, y, z, sx, sy, sz });
    wallColors.push(color);
    colliders.push({
      minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2,
      top: y + sy / 2, bottom,
    });
  };

  villages.forEach((v, villageIdx) => {
    for (let i = 0; i < v.n; i++) {
      let x = 0, z = 0, ok = false;
      for (let tries = 0; tries < 30 && !ok; tries++) {
        x = v.x + (rng() - 0.5) * 134;
        z = v.z + (rng() - 0.5) * 134;
        ok = Math.hypot(x, z) < 748 && !tooClose(x, z, 23) && Math.abs(x) > 14 && Math.abs(z) > 14
          && Math.hypot(x - 36, z - 36) > 30 && Math.hypot(x + 42, z - 58) > 30;
      }
      if (!ok) continue;
      placed.push({ x, z });
      const w = 10.5 + rng() * 5.5, d = 10.5 + rng() * 5.5, h = 3.1 + rng() * 0.6; // 5.8: parede 3,1–3,7 m p/ personagem de 1,80 m
      houseRects.push({ cx: x, cz: z, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, doorX: x + w / 2 + 1.6 });
      const palette = palettes[villageIdx % palettes.length];
      const color = palette[Math.floor(rng() * palette.length)];
      const roofsOfVillage = roofPalettes[villageIdx % roofPalettes.length];
      roofColors.push(roofsOfVillage[Math.floor(rng() * roofsOfVillage.length)]);
      houseRoofs.push({ x, y: h + 1.1, z, ry: Math.PI / 4, sx: w * 0.82, sy: 2.2, sz: d * 0.82 }); // 5.8: telhado +2,2 m
      houseFoundations.push({ x, y: 0.16, z, sx: w + 0.7, sy: 0.32, sz: d + 0.7 });
      houseFloors.push({ x, y: 0.34, z, sx: w - 0.4, sy: 0.1, sz: d - 0.4 });
      // Beiral/fascia sob o telhado + cantoneiras claras da fachada
      houseEaves.push({ x, y: h + 0.08, z, sx: w + 1.35, sy: 0.28, sz: d + 1.35 });
      for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
        houseTrim.push({ x: x + cx * (w / 2 - 0.05), y: h / 2, z: z + cz * (d / 2 - 0.05), sx: 0.34, sy: h, sz: 0.34 });
      }
      // Moldura da porta, varanda com cobertura/postes fora do vão e degrau
      houseTrim.push({ x: x + w / 2 + 0.08, y: 1.06, z: z - 0.76, sx: 0.22, sy: 2.12, sz: 0.28 });
      houseTrim.push({ x: x + w / 2 + 0.08, y: 1.06, z: z + 0.76, sx: 0.22, sy: 2.12, sz: 0.28 });
      houseTrim.push({ x: x + w / 2 + 0.08, y: 2.2, z, sx: 0.22, sy: 0.3, sz: 1.8 });
      housePorches.push({ x: x + w / 2 + 1.05, y: 0.18, z, sx: 2.1, sy: 0.36, sz: 3.0 });
      housePorches.push({ x: x + w / 2 + 1.0, y: 2.48, z, sx: 2.25, sy: 0.2, sz: 3.2 });
      for (const pz of [-1.42, 1.42]) {
        housePorches.push({ x: x + w / 2 + 1.92, y: 1.24, z: z + pz, sx: 0.24, sy: 2.48, sz: 0.24 });
        colliders.push({ minX: x + w / 2 + 1.8, maxX: x + w / 2 + 2.04, minZ: z + pz - 0.12, maxZ: z + pz + 0.12, top: 2.48 });
      }
      colliders.push({ minX: x + w / 2, maxX: x + w / 2 + 2.1, minZ: z - 1.5, maxZ: z + 1.5, top: 0.36, floor: true });
      if (rng() < 0.62) houseChimneys.push({ x: x - w / 4, y: h + 1.55, z: z - d / 5, sx: 0.7, sy: 1.8, sz: 0.7 });
      // Guirlanda natalina sobre a porta (torus + frutinhas instanciadas)
      wreaths.push({ x: x + w / 2 + 0.28, y: 2.62, z, ry: Math.PI / 2, s: 0.45 });
      for (let bi = 0; bi < 6; bi++) {
        const ba = (bi / 6) * Math.PI * 2;
        wreathBerries.push({ x: x + w / 2 + 0.36, y: 2.62 + Math.sin(ba) * 0.45, z: z + Math.cos(ba) * 0.45, s: 0.09 });
      }
      // Parede dos fundos (-X) inteira
      wall(x - w / 2 + WT / 2, h / 2, z, WT, h, d, color);
      // Parede da frente (+X) com vão de porta 1,25 x 2,05 m + lintel (5.8)
      const segLen = (d - 1.25) / 2;
      wall(x + w / 2 - WT / 2, h / 2, z - 0.625 - segLen / 2, WT, h, segLen, color);
      wall(x + w / 2 - WT / 2, h / 2, z + 0.625 + segLen / 2, WT, h, segLen, color);
      wall(x + w / 2 - WT / 2, (2.05 + h) / 2, z, WT, h - 2.05, 1.25, color, 2.05);
      // Porta aberta encostada na parede (visual)
      openDoors.push({ x: x + w / 2 + 0.45, y: 1.02, z: z - 1.05, ry: 0.5, sx: 0.09, sy: 2.0, sz: 1.2 });
      doorColors.push([0xff7b1c, 0x0e9bb5, 0xe53935, 0x2e9e5b, 0x7b3fa0, 0xffd23f][Math.floor(rng() * 6)]);
      houseLamps.push({ x, y: h - 0.55, z, s: 0.42 }); // 4.0 luz quente interior
      houseDoors.push({ x: x + w / 2 + 1.6, z, ix: x, iz: z });
      // Laterais (±Z) com duas janelas: faixa baixa, faixa alta e pilares
      for (const side of [-1, 1]) {
        const wz = z + side * (d / 2 - WT / 2);
        wall(x, 0.475, wz, w, 0.95, WT, color);                       // embaixo da janela (peitoril 0,95)
        wall(x, (2.15 + h) / 2, wz, w, h - 2.15, WT, color, 2.15);      // acima da janela (topo 2,15)
        // Pilares entre janelas de 1,9 m centradas em ±w/4
        const winW = 1.9;
        const pillar = (px, pw) => wall(px, (0.95 + 2.15) / 2, wz, pw, 1.2, WT, color, 0.95);
        pillar(x - w / 2 + (w / 4 - winW / 2) / 2, w / 4 - winW / 2);
        pillar(x, w / 2 - winW);
        pillar(x + w / 2 - (w / 4 - winW / 2) / 2, w / 4 - winW / 2);
        for (const off of [-0.25, 0.25]) {
          const wx = x + off * w;
          houseGlass.push({ x: wx, y: 1.55, z: wz, sx: winW, sy: 1.15, sz: 0.06 });
          houseAwnings.push({ x: wx, y: 2.32, z: wz + side * 0.42, rx: side * 0.42, sx: winW + 0.5, sy: 0.12, sz: 0.8 });
          houseAwningColors.push([0xff7b1c, 0x0e9bb5, 0xe53935, 0xffd23f][Math.floor(rng() * 4)]);
          const fz = wz + side * 0.24;
          houseTrim.push({ x: wx, y: 2.18, z: fz, sx: winW + 0.25, sy: 0.18, sz: 0.18 });
          houseTrim.push({ x: wx, y: 0.9, z: fz, sx: winW + 0.35, sy: 0.16, sz: 0.3 }); // peitoril
          houseTrim.push({ x: wx - winW / 2, y: 1.55, z: fz, sx: 0.18, sy: 1.3, sz: 0.18 });
          houseTrim.push({ x: wx + winW / 2, y: 1.55, z: fz, sx: 0.18, sy: 1.3, sz: 0.18 });
          houseTrim.push({ x: wx, y: 1.55, z: fz, sx: 0.12, sy: 1.15, sz: 0.14 }); // cruzeta
        }
      }
      // Móveis simples dentro: mesa, caixas e cama (com colisor baixo)
      const furn = (fx, fz, sx, sy, sz, c) => {
        furniture.push({ x: fx, y: 0.39 + sy / 2, z: fz, sx, sy, sz });
        furnitureColors.push(c);
        colliders.push({ minX: fx - sx / 2, maxX: fx + sx / 2, minZ: fz - sz / 2, maxZ: fz + sz / 2, top: 0.39 + sy });
      };
      furn(x - w / 4, z - d / 4, 2.4, 0.85, 1.4, 0x8a6a42);           // mesa
      furn(x - w / 2 + 1.5, z + d / 2 - 1.6, 1.3, 1.3, 1.3, 0xb07a45); // caixa
      if (rng() < 0.7) furn(x + w / 4, z + d / 2 - 1.4, 2.6, 0.65, 1.5, 0x5d7fa8); // cama
      if (rng() < 0.5) furn(x - w / 2 + 1.4, z - d / 2 + 1.4, 1.1, 2.0, 1.1, 0x6b4a2b); // armário
      // 2.5: interior mais completo (sofá, bancada, estante e tapete),
      // sempre longe do vão da porta (+X, centro) para não travar entrada.
      furn(x - w / 4, z + d / 4, 3.0, 0.85, 1.25, [0x7a4a6b, 0x3f6d8e, 0x8a5a3b][Math.floor(rng() * 3)]); // sofá
      furn(x - w / 2 + 1.15, z, 1.15, 1.05, 3.2, 0xd8cfc0); // bancada/cozinha
      if (rng() < 0.75) furn(x + w / 4, z - d / 2 + 1.0, 2.6, 1.8, 0.65, 0x6b4a2b); // estante
      houseRugs.push({ x, y: 0.42, z, sx: w * 0.46, sy: 0.045, sz: d * 0.42 });
      rugColors.push([0xb84a39, 0x3f6d8e, 0x7a4a6b, 0x2e7d6b][Math.floor(rng() * 4)]);
      // Loot: dois dentro da casa, um na porta
      lootPoints.push({ x: x + (rng() - 0.5) * (w - 4), z: z + (rng() - 0.5) * (d - 4), inside: true });
      lootPoints.push({ x: x - w / 4 + 1.8, z: z - d / 4, inside: true });
      lootPoints.push({ x: x + w / 2 + 2.4, z });
    }
  });
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wall }), houseWalls, wallColors));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 4), mat(0xffffff, { map: TEX.roof }), houseRoofs, roofColors));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.concrete }), houseFoundations));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), houseFloors));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), openDoors, doorColors));
  const houseAwningMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.stripes }), houseAwnings, houseAwningColors);
  houseAwningMesh.castShadow = false;
  scene.add(houseAwningMesh);
  const houseLampMesh = instanced(new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd98a }), houseLamps);
  houseLampMesh.castShadow = false; houseLampMesh.receiveShadow = false;
  scene.add(houseLampMesh);
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), furniture, furnitureColors));
  const glassMesh = instanced(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x8fd8f7, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.78, emissive: 0x1d5a78, emissiveIntensity: 0.65 }), houseGlass);
  glassMesh.castShadow = false;
  scene.add(glassMesh);
  for (const [geoMat, arr] of [
    [mat(0xf7f1e3), houseTrim],
    [mat(0xffffff, { map: TEX.wood }), houseEaves],
    [mat(0xffffff, { map: TEX.concrete }), housePorches],
  ]) {
    const m = instanced(new THREE.BoxGeometry(1, 1, 1), geoMat, arr);
    m.castShadow = false; // acabamento não precisa projetar sombra (FPS)
    scene.add(m);
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wall }), houseChimneys));
  const rugMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), houseRugs, rugColors);
  rugMesh.castShadow = false;
  scene.add(rugMesh);
  const wreathMesh = instanced(new THREE.TorusGeometry(1, 0.22, 5, 10), mat(0x1e6b34, { map: TEX.leaf }), wreaths);
  wreathMesh.castShadow = false;
  scene.add(wreathMesh);
  const berryMesh = instanced(new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xe53935 }), wreathBerries);
  berryMesh.castShadow = false;
  scene.add(berryMesh);

  // ---- 2.1: PRÉDIOS de 2 andares enteráveis (escada interna) ----
  const buildingSpots = [
    [-142, -178], [455, -180], // 3.4: saiu de dentro de Nova Laranja [-249, 107], [284, 142], [-71, 355], [107, -391],
    [-450, -308], [474, -355], [-497, 355], [509, 391], [0, 556], [-355, -556],
    [391, 556], [616, 71], [-639, -95], [71, -616],
    // 2.5: prédios extras nos bairros novos/bordas do mapa maior
    [-620, 430], [640, -430], [-180, -650], [430, 620], [650, 250], [-650, -250],
  ];
  const bWalls = [], bColors = [], bSlabs = [], bGlass = [], bStairs = [];
  const bTrim = [], bFurniture = [], bFurnitureColors = []; // 2.5 acabamento/interior
  let buildingCount = 0;
  const buildingPalette = neon ? [0x4a4f78, 0x40466e, 0x5a4482, 0x344a6e, 0x514070, 0x3e527e] : desert ? [0xf2ddba, 0xe8c491, 0xdfa06e, 0xf7e3bc, 0xe8b07d, 0xd99e58] : [0xe8eef4, 0xbcd9ee, 0xf2ddba, 0xc2e6c8, 0xf7cdb8, 0xbfe0e2];
  for (const [bx, bz] of buildingSpots) {
    if (tooClose(bx, bz, 28) || Math.hypot(bx, bz) > 752) continue;
    placed.push({ x: bx, z: bz });
    buildingCount++;
    const w = 16.5 + rng() * 4.5, d = 15.5 + rng() * 4.5, fh = 3.0; // 5.8: pé-direito 3,0 m
    houseRects.push({ cx: bx, cz: bz, minX: bx - w / 2, maxX: bx + w / 2, minZ: bz - d / 2, maxZ: bz + d / 2, doorX: bx + w / 2 + 1.8 });
    const color = buildingPalette[Math.floor(rng() * buildingPalette.length)];
    const bwall = (x, y, z, sx, sy, sz, bottom = 0) => {
      bWalls.push({ x, y, z, sx, sy, sz }); bColors.push(color);
      colliders.push({ minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2, top: y + sy / 2, bottom });
    };
    // 2.5: faixa entre andares, platibanda, marquise/degrau da entrada e
    // caixas de ar-condicionado no telhado (tudo instanciado).
    for (const side of [-1, 1]) {
      bTrim.push({ x: bx, y: fh, z: bz + side * (d / 2 + 0.12), sx: w + 0.55, sy: 0.34, sz: 0.3 });
      bTrim.push({ x: bx + side * (w / 2 + 0.12), y: fh, z: bz, sx: 0.3, sy: 0.34, sz: d + 0.55 });
    }
    bTrim.push({ x: bx, y: fh * 2 + 0.48, z: bz, sx: w + 1.0, sy: 0.42, sz: d + 1.0 });
    bTrim.push({ x: bx + w / 2 + 1.15, y: 2.52, z: bz, sx: 2.5, sy: 0.22, sz: 3.4 });
    bTrim.push({ x: bx + w / 2 + 1.1, y: 0.18, z: bz, sx: 2.3, sy: 0.36, sz: 3.2 });
    for (const pz of [-1.5, 1.5]) {
      bTrim.push({ x: bx + w / 2 + 2.15, y: 1.26, z: bz + pz, sx: 0.26, sy: 2.52, sz: 0.26 });
      colliders.push({ minX: bx + w / 2 + 2.02, maxX: bx + w / 2 + 2.28, minZ: bz + pz - 0.13, maxZ: bz + pz + 0.13, top: 2.52 });
    }
    colliders.push({ minX: bx + w / 2, maxX: bx + w / 2 + 2.25, minZ: bz - 1.6, maxZ: bz + 1.6, top: 0.36, floor: true });
    bTrim.push({ x: bx - w / 4, y: fh * 2 + 0.85, z: bz + d / 5, sx: 1.8, sy: 1.05, sz: 1.3 });
    bTrim.push({ x: bx + w / 5, y: fh * 2 + 0.72, z: bz - d / 5, sx: 1.35, sy: 0.8, sz: 1.1 });
    for (let floor = 0; floor < 2; floor++) {
      const y0 = floor * fh;
      bwall(bx - w / 2 + WT / 2, y0 + fh / 2, bz, WT, fh, d, y0);
      if (floor === 0) {
        const seg = (d - 1.4) / 2; // 5.8: porta do prédio 1,4 x 2,15 m
        bwall(bx + w / 2 - WT / 2, fh / 2, bz - 0.7 - seg / 2, WT, fh, seg);
        bwall(bx + w / 2 - WT / 2, fh / 2, bz + 0.7 + seg / 2, WT, fh, seg);
        bwall(bx + w / 2 - WT / 2, (2.15 + fh) / 2, bz, WT, fh - 2.15, 1.4, 2.15);
        houseDoors.push({ x: bx + w / 2 + 1.8, z: bz, ix: bx, iz: bz });
      } else {
        bwall(bx + w / 2 - WT / 2, y0 + 0.475, bz, WT, 0.95, d, y0);
        bwall(bx + w / 2 - WT / 2, y0 + (2.15 + fh) / 2, bz, WT, fh - 2.15, d, y0 + 2.15);
        bwall(bx + w / 2 - WT / 2, y0 + 1.55, bz, WT, 1.2, d / 2 - 2.0, y0 + 0.95);
        bwall(bx + w / 2 - WT / 2, y0 + 1.55, bz - (3 * d / 8 + 0.5), WT, 1.2, d / 4 - 1.0, y0 + 0.95);
        bwall(bx + w / 2 - WT / 2, y0 + 1.55, bz + (3 * d / 8 + 0.5), WT, 1.2, d / 4 - 1.0, y0 + 0.95);
        bGlass.push({ x: bx + w / 2 - WT / 2, y: y0 + 1.55, z: bz - d / 4, sx: 0.06, sy: 1.15, sz: 2.0 });
        bGlass.push({ x: bx + w / 2 - WT / 2, y: y0 + 1.55, z: bz + d / 4, sx: 0.06, sy: 1.15, sz: 2.0 });
      }
      for (const side of [-1, 1]) {
        const wz = bz + side * (d / 2 - WT / 2);
        bwall(bx, y0 + 0.475, wz, w, 0.95, WT, y0);
        bwall(bx, y0 + (2.15 + fh) / 2, wz, w, fh - 2.15, WT, y0 + 2.15);
        bwall(bx - w / 2 + (w / 4 - 1.0) / 2, y0 + 1.55, wz, w / 4 - 1.0, 1.2, WT, y0 + 0.95);
        bwall(bx, y0 + 1.55, wz, w / 2 - 2.0, 1.2, WT, y0 + 0.95);
        bwall(bx + w / 2 - (w / 4 - 1.0) / 2, y0 + 1.55, wz, w / 4 - 1.0, 1.2, WT, y0 + 0.95);
        bGlass.push({ x: bx - w / 4, y: y0 + 1.55, z: wz, sx: 2.0, sy: 1.15, sz: 0.06 });
        bGlass.push({ x: bx + w / 4, y: y0 + 1.55, z: wz, sx: 2.0, sy: 1.15, sz: 0.06 });
        for (const wx of [bx - w / 4, bx + w / 4]) {
          const fz = wz + side * 0.24;
          bTrim.push({ x: wx, y: y0 + 2.18, z: fz, sx: 2.25, sy: 0.18, sz: 0.18 });
          bTrim.push({ x: wx, y: y0 + 0.9, z: fz, sx: 2.35, sy: 0.16, sz: 0.3 });
          bTrim.push({ x: wx, y: y0 + 1.55, z: fz, sx: 0.13, sy: 1.15, sz: 0.14 });
        }
      }
    }
    const slabZ = bz + 1.6, slabD = d - 3.2;
    bSlabs.push({ x: bx, y: fh - 0.14, z: slabZ, sx: w, sy: 0.28, sz: slabD });
    colliders.push({ minX: bx - w / 2, maxX: bx + w / 2, minZ: slabZ - slabD / 2, maxZ: slabZ + slabD / 2, top: fh, bottom: fh - 0.28, floor: true });
    bSlabs.push({ x: bx, y: fh * 2 + 0.14, z: bz, sx: w + 0.8, sy: 0.28, sz: d + 0.8 });
    colliders.push({ minX: bx - w / 2 - 0.4, maxX: bx + w / 2 + 0.4, minZ: bz - d / 2 - 0.4, maxZ: bz + d / 2 + 0.4, top: fh * 2 + 0.28, bottom: fh * 2, floor: true });
    const steps = 10, stairZ = bz - d / 2 + 1.7;
    for (let i = 0; i < steps; i++) {
      const top = (i + 1) * (fh / steps);
      const sx = bx + w / 2 - 2.2 - i * ((w - 4.4) / steps);
      bStairs.push({ x: sx, y: top / 2, z: stairZ, sx: (w - 4.4) / steps + 0.15, sy: top, sz: 2.6 });
      colliders.push({ minX: sx - 0.75, maxX: sx + 0.75, minZ: stairZ - 1.3, maxZ: stairZ + 1.3, top, floor: true });
    }
    bSlabs.push({ x: bx, y: 0.1, z: bz, sx: w, sy: 0.2, sz: d });
    // 2.5: móveis nos dois andares, longe da escada (z negativo) e da porta.
    const bfurn = (fx, fy, fz, sx, sy, sz, c) => {
      bFurniture.push({ x: fx, y: fy + sy / 2, z: fz, sx, sy, sz });
      bFurnitureColors.push(c);
      colliders.push({ minX: fx - sx / 2, maxX: fx + sx / 2, minZ: fz - sz / 2, maxZ: fz + sz / 2, top: fy + sy, bottom: fy });
    };
    bfurn(bx - w / 4, 0.2, bz + d / 4, 3.4, 0.9, 1.4, 0x3f6d8e);       // sofá térreo
    bfurn(bx - w / 2 + 1.2, 0.2, bz + d / 5, 1.2, 1.05, 3.6, 0xd8cfc0); // bancada
    bfurn(bx + w / 5, 0.2, bz + d / 2 - 1.1, 3.0, 1.9, 0.7, 0x6b4a2b);  // estante
    bfurn(bx - w / 4, fh, bz + d / 4, 3.2, 0.75, 1.8, 0x7a4a6b);        // cama 2º andar
    bfurn(bx + w / 5, fh, bz + d / 2 - 1.1, 2.8, 1.0, 0.9, 0x8a6a42);   // mesa 2º andar
    lootPoints.push({ x: bx - w / 4, z: bz + d / 4, inside: true });
    lootPoints.push({ x: bx + w / 4, z: bz - d / 5, inside: true });
    lootPoints.push({ x: bx - w / 4, z: bz + d / 4, y: fh, inside: true });
    lootPoints.push({ x: bx + w / 5, z: bz + d / 5, y: fh, inside: true });
    lootPoints.push({ x: bx + w / 2 + 2.6, z: bz });
  }


  // ---- 3.4: NOVA LARANJA, a CIDADE GIGANTESCA (hot drop) ----
  // Bairro-cidade denso no quadrante nordeste, costurado nas avenidas
  // centrais: 3 avenidas verticais x 3 horizontais, quarteirões com
  // torres altas de fachada com janelas, 6 prédios enteráveis (térreo +
  // mezanino com escada), praça central com laranja gigante, estaciona-
  // mento com os carros novos, letreiros e loot melhor (raridade
  // 'cidade'). Performance: TUDO instanciado (torres em 3 meshes por
  // altura de fachada), sem mesh por prédio.
  const facadeTexture = (rows) => {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const c = cv.getContext('2d');
    const bgG = c.createLinearGradient(0, 0, 0, 256);
    bgG.addColorStop(0, '#eef3f7'); bgG.addColorStop(1, '#c3cfd9');
    c.fillStyle = bgG; c.fillRect(0, 0, 256, 256);
    speckle(c, 256, ['rgba(90,100,110,.16)', 'rgba(255,255,255,.14)'], 260, 1, 3);
    const cols = 8, cw = 256 / cols, ch = 256 / rows;
    let sd = rows * 7919 + 13;
    const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const lit = rnd();
        c.fillStyle = lit < 0.18 ? '#ffd98a' : lit < 0.6 ? '#4fb8dd' : '#1f5a78';
        c.fillRect(col * cw + 5, r * ch + 5, cw - 10, ch - 10);
        c.fillStyle = 'rgba(255,255,255,.55)';
        c.fillRect(col * cw + 5, r * ch + 5, cw - 10, Math.max(3, ch * 0.22)); // reflexo do céu
        c.fillStyle = 'rgba(255,255,255,.85)';
        c.fillRect(col * cw + 3, r * ch + 3, cw - 6, 2);
      }
      c.fillStyle = 'rgba(70,84,96,.5)';
      c.fillRect(0, r * ch, 256, 2); // laje entre andares
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };
  const citySignTexture = (text, bg, fg = '#ffffff') => {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128;
    const c = cv.getContext('2d');
    c.fillStyle = bg; c.fillRect(0, 0, 512, 128);
    c.shadowColor = fg; c.shadowBlur = 18; c.strokeStyle = fg; c.lineWidth = 7; c.strokeRect(8, 8, 496, 112);
    c.fillStyle = fg;
    c.font = '900 58px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, 256, 68);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const cityDetail = [];
  const towerT = { baixa: [], media: [], alta: [] };
  const towerC = { baixa: [], media: [], alta: [] };
  const cityTrim = [], cityGlass = [], cityAwnings = [], cityAwningColors = [];
  const cityRoof = [], cityTanks = [];
  const towerPalette = neon ? [0x464c74, 0x364a70, 0x584480, 0x2e5870, 0x4a3674, 0x3e527e, 0x604482, 0x32466a] : desert ? [0xe8dcc4, 0xd8c8a8, 0xcbb894, 0xe8c491, 0xb8a888, 0xf2ddba, 0xc8b898, 0xdfa06e] : [0xfff0d8, 0xd6ecfa, 0xffd9b8, 0xcdf0c8, 0xeccdf7, 0xffe9a8, 0xbfe6f2, 0xffc9ae];
  const cityAwningPalette = neon ? [0xff2bd6, 0x21e6ff, 0xff7b1c, 0x37ff9a, 0x8a2bff, 0xffd23f] : [0xff7b1c, 0x00838f, 0xc62828, 0x2e7d32, 0x6a1b9a, 0x1565c0];
  const addTower = (cx, cz, w, d, h, baseY = 0) => {
    const cls = h < 24 ? 'baixa' : h < 40 ? 'media' : 'alta';
    towerT[cls].push({ x: cx, y: baseY + h / 2, z: cz, sx: w, sy: h, sz: d });
    towerC[cls].push(towerPalette[Math.floor(rng() * towerPalette.length)]);
    colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, top: baseY + h, bottom: baseY });
    cityTrim.push({ x: cx, y: baseY + h + 0.35, z: cz, sx: w + 0.9, sy: 0.7, sz: d + 0.9 }); // platibanda
    if (rng() < 0.8) cityRoof.push({ x: cx + (rng() - 0.5) * w * 0.5, y: baseY + h + 1.1, z: cz + (rng() - 0.5) * d * 0.5, sx: 2.6, sy: 1.6, sz: 2.2 });
    if (rng() < 0.35) cityTanks.push({ x: cx - w * 0.28, y: baseY + h + 2.0, z: cz - d * 0.28, sx: 1, sy: 1, sz: 1 });
    if (baseY === 0) { // térreo comercial: vitrine escura + toldo colorido
      cityGlass.push({ x: cx, y: 1.9, z: cz, sx: w + 0.24, sy: 3.8, sz: d + 0.24 });
      cityAwnings.push({ x: cx, y: 4.05, z: cz, sx: w + 1.1, sy: 0.32, sz: d + 1.1 });
      cityAwningColors.push(cityAwningPalette[Math.floor(rng() * cityAwningPalette.length)]);
    }
  };
  // Ruas da cidade (asfalto + calçada + faixa central + faixas de pedestre)
  const cityAsphalt = [], citySidewalk = [], cityDashes = [], cityCross = [];
  const streetsV = [130, 215, 300], streetsH = [-100, -165, -230];
  for (const sx of streetsV) {
    cityAsphalt.push({ x: sx, y: 0.07, z: CITY.z, sx: 16, sy: 0.1, sz: 238 });
    for (const side of [-1, 1]) citySidewalk.push({ x: sx + side * 9.3, y: 0.09, z: CITY.z, sx: 2.6, sy: 0.12, sz: 238 });
    for (let z = CITY.minZ + 6; z < CITY.maxZ - 4; z += 9) {
      if (streetsH.some((hz) => Math.abs(z - hz) < 11)) continue;
      cityDashes.push({ x: sx, y: 0.13, z, sx: 0.55, sy: 0.04, sz: 3.6 });
    }
  }
  for (const sz of streetsH) {
    cityAsphalt.push({ x: CITY.x, y: 0.075, z: sz, sx: 278, sy: 0.1, sz: 16 });
    for (const side of [-1, 1]) citySidewalk.push({ x: CITY.x, y: 0.095, z: sz + side * 9.3, sx: 278, sy: 0.12, sz: 2.6 });
    for (let x = CITY.minX + 6; x < CITY.maxX - 4; x += 9) {
      if (streetsV.some((vx) => Math.abs(x - vx) < 11)) continue;
      cityDashes.push({ x, y: 0.135, z: sz, sx: 3.6, sy: 0.04, sz: 0.55 });
    }
  }
  for (const sx of streetsV) for (const sz of streetsH) {
    for (let i = -4; i <= 4; i++) {
      cityCross.push({ x: sx + i * 1.7, y: 0.14, z: sz - 10.5, sx: 0.95, sy: 0.04, sz: 3.4 });
      cityCross.push({ x: sx - 10.5, y: 0.14, z: sz + i * 1.7, sx: 3.4, sy: 0.04, sz: 0.95 });
    }
  }
  // Praça central (cruzamento principal) + estacionamento (quadra SE)
  const cityPlaza = new THREE.Mesh(new THREE.CylinderGeometry(25, 25, 0.22, 28), mat(0xe8dcc4, { map: TEX.concrete }));
  cityPlaza.position.set(CITY.x, 0.11, CITY.z);
  cityPlaza.receiveShadow = true;
  scene.add(cityPlaza);
  cityAsphalt.push({ x: 329, y: 0.08, z: -71, sx: 44, sy: 0.1, sz: 44 }); // estacionamento
  for (let i = 0; i < 6; i++) {
    cityDashes.push({ x: 312 + i * 6.8, y: 0.14, z: -71, sx: 0.4, sy: 0.04, sz: 34 });
  }
  // Laranja gigante da praça (símbolo da cidade) + fonte
  const statueBase = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.4, 2.2, 14), mat(0xcfc4ae, { map: TEX.concrete }));
  statueBase.position.set(CITY.x, 1.1, CITY.z);
  statueBase.castShadow = true;
  scene.add(statueBase);
  const bigOrange = new THREE.Mesh(new THREE.SphereGeometry(3.6, 20, 15),
    mat(0xff7b1c, { emissive: 0xa84800, emissiveIntensity: 0.45, roughness: 0.45 }));
  bigOrange.position.set(CITY.x, 5.6, CITY.z);
  bigOrange.castShadow = true;
  scene.add(bigOrange);
  const leafTop = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.1, 8), mat(0x2e7d32, { map: TEX.leaf }));
  leafTop.position.set(CITY.x, 9.4, CITY.z);
  leafTop.rotation.z = 0.5;
  scene.add(leafTop);
  colliders.push({ minX: CITY.x - 4.8, maxX: CITY.x + 4.8, minZ: CITY.z - 4.8, maxZ: CITY.z + 4.8, top: 2.2 });
  // Quarteirões: torres + prédios enteráveis
  const blockCols = [[80, 122], [138, 207], [223, 292], [308, 350]];
  const blockRows = [[-280, -238], [-222, -173], [-157, -108], [-92, -50]];
  const enterableBlocks = new Set(['1,0', '2,1', '0,2', '2,2', '1,3', '3,1']);
  const citySignSpots = [];
  let cityBuildings = 0, cityLoot = 0;
  const cityLootPoint = (x, z, extra = {}) => { lootPoints.push({ x, z, cidade: true, ...extra }); cityLoot++; };
  blockCols.forEach(([x0, x1], ci) => {
    blockRows.forEach(([z0, z1], ri) => {
      const key = `${ci},${ri}`;
      const bcx = (x0 + x1) / 2, bcz = (z0 + z1) / 2;
      if (ci === 3 && ri === 3) { // estacionamento: só loot e cobertura
        for (let i = 0; i < 6; i++) cityLootPoint(312 + rng() * 34, -88 + rng() * 34);
        return;
      }
      if (enterableBlocks.has(key)) {
        // Prédio enterável: térreo aberto (porta +X p/ rua), mezanino com
        // escada e torre de fachada por cima. Bots entram pela porta.
        const w = Math.min(30, x1 - x0 - 12), d = Math.min(28, z1 - z0 - 12);
        const fh = 3.2; // 5.8: pé-direito da cidade 3,2 m
        const hTower = 20 + rng() * 22;
        const color = towerPalette[Math.floor(rng() * towerPalette.length)];
        houseRects.push({ cx: bcx, cz: bcz, minX: bcx - w / 2, maxX: bcx + w / 2, minZ: bcz - d / 2, maxZ: bcz + d / 2, doorX: bcx + w / 2 + 1.8 });
        const cwall = (x, y, z, sx, sy, sz, bottom = 0) => {
          bWalls.push({ x, y, z, sx, sy, sz }); bColors.push(color);
          colliders.push({ minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2, top: y + sy / 2, bottom });
        };
        for (let floor = 0; floor < 2; floor++) {
          const y0 = floor * fh;
          cwall(bcx - w / 2 + WT / 2, y0 + fh / 2, bcz, WT, fh, d, y0);
          for (const side of [-1, 1]) {
            cwall(bcx, y0 + fh / 2, bcz + side * (d / 2 - WT / 2), w, fh, WT, y0);
            bGlass.push({ x: bcx - w / 4, y: y0 + 1.75, z: bcz + side * (d / 2 - WT / 2), sx: 2.2, sy: 1.6, sz: 0.08 });
            bGlass.push({ x: bcx + w / 4, y: y0 + 1.75, z: bcz + side * (d / 2 - WT / 2), sx: 2.2, sy: 1.6, sz: 0.08 });
          }
          if (floor === 0) {
            const seg = (d - 1.8) / 2; // 5.8: porta da cidade 1,8 x 2,3 m
            cwall(bcx + w / 2 - WT / 2, fh / 2, bcz - 0.9 - seg / 2, WT, fh, seg);
            cwall(bcx + w / 2 - WT / 2, fh / 2, bcz + 0.9 + seg / 2, WT, fh, seg);
            cwall(bcx + w / 2 - WT / 2, (2.3 + fh) / 2, bcz, WT, fh - 2.3, 1.8, 2.3);
            houseDoors.push({ x: bcx + w / 2 + 1.8, z: bcz, ix: bcx, iz: bcz });
            cityAwnings.push({ x: bcx + w / 2 + 1.6, y: 2.62, z: bcz, sx: 3.4, sy: 0.28, sz: 4.6 });
            cityAwningColors.push(cityAwningPalette[Math.floor(rng() * cityAwningPalette.length)]);
          } else {
            cwall(bcx + w / 2 - WT / 2, y0 + fh / 2, bcz, WT, fh, d, y0);
            bGlass.push({ x: bcx + w / 2 - WT / 2, y: y0 + 1.75, z: bcz, sx: 0.08, sy: 1.6, sz: 2.2 });
          }
        }
        const slabZ = bcz + 2.2, slabD = d - 4.4;
        bSlabs.push({ x: bcx, y: fh - 0.14, z: slabZ, sx: w, sy: 0.28, sz: slabD });
        colliders.push({ minX: bcx - w / 2, maxX: bcx + w / 2, minZ: slabZ - slabD / 2, maxZ: slabZ + slabD / 2, top: fh, bottom: fh - 0.28, floor: true });
        bSlabs.push({ x: bcx, y: 0.1, z: bcz, sx: w, sy: 0.2, sz: d });
        const steps = 11, stairZ = bcz - d / 2 + 2.1;
        for (let i = 0; i < steps; i++) {
          const top = (i + 1) * (fh / steps);
          const sx = bcx + w / 2 - 2.6 - i * ((w - 5.2) / steps);
          bStairs.push({ x: sx, y: top / 2, z: stairZ, sx: (w - 5.2) / steps + 0.15, sy: top, sz: 3.0 });
          colliders.push({ minX: sx - 0.85, maxX: sx + 0.85, minZ: stairZ - 1.5, maxZ: stairZ + 1.5, top, floor: true });
        }
        const cfurn = (fx, fy, fz, sx, sy, sz, c) => {
          bFurniture.push({ x: fx, y: fy + sy / 2, z: fz, sx, sy, sz });
          bFurnitureColors.push(c);
          colliders.push({ minX: fx - sx / 2, maxX: fx + sx / 2, minZ: fz - sz / 2, maxZ: fz + sz / 2, top: fy + sy, bottom: fy });
        };
        cfurn(bcx - w / 4, 0.2, bcz + d / 4, 5.5, 1.05, 1.6, 0x00838f); // balcão da loja
        cfurn(bcx + w / 5, 0.2, bcz + d / 2 - 1.4, 4.5, 2.1, 0.8, 0x6b4a2b); // prateleira
        cfurn(bcx - w / 4, fh, bcz + d / 4, 4.2, 0.85, 2.0, 0x7a4a6b); // sofá mezanino
        addTower(bcx, bcz, w - 3, d - 3, hTower, fh * 2);
        citySignSpots.push({ x: bcx + w / 2 + 0.35, y: 5.2, z: bcz, ry: Math.PI / 2 });
        cityLootPoint(bcx - w / 4, bcz + d / 4, { inside: true });
        cityLootPoint(bcx + w / 4, bcz - d / 6, { inside: true });
        cityLootPoint(bcx, bcz + d / 5, { inside: true });
        cityLootPoint(bcx - w / 4, bcz + d / 4, { y: fh, inside: true });
        cityLootPoint(bcx + w / 5, bcz + d / 5, { y: fh, inside: true });
        cityLootPoint(bcx + w / 2 + 3.2, bcz + 3.4);
        cityBuildings++;
        return;
      }
      // Quarteirão comum: 1-2 torres (mais altas perto do centro)
      const bw = x1 - x0, bd = z1 - z0;
      const two = bw > 52 && rng() < 0.85;
      const spots = two
        ? [[x0 + bw * 0.27, bcz, bw * 0.4, bd - 13], [x0 + bw * 0.74, bcz, bw * 0.4, bd - 13]]
        : [[bcx, bcz, bw - 13, bd - 13]];
      for (const [tx, tz, tw, td] of spots) {
        const distC = Math.hypot(tx - CITY.x, tz - CITY.z);
        const h = Math.max(15, Math.min(62, 60 - distC * 0.24 + rng() * 15));
        addTower(tx, tz, tw, td, h);
        cityBuildings++;
        if (h > 34 && citySignSpots.length < 10) {
          citySignSpots.push({ x: tx + tw / 2 + 0.35, y: Math.min(h - 4, 17), z: tz, ry: Math.PI / 2 });
        }
        cityLootPoint(tx + tw / 2 + 3.4, tz + (rng() - 0.5) * td * 0.6);
        cityLootPoint(tx - tw / 2 - 3.4, tz + (rng() - 0.5) * td * 0.6);
      }
    });
  });
  // Loot nas calçadas/avenidas + anel da praça (hot drop de verdade)
  for (const sx of streetsV) for (let z = CITY.minZ + 14; z < CITY.maxZ - 8; z += 27) {
    cityLootPoint(sx + (rng() < 0.5 ? -10.6 : 10.6), z + (rng() - 0.5) * 7);
  }
  for (const sz of streetsH) for (let x = CITY.minX + 14; x < CITY.maxX - 8; x += 27) {
    if (streetsV.some((vx) => Math.abs(x - vx) < 13)) continue;
    cityLootPoint(x + (rng() - 0.5) * 7, sz + (rng() < 0.5 ? -10.6 : 10.6));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    cityLootPoint(CITY.x + Math.cos(a) * 19, CITY.z + Math.sin(a) * 19);
  }
  // Postes, bancos, floreiras e cobertura (caixas/barris) da cidade
  const cityPoles = [], cityLampHeads = [], cityBenches = [], cityPlanters = [];
  const cityCrates = [], cityBarrels = [];
  for (const sx of streetsV) for (let z = CITY.minZ + 12; z < CITY.maxZ - 6; z += 34) {
    if (streetsH.some((hz) => Math.abs(z - hz) < 12)) continue;
    cityPoles.push({ x: sx - 9.6, y: 3.4, z, sx: 0.32, sy: 6.8, sz: 0.32 });
    cityLampHeads.push({ x: sx - 8.6, y: 6.9, z, sx: 1.7, sy: 0.32, sz: 0.6 });
    cityPoles.push({ x: sx + 9.6, y: 3.4, z: z + 17, sx: 0.32, sy: 6.8, sz: 0.32 });
    cityLampHeads.push({ x: sx + 8.6, y: 6.9, z: z + 17, sx: 1.7, sy: 0.32, sz: 0.6 });
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const bx = CITY.x + Math.cos(a) * 15.5, bz = CITY.z + Math.sin(a) * 15.5;
    cityBenches.push({ x: bx, y: 0.55, z: bz, ry: -a, sx: 3.2, sy: 0.5, sz: 1.0 });
    cityPlanters.push({ x: CITY.x + Math.cos(a + 0.31) * 22, y: 0.7, z: CITY.z + Math.sin(a + 0.31) * 22, sx: 2.4, sy: 1.4, sz: 2.4 });
  }
  for (let i = 0; i < 46; i++) {
    const sx = streetsV[Math.floor(rng() * 3)], sz = streetsH[Math.floor(rng() * 3)];
    const x = sx + (rng() < 0.5 ? -12.5 : 12.5) + (rng() - 0.5) * 3;
    const z = sz + (rng() - 0.5) * 90;
    if (!inCity(x, z) || blocksHouseOrDoor(x, z, 1.6)) continue;
    if (rng() < 0.6) {
      const s = 1.1 + rng() * 0.6; // 5.8: caixas 1,1–1,7 m
      cityCrates.push({ x, y: s / 2, z, ry: rng() * 0.6, s });
      colliders.push({ minX: x - s / 2, maxX: x + s / 2, minZ: z - s / 2, maxZ: z + s / 2, top: s });
    } else {
      cityBarrels.push({ x, y: 0.575, z, sx: 0.56, sy: 1.15, sz: 0.56 }); // 5.8: barril 1,15 x Ø0,8
      colliders.push({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4, top: 1.15 });
    }
  }
  // Letreiros neon nas fachadas (canvas, sem asset externo)
  const citySignDefs = neon ? [
    ['LABORATÓRIO', '#12082e'], ['CIDADE NEON', '#2e0650'], ['HOTEL NEON', '#062a3a'],
    ['ARCADE', '#3a0650'], ['BANCO NEON', '#0a1e3a'], ['LOJA CYBER', '#50063a'],
    ['RAMEN 24H', '#3a0a06'], ['ACADEMIA X', '#063a3a'], ['FARMÁCIA+', '#063a2a'], ['BAR GALÁXIA', '#1c0650'],
  ] : desert ? [
    ['REFINARIA', '#8e3b12'], ['PETRÓLEO', '#37474f'], ['MERCADO', '#2e7d32'],
    ['HOTEL OÁSIS', '#ad5a12'], ['BANCO', '#4e342e'], ['OFICINA', '#6a1b9a'],
    ['PIZZA', '#c62828'], ['ACADEMIA', '#00838f'], ['FARMÁCIA', '#2e7d6b'], ['BAR DO DESERTO', '#4e342e'],
  ] : [
    ['NOVA LARANJA', '#e65100'], ['HOTEL SOL', '#1565c0'], ['MERCADO', '#2e7d32'],
    ['CINEMA', '#6a1b9a'], ['BANCO ILHA', '#37474f'], ['LOJA NEON', '#ad1457'],
    ['PIZZA', '#c62828'], ['ACADEMIA', '#00838f'], ['FARMÁCIA', '#2e7d6b'], ['BAR DO PORTO', '#4e342e'],
  ];
  citySignSpots.slice(0, 10).forEach((sp, i) => {
    const [text, bg] = citySignDefs[i % citySignDefs.length];
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(15, 3.75),
      new THREE.MeshBasicMaterial({ map: citySignTexture(text, bg) }));
    sign.position.set(sp.x, sp.y, sp.z);
    sign.rotation.y = sp.ry;
    scene.add(sign);
  });
  // Meshes instanciadas da cidade (poucos draw calls p/ um bairro inteiro)
  const cityAsphaltMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(neon ? 0xbcc2e0 : 0xffffff, 2, { map: desert ? TEX.road : TEX.asphalt }), cityAsphalt);
  cityAsphaltMesh.castShadow = false;
  scene.add(cityAsphaltMesh);
  const citySideMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(neon ? 0x64648e : 0xd9d2c2, 3, { map: TEX.concrete }), citySidewalk);
  citySideMesh.castShadow = false;
  scene.add(citySideMesh);
  const cityDashMesh = instanced(new THREE.BoxGeometry(1, 1, 1), groundMat(neon ? 0xff2bd6 : 0xffd23f, 4), [...cityDashes, ...cityCross]);
  cityDashMesh.castShadow = false;
  scene.add(cityDashMesh);
  for (const [cls, rows] of [['baixa', 6], ['media', 10], ['alta', 16]]) {
    if (!towerT[cls].length) continue;
    scene.add(instanced(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: facadeTexture(rows), roughness: 0.55, metalness: 0.08 }), towerT[cls], towerC[cls]));
  }
  const cityTrimMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xe8e2d4, { map: TEX.concrete }), cityTrim);
  cityTrimMesh.castShadow = false;
  scene.add(cityTrimMesh);
  const cityGlassMesh = instanced(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x155e7d, roughness: 0.14, metalness: 0.4, emissive: 0x0d4a66, emissiveIntensity: 0.8 }), cityGlass);
  cityGlassMesh.castShadow = false;
  scene.add(cityGlassMesh);
  const cityAwningMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.stripes }), cityAwnings, cityAwningColors);
  cityAwningMesh.castShadow = false;
  scene.add(cityAwningMesh);
  const cityRoofMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xb9c2ca, { map: TEX.metal }), cityRoof);
  cityRoofMesh.castShadow = false;
  scene.add(cityRoofMesh);
  const cityTankMesh = instanced(new THREE.CylinderGeometry(1.7, 1.7, 3.4, 10), mat(0x8a6a42, { map: TEX.wood }), cityTanks);
  cityTankMesh.castShadow = false;
  scene.add(cityTankMesh);
  const cityPoleMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x37474f, { map: TEX.metal }), cityPoles);
  cityPoleMesh.castShadow = false;
  scene.add(cityPoleMesh);
  const cityLampHeadMesh = instanced(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xfff2b8 }), cityLampHeads);
  cityLampHeadMesh.castShadow = false;
  scene.add(cityLampHeadMesh);
  const cityBenchMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x8a6a42, { map: TEX.wood }), cityBenches);
  cityBenchMesh.castShadow = false;
  scene.add(cityBenchMesh);
  const cityPlanterMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x3d8b4f, { map: TEX.leaf }), cityPlanters);
  cityPlanterMesh.castShadow = false;
  scene.add(cityPlanterMesh);
  cityDetail.push(cityBenchMesh, cityPlanterMesh);
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), cityCrates));
  scene.add(instanced(new THREE.CylinderGeometry(0.72, 0.72, 1, 10), mat(0xc62828, { map: TEX.metal }), cityBarrels));
  // Paredes/vidros/escadas/móveis dos enteráveis entram nos meshes dos
  // prédios — por isso a cidade é construída ANTES de fechar esses meshes.
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wall }), bWalls, bColors));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.concrete }), bSlabs));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), bStairs));
  const bGlassMesh = instanced(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x8fd8f7, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.78, emissive: 0x1d5a78, emissiveIntensity: 0.65 }), bGlass);
  bGlassMesh.castShadow = false;
  scene.add(bGlassMesh);
  const bTrimMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xf2ede2), bTrim);
  bTrimMesh.castShadow = false;
  scene.add(bTrimMesh);
  const bFurnMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), bFurniture, bFurnitureColors);
  bFurnMesh.castShadow = false;
  scene.add(bFurnMesh);

  // ---- Farol (marco central da ilha) ----
  const lighthouse = new THREE.Group();
  const lhX = 44, lhZ = -58;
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
  const trunks = [], canopies = [], canopyColors = [], canopies2 = [], canopyColors2 = [], canopies3 = [], canopyColors3 = [];
  for (let i = 0; i < 920; i++) {
    const a = rng() * Math.PI * 2, r = 18 + Math.sqrt(rng()) * 735;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (tooClose(x, z, 11) || Math.abs(x) < 9 || Math.abs(z) < 9 || blocksHouseOrDoor(x, z, 1) || inCity(x, z, 2)) continue;
    const s = 1.1 + rng() * 0.92; // 2.3: árvores maiores
    trunks.push({ x, y: 1.25 * s, z, sx: 0.5 * s, sy: 2.5 * s, sz: 0.5 * s });
    // 4.0: copa em 3 camadas achatadas (escura embaixo, clara no topo)
    const baseCol = (neon ? [0x245e5e, 0x2a5a76, 0x483a76, 0x246e5e] : desert ? [0x8a7a3a, 0x9a8a44, 0x7a6a34, 0xa89a52] : [0x1f7a34, 0x278a3a, 0x2e9e46, 0x3f8a2e])[Math.floor(rng() * 4)];
    canopies.push({ x, y: 3.1 * s, z, sx: 2.25 * s, sy: 2.5 * s, sz: 2.25 * s });
    canopyColors.push(baseCol);
    canopies2.push({ x: x + 0.35 * s, y: 4.15 * s, z: z - 0.2 * s, sx: 1.7 * s, sy: 2.1 * s, sz: 1.7 * s });
    canopyColors2.push((neon ? [0x2a7082, 0x386a90, 0x584a90, 0x2a806e] : desert ? [0xa89a52, 0xb8a85e, 0x9a8a44, 0xc2b06a] : [0x2e9e46, 0x37b24d, 0x43c04f, 0x57a83a])[Math.floor(rng() * 4)]);
    canopies3.push({ x: x - 0.25 * s, y: 5.05 * s, z: z + 0.25 * s, sx: 1.15 * s, sy: 1.7 * s, sz: 1.15 * s });
    canopyColors3.push((neon ? [0x389ab0, 0x467ac0, 0x7e5ac0, 0x38aa8c] : desert ? [0xc2b06a, 0xd0be78, 0xb8a85e, 0xcab86e] : [0x57c84e, 0x6ed957, 0x84dc5e, 0x74c94e])[Math.floor(rng() * 4)]);
    colliders.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42, top: 2.7 * s });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.65, 1, 6), mat(0xffffff, { map: TEX.wood }), trunks));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 7), mat(0xffffff, { map: TEX.leaf }), canopies, canopyColors));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 7), mat(0xffffff, { map: TEX.leaf }), canopies2, canopyColors2));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 7), mat(0xffffff, { map: TEX.leaf }), canopies3, canopyColors3));

  // ---- Caixas e barris (cobertura baixa) ----
  const crates = [], barrels = [];
  for (let i = 0; i < 510; i++) {
    const near = placed.length && rng() < 0.65 ? placed[Math.floor(rng() * placed.length)] : null;
    const x = near ? near.x + (rng() - 0.5) * 26 : (rng() - 0.5) * 2 * (half - 22);
    const z = near ? near.z + (rng() - 0.5) * 26 : (rng() - 0.5) * 2 * (half - 22);
    if (Math.hypot(x, z) > 775 || blocksHouseOrDoor(x, z, 1.4) || inCity(x, z, 1)) continue;
    const s = 1.1 + rng() * 0.6; // 5.8: caixas 1,1–1,7 m
    const stack = rng() < 0.3 ? 2 : 1;
    for (let k = 0; k < stack; k++) {
      crates.push({ x, y: s / 2 + k * s, z, ry: rng() * 0.6, s });
    }
    colliders.push({ minX: x - s / 2, maxX: x + s / 2, minZ: z - s / 2, maxZ: z + s / 2, top: s * stack });
    if (rng() < 0.5) lootPoints.push({ x: x + s, z: z + s * 0.6 });
  }
  for (let i = 0; i < 210; i++) {
    const x = (rng() - 0.5) * 2 * (half - 26), z = (rng() - 0.5) * 2 * (half - 26);
    if (Math.hypot(x, z) > 772 || blocksHouseOrDoor(x, z, 1) || inCity(x, z, 1)) continue;
    barrels.push({ x, y: 0.575, z, sx: 0.56, sy: 1.15, sz: 0.56 }); // 5.8: barril 1,15 x Ø0,8
    colliders.push({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4, top: 1.15 });
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), crates));
  scene.add(instanced(new THREE.CylinderGeometry(0.72, 0.72, 1, 10), mat(0x3f6d8e, { map: TEX.metal }), barrels));

  // ---- Pedras ----
  const rocks = [];
  for (let i = 0; i < 265; i++) {
    const a = rng() * Math.PI * 2, r = 24 + Math.sqrt(rng()) * 725;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (tooClose(x, z, 11) || blocksHouseOrDoor(x, z, 1.4) || inCity(x, z, 2)) continue;
    const s = 1.44 + rng() * 2.65; // 2.3: pedras maiores
    rocks.push({ x, y: s * 0.42, z, ry: rng() * Math.PI, sx: s, sy: s * 0.85, sz: s });
    colliders.push({ minX: x - s * 0.62, maxX: x + s * 0.62, minZ: z - s * 0.62, maxZ: z + s * 0.62, top: s * 0.85 });
  }
  scene.add(instanced(new THREE.DodecahedronGeometry(1, 0), mat(neon ? 0x3a3a5e : desert ? 0xc47a4a : 0xffffff, { map: TEX.stone }), rocks));

  // Pontos de loot espalhados pelo campo
  for (let i = 0; i < 310; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 758;
    const lx = Math.cos(a) * r, lz = Math.sin(a) * r;
    if (!inCity(lx, lz)) lootPoints.push({ x: lx, z: lz }); // cidade tem loot próprio
  }


  // ---- Torre de observação (marco novo da 1.0) ----
  const tower = new THREE.Group();
  const twX = -418, twZ = 519; // 2.5: afastada no mapa maior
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
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(17, 28), mat(0xffffff, { map: TEX.concrete }));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(36, 0.06, 36);
  plaza.receiveShadow = true;
  scene.add(plaza);
  const fountainBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 1.1, 18), mat(0xffffff, { map: TEX.stone }));
  fountainBase.position.set(36, 0.55, 36);
  fountainBase.castShadow = true;
  scene.add(fountainBase);
  const fountainWater = new THREE.Mesh(new THREE.CircleGeometry(3.8, 18),
    new THREE.MeshStandardMaterial({ color: 0x1fb6e8, roughness: 0.15, metalness: 0.1, emissive: 0x0d6a8a, emissiveIntensity: 0.7 }));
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
  colliders.push({ minX: 36 - 4.4, maxX: 36 + 4.4, minZ: 36 - 4.4, maxZ: 36 + 4.4, top: 1.28 });
  const benches = [];
  for (const [bx, bz, ry] of [[26, 36, Math.PI / 2], [46, 36, Math.PI / 2], [36, 26, 0], [36, 46, 0]]) {
    benches.push({ x: bx, y: 0.55, z: bz, ry, sx: 3.2, sy: 0.5, sz: 1.0 });
    colliders.push({ minX: bx - 1.4, maxX: bx + 1.4, minZ: bz - 0.7, maxZ: bz + 0.7, top: 0.8 });
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), benches));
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
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), stallCounters));
  const awnings = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.stripes }), stallAwnings, awningColors);
  awnings.castShadow = true;
  scene.add(awnings);
  const marketSign = new THREE.Mesh(new THREE.BoxGeometry(10, 1.6, 0.3), mat(0xff7b1c, { emissive: 0xa84800, emissiveIntensity: 0.55 }));
  marketSign.position.set(-42, 4.6, 44);
  marketSign.castShadow = true;
  scene.add(marketSign);
  lootPoints.push({ x: -42, z: 58 }, { x: -42, z: 44 });

  // Píer na praia sul (195, 448 -> 486): deck baixo andável com loot.
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 46), mat(0xffffff, { map: TEX.wood }));
  pierDeck.position.set(285, 0.2, 700);
  pierDeck.receiveShadow = true;
  pierDeck.castShadow = true;
  scene.add(pierDeck);
  colliders.push({ minX: 285 - 4, maxX: 285 + 4, minZ: 700 - 23, maxZ: 700 + 23, top: 0.4 });
  const pierPosts = [];
  for (const pz of [684, 696, 708, 720]) {
    pierPosts.push({ x: 281.5, y: 0.4, z: pz, sx: 0.45, sy: 2.4, sz: 0.45 });
    pierPosts.push({ x: 288.5, y: 0.4, z: pz, sx: 0.45, sy: 2.4, sz: 0.45 });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 7), mat(0xffffff, { map: TEX.wood }), pierPosts));
  lootPoints.push({ x: 285, z: 718 }, { x: 285, z: 706 }, { x: 282, z: 712 });

  // Postes de luz ao longo das estradas principais (fora da pista).
  const lampPoles = [], lampHeads = [];
  for (let t = -672; t <= 672; t += 46) {
    if (Math.abs(t) < 14) continue;
    for (const side of [-1, 1]) {
      lampPoles.push({ x: t, y: 2.6, z: side * 9.4, sx: 0.32, sy: 5.2, sz: 0.32 });
      lampHeads.push({ x: t, y: 5.35, z: side * 9.4, s: 0.55 });
      lampPoles.push({ x: side * 9.4, y: 2.6, z: t, sx: 0.32, sy: 5.2, sz: 0.32 });
      lampHeads.push({ x: side * 9.4, y: 5.35, z: t, s: 0.55 });
      colliders.push({ minX: t - 0.3, maxX: t + 0.3, minZ: side * 9.4 - 0.3, maxZ: side * 9.4 + 0.3, top: 5.2 });
      colliders.push({ minX: side * 9.4 - 0.3, maxX: side * 9.4 + 0.3, minZ: t - 0.3, maxZ: t + 0.3, top: 5.2 });
    }
  }
  // Postes da praça e do mercado
  for (const [lx, lz] of [[24, 24], [48, 24], [24, 48], [48, 48], [-56, 44], [-28, 44], [-56, 72], [-28, 72]]) {
    lampPoles.push({ x: lx, y: 2.6, z: lz, sx: 0.32, sy: 5.2, sz: 0.32 });
    lampHeads.push({ x: lx, y: 5.35, z: lz, s: 0.55 });
    colliders.push({ minX: lx - 0.3, maxX: lx + 0.3, minZ: lz - 0.3, maxZ: lz + 0.3, top: 5.2 });
  }
  const lampPoleMesh = instanced(new THREE.CylinderGeometry(0.5, 0.6, 1, 6), mat(0x39485c), lampPoles);
  lampPoleMesh.castShadow = false;
  scene.add(lampPoleMesh);
  const lampHeadMesh = instanced(new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), lampHeads);
  lampHeadMesh.castShadow = false;
  scene.add(lampHeadMesh);

  // Placas de sinalização nos cruzamentos e entradas dos vilarejos.
  const signPosts = [], signBoards = [], signColors = [];
  const signSpots = [
    [14, 14], [-14, 14], [14, -14], [-14, -14],
    [-143, -112], [136, -148], [-112, 148], [168, 119], [29, 245], [-83, -240],
    [-610, 104], [624, -94], [-96, -646], [164, 650],
  ];
  signSpots.forEach(([sx, sz], i) => {
    signPosts.push({ x: sx, y: 1.5, z: sz, sx: 0.28, sy: 3.0, sz: 0.28 });
    signBoards.push({ x: sx, y: 3.1, z: sz, ry: (i % 4) * Math.PI / 4, sx: 3.4, sy: 1.1, sz: 0.16 });
    signColors.push([0xff7b1c, 0x21e6ff, 0xffd23f, 0x2ecc71][i % 4]);
    colliders.push({ minX: sx - 0.3, maxX: sx + 0.3, minZ: sz - 0.3, maxZ: sz + 0.3, top: 3.0 });
  });
  const signPostMesh = instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), mat(0x6b4a2b), signPosts);
  signPostMesh.castShadow = false;
  scene.add(signPostMesh);
  const signBoardMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), signBoards, signColors);
  signBoardMesh.castShadow = false;
  scene.add(signBoardMesh);

  // Vegetação extra: arbustos e flores (sem colisão, só visual instanciado).
  const bushes = [], bushColors = [];
  for (let i = 0; i < 780; i++) { // 4.2
    const a = rng() * Math.PI * 2, r = 16 + Math.sqrt(rng()) * 742;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 7 || Math.abs(z) < 7 || blocksHouseOrDoor(x, z, 0.4) || inCity(x, z, 1)) continue;
    const s = 0.92 + rng() * 1.5;
    bushes.push({ x, y: s * 0.45, z, sx: s, sy: s * 0.75, sz: s });
    bushColors.push((neon ? [0x246a6a, 0x385a80, 0x584a90, 0x247a64] : desert ? [0x9a8a44, 0xa89a52, 0x8a7a3a, 0xb8a85e] : [0x1f8a3a, 0x2eaa4a, 0x57c84e, 0x3f9e34])[Math.floor(rng() * 4)]);
  }
  const bushMesh = instanced(new THREE.IcosahedronGeometry(1, 0), mat(0xffffff, { map: TEX.leaf }), bushes, bushColors);
  bushMesh.castShadow = false; // 3.2: sombra seletiva
  scene.add(bushMesh);
  const flowers = [], flowerColors = [];
  for (let i = 0; i < 1020; i++) { // 4.2
    const a = rng() * Math.PI * 2, r = 12 + Math.sqrt(rng()) * 752;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 6 || Math.abs(z) < 6 || inCity(x, z, 1)) continue;
    flowers.push({ x, y: 0.4, z, s: 0.36 + rng() * 0.26 });
    flowerColors.push((desert ? [0xd8c8a8, 0xcbb894, 0xe8dcc4, 0xb8a888, 0xd0be78] : [0xff4081, 0xffd23f, 0xffffff, 0xff7b1c, 0xba68c8])[Math.floor(rng() * 5)]);
  }
  // 2.3: tufos de grama instanciados (detalhe perto do chão = escala).
  const tufts = [], tuftColors = [];
  for (let i = 0; i < 2150; i++) { // 4.2 grama mais densa (LOD esconde no leve)
    const a = rng() * Math.PI * 2, r = 10 + Math.sqrt(rng()) * 762;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 6 || Math.abs(z) < 6 || inCity(x, z, 1)) continue;
    const s = 0.42 + rng() * 0.55;
    tufts.push({ x, y: s * 0.55, z, sx: s, sy: s * 1.35, sz: s });
    tuftColors.push((neon ? [0x2a7082, 0x584a90, 0x247a7a] : desert ? [0xc2a85e, 0xd0be78, 0xb89a4e] : [0x3f9e34, 0x57c84e, 0x84dc5e])[Math.floor(rng() * 3)]);
  }
  const tuftMesh = instanced(new THREE.ConeGeometry(1, 1, 6), mat(0xffffff, { map: TEX.leaf }), tufts, tuftColors);
  tuftMesh.castShadow = false;
  scene.add(tuftMesh);
  const flowerMesh = instanced(new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xffffff }), flowers, flowerColors);
  flowerMesh.castShadow = false;
  scene.add(flowerMesh);

  // Palmeiras na faixa da praia (anel externo), com colisor no tronco.
  const palmTrunks = [], palmTops = [], palmTops2 = [], coconuts = [];
  for (let i = 0; i < 106; i++) {
    const a = (i / 106) * Math.PI * 2 + rng() * 0.12;
    const r = 762 + rng() * 20;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const lean = (rng() - 0.5) * 0.3;
    palmTrunks.push({ x, y: 3.55, z, rz: lean, sx: 0.58, sy: 7.1, sz: 0.58 });
    palmTops.push({ x: x - lean * 6.9, y: 7.3, z, sx: 3.3, sy: 1.5, sz: 3.3 });
    palmTops2.push({ x: x - lean * 6.9, y: 7.95, z, ry: 0.4, sx: 2.3, sy: 1.15, sz: 2.3 });
    coconuts.push({ x: x - lean * 6.9 + 0.45, y: 6.85, z: z + 0.3, s: 0.34 });
    coconuts.push({ x: x - lean * 6.9 - 0.4, y: 6.8, z: z - 0.35, s: 0.3 });
    colliders.push({ minX: x - 0.52, maxX: x + 0.52, minZ: z - 0.52, maxZ: z + 0.52, top: 7.1 });
  }
  scene.add(instanced(new THREE.CylinderGeometry(0.42, 0.62, 1, 7), mat(0xffffff, { map: TEX.wood }), palmTrunks));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 9), mat(0x2eaa4a, { map: TEX.leaf }), palmTops));
  scene.add(instanced(new THREE.ConeGeometry(1, 1, 9), mat(0x57c84e, { map: TEX.leaf }), palmTops2));
  const coconutMesh = instanced(new THREE.SphereGeometry(1, 7, 5), mat(0x7a5230), coconuts);
  coconutMesh.castShadow = false;
  scene.add(coconutMesh);


  // ---- 2.2: cercas de madeira nos bairros (visual + cobertura baixa) ----
  const fencePanels = [], fencePosts = [];
  for (const v of villages) {
    const fx0 = v.x + (rng() - 0.5) * 40, fz0 = v.z + (rng() - 0.5) * 40;
    const horizontal = rng() < 0.5;
    const len = 14 + Math.floor(rng() * 4) * 4;
    if (Math.hypot(fx0, fz0) > 735 || Math.abs(fx0) < 12 || Math.abs(fz0) < 12 || inCity(fx0, fz0, 4)) continue;
    for (let t = -len / 2; t <= len / 2; t += 4) {
      if (Math.abs(t) < 2.5) continue; // vão de passagem no meio
      const px = horizontal ? fx0 + t : fx0;
      const pz = horizontal ? fz0 : fz0 + t;
      if (blocksHouseOrDoor(px, pz, 1.2) || inCity(px, pz, 1)) continue;
      fencePanels.push({ x: px, y: 0.55, z: pz, ry: horizontal ? 0 : Math.PI / 2, sx: 3.9, sy: 1.1, sz: 0.16 }); // 5.8: cerca 1,1 m
      colliders.push(horizontal
        ? { minX: px - 1.95, maxX: px + 1.95, minZ: pz - 0.12, maxZ: pz + 0.12, top: 1.1 }
        : { minX: px - 0.12, maxX: px + 0.12, minZ: pz - 1.95, maxZ: pz + 1.95, top: 1.1 });
      fencePosts.push({ x: px + (horizontal ? 1.95 : 0), y: 0.7, z: pz + (horizontal ? 0 : 1.95), sx: 0.28, sy: 1.4, sz: 0.28 });
    }
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { map: TEX.wood }), fencePanels));
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x8a6a42, { map: TEX.wood }), fencePosts));

  // ---- 2.5: árvore de Natal gigante na Praça da Fonte ----
  // Tronco + 3 copas + estrela + luzes coloridas em espiral (instanciadas)
  // + presentes na base. Um colisor só no tronco.
  const treeX = 58, treeZ = 14;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 3.2, 10), mat(0x6b4a2b, { map: TEX.wood }));
  trunk.position.set(treeX, 1.6, treeZ);
  trunk.castShadow = true;
  scene.add(trunk);
  const pineMat = mat(0x1e6b34, { map: TEX.leaf });
  for (const [ry, rr, hh] of [[5.2, 4.6, 6.4], [8.4, 3.5, 5.4], [11.2, 2.35, 4.4]]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rr, hh, 14), pineMat);
    cone.position.set(treeX, ry, treeZ);
    cone.castShadow = true;
    scene.add(cone);
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.85),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  star.position.set(treeX, 14.1, treeZ);
  scene.add(star);
  const xmasLights = [], xmasColors = [];
  const lightPalette = [0xff3040, 0xffd23f, 0x21e6ff, 0xff2bd6, 0x37d67a, 0xff8c1a];
  for (let i = 0; i < 130; i++) {
    const f = i / 130;
    const a = f * Math.PI * 9;
    const rr = 4.35 * (1 - f * 0.78);
    xmasLights.push({ x: treeX + Math.cos(a) * rr, y: 2.7 + f * 10.2, z: treeZ + Math.sin(a) * rr, s: 0.17 });
    xmasColors.push(lightPalette[i % lightPalette.length]);
  }
  // Cordão de luzes no Mercado Laranja também
  for (let i = 0; i < 42; i++) {
    xmasLights.push({ x: -58 + i * 0.78, y: 5.15 - Math.sin((i / 41) * Math.PI) * 0.55, z: 44, s: 0.14 });
    xmasColors.push(lightPalette[(i + 2) % lightPalette.length]);
  }
  const xmasMesh = instanced(new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xffffff }), xmasLights, xmasColors);
  xmasMesh.castShadow = false; xmasMesh.receiveShadow = false;
  scene.add(xmasMesh);
  const gifts = [], giftColors = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    gifts.push({ x: treeX + Math.cos(a) * 3.4, y: 0.45, z: treeZ + Math.sin(a) * 3.4, ry: a, s: 0.9 });
    giftColors.push(lightPalette[i % lightPalette.length]);
  }
  scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), gifts, giftColors));
  colliders.push({ minX: treeX - 1.0, maxX: treeX + 1.0, minZ: treeZ - 1.0, maxZ: treeZ + 1.0, top: 3.2 });
  lootPoints.push({ x: treeX + 5.2, z: treeZ }, { x: treeX - 5.2, z: treeZ + 2 });

  // 3.2: sombra de contato falsa sob casas/prédios (1 draw call) e
  // decalques coloridos nas fachadas (adesivo barato, 1 draw call).
  const contactT = houseRects.map((r) => ({
    x: r.cx, y: 0.055, z: r.cz, rx: -Math.PI / 2,
    sx: (r.maxX - r.minX) * 0.72, sy: (r.maxZ - r.minZ) * 0.72, sz: 1,
  }));
  const contactMesh = instanced(new THREE.CircleGeometry(1, 12),
    new THREE.MeshBasicMaterial({ color: 0x1d3316, transparent: true, opacity: 0.36, depthWrite: false }), contactT);
  contactMesh.castShadow = false; contactMesh.receiveShadow = false;
  scene.add(contactMesh);
  const decalT = [], decalColors = [];
  houseRects.forEach((r, i) => {
    if (i % 3 !== 0) return;
    decalT.push({ x: r.maxX + 0.06, y: 1.9, z: r.cz + ((i * 37) % 5 - 2) * 1.1, ry: Math.PI / 2, sx: 1.7, sy: 1.15, sz: 1 });
    decalColors.push([0xff7b1c, 0x21e6ff, 0xffd23f, 0xff2bd6, 0x37d67a][i % 5]);
  });
  const decalMesh = instanced(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }), decalT, decalColors);
  decalMesh.castShadow = false; decalMesh.receiveShadow = false;
  scene.add(decalMesh);


  // ---- 3.5 decoração de Natal espalhada (tudo instanciado: ~7 draw
  // calls e poucos milhares de triângulos; sem colisor novo) ----
  {
    const palette = [0xff3040, 0xffd23f, 0x21e6ff, 0xff2bd6, 0x37d67a, 0xff8c1a];
    const lights = [], lightColors = [];
    const stringLights = (x1, z1, x2, z2, y, n) => {
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        lights.push({ x: x1 + (x2 - x1) * f, y: y - Math.sin(f * Math.PI) * 0.8, z: z1 + (z2 - z1) * f, s: 0.15 });
        lightColors.push(palette[(i + lights.length) % palette.length]);
      }
    };
    // Cordões nas avenidas de Nova Laranja + praça/mercado
    for (const x of [130, 215, 300]) stringLights(x, -268, x, -62, 7.5, 46);
    for (const z of [-100, -165, -230]) stringLights(92, z, 338, z, 7.5, 52);
    stringLights(30, 2, 86, 2, 6.5, 26); stringLights(30, 30, 86, 30, 6.5, 26);
    stringLights(-84, 44, -32, 44, 6, 24);
    for (const v of villages) stringLights(v.x - 22, v.z, v.x + 22, v.z, 6.2, 20);
    // Pinheirinhos decorados nos bairros/cidade (cone + tronco + estrela)
    const pineT = [], trunkT = [], starT = [];
    const pineSpots = [];
    for (const v of villages) pineSpots.push([v.x + 26, v.z + 18], [v.x - 28, v.z - 14]);
    pineSpots.push([120, -80], [310, -80], [120, -250], [310, -250], [215, -60], [44, 44], [-70, 30]);
    for (const [x, z] of pineSpots) {
      if (Math.hypot(x, z) > 760 || blocksHouseOrDoor(x, z, 2.2)) continue;
      trunkT.push({ x, y: 0.8, z, sx: 0.5, sy: 1.6, sz: 0.5 });
      pineT.push({ x, y: 3.4, z, sx: 2.6, sy: 5.2, sz: 2.6 });
      pineT.push({ x, y: 5.6, z, sx: 1.8, sy: 3.6, sz: 1.8 });
      starT.push({ x, y: 7.9, z, s: 0.42 });
      for (let i = 0; i < 10; i++) {
        const a = i * 2.4, rr = 2.2 - i * 0.16;
        lights.push({ x: x + Math.cos(a) * rr, y: 1.6 + i * 0.55, z: z + Math.sin(a) * rr, s: 0.13 });
      }
    }
    const lightMesh = instanced(new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), lights, lightColors);
    lightMesh.castShadow = false; lightMesh.receiveShadow = false;
    scene.add(lightMesh);
    const pineMesh = instanced(new THREE.ConeGeometry(1, 1, 10), pineMat, pineT);
    scene.add(pineMesh);
    scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 7), mat(0x6b4a2b, { map: TEX.wood }), trunkT));
    const starMesh = instanced(new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd23f }), starT);
    starMesh.castShadow = false;
    scene.add(starMesh);
    // Neve leve: manchas brancas na praça, cidade e bairros (1 draw call)
    const snowT = [];
    const snowAt = (cx, cz, n, spread) => {
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2, d = rng() * spread;
        snowT.push({ x: cx + Math.cos(a) * d, y: 0.07, z: cz + Math.sin(a) * d,
          rx: -Math.PI / 2, sx: 4 + rng() * 9, sy: 3 + rng() * 7, sz: 1 });
      }
    };
    snowAt(58, 16, 26, 46); snowAt(215, -165, 44, 120);
    for (const v of villages) snowAt(v.x, v.z, 7, 52);
    const snowMesh = instanced(new THREE.CircleGeometry(1, 12),
      new THREE.MeshStandardMaterial({ color: neon ? 0x36448c : 0xf4f9ff, roughness: neon ? 0.15 : 0.6, emissive: neon ? 0x143a8a : 0x000000, emissiveIntensity: neon ? 1.0 : 0, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), snowT);
    snowMesh.castShadow = false; snowMesh.receiveShadow = true;
    scene.add(snowMesh);
    // Trenó decorativo na Praça (perto da árvore; Papai Noel fica aqui)
    const sleigh = new THREE.Group();
    const sAdd = (geo, material, x, y, z) => {
      const m = new THREE.Mesh(geo, material); m.position.set(x, y, z);
      m.castShadow = true; sleigh.add(m); return m;
    };
    sAdd(new THREE.BoxGeometry(3.4, 0.9, 1.7), mat(0xc62828), 0, 0.95, 0);
    sAdd(new THREE.BoxGeometry(3.6, 0.22, 1.9), mat(0xffd23f), 0, 1.48, 0);
    sAdd(new THREE.BoxGeometry(0.9, 1.0, 1.6), mat(0x8e1414), -1.45, 1.55, 0); // encosto
    for (const side of [-1, 1]) {
      sAdd(new THREE.BoxGeometry(4.4, 0.14, 0.16), mat(0xffd23f), 0, 0.28, 0.82 * side);
      const curl = sAdd(new THREE.TorusGeometry(0.42, 0.08, 7, 12, Math.PI), mat(0xffd23f), 2.25, 0.62, 0.82 * side);
      curl.rotation.y = Math.PI / 2;
      sAdd(new THREE.BoxGeometry(0.16, 0.62, 0.16), mat(0x8a5a2b), -1.4, 0.58, 0.82 * side);
      sAdd(new THREE.BoxGeometry(0.16, 0.62, 0.16), mat(0x8a5a2b), 1.4, 0.58, 0.82 * side);
    }
    sAdd(new THREE.BoxGeometry(1.1, 0.8, 1.1), mat(0x1e7d46), -0.7, 1.95, 0); // saco
    sAdd(new THREE.BoxGeometry(0.8, 0.65, 0.8), mat(0xff2bd6), 0.55, 1.9, 0.2);
    sleigh.position.set(70, 0, 16);
    sleigh.rotation.y = -0.5;
    scene.add(sleigh);
    colliders.push({ minX: 68.2, maxX: 71.8, minZ: 14.6, maxZ: 17.4, top: 1.6 });
  }


  // ---- 5.9 extras do DESERTO (rng próprio: não mexe no layout da ilha) ----
  let desertDetail = [];
  if (desert) {
    const drng = seededRng(seed ^ 0x9e3779b9);
    // Cactos saguaro: corpo + braços instanciados, com colisor no tronco.
    const cactusBody = [], cactusArms = [];
    for (let i = 0; i < 340; i++) {
      const a = drng() * Math.PI * 2, r = 30 + Math.sqrt(drng()) * 720;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x) < 10 || Math.abs(z) < 10 || blocksHouseOrDoor(x, z, 1.2) || inCity(x, z, 2)) continue;
      const h = 2.6 + drng() * 2.4;
      cactusBody.push({ x, y: h / 2, z, sx: 0.85, sy: h, sz: 0.85 });
      for (const side of [-1, 1]) {
        if (drng() < 0.35) continue;
        const ay = h * (0.45 + drng() * 0.25);
        cactusArms.push({ x: x + side * 0.75, y: ay, z, rz: Math.PI / 2, sx: 0.5, sy: 1.1, sz: 0.5 });
        cactusArms.push({ x: x + side * 1.25, y: ay + 0.65, z, sx: 0.5, sy: 1.5, sz: 0.5 });
      }
      colliders.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5, top: h });
    }
    scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.58, 1, 8), mat(0x2e7d46), cactusBody));
    scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 7), mat(0x35914f), cactusArms));
    // Cânion: mesas de pedra vermelha em anel nas bordas (sem colisão,
    // fora da área jogável) + pedras grandes espalhadas.
    const mesas = [], mesaColors = [];
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + drng() * 0.1;
      const r = 872 + drng() * 130;
      const h = 42 + drng() * 55, w = 90 + drng() * 130;
      mesas.push({ x: Math.cos(a) * r, y: h / 2 - 4, z: Math.sin(a) * r, ry: drng() * Math.PI, sx: w, sy: h, sz: w * (0.6 + drng() * 0.4) });
      mesaColors.push([0xb85c33, 0xc46a3a, 0xa84e2c, 0xd07a44][Math.floor(drng() * 4)]);
    }
    const mesaMesh = instanced(new THREE.CylinderGeometry(0.72, 1, 1, 7), mat(0xffffff, { map: TEX.stone }), mesas, mesaColors);
    mesaMesh.castShadow = false; mesaMesh.receiveShadow = false;
    scene.add(mesaMesh);
    // Oásis na praça (36,36): lago maior + anel de palmeiras em volta da fonte.
    const oasis = new THREE.Mesh(new THREE.CircleGeometry(15.5, 28),
      new THREE.MeshStandardMaterial({ color: 0x18b8c8, roughness: 0.15, metalness: 0.1, emissive: 0x0a5a6a, emissiveIntensity: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    oasis.rotation.x = -Math.PI / 2;
    oasis.position.set(36, 0.09, 36);
    oasis.receiveShadow = true;
    scene.add(oasis);
    const oasisPalms = [], oasisTops = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      const x = 36 + Math.cos(a) * 18.5, z = 36 + Math.sin(a) * 18.5;
      oasisPalms.push({ x, y: 3.4, z, rz: (drng() - 0.5) * 0.24, sx: 0.55, sy: 6.8, sz: 0.55 });
      oasisTops.push({ x, y: 7.1, z, sx: 3.2, sy: 1.5, sz: 3.2 });
      colliders.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5, top: 6.8 });
    }
    scene.add(instanced(new THREE.CylinderGeometry(0.42, 0.62, 1, 7), mat(0xffffff, { map: TEX.wood }), oasisPalms));
    scene.add(instanced(new THREE.ConeGeometry(1, 1, 9), mat(0x2eaa4a, { map: TEX.leaf }), oasisTops));
    // Refinaria (hot drop, no lugar de Nova Laranja): tanques cilíndricos,
    // chaminés com faixa laranja e tubos ligando, no estacionamento e nas
    // bordas das avenidas da "cidade" — loot raro já vem dos pontos cidade.
    const tanks = [], chimneys = [], chimneyBands = [], pipes = [];
    const tankSpots = [[322, -60], [338, -82], [314, -84], [120, -88], [310, -88], [120, -242], [310, -242], [215, -52]];
    for (const [x, z] of tankSpots) {
      const h = 7 + drng() * 4;
      tanks.push({ x, y: h / 2, z, sx: 1, sy: h, sz: 1 });
      colliders.push({ minX: x - 4.4, maxX: x + 4.4, minZ: z - 4.4, maxZ: z + 4.4, top: h });
    }
    for (const [x, z] of [[330, -71], [112, -165], [318, -165], [215, -272]]) {
      const h = 26 + drng() * 10;
      chimneys.push({ x, y: h / 2, z, sx: 1, sy: h, sz: 1 });
      chimneyBands.push({ x, y: h - 2.2, z, sx: 1, sy: 3.4, sz: 1 });
      colliders.push({ minX: x - 2.2, maxX: x + 2.2, minZ: z - 2.2, maxZ: z + 2.2, top: h });
    }
    for (let i = 0; i < tankSpots.length - 1; i++) {
      const [x1, z1] = tankSpots[i], [x2, z2] = tankSpots[i + 1];
      if (Math.hypot(x2 - x1, z2 - z1) > 60) continue;
      pipes.push({ x: (x1 + x2) / 2, y: 5.4, z: (z1 + z2) / 2, ry: -Math.atan2(z2 - z1, x2 - x1), sx: Math.hypot(x2 - x1, z2 - z1), sy: 0.85, sz: 0.85 });
    }
    scene.add(instanced(new THREE.CylinderGeometry(4.4, 4.4, 1, 16), mat(0xd8dde2, { map: TEX.metal }), tanks));
    scene.add(instanced(new THREE.CylinderGeometry(1.7, 2.3, 1, 12), mat(0xb8a898, { map: TEX.concrete }), chimneys));
    const bandMesh = instanced(new THREE.CylinderGeometry(1.78, 1.95, 1, 12), mat(0xff7b1c, { emissive: 0x8a3c00, emissiveIntensity: 0.4 }), chimneyBands);
    bandMesh.castShadow = false;
    scene.add(bandMesh);
    const pipeMesh = instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x8a939c, { map: TEX.metal }), pipes);
    pipeMesh.castShadow = false;
    scene.add(pipeMesh);
    desertDetail = [mesaMesh];
  }

  // ---- 7.0 extras da CIDADE NEON (rng próprio, layout igual) ----
  let neonFx = null;
  if (neon) {
    const nrng = seededRng(seed ^ 0x51ab3);
    const neonCols = [0x21e6ff, 0xff2bd6, 0xff7b1c, 0x37ff9a, 0x8a2bff, 0xffd23f];
    // Postes neon nas avenidas principais (instanciados, sem colisor)
    const posts = [], bulbs = [], bulbCols = [];
    for (let t = -700; t <= 700; t += 70) {
      for (const [x, z] of [[t, 9], [t, -9], [9, t], [-9, t]]) {
        posts.push({ x, y: 3.4, z, sx: 0.28, sy: 6.8, sz: 0.28 });
        bulbs.push({ x, y: 7.0, z, s: 0.55 });
        bulbCols.push(neonCols[Math.floor(nrng() * neonCols.length)]);
      }
    }
    scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), mat(0x34345c, { map: TEX.metal }), posts));
    const bulbMesh = instanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), bulbs, bulbCols);
    bulbMesh.castShadow = false; bulbMesh.receiveShadow = false;
    scene.add(bulbMesh);
    // Arcos neon sobre as avenidas (marcos de rotação)
    const archMat = new THREE.MeshBasicMaterial({ color: 0x21e6ff });
    const archMat2 = new THREE.MeshBasicMaterial({ color: 0xff2bd6 });
    for (const [x, z, ry, m] of [[0, -260, 0, archMat], [0, 260, 0, archMat2], [-260, 0, Math.PI / 2, archMat2], [260, 0, Math.PI / 2, archMat], [215, -40, 0, archMat]]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(11, 0.42, 8, 28, Math.PI), m);
      arch.position.set(x, 0.4, z); arch.rotation.y = ry;
      scene.add(arch);
    }
    // Parque Neon (-170,440): roda-gigante procedural girando + barracas
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(17, 0.55, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff2bd6 }));
    wheel.add(rim);
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.35, 8, 36), new THREE.MeshBasicMaterial({ color: 0x21e6ff }));
    wheel.add(rim2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.4, 34, 0.4), mat(0x44447a, { map: TEX.metal }));
      spoke.rotation.z = a; wheel.add(spoke);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 2.6),
        new THREE.MeshBasicMaterial({ color: neonCols[i % neonCols.length] }));
      cab.position.set(Math.cos(a) * 17, Math.sin(a) * 17, 0);
      cab.name = 'cab' + i;
      wheel.add(cab);
    }
    wheel.position.set(-170, 19, 440);
    scene.add(wheel);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 21, 1.1), mat(0x3a3a68, { map: TEX.metal }));
      leg.position.set(-170 + side * 6.5, 9.5, 440); leg.rotation.z = -side * 0.32;
      leg.castShadow = true; scene.add(leg);
    }
    colliders.push({ minX: -178, maxX: -162, minZ: 436, maxZ: 444, top: 20 });
    lootPoints.push({ x: -158, z: 440, cidade: true }, { x: -182, z: 448, cidade: true }, { x: -170, z: 456, cidade: false });
    // Estação Neon (-80,-300): trilhos elevados + trem parado + plataforma
    const railMat = mat(0x44447a, { map: TEX.metal });
    for (const dz of [-2.2, 2.2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(190, 0.5, 0.6), new THREE.MeshBasicMaterial({ color: 0x21e6ff }));
      rail.position.set(-80, 7.2, -300 + dz); scene.add(rail);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(190, 0.7, 7.5), railMat);
    deck.position.set(-80, 6.7, -300); deck.castShadow = true; scene.add(deck);
    const pillars = [];
    for (let x = -165; x <= 5; x += 24) pillars.push({ x, y: 3.3, z: -300, sx: 1.6, sy: 6.6, sz: 5.5 });
    scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), railMat, pillars));
    for (const px of pillars) colliders.push({ minX: px.x - 1, maxX: px.x + 1, minZ: -303, maxZ: -297, top: 6.6 });
    const tram = new THREE.Group();
    const tramBody = new THREE.Mesh(new THREE.BoxGeometry(34, 4.6, 5.6), mat(0x364a78, { map: TEX.metal }));
    tramBody.position.y = 2.6; tramBody.castShadow = true; tram.add(tramBody);
    const tramStripe = new THREE.Mesh(new THREE.BoxGeometry(34.3, 0.8, 5.9), new THREE.MeshBasicMaterial({ color: 0xff2bd6 }));
    tramStripe.position.y = 3.9; tram.add(tramStripe);
    const tramGlass = new THREE.Mesh(new THREE.BoxGeometry(33, 1.7, 5.8), new THREE.MeshBasicMaterial({ color: 0x9fefff }));
    tramGlass.position.y = 4.9; tram.add(tramGlass);
    tram.position.set(-80, 7.0, -300);
    scene.add(tram);
    lootPoints.push({ x: -80, z: -288, cidade: true }, { x: -52, z: -312, cidade: true }, { x: -112, z: -288, cidade: false });
    // Laboratório (cidade): torres de antena com anéis holográficos
    const rings = [];
    for (const [x, z] of [[150, -80], [280, -80], [150, -250], [280, -250], [215, -165]]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 34, 8), railMat);
      mast.position.set(x, 17, z); mast.castShadow = true; scene.add(mast);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.32, 8, 28),
        new THREE.MeshBasicMaterial({ color: neonCols[Math.floor(nrng() * neonCols.length)] }));
      ring.position.set(x, 30, z); ring.rotation.x = Math.PI / 2;
      scene.add(ring); rings.push(ring);
      colliders.push({ minX: x - 1.1, maxX: x + 1.1, minZ: z - 1.1, maxZ: z + 1.1, top: 34 });
    }
    lootPoints.push({ x: 215, z: -150, cidade: true }, { x: 200, z: -180, cidade: true });
    neonFx = { wheel, tram, rings };
  }


  return { colliders, lootPoints, mapId, neonFx, sun, clouds, waterFx: { foam, shallow, water }, houseDoors, houseCount: placed.length - buildingCount, buildingCount, fenceCount: fencePanels.length, villageCount: villages.length,
    // 3.2 LOD: detalhe pequeno some em qualidade leve (main.applyQuality)
    detailMeshes: [flowerMesh, tuftMesh, bushMesh, patchMesh, berryMesh, decalMesh, contactMesh, ...cityDetail], // 4.2 LOD
    city: { ...CITY, buildings: cityBuildings, loot: cityLoot } };
}
