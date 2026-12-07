// ホイールと 3D マップ（工房の見取り図）をつなぐ係。
//
// 流れ
//  1) 両手のひら（デモは W／マウス）でホイールが開く。開いた瞬間の手の位置（両手なら真ん中）に、正面向きで出る
//  2) ホイールの真ん中に「MAP」ボタン。指して 1 秒（またはグー）／P キー／声「マップを開いて」
//  3) 地図モード＝本物の 2重目（機器「MAP」）：ホイールが奥へ倒れ、1巡目が縮んで奥へ下がり、
//     2重目の輪（扇＝工房の SwitchBot 8 台）が回りながら開く。
//     その真ん中で、1巡目の芯から光の柱が伸び、粒子が渦を巻いて上がって、地図（魚眼のビル群のような模型）がせり上がる
//  4) 11/18 さなの電車のホイール（train_wheel.js）から足した事（動きは上の 1)〜3) のまま）：
//     ・2重目の扇＝工房の SwitchBot 8 台（LIGHT / PLUG / CURTAIN / FAN / AIR / TV / HUMID / LOCK）
//     ・機器を選ぶ（扇に止める・地図のアイコンに 0.6 秒・アイコンをクリック）→ 2重目がダイアルのように回って、
//       その機器を手前の SET（下・橙の▲）に合わせ、その機器の機能の扇に変わる。主な機能が SET に来る。別の機能を選ぶとまた回る
//     ・値を変えると、地図の中の物がその場で動く（灯りの色と量・カーテン・扇の回転・風の粒・ミスト・テレビ・扉・アーム）
//     ・小窓（DRONE CAM）：機器を選ぶと右に出る。模型の中のカメラの映像＋その機器の全部の機能。触るとダイアルも同じ機能へ回る
//     ・地図はゆっくり自動で回る。左ドラッグ（本番は OK マークでつまむ）で回す・見下ろす角度。手前に来た壁は透ける
//     ・BACK は左（270°）。機能 → 機器の一覧 → 1巡目。送った値は右下の記録（TX … ms ACK）に出る
//  5) 戻る：BACK の帯・右クリック・P。正面に起き上がる
//
// 使い方（main.js）
//   const wheelMap = await WheelMap.create({ wheel, stage, devices, cfg, camera, sfx: wheel.sfx, renderer });
//   wheelMap.openWheel = () => gesture.setOpen(true);  wheelMap.closeWheel = () => gesture.setOpen(false);
//   メインループの wheel.update(...) のすぐ後に  wheelMap.update(dt, t, gs.open && !gs.closing ? cursor : null, gs, hands);
import { isExhibitShortcut } from './exhibit_shortcut.js';
import * as THREE from 'three';
import { Map3D } from './map3d.js';
import { MapFx } from './map_fx.js';
import { MapDevices } from './map_devices.js';
import { MapCam } from './map_cam.js';
import { onVoice, runVoice } from './voicecmd.js';
import { CanvasPlane, ICON, glowText, font } from './icons.js';
import { DEVICE_REGISTRY } from './device_registry.mjs';
import { FUNCTIONS, fmt } from './functions.js';
import { deviceResultText } from './devices.js';

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const rgba = (c, a) => { const k = new THREE.Color(c); return `rgba(${k.r * 255 | 0},${k.g * 255 | 0},${k.b * 255 | 0},${a})`; };

const R2D = 180 / Math.PI;
const norm = (a) => ((a % 360) + 360) % 360;
const shortest = (from, to) => from + ((((to - from) % 360) + 540) % 360) - 180;
const M = (a) => (90 - a) * D2R;                       // 真上から時計回りの度 → 角度（ring2.js と同じ）
const P2 = (r, a, z = 0) => [Math.cos(M(a)) * r, Math.sin(M(a)) * r, z];
const SET_A = 180, BACK_A = 270;                       // SET＝手前（下）、BACK＝左

// 2重目の「機器」としての地図。扇は工房の SwitchBot 8 台（さなの電車のホイールと同じ）。o[0] に今の状態を毎回入れる
export const MAP_DEV = { id: 'map', code: 'MAP', label: 'マップ', slot: -1 };
export const MAP_DEVS = DEVICE_REGISTRY.map(device => device.id);
const CODE = Object.fromEntries(DEVICE_REGISTRY.map(device => [device.id, device.code]));
FUNCTIONS.map = MAP_DEVS.map(id => ({ c: CODE[id], k: 'e', v: 0, o: ['—'], dev: id }));
// 機器の機能（地図の時は DETAIL＝3D ウィンドウの代わりに小窓を出すので、扇には出さない。DETAIL はどの機器も最後）
const fnsNoDetail = (id) => (FUNCTIONS[id] || []).filter(f => f.k !== 'd');

export class WheelMap {
  static async create(o) {
    const plan = await (await fetch('config/floorplan.json', { cache: 'no-store' })).json();
    return new WheelMap(o, plan);
  }

