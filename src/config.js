// Balanceamento central do Ilha Laranja (valores próprios do protótipo).
export const MAP_SIZE = 360;          // ilha jogável de 360 x 360 m
export const MAP_RADIUS = 172;        // limite de movimento a partir do centro
export const BOT_COUNT = 19;
export const PLAYER_HP = 100;

export const WEAPONS = {
  pistola:  { nome: 'Pistola',          dano: 10, cadencia: 0.32, pente: 12, recarga: 1.1, dispersao: 0.012, alcance: 90,  automatica: false, nivel: 1 },
  leve:     { nome: 'Metralhadora leve',dano: 7,  cadencia: 0.09, pente: 30, recarga: 1.6, dispersao: 0.030, alcance: 75,  automatica: true,  nivel: 2 },
  rifle:    { nome: 'Rifle automático', dano: 14, cadencia: 0.16, pente: 24, recarga: 1.8, dispersao: 0.016, alcance: 130, automatica: true,  nivel: 3 },
  escopeta: { nome: 'Escopeta',         dano: 7,  cadencia: 0.95, pente: 6,  recarga: 2.2, dispersao: 0.055, alcance: 38,  automatica: false, nivel: 2, projeteis: 6 },
};

// Zona: espera -> encolhe até o raio, com dano por segundo fora dela.
export const ZONE_PHASES = [
  { espera: 30, encolhe: 20, raio: 112, dano: 2 },
  { espera: 24, encolhe: 18, raio: 66,  dano: 4 },
  { espera: 20, encolhe: 15, raio: 32,  dano: 7 },
  { espera: 16, encolhe: 13, raio: 13,  dano: 11 },
  { espera: 9999, encolhe: 1, raio: 13, dano: 14 },
];

export const BOT_NAMES = [
  'Rafa', 'Bia', 'Leo', 'Mia', 'Gui', 'Ana', 'Pedro', 'Luna', 'Caio', 'Sofia',
  'Enzo', 'Valen', 'Theo', 'Alice', 'Davi', 'Helena', 'Miguel', 'Laura', 'Arthur',
];

export const BOT_COLORS = [
  0xe74c3c, 0x3498db, 0x9b59b6, 0x1abc9c, 0xf1c40f, 0xe67e22, 0xec87bf,
  0x2ecc71, 0x5d6d7e, 0xaf7ac5, 0x48c9b0, 0xf39c12, 0x2874a6, 0xc0392b,
  0x229954, 0x7d3c98, 0xb7950b, 0x117a65, 0x935116,
];
