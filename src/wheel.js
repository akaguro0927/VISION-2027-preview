// 真ん中のホイール「ORBIT」（Blender の orbit4.py から書き出した VISION_orbit.glb）と、手での操作。
// GLB の中身：Body（動かない本体）／Seg0〜4（コマ。手を乗せると手前に浮く）／Gimbal（外の輪。ゆっくり回る）／Index（レンズの中の輪）
//
// 操作の段階（stage）
//   ring1  ：手をコマに dwellSec 秒置く → 選択OK（メーターが満ち、LOCKED）→ 少し待って変形
//   ring2  ：1巡目が 0.62倍に縮んで暗く沈み、選んだコマだけ色が残る。外に 1.4倍の2重目（機能ごと）が描かれる
//            扇に手を置く(focusDwellSec) → その機能を選ぶ。選んだ扇の上で弧に沿って axisLockCm 動かすと値をつかみ、
//            sendHoldSec 止めると送信。下の BACK の帯 → 1巡目へ戻る。DETAIL の扇 → 3Dウィンドウ
//   detail ：ホイールが左へ寄り、右に 3Dウィンドウ（detail.js）。手で板を指して細かく調整
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Assembler } from './assemble.js';
import { OBSERVATION_HOLD_MS } from './observation_age.js';
import { Hud } from './hud.js';
import { Ring1Overlay, FOLD } from './ring1x.js';
import { Fx } from './fx.js';
import { Ring2, R2 } from './ring2.js';
import { DetailPanel } from './detail.js';
import { Dial } from './dial.js';
import { FUNCTIONS, cloudState, frac, fmt, fromFrac, stepVal } from './functions.js';
import { deviceResultText, visibleDeviceStatus } from './devices.js';

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const MODEL_R = 1.08;                     // ベゼルの外周の半径（モデル単位）＝ diameterCm の半分
const RING_IN = 0.46, RING_OUT = 0.935;   // コマがある範囲（モデル単位）
const N = 5;
const SLOT = i => (90 - i * 72) * D2R;    // コマの中心角（Blender と同じ。0番＝真上、時計回り）
const ICON_NAME = { light: 'LIGHT', plug: 'PLUG', curtain: 'CURTAIN', fan: 'FAN', aircon: 'AIR', tv: 'TV', humid: 'HUMID', lock: 'LOCK' };
const MENU = { graceSec: 0.8, graceMoveCm: 3.0, graceMaxSec: 2.0, lockSec: 0.4, focusDwellSec: 0.55, backDwellSec: 0.6, axisLockCm: 2.0, sendHoldSec: 0.3, ring2Scale: 0.9, ring1Shrink: 0.62, detailShiftCm: -15, detailScale: 0.78, panelXcm: 13, panelDwellSec: 0.6 };
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
// ダイアルの上の位置（0〜1）。選択肢は区切りの真ん中、ON/OFF は 1/4 と 3/4
const dialFrac = (f, v) => f.k === 'e' ? (v + 0.5) / f.o.length : f.k === 't' ? (v ? 0.75 : 0.25) : frac(f, v);
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const ease2 = (x) => { x = Math.min(1, Math.max(0, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

// コマの刻印のうち、外側（半径0.72より外）にある古いアイコンだけ消す（文字の LIGHT などは残す）
function segEtch(base) {
  const m = base.clone();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjP;').replace('void main() {', 'void main() {\n  if (length(vObjP.xz) > 0.72) discard;');
  };
  m.customProgramCacheKey = () => 'segEtch';
  return m;
}

export class Wheel {
  constructor(scene, renderer) {
    this.root = new THREE.Group(); this.root.name = 'wheel';
    this.tilt = new THREE.Group();
    this.r1 = new THREE.Group(); this.r1.name = 'ring1';          // 1巡目（モデル＋新アイコン）。変形で縮む
    this.r2wrap = new THREE.Group();
    this.tilt.add(this.r1, this.r2wrap);
    this.root.add(this.tilt);
    scene.add(this.root);
    this.scene = scene;
    this.segs = Array.from({ length: N }, (_, i) => ({ i, mid: SLOT(i), lift: 0, node: null, base: 0, mats: {} }));
    this.hot = -1; this.dwell = 0; this.lock = -1; this.ready = false;
    this.reveal = 0;
    this.assembler = new Assembler(this.tilt, renderer);
    this.hud = new Hud(this.tilt);
    // メニューの状態
    this.stage = 'ring1'; this.tr = 0; this.dp = 0; this.lockT = 0; this.sel = -1;
    this.vals = {};                                   // 機器 id → 値の配列
    this.m = { focus: 0, hover: -1, hov: 0, backHov: 0, grab: null, still: 0, sent: false, sentVal: null,
               pHover: null, pT: 0, preset: 1, pSent: false, follow: false };
    this.eye = new THREE.Vector3(0, 0, 90);
    this.showDeviceDiagnostics = false;
    this.onSend = null; this.onStage = null;
    this.page = 0; this.swapT = 0; this.nextPage = 0; this.foldSide = null; this.foldP = 0;
    this.log = []; this.logRevision = 0;              // 送った命令の記録（3Dウィンドウの右の列に流す）
    this.sfx = null;                                  // 効果音（main.js で sfx.js の Sfx を入れる）
    this._pops = 0; this._cells = 0; this._fcells = 0;
  }

  // ページを考えたコマ i の機器（5コマ×ページ）。空きコマは null
  devAt(i, devices) { const L = devices.list().slice().sort((a, b) => a.slot - b.slot); return L[this.page * N + i] || null; }
  pages(devices) { return Math.max(1, Math.ceil(devices.list().length / N)); }
  turnPage(d, devices) {
    const n = this.pages(devices); if (n < 2 || this.swapT > 0) return;
    this.nextPage = (this.page + d + n) % n; this.swapT = 0.001;
    this.sfx?.play('page', { dir: d > 0 ? 1 : -1 });
    this.fx1.sweep(this.hcfg.color, { a0: -Math.PI / 2, dir: d > 0 ? 1 : -1, r0: 0.46, r1: 0.95, dur: 0.7, z: 0.11, k: 1.6 });
  }

  makeMaterials(w, h) {
    const amber = new THREE.Color(w.glowColor);
    const P = (o) => new THREE.MeshPhysicalMaterial(o);
    if (w.style === 'holo') return this.holoMaterials(w, h);
    return {
      Titanium: P({ color: 0x45433f, metalness: 1, roughness: 0.22, clearcoat: 0.2, clearcoatRoughness: 0.3 }),
      TitaniumInset: P({ color: 0x55524d, metalness: 1, roughness: 0.15 }),
      TitaniumHot: P({ color: 0xb3a596, metalness: 1, roughness: 0.14, emissive: amber.clone().multiplyScalar(0.06) }),
      Polished: P({ color: 0xa8a49e, metalness: 1, roughness: 0.08 }),
      Ceramic: P({ color: 0x050506, metalness: 0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 }),
      DarkSteel: P({ color: 0x3a3c42, metalness: 1, roughness: 0.32 }),
      Copper: P({ color: 0xf2a07a, metalness: 1, roughness: 0.2 }),
      Groove: P({ color: 0x0b0b0c, metalness: 1, roughness: 0.5 }),
      Knurl: P({ color: 0x1a1a1c, metalness: 1, roughness: 0.38 }),
      Tick: P({ color: 0xece8e2, metalness: 1, roughness: 0.12 }),
      Etch: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd8d4cc).multiplyScalar(0.9) }),
      EtchHot: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc48a).multiplyScalar(2.2), toneMapped: false }),
      Amber: new THREE.MeshBasicMaterial({ color: amber.clone().multiplyScalar(w.glowIntensity), toneMapped: false }),
      AmberDim: new THREE.MeshBasicMaterial({ color: amber.clone().multiplyScalar(0.25) }),
      LedOff: P({ color: 0x1a1a1c, metalness: 1, roughness: 0.38 }),
      Sapphire: P({ color: 0xdfe8ff, metalness: 0, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.18, depthWrite: false }),
    };
  }

  // ホログラム風：暗いガンメタルの本体に、水色の光（目盛り・文字・LED）と差し色（選択・針・マーカー）
  holoMaterials(w, h) {
    const C = new THREE.Color(h.color), A = new THREE.Color(h.accent);
    const P = (o) => new THREE.MeshPhysicalMaterial(o);
    const B = (c, k, tm = false) => new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(k), toneMapped: tm });
    return {
      Titanium: P({ color: 0x23272d, metalness: 1, roughness: 0.28, clearcoat: 0.4, clearcoatRoughness: 0.2, emissive: C.clone().multiplyScalar(0.015) }),
      TitaniumInset: P({ color: 0x2b3038, metalness: 1, roughness: 0.18 }),
      TitaniumHot: P({ color: 0x3a2b28, metalness: 1, roughness: 0.15, emissive: A.clone().multiplyScalar(0.12) }),
      Polished: P({ color: 0x77828f, metalness: 1, roughness: 0.1 }),
      Ceramic: P({ color: 0x04060a, metalness: 0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 }),
      DarkSteel: P({ color: 0x191c22, metalness: 1, roughness: 0.32 }),
      Copper: P({ color: 0xd9a24a, metalness: 1, roughness: 0.22 }),
      Groove: P({ color: 0x07090c, metalness: 1, roughness: 0.5 }),
      Knurl: P({ color: 0x14171c, metalness: 1, roughness: 0.38 }),
      Tick: B(C, 1.4),
      Etch: B(C, 1.1),
      EtchHot: B(A, 2.4),
      Amber: B(A, w.glowIntensity),
      AmberDim: B(C, 0.9),
      LedOff: B(C, 0.12),
      Sapphire: P({ color: C, metalness: 0, roughness: 0.02, clearcoat: 1, transparent: true, opacity: 0.22, depthWrite: false, emissive: C.clone().multiplyScalar(0.25) }),
    };
  }

  load(url) {
    return new Promise((resolve, reject) => {
      new GLTFLoader().load(url, (gltf) => {
        const g = gltf.scene;
        g.rotation.x = Math.PI / 2;            // glTF の上向き(+Y)＝Blender の +Z（手前）
        this.model = g;
        this.r1.add(g);
        g.traverse(o => { if (o.isMesh) o.userData.src = o.material.name; });
        this.segs.forEach(s => { s.node = g.getObjectByName('Seg' + s.i); if (s.node) s.base = s.node.position.y; });
        this.gimbal = g.getObjectByName('Gimbal');
        this.index = g.getObjectByName('Index');
        this.prepAssembly(g);
        this.ready = true;
        resolve();
      }, undefined, reject);
    });
  }

  // ---- 組み上がり（トランスフォーム）----
  // 粒子が光を運んでくる間に、本物の部品が奥から回りながら来て順にはまる：
  //   芯（Index）→ 本体の輪（内側から外へ、交互に逆回転しながら手前へ）→ 5枚のコマ（後ろへ折れた花びらが開いて、はまる）
  //   → 外のジンバル（横倒しから起き上がって閉じる）。閉じるときは同じ順番を逆に戻る。
  // モデルの中の座標：盤は XZ 面、Y が手前（モデル全体を X 軸で 90° 回してある）。
  prepAssembly(g) {
    const root = g.children[0] || g, keep = (o) => ({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
    const body = root.getObjectByName('Body');
    const rings = [];
    body?.children.forEach(o => { let r = 0; o.traverse(q => { if (q.isMesh) { q.geometry.computeBoundingSphere(); const b = q.geometry.boundingSphere; r = Math.max(r, b.radius + b.center.length()); } }); rings.push({ ...keep(o), r }); });
    const ORDER = { Index: 0, Tick: 1, Amber: 2, Etch: 3, Polished: 4, Copper: 5, Knurl: 6, Titanium: 7, Sapphire: 8, Groove: 9, TitaniumInset: 10, DarkSteel: 11, Ceramic: 12 };
    const srcOf = (o) => { let n = ''; o.traverse(q => { if (q.isMesh && !n) n = q.userData.src; }); return n; };
    rings.forEach(x => (x.src = srcOf(x.o)));
    rings.sort((a, b) => (ORDER[a.src] ?? 6) - (ORDER[b.src] ?? 6) || a.r - b.r);
    rings.forEach((x, k) => { x.k = k; x.dir = k % 2 ? 1 : -1; });
    this.asm = {
      rings, n: rings.length,
      index: this.index && keep(this.index),
      gimbal: this.gimbal && keep(this.gimbal),
      segs: this.segs.filter(s => s.node).map(s => {
        const m = s.mid;                                   // 盤の上の向き（three.js の角度）→ モデルの中では (cos, 0, -sin)
        const rad = new THREE.Vector3(Math.cos(m), 0, -Math.sin(m)), tan = new THREE.Vector3(Math.sin(m), 0, Math.cos(m));
        return { ...keep(s.node), seg: s, rad, tan };
      }),
      landed: 0,
    };
  }

  // p：出てくる具合 0〜1。部品ごとに時間をずらして、少し行き過ぎてから収まる
  assemblyPose(p, want) {
    const A = this.asm; if (!A) return;
    const win = (t0, t1) => THREE.MathUtils.clamp((p - t0) / (t1 - t0), 0, 1);
    const back = (k) => { const c = 1.9; return k <= 0 ? 0 : 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };   // 行き過ぎて戻る
    const _q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    // 芯
    if (A.index) { const k = win(0.04, 0.2), e = back(k); A.index.o.visible = k > 0; A.index.o.scale.copy(A.index.s).multiplyScalar(Math.max(0.001, e)); }
    // 本体の輪（内側から外へ）
    let ringsIn = 0;
    for (const R of A.rings) {
      const late = R.src === 'Ceramic' || R.src === 'DarkSteel' || R.src === 'TitaniumInset';
      const t0 = late ? 0.56 + 0.06 * (R.k - (A.n - 3)) : 0.06 + 0.3 * R.k / (A.n - 3), k = win(t0, t0 + 0.22), e = back(k), u = 1 - e;
      R.o.visible = k > 0;
      const fly = k > 0 && k < 0.7;
      if (fly !== R.fly) { R.fly = fly; R.o.traverse(q => { if (q.isMesh) q.material = fly ? this.mats.Fly : (this.mats[q.userData.src] || this.mats.Titanium); }); }
      R.o.position.copy(R.p); R.o.position.y -= u * (0.9 + R.k * 0.06);
      R.o.quaternion.copy(R.q).multiply(_q.setFromAxisAngle(Y, u * 2.4 * R.dir));
      R.o.scale.copy(R.s).multiplyScalar(0.7 + 0.3 * Math.min(1, e));
      if (k >= 0.7) ringsIn |= 1 << R.k;
    }
    // コマ（後ろへ折れた花びらが開く）
    let landed = 0;
    A.segs.forEach((S, i) => {
      const t0 = 0.4 + i * 0.065, k = win(t0, t0 + 0.24), e = back(k), u = 1 - e;
      S.o.visible = k > 0;
      S.seg.flying = k > 0 && k < 0.9;
      S.o.quaternion.copy(S.q).multiply(_q.setFromAxisAngle(S.tan, u * 1.75)).multiply(new THREE.Quaternion().setFromAxisAngle(Y, u * 0.7));
      S.seg.asmX = S.rad.x * u * 0.55; S.seg.asmZ = S.rad.z * u * 0.55; S.seg.asmY = -u * 0.5;
      S.o.position.x = S.p.x + S.seg.asmX; S.o.position.z = S.p.z + S.seg.asmZ;
      if (k >= 0.9) landed |= 1 << i;
    });
    // ジンバル（横倒しから起き上がる）
    if (A.gimbal) { const k = win(0.68, 0.94), e = back(k), u = 1 - e; A.gimbal.o.visible = k > 0; this._gimbalTip = u * 1.45; A.gimbal.o.scale.copy(A.gimbal.s).multiplyScalar(1 + 0.35 * u); if (k >= 0.6) landed |= 1 << 6; }
    // はまった瞬間の音と光
    const fresh = landed & ~A.landed;
    if (want && fresh) {
      for (let i = 0; i < 5; i++) if (fresh & (1 << i)) {
        const sg = this.segs[i];
        this.sfx?.play('tick', { p: 0.3 + i * 0.12, v: 1.3, pan: Math.cos(sg.mid) * 0.6 });
        this.fx1.wave(this.hcfg.color, { r0: 0.9, r1: 1.15, w: 0.02, dur: 0.35, a0: sg.mid - 0.6, len: 1.2, z: 0.12, k: 2.6 });
      }
      if (fresh & (1 << 6)) { this.sfx?.play('step', { p: 0.9 }); this.fx1.wave(this.hcfg.color, { r0: 1.3, r1: 1.7, w: 0.015, dur: 0.5, z: 0.08, k: 2 }); }
    }
    // 輪が1枚はまるごとに、その半径を光の輪が走る（暗い部品でも組み上がりが見える）
    const freshR = ringsIn & ~(A.ringsIn || 0);
    if (want && freshR) A.rings.forEach(R => { if (freshR & (1 << R.k)) { this.fx1.wave(this.hcfg.color, { r0: Math.max(0.05, R.r - 0.05), r1: R.r + 0.05, w: 0.012, dur: 0.4, z: 0.1, k: 2.2 }); if (R.k % 3 === 0) this.sfx?.play('tick', { p: 0.2 + R.k * 0.04, v: 0.6 }); } });
    A.ringsIn = ringsIn;
    A.landed = landed;
  }

  remap() {
    if (!this.model) return;
    const M = this.mats;
    this.model.traverse(o => { if (o.isMesh) o.material = M[o.userData.src] || M.Titanium; });
    this.segs.forEach(s => {
      if (!s.node) return;
      s.parts = [];
      // コマの刻印（アイコン・名前）は消して、ring1x.js で描く（ページで入れ替えるため）
      s.node.traverse(o => { if (o.isMesh) { s.parts.push(o); if (o.userData.src === 'Etch') o.visible = false; } });
    });
  }

  apply(w, a, h, menu) {
    this.cfg = w; this.acfg = a; this.hcfg = h; this.menu = { ...MENU, ...(menu || {}) };
    this.mats = this.makeMaterials(w, h);
    this.mats.SegEtch = segEtch(this.mats.Etch);
    this.hotMats = { Titanium: this.mats.TitaniumHot.clone(), Etch: segEtch(this.mats.EtchHot), Amber: this.mats.Amber.clone() };
    this._dim = -1;
    // 組み上がり：中心から半径 uBuild までだけ描き、その前線を光らせる（粒子が着いた所から形になる）
    this.buildU ??= { value: 9 }; this.edgeU ??= { value: new THREE.Color() };
    this.edgeU.value.set(h.color).multiplyScalar(1.4);
    for (const m of [...Object.values(this.mats), ...Object.values(this.hotMats)]) this.addBuild(m);
    // 組み上がりで飛んでいる間の部品：水色の線画（はまった瞬間に金属の実体へ変わる）
    this.mats.Fly = new THREE.MeshBasicMaterial({ color: new THREE.Color(h.color).multiplyScalar(0.7), wireframe: true, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.buildRing ??= (() => { const r = new THREE.Mesh(new THREE.RingGeometry(0.994, 1, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(h.color).multiplyScalar(1.1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide })); r.renderOrder = 25; r.position.z = 0.09; this.r1.add(r); return r; })();
    this.hud.build(h || { enabled: false });
    if (!this.r1x) {
      this.r1x = new Ring1Overlay(this.r1, this.segs.map(s => s.mid), h);
      this.ring2 = new Ring2(this.r2wrap, h);
      this.dialUi = new Dial(this.scene, h);
      this.panel = new DetailPanel(this.scene, h);
      this.fx1 = new Fx(this.r1); this.fx2 = new Fx(this.r2wrap);
    }
    this.remap();
    this.scale = (w.diameterCm / 2) / MODEL_R;
    this.root.position.set(...w.positionCm);
    this.root.scale.setScalar(this.scale);
    this.tilt.rotation.set(w.tiltDeg[0] * D2R, w.tiltDeg[1] * D2R, w.tiltDeg[2] * D2R);
    const key = JSON.stringify(a);
    const akey = key + (w.style || '');
    if (this.model && akey !== this._akey) { this.assembler.build(this.model, a, w.style === 'holo' ? h : null); this._akey = akey; }
  }

  addBuild(m) {
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r);
      sh.uniforms.uBuild = this.buildU; sh.uniforms.uEdgeCol = this.edgeU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP; uniform float uBuild; uniform vec3 uEdgeCol;')
        .replace('void main() {', 'void main() {\n  float bR = length(vBP.xz); if (bR > uBuild) discard;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb += uEdgeCol * smoothstep(0.04, 0.0, uBuild - bR) * step(uBuild, 1.25);');
    };
    m.customProgramCacheKey = () => m.type + '|build';
    m.needsUpdate = true;
  }

  // 1巡目を暗く沈める（選んだコマは hotMats なので沈まない）
  dimMats(d) {
    if (Math.abs(d - this._dim) < 0.003) return; this._dim = d;
    for (const m of Object.values(this.mats)) {
      if (!m.color) continue;
      m.userData.c0 ??= m.color.clone(); if (m.emissive) m.userData.e0 ??= m.emissive.clone();
      m.color.copy(m.userData.c0).multiplyScalar(1 - 0.74 * d);
      if (m.emissive) m.emissive.copy(m.userData.e0).multiplyScalar(1 - 0.85 * d);
    }
  }

  // ---- メニューの操作 ----
  valsOf(dev) {
    if (!this.vals[dev.id]) this.vals[dev.id] = (FUNCTIONS[dev.id] || FUNCTIONS.light).map(f => f.v ?? 0);
    return this.vals[dev.id];
  }
  fnsOf(dev) { return FUNCTIONS[dev.id] || FUNCTIONS.light; }
  get previewIndex() {
    if (this.m.follow) return Number(this.m.pHover?.split(':').at(-1));
    return this.m.dial?.live || this.m.grab?.moved ? this.m.focus : -1;
  }
  applyDeviceReport(id, cam) {
    const active = this.dev?.id === id ? this.previewIndex : -1;
    const editingCam = cam?.id === id && (cam.drag || cam.dial?.live);
    if (!this.devices.hasCloudReadback?.(id) && (active >= 0 || editingCam)) return;
    const dev = this.devices.list().find(item => item.id === id);
    const vals = this.valsOf(dev);
    this.fnsOf(dev).forEach((f, i) => {
      if (i === active || (editingCam && cam.previewing(f))) return;
      const report = this.devices.observed(id, f);
      if (report != null) vals[i] = report;
    });
  }
  // 1巡目のコマに出す「今の状態」：電源と、いちばん大事な値（main）
  stateOf(dev) {
    const fns = this.fnsOf(dev), vals = this.valsOf(dev), pi = fns.findIndex(f => f.c === 'POWER');
    let on = pi < 0 || !!vals[pi];
    const mi = Math.max(0, fns.findIndex(f => f.main)), f = fns[mi];
    let v = vals[mi];
    if (this.devices?.hasCloudReadback?.(dev.id)) {
      const state = cloudState(this.devices, dev.id, fns);
      if (state) return state;
    }
    if (this.devices?.isLocal(dev.id)) {
      const power = pi < 0 ? true : this.devices.observed(dev.id, fns[pi]);
      on = !!power;
      v = this.devices.observed(dev.id, f);
      if (power == null || (on && v == null)) return { on: false, text: 'UNKNOWN', frac: 0 };
    }
    if (dev.id === 'lock') return { on: !!v, text: v ? 'LOCKED' : 'OPEN', frac: v ? 1 : 0 };
    return { on, text: on ? (f.k === 't' ? 'ON' : 'ON  ' + fmt(f, v)) : 'OFF', frac: on ? (f.k === 'r' ? frac(f, v) : 1) : 0 };
  }
  missingReadback(f) {
    const id = this.dev.id;
    return (this.devices?.isLocal(id) || this.devices?.tracksCloudControl?.(id, f)) && this.devices.observed(id, f) == null;
  }
  openRing2(slot, devices) {
    const dev = this.devAt(slot, devices); if (!dev) return;
    this.dev = dev; this.sel = slot; this.stage = 'ring2';
    const fns = this.fnsOf(dev), vals = this.valsOf(dev);
    const pw = fns.findIndex(f => f.c === 'POWER'); if (pw >= 0 && devices.state[dev.id] != null) vals[pw] = Number(devices.state[dev.id]);
    this.ring2.setDevice(dev, fns, this.segs[slot].mid);
    this.panel.setDevice(dev, fns);
    const main = fns.findIndex(f => f.main);
    Object.assign(this.m, { focus: main >= 0 ? main : 0, hover: -1, hov: 0, backHov: 0, grab: null, sent: false, pHover: null, pT: 0, follow: false, armT: 0, armPos: null });
    // 2重目が開く演出：真上から時計回りに光の線が一周、外へ広がる輪
    this.fx2.sweep(this.hcfg.accent, { a0: Math.PI / 2, dir: -1, r0: R2.in, r1: R2.out + 0.06, dur: 1.0, z: 0.07, k: 2.4 });
    this.fx2.wave(this.hcfg.color, { r0: 0.7, r1: 1.75, w: 0.008, dur: 1.1, delay: 0.2, z: -0.05, k: 1.6 });
    this.sfx?.play('transform');   // 11/16 2重目が開く高い音（unfold）は要らない → 鳴らさない
    this.onStage?.('ring2', dev);
  }
  back() {
    if (this.stage !== 'ring1') this.sfx?.play('back');
    if (this.stage === 'detail') { this.resetPanelAssist(); this.stage = 'ring2'; this.onStage?.('ring2', this.dev); }
    else if (this.stage === 'ring2') { this.stage = 'ring1'; this.lock = -1; this.hot = -1; this.dwell = 0; this.onStage?.('ring1'); }
  }
  // マウスのホイールなど：選んでいる機能を1段階動かして送る
  nudge(d) {
    if (this.stage === 'ring1' || !this.dev) return;
    const fns = this.fnsOf(this.dev), f = fns[this.m.focus], vals = this.valsOf(this.dev);
    if (!f || f.k === 'd') return;
    if (this.missingReadback(f)) return;
    vals[this.m.focus] = stepVal(f, vals[this.m.focus], d);
    this.send(f, vals[this.m.focus]);
  }
  send(f, v, fromApply = false) {
    this.m.sent = true; this.m.sentVal = v; this.m.sentKey = `${this.dev?.id}:${f.c}`; clearTimeout(this._sentT); this._sentT = setTimeout(() => (this.m.sent = false), 1200);
    this.fx2.wave(this.hcfg.accent, { r0: 0.22, r1: 0.75, w: 0.025, dur: 0.6, z: 0.2, k: 2.2 });       // 送った合図（中央から波紋）
    this.sfx?.play('send');
    return this.sendCommand(f, v, fromApply);
  }
  async sendCommand(f, v, fromApply = false) {
    if (!this.onSend || !this.dev) return;
    const entry = { t: new Date(), id: this.dev.id, dev: this.dev.code, c: f.c, v, fromApply, status: 'PENDING' };
    this.log.unshift(entry); this.log.length = Math.min(this.log.length, 40); this.logRevision++;
    let result;
    try { result = await this.onSend(this.dev, f, v); }
    catch { result = { ok: false, code: 'sentUnknown' }; }
    if (!result || result.skipped) {
      entry.status = null;
      const index = this.log.indexOf(entry);
      if (index >= 0) this.log.splice(index, 1);
    } else {
      entry.status = deviceResultText(result);
      entry.ok = result.ok;
      entry.completedAt = performance.now();
    }
    this.logRevision++;
    return result;
  }
  sentValue(f, v) { return this.m.sentKey === `${this.dev?.id}:${f.c}` && this.m.sentVal === v; }

  // 手の位置（画面の面の cm）→ 傾いたホイールの盤の上の位置（盤の中心から cm）。
  // 目から手の位置へ引いた線と盤の面がぶつかる点を取る（見た目のとおりに当たる）
  planeXY(cursor) {
    this.tilt.updateWorldMatrix(true, false);
    const e = this.eye, o = _o.set(e.x, e.y, e.z), d = _d.set(cursor.x - e.x, cursor.y - e.y, -e.z);
    const n = _n.set(0, 0, 1).transformDirection(this.tilt.matrixWorld), p0 = _p.setFromMatrixPosition(this.tilt.matrixWorld);
    const den = n.dot(d);
    if (Math.abs(den) < 1e-6) return { dx: 1e3, dy: 1e3 };
    o.addScaledVector(d, n.dot(_q.subVectors(p0, o)) / den);
    this.tilt.worldToLocal(o);
    return { dx: o.x * this.root.scale.x, dy: o.y * this.root.scale.x };
  }

  // 手首のひねり（roll：0＝指が真上、＋＝時計回り）で、選んでいる機能のメーターを回す。
  // ひねった角度がそのままメーターの針の角度（1:1）。回せる幅 dialSpanDeg を手首の楽な可動域に合わせる。
  // 楽な幅（±dialJogDeg）より外へひねったままにすると、その向きへ送り続ける（無理にひねらなくても端まで届く）
  dialInput(dt, roll) {
    const m = this.m, mn = this.menu, fns = this.fnsOf(this.dev), vals = this.valsOf(this.dev), i = m.focus, f = fns[i];
    if (!f || f.k === 'd' || this.stage !== 'ring2' ||
        (this.missingReadback(f) && !(this.devices?.hasCloudReadback?.(this.dev.id) && m.dial?.live))) { m.dial = null; return; }
    const span = (mn.dialSpanDeg ?? 100) * (f.k === 't' ? 0.6 : 1), jog = mn.dialJogDeg ?? 50;
    m.rollS = m.dial ? m.rollS + (roll - m.rollS) * Math.min(1, dt * (mn.dialFollow ?? 24)) : roll;   // 11/16 15時「もっと感度よく」：追従を速く
    const R = m.rollS;
    if (!m.dial || m.dial.i !== i) { m.dial = { i, r0: R, f0: dialFrac(f, vals[i]), last: R, live: false, jog: 0 }; m.still = 0; return; }
    const D = m.dial;
    const over = R > jog ? R - jog : R < -jog ? R + jog : 0;
    D.jog = Math.sign(over) * Math.min(1, Math.abs(over) / 15);
    if (over) D.r0 -= D.jog * (mn.dialJogRate ?? 70) * dt;
    const dz = mn.dialDeadDeg ?? 2;   // 動き出しの遊び（手の揺れで値が動かない分だけ）
    if (!D.live) { if (Math.abs(R - D.r0) < dz) return; D.live = true; D.r0 += Math.sign(R - D.r0) * dz; }
    let x = D.f0 + (R - D.r0) / span;
    if (x > 1) { D.r0 += (x - 1) * span; x = 1; } else if (x < 0) { D.r0 += x * span; x = 0; }   // 端で止めて、戻す向きにはすぐ効く
    D.x = x;
    const nv = fromFrac(f, x);
    if (nv !== vals[i]) { vals[i] = nv; m.sent = false; this.sfx?.play('step', { p: dialFrac(f, nv) }); }
    if (Math.abs(R - D.last) < 25 * dt && !D.jog) m.still += dt; else m.still = 0;
    D.last = R;
    if (m.still >= mn.sendHoldSec && !this.sentValue(f, vals[i])) this.send(f, vals[i]);
  }

  // 2重目の上の手
  ring2Input(dt, cursor) {
    const m = this.m, fns = this.fnsOf(this.dev), vals = this.valsOf(this.dev), mn = this.menu;
    // 開いた直後の「遊び」：graceSec 秒たち、かつ手を graceMoveCm 以上動かす（または一度離す）まで選ばない。
    // 1巡目で選んだ手がそのまま2重目の扇の上に残っていても、勝手に選ばれないようにする（最大 graceMaxSec 秒で解除）
    if (m.armT != null) {
      m.armT += dt;
      if (cursor && !m.armPos) m.armPos = { x: cursor.x, y: cursor.y };
      const moved = !cursor || (m.armPos && Math.hypot(cursor.x - m.armPos.x, cursor.y - m.armPos.y) > mn.graceMoveCm);
      if (m.armT < mn.graceSec || (!moved && m.armT < mn.graceMaxSec)) { m.hover = -1; m.hov = 0; m.backHov = 0; m.grab = null; return; }
      m.armT = null; m.armPos = null;
    }
    if (!cursor) { m.hover = -1; m.hov = 0; m.backHov = 0; m.grab = null; m.dial = null; return; }
    const { dx, dy } = this.planeXY(cursor);
    const k = this.root.scale.x * this.r2wrap.scale.x * this.ring2.root.scale.x;
    const rCm = Math.hypot(dx, dy), r = rCm / k, a = (90 - Math.atan2(dy, dx) * R2D + 360) % 360;
    const hit = this.ring2.pick(r, a);
    if (hit?.kind === 'back') { m.backHov = cursor.click ? 1 : Math.min(1, m.backHov + dt / mn.backDwellSec); m.hover = -1; m.hov = 0; if (m.backHov >= 1) { m.backHov = 0; this.back(); } return; }
    m.backHov = 0;
    const hasRoll = cursor.roll != null && Number.isFinite(cursor.roll);
    if (!hit) { m.hover = -1; m.hov = 0; m.grab = null; if (hasRoll) this.dialInput(dt, cursor.roll); return; }
    const f = fns[hit.i];
    if (hit.i !== m.focus || (this.stage === 'detail' && f.k !== 'd')) {
      m.dial = null;
      if (m.hover !== hit.i) { m.hover = hit.i; m.hov = 0; }
      m.hov = cursor.click ? 1 : Math.min(1, m.hov + dt / mn.focusDwellSec);   // グーならその場で選ぶ
      if (m.hov >= 1) {
        m.hov = 0; m.hover = -1; m.grab = null;
        if (f.k === 'd') { this.stage = 'detail'; this.sfx?.play('detail'); this.onStage?.('detail', this.dev); }
        else {
          m.focus = hit.i; this.sfx?.play('focus'); if (this.stage === 'detail') { this.stage = 'ring2'; this.onStage?.('ring2', this.dev); }
          const s = this.ring2.sectors[hit.i];      // 選んだ扇の外へ弧の波
          this.fx2.wave(this.hcfg.accent, { r0: R2.out, r1: R2.out + 0.2, w: 0.012, dur: 0.45, a0: (90 - s.a1) * D2R, len: (s.a1 - s.a0) * D2R, z: 0.09 });
        }
      }
      return;
    }
    m.hover = -1; m.hov = 0;
    if (f.k === 'd') return;
    if (this.devices?.tracksCloudControl?.(this.dev.id, f) && this.missingReadback(f) && !m.grab?.moved && !m.dial?.live) return;
    if (cursor.click) this.send(f, vals[hit.i]);   // 選んでいる機能の上でグー＝今の値で決定（送る）
    if (hasRoll) { this.dialInput(dt, cursor.roll); return; }   // 手首のひねりで回す（カメラの手）。ひねりが無い手（マウスなど）は弧に沿って動かす
    // 選んだ扇の上：弧に沿って動かすと値（2cm で軸ロック → 相対で動かす）
    const span = this.ring2.sectors[hit.i].a1 - this.ring2.sectors[hit.i].a0;
    if (!m.grab) { m.grab = { a, f0: frac(f, vals[hit.i]), moved: false, lastA: a }; m.still = 0; return; }
    let da = a - m.grab.a; if (da > 180) da -= 360; if (da < -180) da += 360;
    if (!m.grab.moved) { if (Math.abs(da * D2R * rCm) > mn.axisLockCm) { m.grab.moved = true; m.grab.a = a; m.grab.f0 = frac(f, vals[hit.i]); } return; }
    const nv = fromFrac(f, m.grab.f0 + da / span);
    if (nv !== vals[hit.i]) { vals[hit.i] = nv; m.sent = false; this.sfx?.play('step', { p: frac(f, nv) }); }
    let mv = a - m.grab.lastA; if (mv > 180) mv -= 360; if (mv < -180) mv += 360; m.grab.lastA = a;
    if (Math.abs(mv * D2R * rCm) < 0.08) m.still += dt; else m.still = 0;
    if (m.still >= mn.sendHoldSec && !this.sentValue(f, vals[hit.i])) this.send(f, vals[hit.i]);
    if (m.still >= mn.sendHoldSec && !m.sent && this.sentValue(f, vals[hit.i])) m.sent = true;
  }

  resetPanelAssist() {
    this.panelObservation = null;
    this.panelAssist?.reset();
    this.m.pHover = null;
    this.m.pT = 0;
    this.m.pSent = false;
    this.m.follow = false;
    this.m.assistCommitted = null;
    this.m.still = 0;
  }

  get panelIntent() {
    const { pHover, pSent, assistCommitted } = this.m;
    if (!pHover || this.panelAssist?.previous?.target !== pHover) return null;
    return assistCommitted === pHover || (pHover.startsWith('slider:') && pSent) ? 'confirmed' : 'candidate';
  }

  // 3Dウィンドウの上の手
  panelInput(dt, cursor) {
    const m = this.m, mn = this.menu, fns = this.fnsOf(this.dev), vals = this.valsOf(this.dev);
    const assist = this.panelAssist?.enabled && this.panelAssist.strength > 0 &&
      cursor?.ownerId != null && cursor.handId ? this.panelAssist : null;
    const timed = this.panelAssist != null && cursor?.timeMs !== undefined;
    const last = this.panelObservation;
    if (timed && (!Number.isFinite(cursor.timeMs) || (last && cursor.timeMs < last.timeMs))) {
      this.resetPanelAssist();
      this.panelObservation = last;
      return true;
    }
    if (last && (!timed || last.ownerId !== cursor.ownerId || last.handId !== cursor.handId ||
        cursor.timeMs - last.timeMs > OBSERVATION_HOLD_MS)) this.resetPanelAssist();
    const previous = this.panelAssist?.previous;
    if (previous && (!assist || previous.ownerId !== cursor.ownerId || previous.handId !== cursor.handId ||
        previous.windowId !== this.dev.id || cursor.timeMs < previous.timeMs || cursor.timeMs - previous.timeMs > 200)) this.resetPanelAssist();
    const h = this.panel.pick(this.eye, cursor, assist);
    if (!h && this.panelAssist?.previous) this.resetPanelAssist();
    if (timed) {
      // 同じ対象を指した2つの撮影コマの間だけ、ボタン・スライダーの保持時間を進める。
      dt = this.panelObservation && h?.id && m.pHover === h.id ? (cursor.timeMs - this.panelObservation.timeMs) / 1000 : 0;
      this.panelObservation = cursor;
    }
    const trial = window.__visionIntent?.surface === 'DETAIL' ? window.__visionIntent : null;
    trial?.sample(cursor?.x ?? null, cursor?.y ?? null,
      !cursor ? 'lost' : cursor.fist ? 'fist' : cursor.open ? 'open' : 'point', h?.id ?? null,
      h?.kind === 'slider' ? fromFrac(fns[h.i], (h.px - h.x0) / (h.x1 - h.x0)) : null);
    if (!h || !h.id) { m.pHover = null; m.pT = 0; m.follow = false; return !!h; }
    if (m.pHover !== h.id && assist) { m.assistCommitted = null; m.pSent = false; }
    if (m.pHover !== h.id) { m.pHover = h.id; m.pT = 0; m.follow = false; m.still = 0; }
    m.pT += dt;
    if (cursor.click && h.kind !== 'slider') m.pT = Math.max(m.pT, mn.panelDwellSec);   // グーならその場で押す
    if (h.kind === 'slider') {
      const f = fns[h.i];
      if (m.pT >= 0.25) {
        m.follow = true;
        const nv = fromFrac(f, (h.px - h.x0) / (h.x1 - h.x0));
        if (nv !== vals[h.i]) { vals[h.i] = nv; m.still = 0; m.pSent = false; this.sfx?.play('step', { p: frac(f, nv) }); } else m.still += dt;
        if (m.still >= mn.sendHoldSec && !m.pSent) { m.pSent = true; trial?.commit(h.id, vals[h.i]); this.send(f, vals[h.i]); }
      }
      return true;
    }
    if (m.pT >= mn.panelDwellSec && (!assist || m.assistCommitted !== h.id)) {
      m.pT = -0.6;                      // 同じ場所で続けて押されないよう少し休む
      if (h.kind === 'toggle' && this.missingReadback(fns[h.i])) return true;
      if (h.kind !== 'apply' || (fns[m.focus] && fns[m.focus].k !== 'd')) {
        if (assist) m.assistCommitted = h.id;
        trial?.commit(h.id);
      }
      if (h.kind !== 'close') this.sfx?.play('focus');
      if (h.kind === 'toggle') {
        const f = fns[h.i];
        vals[h.i] = vals[h.i] ? 0 : 1;
        this.send(f, vals[h.i]);
      }
      else if (h.kind === 'opt') { vals[h.i] = h.j; this.send(fns[h.i], vals[h.i]); }
      else if (h.kind === 'preset') { m.preset = h.j; this.sendCommand({ c: 'SCENE', k: 'e', o: ['READ', 'FOCUS', 'RELAX', 'NIGHT'] }, h.j); }
      else if (h.kind === 'close') this.back();
      else if (h.kind === 'apply') {
        const f = fns[m.focus];
        if (f && f.k !== 'd') { this.send(f, vals[m.focus], true); m.pSent = true; }
      }
    }
    return true;
  }

  // cursor: {x,y} cm（画面の面上）または null。devices: Devices。onSelect(slot) を呼ぶ。
  // open: ホイールを開くか（両手ジェスチャー。省略時は従来どおり「手があれば開く」）
  update(dt, t, cursor, devices, onSelect, open) {
    if ((this.panelObservation || this.panelAssist?.previous) && (this.stage !== 'detail' || open === false || !cursor)) this.resetPanelAssist();
    if (!this.ready || !this.cfg || !this.acfg) return;
    const w = this.cfg, mn = this.menu;
    // 段階の進み具合（変形 tr、詳細 dp）
    const trT = this.stage === 'ring1' ? 0 : 1, dpT = this.stage === 'detail' ? 1 : 0;
    this.tr = THREE.MathUtils.clamp(this.tr + Math.sign(trT - this.tr) * dt / (trT ? 1.1 : 0.5), 0, 1);
    this.dp = THREE.MathUtils.clamp(this.dp + Math.sign(dpT - this.dp) * dt / 0.9, 0, 1);
    const shrink = ease2(this.tr / 0.45), dim = shrink, unfold = THREE.MathUtils.clamp((this.tr - 0.18) / 0.82, 0, 1), de = ease2(this.dp);

    const sc = this.scale * (1 - (1 - mn.detailScale) * de);
    this.root.scale.setScalar(sc);
    this.root.position.x = w.positionCm[0] + mn.detailShiftCm * de;
    this.root.position.y = w.positionCm[1] + Math.sin(t * 0.8) * 0.5 * w.float;
    this.tilt.rotation.z = w.tiltDeg[2] * D2R + Math.sin(t * 0.3) * 0.015 * w.float;
    this.tilt.rotation.y = w.tiltDeg[1] * D2R + 0.22 * de;            // 詳細のとき、ホイールを少し窓の方へ向ける
    if (this.gimbal) { this.gimbal.rotation.y = t * 0.12; this.gimbal.rotation.x = this._gimbalTip || 0; }
    if (this.index) this.index.rotation.y = -t * 0.35;
    this.r1.scale.setScalar(1 - (1 - mn.ring1Shrink) * shrink);
    this.r2wrap.scale.setScalar(mn.ring2Scale);
    // 奥行き（モデル単位）：変形すると1巡目は奥へ、2重目は手前へ。頭を動かすと層がずれて距離が見える
    const dz = mn.depthSplit ?? 0.5;
    this.r1.position.z = -dz * 0.6 * shrink;
    this.r2wrap.position.z = dz * ease(unfold);

    // 手をかざすと粒子が集まってホイールになる／手を下ろすとほどける
    const a = this.acfg;
    const present = open ?? !!cursor;
    this.hold = present ? a.holdSec : Math.max(0, (this.hold || 0) - dt);
    const want = this.hold > 0 ? 1 : 0;
    const rate = want ? 1 / a.openSec : 1 / a.closeSec;
    this.reveal = THREE.MathUtils.clamp(this.reveal + Math.sign(want - this.reveal) * rate * dt, 0, 1);
    if (this.freezeReveal != null) this.reveal = this.freezeReveal;      // 確認用（自動スクショで途中を止める）
    const p = this.reveal;
    // 組み上がりの順番：粒子（中心から順に着く）→ 本体が中心から外へ形になる（光る前線）→ HUD・アイコン・メーターの点検
    const solid = THREE.MathUtils.smoothstep(p, 0.82, 1.0);
    const front = (p - 0.44) / 0.42 * 1.1 + 0.04;          // 本体が見えている半径（モデル単位）。粒子の着く時刻に合わせる
    this.buildU.value = 9;                                 // 切り抜きは使わない（部品が組み上がる）
    this.model.visible = p > 0.04;
    this.assemblyPose(p, want);
    this.buildRing.visible = false;
    void front;
    this.buildRing.scale.setScalar(Math.max(0.01, front)); this.buildRing.material.opacity = Math.min(1, (1.22 - front) * 4);
    const idle = a.idleParticles ?? 0.12;   // ホイールが閉じているときに漂う粒子の濃さ（背景の工房があるときは 0）
    const fade = p < 0.8 ? idle + (1 - idle) * (p / 0.8) : 1 - (1 - a.keepParticles) * THREE.MathUtils.smoothstep(p, 0.8, 1.0);
    this.assembler.update(t, p, fade * (1 - 0.6 * dim));
    this.solid = solid; this.intro = THREE.MathUtils.clamp((p - 0.8) / 0.2, 0, 1);
    // 点火（中心に小さな波）と完成（外への波と、ベゼルを回る光）
    if (p > 0.06 && (this._lastP ?? 0) <= 0.06 && want) { this.fx1.wave(this.hcfg.color, { r0: 0.02, r1: 0.55, w: 0.03, dur: 0.6, z: 0.15, k: 3 }); this.sfx?.play('assemble', { len: a.openSec * 0.94 }); }
    if (!want && p < 0.9 && (this._lastP ?? 0) >= 0.9) this.sfx?.play('close');
    // アイコンが1つずつ点く音（ring1x と同じ順番・時刻）
    if (this.intro <= 0) this._pops = 0;
    for (let i = 0; i < N; i++) if (!(this._pops & (1 << i)) && this.intro * 1.7 - i * 0.14 > 0.02) { this._pops |= 1 << i; if (want) this.sfx?.play('pop', { i, pan: Math.cos(this.segs[i].mid) * 0.6 }); }
    if (p >= 0.999 && (this._lastP ?? 0) < 0.999) {
      this.sfx?.play('online');
      this.fx1.wave(this.hcfg.color, { r0: 0.95, r1: 1.75, w: 0.01, dur: 0.9, z: 0.1, k: 1.8 });
      this.fx1.sweep(this.hcfg.color, { a0: Math.PI / 2, dir: -1, r0: 1.0, r1: 1.1, dur: 0.9, z: 0.1, k: 2.6 });
    }
    this._lastP = p;
    if (p < 0.5 && this.stage !== 'ring1') { this.stage = 'ring1'; this.lock = -1; this.tr = 0; this.dp = 0; this.onStage?.('ring1'); }
    if (p < 0.97) cursor = null;

    // ---- 段階ごとの手の扱い ----
    let hot = -1;
    // ページをめくる途中（半分で中身が入れ替わる）
    if (this.swapT > 0) { const was = this.swapT; this.swapT = Math.min(1, this.swapT + dt / 0.7); if (was < 0.5 && this.swapT >= 0.5) this.page = this.nextPage; if (this.swapT >= 1) this.swapT = 0; }
    let fold = null;
    if (this.stage === 'ring1') {
      if (cursor && this.lock < 0 && this.swapT === 0) {
        const { dx, dy } = this.planeXY(cursor);
        const r = Math.hypot(dx, dy) / this.root.scale.x, ang = Math.atan2(dy, dx), cw = (90 - ang * R2D + 360) % 360;
        // 下の折りたたみ帯（PREV ／ NEXT）
        if (this.pages(devices) > 1 && r > FOLD.r0 - 0.06 && r < FOLD.r1 + 0.16 && cw > FOLD.next[0] - 2 && cw < FOLD.prev[1] + 2) fold = cw < 180 ? 'next' : 'prev';
        else if (r > RING_IN - 0.05 && r < RING_OUT + 0.15) {
          let best = 9;
          this.segs.forEach(s => { const d = Math.abs(Math.atan2(Math.sin(ang - s.mid), Math.cos(ang - s.mid))); if (d < best) { best = d; hot = s.i; } });
          if (best > 36 * D2R || !this.devAt(hot, devices)) hot = -1;
        }
      }
      // グー（cursor.click）は決定：指しているコマ・折りたたみ帯をその場で決める（11/16 15時「グーは決定・選択のはず」）
      if (cursor?.click && this.lock < 0) { if (fold) this.foldP = 1; else if (hot >= 0) { this.hot = hot; this.dwell = w.dwellSec; } }
      if (fold) {
        if (this.foldSide !== fold) { this.foldSide = fold; this.foldP = cursor?.click ? 1 : 0; this._fcells = 0; }
        this.foldP = Math.min(1, this.foldP + (this.foldP >= 1 ? 0 : dt / (mn.foldDwellSec || 0.6)));
        const fc = Math.floor(this.foldP * 12); if (fc > this._fcells) { this._fcells = fc; this.sfx?.play('tick', { p: this.foldP, v: 0.7, pan: fold === 'next' ? 0.3 : -0.3 }); }
        if (this.foldP >= 1) { this.foldP = 0; this.foldSide = null; this.turnPage(fold === 'next' ? 1 : -1, devices); }
      } else { this.foldSide = null; this.foldP = 0; }
      if (this.lock >= 0) {
        // 確定のあと、LOCKED を見せてから変形へ
        this.lockT += dt; hot = this.lock;
        if (this.lockT >= mn.lockSec) this.openRing2(this.lock, devices);
      } else if (hot !== this.hot) { this.hot = hot; this.dwell = 0; this._cells = 0; }
      else if (hot >= 0) {
        this.dwell += dt;
        const cc = Math.floor(Math.min(1, this.dwell / w.dwellSec) * 18); if (cc > this._cells) { this._cells = cc; this.sfx?.play('tick', { p: cc / 18, pan: Math.cos(this.segs[hot].mid) * 0.5 }); }
        if (this.dwell >= w.dwellSec) {
          this.lock = hot; this.lockT = 0; this.dwell = 0; onSelect(hot, this.devAt(hot, devices));
          this.sfx?.play('lock');
          // 選択の演出：衝撃波2本・選んだコマの外へ光の筋・コマの弧の波
          const mid = this.segs[hot].mid, A = this.hcfg.accent;
          this.fx1.wave(A, { r0: 0.95, r1: 1.95, w: 0.018, dur: 0.75, z: 0.12 });
          this.fx1.wave(this.hcfg.color, { r0: 0.9, r1: 1.55, w: 0.008, dur: 0.6, delay: 0.12, z: 0.1, k: 1.8 });
          this.fx1.wave(A, { r0: 0.94, r1: 1.18, w: 0.04, dur: 0.45, a0: mid - 0.55, len: 1.1, z: 0.13, k: 3 });
          this.fx1.rays(A, { a: mid, spread: 1.0, n: 26, r0: 0.95, r1: 1.9, dur: 0.6 });
        }
      }
    } else {
      hot = this.sel;
      let onPanel = false;
      if (this.stage === 'detail' && this.dp > 0.95) onPanel = this.panelInput(dt, cursor);
      if (!onPanel) this.ring2Input(dt, cursor);
    }

    // ---- 見た目 ----
    this.dimMats(dim);
    this.dimLevel = dim * solid; this.detailLevel = de * solid;
    this.hud.update(t, dt, solid, this.stage === 'ring1' && hot >= 0 ? this.segs[hot].mid : null, 0, dim, 1 - (1 - mn.ring1Shrink) * shrink);
    const M = this.mats, H = this.hotMats;
    const lifts = [];
    this.fx1.update(dt); this.fx2.update(dt);
    // ずっと鳴る音：ホイールがある間の唸り、手を置いている間の上がっていく音
    const dwellNow = this.stage === 'ring1' ? Math.max(this.lock < 0 ? this.progress() : 0, this.foldP) : Math.max(this.m.hov, this.m.backHov);
    this.sfx?.update(solid * (1 - 0.4 * dim), dwellNow);
    this.segs.forEach(s => {
      const dev = this.devAt(s.i, devices);
      const on = dev && devices.state[dev.id];
      const isHot = s.i === hot;
      const target = isHot ? 1 : on && !dim ? 0.45 : 0;
      s.lift += (target - s.lift) * Math.min(1, dt * 10);
      const liftU = (w.liftCm / this.scale) * s.lift;
      if (s.node) s.node.position.y = s.base + liftU + (s.asmY || 0);
      lifts[s.i] = liftU;
      if (!s.parts) return;
      for (const o of s.parts) {
        const src = o.userData.src;
        if (s.flying) { o.material = M.Fly; continue; }
        if (src === 'Titanium') o.material = isHot ? H.Titanium : M.Titanium;
        else if (src === 'Etch') o.material = isHot ? H.Etch : M.SegEtch;
        else if (src === 'AmberDim' || src === 'Knurl') o.material = isHot ? H.Amber : on ? M.AmberDim : M.LedOff;
        else o.material = M[src] || M.Titanium;
      }
    });
    const devs = this.segs.map(s => this.devAt(s.i, devices));
    const prog = this.stage === 'ring1' && this.lock < 0 ? this.progress() : 0;
    this.r1x.update(dt, t, { names: devs.map(d => ICON_NAME[d?.id] || 'DETAIL'), codes: devs.map(d => d?.code || null), states: devs.map(d => (d ? this.stateOf(d) : null)),
      hot: this.stage === 'ring1' ? this.hot : -1, prog, locked: this.stage === 'ring1' ? this.lock : this.sel, lifts, solid, dim, intro: this.intro,
      page: this.swapT >= 0.5 || this.swapT === 0 ? this.page : this.page, pages: this.pages(devices), foldSide: this.foldSide, foldP: this.foldP, swap: this.swapT });
    if (this.dev) {
      const vals = this.valsOf(this.dev), cloud = this.devices?.hasCloudReadback?.(this.dev.id);
      const active = this.previewIndex;
      const display = cloud ? this.fnsOf(this.dev).map((f, i) => {
        if (i === active || !this.devices.tracksCloudControl(this.dev.id, f)) return vals[i];
        return this.devices.observed(this.dev.id, f);
      }) : vals;
      const fF = this.fnsOf(this.dev)[this.m.focus];
      const command = this.log.find(entry => entry.id === this.dev.id && entry.c === fF?.c);
      const showReceipt = command && (command.status === 'PENDING' || performance.now() - command.completedAt < 1200);
      const receipt = showReceipt && command.v === vals[this.m.focus] ? visibleDeviceStatus(command.status, this.showDeviceDiagnostics) : null;
      this.ring2.update(dt, t, { u: unfold * solid, focus: this.m.focus, hover: this.m.hover, hov: this.m.hov, backHov: this.m.backHov, vals: display, detail: de, receipt });
      // 文字盤：ホイールの上に立てて浮かべる（menu.dialOffsetCm＝ホイールの中心からのずれ）
      const D = this.m.dial, off = mn.dialOffsetCm || [0, 10, -4];
      const focusedValue = display[this.m.focus];
      const dk = this.stage === 'ring2' && fF && fF.k !== 'd' && focusedValue != null ? ease((unfold * solid - 0.75) / 0.25) : 0;
      this._dialAt ??= new THREE.Vector3(); this._dialPos ??= new THREE.Vector3();
      this._dialAt.copy(this.root.position); this._dialPos.set(this.root.position.x + off[0], this.root.position.y + off[1], this.root.position.z + off[2]);
      this.dialUi.update(dt, t, { k: dk, f: fF, v: focusedValue, x: D?.live ? D.x : (fF && fF.k !== 'd' && focusedValue != null ? dialFrac(fF, focusedValue) : 0.5), span: (mn.dialSpanDeg ?? 100) * (fF?.k === 't' ? 0.6 : 1), jog: D?.jog || 0, live: !!D?.live, receipt, code: this.dev.code, at: this._dialAt, pos: this._dialPos, eye: this.eye, size: mn.dialSizeCm ?? 12 });
      if (dk > 0.02) { const hide = 1 - dk; this.ring2.center.mat.opacity *= hide; this.ring2.centerBg.material.opacity *= hide; this.ring2.centerRing.material.opacity *= hide; }   // 文字盤が出ている間は、2重目の中央の値を重ねない
      const panelOpacity = this.dp * solid;
      const latest = panelOpacity > 0.001 ? this.log.find(entry => entry.id === this.dev.id) : null;
      this.panel.update(dt, t, {
        p: panelOpacity, vals, display, hover: this.m.pHover, intent: this.panelIntent,
        hp: this.m.follow ? 0 : Math.max(0, Math.min(1, this.m.pT / (this.m.pHover?.startsWith('slider') ? 0.25 : mn.panelDwellSec))),
        preset: this.m.preset, receipt: command?.fromApply ? receipt : null, x: mn.panelXcm,
        log: this.showDeviceDiagnostics ? this.log : null, logRevision: this.logRevision,
        lastStatus: visibleDeviceStatus(latest?.status, this.showDeviceDiagnostics),
        cloudStatus: this.showDeviceDiagnostics && cloud ? this.devices.status(this.dev.id) : null,
        localStatus: this.showDeviceDiagnostics && this.devices?.isLocal(this.dev.id) ? this.devices.status(this.dev.id) : null,
        link: this.showDeviceDiagnostics && panelOpacity > 0.001 ? this.devices?.linkMode(this.dev.id) ?? 'MOCK' : null,
      });
    } else {
      this.ring2.update(dt, t, { u: 0 }); this.panel.update(dt, t, { p: 0 }); this.dialUi.update(dt, t, { k: 0 });
    }
  }

  // コマの中心（ワールド座標）
  labelWorld(i, out) {
    const s = this.segs[i];
    out.set(Math.cos(s.mid) * 0.7, Math.sin(s.mid) * 0.7, 0.1 + s.lift * 0.2);
    this.tilt.localToWorld(out);
    return out;
  }

  progress() { return this.hot >= 0 && this.lock !== this.hot ? Math.min(1, this.dwell / (this.cfg?.dwellSec || 1)) : 0; }
}
