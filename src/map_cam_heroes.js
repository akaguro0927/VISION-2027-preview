// 詳細ウィンドウ（DEVICE DECK・map_cam.js）の「機器ごとの操作の部品」。11/19 動きを入れて作り直し
//
// 1台ぶんの形：
//   init(S, V)               … 機器を開いた時の中の状態（S）を作る
//   tween[c](d, v, dt, V, S) … 値 c の見せ方の動き（無ければ、なめらかに追いかける）
//   sim(V, D, S, dt, t, H)   … 毎コマ：中の様子を進める（室温が近づく・羽根の慣性・錠の動作中 など）
//   key(D, S, V)             … これが変わった時だけ svg を描き直す
//   svg(D, S, V)             … 中身（SVG の文字列）
//   paint(root, D, S, V, t)  … 毎コマ：回る・流れる所だけ属性を書き換える（描き直さない）
//   drags / acts             … 手とマウス。x, y は部品の中の px（396 × 228）
// D＝画面に見せている値（なめらかに動く）、V＝本当の値（wm.val）、S＝その機器の中の様子
import * as THREE from 'three';
import { ICON } from './icons.js';

const R2D = 180 / Math.PI, D2R = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const c01 = (x) => clamp(x, 0, 1);
const approach = (d, v, rate, dt) => d + (v - d) * (1 - Math.exp(-dt * rate));
const toward = (d, v, speed, dt) => d < v ? Math.min(v, d + speed * dt) : Math.max(v, d - speed * dt);
const f1 = (x) => x.toFixed(1);

function kelvin(k) {
  const t = k / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  return [clamp(r, 0, 255) | 0, clamp(g, 0, 255) | 0, clamp(b, 0, 255) | 0];
}
export const kcss = (k, a = 1) => { const [r, g, b] = kelvin(k); return `rgba(${r},${g},${b},${a})`; };
export const hexA = (h, a) => { const c = new THREE.Color(h); return `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},${a})`; };
const mix = (a, b, k) => { const c = new THREE.Color(a).lerp(new THREE.Color(b), c01(k)); return '#' + c.getHexString(); };
const pt = (cx, cy, r, a) => [cx + r * Math.sin(a * D2R), cy - r * Math.cos(a * D2R)];
const arc = (cx, cy, r, a0, a1) => { const [x0, y0] = pt(cx, cy, r, a0), [x1, y1] = pt(cx, cy, r, a1); return `M${f1(x0)} ${f1(y0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f1(x1)} ${f1(y1)}`; };
export const icon = (name, x, y, s, col, lw = 1.6, fill = 0) => {
  const p = ICON[name] || ICON.DETAIL;
  return `<g transform="translate(${x - s / 2} ${y - s / 2}) scale(${s / 24})" fill="none" stroke="${col}" stroke-width="${lw * 24 / s}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">${fill ? `<path d="${p[0]}" fill="${col}" fill-opacity="${fill}" stroke="none"/>` : ''}${p.map(d => `<path d="${d}"/>`).join('')}</g>`;
};
const SNOW = 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2';
const FLAME = 'M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-2 4-3 5-1-2-2-3-2-6-3 3-5 6-5 11 0 4 3 7 7 7z';
const DROP = 'M12 3c-3 4-6 7.5-6 11a6 6 0 0 0 12 0c0-3.5-3-7-6-11z';
const pathIcon = (d, x, y, s, col) => `<g transform="translate(${x - s / 2} ${y - s / 2}) scale(${s / 24})" fill="none" stroke="${col}" stroke-width="${1.7 * 24 / s}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"><path d="${d}"/></g>`;
const T = (x, y, s, txt, o = {}) => `<text x="${x}" y="${y}" font-size="${s}"${o.a ? ` text-anchor="${o.a}"` : ''}${o.w ? ` font-weight="${o.w}"` : ''}${o.op != null ? ` opacity="${o.op}"` : ''}${o.jp ? ' class="jt"' : ''}${o.fill ? ` style="fill:${o.fill}"` : ''}${o.cls ? ` data-c="${o.cls}"` : ''} pointer-events="none">${txt}</text>`;
// 押せる札（角丸）
const chip = (act, x, y, w, h, label, sel, ac, o = {}) => `<g data-act="${act}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 6}" fill="${sel ? hexA(ac, 0.22) : 'rgba(65,212,255,.05)'}" stroke="${sel ? ac : 'rgba(65,212,255,.32)'}" ${sel ? `style="filter:drop-shadow(0 0 6px ${hexA(ac, 0.6)})"` : ''}/>${o.pre || ''}${T(o.tx ?? x + w / 2, y + h / 2 + 5, (o.fs || 12) + 2, label, { a: o.tx ? 'start' : 'middle', w: 600 })}</g>`;
// Numeric animation may keep its last pose. A selected physical readout uses the current report.
const readLabel = (V, key, model, format) => {
  if (!V.readings || !Object.hasOwn(V.readings, key)) return model;
  const value = V.readings[key];
  return value == null ? 'UNKNOWN' : format(value);
};
const hhmm = (d) => d.toTimeString().slice(0, 5);
const $ = (root, c) => root.querySelector(`[data-c="${c}"]`);
const $$ = (root, c) => root.querySelectorAll(`[data-c="${c}"]`);

