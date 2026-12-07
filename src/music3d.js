// 音楽ユニット「MV-07」（工房の 3D 空間に浮く版）。ホイールと同じく画面の奥（z=-58cm）に置き、頭の動きで立体に見える。
//   ひとつの機械が変形する（デザイン：Claudeのページ\VISION_音楽ユニットの変形_デザイン_1117.html）
//   下：本体（手本 カーナビ DfFoi08xDTt・B&O DZ7W7S-xZRd / DbbXmNcsTYV・CD ケースの塔 DZtejB8MPjE）
//       CD 6 枚を横一列に立て、上のレールを押さえの台車が走る。色ガラスの戸・青緑の表示窓・つまみ・赤いドットの LED・ケースの束
//   上：画面（手本 DfakZuSvGeu）… 閉じている時は本体の上に寝ていて、開くと前へ滑り出て起き上がり、真ん中の線から点く。
//       中身は MV・細い大きな時計・中央のカード・下の再生の帯。層ごとに奥行きをずらす。
// 質を上げるために使った three.js 公式の部品：PMREMGenerator で作った暗いスタジオの映り込み・MeshPhysicalMaterial の iridescence（CD の虹色）・
//   RoundedBoxGeometry（柱の角の丸み）。光のにじみは工房の UnrealBloom がそのまま効く（色を 1 より明るくした所が光る）。
// 単位は cm。TRACKS の src は省略可。音源付きの曲は実際の再生位置に合わせて表示する。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CanvasPlane } from './icons.js';
import { onVoice } from './voicecmd.js';
import { Gesture } from './gesture.js';
import { MusicPlayback } from './music_playback.js';
import { sceneLayers } from './music_scenes.js';

export const TRACKS = [
  { title: 'Neon Drizzle',    artist: 'VISION Radio', len: 214, hue: 330, motif: 0 },
  { title: '2127 Morning',    artist: 'VISION Radio', len: 187, hue: 195, motif: 1 },
  { title: 'Workbench Hum',   artist: 'VISION Radio', len: 242, hue: 28,  motif: 2 },
  { title: 'Orbit Line',      artist: 'VISION Radio', len: 199, hue: 265, motif: 2 },
  { title: 'Glass Rain',      artist: 'VISION Radio', len: 228, hue: 165, motif: 1 },
  { title: 'Last Train Home', artist: 'VISION Radio', len: 256, hue: 8,   motif: 0 },
];
const N = TRACKS.length;

// ---- 小さな道具 ----------------------------------------------------------------------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeIn = (x) => Math.pow(clamp01(x), 3);
const backOutK = (x, c = 1.4) => { x = clamp01(x); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const easeIO = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hsl = (h, s, l, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
const DISP = "'Antonio', 'Bahnschrift', 'Arial Narrow', sans-serif";        // 縦長の細い数字（時計）
const UI = "Rajdhani, 'Segoe UI', sans-serif", MONO = "'Share Tech Mono', Consolas, monospace";
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

// ---- ジャケットの絵（その場で描く。実在の作品は使わない）。手本のように彩度が高く、全面に出しても持つ絵 ----
function artCanvas(t, i, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), R = rng(i * 977 + 13), H = t.hue, S = Math.min(w, h);
  const bg = g.createLinearGradient(0, 0, w * 0.4, h);
  bg.addColorStop(0, hsl(H + 30, 85, 14)); bg.addColorStop(0.55, hsl(H, 90, 28)); bg.addColorStop(1, hsl(H - 30, 95, 10));
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // 大きな光の塊（ぼけた街の灯りのような）
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 16; k++) {
    const x = R() * w, y = R() * h * 0.9, r = S * (0.08 + R() * 0.32);
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, hsl(H + (R() - 0.5) * 90, 95, 55 + R() * 15, 0.42)); rg.addColorStop(1, hsl(H, 90, 40, 0));
    g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = 'source-over';
  // 太陽（下半分に横の切れ目）
  const sx = w * (0.58 + R() * 0.2), sy = h * 0.46, sr = S * 0.27;
  const sg = g.createLinearGradient(0, sy - sr, 0, sy + sr);
  sg.addColorStop(0, hsl(H + 50, 100, 78)); sg.addColorStop(0.6, hsl(H + 10, 100, 58)); sg.addColorStop(1, hsl(H - 20, 100, 45));
  g.save(); g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.clip(); g.fillStyle = sg; g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 7; k++) { const yy = sy + sr * (0.05 + k * 0.14); g.fillRect(sx - sr, yy, sr * 2, 2 + k * 2.2 * S / 512); }
  g.restore();
  // 曲ごとの模様
  if (t.motif === 0) {            // 夜の街並み（シルエットと窓の灯り）
    let x = 0; const base = h * 0.98;
    while (x < w) {
      const bw = S * (0.04 + R() * 0.09), bh = h * (0.12 + R() * 0.42);
      g.fillStyle = hsl(H + 200, 40, 5, 0.94); g.fillRect(x, base - bh, bw, bh);
      g.fillStyle = hsl(H + 40, 100, 75, 0.85);
      for (let wy = base - bh + 6; wy < base - 4; wy += S * 0.018) for (let wx = x + 3; wx < x + bw - 4; wx += S * 0.016) if (R() < 0.33) g.fillRect(wx, wy, S * 0.006, S * 0.008);
      x += bw + S * 0.004;
    }
  } else if (t.motif === 1) {     // 光の波
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 9; k++) {
      g.strokeStyle = hsl(H + k * 12, 100, 65, 0.55 - k * 0.04); g.lineWidth = S * (0.004 + k * 0.0012);
      g.beginPath();
      for (let x = 0; x <= w; x += 6) { const y = h * (0.64 + k * 0.035) + Math.sin(x / w * 7 + k * 0.7) * h * 0.05 * (1 + k * 0.2); x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  } else {                        // 同心の輪と軌道
    g.globalCompositeOperation = 'lighter';
    for (let k = 1; k < 12; k++) { g.strokeStyle = hsl(H + 30 + k * 8, 100, 70, 0.5 - k * 0.035); g.lineWidth = S * 0.003 * (k % 3 ? 1 : 2.5); g.beginPath(); g.ellipse(sx, sy, sr * (1 + k * 0.22), sr * (0.32 + k * 0.08), -0.25, 0, Math.PI * 2); g.stroke(); }
    g.globalCompositeOperation = 'source-over';
  }
  // 粒子（フィルムの粒）と周りの暗がり
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let p = 0; p < d.length; p += 4) { const n = (R() - 0.5) * 18; d[p] += n; d[p + 1] += n; d[p + 2] += n; }
  g.putImageData(id, 0, 0);
  const vg = g.createRadialGradient(w / 2, h / 2, S * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
  return c;
}

// 一点透視の部屋の絵を、本物の箱の部屋（奥の壁・左右の壁・床・天井）に貼る（ジオラマ）。
//   絵を撮った目の位置 cam から、箱の各頂点を手前の口の面（z=0）へ写し、その位置を絵の UV にする。
//   面を細かく割っているので、遠近の歪みは出ない。頭を動かすと、壁が正しく曲がって奥が遠くに見える
//   口：幅 Wr・高さ Hr（下の辺が y=0、x は真ん中）。奥行き D。vRange＝口の上下が絵の v のどこに当たるか
function roomBoxGeometry({ Wr, Hr, D, cam, vRange, seg = 36 }) {
  const pos = [], uv = [], idx = [];
  const toUV = (x, y, z) => { const t = cam.z / (cam.z - z), X = cam.x + (x - cam.x) * t, Y = cam.y + (y - cam.y) * t; return [(X + Wr / 2) / Wr, vRange[0] + (Y / Hr) * (vRange[1] - vRange[0])]; };
  const face = (o, a, b) => {
    const base = pos.length / 3;
    for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
      const x = o[0] + a[0] * i / seg + b[0] * j / seg, y = o[1] + a[1] * i / seg + b[1] * j / seg, z = o[2] + a[2] * i / seg + b[2] * j / seg;
      pos.push(x, y, z); uv.push(...toUV(x, y, z));
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const k = base + j * (seg + 1) + i; idx.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1); }
  };
  const L = -Wr / 2, R = Wr / 2;
  face([L, 0, -D], [Wr, 0, 0], [0, Hr, 0]);   // 奥の壁
  face([L, 0, 0], [0, 0, -D], [0, Hr, 0]);    // 左の壁
  face([R, 0, -D], [0, 0, D], [0, Hr, 0]);    // 右の壁
  face([L, 0, 0], [Wr, 0, 0], [0, 0, -D]);    // 床
  face([L, Hr, -D], [Wr, 0, 0], [0, 0, D]);   // 天井
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// オモチャの劇場の額縁（ガンメタに琥珀の飾り線、上に赤い幕のひだ飾り。真ん中は抜いてある）
function prosceniumCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2b2d33'); gr.addColorStop(0.5, '#1c1d22'); gr.addColorStop(1, '#121317');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const ox = w * 0.075, oy = h * 0.11, ow = w - ox * 2, oh = h - oy, r = w * 0.09;
  // 飾り線（琥珀）と柱の溝
  g.strokeStyle = 'rgba(255,170,80,.75)'; g.lineWidth = w * 0.004;
  for (const k of [0.012, 0.022]) { g.beginPath(); g.roundRect(ox - w * k, oy - w * k, ow + w * k * 2, oh + w * k * 2, r + w * k); g.stroke(); }
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = w * 0.003;
  for (let i = 0; i < 5; i++) for (const x of [ox * 0.25 + i * ox * 0.12, w - ox * 0.25 - i * ox * 0.12]) { g.beginPath(); g.moveTo(x, oy * 1.1); g.lineTo(x, h); g.stroke(); }
  // 上の看板
  g.fillStyle = 'rgba(255,190,110,.92)'; g.font = `600 ${h * 0.045}px ${UI}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = `${w * 0.008}px`;
  g.fillText('MV-07  ·  THEATRE  OF  SOUND', w / 2, oy * 0.48);
  // 真ん中を抜く（上が丸いアーチ）
  g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.roundRect(ox, oy, ow, oh + 10, [r, r, 0, 0]); g.fill(); g.globalCompositeOperation = 'source-over';
  // 上の幕のひだ飾り（赤いビロードの波）
  const vg = g.createLinearGradient(0, oy, 0, oy + h * 0.12); vg.addColorStop(0, '#7a0f1c'); vg.addColorStop(1, '#3a050c');
  g.save(); g.beginPath(); g.roundRect(ox, oy, ow, oh, [r, r, 0, 0]); g.clip();
  g.fillStyle = vg; g.beginPath(); g.moveTo(ox, oy);
  const n = 9; for (let i = 0; i <= n; i++) { const x = ox + ow * i / n; g.quadraticCurveTo(x - ow / n / 2, oy + h * 0.14, x, oy + h * 0.07); }
  g.lineTo(ox + ow, oy); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,190,110,.8)'; g.lineWidth = w * 0.003; g.stroke(); g.restore();
  return c;
}
// ビロードの幕（縦のひだ・下に房飾り）
function curtainCanvas() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024; const g = c.getContext('2d');
  for (let x = 0; x < 512; x++) { const f = 0.5 + 0.5 * Math.sin(x / 512 * Math.PI * 9) , v = 40 + 110 * Math.pow(f, 1.6); g.fillStyle = `rgb(${v + 30},${v * 0.12},${v * 0.2})`; g.fillRect(x, 0, 1, 1024); }
  const sh = g.createLinearGradient(0, 0, 0, 1024); sh.addColorStop(0, 'rgba(0,0,0,.5)'); sh.addColorStop(0.3, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = sh; g.fillRect(0, 0, 512, 1024);
  g.fillStyle = 'rgba(255,180,90,.9)'; for (let x = 6; x < 512; x += 18) { g.fillRect(x, 990, 4, 34); }
  g.fillStyle = 'rgba(255,190,110,.85)'; g.fillRect(0, 980, 512, 8);
  return c;
}

// ジャケットの絵を 3 層に分ける（ポケポケのカードのように、奥行きをずらして重ねる）：空（全面）・太陽（透明の地）・手前の模様（透明の地）
function artLayers(t, i, s) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = s; return [c, c.getContext('2d')]; };
  const R = rng(i * 977 + 13), H = t.hue;
  const [bg, b] = mk();
  const grd = b.createLinearGradient(0, 0, s * 0.4, s); grd.addColorStop(0, hsl(H + 30, 85, 14)); grd.addColorStop(0.55, hsl(H, 90, 28)); grd.addColorStop(1, hsl(H - 30, 95, 10));
  b.fillStyle = grd; b.fillRect(0, 0, s, s); b.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 16; k++) { const x = R() * s, y = R() * s * 0.9, r = s * (0.08 + R() * 0.32), rg = b.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, hsl(H + (R() - 0.5) * 90, 95, 55 + R() * 15, 0.42)); rg.addColorStop(1, hsl(H, 90, 40, 0)); b.fillStyle = rg; b.fillRect(x - r, y - r, r * 2, r * 2); }
  const [sun, g] = mk();
  const sx = s * (0.58 + R() * 0.2), sy = s * 0.46, sr = s * 0.27, sg = g.createLinearGradient(0, sy - sr, 0, sy + sr);
  sg.addColorStop(0, hsl(H + 50, 100, 78)); sg.addColorStop(0.6, hsl(H + 10, 100, 58)); sg.addColorStop(1, hsl(H - 20, 100, 45));
  g.save(); g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.clip(); g.fillStyle = sg; g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 7; k++) { const yy = sy + sr * (0.05 + k * 0.14); g.fillRect(sx - sr, yy, sr * 2, 2 + k * 2.2 * s / 512); } g.restore();
  const [fg, f] = mk();
  if (t.motif === 0) { let x = 0; const base = s * 0.98; while (x < s) { const bw = s * (0.04 + R() * 0.09), bh = s * (0.12 + R() * 0.42); f.fillStyle = hsl(H + 200, 40, 5, 0.96); f.fillRect(x, base - bh, bw, bh); f.fillStyle = hsl(H + 40, 100, 75, 0.9); for (let wy = base - bh + 6; wy < base - 4; wy += s * 0.018) for (let wx = x + 3; wx < x + bw - 4; wx += s * 0.016) if (R() < 0.33) f.fillRect(wx, wy, s * 0.006, s * 0.008); x += bw + s * 0.004; } f.fillStyle = hsl(H + 200, 40, 5, 0.96); f.fillRect(0, base, s, s - base); }
  else if (t.motif === 1) { for (let k = 0; k < 9; k++) { f.strokeStyle = hsl(H + k * 12, 100, 70, 0.75 - k * 0.05); f.lineWidth = s * (0.005 + k * 0.0016); f.beginPath(); for (let x = 0; x <= s; x += 6) { const y = s * (0.64 + k * 0.035) + Math.sin(x / s * 7 + k * 0.7) * s * 0.05 * (1 + k * 0.2); x ? f.lineTo(x, y) : f.moveTo(x, y); } f.stroke(); } }
  else { for (let k = 1; k < 12; k++) { f.strokeStyle = hsl(H + 30 + k * 8, 100, 72, 0.65 - k * 0.04); f.lineWidth = s * 0.004 * (k % 3 ? 1 : 2.5); f.beginPath(); f.ellipse(sx, sy, sr * (1 + k * 0.22), sr * (0.32 + k * 0.08), -0.25, 0, Math.PI * 2); f.stroke(); } }
  return { bg, sun, fg };
}
// ホロの光（カードの表面。見る向きで虹色の帯が流れ、細かいきらめきが点く）
const HOLO_VERT = `#include <clipping_planes_pars_vertex>
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <clipping_planes_vertex>
}`;
const HOLO_FRAG = `#include <clipping_planes_pars_fragment>
uniform float uT, opacity, uK; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 hue(float x){ return clamp(abs(fract(x + vec3(0.0, 0.333, 0.667)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
void main(){
  #include <clipping_planes_fragment>
  vec3 v = normalize(cameraPosition - vW); float a = dot(v, normalize(vN)), sx = v.x * 2.2 + v.y * 1.4;
  float band = smoothstep(0.32, 0.0, abs(fract(vUv.x * 0.8 - vUv.y * 0.55 + sx - uT * 0.06) - 0.5));
  vec2 cell = floor(vUv * 90.0); float tw = step(0.975, h(cell)) * (0.5 + 0.5 * sin(uT * 7.0 + h(cell + 3.1) * 40.0 + sx * 20.0));
  vec3 col = hue(vUv.x * 0.7 + vUv.y * 0.4 + sx * 1.3 + uT * 0.03) * (0.12 + 0.55 * band) + vec3(1.0) * tw * 0.9;
  float edge = smoothstep(0.43, 0.5, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)));
  gl_FragColor = vec4(col * (0.6 + 0.4 * uK) + edge * 0.25 * hue(sx + uT * 0.05), opacity * (0.35 + 0.65 * band) * (0.5 + 0.5 * uK));
}`;
// 紙の音符（白い紙に切り抜いた ♪。ふちの陰で紙の厚みを出す）
function noteCanvas(k) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.font = `bold 104px 'Segoe UI Symbol', 'Arial Unicode MS', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ch = ['♪', '♫', '♩', '♬'][k % 4];
  g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = '#f6f2ea'; g.strokeText(ch, 64, 66);
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.25)'; g.strokeText(ch, 66, 69);
  g.fillStyle = ['#ff5a7a', '#3ad6ff', '#ffb02a', '#9a6bff'][k % 4]; g.fillText(ch, 64, 66);
  return c;
}

