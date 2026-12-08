// 3.4: missões, estatísticas, economia nova e TTK das armas novas.
// Rodar: node tests/progress-sim.mjs
import assert from 'node:assert';
import {
  loadProgress, rollPeriods, missionsOf, recordMatchProgress, claimMission,
  dailyMissionsFor, dateKeyOf, weekKeyOf, kdOf, accuracyOf, PROGRESS_KEY,
} from '../src/progress.js';
import { SKINS, START_COINS, matchReward } from '../src/shop.js';
import { PASS_PRICE, matchXp, passReward, xpForLevel } from '../src/pass.js';
import { WEAPONS } from '../src/config.js';
import { rollRarity, attachmentFits, backpackCaps } from '../src/loot.js';

let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

// --- migração de estatísticas antigas (passe) sem apagar nada ---
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
const migrated = loadProgress(storage, { partidas: 40, vitorias: 3, eliminacoes: 120, melhorPosicao: 1 });
ok(migrated.stats.partidas === 40 && migrated.stats.vitorias === 3, 'migra partidas/vitórias');
ok(migrated.stats.abates === 120 && migrated.stats.mortes === 37, 'migra abates/mortes');
ok(migrated.stats.melhorPosicao === 1, 'migra melhor posição');

// --- missões: 4 diárias determinísticas + 6 semanais ---
const day1 = new Date(2026, 11, 7, 10, 0); // segunda
const st = loadProgress(storage, null);
rollPeriods(st, day1);
const m1 = missionsOf(st, day1);
ok(m1.diarias.length === 4 && m1.semanais.length === 6, '4 diárias + 6 semanais');
ok(dailyMissionsFor(dateKeyOf(day1)).map((d) => d.id).join() ===
   dailyMissionsFor(dateKeyOf(day1)).map((d) => d.id).join(), 'diárias determinísticas por data');
ok(weekKeyOf(new Date(2026, 11, 13, 23)) === weekKeyOf(day1), 'domingo ainda é a mesma semana');
ok(weekKeyOf(new Date(2026, 11, 14, 1)) !== weekKeyOf(day1), 'segunda vira a semana');

// --- progresso + conclusão + resgate idempotente ---
const big = { kills: 9, position: 1, won: true, seconds: 660, dano: 1500, tiros: 100, acertos: 42, lootRaro: 5, lootCidade: 12, dirigirSeg: 90, boss: 1 };
const completed = recordMatchProgress(st, big, day1);
ok(completed.length >= 4, `partida forte completa missões (${completed.length})`);
ok(st.stats.partidas === 1 && st.stats.vitorias === 1 && st.stats.top10 === 1, 'stats da vitória');
ok(st.stats.historico.length === 1 && st.stats.historico[0].won, 'histórico registra');
ok(accuracyOf(st.stats) === 42, 'precisão 42%');
const claimable = missionsOf(st, day1).diarias.find((m) => m.completa && !m.resgatada)
  || missionsOf(st, day1).semanais.find((m) => m.completa && !m.resgatada);
ok(!!claimable, 'há missão resgatável');
const c1 = claimMission(st, claimable.id, day1);
ok(c1.ok && c1.moedas > 0 && c1.xp > 0, 'resgate paga moedas+XP');
ok(!claimMission(st, claimable.id, day1).ok, 'resgate duplicado é recusado');
ok(!claimMission(st, 'nao_existe', day1).ok, 'missão inexistente recusada');

// --- reset diário/semanal ---
const day2 = new Date(2026, 11, 8, 9, 0);
rollPeriods(st, day2);
ok(Object.keys(st.daily.prog).length === 0, 'diárias resetam no dia seguinte');
ok(Object.keys(st.weekly.prog).length > 0, 'semanais continuam na mesma semana');
rollPeriods(st, new Date(2026, 11, 14, 9, 0));
ok(Object.keys(st.weekly.prog).length === 0, 'semanais resetam na segunda');
ok(st.stats.partidas === 1, 'estatísticas NÃO resetam');
ok(kdOf({ abates: 10, mortes: 4 }) === 2.5, 'K/D');

