import { RARITIES, rollRarity, effWeapon, attachmentFits, attachmentBetter, backpackCaps, roomFor, autoLootAccept, pingKindFor } from '../src/loot.js';
import { WEAPONS } from '../src/config.js';
const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
let n = 0; const ok = (c, m) => { assert(c, m); n++; };

// Distribuição de raridade no chão (Monte Carlo determinístico)
let seed = 123456789;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const counts = { comum: 0, raro: 0, epico: 0, lendario: 0 };
const N = 40000;
for (let i = 0; i < N; i++) counts[rollRarity(rnd(), 'chao')]++;
const pct = (k) => counts[k] / N * 100;
ok(pct('comum') > 59 && pct('comum') < 65, `comum ~62% (${pct('comum').toFixed(1)})`);
ok(pct('raro') > 21 && pct('raro') < 27, `raro ~24% (${pct('raro').toFixed(1)})`);
ok(pct('epico') > 10 && pct('epico') < 15.5, `épico ~12.8% (${pct('epico').toFixed(1)})`);
ok(pct('lendario') > 0.6 && pct('lendario') < 1.9, `lendário ~1.2% (${pct('lendario').toFixed(2)})`);
// Airdrop/boss puxam pra cima
ok(rollRarity(0.1, 'airdrop') === 'raro' && rollRarity(0.9, 'airdrop') === 'lendario', 'airdrop rarity');
ok(rollRarity(0.1, 'boss') === 'epico' && rollRarity(0.9, 'boss') === 'lendario', 'boss rarity');
ok(RARITIES.epico.feixe && RARITIES.lendario.feixe && !RARITIES.raro.feixe, 'beam only epic+');

// TTK: lendário não quebra o justo da 3.1 (rifle 9 -> 8 tiros; colete 14 -> 12)
const rifle = WEAPONS.rifle;
const shots = (dmg, hp) => Math.ceil(hp / dmg);
ok(shots(rifle.dano, 100) === 9, 'rifle comum 9 tiros');
ok(shots(effWeapon(rifle, { rarity: 'lendario', att: {} }).dano, 100) === 8, 'rifle lendário 8 tiros');
ok(shots(effWeapon(rifle, { rarity: 'lendario', att: {} }).dano, 160) === 12, 'rifle lendário vs colete 12');
ok(shots(effWeapon(rifle, { rarity: 'raro', att: {} }).dano, 100) === 9, 'rifle raro continua 9');

// Acessórios: efeito real e mensurável
const base = effWeapon(rifle, { rarity: 'comum', att: {} });
const loaded = effWeapon(rifle, { rarity: 'epico', att: { mira: 'mira4x', carregador: 'carregador', grip: 'grip', supressor: 'supressor', coronha: 'coronha' } });
ok(loaded.pente === Math.round(rifle.pente * 1.5), `carregador pente ${base.pente}->${loaded.pente}`);
ok(loaded.mira === 3.2 && loaded.mira > base.mira, 'mira 4x zoom');
ok(loaded.dispersao < base.dispersao * 0.66, 'grip+coronha dispersão -37%');
ok(loaded.recarga < base.recarga * 0.8, 'coronha recarga -22%');
ok(loaded.silenciosa === true && !base.silenciosa, 'supressor silenciosa');
ok(effWeapon(rifle, { att: { mira: 'reddot' } }).mira === Math.max(rifle.mira, 1.7), 'red dot não piora zoom da arma');
ok(!attachmentFits('mira4x', 'sub') && attachmentFits('mira4x', 'rifle'), 'mira4x só arma longa');
ok(!attachmentFits('supressor', 'escopeta') && attachmentFits('grip', 'escopeta'), 'escopeta sem supressor');
ok(attachmentBetter('mira4x', 'reddot') && !attachmentBetter('reddot', 'mira4x'), 'mira melhor substitui');

// Mochila: tetos sobem por nível e roomFor respeita
ok(backpackCaps(0).cura < backpackCaps(1).cura && backpackCaps(2).cura < backpackCaps(3).cura, 'caps sobem');
ok(roomFor(0, 'cura', 4) === 0 && roomFor(3, 'cura', 4) === 8, 'roomFor cura');
ok(roomFor(0, 'granada', 99) === 0 && roomFor(9, 'cura', 0) === backpackCaps(3).cura, 'roomFor clamp nível');

// Auto-loot
ok(autoLootAccept('tudo', { type: 'cura', rarity: 'comum', isUpgrade: false }), 'tudo pega comum');
ok(!autoLootAccept('melhor', { type: 'cura', rarity: 'comum', isUpgrade: false }), 'melhor ignora comum');
ok(autoLootAccept('melhor', { type: 'cura', rarity: 'raro', isUpgrade: false }), 'melhor pega raro+');
ok(autoLootAccept('melhor', { type: 'arma', rarity: 'comum', isUpgrade: true }), 'melhor pega upgrade');
ok(!autoLootAccept('manual', { type: 'cura', rarity: 'lendario', isUpgrade: false }), 'manual só upgrade');
ok(autoLootAccept('manual', { type: 'mochila', rarity: 'comum', isUpgrade: true }), 'manual pega mochila melhor');

// Ping contextual
ok(pingKindFor({ enemy: true, lootRarity: 'lendario' }) === 'inimigo', 'ping inimigo vence');
ok(pingKindFor({ lootRarity: 'epico' }) === 'loot', 'ping loot');
ok(pingKindFor({}) === 'ir', 'ping ir');

console.log(`loot ${n}/${n} OK · chão: comum ${pct('comum').toFixed(1)}% raro ${pct('raro').toFixed(1)}% épico ${pct('epico').toFixed(1)}% lendário ${pct('lendario').toFixed(2)}%`);