// CD の面：外は銀（虹色は材質の iridescence で出す）、中にジャケット、真ん中に穴
// CD（実物の作り：外の透明な縁・記録面の細い溝と書き込みの境・印刷のレーベル・内側の透明なハブと積み重ねの輪・刻印・真ん中の穴）
//   色・凹凸・粗さの 3 枚を同じ寸法で描く。凹凸は溝と輪の段差、粗さはレーベル＝つや消し・記録面＝鏡
function discCanvas(cover, idx = 0) {
  const s = 1024, R = s / 2, mk = () => { const c = document.createElement('canvas'); c.width = c.height = s; return c; };
  const col = mk(), bmp = mk(), rgh = mk(), g = col.getContext('2d'), b = bmp.getContext('2d'), r = rgh.getContext('2d');
  const ring = (ctx, r0, r1, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(R, R, R * r1, 0, 7); ctx.arc(R, R, R * r0, 0, 7, true); ctx.fill(); };
  let seed = idx * 977 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 記録面：銀の地に、半径ごとに明るさの違う細い溝（数百本）。書き込んだ所と未記録の所の境で色が少し変わる
  g.fillStyle = '#8f979f'; g.fillRect(0, 0, s, s); b.fillStyle = '#808080'; b.fillRect(0, 0, s, s); r.fillStyle = '#1a1a1a'; r.fillRect(0, 0, s, s);
  const burn = 0.78 + rnd() * 0.16;
  for (let k = 0; k < 900; k++) {
    const rr = 0.33 + (0.985 - 0.33) * k / 900, v = 0.5 + 0.5 * Math.sin(k * 0.37 + rnd() * 2), a = 0.025 + rnd() * 0.05;
    g.strokeStyle = rr < burn ? `rgba(${v > 0.5 ? '255,250,240' : '30,34,44'},${a})` : `rgba(${v > 0.5 ? '235,240,255' : '50,46,40'},${a * 0.6})`;
    g.lineWidth = 0.8; g.beginPath(); g.arc(R, R, R * rr, 0, 7); g.stroke();
    if (k % 3 === 0) { b.strokeStyle = `rgba(${v > 0.5 ? '255,255,255' : '0,0,0'},.18)`; b.lineWidth = 0.7; b.beginPath(); b.arc(R, R, R * rr, 0, 7); b.stroke(); }
  }
  ring(g, burn - 0.004, burn + 0.004, 'rgba(40,30,20,.28)');                    // 書き込みの境の細い線
  ring(g, burn, 0.985, 'rgba(120,100,70,.10)');                                  // 未記録の所は少し琥珀がかる
  // 指の跡と細い擦り傷（記録面の上の脂と、回して付いた弧）
  for (let k = 0; k < 3; k++) { const x = R + (rnd() - 0.5) * s * 0.6, y = R + (rnd() - 0.5) * s * 0.6, rg = g.createRadialGradient(x, y, 0, x, y, 60 + rnd() * 40); rg.addColorStop(0, 'rgba(255,255,255,.07)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, s, s);
    const rg2 = r.createRadialGradient(x, y, 0, x, y, 70); rg2.addColorStop(0, 'rgba(110,110,110,.8)'); rg2.addColorStop(1, 'rgba(110,110,110,0)'); r.fillStyle = rg2; r.fillRect(0, 0, s, s); }
  for (let k = 0; k < 40; k++) { const a0 = rnd() * 7, rr = R * (0.36 + rnd() * 0.6), len = 0.05 + rnd() * 0.4; g.strokeStyle = `rgba(255,255,255,${0.05 + rnd() * 0.12})`; g.lineWidth = 0.6; g.beginPath(); g.arc(R, R, rr, a0, a0 + len); g.stroke();
    b.strokeStyle = 'rgba(0,0,0,.35)'; b.lineWidth = 0.8; b.beginPath(); b.arc(R, R, rr, a0, a0 + len); b.stroke(); r.strokeStyle = 'rgba(90,90,90,.9)'; r.lineWidth = 1.2; r.beginPath(); r.arc(R, R, rr, a0, a0 + len); r.stroke(); }
  // 外の縁：透明な樹脂の端（暗い帯と細い光）
  ring(g, 0.985, 1.0, '#2c3036'); ring(g, 0.987, 0.992, 'rgba(255,255,255,.35)'); ring(b, 0.983, 1.0, '#5a5a5a'); ring(r, 0.985, 1, '#202020');
  // レーベル（印刷）：ジャケットの絵を、記録面の上に厚く刷った円。縁に細い文字の輪
  const L0 = 0.345, L1 = 0.64;
  g.save(); g.beginPath(); g.arc(R, R, R * L1, 0, 7); g.arc(R, R, R * L0, 0, 7, true); g.clip(); g.drawImage(cover, R - R * L1, R - R * L1, R * L1 * 2, R * L1 * 2);
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, s, s);                         // 刷り色は少し沈む
  for (let k = 0; k < 2200; k++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(rnd() * s, rnd() * s, 1.5, 1.5); }   // 刷りの粒
  g.restore();
  ring(g, L1 - 0.003, L1 + 0.002, 'rgba(0,0,0,.55)'); ring(g, L0 - 0.002, L0 + 0.003, 'rgba(0,0,0,.5)');
  ring(b, L0, L1, '#9a9a9a'); ring(r, L0, L1, '#8a8a8a');                          // レーベルは一段高く、つや消し
  g.save(); g.translate(R, R); g.font = `600 ${s * 0.019}px 'Rajdhani','Segoe UI',sans-serif`; g.fillStyle = 'rgba(255,255,255,.85)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const txt = `VISION RECORDS  ·  MV-07  ·  TRACK ${String(idx + 1).padStart(2, '0')}  ·  COMPACT DISC DIGITAL AUDIO  ·  2127  ·  `;
  for (let k = 0; k < txt.length; k++) { g.save(); g.rotate(-Math.PI / 2 + k / txt.length * Math.PI * 2); g.translate(0, -R * (L1 - 0.035)); g.fillText(txt[k], 0, 0); g.restore(); }
  g.restore();
  // 内側の透明なハブ：暗い樹脂・積み重ねの輪（盛り上がり）・刻印の番号
  ring(g, 0.075, L0, '#3a3f46'); ring(g, 0.26, 0.285, '#6c737b'); ring(g, 0.262, 0.268, 'rgba(255,255,255,.45)'); ring(g, 0.155, 0.2, '#4a5058');
  ring(b, 0.075, L0, '#707070'); ring(b, 0.26, 0.285, '#c8c8c8'); ring(b, 0.155, 0.2, '#606060');
  ring(r, 0.075, L0, '#101010'); ring(r, 0.155, 0.2, '#404040');
  g.save(); g.translate(R, R); g.font = `${s * 0.0105}px Consolas,monospace`; g.fillStyle = 'rgba(200,210,220,.55)'; g.textAlign = 'center';
  const mt = `MV07-${1000 + idx * 37}  IFPI L${610 + idx}  MADE IN VISION  `;
  for (let k = 0; k < mt.length; k++) { g.save(); g.rotate(k / mt.length * Math.PI * 2); g.translate(0, -R * 0.31); g.fillText(mt[k], 0, 0); g.restore(); }
  g.restore();
  // 真ん中の穴
  ring(g, 0, 0.075, '#040507'); ring(g, 0.072, 0.08, 'rgba(255,255,255,.25)'); ring(b, 0, 0.075, '#202020');
  return { col, bmp, rgh };
}
// CD の記録面に出る虹（光の回折。CD が回っても虹は光の向きのまま動かない）
function rainbowCanvas() {
  const s = 512, R = s / 2, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  const cg = g.createConicGradient(-Math.PI / 2, R, R), hues = [0, 40, 70, 130, 200, 260, 300, 340];
  for (let k = 0; k <= 32; k++) { const t = k / 32, lobe = Math.pow(Math.abs(Math.cos(t * Math.PI * 2)), 6), hh = hues[k % hues.length]; cg.addColorStop(t, `hsla(${hh},100%,62%,${lobe * 0.9})`); }
  g.fillStyle = cg; g.beginPath(); g.arc(R, R, R * 0.985, 0, 7); g.arc(R, R, R * 0.66, 0, 7, true); g.fill();
  const sh = g.createLinearGradient(0, 0, s, s); sh.addColorStop(0.42, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,.55)'); sh.addColorStop(0.58, 'rgba(255,255,255,0)');
  g.globalCompositeOperation = 'lighter'; g.fillStyle = sh; g.beginPath(); g.arc(R, R, R * 0.985, 0, 7); g.arc(R, R, R * 0.66, 0, 7, true); g.fill();
  return c;
}

// 円錐に削ったアルミ（中心から放射のヘアライン）
function conicCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const cg = g.createConicGradient(0, 128, 128);
  for (let k = 0; k <= 16; k++) cg.addColorStop(k / 16, k % 2 ? '#e8ecef' : '#7d858c');
  g.fillStyle = cg; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(128, 128, 10, 0, Math.PI * 2); g.fill();
  return c;
}

// アルミのヘアライン（縦の細い筋）
// つまみの刻み（縦の細い溝）
function knurlCanvas() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d');
  for (let x = 0; x < 64; x++) { const v = 120 + 110 * Math.abs(Math.sin(x * Math.PI / 8)); g.fillStyle = `rgb(${v},${v},${v + 6})`; g.fillRect(x, 0, 1, 32); }
  return c;
}
// スピーカーの網（小さな丸い穴）
function grilleCanvas() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 480; const g = c.getContext('2d');
  g.fillStyle = '#8c929a'; g.fillRect(0, 0, 128, 480); g.fillStyle = '#0c0d10';
  for (let y = 8; y < 480; y += 14) for (let x = 10 + ((y / 14) % 2) * 7; x < 124; x += 14) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  return c;
}
// 角丸の四角の形（前の板・縁に使う）
function roundRectShape(w, h, r) {
  const sh = new THREE.Shape(), x = -w / 2, y = -h / 2;
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y); return sh;
}
// 陽極酸化したガンメタの地（細かい粒と、うっすらした使い込みのむら）
function anodizedCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), R = rng(21);
  g.fillStyle = '#8d9097'; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 40; k++) { const x = R() * 512, y = R() * 512, r = 30 + R() * 120, rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + R() * 0.04})`); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); }
  const id = g.getImageData(0, 0, 512, 512), d = id.data; for (let p = 0; p < d.length; p += 4) { const n = (R() - 0.5) * 22; d[p] += n; d[p + 1] += n; d[p + 2] += n; } g.putImageData(id, 0, 0);
  return c;
}
// CD ケースの背（手前に見える細い面）：曲の色の帯と曲名
function spineCanvas(t, i, cover) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d');
  g.drawImage(cover, 0, 200, 512, 64, 0, 0, 512, 64); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = hsl(t.hue, 90, 55); g.fillRect(0, 0, 10, 64);
  g.font = `600 30px ${UI}`; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(t.title.toUpperCase(), 26, 33);
  g.font = `22px ${MONO}`; g.fillStyle = 'rgba(255,255,255,.7)'; g.textAlign = 'right'; g.fillText(`MV-${String(i + 1).padStart(2, '0')}`, 500, 33);
  return c;
}
// 金属に映す「暗いスタジオ」：暗い部屋に、上の手前の長いソフトボックス・左の青緑の帯・右の暖色の帯・下の弱い返し。
//   明るい部屋を映すと金属が白っぽくなるので、暗い地に細い光の帯が走る映り込みにする（本物の製品写真の照明）
function studioEnv() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), new THREE.MeshBasicMaterial({ color: 0x0a0b0e, side: THREE.BackSide })));
  const lamp = (w, h, color, k, pos) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
  lamp(12, 2.4, 0xffffff, 5.0, [0, 6.5, 4]);     // 上の手前のソフトボックス（上の面と面取りに白い帯）
  lamp(1.4, 10, 0x8fe6ff, 1.8, [-10, 0.5, 3]);   // 左の青緑の帯
  lamp(1.4, 10, 0xffa35a, 2.2, [10, 0.5, 2]);    // 右の暖色の帯
  lamp(16, 1.2, 0xffffff, 0.7, [0, -6.5, 7]);    // 下の弱い返し
  lamp(8, 5, 0xffffff, 0.22, [0, 1, 11]);        // 正面の弱い面（真っ黒に落ちないように）
  return s;
}
// 角の内側の陰（上が濃く、下へ消える）
function aoCanvas() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128; const g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 0, 0, 128); lg.addColorStop(0, 'rgba(0,0,0,.85)'); lg.addColorStop(0.5, 'rgba(0,0,0,.25)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = lg; g.fillRect(0, 0, 4, 128); return c;
}
function brushedCanvas() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d'), R = rng(7);
  g.fillStyle = '#c9cfd5'; g.fillRect(0, 0, 256, 512);
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '40,46,52'},${0.03 + R() * 0.05})`; g.fillRect(R() * 256, 0, 0.6 + R() * 1.2, 512); }
  return c;
}


// ---- MV（窓の背景に流す動く映像）。手本 DfakZuSvGeu のように映像を全面に流し、波紋が広がる ----
//   本物の MV ができたら TRACKS[i].mv に動画の URL を入れる（無い間は曲の絵をゆっくり動かして映像の代わりにする）
//   波紋：uRip[8]＝(u, v, 始まった時刻, 強さ)。曲を選んだ時・再生の拍・手やマウスの位置から広がる
const MV_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const MV_FRAG = `
  uniform sampler2D uA, uB; uniform float uMix, uT, uReveal, uOp, uAspect, uBeat; uniform vec3 uHue; uniform vec4 uRip[8];
  varying vec2 vUv;
  float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 tap(sampler2D t, vec2 c, float ca){ return vec3(texture2D(t, c + vec2(ca, 0.0)).r, texture2D(t, c).g, texture2D(t, c - vec2(ca, 0.0)).b); }
  void main(){
    vec2 uv = vUv;
    if (abs(uv.y - 0.5) > uReveal * 0.5 + 0.004) discard;
    vec2 q = abs(uv - 0.5) * vec2(uAspect, 1.0), hb = vec2(uAspect * 0.5, 0.5) - 0.035;      // 角を丸く
    if (length(max(q - hb, 0.0)) > 0.035) discard;
    // 波紋（前へ進む輪。進むほど弱く、輪の所で映像がゆがみ、光る）
    vec2 off = vec2(0.0); float glow = 0.0;
    for (int i = 0; i < 8; i++) {
      vec4 r = uRip[i]; float age = uT - r.z;
      if (age < 0.0 || age > 3.2 || r.w <= 0.0) continue;
      vec2 d = (uv - r.xy) * vec2(uAspect, 1.0); float dist = length(d);
      float x = dist - age * 0.38, w = exp(-x * x * 60.0) * exp(-age * 1.0) * r.w;     // 輪の幅は広めに（水面の波紋）
      off += d / max(dist, 1e-4) * sin(x * 70.0) * w * 0.03 / vec2(uAspect, 1.0);
      glow += w * 0.55 * (0.5 + 0.5 * sin(x * 70.0));
    }
    // 映像の動き：ゆっくり寄って流れる＋ゆらぎ
    float z = 1.07 + 0.04 * sin(uT * 0.11);
    vec2 c = (uv - 0.5) / z + 0.5 + vec2(sin(uT * 0.07), cos(uT * 0.05)) * 0.02;
    c += vec2(sin(c.y * 6.0 + uT * 0.6), cos(c.x * 5.0 + uT * 0.5)) * 0.003 + off;
    float ca = 0.0018 + glow * 0.012;
    vec3 col = mix(tap(uB, c, ca), tap(uA, c, ca), uMix);
    float sweep = smoothstep(0.22, 0.0, abs(fract(uv.x * 0.6 - uv.y * 0.3 - uT * 0.045) - 0.5));
    col += uHue * (sweep * 0.08 + glow);
    col *= 1.0 + uBeat * 0.1;
    col *= 0.95 + 0.05 * sin(vUv.y * 1100.0);                               // 細い走査線（レトロ）
    col += (rnd(vUv * 1000.0 + uT) - 0.5) * 0.025;                           // 粒
    col *= smoothstep(1.15, 0.35, length((uv - 0.5) * vec2(1.25, 1.0)));     // 周りを落とす
    col = mix(col, vec3(1.7), (1.0 - smoothstep(0.0, 0.3, uReveal)));   // 点き始めは白く光る
    gl_FragColor = vec4(col * 0.86, uOp);
  }`;

