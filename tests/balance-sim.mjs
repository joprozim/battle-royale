// 3.1: TTK justo + zona/água. Números reais de src/config.js.
import { WEAPONS, PLAYER_HP, HEADSHOT_MULT, VEST_SHIELD, ZONE_PHASES } from '../src/config.js';
const shots = (dmg, hp) => Math.ceil(hp / dmg);
console.log('arma            dano  tiros s/colete  c/colete(160)  headshot');
for (const id of ['pistola','sub','leve','rifle','pesado','plasma','sniper','besta','ourofuzil','ourosniper']) {
  const w = WEAPONS[id];
  console.log(`${w.nome.padEnd(16)} ${String(w.dano).padStart(4)}  ${String(shots(w.dano, PLAYER_HP)).padStart(13)}  ${String(shots(w.dano, PLAYER_HP + VEST_SHIELD)).padStart(13)}  ${shots(w.dano * HEADSHOT_MULT, PLAYER_HP)}`);
}
console.log(`Headshot x${HEADSHOT_MULT} (era x1.8) · rifle: 7 tiros -> ${shots(WEAPONS.rifle.dano, PLAYER_HP)} (sem colete), 11 -> ${shots(WEAPONS.rifle.dano, PLAYER_HP + VEST_SHIELD)} (com colete)`);
console.log('Zona DPS por fase:', ZONE_PHASES.map((z) => z.dano).join(' / '), '(era 2/4/7/11/14/17)');
console.log('Água: 0 DPS (só a zona mata fora da ilha; praia não derrete ninguém)');
const ok = shots(WEAPONS.rifle.dano, PLAYER_HP) >= 8 && HEADSHOT_MULT <= 1.5 &&
  Math.max(...ZONE_PHASES.map((z) => z.dano)) <= 10 && WEAPONS.ourosniper.dano < PLAYER_HP;
console.log(ok ? 'TTK/zona OK' : 'TTK/zona FALHOU');
if (!ok) process.exitCode = 1;
