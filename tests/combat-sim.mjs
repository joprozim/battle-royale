import { GRENADES, grenadeDamage, flashStrength, flashDuration, barrierHit, barrierTint, BARRIER_HP, slideSpeed, canSlide, SLIDE, vaultable, soundIndicator, hitmarkerKind } from '../src/combat.js';
const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
let n = 0; const ok = (c, m) => { assert(c, m); n++; };

// Frag: centro forte mas não insta-kill de 100 HP, borda fraca, fora zero
ok(grenadeDamage('frag', 0) === GRENADES.frag.dano && GRENADES.frag.dano < 100, 'frag center');
ok(grenadeDamage('frag', 3) < grenadeDamage('frag', 0), 'frag falloff');
ok(grenadeDamage('frag', GRENADES.frag.raio) > 0 && grenadeDamage('frag', GRENADES.frag.raio) < 12, 'frag edge weak');
ok(grenadeDamage('frag', GRENADES.frag.raio + 1) === 0, 'frag outside zero');
// Incendiária: DPS constante dentro, zero fora
ok(grenadeDamage('fire', 2) === 15 && grenadeDamage('fire', 99) === 0, 'fire dps');
// Flash: perto+olhando cega mais; de costas/longes quase nada
ok(flashStrength(3, 1) > 0.8, 'flash close facing');
ok(flashStrength(3, -1) < flashStrength(3, 1) * 0.4, 'flash back turned');
ok(flashStrength(30, 1) === 0 && flashDuration(0) === 0, 'flash far none');
ok(flashDuration(1) <= 3.2 && flashDuration(0.5) > 1, 'flash duration bounded');
// Placa: HP cai, destrói no zero, tinture de dano
let b = barrierHit({ hp: BARRIER_HP }, 60);
ok(b.hp === 120 && !b.destroyed && Math.abs(b.frac - 2 / 3) < 0.01, 'barrier hp');
b = barrierHit(b, 999);
ok(b.hp === 0 && b.destroyed, 'barrier destroyed');
ok(barrierTint(0.2).crack && !barrierTint(0.9).crack, 'barrier crack tint');
// Slide: rápido no início, decai; só correndo no chão
ok(slideSpeed(SLIDE.duracao) > 10 && slideSpeed(0) < 5, 'slide decay');
ok(canSlide({ running: true, moving: 1, grounded: true }), 'can slide');
ok(!canSlide({ running: false, moving: 1, grounded: true }), 'no slide walking');
ok(!canSlide({ running: true, moving: 1, grounded: false }), 'no slide airborne');
// Vault: cerca/caixa baixa sim; parede/placa alta não
ok(vaultable(1.28, 0, 0), 'vault fence');
ok(vaultable(0.8, 0, 0), 'vault bench');
ok(!vaultable(4.9, 0, 0), 'no vault house wall');
ok(!vaultable(1.9, 0, 0), 'no vault barrier plate');
ok(!vaultable(0.2, 0, 0), 'no vault curb');
// Som: frente/direita/trás e alcance por tipo
const front = soundIndicator({ dx: 0, dz: -40, camYaw: 0, kind: 'shot' });
ok(front && Math.abs(front.angle) < 0.01 && Math.abs(front.pan) < 0.01, 'sound front');
const right = soundIndicator({ dx: 40, dz: 0, camYaw: 0, kind: 'shot' });
ok(right && right.angle > 1.4 && right.pan > 0.9, 'sound right');
const back = soundIndicator({ dx: 0, dz: 40, camYaw: 0, kind: 'shot' });
ok(back && Math.abs(Math.abs(back.angle) - Math.PI) < 0.01, 'sound back');
ok(soundIndicator({ dx: 0, dz: -60, camYaw: 0, kind: 'step' }) === null, 'steps short range');
ok(soundIndicator({ dx: 0, dz: -200, camYaw: 0, kind: 'shot' }) === null, 'far shot no indicator');
// Hitmarker
ok(hitmarkerKind({ killed: true, headshot: true }) === 'kill', 'hitmarker kill wins');
ok(hitmarkerKind({ headshot: true }) === 'headshot', 'hitmarker headshot');
ok(hitmarkerKind({ barrier: true }) === 'barrier', 'hitmarker barrier');
ok(hitmarkerKind({}) === 'hit', 'hitmarker normal');
console.log(`combat ${n}/${n} OK`);
