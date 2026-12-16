// =============================================================
//  CAMADA VISUAL (three.js)
//  Só desenha o estado da lógica e reage aos eventos dela.
//  Na Unity isso vira: prefabs + Transforms + partículas.
// =============================================================

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LANES, GRAY } from './logic.js';
import { COLORS, GRAY_STYLE } from './config.js';

const IDENTITY = new THREE.Quaternion();
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const laneVec = i => new THREE.Vector3(...LANES[i].v);

// HUD ocupa o topo e o rodapé da tela: a câmera centraliza o jogo na área livre
const HUD_TOP_PX = 84;
const HUD_BOTTOM_PX = 60;

// ---------- texturas desenhadas em canvas ----------
function drawShape(g, shape, cx, cy, r) {
  g.beginPath();
  switch (shape) {
    case 'circle': g.arc(cx, cy, r, 0, Math.PI * 2); break;
    case 'square': g.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7); break;
    case 'triangle':
      g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.95, cy + r * 0.75); g.lineTo(cx - r * 0.95, cy + r * 0.75); g.closePath(); break;
    case 'diamond':
      g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath(); break;
    case 'plus': {
      const t = r * 0.38;
      g.rect(cx - t, cy - r, t * 2, r * 2); g.rect(cx - r, cy - t, r * 2, t * 2); break;
    }
    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
        g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      g.closePath(); break;
  }
  g.fill();
}

