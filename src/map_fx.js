// 3D マップが「現れる」時のホログラム演出（wheel_map.js から使う）。
//  - 粒子：ホイールの芯の下から渦を巻いて上がり、地図の線（作業台・機械・アーム・床の輪・アイコン）の上に着いて形になる。
//          飛んでいる間は白く強く光り、着くと水色に落ち着き、少しだけ瞬きが残る。閉じる時は逆に吸い込まれて沈む
//  - 光の柱：1巡目（奥）の芯から地図の面へ広がる光の円すい。縦の筋がゆらぐ。地図が出そろうと薄く残る
//  - 走査面：地図の床から上へ、光の面が一度通り抜ける（「読み込み完了」の合図）
// 粒子と走査面は地図（map.planG）の子にするので、地図と一緒にせり上がり・大きくなる。単位は地図の m。
// 光の柱はホイールの手前の層（wheel.r2wrap）の子。単位はホイールのモデル単位。
import * as THREE from 'three';
import { FISH_U, FISH_GLSL } from './map3d.js';

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ADD = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false };

const P_VS = `${FISH_GLSL}
attribute vec3 aStart; attribute vec3 aEnd; attribute vec3 aSeed;   // aSeed: 出る時刻, 飛ぶ長さ, 乱数
uniform float uP, uTime, uSize, uScale; uniform vec2 uC;
varying float vA; varying float vHot;
void main(){
  float u = clamp((uP - aSeed.x) / aSeed.y, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - u, 3.0);
  // 中心のまわりを渦を巻きながら（着く前ほど大きく回る）
  float ang = (1.0 - e) * (2.5 + aSeed.z * 3.5);
  vec2 d = aStart.xz - uC; float ca = cos(ang), sa = sin(ang);
  vec3 sp = vec3(uC.x + d.x * ca - d.y * sa, aStart.y, uC.y + d.x * sa + d.y * ca);
  vec3 pos = mix(sp, fish(aEnd), e);
  pos.y += sin(uTime * 3.0 + aSeed.z * 40.0) * 0.06 * (1.0 - e);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float fly = u * (1.0 - u) * 4.0;
  float landed = step(0.999, u);
  float after = max(0.0, uP - aSeed.x - aSeed.y);
  float twinkle = 0.5 + 0.5 * sin(uTime * (4.0 + aSeed.z * 9.0) + aSeed.z * 60.0);
  vA = step(0.0001, u) * ((1.0 - landed) * (0.35 + 0.65 * fly) + landed * (0.1 + 0.9 * exp(-after * 7.0) + 0.12 * twinkle));
  vHot = fly;
  gl_PointSize = uSize * (1.0 + 1.6 * fly) * uScale / -mv.z;
}`;
const P_FS = `
uniform vec3 uColor; uniform float uK;
varying float vA; varying float vHot;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  vec3 c = mix(uColor, vec3(1.0), 0.15 + 0.6 * vHot);
  gl_FragColor = vec4(c * a * vA * uK, 1.0);
}`;
const BEAM_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BEAM_FS = `
uniform vec3 uColor; uniform float uK, uTime, uGrow; varying vec2 vUv;
void main(){
  if (vUv.y > uGrow) discard;
  float x = vUv.x * 6.28318;
  float rays = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(x * 14.0 + sin(x * 3.0 + uTime * 0.9) * 1.8 + uTime * 0.3), 6.0);
  float fall = pow(1.0 - vUv.y, 1.3);
  float tip = smoothstep(uGrow, uGrow - 0.15, vUv.y);
  gl_FragColor = vec4(uColor * uK * fall * rays * tip, 1.0);
}`;

function radialTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [k, col] of stops) g.addColorStop(k, col);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class MapFx {
  // map：Map3D（mount）、layer：粒子を置く親以外の演出の親（wheel.r2wrap）
  constructor(map, layer, { color = '#41dcff', count = 4200, beamFrom = -1.0, beamTo = 0.05, beamR = 1.1 } = {}) {
    this.map = map; this.layer = layer; this.C = new THREE.Color(color);
    this.beamFrom = beamFrom; this.beamTo = beamTo;
    this.buildParticles(count);
    this.buildBeam(beamR);
    this.scan = null;   // 平たい走査面は使わない（せり上がり感が消えるため）。走査は地図の線の中を流れる光で
    this.lastP = 0; this.landAt = 0.7;
  }

  // 地図の線の上から、粒子の行き先を拾う
  sampleTargets(n) {
    const m = this.map, g = m.planG, out = [];
    g.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), M = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const segs = [];
    g.traverse(o => {
      if (!(o.isLineSegments || o.isLine) || o === g) return;
      const pos = o.geometry?.attributes?.position; if (!pos) return;
      M.multiplyMatrices(inv, o.matrixWorld);
      const step = o.isLineSegments ? 2 : 1;
      for (let i = 0; i + 1 < pos.count; i += step) {
        a.fromBufferAttribute(pos, i).applyMatrix4(M); b.fromBufferAttribute(pos, i + 1).applyMatrix4(M);
        const len = a.distanceTo(b); if (len > 1e-4) segs.push([a.clone(), b.clone(), len]);
      }
    });
    const total = segs.reduce((s, x) => s + x[2], 0);
    const nLines = Math.round(n * 0.62), c = m.center, R = m.maxR;
    // 線の長さに比例して拾う
    for (let i = 0; i < nLines && segs.length; i++) {
      let r = Math.random() * total, k = 0; while (k < segs.length - 1 && r > segs[k][2]) { r -= segs[k][2]; k++; }
      const [p, q] = segs[k]; out.push(p.clone().lerp(q, Math.random()));
    }
    // 床の同心円と縁
    for (let i = out.length; i < n; i++) {
      const ring = [0.33, 0.66, 0.97][Math.floor(Math.random() * 3)], an = Math.random() * TAU, rr = R * ring * (1 + (Math.random() - 0.5) * 0.02);
      out.push(new THREE.Vector3(c.x + Math.cos(an) * rr, 0.02, c.y + Math.sin(an) * rr));
    }
    return out;
  }

  buildParticles(n) {
    const m = this.map, c = m.center, R = m.maxR;
    const T = this.sampleTargets(n);
    const start = new Float32Array(n * 3), end = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = T[i], an = Math.random() * TAU, r0 = 0.3 + Math.pow(Math.random(), 1.5) * R * 0.5;
      start.set([c.x + Math.cos(an) * r0, -R * (0.5 + Math.random() * 0.9), c.y + Math.sin(an) * r0], i * 3);
      end.set([t.x, t.y, t.z], i * 3);
      const dist = Math.hypot(t.x - c.x, t.z - c.y) / R;          // 真ん中に近い物から先に着く
      seed.set([0.02 + 0.42 * dist + Math.random() * 0.12, 0.3 + Math.random() * 0.18, Math.random()], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(end, 3));    // 境界の計算用（描く位置はシェーダーで決める）
    g.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.pU = { ...FISH_U, uP: { value: 0 }, uTime: { value: 0 }, uSize: { value: 0.22 }, uScale: { value: 400 }, uC: { value: new THREE.Vector2(c.x, c.y) }, uColor: { value: this.C.clone() }, uK: { value: 1 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ ...ADD, uniforms: this.pU, vertexShader: P_VS, fragmentShader: P_FS }));
    this.points.frustumCulled = false; this.points.renderOrder = 26;
    m.planG.add(this.points);
  }

  buildBeam(R) {
    const h = this.beamTo - this.beamFrom;
    const mk = (rTop, k) => {
      const geo = new THREE.CylinderGeometry(rTop, 0.03, h, 96, 1, true).translate(0, h / 2, 0).rotateX(Math.PI / 2).translate(0, 0, this.beamFrom);
      const u = { uColor: { value: this.C.clone() }, uK: { value: 0 }, uTime: { value: 0 }, uGrow: { value: 0 } };
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: u, vertexShader: BEAM_VS, fragmentShader: BEAM_FS }));
      mesh.renderOrder = 14; mesh.visible = false; this.layer.add(mesh); return { mesh, u, k };
    };
    this.beams = [mk(R, 0.5), mk(R * 0.35, 0.9)];
    // 芯の光（1巡目の芯の位置）
    this.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(190,245,255,.8)'], [0.5, 'rgba(70,200,255,.25)'], [1, 'rgba(0,120,255,0)']]), ...ADD, opacity: 0 }));
    this.core.position.z = this.beamFrom; this.core.scale.setScalar(0.5); this.core.renderOrder = 27; this.layer.add(this.core);
  }

  buildScan() {
    const m = this.map, c = m.center, R = m.maxR;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R * 0.98, 96).rotateX(-Math.PI / 2).translate(c.x, 0, c.y),
      new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(120,230,255,0)'], [0.75, 'rgba(120,230,255,.08)'], [0.96, 'rgba(160,240,255,.55)'], [1, 'rgba(160,240,255,0)']]), ...ADD, opacity: 0 }));
    disc.renderOrder = 24; disc.visible = false; m.planG.add(disc); this.scan = disc;
  }

  // p：地図の出具合（0〜1、map.p）。sfx：着いた時の音
  update(dt, t, p, renderer) {
    const pU = this.pU;
    pU.uP.value = p * 1.05; pU.uTime.value = t;
    if (renderer) { const s = new THREE.Vector2(); renderer.getDrawingBufferSize(s); pU.uScale.value = s.y / 2; }
    this.points.visible = p > 0.001;
    // 光の柱：せり上がる間は強く、出そろうと薄く残る
    const grow = clamp01(p / 0.35), rise = clamp01(p / 0.85);
    const k = p > 0.001 ? (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, rise)) ** 0.7 * (p < 0.98 ? 1 : 0.5)) : 0;
    for (const b of this.beams) { b.mesh.visible = p > 0.001; b.u.uGrow.value = grow; b.u.uK.value = b.k * k * (0.9 + 0.1 * Math.sin(t * 9)); b.u.uTime.value = t; }
    this.core.material.opacity = p > 0.001 ? Math.min(1, p * 4) * (0.6 + 0.4 * (1 - rise)) : 0;
    this.core.scale.setScalar(0.35 + 0.35 * (1 - rise) + 0.03 * Math.sin(t * 6));
    // 走査面：床から上へ一度通る（p 0.55〜0.95）
    const landed = p >= this.landAt && this.lastP < this.landAt;   // 走査面が通っている途中（出そろう少し前）
    this.lastP = p;
    return landed;   // 呼んだ側で輪の波と音を出す
  }
}
