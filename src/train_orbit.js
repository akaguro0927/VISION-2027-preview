// 電車（train_firstclass.html）のホイール：サナの工房のホイール ORBIT（wheel.js）＋ 3D マップ（wheel_map.js）をそのまま使う。11/19
// 11/21 工房（main.js）と同じ動きに合わせた：効果音（M キー）・手の粒子・マウス（右ボタン＝グー／右クリック＝戻る／ホイール＝ひねり）・地図を出している間の選択止め・奥を暗くする。
//       違うのは 1巡目のコマ（TALK・MUSIC・MAP）だけ。MUSIC は工房の上のバナー（MUSIC ボタン）は出さず、コマからだけ開く。
// 一等車の絵の上に透明な層で重ねる。寸法は工房と同じ cm（画面の中心が原点・画面の面が z=0・目は画面の 90cm 手前）。
//  ・両手のひら＝出す／しまう（gesture.js）。Q キー・右下の WHEEL ボタンでも。マウスは片手として扱う（押している間＝グー）
//  ・1巡目のコマ：TALK（新しく作ったトーク・src/train_apps.js）／MUSIC（工房の MV-07・src/train_music.js）／MAP（サナの 3D マップ）
//    真ん中の MAP ボタン・P キーでもサナの地図が開く（2重目が工房の SwitchBot 8 台になる）
//  ・TALK・MUSIC を開いている間は、カメラの手をそちらへ渡す
// カメラの手と頭は一等車の追跡（tracking.js）が window.__trainHands に毎コマ入れる
import { createToast } from './toast.js';
import { onVoice } from './voicecmd.js';
import './voice.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OffAxisWindow } from './offaxis.js';
import { Wheel } from './wheel.js';
import { DetailPip } from './detail_pip.js';
import { WheelMap } from './wheel_map.js';
import { Devices, deviceResultText, localDeviceIds, visibleDeviceStatus } from './devices.js';
import { Gesture } from './gesture.js';
import { WindowAssist } from './window_assist.js';
import { createTrainInputReader } from './train_input.js';
import { ICON } from './icons.js';
import { Sfx } from './sfx.js';
import { HandFx } from './handfx.js';
import { fmt, useLocalFunctions } from './functions.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const { show: toast, dismissDiagnostic } = createToast($('toast'), 1600);

// アプリのアイコン（24×24 の線画・工房のアイコンと同じ太さ）
ICON.TALK ??= ['M4 5.6A2.6 2.6 0 0 1 6.6 3h10.8A2.6 2.6 0 0 1 20 5.6v7.8a2.6 2.6 0 0 1-2.6 2.6H11l-4.6 4v-4h0A2.4 2.4 0 0 1 4 13.6z', 'M8 8.4h8M8 11.6h5'];
ICON.MUSIC ??= ['M9 18.2V5.4l11-2.2v12.4', 'M9 18.2a2.8 2.8 0 1 1-5.6 0a2.8 2.8 0 1 1 5.6 0z', 'M20 15.6a2.8 2.8 0 1 1-5.6 0a2.8 2.8 0 1 1 5.6 0z', 'M9 9.4l11-2.2'];
ICON.MAP ??= ['M12 2.6l8.6 5v8.8L12 21.4l-8.6-5V7.6z', 'M3.4 7.6 12 12.6l8.6-5M12 12.6v8.8', 'M12 4.8a2.2 2.2 0 0 1 2.2 2.2c0 1.6-2.2 3.4-2.2 3.4S9.8 8.6 9.8 7A2.2 2.2 0 0 1 12 4.8z'];

// 1巡目のコマ（工房では機器 8 台。電車では外で使うアプリ）。ORBIT のコマは 5 つなので、あと 2 つは空き
const APPS = [{ c: 'TALK', s: '0 NEW' }, { c: 'MUSIC', s: 'MV-07' }, { c: 'MAP', s: 'HOME' }];
const APP_DEVS = APPS.map((a, i) => ({ id: 'app_' + a.c.toLowerCase(), code: a.c, label: a.c, slot: i, app: a.c }));
const appDevices = { list: () => APP_DEVS, bySlot: (s) => APP_DEVS.find(d => d.slot === s), state: {} };

