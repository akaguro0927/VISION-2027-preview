// 1巡目（ORBIT のコマ）の上に重ねる「新しいアイコン・名前」と「選択メーター」、下の「折りたたみ帯（前後のページ）」。
// 選択OKの合図：外周の18マスが1秒で満ちる → アイコンの輪が1周 → 確定でオレンジ・輪が45°回る・LOCKED の札。
// 機器が5台より多いときは、下の帯（PREV ／ NEXT）に手を置くとページが入れ替わる（コマの絵がカードのように裏返る）。
// 単位はホイールのモデル単位（ベゼルの半径＝1.08）。tilt の中の r1 グループ（モデルと同じ拡大率）に置く。
import * as THREE from 'three';
import { CanvasPlane, drawIcon, glowText, font } from './icons.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const M = (a) => (90 - a) * D2R;     // 真上から時計回りの度 → three.js の角度
export const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
export const FOLD = { r0: 1.12, r1: 1.22, next: [158, 179.4], prev: [180.6, 202] };   // 下の帯（真上から時計回りの度）

// 弧に並ぶマス（ring1 / ring2 共通）。a0→a1 の順に 0,1,2… と番号。光ったマスは外側に伸びる
export function cellGeometry(n, a0, a1, gapRad) {
  const pos = [], ang = [], side = [], cell = [], idx = [];
  for (let k = 0; k < n; k++) {
    const b0 = a0 + (a1 - a0) * k / n + Math.sign(a1 - a0) * gapRad, b1 = a0 + (a1 - a0) * (k + 1) / n - Math.sign(a1 - a0) * gapRad;
    const v = pos.length / 3;
    for (const [a, s] of [[b0, 0], [b1, 0], [b0, 1], [b1, 1]]) { pos.push(0, 0, 0); ang.push(a); side.push(s); cell.push(k); }
    idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAng', new THREE.Float32BufferAttribute(ang, 1));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cell, 1));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  return g;
}
export function cellMaterial(r0, r1, r1lit, on, off) {
  return new THREE.ShaderMaterial({
    ...ADD, side: THREE.DoubleSide,
    uniforms: { uR0: { value: r0 }, uR1: { value: r1 }, uR1b: { value: r1lit }, uFill: { value: 0 }, uOn: { value: new THREE.Color(on) }, uOff: { value: new THREE.Color(off) }, uK: { value: 1 } },
    vertexShader: `attribute float aAng, aSide, aCell; uniform float uR0, uR1, uR1b, uFill; varying float vLit;
      void main(){ vLit = step(aCell + 0.5, uFill); float r = aSide < .5 ? uR0 : mix(uR1, uR1b, vLit);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(cos(aAng) * r, sin(aAng) * r, 0., 1.); }`,
    fragmentShader: `uniform vec3 uOn, uOff; uniform float uK; varying float vLit; void main(){ gl_FragColor = vec4(mix(uOff, uOn, vLit) * uK, 1.); }`,
  });
}
function band(r0, r1, a0, a1, color, k) { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 32, 1, M(a1), (a1 - a0) * D2R), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD, side: THREE.DoubleSide })); return m; }
function outline(r0, r1, a0, a1, color, k) {
  const p = []; const n = 24; const P = (r, a) => new THREE.Vector3(Math.cos(M(a)) * r, Math.sin(M(a)) * r, 0);
  for (let i = 0; i <= n; i++) p.push(P(r1, a0 + (a1 - a0) * i / n)); for (let i = n; i >= 0; i--) p.push(P(r0, a0 + (a1 - a0) * i / n)); p.push(p[0].clone());
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD }));
}

