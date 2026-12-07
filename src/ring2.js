// 2重目（1巡目で選んだ機器の機能を調整する輪）。外径は 1巡目のコマの外径の約1.4倍。
// アイアンマンの HUD のように「層」を奥行き方向に分けて置く（奥ほど細く暗く、手前ほど太く明るく）：
//   far(-0.14) 外の輪と目盛り ／ link(-0.03) 1巡目とつなぐ柱 ／ glass(0) 扇のガラス ／ meter(+0.025) マス ／
//   label(+0.05) 文字 ／ sel(+0.08) 選択の括弧と矢印 ／ callout(+0.1) 引き出し線 ／ center(+0.18) 中央の値
// 角度：a は「真上から時計回りの度」。three.js の角度（反時計回り・+x から）には M(a) で直す。
import * as THREE from 'three';
import { CanvasPlane, drawIcon, glowText, font } from './icons.js';
import { cellGeometry, cellMaterial, ADD } from './ring1x.js';
import { frac, fmt, iconOf } from './functions.js';

const D2R = Math.PI / 180;
const M = (a) => (90 - a) * D2R;
export const R2 = { in: 0.92, out: 1.36 };
const TAU = Math.PI * 2;

// 2重目の機能の紋章（1巡目のコマの紋章と同じ形）：内の円盤と目盛り ／ 今の値のゲージ（270°） ／ 四隅の括弧（選ぶと45°回る） ／
// 手を置いている間の溜め（外を1周） ／ 2色のアイコン。選んだ機能は差し色（橙）、それ以外はシアン
function paintEmblem2(c, cx, cy, R, e) {
  const L = e.sel > 0.5, H = e.hov > 0.01, main = L || e.det ? '#ff5a36' : '#41dcff', soft = L || e.det ? 'rgba(255,90,54,' : 'rgba(65,220,255,';
  c.save();
  const g = c.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  g.addColorStop(0, soft + (L ? '.42)' : H ? '.34)' : '.22)')); g.addColorStop(1, soft + '.02)');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
  c.lineWidth = 3; c.strokeStyle = soft + '.95)'; c.shadowColor = main; c.shadowBlur = 8; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke(); c.shadowBlur = 0;
  c.strokeStyle = soft + '.6)'; c.lineWidth = 2;
  for (let i = 0; i < 40; i++) { const a = i * TAU / 40, r0 = R - (i % 4 ? 4 : 8); c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * (R - 1), cy + Math.sin(a) * (R - 1)); c.stroke(); }
  const rg = R * 1.2;
  if (e.gauge) {      // 今の値のゲージ（左下から右下へ 270°・20マス）
    const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, n = 20, lit = Math.round(e.fq * n);
    c.lineWidth = Math.max(4, R * 0.12); c.lineCap = 'butt';
    for (let i = 0; i < n; i++) { const on = i < lit; c.strokeStyle = on ? main : soft + '.16)'; c.shadowColor = on ? main : 'rgba(0,0,0,0)'; c.shadowBlur = on ? 7 : 0; c.beginPath(); c.arc(cx, cy, rg, a0 + sweep * i / n + 0.03, a0 + sweep * (i + 1) / n - 0.03); c.stroke(); }
    c.shadowBlur = 0;
  } else { c.setLineDash([4, 7]); c.lineWidth = 2; c.strokeStyle = soft + '.5)'; c.beginPath(); c.arc(cx, cy, rg, 0, TAU); c.stroke(); c.setLineDash([]); }
  const rb = R * 1.45;  // 四隅の括弧
  c.strokeStyle = L ? '#ff5a36' : H ? '#c8f6ff' : soft + '.95)'; c.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2 + e.sel * Math.PI / 4;
    c.beginPath(); c.arc(cx, cy, rb, a - 0.22, a + 0.22); c.stroke();
    c.beginPath(); c.moveTo(cx + Math.cos(a) * (rb - 5), cy + Math.sin(a) * (rb - 5)); c.lineTo(cx + Math.cos(a) * (rb + 7), cy + Math.sin(a) * (rb + 7)); c.stroke();
  }
  if (H && !L) { c.lineWidth = 6; c.lineCap = 'round'; c.strokeStyle = '#c8f6ff'; c.shadowColor = '#41dcff'; c.shadowBlur = 14; c.beginPath(); c.arc(cx, cy, rb, -Math.PI / 2, -Math.PI / 2 + TAU * e.hov); c.stroke(); c.shadowBlur = 0; }
  if (L) { c.setLineDash([5, 9]); c.lineWidth = 2; c.strokeStyle = 'rgba(255,90,54,.6)'; c.beginPath(); c.arc(cx, cy, rb + 10, 0, TAU); c.stroke(); c.setLineDash([]); }
  c.restore();
  c.save(); c.shadowColor = main; c.shadowBlur = H || L ? 18 : 10;
  drawIcon(c, e.name, cx, cy, R * 1.15, L || e.det ? '#ffb39f' : H ? '#ffffff' : '#bff4ff', 3.0, L ? 0.32 : 0.2);
  c.restore();
}
const START = 200, SPAN = 320;       // 下の 40° は BACK の帯

