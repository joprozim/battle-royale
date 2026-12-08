// 3.5: evento de Natal + passe mais difícil (curva/migração) + armas/skins.
// Rodar: node tests/natal-sim.mjs
import assert from 'node:assert';
import {
  loadNatal, saveNatal, addPresents, canClaimEventSkin, claimEventSkin,
  rollSanta, santaGift, evilDrop, isSantaDay, PRESENT_GOAL, EVIL_CHANCE,
  EVIL_HP, EVIL_KITS_DROP, NATAL_KEY,
} from '../src/natal.js';
import { loadPass, savePass, passLevel, passProgress, xpForLevel, xpTotalForLevel, passReward, PASS_KEY } from '../src/pass.js';
import { SKINS, buyOrEquip } from '../src/shop.js';
import { WEAPONS } from '../src/config.js';

let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
const d8 = new Date(2026, 11, 8, 12);   // 08/12: antes do dia 20
const d20 = new Date(2026, 11, 20, 0, 1); // 20/12: libera
const dJan = new Date(2027, 0, 5, 12);  // janeiro: fora

// --- data: trava 20/12 ---
ok(!isSantaDay(d8) && isSantaDay(d20) && !isSantaDay(dJan), 'só libera 20/12+ em dezembro');
ok(isSantaDay(d8, true), '?natal=1 força o evento p/ teste');
ok(rollSanta(0.99, d8) === null && rollSanta(0.01, d8) === null, 'antes de 20/12 nenhum Noel aparece');
ok(rollSanta(0.01, d20) === 'mal' && rollSanta(0.99, d20) === 'bom', 'roll decide bom/mal');
let mal = 0;
for (let i = 0; i < 10000; i++) if (rollSanta(i / 10000, d20) === 'mal') mal++;
ok(Math.abs(mal / 10000 - EVIL_CHANCE) < 0.01, `chance do mal ~${EVIL_CHANCE * 100}% (${mal / 100}%)`);

// --- presentes: coleta antes do dia 20, resgate só depois ---
const st = loadNatal(storage);
ok(addPresents(st, 60) === 40 && st.presentes === 60, 'coleta 60, faltam 40');
ok(addPresents(st, 40) === 0 && st.presentes === PRESENT_GOAL, 'meta de 100 batida');
saveNatal(st, storage);
ok(loadNatal(storage).presentes === 100, 'presentes salvos no aparelho');
const shop = { moedas: 0, owned: ['laranja'], equipada: 'laranja' };
ok(!canClaimEventSkin(st, d8).ok && canClaimEventSkin(st, d8).motivo === 'antes-do-dia-20', '100 presentes mas 08/12: NÃO resgata');
ok(!claimEventSkin(st, shop, d8).ok && !shop.owned.includes('noel_lendario'), 'resgate bloqueado antes de 20/12');
const claim = claimEventSkin(st, shop, d20);
ok(claim.ok && shop.owned.includes('noel_lendario') && st.skinResgatada, '20/12 + 100 presentes: skin liberada');
ok(!claimEventSkin(st, shop, d20).ok, 'resgate é uma vez só');
const st2 = loadNatal({ getItem: () => null, setItem: () => {} });
ok(canClaimEventSkin(st2, d20).motivo === 'faltam-presentes', 'sem presentes não resgata nem dia 20');
void NATAL_KEY;

// --- Noel bom dá itens bons; do mal dropa 7 kits + arma exclusiva ---
const gift = santaGift();
ok(gift.weaponId === 'sino' && gift.rarity === 'lendario' && gift.kits >= 2 && gift.presentes === 3, 'presente do Noel bom');
const drop = evilDrop();
ok(drop.kits === 7 && EVIL_KITS_DROP === 7 && drop.weaponId === 'maldicao', 'do mal dropa 7 kits + Maldição');
ok(EVIL_HP >= 2000, `HP do mal ${EVIL_HP} (boss normal 950)`);

// --- armas novas: TTK justo ---
const shots = (id, hp = 100) => Math.ceil(hp / WEAPONS[id].dano);
ok(shots('sino') >= 10 && shots('carabina') === 7 && shots('gelo') === 3, 'TTK sino/carabina/gelo');
ok(WEAPONS.maldicao.dano < WEAPONS.ourofuzil.dano / WEAPONS.ourofuzil.cadencia * WEAPONS.maldicao.cadencia + 6, 'Maldição forte sem passar do ouro');

// --- skins novas: distintas, caras, evento não vende ---
const price = (id) => SKINS.find((s) => s.id === id)?.preco;
ok(price('elfo') === 95000 && price('boneco') === 160000 && price('rena') === 240000 && price('noel_mal') === 380000, 'escada de preços natalina');
const estilos = new Set(['elfo', 'boneco', 'rena', 'noel_mal', 'noel_lendario'].map((id) => SKINS.find((s) => s.id === id).estilo));
ok(estilos.size === 5, '5 silhuetas distintas (não recolor)');
const shop2 = { moedas: 9999999, owned: ['laranja'], equipada: 'laranja' };
ok(!buyOrEquip(shop2, 'noel_lendario').ok, 'skin do evento não compra na loja');

// --- passe: curva mais difícil + migração preservando nível ---
ok(xpForLevel(1) === 600 && xpForLevel(50) === 1825 && xpForLevel(99) === 3050, 'curva 600 +25/nível');
ok(xpTotalForLevel(100) > 350 * 99 * 4, `total p/ Nv.100 = ${xpTotalForLevel(100)} XP (antes 34.650)`);
const mem2 = new Map();
const storage2 = { getItem: (k) => mem2.get(k) ?? null, setItem: (k, v) => mem2.set(k, v) };
// Save antigo 3.4: nível 21 (20*350 + metade do próximo)
mem2.set(PASS_KEY, JSON.stringify({ owned: true, xp: 20 * 350 + 175, claimed: [10] }));
const migrated = loadPass(storage2);
ok(passLevel(migrated) === 21, `migração preserva nível 21 (veio ${passLevel(migrated)})`);
ok(migrated.owned && migrated.claimed.includes(10), 'passe comprado/resgates mantidos');
const prog = passProgress(migrated);
ok(prog.need === xpForLevel(21) && prog.into === Math.floor(0.5 * xpForLevel(21)), 'fração do progresso preservada');
savePass(migrated, storage2);
ok(passLevel(loadPass(storage2)) === 21, 'migração não reaplica (xp35)');
const maxed = loadPass({ getItem: () => JSON.stringify({ owned: true, xp: 99 * 350 + 9999, claimed: [] }), setItem: () => {} });
ok(passLevel(maxed) === 100, 'quem era 100 continua 100');
// Recompensas: 7 skins de marco + baús
const skinLevels = [];
for (let l = 1; l <= 100; l++) if (passReward(l).tipo === 'skin') skinLevels.push(l);
ok(skinLevels.join() === '10,25,35,50,70,85,100', `skins do passe nos níveis ${skinLevels}`);
ok(passReward(20).marco && passReward(20).moedas > 3000, 'baú de moedas na dezena');

console.log(`natal-sim: ${n} verificações OK · chance mal ${EVIL_CHANCE * 100}% · HP mal ${EVIL_HP} · XP total Nv.100 ${xpTotalForLevel(100)}`);
