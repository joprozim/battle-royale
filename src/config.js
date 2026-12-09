// Balanceamento central do Ilha Laranja — 3.1: bots pros que lootam e
// lutam, TTK justo (ninguém derrete), zona/água sem dano absurdo e
// ritmo de partida de 8–12 min (src/pacing.js).
export const MAP_SIZE = 1700;         // ilha jogável de 1700 x 1700 m (2.5)
export const MAP_RADIUS = 795;        // limite de movimento a partir do centro
export const BOT_COUNT = 99;
// 3.4: Nova Laranja — cidade gigante (hot drop) no quadrante nordeste,
// combinando com as avenidas centrais. Retângulo usado p/ loot melhor,
// bots pousando lá, minimapa, áudio ambiente e missão da cidade.
export const CITY = { nome: 'Nova Laranja', x: 215, z: -165, minX: 80, maxX: 350, minZ: -280, maxZ: -50, r: 165 };
export const inCity = (x, z, pad = 0) =>
  x > CITY.minX - pad && x < CITY.maxX + pad && z > CITY.minZ - pad && z < CITY.maxZ + pad;          // 99 bots + você = 100 jogadores
export const PLAYER_HP = 100;
export const HEADSHOT_MULT = 1.45; // 3.1: era 1.8 (headshot derretia)
export const VEST_SHIELD = 60;     // colete: vida efetiva 160 com colete
// Água rasa da praia só desacelera; NÃO dá dano (quem mata fora da ilha
// é a zona). 3.1 deixa isso explícito e revisa o DPS da zona abaixo.
export const WATER_SLOW_MULT = 0.62;