const glassVS = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const glassFS = `varying vec3 vP; uniform float uR0, uR1, uA0, uA1, uK, uDash, uHex; uniform vec3 uCol, uEdge;
  float ad(float a, float b){ return abs(atan(sin(a - b), cos(a - b))); }
  float hexLine(vec2 p){ vec2 s = vec2(1., 1.732); vec2 h = s * .5; vec2 a = mod(p, s) - h; vec2 b = mod(p - h, s) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b; vec2 q = abs(g); float d = max(dot(q, vec2(.5, .866)), q.x); return smoothstep(.43, .5, d); }
  void main(){
    float r = length(vP.xy), a = atan(vP.y, vP.x);
    float e = min(min(ad(a, uA0), ad(a, uA1)) * r, min(r - uR0, uR1 - r));
    float edge = smoothstep(.007, .0, e) + .35 * smoothstep(.02, .0, e);
    float dash = uDash > .5 ? step(.45, fract((a * r + r) * 34.)) : 1.;
    float body = .12 + .88 * pow(smoothstep(uR0, uR1, r), 1.6);
    float hx = hexLine(vP.xy * 42.) * uHex * (.4 + .6 * body);
    vec3 col = uCol * body * .07 + uEdge * edge * dash + uCol * hx * .06;
    gl_FragColor = vec4(col * uK, 1.);
  }`;