// ---------------------------------------------------------------- 設定（工房と同じ config/scene.json）
const [cfg, localIds] = await Promise.all([
  fetch('config/scene.json', { cache: 'no-store' }).then(response => response.json()), localDeviceIds(),
]);
const devices = new Devices(() => cfg, localIds);
useLocalFunctions([...devices.local]);
cfg.gesture = { openHoldSec: 0.5, closeHoldSec: 0.8, idleCloseSec: 60, minApartCm: 15, clickSec: 0.12, ...(cfg.gesture || {}) };
cfg.wheel = { ...cfg.wheel, diameterCm: 30, tiltDeg: [0, 0, 0] };   // サナの枝の値（正面向き・直径 30cm）。工房の scene.json は変えない
const scr = () => window.__trainHands?.screen || cfg.screens?.[cfg.activeScreen] || { widthCm: 59.8, heightCm: 33.6 };

// ---------------------------------------------------------------- three の土台（透明な層）
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.has('fullrate') ? 1.5 : 1.25));   // 重さ緩和
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = cfg.post?.exposure ?? 1;
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 1, 20000);
const win = new OffAxisWindow(camera);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
scene.add(new THREE.AmbientLight(0x8fb8c8, 0.3));
const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-40, 60, 90); scene.add(key);
const rim = new THREE.DirectionalLight(0x41d4ff, 1.0); rim.position.set(60, -20, -40); scene.add(rim);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), cfg.post?.bloomStrength ?? 0.7, cfg.post?.bloomRadius ?? 0.5, cfg.post?.bloomThreshold ?? 0.8);
composer.addPass(bloom); composer.addPass(new OutputPass());
{ // にじみを足す時に透明度まで 1 にすると、車内の絵が黒く塗りつぶされる → 色だけ足して透明度はそのまま
  const bm = bloom.blendMaterial;
  bm.blending = THREE.CustomBlending; bm.blendEquation = THREE.AddEquation;
  bm.blendSrc = THREE.OneFactor; bm.blendDst = THREE.OneFactor; bm.blendSrcAlpha = THREE.ZeroFactor; bm.blendDstAlpha = THREE.OneFactor;
}
// 光を足す（加算）材質も、透明度を足すと車内の上で黒い点になる → 色だけ足す形に直す（後から作られる材質もあるので時々見回る）
const fixed = new WeakSet();
function fixAdditive(root) {
  root.traverse(o => {
    for (const m of [].concat(o.material || [])) {
      if (!m || fixed.has(m) || m.blending !== THREE.AdditiveBlending) continue;
      fixed.add(m); m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
      m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.needsUpdate = true;
    }
  });
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); }   // 重さ緩和：にじみは半分の大きさで作る
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- ホイール（サナの ORBIT）と 3D マップ
const wheel = new Wheel(scene, renderer);
// 工房と同じ：効果音（M キーで消す／出す・?nosound で無し）と手の粒子（cfg.handFx）
const sfx = new Sfx(cfg.sound || {});
wheel.sfx = Q.has('nosound') ? null : sfx;
addEventListener('pointerdown', () => sfx.ensure());
const handFx = new HandFx(scene);
if (cfg.handFx) handFx.apply(cfg.handFx);
wheel.devices = devices;
wheel.showDeviceDiagnostics = Q.has('dev');
await Promise.race([Promise.all([document.fonts.load('600 30px Rajdhani'), document.fonts.load("30px 'Share Tech Mono'")]).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
await wheel.load(cfg.wheel.url).catch(err => { console.error(err); toast('ホイールのモデルを読み込めません'); });
win.setScreen(scr().widthCm, scr().heightCm);
wheel.apply(cfg.wheel, cfg.assemble, cfg.hud, cfg.menu);
const gesture = new Gesture();
// 工房と同じ：2重目で値を送ったら知らせる
wheel.onSend = async (dev, f, v) => {
  const r = await devices.setValue(dev, f, v);
  if (r.skipped) return r;
  const status = visibleDeviceStatus(deviceResultText(r), wheel.showDeviceDiagnostics);
  if (status) toast(`${dev.code}  ${f.c}  ${r.ok ? fmt(f, v) + '  ' : ''}${status}`, undefined, status !== 'ERROR');
  if (!r.ok && r.error) console.warn(dev.label, r.error);
  return r;
};
const wheelMap = await WheelMap.create({ wheel, stage: null, devices, cfg, camera, sfx: wheel.sfx, renderer,
  canUseMapShortcut: wheelShortcutsEnabled }).catch(err => { console.error(err); return null; });
if (wheelMap) { wheelMap.openWheel = () => setShown(true); wheelMap.closeWheel = () => setShown(false); }
// 12/05（仮）地図で機器を選ぶと、工房の DETAIL を手のそばのピクチャインピクチャで出す（src/detail_pip.js）。
// 確定するまでは URL に ?pip を付けた時だけ（付けなければ今までどおり地図の小窓 LIVE CONTROL）
const pip = wheelMap && Q.has('pip') ? new DetailPip({ scene, hud: cfg.hud, wheel, wheelMap, screen: scr, sfx: wheel.sfx }) : null;
let pipCursor = null;
if (pip && wheelMap.cam) {
  wheelMap.cam.open = (id) => pip.open(id, pipCursor);
  wheelMap.cam.close = () => pip.close();
}
devices.watch(id => {
  wheel.applyDeviceReport(id, wheelMap?.cam);
});

// 1巡目のコマの絵と状態をアプリ用に（工房の機器の代わり）
const r1u = wheel.r1x.update.bind(wheel.r1x);
wheel.r1x.update = (dt, t, o) => r1u(dt, t, { ...o, names: o.codes.map((c, i) => (c && ICON[c] ? c : o.names[i])) });
const stateOf0 = wheel.stateOf.bind(wheel);
wheel.stateOf = (d) => d?.app ? (APPS.find(a => a.c === d.app)?.s || '') : stateOf0(d);
// コマを選んで 2重目へ変形する所で、アプリを開く（MAP はサナの地図）
const open2 = wheel.openRing2.bind(wheel);
wheel.openRing2 = (slot, devs) => {
  const d = wheel.devAt(slot, devs);
  if (!d?.app) return open2(slot, devs);
  wheel.lock = -1; wheel.lockT = 0; wheel.dwell = 0;
  openApp(d.app);
};

// ---------------------------------------------------------------- アプリを開く
let tmusic = null, tmusicLoading = null, coolT = 0;
let openingMusic = null;
addEventListener('vision:visitor-cleared', () => {
  openingMusic = null;
  tmusic?.reset();
});
async function openApp(c) {
  const talk = window.VisionApps;
  if (!APPS.some(app => app.c === c)) return false;
  if ((c === 'TALK' && !talk) || (c === 'MAP' && !wheelMap)) return false;
  openingMusic = null;
  if (c === 'MUSIC') {
    const request = {};
    openingMusic = request;
    try {
      tmusicLoading ||= import('./train_music.js').then(({ TrainMusic }) =>
        new TrainMusic(renderer, null, appClosed, { overlay: true, bindVoice: false, isMuted: () => sfx.muted }));
      tmusic = await tmusicLoading;
    } catch (err) {
      tmusicLoading = null;
      console.error(err); toast('MUSIC を読み込めません'); return false;
    }
    if (openingMusic !== request) return false;
    openingMusic = null;
  }
  if (c !== 'TALK' && talk?.isOpen) talk.close();
  if (c !== 'MAP') wheelMap?.setMap(false);
  if (c !== 'MUSIC' && tmusic?.isOpen) tmusic.close();
  if (c === 'TALK' && !talk.isOpen) talk.open(0);
  if (c === 'MAP') wheelMap.setMap(true);
  if (c === 'MUSIC' && !tmusic.isOpen) tmusic.open();
  return true;
}

onVoice('talk.open', ({ args }) => {
  if (args?.want !== false) return openApp('TALK');
  if (!window.VisionApps) return false;
  window.VisionApps.close();
});
if (wheelMap) onVoice('map.open', ({ args, want }) => {
  if ((args?.want ?? want) !== false) return openApp('MAP');
  wheelMap.setMap(false);
});
onVoice('music.open', ({ args }) => {
  if (args?.want !== false) return openApp('MUSIC');
  openingMusic = null;
  if (tmusic?.isOpen) tmusic.close();
});
for (const action of ['next', 'prev', 'play']) {
  onVoice('music.' + action, async () => {
    if (!await openApp('MUSIC')) return false;
    tmusic.music[action](true);
  });
}
onVoice('music.pause', () => tmusic?.music.pause());
const appOpen = () => !!(window.VisionApps?.isOpen || tmusic?.isOpen);
function wheelShortcutsEnabled() { return !appOpen() && !window.__adTap?.panelVisible; }
function appClosed() { coolT = 1.2; gesture.setOpen(shown); }   // 閉じた時の両手の身ぶりを、ホイールの出し入れに数えない

// ---------------------------------------------------------------- 出し入れ
let shown = Q.has('wheel');
function setShown(v, fromGesture = false) {
  shown = v; if (!fromGesture) gesture.setOpen(v);
  document.body.classList.toggle('wheel-on', v);
  if (!v && wheelMap?.isMap) wheelMap.setMap(false);
  toast(v ? 'TRANSIT WHEEL' : 'WHEEL · CLOSED');
}
document.body.classList.toggle('wheel-on', shown); gesture.setOpen(shown);
$('wheelbtn')?.addEventListener('click', () => setShown(!shown));
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'd') {
    wheel.showDeviceDiagnostics = !wheel.showDeviceDiagnostics;
    if (!wheel.showDeviceDiagnostics) dismissDiagnostic();
  }
  if (e.target.tagName === 'INPUT' || !wheelShortcutsEnabled()) return;
  if (e.key === 'q' || e.key === 'Q') setShown(!shown);
  if (e.key === 'm' || e.key === 'M') { sfx.ensure(); sfx.setMuted(!sfx.muted); toast(sfx.muted ? 'SOUND OFF' : 'SOUND ON'); }
  if (e.key === 'Escape' && shown) { if (pip?.want) pip.close(); else if (wheel.stage !== 'ring1') wheel.back(); else setShown(false); }
});
// マウス＝片手（工房と同じ：右ボタンを押している間＝グー、右クリック＝戻る、ホイール＝手首のひねり）。カメラの手が見えている時はカメラを使う
const mouse = { x: 0, y: 0, in: false, fist: false, roll: 0, interrupted: false };
const toCm = (px, py) => { const s = scr(); return { x: (px / innerWidth * 2 - 1) * s.widthCm / 2, y: (1 - py / innerHeight * 2) * s.heightCm / 2 }; };
addEventListener('pointermove', (e) => {
  Object.assign(mouse, toCm(e.clientX, e.clientY));
  mouse.in = true;
  if (!(e.buttons & 2)) mouse.fist = false;
});
function interruptMouse() {
  mouse.in = false;
  mouse.fist = false;
  mouse.interrupted = true;
}
document.addEventListener('pointerleave', interruptMouse);
addEventListener('pointercancel', interruptMouse);
addEventListener('blur', interruptMouse);
// （#gl は pointer-events:none なので、ページ全体で受ける）
addEventListener('pointerdown', (e) => { if (e.button === 2) mouse.fist = true; });
addEventListener('pointerup', (e) => { if (e.button === 2) mouse.fist = false; });
addEventListener('contextmenu', (e) => { e.preventDefault(); if (shown && !appOpen()) wheel.back(); });
addEventListener('wheel', (e) => { if (!shown || appOpen()) return; mouse.roll = Math.max(-80, Math.min(80, mouse.roll + Math.sign(e.deltaY) * 4)); wheel.nudge(e.deltaY < 0 ? 1 : -1); }, { passive: true });

