// 電車の DETAIL ピクチャインピクチャ（状態：仮・12/05 AI が書いた物。発案：あやと）
// 工房の 3D ウィンドウ（detail.js の DetailPanel）を、そのまま電車の中に小窓として出す。
//  ・地図で機器を選ぶと、手のすぐ横（画面の真ん中の側）に出る
//  ・手が窓から離れると、窓がゆっくり手のそばへ寄ってくる。手が窓の上にある間は止まる（押そうとして逃げない）
//  ・操作は工房と同じ：0.6 秒止めるかグーで押す／スライダーは 0.25 秒止めてから手を動かす／APPLY・CLOSE
// 寸法は工房と同じ cm（画面の中心が原点、画面の面が z=0）。値は wheel_map.js の val / setVal を使い、地図の小窓と同じ所へ送る。
// 使い方（train_orbit.js）：
//   const pip = new DetailPip({ scene, hud: cfg.hud, wheel, wheelMap, screen: scr });
//   pip.open('light', cursor) / pip.close() / pip.update(dt, t, cursor, eye) → 手が窓の上なら true
import { DetailPanel, DETAIL_SIZE_CM, DEPTH_CM, EYE_CM } from './detail.js';
import { FUNCTIONS, fromFrac } from './functions.js';

// scale＝大きさ（工房の 3D ウィンドウを 1 として）、gapCm＝手と窓のふちの間、followPerSec＝寄ってくる速さ
export const PIP = { scale: 0.72, gapCm: 6, followPerSec: 4, dwellSec: 0.6, sliderSec: 0.25, sendHoldSec: 0.3, openSec: 0.7 };
const PRESET = { c: 'SCENE', k: 'e', o: ['READ', 'FOCUS', 'RELAX', 'NIGHT'] };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class DetailPip {
  constructor({ scene, hud, wheel, wheelMap, screen, sfx = null, opts = {} }) {
    Object.assign(this, { wheel, wm: wheelMap, screen, sfx, o: { ...PIP, ...opts } });
    this.panel = new DetailPanel(scene, hud);
    this.id = null; this.want = false; this.p = 0; this.at = null;
    this.m = { hover: null, t: 0, follow: false, still: 0, sent: false, preset: -1 };
  }
  get isOpen() { return this.want && this.p > 0.05; }

  // 画面の上で見える窓の半分の大きさ（cm）
  half() {
    const k = 0.85 * this.o.scale * EYE_CM / (EYE_CM - 2);
    return { w: (DETAIL_SIZE_CM.w / 2 + 0.6) * k, h: (DETAIL_SIZE_CM.h / 2 + 2.4) * k };
  }
  clampToScreen(p) {
    const hs = this.half(), s = this.screen();
    p.x = clamp(p.x, -s.widthCm / 2 + hs.w, s.widthCm / 2 - hs.w);
    p.y = clamp(p.y, -s.heightCm / 2 + hs.h, s.heightCm / 2 - hs.h);
    return p;
  }

  open(id, cursor) {
    if (!FUNCTIONS[id]) return false;
    const dev = (this.wm.cfg?.devices || []).find(d => d.id === id) || { id, code: id.toUpperCase(), label: id };
    if (this.id !== id) { this.panel.setDevice(dev, FUNCTIONS[id]); if (this.p > 0.5) this.p = 0.3; }
    this.id = id; this.dev = dev; this.want = true;
    Object.assign(this.m, { hover: null, t: 0, follow: false, still: 0, sent: false });
    if (!this.at || this.p < 0.5) {   // 手の横（画面の真ん中の側）に出す
      const c = cursor || { x: 0, y: 0 }, side = c.x > 0 ? -1 : 1, hs = this.half();
      this.at = this.clampToScreen({ x: c.x + side * (hs.w + this.o.gapCm * 0.5), y: c.y, side });
    }
    this.sfx?.play?.('detail');
    return true;
  }
  close() { if (this.want) this.sfx?.play?.('back'); this.want = false; this.m.hover = null; }

  // 手が離れたら寄ってくる（gap より遠い分だけ、少しずつ）
  follow(dt, cursor) {
    const p = this.at, hs = this.half(), gap = this.o.gapCm;
    const dx = Math.max(0, Math.abs(cursor.x - p.x) - hs.w), dy = Math.max(0, Math.abs(cursor.y - p.y) - hs.h), d = Math.hypot(dx, dy);
    if (d <= gap) return;
    const k = Math.min(1, dt * this.o.followPerSec) * (d - gap) / d;
    p.x += Math.sign(cursor.x - p.x) * dx * k; p.y += Math.sign(cursor.y - p.y) * dy * k;
    this.clampToScreen(p);
  }

  // 窓の上の手。工房の wheel.js panelInput と同じ決まり（補助なし）
  input(dt, cursor, eye) {
    const m = this.m, fns = FUNCTIONS[this.id], vals = this.wheel.valsOf({ id: this.id });
    const h = this.panel.pick(eye, cursor, null);
    if (!h) { m.hover = null; m.t = 0; m.follow = false; return false; }
    if (!h.id) { m.hover = null; m.t = 0; m.follow = false; return true; }
    if (m.hover !== h.id) { m.hover = h.id; m.t = 0; m.follow = false; m.still = 0; }
    m.t += dt;
    if (cursor.click && h.kind !== 'slider') m.t = Math.max(m.t, this.o.dwellSec);   // グーならその場で押す
    if (h.kind === 'slider') {
      const f = fns[h.i];
      if (m.t >= this.o.sliderSec) {
        m.follow = true;
        const nv = fromFrac(f, (h.px - h.x0) / (h.x1 - h.x0));
        if (nv !== vals[h.i]) { this.wm.setVal(this.id, f, nv, false); m.still = 0; m.sent = false; this.sfx?.play?.('step'); } else m.still += dt;
        if (m.still >= this.o.sendHoldSec && !m.sent) { m.sent = true; this.wm.setVal(this.id, f, vals[h.i], true); }
      }
      return true;
    }
    if (m.t >= this.o.dwellSec) {
      m.t = -0.6;                      // 同じ場所で続けて押されないよう少し休む
      if (h.kind !== 'close') this.sfx?.play?.('focus');
      if (h.kind === 'toggle') this.wm.setVal(this.id, fns[h.i], vals[h.i] ? 0 : 1, true);
      else if (h.kind === 'opt') this.wm.setVal(this.id, fns[h.i], h.j, true);
      else if (h.kind === 'preset') { m.preset = h.j; this.wheel.onSend?.(this.dev, PRESET, h.j); }
      else if (h.kind === 'close') this.close();
      else if (h.kind === 'apply') {
        const main = fns.find(f => f.main && f.k !== 'd') || fns.find(f => f.k !== 'd');
        if (main) this.wm.setVal(this.id, main, vals[fns.indexOf(main)], true);
      }
    }
    return true;
  }

  // 毎コマ。cursor（cm）・eye（cm）。手が窓の上にあれば true（ホイールと地図には手を渡さない）
  update(dt, t, cursor, eye) {
    this.p = clamp(this.p + (this.want ? 1 : -1) * dt / this.o.openSec, 0, 1);
    let on = false;
    if (this.want && this.p > 0.95 && cursor) {
      on = this.input(dt, cursor, eye);
      if (!on) this.follow(dt, cursor);
    }
    if (!this.id || !this.at) { this.panel.update(dt, t, { p: 0 }); return on; }
    const m = this.m, vals = this.wheel.valsOf({ id: this.id });
    this.panel.update(dt, t, {
      p: this.p, vals, hover: m.hover, preset: m.preset,
      hp: m.follow ? 0 : clamp(m.t / (m.hover?.startsWith('slider') ? this.o.sliderSec : this.o.dwellSec), 0, 1),
      pip: true, x: this.at.x, y: this.at.y, scale: this.o.scale, side: this.at.side,
    });
    return on;
  }
}