function glassMat(r0, r1, a0, a1) {
  return new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, vertexShader: glassVS, fragmentShader: glassFS,
    uniforms: { uR0: { value: r0 }, uR1: { value: r1 }, uA0: { value: a0 }, uA1: { value: a1 }, uK: { value: 1 }, uDash: { value: 0 }, uHex: { value: 1 }, uCol: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() } } });
}
// a0,a1: 真上から時計回りの度（a0 < a1）
function ringGeo(r0, r1, a0, a1, seg = 48) { return new THREE.RingGeometry(r0, r1, seg, 1, M(a1), (a1 - a0) * D2R); }
function band(r0, r1, a0, a1, color, k) { const m = new THREE.Mesh(ringGeo(r0, r1, a0, a1), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD, side: THREE.DoubleSide })); m.renderOrder = 9; return m; }
function segs(pairs, color, k) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pairs, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD })); m.renderOrder = 9; return m;
}
const P = (r, a, z = 0) => [Math.cos(M(a)) * r, Math.sin(M(a)) * r, z];
function radial(r0, r1, a) { return [...P(r0, a), ...P(r1, a)]; }
function circlePts(r, n, dash = 1) { const q = []; for (let i = 0; i < n; i++) { const a = i * 360 / n, b = a + 360 / n * dash; q.push(...P(r, a), ...P(r, b)); } return q; }
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export class Ring2 {
  constructor(parent, hud) {
    this.root = new THREE.Group(); this.root.name = 'ring2'; parent.add(this.root);
    this.C = new THREE.Color(hud.color); this.A = new THREE.Color(hud.accent);
    this.spin = [];
    this.buildStatic();
    this.sectors = []; this.dev = null;
  }

  buildStatic() {
    const C = this.C, A = this.A;
    // far
    const far = this.far = new THREE.Group(); far.position.z = -0.14; this.root.add(far);
    far.add(segs(circlePts(1.56, 256, 1), C, 0.35));
    const tk = []; for (let i = 0; i < 360; i++) tk.push(...radial(1.48, i % 10 === 0 ? 1.44 : 1.465, i));
    far.add(segs(tk, C, 0.45));
    const arcs = new THREE.Group(); far.add(arcs);
    arcs.add(band(1.585, 1.6, 300, 352, C, 0.9), band(1.585, 1.6, 64, 98, A, 1.6), band(1.59, 1.597, 150, 178, C, 0.6));
    this.spin.push([arcs, 0.05]);
    const tris = new THREE.Group(); far.add(tris);
    [20, 140, 260].forEach(a => { const s = new THREE.Shape(); s.moveTo(0, -0.03); s.lineTo(-0.022, 0.02); s.lineTo(0.022, 0.02); s.closePath();
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: A.clone().multiplyScalar(1.8), ...ADD })); const p = P(1.64, a); m.position.set(p[0], p[1], 0); m.rotation.z = M(a) + Math.PI / 2; tris.add(m); });
    this.spin.push([tris, -0.03]);
    // link（1巡目とのあいだ）
    const link = this.link = new THREE.Group(); link.position.z = -0.03; this.root.add(link);
    link.add(segs(circlePts(0.73, 120, 0.3), C, 0.6), segs(circlePts(0.885, 256, 1), C, 0.35));
    const hexRing = new THREE.Mesh(ringGeo(0.78, 0.82, 0, 359.9, 128), glassMat(0.78, 0.82, 0, 0)); hexRing.material.uniforms.uCol.value.copy(C).multiplyScalar(2.5); hexRing.material.uniforms.uEdge.value.copy(C).multiplyScalar(0.25); hexRing.material.uniforms.uA0.value = 9; hexRing.material.uniforms.uA1.value = 9;
    link.add(hexRing);
    this.struts = segs(new Array(6).fill(0), C, 0.7); link.add(this.struts);
    this.selStrut = new THREE.Group(); link.add(this.selStrut);
    this.selStrut.add(band(0.62, 0.9, -0.5, 0.5, A, 2.2), band(0.75, 0.765, -22, 22, A, 2.0));
    // BACK の帯
    this.back = new THREE.Group(); this.root.add(this.back);
    const bg = new THREE.Mesh(ringGeo(1.0, 1.1, 163, 197), glassMat(1.0, 1.1, M(197), M(163))); bg.material.uniforms.uDash.value = 1; this.back.add(bg); this.backMat = bg.material;
    this.backLabel = new CanvasPlane(0.34, 0.08, 1000, { order: 14 }); const bp = P(1.05, 180, 0.05); this.backLabel.mesh.position.set(...bp); this.back.add(this.backLabel.mesh);
    this.backHov = new THREE.Mesh(cellGeometry(30, M(163), M(197), 0.1 * D2R), cellMaterial(1.115, 1.125, 1.135, A.clone().multiplyScalar(2), C.clone().multiplyScalar(0.0))); this.back.add(this.backHov);
    // 中央の値
    this.center = new CanvasPlane(0.5, 0.36, 1000, { order: 16 }); this.center.mesh.position.z = 0.18; this.root.add(this.center.mesh);
    // 中央の値の下に敷く暗い円（光る核の上でも数字が読めるように）
    this.centerBg = new THREE.Mesh(new THREE.CircleGeometry(0.235, 64), new THREE.MeshBasicMaterial({ color: 0x020507, transparent: true, opacity: 0, depthWrite: false }));
    this.centerBg.position.z = 0.17; this.centerBg.renderOrder = 15; this.root.add(this.centerBg);
    this.centerRing = band(0.235, 0.24, 0, 359.9, C, 1.2); this.centerRing.position.z = 0.172; this.root.add(this.centerRing);
    // 引き出し線
    this.callLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: A.clone().multiplyScalar(2), ...ADD }));
    this.callLine.position.z = 0.1; this.root.add(this.callLine);
    this.callText = new CanvasPlane(0.9, 0.3, 700, { order: 16 }); this.root.add(this.callText.mesh);
  }

  // 機器を決めて扇を作り直す
  setDevice(dev, fns, ring1Angle) {
    this.sectors.forEach(s => { this.root.remove(s.g); s.g.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); });
    this.dev = dev; this.fns = fns; this.ring1Angle = ring1Angle;
    const n = fns.length, sp = SPAN / n, C = this.C, A = this.A;
    // 柱（扇の境目）
    const st = []; for (let k = 0; k <= n; k++) st.push(...radial(0.735, 0.9, START + k * sp)); this.struts.geometry.setAttribute('position', new THREE.Float32BufferAttribute(st, 3));
    this.selStrut.rotation.z = ring1Angle - Math.PI / 2;
    this.sectors = fns.map((f, i) => {
      const a0 = START + i * sp + 0.9, a1 = START + (i + 1) * sp - 0.9, am = (a0 + a1) / 2, det = f.k === 'd';
      const g = new THREE.Group(); this.root.add(g);
      const glass = new THREE.Mesh(ringGeo(R2.in, R2.out, a0, a1), glassMat(R2.in, R2.out, M(a1), M(a0))); glass.renderOrder = 8; g.add(glass);
      if (det) glass.material.uniforms.uDash.value = 1;
      const rim = band(R2.out - 0.016, R2.out - 0.006, a0 + 0.6, a1 - 0.6, C, 1); rim.position.z = 0.012; g.add(rim);
      const tk = []; let j = 0; for (let a = a0 + 0.8; a < a1 - 0.4; a += 1.25, j++) tk.push(...radial(R2.out + 0.012, R2.out + (j % 4 === 0 ? 0.045 : 0.03), a));
      const ticks = segs(tk, C, 0.6); ticks.position.z = 0.01; g.add(ticks);
      let meter = null, needle = null;
      if (!det) {
        meter = new THREE.Mesh(cellGeometry(22, M(a0 + 3.5), M(a1 - 3.5), 0.18 * D2R), cellMaterial(0.955, 0.985, 1.005, C, C)); meter.position.z = 0.025; meter.renderOrder = 11; g.add(meter);
        needle = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.03, 1, 1, -0.0045, 0.009), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.3, 1.3), ...ADD, side: THREE.DoubleSide })); needle.position.z = 0.03; g.add(needle);
      }
      const hov = new THREE.Mesh(cellGeometry(40, M(a0), M(a1), 0.05 * D2R), cellMaterial(R2.out + 0.055, R2.out + 0.065, R2.out + 0.072, A.clone().multiplyScalar(2), C.clone().multiplyScalar(0))); hov.position.z = 0.04; g.add(hov);
      // 左に紋章・右に名前と値（11/16 15時 1巡目と同じ分かりやすさに）
      const label = new CanvasPlane(0.62, 0.31, 1100, { order: 14 }); const lp = P(1.2, am, 0.05); label.mesh.position.set(...lp); g.add(label.mesh);
      // 選択中の矢印と括弧
      const sel = new THREE.Group(); sel.position.z = 0.08; g.add(sel);
      const chev = (a, dir) => { const cp = new CanvasPlane(0.12, 0.1, 1000, { order: 15 }); cp.draw('c', (c, w, h) => glowText(c, dir < 0 ? '‹‹' : '››', w / 2, h / 2, font('label', 80), '#ff8a6e', '#ff5a36')); const p = P(1.2, a); cp.mesh.position.set(p[0], p[1], 0); return cp.mesh; };
      sel.add(chev(a0 + 5.5, -1), chev(a1 - 5.5, 1));
      sel.add(band(R2.out + 0.085, R2.out + 0.095, a0, a0 + 6, A, 2), band(R2.out + 0.085, R2.out + 0.095, a1 - 6, a1, A, 2));
      sel.add(segs([...radial(R2.out + 0.07, R2.out + 0.11, a0), ...radial(R2.out + 0.07, R2.out + 0.11, a1)], A, 2));
      return { i, f, a0, a1, am, det, g, glass, rim, ticks, meter, needle, hov, label, sel, s: 0, h: 0, ap: 0 };
    });
  }

  // 手の位置（このリングの単位・角度は真上から時計回りの度）→ 何の上か
  pick(r, a) {
    a = ((a % 360) + 360) % 360;
    if (r > 0.98 && r < 1.14 && a > 163 && a < 197) return { kind: 'back' };
    if (r < R2.in - 0.06 || r > R2.out + 0.12) return null;
    let x = a - START; if (x < 0) x += 360; if (x > SPAN) return null;
    const n = this.sectors.length, i = Math.min(n - 1, Math.floor(x / (SPAN / n)));
    const s = this.sectors[i]; return { kind: 'sector', i, f: (a - s.a0 + (a < s.a0 - 1 ? 360 : 0)) / (s.a1 - s.a0) };
  }

  // st: { u: 開き具合0〜1, focus, hover, hov(0〜1), backHov, vals, detail(0〜1), receipt }
  update(dt, t, st) {
    const u = ease(st.u);
    this.root.visible = st.u > 0.001;
    if (!this.root.visible) return;
    this.root.scale.setScalar(0.714 + 0.286 * u);
    this.root.rotation.z = -0.49 * (1 - u);
    this.spin.forEach(([o, v]) => (o.rotation.z += v * dt));
    const C = this.C, A = this.A, n = this.sectors.length;
    const fade = Math.min(1, st.u * 3) * (1 - 0.35 * (st.detail || 0));
    this.far.traverse(o => { if (o.material) o.material.opacity = fade; });
    this.link.visible = this.far.visible = true;
    this.sectors.forEach((s) => {
      // 上（選んだ機能）から時計回りに順に出す
      const order = ((s.am - (this.sectors[st.focus]?.am ?? 0) + 360 + 20) % 360) / 360;
      s.ap = ease((st.u * 1.5 - order * 0.6) / 0.5);
      const isF = s.i === st.focus && !(st.detail > 0.5 && !s.det), isD = s.det && st.detail > 0.01;
      const sel = isF || isD ? 1 : 0;
      s.s += (sel - s.s) * Math.min(1, dt * 9);
      s.h = s.i === st.hover && !isF ? st.hov : 0;
      const push = 0.05 * s.s; const pm = P(push, s.am); s.g.position.set(pm[0], pm[1], 0.02 * s.s);
      const k = s.ap * fade;
      const mu = s.glass.material.uniforms;
      const warm = s.det ? 0.35 + 0.65 * s.s : s.s;
      mu.uCol.value.copy(C).lerp(A, warm).multiplyScalar(1.3);
      mu.uEdge.value.copy(C).lerp(A, warm).multiplyScalar(0.3 + 0.8 * s.s);
      mu.uK.value = k; mu.uHex.value = 0.6 + 0.8 * s.s;
      s.rim.material.color.copy(C).lerp(A, warm).multiplyScalar(0.8 + 1.2 * s.s); s.rim.material.opacity = k;
      s.ticks.material.color.copy(C).lerp(A, s.s).multiplyScalar(0.6 + 0.8 * s.s); s.ticks.material.opacity = k;
      const v = st.vals[s.i], label = v == null ? 'UNKNOWN' : fmt(s.f, v);
      if (s.meter) {
        const fr = v == null ? 0 : frac(s.f, v), mu2 = s.meter.material.uniforms;
        mu2.uFill.value = fr * 22 * Math.min(1, ease((st.u - 0.75) / 0.25) + (st.u >= 1 ? 1 : 0));
        mu2.uOn.value.copy(C).lerp(A, s.s).multiplyScalar(1.25 + 0.35 * s.s); mu2.uOff.value.copy(C).multiplyScalar(0.12); mu2.uK.value = k;
        const av = s.a0 + 3.5 + (s.a1 - s.a0 - 7) * fr; s.needle.rotation.z = M(av); s.needle.material.opacity = v == null ? 0 : k;
      }
      const hu = s.hov.material.uniforms; hu.uFill.value = s.h * 40; hu.uK.value = k;
      s.sel.visible = s.s > 0.05 && !s.det; s.sel.traverse(o => { if (o.material) o.material.opacity = s.s * k; });
      // 文字
      const big = s.s > 0.5;
      const fq = s.meter && v != null ? frac(s.f, v) : 0, hq = Math.round(s.h * 24), sq = Math.round(s.s * 10);
      s.label.draw(`${label}|${big}|${s.f.c}|${hq}|${sq}`, (c, w, h) => {
        paintEmblem2(c, h * 0.5, h * 0.5, h * 0.27, { name: iconOf(s.f), sel: s.s, hov: s.h, fq, det: s.det, gauge: !!s.meter });
        const tx = h * 1.02;
        glowText(c, s.f.c, tx, h * 0.3, font('label', Math.round(h * (big ? 0.17 : 0.15))), big ? '#ffb39f' : '#9cd2e0', big ? '#ff5a36' : '#0b3a48', 'left', 6);
        glowText(c, s.det ? 'OPEN  ›››' : label, tx, h * 0.6, font('mono', Math.round(h * (big ? 0.3 : 0.25))), big ? '#ffffff' : '#c9f2fb', big ? '#ff5a36' : '#0b3a48', 'left');
        const tag = big ? (s.det ? '' : 'SELECTED') : s.h > 0.02 ? 'GRIP = SELECT' : '';
        if (tag) glowText(c, tag, tx, h * 0.86, font('mono', Math.round(h * 0.1)), big ? '#ff9a7e' : '#c8f6ff', big ? '#ff5a36' : '#41dcff', 'left', 3);
      });
      s.label.mat.opacity = k; s.label.mat.color.setScalar(big ? 1.0 : 0.92);   // 11/16 15時 分かりやすく：明るめ
    });
    // BACK
    this.backMat.uniforms.uCol.value.copy(C).multiplyScalar(0.8); this.backMat.uniforms.uEdge.value.copy(C).multiplyScalar(0.5 + st.backHov); this.backMat.uniforms.uK.value = fade;
    this.backHov.material.uniforms.uFill.value = st.backHov * 30; this.backHov.material.uniforms.uK.value = fade;
    this.backLabel.draw('b', (c, w, h) => glowText(c, '▼  BACK', w / 2, h / 2, font('label', 40), '#8fc4d2', '#41dcff', 'center', 8));
    this.backLabel.mat.opacity = fade;
    this.selStrut.traverse(o => { if (o.material) o.material.opacity = fade; });
    // 中央
    const F = this.sectors[st.focus];
    if (F) {
      const v = st.vals[st.focus], label = v == null ? 'UNKNOWN' : fmt(F.f, v);
      this.center.draw(`${this.dev?.code}|${label}|${F.f.c}`, (c, w, h) => {
        glowText(c, this.dev?.code || '', w / 2, 70, font('label', 34), '#ffb39f', '#ff5a36', 'center', 10);
        glowText(c, label, w / 2, 170, font('mono', 110), '#ffffff', '#41dcff');
        glowText(c, F.f.c, w / 2, 268, font('label', 30), '#9fd7e6', '#41dcff', 'center', 9);
      });
      this.center.mat.opacity = ease((st.u - 0.6) / 0.4) * (1 - (st.detail || 0)); this.center.mat.color.setScalar(0.8);
      this.centerBg.material.opacity = 0.82 * this.center.mat.opacity; this.centerRing.material.opacity = 0.7 * this.center.mat.opacity;
      // 引き出し線（選んだ扇の外から右上へ）
      const a = F.am, p0 = P(R2.out + 0.13, a), dir = Math.cos(M(a)) >= -0.3 ? 1 : -1;
      const p1 = [p0[0] + dir * 0.55, p0[1] + 0.04, 0], p2 = [p1[0] + dir * 0.95, p1[1], 0];
      const pos = this.callLine.geometry.attributes.position; pos.setXYZ(0, p0[0], p0[1], 0); pos.setXYZ(1, ...p1); pos.setXYZ(2, ...p2); pos.needsUpdate = true;
      this.callLine.material.opacity = ease((st.u - 0.8) / 0.2) * (1 - (st.detail || 0)) * (F.det ? 0 : 1);
      this.callText.mesh.position.set(p1[0] + dir * 0.55, p1[1] - 0.17, 0.1);
      this.callText.draw(`${F.f.c}|${st.receipt}|${dir}`, (c, w, h) => {
        glowText(c, F.f.c + '  ·  TARGET', 10, 36, font('mono', 40), '#ff9a7e', '#ff5a36', 'left', 4);
        glowText(c, 'TWIST HAND = TURN DIAL', 10, 100, font('mono', 34), '#a9c3cc', '#0b3a48', 'left', 3);
        glowText(c, st.receipt || 'GRIP / HOLD 0.3s = SEND', 10, 160, font('mono', 34), st.receipt ? '#ffd9cf' : '#a9c3cc', st.receipt ? '#ff5a36' : '#0b3a48', 'left', 3);
      });
      this.callText.mat.opacity = this.callLine.material.opacity;
    }
  }
}