  constructor({ wheel, stage, devices, cfg, camera, sfx, renderer, canUseMapShortcut = () => true }, plan) {
    this.wheel = wheel; this.stage = stage; this.camera = camera; this.cfg = cfg; this.sfx = sfx; this.renderer = renderer;
    const wm = this.wm = {
      frontTiltDeg: [0, 0, 0],      // ふだん（正面）
      mapTiltDeg: [-44, 0, 0],      // 地図の時（奥へ倒す）。11/21 -55→-44：床の間取りが読めるよう少し起こす
      followHand: true,             // 開いた時の手の位置に出す
      radiusSmall: 0.32, radiusBig: 1.08,   // 11/21 0.86→1.08（地図を大きく。輪はふだん薄いので重なってよい）
       // 地図の床の半径（2重目の層の単位。2重目の扇の内側＝0.92）
      buttonDwellSec: 1.0,
      pinDwellSec: 0.6,             // 地図のアイコンに止めて選ぶ（さな：0.6 秒）
      autoSpin: 0.16,               // 何もしていない時に地図が回る速さ（rad/秒）
      camera: true,                 // 小窓（DRONE CAM）
      ...(plan.wheelMount || {}),
    };
    const C = this.color = cfg.hud?.color || '#41dcff', A = this.accent = cfg.hud?.accent || '#ff4a2a';
    // 11/21 地図の時の 2重目はグレー青（彩度を落とす）。光る時も同じ色の中で明るくなるだけ
    this.greyC = new THREE.Color(wm.ringColor ?? '#6f8296'); this.greyHiC = new THREE.Color(wm.ringColorHi ?? '#b7c6d6'); this._tc = new THREE.Color();
    this.grey = '#' + this.greyC.getHexString(); this.greyHi = '#' + this.greyHiC.getHexString();
    this.basePos = cfg.wheel.positionCm.slice();
    cfg.wheel.tiltDeg = wm.frontTiltDeg.slice();
    this.tiltNow = cfg.wheel.tiltDeg;
    // 扇のアイコン（工房の物の絵は map3d.js が ICON に足している）
    for (const [k, v] of [['ARM-L', 'ARM'], ['ARM-R', 'ARM'], ['ARMOR-L', 'ARMOR'], ['ARMOR-R', 'ARMOR']]) ICON[k] ??= ICON[v];

    const stageState = (name) => {
      if (!stage) return 'READY';
      if (name === 'machine' || name === 'lamp') return stage.isDark?.() ? 'OFF' : 'ON';
      const its = stage.items?.[name] ? [stage.items[name]] : Object.values(stage.items || {}).filter(it => it.name?.startsWith(name) || (name.startsWith('armor') && it.kind === 'armor'));
      return its.some(it => it.t >= 0) ? 'ACTIVE' : 'READY';
    };
    this.map = new Map3D(null, {
      plan, devices, deviceList: cfg.devices, stageState, sfx: null, color: C, accent: A,
      parent: wheel.r2wrap,   // 2重目と同じ層の真ん中
      mount: { radiusU: wm.radiusBig, fromZ: -0.9, toZ: 0.04, lead: 0.3, riseEnd: 0.7, iconScale: 0.8, style: 'diorama', callouts: false,
        center: [3.525, 6.05], planR: 7.3, yawDeg: 0, keep: [], diorama: { fish: 1, sideWalls: true, animArms: true }, ...wm },
    });
    this.map.view.openSec = wm.openSec ?? 2.4;
    this.map.view.swayDeg = wm.swayDeg ?? 3;
    this.map.view.dwellSec = wm.pinDwellSec;
    this.devices = devices;
    // 機器の値（ホイールの 2重目と同じ値の表を使う）
    this.val = (id, c) => { const fs = FUNCTIONS[id], i = fs ? fs.findIndex(f => f.c === c) : -1; return i < 0 ? 0 : wheel.valsOf({ id })[i]; };
    this.on = (id) => { const fs = FUNCTIONS[id] || [], v = wheel.valsOf({ id }); const p = fs.findIndex(f => f.c === 'POWER'); return p >= 0 ? !!v[p] : true; };
    this.devText = (id) => {
      const fs = FUNCTIONS[id] || []; if (!fs.length) return '';
      if (devices?.isLocal(id) || devices?.hasCloudReadback?.(id)) return wheel.stateOf({ id }).text;
      if (id === 'lock') return this.val('lock', 'LOCK') ? 'LOCKED' : 'OPEN';
      if (!this.on(id)) return 'OFF';
      const m = fs.find(f => f.main) || fs[0]; return m.c === 'POWER' ? 'ON' : fmt(m, this.val(id, m.c));
    };
    this.map.devText = this.devText; this.map.devOn = (id) => id === 'lock' ? !!this.val('lock', 'LOCK') : this.on(id);
    this.mdev = new MapDevices(this.map, { color: C, accent: A, val: this.val, on: this.on });
    this.cam = wm.camera ? new MapCam(this, { color: C, accent: A }) : null;
    this.fx = new MapFx(this.map, wheel.r2wrap, { color: C, beamFrom: -1.0, beamTo: 0.04, beamR: wm.radiusBig });
    // 11/21 地図の後ろの暗い下敷き：明るい街の窓や機械と地図が混ざらないように（画面に正対する円）
    {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0, 'rgba(1,5,9,0.92)'); g.addColorStop(0.6, 'rgba(1,5,9,0.85)'); g.addColorStop(0.82, 'rgba(1,5,9,0.45)'); g.addColorStop(1, 'rgba(1,5,9,0)');
      c.fillStyle = g; c.fillRect(0, 0, 256, 256);
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
      this.backdrop = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
      this.backdrop.renderOrder = -20; this.backdrop.position.set(0, 0, -0.3); this.backdrop.visible = false; wheel.r2wrap.add(this.backdrop);
    }
    this.k = 0; this.pending = false; this.wasOpen = false; this.wasMap = false; this.btnT = 0;
    this.mapMode = false; this.rot = 0; this.rotTo = 0; this.rotV = 0; this.spin = null; this.selId = null; this.listFocus = -1; this.devFocus = -1;
    this.yawTo = 0; this.idle = 0; this.drag = null; this.pinch = false;
    this.transmissions = new Map();
    this.log = [];
    this.buildDialUi();
    this.buildHud();

    // MAP ボタン（ふだん、1巡目の真ん中）
    this.btn = new CanvasPlane(0.62, 0.62, 420, { order: 30 }); this.btn.mesh.position.z = 0.32; this.btn.mat.depthTest = false; wheel.tilt.add(this.btn.mesh);

