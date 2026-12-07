// DETAIL を選ぶと横に出る「3Dウィンドウ」。画面の奥行きの中に、層をずらして重ねた透明な板として置く。
//   奥(-3cm) オレンジの影の枠 ／ -0.8・-0.4cm ガラスの厚み ／ 0 本体（操作できる面・透明寄り）／ +1cm 波形 ／
//   +1.5cm 四隅の金具・見出し・命令の記録 ／ +2.6cm 浮いている大きな値 ／ +4cm 機器の立体映像（LIVE 3D PREVIEW）
// 開くときの演出：①枠の線が一周して描かれる ②上から光の線が降りて中身が現れる ③ホログラムのちらつき ④層が奥行き方向に分かれる
// 映像の窓：照明なら、明るさ＝光の粒の量、色温度＝粒の色（暖色〜白）。電源 OFF で光が止まる。床の格子と、上下する走査の輪。
// 単位は cm（画面の中心が原点、画面の面が z=0）。頭の追跡で見る位置が変わると、層どうしがずれて立体に見える。
import * as THREE from 'three';
import { CanvasPlane, glowText, font } from './icons.js';
import { frac, fmt } from './functions.js';
import { drawDeviceWire } from './detail_shapes.js';

const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const W = 20, H = 26, PX = 50;                    // 20×26cm、1cm＝50px
export const DETAIL_SIZE_CM = { w: W, h: H };
const CW = W * PX, CH = H * PX;
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
const VP = { x: 452, y: 24, w: 508, h: 300 };    // 映像の窓（キャンバスの px）
export const DEPTH_CM = -45, EYE_CM = 90;               // 置く奥行き（ホイールは -60）と、ふだんの目の位置
const px2cm = (x, y) => [x / PX - W / 2, H / 2 - y / PX];
const INTENT_FILL = { candidate: 'rgba(65,220,255,.42)', confirmed: 'rgba(255,154,84,.52)' };

function rectLine(w, h, color, k, n = 0) {
  const c = [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2], [-w / 2, -h / 2], [-w / 2, h / 2]], pts = [];
  if (!n) c.forEach(([x, y]) => pts.push(new THREE.Vector3(x, y, 0)));
  else for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) { const t = i / n; pts.push(new THREE.Vector3(c[s][0] + (c[s + 1][0] - c[s][0]) * t, c[s][1] + (c[s + 1][1] - c[s][1]) * t, 0)); }
  if (n) pts.push(pts[0].clone());
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...ADD }));
}
const lineSegs = (arr, col, k) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), ...ADD })); };

