// 2重目（HOME MAP）の詳細ウィンドウ「DEVICE DECK」。11/19 作り直し（前の画面に貼りつく小窓は map_cam.js.bak_20261119_flat）
//
// ・画面の右端に固定していた HTML をやめ、ホイールの少し手前（ホイール z の +12cm）の 3D 空間に置く。
//   HTML の板を3層（土台・操作・名札）に分け、それぞれ奥行きの違う面へ写す（四隅を three のカメラで写して matrix3d）。
//   頭を動かすと層がずれて見え、後ろには three の厚みのある板（ガラスの縁・側面）と、奥の光のにじみがある。
// ・開く：選んだ機器の場所（地図の中）から飛び出して、層が奥行きに分かれながら定位置へ。機器と板は光の線でつながる。
// ・中身：何の道具か一目で分かる名札（大きなアイコン・日本語名・型番・置き場所）＋中継カメラの映像＋
//   機器ごとに形の違う操作（照明＝色温度の弧と明るさの柱／エアコン＝温度の輪のダイアル／カーテン＝窓／扇風機＝回る羽根／
//   テレビ＝小さな画面とリモコン／加湿器＝水の入ったタンク／プラグ＝電力の針／ロック＝大きな錠のボタン）。
//   手本：Home Assistant のタイル（明るさ・色温度・目標温度の部品）、Nest の輪のダイアル、スマートホームのアプリの作例。
// ・操作：マウス、または手（指して、グーでにぎる＝押す・にぎったまま動かす＝つまみを動かす）。
//   値は wm.setVal に渡すので、下の 2重目のダイアル・地図の中の物・SwitchBot への送信も今まで通り動く。
// 使い方（wheel_map.js）は前と同じ：new MapCam(wm, {color, accent}) / open(id) / close() / update(dt, t)
//   ＋ handle(cursor, hands)：手が板の上にある時 true（その時はホイール側に手を渡さない）
import * as THREE from 'three';
import { FUNCTIONS, fmt, fromFrac, frac } from './functions.js';
import { ICON } from './icons.js';
import { HEROES } from './map_cam_heroes.js';