// コマの紋章：外の溜め輪 ／ 状態のゲージ（270°、今の値） ／ 四隅の括弧 ／ 内の円盤 ／ 2色のアイコン ／ 番号
function paintEmblem(c, w, h, e) {
  const cx = w / 2, cy = h / 2, R = w * 0.25;
  if (e.empty) { c.setLineDash([6, 8]); c.lineWidth = 2; c.strokeStyle = 'rgba(65,220,255,.35)'; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke(); return; }
  const L = e.isLock, H = e.isHot, main = L ? '#ff5a36' : '#41dcff', soft = L ? 'rgba(255,90,54,' : 'rgba(65,220,255,';
  c.save(); c.globalAlpha = e.on || L ? 1 : 0.6;
  // 内の円盤（薄い塗り・細い輪・内側の細かい目盛り）
  const g = c.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  g.addColorStop(0, soft + (L ? '.28)' : H ? '.22)' : '.13)')); g.addColorStop(1, soft + '.02)');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
  c.lineWidth = 2; c.strokeStyle = soft + '.55)'; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
  c.strokeStyle = soft + '.35)'; c.lineWidth = 1.5;
  for (let i = 0; i < 48; i++) { const a = i * TAU / 48, r0 = R - (i % 4 ? 5 : 10); c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * (R - 1), cy + Math.sin(a) * (R - 1)); c.stroke(); }
  // 状態のゲージ（左下から右下へ 270°・24マス＝今の値）
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, n = 24, rg = R + 13;
  c.lineWidth = 7; c.lineCap = 'butt';
  for (let i = 0; i < n; i++) {
    const b0 = a0 + sweep * i / n + 0.025, b1 = a0 + sweep * (i + 1) / n - 0.025, lit = i < e.fq;
    c.strokeStyle = lit ? main : soft + '.16)'; c.shadowColor = lit ? main : 'rgba(0,0,0,0)'; c.shadowBlur = lit ? 8 : 0;
    c.beginPath(); c.arc(cx, cy, rg, b0, b1); c.stroke();
  }
  c.shadowBlur = 0;
  // 四隅の括弧（確定で 45° 回る）
  c.strokeStyle = L ? '#ff5a36' : H ? '#c8f6ff' : soft + '.7)'; c.lineWidth = 3;
  const rb = R + 30;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2 + e.spin * Math.PI / 4;
    c.beginPath(); c.arc(cx, cy, rb, a - 0.2, a + 0.2); c.stroke();
    c.beginPath(); c.moveTo(cx + Math.cos(a) * (rb - 6), cy + Math.sin(a) * (rb - 6)); c.lineTo(cx + Math.cos(a) * (rb + 8), cy + Math.sin(a) * (rb + 8)); c.stroke();
  }
  // 手を置いている間の溜め（外を1周）
  if (e.p > 0.01 && !L) { c.lineWidth = 6; c.lineCap = 'round'; c.strokeStyle = '#c8f6ff'; c.shadowColor = '#41dcff'; c.shadowBlur = 14; c.beginPath(); c.arc(cx, cy, rb, -Math.PI / 2, -Math.PI / 2 + TAU * e.p); c.stroke(); c.shadowBlur = 0; }
  if (L) { c.setLineDash([5, 9]); c.lineWidth = 2; c.strokeStyle = 'rgba(255,90,54,.6)'; c.beginPath(); c.arc(cx, cy, rb + 14, 0, TAU); c.stroke(); c.setLineDash([]); }
  // 電源の点（ゲージの切れ目＝真下）
  c.beginPath(); c.arc(cx, cy + rg, 6, 0, TAU);
  if (e.on) { c.fillStyle = main; c.shadowColor = main; c.shadowBlur = 10; c.fill(); c.shadowBlur = 0; } else { c.lineWidth = 2; c.strokeStyle = soft + '.6)'; c.stroke(); }
  // 番号（左上）
  c.font = font('mono', 26); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = soft + '.85)';
  c.fillText(String(e.idx).padStart(2, '0'), cx - rb - 6, cy - rb + 4);
  c.restore();
  // アイコン（2色：中を薄く塗り、線を光らせる）
  c.save(); c.shadowColor = main; c.shadowBlur = H || L ? 18 : 10;
  drawIcon(c, e.name, cx, cy, R * 1.12, L ? '#ff7a5a' : H ? '#e6fbff' : e.on ? '#7fe6ff' : '#5f8c99', 2.3, e.on || L ? 0.24 : 0.1);
  c.restore();
}

