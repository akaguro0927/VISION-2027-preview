// 3D マップ（家の間取りのホログラム）。音楽ウィンドウ（music3d.js）と同じく、工房の 3D 空間の奥に浮かせる。
// 単位：置き場所（atCm）と HUD の板は cm。間取りの中は m（config/floorplan.json）で作り、sizeCm に合わせて縮める。
//
// 見た目：色は hud.color の水色 1 色（濃さだけで描く）。差し色（hud.accent の赤橙）は「指している物」だけ。
//   床の格子＋走査の扇 → 壁が下から光の前線で立ち上がる → 家具の線画 → 機器の印が上から点く、の順に組み上がる。
//   壁は縁ほど明るい（フレネル）・上の縁が光る・横の走査線が流れる。下に投影台の輪。
//
// 使い方（map_overlay.js が本番の index.html でやっている事）：
//   const map = new Map3D(scene, { plan, devices, deviceList, color, accent });
//   map.setOpen(true)            開く（組み上がる）／ false で閉じる（ほどける）
//   map.update(dt, t, camera)    毎フレーム
//   map.pointer(ndc, camera)     指している所（-1〜1 の画面座標）。手でもマウスでも同じ
//   map.pick()                   指している物を決める（機器 → onPickDevice、部屋 → その部屋に寄る）
//   map.handUpdate(dt, hands, camera, g)  カメラの手（cm）。1 秒止める or グー＝決める、両手のひら＝閉じる
//   map.setSensor('living', { temp, hum })  部屋の温度・湿度（SwitchBot の温湿度計などから）
//   map.focusRoom('living' | null)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ICON, drawIcon, CanvasPlane, glowText, font } from './icons.js';

// 機器でない印のアイコン（icons.js と同じ 24×24 の線画）
ICON.CAM ??= ['M3 7.5h12.5a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 15V9A1.5 1.5 0 0 1 3 7.5z', 'M17 10.5l5.5-3v9l-5.5-3', 'M5 10.5h2'];
ICON.MOTION ??= ['M12 13.5a1.5 1.5 0 1 0 0-3a1.5 1.5 0 1 0 0 3z', 'M8 8a5.6 5.6 0 0 0 0 8M16 8a5.6 5.6 0 0 1 0 8', 'M5 5a9.8 9.8 0 0 0 0 14M19 5a9.8 9.8 0 0 1 0 14'];
// 工房の物（stage.items）
ICON.ARM ??= ['M4 21h8', 'M8 21v-3', 'M8 18 6.5 11.5', 'M6.5 11.5 15 6.5', 'M15 6.5l3.5 2.5', 'M18.5 9l1.5 3M18.5 9l3-.8', 'M8 9.4a2 2 0 1 0 0 4a2 2 0 1 0 0-4z'];
ICON.MACHINE ??= ['M9 2.5h6v3H9z', 'M5 5.5h14l-1.5 4h-11z', 'M8.5 9.5h7v4h-7z', 'M10.5 13.5h3l-.6 2.5h-1.8z', 'M3 12.5c1.6 1.8 4 2.6 9 2.6s7.4-.8 9-2.6', 'M12 18v3.5M9 19.5l-1 2M15 19.5l1 2'];
ICON.ARMOR ??= ['M12 2.6c-4.2 0-7 2.6-7 6.6v4.2c0 4 3 7.4 7 8 4-.6 7-4 7-8V9.2c0-4-2.8-6.6-7-6.6z', 'M7.4 10.6h3.8l.8 1.6.8-1.6h3.8', 'M9 16.2h6'];
ICON.HOLO ??= ['M4 4h16v10H4z', 'M7 11l3-3 2.5 2 4-4', 'M8 18l4-4 4 4', 'M6 21h12'];
ICON.LAMP ??= ['M9 3h6l3 7H6z', 'M12 10v3', 'M8.5 16a3.5 3.5 0 0 0 7 0z', 'M12 19.5v2M5.5 16.5l-1.8 1M18.5 16.5l1.8 1'];
ICON.VIEW ??= ['M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z', 'M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0z'];

const TAU = Math.PI * 2;
// 画面の走査線とグリッチ（全部のホログラムの材質で共通）。uSS＝走査線の濃さ、uGY＝グリッチの帯の位置（px）、uGK＝その強さ
export const HOLO_U = { uSS: { value: 0.6 }, uGY: { value: -999 }, uGK: { value: 0 } };
const HOLO_GLSL = `
uniform float uSS, uGY, uGK;
float holoMod(){
  float y = gl_FragCoord.y;
  float sl = 1.0 - uSS * 0.5 * step(0.5, fract(y / 3.0));
  float d = y - uGY;
  float band = smoothstep(0.0, 4.0, d) * (1.0 - smoothstep(4.0, 26.0, d));
  return sl * (1.0 + uGK * band * 1.6) * (1.0 - uGK * 0.25 * step(26.0, abs(d - 13.0)) * step(abs(d), 90.0));
}`;
// 魚眼（上から魚眼レンズでビル群を見下ろした感じ）：高い物ほど中心から外へ倒れ、床は外ほど下がる。uFish＝強さ（0＝なし）
export const FISH_U = { uFish: { value: 0 }, uFC: { value: new THREE.Vector2() }, uFR: { value: 1 } };
export const FISH_GLSL = `
uniform float uFish, uFR; uniform vec2 uFC;
vec3 fish(vec3 p){
  vec2 d = p.xz - uFC; float r = length(d) / uFR;
  float lean = 1.0 + uFish * 0.2 * max(p.y, 0.0);
  return vec3(uFC.x + d.x * lean, p.y * (1.0 + uFish * 0.45) - uFish * 1.5 * r * r, uFC.y + d.y * lean);
}`;
export function fishJS(x, y, z, out = new THREE.Vector3()) {
  const k = FISH_U.uFish.value, c = FISH_U.uFC.value, dx = x - c.x, dz = z - c.y, r = Math.hypot(dx, dz) / FISH_U.uFR.value, lean = 1 + k * 0.2 * Math.max(y, 0);
  return out.set(c.x + dx * lean, y * (1 + k * 0.45) - k * 1.5 * r * r, c.y + dz * lean);
}
// MeshBasicMaterial（文字の板など）にも同じ走査線を足す
export function holoize(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, HOLO_U);
    sh.fragmentShader = HOLO_GLSL + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb *= holoMod();');
  };
  mat.customProgramCacheKey = () => 'holo';
  return mat;
}
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;

// ---- ホログラムの材質 ----
// 面：縁ほど明るい・上の縁が光る・下がにじむ・横の走査線。uBuild より上は描かない（立ち上がる前線が光る）
const SURF_VS = `${FISH_GLSL}
uniform float uH; varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){
  vH = position.y / uH;
  vec4 w = modelMatrix * vec4(fish(position), 1.0); vW = w.xyz;
  vN = normalize(normalMatrix * normal);
  vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const SURF_FS = `${HOLO_GLSL}