// 1.4: TODAS as armas são automáticas — segurar o botão de atirar (ou o
// clique) dispara continuamente, respeitando cadência, pente e recarga.
// Pistola, escopeta, besta e sniper são automáticas lentas pelo balanceamento.
// cor = cor do tracer; icone aparece no nome da arma na HUD.
export const WEAPONS = {
  pistola:  { nome: 'Pistola',           icone: '🔫', dano: 11, cadencia: 0.21, pente: 12, recarga: 0.95, dispersao: 0.011, alcance: 100,  automatica: true, nivel: 1, cor: 0xffe28a, mira: 1.35 },
  leve:     { nome: 'Metralhadora leve', icone: '🔥', dano: 7,  cadencia: 0.09, pente: 30, recarga: 1.45, dispersao: 0.030, alcance: 75,  automatica: true, nivel: 2, cor: 0xffc46b, mira: 1.5 },
  sub:      { nome: 'Submetralhadora',   icone: '💨', dano: 6,  cadencia: 0.065,pente: 36, recarga: 1.35, dispersao: 0.038, alcance: 62,  automatica: true, nivel: 2, cor: 0xffe28a, mira: 1.45 },
  rifle:    { nome: 'Rifle automático',  icone: '🎯', dano: 12, cadencia: 0.16, pente: 24, recarga: 1.65, dispersao: 0.016, alcance: 140, automatica: true, nivel: 3, cor: 0xffd23f, mira: 1.9 },
  escopeta: { nome: 'Escopeta',          icone: '💥', dano: 7,  cadencia: 0.78, pente: 6,  recarga: 2.0, dispersao: 0.052, alcance: 44,  automatica: true, nivel: 2, cor: 0xffb37a, projeteis: 6, mira: 1.4 },
  sniper:   { nome: 'Sniper',            icone: '🔭', dano: 52, cadencia: 1.35, pente: 5,  recarga: 2.4, dispersao: 0.002, alcance: 230, automatica: true, nivel: 4, cor: 0xbfe9ff, mira: 3.4 },
  // Novas armas da 1.4
  pesado:   { nome: 'Fuzil Pesado',      icone: '🦏', dano: 19, cadencia: 0.24, pente: 20, recarga: 1.85, dispersao: 0.014, alcance: 165, automatica: true, nivel: 3, cor: 0xff9a3d, mira: 2.1 },
  besta:    { nome: 'Besta Silenciosa',  icone: '🏹', dano: 42, cadencia: 0.75, pente: 6,  recarga: 1.7, dispersao: 0.003, alcance: 135, automatica: true, nivel: 3, cor: 0xd8f7c3, silenciosa: true, mira: 2.4 },
  granadas: { nome: 'Lança-Granadas',    icone: '🧨', dano: 32, cadencia: 1.1, pente: 4,  recarga: 2.6, dispersao: 0.019, alcance: 100,  automatica: true, nivel: 4, cor: 0xff6b4a, explosivo: { raio: 6 }, mira: 1.5 },
  // Novas armas da 2.1
  giratoria:{ nome: 'Giratória',         icone: '🌀', dano: 4,  cadencia: 0.045, pente: 80, recarga: 2.9, dispersao: 0.040, alcance: 80,  automatica: true, nivel: 3, cor: 0xff8a5c, mira: 1.45 },
  plasma:   { nome: 'Rifle de Plasma',   icone: '⚡', dano: 23, cadencia: 0.30, pente: 16, recarga: 1.95, dispersao: 0.006, alcance: 175, automatica: true, nivel: 4, cor: 0x21e6ff, mira: 2.3 },
  // 3.4: armas novas com identidade própria, TTK justo mantido.
  // Cano duplo: 8 projéteis x 9 = 72 de perto (2 tiros p/ matar, pente de
  // só 2 e recarga longa punem o erro); longe espalha e perde dano.
  dupla:    { nome: 'Escopeta Cano Duplo', icone: '🌋', dano: 9, cadencia: 0.95, pente: 2, recarga: 2.2, dispersao: 0.060, alcance: 38, automatica: true, nivel: 3, cor: 0xff6d00, projeteis: 8, mira: 1.35 },
  // DMR: semiautomática de precisão — 34/tiro (3 tiros, 2 com headshot+
  // corpo), cadência média e mira longa; perde de perto p/ automática.
  dmr:      { nome: 'DMR Tática',        icone: '🛰️', dano: 34, cadencia: 0.42, pente: 10, recarga: 1.9, dispersao: 0.004, alcance: 190, automatica: true, nivel: 3, cor: 0x8dff9a, mira: 2.6 },
  // 2.2: armas ULTRA MEGA RARAS de OURO — só dropam de boss (nunca no loot
  // comum nem no airdrop). Dano/cadência acima de qualquer arma normal.
  // 3.5 armas novas (TTK justo): sino = SMG natalina rápida de perto
  // (13 tiros, espalha); gelo = precisão de inverno (3 tiros, cadência
  // lenta); carabina = meio-termo rifle/pesado (7 tiros).
  sino:     { nome: 'Sino de Natal',     icone: '🔔', dano: 8,  cadencia: 0.075, pente: 32, recarga: 1.5, dispersao: 0.034, alcance: 65,  automatica: true, nivel: 3, cor: 0xffd23f, mira: 1.5 },
  gelo:     { nome: 'Rifle de Gelo',     icone: '❄️', dano: 36, cadencia: 0.50, pente: 8,  recarga: 2.0, dispersao: 0.004, alcance: 200, automatica: true, nivel: 4, cor: 0xbfefff, mira: 3.0 },
  carabina: { nome: 'Carabina Tática',   icone: '🎖️', dano: 16, cadencia: 0.21, pente: 18, recarga: 1.7, dispersao: 0.013, alcance: 155, automatica: true, nivel: 3, cor: 0xa8e063, mira: 2.2 },
  // 3.5 exclusiva do Papai Noel do Mal (nunca no loot comum).
  maldicao: { nome: 'Maldição de Natal', icone: '👹', dano: 24, cadencia: 0.16, pente: 30, recarga: 1.6, dispersao: 0.009, alcance: 170, automatica: true, nivel: 6, cor: 0xff2038, mira: 2.2, ouro: true },
  ourofuzil:  { nome: 'Fuzil de Ouro',   icone: '👑', dano: 20, cadencia: 0.11, pente: 36, recarga: 1.5, dispersao: 0.008, alcance: 175, automatica: true, nivel: 6, cor: 0xffd23f, mira: 2.2, ouro: true },
  ourosniper: { nome: 'Sniper de Ouro',  icone: '👑', dano: 82, cadencia: 1.05, pente: 6,  recarga: 2.2, dispersao: 0.0015, alcance: 280, automatica: true, nivel: 6, cor: 0xffe98a, mira: 4.0, ouro: true },
};