export class Ring1Overlay {
  constructor(parent, slots, hud) {
    this.root = new THREE.Group(); this.root.name = 'ring1x'; parent.add(this.root);
    this.C = new THREE.Color(hud.color); this.A = new THREE.Color(hud.accent);
    this.items = slots.map((mid, i) => {
      const g = new THREE.Group(); this.root.add(g);
      const icon = new CanvasPlane(0.42, 0.42, 1100, { order: 12 });
      icon.mesh.position.set(Math.cos(mid) * 0.7, Math.sin(mid) * 0.7 + 0.05, 0);
      g.add(icon.mesh);
      const name = new CanvasPlane(0.5, 0.18, 1100, { order: 12 });
      name.mesh.position.set(Math.cos(mid) * 0.7, Math.sin(mid) * 0.7 - 0.19, 0.005);
      g.add(name.mesh);
      // 外周のメーター（18マス、時計回りに満ちる＝角度が減る向き）
      const a0 = mid + 27 * D2R, a1 = mid - 27 * D2R;
      const meter = new THREE.Mesh(cellGeometry(18, a0, a1, 0.45 * D2R), cellMaterial(0.958, 0.982, 1.0, this.C.clone().multiplyScalar(2.2), this.C.clone().multiplyScalar(0.16)));
      meter.renderOrder = 11; g.add(meter);
      const read = new CanvasPlane(0.2, 0.07, 1100, { order: 12 });
      read.mesh.position.set(Math.cos(a1 - 4 * D2R) * 1.05, Math.sin(a1 - 4 * D2R) * 1.05, 0);
      g.add(read.mesh);
      const stamp = new CanvasPlane(0.4, 0.1, 1100, { order: 13 });
      stamp.mesh.position.set(Math.cos(mid) * 0.47, Math.sin(mid) * 0.47, 0.03);
      g.add(stamp.mesh);
      return { i, mid, g, icon, name, meter, read, stamp, p: 0, lockT: 0, spin: 0 };
    });
    // 下の折りたたみ帯（PREV ／ NEXT）
    const fold = this.fold = new THREE.Group(); this.root.add(fold);
    this.foldParts = {};
    for (const side of ['prev', 'next']) {
      const [a0, a1] = FOLD[side];
      const bg = band(FOLD.r0, FOLD.r1, a0, a1, this.C, 0.12), ol = outline(FOLD.r0, FOLD.r1, a0, a1, this.C, 0.9);
      const cells = new THREE.Mesh(cellGeometry(12, side === 'next' ? M(a0) : M(a1), side === 'next' ? M(a1) : M(a0), 0.3 * D2R), cellMaterial(FOLD.r1 + 0.012, FOLD.r1 + 0.022, FOLD.r1 + 0.03, this.A.clone().multiplyScalar(2.2), this.C.clone().multiplyScalar(0.0)));
      const lab = new CanvasPlane(0.36, 0.1, 1000, { order: 13 }); const am = (a0 + a1) / 2;
      lab.mesh.position.set(Math.cos(M(am)) * 1.31, Math.sin(M(am)) * 1.31, 0.01);
      fold.add(bg, ol, cells, lab.mesh);
      this.foldParts[side] = { bg, ol, cells, lab };
    }
    this.dots = new CanvasPlane(0.24, 0.06, 1000, { order: 13 }); this.dots.mesh.position.set(0, -1.4, 0.01); fold.add(this.dots.mesh);
  }

