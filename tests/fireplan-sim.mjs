import { firePlan, botFightCooldown } from '../src/pacing.js';
const assert=(c,m)=>{ if(!c){ console.error('FAIL',m); process.exit(1);} };
// longe: silencioso, sem tracer, pausa longa, rajada curta
let p=firePlan({distToPlayer:300, aggression:0.5});
assert(!p.audible && !p.tracer && p.soundGain===0,'far silent');
assert(p.burst[1]<=4 && p.pause[0]>=2.5,'far short burst long pause');
// meio: som baixo
p=firePlan({distToPlayer:120});
assert(p.audible && p.soundGain<=0.5 && p.pause[0]>=1.4,'mid quiet');
// perto do jogador: visível
p=firePlan({distToPlayer:50});
assert(p.audible && p.tracer && p.burst[1]>=9,'near normal');
// contra o jogador: normal mesmo longe
p=firePlan({distToPlayer:500, enemyIsPlayer:true});
assert(p.audible && p.tracer && p.pause[1]<=1.0,'vs player normal');
// agressivo atira antes que cauteloso (longe)
const calm=firePlan({distToPlayer:300, aggression:0.1}), aggr=firePlan({distToPlayer:300, aggression:0.9});
assert(aggr.pause[0]<calm.pause[0],'aggression shortens pause');
// 5.6: pausas bot-vs-bot maiores, som mais baixo (vs jogador intacto)
p=firePlan({distToPlayer:120});
assert(p.burst[1]<=4 && p.pause[0]>=2.4 && p.soundGain<=0.35,'mid 5.6 spaced/quiet');
p=firePlan({distToPlayer:50});
assert(p.pause[0]>=1.25 && p.soundGain<=0.7,'near 5.6 longer pause');
p=firePlan({distToPlayer:300});
assert(p.burst[1]<=3 && p.pause[0]>=3.5,'far 5.6 longer pause');
// 5.6 cooldown entre brigas bot-vs-bot: longe > meio > perto; final mínimo
const cdNear=botFightCooldown({distToPlayer:50, aggression:0.5, alive:80});
const cdMid=botFightCooldown({distToPlayer:120, aggression:0.5, alive:80});
const cdFar=botFightCooldown({distToPlayer:300, aggression:0.5, alive:80});
assert(cdNear<cdMid && cdMid<cdFar,'cooldown grows with distance');
assert(cdFar>=12 && cdFar<=16,'far cooldown ~14s');
assert(botFightCooldown({distToPlayer:300, aggression:0.5, alive:12})===1.5,'final alive minimal cooldown');
assert(botFightCooldown({distToPlayer:300, aggression:0.9, alive:80})<botFightCooldown({distToPlayer:300, aggression:0.1, alive:80}),'aggressive returns sooner');
console.log('firePlan 5/5 + 5.6 OK');
