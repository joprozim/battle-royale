// Simulação Monte Carlo do ritmo da partida (3.0): 99 bots se encontram
// ao longo do tempo e trocam dano usando as funções REAIS de
// src/pacing.js (skillFromRoll, shouldEngage, botVsBot/aliveBudget) e as
// fases de zona reais de src/config.js. Mortes bot-vs-bot só quando
// lethal; fora isso, só a zona mata no fim. O jogador é considerado vivo
// o tempo todo (vivos = bots + 1) e não mata ninguém aqui: é o pior caso
// para a duração. Rode com: node tests/pacing-sim.mjs
import { aliveBudget, botVsBot, skillFromRoll, shouldEngage } from '../src/pacing.js';
import { ZONE_PHASES } from '../src/config.js';

const MATCHES = 200;
const DT = 2;               // s por passo
const MAX_T = 1500;         // teto de segurança da simulação
const BOTS = 99;

// RNG determinístico (mesma curva a cada rodada, para comparar ajustes).
function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Raio da zona no tempo t, seguindo espera/encolhe de ZONE_PHASES
// (raio inicial 780, como no main.js).
function zoneRadiusAt(t) {
  let r = 780;
  let acc = 0;
  for (const phase of ZONE_PHASES) {
    if (t < acc + phase.espera) return r;
    acc += phase.espera;
    if (t < acc + phase.encolhe) {
      const u = (t - acc) / phase.encolhe;
      return r + (phase.raio - r) * u;
    }
    acc += phase.encolhe;
    r = phase.raio;
  }
  return r;
}

// Encontros por bot por segundo: a densidade sobe conforme a zona fecha.
function encounterRate(zoneR) {
  if (zoneR > 600) return 0.014;
  if (zoneR > 420) return 0.014;
  if (zoneR > 260) return 0.013;
  if (zoneR > 140) return 0.011;
  if (zoneR > 60) return 0.010;
  return 0.011;
}

function simulate(seed) {
  const rnd = mulberry32(seed);
  const bots = Array.from({ length: BOTS }, () => ({
    hp: 100,
    alive: true,
    skill: skillFromRoll(rnd()),
    lootLuck: rnd(), // quem loota rápido sobe de tier de arma antes
    heals: 1,        // kits de cura (limitados, como no jogo)
    loot: 0,         // 3.1: itens pegos (bot pro loota de verdade)
    shield: 0,
    healCd: 0,
  }));
  const aliveAt = new Map(); // t (múltiplo de 60) -> vivos totais
  let duration = MAX_T;

  for (let t = 0; t <= MAX_T; t += DT) {
    const aliveBots = bots.filter((b) => b.alive);
    const alive = aliveBots.length + 1; // + jogador
    if (t % 60 === 0) aliveAt.set(t, alive);
    if (alive <= 2) { duration = t; break; }

    const zoneR = zoneRadiusAt(t);

    // Cura entre brigas: kits limitados (+45), como no jogo. Machucado
    // recua e se cura em vez de ficar com 1 de HP; sem kit, o dano acumula.
    for (const b of aliveBots) {
      b.healCd -= DT;
      if (b.hp < 52 && b.heals > 0 && b.healCd <= 0) {
        b.hp = Math.min(96, b.hp + 45);
        b.heals--;
        b.healCd = 25;
      }
      // 3.1 bot pro: pousa no loot e coleta com frequência no início.
      const lootRate = t < 90 ? 0.030 : t < 240 ? 0.012 : 0.004;
      if (rnd() < lootRate * DT) {
        b.loot++;
        if (rnd() < 0.34) b.heals = Math.min(4, b.heals + 1);
        if (rnd() < 0.22) { b.shield = 60; b.everShield = true; } // colete
      }
    }

    // Zona no fim: com o raio pequeno, uma fração dos bots é pega fora
    // dela a cada passo e toma o dano da fase (pode matar).
    if (zoneR <= 95) {
      const danoZona = zoneR <= 40 ? 8 : 6; // 3.1: DPS da zona revisado
      for (const b of aliveBots) {
        if (rnd() < 0.010) {
          b.hp -= danoZona * DT * (0.6 + rnd() * 0.8);
          if (b.hp <= 0) b.alive = false;
        }
      }
    }

    // Encontros aleatórios neste passo (Poisson aproximado).
    // Reta final: poucos vivos na zona pequena se caçam sem parar.
    const hunt = alive <= 6 ? 3 : alive <= 12 ? 2.2 : alive <= 20 ? 1.6 : 1;
    const expected = (aliveBots.length * encounterRate(zoneR) * hunt * DT) / 2;
    let encounters = Math.floor(expected);
    if (rnd() < expected - encounters) encounters++;

    for (let e = 0; e < encounters; e++) {
      const pool = bots.filter((b) => b.alive);
      if (pool.length < 2) break;
      const a = pool[Math.floor(rnd() * pool.length)];
      let d = pool[Math.floor(rnd() * pool.length)];
      if (d === a) d = pool[(pool.indexOf(a) + 1) % pool.length];

      const dist = 14 + rnd() * 52; // distância entre os dois bots (m)
      // Distância da briga até o jogador: espalhada pela zona atual.
      const distToPlayer = Math.min(2 * zoneR, zoneR * 1.12 * Math.pow(rnd(), 0.72));
      const nearbyEnemies = rnd() < 0.55 ? 0 : rnd() < 0.72 ? 1 : rnd() < 0.9 ? 2 : 3;
      const weaponTier = (b) => 1 + Math.min(4, Math.floor(b.loot / 2.2 + t / 260 + b.lootLuck)); // 3.1: loot vira arma melhor

      // Decisão estratégica dos dois lados: se alguém evita/recua, a
      // troca de tiros é curta e machuca bem menos.
      const decisionA = shouldEngage({
        botHp: a.hp, enemyHp: d.hp, dist, weaponTier: weaponTier(a),
        matchT: t, nearbyEnemies, isBoss: false, aggression: a.skill.aggression,
      });
      const decisionD = shouldEngage({
        botHp: d.hp, enemyHp: a.hp, dist, weaponTier: weaponTier(d),
        matchT: t, nearbyEnemies, isBoss: false, aggression: d.skill.aggression,
      });
      const brief = decisionA !== 'engage' || decisionD !== 'engage' ? 0.45 : 1;

      const aliveNow = pool.length + 1;
      const { dmgScale, lethal } = botVsBot({ t, alive: aliveNow, distToPlayer });

      // Dano de uma briga inteira (várias rajadas), antes da escala do
      // pacing; o defensor responde com parte do dano.
      const burst = (att, def) =>
        (92 + rnd() * 76) * att.skill.aimMult * (0.90 + 0.06 * weaponTier(att)) * brief * dmgScale; // 3.1 TTK nerf
      const dmgToD = burst(a, d);
      const dmgToA = burst(d, a) * (0.45 + rnd() * 0.35);
      for (const [bot, dmg] of [[d, dmgToD], [a, dmgToA]]) {
        const absorbed = Math.min(bot.shield || 0, dmg);
        bot.shield -= absorbed;
        bot.hp -= (dmg - absorbed);
        if (bot.hp <= 0) {
          if (lethal) bot.alive = false;
          else bot.hp = 6; // fora de tela: recua machucado, não morre
        }
      }
    }
  }
  const tierAt = (tt) => bots.filter((b) => 1 + Math.min(4, Math.floor(b.loot / 2.2 + tt / 260 + b.lootLuck)) >= 3).length;
  return { aliveAt, duration, avgLoot: bots.reduce((x, b) => x + b.loot, 0) / bots.length,
    tier3: tierAt(180), withShield: bots.filter((b) => b.everShield).length };
}