const R2D = 180 / Math.PI, D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const clamp01 = (x) => clamp(x, 0, 1);
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const backOut = (x) => { x = clamp01(x); const c = 1.4; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

// 板の大きさ（CSS の px と cm）
const PW = 420, PH = 680, CM = 0.056;           // 1px = 0.056cm → 23.5 × 38.1 cm（11/22 ボタンを大きく見せるため全体を拡大）
const HX = 12, HY = 286, HW = 396, HH = 228;    // 操作（機器ごとの部品）の場所
const DEPTH = [0, 1.6, 3.4];                     // 3層の手前への浮き（cm）：土台・操作・名札

// 機器の名札
const DEV = {
  light:   { jp: 'Work Light', icon: 'LIGHT', model: 'SwitchBot Color Bulb', where: 'WORKSHOP · WEST WALL', ac: '#ffb347' },
  plug:    { jp: 'Smart Plug', icon: 'PLUG', model: 'SwitchBot Plug Mini', where: 'WORKSHOP · BENCH MACHINE', ac: '#41d4ff' },
  curtain: { jp: 'Curtain', icon: 'CURTAIN', model: 'SwitchBot Curtain 3', where: 'WORKSHOP · CITY WINDOW', ac: '#41d4ff' },
  fan:     { jp: 'Circulator', icon: 'FAN', model: 'SwitchBot Circulator Fan', where: 'WORKSHOP · UNDER WEST BENCH', ac: '#41d4ff' },
  aircon:  { jp: 'Air Con', icon: 'AIR', model: 'SwitchBot Hub 2 · IR', where: 'WORKSHOP · EAST WALL', ac: '#57c8ff' },
  tv:      { jp: 'Monitor', icon: 'TV', model: 'SwitchBot Hub 2 · IR', where: 'WORKSHOP · EAST MONITOR', ac: '#41d4ff' },
  humid:   { jp: 'Humidifier', icon: 'HUMID', model: 'SwitchBot Humidifier', where: 'WORKSHOP · EAST SHELF', ac: '#41d4ff' },
  lock:    { jp: 'Smart Lock', icon: 'LOCK', model: 'SwitchBot Lock Pro', where: 'WORKSHOP · ENTRANCE DOOR', ac: '#ff6b5a' },
};
// 11/22 画面の文字は英語に（日本語はやめた）
const JP = { SCHED: 'SCHEDULE', LEVEL: 'TARGET HUM', DELAY: 'AUTO-LOCK', VOL: 'VOLUME', CH: 'CHANNEL', BRIGHT: 'BRIGHTNESS' };
const jpOf = (id, c) => c === 'TEMP' ? (id === 'light' ? 'COLOR TEMP' : 'SET TEMP') : c === 'SPEED' ? (id === 'aircon' ? 'FAN' : id === 'curtain' ? 'MOTOR SPEED' : 'SPEED') : (JP[c] || c);

// 機器ごとに「操作の部品」で使う機能（残りは下の行に並ぶ）

const hexA = (h, a) => { const c = new THREE.Color(h); return `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},${a})`; };

// SVG の道具（角度は 上=0°・時計回り）
const icon = (name, x, y, s, col, lw = 1.6, fill = 0) => {
  const p = ICON[name] || ICON.DETAIL;
  return `<g transform="translate(${x - s / 2} ${y - s / 2}) scale(${s / 24})" fill="none" stroke="${col}" stroke-width="${lw * 24 / s}" stroke-linecap="round" stroke-linejoin="round">${fill ? `<path d="${p[0]}" fill="${col}" fill-opacity="${fill}" stroke="none"/>` : ''}${p.map(d => `<path d="${d}"/>`).join('')}</g>`;
};
const iconSvg = (name, s, col, lw = 1.6) => `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">${icon(name, s / 2, s / 2, s, col, lw, 0.18)}</svg>`;

const CSS = `
#dd{position:fixed;inset:0;z-index:8;pointer-events:none;overflow:hidden;font-family:"Rajdhani","Segoe UI","Yu Gothic UI",sans-serif;color:#e6f6ff;--ac:#41d4ff;--hc:#41d4ff;--hcg:rgba(65,212,255,.45);--or:#ff5a2a;visibility:hidden}
#dd.on{visibility:visible}
#dd .ddl{position:absolute;left:0;top:0;width:${PW}px;height:${PH}px;transform-origin:0 0;pointer-events:none;will-change:transform}
#dd [data-drag],#dd [data-act]{pointer-events:auto;cursor:pointer}
#dd svg{overflow:visible;display:block}
#dd .glass{position:absolute;inset:0;border-radius:18px;background:linear-gradient(160deg,rgba(10,32,42,.86),rgba(4,12,18,.92) 45%,rgba(3,9,14,.94));
  /* 11/22 後ろのぼかし（backdrop-filter）は毎コマぼかし直しで重いのでやめ、濃い半透明の地に */
  box-shadow:inset 0 0 0 1px rgba(65,212,255,.38),inset 0 1px 0 rgba(255,255,255,.16),inset 0 -50px 80px -50px var(--acg),0 0 42px -14px var(--hcg)}
#dd .glass::before{content:"";position:absolute;inset:0;border-radius:18px;pointer-events:none;
  background:repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0 1px,transparent 1px 4px),radial-gradient(120% 60% at 0% 0%,rgba(255,255,255,.09),transparent 60%)}
#dd .glass::after{content:"";position:absolute;left:24px;right:24px;top:0;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,var(--hc),transparent);opacity:.9}
#dd .cbk i{position:absolute;width:18px;height:18px;border:2px solid var(--hc);filter:drop-shadow(0 0 4px var(--hcg))}
#dd .cbk i:nth-child(1){left:-7px;top:-7px;border-right:0;border-bottom:0}#dd .cbk i:nth-child(2){right:-7px;top:-7px;border-left:0;border-bottom:0}#dd .cbk i:nth-child(3){left:-7px;bottom:-7px;border-right:0;border-top:0}#dd .cbk i:nth-child(4){right:-7px;bottom:-7px;border-left:0;border-top:0}
#dd .notch{position:absolute;left:20px;top:0;width:${PW-40}px;height:100px;border-bottom:1px solid rgba(65,212,255,.14)}
#dd .feed{position:absolute;left:20px;top:104px;width:380px;height:172px;border-radius:10px;overflow:hidden;background:#000;box-shadow:0 0 0 1px rgba(65,212,255,.32),0 10px 30px rgba(0,0,0,.5)}
#dd .feed canvas,#dd .feed video{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}   /* 11/22 色の補正の filter は重いので外した */
#dd .feed video{display:none} #dd.webcam .feed video{display:block} #dd.webcam .feed canvas{display:none}
#dd .feed::after{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(255,255,255,.05) 0 1px,transparent 1px 3px),radial-gradient(ellipse at center,transparent 50%,rgba(0,0,0,.7))}
#dd .fh{position:absolute;inset:0;z-index:2;font:10px/1 "Share Tech Mono",Consolas,monospace;letter-spacing:.12em;color:rgba(255,255,255,.85);pointer-events:none}
#dd .fh i{position:absolute;width:16px;height:16px;border:1.5px solid var(--hc)}
#dd .fh .a{left:8px;top:8px;border-right:0;border-bottom:0} #dd .fh .b{right:8px;top:8px;border-left:0;border-bottom:0} #dd .fh .c{left:8px;bottom:8px;border-right:0;border-top:0} #dd .fh .d{right:8px;bottom:8px;border-left:0;border-top:0}
#dd .fh span{position:absolute} #dd .fh .tl{left:30px;top:12px} #dd .fh .tr{right:30px;top:12px} #dd .fh .bl{left:30px;bottom:12px} #dd .fh .br{right:30px;bottom:12px}
#dd .fh .live::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:#ff3b30;margin-right:6px;animation:ddblink 1s steps(2) infinite}
#dd .fh .tgt{position:absolute;width:54px;height:54px;border:1px solid var(--ac);border-radius:50%;left:50%;top:50%;margin:-27px;box-shadow:0 0 12px var(--ac)}
#dd .fh .tgt::after{content:"";position:absolute;inset:20px;border-radius:50%;background:var(--ac)}
#dd .sec{position:absolute;left:20px;width:380px;height:52px;display:flex;align-items:center;gap:10px;border-top:1px solid rgba(65,212,255,.12);font-size:13px}
#dd .sec .nm{flex:1;display:flex;align-items:center;gap:10px;font:600 17px Rajdhani,sans-serif;letter-spacing:.16em;color:#cfe8f5}
#dd .sec .nm small{font:600 10px Rajdhani,sans-serif;letter-spacing:.2em;color:rgba(200,230,245,.45)}
#dd .sw{display:inline-block;width:66px;height:34px;border-radius:17px;background:rgba(5,12,16,.55);box-shadow:inset 0 0 0 1.5px rgba(65,212,255,.42);position:relative;transition:background .25s,box-shadow .25s}
#dd .sw::after{content:"";position:absolute;left:4px;top:4px;width:26px;height:26px;border-radius:50%;background:#5d6b77;transition:transform .25s cubic-bezier(.3,1.4,.5,1),background .25s}
#dd .sw[aria-checked="mixed"]{width:auto;padding:0 7px;line-height:34px} #dd .sw[aria-checked="mixed"]::after{display:none}
#dd .sw.on{background:rgba(65,212,255,.22);box-shadow:inset 0 0 0 1.5px var(--hc),0 0 12px var(--hcg)} #dd .sw.on::after{transform:translateX(32px);background:var(--hc);box-shadow:0 0 10px var(--hc)}
#dd .stp{display:flex;align-items:center;gap:8px} #dd .stp b{min-width:70px;text-align:center;font-size:24px;font-weight:600;color:#fff}
#dd .stp button,#dd .chip{min-width:44px;height:40px;border-radius:6px;border:0;background:rgba(65,212,255,.05);box-shadow:inset 0 0 0 1px rgba(65,212,255,.32);color:#cfeefa;font:600 18px Rajdhani,sans-serif;letter-spacing:.1em}
#dd .chip{padding:0 14px;font-size:15px} #dd .chip.on{background:rgba(65,212,255,.18);color:#fff;box-shadow:inset 0 0 0 1.5px var(--hc),0 0 12px var(--hcg)}
#dd .foot{position:absolute;left:20px;right:20px;bottom:12px;display:flex;justify-content:space-between;font:12px "Share Tech Mono",Consolas,monospace;letter-spacing:.1em;color:rgba(200,230,245,.55)}
#dd .foot b{color:var(--hc);font-weight:400}
#dd .badge{position:absolute;left:18px;top:-22px;max-width:330px;display:flex;gap:14px;align-items:flex-end}
#dd .tile{position:relative;width:84px;height:84px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,rgba(65,212,255,.22),rgba(4,14,20,.92) 70%);
  box-shadow:inset 0 0 0 1.5px var(--hc),0 12px 30px rgba(0,0,0,.55),0 0 28px var(--hcg)}
#dd .tile::after{content:"";position:absolute;inset:-7px;border-radius:50%;border:1px dashed rgba(65,212,255,.55);animation:ddspin 24s linear infinite}
#dd .tile::before{content:"";position:absolute;inset:-2px;border-radius:50%;border:2px solid transparent;border-top-color:var(--ac);filter:drop-shadow(0 0 4px var(--ac))}
#dd .who{max-width:200px;padding-bottom:4px;text-shadow:0 2px 10px rgba(0,0,0,.8)}
#dd .who .jp{font:700 30px/1.0 Rajdhani,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff}
#dd .who .en{font:600 13px Rajdhani,sans-serif;letter-spacing:.28em;color:var(--hc);margin-top:4px}
#dd .who .wh{font:600 12px/1.35 Rajdhani,sans-serif;letter-spacing:.14em;color:rgba(220,240,250,.72);margin-top:4px}
#dd .stat{position:absolute;right:16px;top:12px;display:flex;flex-direction:column-reverse;gap:6px;align-items:flex-end}
#dd .pill{height:32px;padding:0 12px;border-radius:16px;display:flex;align-items:center;gap:7px;font:600 13px Rajdhani,sans-serif;letter-spacing:.18em;background:rgba(0,0,0,.45);box-shadow:inset 0 0 0 1px rgba(65,212,255,.35)}
#dd .pill[hidden]{display:none}
#dd .pill i{width:7px;height:7px;border-radius:50%;background:var(--hc);box-shadow:0 0 8px var(--hc)}
#dd .x{width:46px;height:46px;border-radius:50%;border:0;background:rgba(0,0,0,.5);box-shadow:inset 0 0 0 1.5px rgba(65,212,255,.5);color:#cfeefa;font-size:24px;line-height:1}
#dd .hero{position:absolute;left:${HX}px;top:${HY}px;width:${HW}px;height:${HH}px}
#dd .hero text{font-family:Rajdhani,"Segoe UI",sans-serif;fill:#e9f7ff}
#dd .hero text{letter-spacing:.06em;font-weight:600} #dd .hero .jt{font-family:Rajdhani,sans-serif}
#dd .hand{display:none}
#dd .pcv{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:5}
#dd .rip{position:absolute;width:14px;height:14px;margin:-7px;border-radius:50%;border:2px solid var(--or);box-shadow:0 0 10px var(--or);pointer-events:none;animation:ddrip .6s cubic-bezier(.2,.7,.3,1) forwards}
#dd .stp b.pop{animation:ddpop .3s ease-out}
@keyframes ddrip{0%{transform:scale(.4);opacity:1}100%{transform:scale(5);opacity:0}}
@keyframes ddpop{0%{transform:scale(1.25);color:var(--ac)}100%{transform:none}}
@keyframes ddblink{50%{opacity:0}}
@keyframes ddspin{to{transform:rotate(360deg)}}
@keyframes ddswing{0%,100%{transform:scaleX(1) skewY(0)}25%{transform:scaleX(.82) skewY(4deg)}75%{transform:scaleX(.82) skewY(-4deg)}}
@keyframes ddmist{0%{transform:translateY(0) scale(.6);opacity:0}20%{opacity:.7}100%{transform:translateY(-70px) scale(1.6);opacity:0}}
@media (prefers-reduced-motion:reduce){#dd *{animation:none!important;transition:none!important}}`;

// ---------------------------------------------------------------- 四隅 → matrix3d（正方形→四角形の射影）
function quadMatrix(w, h, p) {
  const [x0, y0] = p[0], [x1, y1] = p[1], [x2, y2] = p[2], [x3, y3] = p[3];   // 左上・右上・右下・左下
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
  return [a / w, d / w, 0, g / w, b / h, e / h, 0, hh / h, 0, 0, 1, 0, c, f, 0, 1];
}
// 画面の点 → 板の px（上の射影の逆）
function unproject(m, X, Y) {
  const a = m[0], d = m[1], g = m[3], b = m[4], e = m[5], h = m[7], c = m[12], f = m[13];
  // [X Y 1]·w = M·[u v 1]  → 3×3 を解く
  const A = [[a - g * X, b - h * X], [d - g * Y, e - h * Y]], r = [X - c, Y - f];
  const det = A[0][0] * A[1][1] - A[0][1] * A[1][0] || 1e-9;
  return [(r[0] * A[1][1] - A[0][1] * r[1]) / det, (A[0][0] * r[1] - r[0] * A[1][0]) / det];
}

function setStatusText(node, value) {
  if (node.data !== value) node.data = value;
}

export class MapCam {
  constructor(wm, { color, accent }) {
    this.wm = wm; this.id = null; this.want = false; this.p = 0; this.color = color; this.accent = accent;
    this.mats = [null, null, null]; this.cur = 46; this.heroKey = ''; this.secKey = '';
    this.side = 1; this.hg = null; this.drag = null;
    if (typeof document === 'undefined') return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement('section'); el.id = 'dd'; el.setAttribute('aria-label', 'device detail');
    el.innerHTML = `
      <div class="ddl" data-k="0"><div class="glass"></div><div class="cbk"><i></i><i></i><i></i><i></i></div><div class="notch"></div>
        <div class="feed"><canvas></canvas><video playsinline muted></video>
          <div class="fh"><i class="a"></i><i class="b"></i><i class="c"></i><i class="d"></i><div class="tgt"></div>
            <span class="tl live">LIVE · RELAY 03</span><span class="tr time">--:--:--</span><span class="bl dist">DIST -- · LAT --</span><span class="br">DRONE CAM</span></div></div>
        <div class="secs"></div>
        <div class="foot"><span class="tx">TX —</span><b class="link">MOCK</b></div></div>
      <div class="ddl" data-k="1"><svg class="hero" viewBox="0 0 ${HW} ${HH}" width="${HW}" height="${HH}"></svg></div>
      <div class="ddl" data-k="2"><div class="badge"><div class="tile"></div><div class="who"><div class="jp"></div><div class="en"></div><div class="wh"></div></div></div>
        <div class="stat"><span class="pill"><i></i><span class="ms">UNKNOWN</span></span><button class="x" type="button" data-act="close" aria-label="Close">×</button></div></div>
      <div class="hand"></div><canvas class="pcv"></canvas>`;
    document.body.appendChild(el);
    this.layers = [...el.querySelectorAll('.ddl')];
    this.canvas = el.querySelector('.feed canvas'); this.heroEl = el.querySelector('.hero'); this.secsEl = el.querySelector('.secs'); this.handEl = el.querySelector('.hand');
    this.timeText = el.querySelector('.time').firstChild;
    this.statusPill = el.querySelector('.pill');
    this.latencyText = el.querySelector('.ms').firstChild;
    this.linkText = el.querySelector('.link').firstChild;
    this.txText = el.querySelector('.tx').firstChild;
    this.distanceText = el.querySelector('.dist').firstChild;
    // マウス：押した所から（手と同じ道を通す）
    el.addEventListener('pointerdown', (e) => {
      const target = e.target.closest('[data-drag],[data-act]'); if (!target) return;
      e.stopPropagation(); e.preventDefault();
      if (!this.want || this.drag) return;
      if (e.button === 2 && this.dial?.mouse && this.dial.key === target.dataset.drag) {
        this.dialEnd(true, e.clientX, e.clientY);
      } else if (e.button === 0) {
        this.dialEnd(false);
        this.down(e.clientX, e.clientY, target, e.pointerId);
      }
    });
    addEventListener('pointermove', (e) => {
      if (this.dial?.mouse && e.target.closest?.('[data-drag]')?.dataset.drag !== this.dial.key) this.dialEnd(false);
      if (this.drag?.pointerId === e.pointerId) this.move(e.clientX, e.clientY);
    });
    document.addEventListener('pointerleave', () => { if (this.dial?.mouse) this.dialEnd(false); });
    addEventListener('pointerup', (e) => { if (this.drag?.pointerId === e.pointerId) this.up(e.clientX, e.clientY); });
    addEventListener('pointercancel', (e) => { if (this.drag?.pointerId === e.pointerId) this.cancelInput(); });
    addEventListener('blur', () => { if (this.drag?.pointerId != null) this.cancelInput(); });
    for (const t of ['wheel', 'contextmenu']) el.addEventListener(t, (e) => { if (e.target.closest('[data-drag],[data-act]')) e.stopPropagation(); });
    // マウスで試す時：つまみの上のホイール＝手首のひねり（4°ずつ）。右クリック（グー）で決定、離れると元に戻る
    el.addEventListener('wheel', (e) => { const d = e.target.closest('[data-drag]'); if (!d) return; this.dialWheel(d.dataset.drag, Math.sign(e.deltaY) * 4); }, { passive: true });
    this.cam = new THREE.PerspectiveCamera(58, 380 / 172, 0.01, 2000);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._up = new THREE.Vector3();
    this.v3 = Array.from({ length: 8 }, () => new THREE.Vector3());
    this.H = {   // 部品から呼ぶ道具
      v: (c) => wm.val(this.id, c),
      set: (c, v, send = true) => {
        const f = this.fn(c); if (!f || (!send && this.isLocal && f.k !== 'r')) return;
        const before = this.drag?.before;
        if (!send && before && !before.has(f)) before.set(f, wm.val(this.id, c));
        wm.setVal(this.id, f, v, send);
      },
      setFrac: (c, x) => { const f = this.fn(c); if (!f) return; this.dragC = c; this.H.set(c, fromFrac(f, x), false); },
      toggle: (c) => { if (this.canAdjust(this.fn(c))) this.H.set(c, wm.val(this.id, c) ? 0 : 1); },
      cur: 46,
    };
    this.build3D();
  }

  fn(c) { return (FUNCTIONS[this.id] || []).find(f => f.c === c); }
  fns(id) { return (FUNCTIONS[id] || []).filter(f => f.k !== 'd'); }
  get isLocal() { return !!this.wm.devices?.isLocal(this.id); }
  get cloudReadback() { return !!this.wm.devices?.hasCloudReadback?.(this.id); }
  previewing(f) {
    return this.drag?.before?.has(f) || (this.dial?.live && (this.dial.f === f || this.dial.extra.some(([c]) => c === f.c)));
  }
  canAdjust(f) { return f && (!(this.isLocal || this.wm.devices?.tracksCloudControl?.(this.id, f)) || this.wm.devices.observed(this.id, f) != null); }

  // ---- three の厚い板・奥の光・機器とつなぐ線
  build3D() {
    const W = PW * CM, Hh = PH * CM, r = 22 * CM;
    const sh = new THREE.Shape(), x = -W / 2 - 0.35, y = -Hh / 2 - 0.35, w = W + 0.7, h = Hh + 0.7;
    sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 3, curveSegments: 10 });
    geo.translate(0, 0, -2.2);
    this.slab = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0x0a141c, metalness: 0.7, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.15, transparent: true, opacity: 0.85, emissive: 0x000000 }));
    this.rim = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: this.color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    // 奥の光のにじみ
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.9, Hh * 1.5), new THREE.MeshBasicMaterial({ map: tex, color: this.color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.halo.position.z = -7;
    this.group = new THREE.Group(); this.group.add(this.halo, this.slab, this.rim); this.group.visible = false; this.group.renderOrder = 40;
    // つなぐ線（機器 → 板）と、線の上を走る光・機器の輪
    const N = 48; this.lineN = N;
    this.lineGeo = new THREE.BufferGeometry(); this.lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); this.lineGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.line = new THREE.Line(this.lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    this.line.renderOrder = 45; this.line.frustumCulled = false; this.line.visible = false;
    this.spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
    this.spark.renderOrder = 46; this.spark.visible = false;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 40), new THREE.MeshBasicMaterial({ color: this.color, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.renderOrder = 46; this.ring.visible = false;
  }
  attach() {
    if (this.attached) return; let s = this.wm.wheel?.root; if (!s) return; while (s.parent) s = s.parent;
    s.add(this.group, this.line, this.spark, this.ring); this.attached = s;
  }

  open(id) {
    if (!this.el) return;
    this.attach();
    if (this.id !== id) {
      this.cancelInput();
      const was = this.id; this.id = id; this.build(id);
      if (was && this.p > 0.5) this.p = 0.3;   // 別の機器へ：その機器から飛び直す
    }
    this.want = true; this.el.classList.add('on');
    this.ensureR();
    if (new URLSearchParams(location.search).get('feed') === 'webcam') this.webcam();
  }
  cancelInput() {
    this.dialEnd(false);
    if (this.drag?.before) {
      for (const [f, value] of this.drag.before) this.wm.setVal(this.id, f, value, false);
    }
    this.drag = this.dragC = this.hg = null;
    this.dialHold = false;
    if (this.pc) this.pc.on = false;
    if (this.isLocal || this.cloudReadback) this.wm.wheel.applyDeviceReport(this.id);
  }
  close() { if (!this.el) return; this.cancelInput(); this.want = false; }
  // 11/22 カクつき対策：中継カメラの描画の入れ物は 1 度だけ作り、大きさは固定（開く動きの間に作り直さない）
  ensureR() {
    if (this.r || !this.canvas) return;
    const FW = 640, FH = 360;
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); this.r.setPixelRatio(1);
    this.r.setSize(FW, FH, false); this.cam.aspect = FW / FH; this.cam.updateProjectionMatrix();
  }
  // 中継カメラで撮る時の場面：地図だけを残し（ほかと明かりは隠す）、背景を外して fn を呼ぶ。終わったら元へ
  feedScene(fn, showAll = false) {
    const map = this.wm.map; let scene = map.root; while (scene.parent) scene = scene.parent;
    const hidden = [], shown = [];
    for (let o = map.root; o.parent; o = o.parent) for (const sib of o.parent.children) if (sib !== o && sib.visible) { sib.visible = false; hidden.push(sib); }
    if (showAll) map.root.traverse(o => { if (!o.visible) { o.visible = true; shown.push(o); } });   // 先に作る時は、今は見えていない物も含めて全部
    for (const mk of map.marks) if (mk.grp.visible) { mk.grp.visible = false; hidden.push(mk.grp); }
    if (map.tag?.mesh.visible) { map.tag.mesh.visible = false; hidden.push(map.tag.mesh); }
    const bg = scene.background; scene.background = null;
    try { return fn(scene); } finally { scene.background = bg; for (const o of hidden) o.visible = true; for (const o of shown) o.visible = false; }
  }
  // 地図が出そろった時に呼ぶ：入れ物を作り、撮る時と同じ条件でシェーダーを裏で先に作っておく（触った瞬間に作ると 0.5 秒ほど止まる）。
  // 工房の描画の側も、小窓まわりの飾りと地図の今は見えていない物のシェーダーを先に作る
  warm() {
    if (this.warmed || !this.canvas) return; this.warmed = true;
    this.ensureR();
    const done = () => { this.ready = true; };
    const ca = (r, s, c) => r.compileAsync ? r.compileAsync(s, c) : Promise.resolve(r.compile(s, c));
    let p1;
    try { p1 = this.feedScene((scene) => ca(this.r, scene, this.cam), true); } catch { p1 = Promise.resolve(); }
    try {
      this.attach(); const main = this.wm.renderer, cam = this.wm.camera, objs = [this.group, this.line, this.spark, this.ring].filter(Boolean), shown = [];
      if (main && cam && this.attached) {
        for (const o of objs) o.traverse(x => { if (!x.visible) { x.visible = true; shown.push(x); } });
        this.wm.map.root.traverse(x => { if (!x.visible) { x.visible = true; shown.push(x); } });
        // 工房の描画は後処理（別の入れ物）へ描くので、同じ条件（入れ物に描く＝色の扱いが linear）で作る
        const prevRT = main.getRenderTarget(), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
        main.setRenderTarget(rt);
        try { ca(main, this.attached, cam).catch(() => {}); } finally { main.setRenderTarget(prevRT); rt.dispose(); for (const x of shown) x.visible = false; }
      }
    } catch {}
    p1.then(done, done);
  }
  async webcam() {
    const v = this.el.querySelector('.feed video'); if (v.srcObject) return;
    try { v.srcObject = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); await v.play(); this.el.classList.add('webcam'); } catch (e) { console.warn('[feed]', e); }
  }

  // ---- 中身を作る（機器が変わった時）
  build(id) {
    const d = DEV[id] || { jp: id, icon: 'DETAIL', model: '', where: '', ac: this.color };
    const code = (this.wm.cfg.devices || []).find(x => x.id === id)?.code || id.toUpperCase();
    this.setAccent(d.ac);
    this.el.querySelector('.tile').innerHTML = iconSvg(d.icon, 46, '#bff3ff', 1.6);
    this.el.querySelector('.jp').textContent = d.jp;
    this.el.querySelector('.en').textContent = code;
    this.el.querySelector('.wh').innerHTML = `${d.where}<br><span style="opacity:.6">${d.model}</span>`;
    this.heroKey = ''; this.secKey = ''; this.secKey0 = false; this.feedDistance = null;
    // 見せる値（D）と中の様子（S）を作り直す
    this.D = {}; this.S = {}; const V0 = {}; for (const f of FUNCTIONS[id] || []) { V0[f.c] = this.wm.val(id, f.c); this.D[f.c] = V0[f.c]; }
    HEROES[id]?.init?.(this.S, V0);
    // 下の行（操作の部品に入らない機能）
    const uses = HEROES[id]?.uses || [], rest = this.fns(id).filter(f => !uses.includes(f.c)).slice(0, 2);
    this.rest = rest;
    this.secsEl.innerHTML = rest.map((f, i) => `<div class="sec" style="top:${520 + i * 56}px" data-c="${f.c}"><span class="nm">${iconSvg(f.c, 22, 'rgba(160,236,255,.9)', 1.6)}${jpOf(id, f.c)}</span><span class="ctl">${this.secCtl(id, f)}</span></div>`).join('');
  }
  setAccent(ac) {
    if (ac === this.ac) return; this.ac = ac;
    const c = new THREE.Color(ac), dark = c.clone().multiplyScalar(0.45);
    this.el.style.setProperty('--ac', ac); this.el.style.setProperty('--ac2', '#' + dark.getHexString()); this.el.style.setProperty('--acg', hexA(ac, 0.45));
    this.rim?.material.color.set(ac); this.halo?.material.color.set(ac); this.ring?.material.color.set(ac);
  }
  secCtl(id, f) {
    if (f.k === 't') return `<span class="sw" data-act="t:${f.c}" role="switch" aria-label="${jpOf(id, f.c)}"></span>`;
    if (f.k === 'r') return `<span class="stp"><button type="button" data-act="d:${f.c}" aria-label="Decrease ${jpOf(id, f.c)}">−</button><b></b><button type="button" data-act="u:${f.c}" aria-label="Increase ${jpOf(id, f.c)}">＋</button></span>`;
    return f.o.map((o, k) => `<button type="button" class="chip" data-act="e:${f.c}:${k}">${o}</button>`).join('');
  }
  renderSecs() {
    const values = this.rest.map(f => this.wm.devices?.tracksCloudControl?.(this.id, f) ? this.wm.devices.observed(this.id, f) : this.wm.val(this.id, f.c));
    const key = JSON.stringify(values); if (key === this.secKey) return; this.secKey = key;
    this.rest.forEach((f, i) => {
      const box = this.secsEl.children[i]?.querySelector('.ctl'); if (!box) return; const v = values[i];
      if (f.k === 't') { const sw = box.querySelector('.sw'); sw.classList.toggle('on', !!v); sw.setAttribute('aria-checked', v == null ? 'mixed' : String(!!v)); sw.textContent = v == null ? 'UNKNOWN' : ''; }
      else if (f.k === 'r') { const b = box.querySelector('b'); b.textContent = v == null ? 'UNKNOWN' : fmt(f, v); b.classList.remove('pop'); void b.offsetWidth; if (this.secKey0) b.classList.add('pop'); }
      else box.querySelectorAll('.chip').forEach((c, k) => c.classList.toggle('on', k === v));
    });
    this.secKey0 = true;
  }

  // ---- 押す・動かす・離す（マウスと手の共通）
  layerOf(target) { const l = target?.closest?.('.ddl'); return l ? +l.dataset.k : 0; }
  local(k, X, Y) { const m = this.mats[k]; return m ? unproject(m, X, Y) : [0, 0]; }
  down(X, Y, target, pointerId = null) {
    const t = target.closest('[data-drag],[data-act]'); if (!t) return;
    const k = this.layerOf(t);
    this.ripple(k, X, Y);
    if (t.dataset.drag) { this.drag = { k, key: t.dataset.drag, pointerId, before: new Map() }; this.move(X, Y); return; }
    this.drag = { k, act: t.dataset.act, pointerId, X, Y };
  }
  ripple(k, X, Y) {
    const [u, v] = this.local(k, X, Y), r = document.createElement('i'); r.className = 'rip';
    r.style.left = u + 'px'; r.style.top = v + 'px'; this.layers[k].appendChild(r); setTimeout(() => r.remove(), 650);
  }
  move(X, Y) {
    const d = this.drag; if (!d || !d.key) return; const hero = HEROES[this.id]; const [u, v] = this.local(d.k, X, Y);
    hero?.drags?.[d.key]?.(u - HX, v - HY, this.H);
  }
  up(X, Y) {
    const d = this.drag; if (!d) return;
    // A pointerup can carry a newer position than the last pointermove.
    if (d.key && d.pointerId != null) this.move(X, Y);
    this.drag = null;
    if (d.key) { const c = this.dragC, f = c && this.fn(c); if (f) this.wm.setVal(this.id, f, this.wm.val(this.id, c), true); this.dragC = null; this.wm.sfx?.play?.('lock'); return; }
    this.act(d.act);
  }
  act(a) {
    if (!a) return; const H = this.H, wm = this.wm;
    if (a === 'close') { this.close(); return; }
    const [k, c, n] = a.split(':');
    if (c) {
      const f = this.fn(c); if (!f) return; const v = wm.val(this.id, c);
      if (k === 'e') H.set(c, +n);
      else if (this.canAdjust(f)) {
        if (k === 't') H.toggle(c);
        else if (k === 'u') H.set(c, Math.min(f.max, +(v + f.st).toFixed(2)));
        else if (k === 'd') H.set(c, Math.max(f.min, +(v - f.st).toFixed(2)));
      }
    } else HEROES[this.id]?.acts?.[a]?.(H, this.S);
    wm.sfx?.play?.('focus');
  }

  // 手：指している所が板の上なら true。グーでにぎる＝押す、にぎったまま動かす＝つまみ
  // 11/22 板の上の手は白い輪をやめ、手の粒子が当たる点へ流れ込んで「点の丸」になる（drawParticles）。粒子の元の塊は板の後ろ（ガラス越し）に残る
  handle(cursor, hands = []) {
    if (!this.el || !this.want || this.p < 0.9 || !cursor || !this.wm.camera) {
      if (this.pc) this.pc.on = false;
      if (this.dial && !this.dial.mouse) this.dialEnd(false);
      if (this.hg) this.cancelInput();
      return false;
    }
    // 選ばれた手が直接切り替わると、途中に「手なし」のフレームが来ない。
    const changedHand = this.handOwner !== cursor.ownerId || this.handSide !== cursor.handId;
    this.handOwner = cursor.ownerId;
    this.handSide = cursor.handId;
    if (changedHand && (this.hg || (this.dial && !this.dial.mouse))) {
      this.cancelInput();
      this.dialHold = !!cursor.grip;
      return true;
    }
    const raw = (cursor.grip && hands.find(h => h.fist &&
      (cursor.handId == null || (h.ownerId === cursor.ownerId && h.handId === cursor.handId)))) || cursor;
    const [X, Y] = this.toScreen(this._a.set(raw.x, raw.y, 0));
    const [hx, hy] = cursor.grip && this.hg ? [X, Y] : this.toScreen(this._b.set(cursor.x, cursor.y, 0));
    const over = document.elementFromPoint(hx, hy), inside = !!(over && this.el.contains(over));
    const tgt = this.hg ? this.pc?.tgt || null : (inside ? over.closest('[data-drag],[data-act]') : null);
    const on = inside || !!this.hg;
    if (!this.pc) this.pc = { x: hx, y: hy, on: false, grip: false, tgt: null, gl: 0, ta: 0 };
    Object.assign(this.pc, { x: hx, y: hy, on, grip: !!cursor.grip, tgt });
    // マウスで回し始めた値は、ポインターが離れるか右ボタンで決定するまで保持。
    if (this.dial?.mouse || this.drag?.pointerId != null) return on;
    // 11/22 イメージの部品（つまみ）は「ダイアル」：指して手首をひねる＝値が動く（まだ送らない）、グー＝決定して送る、
    //       グーにせず離れる＝元の値に戻す。手首のひねりが取れない時（マウス）は今まで通り、にぎって動かす
    const now = performance.now(), dt = Math.min(0.1, (now - (this._ht || now)) / 1000); this._ht = now;
    const dragEl = inside && !this.hg ? over.closest('[data-drag]') : null, hasRoll = cursor.roll != null && Number.isFinite(cursor.roll);
    if (!cursor.grip) this.dialHold = false;
    if (this.dial && dragEl?.dataset.drag !== this.dial.key) {
      this.dialEnd(false);
      this.dialHold = !!cursor.grip;
    }
    if (dragEl && hasRoll && !this.dialHold) {
      if (!this.dial && !cursor.grip) this.dialStart(dragEl.dataset.drag, cursor.roll);
      if (this.dial) {
        if (cursor.grip) { this.dialEnd(true, hx, hy); this.dialHold = true; }
        else if (!this.dial.mouse) this.dialStep(cursor.roll, dt);
        return true;
      }
    }
    if (this.dialHold) return on;   // 決定のグーのまま：ほどくまで次を始めない（押す・つまむにもならない）
    if (cursor.grip && !this.hg && inside) { this.hg = { X: hx, Y: hy }; this.down(hx, hy, over); }
    else if (cursor.grip && this.hg) { this.hg.X = X; this.hg.Y = Y; this.move(X, Y); }
    else if (!cursor.grip && this.hg) { this.up(this.hg.X, this.hg.Y); this.hg = null; }
    return on;
  }

  // ---- ダイアル（イメージの部品を手首のひねりで回す）。ひねる幅・遊び・追従はホイールの文字盤と同じ（config/scene.json の menu.dial*）
  dialStart(key, roll) {
    const hero = HEROES[this.id], drag = hero?.drags?.[key]; if (!drag) return;
    // その部品がどの機能を動かすかを、空で一度呼んで調べる（ついでに電源を入れる部品なら、それも覚える）
    let c = null; const extra = [];
    const probe = { v: (k) => this.wm.val(this.id, k), setFrac: (k) => { c = c || k; }, set: (k, v) => { if (!c) c = k; else if (!this.isLocal) extra.push([k, v]); }, toggle: () => {}, cur: 46 };
    try { drag(0, 0, probe); } catch (e) { return; }
    const f = c && this.fn(c); if (f?.k !== 'r' || !this.canAdjust(f)) return;
    const v0 = this.wm.val(this.id, c);
    this.dial = { key, c, f, v0, x0: frac(f, v0), x: frac(f, v0), r0: roll, rs: roll, live: false, extra, extra0: extra.map(([k]) => [k, this.wm.val(this.id, k)]), jog: 0 };
  }
  dialWheel(key, deg) {
    if (!this.want || this.drag) return;
    if (!this.dial || this.dial.key !== key) { if (this.dial) this.dialEnd(false); this.dialStart(key, 0); if (!this.dial) return; }
    const D = this.dial; D.mouse = true; D.mr = (D.mr ?? D.rs) + deg; this.dialStep(D.mr, 1);
  }
  dialStep(roll, dt) {
    const D = this.dial, mn = this.wm.cfg?.menu || {}, span = mn.dialSpanDeg ?? 60, jog = mn.dialJogDeg ?? 32, dz = mn.dialDeadDeg ?? 2;
    D.rs += (roll - D.rs) * Math.min(1, dt * (mn.dialFollow ?? 24));
    const R = D.rs, over = R - D.r0 > jog ? R - D.r0 - jog : R - D.r0 < -jog ? R - D.r0 + jog : 0;
    D.jog = Math.sign(over) * Math.min(1, Math.abs(over) / 15);
    if (over) D.r0 -= D.jog * (mn.dialJogRate ?? 110) * dt;
    if (!D.live) { if (Math.abs(R - D.r0) < dz) return; D.live = true; D.r0 += Math.sign(R - D.r0) * dz; for (const [k, v] of D.extra) this.H.set(k, v, false); }
    let x = D.x0 + (R - D.r0) / span;
    if (x > 1) { D.r0 += (x - 1) * span; x = 1; } else if (x < 0) { D.r0 += x * span; x = 0; }
    const before = this.wm.val(this.id, D.c); D.x = x;
    this.H.setFrac(D.c, x);
    const after = this.wm.val(this.id, D.c);
    if (after !== before) this.wm.sfx?.play?.('step', { p: frac(D.f, after) });
  }
  dialEnd(commit, X, Y) {
    const D = this.dial; if (!D) return; this.dial = null; this.dragC = null;
    if (commit && (this.canAdjust(D.f) || (this.cloudReadback && D.live))) {
      this.wm.setVal(this.id, D.f, this.wm.val(this.id, D.c), true);
      for (const [k] of D.extra) { const f = this.fn(k); if (f) this.wm.setVal(this.id, f, this.wm.val(this.id, k), true); }
      this.wm.sfx?.play?.('lock'); this.dialDone = { t: performance.now(), txt: fmt(D.f, this.wm.val(this.id, D.c)) };
      if (X != null) this.ripple(1, X, Y);
    } else if (D.live) {
      this.H.set(D.c, D.v0, false);
      for (const [k, v] of D.extra0) this.H.set(k, v, false);
      if (this.isLocal || this.cloudReadback) this.wm.wheel.applyDeviceReport(this.id);
    }
  }

  // ---- 手の粒子（板の上の分）。HTML の板は three の絵の上に重なるので、板の上だけはこの canvas に粒子を描く
  //  ・板に入った瞬間：手のまわりの塊の位置から始まり、1粒ずつ少し遅れて当たる点へ流れ、点の丸になる（約0.4秒）
  //  ・押せる物を指す：丸が締まって回り、その物の四隅に括弧／グー：さらに締まって橙
  //  ・板から出る：丸がほどけて塊に戻りながら消える（その先は今まで通り three の粒子）
  drawParticles(dt, t) {
    const cv = this.pcv || (this.pcv = this.el.querySelector('.pcv')); if (!cv) return;
    const W = innerWidth, H = innerHeight;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = cv.getContext('2d'); c.clearRect(0, 0, W, H);
    const pc = this.pc; if (!pc) return;
    if (!this.P) this.P = Array.from({ length: 28 }, (_, i) => ({ x: 0, y: 0, a: 0, ang: i / 28 * Math.PI * 2, s: Math.random(), d: Math.random() }));
    if (!this.dot) {
      const d = document.createElement('canvas'); d.width = d.height = 32; const g = d.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); this.dot = d;
      this.tint = {};
    }
    const now0 = performance.now(), on = pc.on && this.p > 0.9;
    if (on && !pc.was) for (const p of this.P) { const a = p.s * Math.PI * 2, r = 10 + p.d * 28; p.x = pc.x + Math.cos(a) * r; p.y = pc.y + Math.sin(a) * r; p.a = 0; }
    pc.was = on;
    pc.gl += ((pc.grip && on ? 1 : 0) - pc.gl) * Math.min(1, dt * 14);
    pc.ta += ((pc.tgt && on ? 1 : 0) - pc.ta) * Math.min(1, dt * 10);
    const R = 30 - 6 * pc.ta - 9 * pc.gl, spin = t * (0.7 + 1.4 * pc.ta);
    const col = (k) => { const a = [65, 212, 255], b = [255, 90, 42]; return a.map((v, i) => Math.round(v + (b[i] - v) * k)); };
    const [cr, cg, cb] = col(pc.gl);
    c.globalCompositeOperation = 'lighter';
    for (const p of this.P) {
      let tx, ty;
      if (on) { const a = p.ang + spin; tx = pc.x + Math.cos(a) * R; ty = pc.y + Math.sin(a) * R; }
      else { const a = p.s * Math.PI * 2 + t * 0.8, r = 14 + p.d * 26; tx = pc.x + Math.cos(a) * r; ty = pc.y + Math.sin(a) * r; }
      const k = 1 - Math.exp(-dt * (on ? 6 + 10 * (1 - p.d) : 9));   // 1粒ずつ速さを変えて、流れ込むように
      p.x += (tx - p.x) * k; p.y += (ty - p.y) * k;
      p.a += ((on ? 1 : 0) - p.a) * Math.min(1, dt * (on ? 8 : 6));
      if (p.a < 0.01) continue;
      const sz = (on ? 11 : 14) * (0.85 + 0.3 * p.s), bright = 0.75 + 0.25 * Math.sin(t * 5 + p.s * 20) + 0.3 * pc.ta;
      c.globalAlpha = Math.min(1, p.a * bright);
      const key = `${cr},${cg},${cb}`;
      let im = this.tint[key];
      if (!im) { im = document.createElement('canvas'); im.width = im.height = 32; const g = im.getContext('2d'); g.drawImage(this.dot, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = `rgb(${key})`; g.fillRect(0, 0, 32, 32); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.6; g.drawImage(this.dot, 8, 8, 16, 16); this.tint[key] = im; if (Object.keys(this.tint).length > 40) this.tint = {}; }
      c.drawImage(im, p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    // ダイアルの目盛り（点の丸のまわり）：ひねった角度・今の値・「グーで決定」。決定の後は橙で SET
    const done = this.dialDone && now0 - this.dialDone.t < 900 ? this.dialDone : null;
    if ((this.dial || done) && on) {
      const D = this.dial, rr = R + 18, cx = pc.x, cy = pc.y, A0 = -Math.PI / 2;
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(65,212,255,.25)'; c.lineWidth = 4; c.beginPath(); c.arc(cx, cy, rr, A0 - Math.PI / 3, A0 + Math.PI / 3); c.stroke();
      if (D) {
        const tw = Math.max(-1, Math.min(1, (D.rs - D.r0) / 60)), a = A0 + tw * Math.PI / 3;
        c.strokeStyle = '#41d4ff'; c.shadowColor = '#41d4ff'; c.shadowBlur = 8; c.beginPath(); tw >= 0 ? c.arc(cx, cy, rr, A0, a) : c.arc(cx, cy, rr, a, A0); c.stroke();
        c.strokeStyle = D.jog ? '#ff5a2a' : '#ffffff'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx + Math.cos(a) * (rr - 8), cy + Math.sin(a) * (rr - 8)); c.lineTo(cx + Math.cos(a) * (rr + 8), cy + Math.sin(a) * (rr + 8)); c.stroke(); c.shadowBlur = 0;
      }
      // 値と案内は丸の横の札に（部品の文字に重ねない）。画面の右半分なら左側へ
      const txt = D ? fmt(D.f, this.wm.val(this.id, D.c)) : 'SET  ' + done.txt, hint = D ? (D.live ? 'FIST = SET' : 'TWIST WRIST') : 'RELEASE';
      c.font = '700 24px Rajdhani, sans-serif'; const w1 = c.measureText(txt).width; c.font = '600 12px Rajdhani, sans-serif'; const w2 = c.measureText(hint).width;
      const bw = Math.max(w1, w2) + 24, bh = 52, left = cx > W / 2, bx = left ? cx - rr - 16 - bw : cx + rr + 16, by = cy - bh / 2;
      c.fillStyle = 'rgba(2,8,12,.86)'; c.strokeStyle = D ? 'rgba(65,212,255,.6)' : '#ff5a2a'; c.lineWidth = 1.5;
      c.beginPath(); c.roundRect(bx, by, bw, bh, 6); c.fill(); c.stroke();
      c.textAlign = 'left'; c.fillStyle = D ? '#ffffff' : '#ffb39f'; c.font = '700 24px Rajdhani, sans-serif'; c.fillText(txt, bx + 12, by + 26);
      c.fillStyle = D ? 'rgba(160,236,255,.9)' : '#ff8a6a'; c.font = '600 12px Rajdhani, sans-serif'; c.fillText(hint, bx + 12, by + 43);
      c.shadowBlur = 0; c.lineCap = 'butt';
    }
    // 押せる物の四隅の括弧（ホイールの LOCKED と同じ形）
    if (pc.ta > 0.02 && pc.tgt?.isConnected) {
      const r = pc.tgt.getBoundingClientRect(), pad = 5, L = 9, x0 = r.left - pad, y0 = r.top - pad, x1 = r.right + pad, y1 = r.bottom + pad;
      c.globalAlpha = pc.ta; c.strokeStyle = `rgb(${cr},${cg},${cb})`; c.lineWidth = 2; c.shadowColor = c.strokeStyle; c.shadowBlur = 8; c.beginPath();
      c.moveTo(x0, y0 + L); c.lineTo(x0, y0); c.lineTo(x0 + L, y0); c.moveTo(x1 - L, y0); c.lineTo(x1, y0); c.lineTo(x1, y0 + L);
      c.moveTo(x0, y1 - L); c.lineTo(x0, y1); c.lineTo(x0 + L, y1); c.moveTo(x1 - L, y1); c.lineTo(x1, y1); c.lineTo(x1, y1 - L); c.stroke();
      c.shadowBlur = 0; c.globalAlpha = 1;
    }
  }

  toScreen(v) {
    const rc = this.rect; v.project(this.wm.camera);
    return [rc.left + (v.x + 1) / 2 * rc.width, rc.top + (1 - v.y) / 2 * rc.height];
  }

  // ---- 毎コマ：置き場所を決めて、3層を写す
  update(dt, t) {
    if (!this.el) return;
    const want = this.want && !!this.id;
    this.p = clamp01(this.p + (want ? dt / 0.7 : -dt / 0.35));
    const vis = this.p > 0.001;
    this.el.classList.toggle('on', vis); this.group.visible = this.line.visible = this.spark.visible = this.ring.visible = vis;
    if (!vis) { if (!this.want) this.id = null; return; }
    const wm = this.wm, w = wm.wheel, cam = wm.camera; if (!cam || !w?.root) return;
    this.rect = (wm.renderer?.domElement || document.querySelector('canvas')).getBoundingClientRect();

    // 置き場所：ホイールの横・少し手前。画面からはみ出す側は避ける
    const wc = w.root.getWorldPosition(this._c), eye = w.eye || { x: 0, y: 0, z: 90 };
    const k = w.root.scale.x * (w.r2wrap?.scale.x || 1) * (w.ring2?.root?.scale.x || 1), Rw = 1.7 * k;
    const W = PW * CM, Hh = PH * CM, z = wc.z + 12;
    const scr = (window.__trainHands?.screen) || wm.cfg.screens?.[wm.cfg.activeScreen] || { widthCm: 59.8, heightCm: 33.6 };
    const hw = scr.widthCm / 2 * (eye.z - z) / eye.z, hh = scr.heightCm / 2 * (eye.z - z) / eye.z;
    const rightX = wc.x + Rw + 3 + W / 2, leftX = wc.x - Rw - 3 - W / 2;
    const fitsR = rightX + W / 2 < eye.x + hw * 0.97, fitsL = leftX - W / 2 > eye.x - hw * 0.97;
    if (this.p < 0.05) this.side = fitsR || !fitsL ? 1 : -1;
    let cx = this.side > 0 ? Math.min(rightX, eye.x + hw * 0.97 - W / 2) : Math.max(leftX, eye.x - hw * 0.97 + W / 2);
    const cy = clamp(wc.y + 1, eye.y - hh * 0.95 + Hh / 2, eye.y + hh * 0.95 - Hh / 2) + Math.sin(t * 0.9) * 0.35;
    const anchor = this._b.set(cx, cy, z);

    // 飛び出す：選んだ機器の場所から
    const devP = wm.mdev?.worldOf?.(this.id, this.v3[7]) || anchor.clone();
    const pe = backOut(this.want ? this.p : ease(this.p)), pl = ease(this.p);
    const C = this.v3[6].copy(devP).lerp(anchor, pe);
    const sc = 0.12 + 0.88 * pe;
    // 向き：見ている人の方へ半分向ける（真正面にはしない＝奥行きが見える）
    const toEye = this._up.set(eye.x - C.x, eye.y - C.y, eye.z - C.z).normalize();
    const base = new THREE.Vector3(-Math.sin(this.side * 24 * D2R), 0, Math.cos(this.side * 24 * D2R));
    const N = base.lerp(toEye, 0.3).normalize();
    const flip = (1 - pl) * -70 * this.side * D2R + Math.sin(t * 0.6) * 1.2 * D2R;
    N.applyAxisAngle(new THREE.Vector3(0, 1, 0), flip).normalize();
    const U = new THREE.Vector3(0, 1, 0); U.addScaledVector(N, -U.dot(N)).normalize();
    const R = new THREE.Vector3().crossVectors(U, N).normalize();

    // three の板
    this.group.position.copy(C); this.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(R, U, N)); this.group.scale.setScalar(sc);
    this.slab.material.opacity = 0.85 * pl; this.rim.material.opacity = 0.8 * pl; this.halo.material.opacity = 0.45 * pl;

    // 3層を写す（層の間は開くにつれて開く）
    const spread = 0.2 + 0.8 * pl;
    this.layers.forEach((L, i) => {
      const dz = DEPTH[i] * spread * sc, hx = W / 2 * sc, hy = Hh / 2 * sc;
      const q = [[-hx, hy], [hx, hy], [hx, -hy], [-hx, -hy]].map(([a, b]) => this.toScreen(this.v3[i].copy(C).addScaledVector(R, a).addScaledVector(U, b).addScaledVector(N, dz)));
      const m = quadMatrix(PW, PH, q); this.mats[i] = m;
      L.style.transform = `matrix3d(${m.map(x => +x.toFixed(6)).join(',')})`;
      L.style.opacity = clamp01(this.p * 1.6 - i * 0.25).toFixed(3);
    });

    // つなぐ線：機器 → 板の内側の縁
    const end = this.v3[5].copy(C).addScaledVector(R, -this.side * W / 2 * sc).addScaledVector(N, -1);
    const mid = this.v3[4].copy(devP).lerp(end, 0.5); mid.y += 6;
    const pos = this.lineGeo.attributes.position.array, col = this.lineGeo.attributes.color.array, cc = new THREE.Color(this.ac || this.color), n = this.lineN;
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1), a = (1 - s) * (1 - s), b = 2 * s * (1 - s), c2 = s * s;
      pos[i * 3] = a * devP.x + b * mid.x + c2 * end.x; pos[i * 3 + 1] = a * devP.y + b * mid.y + c2 * end.y; pos[i * 3 + 2] = a * devP.z + b * mid.z + c2 * end.z;
      const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin((s - t * 0.9) * 18), 6), k2 = pl * pulse;
      col[i * 3] = cc.r * k2; col[i * 3 + 1] = cc.g * k2; col[i * 3 + 2] = cc.b * k2;
    }
    this.lineGeo.attributes.position.needsUpdate = true; this.lineGeo.attributes.color.needsUpdate = true;
    const sp = (t * 0.6) % 1, a = (1 - sp) * (1 - sp), b = 2 * sp * (1 - sp), c2 = sp * sp;
    this.spark.position.set(a * devP.x + b * mid.x + c2 * end.x, a * devP.y + b * mid.y + c2 * end.y, a * devP.z + b * mid.z + c2 * end.z);
    this.spark.scale.setScalar(2.2 * pl); this.spark.material.color.copy(cc);
    this.ring.position.copy(devP); this.ring.lookAt(eye.x, eye.y, eye.z); const rs = 1.2 + 0.5 * Math.sin(t * 4); this.ring.scale.setScalar(rs * pl); this.ring.material.opacity = pl;

    // 中身
    this.renderHero(t, dt); this.renderSecs();
    setStatusText(this.timeText, new Date().toTimeString().slice(0, 8));
    this.renderFeed(t);
    this.renderReceipt(wm.transmissions.get(this.id)?.at(-1));
    this.drawParticles(dt, t);
  }

  renderReceipt(command) {
    const wm = this.wm;
    const distance = `DIST ${this.feedDistance ?? '--'} m`;
    if (!wm.wheel.showDeviceDiagnostics) {
      const failed = command?.status === 'ERROR';
      this.statusPill.hidden = !failed;
      setStatusText(this.latencyText, failed ? 'ERROR' : '');
      setStatusText(this.linkText, '');
      setStatusText(this.txText, '');
      setStatusText(this.distanceText, distance);
      return;
    }
    this.statusPill.hidden = false;
    const modelOnly = wm.cfg.devices?.find(d => d.id === this.id)?.target === 'model';
    const status = this.isLocal || this.cloudReadback ? wm.devices.status(this.id) : command?.status ?? (modelOnly ? '3D' : 'UNKNOWN');
    const ms = command?.ms;
    setStatusText(this.latencyText, this.isLocal || this.cloudReadback || ms == null ? status : `${status} · ${ms}ms`);
    const link = wm.devices?.linkMode(this.id) || 'MOCK';
    setStatusText(this.linkText, `HOME LINK · ${link}`);
    let tx = 'TX —';
    if (command) {
      const value = `${command.f.cmd || command.f.c} ${fmt(command.f, command.v)}`;
      tx = ms == null ? `PENDING ▸ ${value}` : `${command.ok ? 'TX' : 'NG'} ▸ ${value} · ${command.status}`;
    }
    setStatusText(this.txText, tx);
    setStatusText(this.distanceText, `${distance} · LAT ${ms == null ? '--' : ms + ' ms'}`);
  }

  renderHero(t, dt) {
    const id = this.id, hero = HEROES[id]; if (!hero) return;
    dt = Math.min(0.1, dt || 0.016);
    const V = { local: this.isLocal }, D = this.D, S = this.S;
    // 見せる値：つまみの値はなめらかに追いかける（カーテンはモーターの速さで）。切り替えはすぐ
    const controls = FUNCTIONS[id] || [];
    for (const f of controls) V[f.c] = this.wm.val(id, f.c);
    if (this.cloudReadback) {
      V.readings = {};
      for (const f of controls) {
        if (!this.wm.devices.tracksCloudControl(id, f)) continue;
        V.readings[f.c] = (this.previewing(f) ? V[f.c] : this.wm.devices.observed(id, f)) ?? null;
      }
    }
    for (const f of FUNCTIONS[id] || []) {
      const v = V[f.c];
      if (D[f.c] === undefined || f.k !== 'r') { D[f.c] = v; continue; }
      const tw = hero.tween?.[f.c];
      D[f.c] = tw ? tw(D[f.c], v, dt, V, S) : D[f.c] + (v - D[f.c]) * (1 - Math.exp(-dt * 14));
      if (Math.abs(v - D[f.c]) < f.st * 0.02) D[f.c] = v;
    }
    hero.sim?.(V, D, S, dt, t, this.H);
    const modelKey = hero.key ? hero.key(D, S, V) : JSON.stringify(D);
    const key = V.readings ? modelKey + JSON.stringify(V.readings) : modelKey;
    if (key !== this.heroKey) {
      this.heroKey = key; this.heroEl.innerHTML = hero.svg(D, S, V);
      const ac = hero.accent?.(D, S, V); this.setAccent(ac || DEV[id]?.ac || this.color);
    }
    hero.paint?.(this.heroEl, D, S, V, t, dt);
  }

  // 中継カメラ（模型の中のカメラ）。前と同じ
  renderFeed(t) {
    this._n = (this._n || 0) + 1; if (this._n % 3) return;   // 11/22 3 コマに 1 回
    const wm = this.wm, map = wm.map; if (!this.r || !this.ready || !map?.root.visible || map.p < 0.6) return;   // シェーダーを作り終えるまでは描かない
    if (!this.canvas.clientWidth) return;
    const look = wm.mdev.worldOf(this.id, this._a); if (!look) return;
    map.planG.updateWorldMatrix(true, false);
    const up = this._up.set(0, 1, 0).transformDirection(map.planG.matrixWorld);
    const mid = map.planG.localToWorld(this._b.set(map.center.x, 1.8, map.center.y + 1.5));
    const pos = this._c.copy(look).lerp(mid, 0.55);
    const s = map.planG.matrixWorld.getMaxScaleOnAxis();
    pos.addScaledVector(up, s * (0.6 + Math.sin(t * 0.8) * 0.06));
    this.cam.position.copy(pos); this.cam.up.copy(up); this.cam.lookAt(look);
    this.cam.near = s * 0.05; this.cam.far = s * 60; this.cam.updateProjectionMatrix();
    this.feedScene((scene) => this.r.render(scene, this.cam));
    this.feedDistance = (look.distanceTo(pos) / s).toFixed(1);
  }
}
