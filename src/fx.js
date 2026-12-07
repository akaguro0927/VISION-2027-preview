// 選んだ瞬間などの「演出」。衝撃波（広がる輪）と光の筋。どれも加算合成で、時間がたつと消える。
// 単位は置き先のグループの単位（ホイールならモデル単位）。角度は three.js の角度（反時計回り・+x から、ラジアン）。
import * as THREE from 'three';

const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export class Fx {
  constructor(parent) { this.root = new THREE.Group(); this.root.name = 'fx'; parent.add(this.root); this.items = []; }

  // 広がる輪。a0,len を渡すと弧だけ
  wave(color, { r0 = 0.9, r1 = 1.8, w = 0.02, dur = 0.7, delay = 0, z = 0.1, a0 = 0, len = Math.PI * 2, k = 2.4 } = {}) {
    const m = new THREE.Mesh(new THREE.RingGeometry(1 - w, 1, 128, 1, a0, len), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD, side: THREE.DoubleSide, opacity: 0 }));
    m.position.z = z; m.renderOrder = 30; this.root.add(m);
    this.items.push({ m, t: -delay, dur, upd: (p) => { const e = ease(p); m.scale.setScalar(r0 + (r1 - r0) * e); m.material.opacity = (1 - p) * Math.min(1, p * 8); } });
  }

  // 中心から外へ飛ぶ光の筋（角度 a の前後 spread に n 本）
  rays(color, { a = 0, spread = 0.6, n = 18, r0 = 0.9, r1 = 1.9, dur = 0.6, z = 0.12, k = 2.6 } = {}) {
    const pos = new Float32Array(n * 6), seeds = [];
    for (let i = 0; i < n; i++) seeds.push({ a: a + (Math.random() - 0.5) * spread, s: 0.6 + Math.random() * 0.8, L: 0.08 + Math.random() * 0.16 });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD, opacity: 0 }));
    m.position.z = z; m.renderOrder = 30; m.frustumCulled = false; this.root.add(m);
    this.items.push({ m, t: 0, dur, upd: (p) => {
      const e = ease(p);
      seeds.forEach((s, i) => { const r = r0 + (r1 - r0) * e * s.s, q = r + s.L * (1 - p); pos.set([Math.cos(s.a) * r, Math.sin(s.a) * r, 0, Math.cos(s.a) * q, Math.sin(s.a) * q, 0], i * 6); });
      g.attributes.position.needsUpdate = true; m.material.opacity = 1 - p;
    } });
  }

  // 回りながら走る光の線（中心からの線分が角度 a0 から一周する）
  sweep(color, { a0 = 0, turns = 1, r0 = 0.9, r1 = 1.4, dur = 0.8, z = 0.06, k = 2.2, dir = -1 } = {}) {
    const g = new THREE.PlaneGeometry(1, 0.012); g.translate(0.5, 0, 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD, side: THREE.DoubleSide, opacity: 0 }));
    m.position.z = z; m.renderOrder = 30; this.root.add(m);
    const tail = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 64, 1, 0, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.5), ...ADD, side: THREE.DoubleSide, opacity: 0 }));
    tail.position.z = z - 0.005; this.root.add(tail);
    this.items.push({ m, extra: tail, t: 0, dur, upd: (p) => {
      const a = a0 + dir * Math.PI * 2 * turns * ease(p);
      m.scale.set(r1 - r0, 1, 1); m.position.set(Math.cos(a) * r0, Math.sin(a) * r0, z); m.rotation.z = a;
      tail.rotation.z = dir < 0 ? a : a - 0.5; m.material.opacity = Math.sin(Math.PI * p); tail.material.opacity = 0.6 * Math.sin(Math.PI * p);
    } });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.t += dt;
      if (it.t < 0) continue;
      const p = it.t / it.dur;
      if (p >= 1) { for (const o of [it.m, it.extra]) if (o) { this.root.remove(o); o.geometry.dispose(); o.material.dispose(); } this.items.splice(i, 1); continue; }
      it.upd(p);
    }
  }
}