export const HEROES = {
  // ================================================================ 照明：色温度の弧・明るさの柱・電球の光
  light: {
    uses: ['POWER', 'SCENE', 'TEMP', 'BRIGHT'],
    init(S, V) { S.on = V.POWER; },
    sim(V, D, S, dt) { S.on = approach(S.on, V.POWER, 7, dt); },
    key: (D, S, V) => `${Math.round(D.TEMP / 20)}|${Math.round(D.BRIGHT)}|${Math.round(S.on * 30)}|${V.SCENE}|${V.POWER}`,
    svg(D, S, V) {
      const Tk = D.TEMP, B = D.BRIGHT, on = S.on, cx = 128, cy = 116, r = 88, fT = (Tk - 2700) / 3800, col = kcss(Tk), dim = 0.3 + 0.7 * on;
      let s = '';
      for (let i = 0; i < 40; i++) { const a0 = -120 + 6 * i; s += `<path d="${arc(cx, cy, r, a0, a0 + 6.4)}" stroke="${kcss(2700 + 3800 * (i + 0.5) / 40)}" stroke-width="12" fill="none" opacity="${dim.toFixed(2)}"/>`; }
      for (let i = 0; i <= 8; i++) { const a = -120 + 30 * i, [x0, y0] = pt(cx, cy, r + 10, a), [x1, y1] = pt(cx, cy, r + (i % 2 ? 14 : 18), a); s += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="rgba(255,255,255,.35)"/>`; }
      const [kx, ky] = pt(cx, cy, r, -120 + 240 * fT);
      s += `<path d="${arc(cx, cy, r, -124, 124)}" stroke="transparent" stroke-width="40" fill="none" data-drag="temp"/>`;
      s += `<circle cx="${f1(kx)}" cy="${f1(ky)}" r="12" fill="#fff" stroke="${col}" stroke-width="4" style="filter:drop-shadow(0 0 ${4 + 6 * on}px ${col})" pointer-events="none"/>`;
      const [ax, ay] = pt(cx, cy, r, -120), [bx, by] = pt(cx, cy, r, 120);
      s += T(f1(ax), f1(ay + 24), 10, 'WARM', { a: 'middle', jp: true, op: 0.55 }) + T(f1(bx), f1(by + 24), 10, 'COOL', { a: 'middle', jp: true, op: 0.55 });
      // 電球：光の量＝電源×明るさ。光の筋がゆっくり回る
      const g = on * (0.2 + 0.8 * B / 100);
      s += `<defs><radialGradient id="ddbulb"><stop offset="0" stop-color="${kcss(Tk, 0.9 * g + 0.04)}"/><stop offset=".55" stop-color="${kcss(Tk, 0.32 * g)}"/><stop offset="1" stop-color="${kcss(Tk, 0)}"/></radialGradient></defs>`;
      s += `<circle cx="${cx}" cy="${cy}" r="${70 + 8 * g}" fill="url(#ddbulb)" pointer-events="none"/>`;
      s += `<g data-c="rays" opacity="${(g * 0.9).toFixed(2)}" pointer-events="none">`;
      for (let i = 0; i < 18; i++) { const a = i * 20, [x0, y0] = pt(cx, cy, 58, a), [x1, y1] = pt(cx, cy, 64 + (i % 2 ? 4 : 10) * g, a); s += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="${col}" stroke-width="2" stroke-linecap="round"/>`; }
      s += '</g>';
      s += `<circle cx="${cx}" cy="${cy}" r="52" fill="rgba(4,10,16,${(0.62 - 0.25 * g).toFixed(2)})" stroke="${V.POWER ? col : 'rgba(255,255,255,.25)'}" stroke-width="1.5" data-act="power"/>`;
      s += icon('LIGHT', cx, cy - 18, 28, V.POWER ? '#fff' : 'rgba(255,255,255,.5)', 1.6, 0.15 + 0.5 * g);
      s += T(cx, cy + 15, 21, readLabel(V, 'TEMP', `${Math.round(Tk / 10) * 10}K`, v => v + 'K'), { a: 'middle', w: 600, op: (0.45 + 0.55 * on).toFixed(2) });
      s += T(cx, cy + 32, 10, readLabel(V, 'POWER', V.POWER ? 'TAP · OFF' : 'TAP · ON', v => v ? 'TAP · OFF' : 'TAP · ON'), { a: 'middle', jp: true, op: 0.6 });
      // 明るさの柱（中に値）
      const px = 274, py = 8, pw = 54, ph = 150, fh = ph * B / 100;
      s += `<clipPath id="ddpill"><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="27"/></clipPath>`;
      s += `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="27" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.18)"/>`;
      s += `<g clip-path="url(#ddpill)"><rect x="${px}" y="${f1(py + ph - fh)}" width="${pw}" height="${f1(fh)}" fill="${V.POWER ? col : 'rgba(255,255,255,.22)'}" opacity="${(0.55 + 0.4 * on).toFixed(2)}"/>
        <rect x="${px + 8}" y="${f1(py + ph - fh + 6)}" width="${pw - 16}" height="3" rx="1.5" fill="rgba(255,255,255,.75)"/></g>`;
      const dark = B > 82 && V.POWER;
      s += T(px + pw / 2, py + 24, 15, readLabel(V, 'BRIGHT', `${Math.round(B)}%`, v => v + '%'), { a: 'middle', w: 600, fill: dark ? '#1a1206' : '#fff' });
      s += icon('BRIGHT', px + pw / 2, py + ph - 18, 18, B > 14 && V.POWER ? '#1a1206' : '#fff', 1.8);
      s += `<rect x="${px - 10}" y="${py - 4}" width="${pw + 20}" height="${ph + 8}" fill="transparent" data-drag="bright"/>`;
      s += `<text x="${px + pw + 12}" y="${py + 52}" font-size="11" letter-spacing="3" opacity="0.55" transform="rotate(90 ${px + pw + 12} ${py + 52})" pointer-events="none">BRIGHT</text>`;
      // シーン（色の見本）
      if (!V.local) [[4000, 'READ'], [6000, 'FOCUS'], [3000, 'RELAX'], [2700, 'NIGHT']].forEach(([k, j], i) => {
        const x = 234 + (i % 2) * 81, y = 170 + (i >> 1) * 30;
        s += chip(`sc${i}`, x, y, 76, 26, j, V.SCENE === i, kcss(k).replace('rgba', 'rgb').replace(/,1\)$/, ')'), { tx: x + 26, pre: `<circle cx="${x + 13}" cy="${y + 13}" r="6" fill="${kcss(k)}" style="filter:drop-shadow(0 0 4px ${kcss(k)})"/>`, fs: 11 });
      });
      return s;
    },
    paint(root, D, S, V, t) { $(root, 'rays')?.setAttribute('transform', `rotate(${f1(t * 8)} 128 116)`); },
    accent: (D, S, V) => V.POWER ? kcss(D.TEMP) : null,
    drags: {
      temp: (x, y, H) => { const a = clamp(Math.atan2(x - 128, -(y - 116)) * R2D, -120, 120); H.setFrac('TEMP', (a + 120) / 240); },
      bright: (x, y, H) => { H.setFrac('BRIGHT', (158 - y) / 150); if (!H.v('POWER')) H.set('POWER', 1, false); },
    },
    acts: {
      power: (H) => H.toggle('POWER'),
      ...Object.fromEntries([[4000, 70], [6000, 100], [3000, 45], [2700, 15]].map(([k, b], i) => [`sc${i}`, (H) => { H.set('SCENE', i); H.set('TEMP', k); H.set('BRIGHT', b); if (!H.v('POWER')) H.set('POWER', 1); }])),
    },
  },

  // ================================================================ エアコン：温度の輪・室温が設定へ近づく・吹き出しの風
  aircon: {
    uses: ['POWER', 'MODE', 'TEMP', 'SPEED'],
    init(S) { S.room = 26.4; S.hum = 52; S.on = 0; },
    sim(V, D, S, dt) {
      S.on = approach(S.on, V.POWER, 4, dt);
      const k = [0.6, 1, 1.5, 1.2][V.SPEED] * 0.05;          // 見せるために本物より速い（1秒で 0.05° ほど）
      if (V.POWER) {
        const tg = V.TEMP, m = V.MODE;
        if (m === 0 && S.room > tg) S.room = toward(S.room, tg, k, dt);
        else if (m === 1 && S.room < tg) S.room = toward(S.room, tg, k, dt);
        else if (m === 3) S.room = toward(S.room, tg, k, dt);
        if (m === 2) S.hum = toward(S.hum, 42, 0.15, dt);
      } else { S.room = toward(S.room, 26.4, 0.01, dt); S.hum = toward(S.hum, 52, 0.05, dt); }
    },
    key: (D, S, V) => `${Math.round(D.TEMP * 10)}|${Math.round(S.room * 10)}|${Math.round(S.hum)}|${V.POWER}|${V.MODE}|${V.SPEED}|${Math.round(S.on * 20)}`,
    svg(D, S, V) {
      const on = V.POWER, CL = ['#57c8ff', '#ff8a3d', '#3df0c8', '#d6e6ff'], MC = CL[V.MODE];
      const cx = 116, cy = 108, r = 92, a0 = -135, a1 = 135, ang = (x) => a0 + (a1 - a0) * c01((x - 16) / 14);
      let s = '';
      const aT = ang(D.TEMP), aR = ang(S.room);
      for (let i = 0; i <= 60; i++) {
        const a = a0 + 4.5 * i, between = on && ((a >= Math.min(aT, aR) && a <= Math.max(aT, aR))), [x0, y0] = pt(cx, cy, r - 2, a), [x1, y1] = pt(cx, cy, r - (i % 5 ? 12 : 19), a);
        s += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="${between ? MC : 'rgba(255,255,255,.2)'}" stroke-width="${between ? 3 : 2}" stroke-linecap="round" ${between ? `style="filter:drop-shadow(0 0 3px ${MC})"` : ''}/>`;
      }
      // 設定（白い玉）と室温（小さな三角）
      const [kx, ky] = pt(cx, cy, r - 30, aT), [rx, ry] = pt(cx, cy, r + 6, aR);
      s += `<circle cx="${f1(kx)}" cy="${f1(ky)}" r="7" fill="#fff" style="filter:drop-shadow(0 0 6px ${MC})" pointer-events="none"/>`;
      s += `<path d="M0 -6 L5 4 L-5 4z" fill="rgba(255,255,255,.75)" transform="translate(${f1(rx)} ${f1(ry)}) rotate(${f1(aR + 180)})" pointer-events="none"/>`;
      s += `<path d="${arc(cx, cy, r - 10, a0 - 3, a1 + 3)}" stroke="transparent" stroke-width="46" fill="none" data-drag="temp"/>`;
      s += `<circle cx="${cx}" cy="${cy}" r="60" fill="rgba(0,0,0,.38)" stroke="${on ? hexA(MC, 0.5) : 'rgba(255,255,255,.12)'}" data-act="power"/>`;
      if (on) {
        s += T(cx - 4, cy + 13, 44, D.TEMP.toFixed(1), { a: 'middle', w: 600 }) + T(cx + 46, cy - 12, 15, '°C', { op: 0.8 });
        const diff = Math.abs(S.room - D.TEMP), eta = Math.round(diff / ([0.6, 1, 1.5, 1.2][V.SPEED] * 0.05) / 60 * 12);
        const idle = (V.MODE === 0 && S.room <= D.TEMP) || (V.MODE === 1 && S.room >= D.TEMP) || V.MODE === 2;
        const msg = V.MODE === 2 ? `ROOM ${S.room.toFixed(1)}° · DRYING` : diff < 0.15 ? 'TARGET REACHED' : idle ? `ROOM ${S.room.toFixed(1)}° · FAN STANDBY` : `ROOM ${S.room.toFixed(1)}° · ~${Math.max(1, eta)} MIN`;
        s += T(cx, cy + 32, 10, msg, { a: 'middle', jp: true, op: 0.75 });
      } else s += T(cx, cy + 6, 20, 'OFF', { a: 'middle', jp: true, op: 0.6 }) + T(cx, cy + 26, 10, `ROOM ${S.room.toFixed(1)}° · TAP TO START`, { a: 'middle', jp: true, op: 0.55 });
      s += icon('POWER', cx, cy - 34, 15, on ? MC : 'rgba(255,255,255,.5)', 2);
      // 吹き出し口と風（モードの色）
      s += `<rect x="${cx - 54}" y="${cy + 92}" width="108" height="8" rx="4" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.2)"/>`;
      s += `<g data-c="wind" opacity="${(S.on * 0.9).toFixed(2)}" pointer-events="none">`;
      for (let i = 0; i < 5; i++) { const x = cx - 40 + i * 20; s += `<path data-c="w" d="M${x} ${cy + 102} q 6 8 0 16 q -6 8 0 16" stroke="${MC}" stroke-width="1.6" fill="none" stroke-dasharray="5 7" stroke-linecap="round"/>`; }
      s += '</g>';
      // モード
      [[SNOW, 'COOL', 'COOL'], [FLAME, 'HEAT', 'HEAT'], [DROP, 'DRY', 'DRY'], [null, 'AUTO', 'AUTO']].forEach(([d, j, e], i) => {
        const x = 240, y = 4 + i * 37, sel = V.MODE === i;
        s += `<g data-act="m${i}"><rect x="${x}" y="${y}" width="150" height="32" rx="6" fill="${sel ? hexA(CL[i], 0.22) : 'rgba(65,212,255,.05)'}" stroke="${sel ? CL[i] : 'rgba(65,212,255,.3)'}"/>`
          + (d ? pathIcon(d, x + 20, y + 16, 17, CL[i]) : T(x + 20, y + 21, 15, 'A', { a: 'middle', w: 700, fill: CL[i] }))
          + T(x + 42, y + 21, 15, j, { w: 600 }) + '</g>';
      });
      s += T(240, 172, 11, V.MODE === 2 ? `FAN · HUM ${Math.round(S.hum)}%` : 'FAN', { jp: true, op: 0.7 }) + T(390, 172, 12, ['LOW', 'MID', 'HIGH', 'AUTO'][V.SPEED], { a: 'end', jp: true });
      for (let i = 0; i < 4; i++) { const h = 12 + i * 9, x = 240 + i * 38, sel = i <= V.SPEED; s += `<rect data-c="bar" x="${x}" y="${222 - h}" width="32" height="${h}" rx="4" fill="${sel ? MC : 'rgba(255,255,255,.12)'}" opacity="${sel ? (0.5 + 0.45 * S.on).toFixed(2) : 1}"/><rect x="${x - 3}" y="178" width="38" height="48" fill="transparent" data-act="f${i}"/>`; }
      return s;
    },
    paint(root, D, S, V, t) {
      const sp = [0.6, 1, 1.5, 1.2][V.SPEED];
      $$(root, 'w').forEach((p, i) => p.setAttribute('stroke-dashoffset', f1(-(t * 26 * sp + i * 3) % 12)));
    },
    accent: (D, S, V) => V.POWER ? ['#57c8ff', '#ff8a3d', '#3df0c8', '#cfe6ff'][V.MODE] : '#8aa4b4',
    drags: { temp: (x, y, H) => { const a = clamp(Math.atan2(x - 116, -(y - 108)) * R2D, -135, 135); H.setFrac('TEMP', (a + 135) / 270); if (!H.v('POWER')) H.set('POWER', 1, false); } },
    acts: { power: (H) => H.toggle('POWER'), ...Object.fromEntries([0, 1, 2, 3].flatMap(i => [[`m${i}`, (H) => H.set('MODE', i)], [`f${i}`, (H) => H.set('SPEED', i)]])) },
  },

  // ================================================================ カーテン：窓の中のカーテンがモーターの速さで動く
  curtain: {
    uses: ['OPEN', 'SPEED'],
    tween: { OPEN: (d, v, dt, V) => toward(d, v, [12, 22, 40][V.SPEED], dt) },
    key: (D, S, V) => `${Math.round(D.OPEN * 2)}|${V.OPEN}|${V.SPEED}`,
    svg(D, S, V) {
      const o = D.OPEN / 100, x0 = 8, y0 = 8, w = 246, h = 212, half = w / 2, cw = (half - 10) * (1 - o) + 10, moving = Math.abs(D.OPEN - V.OPEN) > 0.6;
      const pk = 0.45 + 0.55 * cw / half;   // 寄せるほどひだが細かい
      let s = `<defs><linearGradient id="ddsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1f3c"/><stop offset=".55" stop-color="#2b3d68"/><stop offset="1" stop-color="#e48a58"/></linearGradient>
        <linearGradient id="ddfoldg" x1="0" x2="1"><stop offset="0" stop-color="#a88d66"/><stop offset=".35" stop-color="#ead6b0"/><stop offset=".7" stop-color="#c9b08a"/><stop offset="1" stop-color="#9c8160"/></linearGradient>
        <pattern id="ddfold" width="16" height="10" patternUnits="userSpaceOnUse" patternTransform="scale(${pk.toFixed(2)} 1)"><rect width="16" height="10" fill="url(#ddfoldg)"/></pattern>
        <radialGradient id="ddsun" cx=".78" cy=".72" r=".4"><stop offset="0" stop-color="rgba(255,190,120,.9)"/><stop offset="1" stop-color="rgba(255,190,120,0)"/></radialGradient>
        <clipPath id="ddwin"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="10"/></clipPath></defs>`;
      s += `<rect x="${x0 - 6}" y="${y0 - 6}" width="${w + 12}" height="${h + 12}" rx="14" fill="#1b1f24" stroke="rgba(255,255,255,.25)"/>`;
      s += `<g clip-path="url(#ddwin)"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="url(#ddsky)"/><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="url(#ddsun)"/>`;
      [[0, 120], [22, 90], [40, 140], [70, 70], [96, 110], [120, 60], [150, 100], [172, 80], [200, 130], [222, 95]].forEach(([bx, bh], i) => {
        s += `<rect x="${x0 + bx}" y="${y0 + h - bh}" width="${24 + (i % 3) * 4}" height="${bh}" fill="#0a1220"/>`;
        for (let k = 0; k < 5; k++) s += `<rect x="${x0 + bx + 4 + (k % 2) * 9}" y="${y0 + h - bh + 10 + k * 16}" width="4" height="5" fill="#ffd38a" opacity="${(i * 7 + k * 3) % 5 ? 0.15 : 0.85}"/>`;
      });
      s += `<g data-c="car"><rect x="-30" y="${y0 + h - 30}" width="22" height="5" rx="2" fill="#ff5a6a" opacity=".8"/></g>`;
      s += `<line x1="${x0 + half}" y1="${y0}" x2="${x0 + half}" y2="${y0 + h}" stroke="#1b1f24" stroke-width="5"/><line x1="${x0}" y1="${y0 + h * 0.45}" x2="${x0 + w}" y2="${y0 + h * 0.45}" stroke="#1b1f24" stroke-width="4"/>`;
      s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="rgba(0,0,0,${(0.35 * (1 - o)).toFixed(2)})"/>`;
      // カーテン（裾が少し揺れる）
      s += `<g data-c="cl"><rect x="${x0}" y="${y0}" width="${f1(cw)}" height="${h}" fill="url(#ddfold)" style="filter:drop-shadow(4px 0 6px rgba(0,0,0,.6))"/></g>`;
      s += `<g data-c="cr"><rect x="${f1(x0 + w - cw)}" y="${y0}" width="${f1(cw)}" height="${h}" fill="url(#ddfold)" style="filter:drop-shadow(-4px 0 6px rgba(0,0,0,.6))"/></g></g>`;
      s += `<rect x="${x0 - 8}" y="${y0 - 11}" width="${w + 16}" height="7" rx="3" fill="#8b949e"/>`;
      // 動いている時：行き先に点線
      if (moving) { const tw = (half - 10) * (1 - V.OPEN / 100) + 10; s += `<line x1="${f1(x0 + tw)}" y1="${y0 + 4}" x2="${f1(x0 + tw)}" y2="${y0 + h - 4}" stroke="#fff" stroke-dasharray="4 4" opacity=".7"/><line x1="${f1(x0 + w - tw)}" y1="${y0 + 4}" x2="${f1(x0 + w - tw)}" y2="${y0 + h - 4}" stroke="#fff" stroke-dasharray="4 4" opacity=".7"/>`; }
      s += `<rect x="${f1(x0 + cw - 4)}" y="${y0 + h / 2 - 22}" width="8" height="44" rx="4" fill="#fff" style="filter:drop-shadow(0 0 6px rgba(255,255,255,.7))"/><rect x="${f1(x0 + w - cw - 4)}" y="${y0 + h / 2 - 22}" width="8" height="44" rx="4" fill="#fff" style="filter:drop-shadow(0 0 6px rgba(255,255,255,.7))"/>`;
      s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="transparent" data-drag="open"/>`;
      s += T(392, 44, 44, `${Math.round(D.OPEN)}<tspan font-size="18">%</tspan>`, { a: 'end', w: 600 });
      s += T(392, 64, 11, moving ? `MOVING → ${V.OPEN}%` : 'SLIDE TO OPEN', { a: 'end', jp: true, op: moving ? 1 : 0.7, fill: moving ? '#f3d29b' : null });
      ['SLOW', 'STD', 'FAST'].forEach((j, i) => { s += chip(`s${i}`, 268, 80 + i * 30, 124, 26, j, V.SPEED === i, '#f3d29b'); });
      [['FULL', 100], ['HALF', 50], ['SHUT', 0]].forEach(([j, v], i) => { s += chip(`p${v}`, 268 + i * 42, 182, 38, 38, j, V.OPEN === v, '#f3d29b', { fs: 11, r: 10 }); });
      return s;
    },
    paint(root, D, S, V, t) {
      const moving = Math.abs(D.OPEN - V.OPEN) > 0.6, sw = moving ? Math.sin(t * 9) * 1.6 : Math.sin(t * 1.3) * 0.4;
      $(root, 'cl')?.setAttribute('transform', `skewX(${f1(sw)})`);
      $(root, 'cr')?.setAttribute('transform', `skewX(${f1(-sw)})`);
      $(root, 'car')?.setAttribute('transform', `translate(${f1((t * 60) % 320)} 0)`);
    },
    drags: { open: (x, y, H) => H.setFrac('OPEN', (Math.abs(x - 131) - 6) / 110) },
    acts: { s0: (H) => H.set('SPEED', 0), s1: (H) => H.set('SPEED', 1), s2: (H) => H.set('SPEED', 2), p100: (H) => H.set('OPEN', 100), p50: (H) => H.set('OPEN', 50), p0: (H) => H.set('OPEN', 0) },
  },

  // ================================================================ 扇風機：羽根は慣性で回り始め・止まる。首振り。風の粒
  fan: {
    uses: ['POWER', 'SPEED', 'SWING'],
    init(S) { S.w = 0; S.rot = 0; S.swp = 0; S.swa = 0; },
    sim(V, D, S, dt) {
      const tg = V.POWER ? 1.6 + V.SPEED * (V.local ? 0.192 : 2.4) : 0;
      S.w = approach(S.w, tg, tg > S.w ? 1.4 : 0.7, dt); S.rot += S.w * dt * R2D;
      S.swa = approach(S.swa, V.POWER && V.SWING ? 1 : 0, 1.2, dt); S.swp += dt * 0.8 * S.swa;
    },
    key: (D, S, V) => `${V.POWER}|${V.SPEED}|${V.SWING}|${Math.round(D.SPEED * 4)}`,
    svg(D, S, V) {
      const on = V.POWER, cx = 112, cy = 112, ac = '#5fffd0';
      let s = `<g data-c="head">`;
      s += `<circle data-c="blur" cx="${cx}" cy="${cy}" r="88" fill="rgba(95,255,208,.0)"/>`;
      s += `<g data-c="blades">`;
      for (let i = 0; i < 5; i++) s += `<path d="M${cx} ${cy}C${cx + 18} ${cy - 30} ${cx + 52} ${cy - 70} ${cx + 10} ${cy - 86}C${cx - 18} ${cy - 76} ${cx - 14} ${cy - 40} ${cx} ${cy}z" fill="${on ? 'rgba(95,255,208,.34)' : 'rgba(255,255,255,.12)'}" stroke="${on ? ac : 'rgba(255,255,255,.3)'}" stroke-width="1.2" transform="rotate(${i * 72} ${cx} ${cy})"/>`;
      s += `</g>`;
      for (let i = 0; i < 3; i++) s += `<circle cx="${cx}" cy="${cy}" r="${96 - i * 30}" fill="none" stroke="rgba(255,255,255,${0.24 - i * 0.05})" stroke-width="1.5"/>`;
      for (let i = 0; i < 24; i++) { const [x1, y1] = pt(cx, cy, 96, i * 15), [x0, y0] = pt(cx, cy, 30, i * 15); s += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="rgba(255,255,255,.1)"/>`; }
      s += `<circle cx="${cx}" cy="${cy}" r="24" fill="#0b1a1a" stroke="${on ? ac : 'rgba(255,255,255,.3)'}" stroke-width="2" data-act="power"/>${icon('POWER', cx, cy, 15, on ? ac : '#fff', 2)}</g>`;
      s += `<g data-c="air" pointer-events="none">${Array.from({ length: 12 }, () => `<line x1="0" y1="0" x2="0" y2="0" stroke="${ac}" stroke-width="1.5" stroke-linecap="round"/>`).join('')}</g>`;
      s += on ? T(392, 42, 44, Math.round(D.SPEED) + (V.local ? '%' : ''), { a: 'end', w: 600 }) : T(392, 40, 26, readLabel(V, 'POWER', 'OFF', v => v ? 'ON' : 'OFF'), { a: 'end', w: 700, jp: true, op: 0.8 });
      s += T(392, 62, 11, on ? 'SLIDE TO SET' : 'TAP CENTER', { a: 'end', jp: true, op: 0.7 });
      const bars = D.SPEED * (V.local ? 0.08 : 1);
      for (let i = 0; i < 8; i++) { const h = 14 + i * 9, x = 236 + i * 19.5, lit = on && i < bars - 0.01; s += `<rect x="${x}" y="${168 - h}" width="14" height="${h}" rx="3" fill="${lit ? ac : 'rgba(255,255,255,.12)'}" ${lit ? `style="filter:drop-shadow(0 0 4px ${ac})"` : ''}/>`; }
      s += T(236, 182, 9, 'LO', { jp: true, op: 0.5 }) + T(390, 182, 9, 'HI', { a: 'end', jp: true, op: 0.5 });
      s += `<rect x="228" y="70" width="166" height="104" fill="transparent" data-drag="speed"/>`;
      s += chip('swing', 236, 190, 156, 32, `SWING ${V.SWING ? 'ON' : 'OFF'}`, !!V.SWING, ac, { tx: 266, pre: icon('SWING', 254, 206, 18, V.SWING ? ac : '#cfe', 1.8), fs: 13 });
      return s;
    },
    paint(root, D, S, V, t) {
      const cx = 112, cy = 112, yaw = Math.sin(S.swp) * 32 * S.swa;
      $(root, 'blades')?.setAttribute('transform', `rotate(${f1(S.rot % 360)} ${cx} ${cy})`);
      const b = $(root, 'blur'); if (b) b.setAttribute('fill', `rgba(95,255,208,${(c01((S.w - 3) / 18) * 0.28).toFixed(3)})`);
      const k = Math.cos(yaw * D2R);
      $(root, 'head')?.setAttribute('transform', `translate(${f1(cx + Math.sin(yaw * D2R) * 10)} ${cy}) scale(${k.toFixed(3)} 1) translate(${-cx} ${-cy})`);
      const ls = $(root, 'air')?.children; if (!ls) return;
      const sp = S.w / 20;
      for (let i = 0; i < ls.length; i++) {
        const a = i * 30 + yaw + 15, life = (t * (0.6 + sp) + i * 0.37) % 1, r0 = 30 + life * 80, r1 = r0 + 6 + 14 * sp;
        const [x0, y0] = pt(cx, cy, r0, a), [x1, y1] = pt(cx, cy, r1, a);
        ls[i].setAttribute('x1', f1(x0)); ls[i].setAttribute('y1', f1(y0)); ls[i].setAttribute('x2', f1(x1)); ls[i].setAttribute('y2', f1(y1));
        ls[i].setAttribute('opacity', (c01(S.w / 6) * Math.sin(life * Math.PI) * 0.7).toFixed(2));
      }
    },
    drags: { speed: (x, y, H) => { H.setFrac('SPEED', (x - 236) / 156); if (!H.v('POWER')) H.set('POWER', 1, false); } },
    acts: { power: (H) => H.toggle('POWER'), swing: (H) => H.toggle('SWING') },
  },

  // ================================================================ テレビ：電源で画面が線から開く・チャンネルを変えると砂嵐・音量の表示
  tv: {
    uses: ['POWER', 'VOL', 'CH', 'INPUT'],
    init(S, V) { S.pw = V.POWER; S.ch = V.CH; S.chT = 9; S.vol = V.VOL; S.volT = 9; S.inp = V.INPUT; },
    sim(V, D, S, dt) {
      S.pw = toward(S.pw, V.POWER, V.POWER ? 1.8 : 3.5, dt);
      if (V.CH !== S.ch || V.INPUT !== S.inp) { S.ch = V.CH; S.inp = V.INPUT; S.chT = 0; } else S.chT += dt;
      if (V.VOL !== S.vol) { S.vol = V.VOL; S.volT = 0; } else S.volT += dt;
    },
    key: (D, S, V) => `${V.POWER}|${V.CH}|${V.INPUT}|${Math.round(D.VOL)}|${S.chT < 0.4 ? 1 : 0}`,
    svg(D, S, V) {
      const on = V.POWER, inp = ['TV', 'HDMI 1 · GAME', 'HDMI 2 · PC'][V.INPUT], hue = (V.CH * 37 + V.INPUT * 90) % 360, ac = '#b48cff', noisy = S.chT < 0.4;
      const PROG = ['NEWS 2127', 'WEATHER · D7', 'LIVE MUSIC', 'CINEMA', 'SPORTS', 'COOKING', 'ANIME', 'DOCUMENTARY', 'TRAVEL', 'QUIZ', 'SHOPPING', 'LATE RADIO'];
      let s = `<rect x="4" y="4" width="258" height="150" rx="10" fill="#050608" stroke="rgba(255,255,255,.3)" stroke-width="2"/>`;
      s += `<defs><linearGradient id="ddtv" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,28%)"/><stop offset=".55" stop-color="hsl(${(hue + 50) % 360},60%,22%)"/><stop offset="1" stop-color="hsl(${(hue + 110) % 360},55%,30%)"/></linearGradient><clipPath id="ddscr"><rect x="10" y="10" width="246" height="138" rx="6"/></clipPath></defs>`;
      s += `<g clip-path="url(#ddscr)"><g data-c="scr">`;
      if (V.INPUT === 0) {
        s += `<rect x="10" y="10" width="246" height="138" fill="url(#ddtv)"/><circle data-c="sun" cx="190" cy="60" r="30" fill="hsla(${(hue + 30) % 360},90%,70%,.45)"/><path d="M10 122 L70 84 L120 112 L180 74 L256 116 V148 H10z" fill="rgba(0,0,0,.45)"/>`;
        s += `<rect x="10" y="128" width="246" height="20" fill="rgba(0,0,0,.55)"/><g data-c="tick">${T(20, 142, 11, `${PROG[(V.CH - 1) % 12]} · D7 CLOUDY 14° · NEXT STATION 4 MIN · VISION 2127`, { jp: true })}</g>`;
      } else {
        s += `<rect x="10" y="10" width="246" height="138" fill="hsl(${hue},30%,14%)"/>`;
        for (let i = 0; i < 6; i++) s += `<rect x="${24 + i * 38}" y="40" width="30" height="40" rx="4" fill="hsla(${(hue + i * 25) % 360},60%,55%,.55)"/>`;
        s += T(24, 106, 12, V.INPUT === 1 ? 'CONSOLE · STANDBY' : 'PC · DESKTOP', { jp: true, op: 0.85 });
      }
      s += T(22, 34, 22, V.INPUT === 0 ? `CH ${String(V.CH).padStart(2, '0')}` : inp.split(' · ')[0], { w: 700, fill: '#fff' });
      if (V.INPUT === 0) s += T(22, 50, 10, PROG[(V.CH - 1) % 12], { jp: true, op: 0.85 });
      s += `<g data-c="noise" opacity="${noisy ? 1 : 0}">${Array.from({ length: 14 }, () => `<rect x="10" y="10" width="246" height="4" fill="#fff"/>`).join('')}</g>`;
      s += `<g data-c="osd" opacity="0"><rect x="70" y="60" width="126" height="38" rx="8" fill="rgba(0,0,0,.7)"/>${icon('VOL', 92, 79, 18, '#fff', 1.8)}<rect x="108" y="76" width="74" height="6" rx="3" fill="rgba(255,255,255,.25)"/><rect x="108" y="76" width="${f1(74 * D.VOL / 50)}" height="6" rx="3" fill="${ac}"/></g>`;
      s += `</g><rect data-c="beam" x="10" y="78" width="246" height="2" fill="#fff" opacity="0"/></g>`;
      s += `<g data-c="stby">${T(133, 84, 12, 'STANDBY', { a: 'middle', jp: true, op: 0.5 })}</g><circle cx="248" cy="162" r="3" fill="${on ? '#53ff9a' : '#ff4a4a'}" style="filter:drop-shadow(0 0 4px ${on ? '#53ff9a' : '#ff4a4a'})"/>`;
      s += `<rect x="4" y="4" width="258" height="150" rx="10" fill="transparent" data-act="power"/>`;
      ['TV', 'HDMI1', 'HDMI2'].forEach((c, i) => { s += chip(`i${i}`, 4 + i * 87, 172, 82, 26, c, V.INPUT === i, ac); });
      s += T(4, 220, 11, on ? (V.INPUT === 0 ? `NOW · CH ${V.CH} · ${PROG[(V.CH - 1) % 12]}` : `NOW · ${inp}`) : 'TAP SCREEN TO TURN ON', { jp: true, op: 0.6 });
      // 右：リモコン
      s += `<g data-act="chu"><rect x="276" y="4" width="54" height="46" rx="12" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.16)"/><path d="M293 32l10-10 10 10" stroke="#fff" stroke-width="2" fill="none" pointer-events="none"/></g>`;
      s += T(303, 88, 30, V.CH, { a: 'middle', w: 600 }) + T(303, 104, 9, 'CHANNEL', { a: 'middle', jp: true, op: 0.6 });
      s += `<g data-act="chd"><rect x="276" y="112" width="54" height="46" rx="12" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.16)"/><path d="M293 128l10 10 10-10" stroke="#fff" stroke-width="2" fill="none" pointer-events="none"/></g>`;
      const nv = D.VOL / 50 * 16;
      for (let i = 0; i < 16; i++) { const lit = c01(nv - i), y = 150 - i * 9.2; s += `<rect x="344" y="${f1(y)}" width="${f1(30 + i * 1.1)}" height="6" rx="2" fill="${lit > 0 ? ac : 'rgba(255,255,255,.12)'}" opacity="${lit > 0 ? (0.35 + 0.65 * lit).toFixed(2) : 1}"/>`; }
      s += `<rect x="338" y="0" width="58" height="164" fill="transparent" data-drag="vol"/>${icon('VOL', 360, 178, 16, '#cfe', 1.7)}${T(392, 183, 13, Math.round(D.VOL), { a: 'end' })}`;
      s += `<g data-act="power"><rect x="276" y="194" width="118" height="28" rx="14" fill="${on ? 'rgba(255,80,80,.18)' : 'rgba(83,255,154,.15)'}" stroke="${on ? '#ff6b6b' : '#53ff9a'}"/>${icon('POWER', 294, 208, 13, on ? '#ff6b6b' : '#53ff9a', 2)}${T(344, 212, 12, on ? 'POWER OFF' : 'POWER ON', { a: 'middle', jp: true })}</g>`;
      return s;
    },
    paint(root, D, S, V, t) {
      const p = S.pw, a = c01(p * 2.2), b = c01(p * 2.2 - 1.1);   // 先に横線が伸び、次に縦へ開く
      const scr = $(root, 'scr'); if (scr) { scr.setAttribute('transform', `translate(133 79) scale(${Math.max(0.001, a).toFixed(3)} ${Math.max(0.012, b).toFixed(3)}) translate(-133 -79)`); scr.setAttribute('opacity', p > 0.01 ? 1 : 0); }
      const beam = $(root, 'beam'); if (beam) beam.setAttribute('opacity', (p > 0.01 && b < 0.98 ? 0.9 * (1 - b) : 0).toFixed(2));
      const st = $(root, 'stby'); if (st) st.setAttribute('opacity', (1 - c01(p * 4)).toFixed(2));
      const nz = $(root, 'noise'); if (nz) { const k = S.chT < 0.4 ? 1 - S.chT / 0.4 : 0; nz.setAttribute('opacity', k.toFixed(2)); if (k > 0) for (const r of nz.children) { r.setAttribute('y', f1(10 + Math.random() * 134)); r.setAttribute('height', f1(1 + Math.random() * 6)); r.setAttribute('opacity', (Math.random() * 0.8).toFixed(2)); } }
      const osd = $(root, 'osd'); if (osd) osd.setAttribute('opacity', (S.volT < 1.4 ? 1 : c01(1 - (S.volT - 1.4) * 3)).toFixed(2));
      $(root, 'tick')?.setAttribute('transform', `translate(${f1(-((t * 30) % 300))} 0)`);
      $(root, 'sun')?.setAttribute('cy', f1(60 + Math.sin(t * 0.7) * 6));
    },
    drags: { vol: (x, y, H) => H.setFrac('VOL', (154 - y) / 150) },
    acts: { power: (H) => H.toggle('POWER'), i0: (H) => H.set('INPUT', 0), i1: (H) => H.set('INPUT', 1), i2: (H) => H.set('INPUT', 2),
      chu: (H) => { H.set('CH', H.v('CH') % 12 + 1); if (!H.v('POWER')) H.set('POWER', 1); }, chd: (H) => { H.set('CH', (H.v('CH') + 10) % 12 + 1); if (!H.v('POWER')) H.set('POWER', 1); } },
  },

  // ================================================================ 加湿器：タンク＝残りの水、輪＝いまの湿度と目標。ミストが上がる
  humid: {
    uses: ['POWER', 'LEVEL', 'MODE'],
    init(S) { S.cur = 41; S.water = 72; S.on = 0; S.mist = Array.from({ length: 14 }, (_, i) => ({ life: i / 14, x: 0, s: 1 })); },
    sim(V, D, S, dt) {
      S.on = approach(S.on, V.POWER, 2.5, dt);
      const k = [0.12, 0.22, 0.4][V.MODE];
      if (V.POWER) { S.cur = toward(S.cur, V.LEVEL, k, dt); S.water = Math.max(0, S.water - dt * 0.02 * (1 + V.MODE)); } else S.cur = toward(S.cur, 41, 0.03, dt);
    },
    key: (D, S, V) => `${Math.round(D.LEVEL * 2)}|${Math.round(S.cur * 2)}|${Math.round(S.water)}|${V.POWER}|${V.MODE}`,
    svg(D, S, V) {
      const on = V.POWER, ac = '#5ee6ff', x0 = 18, y0 = 30, w = 104, h = 188, cx = 268, cy = 100, r = 76;
      const min = V.local ? 1 : 30, max = V.local ? 100 : 70;
      const ang = (x) => -120 + 240 * c01((x - min) / (max - min)), aC = ang(S.cur), aL = ang(D.LEVEL);
      let s = `<defs><clipPath id="ddtank"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="24"/></clipPath><linearGradient id="ddwater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(94,230,255,.8)"/><stop offset="1" stop-color="rgba(20,90,160,.92)"/></linearGradient></defs>`;
      // タンク
      s += `<rect x="${x0 + 22}" y="${y0 - 16}" width="${w - 44}" height="14" rx="5" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.25)"/>`;
      s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="24" fill="rgba(255,255,255,.05)" stroke="rgba(255,255,255,.3)" stroke-width="1.5"/>`;
      s += `<g clip-path="url(#ddtank)"><path data-c="wave" d="" fill="url(#ddwater)"/><path data-c="wave2" d="" fill="rgba(160,240,255,.3)"/>${Array.from({ length: 6 }, (_, i) => `<circle data-c="bub" cx="${x0 + 16 + i * 15}" cy="0" r="${1.5 + (i % 3)}" fill="rgba(255,255,255,.55)"/>`).join('')}</g>`;
      s += `<rect x="${x0 + 10}" y="${y0 + 16}" width="8" height="${h - 44}" rx="4" fill="rgba(255,255,255,.12)" pointer-events="none"/>`;
      if (!V.local) s += T(x0 + w / 2, y0 + 30, 13, `WATER ${Math.round(S.water)}%`, { a: 'middle', w: 600, jp: true });
      s += `<g data-c="mist" pointer-events="none">${S.mist.map(() => `<circle r="8" fill="rgba(210,250,255,.0)"/>`).join('')}</g>`;
      // 湿度の輪：いま（塗り）と目標（玉）
      s += `<path d="${arc(cx, cy, r, -120, 120)}" stroke="rgba(255,255,255,.1)" stroke-width="12" fill="none" stroke-linecap="round"/>`;
      if (!V.local) s += `<path d="${arc(cx, cy, r, -120, Math.max(-119.5, aC))}" stroke="${ac}" stroke-width="12" fill="none" stroke-linecap="round" opacity="${(0.45 + 0.5 * S.on).toFixed(2)}" style="filter:drop-shadow(0 0 5px ${ac})"/>`;
      for (const i of V.local ? [1, 25, 50, 75, 100] : [30, 40, 50, 60, 70]) { const [tx, ty] = pt(cx, cy, r + 16, ang(i)); s += T(f1(tx), f1(ty + 4), 9, i, { a: 'middle', op: 0.5 }); }
      const [kx, ky] = pt(cx, cy, r, aL);
      s += `<circle cx="${f1(kx)}" cy="${f1(ky)}" r="10" fill="#fff" stroke="${ac}" stroke-width="3" pointer-events="none"/>`;
      s += `<path d="${arc(cx, cy, r, -124, 124)}" stroke="transparent" stroke-width="40" fill="none" data-drag="level"/>`;
      const readout = V.local ? V.MODE === 1 ? 'AUTO' : `${Math.round(D.LEVEL)}%` : `${Math.round(S.cur)}%`;
      s += T(cx - 4, cy + 8, 34, readout, { a: 'middle', w: 600 });
      s += T(cx, cy + 28, 11, V.local ? 'MIST LEVEL' : `NOW · TARGET ${Math.round(D.LEVEL)}%`, { a: 'middle', jp: true, op: 0.75 });
      s += `<g data-act="power"><circle cx="${cx}" cy="${cy - 34}" r="13" fill="${on ? hexA(ac, 0.25) : 'rgba(255,255,255,.06)'}" stroke="${on ? ac : 'rgba(255,255,255,.25)'}"/>${icon('POWER', cx, cy - 34, 12, on ? ac : '#fff', 2)}</g>`;
      (V.local ? ['MANUAL 50%', 'AUTO'] : ['QUIET', 'STD', 'STRONG']).forEach((j, i) => { s += chip(`m${i}`, 156 + i * 80, 192, 74, 30, j, V.MODE === i, ac); });
      if (!V.local) s += T(394, 182, 10, on ? (Math.abs(S.cur - D.LEVEL) < 0.5 ? 'HOLDING TARGET' : 'HUMIDIFYING') : 'STOPPED · TAP ○', { a: 'end', jp: true, op: 0.65 });
      return s;
    },
    paint(root, D, S, V, t, dt) {
      const x0 = 18, y0 = 30, w = 104, h = 188, fill = 0.06 + 0.88 * S.water / 100, top = y0 + h - fill * h, amp = 1.5 + S.on * (2 + V.MODE * 1.5);
      const wave = (ph, a) => { let d = `M${x0} ${y0 + h}`; for (let x = 0; x <= w; x += 6) d += `L${x0 + x} ${f1(top + Math.sin(x * 0.08 + t * 2.4 + ph) * a)}`; return d + `L${x0 + w} ${y0 + h}z`; };
      $(root, 'wave')?.setAttribute('d', wave(0, amp)); $(root, 'wave2')?.setAttribute('d', wave(2.1, amp * 0.6));
      $$(root, 'bub').forEach((b, i) => { const k = ((t * (0.22 + i * 0.05) + i * 0.17) % 1); b.setAttribute('cy', f1(y0 + h - 8 - k * (fill * h - 12))); b.setAttribute('opacity', (S.on * (1 - k)).toFixed(2)); });
      const ms = $(root, 'mist')?.children; if (!ms) return;
      S.mist.forEach((m, i) => {
        m.life += (dt || 0.016) * (0.35 + 0.15 * V.MODE) * (0.6 + (i % 4) * 0.15); if (m.life > 1) { m.life -= 1; m.x = (Math.random() - 0.5) * 30; m.s = 0.7 + Math.random() * 0.8; }
        const e = ms[i]; if (!e) return; const L = m.life;
        e.setAttribute('cx', f1(x0 + w / 2 + m.x + Math.sin(L * 6 + i) * 8 * L)); e.setAttribute('cy', f1(y0 - 16 - L * 60));
        e.setAttribute('r', f1((5 + 14 * L) * m.s)); e.setAttribute('fill', `rgba(210,250,255,${(S.on * 0.32 * Math.sin(L * Math.PI)).toFixed(3)})`);
      });
    },
    drags: { level: (x, y, H) => { const a = clamp(Math.atan2(x - 268, -(y - 100)) * R2D, -120, 120); H.setFrac('LEVEL', (a + 120) / 240); } },
    acts: { power: (H) => H.toggle('POWER'), m0: (H) => H.set('MODE', 0), m1: (H) => H.set('MODE', 1), m2: (H) => H.set('MODE', 2) },
  },

  // ================================================================ プラグ：電力の針（なめらか）・直近の線グラフ・上限を超えたら自動で切る
  plug: {
    uses: ['POWER', 'LIMIT'],
    init(S, V) { S.load = 430; S.draw = V.POWER ? S.load : 0; S.hist = Array.from({ length: 60 }, (_, i) => V.POWER ? S.load + Math.sin(i * 0.6) * 25 + Math.sin(i * 2.1) * 8 : 0); S.acc = 0; S.kwh = 1.24; S.trip = 0; S.on = V.POWER; },
    sim(V, D, S, dt, t, H) {
      S.on = approach(S.on, V.POWER, 6, dt);
      if (Math.random() < dt * 0.15) S.load = 300 + Math.random() * 450;   // 機械の負荷がときどき変わる
      const tg = V.POWER ? S.load + Math.sin(t * 1.7) * 30 + Math.sin(t * 5.3) * 10 : 0;
      S.draw = approach(S.draw, tg, V.POWER ? 3 : 9, dt);
      S.kwh += S.draw * dt / 3600 / 1000 * 60;   // 見せるために 60 倍
      S.acc += dt; if (S.acc > 0.2) { S.acc = 0; S.hist.push(S.draw); S.hist.shift(); }
      S.trip = Math.max(0, S.trip - dt);
      // Calculated model load cannot switch a physical device during a readback.
      if (!V.readings && V.POWER && S.draw > V.LIMIT + 5) { H.set('POWER', 0); S.trip = 3; }
    },
    key: (D, S, V) => `${V.POWER}|${Math.round(D.LIMIT / 5)}|${Math.round(S.on * 20)}|${S.trip > 0 ? 1 : 0}|${Math.round(S.kwh * 100)}`,
    svg(D, S, V) {
      const on = V.POWER, ac = '#b8ff5c', cx = 118, cy = 118, r = 100, aL = -90 + 180 * D.LIMIT / 1500;
      let s = `<path d="${arc(cx, cy, r, -90, 90)}" stroke="rgba(255,255,255,.1)" stroke-width="14" fill="none"/>`;
      s += `<path d="${arc(cx, cy, r, aL, 90)}" stroke="rgba(255,80,80,.4)" stroke-width="14" fill="none"/>`;
      s += `<path data-c="fill" d="" stroke="${ac}" stroke-width="14" fill="none" opacity=".75"/>`;
      for (let i = 0; i <= 15; i++) { const a = -90 + 12 * i, [x0, y0] = pt(cx, cy, r - 12, a), [x1, y1] = pt(cx, cy, r - (i % 5 ? 18 : 26), a); s += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="rgba(255,255,255,.4)"/>`; if (!(i % 5)) { const [tx, ty] = pt(cx, cy, r - 38, a); s += T(f1(tx), f1(ty + 4), 10, i * 100, { a: 'middle', op: 0.5 }); } }
      const [lx, ly] = pt(cx, cy, r, aL);
      s += `<circle cx="${f1(lx)}" cy="${f1(ly)}" r="10" fill="#ff6b6b" stroke="#fff" stroke-width="2" pointer-events="none"/>`;
      s += `<path d="${arc(cx, cy, r, -93, 93)}" stroke="transparent" stroke-width="40" fill="none" data-drag="limit"/>`;
      s += `<g data-c="needle" pointer-events="none"><path d="M${cx - 4} ${cy} L${cx} ${cy - r + 20} L${cx + 4} ${cy}z" fill="${ac}" style="filter:drop-shadow(0 0 6px ${ac})"/></g><circle cx="${cx}" cy="${cy}" r="9" fill="#0b140a" stroke="${ac}" stroke-width="2"/>`;
      s += `<text data-c="w" x="${cx}" y="${cy + 40}" font-size="28" font-weight="600" text-anchor="middle" pointer-events="none">0 W</text>`;
      s += T(cx, cy + 62, 11, S.trip > 0 ? 'OVER LIMIT · CUT OFF' : `LIMIT ${Math.round(D.LIMIT / 50) * 50}W · DRAG RED DOT`, { a: 'middle', jp: true, op: S.trip > 0 ? 1 : 0.7, fill: S.trip > 0 ? '#ff6b6b' : null });
      // 右：スイッチ（つまみが滑る）
      s += `<g data-act="power"><rect x="262" y="4" width="130" height="68" rx="20" fill="${on ? 'rgba(184,255,92,.14)' : 'rgba(255,255,255,.05)'}" stroke="${on ? ac : 'rgba(255,255,255,.2)'}" stroke-width="1.5"/>
        <g data-c="knob"><rect x="268" y="10" width="62" height="56" rx="15" fill="${mix('#3a4048', ac, S.on)}"/>${icon('POWER', 299, 38, 20, on ? '#0b140a' : '#cfd', 2.2)}</g>
        ${T(on ? 361 : 299, 43, 13, readLabel(V, 'POWER', on ? 'ON' : 'OFF', v => v ? 'ON' : 'OFF'), { a: 'middle', jp: true, w: 700, op: 0.85 })}</g>`;
      s += T(262, 96, 10, 'LAST 12 S', { jp: true, op: 0.6 });
      s += `<rect x="262" y="102" width="130" height="62" rx="8" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.1)"/><path data-c="lim" d="" stroke="rgba(255,90,90,.6)" stroke-dasharray="3 3"/><path data-c="spark" d="" stroke="${ac}" stroke-width="1.6" fill="none"/><path data-c="area" d="" fill="${hexA(ac, 0.15)}"/>`;
      s += T(392, 192, 12, `TODAY ${S.kwh.toFixed(2)} kWh`, { a: 'end', jp: true, op: 0.8 }) + T(392, 212, 12, `≈ ¥${Math.round(S.kwh * 31)}`, { a: 'end', jp: true, op: 0.8 });
      return s;
    },
    paint(root, D, S, V) {
      const cx = 118, cy = 118, r = 100, a = -90 + 180 * c01(S.draw / 1500);
      $(root, 'needle')?.setAttribute('transform', `rotate(${f1(a)} ${cx} ${cy})`);
      const fl = $(root, 'fill'); if (fl) fl.setAttribute('d', S.draw > 8 ? arc(cx, cy, r, -90, a) : '');
      const w = $(root, 'w'); if (w) w.textContent = `${Math.round(S.draw)} W`;
      $(root, 'knob')?.setAttribute('transform', `translate(${f1((1 - S.on) * 56)} 0)`);
      const x0 = 264, y0 = 104, ww = 126, hh = 58, mx = 1500, Y = (v) => f1(y0 + hh - c01(v / mx) * hh);
      let d = ''; S.hist.forEach((v, i) => { d += `${i ? 'L' : 'M'}${f1(x0 + ww * i / 59)} ${Y(v)}`; });
      $(root, 'spark')?.setAttribute('d', d); $(root, 'area')?.setAttribute('d', d + `L${x0 + ww} ${y0 + hh}L${x0} ${y0 + hh}z`);
      $(root, 'lim')?.setAttribute('d', `M${x0} ${Y(V.LIMIT)}H${x0 + ww}`);
    },
    drags: { limit: (x, y, H) => { const a = clamp(Math.atan2(x - 118, -(y - 118)) * R2D, -90, 90); H.setFrac('LIMIT', (a + 90) / 180); } },
    acts: { power: (H) => H.toggle('POWER') },
  },

  // ================================================================ ロック：押すと「動作中」（モーターが回る間）→ かんぬきが動いて色が変わる。記録が増える
  lock: {
    uses: ['LOCK'],
    init(S, V) { S.st = V.LOCK; S.lk = V.LOCK; S.busy = 0; S.spin = 0; const n = new Date(); S.log = [[new Date(n - 42 * 6e4), 1, 'AUTO'], [new Date(n - 44 * 6e4), 0, 'FINGER'], [new Date(n - 190 * 6e4), 1, 'AWAY']]; },
    sim(V, D, S, dt) {
      if (V.LOCK !== S.st && S.busy <= 0) { S.st = V.LOCK; S.busy = 0.9; }
      if (S.busy > 0) { S.busy -= dt; S.spin += dt * 540; if (S.busy <= 0) S.log.unshift([new Date(), S.st, 'PANEL']); }
      else S.lk = approach(S.lk, S.st, 9, dt);
      S.log.length = Math.min(S.log.length, 4);
    },
    key: (D, S, V) => `${S.busy > 0 ? 'b' : ''}|${Math.round(S.lk * 20)}|${S.log.length}|${S.log[0]?.[0]?.getTime()}`,
    svg(D, S, V) {
      const busy = S.busy > 0, L = S.lk, cx = 116, cy = 110, col = busy ? '#ffc44d' : mix('#ff6b5a', '#53ff9a', L);
      let s = `<g data-c="ring">`;
      for (let i = 0; i < 48; i++) { const a = i * 7.5; s += `<path d="${arc(cx, cy, 100, a + 1, a + 6)}" stroke="${col}" stroke-width="6" fill="none" opacity="${(0.2 + 0.8 * ((i % (busy ? 12 : 6)) / (busy ? 12 : 6))).toFixed(2)}"/>`; }
      s += `</g><circle cx="${cx}" cy="${cy}" r="84" fill="${hexA(col, 0.1)}" stroke="${col}" stroke-width="2" style="filter:drop-shadow(0 0 ${busy ? 18 : 12}px ${col})" data-act="lock"/>`;
      const up = (1 - L) * 14;
      s += `<g pointer-events="none" transform="translate(${cx - 30} ${cy - 48})"><path d="M14 ${f1(42 - up)}V${f1(26 - up)}a16 16 0 0 1 32 0V${f1(42 - up - (1 - L) * 8)}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
        <rect x="4" y="40" width="52" height="40" rx="10" fill="#fff"/><circle cx="30" cy="57" r="5" fill="${col}"/><rect x="28" y="59" width="4" height="10" rx="2" fill="${col}"/></g>`;
      s += T(cx, cy + 58, 15, readLabel(V, 'LOCK', busy ? (S.st ? 'LOCKING…' : 'UNLOCKING…') : (S.st ? 'LOCKED' : 'UNLOCKED'), v => v ? 'LOCKED' : 'UNLOCKED'), { a: 'middle', jp: true, w: 700, fill: col });
      s += T(cx, cy + 74, 10, readLabel(V, 'LOCK', busy ? '' : (S.st ? 'TAP TO UNLOCK' : 'TAP TO LOCK'), v => v ? 'TAP TO UNLOCK' : 'TAP TO LOCK'), { a: 'middle', jp: true, op: 0.6 });
      s += T(250, 22, 10, 'DOOR', { jp: true, op: 0.6 }) + T(250, 46, 18, 'CLOSED', { jp: true, w: 700 });
      s += T(250, 80, 10, 'LOG', { jp: true, op: 0.6 });
      S.log.forEach(([d, l, how], i) => {
        const y = 104 + i * 30, c = i ? 'rgba(255,255,255,.35)' : (l ? '#53ff9a' : '#ff6b5a');
        s += `<circle cx="256" cy="${y - 4}" r="4" fill="${c}"/>${T(268, y, 12, hhmm(d), { op: i ? 0.65 : 1 })}${T(308, y, 11, `${l ? 'LOCK' : 'OPEN'} · ${how}`, { jp: true, op: i ? 0.6 : 1 })}`;
      });
      return s;
    },
    paint(root, D, S) { $(root, 'ring')?.setAttribute('transform', `rotate(${f1(S.spin % 360)} 116 110)`); },
    accent: (D, S) => S.busy > 0 ? '#ffc44d' : (S.lk > 0.5 ? '#53ff9a' : '#ff6b5a'),
    acts: { lock: (H, S) => { if (S.busy > 0) return; H.toggle('LOCK'); } },
  },
};
