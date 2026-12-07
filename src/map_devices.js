// 地図（工房の模型）の中の機器 8 台とアーム：値を変えると模型の中の物がその場で動く。
// さなの電車のホイール（src/train_wheel.js・11/18）の「ジオラマの動き」を、工房の地図（map3d.js の diorama）に移した物。
//  照明＝壁の灯りの色と量・光の円すいと床の光だまり／カーテン＝奥の窓の開き／テレビ＝画面の絵と CH・VOL／
//  エアコン＝風の粒（冷房は青・暖房は橙）とルーバー／扇風機＝羽の回転と首振り／加湿器＝ミストの粒／
//  プラグ＝作業台の電源から左右のアームへ流れる光（ON でアームが動く）／鍵＝扉の開け閉めと鍵の輪。
// 形は小さいので魚眼をかけず、fishJS で置いた所にそのまま描く（カーテンだけは幅が広いので魚眼の形を毎回作る）。
import * as THREE from 'three';
import { holoPair, fishJS, FISH_U } from './map3d.js';
import { DEVICE_REGISTRY } from './device_registry.mjs';
import { FUNCTIONS } from './functions.js';

const glow = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false });
// 模型側が使う値の名前を、ホイールと共通の機能キーに結び付ける。
const modelControls = Object.fromEntries(DEVICE_REGISTRY.map(d => [
  d.id, Object.fromEntries(d.controls.filter(f => f.model).map(f => [f.model, f.c])),
]));
const tmpC = new THREE.Color();
const kelvin = (k) => tmpC.set(0xffb066).lerp(new THREE.Color(0xd8ecff), (k - 2700) / (6500 - 2700));
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export class MapDevices {
  // map：Map3D（diorama）。val(id, code) → 今の値、on(id) → 電源
  constructor(map, { color, accent, val, on }) {
    this.map = map;
    this.val = (id, property) => val(id, modelControls[id][property]);
    this.on = id => modelControls[id]?.power ? !!val(id, modelControls[id].power) : on(id);
    this.C = new THREE.Color(color); this.A = new THREE.Color(accent);
    this.root = new THREE.Group(); this.root.name = 'map-devices'; map.planG.add(this.root);
    this.D = {}; this.anim = {};
    const P = map.plan, at = (id) => (P.markers || []).find(m => m.device === id);
    // 機器ごとの組（面と線の材質を分けて、選んだ機器だけ橙・縁を強く光らせる）
    const dev = (id, H = 1) => {
      const g = new THREE.Group(); this.root.add(g);
      const m = holoPair(color, H, 0.05); const d = { id, g, m, H, k: 0, hot: 0, sel: 0 };
      this.D[id] = d; return d;
    };
    const holo = (d, geo, parent = d.g, pos = [0, 0, 0], rot = [0, 0, 0]) => {
      const o = new THREE.Group(); o.position.set(...pos); o.rotation.set(...rot);
      o.add(new THREE.Mesh(geo, d.m.surf)); o.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), d.m.line));
      parent.add(o); return o;
    };
    // 置き場所：fishJS で置き、高さは魚眼と同じだけ伸ばす（床・壁の線と合う）
    const place = (d, x, y, z) => { d.at = [x, y, z]; };
    this.placeAll = () => {
      const k = FISH_U.uFish.value;
      for (const d of Object.values(this.D)) if (d.at) { d.g.position.copy(fishJS(...d.at)); d.g.scale.set(1, 1 + 0.45 * k, 1); }
    };

    // 照明：左の壁の灯り → 左のカウンターを照らす
    { const a = at('light') || { x: 0.15, z: 8.6, y: 2.1 }, d = dev('light', 0.4); place(d, a.x, a.y, a.z);
      holo(d, B(0.16, 0.12, 1.3), d.g, [0.02, 0, 0]);
      const bulb = new THREE.Mesh(B(0.04, 0.03, 1.15), glow(0xffd9a0)); bulb.position.set(0.1, -0.06, 0); d.g.add(bulb);
      const cg = new THREE.ConeGeometry(0.9, 1.25, 32, 1, true); cg.translate(0, -0.62, 0);
      const beamMat = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(0xffd9a0) }, uA: { value: 0.3 } },
        vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vY; void main(){ float t = clamp(-vY/1.25,0.,1.); gl_FragColor = vec4(uC*uA*(1.-t)*0.5, 1.); }',
        transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      const beam = new THREE.Mesh(cg, beamMat); beam.position.set(0.12, -0.06, 0); beam.rotation.z = 0.35; d.g.add(beam);
      const poolMat = new THREE.ShaderMaterial({ uniforms: { uC: beamMat.uniforms.uC, uA: { value: 0.5 } },
        vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform vec3 uC; uniform float uA; varying vec2 vU; void main(){ float r = length(vU-.5)*2.; gl_FragColor = vec4(uC*uA*pow(1.-clamp(r,0.,1.),2.), 1.); }',
        transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const pool = new THREE.Mesh(new THREE.CircleGeometry(0.8, 40), poolMat); pool.rotation.x = -Math.PI / 2; pool.position.set(0.5, 0.92 - a.y, 0); d.g.add(pool);
      this.anim.light = { bulb, beam, pool }; }
    // カーテン：奥の大きな窓（幅が広いので魚眼の形のまま作る）
    { const a = at('curtain') || { x: 3.52, z: 0.1, y: 2.35 }, d = dev('curtain', 2.4); d.fish = true;
      // 11/18 見た目：窓の上の端（floorplan.json wheelMount.diorama.windowTopM）までに抑え、面は薄く（高いと魚眼で手前へ倒れて大きな板に見える）
      const fm = holoPair(color, 2.4, 0.035, true); d.m = fm;
      const x0 = 0.25, x1 = 6.8, y0 = 0.55, y1 = Math.min(a.y, this.map.mount?.diorama?.windowTopM ?? a.y), z = a.z;
      const rod = new THREE.Mesh(B(x1 - x0 + 0.2, 0.05, 0.05).translate((x0 + x1) / 2, y1 + 0.03, z), fm.surf); d.g.add(rod);
      const mk = () => { const geo = new THREE.PlaneGeometry(1, 1, 16, 6); const mesh = new THREE.Mesh(geo, fm.surf); const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo), fm.line); d.g.add(mesh, line); return { geo, mesh, line, base: geo.attributes.position.array.slice() }; };
      this.anim.curtain = { L: mk(), R: mk(), x0, x1, y0, y1, z, s: -1 }; }
    // テレビ：右の壁の画面
    { const a = at('tv') || { x: 6.95, z: 6.6, y: 1.5 }, d = dev('tv', 1.0); place(d, a.x, a.y, a.z);
      holo(d, B(0.06, 0.9, 1.6), d.g, [0, 0, 0]);
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 150; const tex = new THREE.CanvasTexture(cv);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.82), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, side: THREE.DoubleSide }));
      scr.position.set(-0.05, 0, 0); scr.rotation.y = -Math.PI / 2; d.g.add(scr);
      this.anim.tv = { cv, tex, scr }; }
    // エアコン：右の壁の上（手前寄り）→ 左へ吹く
    { const a = at('aircon') || { x: 6.85, z: 10.6, y: 2.6 }, d = dev('aircon', 0.4); place(d, a.x, a.y, a.z);
      holo(d, B(0.32, 0.36, 1.2), d.g, [0.02, 0, 0]);
      const louver = holo(d, B(0.22, 0.02, 1.1), d.g, [-0.18, -0.2, 0]);
      const n = 90, geo = new THREE.BufferGeometry(), seed = new Float32Array(n); for (let i = 0; i < n; i++) seed[i] = Math.random();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const pm = new THREE.PointsMaterial({ color: 0x7fd8ff, size: 0.09, transparent: true, opacity: 0.8, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const pts = new THREE.Points(geo, pm); d.g.add(pts);
      this.anim.aircon = { louver, pts, seed, pm }; }
    // 扇風機：左手前の床
    { const a = at('fan') || { x: 1.2, z: 11.2, y: 1.05 }, d = dev('fan', 1.2); place(d, a.x, 0, a.z);
      holo(d, new THREE.CylinderGeometry(0.22, 0.27, 0.06, 20), d.g, [0, 0.03, 0]);
      holo(d, new THREE.CylinderGeometry(0.025, 0.025, a.y - 0.06, 6), d.g, [0, a.y / 2, 0]);
      const head = new THREE.Group(); head.position.set(0, a.y, 0); d.g.add(head);
      holo(d, new THREE.TorusGeometry(0.33, 0.018, 6, 32), head);
      const blades = new THREE.Group(); head.add(blades);
      for (let i = 0; i < 3; i++) { const b = holo(d, B(0.28, 0.1, 0.02), blades, [0, 0, 0], [0, 0, i * Math.PI * 2 / 3]); b.children.forEach(c => c.position.x = 0.15); }
      this.anim.fan = { head, blades, cur: 0 }; }
    // 加湿器：右のカウンターの上（奥）
    { const a = at('humid') || { x: 6.7, z: 7.6, y: 1.1 }, d = dev('humid', 0.5); place(d, a.x, 0.9, a.z);
      holo(d, new THREE.CylinderGeometry(0.16, 0.2, 0.45, 20), d.g, [0, 0.22, 0]);
      const n = 70, geo = new THREE.BufferGeometry(), seed = new Float32Array(n); for (let i = 0; i < n; i++) seed[i] = Math.random();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbfefff, size: 0.08, transparent: true, opacity: 0.7, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      d.g.add(pts); this.anim.humid = { pts, seed }; }
    // アーム（作業台の上の左右）：プラグの ON で動く
    const bench = (P.furniture || []).find(f => f.kind === 'bench') || { x: 3.45, z: 9, h: 0.92 };
    const armsAt = (P.markers || []).filter(m => m.icon === 'ARM');
    this.arms = armsAt.map((m) => {
      const d = dev('arm_' + m.id, 1.4); place(d, m.x, bench.h ?? 0.92, m.z);
      const side = m.x < bench.x ? -1 : 1;
      const base = new THREE.Group(); base.rotation.y = side < 0 ? 0 : Math.PI; d.g.add(base);   // 作業台の中心（+x 側 / −x 側）を向く
      holo(d, new THREE.CylinderGeometry(0.24, 0.3, 0.14, 20), base, [0, 0.07, 0]);
      const a1 = new THREE.Group(); a1.position.y = 0.12; base.add(a1); holo(d, new THREE.CylinderGeometry(0.08, 0.1, 0.7, 12), a1, [0, 0.35, 0]);
      holo(d, new THREE.SphereGeometry(0.13, 14, 10), a1, [0, 0.7, 0]);
      const a2 = new THREE.Group(); a2.position.y = 0.7; a1.add(a2); holo(d, new THREE.CylinderGeometry(0.06, 0.08, 0.6, 12), a2, [0, 0.3, 0]);
      const a3 = new THREE.Group(); a3.position.y = 0.6; a2.add(a3); holo(d, new THREE.ConeGeometry(0.07, 0.22, 10), a3, [0, 0.11, 0]);
      return { d, side, base, a1, a2, a3, w: 0 };
    });
    // プラグ：作業台の電源 → 左右のアームへ光が流れる
    { const a = at('plug') || { x: 4.1, z: 9.8, y: 0.95 }, d = dev('plug', 0.2); place(d, a.x, bench.h ?? 0.92, a.z);
      holo(d, B(0.5, 0.08, 0.18), d.g, [0, 0.04, 0]);
      const curves = this.arms.map(ar => { const tx = ar.d.at[0] - a.x, tz = ar.d.at[2] - a.z;
        return new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(tx * 0.35, 0.02, tz * 0.2 + 0.25), new THREE.Vector3(tx * 0.8, 0.02, tz * 0.8 + 0.1), new THREE.Vector3(tx, 0.06, tz)]); });
      curves.forEach(cu => holo(d, new THREE.TubeGeometry(cu, 32, 0.018, 5), d.g));
      const dots = []; for (let i = 0; i < 8; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), glow(color)); d.g.add(s); dots.push(s); }
      this.anim.plug = { curves, dots }; }
    // 鍵：右の壁の手前の扉
    { const a = at('lock') || { x: 7.0, z: 11.5, y: 1.1 }, d = dev('lock', 2.2); place(d, a.x, 0, a.z - 0.45);
      const door = new THREE.Group(); d.g.add(door);
      holo(d, B(0.04, 2.1, 0.9), door, [0, 1.05, 0.45]);
      const ring = new THREE.Group(); ring.position.set(-0.06, 1.1, 0.78); door.add(ring);
      holo(d, B(0.06, 0.14, 0.14), ring);
      const shackle = holo(d, new THREE.TorusGeometry(0.05, 0.014, 6, 16, Math.PI), ring, [0, 0.07, 0], [0, Math.PI / 2, 0]);
      this.anim.lock = { door, shackle }; }

    // ホイールの中：いつも手前に描く（map3d.js と同じ）
    this.root.traverse(o => { if (o.material) { o.material.depthTest = false; o.renderOrder = Math.max(o.renderOrder, 22); } });
    this.placeAll();
  }

  // ids：選んだ機器（橙）・指している機器
  update(dt, t, e, { sel = null, hot = null } = {}) {
    const C = this.C, A = this.A, val = this.val, on = this.on;
    const build = Math.min(1, Math.max(0, (e - 0.5) / 0.38)), flick = e < 1 ? 0.85 + 0.15 * Math.sin(t * 61) * Math.sin(t * 23) : 1;
    this.root.visible = e > 0.01;
    if (!this.root.visible) return;
    this.placeAll();
    for (const d of Object.values(this.D)) {
      const id = d.id.startsWith('arm_') ? 'plug' : d.id;
      const isSel = sel === d.id || (d.id.startsWith('arm_') && sel === 'plug'), isHot = hot === d.id;
      d.sel += ((isSel ? 1 : 0) - d.sel) * Math.min(1, dt * 8); d.hot += ((isHot ? 1 : 0) - d.hot) * Math.min(1, dt * 8);
      const lit = (on(id) ? 1 : 0.5) * (this.map.mount?.diorama?.devK ?? 1);   // 11/21 devK＝模型の機器の明るさ
      for (const m of [d.m.surf, d.m.line]) {
        m.uniforms.uColor.value.copy(C).lerp(A, d.sel);
        m.uniforms.uBuild.value = build; if (m.uniforms.uTime) m.uniforms.uTime.value = t;
        m.uniforms.uAlpha.value = flick * (m === d.m.line ? (0.9 + 1.2 * d.sel + 0.6 * d.hot) * lit : (0.8 + 0.9 * d.sel + 0.4 * d.hot) * lit);   // 選ぶと縁（輪郭）が強く光る
      }
    }
    const ready = build >= 1 ? 1 : 0;
    // 照明
    { const L = this.anim.light, br = on('light') ? val('light', 'brightness') / 100 : 0;
      L.beam.material.uniforms.uC.value.copy(kelvin(val('light', 'colorTemperature')));
      L.beam.material.uniforms.uA.value = br * 0.6 * ready; L.pool.material.uniforms.uA.value = br * 0.55 * ready;
      L.bulb.material.color.copy(kelvin(val('light', 'colorTemperature'))).multiplyScalar((0.25 + br * 1.4) * build); }
    // カーテン（開き：左右の布が窓の端へ寄る）
    { const c = this.anim.curtain, open = val('curtain', 'opening') / 100, tgt = 1 - open * 0.85;
      c.s = c.s < 0 ? tgt : c.s + (tgt - c.s) * Math.min(1, dt * 6);
      if (Math.abs(c.s - (c.drawn ?? -9)) > 0.002) {
        c.drawn = c.s; const half = (c.x1 - c.x0) / 2, w = half * c.s;
        const fit = (p, xa, xb) => { const arr = p.geo.attributes.position.array, b = p.base;
          for (let i = 0; i < arr.length; i += 3) { const u = b[i] + 0.5, v = b[i + 1] + 0.5; arr[i] = xa + (xb - xa) * u; arr[i + 1] = c.y0 + (c.y1 - c.y0) * v; arr[i + 2] = c.z + 0.04 + Math.sin(u * 18) * 0.03 * (1 - open * 0.5); }
          p.geo.attributes.position.needsUpdate = true; p.geo.computeBoundingSphere();
          p.line.geometry.dispose(); p.line.geometry = new THREE.EdgesGeometry(p.geo); };
        fit(c.L, c.x0, c.x0 + w); fit(c.R, c.x1 - w, c.x1);
      } }
    // 扇風機
    { const f = this.anim.fan, p = on('fan');
      const max = FUNCTIONS.fan.find(f => f.c === modelControls.fan.speed).max;
      f.cur += ((p ? val('fan', 'speed') * 17.6 / max : 0) - f.cur) * Math.min(1, dt * 2); f.blades.rotation.z += f.cur * dt;
      f.head.rotation.y = 0.7 + (p && val('fan', 'oscillation') ? Math.sin(t * 0.8) * 0.6 : 0); }
    // エアコン（風の粒：冷房＝青・暖房＝橙）
    { const a = this.anim.aircon, p = on('aircon'), ap = a.pts.geometry.attributes.position;
      a.louver.rotation.z = p ? (val('aircon', 'oscillation') ? -0.4 - Math.sin(t * 1.2) * 0.3 : -0.5) : 0;
      a.pm.color.set(['#5ec8ff', '#ff8a4a', '#9fe6d8', '#c7f1ff'][val('aircon', 'mode')] || '#5ec8ff'); a.pm.opacity = p ? 0.85 * ready : 0;
      const sp = 0.12 + val('aircon', 'speed') * 0.05;
      for (let i = 0; i < a.seed.length; i++) { const k = (a.seed[i] + t * sp) % 1, j = a.seed[(i * 7) % a.seed.length]; ap.setXYZ(i, -0.2 - k * 3.0, -0.25 - k * 1.3 + Math.sin(k * 6 + j * 9) * 0.08, (j - 0.5) * 1.1 * (1 + k)); }
      ap.needsUpdate = true; }
    // テレビ
    { const v = this.anim.tv, c = v.cv.getContext('2d'), p = on('tv');
      const key = p ? `${val('tv', 'channel')}|${val('tv', 'volume')}|${Math.floor(t * 12)}` : 'off';
      if (key !== v.key) { v.key = key; c.clearRect(0, 0, 256, 150);
        if (p) { c.fillStyle = 'rgba(65,212,255,.25)'; c.fillRect(0, 0, 256, 150);
          c.fillStyle = '#9fe9ff'; for (let i = 0; i < 16; i++) { const h = 20 + 60 * Math.abs(Math.sin(t * 3 + i * 0.7)); c.fillRect(14 + i * 14, 120 - h, 8, h); }
          c.font = '600 22px Rajdhani, sans-serif'; c.fillStyle = '#fff'; c.fillText(`CH${val('tv', 'channel')}  VOL ${val('tv', 'volume')}`, 14, 30); }
        v.tex.needsUpdate = true; }
      v.scr.material.opacity = build; }
    // 加湿器（ミスト）
    { const h = this.anim.humid, p = on('humid'), hp = h.pts.geometry.attributes.position;
      const { min, max } = FUNCTIONS.humid.find(f => f.c === modelControls.humid.mist);
      h.pts.material.opacity = p ? (0.3 + (val('humid', 'mist') - min) / (max - min) * 0.6) * ready : 0;
      for (let i = 0; i < h.seed.length; i++) { const k = (h.seed[i] + t * (0.12 + val('humid', 'mode') * 0.06)) % 1, j = h.seed[(i * 5) % h.seed.length]; hp.setXYZ(i, Math.sin(j * 20 + t) * 0.1 * (1 + k * 2), 0.45 + k * 1.3, Math.cos(j * 13 + t) * 0.1 * (1 + k * 2)); }
      hp.needsUpdate = true; }
    // プラグ → アーム
    { const pl = this.anim.plug, p = on('plug');
      pl.dots.forEach((s, i) => { s.visible = p && ready > 0; s.position.copy(pl.curves[i % pl.curves.length].getPoint((t * 0.6 + i / pl.dots.length) % 1)); });
      for (const ar of this.arms) {
        const k = ar.side, f = Math.min(1, dt * 3);
        ar.a1.rotation.z += ((p ? -(0.35 + Math.sin(t * 0.9 + k) * 0.35) : -0.15) - ar.a1.rotation.z) * f;
        ar.a2.rotation.z += ((p ? -(0.9 + Math.sin(t * 1.4 + k * 2) * 0.5) : -1.1) - ar.a2.rotation.z) * f;
        ar.a3.rotation.z += ((p ? -(0.4 + Math.sin(t * 2.1 + k) * 0.4) : -0.6) - ar.a3.rotation.z) * f;
        ar.base.rotation.y += (((k < 0 ? 0 : Math.PI) + (p ? Math.sin(t * 0.5 + k) * 0.5 : 0)) - ar.base.rotation.y) * Math.min(1, dt * 2);
      } }
    // 鍵（扉）
    { const l = this.anim.lock, lk = !!val('lock', 'lock');
      l.shackle.position.y += ((lk ? 0.07 : 0.13) - l.shackle.position.y) * Math.min(1, dt * 8);
      l.door.rotation.y += ((lk ? 0 : 0.6) - l.door.rotation.y) * Math.min(1, dt * 3); }
  }

  // 機器の今の位置（地図の面の上・世界の座標）。小窓のカメラが向く所
  worldOf(id, out = new THREE.Vector3()) {
    const d = this.D[id]; if (!d) return null;
    if (d.fish) { const c = this.anim.curtain; return this.map.planG.localToWorld(fishJS((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, c.z, out)); }
    return d.g.localToWorld(out.set(0, d.id === 'fan' ? 0.9 : d.id === 'lock' ? 1.1 : d.id === 'humid' ? 0.3 : 0, d.id === 'lock' ? 0.45 : 0));
  }
}