// 2.2: agachar — altura efetiva do corpo/hitbox e bônus de precisão.
export const CROUCH_HEIGHT = 1.10;   // 5.8: agachado (de pé: 1,80 m)
export const STAND_HEIGHT = 1.80; // 5.8: referência Free Fire (porta 2,05 m); casa com CHAR_SCALE em character.js
export const CROUCH_SPEED_MULT = 0.45;
export const CROUCH_SPREAD_MULT = 0.65; // 35% menos dispersão agachado

// 2.2: bosses (não contam nos 100 vivos; dropam arma de ouro).
export const BOSS_COUNT = 3;
export const BOSS_HP = 950;
export const BOSS_HEIGHT = 3.9; // boss mantém o tamanho (bem maior que o personagem de 1,80 m)

// Zona: espera -> encolhe até o raio, com dano por segundo fora dela.
// 3.1: tempos da 3.0 mantidos, mas DPS revisado (era 2/4/7/11/14/17):
// fora da zona dá tempo de reagir/curar/rotacionar, sem derreter.
export const ZONE_PHASES = [
  { espera: 90, encolhe: 60, raio: 520, dano: 1 },
  { espera: 70, encolhe: 50, raio: 325, dano: 2 },
  { espera: 55, encolhe: 40, raio: 185, dano: 3.5 },
  { espera: 42, encolhe: 32, raio: 90,  dano: 6 },
  { espera: 34, encolhe: 24, raio: 38,  dano: 8 },
  { espera: 9999, encolhe: 1, raio: 38, dano: 10 },
];

export const BOT_NAMES = [
  'Rafa', 'Bia', 'Leo', 'Mia', 'Gui', 'Ana', 'Pedro', 'Luna', 'Caio', 'Sofia',
  'Enzo', 'Valen', 'Theo', 'Alice', 'Davi', 'Helena', 'Miguel', 'Laura', 'Arthur',
  'Julia', 'Bernardo', 'Manu', 'Heitor', 'Isabela', 'Samuel', 'Lorena', 'Gael',
  'Antonella', 'Ravi', 'Maya', 'Noah', 'Eloah', 'Benicio', 'Ayla', 'Levi',
  'Cecilia', 'Otto', 'Antonia', 'Dante', 'Pietra', 'Kaique', 'Yasmin', 'Ruan',
  'Melissa', 'Igor', 'Taina', 'Vitor', 'Bruna', 'Felipe',
  'Diego', 'Camila', 'Renan', 'Larissa', 'Bruno', 'Aline', 'Caue', 'Mariana',
  'Thiago', 'Fernanda', 'Lucas', 'Beatriz', 'Gabriel', 'Amanda', 'Vinicius',
  'Juliana', 'Matheus', 'Carolina', 'Andre', 'Patricia', 'Rodrigo', 'Vanessa',
  'Gustavo', 'Tatiane', 'Leandro', 'Daniela', 'Fabio', 'Renata', 'Marcos',
  'Cristina', 'Alexandre', 'Simone', 'Eduardo', 'Monica', 'Ricardo', 'Adriana',
  'Fernando', 'Claudia', 'Paulo', 'Luciana', 'Roberto', 'Sandra', 'Carlos',
  'Marcia', 'Joao', 'Ana Paula', 'Victor Hugo', 'Maria Clara', 'Enzo Gabriel',
  'Alice Vitoria', 'Davi Lucas', 'Sophia',
];

export const BOT_COLORS = [
  0xe74c3c, 0x3498db, 0x9b59b6, 0x1abc9c, 0xf1c40f, 0xe67e22, 0xec87bf,
  0x2ecc71, 0x5d6d7e, 0xaf7ac5, 0x48c9b0, 0xf39c12, 0x2874a6, 0xc0392b,
  0x229954, 0x7d3c98, 0xb7950b, 0x117a65, 0x935116, 0x16a085, 0xd35400,
  0x8e44ad, 0x27ae60, 0x2980b9, 0xf39c12, 0xe91e63, 0x00bcd4, 0xff5722,
  0x795548, 0x607d8b, 0x3f51b5, 0x009688, 0xffc107, 0x9c27b0, 0x4caf50,
  0x2196f3, 0xff9800, 0x673ab7, 0x03a9f4, 0x8bc34a, 0xffeb3b, 0x00e676,
  0x651fff, 0x00bfa5, 0xff6d00, 0x304ffe, 0x64dd17, 0xaeea00, 0xff4081,
];