const results = [];
for (let i = 0; i < MATCHES; i++) results.push(simulate(20261206 + i * 7919));

const median = (xs) => {
  const s = [...xs].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

console.log(`Monte Carlo: ${MATCHES} partidas, 99 bots + jogador (vivo, sem matar)`);
console.log('tempo  vivos(mediana)  vivos(média)  orçamento');
for (let t = 0; t <= 900; t += 60) {
  const values = results.map((r) => r.aliveAt.get(t) ?? 2);
  const med = median(values);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  console.log(
    `${fmt(t).padStart(5)}  ${String(med).padStart(14)}  ${mean.toFixed(1).padStart(12)}  ${aliveBudget(t).toFixed(0).padStart(9)}`,
  );
  if (med <= 2 && t > 0) break;
}

const durations = results.map((r) => r.duration);
const medDuration = median(durations);
const sorted = [...durations].sort((x, y) => x - y);
const p25 = sorted[Math.floor(sorted.length * 0.25)];
const p75 = sorted[Math.floor(sorted.length * 0.75)];
const inTarget = durations.filter((d) => d >= 480 && d <= 720).length;
const alive60 = median(results.map((r) => r.aliveAt.get(60) ?? 2));

console.log(`\nDuração até restar <= 2 vivos: mediana ${fmt(medDuration)} (${medDuration}s), p25 ${fmt(p25)}, p75 ${fmt(p75)}`);
console.log(`Partidas entre 8 e 12 min: ${inTarget}/${MATCHES} (${((inTarget / MATCHES) * 100).toFixed(0)}%)`);
console.log(`Vivos aos 60s (mediana): ${alive60}`);
console.log(`Loot médio por bot: ${(results.reduce((x,r)=>x+r.avgLoot,0)/results.length).toFixed(1)} itens · arma tier>=3 (aprox. 180s): ${(results.reduce((x,r)=>x+r.tier3,0)/results.length).toFixed(0)}/99 bots · pegou colete: ${(results.reduce((x,r)=>x+r.withShield,0)/results.length).toFixed(0)}/99`);

const okAlive = alive60 >= 88;
const okDuration = medDuration >= 480 && medDuration <= 720;
console.log(`Meta vivos@60s >= 88: ${okAlive ? 'OK' : 'FALHOU'} | Meta mediana 8–12 min: ${okDuration ? 'OK' : 'FALHOU'}`);
if (!okAlive || !okDuration) process.exitCode = 1;