  // o: { names, codes, hot, prog, locked, lifts, solid, dim, page, pages, foldSide, foldP, swap }
  update(dt, t, o) {
    const { names, codes, hot, prog, locked, lifts, solid, dim } = o;
    this.root.visible = solid > 0.02;
    this.items.forEach((it) => {
      const empty = !codes[it.i];
      const isLock = it.i === locked, isHot = it.i === hot && !isLock;
      const p = isLock ? 1 : isHot ? prog : 0;
      it.p += (p - it.p) * Math.min(1, dt * 18);
      it.lockT = isLock ? Math.min(1, it.lockT + dt * 3) : Math.max(0, it.lockT - dt * 4);
      it.spin += ((isLock ? 1 : 0) - it.spin) * Math.min(1, dt * 8);
      it.g.position.z = 0.082 + (lifts[it.i] || 0);
      // ページをめくる動き：コマごとに少しずらしてカードのように裏返る
      const sw = Math.min(1, Math.max(0, (o.swap || 0) * 1.5 - it.i * 0.1)), flip = Math.sin(Math.PI * sw);
      // 出てくる順番：真上のコマから時計回りに1つずつ点く（少し大きく跳ねて収まる）
      const ap = Math.min(1, Math.max(0, (o.intro ?? 1) * 1.7 - it.i * 0.14));
      const pop = ap <= 0 ? 0 : 1 + 2.70158 * Math.pow(ap - 1, 3) + 1.70158 * Math.pow(ap - 1, 2);
      const fade = (1 - 0.75 * dim * (isLock ? 0 : 1)) * solid * (1 - flip * 0.9) * (empty ? 0.35 : 1) * Math.min(1, ap * 2);
      it.icon.mesh.rotation.y = it.name.mesh.rotation.y = sw < 0.5 ? Math.PI * sw : Math.PI * (sw - 1);   // 後半は表から入ってくる（裏の鏡文字を見せない）
      it.icon.mesh.scale.setScalar(0.4 + 0.6 * pop); it.name.mesh.scale.setScalar(0.7 + 0.3 * Math.min(1, ap * 1.5));
      // メーター（点検：出てきた直後に一度だけ満ちて引く）
      const boot = Math.min(1, Math.max(0, ((o.intro ?? 1) - 0.3 - it.i * 0.06) / 0.5)), bootFill = (o.intro ?? 1) < 1 ? Math.sin(Math.PI * boot) * 18 : 0;
      const u = it.meter.material.uniforms;
      u.uFill.value = isLock ? 18 : Math.max(it.p * 18, bootFill);
      u.uOn.value.copy(isLock ? this.A : this.C).multiplyScalar(isLock ? 2.6 : 2.2);
      u.uOff.value.copy(this.C).multiplyScalar(isHot || isLock ? 0.2 : 0.08);
      u.uK.value = fade * (0.6 + (isHot ? 0.4 : 0) + (isLock ? 0.4 : 0));
      // アイコン
      const name = names[it.i] || 'DETAIL';
      const q = Math.round(it.p * 40), s = Math.round(it.spin * 20);
      const stt = (o.states || [])[it.i] || { on: true, text: '', frac: 0 };
      const fq = Math.round(stt.frac * 24);
      it.icon.draw(`${name}|${q}|${s}|${isLock}|${isHot}|${empty}|${stt.on}|${fq}`, (c, w, h) => paintEmblem(c, w, h, { name, empty, isLock, isHot, p: it.p, spin: it.spin, on: stt.on, fq, idx: it.i + 1 + (o.page || 0) * 5 }));
      it.icon.mat.opacity = fade;
      // 名前（モデルの刻印の代わり。ページで入れ替わる）
      const code = codes[it.i] || '—';
      it.name.draw(`${code}|${isLock}|${isHot}|${stt.text}`, (c, w, h) => {
        glowText(c, code, w / 2, h * 0.33, font('label', 74), isLock ? '#ffb39f' : isHot ? '#ffffff' : '#bfe9f4', isLock ? '#ff5a36' : '#41dcff', 'center', 10);
        if (!empty && stt.text) glowText(c, stt.text, w / 2, h * 0.78, font('mono', 52), stt.on ? (isLock ? '#ffd9cf' : '#7fe6ff') : '#6f8c96', stt.on ? (isLock ? '#ff5a36' : '#0b6a80') : 'rgba(0,0,0,0)', 'center', 3);
      });
      it.name.mat.opacity = fade;
      it.read.draw(`${isHot ? q : -1}|${isLock}`, (c, w, h) => {
        if (!isHot && !isLock) return;
        glowText(c, isLock ? '1.0s' : (it.p).toFixed(1) + 's', 4, h / 2, font('mono', 44), isLock ? '#ffb39f' : '#c8f6ff', isLock ? '#ff5a36' : '#41dcff', 'left');
      });
      it.read.mat.opacity = fade;
      const lk = Math.round(it.lockT * 10);
      it.stamp.draw(`${lk}`, (c, w, h) => {
        if (lk === 0) return;
        c.globalAlpha = it.lockT;
        const pad = 14, sk = 18;
        c.save(); c.shadowColor = '#ff5a36'; c.shadowBlur = 18; c.strokeStyle = '#ff5a36'; c.lineWidth = 3; c.fillStyle = 'rgba(255,90,54,.18)';
        c.beginPath(); c.moveTo(pad, pad); c.lineTo(w - pad, pad); c.lineTo(w - pad - sk, h - pad); c.lineTo(pad + sk, h - pad); c.closePath(); c.fill(); c.stroke();
        c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(w * 0.2, h * 0.5); c.lineTo(w * 0.235, h * 0.66); c.lineTo(w * 0.3, h * 0.34); c.stroke(); c.restore();
        glowText(c, 'LOCKED', w * 0.6, h / 2 + 2, font('label', 58), '#ffb39f', '#ff5a36', 'center', 8);
      });
      it.stamp.mat.opacity = solid;
    });
    // 下の折りたたみ帯
    const many = o.pages > 1;
    this.fold.visible = many && solid > 0.02;
    if (!this.fold.visible) return;
    const fk = solid * (1 - 0.85 * dim) * Math.min(1, Math.max(0, ((o.intro ?? 1) - 0.7) / 0.3));
    for (const side of ['prev', 'next']) {
      const P = this.foldParts[side], on = o.foldSide === side, pr = on ? o.foldP : 0;
      P.bg.material.color.copy(on ? this.A : this.C).multiplyScalar(0.22 + 0.3 * pr); P.bg.material.opacity = fk;
      P.ol.material.color.copy(on ? this.A : this.C).multiplyScalar(on ? 2 : 0.9); P.ol.material.opacity = fk;
      P.cells.material.uniforms.uFill.value = pr * 12; P.cells.material.uniforms.uK.value = fk;
      P.lab.draw(`${side}|${on}`, (c, w, h) => glowText(c, side === 'prev' ? '‹  PREV' : 'NEXT  ›', w / 2, h / 2, font('label', 50), on ? '#ffd9cf' : '#9fd7e6', on ? '#ff5a36' : '#41dcff', 'center', 8));
      P.lab.mat.opacity = fk;
    }
    this.dots.draw(`${o.page}|${o.pages}`, (c, w, h) => {
      const n = o.pages, gap = 34, x0 = w / 2 - (n - 1) * gap / 2;
      for (let k = 0; k < n; k++) { c.beginPath(); c.arc(x0 + k * gap, h / 2, k === o.page ? 9 : 6, 0, TAU); c.fillStyle = k === o.page ? '#ff5a36' : 'rgba(65,220,255,.6)'; c.fill(); }
    });
    this.dots.mat.opacity = fk;
  }
}
