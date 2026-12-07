// ホログラムの HUD 層（ホイールのまわりに浮かぶ光の輪・目盛り・走査線・光る核・漂う粒子）。
// 映画の FUI（未来のインターフェース）の雰囲気を、VISION 独自の形で作ったもの。
// 単位はホイールのモデル単位（ベゼルの半径＝1.08）。wheel.tilt の中に置くので、ホイールと一緒に傾き・奥行きを持つ。
import * as THREE from 'three';

const TAU = Math.PI * 2;
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

function arcPoints(r, a0, a1, n) {
  const p = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push(Math.cos(a) * r, Math.sin(a) * r, 0); }
  return p;
}
function line(points, color, opacity) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.Line(g, new THREE.LineBasicMaterial({ color, opacity, ...ADD }));
}
function segs(points, color, opacity) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, opacity, ...ADD }));
}
function band(r0, r1, a0, len, color, opacity, n = 48) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, n, 1, a0, len), new THREE.MeshBasicMaterial({ color, opacity, side: THREE.DoubleSide, ...ADD }));
  return m;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(200,250,255,0.95)');
  g.addColorStop(0.35, 'rgba(80,220,255,0.35)'); g.addColorStop(1, 'rgba(0,120,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Hud {
  constructor(parent) {
    this.root = new THREE.Group(); this.root.name = 'hud';
    parent.add(this.root);
    this.spin = [];          // [object, speed rad/s]
  }

  build(h) {
    this.root.clear(); this.spin = [];
    if (!h.enabled) return;
    const C = new THREE.Color(h.color), A = new THREE.Color(h.accent);
    const k = h.intensity;
    const add = (o, z, speed = 0) => { o.position.z = z; this.root.add(o); if (speed) this.spin.push([o, speed]); return o; };

    // 1) 外側の細い輪（奥と手前に1本ずつ）
    add(line(arcPoints(1.30, 0, TAU, 256), C, 0.55 * k), 0.02, 0.05);
    add(line(arcPoints(1.58, 0, TAU, 256), C, 0.22 * k), -0.18, -0.02);
    // 2) 点線の輪
    {
      const n = 72, q = []; for (let i = 0; i < n; i++) { const a = i * TAU / n, b = a + TAU / n * 0.5; q.push(Math.cos(a) * 1.36, Math.sin(a) * 1.36, 0, Math.cos(b) * 1.36, Math.sin(b) * 1.36, 0); }
      add(segs(q, C, 0.6 * k), 0.08, -0.12);
    }
    // 3) 目盛りの輪（180本、10本ごとに長い）
    {
      const q = [];
      for (let i = 0; i < 180; i++) { const a = i * TAU / 180, L = i % 10 === 0 ? 0.07 : i % 5 === 0 ? 0.04 : 0.02; q.push(Math.cos(a) * 1.44, Math.sin(a) * 1.44, 0, Math.cos(a) * (1.44 + L), Math.sin(a) * (1.44 + L), 0); }
      add(segs(q, C, 0.5 * k), -0.06, 0.03);
    }
    // 4) 太めの弧（速く回る）。1本だけ差し色
    const arcs = new THREE.Group();
    [[0.2, 0.9, C], [2.4, 0.55, C], [4.1, 0.35, A]].forEach(([a, l, c]) => arcs.add(band(1.215, 1.245, a, l, c, (c === A ? 0.9 : 0.45) * k)));
    add(arcs, 0.12, 0.35);
    const arcs2 = new THREE.Group();
    [[1.0, 1.4, C], [3.6, 0.9, C]].forEach(([a, l, c]) => arcs2.add(band(1.48, 1.495, a, l, c, 0.5 * k)));
    add(arcs2, 0.2, -0.22);
    // 5) 走査する扇形（ゆっくり回るレーダーのような光）
    {
      const m = new THREE.ShaderMaterial({
        ...ADD, side: THREE.DoubleSide, uniforms: { uC: { value: C }, uK: { value: 0.22 * k } },
        vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform vec3 uC; uniform float uK; varying vec2 vU; void main(){ float a = pow(vU.x, 3.0); gl_FragColor = vec4(uC * a * uK, 1.); }',
      });
      const g = new THREE.RingGeometry(0.45, 1.12, 64, 1, 0, 0.55);
      // RingGeometry の uv は面の上の位置なので、角度方向のグラデーション用に作り直す
      const pos = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) { const a = Math.atan2(pos.getY(i), pos.getX(i)); uv.setXY(i, THREE.MathUtils.clamp(a / 0.55, 0, 1), 0); }
      add(new THREE.Mesh(g, m), 0.16, -0.6);
    }
    // 6) 差し色の三角マーカー（外周の3か所）
    {
      const tri = new THREE.Shape(); tri.moveTo(0, 0.04); tri.lineTo(-0.03, -0.02); tri.lineTo(0.03, -0.02); tri.closePath();
      const grp = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + i * TAU / 3;
        const m = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: A, opacity: 0.95 * k, ...ADD }));
        m.position.set(Math.cos(a) * 1.62, Math.sin(a) * 1.62, 0); m.rotation.z = a + Math.PI / 2; grp.add(m);
      }
      add(grp, 0.05, 0.08);
    }
    // 7) 核のまわりの細かい輪
    {
      const q = []; for (let i = 0; i < 24; i++) { const a = i * TAU / 24, b = a + TAU / 24 * 0.6; q.push(...[Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0, Math.cos(b) * 0.36, Math.sin(b) * 0.36, 0]); }
      add(segs(q, C, 0.8 * k), 0.22, 0.9);
      add(line(arcPoints(0.4, 0, TAU, 128), C, 0.5 * k), 0.24, 0);
    }
    // 8) 光る核（ホイールの中心。ゆっくり脈打つ）
    this.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: C.clone().lerp(new THREE.Color(1, 1, 1), 0.4), ...ADD, toneMapped: false }));
    this.core.scale.setScalar(h.coreSize); add(this.core, 0.14);
    this.coreLight = new THREE.PointLight(C, 4 * k, 3, 1.5); add(this.coreLight, 0.4);
    // 9) 選んでいるコマを囲む差し色のブラケット
    this.bracket = new THREE.Group();
    this.bracket.add(band(0.955, 0.985, -0.55, 1.1, A, 0.95 * k), band(0.43, 0.445, -0.4, 0.8, A, 0.8 * k));
    add(this.bracket, 0.14); this.bracket.visible = false;
    // 10) 漂う粒子（ホイールのまわりを回り続ける。内側ほど速い。少しだけ差し色が混ざる）
    {
      const n = h.particles, pos = new Float32Array(n * 3), seed = new Float32Array(n), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const r = 0.3 + Math.pow(Math.random(), 0.8) * 1.5, a = Math.random() * TAU;
        pos.set([r, a, (Math.random() - 0.5) * 0.5 * (r / 1.8)], i * 3); seed[i] = Math.random();
        const c = Math.random() < h.accentRatio ? A : C; const v = 0.6 + Math.random() * 0.6;
        col.set([c.r * v, c.g * v, c.b * v], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('col', new THREE.BufferAttribute(col, 3));
      this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
        ...ADD, uniforms: { uT: { value: 0 }, uS: { value: h.particleSize }, uO: { value: 0 } },
        vertexShader: `uniform float uT, uS, uO; attribute float seed; attribute vec3 col; varying vec3 vC; varying float vA;
          void main(){ float r = position.x; float a = position.y + uT * (0.35 / (r * r + 0.2)) * (0.6 + seed * 0.8);
            vec3 q = vec3(cos(a) * r, sin(a) * r, position.z + sin(uT * 0.8 + seed * 30.) * 0.03);
            vec4 mv = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * mv;
            gl_PointSize = uS * (60. / max(8., -mv.z)) * (0.6 + seed);
            vC = col; vA = uO * (0.5 + 0.5 * sin(uT * (2. + seed * 4.) + seed * 50.)); }`,
        fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vC * smoothstep(.5, 0., d) * vA, 1.); }`,
      }));
      this.dust.frustumCulled = false; add(this.dust, 0);
    }
  }

  // solid：0〜1（ホイールの完成度）。hotAngle：選んでいるコマの角度（なければ null）
  // dim：0〜1（2重目が出ている間、外の輪を暗くする）。scl：1巡目の縮み（変形で 0.62 まで）
  update(t, dt, solid, hotAngle, accentPulse, dim = 0, scl = 1) {
    if (!this.root.children.length) return;
    this.root.visible = solid > 0.01;
    const s = (0.85 + 0.15 * solid) * scl;
    this.root.scale.setScalar(s);
    this.spin.forEach(([o, v]) => (o.rotation.z += v * dt));
    if (this.core) { const p = 1 + Math.sin(t * 2.2) * 0.06; this.core.scale.setScalar(this.core.userData.base ??= this.core.scale.x); this.core.scale.multiplyScalar(p * solid); }
    if (this.coreLight) this.coreLight.intensity = this.coreLight.userData.base ??= this.coreLight.intensity;
    if (this.dust) { this.dust.material.uniforms.uT.value = t; this.dust.material.uniforms.uO.value = solid; }
    this.bracket.visible = hotAngle != null && solid > 0.9 && dim < 0.1;
    if (hotAngle != null) this.bracket.rotation.z = hotAngle;
    const k = 1 - 0.8 * dim;
    this.root.traverse(o => { if (o.material && o.material.opacity !== undefined && o !== this.dust) { o.material.userData.o ??= o.material.opacity; o.material.opacity = o.material.userData.o * solid * (o === this.core ? 1 - 0.65 * dim : k); } });
    if (this.coreLight) this.coreLight.intensity = this.coreLight.userData.base * (1 - 0.7 * dim);
    if (this.dust) this.dust.material.uniforms.uO.value = solid * (1 - 0.6 * dim);
  }
}
