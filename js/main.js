// =============================================================
//  COLA: loop do jogo, HUD, telas e painel de debug
// =============================================================

import { CubeGame, LANES, GRAY } from './logic.js';
import { CONFIG, COLORS, GRAY_STYLE } from './config.js';
import { GameView } from './renderer.js';
import { SwipeInput } from './input.js';

const $ = id => document.getElementById(id);
const CFG_KEY = 'cube3d.cfg';
const BEST_KEY = 'cube3d.best';

// ---------- configuração (padrões + ajustes salvos no painel) ----------
function loadOverrides() {
  try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; }
}
let overrides = loadOverrides();

const game = new CubeGame(overrides);
const view = new GameView($('stage'), $('fx'));
view.setConfig(game.cfg);

// acesso pelo console do navegador para depurar: __cube.game.snapshot(), __cube.game.forceGrayNext() ...
window.__cube = { game, view };

let mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'over'
let best = +localStorage.getItem(BEST_KEY) || 0;

const input = new SwipeInput($('stage'), view, (axis, sign) => {
  if (mode !== 'playing') return;
  game.rotate(axis, sign);
  handleEvents(game.flush());
  $('hint').classList.add('faded');
});
input.bindKeyboard(e => {
  if (e.key === ' ' || e.key === 'Escape' || e.key === 'p') {
    e.preventDefault();
    if (mode === 'playing') pause(); else if (mode === 'paused') resume(); else if (mode === 'menu' || mode === 'over') start();
    return true;
  }
  return mode !== 'playing';
});

// ---------- loop ----------
let last = performance.now();
let debugTimer = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (mode === 'playing') handleEvents(game.update(dt));
  view.update(dt, game);
  updateHUD();
  debugTimer -= dt;
  if (debugTimer <= 0 && !$('debug').classList.contains('hidden')) { renderDebug(); debugTimer = 0.1; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- eventos da lógica -> visual + HUD ----------
const DIR_WORDS = { '↑': 'de cima', '↓': 'de baixo', '↗': 'do alto à direita', '↖': 'do alto à esquerda',
  '↘': 'de baixo à direita', '↙': 'de baixo à esquerda', '→': 'da direita', '←': 'da esquerda' };

function handleEvents(events) {
  for (const e of events) {
    view.handle(e, game);
    switch (e.type) {
      case 'spawn':
        if (e.piece.color === GRAY) {
          const arrow = view.laneArrow(e.piece.lane);
          const free = game.stacks[e.piece.lane].length === 0;
          banner(`★ Cubo cinza vindo ${DIR_WORDS[arrow] || ''} ${arrow}<br><small>${free ? 'Esse lado está livre — não deixe nada grudar!' : 'Esvazie esse lado (ou gire um lado vazio para lá)!'}</small>`, 'gray', 3200);
        }
        break;
      case 'match':
        vibrate(12);
        break;
      case 'levelUp':
        banner(`Nível ${e.level}` + (e.colors > prevColors ? `<br><small>Nova cor liberada!</small>` : ''), 'level', 1800);
        prevColors = e.colors;
        break;
      case 'grayUnlocked':
        banner('Cubos cinza liberados!<br><small>Faça um tocar o núcleo para vencer</small>', 'gray', 2600);
        break;
      case 'grayLost':
        vibrate([30, 40, 30]);
        break;
      case 'win':
        mode = 'over';
        vibrate([40, 60, 120]);
        saveBest();
        setTimeout(() => showEnd(true), 1300);
        break;
      case 'lose':
        mode = 'over';
        vibrate(250);
        saveBest();
        setTimeout(() => showEnd(false, e.lane), 1300);
        break;
    }
  }
}
let prevColors = game.colorCount;

// ---------- HUD ----------
function updateHUD() {
  $('score').textContent = game.score;
  $('level').textContent = game.level;
  $('best').textContent = Math.max(best, game.score);
  $('combo').textContent = game.combo > 1 ? `Combo x${(1 + game.cfg.comboStep * Math.min(game.combo, game.cfg.comboMax)).toFixed(1)}` : '';
  const left = Math.max(0, game.cfg.grayUnlockMatches - game.matches);
  $('grayStatus').innerHTML = game.grayUnlocked
    ? '<span class="gray-dot"></span> cinza liberado'
    : `<span class="gray-dot off"></span> cinza em ${left} explos${left === 1 ? 'ão' : 'ões'}`;
}

let bannerTimer = null;
function banner(html, kind, ms) {
  const b = $('banner');
  b.innerHTML = html;
  b.className = 'banner show ' + (kind || '');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.className = 'banner ' + (kind || ''); }, ms);
}