export class DetailPanel {
  constructor(scene, hud) {
    this.C = new THREE.Color(hud.color); this.A = new THREE.Color(hud.accent);
    this.g = new THREE.Group(); this.g.name = 'detail'; scene.add(this.g);
    this.slab = new THREE.Group(); this.g.add(this.slab);
    this.layers = [];
    const L = (obj, z) => { this.slab.add(obj); this.layers.push([obj, z]); return obj; };
    const back = rectLine(W, H, this.A, 1.2); back.position.set(1.2, -1.2, 0); const bk = new THREE.Group(); bk.add(back); L(bk, -3);
    L(rectLine(W, H, this.C, 0.35), -0.8); L(rectLine(W, H, this.C, 0.5), -0.4);
    // 本体（上から現れる）
    this.glass = new CanvasPlane(W, H, PX, { normal: true, order: 20 }); L(this.glass.mesh, 0);
    this.reveal = { value: 0 };
    this.glass.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uReveal = this.reveal;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uReveal;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n  if (vMapUv.y < 1.0 - uReveal) discard;');
    };
    this.scan = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.2, 0.12), new THREE.MeshBasicMaterial({ color: this.C.clone().multiplyScalar(3), ...ADD, side: THREE.DoubleSide }));
    this.scan.renderOrder = 25; L(this.scan, 0.05);
    // 枠が一周して描かれる線
    this.trace = rectLine(W + 0.3, H + 0.3, this.C, 2.2, 120); this.trace.renderOrder = 26; L(this.trace, 0.06);
    // 四隅の金具と見出し
    const br = new THREE.Group(); const k = 1.6, q = [];
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { const x = sx * (W / 2 + 0.5), y = sy * (H / 2 + 0.5); q.push(x, y, 0, x - sx * k, y, 0, x, y, 0, x, y - sy * k, 0); }
    br.add(lineSegs(q, this.C, 2));
    this.title = new CanvasPlane(12, 1.2, 50, { order: 21 }); this.title.mesh.position.set(-W / 2 + 6.5, H / 2 + 1.6, 0); br.add(this.title.mesh);
    this.title.draw('t', (c, w, h) => glowText(c, 'VISION  /  FINE CONTROL', 4, h / 2, font('mono', 30), '#7fe6ff', '#41dcff', 'left', 6));
    // 命令の記録（左の外に浮かぶ列）
    this.logPlane = new CanvasPlane(6.2, 12, 50, { order: 21 }); this.logPlane.mesh.position.set(-W / 2 - 3.9, 3, 0); br.add(this.logPlane.mesh);
    L(br, 1.5);
    // 波形（主な値のこの数秒の動き）
    this.waveN = 120; this.hist = new Array(this.waveN).fill(0.5);
    this.wave = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new Array(this.waveN).fill(0).map(() => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: this.A.clone().multiplyScalar(2.2), ...ADD }));
    this.wave.frustumCulled = false; const wv = new THREE.Group(); wv.add(this.wave); L(wv, 1.0);
    // 浮いている大きな値（映像の窓の右上）
    this.read = new CanvasPlane(4.6, 2.6, 60, { order: 22 }); const [rx, ry] = px2cm(VP.x + VP.w - 120, VP.y + 70); this.read.mesh.position.set(rx, ry, 0); const rd = new THREE.Group(); rd.add(this.read.mesh); L(rd, 2.6);
    // 機器の立体映像（映像の窓の中）
    const [mx, my] = px2cm(VP.x + VP.w * 0.36, VP.y + VP.h * 0.4);
    this.model = new THREE.Group(); this.model.position.set(mx, my, 0); this.model.scale.setScalar(0.6); const md = new THREE.Group(); md.add(this.model); L(md, 4);
    this.hits = []; this.key = null; this.p = 0; this.waveT = 0;
    this.ray = new THREE.Raycaster();
    this.overRoom();
  }

  // 奥に置いても、部屋の物（ロボットの腕・台）に隠されないようにする（ホログラムとして常に手前に描く。立体感は頭の動きのずれで出る）
  overRoom() { this.g.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.depthTest = false; }); }

  setDevice(dev, fns) {
    this.dev = dev; this.fns = fns.map((f, i) => ({ ...f, i })).filter(f => f.k !== 'd'); this.key = null;
    this.model.traverse(part => {
      part.geometry?.dispose();
      part.material?.dispose();
    });
    this.model.clear();
    this.model.add(this.buildWire(dev.id));
    this.overRoom();
    this.hist.fill(0.5);
  }

  // 機器の線画と、光の粒・床の格子・走査の輪
  buildWire(id) {
    const C = this.C, A = this.A, g = new THREE.Group(), pts = [], warm = [];
    const ring = (r, y, n = 48, arr = pts) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2; arr.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(b) * r, y, Math.sin(b) * r); } };
    if (id === 'light') {
      pts.push(0, 3.2, 0, 0, 1.2, 0); ring(0.6, 1.2); ring(2.2, 0);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; pts.push(Math.cos(a) * 0.6, 1.2, Math.sin(a) * 0.6, Math.cos(a) * 2.2, 0, Math.sin(a) * 2.2); }
      ring(3.4, -2.6, 64, warm);
    } else {
      drawDeviceWire(id, pts, warm);
    }
    g.add(lineSegs(pts, C, 1.8), lineSegs(warm, A, 1.0));
    // 床の格子
    const fl = []; for (let i = -4; i <= 4; i++) { fl.push(i, -2.62, -4, i, -2.62, 4, -4, -2.62, i, 4, -2.62, i); }
    this.floor = lineSegs(fl, C, 0.25); g.add(this.floor);
    // 走査の輪
    const sr = []; ring(3.6, 0, 96, sr); this.scanRing = lineSegs(sr, C, 1.4); g.add(this.scanRing);
    // 光の粒（照明は円錐に降る。ほかの機器は機器のまわりを漂う）
    const n = 700, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) seed.set([Math.random(), Math.random(), Math.random()], i * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    this.beam = new THREE.Points(geo, new THREE.ShaderMaterial({ ...ADD, uniforms: { uT: { value: 0 }, uCol: { value: new THREE.Color(1, 0.8, 0.6) }, uK: { value: 1 }, uCone: { value: id === 'light' ? 1 : 0 } },
      vertexShader: `attribute vec3 seed; uniform float uT, uCone; varying float vA;
        void main(){ float f = fract(seed.x + uT * (0.25 + seed.y * 0.35)); float a = seed.z * 6.2832;
          vec3 p; if (uCone > .5) { float y = -f * 2.6; float r = (0.3 + 3.1 * f) * sqrt(seed.y); p = vec3(cos(a) * r, y, sin(a) * r); vA = sin(3.1416 * f); }
          else { float r = 1.6 + seed.y * 1.6; p = vec3(cos(a + uT * .3) * r, (f - .5) * 3.0, sin(a + uT * .3) * r); vA = sin(3.1416 * f) * .6; }
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = 3.0 * (60. / max(8., -mv.z)); }`,
      fragmentShader: `uniform vec3 uCol; uniform float uK; varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(uCol * smoothstep(.5, 0., d) * vA * uK, 1.); }` }));
    this.beam.frustumCulled = false; g.add(this.beam);
    g.rotation.x = 0.32;
    return g;
  }

  pick(eye, cursor, assist) {
    if (this.p < 0.95 || !cursor) return null;
    const o = new THREE.Vector3(eye.x, eye.y, eye.z), d = new THREE.Vector3(cursor.x - eye.x, cursor.y - eye.y, -eye.z).normalize();
    this.ray.set(o, d);
    const hit = this.ray.intersectObject(this.glass.mesh, false)[0];
    if (!hit || !hit.uv) return null;
    const x = hit.uv.x * CW, y = (1 - hit.uv.y) * CH;
    if (assist) {
      if (this.assistHitsSource !== this.hits) {
        this.assistHitsSource = this.hits;
        this.assistTargets = this.hits.map(r => ({ id: r.id, left: r.x / CW, right: (r.x + r.w) / CW,
          top: r.y / CH, bottom: (r.y + r.h) / CH }));
      }
      const result = assist.sample({ windowId: this.dev.id, ownerId: cursor.ownerId, handId: cursor.handId,
        timeMs: cursor.timeMs, point: { x: x / CW, y: y / CH }, targets: this.assistTargets });
      if (result) {
        const h = this.hits.find(r => r.id === result.target);
        return { id: null, ...h, px: result.x * CW, py: result.y * CH };
      }
    }
    const h = this.hits.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    return h ? { ...h, px: x, py: y } : { id: null, px: x, py: y };
  }

  // st: { p: 開き具合0〜1, vals, hover(id), hp(0〜1), preset, receipt, x(cm), log }
  //     pip: true のとき x, y＝画面の面の上の中心（cm）、scale＝大きさ、side＝出てくる向き（1＝右から・-1＝左から）
  update(dt, t, st) {
    this.p = st.p;
    this.g.visible = st.p > 0.002;
    if (!this.g.visible) return;
    const e = ease(st.p), e2 = ease((st.p - 0.45) / 0.55);
    // 画面の面に貼りつけず、ホイールと同じく奥に浮かせる（11/17）。奥へ置いたぶん大きくして、見かけの大きさは前と同じにする
    const Z = DEPTH_CM, K = (EYE_CM - Z) / (EYE_CM - 2) * 0.85;   // 0.85＝前より少し小さく見せて、部屋の中に置いた感じを出す
    if (st.pip) {
      // 12/05（仮）ピクチャインピクチャ：st.x, st.y は画面の面の上の位置（cm）。そこに見えるよう奥へ置き、正面を向けて少し小さくする
      const F = (EYE_CM - Z) / EYE_CM;
      this.g.position.set(st.x * F, st.y * F - (1 - e) * 3, Z);
      this.g.scale.setScalar(K * (st.scale ?? 1) * (0.92 + 0.08 * e));
      this.slab.rotation.y = (st.side ?? 1) * (1 - e) * 0.5;
    } else {
      this.g.position.set((st.x + (1 - e) * 10) * K, 0, Z);
      this.g.scale.setScalar(K);
      this.slab.rotation.y = (-75 + 58 * e) * Math.PI / 180;
    }
    this.slab.rotation.x = 0.04;
    this.layers.forEach(([o, z]) => (o.position.z = z * e2));
    // ①枠の線 ②上から現れる ③ちらつき
    const traceP = ease(st.p / 0.45), rev = ease((st.p - 0.2) / 0.6);
    this.trace.geometry.setDrawRange(0, Math.floor(481 * traceP));
    this.trace.material.opacity = 1 - 0.6 * ease((st.p - 0.6) / 0.4);
    this.reveal.value = rev;
    this.scan.position.y = H / 2 - H * rev; this.scan.material.opacity = rev > 0.001 && rev < 0.999 ? 1 : 0;
    const flick = st.p < 0.85 ? 0.7 + 0.3 * Math.random() : 1;
    this.slab.traverse(o => { if (o.material && o !== this.trace && o !== this.scan) o.material.opacity = Math.min(1, st.p * 1.6) * flick; });
    this.glass.mat.color.setScalar(0.74);
    // 映像の窓
    const main = this.fns?.find(f => f.main && f.k === 'r') || this.fns?.find(f => f.k === 'r');
    const pw = this.fns?.find(f => f.c === 'POWER' || f.c === 'LOCK'), tf = this.fns?.find(f => f.c === 'TEMP');
    const on = pw ? !!st.vals[pw.i] : true, mfr = main ? frac(main, st.vals[main.i]) : 0.6;
    if (this.beam) {
      this.beam.material.uniforms.uT.value = t;
      const warm = new THREE.Color(1.0, 0.62, 0.3), cool = new THREE.Color(0.75, 0.88, 1.0);
      const col = tf ? warm.lerp(cool, frac(tf, st.vals[tf.i])) : this.C.clone();
      this.beam.material.uniforms.uCol.value.copy(col).multiplyScalar(1.6);
      this.beam.material.uniforms.uK.value = (on ? 0.25 + 1.2 * mfr : 0.05) * e2;
      this.scanRing.position.y = -2.6 + ((t * 0.45) % 1) * 5.8; this.scanRing.material.opacity = e2 * 0.8;
      this.floor.material.opacity = e2;
    }
    this.model.rotation.y = t * 0.35;
    // 波形：主な値の動き（0.08秒ごと）
    this.waveT += dt;
    if (this.waveT > 0.08) { this.waveT = 0; this.hist.push(on ? mfr : 0); this.hist.shift(); }
    const [x0, y0] = px2cm(VP.x + 16, VP.y + VP.h - 14), wcm = (VP.w - 32) / PX, hcm = 1.6;
    const wp = this.wave.geometry.attributes.position;
    for (let i = 0; i < this.waveN; i++) wp.setXYZ(i, x0 + wcm * i / (this.waveN - 1), y0 + hcm * this.hist[i] + Math.sin(t * 9 + i * 0.5) * 0.04 * (on ? 1 : 0), 0);
    wp.needsUpdate = true; this.wave.material.opacity = e2;
    this.draw(st, t);
    this.logPlane.mesh.visible = !!st.log;
    if (st.log) this.drawLog(st, t);
  }

  drawLog(st, t) {
    const log = st.log || [], blink = Math.floor(t * 2) % 2;
    this.logPlane.draw(`${st.logRevision}|${blink}`, (c, w, h) => {
      glowText(c, 'TX LOG', 10, 24, font('mono', 26), '#7fe6ff', '#41dcff', 'left', 6);
      c.fillStyle = 'rgba(65,220,255,.5)'; c.fillRect(10, 44, w - 20, 1.5);
      if (!log.length) glowText(c, 'WAITING' + (blink ? ' _' : ''), 10, 76, font('mono', 22), '#6f8f99', '#0b3a48', 'left', 2);
      log.slice(0, 9).forEach((r, k) => {
        const y = 82 + k * 60, hh = (n) => String(n).padStart(2, '0'), ts = `${hh(r.t.getHours())}:${hh(r.t.getMinutes())}:${hh(r.t.getSeconds())}`;
        const first = k === 0, a = Math.max(0.25, 1 - k * 0.09);
        c.globalAlpha = a;
        glowText(c, ts, 10, y, font('mono', 22), first ? '#ffb39f' : '#7f9fa9', '#0b3a48', 'left');
        glowText(c, `${r.dev} ${r.c} ${typeof r.v === 'number' ? Math.round(r.v * 10) / 10 : r.v}`, 10, y + 26, font('mono', 26), first ? '#ffffff' : '#a9c3cc', first ? '#ff5a36' : '#0b3a48', 'left');
        glowText(c, r.status, w - 12, y, font('mono', 22), r.ok === false ? '#ffb39f' : '#a9c3cc', '#0b3a48', 'right');
        c.globalAlpha = 1;
      });
    });
  }

  draw(st, t) {
    const dev = this.dev; if (!dev) return;
    const vals = st.display || st.vals, blink = Math.floor(t * 2) % 2;
    const intentFill = INTENT_FILL[st.intent];
    const progress = intentFill ? 0 : st.hp || 0;
    const key = JSON.stringify([vals, st.hover, st.intent, Math.round(progress * 20), st.preset, st.receipt, st.lastStatus, st.localStatus, st.cloudStatus, st.link, Math.floor(t), blink]);
    if (key === this.key) return; this.key = key;
    const hits = []; this.hits = hits;
    this.glass.draw(key, (c, w, h) => {
      // 透明寄りのガラス（奥が少し透ける）
      const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(10,32,42,0.55)'); gr.addColorStop(1, 'rgba(3,10,14,0.66)');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      const sh = c.createLinearGradient(0, 0, w * 0.6, h * 0.35); sh.addColorStop(0, 'rgba(160,240,255,.10)'); sh.addColorStop(1, 'rgba(160,240,255,0)');
      c.fillStyle = sh; c.fillRect(0, 0, w, h);                              // ガラスの映り込み
      c.fillStyle = 'rgba(65,220,255,.035)'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);   // 走査線
      c.strokeStyle = 'rgba(65,220,255,.6)'; c.lineWidth = 2; c.strokeRect(1, 1, w - 2, h - 2);
      // 見出し
      glowText(c, `${String(dev.slot + 1).padStart(2, '0')}  ·  DETAIL`, 40, 64, font('mono', 28), '#8fb0bb', '#0b3a48', 'left', 4);
      glowText(c, dev.code, 36, 146, font('label', 104), '#dff6fc', '#0e5a6e', 'left', 10);
      if (st.link) {
        c.fillStyle = '#41dcff'; c.beginPath(); c.arc(48, 222, 7, 0, 7); c.fill();
        glowText(c, st.link === 'BLUETOOTH' ? 'LOCAL  ·  BLUETOOTH' : `HOME LINK  ·  ${st.link}`, 66, 223, font('mono', 24), '#9fb3bf', '#0b3a48', 'left', 3);
      }
      const observation = st.localStatus || st.cloudStatus;
      const status = observation || st.lastStatus || (st.link && 'READY');
      if (status) {
        const alert = st.receipt || status === 'ERROR';
        glowText(c, status, 40, 274, font('mono', 24), alert ? '#ffd9cf' : '#7fa3ad', alert ? '#ff5a36' : '#0b3a48', 'left', 4);
      }
      if (observation && st.lastStatus) {
        glowText(c, `TX · ${st.lastStatus}`, 40, 308, font('mono', 22), '#9fb3bf', '#0b3a48', 'left', 3);
      }
      // 映像の窓の枠
      c.fillStyle = 'rgba(2,8,12,.45)'; c.fillRect(VP.x, VP.y, VP.w, VP.h);
      c.strokeStyle = 'rgba(65,220,255,.35)'; c.lineWidth = 1.5; c.strokeRect(VP.x, VP.y, VP.w, VP.h);
      c.strokeStyle = '#41dcff'; c.lineWidth = 3; const L = 26;
      for (const [x, y, sx, sy] of [[VP.x, VP.y, 1, 1], [VP.x + VP.w, VP.y, -1, 1], [VP.x, VP.y + VP.h, 1, -1], [VP.x + VP.w, VP.y + VP.h, -1, -1]]) { c.beginPath(); c.moveTo(x + sx * L, y); c.lineTo(x, y); c.lineTo(x, y + sy * L); c.stroke(); }
      if (blink) { c.fillStyle = '#ff3b2a'; c.beginPath(); c.arc(VP.x + 22, VP.y + 24, 7, 0, 7); c.fill(); }
      glowText(c, 'LIVE  ·  3D PREVIEW', VP.x + 38, VP.y + 25, font('mono', 20), '#ffb39f', '#ff5a36', 'left', 3);
      const now = new Date(), tc = [now.getHours(), now.getMinutes(), now.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
      glowText(c, tc, VP.x + VP.w - 16, VP.y + VP.h - 40, font('mono', 18), '#7fa3ad', '#0b3a48', 'right', 2);
      for (let k = 1; k < 4; k++) { c.fillStyle = 'rgba(65,220,255,.12)'; c.fillRect(VP.x + VP.w * k / 4, VP.y + 8, 1, VP.h - 16); }
      // 行
      const dg = c.createLinearGradient(40, 0, w - 40, 0); dg.addColorStop(0, '#41dcff'); dg.addColorStop(1, 'rgba(65,220,255,0)');
      c.fillStyle = dg; c.fillRect(40, 340, w - 80, 2);
      let y = 362; const rowH = Math.min(90, 552 / Math.max(1, this.fns.length));
      this.fns.forEach((f, ri) => {
        const v = vals[f.i], cy = y + rowH / 2, rowHover = st.hover?.endsWith(':' + f.i);
        const isH = rowHover && !intentFill;
        const rowFill = (st.hover === 'slider:' + f.i || st.hover === 'tog:' + f.i) && intentFill;
        c.fillStyle = rowFill || (isH ? 'rgba(65,220,255,.12)' : ri % 2 ? 'rgba(4,14,20,.28)' : 'rgba(4,14,20,.12)'); c.fillRect(30, y + 3, w - 60, rowH - 6);
        if (isH) { c.fillStyle = '#41dcff'; c.fillRect(30, y + 3, 4, rowH - 6); }
        glowText(c, f.c, 48, cy, font('label', 30), isH ? '#ffffff' : '#a9c3cc', '#0b3a48', 'left', 6);
        if (f.k === 'r') {
          const x0 = 230, x1 = 790, fr = v == null ? 0 : frac(f, v);
          c.fillStyle = 'rgba(65,220,255,.18)'; c.fillRect(x0, cy - 4, x1 - x0, 6);
          c.save(); c.shadowColor = '#ff5a36'; c.shadowBlur = 16; const lg = c.createLinearGradient(x0, 0, x1, 0); lg.addColorStop(0, 'rgba(255,90,54,.35)'); lg.addColorStop(1, '#ff5a36'); c.fillStyle = lg; c.fillRect(x0, cy - 4, (x1 - x0) * fr, 6); c.restore();
          for (let k = 0; k <= 40; k++) { const x = x0 + (x1 - x0) * k / 40; c.fillStyle = `rgba(207,233,242,${k % 10 ? 0.25 : 0.55})`; c.fillRect(x, cy + 14, 1.5, k % 10 ? 7 : 14); }
          const kx = x0 + (x1 - x0) * fr;
          c.save(); c.shadowColor = '#ff5a36'; c.shadowBlur = 18; c.fillStyle = '#05080b'; c.strokeStyle = '#ff9a7e'; c.lineWidth = 3; if (v != null) { c.fillRect(kx - 9, cy - 20, 18, 36); c.strokeRect(kx - 9, cy - 20, 18, 36); } c.restore();
          hits.push({ id: 'slider:' + f.i, i: f.i, kind: 'slider', x: x0 - 20, y, w: x1 - x0 + 40, h: rowH, x0, x1 });
          if (isH && progress > 0) { c.fillStyle = '#41dcff'; c.fillRect(x0, y + rowH - 8, (x1 - x0) * progress, 3); }
        } else if (f.k === 't' && v != null) {
          const onv = !!v, x0 = 230;
          c.strokeStyle = onv ? '#ff5a36' : 'rgba(65,220,255,.45)'; c.lineWidth = 2.5; c.fillStyle = onv ? 'rgba(255,90,54,.25)' : 'rgba(5,12,16,.5)';
          c.beginPath(); c.roundRect(x0, cy - 22, 110, 44, 22); c.fill(); c.stroke();
          c.save(); c.shadowColor = onv ? '#ff5a36' : 'transparent'; c.shadowBlur = 16; c.fillStyle = onv ? '#ff5a36' : '#5d6b77'; c.beginPath(); c.arc(onv ? x0 + 88 : x0 + 22, cy, 15, 0, 7); c.fill(); c.restore();
          hits.push({ id: 'tog:' + f.i, i: f.i, kind: 'toggle', x: x0 - 10, y, w: 140, h: rowH });
          if (isH && progress > 0) { c.fillStyle = '#41dcff'; c.fillRect(x0, y + rowH - 8, 110 * progress, 3); }
        } else if (f.k === 'e') {
          const x0 = 230, x1 = 790, bw = (x1 - x0) / f.o.length;
          f.o.forEach((lab, j) => {
            const sel = j === v, bx = x0 + j * bw, id = `opt:${j}:${f.i}`, hv = st.hover === id;
            c.fillStyle = (hv && intentFill) || (sel ? 'rgba(255,90,54,.22)' : hv ? 'rgba(65,220,255,.14)' : 'rgba(65,220,255,.04)'); c.fillRect(bx + 2, cy - 24, bw - 4, 48);
            c.strokeStyle = sel ? '#ff5a36' : 'rgba(65,220,255,.3)'; c.lineWidth = 1.5; c.strokeRect(bx + 2, cy - 24, bw - 4, 48);
            glowText(c, lab, bx + bw / 2, cy + 1, font('mono', 26), sel ? '#ffd9cf' : '#a9c3cc', sel ? '#ff5a36' : '#0b3a48');
            hits.push({ id, i: f.i, j, kind: 'opt', x: bx, y, w: bw, h: rowH });
            if (hv && progress > 0) { c.fillStyle = '#41dcff'; c.fillRect(bx + 2, cy + 28, (bw - 4) * progress, 3); }
          });
        }
        glowText(c, v == null ? 'UNKNOWN' : fmt(f, v), w - 44, cy, font('mono', 40), '#e8fbff', '#0b3a48', 'right');
        y += rowH;
      });
      // 24時間の自動の曲線
      y = 940;
      glowText(c, 'AUTO CURVE  ·  24H', 44, y, font('mono', 24), '#7fa3ad', '#0b3a48', 'left', 4);
      const hr = now.getHours() + now.getMinutes() / 60;
      glowText(c, 'NOW ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), w - 44, y, font('mono', 24), '#ff9a7e', '#ff5a36', 'right', 3);
      const gx = 44, gw = w - 88, gy = y + 24, gh = 110;
      const pts = [[0, 0.1], [6, 0.1], [7, 0.62], [12, 0.82], [17, 0.74], [19, 0.52], [22, 0.22], [24, 0.1]];
      const path = () => { c.beginPath(); pts.forEach(([hh, l], k) => { const x = gx + gw * hh / 24, yy = gy + gh * (1 - l); k ? c.lineTo(x, yy) : c.moveTo(x, yy); }); };
      path(); c.lineTo(gx + gw, gy + gh); c.lineTo(gx, gy + gh); c.closePath(); const fg = c.createLinearGradient(0, gy, 0, gy + gh); fg.addColorStop(0, 'rgba(65,220,255,.22)'); fg.addColorStop(1, 'rgba(65,220,255,0)'); c.fillStyle = fg; c.fill();
      c.save(); c.shadowColor = '#41dcff'; c.shadowBlur = 10; c.strokeStyle = '#41dcff'; c.lineWidth = 3; path(); c.stroke(); c.restore();
      pts.slice(1, -1).forEach(([hh, l], k) => { const x = gx + gw * hh / 24, yy = gy + gh * (1 - l); c.fillStyle = '#05080b'; c.strokeStyle = k === 2 ? '#ff5a36' : '#41dcff'; c.lineWidth = 3; c.beginPath(); c.arc(x, yy, 8, 0, 7); c.fill(); c.stroke(); });
      c.setLineDash([5, 5]); c.strokeStyle = '#ff5a36'; c.lineWidth = 2; c.beginPath(); c.moveTo(gx + gw * hr / 24, gy - 6); c.lineTo(gx + gw * hr / 24, gy + gh); c.stroke(); c.setLineDash([]);
      [0, 6, 12, 18, 24].forEach(hh => glowText(c, String(hh).padStart(2, '0'), gx + gw * hh / 24, gy + gh + 22, font('mono', 20), '#6f8f99', '#000'));
      // プリセット
      y = 1130; const pr = st.localStatus ? [] : ['READ', 'FOCUS', 'RELAX', 'NIGHT'], pwd = (w - 88 - 30) / 4;
      pr.forEach((lab, j) => {
        const x = 44 + j * (pwd + 10), id = 'pre:' + j, sel = st.preset === j, hv = st.hover === id;
        c.beginPath(); c.moveTo(x + 16, y); c.lineTo(x + pwd, y); c.lineTo(x + pwd - 16, y + 60); c.lineTo(x, y + 60); c.closePath();
        c.fillStyle = (hv && intentFill) || (sel ? 'rgba(65,220,255,.22)' : hv ? 'rgba(65,220,255,.12)' : 'rgba(65,220,255,.05)'); c.fill(); c.strokeStyle = sel ? '#41dcff' : 'rgba(65,220,255,.35)'; c.lineWidth = 1.5; c.stroke();
        glowText(c, lab, x + pwd / 2, y + 31, font('label', 30), sel ? '#ffffff' : '#a9c3cc', '#41dcff', 'center', 7);
        hits.push({ id, j, kind: 'preset', x, y, w: pwd, h: 60 });
        if (hv && progress > 0) { c.fillStyle = '#41dcff'; c.fillRect(x + 10, y + 64, (pwd - 20) * progress, 3); }
      });
      // CLOSE / APPLY
      y = 1214;
      const btn = (id, lab, x, bw, warmB) => {
        const hv = st.hover === id;
        const fill = hv && intentFill;
        c.save(); if (warmB) { c.shadowColor = fill || '#ff5a36'; c.shadowBlur = 24; c.fillStyle = fill || '#ff5a36'; c.fillRect(x, y, bw, 62); }
        else { c.fillStyle = fill || 'rgba(5,12,16,.4)'; c.fillRect(x, y, bw, 62); c.strokeStyle = hv ? '#41dcff' : 'rgba(65,220,255,.45)'; c.lineWidth = 2; c.strokeRect(x, y, bw, 62); } c.restore();
        glowText(c, lab, x + bw / 2, y + 32, font('label', 32), warmB && !fill ? '#160704' : '#cfe9f2', warmB ? 'transparent' : '#0b3a48', 'center', 8);
        hits.push({ id, kind: id, x, y, w: bw, h: 62 });
        if (hv && progress > 0) { c.fillStyle = warmB ? '#ffffff' : '#41dcff'; c.fillRect(x, y + 66, bw * progress, 4); }
      };
      btn('close', 'CLOSE', 44, 190, false);
      glowText(c, st.receipt || 'HOLD 0.6s', w - 300, y + 32, font('mono', 24), st.receipt ? '#ffd9cf' : '#7fa3ad', st.receipt ? '#ff5a36' : '#0b3a48', 'right', 3);
      btn('apply', 'APPLY', w - 274, 230, true);
    });
    // 浮いている値
    const main = this.fns.find(f => f.main && f.k === 'r') || this.fns.find(f => f.k === 'r') || this.fns[0];
    if (main) {
      const v = vals[main.i], tf = this.fns.find(f => f.c === 'TEMP');
      this.read.draw(`${main.c}|${v}|${tf ? vals[tf.i] : ''}`, (c, w, h) => {
        glowText(c, v == null ? 'UNKNOWN' : fmt(main, v), w - 8, 50, font('mono', 84), '#e8fbff', '#ff5a36', 'right');
        glowText(c, main.c, w - 8, 104, font('label', 28), '#ffb39f', '#ff5a36', 'right', 10);
        if (tf && vals[tf.i] != null) {
          const tv = vals[tf.i]; glowText(c, fmt(tf, tv), w - 8, 136, font('mono', 24), '#bfeefa', '#0b3a48', 'right');
          const gx = w - 200, gr = c.createLinearGradient(gx, 0, w - 8, 0); gr.addColorStop(0, '#ff9a3c'); gr.addColorStop(0.35, '#ffe2b8'); gr.addColorStop(0.65, '#e6f6ff'); gr.addColorStop(1, '#9fd0ff');
          c.fillStyle = gr; c.fillRect(gx, 150, 192, 5); const mx = gx + 192 * frac(tf, tv); c.fillStyle = '#fff'; c.fillRect(mx - 2, 142, 4, 20);
        }
      });
      this.read.mat.color.setScalar(0.8);
    }
  }
}
