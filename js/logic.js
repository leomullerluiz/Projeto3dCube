// =============================================================
//  LÓGICA PURA DO JOGO  (não depende de three.js nem do DOM)
//
//  Esta é a parte que deve ser portada para a Unity (C#).
//  A camada visual só LÊ o estado daqui e REAGE aos eventos.
//
//  Modelo:
//   - O núcleo cinza fica na origem (0,0,0).
//   - Existem 6 "trilhos" (lanes) fixos no MUNDO: +X, -X, +Y, -Y, +Z, -Z.
//   - Cada lado do núcleo guarda uma PILHA de cubos (stacks[lane]).
//     O cubo k da pilha (0 = encostado no núcleo) fica na posição lane.v * (k + 1).
//   - Cubos "incoming" andam pelos trilhos em direção ao núcleo.
//   - Girar o núcleo = PERMUTAR as pilhas entre os 6 lados.
// =============================================================

import { CONFIG } from './config.js';

export const GRAY = -1; // "cor" do cubo cinza raro

export const LANES = [
  { name: '+X', v: [ 1,  0,  0] },
  { name: '-X', v: [-1,  0,  0] },
  { name: '+Y', v: [ 0,  1,  0] },
  { name: '-Y', v: [ 0, -1,  0] },
  { name: '+Z', v: [ 0,  0,  1] },
  { name: '-Z', v: [ 0,  0, -1] },
];

/** Gira um vetor inteiro 90° em torno de um eixo (regra da mão direita). s = +1 ou -1 */
export function rotateVec(v, axis, s) {
  const [x, y, z] = v;
  switch (axis) {
    case 'x': return [x, -s * z, s * y];
    case 'y': return [s * z, y, -s * x];
    case 'z': return [-s * y, s * x, z];
  }
  throw new Error('eixo inválido: ' + axis);
}

export function laneIndexOf(v) {
  return LANES.findIndex(l => l.v[0] === v[0] && l.v[1] === v[1] && l.v[2] === v[2]);
}

/** perm[i] = para qual lado vai a pilha que estava no lado i */
export function rotationPermutation(axis, s) {
  return LANES.map(l => laneIndexOf(rotateVec(l.v, axis, s)));
}