// ---------------------------------------------------------------- 目の位置（頭の追跡）：工房の main.js と同じく、最初に見えた顔を正面とみなす
const eyeS = new THREE.Vector3(...(cfg.viewer?.defaultEye || [0, 0, 90]));
let faceRef = null, refSum = { x: 0, y: 0, z: 0 }, refN = 0, refLast = null;
let faceGeneration;
function resetFaceRef() { faceRef = refLast = null; refSum = { x: 0, y: 0, z: 0 }; refN = 0; }
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'r' && !e.repeat && !e.ctrlKey && !e.metaKey) resetFaceRef(); });
function eyeTarget(f) {
  const v = cfg.viewer || {}, d = v.defaultEye || [0, 0, 90];
  if (!f) return { x: d[0], y: d[1], z: d[2] };
  if (!faceRef) { if (f !== refLast) { refLast = f; refSum.x += f.x; refSum.y += f.y; refSum.z += f.z; refN++; } if (refN < 20) return { x: d[0], y: d[1], z: d[2] }; faceRef = { x: refSum.x / refN, y: refSum.y / refN, z: refSum.z / refN }; }
  const gx = v.headGain ?? 1, gy = v.headGainY ?? gx, gz = v.zGain ?? 1, [z0, z1] = v.zRangeCm || [20, 400];
  return { x: d[0] + gx * (f.x - faceRef.x), y: d[1] + gy * (f.y - faceRef.y), z: Math.min(z1, Math.max(z0, d[2] + gz * (f.z - faceRef.z))) };
}

