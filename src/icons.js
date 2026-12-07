// VISION のアイコン（24×24 の線画）と、Canvas に文字・アイコンを描いて three.js の板に貼る道具。
// 線の太さをそろえた自作のアイコン。Path2D に SVG の path をそのまま渡して描く。
import * as THREE from 'three';

export const ICON = {
  LIGHT: ['M12 2.6a6.4 6.4 0 0 0-4 11.4c.9.8 1.4 1.7 1.4 2.8h5.2c0-1.1.5-2 1.4-2.8A6.4 6.4 0 0 0 12 2.6z', 'M9.6 19.2h4.8M10.6 21.6h2.8', 'M10 12.4l2-2.2 2 2.2M12 10.2V16.6'],
  PLUG: ['M9 2.4v4.4M15 2.4v4.4', 'M5.8 6.8h12.4v3.6a6.2 6.2 0 0 1-12.4 0z', 'M12 16.6v5', 'M12.8 8.6l-1.8 2.6h2l-1.8 2.6'],
  CURTAIN: ['M2.4 3.2h19.2', 'M3.8 3.2V21h4.6C7 16.4 7.2 9.4 10.6 3.2', 'M20.2 3.2V21h-4.6c1.4-4.6 1.2-11.6-2.2-17.8', 'M6.2 6v12.4M17.8 6v12.4'],
  FAN: ['M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z', 'M13.6 12a1.6 1.6 0 1 1-3.2 0a1.6 1.6 0 1 1 3.2 0z', 'M12 10.4c-.4-2.8.6-5.2 2.8-5.6 2-.3 2.6 2 1.2 3.2-1.1 1-2.4 1.5-4 2.4', 'M13.4 12.8c2.6 1 4.3 3 3.4 5-.7 1.8-3 1.3-3.3-.6-.2-1.5 0-2.8-.1-4.4', 'M10.6 12.8c-2.2 1.8-4.8 2.2-6.1.5-1.1-1.5.5-3.1 2.2-2.5 1.4.5 2.5 1.2 3.9 2'],
  AIR: ['M3.6 4.4h16.8a1.6 1.6 0 0 1 1.6 1.6v5a1.6 1.6 0 0 1-1.6 1.6H3.6A1.6 1.6 0 0 1 2 11V6a1.6 1.6 0 0 1 1.6-1.6z', 'M5.4 9.6h13.2', 'M17.6 6.8h1', 'M8 15c1 1.1 1 2.4 0 3.5s-1 2.4 0 3.1M12 15c1 1.1 1 2.4 0 3.5s-1 2.4 0 3.1M16 15c1 1.1 1 2.4 0 3.5s-1 2.4 0 3.1'],
  TV: ['M3.6 4h16.8A1.6 1.6 0 0 1 22 5.6v10A1.6 1.6 0 0 1 20.4 17.2H3.6A1.6 1.6 0 0 1 2 15.6v-10A1.6 1.6 0 0 1 3.6 4z', 'M8.4 21h7.2M12 17.2V21', 'M10.4 8v5.2l4.4-2.6z'],
  HUMID: ['M12 2.4c-3 4-5.8 7.2-5.8 11.2a5.8 5.8 0 0 0 11.6 0c0-4-2.8-7.2-5.8-11.2z', 'M9.2 14a2.9 2.9 0 0 0 2.8 2.9', 'M19.4 4.6c.7.8.7 1.7 0 2.5M21.6 3.4c1.3 1.5 1.3 3.4 0 4.9'],
  LOCK: ['M6 10.4h12a1.6 1.6 0 0 1 1.6 1.6v7.8A1.6 1.6 0 0 1 18 21.4H6a1.6 1.6 0 0 1-1.6-1.6V12A1.6 1.6 0 0 1 6 10.4z', 'M7.8 10.4V7.2a4.2 4.2 0 0 1 8.4 0v3.2', 'M13.3 14.6a1.3 1.3 0 1 1-2.6 0a1.3 1.3 0 1 1 2.6 0zM12 15.9v2.4'],
  DETAIL: ['M12 2.6 20.4 7.4v9.2L12 21.4 3.6 16.6V7.4z', 'M3.6 7.4 12 12.2l8.4-4.8M12 12.2v9.2'],
  POWER: ['M12 2.6v8.6', 'M6.6 5.8a8 8 0 1 0 10.8 0'],
  BRIGHT: ['M16.2 12a4.2 4.2 0 1 1-8.4 0a4.2 4.2 0 1 1 8.4 0z', 'M12 1.6v2.6M12 19.8v2.6M1.6 12h2.6M19.8 12h2.6M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8'],
  TEMP: ['M14 14.4V4.6a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z', 'M12 8v8'],
  SCENE: ['M4 3h5.6a1 1 0 0 1 1 1v5.6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14.4 3H20a1 1 0 0 1 1 1v5.6a1 1 0 0 1-1 1h-5.6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM4 13.4h5.6a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5.6a1 1 0 0 1 1-1zM14.4 13.4H20a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1h-5.6a1 1 0 0 1-1-1v-5.6a1 1 0 0 1 1-1z'],
  TIMER: ['M20.2 13.2a8.2 8.2 0 1 1-16.4 0a8.2 8.2 0 1 1 16.4 0z', 'M12 13.2V8.4M12 13.2l3.2 2', 'M9.6 2.4h4.8'],
  AUTO: ['M14.6 6a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 1 1 5.2 0z', 'M7 21v-4.6a5 5 0 0 1 10 0V21', 'M3 9.6a10 10 0 0 0 0 4.8M21 9.6a10 10 0 0 1 0 4.8'],
  OPEN: ['M3 3h18', 'M5 3v18M19 3v18', 'M9 12h6M12 9l3 3-3 3'],
  SPEED: ['M3.5 17a9 9 0 1 1 17 0', 'M12 17l4.5-6'],
  SWING: ['M4 12a8 8 0 0 1 16 0', 'M4 12l-2-2.5M4 12l2.5-1.8M20 12l2-2.5M20 12l-2.5-1.8'],
  MODE: ['M12 2.6v18.8M3.8 7.3l16.4 9.4M3.8 16.7l16.4-9.4'],
  VOL: ['M3 9h4l5-4v14l-5-4H3z', 'M16 8.5a5 5 0 0 1 0 7M18.8 6a8.6 8.6 0 0 1 0 12'],
  CH: ['M4 7h16M4 12h16M4 17h10'],
  INPUT: ['M10 7l5 5-5 5', 'M3 12h12', 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4'],
  LEVEL: ['M4 20h16', 'M6 20V13M10 20V9M14 20V11M18 20V5'],
  DELAY: ['M20.2 12a8.2 8.2 0 1 1-16.4 0a8.2 8.2 0 1 1 16.4 0z', 'M12 7.5V12h3.5'],
  LIMIT: ['M13 2 4 14h7l-1 8 9-12h-7z'],
  SCHED: ['M4 5h16v15H4z', 'M4 9.5h16M8.5 3v4M15.5 3v4'],
};

// 線の中を薄く塗る部分（ICON の何番目の path か）。機器のアイコンだけ
export const FILL = { LIGHT: [0], PLUG: [1], CURTAIN: [1, 2], FAN: [2, 3, 4], AIR: [0], TV: [0], HUMID: [0], LOCK: [0] };

// アイコンを描く（x,y＝中心、size＝px、fill＝中を塗る濃さ 0〜1）
export function drawIcon(ctx, name, x, y, size, color, lw = 1.7, fill = 0) {
  const paths = ICON[name] || ICON.DETAIL;
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color; ctx.lineWidth = lw * 24 / size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (fill > 0) { ctx.save(); ctx.globalAlpha *= fill; ctx.fillStyle = color; for (const k of FILL[name] || []) ctx.fill(new Path2D(paths[k])); ctx.restore(); }
  for (const d of paths) ctx.stroke(new Path2D(d));
  ctx.restore();
}

export const FONT = { label: "600 {s}px Rajdhani, 'Segoe UI', sans-serif", mono: "{s}px 'Share Tech Mono', Consolas, monospace" };
export const font = (k, s) => FONT[k].replace('{s}', s);

// Canvas を貼った板（加算合成の光る板）。draw(ctx, w, h) で描き直す。
export class CanvasPlane {
  constructor(wUnits, hUnits, pxPerUnit, opt = {}) {
    this.cw = Math.round(wUnits * pxPerUnit); this.ch = Math.round(hUnits * pxPerUnit);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.cw; this.canvas.height = this.ch;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false,
      blending: opt.normal ? THREE.NormalBlending : THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 1 });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wUnits, hUnits), this.mat);
    this.mesh.renderOrder = opt.order ?? 10;
    this.key = null;
  }
  // key が前回と同じなら描き直さない
  draw(key, fn) {
    if (key === this.key) return;
    this.key = key;
    const c = this.ctx; c.clearRect(0, 0, this.cw, this.ch);
    fn(c, this.cw, this.ch);
    this.tex.needsUpdate = true;
  }
}

// 文字を光らせて描く（二度描きで芯とにじみ）
export function glowText(ctx, text, x, y, f, color, glow, align = 'center', spacing = 0) {
  ctx.save();
  ctx.font = f; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (spacing) ctx.letterSpacing = spacing + 'px';
  ctx.shadowColor = glow; ctx.shadowBlur = 14; ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.shadowBlur = 0; ctx.fillText(text, x, y);
  ctx.restore();
}