/** RNG determinístico (mulberry32) — mesma seed = mesma partida */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class CubeGame {
  constructor(config = {}) {
    this.cfg = { ...CONFIG, ...config };
    this.reset();
  }

  reset(seed) {
    const s = seed ?? this.cfg.seed ?? ((Math.random() * 2 ** 32) >>> 0);
    this.seed = s;
    this.rng = makeRng(s);

    this.stacks = LANES.map(() => []); // stacks[lane] = [{id, color}, ...] (índice 0 encostado no núcleo)
    this.incoming = [];                // [{id, color, lane, dist, speed}]
    this.score = 0;
    this.combo = 0;                    // explosões seguidas sem "errar"
    this.matches = 0;                  // total de explosões
    this.level = 1;
    this.time = 0;
    this.status = 'playing';           // 'playing' | 'won' | 'lost'
    this.nextId = 1;
    this.spawnTimer = 1.0;
    this.spawnsSinceGray = 0;
    this.grayUnlocked = false;
    this.forceGray = false;
    this.events = [];
  }

  // ---------------- valores derivados da dificuldade ----------------
  get speed() {
    return this.cfg.baseSpeed * (1 + this.cfg.speedPerLevel * (this.level - 1));
  }
  get spawnInterval() {
    const c = this.cfg;
    return Math.max(c.minSpawnInterval, c.baseSpawnInterval * Math.pow(c.spawnIntervalMult, this.level - 1));
  }
  get colorCount() {
    let n = 1;
    for (const step of this.cfg.colorsByLevel) if (this.level >= step.level) n = step.colors;
    return n;
  }
  get grayChance() {
    if (!this.grayUnlocked) return 0;
    const c = this.cfg;
    return Math.min(c.grayChanceMax, c.grayChance + c.grayChancePerLevel * (this.level - 1));
  }

  emit(e) { this.events.push(e); }
  /** Devolve e limpa os eventos gerados desde a última chamada */
  flush() { const e = this.events; this.events = []; return e; }

  // ---------------- AÇÃO DO JOGADOR ----------------
  /** Gira o núcleo (e tudo grudado nele) 90° em torno de 'x' | 'y' | 'z'. */
  rotate(axis, sign) {
    if (this.status !== 'playing') return null;
    const perm = rotationPermutation(axis, sign);
    const next = new Array(LANES.length);
    perm.forEach((to, from) => { next[to] = this.stacks[from]; });
    this.stacks = next;
    this.emit({ type: 'rotate', axis, sign, perm });
    // Obs.: se uma pilha alta girar para um trilho onde já há um cubo chegando,
    // o contato é resolvido no próximo update() (o cubo gruda no topo dela).
    return perm;
  }

  forceGrayNext() { this.forceGray = true; }

  // ---------------- LOOP PRINCIPAL ----------------
  update(dt) {
    if (this.status !== 'playing') return this.flush();
    this.time += dt;

    // 1) Nascimento de cubos
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      if (this.trySpawn()) {
        const j = this.cfg.spawnJitter;
        this.spawnTimer = this.spawnInterval * (1 + j * (this.rng() * 2 - 1));
      } else {
        this.spawnTimer = 0.25; // todos os trilhos ocupados: tenta de novo logo
      }
    }

    // 2) Movimento + contato
    for (const p of [...this.incoming]) {
      p.dist -= p.speed * dt;
      const contactDist = this.stacks[p.lane].length + 1; // onde o cubo vai encostar
      if (p.dist <= contactDist) {
        p.dist = contactDist;
        this.land(p);
        if (this.status !== 'playing') break;
      }
    }
    return this.flush();
  }

  trySpawn() {
    // um cubo por trilho por vez
    const free = [];
    for (let i = 0; i < LANES.length; i++) {
      if (!this.incoming.some(p => p.lane === i)) free.push(i);
    }
    if (free.length === 0) return false;
    const lane = free[Math.floor(this.rng() * free.length)];

    let color;
    const grayInFlight = this.incoming.some(p => p.color === GRAY);
    const wantGray = this.forceGray ||
      (this.grayUnlocked && !grayInFlight &&
        (this.rng() < this.grayChance || this.spawnsSinceGray >= this.cfg.grayPity));
    if (wantGray) {
      color = GRAY;
      this.spawnsSinceGray = 0;
      this.forceGray = false;
    } else {
      color = this.pickColor();
      this.spawnsSinceGray++;
    }

    const speed = this.speed * (color === GRAY ? this.cfg.graySpeedFactor : 1);
    const piece = { id: this.nextId++, color, lane, dist: this.cfg.spawnDistance, speed };
    this.incoming.push(piece);
    this.emit({ type: 'spawn', piece });
    return true;
  }

  pickColor() {
    const n = this.colorCount;
    if (this.rng() < this.cfg.helpfulColorChance) {
      // "ajuda": escolhe a cor do topo de alguma pilha (o jogador só precisa girar até ela)
      const tops = this.stacks
        .map(s => (s.length ? s[s.length - 1].color : null))
        .filter(c => c !== null && c !== GRAY && c < n);
      if (tops.length) return tops[Math.floor(this.rng() * tops.length)];
    }
    return Math.floor(this.rng() * n);
  }

  /** Cubo chegou no topo da pilha do seu trilho */
  land(p) {
    this.incoming.splice(this.incoming.indexOf(p), 1);
    const stack = this.stacks[p.lane];

    // ---- Cubo cinza raro ----
    if (p.color === GRAY) {
      if (stack.length === 0) {
        // encostou direto no núcleo: VITÓRIA
        this.score += this.cfg.winBonus;
        this.status = 'won';
        this.emit({ type: 'win', piece: p, lane: p.lane });
        return;
      }
      if (this.cfg.grayOnStack === 'stick') {
        stack.push({ id: p.id, color: GRAY }); // bloco morto: nunca combina
        this.combo = 0;
        this.emit({ type: 'stick', piece: p, lane: p.lane, index: stack.length - 1 });
        this.checkLose(p.lane);
      } else {
        this.emit({ type: 'grayLost', piece: p, lane: p.lane, height: stack.length });
      }
      return;
    }

    // ---- Cubo colorido: conta quantos cubos da MESMA cor estão em sequência no topo ----
    let run = 0;
    for (let k = stack.length - 1; k >= 0 && stack[k].color === p.color; k--) run++;

    if (run + 1 >= this.cfg.matchSize) {
      // EXPLOSÃO
      const removed = stack.splice(stack.length - run, run);
      const cubes = run + 1;
      const mult = 1 + this.cfg.comboStep * Math.min(this.combo, this.cfg.comboMax);
      const points = Math.round(this.cfg.pointsPerCube * cubes * this.level * mult);
      this.score += points;
      this.combo++;
      this.matches++;
      this.emit({ type: 'match', piece: p, lane: p.lane, removed, points, combo: this.combo, mult });

      const newLevel = 1 + Math.floor(this.matches / this.cfg.matchesPerLevel);
      if (newLevel > this.level) {
        this.level = newLevel;
        this.emit({ type: 'levelUp', level: newLevel, colors: this.colorCount });
      }
      if (!this.grayUnlocked && this.matches >= this.cfg.grayUnlockMatches) {
        this.grayUnlocked = true;
        this.emit({ type: 'grayUnlocked' });
      }
    } else {
      // GRUDA
      stack.push({ id: p.id, color: p.color });
      this.combo = 0;
      this.emit({ type: 'stick', piece: p, lane: p.lane, index: stack.length - 1 });
      this.checkLose(p.lane);
    }
  }

  checkLose(lane) {
    if (this.stacks[lane].length >= this.cfg.maxStack) {
      this.status = 'lost';
      this.emit({ type: 'lose', lane });
    }
  }

  /** Cópia simples do estado (útil para debug / testes / salvar) */
  snapshot() {
    return {
      stacks: this.stacks.map(s => s.map(c => c.color)),
      incoming: this.incoming.map(p => ({ lane: p.lane, color: p.color, dist: +p.dist.toFixed(2) })),
      score: this.score, level: this.level, combo: this.combo, matches: this.matches, status: this.status,
    };
  }
}
