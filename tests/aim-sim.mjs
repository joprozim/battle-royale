// 5.9.2: assistência de mira — o alvo do assist tem que colocar o RAIO
// DA MIRA (câmera no ombro, convergência a 12 m) no peito do bot, a
// qualquer distância. Antes mirava pelo eixo do personagem + 0,10 rad
// de pitch fixo e empurrava a mira para fora do bot (pior de longe).
// Geometria espelhada de updatePlayer/applyAimAssist em src/main.js.
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALHOU'} - ${msg}`); if (!cond) fails++; };

function crosshairErrorDeg(D, camYaw, camPitch, adsT) {
  const H = [0, 1.60, 0]; // olho
  const back = [Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch)];
  const right = [Math.cos(camYaw), 0, -Math.sin(camYaw)];
  const camBack = 2.90 - 0.70 * adsT, shoulder = 0.65 + 0.30 * adsT, elev = 0.35 + 0.15 * adsT;
  const C = H.map((v, i) => v + back[i] * camBack + right[i] * shoulder + (i === 1 ? elev : 0));
  const f = [-Math.sin(camYaw) * Math.cos(camPitch), -Math.sin(camPitch), -Math.cos(camYaw) * Math.cos(camPitch)];
  const L = H.map((v, i) => v + f[i] * 12);
  const d = L.map((v, i) => v - C[i]); const dl = Math.hypot(...d); const dir = d.map((v) => v / dl);
  const chest = [0, 1.07, -D];
  const to = chest.map((v, i) => v - C[i]); const tl = Math.hypot(...to);
  const cos = to.reduce((s, v, i) => s + v * dir[i], 0) / tl;
  return Math.acos(Math.min(1, cos)) * 180 / Math.PI;
}
const oldTarget = (D) => ({ yaw: 0, pitch: Math.atan2(1.60 - 1.07, D) + 0.10 });
function newTarget(D, adsT) {
  const camBack = 2.90 - 0.70 * adsT, shoulder = 0.65 + 0.30 * adsT, elev = 0.35 + 0.15 * adsT;
  const dy = 1.07 - 1.60, CONV = 12;
  return {
    yaw: -shoulder * (D - CONV) / (D * (CONV + camBack)),
    pitch: Math.asin((elev * (CONV - D) / (CONV + camBack) - dy) / D),
  };
}
for (const adsT of [1, 0]) {
  for (const D of [10, 25, 50]) {
    const o = oldTarget(D), n = newTarget(D, adsT);
    const eo = crosshairErrorDeg(D, o.yaw, o.pitch, adsT);
    const en = crosshairErrorDeg(D, n.yaw, n.pitch, adsT);
    ok(eo > 4, `${adsT ? 'ADS' : 'quadril'} ${D}m: alvo antigo errava ${eo.toFixed(2)}° (bug reproduzido)`);
    ok(en < 0.05, `${adsT ? 'ADS' : 'quadril'} ${D}m: alvo novo erra ${en.toFixed(3)}° (mira no peito)`);
  }
}
// Bot andando de lado a 25 m: assist suave (passo angle*7*dt) acompanha
// sem oscilar para fora — erro fica menor que o raio da hitbox (0,54 m).
{
  const D = 25, adsT = 1, dt = 1 / 60;
  let yaw = 0, pitch = 0.14, botX = 0, maxErr = 0;
  for (let i = 0; i < 240; i++) {
    botX += 3.2 * dt; // bot correndo lateral
    const horiz = Math.hypot(botX, D);
    const t = newTarget(horiz, adsT);
    const wantYaw = Math.atan2(-botX, D) + t.yaw;
    const dyaw = wantYaw - yaw, dpitch = t.pitch - pitch;
    const angle = Math.hypot(dyaw, dpitch);
    if (angle > 0.002 && angle < 0.16) {
      const k = Math.min(angle, angle * 7 * dt, 1.3 * dt) / angle;
      yaw += dyaw * k; pitch += dpitch * k;
    }
    if (i > 60) maxErr = Math.max(maxErr, Math.abs(Math.atan2(-botX, D) + t.yaw - yaw) * D);
  }
  ok(maxErr < 0.54, `bot lateral a 25m: atraso da mira ${maxErr.toFixed(2)}m < hitbox 0,54m`);
}
console.log(fails ? `${fails} FALHAS` : 'aim-sim OK');
process.exit(fails ? 1 : 0);
