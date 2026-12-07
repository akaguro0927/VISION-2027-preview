// 音楽ユニット MV-07 の画面の中の「紙細工の劇場」の場面（曲ごとに 1 つ）。
//   1 場面＝{ fog, layers }。layers は奥から手前へ並ぶ紙の板。板はどれも横長 2:1 の絵で、奥ほど大きく置く（music3d.js の buildScene）。
//   紙らしさ：塗った紙に、上は明るく下は暗い陰影・紙の繊維の粒・上の切り口の明るい縁。板の後ろには柔らかい影（music3d.js が作る）。
//   奥行き：奥の板ほど空の色に霞ませ（fog）、いちばん奥はわずかにぼかす（写真の被写界深度のように）。
//   光る板（add）：日の輪・ネオンのにじみ・窓の灯り・灯台の光など。足し算で重ねる（影も霞みも付けない）。
//   動き（a）：sx 横に流れる・sy 縦に流れる・bob 上下に揺れる・sway 根元を軸に揺れる・blink またたく・move 横切る（小さな板）
//              orbit 楕円を回る・spin 少し傾き揺れる・rot 回り続ける・flap 羽ばたく・ripple 波紋・pulse 明るさが脈打つ・flash 稲妻のように光る
// 絵はすべてその場で描く（実在の作品・写真は使わない）。
const TAU = Math.PI * 2;
const SS = 2;   // 描く細かさ（板は 2 倍の画素で描く。絵の中の寸法は 1024×512 のまま）
const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// 紙の繊維の粒（細かい点と、ところどころの繊維の筋）
let GRAIN = null;
function grain() {
  if (GRAIN) return GRAIN;
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), R = rng(5);
  const id = g.createImageData(512, 512);
  for (let i = 0; i < id.data.length; i += 4) { const v = 200 + (R() - 0.5) * 70; id.data[i] = v; id.data[i + 1] = v * 0.98; id.data[i + 2] = v * 0.94; id.data[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  g.strokeStyle = 'rgba(120,100,80,.12)'; g.lineWidth = 1;
  for (let k = 0; k < 500; k++) { const x = R() * 512, y = R() * 512, a = R() * TAU, l = 6 + R() * 18; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  return (GRAIN = c);
}
// 板を 1 枚描く。draw(g, w, h) で形を塗ったあと、紙の陰影・粒・切り口の縁を足す
function sheet(draw, w0 = 1024, h0 = 512, { edge = 0.5, grainK = 1, shade = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = w0 * SS; c.height = h0 * SS; const g = c.getContext('2d');
  g.scale(SS, SS); draw(g, w0, h0); g.setTransform(1, 0, 0, 1, 0, 0);
  const w = c.width, h = c.height;
  if (shade > 0) {
    g.save(); g.globalCompositeOperation = 'source-atop';
    const sg = g.createLinearGradient(0, 0, 0, h); sg.addColorStop(0, `rgba(255,248,230,${0.1 * shade})`); sg.addColorStop(0.55, 'rgba(0,0,0,0)'); sg.addColorStop(1, `rgba(20,10,0,${0.28 * shade})`);
    g.fillStyle = sg; g.fillRect(0, 0, w, h); g.restore();
  }
  if (grainK > 0) {
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; const tg = tmp.getContext('2d');
    tg.fillStyle = tg.createPattern(grain(), 'repeat'); tg.fillRect(0, 0, w, h);
    tg.globalCompositeOperation = 'destination-in'; tg.drawImage(c, 0, 0);
    g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.55 * grainK; g.drawImage(tmp, 0, 0); g.restore();
  }
  if (edge > 0) {
    const e = document.createElement('canvas'); e.width = w; e.height = h; const eg = e.getContext('2d');
    eg.drawImage(c, 0, 0); eg.globalCompositeOperation = 'destination-out'; eg.drawImage(c, 0, 3 * SS);
    eg.globalCompositeOperation = 'source-in'; eg.fillStyle = `rgba(255,250,235,${edge})`; eg.fillRect(0, 0, w, h);
    g.drawImage(e, 0, 0);
  }
  return c;
}
// 光る板（足し算で重ねる）
function glow(draw, w = 1024, h = 512) { const c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS; const g = c.getContext('2d'); g.scale(SS, SS); draw(g, w, h); g.setTransform(1, 0, 0, 1, 0, 0); return c; }
const halo = (g, x, y, r, col, a = 1) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col.replace('A', a)); rg.addColorStop(1, col.replace('A', 0)); g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); };
const grad = (g, h, stops) => { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([p, c]) => gr.addColorStop(p, c)); return gr; };
function waveBand(g, w, h, top, amp, k, col, ph = 0) {
  g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += 4) g.lineTo(x, top + Math.sin(x / w * TAU * k + ph) * amp + Math.sin(x / w * TAU * k * 3 + ph * 2) * amp * 0.25);
  g.lineTo(w, h); g.closePath(); g.fill();
}
function crest(g, w, top, amp, k, ph, col = 'rgba(255,255,255,.9)', lw = 3) {
  g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round';
  for (let x = 0; x < w; x += 3) { const s = Math.sin(x / w * TAU * k + ph); if (s > 0.5) { const y = top + s * amp + Math.sin(x / w * TAU * k * 3 + ph * 2) * amp * 0.25; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y + 0.5); g.stroke(); } }
}
function cloud(g, x, y, s, col, shade) {
  const blobs = [[0, 0, 1], [0.9, -0.3, 0.85], [1.75, 0.05, 0.75], [-0.85, 0.12, 0.7], [0.5, 0.38, 0.9], [1.2, 0.35, 0.7]];
  g.fillStyle = shade; blobs.forEach(([bx, by, r]) => { g.beginPath(); g.arc(x + bx * s, y + by * s + s * 0.16, r * s, 0, TAU); g.fill(); });
  g.fillStyle = col; blobs.forEach(([bx, by, r]) => { g.beginPath(); g.arc(x + bx * s, y + by * s, r * s, 0, TAU); g.fill(); });
}
function skyline(g, w, h, base, R, { minW = 30, maxW = 90, minH = 0.15, maxH = 0.6, col, win, winP = 0.3, roofs = true }) {
  let x = -10;
  while (x < w) {
    const bw = minW + R() * (maxW - minW), bh = h * (minH + R() * (maxH - minH));
    g.fillStyle = col; g.fillRect(x, base - bh, bw, bh);
    if (roofs && R() < 0.35) { g.fillRect(x + bw * 0.35, base - bh - 20, 3, 20); g.fillRect(x + bw * 0.2, base - bh - 6, bw * 0.3, 6); }
    if (roofs && R() < 0.2) { g.beginPath(); g.moveTo(x, base - bh); g.lineTo(x + bw / 2, base - bh - bw * 0.35); g.lineTo(x + bw, base - bh); g.fill(); }
    if (win) { g.fillStyle = win; for (let wy = base - bh + 8; wy < base - 6; wy += 9) for (let wx = x + 5; wx < x + bw - 6; wx += 8) if (R() < winP) g.fillRect(wx, wy, 4, 5); }
    x += bw + 2;
  }
}
function sprite(draw, w = 128, h = 128) { const c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS; const g = c.getContext('2d'); g.scale(SS, SS); draw(g, w, h); g.setTransform(1, 0, 0, 1, 0, 0); return c; }
function gull(col = '#3a4a5a') { return sprite((g) => { g.strokeStyle = col; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(10, 55); g.quadraticCurveTo(38, 30, 64, 62); g.quadraticCurveTo(90, 30, 118, 55); g.stroke(); }); }

