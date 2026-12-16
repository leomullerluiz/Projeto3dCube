// =============================================================
//  CONFIGURAÇÃO DO JOGO
//  Todos os "números mágicos" ficam aqui para facilitar o ajuste
//  de game design (e, no futuro, virarem um ScriptableObject na Unity).
// =============================================================

export const CONFIG = {
  // ---------- Tabuleiro ----------
  spawnDistance: 8.5,       // distância (em células) do núcleo até onde os cubos nascem
  maxStack: 5,              // se um lado chegar a ESTE nº de cubos -> derrota
  matchSize: 2,             // quantos cubos iguais em sequência explodem (2 = regra inicial)

  // ---------- Dificuldade ----------
  baseSpeed: 1.4,           // velocidade dos cubos (células/segundo) no nível 1
  speedPerLevel: 0.12,      // +12% de velocidade por nível
  baseSpawnInterval: 2.4,   // segundos entre um nascimento e outro no nível 1
  spawnIntervalMult: 0.9,   // a cada nível o intervalo é multiplicado por isso
  minSpawnInterval: 0.75,   // intervalo mínimo
  spawnJitter: 0.3,         // variação aleatória do intervalo (+-30%)
  matchesPerLevel: 8,       // explosões necessárias para subir de nível
  colorsByLevel: [          // quantas cores existem a partir de cada nível
    { level: 1, colors: 3 },
    { level: 3, colors: 4 },
    { level: 5, colors: 5 },
  ],
  helpfulColorChance: 0.35, // chance do cubo sorteado ter a cor do topo de algum lado (deixa o jogo "justo")

  // ---------- Cubo cinza raro (condição de vitória) ----------
  grayUnlockMatches: 6,     // explosões necessárias antes de cinzas começarem a aparecer
  grayChance: 0.05,         // chance por nascimento (depois de liberado)
  grayChancePerLevel: 0.01, // + chance por nível
  grayChanceMax: 0.12,
  grayPity: 25,             // garante um cinza depois de N nascimentos sem cinza
  graySpeedFactor: 0.75,    // cinza vem mais devagar (dá tempo de esvaziar um lado)
  grayOnStack: 'shatter',   // se o cinza cair num lado ocupado: 'shatter' (se perde) | 'stick' (gruda como bloco morto)

  // ---------- Pontuação ----------
  pointsPerCube: 10,        // pontos por cubo explodido (x nível)
  comboStep: 0.5,           // cada explosão seguida soma +50% no multiplicador
  comboMax: 4,              // multiplicador máximo = 1 + comboStep * comboMax
  winBonus: 1000,

  seed: null,               // número = partida reproduzível; null = aleatória
};

// Cores jogáveis. "shape" é desenhado nas faces (ajuda daltônicos e a leitura rápida).
export const COLORS = [
  { name: 'Vermelho', css: '#ff4d5e', shape: 'circle' },
  { name: 'Azul',     css: '#3d8bff', shape: 'square' },
  { name: 'Amarelo',  css: '#ffc533', shape: 'triangle' },
  { name: 'Verde',    css: '#2fd37a', shape: 'diamond' },
  { name: 'Roxo',     css: '#b067ff', shape: 'plus' },
];

export const GRAY_STYLE = { name: 'Cinza raro', css: '#d4d9e1', shape: 'star' };