function vibrate(p) { try { navigator.vibrate?.(p); } catch {} }
function saveBest() {
  if (game.score > best) { best = game.score; localStorage.setItem(BEST_KEY, String(best)); }
}

// ---------- telas ----------
function swatch(css, shape) { return `<span class="sw" style="--c:${css}" data-shape="${shape}"></span>`; }

function showOverlay(html) {
  $('overlay').innerHTML = `<div class="card">${html}</div>`;
  $('overlay').classList.remove('hidden');
}
function hideOverlay() { $('overlay').classList.add('hidden'); }

function showMenu() {
  mode = 'menu';
  const c = game.cfg;
  showOverlay(`
    <h1>3D <span>Cube</span></h1>
    <p class="sub">protótipo de mecânica</p>
    <ul class="rules">
      <li><b>Cubos coloridos</b> vêm das 6 direções e grudam no núcleo cinza.</li>
      <li><b>Deslize</b> para girar o núcleo e escolher em qual lado cada cubo vai grudar.
        <div class="gest"><span>↔ gira no eixo vertical</span><span>↕ do lado direito/esquerdo rola aquela face</span></div></li>
      <li><b>${c.matchSize} da mesma cor</b> se encostando <b>explodem</b> e dão pontos. Explosões seguidas = combo.</li>
      <li>Se um lado acumular <b>${c.maxStack} cubos</b> (o cubo vermelho fantasma), você <b>perde</b>.</li>
      <li>Raramente surge um <b>cubo cinza ${swatch(GRAY_STYLE.css, 'star')}</b>: se ele tocar o núcleo num lado <b>vazio</b>, você <b>vence!</b></li>
    </ul>
    <button class="btn primary" id="btnStart">Jogar</button>
    <p class="keys">Desktop: arraste com o mouse ou use ← → (gira), ↑ ↓ (face direita), W S (face esquerda), espaço (pausa)</p>
  `);
  $('btnStart').onclick = start;
}

function showEnd(won, lane) {
  const isBest = game.score >= best && game.score > 0;
  showOverlay(won ? `
      <h1 class="win">Você venceu!</h1>
      <p>O cubo cinza alcançou o núcleo.</p>
      <p class="big">${game.score} <small>pontos</small></p>
      ${isBest ? '<p class="tag">Novo recorde!</p>' : ''}
      <p class="small">Nível ${game.level} · ${game.matches} explosões · ${Math.round(game.time)}s</p>
      <button class="btn primary" id="btnAgain">Jogar de novo</button>
    ` : `
      <h1 class="lose">Fim de jogo</h1>
      <p>O lado ${view.laneArrow(lane)} (${LANES[lane].name}) acumulou ${game.cfg.maxStack} cubos.</p>
      <p class="big">${game.score} <small>pontos</small></p>
      ${isBest ? '<p class="tag">Novo recorde!</p>' : ''}
      <p class="small">Nível ${game.level} · ${game.matches} explosões · ${Math.round(game.time)}s</p>
      <button class="btn primary" id="btnAgain">Tentar de novo</button>
    `);
  $('btnAgain').onclick = start;
}

function start() {
  game.cfg = { ...CONFIG, ...overrides };
  game.reset();
  prevColors = game.colorCount;
  view.reset();
  view.setConfig(game.cfg);
  hideOverlay();
  $('hint').classList.remove('faded');
  mode = 'playing';
  last = performance.now();
}

function pause() {
  if (mode !== 'playing') return;
  mode = 'paused';
  showOverlay(`<h1>Pausado</h1>
    <button class="btn primary" id="btnResume">Continuar</button>
    <button class="btn" id="btnRestart">Reiniciar</button>
    <button class="btn" id="btnMenu">Regras</button>`);
  $('btnResume').onclick = resume;
  $('btnRestart').onclick = start;
  $('btnMenu').onclick = showMenu;
}
function resume() { hideOverlay(); mode = 'playing'; last = performance.now(); }