// ---- 場面 ----
//   layer：{ c, z, a?, w?, h?, x?, y?, add? }  w,h は板の大きさ（場面の幅を 1 とした割合。省略で 1 × 0.5）
const SCENES = [
  // 0 Neon Drizzle：雨のネオン街（奥へ続く通り・ネオンのにじみ・車の光の筋・水たまり）
  () => { const R = rng(11); return { fog: '#3a1040', layers: [
    { z: -175, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0, '#0e0418'], [0.55, '#34093a'], [1, '#7a1a58']]); g.fillRect(0, 0, w, h); halo(g, w * 0.5, h * 0.75, 380, 'rgba(255,60,160,A)', 0.35); }, 1024, 512, { edge: 0, grainK: 0.5 }) },
    { z: -150, c: sheet((g, w, h) => skyline(g, w, h, h * 0.88, R, { col: '#2a1236', win: 'rgba(255,140,210,.55)', winP: 0.16, maxH: 0.72 })) },
    { z: -125, c: sheet((g, w, h) => skyline(g, w, h, h * 0.92, R, { minW: 50, maxW: 120, minH: 0.3, maxH: 0.8, col: '#1e0e28', win: 'rgba(120,230,255,.65)', winP: 0.2 })) },
    { z: -120, add: true, a: { blink: 1.6 }, c: glow((g, w, h) => { const cols = ['255,61,154', '58,230,255', '255,207,58', '154,107,255']; for (let i = 0; i < 10; i++) { const x = 30 + i * 100 + R() * 40, y = h * (0.2 + R() * 0.45), c = cols[i % 4]; halo(g, x, y, 70, `rgba(${c},A)`, 0.5); g.fillStyle = `rgb(${c})`; if (i % 2) g.fillRect(x - 6, y - 40, 12, 80 + R() * 40); else g.fillRect(x - 35, y - 7, 70, 14); } }) },
    { z: -90, c: sheet((g, w, h) => { g.fillStyle = '#140a1c'; g.fillRect(0, h * 0.12, 210, h); g.fillRect(w - 230, h * 0.05, 230, h); g.fillStyle = '#1c0f26'; for (let y = h * 0.2; y < h; y += 40) { g.fillRect(170, y, 50, 6); g.fillRect(w - 250, y + 10, 50, 6); } }) },
    { z: -88, add: true, a: { blink: 2.6, ph: 1 }, c: glow((g, w, h) => { halo(g, 120, h * 0.32, 110, 'rgba(255,61,154,A)', 0.55); g.fillStyle = '#ff3d9a'; g.font = 'bold 54px sans-serif'; g.fillText('BAR', 70, h * 0.35); halo(g, w - 120, h * 0.3, 120, 'rgba(58,230,255,A)', 0.55); g.fillStyle = '#3ae6ff'; g.fillRect(w - 128, h * 0.12, 16, 150); }) },
    { z: -60, c: sheet((g, w, h) => { g.fillStyle = '#0b0610'; g.fillRect(0, h * 0.8, w, h); g.fillStyle = '#16101e'; g.fillRect(0, h * 0.78, w, 10); }) },
    { z: -58, add: true, a: { move: 0.11 }, w: 0.25, h: 0.03, y: -0.17, c: glow((g, w, h) => { const lg = g.createLinearGradient(0, 0, w, 0); lg.addColorStop(0, 'rgba(255,40,40,0)'); lg.addColorStop(1, 'rgba(255,60,60,.95)'); g.fillStyle = lg; g.fillRect(0, h * 0.35, w, h * 0.3); }, 512, 32) },
    { z: -57, add: true, a: { move: -0.15 }, w: 0.3, h: 0.03, y: -0.19, c: glow((g, w, h) => { const lg = g.createLinearGradient(0, 0, w, 0); lg.addColorStop(0, 'rgba(255,250,220,.95)'); lg.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = lg; g.fillRect(0, h * 0.35, w, h * 0.3); }, 512, 32) },
    { z: -45, add: true, a: { pulse: 0.8 }, c: glow((g, w, h) => { for (let i = 0; i < 9; i++) { const x = R() * w, c = ['255,61,154', '58,230,255', '255,207,58'][i % 3]; const gr = g.createLinearGradient(0, h * 0.84, 0, h); gr.addColorStop(0, `rgba(${c},.5)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x, h * 0.84, 20 + R() * 50, h * 0.16); } }) },
    { z: -50, a: { sy: 0.9 }, c: glow((g, w, h) => { g.strokeStyle = 'rgba(210,225,255,.4)'; g.lineWidth = 1.5; for (let i = 0; i < 300; i++) { const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y + 26); g.stroke(); } }) },
    { z: -24, a: { sy: 1.7 }, c: glow((g, w, h) => { g.strokeStyle = 'rgba(225,238,255,.6)'; g.lineWidth = 2.2; for (let i = 0; i < 110; i++) { const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5, y + 42); g.stroke(); } }) },
  ] }; },
  // 1 2127 Morning：朝の海辺（さざ波・砂浜・灯台・帆船・水のきらめき）
  () => { const R = rng(21); return { fog: '#cfe6f6', layers: [
    { z: -178, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0, '#6fb6f2'], [0.5, '#b6dcf8'], [0.8, '#ffdcb6'], [1, '#ffc798']]); g.fillRect(0, 0, w, h); }, 1024, 512, { edge: 0, grainK: 0.5 }) },
    { z: -172, add: true, a: { pulse: 0.12 }, c: glow((g, w, h) => { halo(g, w * 0.6, h * 0.6, 260, 'rgba(255,236,190,A)', 0.9); g.fillStyle = 'rgba(255,250,230,1)'; g.beginPath(); g.arc(w * 0.6, h * 0.6, 46, 0, TAU); g.fill(); }) },
    { z: -170, add: true, a: { rot: 0.02 }, w: 0.9, h: 0.9, x: 0.1, y: -0.05, c: glow((g, w, h) => { g.translate(w / 2, h / 2); for (let k = 0; k < 18; k++) { g.rotate(TAU / 18); const lg = g.createLinearGradient(0, 0, w / 2, 0); lg.addColorStop(0, 'rgba(255,240,200,.16)'); lg.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.lineTo(w / 2, -18); g.lineTo(w / 2, 18); g.fill(); } }, 512, 512) },
    { z: -150, a: { sx: 0.006 }, c: sheet((g, w, h) => { for (let i = 0; i < 6; i++) { const x = (i + 0.3) * w / 6 + R() * 50, y = h * (0.12 + R() * 0.25), s = 22 + R() * 20; cloud(g, x, y, s, '#ffffff', '#c9dff2'); if (x + s * 3 > w) cloud(g, x - w, y, s, '#ffffff', '#c9dff2'); } }) },
    { z: -135, c: sheet((g, w, h) => { g.fillStyle = '#7aa2c2'; g.beginPath(); g.moveTo(0, h * 0.62); g.quadraticCurveTo(w * 0.12, h * 0.46, w * 0.26, h * 0.62); g.closePath(); g.fill(); g.fillStyle = '#6a8fae'; g.beginPath(); g.moveTo(w * 0.7, h * 0.62); g.quadraticCurveTo(w * 0.86, h * 0.4, w, h * 0.5); g.lineTo(w, h * 0.62); g.closePath(); g.fill();
        g.fillStyle = '#f2efe6'; g.fillRect(w * 0.88, h * 0.3, 18, h * 0.16); g.fillStyle = '#c23a3a'; for (let k = 0; k < 3; k++) g.fillRect(w * 0.88, h * 0.32 + k * 22, 18, 9); g.fillStyle = '#3a4a5a'; g.fillRect(w * 0.88 - 4, h * 0.29, 26, 6); }) },
    { z: -134, add: true, a: { rot: 0.5 }, w: 0.5, h: 0.5, x: 0.385, y: 0.06, c: glow((g, w, h) => { g.translate(w / 2, h / 2); const lg = g.createLinearGradient(0, 0, w / 2, 0); lg.addColorStop(0, 'rgba(255,250,210,.7)'); lg.addColorStop(1, 'rgba(255,250,210,0)'); g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.lineTo(w / 2, -26); g.lineTo(w / 2, 26); g.fill(); halo(g, 0, 0, 22, 'rgba(255,250,220,A)', 1); }, 512, 512) },
    { z: -118, a: { sx: 0.012, bob: 0.25, f: 0.5 }, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.62, 4, 6, '#2b6fae'); crest(g, w, h * 0.62, 4, 6, 0, 'rgba(255,255,255,.55)', 2); }) },
    { z: -110, w: 0.07, h: 0.09, x: 0.12, y: 0.075, a: { bob: 0.5, f: 0.4, spin: 0.15, move: 0.008 }, c: sheet((g, w, h) => { g.fillStyle = '#f6f2e8'; g.beginPath(); g.moveTo(w * 0.52, h * 0.06); g.lineTo(w * 0.52, h * 0.7); g.lineTo(w * 0.1, h * 0.7); g.fill(); g.fillStyle = '#ffd7a8'; g.beginPath(); g.moveTo(w * 0.56, h * 0.18); g.lineTo(w * 0.56, h * 0.7); g.lineTo(w * 0.86, h * 0.7); g.fill(); g.fillStyle = '#7a4a2a'; g.beginPath(); g.moveTo(w * 0.04, h * 0.74); g.lineTo(w * 0.96, h * 0.74); g.lineTo(w * 0.8, h * 0.92); g.lineTo(w * 0.2, h * 0.92); g.fill(); }, 256, 320) },
    { z: -96, a: { sx: -0.016, bob: 0.35, f: 0.6 }, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.67, 6, 5, '#2a83c2', 1); crest(g, w, h * 0.67, 6, 5, 1); }) },
    { z: -94, add: true, a: { sx: 0.02, blink: 1.7 }, c: glow((g, w, h) => { g.fillStyle = 'rgba(255,255,240,.9)'; for (let i = 0; i < 90; i++) { const x = R() * w, y = h * (0.66 + R() * 0.1); g.fillRect(x, y, 6 + R() * 10, 2); } }) },
    { z: -78, a: { sx: 0.022, bob: 0.45, f: 0.7 }, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.73, 8, 4, '#33a0cc', 2); crest(g, w, h * 0.73, 8, 4, 2); }) },
    { z: -62, a: { sx: -0.028, bob: 0.55, f: 0.8 }, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.79, 10, 3, '#4ac0d6', 3); crest(g, w, h * 0.79, 10, 3, 3, 'rgba(255,255,255,.95)', 4); }) },
    { z: -50, a: { bob: 2.4, f: 0.33 }, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.85, 7, 2, 'rgba(244,252,255,.95)', 0.5); waveBand(g, w, h, h * 0.88, 6, 2, '#8fe0e0', 0.9); g.fillStyle = 'rgba(255,255,255,.9)'; for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(R() * w, h * (0.855 + R() * 0.03), 1.5 + R() * 3, 0, TAU); g.fill(); } }) },
    { z: -38, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.9, 9, 1.5, '#f0d4a0', 0.2); g.fillStyle = '#ddbb82'; for (let i = 0; i < 60; i++) { g.beginPath(); g.arc(R() * w, h * (0.93 + R() * 0.07), 1.5 + R() * 2, 0, TAU); g.fill(); }
        g.fillStyle = '#ff8c6a'; for (let i = 0; i < 4; i++) { const x = 100 + R() * 800, y = h * 0.955; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 4 : 10, a = k / 10 * TAU; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); }
        g.fillStyle = '#fff4e6'; for (let i = 0; i < 5; i++) { const x = 60 + R() * 900, y = h * 0.97; g.beginPath(); g.ellipse(x, y, 8, 5, 0.4, 0, TAU); g.fill(); } }) },
    { z: -30, w: 0.3, h: 0.6, x: 0.38, y: -0.02, a: { sway: 0.035, f: 0.6 }, c: sheet((g, w, h) => { g.fillStyle = '#6a4428'; g.beginPath(); g.moveTo(w * 0.48, h); g.quadraticCurveTo(w * 0.42, h * 0.5, w * 0.55, h * 0.18); g.lineTo(w * 0.6, h * 0.2); g.quadraticCurveTo(w * 0.5, h * 0.5, w * 0.56, h); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (let y = h * 0.25; y < h; y += 14) { g.beginPath(); g.moveTo(w * 0.46, y); g.lineTo(w * 0.58, y - 4); g.stroke(); }
        g.fillStyle = '#1f7a4a'; for (let i = 0; i < 8; i++) { const a = -Math.PI * 0.98 + i * 0.29; g.beginPath(); g.moveTo(w * 0.57, h * 0.19); g.quadraticCurveTo(w * 0.57 + Math.cos(a) * w * 0.3, h * 0.19 + Math.sin(a) * h * 0.1 - 20, w * 0.57 + Math.cos(a) * w * 0.45, h * 0.19 + Math.sin(a + 0.5) * h * 0.12 + 30); g.quadraticCurveTo(w * 0.57 + Math.cos(a) * w * 0.25, h * 0.19 + 10, w * 0.57, h * 0.21); g.fill(); } }, 512, 512) },
    { z: -100, w: 0.05, h: 0.05, y: 0.13, a: { move: 0.035, flap: 7 }, c: gull() },
    { z: -122, w: 0.035, h: 0.035, y: 0.19, a: { move: -0.025, flap: 6, ph: 2 }, c: gull('#4a5a6a') },
    { z: -140, w: 0.028, h: 0.028, y: 0.16, a: { move: 0.02, flap: 6.5, ph: 5 }, c: gull('#5a6a7a') },
  ] }; },
  // 2 Workbench Hum：夕暮れの砂丘（大きな夕日・隊商の影・砂の舞い・かげろう）
  () => { const R = rng(31); return { fog: '#d06a4a', layers: [
    { z: -178, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0, '#24093a'], [0.4, '#a2304a'], [0.72, '#ff8a3c'], [1, '#ffd27a']]); g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.6)'; for (let i = 0; i < 40; i++) g.fillRect(R() * w, R() * h * 0.3, 2, 2); }, 1024, 512, { edge: 0, grainK: 0.5 }) },
    { z: -165, add: true, a: { pulse: 0.15 }, c: glow((g, w, h) => halo(g, w * 0.5, h * 0.64, 360, 'rgba(255,170,80,A)', 0.8)) },
    { z: -160, a: { bob: 0.6, f: 0.15 }, c: sheet((g, w, h) => { const sx = w * 0.5, sy = h * 0.64, r = 120; g.fillStyle = grad(g, h, [[0.35, '#fff2a8'], [0.8, '#ff8a3a']]); g.beginPath(); g.arc(sx, sy, r, 0, TAU); g.fill(); g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 7; k++) g.fillRect(sx - r, sy + 6 + k * 16, r * 2, 3 + k * 2); }, 1024, 512, { edge: 0 }) },
    { z: -135, a: { sx: 0.004 }, c: sheet((g, w, h) => waveBand(g, w, h, h * 0.68, 24, 2, '#8a3a40')) },
    { z: -126, w: 0.35, h: 0.06, y: 0.07, a: { move: 0.008 }, c: sheet((g, w, h) => { g.fillStyle = '#3a1a24'; for (let k = 0; k < 4; k++) { const x = 20 + k * 110; g.beginPath(); g.ellipse(x + 40, 36, 34, 14, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(x + 46, 24, 12, 10, 0, 0, TAU); g.fill(); g.fillRect(x + 66, 18, 8, 22); g.beginPath(); g.ellipse(x + 76, 16, 10, 6, 0, 0, TAU); g.fill(); for (const lx of [16, 28, 50, 62]) g.fillRect(x + lx, 44, 4, 18); g.fillRect(x + 36, 4, 8, 14); } }, 512, 64) },
    { z: -105, c: sheet((g, w, h) => waveBand(g, w, h, h * 0.74, 34, 1.5, '#b84a38', 1.5)) },
    { z: -85, add: true, a: { sx: -0.03, pulse: 0.6 }, c: glow((g, w, h) => { g.fillStyle = 'rgba(255,220,160,.45)'; for (let i = 0; i < 260; i++) g.fillRect(R() * w, h * (0.6 + R() * 0.35), 2 + R() * 7, 1.2); }) },
    { z: -66, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.8, 40, 1, '#dc7438', 2.4); g.strokeStyle = 'rgba(120,40,20,.25)'; g.lineWidth = 2; for (let k = 0; k < 8; k++) { g.beginPath(); for (let x = 0; x <= w; x += 8) { const y = h * (0.86 + k * 0.016) + Math.sin(x / w * TAU * 2 + k) * 6; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } }) },
    { z: -44, w: 0.16, h: 0.4, x: 0.3, y: -0.05, a: { sway: 0.01, f: 0.4 }, c: sheet((g, w, h) => { g.fillStyle = '#2f5a2e'; const cx = w / 2; g.beginPath(); g.roundRect(cx - 22, h * 0.15, 44, h * 0.85, 22); g.fill(); g.beginPath(); g.roundRect(cx - 80, h * 0.4, 30, h * 0.3, 15); g.fill(); g.fillRect(cx - 60, h * 0.6, 40, 18); g.beginPath(); g.roundRect(cx + 50, h * 0.3, 30, h * 0.3, 15); g.fill(); g.fillRect(cx + 20, h * 0.52, 40, 18); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (let x = cx - 14; x < cx + 16; x += 9) { g.beginPath(); g.moveTo(x, h * 0.2); g.lineTo(x, h); g.stroke(); } g.fillStyle = '#ff6a8a'; g.beginPath(); g.arc(cx, h * 0.14, 9, 0, TAU); g.fill(); }, 256, 512) },
    { z: -32, c: sheet((g, w, h) => waveBand(g, w, h, h * 0.9, 18, 1, '#f0a058', 0.7)) },
  ] }; },
  // 3 Orbit Line：宇宙（輪のある星・回る月・流れ星・渦巻く銀河）
  () => { const R = rng(41); return { fog: '#1a0e3a', layers: [
    { z: -180, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0, '#04020c'], [1, '#140828']]); g.fillRect(0, 0, w, h); for (let k = 0; k < 5; k++) halo(g, R() * w, R() * h, 280, ['rgba(140,80,255,A)', 'rgba(255,80,180,A)', 'rgba(60,180,255,A)'][k % 3], 0.3); }, 1024, 512, { edge: 0, grainK: 0.4 }) },
    { z: -176, add: true, a: { rot: 0.03 }, w: 0.45, h: 0.45, x: -0.3, y: 0.08, c: glow((g, w, h) => { g.translate(w / 2, h / 2); for (let k = 0; k < 900; k++) { const a = k * 0.12, r = k * 0.26; g.fillStyle = `rgba(${200 + (k % 55)},${180},255,${0.5 - r / 600})`; g.fillRect(Math.cos(a) * r, Math.sin(a) * r * 0.55, 2, 2); g.fillRect(-Math.cos(a) * r, -Math.sin(a) * r * 0.55, 2, 2); } halo(g, 0, 0, 40, 'rgba(255,230,255,A)', 0.9); }, 512, 512) },
    { z: -170, add: true, a: { blink: 0.7 }, c: glow((g, w, h) => { g.fillStyle = '#fff'; for (let i = 0; i < 300; i++) { g.globalAlpha = 0.3 + R() * 0.7; g.beginPath(); g.arc(R() * w, R() * h, R() * 1.6 + 0.4, 0, TAU); g.fill(); } }) },
    { z: -168, add: true, a: { blink: 1.3, ph: 1.5 }, c: glow((g, w, h) => { g.fillStyle = '#cfe8ff'; for (let i = 0; i < 120; i++) { g.beginPath(); g.arc(R() * w, R() * h, R() * 2 + 0.6, 0, TAU); g.fill(); } }) },
    { z: -150, add: true, w: 0.12, h: 0.02, y: 0.18, a: { move: 0.22 }, c: glow((g, w, h) => { const lg = g.createLinearGradient(0, 0, w, 0); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = lg; g.fillRect(0, h * 0.4, w, h * 0.2); }, 256, 16) },
    { z: -124, add: true, w: 0.6, h: 0.6, x: 0.12, y: 0.05, c: glow((g, w, h) => halo(g, w / 2, h / 2, w * 0.36, 'rgba(255,150,120,A)', 0.45), 512, 512) },
    { z: -120, w: 0.5, h: 0.5, x: 0.12, y: 0.05, a: { spin: 0.02 }, c: sheet((g, w, h) => { const cx = w / 2, cy = h / 2; g.save(); g.translate(cx, cy); g.rotate(-0.3);
        g.strokeStyle = 'rgba(255,210,150,.85)'; g.lineWidth = 16; g.beginPath(); g.ellipse(0, 0, w * 0.45, h * 0.12, 0, Math.PI, TAU); g.stroke();
        g.fillStyle = grad(g, h, [[0.25, '#ffb36a'], [0.75, '#a43a6a']]); g.beginPath(); g.arc(0, 0, w * 0.22, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 9; for (let k = -3; k <= 3; k++) { g.beginPath(); g.ellipse(0, k * 15, w * 0.21, 5, 0, 0, TAU); g.stroke(); }
        g.strokeStyle = 'rgba(255,210,150,.95)'; g.lineWidth = 16; g.beginPath(); g.ellipse(0, 0, w * 0.45, h * 0.12, 0, 0, Math.PI); g.stroke(); g.restore(); }, 512, 512) },
    { z: -90, w: 0.08, h: 0.08, a: { orbit: [0.32, 0.12, 0.05] }, c: sheet((g) => { g.fillStyle = '#d8dce8'; g.beginPath(); g.arc(64, 64, 52, 0, TAU); g.fill(); g.fillStyle = '#aab0c4'; [[45, 50, 10], [80, 75, 14], [70, 40, 7]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }); }, 128, 128) },
    { z: -72, w: 0.06, h: 0.03, y: 0.15, a: { move: 0.03, spin: 0.3 }, c: sheet((g) => { g.fillStyle = '#cfd6e0'; g.fillRect(50, 20, 28, 24); g.fillStyle = '#3a6ad0'; g.fillRect(4, 26, 44, 12); g.fillRect(80, 26, 44, 12); g.fillStyle = '#ffcf3a'; g.fillRect(60, 10, 8, 10); }, 128, 64) },
    { z: -40, c: sheet((g, w, h) => { waveBand(g, w, h, h * 0.86, 14, 1, '#5a5670', 0.5); g.fillStyle = '#46425a'; for (let i = 0; i < 10; i++) { const x = R() * w, y = h * (0.92 + R() * 0.05), rw = 20 + R() * 40; g.beginPath(); g.ellipse(x, y, rw, 6 + R() * 6, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.ellipse(x, y - 3, rw * 0.8, 3, 0, Math.PI, TAU); g.fill(); g.fillStyle = '#46425a'; } }) },
  ] }; },
  // 4 Glass Rain：雨の湖と森（山・霧・稲妻・波紋・葦）
  () => { const R = rng(51); return { fog: '#8ab8b4', layers: [
    { z: -178, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0, '#29505a'], [0.6, '#79aeae'], [1, '#a6cfc6']]); g.fillRect(0, 0, w, h); }, 1024, 512, { edge: 0, grainK: 0.5 }) },
    { z: -176, add: true, a: { flash: 1 }, c: glow((g, w, h) => { g.fillStyle = 'rgba(230,250,255,.85)'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); let x = w * 0.7, y = 0; g.moveTo(x, y); while (y < h * 0.5) { x += (R() - 0.5) * 50; y += 24; g.lineTo(x, y); } g.stroke(); }) },
    { z: -155, c: sheet((g, w, h) => { g.fillStyle = '#5c8c90'; g.beginPath(); g.moveTo(0, h * 0.6); for (let x = 0; x <= w; x += 64) g.lineTo(x, h * (0.3 + R() * 0.2)); g.lineTo(w, h * 0.6); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; for (let x = 64; x < w; x += 128) { g.beginPath(); g.moveTo(x, h * 0.34); g.lineTo(x + 18, h * 0.4); g.lineTo(x - 18, h * 0.4); g.fill(); } }) },
    { z: -140, add: true, a: { sx: 0.008 }, c: glow((g, w, h) => { for (let i = 0; i < 8; i++) halo(g, R() * w, h * (0.5 + R() * 0.1), 160, 'rgba(220,240,240,A)', 0.35); }) },
    { z: -128, c: sheet((g, w, h) => { g.fillStyle = '#3c6c68'; for (let x = 0; x < w; x += 20) { const th = h * (0.12 + R() * 0.1), b = h * 0.62; g.beginPath(); g.moveTo(x, b); g.lineTo(x + 10, b - th); g.lineTo(x + 20, b); g.fill(); } }) },
    { z: -108, a: { ripple: 1 }, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0.6, '#4c8688'], [1, '#2a5458']]); g.fillRect(0, h * 0.62, w, h * 0.38); g.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 40; i++) g.fillRect(R() * w, h * (0.66 + R() * 0.3), 40 + R() * 80, 2); g.fillStyle = '#3f7a4a'; for (let i = 0; i < 7; i++) { const x = w * (0.35 + R() * 0.3), y = h * (0.8 + R() * 0.15); g.beginPath(); g.arc(x, y, 14, 0.3, TAU - 0.3); g.lineTo(x, y); g.fill(); } }) },
    { z: -84, c: sheet((g, w, h) => { g.fillStyle = '#22463f'; for (let x = -10; x < w; x += 30) { const th = h * (0.25 + R() * 0.22), b = h * 0.7; if (x > w * 0.3 && x < w * 0.68) continue; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x - 4 + k * 3, b - th * k * 0.28); g.lineTo(x + 15, b - th * (0.5 + k * 0.25)); g.lineTo(x + 34 - k * 3, b - th * k * 0.28); g.fill(); } g.fillRect(x + 13, b - 8, 4, 8); } }) },
    { z: -62, a: { sy: 0.8 }, c: glow((g, w, h) => { g.strokeStyle = 'rgba(220,245,245,.45)'; g.lineWidth = 1.5; for (let i = 0; i < 260; i++) { const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y + 22); g.stroke(); } }) },
    { z: -38, a: { sway: 0.025, f: 0.7 }, c: sheet((g, w, h) => { g.strokeStyle = '#1b382e'; g.lineCap = 'round'; for (let i = 0; i < 80; i++) { const x = (i < 40 ? R() * w * 0.28 : w * 0.72 + R() * w * 0.28), hh = h * (0.15 + R() * 0.22); g.lineWidth = 3 + R() * 3; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 6, h - hh * 0.6, x + (R() - 0.5) * 30, h - hh); g.stroke(); if (R() < 0.3) { g.fillStyle = '#5a3a24'; g.beginPath(); g.ellipse(x + 2, h - hh * 0.8, 4, 12, 0, 0, TAU); g.fill(); } } }) },
    { z: -26, a: { sy: 1.4 }, c: glow((g, w, h) => { g.strokeStyle = 'rgba(235,250,250,.6)'; g.lineWidth = 2; for (let i = 0; i < 110; i++) { const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y + 34); g.stroke(); } }) },
  ] }; },
  // 5 Last Train Home：夜のビル街と、橋を渡る電車（月・飛行機の灯り・窓の灯り・川の照り返し）
  () => { const R = rng(61); return { fog: '#3a2448', layers: [
    { z: -178, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0, '#090d2a'], [0.6, '#36193f'], [1, '#b84a38']]); g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { g.globalAlpha = R(); g.fillRect(R() * w, R() * h * 0.5, 2, 2); } g.globalAlpha = 1; }, 1024, 512, { edge: 0, grainK: 0.5 }) },
    { z: -176, add: true, a: { pulse: 0.1 }, c: glow((g, w, h) => { halo(g, w * 0.8, h * 0.2, 120, 'rgba(255,240,200,A)', 0.6); g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(w * 0.8, h * 0.2, 32, 0, TAU); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(w * 0.8 + 13, h * 0.2 - 8, 29, 0, TAU); g.fill(); }) },
    { z: -165, add: true, w: 0.02, h: 0.02, y: 0.2, a: { move: 0.012, blink: 1.2 }, c: glow((g, w, h) => { g.fillStyle = '#ff4040'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.3, 0, TAU); g.fill(); }, 32, 32) },
    { z: -152, c: sheet((g, w, h) => skyline(g, w, h, h * 0.7, R, { col: '#2a1838', win: 'rgba(255,200,120,.5)', winP: 0.18, maxH: 0.5 })) },
    { z: -124, c: sheet((g, w, h) => skyline(g, w, h, h * 0.74, R, { minW: 50, maxW: 120, minH: 0.25, maxH: 0.62, col: '#1c1028', win: 'rgba(255,220,140,.85)', winP: 0.32 })) },
    { z: -122, add: true, a: { blink: 0.4 }, c: glow((g, w, h) => { for (let i = 0; i < 26; i++) halo(g, R() * w, h * (0.35 + R() * 0.35), 30, 'rgba(255,200,120,A)', 0.4); }) },
    { z: -98, c: sheet((g, w, h) => { g.fillStyle = '#140a1c'; g.fillRect(0, h * 0.62, w, 16); for (let x = 30; x < w; x += 120) { g.fillRect(x, h * 0.62, 14, h * 0.38); g.lineWidth = 5; g.strokeStyle = '#140a1c'; g.beginPath(); g.moveTo(x - 50, h * 0.62); g.quadraticCurveTo(x + 7, h * 0.5, x + 64, h * 0.62); g.stroke(); } g.fillStyle = '#ffcf6a'; for (let x = 10; x < w; x += 60) g.fillRect(x, h * 0.6, 3, 3); }) },
    { z: -97, w: 0.42, h: 0.06, y: 0.125, a: { move: 0.06 }, c: sheet((g, w, h) => { g.fillStyle = '#d8d0c0'; g.beginPath(); g.roundRect(4, 8, w - 8, h - 16, 10); g.fill(); g.fillStyle = '#ffd88a'; for (let x = 24; x < w - 30; x += 30) g.fillRect(x, 16, 18, 14); g.fillStyle = '#c23a3a'; g.fillRect(4, h - 18, w - 8, 5); for (let k = 1; k < 4; k++) g.fillRect(k * w / 4, 8, 3, h - 16); }, 512, 64) },
    { z: -96, add: true, w: 0.45, h: 0.12, y: 0.125, a: { move: 0.06 }, c: glow((g, w, h) => halo(g, w / 2, h / 2, w * 0.45, 'rgba(255,210,130,A)', 0.35), 512, 128) },
    { z: -72, a: { sx: 0.01 }, c: sheet((g, w, h) => { g.fillStyle = grad(g, h, [[0.66, '#1a1430'], [1, '#281636']]); g.fillRect(0, h * 0.68, w, h); }) },
    { z: -70, add: true, a: { sx: 0.012, blink: 0.9 }, c: glow((g, w, h) => { g.fillStyle = 'rgba(255,210,140,.45)'; for (let i = 0; i < 80; i++) g.fillRect(R() * w, h * (0.7 + R() * 0.28), 10 + R() * 30, 2); }) },
    { z: -42, c: sheet((g, w, h) => { g.fillStyle = '#0b0712'; g.fillRect(0, h * 0.82, w * 0.3, h); g.fillRect(w * 0.72, h * 0.76, w * 0.28, h); g.fillRect(w * 0.08, h * 0.7, 30, h); g.fillRect(w * 0.8, h * 0.66, 6, h * 0.1); g.fillStyle = '#ffcf6a'; g.fillRect(w * 0.8, h * 0.82, 10, 8); g.fillRect(w * 0.86, h * 0.86, 10, 8); g.fillRect(w * 0.12, h * 0.88, 10, 8); }) },
  ] }; },
];

// 奥の板ほど空の色に霞ませ、いちばん奥はわずかにぼかす（光る板はそのまま）
function finish(sc) {
  const fog = sc.fog;
  sc.layers.forEach((l, j) => {
    if (l.add || j === 0) return;
    const k = Math.min(0.7, Math.max(0, (-l.z - 30) / 150) * 0.7);
    const g = l.c.getContext('2d');
    g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = k; g.fillStyle = fog; g.fillRect(0, 0, l.c.width, l.c.height); g.restore();
    const bl = Math.max(0, (-l.z - 90) / 90) * 2.2 * SS;   /* 奥ほど強くぼかす（写真の被写界深度） */
    if (bl > 0.3) { const c = document.createElement('canvas'); c.width = l.c.width; c.height = l.c.height; const cg = c.getContext('2d'); cg.filter = `blur(${bl.toFixed(1)}px)`; cg.drawImage(l.c, 0, 0); l.c = c; }
  });
  return sc;
}

// ---- 枠の外へ飛び出す手前の物（pop）。画面の面より手前（z は正）に置き、窓で切り取らない ----
//   ポケモンカードの加工のように、絵が額縁や本体の縁を越えて手前へ出てくる。場面の邪魔にならないよう隅に置く
function leaf(g, x, y, len, ang, col, dark) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * 0.22, len, 0); g.quadraticCurveTo(len * 0.5, len * 0.18, 0, 0); g.fill();
  g.strokeStyle = dark; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * 0.02, len, 0); g.stroke();
  g.strokeStyle = dark; g.lineWidth = 1.5; for (let k = 0.12; k < 0.95; k += 0.07) { const px = len * k; g.beginPath(); g.moveTo(px, 0); g.lineTo(px + len * 0.05, -len * 0.12 * Math.sin(Math.PI * k)); g.moveTo(px, 0); g.lineTo(px + len * 0.05, len * 0.1 * Math.sin(Math.PI * k)); g.stroke(); }
  g.restore();
}
function rock(g, w, h, R, col, shade) {
  g.fillStyle = col; g.beginPath(); for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, r = (0.36 + R() * 0.1) * w; g.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r * 0.85); } g.closePath(); g.fill();
  g.fillStyle = shade; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(w * (0.3 + R() * 0.4), h * (0.3 + R() * 0.4), w * (0.03 + R() * 0.05), 0, TAU); g.fill(); }
  const sg = g.createLinearGradient(0, 0, w, h); sg.addColorStop(0, 'rgba(255,255,255,.25)'); sg.addColorStop(0.6, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,.35)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = sg; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
}
const POPS = [
  // 0 ネオン街：右に吊り下がる縦長のネオン看板・手前を降る大粒の雨
  () => { const R = rng(71); return [
    { pop: true, z: 9, w: 0.12, h: 0.42, x: 0.47, y: 0.06, a: { sway: 0.012, f: 0.35 }, c: sheet((g, w, h) => { g.fillStyle = '#2a2230'; g.fillRect(w * 0.45, 0, w * 0.1, h * 0.12); g.fillStyle = '#16121c'; g.beginPath(); g.roundRect(w * 0.1, h * 0.1, w * 0.8, h * 0.88, 14); g.fill(); g.strokeStyle = '#ff3d9a'; g.lineWidth = 8; g.shadowColor = '#ff3d9a'; g.shadowBlur = 24; g.beginPath(); g.roundRect(w * 0.18, h * 0.14, w * 0.64, h * 0.8, 10); g.stroke(); g.fillStyle = '#ffd0ea'; g.font = `bold ${w * 0.42}px sans-serif`; g.textAlign = 'center'; ['B', 'A', 'R'].forEach((ch, k) => g.fillText(ch, w / 2, h * (0.36 + k * 0.24))); }, 256, 896) },
    { pop: true, add: true, z: 7, a: { sy: 2.4 }, c: glow((g, w, h) => { g.strokeStyle = 'rgba(230,240,255,.55)'; g.lineWidth = 3; for (let i = 0; i < 40; i++) { const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + 60); g.stroke(); } }) },
  ]; },
  // 1 海辺：左上から垂れ下がるヤシの葉・右下の砂の山と貝
  () => { const R = rng(72); return [
    { pop: true, z: 9, w: 0.34, h: 0.34, x: -0.34, y: 0.15, a: { sway: 0.02, f: 0.45 }, c: sheet((g, w, h) => { for (let k = 0; k < 7; k++) leaf(g, -20 + k * 12, -10 + k * 6, w * (0.55 + R() * 0.35), 0.25 + k * 0.17, k % 2 ? '#2f8a52' : '#257a46', '#174d2c'); }, 512, 512) },
    { pop: true, z: 9, w: 0.42, h: 0.17, x: 0.34, y: -0.27, c: sheet((g, w, h) => { g.fillStyle = '#efd09a'; g.beginPath(); g.moveTo(0, h); g.quadraticCurveTo(w * 0.3, h * 0.2, w * 0.7, h * 0.35); g.quadraticCurveTo(w * 0.9, h * 0.4, w, h * 0.5); g.lineTo(w, h); g.fill(); g.fillStyle = '#d9b47c'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(R() * w, h * (0.6 + R() * 0.4), 2 + R() * 2, 0, TAU); g.fill(); }
        g.fillStyle = '#ff8c6a'; const sx = w * 0.4, sy = h * 0.62; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 9 : 24, a = k / 10 * TAU - Math.PI / 2; g.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } g.fill();
        g.fillStyle = '#fff1e0'; g.beginPath(); g.ellipse(w * 0.7, h * 0.6, 22, 14, -0.3, 0, TAU); g.fill(); g.strokeStyle = '#e0c4a8'; g.lineWidth = 2; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(w * 0.7, h * 0.6 + 12); g.lineTo(w * 0.7 + k * 8, h * 0.6 - 10); g.stroke(); } }, 1024, 400) },
  ]; },
  // 2 砂丘：左下の砂丘の端と草・手前を吹き流れる砂
  () => { const R = rng(73); return [
    { pop: true, z: 10, w: 0.42, h: 0.2, x: -0.36, y: -0.26, c: sheet((g, w, h) => { g.fillStyle = '#f2a65a'; g.beginPath(); g.moveTo(0, h * 0.3); g.quadraticCurveTo(w * 0.5, h * 0.05, w, h * 0.7); g.lineTo(w, h); g.lineTo(0, h); g.fill(); g.strokeStyle = '#6a7a3a'; g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const x = w * (0.05 + R() * 0.5), y = h * (0.25 + R() * 0.2); g.lineWidth = 2 + R() * 2; g.beginPath(); g.moveTo(x, y + 10); g.quadraticCurveTo(x + 5, y - 20, x + (R() - 0.3) * 30, y - 40 - R() * 30); g.stroke(); } }, 1024, 480) },
    { pop: true, add: true, z: 6, a: { sx: -0.06 }, c: glow((g, w, h) => { g.fillStyle = 'rgba(255,215,160,.5)'; for (let i = 0; i < 160; i++) g.fillRect(R() * w, h * (0.5 + R() * 0.5), 3 + R() * 8, 1.6); }) },
  ]; },
  // 3 宇宙：手前を漂う小惑星（大小）
  () => { const R = rng(74); return [
    { pop: true, z: 13, w: 0.17, h: 0.17, x: 0.44, y: 0.17, a: { spin: 0.04, bob: 0.4, f: 0.2 }, c: sheet((g, w, h) => rock(g, w, h, R, '#6a6478', '#4a4458'), 512, 512) },
    { pop: true, z: 9, w: 0.1, h: 0.1, x: -0.46, y: -0.14, a: { spin: 0.07, bob: 0.5, f: 0.27 }, c: sheet((g, w, h) => rock(g, w, h, R, '#7a6a68', '#544848'), 512, 512) },
    { pop: true, z: 6, w: 0.05, h: 0.05, x: -0.3, y: 0.24, a: { spin: 0.1, bob: 0.3, f: 0.35 }, c: sheet((g, w, h) => rock(g, w, h, R, '#5a5a6a', '#3a3a4a'), 256, 256) },
  ]; },
  // 4 雨の湖：左下の葦の束・手前を降る大粒の雨
  () => { const R = rng(75); return [
    { pop: true, z: 10, w: 0.3, h: 0.5, x: -0.44, y: -0.06, a: { sway: 0.03, f: 0.6 }, c: sheet((g, w, h) => { g.strokeStyle = '#1d3a30'; g.lineCap = 'round'; for (let i = 0; i < 30; i++) { const x = w * (0.1 + R() * 0.8), hh = h * (0.4 + R() * 0.55); g.lineWidth = 4 + R() * 4; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 10, h - hh * 0.6, x + (R() - 0.5) * 60, h - hh); g.stroke(); if (R() < 0.35) { g.fillStyle = '#5a3a24'; g.beginPath(); g.ellipse(x + 4, h - hh * 0.85, 7, 26, 0.1, 0, TAU); g.fill(); } } }, 512, 896) },
    { pop: true, add: true, z: 7, a: { sy: 2 }, c: glow((g, w, h) => { g.strokeStyle = 'rgba(235,250,250,.55)'; g.lineWidth = 3; for (let i = 0; i < 40; i++) { const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 54); g.stroke(); } }) },
  ]; },
  // 5 ビル街：右下の屋上の手すりと給水塔（灯り付き）
  () => { const R = rng(76); return [
    { pop: true, z: 10, w: 0.46, h: 0.3, x: 0.34, y: -0.22, c: sheet((g, w, h) => { g.fillStyle = '#0c0812'; g.fillRect(0, h * 0.72, w, h); g.fillStyle = '#16101e'; g.fillRect(w * 0.55, h * 0.12, w * 0.22, h * 0.45); g.beginPath(); g.moveTo(w * 0.53, h * 0.12); g.lineTo(w * 0.66, 0); g.lineTo(w * 0.79, h * 0.12); g.fill(); for (const x of [0.58, 0.74]) g.fillRect(w * x, h * 0.55, 8, h * 0.2);
        g.strokeStyle = '#1e1628'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, h * 0.58); g.lineTo(w * 0.5, h * 0.58); g.stroke(); for (let x = 10; x < w * 0.5; x += 40) { g.beginPath(); g.moveTo(x, h * 0.58); g.lineTo(x, h * 0.74); g.stroke(); }
        g.fillStyle = '#ffcf6a'; g.shadowColor = '#ffcf6a'; g.shadowBlur = 16; g.beginPath(); g.arc(w * 0.62, h * 0.2, 6, 0, TAU); g.fill(); g.fillStyle = '#ff4040'; g.shadowColor = '#ff4040'; g.beginPath(); g.arc(w * 0.66, h * 0.02 + 6, 5, 0, TAU); g.fill(); }, 1024, 620) },
  ]; },
];

export const SCENE_COUNT = SCENES.length;
export function sceneLayers(i) { const k = ((i % SCENES.length) + SCENES.length) % SCENES.length; const sc = finish(SCENES[k]()); sc.layers.push(...POPS[k]()); return sc; }