    // 2重目で値を送ったら（MAP の扇）：その物を動かす。ほかの機器は今まで通り
    const send = this.send0 = wheel.onSend;
    wheel.onSend = (dev, f, v) => { if (dev?.id === MAP_DEV.id) return; return this.isMap ? this.sendValue(dev, f, v, true) : send?.(dev, f, v); };
    // 地図のアイコンを選んだら：その機器へダイアルを回す（小窓も開く）
    this.map.onPickStage = (name) => this.fire(name);
    this.map.onPickDevice = (dev) => this.selectDev(dev.id);
    // 2重目の当たり判定：地図の時はダイアルの回りを引いて見る。BACK は左
    const r2 = wheel.ring2, pick0 = r2.pick.bind(r2);
    r2.pick = (r, a) => {
      if (!this.isMap) return pick0(r, a);
      a = norm(a);   // r は wheel.js が ring2.root の縮みで割ってある
      if (r > 1.44 && r < 1.72 && Math.abs(a - BACK_A) < 15) return { kind: 'back' };
      return null;   // 11/21 地図の時の 2重目は触らない（演出だけ）。機器は地図のアイコン・小窓で選ぶ
    };
    // 戻る：機能の扇 → 機器の一覧 → 1巡目
    const back0 = this.back0 = wheel.back.bind(wheel);
    wheel.back = () => { if (this.isMap && wheel.stage === 'ring2' && wheel.dev?.id !== MAP_DEV.id) { this.sfx?.play?.('back'); this.toList(); return; } this.cam?.close(); back0(); };
    // 左ドラッグ＝つまんで回す（本番は OK マークの手で pinchMove を呼ぶ）
    addEventListener('pointerdown', (e) => { if (e.button === 0 && this.overMap) { this.drag = { x: e.clientX, y: e.clientY, moved: 0 }; } });
    addEventListener('pointermove', (e) => { const d = this.drag; if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.moved += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY; if (d.moved > 4) this.pinchMove(dx, dy); });
    addEventListener('pointerup', (e) => { const d = this.drag; this.drag = null; if (d && d.moved <= 4 && e.button === 0 && this.map.hover?.kind === 'mark' && this.map.hover.m.dev) this.selectDev(this.map.hover.m.dev.id); });

