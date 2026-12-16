// =============================================================
//  INPUT: swipe (toque/mouse) e teclado -> rotação do núcleo
//
//  Regras do gesto:
//   - Swipe HORIZONTAL  -> gira em torno do eixo vertical (Y)
//   - Swipe VERTICAL    -> "rola" a face que o dedo tocou:
//        começou à direita do núcleo  -> rola a face da direita
//        começou à esquerda do núcleo -> rola a face da esquerda
//   - Dá para encadear: arrastando mais, gira de novo (a cada ~64px).
//
//  O SENTIDO da rotação é calculado, não "chumbado": projetamos na
//  tela o movimento que um ponto da face faria com a rotação (+) e
//  comparamos com a direção do dedo. Assim funciona com qualquer câmera.
// =============================================================

import * as THREE from 'three';

const FIRST_THRESHOLD = 26;  // px para o primeiro giro
const NEXT_THRESHOLD = 64;   // px para giros encadeados no mesmo arrasto

export class SwipeInput {
  constructor(el, view, onRotate) {
    this.view = view;
    this.onRotate = onRotate;
    this.active = null;

    el.addEventListener('pointerdown', e => {
      this.active = { id: e.pointerId, sx: e.clientX, ox: e.clientX, oy: e.clientY, count: 0 };
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', e => {
      const a = this.active;
      if (!a || a.id !== e.pointerId) return;
      const dx = e.clientX - a.ox, dy = e.clientY - a.oy;
      if (Math.hypot(dx, dy) >= (a.count ? NEXT_THRESHOLD : FIRST_THRESHOLD)) {
        const rect = el.getBoundingClientRect();
        this.swipe(dx, dy, a.sx - rect.left);
        a.ox = e.clientX; a.oy = e.clientY; a.count++;
      }
    });
    const end = e => { if (this.active?.id === e.pointerId) this.active = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** dx, dy em pixels de tela (y para baixo). startX = x onde o dedo começou (px, relativo ao stage) */
  swipe(dx, dy, startX) {
    const { right, up, back } = this.view.screenBasis();
    const swipe = new THREE.Vector2(dx, -dy).normalize(); // y para cima

    // faces laterais visíveis (as que apontam para a câmera, sem contar topo/fundo)
    const sides = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
      .map(a => new THREE.Vector3(...a))
      .filter(n => n.dot(back) > 0)
      .sort((a, b) => b.dot(right) - a.dot(right)); // [direita, esquerda]

    let axisVec, point;
    if (Math.abs(dx) > Math.abs(dy) * 1.2) {
      axisVec = new THREE.Vector3(0, 1, 0);
      point = sides[0].clone().add(sides[1]); // aresta da frente
    } else {
      const coreX = this.view.coreScreen().x;
      const face = startX >= coreX ? sides[0] : sides[1];
      axisVec = new THREE.Vector3().crossVectors(face, new THREE.Vector3(0, 1, 0)); // eixo perpendicular à face e ao "cima"
      point = face;
    }

    // normaliza o eixo para x|y|z positivo
    const axis = Math.abs(axisVec.x) > 0.5 ? 'x' : Math.abs(axisVec.y) > 0.5 ? 'y' : 'z';
    const a = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);

    // velocidade de tela do ponto com rotação positiva: v = a × p
    const v = new THREE.Vector3().crossVectors(a, point);
    const sv = new THREE.Vector2(v.dot(right), v.dot(up));
    const sign = sv.dot(swipe) >= 0 ? 1 : -1;
    this.onRotate(axis, sign);
  }

  /** Atalhos de teclado (desktop): setas, WASD */
  bindKeyboard(onKey) {
    window.addEventListener('keydown', e => {
      if (onKey(e)) return;
      const cx = this.view.coreScreen().x;
      const R = cx + 50, L = cx - 50;
      const map = {
        ArrowLeft: [-1, 0, R], ArrowRight: [1, 0, R], a: [-1, 0, R], d: [1, 0, R],
        ArrowUp: [0, -1, R], ArrowDown: [0, 1, R],   // rola face da direita
        w: [0, -1, L], s: [0, 1, L],                   // rola face da esquerda
      };
      const k = map[e.key] || map[e.key.toLowerCase?.()];
      if (k) { e.preventDefault(); this.swipe(...k); }
    });
  }
}