$('btnPause').onclick = () => (mode === 'playing' ? pause() : mode === 'paused' ? resume() : null);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ---------- painel de debug: estado lógico + ajuste de parâmetros ----------
$('btnDebug').onclick = () => {
  $('debug').classList.toggle('hidden');
  renderDebug();
};
$('btnForceGray').onclick = () => { game.forceGrayNext(); game.spawnTimer = Math.min(game.spawnTimer, 0.1); };

function cubeChip(color) {
  if (color === GRAY) return swatch(GRAY_STYLE.css, 'star');
  return swatch(COLORS[color].css, COLORS[color].shape);
}

function renderDebug() {
  const rows = LANES.map((l, i) => {
    const stack = game.stacks[i];
    const inc = game.incoming.find(p => p.lane === i);
    const danger = stack.length >= game.cfg.maxStack - 1 ? ' danger' : '';
    const cells = [];
    for (let k = 0; k < game.cfg.maxStack; k++) {
      cells.push(stack[k] ? cubeChip(stack[k].color) : '<span class="sw empty"></span>');
    }
    return `<div class="drow${danger}">
      <span class="dlane">${view.laneArrow(i)} ${l.name}</span>
      <span class="dcore"></span>${cells.join('')}
      <span class="dinc">${inc ? `◀ ${cubeChip(inc.color)} ${inc.dist.toFixed(1)}` : ''}</span>
    </div>`;
  }).join('');
  const g = game;
  $('dbgState').innerHTML = rows + `
    <div class="dstats">
      vel ${g.speed.toFixed(2)} cél/s · intervalo ${g.spawnInterval.toFixed(2)}s · cores ${g.colorCount}<br>
      chance cinza ${(g.grayChance * 100).toFixed(0)}% · sem cinza há ${g.spawnsSinceGray}/${g.cfg.grayPity} · seed ${g.seed}
    </div>`;
}

const TUNABLES = [
  ['baseSpeed', 'Velocidade inicial', 0.1],
  ['baseSpawnInterval', 'Intervalo de nascimento (s)', 0.1],
  ['spawnDistance', 'Distância de nascimento', 1],
  ['maxStack', 'Limite por lado (derrota)', 1],
  ['matchSize', 'Cubos iguais p/ explodir', 1],
  ['matchesPerLevel', 'Explosões por nível', 1],
  ['helpfulColorChance', 'Chance de cor "útil" (0-1)', 0.05],
  ['grayUnlockMatches', 'Explosões p/ liberar cinza', 1],
  ['grayChance', 'Chance de cinza (0-1)', 0.01],
  ['grayPity', 'Cinza garantido após N', 1],
  ['graySpeedFactor', 'Velocidade do cinza (x)', 0.05],
];

function renderSettings() {
  const cfg = { ...CONFIG, ...overrides };
  $('dbgSettings').innerHTML = TUNABLES.map(([k, label, step]) =>
    `<label><span>${label}</span><input type="number" step="${step}" data-k="${k}" value="${cfg[k]}"></label>`).join('') +
    `<label><span>Cinza em lado ocupado</span><select data-k="grayOnStack">
      <option value="shatter"${cfg.grayOnStack === 'shatter' ? ' selected' : ''}>se perde</option>
      <option value="stick"${cfg.grayOnStack === 'stick' ? ' selected' : ''}>gruda (bloco morto)</option>
    </select></label>`;
}
renderSettings();

$('btnApply').onclick = () => {
  const next = {};
  for (const el of $('dbgSettings').querySelectorAll('[data-k]')) {
    const k = el.dataset.k;
    const v = el.tagName === 'SELECT' ? el.value : parseFloat(el.value);
    if (v !== CONFIG[k] && !(typeof v === 'number' && isNaN(v))) next[k] = v;
  }
  overrides = next;
  localStorage.setItem(CFG_KEY, JSON.stringify(overrides));
  start();
};
$('btnDefaults').onclick = () => {
  overrides = {};
  localStorage.removeItem(CFG_KEY);
  renderSettings();
  start();
};

showMenu();
