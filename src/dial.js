// 2重目で選んでいる機能の「文字盤（ダイアル）」。奥のホイールの中心から手前へ浮かべ、いつも見る人の方を向く。
// 手首をひねると針が同じ角度だけ回る（1:1）。目盛りの弧の幅＝手首の楽な可動域（menu.dialSpanDeg）。
// 弧の外の「›››」は送り続ける場所：楽な幅より外へひねったままにすると、その向きへ値が進み続ける。
// 単位は cm（画面の面が z=0）。文字は英字のみ。
import * as THREE from 'three';
import { CanvasPlane, drawIcon, font } from './icons.js';
import { fmt, fromFrac, iconOf } from './functions.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const CY = '#41dcff', CYs = '#c8f6ff', OR = '#ff5a36', ORs = '#ffb39f';

// 光る文字（ぼかしは軽く1回だけ。毎フレーム描き直すので重くしない）
function txt(c, s, x, y, f, col, glow, align = 'center', sp = 0) {
  c.save(); c.font = f; c.textAlign = align; c.textBaseline = 'middle'; if (sp) c.letterSpacing = sp + 'px';
  c.shadowColor = glow; c.shadowBlur = 10; c.fillStyle = col; c.fillText(s, x, y); c.restore();
}

export class Dial {
  constructor(scene, hud) {
    this.g = new THREE.Group(); this.g.name = 'dial'; scene.add(this.g);
    this.size = 12;
    this.plane = new CanvasPlane(1, 1, 1024, { normal: true, order: 30 });
    this.plane.mat.depthTest = false;
    this.g.add(this.plane.mesh);
    // ホイールの中心から文字盤へ上がる光の柱
    this.beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: new THREE.Color(hud.color).multiplyScalar(1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.beam.renderOrder = 29; scene.add(this.beam);
    this.xS = null; this.k = 0;
  }

  // st: { k: 見え具合0〜1, f, v, x: 針の位置0〜1（連続）, span(度), jog(-1〜1), live, receipt, code, at: ホイールの中心(Vector3), pos: 文字盤の中心(Vector3), eye, size }
  update(dt, t, st) {
    this.k += ((st.k || 0) - this.k) * Math.min(1, dt * 8);
    const vis = this.k > 0.01 && st.f;
    this.g.visible = this.beam.visible = !!vis;
    if (!vis) { this.xS = null; return; }
    const { f, v } = st;
    this.xS = this.xS == null ? st.x : this.xS + (st.x - this.xS) * Math.min(1, dt * 16);
    const e = ease(this.k), size = st.size || this.size;
    this.g.position.copy(st.pos); this.g.position.y -= (1 - e) * 2;
    this.g.scale.setScalar(size * (0.82 + 0.18 * e));
    this.g.lookAt(st.eye);
    this.plane.mat.opacity = e;
    const bp = this.beam.geometry.attributes.position;
    bp.setXYZ(0, st.at.x, st.at.y, st.at.z); bp.setXYZ(1, st.pos.x, st.pos.y, st.pos.z);   // ホイールの中心から手前の文字盤へ（奥行きの線） bp.needsUpdate = true;
    this.beam.material.opacity = 0.55 * e;

    const x = this.xS, jog = Math.round((st.jog || 0) * 4), receipt = st.receipt, blink = Math.floor(t * 3) % 2;
    const key = `${f.c}|${v}|${x.toFixed(3)}|${jog}|${receipt}|${st.live}|${jog ? blink : 0}|${st.code}`;
    this.plane.draw(key, (c, W, H) => this.paint(c, W, H, st, x, jog, receipt, blink));
  }

  paint(c, W, H, st, x, jog, receipt, blink) {
    const { f, v } = st, span = st.span, cx = W / 2, cy = H * 0.56;
    const A = (a) => (a - 90) * D2R;                     // 真上から時計回りの度 → canvas の角度
    const half = span / 2, aNeedle = (x - 0.5) * span;
    const R0 = 300, R1 = 396;                            // 目盛りの弧（マス）
    // 下敷き（暗い円。部屋や粒子の上でも読めるように）
    c.save();
    const bg = c.createRadialGradient(cx, cy, 60, cx, cy, 470);
    bg.addColorStop(0, 'rgba(2,10,14,.86)'); bg.addColorStop(0.8, 'rgba(2,10,14,.72)'); bg.addColorStop(1, 'rgba(2,10,14,0)');
    c.fillStyle = bg; c.beginPath(); c.arc(cx, cy, 470, 0, TAU); c.fill();
    // 外の輪と細かい目盛り（ゆっくり回る感じは要らない：読みやすさ優先で止める）
    c.strokeStyle = 'rgba(65,220,255,.35)'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 448, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(65,220,255,.22)'; c.lineWidth = 2;
    for (let a = 0; a < 360; a += 3) { const r1 = a % 15 === 0 ? 432 : 440; c.beginPath(); c.moveTo(cx + Math.cos(A(a)) * r1, cy + Math.sin(A(a)) * r1); c.lineTo(cx + Math.cos(A(a)) * 448, cy + Math.sin(A(a)) * 448); c.stroke(); }
    // 可動域の目安（手首の楽な幅）：弧の両端に「手首」の印
    // マス
    const n = f.k === 'e' ? f.o.length : f.k === 't' ? 2 : 20, gap = f.k === 'r' ? 0.9 : 2.2;
    for (let k = 0; k < n; k++) {
      const a0 = -half + span * k / n + gap, a1 = -half + span * (k + 1) / n - gap;
      const on = f.k === 'r' ? (k + 0.5) / n <= x : (f.k === 'e' ? k === v : (k === 1) === !!v);
      c.beginPath(); c.arc(cx, cy, R1, A(a0), A(a1)); c.arc(cx, cy, R0, A(a1), A(a0), true); c.closePath();
      c.fillStyle = on ? (f.k === 'r' ? 'rgba(65,220,255,.85)' : 'rgba(255,90,54,.85)') : 'rgba(65,220,255,.12)';
      c.shadowColor = on ? (f.k === 'r' ? CY : OR) : 'transparent'; c.shadowBlur = on ? 14 : 0; c.fill(); c.shadowBlur = 0;
      c.strokeStyle = 'rgba(65,220,255,.45)'; c.lineWidth = 1.5; c.stroke();
    }
    // 目盛りの文字（両端と真ん中。選択肢はそれぞれの名前）
    const lab = (a, s, hot) => txt(c, s, cx + Math.cos(A(a)) * 252, cy + Math.sin(A(a)) * 252, font('label', 44), hot ? '#ffffff' : '#9fd7e6', hot ? OR : '#0b3a48', 'center', 3);
    if (f.k === 'r') { lab(-half, fmt(f, f.min)); lab(0, fmt(f, fromFrac(f, 0.5))); lab(half, fmt(f, f.max)); }
    else for (let k = 0; k < n; k++) lab(-half + span * (k + 0.5) / n, f.k === 't' ? (k ? 'ON' : 'OFF') : f.o[k], f.k === 'e' ? k === v : (k === 1) === !!v);
    // 端の向こうの「送り続ける」場所
    for (const s of [-1, 1]) {
      const lit = Math.sign(jog) === s, a = s * (half + 13);
      c.save(); c.translate(cx + Math.cos(A(a)) * (R0 + R1) / 2, cy + Math.sin(A(a)) * (R0 + R1) / 2); c.rotate(A(a) + Math.PI / 2);
      txt(c, s > 0 ? '›››' : '‹‹‹', 0, 0, font('label', 46), lit ? (blink ? '#ffffff' : ORs) : 'rgba(159,215,230,.45)', lit ? OR : 'transparent');
      c.restore();
    }
    // 針（手首と同じ角度で回る）
    c.save(); c.translate(cx, cy); c.rotate(A(aNeedle) + Math.PI / 2);
    c.shadowColor = OR; c.shadowBlur = 18; c.fillStyle = '#ff6a48';
    c.beginPath(); c.moveTo(-7, -150); c.lineTo(7, -150); c.lineTo(3, -R1 - 22); c.lineTo(-3, -R1 - 22); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(0, -R1 - 30); c.lineTo(-16, -R1 - 58); c.lineTo(16, -R1 - 58); c.closePath(); c.fill();
    c.restore();
    // 中央：機能のアイコン・名前・大きな値
    c.strokeStyle = 'rgba(65,220,255,.6)'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 142, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,90,54,.7)'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, 142, A(-30), A(30)); c.stroke();
    drawIcon(c, iconOf(f), cx, cy - 78, 54, CYs, 2.2);
    txt(c, fmt(f, v), cx, cy + 6, font('mono', f.k === 'r' ? 104 : 84), '#ffffff', CY);
    txt(c, f.c, cx, cy + 92, font('label', 40), ORs, OR, 'center', 8);
    // 上：機器の名前　下：やり方と送信の状態
    txt(c, (st.code || '') + '  ·  ADJUST', cx, 54, font('label', 38), '#9fd7e6', '#0b3a48', 'center', 10);
    txt(c, receipt || (st.live ? 'HOLD STILL = SEND' : 'TWIST YOUR HAND'), cx, cy + 168, font('mono', 40), receipt ? ORs : CYs, receipt ? OR : '#0b3a48', 'center', 3);
    // 手首の絵（ひねる向きの矢印）
    if (!st.live && !receipt) {
      c.strokeStyle = 'rgba(200,246,255,.8)'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, cy + 238, 34, A(-60), A(60)); c.stroke();
      for (const s of [-1, 1]) { const a = A(s * 60), px = cx + Math.cos(a) * 34, py = cy + 238 + Math.sin(a) * 34; c.beginPath(); c.moveTo(px, py); c.lineTo(px - s * 4, py - 14); c.moveTo(px, py); c.lineTo(px + s * 13, py - 3); c.stroke(); }
    }
    c.restore();
  }
}
