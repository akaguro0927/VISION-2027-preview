// 認識している手の位置を「粒子の集まり」で見せる。手ごとに1つの塊（最大2つ）。
// - 手が見えている：ふわっとした球
// - 手のひらを開いている：輪になって回る
// - 両手を開いてホイールを開こうとしている：輪が締まって明るくなる（arming）
// - 何かを選んでいる途中：輪の一部が差し色で満ちていく（progress）
// 粒子は1粒ずつ少し遅れて手を追うので、動かすと尾を引く。単位は cm、画面の少し手前（z = zCm）に置く。
import * as THREE from 'three';

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

class Blob {
  constructor(n, mat, parent) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.seed.set([Math.random(), Math.random(), Math.random(), 0.04 + Math.random() * 0.12], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; this.points.renderOrder = 20;
    parent.add(this.points);
    this.at = null; this.vis = 0; this.mode = { open: 0, arming: 0, progress: 0, hot: 0 };
  }
}

export class HandFx {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'hand-fx';
    scene.add(this.group);
    this.tex = dotTexture();
    this.blobs = [];
  }

  apply(h) {
    this.cfg = h;
    this.group.visible = h.enabled;
    this.blobs.forEach(b => { this.group.remove(b.points); b.points.geometry.dispose(); });
    this.mat = new THREE.PointsMaterial({ size: h.sizeCm, map: this.tex, vertexColors: true, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.blobs = [0, 1].map(() => new Blob(h.count, this.mat, this.group));
    this.c1 = new THREE.Color(h.color); this.c2 = new THREE.Color(h.accent);
  }

  // hands: [{x,y,open}]（cm）、state: {arming, progress, cursor(選択中の手)}
  update(dt, t, hands, state) {
    if (!this.cfg || !this.cfg.enabled) return;
    const h = this.cfg;
    // 前のフレームの塊に近い手を割り当てる（手の順番が入れ替わっても塊が飛ばない）
    const free = hands.slice();
    for (const b of this.blobs) {
      let best = -1, bd = 1e9;
      free.forEach((p, i) => { const d = b.at ? Math.hypot(p.x - b.at.x, p.y - b.at.y) : 0; if (d < bd) { bd = d; best = i; } });
      b.hand = best >= 0 ? free.splice(best, 1)[0] : null;
    }
    const k = 1 - Math.pow(0.001, dt);
    for (const b of this.blobs) {
      const hand = b.hand;
      b.vis += ((hand ? 1 : 0) - b.vis) * Math.min(1, dt * 6);
      if (hand) b.at = b.at ? { x: b.at.x + (hand.x - b.at.x) * Math.min(1, dt * 18), y: b.at.y + (hand.y - b.at.y) * Math.min(1, dt * 18) } : { x: hand.x, y: hand.y };
      if (!b.at) continue;
      const m = b.mode, sel = hand && state.cursor === hand;
      const ease = (cur, want, s) => cur + (want - cur) * Math.min(1, dt * s);
      m.open = ease(m.open, hand && hand.open ? 1 : 0, 6);
      m.arming = ease(m.arming, hand && hand.open ? state.arming : 0, 8);
      m.progress = ease(m.progress, sel ? state.progress : 0, 12);
      m.hot = ease(m.hot, sel && state.progress > 0.01 ? 1 : 0, 8);
      const R = h.radiusCm * (1 - 0.35 * m.arming), spin = t * (0.8 + 2.5 * m.arming);
      for (let i = 0; i < b.n; i++) {
        const s0 = b.seed[i * 4], s1 = b.seed[i * 4 + 1], s2 = b.seed[i * 4 + 2], lag = b.seed[i * 4 + 3];
        // 球（閉じた手）と輪（開いた手）を混ぜる
        const th = s0 * Math.PI * 2 + spin * (0.6 + s1), ph = Math.acos(2 * s1 - 1);
        const rs = R * 0.55 * Math.cbrt(s2);
        const sx = rs * Math.sin(ph) * Math.cos(th), sy = rs * Math.sin(ph) * Math.sin(th), sz = rs * Math.cos(ph);
        const ring = R * (0.92 + 0.16 * (s2 - 0.5)), a = s0 * Math.PI * 2 + spin;
        const rx = ring * Math.cos(a), ry = ring * Math.sin(a), rz = (s1 - 0.5) * 0.4;
        const tx = b.at.x + sx + (rx - sx) * m.open, ty = b.at.y + sy + (ry - sy) * m.open, tz = h.zCm + sz + (rz - sz) * m.open;
        const j = i * 3, f = Math.min(1, k * (1 - lag * 4));
        this.ptsLerp(b.pos, j, tx, ty, tz, f);
        // 色：普段はシアン、選択の進み具合の分だけ差し色。arming で明るく
        const ang = ((Math.atan2(ry, rx) / (Math.PI * 2) + 1.25) % 1);
        const fill = m.progress > 0 && (1 - ang) < m.progress ? m.hot : 0;
        const bright = h.gain * b.vis * (0.55 + 0.45 * m.open + 0.8 * m.arming + 0.6 * m.hot) * (0.6 + 0.4 * Math.sin(t * 3 + s0 * 20));
        const c = fill ? this.c2 : this.c1;
        b.col[j] = c.r * bright; b.col[j + 1] = c.g * bright; b.col[j + 2] = c.b * bright;
      }
      b.points.geometry.attributes.position.needsUpdate = true;
      b.points.geometry.attributes.color.needsUpdate = true;
    }
  }

  ptsLerp(arr, j, x, y, z, f) {
    if (arr[j] === 0 && arr[j + 1] === 0 && arr[j + 2] === 0) { arr[j] = x; arr[j + 1] = y; arr[j + 2] = z; return; }
    arr[j] += (x - arr[j]) * f; arr[j + 1] += (y - arr[j + 1]) * f; arr[j + 2] += (z - arr[j + 2]) * f;
  }
}