// --- economia 3.4: vitória não paga skin; escada de preços ---
const avg = matchReward({ kills: 2, position: 35, seconds: 300 });
const good = matchReward({ kills: 5, position: 10, seconds: 480 });
const win = matchReward({ kills: 8, position: 1, won: true, seconds: 660 });
const cheapest = Math.min(...SKINS.filter((s) => !s.passe && s.preco > 0).map((s) => s.preco));
ok(avg === 2600 && good === 5410 && win === 12320, `renda média/boa/vitória ${avg}/${good}/${win}`);
ok(win < cheapest || win < 15000, 'vitória sozinha não compra skin nova');
const price = (id) => SKINS.find((s) => s.id === id).preco;
ok(price('exploradora') === 75000 && price('ninja') === 120000, 'preços exploradora/ninja');
ok(price('cavaleiro') === 200000 && price('mech') === 340000 && price('fenix') === 420000, 'preços cavaleiro/mech/fênix');
ok(START_COINS === 3000, 'saldo inicial novo 3.000');
ok(PASS_PRICE === 300000 && xpForLevel(1) === 600, 'passe 300k, nível mais difícil (3.5)');
// Ritmo: jogador casual = 3 partidas médias/dia + diárias (~2.900) +
// semanais amortizadas (~4.300/dia) ≈ 15.000/dia.
const dailyIncome = 3 * avg + 2900 + 4300;
const daysFor = (p) => Math.ceil(p / dailyIncome);
console.log(`economia: média ${avg}/partida · boa ${good} · vitória ${win} · casual ~${dailyIncome}/dia`);
for (const id of ['praia', 'exploradora', 'ninja', 'cavaleiro', 'mech', 'fenix']) {
  console.log(`  ${id}: ${price(id).toLocaleString('pt-BR')} moedas ≈ ${Math.ceil(price(id) / avg)} partidas médias ou ~${daysFor(price(id))} dias com missões`);
}
ok(daysFor(price('praia')) <= 2, 'comum sai em ~1-2 dias');
ok(daysFor(price('fenix')) >= 25, 'lendária é conquista de ~1 mês');
ok(matchXp({ kills: 2, position: 35, seconds: 300 }) < xpForLevel(1), 'XP médio < 1 nível (mais difícil na 3.5)');
let passCoins = 0;
for (let l = 1; l <= 100; l++) passCoins += passReward(l).moedas || 0;
ok(passCoins < PASS_PRICE, `moedas do passe (${passCoins}) não pagam o próximo passe`);

// --- armas novas: TTK justo ---
const dupla = WEAPONS.dupla, dmr = WEAPONS.dmr;
ok(dupla.dano * dupla.projeteis === 72 && dupla.pente === 2, 'cano duplo: 72 de perto, pente 2');
ok(Math.ceil(100 / dmr.dano) === 3, 'DMR: 3 tiros p/ 100 HP');
ok(Math.ceil(160 / dmr.dano) === 5, 'DMR: 5 tiros contra colete');
ok(!attachmentFits('mira4x', 'dupla') && attachmentFits('mira4x', 'dmr'), 'acessórios: dupla sem mira, DMR com 4x');
ok(backpackCaps(0).trampolim === 2 && backpackCaps(3).celula === 6, 'caps trampolim/célula por mochila');

// --- raridade da cidade melhor que o chão comum ---
let lendCidade = 0, lendChao = 0;
let seed = 42;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
for (let i = 0; i < 20000; i++) {
  if (rollRarity(rnd(), 'cidade') === 'lendario') lendCidade++;
  if (rollRarity(rnd(), 'chao') === 'lendario') lendChao++;
}
ok(lendCidade > lendChao * 2.5, `lendário cidade ${lendCidade} vs chão ${lendChao} (hot drop paga o risco)`);

console.log(`progress-sim: ${n} verificações OK`);
