// Balanceamento central do Ilha Laranja — versão 2.0 (melhoria gigante:
// 100 players, mapa muito maior, casas enteráveis, mira ADS, novos
// veículos e passe de batalha de 100 níveis).
export const MAP_SIZE = 1400;         // ilha jogável de 1400 x 1400 m (2.1)
export const MAP_RADIUS = 655;        // limite de movimento a partir do centro
export const BOT_COUNT = 99;          // 99 bots + você = 100 jogadores
export const PLAYER_HP = 100;

// 1.4: TODAS as armas são automáticas — segurar o botão de atirar (ou o
// clique) dispara continuamente, respeitando cadência, pente e recarga.
// Pistola, escopeta, besta e sniper são automáticas lentas pelo balanceamento.
// cor = cor do tracer; icone aparece no nome da arma na HUD.
export const WEAPONS = {
  pistola:  { nome: 'Pistola',           icone: '🔫', dano: 11, cadencia: 0.24, pente: 12, recarga: 1.1, dispersao: 0.012, alcance: 90,  automatica: true, nivel: 1, cor: 0xffe28a, mira: 1.35 },
  leve:     { nome: 'Metralhadora leve', icone: '🔥', dano: 7,  cadencia: 0.09, pente: 30, recarga: 1.6, dispersao: 0.030, alcance: 75,  automatica: true, nivel: 2, cor: 0xffc46b, mira: 1.5 },
  sub:      { nome: 'Submetralhadora',   icone: '💨', dano: 6,  cadencia: 0.065,pente: 36, recarga: 1.5, dispersao: 0.042, alcance: 55,  automatica: true, nivel: 2, cor: 0xffe28a, mira: 1.45 },
  rifle:    { nome: 'Rifle automático',  icone: '🎯', dano: 14, cadencia: 0.16, pente: 24, recarga: 1.8, dispersao: 0.016, alcance: 140, automatica: true, nivel: 3, cor: 0xffd23f, mira: 1.9 },
  escopeta: { nome: 'Escopeta',          icone: '💥', dano: 7,  cadencia: 0.85, pente: 6,  recarga: 2.2, dispersao: 0.055, alcance: 38,  automatica: true, nivel: 2, cor: 0xffb37a, projeteis: 6, mira: 1.4 },
  sniper:   { nome: 'Sniper',            icone: '🔭', dano: 55, cadencia: 1.45, pente: 5,  recarga: 2.6, dispersao: 0.002, alcance: 230, automatica: true, nivel: 4, cor: 0xbfe9ff, mira: 3.4 },
  // Novas armas da 1.4
  pesado:   { nome: 'Fuzil Pesado',      icone: '🦏', dano: 21, cadencia: 0.24, pente: 20, recarga: 2.0, dispersao: 0.014, alcance: 165, automatica: true, nivel: 3, cor: 0xff9a3d, mira: 2.1 },
  besta:    { nome: 'Besta Silenciosa',  icone: '🏹', dano: 42, cadencia: 0.85, pente: 6,  recarga: 1.9, dispersao: 0.003, alcance: 135, automatica: true, nivel: 3, cor: 0xd8f7c3, silenciosa: true, mira: 2.4 },
  granadas: { nome: 'Lança-Granadas',    icone: '🧨', dano: 34, cadencia: 1.15, pente: 4,  recarga: 2.8, dispersao: 0.020, alcance: 95,  automatica: true, nivel: 4, cor: 0xff6b4a, explosivo: { raio: 5.5 }, mira: 1.5 },
  // Novas armas da 2.1
  giratoria:{ nome: 'Giratória',         icone: '🌀', dano: 5,  cadencia: 0.05, pente: 80, recarga: 3.2, dispersao: 0.045, alcance: 80,  automatica: true, nivel: 3, cor: 0xff8a5c, mira: 1.45 },
  plasma:   { nome: 'Rifle de Plasma',   icone: '⚡', dano: 26, cadencia: 0.32, pente: 16, recarga: 2.1, dispersao: 0.006, alcance: 175, automatica: true, nivel: 4, cor: 0x21e6ff, mira: 2.3 },
};

// Zona: espera -> encolhe até o raio, com dano por segundo fora dela.
// Tempos maiores porque o mapa 1.0 é bem maior.
export const ZONE_PHASES = [
  { espera: 70, encolhe: 48, raio: 430, dano: 2 },
  { espera: 52, encolhe: 40, raio: 268, dano: 4 },
  { espera: 42, encolhe: 32, raio: 152, dano: 7 },
  { espera: 34, encolhe: 26, raio: 74,  dano: 11 },
  { espera: 28, encolhe: 20, raio: 32,  dano: 14 },
  { espera: 9999, encolhe: 1, raio: 32, dano: 17 },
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
