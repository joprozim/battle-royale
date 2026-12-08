// 5.3 simulação anti-preso/anti-aglomerado dos bots (funções puras do
// pacing.js, as mesmas do updateBot): bot atrás de uma parede comprida
// querendo chegar do outro lado + grupo de bots colados.
// Sem desvio/separação eles empurram a parede pra sempre; com, contornam
// e se espalham.
import { separationVector, detourPoint, isStuckProgress } from '../src/pacing.js';

let pass = 0, fail = 0;
const check = (name, ok) => { if (ok) pass++; else { fail++; console.log('FALHOU:', name); } };

// Parede vertical x=0, z de -30 a 30 (colisão: não atravessa, desliza).
function collide(p, prev) {
  if (prev.x < 0 && p.x >= 0 && p.z > -30 && p.z < 30) p.x = -0.45;
  if (prev.x > 0 && p.x <= 0 && p.z > -30 && p.z < 30) p.x = 0.45;
  return p;
}
// Réplica da lógica do updateBot: progresso rumo ao alvo + desvio lateral.
function runBot(start, goal, useFix, seconds = 30) {
  const bot = { ...start };
  let target = { ...goal }, detour = null, progDist = null, progT = 0, stuckT = 0, detourCount = 0;
  const side = 1, speed = 5.4, dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    const dx = target.x - bot.x, dz = target.z - bot.z;
    const d = Math.hypot(dx, dz);
    if (d < 2.5) return { arrived: true, t, bot };
    const dirX = dx / d, dirZ = dz / d;
    const prev = { ...bot };
    bot.x += dirX * speed * dt; bot.z += dirZ * speed * dt;
    collide(bot, prev);
    if (!useFix) continue;
    const moved = Math.hypot(bot.x - prev.x, bot.z - prev.z);
    let stuck = false;
    if (moved < speed * dt * 0.25) { stuckT += dt; stuck = stuckT > 0.45; } else stuckT = 0;
    const g = detour?.final || target;
    const dNow = Math.hypot(g.x - bot.x, g.z - bot.z);
    if (progDist === null) { progDist = dNow; progT = 0; }
    else {
      progT += dt;
      if (progT >= 1.2) {
        if (dNow > 5 && isStuckProgress(progDist, dNow, progT, speed)) stuck = true;
        progDist = dNow; progT = 0;
      }
    }
    if (stuck) {
      if (!detour) {
        detourCount++;
        const wp = detourPoint(bot, dirX, dirZ, side, Math.min(40, 13 + (detourCount - 1) * 11), 6);
        detour = { x: wp.x, z: wp.z, final: { ...goal }, until: t + 6 };
        target = { x: wp.x, z: wp.z };
      }
      stuckT = 0; progDist = null; progT = 0;
    }
    if (detour && (t > detour.until || Math.hypot(bot.x - detour.x, bot.z - detour.z) < 3)) {
      target = detour.final; detour = null; progDist = null; progT = 0;
    }
  }
  return { arrived: Math.hypot(goal.x - bot.x, goal.z - bot.z) < 2.5, t: seconds, bot };
}

const goal = { x: 25, z: 0 };
const semFix = runBot({ x: -12, z: 0 }, goal, false, 20);
check('sem correção: bot fica empurrando a parede (não chega)', !semFix.arrived);
const comFix = runBot({ x: -12, z: 0 }, goal, true, 40);
check(`com desvio: bot contorna a parede e chega (${comFix.t.toFixed(1)}s)`, comFix.arrived);

// Deslizando ao longo da parede (anda, mas não progride) também é preso.
check('isStuckProgress detecta deslize sem progresso', isStuckProgress(30, 29.6, 1.2, 5.4));
check('isStuckProgress não acusa quem progride', !isStuckProgress(30, 24, 1.2, 5.4));

// Aglomerado: 8 bots colados se espalham com separação.
const group = Array.from({ length: 8 }, (_, i) => ({ x: (i % 3) * 0.5, z: Math.floor(i / 3) * 0.5 }));
for (let step = 0; step < 240; step++) {
  for (const b of group) {
    const sep = separationVector(b, group.filter((o) => o !== b), 2.4);
    b.x += sep.x * 5.4 * (1 / 30); b.z += sep.z * 5.4 * (1 / 30);
  }
}
let minPair = Infinity;
for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
  minPair = Math.min(minPair, Math.hypot(group[i].x - group[j].x, group[i].z - group[j].z));
}
check(`grupo se espalha (menor distância ${minPair.toFixed(2)}m > 1.2m)`, minPair > 1.2);
check('separação zero longe dos outros', separationVector({ x: 0, z: 0 }, [{ x: 50, z: 50 }]).x === 0);

console.log(`bots-stuck: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
