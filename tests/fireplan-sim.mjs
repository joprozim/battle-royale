import { firePlan } from '../src/pacing.js';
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
console.log('firePlan 5/5 OK');