    onVoice('map.open', (c) => this.setMap(c.args?.want ?? c.want ?? true));
    addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() === 'p' && isExhibitShortcut(e) && canUseMapShortcut()) this.setMap(!this.isMap);
    });
  }

  get isMap() { return this.mapMode && this.wheel.stage !== 'ring1'; }
  get active() { return this.isMap; }
  get blocks() { return false; }   // 2重目と同じなので、手はホイールにも渡す（扇・BACK はホイールが受ける）

  async fire(item) {
    this.sfx?.play?.('lock');
    this.closeWheel?.();
    await new Promise(r => setTimeout(r, 700));
    runVoice({ action: 'stage.fire', items: [item] });
  }

  setMap(on) {
    const w = this.wheel;
    if (!on) this.pending = false;
    if (on && !(w.solid > 0.98)) { this.pending = true; this.openWheel?.(); return; }
    if (on === this.isMap) return;
    if (!on) {
      this.cam?.close(); this.selId = null; this.spin = null;
      if (w.stage === 'detail') this.back0();
      this.back0();
      return;
    }
    if (w.stage !== 'ring1') { w.back(); if (w.stage !== 'ring1') w.back(); }
    this.openRing(); this.pending = false;
  }

  // 本物の 2重目を、機器「MAP」で開く（wheel.openRing2 と同じ手順）
  openRing() {
    const w = this.wheel, dev = MAP_DEV, fns = w.fnsOf(dev);
    this.mapMode = true; this.selId = null; this.spin = null; this.rot = this.rotTo = 0; this.rotV = 0; this.listFocus = -1; this.devFocus = -1;
    this.syncPower(); this.updateListText();
    w.dev = dev; w.sel = -1; w.stage = 'ring2';
    w.ring2.setDevice(dev, fns, Math.PI / 2);
    Object.assign(w.m, { focus: -1, hover: -1, hov: 0, backHov: 0, grab: null, sent: false, pHover: null, pT: 0, follow: false, armT: 0, armPos: null });
    if (w.fx2 && w.hcfg) {   // 2重目が開く演出（wheel.openRing2 と同じ）
      w.fx2.sweep(this.greyHi, { a0: Math.PI / 2, dir: -1, r0: 0.92, r1: 1.42, dur: 1.0, z: 0.07, k: 1.6 });
      w.fx2.wave(this.grey, { r0: 0.7, r1: 1.75, w: 0.008, dur: 1.1, delay: 0.2, z: -0.05, k: 1.6 });
    }
    this.sfx?.play?.('transform');
    this.actT = 0; this.act = 1;
    w.onStage?.('ring2', dev);
  }

  // 11/21 地図の時の 2重目は「演出」だけ：ふだんは小さく薄く（地図が見えるように）、
  // 地図の機器を選んだ・値を動かした時だけ明るくなって回る（this.act 0〜1）
  quietRing(dt, on) {
    const w = this.wheel, r2 = w.ring2, wm = this.wm; if (!r2) return;
    this.actT = (this.actT ?? 9) + dt;
    const want = !on ? 1 : (this.spin || this.actT < (wm.ringActSec ?? 1.4) || w.tr < 1) ? 1 : 0;
    this.act = lerp(this.act ?? 1, want, 1 - Math.pow(want > (this.act ?? 1) ? 0.0005 : 0.06, dt));
    // 一回り小さく：2重目の輪を縮め（地図は r2wrap にいるので大きさはそのまま）、奥に下がった 1巡目はさらに縮めて地図の陰へ
    const kk = on ? ease(Math.min(1, this.k / 0.6)) : 0;
    this.r2s = 1 - (1 - (wm.ringScale ?? 0.86)) * kk;
    r2.root.scale.multiplyScalar(this.r2s);
    if (w.r1) w.r1.scale.multiplyScalar(1 - (1 - (wm.ring1Scale ?? 0.4)) * kk);
    const lk = on ? 0.35 + 0.65 * this.act : 1;
    r2.link.traverse(o => { if (o.material?.opacity != null && !o.material.uniforms) o.material.opacity = (o.material._o0 ??= o.material.opacity) * lk; });
    if (!on) { for (const s of r2.sectors) if (s.label) s.label.mesh.visible = true; if (this._tinted) { this._tinted = false; this.tintGroup(r2.far); this.tintGroup(r2.link); this.tintGroup(r2.selStrut); } return; }
    this._tinted = true;
    const a = this.act, rest = wm.ringRest ?? 0.12;
    const f = rest + (1 - rest) * a;            // 扇・目盛り・針の明るさ
    for (const s of r2.sectors) {
      s.glass.material.uniforms.uK.value *= f; s.rim.material.opacity *= f; s.ticks.material.opacity *= f;
      s.hov.material.uniforms.uK.value *= f;
      if (s.meter) { s.meter.material.uniforms.uK.value *= f; s.needle.material.opacity *= f; }
      s.sel.traverse(o => { if (o.material) o.material.opacity *= 0.4 + 0.6 * a; });
      s.label.mat.opacity = 0; s.label.mesh.visible = false;   // 11/21 アイコンと名前は地図の上だけに出す（輪には出さない）
    }
    r2.far.traverse(o => { if (o.material) o.material.opacity *= 0.12 + 0.5 * a; });   // いちばん外の目盛りの輪は、ほぼ消す
    this.greyRing(r2, a);
  }
  // 11/21 2重目をグレー青に。選んだ扇・回っている間は、同じ色のまま明るくなる（青緑・橙は使わない）
  greyRing(r2, a) {
    const G = this.greyC, GH = this.greyHiC, tc = this._tc;
    for (const s of r2.sectors) {
      const hi = Math.min(1, s.s * 0.85 + a * 0.25), col = tc.copy(G).lerp(GH, hi);
      const mu = s.glass.material.uniforms; mu.uCol.value.copy(col).multiplyScalar(0.9 + 0.5 * hi); mu.uEdge.value.copy(col).multiplyScalar(0.2 + 0.5 * hi);
      s.rim.material.color.copy(col).multiplyScalar(0.8 + 0.7 * hi); s.ticks.material.color.copy(col).multiplyScalar(0.6 + 0.4 * hi);
      if (s.meter) { const m2 = s.meter.material.uniforms; m2.uOn.value.copy(col).multiplyScalar(1.1); m2.uOff.value.copy(G).multiplyScalar(0.1); s.needle.material.color.copy(GH); }
      s.sel.traverse(o => { if (!o.material) return; if (o.material.map) o.visible = false; else o.material.color.copy(GH).multiplyScalar(1.2); });
    }
    this.tintGroup(r2.far, G, 0.8); this.tintGroup(r2.link, G, 0.9); this.tintGroup(r2.selStrut, GH, 1.2);
  }
  // col を渡すとその色に、渡さないと元の色に戻す
  tintGroup(g, col, k) {
    g.traverse(o => { const m = o.material; if (!m) return;
      const u = m.uniforms?.uCol; if (u) { o.userData.c0 ??= u.value.clone(); col ? u.value.copy(col).multiplyScalar(k) : u.value.copy(o.userData.c0); return; }
      if (m.color) { o.userData.c0 ??= m.color.clone(); col ? m.color.copy(col).multiplyScalar(k) : m.color.copy(o.userData.c0); } });
  }

  // ---- 11/18 さなの電車のホイールから：ダイアル・機器の選び方・小窓・送った記録 ----
  syncPower() {
    const st = this.devices?.state || {};
    for (const id of MAP_DEVS) { const fs = FUNCTIONS[id] || [], p = fs.findIndex(f => f.c === 'POWER'); if (p >= 0 && st[id]) this.wheel.valsOf({ id })[p] = 1; }
  }
  updateListText() { for (const f of FUNCTIONS.map) f.o[0] = this.devText(f.dev); }
  // その機器が奥の側に来る向き（手前の壁は透けるので、奥の壁ぎわの物を内側から見る）
  yawFor(id) {
    const mk = (this.map.plan.markers || []).find(m => m.device === id), c = this.map.center; if (!mk) return this.yawTo;
    const th = Math.PI - Math.atan2(mk.x - c.x, mk.z - c.y), cur = this.yawTo;
    return cur + ((((th - cur) % TAU) + TAU * 1.5) % TAU) - Math.PI;
  }
  // 機器を選ぶ：2重目（機器の一覧）がダイアルのように回って、その機器を手前の SET に合わせる → 機能の扇に変わる
  selectDev(id) {
    const w = this.wheel; if (!this.isMap || !MAP_DEVS.includes(id)) return;
    this.actT = 0;   // 11/21 輪を光らせて回す（演出）
    if (id === this.selId) { this.cam?.open(id); return; }
    if (w.dev?.id !== MAP_DEV.id) this.toList(true);
    const i = MAP_DEVS.indexOf(id), s = w.ring2.sectors[i]; if (!s) return;
    this.spin = id; this.selId = id; this.listFocus = i;
    Object.assign(w.m, { focus: i, hover: -1, hov: 0, grab: null });
    this.rotTo = shortest(this.rot, SET_A - s.am);
    this.yawTo = this.yawFor(id); this.idle = 0;
    // 11/21 輪が回る進み具合に合わせて地図も回す（同じばねで、一緒に行き過ぎて一緒に止まる）
    this.spinFrom = { rot: this.rot, yaw: this.map.userYaw };
    this.cam?.open(id);
    this.sfx?.play?.('focus');
    this.toast(`${CODE[id]} · LIVE CONTROL`);
  }
  // ダイアルが合ったら機能の扇へ。主な機能を SET に置く（少し行き過ぎた所から戻る＝カチッと止まる）
  finishSpin() {
    const w = this.wheel; this.spin = null; this.actT = 0; this.spinFrom = null; this.map.userYaw = this.yawTo;
    // 11/21 2重目は触らないので、機能の扇には変えない。機器の一覧のまま SET でカチッと止まるだけ（調節は小窓）
    if (w.fx2 && w.hcfg) w.fx2.wave(this.greyHi, { r0: 0.92, r1: 1.5, w: 0.01, dur: 0.7, z: 0.06, k: 1.4 });
    this.sfx?.play?.('lock');
  }
  finishSpinFns() {   // 前の形（機能の扇へ変わる）。今は使っていない
    const w = this.wheel, id = this.spin; this.spin = null;
    const dev = (this.cfg.devices || []).find(d => d.id === id) || { id, code: CODE[id], label: CODE[id] };
    this.syncPower();
    const fns = fnsNoDetail(id); w.dev = dev; w.ring2.setDevice(dev, fns, Math.PI / 2);
    const main = Math.max(0, fns.findIndex(f => f.main));
    Object.assign(w.m, { focus: main, hover: -1, hov: 0, backHov: 0, grab: null, sent: false, armT: 0, armPos: null, dial: null });
    this.devFocus = main;
    const s = w.ring2.sectors[main]; this.rotTo = shortest(this.rot, SET_A - s.am); this.rot = this.rotTo + 40; this.rotV = 0;
    if (w.fx2 && w.hcfg) w.fx2.wave(w.hcfg.accent, { r0: 0.92, r1: 1.5, w: 0.01, dur: 0.6, z: 0.06, k: 2.0 });
    this.sfx?.play?.('lock');
  }
  // 機能の扇 → 機器の一覧（さっきの機器は SET のまま）
  toList(silent = false) {
    const w = this.wheel, id = w.dev?.id;
    w.dev = MAP_DEV; w.ring2.setDevice(MAP_DEV, FUNCTIONS.map, Math.PI / 2);
    Object.assign(w.m, { focus: -1, hover: -1, hov: 0, backHov: 0, grab: null, sent: false, armT: silent ? null : 0, armPos: null, dial: null });
    this.listFocus = -1; this.devFocus = -1;
    const s = w.ring2.sectors[MAP_DEVS.indexOf(id)]; if (s) this.rot = this.rotTo = shortest(this.rot, SET_A - s.am);
    if (!silent) { this.selId = null; this.cam?.close(); }
  }
  // つまんで動かす（OK マーク／左ドラッグ）：左右＝回す、上下＝見下ろす角度
  pinchMove(dx, dy) {
    const m = this.map;
    this.yawTo += dx * 0.008; m.userYaw += dx * 0.004;
    m.userPitch = Math.max(-0.35, Math.min(0.6, m.userPitch + dy * 0.004));
    this.idle = 0;
  }
  // 値を変える（小窓・ダイアル）。send で実機へ送って記録に残す
  setVal(id, f, v, send = true) {
    const fs = FUNCTIONS[id] || [], i = fs.findIndex(x => x.c === f.c); if (i < 0) return;
    this.wheel.valsOf({ id })[i] = v; this.actT = Math.min(this.actT ?? 9, 0.6);   // 11/21 値を動かした時も輪を少し光らせる
    const w = this.wheel; if (w.dev?.id === id && w.m.focus !== i) { w.m.focus = i; }   // 下のダイアルも同じ機能へ回る
    if (send) { const dev = (this.cfg.devices || []).find(d => d.id === id) || { id, code: CODE[id] }; this.sendValue(dev, f, v); }
  }
  async sendValue(dev, f, v) {
    const t0 = performance.now();
    const history = this.transmissions.get(dev.id) ?? [];
    this.transmissions.set(dev.id, history);
    const command = { f, v, status: 'PENDING', ms: null };
    history.push(command);
    this.hudDirty = true;
    let result;
    try { result = await this.send0?.(dev, f, v) ?? { ok: true, simulated: true }; }
    catch { result = { ok: false, code: 'sentUnknown' }; }

    // Keep the latest completed command and newer requests still waiting. A skipped
    // request reveals the preceding command. Late replies still enter the named log.
    const index = history.indexOf(command);
    if (result.skipped) {
      if (index >= 0) history.splice(index, 1);
      this.hudDirty = true;
      return result;
    }
    const ms = Math.round(performance.now() - t0), code = (dev.code || dev.id || '').toUpperCase();
    Object.assign(command, { ms, ok: result.ok, status: deviceResultText(result) });
    if (index > 0) history.splice(0, index);
    this.log.unshift(`${result.ok ? 'TX' : 'NG'}  ${code.padEnd(7)} ${f.c.padEnd(6)} ${fmt(f, v).padStart(6)}  ${String(ms).padStart(3)}ms ${command.status}`);
    this.log.length = Math.min(this.log.length, 6); this.hudDirty = true;
    return result;
  }
  updateDial(dt) {
    const w = this.wheel, r2 = w.ring2;
    this.updateListText();
    if (w.dev?.id === MAP_DEV.id) { if (!this.spin && w.m.focus >= 0 && w.m.focus !== this.listFocus) this.selectDev(MAP_DEVS[w.m.focus]); }
    else if (w.m.focus >= 0 && w.m.focus !== this.devFocus) { this.devFocus = w.m.focus; const s = r2.sectors[w.m.focus]; if (s) this.rotTo = shortest(this.rot, SET_A - s.am); }
    if (this.spin) { w.m.grab = null; w.m.hover = -1; w.m.hov = 0; }
    // 目標の角度へ回る（少し弾むように）
    const dr = this.rotTo - this.rot, k = Math.min(1, dt * 60);
    this.rotV = this.rotV * Math.pow(0.72, k) + dr * Math.min(1, dt * 30) * 0.28;
    this.rot += this.rotV;
    if (Math.abs(dr) < 0.4 && Math.abs(this.rotV) < 0.05) { this.rot = this.rotTo; this.rotV = 0; if (this.spin) this.finishSpin(); }
  }
  // ダイアルの回りを扇に当てる・SET の印と左の BACK
  buildDialUi() {
    const g = this.dialG = new THREE.Group(); g.position.z = 0.06; this.wheel.ring2.root.add(g);
    this.setMark = new CanvasPlane(0.42, 0.26, 700, { order: 18 }); this.setMark.mesh.position.set(...P2(1.53, SET_A)); g.add(this.setMark.mesh);
    this.backPad = new CanvasPlane(0.36, 0.36, 600, { order: 18 }); this.backPad.mesh.position.set(...P2(1.58, BACK_A)); g.add(this.backPad.mesh);
    for (const cp of [this.setMark, this.backPad]) cp.mat.depthTest = false;
  }
  updateDialUi(dt, t, show) {
    const w = this.wheel, r2 = w.ring2, k = show ? clamp01((w.tr - 0.3) / 0.5) : 0;
    this.dialG.visible = k > 0.01;
    if (r2.back) r2.back.visible = !show;
    if (show) { r2.callLine.material.opacity = 0; r2.callText.mat.opacity = 0; }
    for (const s of r2.sectors) {   // ダイアル：扇の組を回す（ring2.js の押し出しの向きも回した後の向きへ）
      const a = show ? this.rot : 0; s.g.rotation.z = -a * D2R;
      const len = Math.hypot(s.g.position.x, s.g.position.y), p = P2(len, s.am + a); s.g.position.x = p[0]; s.g.position.y = p[1];
    }
    if (!this.dialG.visible) return;
    const A = this.accent, C = this.color, spinning = Math.abs(this.rot - this.rotTo) > 0.6, bp = clamp01(w.m.backHov || 0);
    this.setMark.mat.opacity = k; this.backPad.mat.opacity = k;
    this.setMark.draw(`${spinning}`, (c, W, H) => {
      const SA = this.greyHi; c.save(); c.fillStyle = SA; c.shadowColor = SA; c.shadowBlur = spinning ? 18 : 6;
      c.beginPath(); c.moveTo(W / 2, H * 0.06); c.lineTo(W / 2 - H * 0.16, H * 0.36); c.lineTo(W / 2 + H * 0.16, H * 0.36); c.closePath(); c.fill(); c.restore();
      glowText(c, 'SET', W / 2, H * 0.68, font('label', H * 0.3), '#e4ecf4', SA, 'center', 6);
    });
    this.backPad.draw(`${Math.round(bp * 30)}`, (c, W, H) => {
      const cx = W / 2, cy = H / 2, r = W * 0.38, C = this.greyHi;   // 11/21 BACK も 2重目と同じグレー青
      c.fillStyle = rgba(C, bp > 0 ? 0.22 : 0.08); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
      c.strokeStyle = rgba(C, 0.7); c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
      if (bp > 0) { c.strokeStyle = rgba(C, 1); c.lineWidth = 9; c.beginPath(); c.arc(cx, cy, r + 10, -Math.PI / 2, -Math.PI / 2 + TAU * bp); c.stroke(); }
      glowText(c, '‹', cx, cy - r * 0.25, font('label', r * 0.7), '#eef3f8', C, 'center');
      glowText(c, 'BACK', cx, cy + r * 0.42, font('label', r * 0.32), '#dbe4ee', C, 'center', 5);
    });
  }
  // 右下：送った記録（HOME LINK）と、真ん中上の短い知らせ
  buildHud() {
    if (typeof document === 'undefined') return;
    const st = document.createElement('style');
    st.textContent = `#wm-link{position:fixed;right:20px;bottom:16px;z-index:6;pointer-events:none;text-align:right;font:11px/1.6 "Share Tech Mono",Consolas,monospace;color:#8fd8ef;letter-spacing:.06em;text-shadow:0 0 10px rgba(65,212,255,.7);opacity:0;transition:opacity .4s}
#wm-link.on{opacity:1} #wm-link b{display:block;color:#41d4ff;font-size:12px;letter-spacing:.2em;font-weight:400} #wm-link pre{margin:0;font:inherit;white-space:pre;opacity:.85}
#wm-toast{position:fixed;left:50%;top:22px;transform:translateX(-50%);z-index:6;pointer-events:none;padding:7px 20px;border:1px solid #41d4ff;background:rgba(0,14,20,.7);color:#d6f4ff;font:12px "Rajdhani","Segoe UI",sans-serif;letter-spacing:.18em;opacity:0;transition:opacity .3s}`;
    document.head.appendChild(st);
    this.linkEl = document.createElement('div'); this.linkEl.id = 'wm-link'; this.linkEl.innerHTML = '<b></b><pre></pre>'; document.body.appendChild(this.linkEl);
    this.toastEl = document.createElement('div'); this.toastEl.id = 'wm-toast'; this.toastEl.setAttribute('role', 'status'); document.body.appendChild(this.toastEl);
    this.hudDirty = true;
  }
  toast(s) { if (!this.toastEl) return; this.toastEl.textContent = s; this.toastEl.style.opacity = 1; clearTimeout(this._toastT); this._toastT = setTimeout(() => (this.toastEl.style.opacity = 0), 1600); }
  updateHud(show) {
    if (!this.linkEl) return;
    this.linkEl.hidden = !this.wheel.showDeviceDiagnostics;
    this.linkEl.classList.toggle('on', show && !this.linkEl.hidden);
    const id = this.cam?.want ? this.cam.id : this.selId;
    if (!this.hudDirty && this.hudDevice === id) return;
    this.hudDirty = false; this.hudDevice = id;
    const link = this.devices?.linkMode(id) || 'MOCK';
    const ms = this.transmissions.get(id)?.at(-1)?.ms;
    this.linkEl.querySelector('b').textContent = `HOME LINK · ${link}${ms == null ? '' : ` · ${ms}ms`}`;
    this.linkEl.querySelector('pre').textContent = this.log.join('\n');
  }

  planeAt(cursor) { const w = this.wheel; if (!cursor || !w.planeXY) return null; const { dx, dy } = w.planeXY(cursor), s = w.root.scale.x; return { x: dx / s, y: dy / s, r: Math.hypot(dx, dy) / s }; }
  // 画面の面（cm）の点 → 2重目の層の面の上（その層の単位）
  layerAt(cursor) {
    const w = this.wheel, L = w.r2wrap; if (!cursor) return null;
    L.updateWorldMatrix(true, false);
    const o = w.eye, d = new THREE.Vector3(cursor.x - o.x, cursor.y - o.y, -o.z).normalize();
    const n = new THREE.Vector3(0, 0, 1).transformDirection(L.matrixWorld), p0 = new THREE.Vector3().setFromMatrixPosition(L.matrixWorld);
    const dn = d.dot(n); if (Math.abs(dn) < 1e-4) return null;
    const hit = o.clone().addScaledVector(d, p0.clone().sub(o).dot(n) / dn);
    L.worldToLocal(hit);
    return { x: hit.x, y: hit.y, r: Math.hypot(hit.x, hit.y) };
  }
  placeAtHand(hand) {
    const w = this.wheel, cfg = this.cfg, scr = cfg.screens[cfg.activeScreen], z = cfg.wheel.positionCm[2], e = w.eye;
    const k = (z - e.z) / (0 - e.z);
    let x = e.x + (hand.x - e.x) * k, y = e.y + (hand.y - e.y) * k;
    const sc = (e.z - z) / e.z, R = cfg.wheel.diameterCm / 2 * 1.15;
    const hw = scr.widthCm / 2 * sc - R, hh = scr.heightCm / 2 * sc - R;
    cfg.wheel.positionCm[0] = Math.max(-hw, Math.min(hw, x)); cfg.wheel.positionCm[1] = Math.max(-hh, Math.min(hh, y));
  }

  update(dt, t, cursor, gs, hands = []) {
    if (this.cam?.handle?.(cursor, hands)) cursor = null;   // 11/19 手が詳細ウィンドウの上にある時は、ホイールと地図には渡さない
    const w = this.wheel, m = this.map, wm = this.wm, cfg = this.cfg;
    const open = !!gs?.open;
    if (open && !this.wasOpen && wm.followHand) {
      const oh = (hands || []).filter(h => h.open && !h.fist);
      const h = oh.length >= 2 ? { x: (oh[0].x + oh[1].x) / 2, y: (oh[0].y + oh[1].y) / 2 } : (cursor || hands?.[0] || null);
      if (h) this.placeAtHand(h); else { cfg.wheel.positionCm[0] = this.basePos[0]; cfg.wheel.positionCm[1] = this.basePos[1]; }
    }
    this.wasOpen = open;
    if (this.pending && w.solid > 0.98 && w.stage === 'ring1') this.setMap(true);

    // 倒す：地図の 2重目の時（と、そこから戻る途中）だけ。ほかの機器の 2重目は正面のまま
    if (w.stage === 'ring1' && this.mapMode) { this.mapMode = false; this.cam?.close(); this.selId = null; this.spin = null; }
    const isMap = this.isMap;
    if (isMap) this.updateDial(dt);
    if (isMap) this.wasMap = true; else if (w.stage !== 'ring1' || w.tr <= 0.001) this.wasMap = false;
    this.k = isMap || this.wasMap ? w.tr : 0;
    const k = ease(Math.min(1, this.k / 0.6));
    const T0 = wm.frontTiltDeg, T1 = wm.mapTiltDeg;
    for (let i = 0; i < 3; i++) this.tiltNow[i] = lerp(T0[i], T1[i], k);
    w.tilt.rotation.x = this.tiltNow[0] * D2R;

    // 地図：2重目が開き始めたらせり上がる
    const mapOn = isMap && w.tr > 0.3 && w.solid > 0.98;
    if (mapOn !== m.want) m.setOpen(mapOn);
    const mk = m.dim();
    m.scale = lerp(wm.radiusSmall, wm.radiusBig, ease(mk)) / m.maxR;

    // 2重目の真ん中の値・文字盤は地図の時は出さない（地図が真ん中）
    if (isMap || this.wasMap) {
      const r2 = w.ring2; if (r2?.center) { r2.center.mat.opacity = 0; r2.centerBg.material.opacity = 0; r2.centerRing.material.opacity = 0; }
      if (w.dialUi) { w.dialUi.g.visible = false; if (w.dialUi.beam) w.dialUi.beam.visible = false; }
    }

    // 手：MAP ボタン（ふだん）／地図の真ん中の物（地図の時）。扇と BACK はホイールが受ける
    const pa = this.planeAt(cursor), pl = this.layerAt(cursor), click = !!cursor?.click;
    const showBtn = open && w.solid > 0.98 && w.stage === 'ring1' && !this.wasMap;
    this.btnHot = showBtn && pa && pa.r < 0.3;
    this.btnT = this.btnHot ? this.btnT + dt : 0;
    if (this.btnHot && (this.btnT >= wm.buttonDwellSec || click)) this.setMap(true);
    const rNow = m.scale * m.maxR;
    this.overMap = !!(m.want && pl && pl.r < rNow * 0.95);
    const inner = this.overMap && !this.drag ? cursor : null;
    m.handUpdate(dt, inner ? [{ ...inner, open: !inner.fist }] : [], this.camera, {});
    m.selId = this.selId;
    // 地図：何もしていない時はゆっくり回る。機器を選ぶと、その機器が奥に来る向きへ回って止まる
    if (isMap) {
      this.idle += dt; if (inner) this.idle = Math.min(this.idle, 1.0);
      if (!this.selId && !this.drag && !this.pinch && this.idle > 1.5 && m.p > 0.9) this.yawTo += dt * wm.autoSpin;
      const sf = this.spinFrom, span = sf ? this.rotTo - sf.rot : 0;
      if (sf && Math.abs(span) > 0.5) m.userYaw = sf.yaw + (this.yawTo - sf.yaw) * ((this.rot - sf.rot) / span);
      else m.userYaw += (this.yawTo - m.userYaw) * Math.min(1, dt * 3);
    }
    m.update(dt, t, this.camera);
    const hotDev = m.hover?.kind === 'mark' ? m.hover.m.def.device : (w.dev?.id === MAP_DEV.id && w.m.hover >= 0 ? MAP_DEVS[w.m.hover] : null);
    this.mdev.update(dt, t, m.e, { sel: this.selId, hot: hotDev });
    this.updateDialUi(dt, t, isMap || this.wasMap);
    this.quietRing(dt, isMap || this.wasMap);
    // 11/18 見た目：地図の時は扇の文字を画面に向けて起こし、大きくする（倒れたままだと潰れて読めない）。部屋も落とす
    this.standLabels(isMap || this.wasMap ? k : 0);
    if (this.stage) this.stage.focusDim = isMap || this.wasMap ? k : 0;
    if (!isMap && !this.wasMap) { this.rot = this.rotTo = 0; this.rotV = 0; }
    this.cam?.update(dt, t);
    if (isMap && m.p > 0.98) this.cam?.warm?.();   // 11/22 中継カメラの入れ物とシェーダーを先に用意（触った瞬間に止まらないように）
    this.updateHud(isMap && m.p > 0.5);
    // 11/21 見やすく：下敷きを出し、出そろった後は粒・光の柱・芯の光を弱める
    {
      const bd = this.backdrop, kb = ease(mk) * (isMap || this.wasMap ? 1 : 0);
      bd.visible = kb > 0.01; bd.material.opacity = kb * (wm.backdrop ?? 0.95); bd.scale.setScalar(m.scale * m.maxR * 2 * (wm.backdropSize ?? 2.5));
    }
    const fxLand = this.fx.update(dt, t, m.p, this.renderer);
    {
      const q = clamp01((m.p - 0.97) / 0.03), fq = 1 - (1 - (wm.fxRest ?? 0.25)) * q;
      this.fx.pU.uK.value = fq;
      for (const b of this.fx.beams) b.u.uK.value *= 1 - 0.7 * q;
      this.fx.core.material.opacity *= 1 - 0.65 * q;
    }
    if (fxLand && w.fx2 && w.hcfg) {   // 出そろう少し前：地図の縁から輪の波
      w.fx2.wave(this.grey, { r0: wm.radiusBig, r1: 1.42, w: 0.012, dur: 0.8, z: 0.05, k: 1.6 });
      this.sfx?.play?.('online');
    }

    // HUD の真ん中（光る核）は、地図の時とボタンの時は落とす
    const hud = w.hud, kl = clamp01(mk * 1.4);
    if (hud?.root) {
      if (this._hudN !== hud.root.children.length) { this._hudN = hud.root.children.length; this.hudInner = this.findInner(hud.root, 0.42); }
      for (const o of this.hudInner) if (o.material) o.material.opacity *= 1 - kl;
    }
    this.btnK = lerp(this.btnK || 0, showBtn ? 1 : 0, 1 - Math.pow(0.002, dt));
    if (hud?.core) hud.core.material.opacity *= (1 - 0.92 * kl) * (1 - 0.75 * this.btnK);
    if (hud?.coreLight) hud.coreLight.intensity *= 1 - 0.85 * kl;

    this.btn.mesh.visible = this.btnK > 0.01; this.btn.mat.opacity = this.btnK;
    this.btn.mesh.scale.setScalar(0.85 + 0.15 * this.btnK + (this.btnHot ? 0.06 : 0));
    const bp = this.btnHot ? clamp01(this.btnT / wm.buttonDwellSec) : 0;
    this.btn.draw(`${this.btnHot}${bp.toFixed(2)}`, (c, W, H) => this.drawMapButton(c, W, H, this.btnHot, bp));
  }

  // 扇の文字の板を、倒した輪の上で「画面に正対」へ起こす（k：0＝輪に寝たまま〜1＝起きる）
  standLabels(k) {
    const w = this.wheel, r2 = w.ring2; if (!r2?.sectors?.length) return;
    const qB = this._qB ??= new THREE.Quaternion(), qP = this._qP ??= new THREE.Quaternion(), qI = this._qI ??= new THREE.Quaternion();
    w.root.getWorldQuaternion(qB);
    for (const s of r2.sectors) {
      const m = s.label?.mesh; if (!m?.parent) continue;
      if (k < 0.001) { if (m.userData.stood) { m.quaternion.identity(); m.scale.setScalar(1); m.userData.stood = false; } continue; }
      m.parent.getWorldQuaternion(qP); qP.invert().multiply(qB);
      m.quaternion.copy(qI.identity()).slerp(qP, k);
      // 11/21 地図の時は文字とアイコンを小さく（ふだん 0.6 倍・動かした時 0.8 倍）。地図を隠さない
      const lr = this.wm.labelRest ?? 0.6, la = this.wm.labelAct ?? 0.8;
      m.scale.setScalar(lerp(1, lr + (la - lr) * (this.act ?? 1), k)); m.userData.stood = true;
    }
  }

  progress() { return Math.max(this.map.progress(), this.btnHot ? clamp01(this.btnT / this.wm.buttonDwellSec) : 0); }

  drawMapButton(c, W, H, hot, p) {
    const C = hot ? this.accent : this.color, cx = W / 2, cy = H / 2, r = W * 0.36;
    c.fillStyle = rgba(C, hot ? 0.22 : 0.12); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
    c.strokeStyle = rgba(C, 0.95); c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
    c.strokeStyle = rgba(C, 0.4); c.lineWidth = 2; c.setLineDash([6, 8]); c.beginPath(); c.arc(cx, cy, r + 16, 0, TAU); c.stroke(); c.setLineDash([]);
    if (p > 0) { c.strokeStyle = rgba(this.accent, 1); c.lineWidth = 10; c.beginPath(); c.arc(cx, cy, r + 16, -Math.PI / 2, -Math.PI / 2 + p * TAU); c.stroke(); }
    c.save(); c.translate(cx, cy - r * 0.18); c.strokeStyle = '#eafcff'; c.lineWidth = 5; c.lineJoin = 'round'; c.shadowColor = C; c.shadowBlur = 14;
    const s = r * 0.42;
    for (const [dy, a] of [[s * 0.5, 0.35], [s * 0.25, 0.6], [0, 1]]) { c.globalAlpha = a; c.beginPath(); c.moveTo(0, -s * 0.5 + dy); c.lineTo(s, dy); c.lineTo(0, s * 0.5 + dy); c.lineTo(-s, dy); c.closePath(); c.stroke(); }
    c.restore();
    glowText(c, 'MAP', cx, cy + r * 0.52, font('label', r * 0.36), '#eafcff', C, 'center', 6);
  }

  findInner(root, rMax) {
    const out = [];
    root.traverse(o => {
      if (!o.material || o === root) return;
      const g = o.geometry; if (!g) return;
      g.computeBoundingSphere?.(); const bs = g.boundingSphere; if (!bs) return;
      const r = bs.center.length() + bs.radius * o.scale.x + Math.hypot(o.position.x, o.position.y);
      if (r < rMax) out.push(o);
    });
    return out;
  }
}