// ---------------------------------------------------------------- 手のカーソル（画面の点）
const cur = document.createElement('div'); cur.className = 'hcur'; document.body.appendChild(cur);
// 後ろ（車内）を暗くする幕：ホイールの層 #gl のすぐ下に置く
const dimEl = document.createElement('div'); let dimNow = 0;
{ const z = getComputedStyle(canvas).zIndex; dimEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:' + (z === 'auto' ? 2 : z); canvas.parentNode.insertBefore(dimEl, canvas); }
function showCursor(c) {
  cur.classList.toggle('on', !!c); if (!c) return;
  const s = scr(); cur.style.left = ((c.x / (s.widthCm / 2) + 1) / 2 * innerWidth) + 'px'; cur.style.top = ((1 - c.y / (s.heightCm / 2)) / 2 * innerHeight) + 'px';
  cur.classList.toggle('pinch', !!c.grip);
}

// ---------------------------------------------------------------- 表示（時計・案内）
function hud() {
  const c = $('clock'); if (c) c.textContent = new Date().toTimeString().slice(0, 5);
  const h = $('hint'); if (!h) return;
  const txt = wheelMap?.isMap ? 'ICON / FAN = DEVICE · OK-SIGN OR DRAG = ROTATE · BACK = LEFT' : 'HOLD 1.0s OR FIST = SELECT · CENTER = HOME MAP · TWO PALMS = CLOSE';
  if (h.textContent !== txt) h.textContent = txt;
}

// ---------------------------------------------------------------- 毎コマ
const clock = new THREE.Clock();
const readTrainInput = createTrainInputReader();
let cleared = false, hadCameraHands = false;
renderer.setAnimationLoop(now => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const snapshot = window.__trainHands;
  const H = readTrainInput(snapshot, now);
  const generation = snapshot?.tracker?.operator?.generation;
  if (generation !== faceGeneration) {
    resetFaceRef();
    faceGeneration = generation;
  }
  if (!H) window.VisionApps?.cancelHand?.();
  let hands = H?.hands || [];
  // カメラが途切れた最初のコマは、握りかけをマウスの押下に引き継がない。
  if (!snapshot?.tracker?.operatorInputStarted && !hands.length && (H || !hadCameraHands) && mouse.in && !mouse.interrupted && shown && !appOpen()) hands = [{ x: mouse.x, y: mouse.y, open: !mouse.fist, fist: mouse.fist, roll: mouse.roll }];
  mouse.interrupted = false; // 次の描画前に戻っても、握りかけと滞留を一度取り消す。
  hadCameraHands = !!H?.hands?.length;
  const s = scr(); win.setScreen(s.widthCm, s.heightCm);
  const e = eyeTarget(H?.face); eyeS.lerp(new THREE.Vector3(e.x, e.y, e.z), 1 - Math.pow(1 - (cfg.camera?.smoothing ?? 0.2), dt * 60));
  win.eye.copy(eyeS); win.update(); wheel.eye.copy(eyeS);

  // 開いているアプリへ手を渡す
  if (tmusic && (tmusic.isOpen || tmusic.music.p > 0)) {
    window.__adTap?.handInput(null, s, null);
    cur.classList.remove('ad-hand');
    tmusic.music.handUpdate(dt, tmusic.isOpen ? (H?.hands || []) : [], cfg.gesture); showCursor(null);
    if ((frameN++ % 30) === 0) fixAdditive(tmusic.scene);
    tmusic.render(dt, t); cleared = false; hud(); return;
  }
  if (window.VisionApps?.isOpen) { window.VisionApps.handsCm(H?.hands || [], s, performance.now()); hands = []; showCursor(null); }
  else window.VisionApps?.handsCm([], s, performance.now(), true);

  const ads = window.__adTap;
  const adActive = ads && !shown && !appOpen();
  // 広告の小窓に手を渡す間は、両手の合図を背後のホイールへ通さない。
  if (adActive && ads.panelVisible) hands = hands.slice(0, 1);
  const gs = gesture.update(dt, hands, { x: cfg.wheel.positionCm[0], y: cfg.wheel.positionCm[1] }, cfg.gesture);
  if (!appOpen() && gs.open !== shown) setShown(gs.open, true);
  const adCursor = adActive && !gs.open && H?.hands?.length ? gs.cursor : null;
  ads?.handInput(adCursor, s, $('c'));
  coolT = Math.max(0, coolT - dt);
  const cursor = shown && !gs.closing && !appOpen() && coolT <= 0 ? gs.cursor : null;
  pipCursor = cursor;
  if (pip && (!shown || !wheelMap?.isMap)) pip.close();   // ホイールや地図をしまったら DETAIL も閉じる
  const onPip = pip ? pip.update(dt, t, cursor, wheel.eye) : false;   // 手が DETAIL の上の間は、ホイールと地図に渡さない
  const handCursor = onPip ? null : cursor;
  wheel.update(dt, t, handCursor && !wheelMap?.blocks ? handCursor : null, appDevices, (slot, dev) => { if (dev) toast(`${dev.code}  ▸`); }, shown);
  wheelMap?.update(dt, t, handCursor, gs, hands);
  // 工房と同じ：手の粒子（開くための構え・選ぶまでの進み）。粒子を出すときは点のカーソルは出さない
  handFx.update(dt, t, appOpen() ? [] : hands, { arming: gs.open ? gs.closing : gs.arming, progress: gs.open ? Math.max(wheel.progress(), wheelMap?.progress() || 0) : 0, cursor });
  cur.classList.toggle('ad-hand', !!adCursor);
  showCursor(adCursor || (!cfg.handFx?.enabled && shown && !appOpen() && H?.hands?.length ? cursor : null));
  // 工房と同じ：ホイールの奥へ進むほど後ろ（車内）を暗くする
  const dimV = shown ? Math.max(wheel.dimLevel || 0, wheel.detailLevel || 0) * 0.6 : 0;
  if (Math.abs(dimV - dimNow) > 0.005) { dimNow = dimV; dimEl.style.opacity = dimV.toFixed(3); }
  hud();

  // しまっている間は描かない（車内の絵の上に何も残さない）
  if (!shown && (wheel.reveal ?? 0) < 0.01 && !(wheelMap?.isMap) && !(cfg.handFx?.enabled && hands.length)) {
    if (!cleared) { renderer.setRenderTarget(null); renderer.clear(); cleared = true; }
    return;
  }
  cleared = false;
  if ((frameN++ % 30) === 0) fixAdditive(scene);
  composer.render();
});
let frameN = 0;

// ---------------------------------------------------------------- ほかの係（TALK・一等車のページ）が使う口
window.TW = {
  APPS, toast, setShown, openApp, wheel, wheelMap, pip, OVERLAY: true,
  talkAssist: new WindowAssist(cfg.gesture.windowAssist),
  get shown() { return shown; }, get music() { return tmusic; },
  appClosed,
};
if (Q.get('open')) setTimeout(() => { setShown(true); openApp(Q.get('open').toUpperCase()); }, 600);