uniform vec3 uColor; uniform float uBuild, uTime, uAlpha, uScan, uBase;
varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){
  if (uBuild < 0.005 || vH > uBuild + 0.002) discard;
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
  float top = smoothstep(0.86, 1.0, vH);
  float bot = smoothstep(0.25, 0.0, vH);
  float sl = 0.5 + 0.5 * sin(vW.y * 5.0 - uTime * 2.4);
  float front = uBuild < 0.999 ? smoothstep(0.07, 0.0, abs(vH - uBuild)) * smoothstep(0.0, 0.06, uBuild) : 0.0;
  float scan = smoothstep(0.06, 0.0, abs(vH - uScan));
  float a = (uBase + 0.14 * f + 0.26 * top + 0.06 * bot + 0.03 * sl + 0.22 * scan) * uAlpha;
  vec3 c = uColor * a + vec3(0.75, 0.97, 1.0) * front * 0.9 * uAlpha;
  gl_FragColor = vec4(c * holoMod(), 1.0);
}`;
// 線：上ほど明るい。同じ uBuild で切る
const LINE_VS = `${FISH_GLSL}
uniform float uH; varying float vH; varying vec3 vW;
void main(){ vH = position.y / uH; vec4 w = modelMatrix * vec4(fish(position), 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const LINE_FS = `${HOLO_GLSL}
uniform vec3 uColor; uniform float uBuild, uAlpha, uScan;
varying float vH; varying vec3 vW;
void main(){
  if (uBuild < 0.005 || vH > uBuild + 0.002) discard;
  float front = uBuild < 0.999 ? smoothstep(0.08, 0.0, abs(vH - uBuild)) * smoothstep(0.0, 0.06, uBuild) : 0.0;
  float scan = smoothstep(0.05, 0.0, abs(vH - uScan));
  float a = (0.22 + 0.55 * smoothstep(0.5, 1.0, vH) + 0.45 * scan) * uAlpha;
  gl_FragColor = vec4((uColor * a + vec3(0.8, 1.0, 1.0) * front * uAlpha) * holoMod(), 1.0);
}`;
// 床：1m と 25cm の格子・広がる輪（組み上がり）・回る走査の扇・外ほど消える
const FLOOR_VS = `
varying vec2 vP;
void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLOOR_FS = `${HOLO_GLSL}
uniform vec3 uColor; uniform vec2 uC; uniform float uReveal, uMaxR, uTime, uAlpha, uMinor, uRings;
varying vec2 vP;
float grid(vec2 p, float s){ vec2 q = p / s; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1.0 - min(min(g.x, g.y), 1.0); }
void main(){
  vec2 d = vP - uC; float r = length(d);
  float inside = smoothstep(uReveal, uReveal - 0.6, r);
  float fade = smoothstep(uMaxR, uMaxR * 0.55, r);
  float ring = smoothstep(0.18, 0.0, abs(r - uReveal)) * step(uReveal, uMaxR);
  float ang = atan(d.y, d.x);
  float sweep = pow(fract((ang + uTime * 0.55) / 6.28318), 10.0);
  float rings = uRings * (1.0 - min(abs(fract(r / 1.5 - 0.5) - 0.5) / fwidth(r / 1.5), 1.0)) * 0.22;   // 同心円（ホイールの中に置く時）
  float edge = uRings * smoothstep(0.25, 0.0, abs(r - uMaxR * 0.97)) * 0.9;
  float a = (grid(vP, 1.0) * 0.20 + grid(vP, 0.25) * uMinor + sweep * 0.10 + rings) * inside * fade + ring * 0.7 + edge * inside;
  gl_FragColor = vec4(uColor * a * uAlpha * holoMod(), 1.0);
}`;

// 投影機の光の円すい：根元が明るく、上へ行くほど薄い。縦の光の筋が回りながらゆらぐ。uGrow まで伸びる
const BEAM_VS = `
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const BEAM_FS = `${HOLO_GLSL}
uniform vec3 uColor; uniform float uK, uTime, uGrow, uRays;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  if (vUv.y > uGrow) discard;
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float x = vUv.x * 6.28318;
  float rays = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(x * uRays + sin(x * 3.0 + uTime * 0.8) * 1.6 + uTime * 0.25), 5.0);
  float fall = pow(1.0 - vUv.y, 1.5);
  float tip = smoothstep(uGrow, uGrow - 0.12, vUv.y);
  float a = uK * fall * rays * pow(facing, 1.4) * tip;
  gl_FragColor = vec4(uColor * a * holoMod(), 1.0);
}`;
// 光の筋（線）：根元から上へ薄くなる。1 本ずつちらつく
const RAY_VS = `
attribute float aT; attribute float aSeed; varying float vT; varying float vS;
void main(){ vT = aT; vS = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RAY_FS = `
uniform vec3 uColor; uniform float uK, uTime, uGrow; varying float vT; varying float vS;
void main(){
  if (vT > uGrow) discard;
  float fl = 0.45 + 0.55 * sin(uTime * (2.0 + vS * 5.0) + vS * 40.0);
  float a = uK * pow(1.0 - vT, 1.4) * max(0.0, fl);
  gl_FragColor = vec4(uColor * a, 1.0);
}`;
function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [k, col] of stops) g.addColorStop(k, col);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false };
function surfMat(color, H, base = 0.05) {
  return new THREE.ShaderMaterial({ ...ADD, vertexShader: SURF_VS, fragmentShader: SURF_FS,
    uniforms: { ...HOLO_U, ...FISH_U, uColor: { value: new THREE.Color(color) }, uH: { value: H }, uBuild: { value: 1 }, uTime: { value: 0 }, uAlpha: { value: 1 }, uScan: { value: -1 }, uBase: { value: base } } });
}
function lineMat(color, H) {
  return new THREE.ShaderMaterial({ ...ADD, vertexShader: LINE_VS, fragmentShader: LINE_FS,
    uniforms: { ...HOLO_U, ...FISH_U, uColor: { value: new THREE.Color(color) }, uH: { value: H }, uBuild: { value: 1 }, uAlpha: { value: 1 }, uScan: { value: -1 } } });
}
// 動く物（機器の模型）用：面と線の材質の組。fish=false なら魚眼をかけない（fishJS で置いた位置から、そのままの形で描く）
export function holoPair(color, H, base = 0.05, fish = false) {
  const s = surfMat(color, H, base), l = lineMat(color, H);
  if (!fish) { s.uniforms.uFish = { value: 0 }; l.uniforms.uFish = { value: 0 }; }
  return { surf: s, line: l };
}
const basic = (color, opacity) => new THREE.MeshBasicMaterial({ color, opacity, ...ADD });
const lineBasic = (color, opacity) => new THREE.LineBasicMaterial({ color, opacity, ...ADD });
function lineGeo(pts) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g; }

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(160,240,255,.5)'); g.addColorStop(1, 'rgba(0,160,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const rgba = (c, a) => { const k = new THREE.Color(c); return `rgba(${k.r * 255 | 0},${k.g * 255 | 0},${k.b * 255 | 0},${a})`; };

export class Map3D {
  constructor(scene, opt = {}) {
    this.plan = opt.plan;
    this.devices = opt.devices || null;              // devices.js の Devices（state[id] で ON/OFF を見る）
    this.deviceList = opt.deviceList || [];          // scene.json の devices（code・label）
    this.color = opt.color || '#41dcff';
    this.accent = opt.accent || '#ff4a2a';
    this.sfx = opt.sfx || null;
    this.mockSensors = opt.mockSensors ?? true;      // 温湿度計がつながるまで、仮の値をゆっくり動かす
    const v = this.plan.view || {};
    this.view = { atCm: [0, -6, -58], sizeCm: 46, tiltDeg: 40, yawDeg: -18, swayDeg: 7, openSec: 2.4, dwellSec: 1, focusZoom: 1.9, ...v };
    // 投影機モード：工房の作業台の上の投影機から光が伸びて、その上に地図が浮かび上がる（1 枚目の手本の形）
    this.pj = !opt.mount && v.projector?.enabled ? { atCm: [0, -50, -254], liftCm: 46, sizeCm: 78, discTiltDeg: 22, openSec: 3.2, ...v.projector } : null;
    if (this.pj) for (const k of ['sizeCm', 'tiltDeg', 'yawDeg', 'swayDeg', 'openSec', 'focusZoom']) if (this.pj[k] != null) this.view[k] = this.pj[k];
    this.anchor = this.pj ? new THREE.Vector3(...this.pj.atCm) : null;
    this.scene = scene;

    this.want = false; this.p = 0;                   // 開き具合（0〜1）
    this.userYaw = 0; this.userZoom = 1;
    this.focus = null; this.focusK = 0;              // 寄っている部屋
    this.hover = null; this.dwell = 0; this.dwellOn = null;
    this.onOpen = null; this.onPickDevice = null; this.onPickStage = null; this.onFocus = null;
    this.stageState = opt.stageState || null;        // (name) => 'ON' | 'OFF' | 'ACTIVE' | 'READY'（工房の物の今の状態）
    this.sensors = {};
    this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._ray = new THREE.Raycaster();

    this.root = new THREE.Group(); this.root.name = 'map3d'; this.root.visible = false;
    this.tilt = new THREE.Group(); this.yaw = new THREE.Group(); this.zoom = new THREE.Group(); this.planG = new THREE.Group();
    this.root.add(this.tilt); this.tilt.add(this.yaw); this.yaw.add(this.zoom); this.zoom.add(this.planG);
    // mount：ホイールの真ん中に置く形（opt.parent＝wheel.tilt、単位はホイールのモデル単位）。壁・部屋の四角・札は出さない
    this.mount = opt.mount || null;
    this.dio = this.mount?.style === 'diorama';
    this._fa = new THREE.Vector3(); this._fb = new THREE.Vector3();
    if (this.mount) this.view.yawDeg = this.mount.yawDeg ?? 0;
    (opt.parent || scene).add(this.root);
    this.build();
  }

  // ---- 組み立て ----
  build() {
    const P = this.plan, C = this.color, H = P.wallHeightM ?? 2.4, T = P.wallThickM ?? 0.12;
    const v = this.view;
    this.H = H;
    // 間取りの外枠と中心
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const r of P.rooms) for (const [x, z] of r.poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    this.center = new THREE.Vector2((x0 + x1) / 2, (z0 + z1) / 2);
    this.span = Math.max(x1 - x0, z1 - z0);
    this.scale = v.sizeCm / this.span;                 // 1m が何 cm か（長い辺を sizeCm に）
    this.maxR = Math.hypot(x1 - x0, z1 - z0) / 2 + 1.2;
    // ホイールの中：見せたい所（作業台）を真ん中に、半径 planR（m）だけを丸く見せる
    if (this.mount?.center) this.center.set(...this.mount.center);
    if (this.mount?.planR) this.maxR = this.mount.planR;
    if (!this.mount) this.root.position.set(...v.atCm);
    this.tilt.rotation.x = THREE.MathUtils.degToRad(v.tiltDeg);
    if (this.mount) { this.scale = this.mount.radiusU / this.maxR; this.tilt.rotation.x = Math.PI / 2; }
    this.userPitch = 0; this.selId = null; this.devText = null; this.devOn = null; this.e = 0;   // 地図の上＝ホイールの面の手前（+z）
    this.zoom.scale.setScalar(this.scale);
    this.planG.position.set(-this.center.x, 0, -this.center.y);
    const g = this.planG;
    this.mats = [];

    // 床の格子
    const floorGeo = new THREE.CircleGeometry(this.maxR, 96).rotateX(-Math.PI / 2).translate(this.center.x, 0, this.center.y);
    this.floorMat = new THREE.ShaderMaterial({ ...ADD, vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS, extensions: { derivatives: true },
      uniforms: { ...HOLO_U, uMinor: { value: this.mount ? 0.0 : 0.06 }, uRings: { value: this.mount ? 1 : 0 }, uColor: { value: new THREE.Color(C) }, uC: { value: this.center.clone() }, uReveal: { value: 0 }, uMaxR: { value: this.maxR }, uTime: { value: 0 }, uAlpha: { value: 1 } } });
    const floor = new THREE.Mesh(floorGeo, this.floorMat); floor.renderOrder = 1; g.add(floor); this.floorMesh = floor;

    // 部屋：床の塗り（指すと明るく）と縁の線
    this.rooms = (this.mount ? [] : P.rooms).map((r, i) => {
      const shape = new THREE.Shape(r.poly.map(([x, z]) => new THREE.Vector2(x, z)));
      const geo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, 0.01, 0);
      const fill = new THREE.Mesh(geo, basic(C, 0.0)); fill.renderOrder = 2; fill.userData.room = r.id; g.add(fill);
      const pts = []; r.poly.forEach(([x, z], k) => { const [nx, nz] = r.poly[(k + 1) % r.poly.length]; pts.push(x, 0.02, z, nx, 0.02, nz); });
      const edge = new THREE.LineSegments(lineGeo(pts), lineBasic(C, 0.0)); g.add(edge);
      let cx = 0, cz = 0; r.poly.forEach(([x, z]) => { cx += x; cz += z; }); cx /= r.poly.length; cz /= r.poly.length;
      const [lx, lz] = r.labelAt || [cx, cz], ly = r.labelY ?? H + 0.75;
      const label = new CanvasPlane(3.0, 1.0, 170, { order: 30 }); label.mesh.position.set(lx, ly, lz); g.add(label.mesh);
      const stem = new THREE.Line(lineGeo([lx, 0.05, lz, lx, ly - 0.5, lz]), lineBasic(C, 0)); g.add(stem);
      this.sensors[r.id] = { temp: r.sensor?.temp ?? null, hum: r.sensor?.hum ?? null };
      return { def: r, i, fill, edge, label, stem, c: new THREE.Vector2(cx, cz), hot: 0 };
    });

    // 壁：箱をつなげて 1 つの形に。面（ホログラム）＋縁の線
    const boxes = [];
    for (const [ax, az, bx, bz] of P.walls) {
      const len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue;
      const b = new THREE.BoxGeometry(len + T, H, T).translate(0, H / 2, 0);
      b.rotateY(-Math.atan2(bz - az, bx - ax)); b.translate((ax + bx) / 2, 0, (az + bz) / 2);
      boxes.push(b);
    }
    const wallGeo = mergeGeometries(boxes);
    this.wallMat = surfMat(C, H, 0.012);
    const walls = new THREE.Mesh(wallGeo, this.wallMat); walls.renderOrder = 5; if (!this.mount) g.add(walls);
    this.wallLineMat = lineMat(C, H);
    if (!this.mount) g.add(new THREE.LineSegments(new THREE.EdgesGeometry(wallGeo, 30), this.wallLineMat));

    // 窓：壁の中ほどに 2 本の光る線と縦の桟
    { const pts = [], [wy0, wy1] = P.windowYM || [0.9, 2.05];
      for (const [ax, az, bx, bz] of P.windows || []) {
        const n = new THREE.Vector2(-(bz - az), bx - ax).normalize().multiplyScalar(T * 0.6);
        for (const s of [1, -1]) for (const y of [wy0, wy1]) pts.push(ax + n.x * s, y, az + n.y * s, bx + n.x * s, y, bz + n.y * s);
        for (const [x, z] of [[ax, az], [bx, bz]]) pts.push(x, wy0, z, x, wy1, z);
        // 窓の外の街の気配：細い縦線（ビルの窓）を少し
        const len = Math.hypot(bx - ax, bz - az), k = Math.max(2, Math.round(len / 0.35));
        for (let i = 1; i < k; i++) { const x = lerp(ax, bx, i / k), z = lerp(az, bz, i / k), h = wy0 + (wy1 - wy0) * (0.25 + 0.6 * Math.abs(Math.sin(i * 12.9898) % 1)); pts.push(x, wy0, z, x, h, z); }
      }
      this.winMat = lineMat(C, H); this.winMat.uniforms.uAlpha.value = 1.4;
      if (!this.mount) g.add(new THREE.LineSegments(lineGeo(pts), this.winMat)); }

    // 家具：線画と薄い面
    // glow: true の物（作業台）は明るく、天板に格子
    this.furnMats = [];
    for (const glow of [false, true]) {
      const fb = [];
      for (const f of (P.furniture || []).filter(f => !!f.glow === glow && (!this.mount || (this.mount.keep || ['bench']).includes(f.kind)))) {
        const b = new THREE.BoxGeometry(f.w, f.h, f.d).translate(0, f.h / 2 + (f.y || 0), 0);
        if (f.rot) b.rotateY(THREE.MathUtils.degToRad(f.rot));
        b.translate(f.x, 0, f.z); fb.push(b);
        if (glow) {
          const pts = [], n = 10;
          for (let i = 0; i <= n; i++) { const k = i / n - 0.5; pts.push(f.x + k * f.w, f.h + 0.01, f.z - f.d / 2, f.x + k * f.w, f.h + 0.01, f.z + f.d / 2, f.x - f.w / 2, f.h + 0.01, f.z + k * f.d, f.x + f.w / 2, f.h + 0.01, f.z + k * f.d); }
          const gm = lineMat(C, H); gm.uniforms.uAlpha.value = 0.8; this.furnMats.push([gm, 'line', 0.8]);
          g.add(new THREE.LineSegments(lineGeo(pts), gm));
        }
      }
      if (!fb.length) continue;
      const geo = mergeGeometries(fb);
      const sm = surfMat(C, H, glow ? 0.08 : 0.02), lm = lineMat(C, H);
      this.furnMats.push([sm, 'surf', glow ? 1 : 0.5], [lm, 'line', glow ? 1.1 : 0.55]);
      g.add(new THREE.Mesh(geo, sm));
      g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), lm));
    }
    this.furnMat = this.furnMats.find(m => m[1] === 'surf')?.[0];
    if (this.mount) (this.mount.style === 'diorama' ? this.buildDiorama(g, C, H) : this.buildProps(g, C, H));

    // 投影台：下に輪と目盛り（ゆっくり回る）
    { const R = this.maxR - 0.4, base = new THREE.Group(); base.position.set(this.center.x, -0.12, this.center.y);
      const ring = (r, a0 = 0, len = TAU, n = 160) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + len * i / n; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); } return lineGeo(p); };
      this.baseMat = lineBasic(C, 0.5); this.baseMatDim = lineBasic(C, 0.2);
      base.add(new THREE.Line(ring(R), this.baseMat));
      base.add(new THREE.Line(ring(R + 0.35), this.baseMatDim));
      const ticks = []; for (let i = 0; i < 180; i++) { const a = i * TAU / 180, l = i % 15 === 0 ? 0.32 : 0.14; ticks.push(Math.cos(a) * R, 0, Math.sin(a) * R, Math.cos(a) * (R - l), 0, Math.sin(a) * (R - l)); }
      this.tickRing = new THREE.LineSegments(lineGeo(ticks), this.baseMatDim); base.add(this.tickRing);
      this.arcs = new THREE.Group();
      for (let i = 0; i < 3; i++) this.arcs.add(new THREE.Line(ring(R + 0.18, i * TAU / 3, TAU / 9, 40), this.baseMat));
      base.add(this.arcs);
      if (!this.mount) g.add(base); this.base = base; }

    // 漂う粒
    { const n = 320, pos = new Float32Array(n * 3); this.dust = [];
      for (let i = 0; i < n; i++) { pos[i * 3] = lerp(x0 - 0.5, x1 + 0.5, Math.random()); pos[i * 3 + 1] = Math.random() * H * 1.4; pos[i * 3 + 2] = lerp(z0 - 0.5, z1 + 0.5, Math.random()); this.dust.push(0.08 + Math.random() * 0.25); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.dustMat = new THREE.PointsMaterial({ color: C, size: 0.35, map: glowTexture(), ...ADD, opacity: 0.7 });
      this.dustPts = new THREE.Points(geo, this.dustMat); g.add(this.dustPts); }

    // 機器・センサーの印：床の輪＋縦の線＋浮かぶアイコン（いつも見る人の方を向く）
    this.marks = (P.markers || []).filter(m => !this.mount || m.stage || m.device).map((m, i) => {
      const grp = new THREE.Group(); grp.position.set(m.x, 0, m.z); g.add(grp);
      const ringMat = basic(C, 0); const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 48).rotateX(-Math.PI / 2).translate(0, 0.03, 0), ringMat); grp.add(ring);
      const progMat = basic(this.accent, 0); const prog = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 64, 1, Math.PI / 2, 0.001).rotateX(-Math.PI / 2).translate(0, 0.04, 0), progMat); grp.add(prog);
      const y = m.y ?? 1;
      const stemMat = lineBasic(C, 0); const stem = new THREE.Line(lineGeo([0, 0.03, 0, 0, y, 0, 0, y, 0, 0, (m.iconY ?? (y + 1.15)) - 0.55, 0]), stemMat); grp.add(stem);
      const dotMat = new THREE.SpriteMaterial({ map: glowTexture(), color: C, ...ADD, opacity: 0 }); const dot = new THREE.Sprite(dotMat); dot.scale.setScalar(0.35); dot.position.y = y; grp.add(dot);
      const iconY = m.iconY ?? (y + 1.15);
      const icon = new CanvasPlane(1.35, 1.62, this.mount?.solidIcons ? 300 : 140, { order: 40 }); icon.mesh.position.y = iconY; icon.mesh.scale.setScalar(this.mount?.iconScale ?? 1); grp.add(icon.mesh);
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 }));
      hit.position.y = iconY; hit.userData.mark = m.id; grp.add(hit);
      const dev = m.device ? this.deviceList.find(d => d.id === m.device) : null;
      return { def: m, i, grp, ring, ringMat, prog, progMat, stem, stemMat, dot, dotMat, icon, hit, dev, iconY, off: new THREE.Vector2(), on: 0, hot: 0, room: this.roomAt(m.x, m.z) };
    });

    if (this.mount && this.mount.callouts !== false) this.layoutCallouts(H);
    // ホイールの中に置く時：指している物の名前だけを 1 枚の札で出す（アイコンは絵だけ）
    if (this.mount) { this.tag = new CanvasPlane(4.2, 1.4, 120, { order: 45 }); holoize(this.tag.mat); this.tag.mat.opacity = 0; this.tagK = 0; }

    // HUD の板（cm・傾けない）：左上＝全体の要約、右＝寄った部屋の詳しい値
    const s = v.sizeCm;
    this.panel = new CanvasPlane(17, 7.2, 34, { order: 50 }); this.panel.mesh.position.set(-s * 0.62, s * 0.3, 6); if (!this.mount) this.root.add(this.panel.mesh);
    this.side = new CanvasPlane(15, 13, 34, { order: 50 }); this.side.mesh.position.set(s * 0.66, s * 0.18, 6); if (!this.mount) this.root.add(this.side.mesh);
    if (this.pj) { const k = this.pj.panelScale ?? 2; this.panel.mesh.scale.setScalar(k); this.side.mesh.scale.setScalar(k); this.panel.mesh.position.x = -s * 0.7; this.side.mesh.position.x = s * 0.74; }
    this.hitList = [...this.marks.map(m => m.hit), ...this.rooms.map(r => r.fill)];
    for (const cp of [this.panel, this.side, ...this.rooms.map(r => r.label), ...this.marks.map(m => m.icon)]) holoize(cp.mat);
    // 11/21 地図の印は加算でなく普通に重ねる（暗い下地が効いて、模型や後ろの光の上でも読める）
    if (this.dio && this.mount?.solidIcons) for (const m of this.marks) { m.icon.mat.blending = THREE.NormalBlending; m.icon.mat.needsUpdate = true; }
    if (this.pj) this.buildProjector();
    // ホイールの中：ホイールの金属に隠れないよう、ホログラムはいつも手前に描く（加算なので順番の影響は小さい）
    if (this.mount) this.root.traverse(o => { if (o.material) { o.material.depthTest = false; o.renderOrder = Math.max(o.renderOrder, 20); } });
    if (this.tag) { this.tag.mat.depthTest = false; this.tag.mesh.renderOrder = 60; }
  }

  // ---- 投影機（作業台に置く円盤・光る芯・光の円すい・光の筋） ----
  buildProjector() {
    const C = this.color, pj = this.pj, g = new THREE.Group(); g.name = 'map3d-projector'; g.visible = false;
    this.scene.add(g); this.projG = g; g.position.copy(this.anchor);
    const disc = new THREE.Group(); disc.rotation.x = THREE.MathUtils.degToRad(pj.discTiltDeg); g.add(disc); this.disc = disc;
    const flat = (geo) => geo.rotateX(-Math.PI / 2);
    this.pjMats = [];
    const add = (mesh, k, phase, spin = 0) => { disc.add(mesh); this.pjMats.push({ mesh, k, phase, spin }); return mesh; };
    // 床に落ちる光だまり
    add(new THREE.Mesh(flat(new THREE.PlaneGeometry(64, 64)), new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(120,230,255,.55)'], [0.35, 'rgba(40,160,255,.18)'], [1, 'rgba(0,80,200,0)']]), ...ADD, opacity: 0 })), 0.9, 0.05);
    // 輪：内の実線 / 12 の点線 / 5 本の太い弧 / 目盛りの輪 / 外の点線（交互に逆へ回る）
    add(new THREE.Mesh(flat(new THREE.RingGeometry(2.2, 2.9, 64)), basic(C, 0)), 1, 0.0);
    { const grp = new THREE.Group(); for (let i = 0; i < 12; i++) grp.add(new THREE.Mesh(flat(new THREE.RingGeometry(5, 6.2, 12, 1, i * TAU / 12, TAU / 12 * 0.62)), basic(C, 1))); this.pjRingB = grp; disc.add(grp); }
    { const grp = new THREE.Group(); for (let i = 0; i < 5; i++) grp.add(new THREE.Mesh(flat(new THREE.RingGeometry(8.6, 11, 40, 1, i * TAU / 5, TAU / 5 * 0.78)), basic(C, 1))); this.pjRingC = grp; disc.add(grp); }
    { const pts = []; for (let i = 0; i < 96; i++) { const a = i * TAU / 96, l = i % 8 === 0 ? 2.2 : 1.0; pts.push(Math.cos(a) * 13.6, 0, Math.sin(a) * 13.6, Math.cos(a) * (13.6 + l), 0, Math.sin(a) * (13.6 + l)); }
      this.pjRingD = new THREE.LineSegments(lineGeo(pts), lineBasic(C, 1)); disc.add(this.pjRingD);
      const ring = []; for (let i = 0; i <= 128; i++) { const a = i * TAU / 128; ring.push(Math.cos(a) * 13.4, 0, Math.sin(a) * 13.4); }
      this.pjRingD2 = new THREE.Line(lineGeo(ring), lineBasic(C, 1)); disc.add(this.pjRingD2); }
    { const grp = new THREE.Group(); for (let i = 0; i < 36; i++) grp.add(new THREE.Mesh(flat(new THREE.RingGeometry(18, 18.5, 6, 1, i * TAU / 36, TAU / 36 * 0.5)), basic(C, 1))); this.pjRingE = grp; disc.add(grp); }
    // 光る芯（2 重のにじみ）
    this.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(210,250,255,.9)'], [0.45, 'rgba(90,210,255,.3)'], [1, 'rgba(0,120,255,0)']]), ...ADD, opacity: 0 }));
    this.core.scale.setScalar(12); this.core.position.y = 0.8; g.add(this.core);
    this.coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, 'rgba(120,230,255,.6)'], [1, 'rgba(0,120,255,0)']]), ...ADD, opacity: 0 }));
    this.coreHalo.scale.setScalar(40); this.coreHalo.position.y = 1; g.add(this.coreHalo);
    // 光の円すい：外の広い物と中の細い物
    const h = pj.liftCm * (pj.beamReach ?? 1.0), top = this.view.sizeCm * (pj.beamSpread ?? 0.5);
    const cone = (rTop, k, rays) => {
      const geo = new THREE.CylinderGeometry(rTop, 0.6, h, 96, 1, true).translate(0, h / 2, 0);
      const m = new THREE.ShaderMaterial({ ...ADD, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, uniforms: { ...HOLO_U, uColor: { value: new THREE.Color(C) }, uK: { value: 0 }, uTime: { value: 0 }, uGrow: { value: 0 }, uRays: { value: rays } } });
      const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = 3; g.add(mesh); return { mesh, m, k };
    };
    this.cones = [cone(top, 0.42, 13), cone(top * 0.4, 0.85, 7)];
    // 光の筋：芯から上の円の中へ
    { const n = 34, pos = [], aT = [], aS = [];
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = top * (0.2 + 0.8 * Math.sqrt(Math.random())), hh = h * (0.75 + Math.random() * 0.25), sd = Math.random();
        pos.push(0, 1, 0, Math.cos(a) * r, hh, Math.sin(a) * r); aT.push(0, hh / h); aS.push(sd, sd); }
      const geo = lineGeo(pos); geo.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1)); geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(aS, 1));
      this.rayMat = new THREE.ShaderMaterial({ ...ADD, vertexShader: RAY_VS, fragmentShader: RAY_FS, uniforms: { uColor: { value: new THREE.Color(C) }, uK: { value: 0 }, uTime: { value: 0 }, uGrow: { value: 0 } } });
      g.add(new THREE.LineSegments(geo, this.rayMat)); }
  }
  // ホイールの中：物が作業台に集まって重なるので、アイコンは輪の上に間を空けて並べ、本当の場所へ細い線を引く（引き出し線）
  layoutCallouts(H) {
    const c = this.center, R = (this.mount.calloutR ?? 0.78) * this.maxR, y = this.mount.calloutY ?? H * 0.85, n = this.marks.length;
    const it = this.marks.map(m => ({ m, a: Math.atan2(m.def.z - c.y, m.def.x - c.x) })).sort((p, q) => p.a - q.a);
    const gap = TAU / n * 0.82;
    for (let k = 0; k < 40; k++) for (let i = 0; i < n; i++) {   // 近すぎる隣どうしを少しずつ離す
      const A = it[i], B = it[(i + 1) % n]; let d = B.a - A.a; if (i === n - 1) d += TAU;
      if (d < gap) { const push = (gap - d) / 2; A.a -= push; B.a += push; }
    }
    for (const { m, a } of it) {
      const tx = c.x + Math.cos(a) * R, tz = c.y + Math.sin(a) * R;
      m.off.set(tx - m.def.x, tz - m.def.z); m.iconY = y;
      m.icon.mesh.position.set(m.off.x, y, m.off.y); m.hit.position.set(m.off.x, y, m.off.y);
      // 引き出し線：物の場所（高さ def.y）→ 少し上 → アイコンの下
      const oy = m.def.y ?? 1;
      m.stem.geometry.dispose();
      m.stem.geometry = lineGeo([0, 0.03, 0, 0, oy, 0, 0, oy, 0, m.off.x * 0.15, y - 0.4, m.off.y * 0.15, m.off.x * 0.15, y - 0.4, m.off.y * 0.15, m.off.x * 0.88, y - 0.4, m.off.y * 0.88]);
    }
  }

  // 面を細かく割る（魚眼で曲げても角ばらないように）。三角形の辺が maxLen より長ければ 4 つに割る
  subdivide(geo, maxLen) {
    let g = geo.index ? geo.toNonIndexed() : geo, pos = Array.from(g.attributes.position.array);
    for (let it = 0; it < 6; it++) {
      const out = []; let split = false;
      for (let i = 0; i < pos.length; i += 9) {
        const a = pos.slice(i, i + 3), b = pos.slice(i + 3, i + 6), c = pos.slice(i + 6, i + 9);
        const L = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
        if (L <= maxLen) { out.push(...a, ...b, ...c); continue; }
        split = true; const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], ab = m(a, b), bc = m(b, c), ca = m(c, a);
        out.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca);
      }
      pos = out; if (!split) break;
    }
    const n = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); n.computeVertexNormals(); return n;
  }

  // ホイールの中に置く時（diorama）：インスタの間取りの見え方（部屋を斜め上から見下ろす模型）を、角を丸くしてホログラムで。
  //  床（部屋の形に丸い角）／低く切った壁（模型の断面）／奥の 3 枚の窓／作業台（角の丸い台・天板の格子）／天井の機械（筒と光の輪）／
  //  2 本のアーム（関節の球と腕の筒）／アーマーの部品（結晶）／壁際の台・棚／壁の空中モニター（光る板）
  buildDiorama(g, C, H) {
    const P = this.plan, D = this.mount.diorama || {};
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const r of P.rooms) for (const [x, z] of r.poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    const rad = D.cornerM ?? 0.9, wallH = D.wallH ?? 0.55, T = D.wallT ?? 0.16;
    const rrect = (ax, az, bx, bz, r, path = new THREE.Shape()) => {
      path.moveTo(ax + r, az); path.lineTo(bx - r, az); path.quadraticCurveTo(bx, az, bx, az + r);
      path.lineTo(bx, bz - r); path.quadraticCurveTo(bx, bz, bx - r, bz); path.lineTo(ax + r, bz);
      path.quadraticCurveTo(ax, bz, ax, bz - r); path.lineTo(ax, az + r); path.quadraticCurveTo(ax, az, ax + r, az); return path;
    };
    const flat = (geo) => geo.rotateX(Math.PI / 2);          // shape の y を地図の z へ
    const solids = [], lines = [], glowSolids = [];
    const edges = (geo, ang = 25) => lines.push(new THREE.EdgesGeometry(geo, ang));
    // 床：部屋の形（丸い角）に薄い面と縁
    // 魚眼の中心と強さ（シェーダーと JS で同じ式）
    FISH_U.uFish.value = D.fish ?? 1; FISH_U.uFC.value.copy(this.center); FISH_U.uFR.value = this.maxR;
    if (this.floorMesh) this.floorMesh.visible = false;   // 大きな丸い床（平たく見える）は出さない
    // 床：部屋の形（丸い角）。細かく割って、魚眼で外へ下がる面にする
    { const fs = new THREE.ShapeGeometry(rrect(x0, z0, x1, z1, rad), 12); const floor = flat(this.subdivide(fs, 0.35)).translate(0, 0.015, 0);
      const fm = surfMat(C, H, 0.035); this.furnMats.push([fm, 'surf', D.floorK ?? 0.8]);
      this.roomFloor = new THREE.Mesh(floor, fm); this.roomFloor.renderOrder = 2; g.add(this.roomFloor);
      // 床の格子（1m）：魚眼で曲がるよう細かく点を打った線
      const gl = [], step = 0.25;
      for (let x = Math.ceil(x0); x <= x1; x++) for (let z = z0; z < z1; z += step) gl.push(x, 0.02, z, x, 0.02, Math.min(z1, z + step));
      for (let z = Math.ceil(z0); z <= z1; z++) for (let x = x0; x < x1; x += step) gl.push(x, 0.02, z, Math.min(x1, x + step), 0.02, z);
      lines.push(lineGeo(gl)); }
    // 低く切った壁：前（見る人の側）の真ん中を開けた C の形を押し出す
    { const cut = (D.frontOpenM ?? 3.2) / 2, cx = (x0 + x1) / 2;
      // 角の丸い四角の周りを、前の真ん中から右回りに点でたどる
      const around = (ax, az, bx, bz, r) => {
        const pts = [], arc = (ox, oz, a0, a1) => { for (let i = 1; i <= 8; i++) { const a = a0 + (a1 - a0) * i / 8; pts.push([ox + Math.cos(a) * r, oz + Math.sin(a) * r]); } };
        const H2 = Math.PI / 2;
        pts.push([cx, bz], [bx - r, bz]); arc(bx - r, bz - r, H2, 0);      // 前の右の角
        pts.push([bx, az + r]); arc(bx - r, az + r, 0, -H2);                // 奥の右の角
        pts.push([ax + r, az]); arc(ax + r, az + r, -H2, -Math.PI);         // 奥の左の角
        pts.push([ax, bz - r]); arc(ax + r, bz - r, -Math.PI, -3 * H2);     // 前の左の角
        pts.push([cx, bz]);
        return pts;
      };
      const open = (pts) => {   // 前の辺の、真ん中の幅 cut*2 を抜いた開いた線（右端から回って左端まで）
        const out = [[cx + cut, pts[0][1]]];
        for (const q of pts.slice(1, -1)) if (!(Math.abs(q[1] - pts[0][1]) < 1e-6 && Math.abs(q[0] - cx) < cut)) out.push(q);
        out.push([cx - cut, pts[0][1]]); return out;
      };
      if (D.sideWalls) {   // 4 枚の壁（見る人の側に来た壁は透ける）：外と内の周りの点を、外向きの向きで 4 つに分ける
        const Oa = around(x0 - T, z0 - T, x1 + T, z1 + T, rad + T), Ia = around(x0, z0, x1, z1, rad), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        const sideOf = (i) => { const a = Ia[i], b = Ia[i + 1], qx = ((a[0] + b[0]) / 2 - mx) / (x1 - x0), qz = ((a[1] + b[1]) / 2 - mz) / (z1 - z0); return Math.abs(qx) > Math.abs(qz) ? (qx > 0 ? 1 : 3) : (qz > 0 ? 2 : 0); };
        const NRM = [[0, -1], [1, 0], [0, 1], [-1, 0]], runs = [[], [], [], []];
        let cur = null;
        for (let i = 0; i < Ia.length - 1; i++) { const sd = sideOf(i); if (!cur || cur.sd !== sd) { cur = { sd, i0: i, i1: i + 1 }; runs[sd].push(cur); } else cur.i1 = i + 1; }
        this.wallSides = runs.map((rs, sd) => {
          const geos = rs.map(({ i0, i1 }) => { const O = Oa.slice(i0, i1 + 1), I = Ia.slice(i0, i1 + 1);
            return new THREE.ExtrudeGeometry(new THREE.Shape([...O, ...I.reverse()].map(([x, z]) => new THREE.Vector2(x, z))), { depth: wallH, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).scale(1, 1, -1); });
          const geo = mergeGeometries(geos.map(q => { q.deleteAttribute('uv'); return q; })), sm = surfMat(C, H, 0.06), lm = lineMat(C, H);
          g.add(new THREE.Mesh(geo, sm)); g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), lm));
          const ex = [[mx, z0], [x1, mz], [mx, z1], [x0, mz]][sd];
          return { n: NRM[sd], c: ex, sm, lm, a: 1 };
        });
      } else {
      const O = open(around(x0 - T, z0 - T, x1 + T, z1 + T, rad + T)), I = open(around(x0, z0, x1, z1, rad));
      const shape = new THREE.Shape([...O, ...I.reverse()].map(([x, z]) => new THREE.Vector2(x, z)));
      const wall = new THREE.ExtrudeGeometry(shape, { depth: wallH, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).scale(1, 1, -1);
      solids.push(wall); edges(wall, 30); } }
    // 奥の窓：壁の上に 3 枚のガラス（細い枠）
    { const [wy0, wy1] = [wallH, D.windowTopM ?? 2.3];
      for (const [ax, az, bx] of (P.windows || []).filter(w => w[1] === 0 && w[3] === 0)) {
        const pane = new THREE.PlaneGeometry(bx - ax, wy1 - wy0).translate((ax + bx) / 2, (wy0 + wy1) / 2, z0 - T / 2);
        glowSolids.push(pane);
        const fr = [ax, wy0, z0 - T / 2, bx, wy0, z0 - T / 2, bx, wy0, z0 - T / 2, bx, wy1, z0 - T / 2, bx, wy1, z0 - T / 2, ax, wy1, z0 - T / 2, ax, wy1, z0 - T / 2, ax, wy0, z0 - T / 2];
        lines.push(lineGeo(fr));
        // 窓の外の街：細い縦の光
        const city = []; for (let i = 0; i < 9; i++) { const x = ax + (bx - ax) * (i + 0.5) / 9, h = wy0 + (wy1 - wy0) * (0.2 + 0.6 * Math.abs(Math.sin(i * 7.3 + ax))); city.push(x, wy0, z0 - T * 0.6, x, h, z0 - T * 0.6); }
        lines.push(lineGeo(city));
      } }
    // ビル群：床に並ぶデータの柱（作業台と物のまわりほど高い）。上から魚眼で見ると外へ開いたビルの群れに見える
    // 11/21 dataCols:false＝床を埋める飾りの柱を出さない（物が見えるように）
    if (D.dataCols !== false) { const cell = D.cellM ?? 0.6, gap = 0.12, cols = [], tops = [];
      const hot = (P.markers || []).filter(m => m.stage || m.device).map(m => [m.x, m.z]);
      const inFurn = (x, z) => (P.furniture || []).some(f => f.kind !== 'machine' && Math.abs(x - f.x) < f.w / 2 + 0.2 && Math.abs(z - f.z) < f.d / 2 + 0.2);
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let x = x0 + cell / 2 + 0.2; x < x1 - 0.2; x += cell) for (let z = z0 + cell / 2 + 0.2; z < z1 - 0.2; z += cell) {
        const rr = rad + 0.1, ex = Math.max(x0 + rr - x, 0, x - (x1 - rr)), ez = Math.max(z0 + rr - z, 0, z - (z1 - rr));
        if (Math.hypot(ex, ez) > rad - 0.15 || inFurn(x, z)) continue;          // 丸い角の外と家具の上は空ける
        const near = Math.min(...hot.map(([hx, hz]) => Math.hypot(x - hx, z - hz)));
        if (near < (D.colClearM ?? 1.1)) continue;                                // 物のすぐまわりは空けて、物が見えるように
        const h = (D.colH ?? 1) * (0.04 + 0.16 * rnd() ** 2 + 0.75 * Math.exp(-near * near / 4.5) * (0.4 + 0.6 * rnd()) + (rnd() < 0.05 ? 0.3 + rnd() * 0.5 : 0));   // 11/21 colH＝柱の高さの倍率
        const w = cell - gap;
        cols.push(new THREE.BoxGeometry(w, h, w, 1, Math.max(1, Math.round(h / 0.3)), 1).translate(x, h / 2, z));
        const y = h + 0.005, a = w / 2; tops.push(x - a, y, z - a, x + a, y, z - a, x + a, y, z - a, x + a, y, z + a, x + a, y, z + a, x - a, y, z + a, x - a, y, z + a, x - a, y, z - a);
        if (h > 0.5) tops.push(x - a, 0, z - a, x - a, h, z - a, x + a, 0, z + a, x + a, h, z + a);   // 高い柱は縦の稜線も
      }
      if (cols.length) { const geo = mergeGeometries(cols.map(q => { q.deleteAttribute('uv'); return q; })); const cm = surfMat(C, H, 0.01); this.furnMats.push([cm, 'surf', D.colK ?? 0.4]); const mesh = new THREE.Mesh(geo, cm); mesh.renderOrder = 3; g.add(mesh); }
      const tl = lineMat(C, H); this.furnMats.push([tl, 'line', D.colLineK ?? 0.38]); g.add(new THREE.LineSegments(lineGeo(tops), tl)); }
    // 寸法線（幅・奥行き）と、物の足元の十字
    { const dl = [], o = 0.55, tk = 0.18;
      dl.push(x0, 0.03, z0 - o, x1, 0.03, z0 - o, x0, 0.03, z0 - o - tk, x0, 0.03, z0 - o + tk, x1, 0.03, z0 - o - tk, x1, 0.03, z0 - o + tk);
      dl.push(x1 + o, 0.03, z0, x1 + o, 0.03, z1, x1 + o - tk, 0.03, z0, x1 + o + tk, 0.03, z0, x1 + o - tk, 0.03, z1, x1 + o + tk, 0.03, z1);
      for (let z = z0; z <= z1; z += 1) dl.push(x1 + o, 0.03, z, x1 + o + 0.09, 0.03, z);
      for (let x = x0; x <= x1; x += 1) dl.push(x, 0.03, z0 - o, x, 0.03, z0 - o - 0.09);
      for (const m of P.markers || []) if (m.stage || m.device) { const c = 0.35; dl.push(m.x - c, 0.04, m.z, m.x + c, 0.04, m.z, m.x, 0.04, m.z - c, m.x, 0.04, m.z + c); }
      lines.push(lineGeo(dl));
      // 文字：寸法と、端の座標（A〜G・1〜12）
      this.floorLabels = [];
      const lab = (text, x, y, z, w = 1.5, size = 0.42) => { const cp = new CanvasPlane(w, size, 160, { order: 35 }); holoize(cp.mat); cp.mat.depthTest = false; cp.draw(text, (c, W, Hh) => glowText(c, text, W / 2, Hh / 2, font('mono', Hh * 0.62), rgba(C, 0.95), hex(C), 'center', 3)); g.add(cp.mesh); this.floorLabels.push({ cp, x, y, z }); };
      lab(`${(x1 - x0).toFixed(2)} M`, (x0 + x1) / 2, 0.35, z0 - o - 0.4, 2.2, 0.5);
      lab(`${(z1 - z0).toFixed(1)} M`, x1 + o + 0.9, 0.35, (z0 + z1) / 2, 2.0, 0.5);
      for (let i = 0, x = x0 + 0.5; x < x1; x += 1, i++) lab(String.fromCharCode(65 + i), x, 0.1, z1 + 0.45, 0.6, 0.42);
      for (let i = 1, z = z0 + 0.5; z < z1; z += 1, i++) if (i % 2) lab(String(i).padStart(2, '0'), x0 - 0.55, 0.1, z, 0.7, 0.4);
    }
    // 家具：角の丸い箱。作業台は天板に格子
    for (const f of P.furniture || []) {
      if (f.kind === 'machine' || f.kind === 'pegs' || f.kind === 'shelf') continue;   // 11/21 棚は buildFurnDetail で枠と段として作る
      const r = Math.min(0.12, f.w / 3, f.d / 3, f.h / 3);
      const geo = new RoundedBoxGeometry(f.w, f.h, f.d, 3, r).translate(f.x, f.h / 2 + (f.y || 0), f.z);
      (f.glow ? glowSolids : solids).push(geo); edges(geo, 40);
      if (f.glow) { const pts = [], n = 10, y = f.h + 0.012;
        for (let i = 0; i <= n; i++) { const k = i / n - 0.5; pts.push(f.x + k * f.w, y, f.z - f.d / 2, f.x + k * f.w, y, f.z + f.d / 2, f.x - f.w / 2, y, f.z + k * f.d, f.x + f.w / 2, y, f.z + k * f.d); }
        lines.push(lineGeo(pts)); }
    }
    // 11/21 カウンターの引き出し・棚の段・有孔ボードの工具と、置いてある物（plan.props）
    this.buildFurnDetail(P, solids, glowSolids, lines, edges);
    for (const p of P.props || []) this.buildProp(p, solids, glowSolids, lines, edges);
    const bench = (P.furniture || []).find(f => f.kind === 'bench'), bc = bench ? [bench.x, bench.z] : [this.center.x, this.center.y];
    const tube = (a, b, r) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
      const geo = new THREE.CylinderGeometry(r, r, len, 14, 1);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
      return geo.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); };
    for (const m of P.markers || []) {
      const ic = m.icon || m.type;
      if (ic === 'MACHINE') {   // 天井から下がる筒・光の輪・先の円すい
        const top = H, y1 = m.y + 0.35;
        solids.push(new THREE.CylinderGeometry(0.42, 0.48, top - y1, 28, 1, true).translate(m.x, (top + y1) / 2, m.z));
        lines.push(new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.42, 0.48, top - y1, 28, 1, true).translate(m.x, (top + y1) / 2, m.z), 30));
        const ring = new THREE.TorusGeometry(0.95, 0.045, 8, 64).rotateX(Math.PI / 2).translate(m.x, y1 + 0.35, m.z);
        glowSolids.push(ring);
        solids.push(new THREE.ConeGeometry(0.22, 0.4, 20, 1, true).rotateX(Math.PI).translate(m.x, y1 - 0.15, m.z));
      } else if (ic === 'ARM' && !D.animArms) {  // 台座 → 肩 → 肘 → 先（作業台の中心へ曲がる）。animArms＝map_devices.js が動くアームを作る
        const dx = bc[0] - m.x, dz = bc[1] - m.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
        const P0 = [m.x, 0.92, m.z], P1 = [m.x, 1.6, m.z], P2 = [m.x + ux * 0.6, 2.1, m.z + uz * 0.6], P3 = [m.x + ux * 1.0, 1.35, m.z + uz * 1.0];
        solids.push(new THREE.CylinderGeometry(0.24, 0.3, 0.16, 20).translate(m.x, 1.0, m.z));
        for (const [a, b, r] of [[P0, P1, 0.1], [P1, P2, 0.085], [P2, P3, 0.07]]) solids.push(tube(a, b, r));
        for (const [Pp, r] of [[P1, 0.15], [P2, 0.12]]) glowSolids.push(new THREE.SphereGeometry(r, 16, 10).translate(...Pp));
        lines.push(lineGeo([...P0, ...P1, ...P1, ...P2, ...P2, ...P3]));
        lines.push(lineGeo([...P3, P3[0] + uz * 0.12, P3[1] - 0.18, P3[2] - ux * 0.12, ...P3, P3[0] - uz * 0.12, P3[1] - 0.18, P3[2] + ux * 0.12]));
      } else if (ic === 'ARMOR') { // 部品：小さな結晶
        const geo = new THREE.IcosahedronGeometry(0.26, 0).scale(1, 0.6, 1.3).translate(m.x, 1.12, m.z);
        glowSolids.push(geo); edges(geo, 1);
      } else if (ic === 'LAMP') {  // 壁のランプ：小さな笠
        solids.push(new THREE.ConeGeometry(0.22, 0.28, 16, 1, true).translate(m.x + 0.25, m.y, m.z));
      } else if (ic === 'HOLO') {  // 壁の空中モニター：光る板
        const w = 1.1, h = 0.65, nx = m.x < 1 ? 1 : m.x > 6 ? -1 : 0;
        const geo = new THREE.PlaneGeometry(w, h).rotateY(nx ? nx * Math.PI / 2 : 0).translate(m.x + nx * 0.25, m.y, m.z);
        glowSolids.push(geo); edges(geo, 1);
      }
    }
    // HOLO は印にしないが形は出す（印は stage / device の物だけ）
    const mkMat = (base, k) => { const m = surfMat(C, H, base); this.furnMats.push([m, 'surf', k]); return m; };
    // 11/18 見た目：面は薄く（光る面＝窓・壁のモニターは魚眼で手前へ倒れて大きな板に見えるので特に薄く）。形は線で読ませる
    if (solids.length) { const geo = mergeGeometries(solids.map(q => q.index ? q.toNonIndexed() : q).map(q => { if (!q.attributes.normal) q.computeVertexNormals(); q.deleteAttribute('uv'); return q; })); g.add(new THREE.Mesh(geo, mkMat(0.045, D.solidK ?? 0.7))); }
    if (glowSolids.length) { const geo = mergeGeometries(glowSolids.map(q => q.index ? q.toNonIndexed() : q).map(q => { if (!q.attributes.normal) q.computeVertexNormals(); q.deleteAttribute('uv'); return q; })); g.add(new THREE.Mesh(geo, mkMat(0.05, D.glowK ?? 0.3))); }
    if (lines.length) { const geo = mergeGeometries(lines.map(q => { const pos = q.attributes.position; const n = new THREE.BufferGeometry(); n.setAttribute('position', pos); return n; })); const lm = lineMat(C, H); this.furnMats.push([lm, 'line', 1.15]); g.add(new THREE.LineSegments(geo, lm)); }
  }

  // 11/22 印が画面の上で重なったら押し合って離す（棒＝線を伸ばして元の機器とつなぐ）。当たりも見えている印の大きさに合わせる
  declutter(dt, camera) {
    const ms = this.marks.filter(m => m.icon.mesh.visible), W = innerWidth / 2, H = innerHeight / 2, gap = this.mount.declutterGap ?? 1.08;
    const V = THREE.Vector3, up = (this._dcUp ??= new V()), rt = (this._dcRt ??= new V());
    camera.updateMatrixWorld(); up.setFromMatrixColumn(camera.matrixWorld, 1).normalize(); rt.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    for (const m of ms) {
      const mesh = m.icon.mesh; mesh.updateWorldMatrix(true, false);
      m._w = (m._w ?? new V()).setFromMatrixPosition(mesh.matrixWorld);
      const hw = 0.5 * 1.62 * mesh.matrixWorld.getMaxScaleOnAxis();               // 印の板の高さの半分（世界の単位）
      const p = (this._dcP ??= new V()).copy(m._w).project(camera), q = (this._dcQ ??= new V()).copy(m._w).addScaledVector(up, hw).project(camera);
      m._s0 = [p.x * W, p.y * H]; m._s = [p.x * W, p.y * H];
      m._r = Math.max(22, Math.abs(q.y - p.y) * H * 1.0);                         // 画面の上の半径（px）。札まで含めた大きさ。小さくしても 22px は空ける
      m._k = hw / Math.max(1e-6, Math.abs(q.y - p.y) * H);                          // 1px あたりの世界の長さ
    }
    // 押し合い（選んだ印は動きにくく、ほかが避ける。重なりは上下に逃がしやすくする）
    for (let it = 0; it < 8; it++) for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
      const a = ms[i], b = ms[j], dx = b._s[0] - a._s[0], dy = b._s[1] - a._s[1], need = (a._r + b._r) * gap, d = Math.hypot(dx, dy);
      if (d >= need) continue;
      let nx = d > 0.5 ? dx / d : 0, ny = d > 0.5 ? dy / d : 1; ny *= 1.6; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
      const push = (need - d), wa = a.def.device === this.selId ? 0.15 : 0.5, wb = b.def.device === this.selId ? 0.15 : 0.5, sw = wa + wb;
      a._s[0] -= nx * push * wa / sw; a._s[1] -= ny * push * wa / sw; b._s[0] += nx * push * wb / sw; b._s[1] += ny * push * wb / sw;
    }
    const k = 1 - Math.pow(0.002, dt);
    for (const m of ms) {
      const ox = m._s[0] - m._s0[0], oy = m._s[1] - m._s0[1];
      m._dc = m._dc ?? [0, 0]; m._dc[0] += (ox - m._dc[0]) * k; m._dc[1] += (oy - m._dc[1]) * k;   // ゆっくり追う（ぶれない）
      const w = (this._dcW ??= new V()).copy(m._w).addScaledVector(rt, m._dc[0] * m._k).addScaledVector(up, m._dc[1] * m._k);
      const mesh = m.icon.mesh; mesh.position.copy(mesh.parent.worldToLocal(w));
      // 当たり：見えている印の大きさに合わせ、少し大きめ
      m.hit.position.copy(mesh.position); m.hit.scale.setScalar((this.mount.iconScale ?? 1) * (m.sk ?? 1) * (this.mount.hitScale ?? 1.2));
      if (m.dev) {   // 棒：機器の頭から、離した印の下の端へ。離れているほど濃く
        const q = m.stem.geometry.attributes.position, sc = (this.mount.iconScale ?? 1) * (m.sk ?? 1);
        q.setXYZ(0, m.dot.position.x, m.dot.position.y, m.dot.position.z); q.setXYZ(1, mesh.position.x, mesh.position.y - 0.62 * sc, mesh.position.z); q.needsUpdate = true;
        const far = Math.min(1, Math.hypot(m._dc[0], m._dc[1]) / 60);
        m.stemMat.opacity = Math.max(m.stemMat.opacity, m.icon.mat.opacity * (0.45 + 0.45 * far));
        m.dotMat.opacity = Math.max(m.dotMat.opacity, m.icon.mat.opacity * 0.6 * far);
      }
    }
  }

  // 11/21 家具の細部：カウンターの引き出しの線と取っ手・棚の段と載せた箱・有孔ボードの穴と工具
  buildFurnDetail(P, solids, glowSolids, lines, edges) {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const f of P.furniture || []) {
      if (f.kind === 'counter') {   // 長い向きに引き出しを並べる。見える側（部屋の内側）に線と取っ手
        const along = f.d > f.w, L = along ? f.d : f.w, n = Math.max(2, Math.round(L / 0.6)), face = along ? (f.x < 3.5 ? f.x + f.w / 2 + 0.005 : f.x - f.w / 2 - 0.005) : f.z + f.d / 2 + 0.005;
        const dl = [];
        for (let i = 0; i <= n; i++) { const t = -L / 2 + L * i / n; along ? dl.push(face, 0.05, f.z + t, face, f.h - 0.05, f.z + t) : dl.push(f.x + t, 0.05, face, f.x + t, f.h - 0.05, face); }
        const ym = f.h * 0.45; along ? dl.push(face, ym, f.z - L / 2, face, ym, f.z + L / 2) : dl.push(f.x - L / 2, ym, face, f.x + L / 2, ym, face);
        lines.push(lineGeo(dl));
        for (let i = 0; i < n; i++) { const t = -L / 2 + L * (i + 0.5) / n; for (const y of [f.h * 0.3, f.h * 0.72]) { const g = new THREE.BoxGeometry(along ? 0.03 : 0.22, 0.03, along ? 0.22 : 0.03); along ? g.translate(face, y, f.z + t) : g.translate(f.x + t, y, face); glowSolids.push(g); } }
        // 天板の上の小物（部品の箱など）
        for (let i = 0; i < n; i++) if (rnd() < 0.55) { const t = -L / 2 + L * (i + 0.3 + rnd() * 0.4) / n, s = 0.14 + rnd() * 0.14, g = new THREE.BoxGeometry(s, s * (0.6 + rnd()), s * 1.2);
          g.translate(along ? f.x : f.x + t, f.h + s * 0.4, along ? f.z + t : f.z); solids.push(g); edges(g, 30); }
      } else if (f.kind === 'shelf') {   // 枠と 5 段の板、段ごとに箱
        const x0 = f.x - f.w / 2, x1 = f.x + f.w / 2, z0 = f.z - f.d / 2, z1 = f.z + f.d / 2, post = 0.05;
        for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) solids.push(new THREE.BoxGeometry(post, f.h, post).translate(x, f.h / 2, z));
        for (let k = 0; k < 5; k++) { const y = 0.08 + k * (f.h - 0.1) / 4; const g = new THREE.BoxGeometry(f.w, 0.035, f.d).translate(f.x, y, f.z); solids.push(g); edges(g, 30);
          if (k < 4) for (let z = z0 + 0.12; z < z1 - 0.15;) { const s = 0.18 + rnd() * 0.2, h = 0.12 + rnd() * 0.22; if (rnd() < 0.8) { const b = new THREE.BoxGeometry(f.w * 0.8, h, s).translate(f.x, y + h / 2 + 0.02, z + s / 2); (rnd() < 0.15 ? glowSolids : solids).push(b); edges(b, 30); } z += s + 0.04; } }
      } else if (f.kind === 'pegs') {   // 有孔ボード：板・穴の点・掛けた工具（レンチ・ドライバー・ハンマー・ペンチ）
        const x = f.x + 0.03, z0 = f.z - f.d / 2, y0 = 1.0, h = f.h - 0.9, dl = [];
        const board = new THREE.BoxGeometry(0.03, h, f.d).translate(f.x, y0 + h / 2, f.z); solids.push(board); edges(board, 30);
        for (let zz = z0 + 0.1; zz < z0 + f.d; zz += 0.2) for (let yy = y0 + 0.1; yy < y0 + h; yy += 0.2) dl.push(x, yy, zz - 0.012, x, yy, zz + 0.012);
        let zz = z0 + 0.2;
        while (zz < z0 + f.d - 0.2) { const kind = Math.floor(rnd() * 4), top = y0 + h - 0.15 - rnd() * 0.25, len = 0.25 + rnd() * 0.3;
          if (kind === 0) dl.push(x + 0.02, top, zz, x + 0.02, top - len, zz, x + 0.02, top, zz - 0.05, x + 0.02, top, zz + 0.05);
          else if (kind === 1) { solids.push(new THREE.CylinderGeometry(0.025, 0.025, len * 0.45, 8).translate(x + 0.04, top - len * 0.22, zz)); dl.push(x + 0.04, top - len * 0.45, zz, x + 0.04, top - len, zz); }
          else if (kind === 2) { dl.push(x + 0.03, top, zz, x + 0.03, top - len, zz); solids.push(new THREE.BoxGeometry(0.06, 0.07, 0.16).translate(x + 0.04, top, zz)); }
          else dl.push(x + 0.02, top, zz - 0.04, x + 0.02, top - len, zz + 0.02, x + 0.02, top, zz + 0.04, x + 0.02, top - len, zz - 0.02);
          zz += 0.16 + rnd() * 0.14; }
        lines.push(lineGeo(dl));
      }
    }
  }

  // 11/21 置いてある物：kind ごとの形（床の位置 x,z・向き r 度・大きさ s）。面は solids、光る所は glowSolids、輪郭は edges
  buildProp(p, solids, glowSolids, lines, edges) {
    const parts = [], glow = [], dl = [], s = p.s ?? 1;
    const box = (w, h, d, x, y, z, gl = false) => (gl ? glow : parts).push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
    const rbox = (w, h, d, x, y, z, r = 0.04) => parts.push(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 3, h / 3, d / 3)).translate(x, y, z));
    const cyl = (r0, r1, h, x, y, z, seg = 14, gl = false) => (gl ? glow : parts).push(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z));
    const leg = (x, z, h, r = 0.02) => cyl(r, r, h, x, h / 2, z, 6);
    switch (p.kind) {
      case 'serverRack': {   // 縦長の箱・前に段の線・光る点の列
        rbox(0.62, 1.9, 0.8, 0, 0.95, 0, 0.03);
        for (let i = 0; i < 12; i++) { const y = 0.15 + i * 0.14; dl.push(-0.29, y, 0.405, 0.29, y, 0.405); box(0.04 + (i % 3) * 0.03, 0.02, 0.01, -0.2, y + 0.06, 0.41, true); box(0.02, 0.02, 0.01, 0.22, y + 0.06, 0.41, true); }
        break; }
      case 'printer': {      // 台＋枠の 3D プリンター（柱・梁・ノズル・造形台・作りかけの物）
        rbox(0.9, 0.72, 0.7, 0, 0.36, 0, 0.03);
        for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.25], [0.3, 0.25]]) box(0.035, 0.62, 0.035, x, 1.03, z);
        box(0.66, 0.04, 0.56, 0, 1.34, 0); box(0.62, 0.03, 0.04, 0, 1.18, 0); box(0.07, 0.1, 0.07, 0.05, 1.12, 0, true);
        box(0.5, 0.02, 0.45, 0, 0.78, 0); cyl(0.07, 0.1, 0.16, 0.05, 0.87, 0, 10, true);
        break; }
      case 'crates': {       // 板を打った木箱を積む（n 段）
        for (let i = 0; i < (p.n ?? 1); i++) { const w = 0.62 - i * 0.04, y = i * 0.5 + 0.24, rot = (i % 2 ? 0.12 : -0.05);
          parts.push(new THREE.BoxGeometry(w, 0.48, w).rotateY(rot).translate(0, y, 0));
          for (const yy of [-0.12, 0.12]) { const c = Math.cos(rot), sn = Math.sin(rot), a = w / 2 + 0.004; dl.push(-a * c + a * sn, y + yy, a * sn + a * c, a * c + a * sn, y + yy, -a * sn + a * c); } }
        break; }
      case 'plant': {        // 鉢と葉の塊
        cyl(0.17, 0.13, 0.36, 0, 0.18, 0, 14);
        for (const [x, y, z, r] of [[0, 0.62, 0, 0.26], [0.13, 0.5, 0.08, 0.18], [-0.12, 0.52, -0.07, 0.17], [0.02, 0.84, 0.04, 0.15]]) glow.push(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
        break; }
      case 'desk': {         // 製図机：傾いた天板・脚・ランプと紙
        for (const [x, z] of [[-0.62, -0.3], [0.62, -0.3], [-0.62, 0.3], [0.62, 0.3]]) leg(x, z, 0.74);
        parts.push(new THREE.BoxGeometry(1.4, 0.04, 0.72).rotateX(-0.22).translate(0, 0.82, 0));
        box(0.5, 0.005, 0.36, -0.2, 0.86, 0.02, true);
        dl.push(0.5, 0.82, -0.25, 0.5, 1.25, -0.25, 0.5, 1.25, -0.25, 0.35, 1.18, -0.05); cyl(0.02, 0.07, 0.08, 0.35, 1.14, -0.05, 10, true);
        break; }
      case 'chair': {        // 事務椅子：座・背・柱・5 本脚
        rbox(0.48, 0.07, 0.46, 0, 0.48, 0, 0.03); rbox(0.46, 0.5, 0.06, 0, 0.8, -0.22, 0.03); cyl(0.025, 0.025, 0.38, 0, 0.27, 0, 8);
        for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; dl.push(0, 0.06, 0, Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3); }
        break; }
      case 'rug': { const W = p.w ?? 2.4, Dd = p.d ?? 1.8, w = W / 2 - 0.1, d = Dd / 2 - 0.1; glow.push(new THREE.BoxGeometry(W, 0.01, Dd).translate(0, 0.012, 0)); dl.push(-w, 0.02, -d, w, 0.02, -d, w, 0.02, -d, w, 0.02, d, w, 0.02, d, -w, 0.02, d, -w, 0.02, d, -w, 0.02, -d); break; }
      case 'sofa': {         // 低いソファ：座・背・ひじ掛け・クッションの線
        rbox(1.9, 0.4, 0.85, 0, 0.2, 0, 0.08); rbox(1.9, 0.42, 0.2, 0, 0.6, -0.33, 0.07); rbox(0.2, 0.26, 0.85, -0.9, 0.53, 0, 0.06); rbox(0.2, 0.26, 0.85, 0.9, 0.53, 0, 0.06);
        dl.push(-0.27, 0.41, -0.2, -0.27, 0.41, 0.42, 0.27, 0.41, -0.2, 0.27, 0.41, 0.42);
        break; }
      case 'table': { rbox(1.0, 0.05, 0.55, 0, 0.4, 0, 0.02); for (const [x, z] of [[-0.42, -0.2], [0.42, -0.2], [-0.42, 0.2], [0.42, 0.2]]) leg(x, z, 0.38, 0.018); box(0.22, 0.012, 0.3, 0.2, 0.43, 0, true); cyl(0.04, 0.04, 0.1, -0.25, 0.47, 0.05, 10); break; }
      case 'armorStand': {   // 展示台：丸い台座・柱・胴・肩・頭・光る胸の円
        cyl(0.42, 0.46, 0.12, 0, 0.06, 0, 28); cyl(0.34, 0.34, 0.015, 0, 0.13, 0, 28, true); cyl(0.03, 0.03, 0.9, 0, 0.58, 0, 8);
        parts.push(new THREE.CapsuleGeometry(0.2, 0.35, 4, 12).scale(1, 1, 0.65).translate(0, 1.25, 0));
        for (const x of [-0.28, 0.28]) parts.push(new THREE.SphereGeometry(0.11, 12, 8).scale(1, 0.8, 1).translate(x, 1.47, 0));
        parts.push(new THREE.SphereGeometry(0.13, 14, 10).scale(1, 1.1, 1).translate(0, 1.72, 0));
        cyl(0.06, 0.06, 0.02, 0, 1.33, 0.13, 16, true);
        break; }
      case 'floorLamp': { cyl(0.18, 0.2, 0.03, 0, 0.015, 0, 18); cyl(0.015, 0.015, 1.55, 0, 0.8, 0, 6); cyl(0.12, 0.24, 0.26, 0, 1.6, 0, 18, true); break; }
      case 'cart': {         // 工具の台車：2 段・車輪・取っ手・載せた箱
        rbox(0.8, 0.06, 0.5, 0, 0.82, 0, 0.02); rbox(0.8, 0.06, 0.5, 0, 0.35, 0, 0.02);
        for (const [x, z] of [[-0.36, -0.21], [0.36, -0.21], [-0.36, 0.21], [0.36, 0.21]]) { box(0.03, 0.75, 0.03, x, 0.45, z); cyl(0.05, 0.05, 0.03, x, 0.05, z, 10); }
        dl.push(0.42, 0.85, -0.2, 0.52, 0.95, -0.2, 0.52, 0.95, -0.2, 0.52, 0.95, 0.2, 0.52, 0.95, 0.2, 0.42, 0.85, 0.2);
        box(0.3, 0.14, 0.2, -0.15, 0.92, 0); box(0.18, 0.08, 0.14, 0.2, 0.89, 0.05, true); box(0.4, 0.18, 0.3, 0, 0.47, 0);
        break; }
      case 'stool': {        // 丸椅子：座・3 本脚・足掛けの輪
        cyl(0.19, 0.19, 0.05, 0, 0.66, 0, 18);
        for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3, b = a + Math.PI * 2 / 3; dl.push(Math.cos(a) * 0.14, 0.64, Math.sin(a) * 0.14, Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22, Math.cos(a) * 0.19, 0.25, Math.sin(a) * 0.19, Math.cos(b) * 0.19, 0.25, Math.sin(b) * 0.19); }
        break; }
      case 'monitor': {      // カウンターの上のモニター（台・首・光る画面）
        const y0 = 0.9; box(0.24, 0.02, 0.18, 0, y0 + 0.01, 0); box(0.04, 0.28, 0.04, 0, y0 + 0.15, -0.04);
        box(0.72, 0.42, 0.04, 0, y0 + 0.45, 0); box(0.66, 0.36, 0.01, 0, y0 + 0.45, 0.025, true);
        break; }
      case 'toolbox': {      // 工具箱：段の引き出しと取っ手
        const y0 = 0.9; rbox(0.6, 0.42, 0.34, 0, y0 + 0.21, 0, 0.02); for (const y of [0.1, 0.2, 0.3]) { dl.push(-0.29, y0 + y, 0.175, 0.29, y0 + y, 0.175); box(0.16, 0.015, 0.01, 0, y0 + y - 0.04, 0.18, true); }
        dl.push(-0.2, y0 + 0.42, 0, -0.2, y0 + 0.5, 0, -0.2, y0 + 0.5, 0, 0.2, y0 + 0.5, 0, 0.2, y0 + 0.5, 0, 0.2, y0 + 0.42, 0);
        break; }
      case 'barrel': { cyl(0.3, 0.3, 0.88, 0, 0.44, 0, 20); for (const y of [0.2, 0.44, 0.68]) cyl(0.305, 0.305, 0.03, 0, y, 0, 20, true); break; }
      default: return;
    }
    const m = new THREE.Matrix4().makeTranslation(p.x, p.y ?? 0, p.z).multiply(new THREE.Matrix4().makeRotationY(-(p.r ?? 0) * Math.PI / 180)).multiply(new THREE.Matrix4().makeScale(s, s, s));
    for (const g of parts) { g.applyMatrix4(m); solids.push(g); edges(g, 35); }
    for (const g of glow) { g.applyMatrix4(m); glowSolids.push(g); edges(g, 35); }
    if (dl.length) lines.push(lineGeo(dl).applyMatrix4(m));
  }

  // ホイールの中に置く時の物の形：天井の機械＝光る輪、アーム＝関節の線、アーマー＝小さな光の結晶（どれも build で下から現れる）
  buildProps(g, C, H) {
    const pts = [], add = (...a) => pts.push(...a);
    const ring = (x, y, z, r, n = 48) => { for (let i = 0; i < n; i++) { const a0 = i * TAU / n, a1 = (i + 1) * TAU / n; add(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r); } };
    const bench = (this.plan.furniture || []).find(f => f.kind === 'bench'), bc = bench ? [bench.x, bench.z] : [this.center.x, this.center.y];
    for (const m of this.plan.markers || []) {
      const ic = m.icon || m.type;
      if (ic === 'MACHINE') {   // 天井から下がる機械：上下 2 つの輪と 4 本の柱
        ring(m.x, H * 0.95, m.z, 0.75); ring(m.x, H * 0.95 - 0.05, m.z, 0.62); ring(m.x, m.y - 0.2, m.z, 0.28);
        for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4; add(m.x + Math.cos(a) * 0.3, H * 0.95, m.z + Math.sin(a) * 0.3, m.x + Math.cos(a) * 0.26, m.y - 0.2, m.z + Math.sin(a) * 0.26); }
      } else if (ic === 'ARM') {  // 台座 → 肩 → 肘 → 先（作業台の中心へ向かって曲がる）
        const dx = bc[0] - m.x, dz = bc[1] - m.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
        const P0 = [m.x, 0.92, m.z], P1 = [m.x, 1.55, m.z], P2 = [m.x + ux * 0.55, 2.05, m.z + uz * 0.55], P3 = [m.x + ux * 0.95, 1.35, m.z + uz * 0.95];
        add(...P0, ...P1, ...P1, ...P2, ...P2, ...P3); ring(m.x, 0.94, m.z, 0.22, 24);
        for (const P of [P1, P2]) ring(P[0], P[1], P[2], 0.09, 12);
      } else if (ic === 'ARMOR') { // 小さな八面体
        const y = 1.1, r = 0.22, V = [[r, 0, 0], [-r, 0, 0], [0, r * 1.4, 0], [0, -r * 1.4, 0], [0, 0, r], [0, 0, -r]].map(([a, b, c]) => [m.x + a, y + b, m.z + c]);
        for (const [i, j] of [[0, 2], [1, 2], [4, 2], [5, 2], [0, 3], [1, 3], [4, 3], [5, 3], [0, 4], [4, 1], [1, 5], [5, 0]]) add(...V[i], ...V[j]);
      }
    }
    const mat = lineMat(C, H); this.furnMats.push([mat, 'line', 1.0]);
    g.add(new THREE.LineSegments(lineGeo(pts), mat));
  }

  // 投影機を置く所（cm）。工房の作業台の上など。map_overlay.js が stage の寸法から決める
  setAnchor(v) { if (!this.pj || !v) return; this.anchor.copy(v); this.projG.position.copy(v); }

  roomAt(x, z) {
    for (const r of this.plan.rooms) {
      let inside = false; const p = r.poly;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
      }
      if (inside) return r.id;
    }
    return null;
  }

  // ---- 外から呼ぶ ----
  setOpen(o) {
    if (o === this.want) return;
    this.want = o;
    if (o) this.root.visible = true; else { this.focusRoom(null); this.hover = null; this.dwell = 0; }
    this.sfx?.play?.(o ? 'detail' : 'close');
    this.onOpen?.(o);
  }
  toggle() { this.setOpen(!this.want); }
  dim() { return ease(this.p); }
  setSensor(id, d) { this.sensors[id] = { ...this.sensors[id], ...d }; }
  rotate(deg) { this.userYaw += THREE.MathUtils.degToRad(deg); }
  zoomBy(k) { this.userZoom = Math.min(1.6, Math.max(0.7, this.userZoom * k)); }
  focusRoom(id) {
    const r = id ? this.rooms.find(r => r.def.id === id) : null;
    if ((r?.def.id ?? null) === (this.focus?.def.id ?? null)) return;
    this.focus = r;
    if (r) this.sfx?.play?.('focus');
    this.onFocus?.(r?.def.id ?? null);
  }
  isOn(m) { return !!(m.dev && this.devices?.state?.[m.dev.id]); }
  // 印の今の状態（文字）と明るさ（0〜1）
  stateOf(m) {
    if (m.dev && this.devText) return this.devText(m.dev.id);
    if (m.dev) return this.isOn(m) ? 'ON' : 'OFF';
    if (m.def.stage) return this.stageState?.(m.def.stage) || 'READY';
    return { CAM: 'REC', VIEW: 'TRACKING', HOLO: 'LIVE' }[m.def.type] || 'IDLE';
  }
  levelOf(state) { return { ON: 1, ACTIVE: 1, REC: 0.8, LIVE: 0.75, TRACKING: 0.9, READY: 0.75, OFF: 0.35 }[state] ?? 0.45; }
  pickable(m) { return !!(m.dev || m.def.stage); }

  // 画面の点（ndc）から、指している物を探す
  pointer(ndc, camera) {
    if (!ndc || this.p < 0.95) { this.hover = null; return null; }
    this._ray.setFromCamera(ndc, camera);
    const hits = this._ray.intersectObjects(this.hitList, false);
    let h = null;
    // 11/22 当たりが重なった時は、手（光線）にいちばん近い印を選ぶ。今指している印は少し粘る（手のぶれで切り替わらない）
    const cand = [];
    for (const it of hits) if (it.object.userData.mark) { const m = this.marks.find(x => x.def.id === it.object.userData.mark); if (m && !cand.includes(m)) cand.push(m); }
    if (cand.length) {
      const cw = (this._pc ??= new THREE.Vector3());
      let best = null, bd = Infinity;
      for (const m of cand) { m.icon.mesh.getWorldPosition(cw); let d = this._ray.ray.distanceToPoint(cw); if (this.hover?.kind === 'mark' && this.hover.m === m) d *= 0.7; if (d < bd) { bd = d; best = m; } }
      h = { kind: 'mark', m: best };
    } else for (const it of hits) if (it.object.userData.room) { h = { kind: 'room', r: this.rooms.find(r => r.def.id === it.object.userData.room) }; break; }
    const key = (o) => o ? o.kind + (o.m?.def.id || o.r?.def.id) : '';
    if (key(h) !== key(this.hover)) { this.dwell = 0; if (h?.kind === 'mark') this.sfx?.play?.('tick'); }
    this.hover = h;
    return h;
  }
  pick() {
    const h = this.hover;
    this.dwell = 0;
    if (!h) { this.focusRoom(null); return null; }
    if (h.kind === 'mark') {
      if (h.m.dev) { this.sfx?.play?.('lock'); this.onPickDevice?.(h.m.dev, h.m.def); }
      else if (h.m.def.stage) { this.sfx?.play?.('lock'); this.onPickStage?.(h.m.def.stage, h.m.def); }
      else this.focusRoom(h.m.room);
      return h;
    }
    this.focusRoom(this.focus?.def.id === h.r.def.id ? null : h.r.def.id);
    return h;
  }
  progress() { return this.hover?.kind === 'mark' && this.pickable(this.hover.m) ? clamp01(this.dwell / this.view.dwellSec) : 0; }

  // 手（cm、画面の面）：1 本目の手で指す。dwellSec 止める or グー＝決める。両手のひらを closeHoldSec＝閉じる
  handUpdate(dt, hands, camera, g = {}) {
    if (!this.want) { this._palms = 0; return; }
    const hs = hands || [];
    if (hs.length >= 2 && hs.every(h => h.open && !h.fist)) {
      this._palms = (this._palms || 0) + dt;
      if (this._palms > (g.closeHoldSec ?? 0.8)) { this._palms = 0; this.setOpen(false); }
      return;
    }
    this._palms = 0;
    const h = hs[0];
    if (!h) { this.pointer(null, camera); this._fist = false; return; }
    const ndc = this._v.set(h.x, h.y, 0).project(camera);
    const hit = this.pointer({ x: ndc.x, y: ndc.y }, camera);
    if (h.fist && !this._fist && hit) this.pick();
    this._fist = !!h.fist;
    // 1 秒止めて決めるのは、選べる印だけ（部屋はグーで寄る。止めているだけで寄ったり戻ったりしないように）
    if (hit?.kind === 'mark' && this.pickable(hit.m) && !h.fist) { this.dwell += dt; if (this.dwell >= this.view.dwellSec) this.pick(); }
  }

  // ---- 毎フレーム ----
  update(dt, t, camera) {
    const v = this.view;
    // freezeP：撮影・確かめ用に開き具合を止める（map.html?p=0.4）
    this.p = this.freezeP != null ? this.freezeP : clamp01(this.p + (this.want ? 1 : -1) * dt / (this.want ? v.openSec : v.openSec * 0.6));
    if (this.p <= 0 && !this.want) { this.root.visible = false; if (this.projG) this.projG.visible = false; return; }
    this.root.visible = true;
    // 投影機モード：前半で投影機が立ち上がり光が伸びる → 後半で地図が浮かび上がる
    const PJ = this.pj ? 0.3 : (this.mount?.lead ?? 0);   // mount：前半は粒子が集まる時間（線は後から現れる）
    const e = clamp01((this.p - PJ) / (1 - PJ));
    if (this.pj) this.updateProjector(dt, t, this.p, e);
    this.updateGlitch(t, e);
    this.e = e;
    if (this.mount) this.tilt.rotation.x = Math.PI / 2 + this.userPitch;
    const ph = (a, b) => ease((e - a) / (b - a));
    const pBase = ph(0, 0.3), pGrid = ph(0.08, 0.55), pWall = ph(0.28, 0.78), pFurn = ph(0.5, 0.88), pMark = ph(0.6, 1), pHud = ph(0.7, 1);
    const flick = (e < 1 ? 0.82 + 0.18 * Math.sin(t * 61) * Math.sin(t * 23) : 1) * (1 - 0.35 * HOLO_U.uGK.value);

    // 向き・寄り
    this.yaw.rotation.y = THREE.MathUtils.degToRad(v.yawDeg + v.swayDeg * Math.sin(t * 0.13)) + this.userYaw - (1 - e) * 0.6;
    if (this.mount) {   // ホイールの真ん中から、下（奥）からせり上がる
      const M = this.mount, rise = ease(Math.min(1, this.p / (M.riseEnd ?? 0.6)));   // せり上がりは粒子と同時に始まる
      this.root.position.set(0, 0, lerp(M.fromZ ?? -0.35, M.toZ ?? 0.06, rise) + Math.sin(t * 0.7) * 0.008);
      this.root.scale.setScalar(lerp(0.55, 1, rise));
    } else if (this.pj) {   // 投影機の上へ、光に乗って下から浮かび上がる
      const rise = ease(e);
      this.root.position.set(this.anchor.x, this.anchor.y + this.pj.liftCm * lerp(0.35, 1, rise) + Math.sin(t * 0.6) * 0.4, this.anchor.z);
      this.root.scale.setScalar(lerp(0.35, 1, rise));
    } else this.root.position.y = v.atCm[1] + Math.sin(t * 0.6) * 0.25 - (1 - pBase) * 3;
    this.focusK = lerp(this.focusK, this.focus ? 1 : 0, 1 - Math.pow(0.02, dt));
    const fc = this.focus ? this.focus.c : (this._lastFocusC || this.center);
    if (this.focus) this._lastFocusC = this.focus.c;
    const S = this.scale * this.userZoom * lerp(1, v.focusZoom, this.focusK) * lerp(0.85, 1, pBase);
    this.zoom.scale.setScalar(S);
    this.zoom.position.set(-(fc.x - this.center.x) * S * this.focusK, 0, -(fc.y - this.center.y) * S * this.focusK);

    // 材質
    const scanY = ((t * 0.22) % 1.6) - 0.3;
    this.floorMat.uniforms.uTime.value = t;
    this.floorMat.uniforms.uReveal.value = pGrid * this.maxR * 1.05;
    this.floorMat.uniforms.uAlpha.value = flick * (1 - 0.35 * this.focusK) * (this.roomFloor ? 0.55 : 1);
    if (this.roomFloor) this.roomFloor.material.opacity = 0.07 * pGrid * flick;
    this.wallMat.uniforms.uTime.value = t; this.wallMat.uniforms.uScan.value = scanY;
    for (const [m, kind, k] of this.furnMats) { if (kind === 'surf') m.uniforms.uTime.value = t; m.uniforms.uScan.value = scanY; m.uniforms.uBuild.value = pFurn; m.uniforms.uAlpha.value = k * flick; }
    this.wallMat.uniforms.uBuild.value = pWall; this.wallMat.uniforms.uAlpha.value = flick;
    if (this.wallSides && camera) {   // 見る人の側の壁は透かす（壁の外向き・壁→目の向きが同じ側なら手前の壁）
      this.planG.updateWorldMatrix(true, false);
      for (const w of this.wallSides) {
        const n = this._fa.set(w.n[0], 0, w.n[1]).transformDirection(this.planG.matrixWorld);
        const c = this.planG.localToWorld(fishJS(w.c[0], 0.3, w.c[1], this._fb));
        const front = n.dot(c.sub(camera.position).negate().normalize());
        w.a = lerp(w.a, front > 0.05 ? 0.06 : 1, 1 - Math.pow(0.004, dt));
        for (const m of [w.sm, w.lm]) { m.uniforms.uScan.value = scanY; m.uniforms.uBuild.value = pWall; m.uniforms.uAlpha.value = flick * w.a * (m === w.sm ? 0.9 : 1.1) * (this.mount?.diorama?.wallK ?? 1); }
        w.sm.uniforms.uTime.value = t;
      }
    }
    this.wallLineMat.uniforms.uBuild.value = pWall; this.wallLineMat.uniforms.uScan.value = scanY; this.wallLineMat.uniforms.uAlpha.value = flick;
    this.winMat.uniforms.uBuild.value = pWall; this.winMat.uniforms.uAlpha.value = 1.3 * flick;
    const baseK = this.pj ? 0.35 : 1;   // 投影機がある時は、地図の下の輪は控えめに
    this.baseMat.opacity = 0.5 * pBase * baseK; this.baseMatDim.opacity = 0.22 * pBase * baseK;
    this.tickRing.rotation.y = t * 0.05; this.arcs.rotation.y = -t * 0.18;
    this.base.scale.setScalar(lerp(0.4, 1, pBase));
    this.dustMat.opacity = 0.6 * pGrid;
    const dp = this.dustPts.geometry.attributes.position;
    for (let i = 0; i < this.dust.length; i++) { let y = dp.getY(i) + this.dust[i] * dt; if (y > this.H * 1.4) y = 0; dp.setY(i, y); }
    dp.needsUpdate = true;

    // 見る人の方を向かせる回転（カメラは回っていない＝世界の向きをゼロに）
    const face = (obj) => { obj.parent.getWorldQuaternion(this._q); obj.quaternion.copy(this._q.invert()); };
    if (this.floorLabels) for (const L of this.floorLabels) { L.cp.mesh.position.copy(fishJS(L.x, L.y, L.z, this._fa)); face(L.cp.mesh); L.cp.mat.opacity = ease((e - 0.45) / 0.3) * 0.9 * flick; L.cp.mesh.visible = L.cp.mat.opacity > 0.01; }

    // 仮の温湿度（ゆっくりゆらぐ）
    if (this.mockSensors) for (const r of this.rooms) {
      const s = this.sensors[r.def.id], s0 = r.def.sensor; if (!s0 || s.temp == null) continue;
      s.temp = s0.temp + Math.sin(t * 0.07 + r.i * 1.7) * 0.4; s.hum = Math.round(s0.hum + Math.sin(t * 0.05 + r.i) * 2);
    }

    // 部屋
    for (const r of this.rooms) {
      const hot = (this.hover?.kind === 'room' && this.hover.r === r) ? 1 : 0, foc = this.focus === r ? 1 : 0;
      r.hot = lerp(r.hot, Math.max(hot * 0.6, foc), 1 - Math.pow(0.001, dt));
      const other = this.focus && !foc ? 0.35 : 1;
      r.fill.material.opacity = (0.025 + 0.11 * r.hot) * pWall;
      r.fill.material.color.set(hot && !foc ? this.accent : this.color);
      r.edge.material.opacity = (0.25 + 0.6 * r.hot) * pGrid * other;
      r.stem.material.opacity = 0.25 * pHud * other;
      const la = ease((e - 0.72 - r.i * 0.025) / 0.2) * other;
      r.label.mat.opacity = la; r.label.mesh.visible = la > 0.01;
      face(r.label.mesh);
      const s = this.sensors[r.def.id];
      const tx = s.temp != null ? `${s.temp.toFixed(1)}°C  ${Math.round(s.hum)}%` : (r.def.sub || '');
      r.label.draw(r.def.label + tx + (foc ? 'f' : '') + (hot ? 'h' : ''), (c, w, h) => this.drawRoomLabel(c, w, h, r.def.label, tx, foc || hot));
    }

    // 機器の印
    const fid = this.focus?.def.id;
    for (const m of this.marks) {
      const state = this.stateOf(m), sel = !!(this.selId && m.def.device === this.selId), hot = (this.hover?.kind === 'mark' && this.hover.m === m) || sel ? 1 : 0;
      const devOn = m.dev && this.devOn ? this.devOn(m.dev.id) : null;
      const on = devOn ?? (state === 'ON' || state === 'ACTIVE') ? 1 : 0;
      m.on = lerp(m.on, devOn != null ? (devOn ? 1 : 0.35) : this.levelOf(state), 1 - Math.pow(0.001, dt)); m.hot = lerp(m.hot, hot, 1 - Math.pow(0.0001, dt));
      const a = ease((e - 0.6 - m.i * 0.03) / 0.25) * (fid && m.room !== fid ? 0.3 : 1);
      const lvl = m.on;
      m.ringMat.opacity = a * (0.35 + 0.5 * lvl); m.ringMat.color.set(hot ? this.accent : this.color);
      m.ring.scale.setScalar(1 + 0.25 * m.hot + (on ? 0.08 * Math.sin(t * 3 + m.i) : 0));
      m.stemMat.opacity = a * (this.mount ? 0.6 + 0.4 * m.hot : 0.35) * lvl; m.stemMat.color.set(hot ? this.accent : this.color);
      m.dotMat.opacity = a * lvl; m.dotMat.color.set(hot ? this.accent : this.color);
      const pr = hot ? this.progress() : 0;
      m.progMat.opacity = a * (pr > 0 ? 0.95 : 0);
      if (pr > 0 && Math.abs(pr - (m._pr ?? -1)) > 0.03) { m._pr = pr; m.prog.geometry.dispose(); m.prog.geometry = new THREE.RingGeometry(0.3, 0.36, 64, 1, Math.PI / 2, Math.max(0.001, pr * TAU)).rotateX(-Math.PI / 2).translate(0, 0.04, 0); }
      // 11/21 選んでいる時は、選んだ印を大きく・ほかは小さく薄く（回った後に印が重なっても読める）
      const so = this.mount?.solidIcons && this.selId ? (sel ? 1.15 : 0.72) : 1;
      m.sk = lerp(m.sk ?? 1, so, 1 - Math.pow(0.002, dt));
      m.icon.mesh.scale.setScalar((this.mount?.iconScale ?? 1) * m.sk);
      m.icon.mat.opacity = a * (this.mount?.solidIcons && this.selId && !sel ? 0.75 : 1); m.icon.mesh.visible = a > 0.01;
      m.icon.mesh.renderOrder = sel ? 48 : 40;
      m.icon.mesh.position.set(m.off.x, m.iconY + 0.15 * m.hot + Math.sin(t * 1.3 + m.i) * 0.04, m.off.y);
      if (this.dio) {   // 魚眼に合わせて置く（足元・物の頭・アイコン）。床の輪と縦の線は出さない（地図の線と重なる）
        const b = fishJS(m.def.x, 0, m.def.z, this._fa); m.grp.position.copy(b);
        m.icon.mesh.position.copy(fishJS(m.def.x, m.iconY + 0.15 * m.hot + Math.sin(t * 1.3 + m.i) * 0.04, m.def.z, this._fb)).sub(b);
        m.hit.position.copy(m.icon.mesh.position);
        m.dot.position.copy(fishJS(m.def.x, m.def.y ?? 1, m.def.z, this._fb)).sub(b);
        m.ringMat.opacity = 0; m.stemMat.opacity = 0;
        if (m.dev) {   // 札から機器へ下りる細い線
          const sp = m.stem.geometry.attributes.position;
          if (sp.count !== 2) { m.stem.geometry.dispose(); m.stem.geometry = lineGeo([0, 0, 0, 0, 1, 0]); }
          const q = m.stem.geometry.attributes.position; q.setXYZ(0, m.dot.position.x, m.dot.position.y, m.dot.position.z); q.setXYZ(1, m.icon.mesh.position.x, m.icon.mesh.position.y - 0.55 * (this.mount.iconScale ?? 1), m.icon.mesh.position.z); q.needsUpdate = true;
          m.stemMat.opacity = a * (0.35 + 0.5 * m.hot); m.dotMat.opacity = a * (0.4 + 0.6 * m.hot) * lvl;
        }
      }
      face(m.icon.mesh);
      const name = m.def.label || (m.dev ? m.dev.code : m.def.type), icon = m.def.icon || (m.dev ? m.dev.code : m.def.type);
      m.icon.draw(`${name}${state}${hot}${on}`, (c, w, h) => this.drawIconBadge(c, w, h, name, state, lvl > 0.6, !!hot, icon, m.dev ? !!on : null));
    }
    if (this.dio && this.mount?.declutter !== false && camera) this.declutter(dt, camera);

    // 名前の札（ホイールの中）：指している印の上に出す
    if (this.tag) {
      const hm = this.hover?.kind === 'mark' ? this.hover.m : null;
      if (hm && this.tag.mesh.parent !== hm.grp) { hm.grp.add(this.tag.mesh); }
      this.tagK = lerp(this.tagK, hm ? 1 : 0, 1 - Math.pow(0.0005, dt));
      if (this.tag.mesh.parent) {
        const m = hm || this._tagM; this._tagM = m;
        if (m) {
          const sc = this.mount.iconScale ?? 1;
          if (this.dio) this.tag.mesh.position.copy(m.icon.mesh.position).add(this._fb.set(0, 1.35 * sc, 0)); else this.tag.mesh.position.set(m.off.x, m.iconY + 1.25 * sc, m.off.y);
          this.tag.mesh.scale.setScalar(sc);
          this.tag.mat.opacity = this.tagK * e; this.tag.mesh.visible = this.tagK > 0.01;
          face(this.tag.mesh);
          const name = m.def.label || (m.dev ? m.dev.code : m.def.type), st = this.stateOf(m);
          this.tag.draw(name + st + this.progress().toFixed(1), (c, w, h) => {
            c.fillStyle = rgba('#02080c', 0.7); c.fillRect(0, h * 0.12, w, h * 0.76);
            c.strokeStyle = rgba(this.accent, 0.9); c.lineWidth = 3; c.strokeRect(1.5, h * 0.12, w - 3, h * 0.76);
            glowText(c, name, w * 0.06, h * 0.4, font('label', h * 0.34), '#eafcff', hex(this.color), 'left', 4);
            glowText(c, st, w * 0.94, h * 0.4, font('mono', h * 0.24), rgba(this.accent, 1), hex(this.accent), 'right', 2);
            const pr = this.progress(); c.fillStyle = rgba(this.accent, 0.9); c.fillRect(w * 0.06, h * 0.68, (w * 0.88) * pr, h * 0.06);
            c.fillStyle = rgba(this.color, 0.25); c.fillRect(w * 0.06 + w * 0.88 * pr, h * 0.68, w * 0.88 * (1 - pr), h * 0.06);
          });
        }
      }
    }

    // HUD の板
    const pa = pHud * flick;
    this.panel.mat.opacity = pa; this.panel.mesh.visible = pa > 0.01;
    // 要約の行：選べる物の数・動いている物・部屋の明かり（stage の machine/lamp）・温湿度（あれば）
    const picks = this.marks.filter(m => this.pickable(m)), states = picks.map(m => this.stateOf(m));
    const active = states.filter(s => s === 'ON' || s === 'ACTIVE').length;
    const ts = Object.values(this.sensors).filter(s => s.temp != null);
    const rows = [['OBJECTS', `${picks.length}`, 1], ['ACTIVE', `${active}/${picks.length}`, picks.length ? active / picks.length : 0]];
    const light = this.marks.find(m => m.def.stage === 'machine' || m.def.stage === 'lamp');
    if (light) { const st = this.stateOf(light); rows.push(['ROOM LIGHT', st === 'OFF' ? 'OFF' : 'ON', st === 'OFF' ? 0.1 : 1]); }
    if (ts.length) { const avgT = ts.reduce((a, s) => a + s.temp, 0) / ts.length; rows.push(['AVG TEMP', `${avgT.toFixed(1)}°C`, (avgT - 15) / 15]); }
    const clock = new Date(); const hh = String(clock.getHours()).padStart(2, '0'), mm = String(clock.getMinutes()).padStart(2, '0');
    this.panel.draw(JSON.stringify(rows) + hh + mm, (c, w, h) => this.drawPanel(c, w, h, rows.slice(0, 3), `${hh}:${mm}`));
    const sa = pHud * this.focusK;
    this.side.mat.opacity = sa; this.side.mesh.visible = sa > 0.01;
    if (this.focus || this._lastFocus) {
      const r = this.focus || this._lastFocus; this._lastFocus = r;
      const s = this.sensors[r.def.id], ms = this.marks.filter(m => m.room === r.def.id && m.def.type !== 'VIEW');
      this.side.draw(`${r.def.id}${s.temp?.toFixed(1)}${s.hum}${ms.map(m => this.stateOf(m)).join('')}`, (c, w, h) => this.drawSide(c, w, h, r, s, ms));
    }
  }

  // 画面のグリッチ：ときどき横の帯が走る。組み上がりの途中は多め
  updateGlitch(t, e) {
    const H = innerHeight * Math.min(devicePixelRatio || 1, 2);
    if (!(t < this._gEnd) && t > (this._gNext ?? 0)) {
      this._gEnd = t + 0.06 + Math.random() * 0.12; this._gY = Math.random() * H;
      this._gNext = t + (e < 1 ? 0.15 + Math.random() * 0.5 : 2 + Math.random() * 4);
    }
    const on = t < this._gEnd;
    HOLO_U.uGY.value = on ? this._gY + (Math.random() - 0.5) * 20 : -999;
    HOLO_U.uGK.value = on ? 0.6 + Math.random() * 0.4 : 0;
    HOLO_U.uSS.value = this.pj ? 0.85 : 0.6;
  }

  updateProjector(dt, t, p, e) {
    const pEmit = ease(p / 0.18), pBeam = ease((p - 0.1) / 0.3);
    this.projG.visible = p > 0.001;
    const C = this.color, hum = 0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 2.3);
    // 輪：内から外へ順に広がって点く。交互に逆へ回る
    const ring = (o, i, k, spin) => { const q = ease((p - i * 0.03) / 0.14); o.scale.setScalar(lerp(0.3, 1, q)); o.rotation.y += spin * dt * (1 + 3 * (1 - q)); o.traverse(m => { if (m.material) m.material.opacity = k * q * hum; }); };
    for (const it of this.pjMats) { const q = ease((p - it.phase) / 0.14); it.mesh.material.opacity = it.k * q * hum; it.mesh.scale.setScalar(lerp(0.3, 1, q)); }
    ring(this.pjRingB, 1, 0.75, 0.7); ring(this.pjRingC, 2, 0.45, -0.25); ring(this.pjRingD, 3, 0.5, 0.06); ring(this.pjRingD2, 3, 0.6, 0); ring(this.pjRingE, 4, 0.3, -0.12);
    // 芯：点火の瞬間に強く光ってから落ち着く
    const ign = Math.exp(-Math.max(0, p - 0.06) * 30) * (p > 0.06 ? 1 : 0);
    this.core.material.opacity = pEmit * (0.9 + 0.1 * Math.sin(t * 13)); this.core.scale.setScalar(10 + 6 * ign + 1.2 * Math.sin(t * 5));
    this.coreHalo.material.opacity = pEmit * (0.45 + 0.6 * ign);
    // 光の円すいと筋：下から伸びる。地図が出そろうと少し落ち着く
    const settle = lerp(1, 0.7, ease((e - 0.8) / 0.2));
    for (const c of this.cones) { c.m.uniforms.uGrow.value = pBeam; c.m.uniforms.uK.value = c.k * pBeam * settle * hum; c.m.uniforms.uTime.value = t; }
    this.rayMat.uniforms.uGrow.value = pBeam; this.rayMat.uniforms.uK.value = 0.55 * pBeam * settle; this.rayMat.uniforms.uTime.value = t;
  }

  // ---- 板に描く ----
  drawRoomLabel(c, w, h, name, tx, hot) {
    const C = this.color, A = this.accent;
    c.fillStyle = rgba('#02080c', 0.55); c.fillRect(w * 0.08, h * 0.08, w * 0.84, h * 0.84);
    c.strokeStyle = rgba(hot ? A : C, hot ? 0.9 : 0.45); c.lineWidth = 2;
    const L = 22, x0 = w * 0.08, y0 = h * 0.08, x1 = w * 0.92, y1 = h * 0.92;
    c.beginPath(); c.moveTo(x0, y0 + L); c.lineTo(x0, y0); c.lineTo(x0 + L, y0); c.moveTo(x1 - L, y1); c.lineTo(x1, y1); c.lineTo(x1, y1 - L); c.stroke();
    glowText(c, name, w / 2, h * 0.36, font('label', h * 0.3), '#eafcff', hex(C), 'center', h * 0.06);
    glowText(c, tx, w / 2, h * 0.68, font('mono', h * (tx.length > 16 ? 0.15 : 0.2)), rgba(C, 0.95), hex(C), 'center', 2);
  }
  drawIconBadge(c, w, h, name, state, on, hot, icon = name, power = null) {
    if (this.dio && this.mount?.solidIcons) return this.drawPin(c, w, h, name, state, on, hot, icon, power);
    const C = hot ? this.accent : this.color, r = w * 0.36, cx = w / 2, cy = this.mount ? h / 2 : w / 2;
    c.save();
    c.fillStyle = this.mount ? rgba(C, hot ? 0.28 : 0.1) : rgba('#02080c', 0.6); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
    c.strokeStyle = rgba(C, on || this.mount ? 0.95 : 0.45); c.lineWidth = this.mount ? 6 : 3; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
    c.strokeStyle = rgba(C, 0.35); c.lineWidth = 1.5; c.setLineDash([4, 6]); c.beginPath(); c.arc(cx, cy, r + 9, 0, TAU); c.stroke(); c.setLineDash([]);
    c.shadowColor = hex(C); c.shadowBlur = on ? 16 : 4;
    drawIcon(c, ICON[icon] ? icon : 'DETAIL', cx, cy, r * 1.15, on ? '#f2fdff' : rgba(C, 0.75), 1.7, on ? 0.25 : 0.08);
    c.restore();
    if (power != null) { c.fillStyle = power ? (hot ? hex(this.accent) : '#59ffb0') : '#56656c'; c.beginPath(); c.arc(cx + r * 0.72, cy - r * 0.72, r * 0.14, 0, TAU); c.fill(); }   // 電源の点
    if (this.mount && !this.dio) return;
    glowText(c, name, cx, h * 0.83, font('label', h * 0.12), on ? '#eafcff' : rgba(C, 0.8), hex(C), 'center', 3);
    glowText(c, state, cx, h * 0.95, font('mono', h * 0.085), rgba(C, on ? 1 : 0.6), hex(C), 'center', 2);
  }
  // 11/21 地図の印（見やすい形）：暗い円の下地・太い縁・白いアイコン・下に名前と値の札
  drawPin(c, w, h, name, state, on, hot, icon, power) {
    const C = hot ? this.accent : this.color, cx = w / 2, cy = h * 0.36, r = w * 0.34;
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 10;
    c.fillStyle = hot ? 'rgba(48,14,6,0.94)' : 'rgba(3,16,24,0.92)'; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = rgba(C, 1); c.lineWidth = hot ? 9 : 6; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
    if (hot) { c.strokeStyle = rgba(C, 0.5); c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, r + 10, 0, TAU); c.stroke(); }
    c.shadowColor = hex(C); c.shadowBlur = 8;
    drawIcon(c, ICON[icon] ? icon : 'DETAIL', cx, cy, r * 1.05, on || hot ? '#ffffff' : '#a9c6d0', 2.2, 0.12);
    c.restore();
    if (power != null) { c.fillStyle = power ? (hot ? hex(this.accent) : '#59ffb0') : '#56656c'; c.strokeStyle = '#02080c'; c.lineWidth = 3; c.beginPath(); c.arc(cx + r * 0.74, cy - r * 0.74, r * 0.18, 0, TAU); c.fill(); c.stroke(); }
    // 名前と値の札（暗い地に白い文字）
    const ty = h * 0.72, th = h * 0.25, tw = w * 0.96;
    c.fillStyle = hot ? 'rgba(48,14,6,0.92)' : 'rgba(2,10,16,0.88)'; c.fillRect(cx - tw / 2, ty, tw, th);
    c.fillStyle = rgba(C, 1); c.fillRect(cx - tw / 2, ty, tw, 4);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = font('label', h * 0.125); c.fillText(name, cx, ty + th * 0.36);
    c.fillStyle = hot ? '#ffc3b0' : rgba(this.color, 1); c.font = font('mono', h * 0.1); c.fillText(state, cx, ty + th * 0.77);
  }
  drawPanel(c, w, h, rows, time) {
    const C = this.color, u = h / 10;
    c.strokeStyle = rgba(C, 0.5); c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, u * 0.4); c.lineTo(w * 0.6, u * 0.4); c.moveTo(0, u * 0.4); c.lineTo(0, u * 2.2); c.stroke();
    glowText(c, `${this.plan.name || 'RESIDENCE'}  MAP`, u * 0.6, u * 1.5, font('label', u * 1.25), '#eafcff', hex(C), 'left', u * 0.25);
    const R = this.plan.rooms, W = Math.max(...R.flatMap(r => r.poly.map(p => p[0]))), D = Math.max(...R.flatMap(r => r.poly.map(p => p[1])));
    glowText(c, `${this.plan.subtitle || 'FLOOR ' + (this.plan.floor || '01')}  ·  ${W.toFixed(1)}×${D.toFixed(1)} M  ·  ${time}`, u * 0.6, u * 3.0, font('mono', u * 0.75), rgba(C, 0.85), hex(C), 'left', 1);
    const row = (y, k, val, frac) => {
      glowText(c, k, u * 0.6, y, font('mono', u * 0.7), rgba(C, 0.7), hex(C), 'left', 1);
      glowText(c, val, w * 0.95, y, font('label', u * 1.0), '#eafcff', hex(C), 'right', 2);
      const bx = u * 0.6, bw = w * 0.95 - bx, n = 24;
      for (let i = 0; i < n; i++) { c.fillStyle = rgba(C, i / n < frac ? 0.85 : 0.15); c.fillRect(bx + i * bw / n, y + u * 0.55, bw / n - 3, u * 0.28); }
    };
    rows.forEach(([k, val, frac], i) => row(u * (4.7 + i * 1.9), k, val, frac));
  }
  drawSide(c, w, h, r, s, ms) {
    const C = this.color, A = this.accent, u = h / 16;
    c.fillStyle = rgba('#02080c', 0.5); c.fillRect(0, 0, w, h);
    c.strokeStyle = rgba(C, 0.5); c.lineWidth = 2; c.strokeRect(1, 1, w - 2, h - 2);
    c.fillStyle = rgba(A, 0.9); c.fillRect(0, 0, 6, u * 2.6);
    glowText(c, r.def.label, u * 0.8, u * 1.4, font('label', u * 1.6), '#eafcff', hex(C), 'left', u * 0.3);
    glowText(c, r.def.sub || 'ZONE STATUS', u * 0.8, u * 2.8, font('mono', u * 0.65), rgba(C, 0.7), hex(C), 'left', 2);
    let y0 = 4.6;
    if (s.temp != null) {   // 温湿度計がある部屋だけ大きな数字
      glowText(c, s.temp.toFixed(1), u * 0.8, u * 5.6, "200 " + (u * 3.2) + "px Antonio, Rajdhani, sans-serif", '#eafcff', hex(C), 'left');
      glowText(c, '°C', u * 6.4, u * 5.0, font('mono', u * 0.9), rgba(C, 0.9), hex(C), 'left');
      glowText(c, `${Math.round(s.hum)}%`, w - u * 0.8, u * 5.6, font('label', u * 2.0), rgba(C, 1), hex(C), 'right');
      glowText(c, 'HUMID', w - u * 0.8, u * 7.2, font('mono', u * 0.6), rgba(C, 0.7), hex(C), 'right', 2);
      y0 = 9.4;
    }
    c.strokeStyle = rgba(C, 0.3); c.beginPath(); c.moveTo(u * 0.8, u * (y0 - 1.2)); c.lineTo(w - u * 0.8, u * (y0 - 1.2)); c.stroke();
    if (!ms.length) glowText(c, 'NO OBJECTS', u * 0.8, u * y0, font('mono', u * 0.75), rgba(C, 0.6), hex(C), 'left', 2);
    ms.slice(0, s.temp != null ? 5 : 8).forEach((m, i) => {
      const y = u * (y0 + i * 1.3), st = this.stateOf(m), on = this.levelOf(st) > 0.6;
      const icon = m.def.icon || (m.dev ? m.dev.code : m.def.type), name = m.def.label || (m.dev ? m.dev.code : m.def.type);
      drawIcon(c, ICON[icon] ? icon : 'DETAIL', u * 1.4, y, u * 1.0, on ? '#eafcff' : rgba(C, 0.6), 1.7, on ? 0.25 : 0);
      glowText(c, name, u * 2.4, y, font('label', u * 0.9), on ? '#eafcff' : rgba(C, 0.7), hex(C), 'left', 2);
      glowText(c, st, w - u * 0.8, y, font('mono', u * 0.8), on ? '#eafcff' : rgba(C, 0.5), hex(C), 'right', 2);
    });
  }
}