function faceTexture(css, shape, { symbolColor = 'rgba(255,255,255,0.92)', socket = false } = {}) {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = css; g.fillRect(0, 0, S, S);
  const grd = g.createLinearGradient(0, 0, S, S);
  grd.addColorStop(0, 'rgba(255,255,255,0.28)'); grd.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  if (socket) {
    // núcleo: um "encaixe" escuro em cada face
    g.strokeStyle = 'rgba(30,34,44,0.55)'; g.lineWidth = 8;
    g.strokeRect(30, 30, S - 60, S - 60);
    g.fillStyle = 'rgba(30,34,44,0.25)'; g.fillRect(34, 34, S - 68, S - 68);
  }
  if (shape) { g.fillStyle = symbolColor; drawShape(g, shape, S / 2, S / 2, S * 0.26); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function haloTexture() {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.35, 'rgba(220,230,255,0.35)');
  grd.addColorStop(1, 'rgba(220,230,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class GameView {
  constructor(container, fxLayer) {
    this.container = container;
    this.fx = fxLayer;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Câmera ortográfica quase isométrica: os 6 trilhos viram uma "estrela" de 6 pontas na tela
    this.camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 200);
    this.camera.position.set(1, 0.82, 1).normalize().multiplyScalar(60);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.camBase = this.camera.position.clone();

    this.scene.add(new THREE.HemisphereLight(0xe4ecff, 0x2a2f48, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(4, 9, 6); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fa0ff, 0.6); fill.position.set(-6, -3, -4); this.scene.add(fill);

    // Grupo que representa o núcleo + tudo grudado nele (gira junto)
    this.cluster = new THREE.Group();
    this.scene.add(this.cluster);

    this.cubeGeo = new RoundedBoxGeometry(0.92, 0.92, 0.92, 3, 0.1);
    this.materials = COLORS.map(c => new THREE.MeshStandardMaterial({ map: faceTexture(c.css, c.shape), roughness: 0.45, metalness: 0.05 }));
    this.grayMat = new THREE.MeshStandardMaterial({
      map: faceTexture(GRAY_STYLE.css, GRAY_STYLE.shape, { symbolColor: 'rgba(70,76,92,0.9)' }),
      roughness: 0.25, metalness: 0.55, emissive: 0xffffff, emissiveIntensity: 0.2,
    });
    this.haloMat = new THREE.SpriteMaterial({ map: haloTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

    this.coreMat = new THREE.MeshStandardMaterial({
      map: faceTexture('#8e949e', null, { socket: true }), roughness: 0.5, metalness: 0.3, emissive: 0xffffff, emissiveIntensity: 0,
    });
    this.core = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 4, 0.12), this.coreMat);
    this.cluster.add(this.core);

    this.particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    this.particleMats = new Map();

    this.meshes = new Map();   // id do cubo -> Mesh
    this.particles = [];
    this.lanes = [];           // objetos visuais de cada trilho
    this.time = 0;
    this.shake = 0;
    this.coreFlash = 0;
    this.lostLane = -1;

    window.addEventListener('resize', () => this.fit());
  }

  // ---------------- montagem ----------------
  setConfig(cfg) {
    this.cfg = cfg;
    this.buildLanes();
    this.fit();
  }

  buildLanes() {
    for (const l of this.lanes) this.scene.remove(l.group);
    this.lanes = [];
    const { spawnDistance: D, maxStack: M } = this.cfg;
    for (let i = 0; i < LANES.length; i++) {
      const v = laneVec(i);
      const group = new THREE.Group();

      // trilho
      const len = D - 0.5;
      const size = new THREE.Vector3(
        Math.abs(v.x) * len || 0.05, Math.abs(v.y) * len || 0.05, Math.abs(v.z) * len || 0.05);
      const railMat = new THREE.MeshBasicMaterial({ color: 0x5d6b8f, transparent: true, opacity: 0.35, depthWrite: false });
      const rail = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), railMat);
      rail.position.copy(v).multiplyScalar(0.5 + len / 2);
      group.add(rail);

      // pontinhos marcando cada célula até o limite
      const dotMat = new THREE.MeshBasicMaterial({ color: 0x8a97bb, transparent: true, opacity: 0.5 });
      for (let k = 1; k < M; k++) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), dotMat);
        dot.position.copy(v).multiplyScalar(k);
        group.add(dot);
      }

      // "cubo fantasma" vermelho no limite: se um cubo chegar aqui, derrota
      const frameMat = new THREE.LineBasicMaterial({ color: 0xff4d5e, transparent: true, opacity: 0.3 });
      const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.96, 0.96, 0.96)), frameMat);
      frame.position.copy(v).multiplyScalar(M);
      group.add(frame);

      this.scene.add(group);
      this.lanes.push({ group, railMat, frameMat, frame, highlight: null });
    }
  }

  /** Ajusta o zoom da câmera para os 6 pontos de nascimento caberem na área livre da tela */
  fit() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h || !this.cfg) return;
    this.renderer.setSize(w, h);
    const aspect = w / h;
    const inv = this.camera.matrixWorldInverse;
    // Enquadra um pouco ANTES do ponto de nascimento: nos trilhos laterais o cubo
    // "entra" pela borda da tela. Em retrato isso aumenta bastante o tamanho do núcleo.
    const D = Math.max(this.cfg.maxStack + 1.5, this.cfg.spawnDistance - 0.8);
    let maxX = 0, maxY = 0;
    for (let i = 0; i < LANES.length; i++) {
      const p = laneVec(i).multiplyScalar(D).applyMatrix4(inv);
      maxX = Math.max(maxX, Math.abs(p.x));
      maxY = Math.max(maxY, Math.abs(p.y));
    }
    let halfW = maxX + 0.3;
    const usable = Math.max(0.4, 1 - (HUD_TOP_PX + HUD_BOTTOM_PX) / h);
    let halfH = (maxY + 0.6) / usable;
    if (halfW / halfH > aspect) halfH = halfW / aspect; else halfW = halfH * aspect;
    // desloca o centro para o meio da área livre (entre HUD de cima e de baixo)
    const shift = ((HUD_TOP_PX - HUD_BOTTOM_PX) / 2) * (2 * halfH / h);
    Object.assign(this.camera, { left: -halfW, right: halfW, top: halfH + shift, bottom: -halfH + shift });
    this.camera.updateProjectionMatrix();
  }

  reset() {
    for (const m of this.meshes.values()) m.parent?.remove(m);
    this.meshes.clear();
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
    this.cluster.quaternion.identity();
    this.fx.innerHTML = '';
    this.shake = 0; this.coreFlash = 0; this.lostLane = -1;
    for (const l of this.lanes) l.highlight = null;
  }

  // ---------------- eventos vindos da lógica ----------------
  handle(e, game) {
    switch (e.type) {
      case 'spawn': {
        const p = e.piece, gray = p.color === GRAY;
        const mesh = new THREE.Mesh(this.cubeGeo, gray ? this.grayMat : this.materials[p.color]);
        mesh.scale.setScalar(0.01);
        mesh.userData = { grow: 0, bounce: 0 };
        if (gray) {
          const halo = new THREE.Sprite(this.haloMat);
          halo.scale.setScalar(2.6);
          mesh.add(halo);
        }
        mesh.position.copy(laneVec(p.lane)).multiplyScalar(p.dist);
        this.scene.add(mesh);
        this.meshes.set(p.id, mesh);
        this.lanes[p.lane].highlight = gray ? 'gray' : p.color;
        break;
      }
      case 'stick': {
        const mesh = this.meshes.get(e.piece.id);
        if (!mesh) break;
        for (const c of [...mesh.children]) mesh.remove(c); // tira halo
        this.scene.remove(mesh);
        this.cluster.add(mesh);
        mesh.scale.setScalar(1);
        mesh.userData.bounce = 1;
        this.layout(game);
        this.lanes[e.lane].highlight = null;
        break;
      }
      case 'match': {
        const ids = [...e.removed.map(r => r.id), e.piece.id];
        const color = COLORS[e.piece.color].css;
        let last = null;
        for (const id of ids) {
          const m = this.meshes.get(id);
          if (!m) continue;
          last = m.getWorldPosition(new THREE.Vector3());
          this.burst(last, color, 14);
          m.parent?.remove(m);
          this.meshes.delete(id);
        }
        if (last) this.popup(last, `+${e.points}` + (e.combo > 1 ? ` <small>x${e.mult.toFixed(1)}</small>` : ''), color);
        this.lanes[e.lane].highlight = null;
        break;
      }
      case 'rotate': {
        // A lógica já trocou as pilhas de lado. Para a animação ficar contínua,
        // o grupo "volta" a rotação e depois desliza suavemente até a identidade.
        const q = new THREE.Quaternion().setFromAxisAngle(AXES[e.axis], e.sign * Math.PI / 2);
        this.cluster.quaternion.multiply(q.invert());
        this.layout(game);
        break;
      }
      case 'grayLost': {
        const m = this.meshes.get(e.piece.id);
        if (m) {
          const pos = m.getWorldPosition(new THREE.Vector3());
          this.burst(pos, GRAY_STYLE.css, 22);
          this.popup(pos, 'Cinza perdido!', '#d4d9e1');
          m.parent?.remove(m);
          this.meshes.delete(e.piece.id);
        }
        this.lanes[e.lane].highlight = null;
        break;
      }
      case 'win': {
        const m = this.meshes.get(e.piece.id);
        if (m) {
          const pos = m.getWorldPosition(new THREE.Vector3());
          this.burst(pos, '#ffffff', 40);
          m.parent?.remove(m);
          this.meshes.delete(e.piece.id);
        }
        this.coreFlash = 1;
        // explode tudo que estava grudado, em cascata
        let delay = 0;
        for (const [id, mesh] of this.meshes) {
          if (mesh.parent !== this.cluster) continue;
          setTimeout(() => {
            if (!mesh.parent) return;
            this.burst(mesh.getWorldPosition(new THREE.Vector3()), '#ffffff', 8);
            mesh.parent.remove(mesh);
            this.meshes.delete(id);
          }, delay);
          delay += 60;
        }
        break;
      }
      case 'lose': {
        this.shake = 0.6;
        this.lostLane = e.lane;
        break;
      }
    }
  }

  /** Posiciona cada cubo grudado a partir do estado lógico: lane.v * (k + 1) */
  layout(game) {
    game.stacks.forEach((stack, i) => {
      stack.forEach((c, k) => {
        const m = this.meshes.get(c.id);
        if (m) m.position.copy(laneVec(i)).multiplyScalar(k + 1);
      });
    });
  }

  // ---------------- efeitos ----------------
  burst(pos, css, n) {
    let mat = this.particleMats.get(css);
    if (!mat) { mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(css) }); this.particleMats.set(css, mat); }
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(pos);
      const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 4);
      const spin = new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(10);
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, spin, life: 0, max: 0.5 + Math.random() * 0.35 });
    }
  }

  popup(worldPos, html, color) {
    const { x, y } = this.toScreen(worldPos);
    const el = document.createElement('div');
    el.className = 'popup';
    el.innerHTML = html;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.color = color;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  toScreen(worldPos) {
    const p = worldPos.clone().project(this.camera);
    return {
      x: (p.x + 1) / 2 * this.container.clientWidth,
      y: (1 - p.y) / 2 * this.container.clientHeight,
    };
  }

  // ---------------- utilidades para o input / HUD ----------------
  /** vetores "direita" e "cima" da tela, em coordenadas do mundo */
  screenBasis() {
    const e = this.camera.matrixWorld.elements;
    return {
      right: new THREE.Vector3(e[0], e[1], e[2]).normalize(),
      up: new THREE.Vector3(e[4], e[5], e[6]).normalize(),
      back: new THREE.Vector3(e[8], e[9], e[10]).normalize(),
    };
  }
  coreScreen() { return this.toScreen(new THREE.Vector3()); }

  /** seta que indica para onde o trilho aponta na tela (de onde o cubo vem) */
  laneArrow(i) {
    const o = this.toScreen(new THREE.Vector3());
    const p = this.toScreen(laneVec(i));
    const a = Math.atan2(-(p.y - o.y), p.x - o.x);
    const arrows = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
    return arrows[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
  }

  // ---------------- frame ----------------
  update(dt, game) {
    this.time += dt;
    const t = this.time;

    // incoming: posição vem direto da lógica
    for (const p of game.incoming) {
      const m = this.meshes.get(p.id);
      if (!m) continue;
      m.position.copy(laneVec(p.lane)).multiplyScalar(p.dist);
      m.userData.grow = Math.min(1, m.userData.grow + dt * 4);
      const s = m.userData.grow;
      m.scale.setScalar(s * (2 - s)); // ease-out
    }

    // rotação suave do núcleo até a orientação lógica
    this.cluster.quaternion.slerp(IDENTITY, 1 - Math.exp(-dt * 16));

    // "quique" ao grudar
    for (const m of this.meshes.values()) {
      if (m.userData.bounce > 0.001) {
        m.userData.bounce *= Math.exp(-dt * 9);
        const b = m.userData.bounce;
        m.scale.setScalar(1 + 0.22 * b * Math.cos(t * 30));
      }
    }

    // trilhos: cor do cubo que está vindo + alerta de perigo no limite
    const M = this.cfg.maxStack;
    this.lanes.forEach((l, i) => {
      const hl = l.highlight;
      if (hl === 'gray') {
        l.railMat.color.set(0xffffff);
        l.railMat.opacity = 0.55 + 0.35 * Math.sin(t * 8);
      } else if (hl !== null) {
        l.railMat.color.set(COLORS[hl].css);
        l.railMat.opacity = 0.75;
      } else {
        l.railMat.color.set(0x5d6b8f);
        l.railMat.opacity = 0.35;
      }
      const h = game.stacks[i].length;
      let danger = 0;
      if (i === this.lostLane) danger = 1;
      else if (h >= M - 1) danger = 0.5 + 0.5 * Math.sin(t * 10);
      else if (h >= M - 2) danger = 0.35;
      l.frameMat.opacity = 0.22 + 0.78 * danger;
      l.frame.scale.setScalar(1 + 0.08 * danger);
    });

    this.grayMat.emissiveIntensity = 0.15 + 0.15 * Math.sin(t * 6);
    this.coreFlash *= Math.exp(-dt * 2.5);
    this.coreMat.emissiveIntensity = this.coreFlash * 1.5;

    // partículas
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) { this.scene.remove(p.mesh); this.particles.splice(i, 1); continue; }
      p.vel.multiplyScalar(Math.exp(-dt * 3));
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.scale.setScalar(1 - k);
    }

    // tremida da câmera na derrota
    this.camera.position.copy(this.camBase);
    if (this.shake > 0.001) {
      this.shake *= Math.exp(-dt * 4);
      const { right, up } = this.screenBasis();
      this.camera.position.addScaledVector(right, (Math.random() - 0.5) * this.shake);
      this.camera.position.addScaledVector(up, (Math.random() - 0.5) * this.shake);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