// ---- 本体 ---------------------------------------------------------------------------
export class Music3D {
  // opt: { at:[x,y,z] 置く場所(cm)、hud:{color} }
  constructor(scene, renderer, opt = {}) {
    const silent = new URLSearchParams(location.search).has('nosound');
    this.st = new MusicPlayback(TRACKS, () => {
      this.select(this.st.playing + 1);
      this.play();
    }, () => silent || !!opt.isMuted?.());
    this.p = 0; this.want = false; this.t = 0;
    this.root = new THREE.Group(); this.root.name = 'music3d'; this.root.visible = false;
    this.root.position.set(...(opt.at || [0, -1, -58]));
    scene.add(this.root);
    // 金属・ガラスの映り込み（この係の材質だけに効かせる。工房の照明は変えない）
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(studioEnv(), 0.03).texture; pm.dispose();

    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
    this._arts = []; this._frosts = []; this._tex = [];                   // 大きな絵は使う時に作る（起動を軽く）
    this.covers = TRACKS.map((t, i) => artCanvas(t, i, 512, 512));
    this.buildWindow();
    this.buildChassis();           // 下の本体（画面は本体の蝶番に付いている）
    // 金属の映り込み：正面を向くと部屋の明るい所を映して白っぽくなるので、映す向きを少しずらして弱める（ガンメタの暗さを保つ）
    // 金属の細かい凹凸：ガンメタは粒（陽極酸化）、アルミはヘアラインの筋。光の帯が面の上でかすかにざらつく
    { const grain = new THREE.CanvasTexture(anodizedCanvas()); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(3, 3);
      for (const m of this.hwMats) { if (m.bumpMap) continue; const isAlu = m.metalness >= 0.99; m.bumpMap = isAlu ? null : (m.map || grain); m.bumpScale = 0.02; if (isAlu) { m.envMapIntensity *= 0.6; m.roughness = Math.max(m.roughness, 0.55); }   /* 細い縁の光が画素より細いと点線にちらつくので、少しつや消しにして光の帯を太く柔らかく */ m.needsUpdate = true; } }   // アルミの筋は凹凸にすると点線にちらつくので、地の色だけにする
    // 使い込んだ金属の本物の質感（Firefly Image 5 で作った写真の質感を、継ぎ目なしにして 2048 で貼る）
    //   ガンメタ＝傷・地金の剥げ・汚れ・小さな錆／アルミ＝ヘアライン・擦れ・指の跡。明るさから粗さと凹凸も作る（傷はつるつる、汚れはざらざら）
    { const tl = new THREE.TextureLoader(), mk = (f, srgb, r = 1.4) => { const t = tl.load('assets/music_space/' + f); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(r, r); t.anisotropy = this.maxAniso; return t; };
      const gunC = mk('worn_gun.jpg', true), gunR = mk('worn_gun_rough.jpg', false), aluC = mk('worn_alu.jpg', true, 1), aluR = mk('worn_alu_rough.jpg', false, 1);
      for (const m of this.hwMats) {
        const img = m.map?.image, w = img?.width, h = img?.height;
        if (img && ((w === 64 && h === 32) || (w === 256 && h === 256))) continue;   // つまみの刻み・円錐の削りはそのまま
        const alu = m.metalness >= 0.99;
        m.map = alu ? aluC : gunC; m.roughnessMap = alu ? aluR : gunR; m.bumpMap = alu ? aluR : gunC; m.bumpScale = alu ? 0.012 : 0.05;
        m.roughness = alu ? 0.75 : 1.0; m.metalness = alu ? 1 : 0.7;
        if (!alu) { m.color.multiplyScalar(2.5); m.envMapIntensity = Math.max(m.envMapIntensity, 0.9); }   // 写真の質感は暗いので、元の色合いを保つよう少し明るく
        m.needsUpdate = true;
      }
    }
    // 重厚さ：画面と本体をつなぐ太い蝶番の金具・本体の角の当て金・ゴムの足
    { const steel = new THREE.MeshPhysicalMaterial({ map: this.hwMats[0]?.map, color: 0x6a6e76, metalness: 0.85, roughness: 0.55, envMap: this.env, envMapIntensity: 0.7, clearcoat: 0.3 });
      const bolt = new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 1, roughness: 0.35, envMap: this.env });
      const rubber = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.95, metalness: 0 });
      for (const sx of [-1, 1]) {
        const kn = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 6.5, 40), steel); kn.rotation.z = Math.PI / 2; kn.position.set(sx * 21, 0, 0); this.hinge.add(kn);
        for (const e of [-1, 1]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.35, 6), bolt); cap.rotation.z = Math.PI / 2; cap.position.set(sx * 21 + e * 3.35, 0, 0); this.hinge.add(cap); }
        const strap = new THREE.Mesh(new RoundedBoxGeometry(5.5, 4.5, 1.2, 3, 0.35), steel); strap.position.set(sx * 21, 2.6, 0.9); this.hinge.add(strap);
        const base = new THREE.Mesh(new RoundedBoxGeometry(7.5, 1.6, 6, 3, 0.4), steel); base.position.set(sx * 21, 0.6, -10.5); this.chassis.add(base);
      }
      for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
        const g = new THREE.Mesh(new RoundedBoxGeometry(3.4, 3.4, 3.2, 4, 0.8), steel); g.position.set(sx * 31.2, -6.5 + sy * 5.4, -0.9); this.chassis.add(g);
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 6), bolt); b.rotation.x = Math.PI / 2; b.position.set(sx * 31.2, -6.5 + sy * 5.4, 0.8); this.chassis.add(b);
      }
      for (const sx of [-1, 1]) for (const z of [-2.5, -12]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 1.1, 24), rubber); f.position.set(sx * 27, -13.5, z); this.chassis.add(f); }
    }
    this.oldShell.push(...this.chassis.children.filter(o => o.isMesh && o.geometry?.type === 'RoundedBoxGeometry' && o.geometry.parameters?.width >= 3.4 && Math.abs(o.position.y + 6.5) > 4.9),
      ...this.chassis.children.filter(o => o.isMesh && o.geometry?.type === 'CylinderGeometry' && (o.position.y < -13 || Math.abs(o.position.x) > 31)),
      ...this.chassis.children.filter(o => o.isMesh && o.position.z === -10.5), ...this.hinge.children.filter(o => o.isMesh));
    this.loadBaked();
    renderer.localClippingEnabled = true;   // ガラス戸を本体の中へしまう（窓の外へ出た分を切る）
    this.gest = new Gesture(); this.hand = { anchor: null };
    this.listY = 0; this.cardFlip = 1; this.cardFrom = 0;
    if (opt.bindVoice !== false) this.bindVoice();
    document.fonts?.ready?.then(() => { this.clockKey = null; this.cardKey = null; this.ui.key = null; });
    // 残りの曲の大きな絵とすりガラスは、空いている時に1曲ずつ作っておく（選んだ瞬間に引っかからないように）
    const warm = (i) => { if (i >= N) return; (window.requestIdleCallback || setTimeout)(() => { this.frostOf(i); this.texOf(i); warm(i + 1); }, { timeout: 1500 }); };
    setTimeout(() => warm(1), 2000);
  }

  // Blender（tools/mv07/mv07_build.py）で形を作り、Cycles で色・粗さ・凹凸・金属・接する所の影を焼いた本体と画面の縁。
  //   読めたら手続きで作った殻を隠す（動く部品＝CD・台車・戸・つまみ・表示・ケースの束はそのまま）
  loadBaked() {
    const tl = new THREE.TextureLoader(), base = 'assets/mv07/';
    const tx = (f, srgb) => { const t = tl.load(base + f); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.maxAniso; return t; };
    const mat = (tag) => { const m = new THREE.MeshPhysicalMaterial({ map: tx(tag + '_color.png', true), roughnessMap: tx(tag + '_rough.png'), metalnessMap: tx(tag + '_metal.png'), normalMap: tx(tag + '_normal.png'),
      aoMap: tx(tag + '_ao.png'), aoMapIntensity: 1.0, roughness: 1, metalness: 1, envMap: this.env, envMapIntensity: 1.0, clearcoat: 0.25, clearcoatRoughness: 0.45, transparent: true });
      this.hwMats.push(m); return m; };
    const gl = new GLTFLoader();
    const put = (file, tag, parent, order, at, hide) =>   /* at：Blender で 1 つにまとめた時の原点（いちばん初めの部品の真ん中） */ gl.load(base + file, (g) => {
      const m = mat(tag);
      g.scene.traverse(o => { if (o.isMesh) { o.material = m; if (o.geometry.attributes.tangent) m.normalScale.set(1, -1);   /* 接線がある時だけ glTF の UV の向きに合わせて緑を反転 */ if (order) o.renderOrder = order; } });
      g.scene.position.set(...at); parent.add(g.scene); hide(); this.baked = (this.baked || 0) + 1;
    }, undefined, (e) => console.warn('MV-07 の焼いた形が読めない', file, e));
    put('chassis.glb', 'chassis', this.chassis, 0, [0, 0, 0], () => { for (const o of this.oldShell) o.visible = false; this.shadow.material.opacity = 0.45; });
    put('bezel.glb', 'bezel', this.hw, 5, [0, 0, 0], () => { for (const o of this.hw.children) if (o !== this.plate.mesh && !o.isGroup) o.visible = false; });
  }

  artOf(i) { return this._arts[i] ||= artCanvas(TRACKS[i], i, 2048, 1216); }
  frostOf(i) { return this._frosts[i] ||= this.frost(this.artOf(i)); }
  texOf(i) { return this._tex[i] ||= this.mvTexture(i); }

  // すりガラス：絵をぼかして暗くした物を先に作っておき、板の形に切り出して貼る
  frost(art) {
    const c = document.createElement('canvas'); c.width = art.width; c.height = art.height; const g = c.getContext('2d');
    g.filter = 'blur(34px) saturate(1.4)'; g.drawImage(art, -30, -30, art.width + 60, art.height + 60); g.filter = 'none';
    g.fillStyle = 'rgba(8,10,18,.42)'; g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  // ---- 下の本体「MV-07」（手本：カーナビの本体／B&O 2500 のガラス戸と押さえの腕／CD ケースの塔）----
  //   本体の前の面の窓に CD 6 枚を横一列に立てる。窓の上のレールを押さえの台車が走り、決定で腕ごと弧を描いて CD の真ん中へ振り下りる。
  //   窓の前に色ガラスの戸 2 枚（手をかざすと左右へ開き、本体の中へしまわれる）。左に青緑の表示窓、右に刻みのつまみと音の LED、下に赤いドットの LED。
  //   右横に CD ケースの束（選んだケースが手前へ引き出される）。再生中は CD の下から琥珀色の光。
  discX(i) { return (i - (N - 1) / 2) * 8; }
  buildChassis() {
    const C = this.chassis = new THREE.Group(); this.unit.add(C);
    const BW = 64, BH = 13, BD = 14, WX = 50, WY = 8.8, CY = -BH / 2;
    this.WX = WX; this.CY = CY;
    const M = (o) => { const m = new THREE.MeshPhysicalMaterial({ envMap: this.env, transparent: true, ...o }); this.hwMats.push(m); return m; };
    const tex = (c, rx = 1, ry = 1, rot = 0) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.center.set(0.5, 0.5); t.rotation = rot; t.anisotropy = 8; return t; };
    const gun = M({ map: tex(anodizedCanvas(), 2, 1), color: 0x45484f, metalness: 0.75, roughness: 0.46, envMapIntensity: 0.8, clearcoat: 0.55, clearcoatRoughness: 0.4 });
    const gunDark = M({ color: 0x141519, metalness: 0.6, roughness: 0.62, envMapIntensity: 0.4 });
    const alu = M({ map: tex(brushedCanvas(), 0.3, 1.2, Math.PI / 2), color: 0xb4bac1, metalness: 1, roughness: 0.32, envMapIntensity: 0.75 });
    // 前の板（窓の穴あき・面取り）と、奥の箱
    const plate = roundRectShape(BW, BH, 1.6), hole = roundRectShape(WX, WY, 0.9);
    const hp = new THREE.Path(); hole.getPoints(8).forEach((q, k) => (k ? hp.lineTo(q.x, q.y) : hp.moveTo(q.x, q.y))); hp.closePath(); plate.holes.push(hp);
    const front = new THREE.Mesh(new THREE.ExtrudeGeometry(plate, { depth: 1.2, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 3, curveSegments: 10 }), gun);
    front.position.set(0, CY, -1.2); C.add(front); this.frontMesh = front;
    const body = new THREE.Mesh(new RoundedBoxGeometry(BW - 0.8, BH - 0.8, BD - 3.6, 4, 0.7), gunDark); body.position.set(0, CY, -3.6 - (BD - 3.6) / 2); C.add(body);   // 窓の奥（CD が立つ所）より後ろだけ
    for (const s of [-1, 1]) { const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, WY, 2.4), gunDark); wall.position.set(s * (WX / 2 + 0.15), CY, -2.3); C.add(wall); }
    for (const s of [-1, 1]) { const wall = new THREE.Mesh(new THREE.BoxGeometry(WX, 0.3, 2.4), gunDark); wall.position.set(0, CY + s * (WY / 2 + 0.15), -2.3); C.add(wall); }
    // 窓の銀の縁・上下の銀の帯・四隅のねじ
    const lip = roundRectShape(WX + 1.0, WY + 1.0, 1.2), lh = roundRectShape(WX, WY, 0.9);
    const lp = new THREE.Path(); lh.getPoints(8).forEach((q, k) => (k ? lp.lineTo(q.x, q.y) : lp.moveTo(q.x, q.y))); lp.closePath(); lip.holes.push(lp);
    const lipM = new THREE.Mesh(new THREE.ExtrudeGeometry(lip, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 }), alu); lipM.position.set(0, CY, 0.25); C.add(lipM);
    for (const y of [-0.55, -BH + 0.55]) { const s = new THREE.Mesh(new RoundedBoxGeometry(BW - 3, 0.32, 0.3, 2, 0.1), alu); s.position.set(0, y, 0.3); C.add(s); }
    const screwG = new THREE.CylinderGeometry(0.34, 0.38, 0.2, 20), hexG = new THREE.CylinderGeometry(0.16, 0.16, 0.05, 6);
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const x = sx * (BW / 2 - 1.3), y = CY + sy * (BH / 2 - 1.5);
      const sc = new THREE.Mesh(screwG, alu); sc.rotation.x = Math.PI / 2; sc.position.set(x, y, 0.42); C.add(sc);
      const hx = new THREE.Mesh(hexG, gunDark); hx.rotation.x = Math.PI / 2; hx.position.set(x, y, 0.54); C.add(hx);
    }
    this.oldShell = C.children.slice();   // ここまで＝前の板・奥の箱・窓の壁・銀の縁と帯・ねじ（Blender で焼いた形に入れ替える）
    // 窓の奥：暗い背板と、CD の下から当たる琥珀色の光（再生中）
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(WX, WY), new THREE.MeshStandardMaterial({ map: tex(brushedCanvas(), 0.4, 1, Math.PI / 2), color: 0x2a2b30, metalness: 0.9, roughness: 0.45, envMap: this.env, envMapIntensity: 0.5 }));
    backWall.position.set(0, CY, -3.3); C.add(backWall); this.backWall = backWall;
    this.warm = new THREE.Mesh(new THREE.PlaneGeometry(WX * 1.1, WY * 1.5), new THREE.MeshBasicMaterial({ map: this.radialTex(), color: new THREE.Color(1, 0.55, 0.18), ...ADD, opacity: 0 }));
    this.warm.position.set(0, CY - 4.2, -3.1); C.add(this.warm); this.warmK = 0;
    // CD（立てて並べる）と、後ろの軸
    this.discs = this.covers.map((cov, i) => {
      const dc = discCanvas(cov, i), ct = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.maxAniso; return t; };
      const face = new THREE.MeshPhysicalMaterial({ map: ct(dc.col, true), bumpMap: ct(dc.bmp), bumpScale: 0.6, roughnessMap: ct(dc.rgh), roughness: 1, metalness: 0.55, envMap: this.env, envMapIntensity: 1.25,
        iridescence: 0.7, iridescenceIOR: 1.55, iridescenceThicknessRange: [220, 680], clearcoat: 1, clearcoatRoughness: 0.03, anisotropy: 0.8 });
      const holder = new THREE.Group(); holder.position.set(this.discX(i), CY, -2.0); C.add(holder);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.12, 96), [new THREE.MeshStandardMaterial({ color: 0xcfd6dc, metalness: 1, roughness: 0.2, envMap: this.env }), face, face]);
      m.rotation.x = Math.PI / 2; m.userData.index = i; holder.add(m);
      m.material[0].color.set(0x6d757e); m.material[0].roughness = 0.08; m.material[0].metalness = 0.2;   /* 縁は透明な樹脂の切り口 */
      this._rainbow ||= new THREE.CanvasTexture(rainbowCanvas());
      const rb = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), new THREE.MeshBasicMaterial({ map: this._rainbow, ...ADD, opacity: 0.22, depthWrite: false }));
      rb.position.z = 0.075; rb.renderOrder = 6; holder.add(rb);
      const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 24), alu); spindle.rotation.x = Math.PI / 2; spindle.position.z = -0.7; holder.add(spindle);
      return { holder, m, face, rb: holder.children[holder.children.length - 1], out: 0, spin: i * 1.3 };
    });
    // 選んでいる CD の右半分にかかるオレンジの光（1つだけで滑って移る）
    this.arc = new THREE.Group(); this.arc.position.set(this.discX(0), CY, -1.3); C.add(this.arc);
    this.arcCore = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.1, 16, 128, Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.42, 0.12).multiplyScalar(3), ...ADD }));
    this.arcHalo = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.45, 16, 128, Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.3, 0.08), ...ADD, opacity: 0.2 }));
    for (const a of [this.arcCore, this.arcHalo]) { a.rotation.z = -Math.PI * 0.5; this.arc.add(a); }
    // レールと押さえの台車・腕（付け根を軸に弧を描いて振り下りる）
    const rail = new THREE.Mesh(new RoundedBoxGeometry(WX - 1, 0.36, 0.4, 2, 0.12), alu); rail.position.set(0, CY + WY / 2 - 0.45, -0.7); C.add(rail);
    const car = this.carriage = new THREE.Group(); car.position.set(this.discX(0), CY + WY / 2 - 0.45, -0.4); C.add(car);
    car.add(new THREE.Mesh(new RoundedBoxGeometry(3.4, 1.0, 1.1, 3, 0.25), alu));
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.3, 16), gunDark); pin.rotation.x = Math.PI / 2; pin.position.set(2.0, 0, 0.3); car.add(pin);
    const armG = this.armG = new THREE.Group(); armG.position.set(2.0, 0, 0.55); car.add(armG);
    const toHub = new THREE.Vector2(-2.0, CY - (CY + WY / 2 - 0.45)); this.armLen = toHub.length(); this.armDown = Math.atan2(toHub.y, toHub.x); this.armUp = -0.12;
    const arm = new THREE.Mesh(new RoundedBoxGeometry(this.armLen, 0.5, 0.36, 2, 0.15), alu); arm.position.x = this.armLen / 2; armG.add(arm);
    const hubTex = new THREE.CanvasTexture(conicCanvas()); hubTex.colorSpace = THREE.SRGBColorSpace;
    this.hub = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.5, 64), [new THREE.MeshStandardMaterial({ color: 0xc4cad0, metalness: 1, roughness: 0.28, envMap: this.env }), new THREE.MeshStandardMaterial({ map: hubTex, metalness: 1, roughness: 0.2, envMap: this.env, envMapIntensity: 1.3 }), new THREE.MeshStandardMaterial({ color: 0x666666 })]);
    this.hub.rotation.x = Math.PI / 2; this.hub.position.set(this.armLen, 0, 0.15); armG.add(this.hub);
    this.carX = this.discX(0); this.carV = 0; this.clampK = 0;
    // 色ガラスの戸 2 枚（窓の外へ出た分は見えない＝本体の中へしまわれる）。合わせ目にオレンジの細い光
    this.doorPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), WX / 2), new THREE.Plane(new THREE.Vector3(-1, 0, 0), WX / 2)];
    this.doorWorld = this.doorPlanes.map(p => p.clone());
    const doorMat = new THREE.MeshPhysicalMaterial({ color: 0x0a1218, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.38, depthWrite: false, envMap: this.env, envMapIntensity: 0.45, clearcoat: 1, clearcoatRoughness: 0.03, clippingPlanes: this.doorWorld });
    const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.5, 0.15).multiplyScalar(2.2), toneMapped: false, transparent: true, clippingPlanes: this.doorWorld });
    this.doors = [-1, 1].map(s => {
      const g = new THREE.Group(); g.position.set(s * WX / 4, CY, -0.15); C.add(g);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(WX / 2, WY, 0.12), doorMat); pane.renderOrder = 8; g.add(pane);
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.22, WY - 0.6, 0.14), edgeMat); e.position.x = -s * (WX / 4 - 0.11); e.position.z = 0.04; g.add(e);
      return g;
    });
    this.doorK = 0;
    // 左の青緑の表示窓（VFD）・電源の灯り
    this.vfd = new CanvasPlane(5.6, 4.2, 48, { order: 14 }); this.vfd.mesh.position.set(-BW / 2 + 3.6, CY + 0.4, 0.33); C.add(this.vfd.mesh);
    const vfdBg = new THREE.Mesh(new RoundedBoxGeometry(6.2, 4.8, 0.2, 2, 0.3), new THREE.MeshStandardMaterial({ color: 0x041214, roughness: 0.2, metalness: 0.2, envMap: this.env })); vfdBg.position.set(-BW / 2 + 3.6, CY + 0.4, 0.2); C.add(vfdBg);
    this.pwr = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.45, 0.1).multiplyScalar(3), toneMapped: false, transparent: true }));
    this.pwr.position.set(-BW / 2 + 1.9, CY - 3.6, 0.4); C.add(this.pwr);
    // 右の刻みのつまみ（選ぶと回る）と、音の大きさの LED
    const knurl = new THREE.CanvasTexture(knurlCanvas()); knurl.colorSpace = THREE.SRGBColorSpace; knurl.wrapS = THREE.RepeatWrapping; knurl.repeat.set(8, 1);
    const kSide = M({ map: knurl, color: 0xc8cdd3, metalness: 1, roughness: 0.3, envMapIntensity: 1.2 });
    const kTop = M({ map: new THREE.CanvasTexture(conicCanvas()), color: 0xd0d5da, metalness: 1, roughness: 0.2, envMapIntensity: 1.3 });
    this.knob = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.0, 1.6, 64), [kSide, kTop, kTop]);
    this.knob.rotation.x = Math.PI / 2; this.knob.position.set(BW / 2 - 3.6, CY + 1.2, 0.9); C.add(this.knob);
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.0, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.5, 0.15).multiplyScalar(2.5), toneMapped: false, transparent: true }));
    tick.position.set(0, 0.82, -1.15); tick.rotation.x = -Math.PI / 2; this.knob.add(tick); this.knobTick = tick.material; this.knobA = 0;
    this.meter = [];
    for (let k = 0; k < 8; k++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.9, 0.1), new THREE.MeshBasicMaterial({ color: 0x331a0a, toneMapped: false, transparent: true }));
      l.position.set(BW / 2 - 5.4 + k * 0.52, CY - 3.4, 0.36); C.add(l); this.meter.push(l);
    }
    // 下の赤いドットの LED（曲名が横に流れる）
    this.led = new CanvasPlane(WX - 2, 0.95, 40, { order: 12 }); this.led.tex.anisotropy = 8; this.led.mesh.position.set(0, CY - WY / 2 - 1.05, 0.33); C.add(this.led.mesh); this.ledT = 0;
    // 本体の下に落ちる柔らかい影（浮いている物が、空間に置かれて見える）
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(BW * 1.6, 30), new THREE.MeshBasicMaterial({ map: this.radialTex(), color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.set(2, -BH - 0.25, -6); this.shadow.renderOrder = 1; C.add(this.shadow);
    // 窓の奥の陰：上の縁と左右の壁が落とす影（窓が浅い板ではなく、奥行きのある箱に見える）
    const ao = new THREE.CanvasTexture(aoCanvas());
    const aoPlane = (w, hh, x, y, rot) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: ao, transparent: true, depthWrite: false })); m.position.set(x, y, -3.25); m.rotation.z = rot; m.renderOrder = 2; C.add(m); };
    aoPlane(WX, 3.2, 0, CY + WY / 2 - 1.6, 0);
    aoPlane(WY, 2.2, -WX / 2 + 1.1, CY, -Math.PI / 2);
    aoPlane(WY, 2.2, WX / 2 - 1.1, CY, Math.PI / 2);
    // 右横の CD ケースの束（横に寝かせて積む。上が 1 曲目。選んだケースが手前へ引き出される）
    const S = this.caseStack = new THREE.Group(); S.position.set(BW / 2 + 4.8, -BH, -3.4); C.add(S);
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.9, 7.6, 0.9, 2, 0.3), gunDark); post.position.set(3.9, 3.8, -2.6); S.add(post);
    this.caseLeds = [0, 1, 2].map(k => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.15).multiplyScalar(3), toneMapped: false, transparent: true })); l.position.set(3.9, 5.2 + k * 0.45, -2.1); S.add(l); return l; });
    const clear = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.22, depthWrite: false, envMap: this.env, envMapIntensity: 1.1, clearcoat: 1 });
    this.cases = TRACKS.map((tr, i) => {
      const g = new THREE.Group(); g.position.set(0, (N - 1 - i) * 1.08 + 0.55, 0); S.add(g);
      const spine = new THREE.CanvasTexture(spineCanvas(tr, i, this.covers[i])); spine.colorSpace = THREE.SRGBColorSpace; spine.anisotropy = 8;
      const top = new THREE.CanvasTexture(this.covers[i]); top.colorSpace = THREE.SRGBColorSpace;
      const inner = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.86, 6.6), [clear, clear, new THREE.MeshStandardMaterial({ map: top, roughness: 0.5, envMap: this.env, envMapIntensity: 0.3 }), clear, new THREE.MeshStandardMaterial({ map: spine, roughness: 0.45, envMap: this.env, envMapIntensity: 0.3 }), clear]);
      g.add(inner);
      return { g, k: 0 };
    });
  }

  // ---- 画面の中の空間（平たい UI ではなく、画面の奥に夜の街が広がる「のぞき窓」）----
  //   奥から：夜の街の絵（ネオンがまたたき、雨が降る）・漂う霞・手前へ流れるネオンの格子の床・宙に浮く CD ケース 6 枚・光の粒。
  //   選んだ曲のケースは手前へ出て、こちらを向き、中の CD が右へ滑り出して回る。
  //   作り：空間の物は画面の四角（目の位置から見た窓）で切り取る。描く前に窓の中の奥行きを奥へ戻し（筐体の奥の箱に隠されない）、
  //         描いた後に窓の面へ奥行きを書き戻す（窓より奥の物が、後から描く物の前に出ない）
  buildSpace() {
    const W = this.W, H = this.H;
    const S = this.space = new THREE.Group(); this.slab.add(S); this.layers.push([S, -2.2]);
    this.spaceClip = [0, 1, 2, 3].map(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e4));
    this.spaceMats = [];
    const sm = this.smat = (m, base = 1) => { m.clippingPlanes = this.spaceClip; m.transparent = true; m.userData.base = base; this.spaceMats.push(m); return m; };
    this.scenes = [];
    const add = (o, order) => { o.renderOrder = order; S.add(o); return o; };
    // 窓の中の奥行きを奥へ戻す板（色は描かない）
    const reset = new THREE.Mesh(new THREE.PlaneGeometry(W * 30, H * 30), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth, clippingPlanes: this.spaceClip, transparent: true }));
    reset.position.z = -400; add(reset, 2.9);   // 箱の部屋（奥行き 160cm）より奥
    // 奥：夜の街（ネオンのまたたき・雨・ゆっくり寄る）
    const tex = new THREE.TextureLoader().load('assets/music_space/room.jpg'); /* Firefly Image 5 で作った夜の音楽ラウンジ（奥の大きな窓に雨の街） */ tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.maxAniso;
    this.cityU = { uTex: { value: tex }, uT: { value: 0 }, uBeat: { value: 0 }, uHue: { value: new THREE.Color() } };
    const RW = 68, RH = RW / 1.2, RC = 80;   // 口の幅・高さ・絵を撮った目の距離（奥行きは RC×(1/0.336−1)）
    this.roomFloorY = -H / 2 - 8;
    const city = new THREE.Mesh(roomBoxGeometry({ Wr: RW, Hr: RH, D: RC * (1 / 0.336 - 1), cam: new THREE.Vector3(0, 0.464 * RH, RC), vRange: [-0.108, 1.353] }), sm(new THREE.ShaderMaterial({
      uniforms: this.cityU, depthWrite: true, toneMapped: false, side: THREE.DoubleSide,
      clipping: true,
      vertexShader: `#include <clipping_planes_pars_vertex>
varying vec2 vUv; void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
#include <clipping_planes_vertex>
}`,
      fragmentShader: `#include <clipping_planes_pars_fragment>
        uniform sampler2D uTex; uniform float uT, uBeat, opacity; uniform vec3 uHue; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          #include <clipping_planes_fragment>
          vec2 uv = (vUv - 0.5) / (1.0 + 0.025 * sin(uT * 0.04)) + 0.5 + vec2(sin(uT * 0.021), cos(uT * 0.017)) * 0.006;
          vec3 c = texture2D(uTex, uv).rgb;
          float mx = max(c.r, max(c.g, c.b)), sat = mx - min(c.r, min(c.g, c.b));
          vec2 cell = floor(uv * vec2(28.0, 16.0));
          float blink = step(0.93, h(cell + floor(uT * 2.3))) * (0.5 + 0.5 * sin(uT * 31.0 + h(cell) * 40.0));
          c *= 1.0 + smoothstep(0.25, 0.55, sat) * smoothstep(0.35, 0.8, mx) * (0.35 * blink + 0.3 * uBeat);   // ネオンがまたたく・拍で光る
          vec2 r = vec2(uv.x * 220.0, uv.y * 7.0 + uT * 5.5 + h(vec2(floor(uv.x * 220.0), 0.0)) * 9.0);
          float win = smoothstep(0.37, 0.4, uv.x) * smoothstep(0.63, 0.6, uv.x) * smoothstep(0.37, 0.4, uv.y) * smoothstep(0.74, 0.71, uv.y);
          c += vec3(0.55, 0.75, 1.0) * step(0.982, h(floor(r))) * pow(fract(r.y), 3.0) * 0.5 * win;          // 奥の窓に雨の筋
          c *= 1.0 + 0.06 * sin(uT * 1.7 + uv.x * 3.0) * (1.0 - win);                                          // 灯りのゆらぎ
          c = pow(c, vec3(1.12)) * 0.85;   // 工房の露出と光のにじみの中でも白っぽくならないよう、暗く締める
          c *= smoothstep(-0.12, 0.04, vUv.y) * smoothstep(1.16, 0.98, vUv.y);   // 絵の外（口の近くの床・天井）を暗く   // 霞んだ絵を締める（暗い所を沈め、ネオンを残す）
          gl_FragColor = vec4(c, opacity);
        }`,
    })));
    city.material.uniforms.opacity = { value: 1 }; this.cityMat = city.material; city.position.set(0, this.roomFloorY, -5); city.visible = false;   // （箱の部屋は劇場の層の板に置き換えた）
    // ---- オモチャの劇場：部屋の絵を奥行きの AI（Depth Anything V2 Small）で 6 層に切った板を、奥行きをずらして吊る ----
    //   tools：scratch の make_layers.py。各層は紙の白いふち付きの切り抜き（いちばん奥は穴を埋めてある）
    //   見る人の目（画面から約 140cm）から見て元の絵の構図になるよう、奥の板ほど大きくする
    const LAY = [{"file": "L0.jpg", "depth": 0.08445517718791962}, {"file": "L1.png", "depth": 0.3052058815956116, "box": [0.01636904761904762, 0.0, 0.9955357142857143, 0.7799479166666666]}, {"file": "L2.png", "depth": 0.43332362174987793, "box": [0.0, 0.0, 1.0, 0.81640625]}, {"file": "L3.png", "depth": 0.5268319249153137, "box": [0.0, 0.1328125, 1.0, 0.8671875]}, {"file": "L4.png", "depth": 0.6784477829933167, "box": [0.0, 0.60546875, 1.0, 0.9361979166666666]}, {"file": "L5.png", "depth": 0.8842794895172119, "box": [0.0, 0.91015625, 1.0, 1.0]}], ZS = [-150, -80, -58, -42, -30, -20], DE = 140, WB = W * 1.12, HB = WB * 768 / 1344, YC = -1.5;
    this.flats = [];
    const tl = new THREE.TextureLoader();
    [].forEach((L, k) => {   // （部屋の絵の層はやめた。曲ごとの紙細工の場面に置き換え：buildScene）
      const z = ZS[k] ?? -20, s = (DE - z) / DE, Wk = WB * s, Hk = HB * s, b = L.box || [0, 0, 1, 1];
      const t = tl.load('assets/music_space/layers/' + L.file); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.maxAniso;
      const geo = new THREE.PlaneGeometry((b[2] - b[0]) * Wk, (b[3] - b[1]) * Hk);
      let m;
      if (k === 0) { t.colorSpace = THREE.NoColorSpace; this.cityU.uTex.value = t; m = new THREE.Mesh(geo, city.material); }   /* 自前のシェーダーは色をそのまま出すので、絵の色もそのまま読む */   // いちばん奥は雨・灯りのゆらぎの付いた絵
      else m = new THREE.Mesh(geo, sm(new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.08, depthWrite: true, toneMapped: false, color: new THREE.Color(0.9, 0.9, 0.92) }), 1));
      const g = new THREE.Group(); g.position.set(((b[0] + b[2]) / 2 - 0.5) * Wk, (0.5 - (b[1] + b[3]) / 2) * Hk + YC * s, z); g.add(m); m.renderOrder = 3.0 + k * 0.01; S.add(g);
      // 吊り糸（細い線が上へ伸びる。オモチャの劇場の板は上から吊ってある）
      if (k > 0 && k < 4) { const hh = (b[3] - b[1]) * Hk / 2, ww = (b[2] - b[0]) * Wk / 2;
        for (const sx of [-0.7, 0.7]) { const wg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx * ww, hh, 0.05), new THREE.Vector3(sx * ww, hh + 80, 0.05)]); const ln = new THREE.Line(wg, sm(new THREE.LineBasicMaterial({ color: 0xd8d0c0, transparent: true }), 0.35)); ln.renderOrder = 3.0 + k * 0.01; g.add(ln); } }
      this.flats.push({ g, k, x: g.position.x, y: g.position.y });
    });
    // 額縁（画面のすぐ奥。真ん中が舞台）と、左右の赤い幕（点く時に左右へ開く）・足元の灯り
    const pc = new THREE.CanvasTexture(prosceniumCanvas(2048, 1214)); pc.colorSpace = THREE.SRGBColorSpace; pc.anisotropy = this.maxAniso;
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, H + 0.6), sm(new THREE.MeshStandardMaterial({ map: pc, alphaTest: 0.5, metalness: 0.55, roughness: 0.45, envMap: this.env, envMapIntensity: 0.6, depthWrite: true }), 1));
    frame.position.z = -2.6; frame.renderOrder = 3.6; S.add(frame);
    const ct = new THREE.CanvasTexture(curtainCanvas()); ct.colorSpace = THREE.SRGBColorSpace;
    this.curtains = [-1, 1].map(sx => { const m = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.48, H * 0.92, 24, 1), sm(new THREE.MeshStandardMaterial({ map: ct, roughness: 0.85, metalness: 0, envMap: this.env, envMapIntensity: 0.4, depthWrite: true, side: THREE.DoubleSide }), 1)); m.renderOrder = 3.55; m.position.set(sx * W * 0.25, -H * 0.05, -3.4); S.add(m); return { m, sx, base: m.geometry.attributes.position.array.slice() }; });
    // 舞台の木の床（紙に描いた板目。舞台の奥へ伸びる）
    { const fc = document.createElement('canvas'); fc.width = 1024; fc.height = 512; const fg = fc.getContext('2d');
      fg.fillStyle = '#6a4024'; fg.fillRect(0, 0, 1024, 512);
      for (let x = 0; x < 1024; x += 64) { fg.fillStyle = `hsl(25,${38 + (x * 7) % 12}%,${22 + (x * 13) % 9}%)`; fg.fillRect(x, 0, 62, 512); fg.fillStyle = 'rgba(0,0,0,.35)'; fg.fillRect(x + 62, 0, 2, 512); for (let k = 0; k < 6; k++) { fg.strokeStyle = 'rgba(0,0,0,.12)'; fg.beginPath(); fg.moveTo(x + 8 + k * 9, 0); fg.bezierCurveTo(x + 14 + k * 9, 200, x + 2 + k * 9, 320, x + 10 + k * 9, 512); fg.stroke(); } }
      const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = this.maxAniso;
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.05, 14), sm(new THREE.MeshStandardMaterial({ map: ft, roughness: 0.6, metalness: 0.1, envMap: this.env, envMapIntensity: 0.5, depthWrite: true }), 1));
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, -H / 2 + 0.4, -9.5); floor.renderOrder = 3.5; S.add(floor); }
    // スポットライト（額縁の上の左右から、舞台へ向けて光の円錐。ゆっくり振る）
    { const cc = document.createElement('canvas'); cc.width = 256; cc.height = 512; const cg = cc.getContext('2d');
      const lg = cg.createLinearGradient(0, 0, 0, 512); lg.addColorStop(0, 'rgba(255,255,255,.55)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); cg.fillStyle = lg;
      cg.beginPath(); cg.moveTo(118, 0); cg.lineTo(138, 0); cg.lineTo(256, 512); cg.lineTo(0, 512); cg.closePath(); cg.fill();
      const side = cg.createLinearGradient(0, 0, 256, 0); side.addColorStop(0, 'rgba(0,0,0,1)'); side.addColorStop(0.3, 'rgba(0,0,0,0)'); side.addColorStop(0.7, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,1)');
      cg.globalCompositeOperation = 'destination-out'; cg.fillStyle = side; cg.fillRect(0, 0, 256, 512);
      const ct2 = new THREE.CanvasTexture(cc);
      this.spots = [-1, 1].map(sx => { const g = new THREE.Group(); g.position.set(sx * W * 0.36, H / 2 - 3.5, -6); S.add(g);
        const geo = new THREE.PlaneGeometry(16, 34); geo.translate(0, -17, 0);
        const m = new THREE.Mesh(geo, sm(new THREE.MeshBasicMaterial({ map: ct2, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), 0.35)); m.renderOrder = 3.64; g.add(m); return { g, m, sx }; }); }
    this.footLights = Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), sm(new THREE.MeshBasicMaterial({ map: this.radialTex(), color: new THREE.Color(1, 0.62, 0.25), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0.5)); m.position.set((i - 4) * W * 0.1, -H / 2 + 1.2, -4); m.renderOrder = 3.62; S.add(m); return m; });
    // 霞（2 枚がゆっくり横へ流れる）
    const fogT = this.radialTex();
    this.fogs = [[-90, 0.05, 0x6fd8ff], [-30, 0.03, 0xffa060]].map(([z, a, col]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(W * 2.4, H * 1.2), sm(new THREE.MeshBasicMaterial({ map: fogT, color: col, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), a)); m.position.set(0, -6, z); return add(m, 3.1); });
    // ネオンの格子の床（奥へ遠ざかり、ゆっくり手前へ流れる）
    const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gg = gc.getContext('2d');
    gg.strokeStyle = 'rgba(120,235,255,0.9)'; gg.lineWidth = 3; gg.strokeRect(0, 0, 256, 256);
    gg.strokeStyle = 'rgba(120,235,255,0.25)'; gg.lineWidth = 1; gg.beginPath(); gg.moveTo(128, 0); gg.lineTo(128, 256); gg.moveTo(0, 128); gg.lineTo(256, 128); gg.stroke();
    this.gridTex = new THREE.CanvasTexture(gc); this.gridTex.wrapS = this.gridTex.wrapT = THREE.RepeatWrapping; this.gridTex.repeat.set(14, 18); this.gridTex.anisotropy = this.maxAniso;
    const fade = document.createElement('canvas'); fade.width = 4; fade.height = 256; const fg = fade.getContext('2d'), lg = fg.createLinearGradient(0, 0, 0, 256);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.35, 'rgba(255,255,255,0.6)'); lg.addColorStop(1, 'rgba(255,255,255,1)'); fg.fillStyle = lg; fg.fillRect(0, 0, 4, 256);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, 90), sm(new THREE.MeshBasicMaterial({ map: this.gridTex, alphaMap: new THREE.CanvasTexture(fade), color: new THREE.Color(0.5, 1.4, 1.7), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0.55));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, -H / 2 - 1.5, -45);   // （部屋の絵に床があるので置かない）
    const floorDark = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, 90), sm(new THREE.MeshBasicMaterial({ color: 0x030408, depthWrite: true }), 0.75));
    floorDark.rotation.x = -Math.PI / 2; floorDark.position.set(0, -H / 2 - 1.55, -45);
    // キャラクター（Firefly で緑の地に描いて切り抜いた DJ）。足元を軸に、拍に合わせて小さく揺れ、息をする
    const djTex = new THREE.TextureLoader().load('assets/music_space/dj_paper.png'); /* 白い紙のふち付き（ペーパーマリオの切り抜き） */ djTex.colorSpace = THREE.SRGBColorSpace; djTex.anisotropy = this.maxAniso;
    const djH = 32, dj = new THREE.Mesh(new THREE.PlaneGeometry(djH * 513 / 1002, djH), sm(new THREE.MeshBasicMaterial({ map: djTex, alphaTest: 0.04, depthWrite: false, toneMapped: false, color: 0xdedede, side: THREE.DoubleSide }), 1));
    this.djFace = 1; this.djRot = 0; this.djHopT = -9; this.djSel = -1;
    dj.position.y = djH / 2; this.dj = new THREE.Group(); this.djBaseY = -H / 2 + 1.5; this.dj.position.set(-19, this.djBaseY, -30); this.dj.scale.setScalar(0.5); this.dj.add(dj); dj.renderOrder = 3.25; S.add(this.dj);
    this.djShadow = add(new THREE.Mesh(new THREE.PlaneGeometry(14, 4), sm(new THREE.MeshBasicMaterial({ map: this.radialTex(), color: 0x000000, depthWrite: false }), 0.6)), 3.22);
    this.djShadow.rotation.x = -Math.PI / 2; this.djShadow.position.set(-19, -H / 2 + 1.6, -30);
    // 宙に浮く CD ケース 6 枚（選んだケースは手前へ出て、中の CD が滑り出て回る）
    const clear = sm(new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.06, depthWrite: false, envMap: this.env, envMapIntensity: 0.9, clearcoat: 1 }), 0.12);
    const backM = sm(new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.4, metalness: 0.3, envMap: this.env }), 1);
    this.halo = add(new THREE.Mesh(new THREE.PlaneGeometry(15, 15), sm(new THREE.MeshBasicMaterial({ map: this.radialTex(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0.22)), 3.3);
    this.holoMats = [];
    this.spaceCases = TRACKS.map((tr, i) => {
      const g = new THREE.Group(); S.add(g);
      const spine = new THREE.CanvasTexture(spineCanvas(tr, i, this.covers[i])); spine.colorSpace = THREE.SRGBColorSpace;
      const side = sm(new THREE.MeshBasicMaterial({ map: spine, toneMapped: false }), 1);
      // 厚いカード（2.2cm）。表は透明で、中に 3 層の絵を奥行きをずらして重ねる（頭を動かすと層がずれる）
      const box = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 2.2), [side, side, side, side, clear, backM]); box.renderOrder = 3.36; g.add(box);
      const L = artLayers(tr, i, 512), layerMats = [];
      [[L.bg, -0.95, 7.8, 3.37], [L.sun, -0.25, 7.6, 3.375], [L.fg, 0.55, 7.8, 3.38]].forEach(([cv, z, sz, ro]) => {
        const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        const m = sm(new THREE.MeshBasicMaterial({ map: t, toneMapped: false, depthWrite: false }), 1); layerMats.push(m);
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), m); pl.position.z = z; pl.renderOrder = ro; g.add(pl);
      });
      const holoM = sm(new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, opacity: { value: 1 }, uK: { value: 0 } }, vertexShader: HOLO_VERT, fragmentShader: HOLO_FRAG, clipping: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0.5);
      const holo = new THREE.Mesh(new THREE.PlaneGeometry(7.9, 7.9), holoM); holo.position.z = 1.12; holo.renderOrder = 3.39; g.add(holo); this.holoMats.push(holoM);
      const skin = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), clear); skin.position.z = 1.11; skin.renderOrder = 3.395; g.add(skin);   // 表の透明の樹脂（映り込み）
      // CD はカードの後ろにあり、選ぶと右へ滑り出て回る
      const dt = new THREE.CanvasTexture(discCanvas(this.covers[i])); dt.colorSpace = THREE.SRGBColorSpace; dt.anisotropy = 8;
      const dface = sm(new THREE.MeshPhysicalMaterial({ map: dt, metalness: 0.35, roughness: 0.22, envMap: this.env, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 720], clearcoat: 1 }), 1);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.1, 96), [sm(new THREE.MeshStandardMaterial({ color: 0xcfd6dc, metalness: 1, roughness: 0.2, envMap: this.env }), 1), dface, dface]);
      disc.rotation.x = Math.PI / 2; disc.position.z = -1.35; disc.renderOrder = 3.35; g.add(disc);
      const k = i - (N - 1) / 2;
      g.scale.setScalar(0.55); return { g, disc, layerMats, holoM, k, home: new THREE.Vector3(k * 5.2, -12.2 + Math.abs(k) * 0.25, -9 - Math.abs(k) * 0.8), s: 0, v: 0, spin: 0 };
    });
    // 紙の音符（再生した時に、選んだカードから「ぽん」と飛び出して、くるくる回りながら舞い上がる）
    this.notes = Array.from({ length: 14 }, (_, k) => {
      const t = new THREE.CanvasTexture(noteCanvas(k)); t.colorSpace = THREE.SRGBColorSpace;
      const nm = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, alphaTest: 0.05, depthWrite: false, toneMapped: false, transparent: true });   // 窓で切り取らない（枠の外へ飛び出す）
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), nm); this.noteMats = (this.noteMats || []).concat(nm);
      m.renderOrder = 4.4; /* 窓の面の奥行きを書く前に描く（窓の中では見え、筐体の陰では隠れ、手前へ出ると前に見える） */ m.visible = false; S.add(m); return { m, life: 0, v: new THREE.Vector3(), spin: 0 };
    });
    this.noteI = 0;
    // ---- 画面の UI の案（U キー・?ui=1〜3 で切り替え）----
    //   1 カードと帯：舞台の手前に CD のカードの列、下に再生の帯
    //   2 吊り看板　：舞台の真ん中に曲名の紙の看板を糸で吊る（曲が変わると吊り上げて掛け替える）。進みは足元の灯りが左から灯る
    //   3 電球看板　：額縁の上の看板に、曲名が電球の文字で流れる（光が追いかける）。進みは看板の下の金の線
    this.uiMode = +(new URLSearchParams(location.search).get('ui') || 2);
    this.signG = new THREE.Group(); this.signG.position.set(0, 6.5, -11); S.add(this.signG);
    this.sign = new CanvasPlane(19, 8.4, 50, { order: 3.58, normal: true }); this.sign.tex.anisotropy = this.maxAniso; this.sign.mat.color.setScalar(0.6); this.signG.add(this.sign.mesh);   /* 紙が光のにじみで白く飛ばないよう暗く */
    for (const sx of [-7, 7]) { const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx, 4.1, -0.05), new THREE.Vector3(sx, 40, -0.05)]), sm(new THREE.LineBasicMaterial({ color: 0xd8cfbf }), 0.7)); ln.renderOrder = 3.57; this.signG.add(ln); }
    this.signShown = -1; this.signLiftT = -9;
    this.marq = new CanvasPlane(W * 0.66, 2.5, 64, { order: 3.66, normal: true }); this.marq.mesh.position.set(0, H / 2 - 1.85, -2.45); S.add(this.marq.mesh); this.marqT = 0;
    this.progLine = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.62, 0.16), sm(new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.35).multiplyScalar(2), depthWrite: false, toneMapped: false }), 1));
    this.progLine.geometry.translate(W * 0.31, 0, 0); this.progLine.position.set(-W * 0.31, H / 2 - 3.3, -2.44); this.progLine.renderOrder = 3.67; S.add(this.progLine);
    // 空間に漂う光の粒
    const n = 220, pp = new Float32Array(n * 3), R = rng(11);
    for (let i = 0; i < n; i++) pp.set([(R() - 0.5) * W * 1.6, (R() - 0.5) * H * 1.4, -4 - R() * 70], i * 3);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    this.spaceDust = add(new THREE.Points(pg, sm(new THREE.PointsMaterial({ color: 0xffd6b0, size: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0.7)), 3.6);
    // 窓の面へ奥行きを書き戻す板（色は描かない）
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true }));
    add(portal, 4.5);
    this.spaceCorners = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  }

  // ---- 曲ごとの場面（紙細工の板の束。src/music_scenes.js が絵を描く）----
  //   板は奥ほど大きくして、見る人の目（約 140cm）から見て描いた構図になるように置く。板の後ろに影の板を落とす
  buildScene(i) {
    const DE = 140, WB = this.W * 1.15;
    if (!this.sceneHolder) { this.sceneHolder = new THREE.Group(); this.space.add(this.sceneHolder); }   // 本体の斜めの向きを打ち消して、場面はいつも見る人の正面を向く
    const g = new THREE.Group(); g.visible = false; this.sceneHolder.add(g);
    const SC = sceneLayers(i), L = SC.layers.slice().sort((a, b) => a.z - b.z);
    // 奥行きを広げる：画面から 20cm より奥は、間隔を 1.9 倍に（奥の板は大きくするので、見た目の構図はそのまま。頭や手で動くと層が大きくずれる）
    const deep = (z) => (z > -20 ? z : -20 + (z + 20) * 1.9);
    const items = L.map((l0, j) => {
      const l = { ...l0, z: deep(l0.z) };
      const s = (DE - l.z) / DE, wf = l.w ?? 1, hf = l.h ?? 0.5, a = l.a || {}, pw = WB * s * wf, ph = WB * s * hf;
      const t = new THREE.CanvasTexture(l.c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.maxAniso;
      if (a.sx || a.sy) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      const geo = new THREE.PlaneGeometry(pw, ph); if (a.sway) geo.translate(0, ph / 2, 0);   // 揺れる物は根元を軸に
      // 手前へ飛び出す板（pop）は窓で切り取らない（額縁や本体の縁を越えて見える）。窓の面の奥行きを書く前に描く
      const wrapM = l.pop ? (mm, b) => { mm.transparent = true; mm.userData.base = b; (this.popMats ||= []).push(mm); return mm; } : this.smat;
      const mat = wrapM(new THREE.MeshBasicMaterial({ map: t, depthWrite: false, toneMapped: false, alphaTest: 0.01, color: l.add ? new THREE.Color(0.4, 0.4, 0.4) : new THREE.Color(0.8, 0.8, 0.82), blending: l.add ? THREE.AdditiveBlending : THREE.NormalBlending }), 1);   /* 工房の光のにじみで白く飛ばないよう少し暗く。光る板は足し算 */
      const m = new THREE.Mesh(geo, mat); m.renderOrder = l.pop ? 4.4 + j * 0.001 : 3.0 + j * 0.01 + 0.005;
      if (l.pop && !l.add) for (const k of [1, 2]) {   // 飛び出す板にも紙の厚み
        const th = new THREE.Mesh(geo, wrapM(new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.3, 0.27, 0.24), depthWrite: false, toneMapped: false, alphaTest: 0.35 }), 1));
        th.position.z = -0.14 * k; th.renderOrder = m.renderOrder - 0.0005; m.add(th);
      }
      const holder = new THREE.Group(); holder.add(m);
      const x = (l.x ?? 0) * WB * s, y = ((l.y ?? 0) + 0.06) * WB * s - (a.sway ? ph / 2 : 0);   /* 場面全体を少し上へ（手前のカードの列と重ならない） */
      holder.position.set(x, y, l.z); g.add(holder);
      if (j > 0 && !l.add && !a.sy && !l.pop) {
        // 紙の板の影：同じ形をぼかした黒を、右下へずらして後ろに置く（柔らかい影。ぼかすので 4 分の 1 の細かさで足りる）
        const sc = document.createElement('canvas'); sc.width = l.c.width / 4; sc.height = l.c.height / 4; const sg = sc.getContext('2d');
        sg.filter = `blur(${Math.max(2, sc.width / 160)}px)`; sg.drawImage(l.c, 0, 0, sc.width, sc.height); sg.filter = 'none'; sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#000'; sg.fillRect(0, 0, sc.width, sc.height);
        const st = new THREE.CanvasTexture(sc);
        const sh = new THREE.Mesh(geo, this.smat(new THREE.MeshBasicMaterial({ map: st, depthWrite: false, toneMapped: false }), 0.6));
        sh.position.set(0.9 * s, -1.0 * s, -0.9 * s); sh.renderOrder = 3.0 + j * 0.01; holder.add(sh);
        // 紙の厚み：少し暗い同じ形を 2 枚、すぐ後ろに重ねる（斜めから見ると切り口の厚みが見える）
        for (const k of [1, 2]) {
          const th = new THREE.Mesh(geo, this.smat(new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.3, 0.27, 0.24), depthWrite: false, toneMapped: false, alphaTest: 0.35 }), 1));
          th.position.z = -0.16 * k * s; th.renderOrder = 3.0 + j * 0.01 + 0.002; holder.add(th);
        }
      }
      const rings = [];
      if (a.ripple) for (let k = 0; k < 7; k++) {   // 湖に広がる波紋（平たい輪が広がって消える）
        const r = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), this.smat(new THREE.MeshBasicMaterial({ color: 0xe8fbff, depthWrite: false, toneMapped: false }), 0.5));
        r.position.set((Math.random() - 0.5) * pw * 0.5, -ph * (0.22 + Math.random() * 0.22), 0.3); r.renderOrder = m.renderOrder + 0.001; holder.add(r); rings.push({ r, ph: Math.random() });
      }
      return { holder, m, mat, t, a, x, y, s, j, pw, rings, z0: l.z };
    });
    // 奥行きに漂う粒（ほこり・光の粒）。手前から奥まで散らばり、頭や手で動くと速さの違いで奥行きが分かる
    const fogC = new THREE.Color(SC.fog), pcol = fogC.clone().lerp(new THREE.Color(1, 0.96, 0.88), 0.6);
    const NP = 520, pp = new Float32Array(NP * 3);
    for (let k = 0; k < NP; k++) { const z = -15 - Math.pow(Math.random(), 0.7) * 300, s = (DE - z) / DE; pp.set([(Math.random() - 0.5) * WB * s * 0.95, (Math.random() - 0.45) * WB * s * 0.5, z], k * 3); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    const pts = new THREE.Points(pg, this.smat(new THREE.PointsMaterial({ map: this.radialTex(), color: pcol, size: 0.55, sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0.55));
    pts.renderOrder = 3.3; g.add(pts);
    // 斜めに差し込む光の筋（板の間を横切って奥行きを見せる）
    const lc = document.createElement('canvas'); lc.width = 64; lc.height = 512; const lgc = lc.getContext('2d');
    const vg = lgc.createLinearGradient(0, 0, 0, 512); vg.addColorStop(0, 'rgba(255,255,255,.9)'); vg.addColorStop(1, 'rgba(255,255,255,0)'); lgc.fillStyle = vg; lgc.fillRect(0, 0, 64, 512);
    const hg = lgc.createLinearGradient(0, 0, 64, 0); hg.addColorStop(0, 'rgba(0,0,0,1)'); hg.addColorStop(0.5, 'rgba(0,0,0,0)'); hg.addColorStop(1, 'rgba(0,0,0,1)'); lgc.globalCompositeOperation = 'destination-out'; lgc.fillStyle = hg; lgc.fillRect(0, 0, 64, 512);
    const ltex = new THREE.CanvasTexture(lc), shafts = [];
    for (let k = 0; k < 4; k++) {
      const geo = new THREE.PlaneGeometry(7 + k * 3, 170); geo.translate(0, -85, 0);
      const m = new THREE.Mesh(geo, this.smat(new THREE.MeshBasicMaterial({ map: ltex, color: pcol, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), 0.09));
      m.position.set((k - 1.5) * 22, 55, -60 - k * 40); m.rotation.set(-0.55, 0, 0.18 - k * 0.05); m.renderOrder = 3.25; g.add(m); shafts.push(m);
    }
    return { g, items, n: items.length, pts, shafts, i };
  }
  // 使わなくなった場面を片付ける（大きな絵を GPU から外す。いつも 2 場面までにする）
  disposeScene(sc) {
    const mats = new Set();
    sc.g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) mats.add(o.material); });
    mats.forEach(m => { m.map?.dispose(); m.dispose(); });
    this.spaceMats = this.spaceMats.filter(m => !mats.has(m));
    if (this.popMats) this.popMats = this.popMats.filter(m => !mats.has(m));
    sc.g.parent?.remove(sc.g); this.scenes[sc.i] = undefined;
  }
  // 板の動き（毎フレーム）。drop＝降りてくる量（0＝舞台の位置、1＝上に吊り上げた所）
  animScene(sc, t, op, beatK) {
    sc.items.forEach(it => {
      const a = it.a, f = a.f ?? 0.5, ph = (a.ph ?? 0) + it.j * 0.7;
      let x = it.x, y = it.y + it.drop * 90;
      if (a.sx) it.t.offset.x = (t * a.sx) % 1;
      if (a.sy) it.t.offset.y = (t * a.sy) % 1;
      if (a.bob) y += Math.sin(t * f * Math.PI * 2 + ph) * a.bob * it.s;
      if (a.sway) it.holder.rotation.z = Math.sin(t * f * Math.PI * 2 + ph) * a.sway + beatK * a.sway * 0.4;
      if (a.spin) it.holder.rotation.z = Math.sin(t * a.spin * Math.PI * 2) * 0.06;
      if (a.rot) it.holder.rotation.z = t * a.rot;
      if (a.pulse) it.mat.opacity *= 0.75 + 0.25 * Math.sin(t * a.pulse * Math.PI * 2 + ph) + beatK * 0.25;
      if (a.flash) { const p = (t * 0.11 + ph * 0.1) % 1; it.mat.opacity *= p < 0.012 || (p > 0.022 && p < 0.03) ? 0.9 : 0; }
      if (a.blink) it.mat.opacity *= 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * a.blink * Math.PI * 2 + ph)) * (Math.random() < 0.03 ? 0.3 : 1) + beatK * 0.2;
      if (a.move) { const span = it.pw / (a.w ?? 1); const u = ((t * a.move + (a.ph ?? 0) * 0.1) % 1 + 1) % 1; x = (u - 0.5) * this.W * 1.6 * it.s * Math.sign(a.move); }
      if (a.flap) it.m.scale.y = 0.55 + 0.45 * Math.abs(Math.sin(t * a.flap + ph));
      if (a.orbit) { const [rx, ry, sp] = a.orbit, an = t * sp * Math.PI * 2; x = it.x + Math.cos(an) * rx * this.W * 1.15 * it.s; y += Math.sin(an) * ry * this.W * 1.15 * it.s; it.holder.position.z = it.z0 + Math.sin(an) * 45; }
      it.rings.forEach(rg => { const k = ((t * 0.45 + rg.ph) % 1); rg.r.scale.set(0.5 + k * 9, (0.5 + k * 9) * 0.28, 1); rg.r.material.opacity *= (1 - k); if (k < 0.02) rg.r.position.x = (Math.random() - 0.5) * it.pw * 0.5; });
      it.holder.position.x = x; it.holder.position.y = y;
      const near = 1 - clamp01((-it.holder.position.z - 20) / 300);
      it.holder.rotation.y = (this.ptrS ?? 0) * 0.16 * near;
      if (!a.add && it.j >= sc.n - 3) it.holder.scale.setScalar(1 + beatK * 0.014 * near);   /* 拍で手前の板が息をする */
    });
    // 粒はゆっくり昇って横へ流れる。光の筋はゆっくり揺れて、明るさが息をする
    if (sc.pts) { sc.pts.position.y = ((t * 0.5) % 8) - 4; sc.pts.position.x = Math.sin(t * 0.1) * 3; }
    sc.shafts?.forEach((m, k) => { m.rotation.z = 0.18 - k * 0.05 + Math.sin(t * 0.17 + k) * 0.05; m.material.opacity *= 0.7 + 0.3 * Math.sin(t * 0.3 + k * 1.7) + beatK * 0.3; });
  }

  // 毎フレーム：窓の切り取り・空間の動き
  updateSpace(dt, t, op, beat) {
    const S = this.space, st = this.st, tr = TRACKS[st.sel];
    S.visible = op > 0.001;
    if (!S.visible) return;
    // 目の位置と窓の 4 辺を通る面で切り取る（頭を動かすと、窓の奥が正しく見える）
    S.updateMatrixWorld();
    const eye = new THREE.Vector3(); (this.camera || { getWorldPosition: (v) => v.set(0, 0, 60) }).getWorldPosition(eye);
    const cw = this.spaceCorners.map(c => c.clone().applyMatrix4(S.matrixWorld));
    const inside = new THREE.Vector3(0, 0, -30).applyMatrix4(S.matrixWorld);
    for (let i = 0; i < 4; i++) { const pl = this.spaceClip[i]; pl.setFromCoplanarPoints(cw[i], cw[(i + 1) % 4], eye); if (pl.distanceToPoint(inside) < 0) pl.negate(); }
    for (const m of this.spaceMats) m.opacity = m.userData.base * op;
    this.cityMat.uniforms.opacity.value = op;
    this.cityU.uT.value = t; this.cityU.uBeat.value = beat; this.cityU.uHue.value.setHSL(tr.hue / 360, 0.9, 0.5);
    this.fogs.forEach((f, k) => { f.position.x = Math.sin(t * (0.05 + k * 0.03) + k) * 10; });
    this.gridTex.offset.y = (this.gridTex.offset.y + dt * (st.paused ? 0.03 : 0.09)) % 1;
    this.spaceDust.rotation.y = Math.sin(t * 0.05) * 0.05; this.spaceDust.position.y = (t * 0.25) % 3;
    const playing = st.playing === st.sel && !st.paused;
    // カード：ばねで「ぽよん」と前へ出る（少し行き過ぎて戻る）。前へ出る時は少し縮んでから伸びる
    this.spaceCases.forEach((c, i) => {
      const sel = i === st.sel, isPlay = i === st.playing && !st.paused;
      c.v += (((sel ? 1 : 0) - c.s) * 160 - c.v * 14) * dt; c.s += c.v * dt;
      const e = c.s, bob = Math.sin(t * 0.9 + i * 1.3) * 0.35, sq = THREE.MathUtils.clamp(c.v * 0.012, -0.12, 0.12);
      c.g.position.set(c.home.x, c.home.y + bob * 0.6 + e * 2.2, c.home.z + e * 3);
      c.g.rotation.set(Math.sin(t * 0.6 + i) * 0.05 - 0.12 * e * Math.sin(t * 0.8), -c.k * 0.16 * (1 - e) + Math.sin(t * 0.5) * 0.3 * e, Math.sin(t * 0.7 + i * 2) * 0.03);
      const s0 = 0.55 * (1 + 0.16 * e); c.g.scale.set(s0 * (1 - sq), s0 * (1 + sq), s0);
      c.layerMats.forEach(m => m.color.setScalar(0.5 + 0.5 * THREE.MathUtils.clamp(e, 0, 1)));
      c.holoM.uniforms.uT.value = t; c.holoM.uniforms.uK.value = THREE.MathUtils.clamp(e, 0, 1); c.holoM.uniforms.opacity.value = c.holoM.opacity;
      c.disc.visible = false;   // 真ん中のレコードは強調しない
    });
    // 紙の音符：再生した瞬間に 6 枚、再生中は 2 拍ごとに 1 枚
    const sel0 = this.uiMode === 2 ? { g: this.signG } : this.uiMode === 3 ? { g: this.marq.mesh } : this.spaceCases[st.sel], emit = (n) => { for (let k = 0; k < n; k++) { const o = this.notes[this.noteI++ % this.notes.length]; o.life = 2.2; o.m.visible = true; o.m.position.set(sel0.g.position.x + (Math.random() - 0.5) * 4, sel0.g.position.y + 3, -6); o.v.set((Math.random() - 0.5) * 10, 6 + Math.random() * 5, 12 + Math.random() * 10); /* 手前へ（画面の外へ）飛び出す */ o.spin = (Math.random() - 0.5) * 8; } };
    if (this.noteBurst) { this.noteBurst = false; emit(6); }
    const nb = Math.floor(t * 1.9 / 2); if (playing && nb !== this.noteBeat) { this.noteBeat = nb; emit(1); }
    this.notes.forEach(o => {
      if (!o.m.visible) return; o.life -= dt; if (o.life <= 0) { o.m.visible = false; return; }
      o.v.y -= 6 * dt; o.v.multiplyScalar(1 - 0.6 * dt); o.m.position.addScaledVector(o.v, dt); o.m.material.opacity = op;
      const age = 2.2 - o.life, pop = age < 0.25 ? 1.35 * Math.sin(age / 0.25 * Math.PI / 2) : 1 + 0.35 * Math.exp(-(age - 0.25) * 6) * Math.cos((age - 0.25) * 18);
      o.m.scale.setScalar(Math.max(0.01, pop) * (o.life < 0.4 ? o.life / 0.4 : 1)); o.m.rotation.z += o.spin * dt; o.m.rotation.y = Math.sin(age * 5) * 0.9;   // 紙がひらひら裏返る
    });
    // ---- UI の案ごとの出し分け ----
    const um = this.uiMode, prog = st.playing === st.sel ? st.pos / st.duration : 0;
    this.spaceCases.forEach(c => (c.g.visible = um === 1));
    this.ui.mesh.visible = um === 1;
    this.dj.visible = false; this.djShadow.visible = false;   // 人は出さない
    this.signG.visible = um === 2; this.marq.mesh.visible = um === 3; this.progLine.visible = um === 3;
    if (um === 2) {
      // 吊り看板：曲が変わると吊り上げて（0.35 秒）、新しい看板を降ろす（弾んで止まり、しばらく揺れる）
      if (this.signShown < 0) { this.signShown = st.sel; this.signLiftT = t - 0.35; }   // 初めは今の曲の看板を降ろす
      if (this.signShown !== st.sel && t - this.signLiftT > 1.0) this.signLiftT = t;
      const u = t - this.signLiftT; let lift = 0;
      if (u < 0.35) lift = easeIn(u / 0.35); else { if (this.signShown !== st.sel) { this.signShown = st.sel; this.signKey = null; } lift = 1 - backOutK((u - 0.35) / 0.6, 1.6); }
      this.signG.position.y = 8.3 + lift * 30; this.signG.scale.setScalar(0.74);
      this.signG.rotation.z = Math.sin(t * 1.3) * (playing ? 0.025 : 0.01) + Math.exp(-Math.max(0, u - 0.95) * 2.5) * Math.sin(u * 9) * 0.06 * (u > 0.95 ? 1 : 0);
      const tr = TRACKS[this.signShown], on = this.signShown === st.playing && !st.paused;
      const key = `${this.signShown}|${on}|${st.notice}|${st.duration}|${Math.floor(st.pos)}`;
      if (key !== this.signKey) { this.signKey = key; this.sign.draw(key, (c, w, h) => {
        c.fillStyle = '#efe4cc'; rr(c, 6, 6, w - 12, h - 12, 18); c.fill();
        c.fillStyle = 'rgba(120,90,60,.08)'; for (let k = 0; k < 900; k++) c.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        c.strokeStyle = '#8a1c24'; c.lineWidth = 6; rr(c, 22, 22, w - 44, h - 44, 12); c.stroke(); c.lineWidth = 2; rr(c, 34, 34, w - 68, h - 68, 8); c.stroke();
        c.fillStyle = '#8a1c24'; for (const [x, y] of [[50, 50], [w - 50, 50], [50, h - 50], [w - 50, h - 50]]) { c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); }
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `600 30px ${UI}`; c.letterSpacing = '10px'; c.fillStyle = '#8a1c24'; c.fillText(`TRACK  ${String(this.signShown + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}`, w / 2, 86);
        let fs = 108; c.letterSpacing = '1px'; do { c.font = `700 ${fs}px Georgia, 'Times New Roman', serif`; fs -= 4; } while (c.measureText(tr.title).width > w - 140 && fs > 40);
        c.fillStyle = '#2a1a14'; c.fillText(tr.title, w / 2, 196);
        c.font = `26px ${UI}`; c.letterSpacing = '4px'; c.fillStyle = '#6a4a3a'; c.fillText(tr.artist.toUpperCase(), w / 2, 270);
        c.font = `600 28px ${MONO}`; c.letterSpacing = '3px'; c.fillStyle = on ? '#8a1c24' : '#8a7a6a';
        c.fillText(on ? `▶  NOW PLAYING   ${fmt(st.pos)} / ${fmt(st.duration)}` : (this.signShown === st.playing && st.notice || 'GRIP TO PLAY'), w / 2, 344);
      }); }
      this.sign.mat.opacity = op;
    }
    if (um === 3) {
      // 電球看板：文字を点の格子に描き、点ごとに電球を灯す。光が右から左へ追いかける
      this.marqT += dt;
      if (this.marqT > 0.06 || !this.marqKey) { this.marqT = 0;
        const tr = TRACKS[st.sel], on = st.playing === st.sel && !st.paused;
        const msg = `   No.${String(st.sel + 1).padStart(2, '0')}  ${tr.title.toUpperCase()}  ${on ? '-  NOW PLAYING  ' + fmt(st.pos) : (st.sel === st.playing && st.notice || '-  GRIP TO PLAY')}   `;
        const ROWS = 9, tc = this._mqc ||= document.createElement('canvas'), g = tc.getContext('2d', { willReadFrequently: true });
        g.font = '10px monospace'; const tw = Math.ceil(g.measureText(msg).width) + 2; tc.width = tw; tc.height = ROWS + 1; g.font = '10px monospace'; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.fillText(msg, 0, 0);
        const data = g.getImageData(0, 0, tw, ROWS + 1).data;
        if (this._mqMsg !== tr.title) { this._mqMsg = tr.title; this.mqScroll = 0; }
        this.mqScroll = (this.mqScroll || 0) + 1;
        this.marqKey = `${msg}|${this.mqScroll}`;
        this.marq.draw(this.marqKey, (c, w, h) => {
          c.fillStyle = '#140c0a'; rr(c, 0, 0, w, h, 14); c.fill(); c.strokeStyle = 'rgba(255,190,110,.8)'; c.lineWidth = 4; rr(c, 4, 4, w - 8, h - 8, 12); c.stroke();
          const P = (h - 24) / ROWS, cols = Math.floor((w - 24) / P);
          for (let x = 0; x < cols; x++) for (let y = 0; y < ROWS; y++) {
            const u = (x + this.mqScroll) % tw, on2 = data[(y * tw + u) * 4 + 3] > 90, chase = ((x + this.mqScroll * 0) % 4) === (Math.floor(t * 8) % 4);
            c.fillStyle = on2 ? (chase ? '#fff6d8' : '#ffc45a') : 'rgba(90,60,30,.35)';
            if (on2) { c.shadowColor = '#ffb040'; c.shadowBlur = 10; } else c.shadowBlur = 0;
            c.beginPath(); c.arc(12 + x * P + P / 2, 12 + y * P + P / 2, on2 ? P * 0.36 : P * 0.22, 0, 7); c.fill();
          }
          c.shadowBlur = 0;
        });
      }
      this.marq.mat.opacity = op; this.progLine.scale.x = Math.max(0.001, prog);
    }
    // 足元の灯り：吊り看板の時は、曲の進みに合わせて左から灯る
    if (um === 2) this.footLights.forEach((m, i) => { const lit = (i + 0.5) / this.footLights.length <= prog || (st.paused && i === 0); m.material.userData.base = lit ? 0.9 : 0.12; });
    else this.footLights.forEach(m => (m.material.userData.base = 0.5));
    // 場面：曲が変わったら、今の板を奥から順に上へ吊り上げ、新しい板を奥から順に上から降ろす（着地で少し弾む）
    if (this.sceneSel !== st.sel) {
      if (this.sceneOut && this.sceneOut !== this.sceneCur && this.sceneOut !== this.scenes[st.sel]) this.disposeScene(this.sceneOut);   // 入れ替えの途中でさらに替えた時、消えかけの場面を残さない
      if (this.sceneCur) { this.sceneOut = this.sceneCur; this.sceneOutT = t; }
      this.sceneCur = this.scenes[st.sel] ||= this.buildScene(st.sel); this.sceneCur.g.visible = true;
      this.sceneInT = t + (this.sceneOut ? 0.6 : 0); this.sceneSel = st.sel;
    }
    // 場面は本体の斜めを打ち消して正面を向き、さらにひとりでにゆっくり見回す（頭を動かさなくても、層の間がずれて奥行きが見える）
    if (this.sceneHolder) {
      this.sceneHolder.rotation.y = -this.unit.rotation.y + Math.sin(t * 0.13) * 0.09 + Math.sin(t * 0.31) * 0.02;
      this.sceneHolder.rotation.x = -(this.unit.rotation.x + this.hinge.rotation.x) + Math.sin(t * 0.09 + 1) * 0.04;
      this.sceneHolder.position.z = Math.sin(t * 0.07) * 6;   // ゆっくり寄ったり引いたりする
    }
    if (this.popMats) for (const m of this.popMats) m.opacity = m.userData.base * op;
    if (!this.sceneOut && op < 0.95) this.sceneInT = t + 0.9;   // 画面が点いて幕が開く時に、舞台へ降りてくる
    // 手やマウスの左右に、板が少し傾く（手前の板ほど大きく）。しばらく動かないと正面へ戻る
    { const live = this.pointer && t - this.pointer.t < 2.5 ? this.pointer.x : 0; this.ptrS = (this.ptrS ?? 0) + (live - (this.ptrS ?? 0)) * Math.min(1, dt * 4); }
    const beatK = playing ? beat : 0;
    if (this.sceneOut) {
      const so = this.sceneOut, u0 = t - this.sceneOutT;
      so.items.forEach(it => { it.drop = easeIn((u0 - it.j / so.n * 0.3) / 0.4); });
      this.animScene(so, t, op, beatK);
      if (u0 > 0.8) { so.g.visible = false; this.sceneOut = null; this.disposeScene(so); }
    }
    { const sc = this.sceneCur, u1 = t - this.sceneInT;
      sc.items.forEach(it => { const u = (u1 - it.j / sc.n * 0.45) / 0.55; it.drop = u <= 0 ? 1 : 1 - backOutK(u, 1.2); });
      this.animScene(sc, t, op, beatK); }
    // 幕：入れ替えの間はほとんど閉じて、新しい曲名の札を出す。画面が点いた時は、閉じた幕に札を出してから開ける
    const swap = this.sceneOut ? Math.sin(Math.PI * clamp01((t - this.sceneOutT) / 1.4)) : 0;
    if (op < 0.95 || this.curtainT0 == null) this.curtainT0 = t;
    const openK = easeIO(clamp01((t - (this.curtainT0 ?? t) - 0.7) / 1.1));
    const openEff = openK * (1 - 0.92 * swap);
    if (!this.ccard) {
      this.ccard = new CanvasPlane(17, 7.4, 50, { order: 3.66, normal: true }); this.ccard.mesh.position.set(0, -0.5, -3.0); this.space.add(this.ccard.mesh); this.ccard.mat.color.setScalar(0.75);
    }
    { const tr = TRACKS[st.sel], k = clamp01((0.55 - openEff) / 0.35);
      this.ccard.mesh.visible = k > 0.01; this.ccard.mat.opacity = k * op; this.ccard.mesh.scale.setScalar(0.9 + 0.1 * easeIO(k));
      if (k > 0.01) this.ccard.draw(`cc${st.sel}`, (c, w, h) => {
        c.fillStyle = '#1a0a0c'; rr(c, 4, 4, w - 8, h - 8, 20); c.fill();
        c.strokeStyle = '#d9a24a'; c.lineWidth = 6; rr(c, 16, 16, w - 32, h - 32, 14); c.stroke(); c.lineWidth = 2; rr(c, 28, 28, w - 56, h - 56, 10); c.stroke();
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `600 28px ${UI}`; c.letterSpacing = '12px'; c.fillStyle = '#d9a24a'; c.fillText('NOW  SHOWING', w / 2, 74);
        let fs = 96; c.letterSpacing = '1px'; do { c.font = `700 ${fs}px Georgia, 'Times New Roman', serif`; fs -= 4; } while (c.measureText(tr.title).width > w - 120 && fs > 40);
        c.fillStyle = '#f6e7c8'; c.fillText(tr.title, w / 2, 178);
        c.font = `24px ${UI}`; c.letterSpacing = '8px'; c.fillStyle = 'rgba(217,162,74,.85)'; c.fillText(`No.${String(st.sel + 1).padStart(2, '0')}  ·  MV-07  THEATRE  OF  SOUND`, w / 2, 280);
      }); }
    // 劇場：板は吊られてゆっくり揺れる（手前の板ほど大きく）。幕は点くと左右へ開き、裾が波打つ
    this.flats.forEach(f => { if (!f.k) return; const a = 0.4 + f.k * 0.25; f.g.position.x = f.x + Math.sin(t * 0.35 + f.k * 1.3) * 0.25 * a; f.g.position.y = f.y + Math.sin(t * 0.6 + f.k * 2.1) * 0.18 * a; f.g.rotation.z = Math.sin(t * 0.5 + f.k) * 0.004 * a; });
    const open = openEff * (0.82 + (playing ? 0.04 * beat : 0));
    this.curtains.forEach(cu => { const p = cu.m.geometry.attributes.position, b = cu.base;
      for (let i = 0; i < p.count; i++) { const x0 = b[i * 3], y0 = b[i * 3 + 1], low = (0.5 - y0 / (this.H * 0.92)); p.array[i * 3 + 2] = Math.sin(x0 * 0.9 + t * 1.6) * 0.35 * low + Math.sin(x0 * 2.3) * 0.25; }
      p.needsUpdate = true; cu.m.position.x = cu.sx * (this.W * 0.25 + open * this.W * 0.36); cu.m.scale.x = 1 - open * 0.45; });
    this.footLights.forEach((m, i) => { m.material.opacity = m.material.userData.base * op * (0.75 + 0.25 * Math.sin(t * 3 + i * 1.7) * (playing ? 1 : 0.4)); });
    this.spots.forEach((s, k) => { s.g.rotation.z = s.sx * (0.42 + Math.sin(t * 0.45 + k * 2.1) * 0.16); s.m.material.color.setHSL(TRACKS[st.sel].hue / 360, 0.6, 0.62); s.m.material.opacity *= playing ? 0.8 + 0.4 * beat : 0.55; });
    if (st.sel !== this.djSel) { if (this.djSel >= 0) { this.djHopT = t; this.djFace *= -1; } this.djSel = st.sel; }
    this.djRot += ((this.djFace > 0 ? 0 : Math.PI) - this.djRot) * Math.min(1, dt * 11);
    const ha = t - this.djHopT, hop = ha < 0.42 ? Math.sin(Math.PI * ha / 0.42) * 3.4 : 0, land = ha >= 0.42 && ha < 0.62 ? Math.sin(Math.PI * (ha - 0.42) / 0.2) : 0;
    const pulse = playing ? beat : 0.25 * (0.5 + 0.5 * Math.sin(t * 2.2));
    const sqy = 1 + 0.08 * pulse - 0.16 * land + (hop > 0 ? 0.06 : 0), sqx = 1 - 0.06 * pulse + 0.12 * land - (hop > 0 ? 0.04 : 0);
    this.dj.position.y = this.djBaseY + hop; this.dj.rotation.set(0, this.djRot, (playing ? Math.sin(t * Math.PI * 1.9) * 0.03 : Math.sin(t * 0.6) * 0.01));
    this.dj.scale.set(sqx * 0.5, sqy * 0.5, 0.5);
    this.djShadow.scale.setScalar(1 - hop * 0.07); this.djShadow.material.opacity = 0.6 * op * (1 - hop * 0.08);
    const sc = this.spaceCases[st.sel];
    this.halo.visible = false;   // 真ん中の光の輪はやめた
    this.halo.position.set(sc.g.position.x + 2, sc.g.position.y, sc.g.position.z - 2);
    this.halo.material.color.setHSL(tr.hue / 360, 0.9, 0.55).multiplyScalar(playing ? 1.2 + 0.6 * beat : 0.8);
  }

  // 赤いドットの LED に曲名を流す（横書き・左から右へ読む）
  drawLed(dt) {
    this.ledT += dt; if (this.ledT < 0.07 && this.ledKey) return; this.ledT = 0;
    const st = this.st, tr = TRACKS[st.playing >= 0 && !st.paused ? st.playing : st.sel];
    const msg = `${tr.title.toUpperCase()}  -  ${fmt(st.pos)}  -  `;
    const ROWS = 7, PITCH = 5.4;
    const tc = this._ledTc ||= document.createElement('canvas'); const g = tc.getContext('2d', { willReadFrequently: true });
    g.font = '8px monospace'; const tw = Math.ceil(g.measureText(msg).width) + 4; tc.width = tw; tc.height = ROWS + 1;
    g.font = '8px monospace'; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.fillText(msg, 0, 0);
    const data = g.getImageData(0, 0, tw, ROWS + 1).data;
    if (this._ledMsg !== tr.title) { this._ledMsg = tr.title; this.scroll = 0; }
    this.scroll = ((this.scroll || 0) + 1) % tw;
    this.ledKey = `${msg}|${this.scroll}`;
    this.led.draw(this.ledKey, (c, w, h) => {
      const cols = Math.floor(w / PITCH), oy = (h - ROWS * PITCH) / 2 + PITCH / 2;
      for (let r = 0; r < cols; r++) for (let q = 0; q < ROWS; q++) {
        const u = (r + this.scroll) % tw, on = data[(q * tw + u) * 4 + 3] > 100;
        c.fillStyle = on ? '#ff3a2a' : 'rgba(140,24,24,.22)';
        c.beginPath(); c.arc(3 + r * PITCH, oy + q * PITCH, on ? 2.1 : 1.2, 0, Math.PI * 2); c.fill();
      }
    });
  }

  // 左の表示窓（青緑の蛍光表示管の文字）
  drawVfd() {
    const st = this.st, playing = st.playing >= 0 && !st.paused, now = new Date();
    const key = `${st.sel}|${playing}|${Math.floor(st.pos)}|${now.getMinutes()}`;
    this.vfd.draw(key, (c, w, h) => {
      c.fillStyle = '#020a0b'; c.fillRect(0, 0, w, h);
      const glow = (txt, x, y, size, a = 1) => { c.font = `${size}px ${MONO}`; c.save(); c.shadowColor = 'rgba(98,230,255,.9)'; c.shadowBlur = 14; c.fillStyle = `rgba(150,245,255,${a})`; c.fillText(txt, x, y); c.restore(); };
      c.textBaseline = 'middle'; c.textAlign = 'left'; c.letterSpacing = '3px';
      glow('MV-07', 14, 28, 22, 0.7);
      glow(`T${String(st.sel + 1).padStart(2, '0')}`, 14, h / 2 + 4, 64);
      glow(playing ? `▶ ${fmt(st.pos)}` : `■ ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, 14, h - 30, 24, 0.85);
      c.fillStyle = 'rgba(98,230,255,.05)'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);   // 表示管の細い格子
    });
  }

  radialTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  }

  // ---- 右：画面ウィンドウ（層を奥行き方向にずらして重ねる） ----
  buildWindow() {
    const W = this.W = 54, H = this.H = 32;
    // 本体（unit）→ 蝶番（hinge：画面の下の辺の奥の角）→ 画面（win）。寝ている時は蝶番が -90°（画面の上が奥）
    this.unit = new THREE.Group(); this.unit.position.set(0, -9.6, 0); this.unit.scale.setScalar(0.78); this.root.add(this.unit);
    this.hinge = new THREE.Group(); this.hinge.position.set(0, 0, -9.7); this.unit.add(this.hinge);
    const G = this.win = new THREE.Group(); G.position.set(0, H / 2 + 3.6, 8.7); this.hinge.add(G);
    this.slab = new THREE.Group(); G.add(this.slab);
    this.layers = [];
    const L = (o, z) => { this.slab.add(o); this.layers.push([o, z]); return o; };
    // 奥：画面の後ろに回る色の光（手本のモニターのふちの光）
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.5, H * 1.7), new THREE.MeshBasicMaterial({ map: this.radialTex(), color: 0xff3a8a, ...ADD, opacity: 0.55 }));
    L(this.glow, -12);
    // ガラスの厚み（細い枠を2枚）
    const edge = (k, col) => { const g = new THREE.BufferGeometry().setFromPoints([[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, y]) => new THREE.Vector3(x * W / 2, y * H / 2, 0))); return new THREE.Line(g, new THREE.LineBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), ...ADD })); };
    this.edgeA = L(edge(0.5, 0xffffff), -2.2); this.edgeB = L(edge(0.35, 0xffffff), -1.4);
    // MV（動く映像・波紋）
    this.reveal = { value: 0 };
    this.rips = Array.from({ length: 8 }, () => new THREE.Vector4(0.5, 0.5, -99, 0)); this.ripI = 0;
    this.mvU = { uA: { value: this.texOf(0) }, uB: { value: this.texOf(0) }, uMix: { value: 1 }, uT: { value: 0 }, uReveal: this.reveal, uOp: { value: 0 },
      uAspect: { value: W / H }, uBeat: { value: 0 }, uHue: { value: new THREE.Color() }, uRip: { value: this.rips } };
    this.mv = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.ShaderMaterial({ uniforms: this.mvU, vertexShader: MV_VERT, fragmentShader: MV_FRAG, transparent: true, depthWrite: false, toneMapped: false }));
    this.mv.renderOrder = 20; L(this.mv, -2.2);
    this.screenGlass = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.2, H + 0.2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.06, depthWrite: false, envMap: this.env, envMapIntensity: 0.7, clearcoat: 1, clearcoatRoughness: 0.02 }));
    this.screenGlass.renderOrder = 21; L(this.screenGlass, -1.95);
    this.buildSpace(); this.mv.visible = false;   // 画面の中は MV の板ではなく、奥行きのある空間にする
    L(this.buildHardware(), -2.2); this.edgeA.visible = this.edgeB.visible = false;
    // UI（一覧・再生の帯・見出し）
    this.ui = new CanvasPlane(W, H, 48, { normal: true, order: 22 }); this.ui.tex.anisotropy = this.maxAniso;
    this.eq = new CanvasPlane(8.4, 1.6, 42, { normal: true, order: 23 }); this.eq.mesh.position.set(20.9, -13.2, 0.05);   // 再生の帯の右端（UI の目盛り 24px/cm で x=1060〜1229px・y=701px の所）
    this.ui.mesh.add(this.eq.mesh); this.revealize(this.ui.mat); L(this.ui.mesh, 0); this.ui.mat.color.setScalar(0.92);
    // 大きな時計（右上・手前に浮く）
    this.clock = new CanvasPlane(18, 12, 60, { normal: true, order: 24 }); this.clock.tex.anisotropy = this.maxAniso; this.clock.mesh.position.set(W / 2 - 10.5, H / 2 - 7.2, 0); const ck = new THREE.Group(); ck.add(this.clock.mesh); L(ck, 4.5);
    // 中央のカード（いちばん手前）
    this.card = new CanvasPlane(14.5, 19.5, 72, { normal: true, order: 26 }); this.card.tex.anisotropy = this.maxAniso; this.cardG = new THREE.Group(); this.cardG.position.set(-2, 0.8, 0); this.cardG.add(this.card.mesh); L(this.cardG, 8);
    // 上から降りる光の線と、一周して描かれる枠
    this.scan = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.6, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(3), ...ADD, side: THREE.DoubleSide })); this.scan.renderOrder = 30; L(this.scan, 0.1);
    const pts = [], c4 = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]];
    for (let s = 0; s < 4; s++) for (let i = 0; i < 120; i++) { const t = i / 120; pts.push(new THREE.Vector3((c4[s][0] + (c4[s + 1][0] - c4[s][0]) * t) * (W / 2 + 0.2), (c4[s][1] + (c4[s + 1][1] - c4[s][1]) * t) * (H / 2 + 0.2), 0)); }
    pts.push(pts[0].clone());
    this.trace = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: new THREE.Color(1, 0.55, 0.75).multiplyScalar(2.4), ...ADD })); this.trace.renderOrder = 31; L(this.trace, 0.12);
    // 四隅の金具
    const q = [], k = 2.2;
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { const x = sx * (W / 2 + 0.8), y = sy * (H / 2 + 0.8); q.push(x, y, 0, x - sx * k, y, 0, x, y, 0, x, y - sy * k, 0); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
    this.brackets = L(new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(1.8), ...ADD })), 1.4); this.brackets.visible = false;   // 筐体のねじに置き換えた
    // 窓のまわりに漂う光の粒（奥行きの手がかり）
    const n = 260, pp = new Float32Array(n * 3), R = rng(3);
    for (let i = 0; i < n; i++) pp.set([(R() - 0.5) * W * 1.4, (R() - 0.5) * H * 1.4, (R() - 0.5) * 30], i * 3);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    this.dust = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffc0d8, size: 0.16, ...ADD, opacity: 0.55 })); G.add(this.dust);
  }

  // ---- 窓の筐体（見本：docs/ref/music_hardware_canva.png）----
  //   厚みのある暗いガンメタの縁（角の丸い枠＋奥の箱）・銀の内ぶち・四隅のねじ・上の通気口・下の銘板・右の操作部（つまみ・LED の列・スピーカーの網）
  buildHardware() {
    const W = this.W, H = this.H, B = 2.4, BB = 3.6;             // 縁の太さ（左右上・下）
    const hw = this.hw = new THREE.Group(); this.hwMats = [];
    const M = (o) => { const m = new THREE.MeshPhysicalMaterial({ envMap: this.env, transparent: true, ...o }); this.hwMats.push(m); return m; };
    const gun = M({ color: 0x2e3138, metalness: 0.85, roughness: 0.38, envMapIntensity: 0.9, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    const gunDark = M({ color: 0x131418, metalness: 0.7, roughness: 0.55, envMapIntensity: 0.5 });
    const brushed = new THREE.CanvasTexture(brushedCanvas()); brushed.colorSpace = THREE.SRGBColorSpace; brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping; brushed.repeat.set(0.3, 0.05);
    const silver = M({ map: brushed, color: 0x8a9098, metalness: 1, roughness: 0.42, envMapIntensity: 0.55 });
    const rrShape = (w, h, r) => { const sh = new THREE.Shape(), x = -w / 2, y = -h / 2;
      sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y); return sh; };
    // 前の縁（穴あきの角丸の枠。面取りで光を拾う）
    const ow = W + B * 2, oh = H + B + BB, oy = -(BB - B) / 2, bev = 0.35;
    const frame = rrShape(ow - bev * 2, oh - bev * 2, 2.0); 
    const holePath = new THREE.Path(); { const hp = rrShape(W + 0.2 + bev * 2, H + 0.2 + bev * 2, 1.1).getPoints(10); holePath.moveTo(hp[0].x, hp[0].y - oy); hp.slice(1).forEach(q => holePath.lineTo(q.x, q.y - oy)); holePath.closePath(); }
    frame.holes.push(holePath);
    const bez = new THREE.Mesh(new THREE.ExtrudeGeometry(frame, { depth: 2.0, bevelEnabled: true, bevelThickness: 0.35, bevelSize: bev, bevelSegments: 3, curveSegments: 10 }), gun);
    bez.position.set(0, oy, -1.6); hw.add(bez);
    // 銀の内ぶち（画面のまわりの細い光る縁）
    const lip = rrShape(W + 1.0, H + 1.0, 1.4); { const hp = rrShape(W + 0.1, H + 0.1, 1.0).getPoints(10); const ph = new THREE.Path(); ph.moveTo(hp[0].x, hp[0].y); hp.slice(1).forEach(q => ph.lineTo(q.x, q.y)); ph.closePath(); lip.holes.push(ph); }
    const lipM = new THREE.Mesh(new THREE.ExtrudeGeometry(lip, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2, curveSegments: 10 }), silver);
    lipM.position.z = 0.55; hw.add(lipM);
    // 奥の箱（横から見た時の厚み）と、背中の放熱のひだ
    const back = new THREE.Mesh(new RoundedBoxGeometry(ow - 1.6, oh - 1.4, 3.6, 4, 1.1), gunDark); back.position.set(0, oy, -3.6); hw.add(back);
    const fin = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, oh - 6, 1.2), gunDark, 14), m4 = new THREE.Matrix4();
    for (let k = 0; k < 14; k++) { m4.makeTranslation(-ow / 2 + 6 + k * (ow - 12) / 13, oy, -5.9); fin.setMatrixAt(k, m4); } hw.add(fin);
    // 四隅のねじ（頭＋六角の穴）
    const screwG = new THREE.CylinderGeometry(0.42, 0.46, 0.22, 24), hexG = new THREE.CylinderGeometry(0.2, 0.2, 0.06, 6);
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const x = sx * (ow / 2 - 1.25), y = sy > 0 ? H / 2 + B / 2 + 0.1 : -H / 2 - BB / 2 - 0.3;
      const sc = new THREE.Mesh(screwG, silver); sc.rotation.x = Math.PI / 2; sc.position.set(x, y, 0.85); hw.add(sc);
      const hx = new THREE.Mesh(hexG, gunDark); hx.rotation.x = Math.PI / 2; hx.position.set(x, y, 0.97); hw.add(hx);
    }
    // 上の縁の通気口（縦長の溝の列）
    const slot = new THREE.InstancedMesh(new RoundedBoxGeometry(0.22, 1.2, 0.2, 2, 0.08), gunDark, 22);
    for (let k = 0; k < 22; k++) { m4.makeTranslation(-W / 2 + 3 + k * 0.62, H / 2 + B / 2 + 0.1, 0.72); slot.setMatrixAt(k, m4); } hw.add(slot);
    // 下の銘板（刻印の文字）と電源の小さな灯り
    const plate = new THREE.Mesh(new RoundedBoxGeometry(17, 1.5, 0.3, 2, 0.12), silver); plate.position.set(-W / 2 + 10.5, -H / 2 - BB / 2 - 0.3, 0.8); hw.add(plate);
    this.plate = new CanvasPlane(16.4, 1.2, 60, { normal: true, order: 16 }); this.plate.mesh.position.set(plate.position.x, plate.position.y, 0.97); hw.add(this.plate.mesh);
    this.plate.draw(1, (c, w, h) => {
      c.font = `600 34px ${UI}`; c.letterSpacing = '9px'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(30,32,38,.9)'; c.fillText('VISION', 18, h / 2 + 2);
      c.font = `24px ${MONO}`; c.letterSpacing = '4px'; c.fillStyle = 'rgba(40,42,50,.75)'; c.fillText('AUDIO-VISUAL UNIT  MV-07  ·  2127', 240, h / 2 + 2);
    });
    this.hwLabels = [this.plate.mat];

    // （右の操作部・つまみ・音の LED・左の塔とつなぐ腕は、下の本体へ移した）
    hw.traverse(o => { if (o.isMesh && o.renderOrder === 0) o.renderOrder = 5; });
    return hw;
  }

  // 上から現れる（詳細ウィンドウと同じ仕組み）
  revealize(mat) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uReveal = this.reveal;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uReveal;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n  if (abs(vMapUv.y - 0.5) > uReveal * 0.5) discard;');
    };
  }

  paintArt(c, w, h, i) {
    c.save(); rr(c, 0, 0, w, h, 30); c.clip(); c.drawImage(this.artOf(i), 0, 0, w, h); c.restore();
  }

  // すりガラスの板（絵のぼかしを切り出して貼る）
  glass(c, x, y, w, h, r, a = 1) {
    c.save(); rr(c, x, y, w, h, r); c.clip();
    const f = this.frostOf(this.st.sel), fs = f.width / 1296;
    c.globalAlpha = a; c.drawImage(f, x * fs, y * fs, w * fs, h * fs, x, y, w, h);
    const sh = c.createLinearGradient(x, y, x, y + h); sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(1, 'rgba(255,255,255,.03)');
    c.fillStyle = sh; c.fillRect(x, y, w, h); c.restore();
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.5; rr(c, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r); c.stroke();
  }

  drawUI(t) {
    const st = this.st, tr = TRACKS[st.sel], H0 = tr.hue;
    this.drawEq(t);
    const key = `${st.sel}|${st.playing}|${st.paused}|${st.notice}|${st.duration}|${Math.floor(st.pos)}`;
    this.ui.draw(key, (c, w, h) => {      // 中身が変わった時だけ描く（大きな板を毎コマ GPU へ送り直さない）
      c.setTransform(2, 0, 0, 2, 0, 0); w /= 2; h /= 2;                                        // 48px/cm の板に、前と同じ目盛り（24px/cm）で描く
      // 見出し（劇場の額縁に看板があるので、空間の時は描かない）
      if (!this.space) {
      c.font = `600 22px ${UI}`; c.letterSpacing = '6px'; c.fillStyle = 'rgba(255,255,255,.85)'; c.textBaseline = 'middle';
      c.fillText('VISION  ·  MUSIC', 40, 46);
      c.font = `16px ${MONO}`; c.letterSpacing = '3px'; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText('LINKED  ·  TRAIN 07  ·  CAR 3', 40, 74);
      // 今の曲の番号（選ぶのは下の本体の CD）
      c.font = `600 15px ${UI}`; c.letterSpacing = '4px'; c.fillStyle = 'rgba(255,255,255,.62)'; c.fillText(`TRACK  ${String(st.sel + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}  ·  ${tr.title.toUpperCase()}`, 40, 116);
      }
      // 下の再生の帯（丸い錠剤型）
      const bx = 36, bh = 74, by = h - bh - 30, bw = w - 72;
      this.glass(c, bx, by, bw, bh, bh / 2);
      const cy = by + bh / 2;
      c.fillStyle = '#ff3b3b'; c.save(); c.shadowColor = '#ff3b3b'; c.shadowBlur = 14; c.beginPath(); c.arc(bx + 38, cy, 7, 0, 7); c.fill(); c.restore();
      const btn = (x, r, fill, glyph) => { c.fillStyle = fill; c.beginPath(); c.arc(x, cy, r, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = `${r}px ${UI}`; c.textAlign = 'center'; c.fillText(glyph, x, cy + 1); c.textAlign = 'left'; };
      btn(bx + 86, 20, 'rgba(255,255,255,.1)', '⏮');
      btn(bx + 138, 26, hsl(H0, 90, 55), st.paused ? '▶' : '❚❚');
      btn(bx + 190, 20, 'rgba(255,255,255,.1)', '⏭');
      const p = st.playing >= 0 ? TRACKS[st.playing] : null;
      if (p) { c.save(); rr(c, bx + 230, cy - 24, 48, 48, 8); c.clip(); c.drawImage(this.covers[st.playing], bx + 230, cy - 24, 48, 48); c.restore(); }
      c.font = `600 19px ${UI}`; c.letterSpacing = '1px'; c.fillStyle = '#fff'; c.fillText(p ? p.title : 'NO DISC', bx + 292, cy - 10);
      c.font = `13px ${UI}`; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(st.notice || (p ? p.artist : '手を左右で選んで、グーで再生'), bx + 292, cy + 13);
      // 進み具合
      const gx = bx + 520, gw = bw - 520 - 330, prog = p ? st.pos / st.duration : 0;
      c.fillStyle = 'rgba(255,255,255,.16)'; rr(c, gx, cy - 2, gw, 4, 2); c.fill();
      c.save(); c.shadowColor = hsl(H0, 100, 65); c.shadowBlur = 12; c.fillStyle = hsl(H0, 100, 68); rr(c, gx, cy - 2, gw * prog, 4, 2); c.fill();
      c.beginPath(); c.arc(gx + gw * prog, cy, 6, 0, 7); c.fill(); c.restore();
      c.font = `15px ${MONO}`; c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText(p ? `${fmt(st.pos)} / ${fmt(st.duration)}` : '0:00 / 0:00', gx + gw + 20, cy + 1);
    });
  }

  // 再生の帯の右の波形（小さな板だけを 1 秒に 20 回描き直す）
  drawEq(t) {
    if (t - (this.eqLast ?? -1) < 0.05) return; this.eqLast = t;
    const st = this.st, H0 = TRACKS[st.sel].hue;
    this.eq.draw(t, (c, w, h) => {
      for (let k = 0; k < 26; k++) {
        const v = st.paused ? 0.1 : 0.2 + 0.8 * Math.abs(Math.sin(t * (2.1 + k * 0.33) + k * 1.7)) * (0.6 + 0.4 * Math.sin(t * 1.3 + k));
        const x = 4 + k * 13, hh = (h - 8) * v;
        c.fillStyle = hsl(H0 + k * 3, 95, 70, 0.9); c.fillRect(x, (h - hh) / 2, 7, hh);
      }
    });
  }

  drawClock() {
    const now = new Date(), tr = TRACKS[this.st.sel];
    const time = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    const date = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase() + '  2127';
    this.clock.draw(`${time}|${tr.hue}|${this.clockKey}`, (c, w, h) => {
      this.clockKey = 1; c.setTransform(2, 0, 0, 2, 0, 0); w /= 2; h /= 2;
      c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      c.font = `500 26px ${UI}`; c.letterSpacing = '8px'; c.fillStyle = 'rgba(255,255,255,.75)'; c.fillText(date, w / 2, 40);
      c.font = `200 300px ${DISP}`; c.letterSpacing = '0px';
      const g = c.createLinearGradient(0, 60, 0, h - 10); g.addColorStop(0, '#ffffff'); g.addColorStop(1, hsl(tr.hue, 90, 80));
      c.save(); c.shadowColor = hsl(tr.hue, 100, 60, 0.85); c.shadowBlur = 40; c.fillStyle = g; c.fillText(time, w / 2, h - 22); c.restore();
      c.fillStyle = g; c.fillText(time, w / 2, h - 22);
    });
  }

  drawCard() {
    const st = this.st, i = st.sel, tr = TRACKS[i], on = st.playing === i && !st.paused;
    this.card.draw(`${i}|${on}|${this.cardKey}`, (c, w, h) => {
      this.cardKey = 1; c.setTransform(2, 0, 0, 2, 0, 0); w /= 2; h /= 2;
      // カードのすりガラス（カード自身の絵のぼかし）
      c.save(); rr(c, 0, 0, w, h, 26); c.clip(); const fr = this.frostOf(i), fs = fr.width / 1296; c.drawImage(fr, 300 * fs, 100 * fs, 600 * fs, 600 * h / w * fs, 0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(0, 0, w, h); c.restore();
      c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 2; rr(c, 1, 1, w - 2, h - 2, 26); c.stroke();
      const s = w - 56;
      c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 30; c.shadowOffsetY = 14; rr(c, 28, 28, s, s, 16); c.fillStyle = '#000'; c.fill(); c.restore();
      c.save(); rr(c, 28, 28, s, s, 16); c.clip(); c.drawImage(this.covers[i], 28, 28, s, s); c.restore();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `700 40px ${UI}`; c.letterSpacing = '2px'; c.fillStyle = '#fff'; c.fillText(tr.title, w / 2, s + 76);
      c.font = `20px ${UI}`; c.fillStyle = 'rgba(255,255,255,.62)'; c.fillText(tr.artist, w / 2, s + 112);
      const lab = on ? 'NOW PLAYING' : 'GRIP TO PLAY', pw = 220;
      c.save(); c.shadowColor = hsl(tr.hue, 100, 60); c.shadowBlur = on ? 26 : 0; c.fillStyle = on ? hsl(tr.hue, 90, 55) : 'rgba(255,255,255,.12)'; rr(c, w / 2 - pw / 2, s + 140, pw, 48, 24); c.fill(); c.restore();
      c.font = `600 19px ${UI}`; c.letterSpacing = '4px'; c.fillStyle = '#fff'; c.fillText(lab, w / 2, s + 165);
    });
  }

  // ---- 操作（手・マウス・キー・声で共通） ----
  select(i) { i = ((i % N) + N) % N; if (i === this.st.sel) return; this.cardFrom = this.st.sel; this.st.sel = i; this.cardFlip = 0; this.swapArt(i); this.ripple(0.06, 0.5, 0.9); this.sfx?.play?.('tick'); this.cardKey = null; }
  next(andPlay) { this.select(this.st.sel + 1); if (andPlay && !this.st.paused) this.play(); }
  prev(andPlay) { this.select(this.st.sel - 1); if (andPlay && !this.st.paused) this.play(); }
  play() {
    this.st.play(this.st.sel);
    this.noteBurst = true;
    this.ripple(0.5, 0.5, 1.3);
    this.sfx?.play?.('lock');
    this.cardKey = null;
  }
  pause() { this.st.pause(); this.cardKey = null; }
  toggle() { const st = this.st; st.paused || st.playing !== st.sel ? this.play() : this.pause(); }
  setOpen(want) { this.want = want ?? !this.want; this.st.setVisible(this.want); if (this.gest.open !== this.want) this.gest.setOpen(this.want); this.onOpen?.(this.want); if (this.want) this.sfx?.play?.('detail'); }

  reset() {
    const wasOpen = this.want;
    this.st.reset();
    this.want = false;
    this.openAt = null;
    this.p = 0;
    this.root.visible = false;
    this.gest = new Gesture();
    this.hand.anchor = null;
    this.handOn = false;
    this.grip = 0;
    this.pointer = this.lastTouch = null;
    this.hoverT = this.doorT = null;
    this.cardFrom = this.listY = 0;
    this.cardFlip = 1;
    this.cardKey = null;
    this.noteBurst = false;
    this.mvU.uA.value = this.mvU.uB.value = this.texOf(0);
    this.mvU.uMix.value = 1;
    if (wasOpen) this.onOpen?.(false);
  }

  swapArt(i) {
    this.mvU.uB.value = this.mvU.uA.value; this.mvU.uA.value = this.texOf(i); this.mvU.uMix.value = 0;
    this.texOf(i).image?.play?.();
  }

  mvTexture(i) {
    const t = TRACKS[i];
    let tex;
    if (t.mv) {                                    // 本物の MV（動画）
      const v = document.createElement('video'); Object.assign(v, { src: t.mv, loop: true, muted: true, playsInline: true, crossOrigin: 'anonymous' }); v.play().catch(() => {});
      tex = new THREE.VideoTexture(v);
    } else tex = new THREE.CanvasTexture(this.artOf(i));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.maxAniso;
    return tex;
  }

  // 波紋を1つ足す（u, v は窓の中の 0〜1）
  ripple(u, v, w = 1) { this.rips[this.ripI++ % this.rips.length].set(u, v, this.t, w); }

  // 目（カメラ）から見た手・マウスの位置が、窓のどこに当たるか
  hitMv(ray) { const h = ray.intersectObject(this.mv, false)[0]; return h?.uv || null; }
  touchUv(uv, w) {
    const l = this.lastTouch;
    if (l && Math.hypot(uv.x - l.x, uv.y - l.y) < 0.045 && this.t - l.t < 0.5) return;
    this.lastTouch = { x: uv.x, y: uv.y, t: this.t }; this.ripple(uv.x, uv.y, w);
  }
  // マウスを動かした所に波紋
  touch(ndc, camera) {
    this.pointer = { x: ndc.x, t: this.t };   // 板の傾き（マウスの左右）
    if (this.p < 0.9) return;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
    const uv = this.hitMv(ray); if (uv) this.touchUv(uv, 0.45);
    if (ray.intersectObject(this.frontMesh, false)[0] || ray.intersectObjects(this.discs.map(d => d.m))[0]) this.hoverT = this.t;   // 本体に載せている間は戸が開く
  }

  bindVoice() {
    onVoice('music.open', ({ args }) => this.setOpen(args?.want ?? true));
    onVoice('music.next', () => { this.setOpen(true); this.next(true); });
    onVoice('music.prev', () => { this.setOpen(true); this.prev(true); });
    onVoice('music.play', () => { this.setOpen(true); this.play(); });
    onVoice('music.pause', () => this.pause());
  }

  // 手（ホイールと同じ決まり）：片手を上下＝1枚ずつ選ぶ（stepCm ごと）／グー＝再生・停止／両手のひら＝閉じる
  handUpdate(dt, hands, g = {}) {
    const step = g.musicStepCm ?? 7;
    const gs = this.gest.update(dt, hands, { x: 0, y: 0 }, { openHoldSec: 0.5, closeHoldSec: 0.8, minApartCm: 15, clickSec: 0.12, ...g, idleCloseSec: 1e9 });
    if (gs.open !== this.want) this.setOpen(gs.open);
    const c = gs.cursor; this.handOn = !!c; this.grip = gs.fist || 0;
    if (c) this.pointer = { x: THREE.MathUtils.clamp(c.x / 30, -1, 1), t: this.t };
    if (c && this.camera && this.p > 0.9) {
      const o = this.camera.position, ray = new THREE.Raycaster(o.clone(), new THREE.Vector3(c.x - o.x, c.y - o.y, -o.z).normalize());
      const uv = this.hitMv(ray); if (uv) this.touchUv(uv, 0.55);
    }
    if (!this.want || !c) { this.hand.anchor = null; return; }
    if (gs.click) this.toggle();
    if (c.grip) { this.hand.anchor = null; return; }
    // 塔が上（横並び）の時は手を左右に動かして選ぶ（右へ＝次の曲）。縦置きの時は上下
    const v = -c.x;   // 手を左右に動かして選ぶ（右へ＝次の曲）
    if (this.hand.anchor == null) this.hand.anchor = v;
    const d = v - this.hand.anchor;
    if (d > step) { this.prev(); this.hand.anchor += step; } else if (d < -step) { this.next(); this.hand.anchor -= step; }
  }

  // マウス：CD を押す（選ぶ・選んでいる物なら再生）
  pick(ndc, camera) {
    if (this.p < 0.9) return false;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(this.discs.map(d => d.m))[0];
    if (!hit) { const uv = this.hitMv(ray); if (uv) { this.ripple(uv.x, uv.y, 1.1); return true; } return false; }
    const i = hit.object.userData.index; i === this.st.sel ? this.toggle() : this.select(i);
    return true;
  }

  // ---- 毎フレーム ----
  //   開く 2.6 秒（閉じる 1.2 秒で逆にたどる）。開く途中の時間 tt で変形の順番を決める：
  //   0.00–0.40 箱が奥から寄る ／ 0.30–0.95 ガラス戸が一瞬開いて CD が見える ／ 0.90–1.25 寝ていた画面が前へ滑り出る
  //   1.20–1.85 画面が手前の下の辺を軸に起き上がり、少し行き過ぎて後ろへ 8° 倒れた所に止まる ／ 1.85–2.15 真ん中の白い線から画面が点く
  //   2.10–2.60 CD が左から順に灯り、押さえの台車が選んでいる CD へ走る
  update(dt, t) {
    const st = this.st; this.t = t;
    this.p = clamp01(this.p + (this.want ? dt / 2.6 : -dt / 1.2));
    if (this.openAt != null) this.p = clamp01(this.openAt / 2.6);
    this.root.visible = this.p > 0.002;
    if (!this.root.visible) return;
    st.tick(dt);
    const p = this.p, tt = p * 2.6, tr = TRACKS[st.sel];
    const seg = (a, b) => clamp01((tt - a) / (b - a));
    const backOut = (x) => { x = clamp01(x); const c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
    const col = new THREE.Color().setHSL(tr.hue / 360, 0.9, 0.55);

    // ① 箱が奥から寄る
    const bx = ease(seg(0, 0.4));
    this.unit.position.z = -(1 - bx) * 28; this.unit.scale.setScalar(0.78 * (0.88 + 0.12 * bx));
    this.unit.rotation.y = -0.28 + Math.sin(t * 0.4) * 0.01; this.unit.rotation.x = 0.13 + Math.sin(t * 0.33) * 0.006;   // 斜め 16°・上から 7.5°（上の面と横の面が見える）
    this.unit.position.x = 1.5;
    const hop = ease(seg(0, 0.35)), solid = hop >= 0.999;
    this.screenGlass.material.opacity = 0.06 * hop;
    for (const m of this.hwMats) { if (m.transparent === solid) { m.transparent = !solid; m.needsUpdate = true; } m.opacity = hop; }
    // ② 戸が一瞬開く合図 ／ ③ 画面が滑り出る ／ ④ 起き上がる
    const peek = Math.sin(Math.PI * seg(0.3, 0.95));
    this.hinge.position.z = -14.7 + 5 * easeIO(seg(0.9, 1.25));
    this.hinge.rotation.x = -Math.PI / 2 + backOut(seg(1.2, 1.85)) * (Math.PI / 2 - 0.14);
    // ⑤ 点く：真ん中の白い線 → 上下に広がる。点く間は少しちらつく
    const pw = seg(1.85, 2.15), e2 = ease(seg(1.9, 2.6));
    this.layers.forEach(([o, z]) => (o.position.z = z * e2));
    this.reveal.value = easeIO(pw);
    this.scan.position.y = 0; this.scan.scale.y = 1 + 6 * (1 - pw); this.scan.material.opacity = pw > 0.001 && pw < 0.6 ? 1 - pw / 0.6 : 0;
    const traceP = ease(seg(1.9, 2.4));
    this.trace.geometry.setDrawRange(0, Math.floor(481 * traceP));
    this.trace.material.opacity = 1 - 0.75 * ease(seg(2.3, 2.6));
    this.trace.material.color.copy(col).multiplyScalar(2.6);
    const flick = pw < 1 ? 0.6 + 0.4 * Math.random() : 1, op = pw * flick;
    this.mvU.uOp.value = op; this.mvU.uT.value = t;
    for (const m of [this.ui.mat, this.eq.mat, this.clock.mat, this.card.mat, this.brackets.material, this.edgeA.material, this.edgeB.material, this.dust.material]) m.opacity = op * (m === this.dust.material ? 0.55 : m === this.clock.mat ? 0 : 1);   /* 時計は劇場の看板と重なるので出さない */   // 時計は空間の邪魔をしないよう薄く
    this.plate.mat.opacity = hop;
    // MV の切り替え・窓の後ろの光・拍の波紋
    this.mvU.uMix.value = Math.min(1, this.mvU.uMix.value + dt / 0.7);
    const beat = st.paused ? 0 : Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.9)), 6);
    this.glow.material.color.lerp(col, Math.min(1, dt * 3));
    this.mvU.uBeat.value = beat; this.mvU.uHue.value.copy(this.glow.material.color).multiplyScalar(0.6);
    const bi = Math.floor(t * 1.9);
    if (!st.paused && bi !== this.lastBeat) { this.lastBeat = bi; if (bi % 2 === 0) this.ripple(0.25 + 0.5 * Math.abs(Math.sin(bi * 1.7)), 0.3 + 0.4 * Math.abs(Math.cos(bi * 2.3)), 0.35); }
    this.glow.material.opacity = (0.16 + 0.12 * beat) * e2;
    this.updateSpace(dt, t, op, beat);
    this.dust.rotation.y = t * 0.02; this.dust.position.y = Math.sin(t * 0.3) * 0.6;
    // カード：曲が変わると縦軸でくるっと回って入れ替わる
    this.cardFlip = Math.min(1, this.cardFlip + dt / 0.5);
    const cf = easeIO(this.cardFlip);
    this.cardG.rotation.y = (cf < 0.5 ? cf : cf - 1) * Math.PI + Math.sin(t * 0.5) * 0.05;
    this.cardG.position.y = 0.6 + Math.sin(t * 0.9) * 0.3; this.cardG.visible = false;   // 選んだ曲は空間の CD ケースで見せる
    if (cf >= 0.5 || this.cardFlip >= 1) this.drawCard();
    this.drawClock();

    // ⑥ 本体：CD が左から灯る
    const lit = seg(2.1, 2.6) * N, playing = st.playing === st.sel && !st.paused;
    this.discs.forEach((d, i) => {
      const isSel = i === st.sel, isPlay = i === st.playing && !st.paused, L = clamp01(lit - i);
      d.out += ((isSel ? 1 : 0) - d.out) * Math.min(1, dt * 7);
      d.holder.position.z = -2.0 + d.out * 0.7;
      d.spin += dt * (isPlay ? 9 : isSel ? 0.6 : 0.05); d.m.rotation.y = d.spin;
      d.face.color.setScalar(0.28 + 0.72 * L); d.face.envMapIntensity = 0.3 + 0.8 * L + (isSel ? 0.3 : 0);
    });
    // 押さえの台車：選んだ CD へばねで走る。走っている間は腕を上げ、着いたら（再生中なら）振り下りる
    const tx = this.discX(st.sel), k = 120, cd = 2 * Math.sqrt(k);
    this.carV += ((tx - this.carX) * k - this.carV * cd) * dt; this.carX += this.carV * dt;
    if (lit < 0.2) { this.carX = tx; this.carV = 0; }   // 灯る前は選んでいる CD の所に置いておく
    this.carriage.position.x = this.carX;
    const moving = Math.abs(tx - this.carX) > 0.4;
    this.clampK += (((playing && !moving) ? 1 : 0) - this.clampK) * Math.min(1, dt * (playing && !moving ? 9 : 7));
    this.armG.rotation.z = this.armUp + (this.armDown - this.armUp) * easeIO(this.clampK);
    if (this.clampK > 0.9) this.hub.rotation.y = this.discs[st.sel].spin;
    this.carriage.visible = lit > 0.2;
    // オレンジの光：台車と一緒に移る
    const pulse = playing ? 0.75 + 0.25 * Math.sin(t * 6) + 0.4 * beat : 0.85 + 0.15 * Math.sin(t * 2.2);
    const ig = clamp01(lit - st.sel);
    const warmC = playing ? new THREE.Color(1, 0.3, 0.1) : new THREE.Color(1, 0.48, 0.14);
    this.arc.position.x = this.carX; this.arc.position.z = -1.3 + this.discs[st.sel].out * 0.7;
    this.arcCore.material.color.copy(warmC).multiplyScalar(2.4 * pulse * (1 + this.grip * 0.6)); this.arcCore.material.opacity = ig;
    this.arcHalo.material.color.copy(warmC); this.arcHalo.material.opacity = 0.16 * pulse * ig * (this.handOn ? 1.4 : 1);
    // 再生中は CD の下から琥珀色の光
    this.warmK += ((playing ? 1 : 0) - this.warmK) * Math.min(1, dt * 2.5);
    this.warm.position.x = this.carX * 0.6; this.warm.material.opacity = 0.75 * this.warmK * (0.85 + 0.15 * beat) * hop;
    // ガラス戸：手をかざしている間（とマウスを本体に載せている間）は左右へ開く。離して 1.2 秒で閉じる。開く時は合図で一瞬開く
    if (this.handOn || t - (this.hoverT ?? -9) < 0.15) this.doorT = t;
    const doorWant = t - (this.doorT ?? -9) < 1.2 ? 1 : 0;
    const dTgt = Math.max(doorWant, peek * 0.85);
    this.doorK += (dTgt - this.doorK) * Math.min(1, dt * (dTgt > this.doorK ? 6 : 4));
    const dO = easeIO(this.doorK) * this.WX / 2;
    this.doors[0].position.x = -this.WX / 4 - dO; this.doors[1].position.x = this.WX / 4 + dO;
    this.chassis.updateMatrixWorld(); this.doorPlanes.forEach((pl, i) => this.doorWorld[i].copy(pl).applyMatrix4(this.chassis.matrixWorld));
    // つまみ・音の LED・電源・ケースの束・表示窓・赤い LED
    this.knobA += ((-st.sel * Math.PI / 4) - this.knobA) * Math.min(1, dt * 8); this.knob.rotation.y = this.knobA; this.knobTick.opacity = hop;
    const lvl = st.paused ? 0.08 : 0.35 + 0.45 * Math.abs(Math.sin(t * 3.1)) * (0.6 + 0.4 * Math.sin(t * 7.3)) + 0.3 * beat;
    this.meter.forEach((l, k2) => { const on = k2 / 8 < lvl, hot = k2 > 5; l.material.color.setRGB(on ? (hot ? 3 : 2.4) : 0.18, on ? (hot ? 0.35 : 0.9) : 0.08, on ? 0.12 : 0.03); l.material.opacity = hop; });
    this.pwr.material.color.setRGB(1, 0.45, 0.1).multiplyScalar(pw < 1 && tt > 0.2 ? (Math.sin(t * 40) > 0 ? 4 : 0.4) : 2.2 + 1.5 * beat); this.pwr.material.opacity = hop;
    this.cases.forEach((c, i) => { c.k += ((i === st.sel ? 1 : 0) - c.k) * Math.min(1, dt * 7); c.g.position.z = easeIO(c.k) * 3.2; c.g.rotation.y = -easeIO(c.k) * 0.12; });
    this.caseLeds.forEach((l, i) => { l.material.opacity = hop * (playing ? 0.6 + 0.4 * Math.sin(t * 5 + i) : 0.8); });
    this.vfd.mat.opacity = hop * (0.85 + 0.15 * Math.sin(t * 60) * (pw < 1 ? 1 : 0)); this.drawVfd();
    this.led.mat.opacity = clamp01(lit); this.drawLed(dt);
    this.drawUI(t);
  }
}
