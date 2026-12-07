// VISION の効果音。Web Audio でその場で合成する（ファイル不要・自作なのでライセンスの心配なし）。
// assets/sfx/<名前>.wav があれば、合成の代わりにそのファイルを鳴らす（Audition で作った音・素材サイトの音に差し替えられる）。
// 合成の元の音は tools/sfx_export.mjs で assets/sfx/_synth/ に WAV として書き出せる（Audition で開いて作り込む用）。
//
// 音の作り方の考え：近未来の UI は「短い・高い・澄んだ」音（サイン波・FM の金属音）＋「空気」（フィルターを動かしたノイズ）＋
// 「重さ」（低いサイン波のドン）を重ね、残響で空間を足す。値に合わせて音の高さを変えると、手の動きと音がつながる。

// 11/16 2回目の直し：完成・選択OK・変形・消えるを、気に入られた 3D ウィンドウの音（電子のちらつき＋広がる和音＋空気）の方向へ作り直した。
// 重いブォーン・ガシャンはやめ、「デジタルの細かい粒＋サーボの唸り＋澄んだ和音＋控えめな低音」にした。2重目の高い音（unfold）は鳴らさない。
// 背景の物（アーム・溶接・照明・組み立て・スキャン）の音と、部屋の環境音（空調・遠い街・空中モニターのさざめき・ほこりのきらめき）を足した。
export const SOUNDS = ['assemble', 'online', 'pop', 'tick', 'lock', 'transform', 'unfold', 'focus', 'step', 'send', 'page', 'detail', 'back', 'close',
  'detail_b', 'detail_c', 'detail_d',                                                   // 3D ウィンドウの音の案（config の sound.variants.detail で選ぶ）
  'servo', 'weld', 'lightoff', 'lighton', 'holo', 'grab', 'snap', 'scan', 'assembled', 'release'];   // 背景の物
// 試聴ページなどで使う名前の説明
export const LABELS = {
  assemble: 'ホイールが集まる（流れ込む）', online: '完成', pop: 'アイコンが点く', tick: 'メーターのマス', lock: '選択OK', transform: '変形',
  unfold: '2重目が開く（今は鳴らさない）', focus: '機能を選んだ', step: '値が1段変わる', send: '送信', page: 'ページをめくる', back: '戻る', close: '消える',
  detail: '3Dウィンドウ A（今の音）', detail_b: '3Dウィンドウ B ホロ投影', detail_c: '3Dウィンドウ C 機械のパネル', detail_d: '3Dウィンドウ D 結晶の和音',
  servo: 'アームが動く（サーボ）', weld: '溶接の火花', lightoff: '照明が落ちる', lighton: '照明が点く', holo: '完成形の光の輪郭が出る',
  grab: 'アームが部品をつかむ', snap: '部品がはまる', scan: 'スキャン', assembled: '組み立て完了', release: '分解',
};
const PENTA = [880, 987.8, 1174.7, 1318.5, 1568, 1760, 1975.5, 2349.3];
const GAIN = { tick: 3.2, step: 3.4, pop: 2.6, focus: 2.4, send: 2.1, back: 2.4, page: 2.3, unfold: 1.6, close: 2.8, detail: 1.5, detail_b: 1.6, detail_c: 1.6, detail_d: 1.5,
  transform: 2.3, lock: 2.8, online: 2.1, servo: 1.3, weld: 2.0, snap: 1.4, grab: 1.3, holo: 1.3, scan: 1.2, assembled: 1.4, release: 1.2, lightoff: 1.3, lighton: 1.3 };

export class Sfx {
  constructor(opts = {}) {
    this.opts = { enabled: true, volume: 1.0, reverb: 0.28, ambient: 0.8, variants: {}, ...opts };
    this.ctx = null; this.files = {}; this.muted = !this.opts.enabled;
  }

  // 音の土台（本番の AudioContext か、書き出し用の OfflineAudioContext）
  static graph(ctx, opts) {
    const g = {};
    // 出口：音量 → 軽い歪み（厚み・重さ）→ 頭を抑える（割れないように大きくする）→ 底上げ
    // 低すぎる音（45Hz 未満）はスピーカーで割れるので切る。歪みと持ち上げは控えめ（11/16 音割れの指摘で調整）
    g.master = ctx.createGain(); g.master.gain.value = opts.volume;
    g.hp = ctx.createBiquadFilter(); g.hp.type = 'highpass'; g.hp.frequency.value = 55; g.hp.Q.value = 0.7;
    g.hp2 = ctx.createBiquadFilter(); g.hp2.type = 'highpass'; g.hp2.frequency.value = 55; g.hp2.Q.value = 0.7; g.hp.connect(g.hp2);   // 2段で急に切る
    g.sat = ctx.createWaveShaper(); g.sat.curve = Sfx.curve(1.15); g.sat.oversample = '4x';
    g.comp = ctx.createDynamicsCompressor(); g.comp.threshold.value = -14; g.comp.knee.value = 6; g.comp.ratio.value = 5; g.comp.attack.value = 0.004; g.comp.release.value = 0.25;
    g.makeup = ctx.createGain(); g.makeup.gain.value = 1.2;
    g.clip = ctx.createWaveShaper(); g.clip.curve = Sfx.curve(1.3); g.clip.oversample = '4x';      // 最後の安全柵（なめらかに頭を丸める）
    g.out = ctx.createGain(); g.out.gain.value = 0.89;                                             // -1dB の余裕
    g.master.connect(g.hp); g.hp2.connect(g.sat); g.sat.connect(g.comp); g.comp.connect(g.makeup); g.makeup.connect(g.clip); g.clip.connect(g.out); g.out.connect(ctx.destination);
    g.dry = ctx.createGain(); g.dry.connect(g.master);
    g.rev = ctx.createConvolver(); g.rev.buffer = Sfx.impulse(ctx, 2.6, 2.4);
    g.wet = ctx.createGain(); g.wet.gain.value = opts.reverb; g.rev.connect(g.wet); g.wet.connect(g.master);
    g.bus = ctx.createGain(); g.bus.connect(g.dry); g.bus.connect(g.rev);
    // ノイズの元（2秒）
    const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    g.noise = b;
    return g;
  }
  // 歪みのカーブ（tanh。drive が大きいほど太く・荒く）
  static curve(drive) { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); } return c; }
  // 広い部屋のような残響（指数で減る、左右で少し違うノイズ）
  static impulse(ctx, sec, decay) {
    const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }

  ensure() {
    if (!this.ctx) {
      try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return false; }
      this.g = Sfx.graph(this.ctx, this.opts);
      this.loadFiles();
      this.startHum();
      this.startAmbient();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }
  async loadFiles() {
    for (const name of SOUNDS) {
      try { const r = await fetch(`assets/sfx/${name}.wav`, { cache: 'no-store' }); if (!r.ok) continue; this.files[name] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch {}
    }
  }
  setMuted(m) { this.muted = m; if (this.g) this.g.master.gain.setTargetAtTime(m ? 0 : this.opts.volume, this.ctx.currentTime, 0.05); }

  play(name, o = {}) {
    if (this.muted || !this.ensure()) return;
    const v = this.opts.variants?.[name];                       // 案の切り替え（例 detail → detail_c）
    if (v && v !== 'a') name = `${name}_${v}`;
    const ctx = this.ctx, t = ctx.currentTime + 0.005 + (o.delay || 0);
    if (this.files[name]) {
      const s = ctx.createBufferSource(); s.buffer = this.files[name];
      if (o.rate) s.playbackRate.value = o.rate;
      s.connect(this.g.bus); s.start(t); return;
    }
    Sfx.synth(ctx, this.g, name, t, o);
  }

  // ---- 合成の部品 ----
  static env(ctx, gain, t, a, peak, d, end = 0.0001) {
    gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(peak, t + a); gain.gain.exponentialRampToValueAtTime(end, t + a + d);
  }
  static tone(ctx, dest, t, { f = 880, f2 = null, type = 'sine', a = 0.004, d = 0.15, v = 0.2, pan = 0, detune = 0 }) {
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); o.detune.value = detune;
    Sfx.env(ctx, g, t, a, v, d); p.pan.value = pan;
    o.connect(g); g.connect(p); p.connect(dest); o.start(t); o.stop(t + a + d + 0.05);
  }
  // FM の金属音（鐘・ピン）
  static fm(ctx, dest, t, { f = 1200, ratio = 1.41, index = 3, d = 0.8, v = 0.15, pan = 0 }) {
    const c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), p = ctx.createStereoPanner();
    c.frequency.value = f; m.frequency.value = f * ratio;
    mg.gain.setValueAtTime(f * index, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + d);
    m.connect(mg); mg.connect(c.frequency); Sfx.env(ctx, g, t, 0.002, v, d); p.pan.value = pan;
    c.connect(g); g.connect(p); p.connect(dest); c.start(t); m.start(t); c.stop(t + d + 0.05); m.stop(t + d + 0.05);
  }
  // ノイズの「シュッ」：フィルターの周波数を f0 → f1 へ動かす
  static air(ctx, G, dest, t, { f0 = 400, f1 = 4000, q = 2, a = 0.05, d = 0.5, v = 0.2, type = 'bandpass', pan0 = 0, pan1 = 0 }) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    s.buffer = G.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    Sfx.env(ctx, g, t, a, v, d); p.pan.setValueAtTime(pan0, t); p.pan.linearRampToValueAtTime(pan1, t + a + d);
    s.connect(f); f.connect(g); g.connect(p); p.connect(dest); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  }
  // 低い「ドン」：サイン波の音程を下げながら、少し歪ませて重くする
  static thump(ctx, dest, t, { f = 90, f2 = 50, d = 0.45, v = 0.4, drive = 1.3 }) {
    const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.createWaveShaper();
    f2 = Math.max(48, f2); drive = Math.min(1.5, drive); v = Math.min(0.5, v);      // 低すぎ・歪ませすぎ・大きすぎを防ぐ
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d * 0.6);
    s.curve = Sfx.curve(drive); Sfx.env(ctx, g, t, 0.003, v, d);
    o.connect(s); s.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.05);
  }
  // 金属の塊を叩いた響き（音程の合わない倍音を重ねる＝鐘や鉄板のような音）。f が低いほど重い
  static modal(ctx, dest, t, { f = 220, ratios = [1, 1.59, 2.14, 2.65, 3.97, 5.21], d = 0.8, v = 0.2, pan = 0 }) {
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(dest);
    ratios.forEach((r, k) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * r; Sfx.env(ctx, g, t, 0.0015, v / (1 + k * 0.7), d / (1 + k * 0.45)); o.connect(g); g.connect(p); o.start(t); o.stop(t + d + 0.05); });
  }
  // 重い「ブォーン」：低い音を3本ずつずらして重ね、フィルターを開いて閉じる（映画の予告編の音の作り）
  static braam(ctx, dest, t, { notes = [55, 82.4, 110], a = 0.08, d = 1.4, v = 0.12, f0 = 140, f1 = 1500, drive = 1.4 }) {
    const lp = ctx.createBiquadFilter(), s = ctx.createWaveShaper(), g = ctx.createGain();
    notes = notes.map(n => (n < 55 ? n * 2 : n)); drive = Math.min(1.5, drive); v *= 0.75;   // 低すぎる音は1オクターブ上げる
    lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(f0, t); lp.frequency.exponentialRampToValueAtTime(f1, t + a + 0.12); lp.frequency.exponentialRampToValueAtTime(f0, t + a + d);
    s.curve = Sfx.curve(drive); Sfx.env(ctx, g, t, a, v, d);
    lp.connect(s); s.connect(g); g.connect(dest);
    for (const n of notes) for (const dt of [-9, 0, 8]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = n; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + a + d + 0.05); }
  }
  // ビットを落とす（階段の形に丸める）＝ゲーム機・計器のようなデジタルのざらつき
  static crushCurve(bits) { const n = 4096, c = new Float32Array(n), q = Math.pow(2, bits - 1); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.round(x * q) / q; } return c; }
  // デジタルの短い音（矩形波をビット落とし→帯域で整える）。f→f2 へ動く
  static chirp(ctx, dest, t, { f = 1200, f2 = null, d = 0.05, v = 0.05, bits = 5, pan = 0, type = 'square', bp = null }) {
    const o = ctx.createOscillator(), sh = ctx.createWaveShaper(), g = ctx.createGain(), p = ctx.createStereoPanner(), lp = ctx.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    sh.curve = Sfx.crushCurve(bits); lp.type = bp ? 'bandpass' : 'lowpass'; lp.frequency.value = bp || 9000; lp.Q.value = bp ? 1.2 : 0.7;
    Sfx.env(ctx, g, t, 0.001, v, d); p.pan.value = pan;
    o.connect(sh); sh.connect(lp); lp.connect(g); g.connect(p); p.connect(dest); o.start(t); o.stop(t + d + 0.05);
  }
  // 粒の流れ：短い電子音を n 個、f0→f1 の高さへ移りながら並べる（データが流れる・吸い込まれる感じ）
  static blips(ctx, dest, t, { n = 16, dur = 0.4, f0 = 800, f1 = 4000, v = 0.035, spread = 0.8, curve = 1, bits = 6, d = 0.025, pan0 = null, pan1 = null }) {
    for (let i = 0; i < n; i++) {
      const u = Math.pow(i / Math.max(1, n - 1), curve), f = f0 * Math.pow(f1 / f0, u) * (0.92 + Math.random() * 0.16);
      const pan = pan0 == null ? (Math.random() * 2 - 1) * spread : pan0 + (pan1 - pan0) * u;
      Sfx.chirp(ctx, dest, t + u * dur, { f, d: d * (0.6 + Math.random() * 0.8), v: v * (0.7 + Math.random() * 0.6), bits, pan });
    }
  }
  // サーボ・モーターの唸り：鋸波を帯域で細くし、速い揺れ（歯車のうなり）を乗せて高さを動かす
  static servo(ctx, dest, t, { f0 = 400, f1 = 1400, d = 0.5, v = 0.06, pan0 = 0, pan1 = 0, a = 0.04, q = 6, wob = 38 }) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d * 0.85);
    o2.frequency.setValueAtTime(f0 * 0.5, t); o2.frequency.exponentialRampToValueAtTime(f1 * 0.5, t + a + d * 0.85);
    lfo.frequency.value = wob; lg.gain.value = f0 * 0.025; lfo.connect(lg); lg.connect(o.frequency);
    bp.type = 'bandpass'; bp.Q.value = q; bp.frequency.setValueAtTime(f0 * 2, t); bp.frequency.exponentialRampToValueAtTime(f1 * 2, t + a + d * 0.85);
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + a + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    p.pan.setValueAtTime(pan0, t); p.pan.linearRampToValueAtTime(pan1, t + a + d);
    o.connect(bp); o2.connect(g2); g2.connect(bp); bp.connect(g); g.connect(p); p.connect(dest);
    for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + a + d + 0.05); }
  }
  // 細かい機械のカチカチ（ASMR 寄りの小さな粒）。n 個を dur の間に、accel>1 なら後ほど詰まる
  static clicks(ctx, G, dest, t, { n = 12, dur = 0.6, accel = 1.3, v = 0.12, f = 4200, spread = 0.6 }) {
    for (let i = 0; i < n; i++) {
      const tt = t + dur * Math.pow(i / n, 1 / accel), pan = (i % 2 ? 1 : -1) * spread * (0.4 + Math.random() * 0.6);
      Sfx.air(ctx, G, dest, tt, { f0: f * (0.8 + Math.random() * 0.5), f1: f * 0.7, q: 9, a: 0.0008, d: 0.012 + Math.random() * 0.01, v, pan0: pan, pan1: pan });
      if (i % 3 === 0) Sfx.tone(ctx, dest, tt, { f: 2400 + Math.random() * 2400, a: 0.0006, d: 0.008, v: v * 0.12, type: 'square', pan });
    }
  }
  // 澄んだ和音（少しずつずらした正弦波・三角波）。lp を開いて閉じると「光が広がる」
  static pad(ctx, dest, t, { notes = [220, 330, 440, 660], a = 0.3, d = 1.0, v = 0.035, pan = 0, open = null }) {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
    if (open) { lp.frequency.setValueAtTime(open[0], t); lp.frequency.exponentialRampToValueAtTime(open[1], t + a + 0.1); lp.frequency.exponentialRampToValueAtTime(open[2] ?? open[0], t + a + d); } else lp.frequency.value = 12000;
    lp.connect(dest);
    notes.forEach((f, i) => Sfx.tone(ctx, lp, t, { f, a, d, v, type: i % 2 ? 'triangle' : 'sine', pan: pan + (i % 2 ? 0.25 : -0.25), detune: (Math.random() * 2 - 1) * 7 }));
  }

  // ---- 音ごとの合成 ----
  static synth(ctx, G, name, t, o = {}) {
    // 音ごとの音量の倍率（小さな UI 音が展示のスピーカーでも聞こえるよう底上げ。最大は確定・完成の音）
    const k = GAIN[name] ?? 1;
    const B = ctx.createGain(), D = ctx.createGain(); B.gain.value = D.gain.value = k; B.connect(G.bus); D.connect(G.dry);   // B：残響あり、D：残響なし（近い音）
    const rnd = (a, b) => a + Math.random() * (b - a);
    switch (name) {
      case 'assemble': {   // 点火 → 粒が吸い込まれる上昇音（約2.6秒）
        const L = o.len || 2.6;
        Sfx.tone(ctx, B, t, { f: 140, f2: 1100, a: 0.01, d: 0.28, v: 0.18, type: 'triangle' });
        Sfx.air(ctx, G, D, t, { f0: 2000, f1: 9000, q: 1, a: 0.002, d: 0.06, v: 0.15, type: 'highpass' });
        Sfx.air(ctx, G, B, t + 0.1, { f0: 250, f1: 5200, q: 3.5, a: L * 0.7, d: L * 0.3, v: 0.22, pan0: -0.6, pan1: 0.6 });
        Sfx.tone(ctx, B, t + 0.1, { f: 58, f2: 110, a: L * 0.75, d: L * 0.25, v: 0.18 });
        Sfx.braam(ctx, B, t + 0.15, { notes: [41.2, 55], a: L * 0.8, d: 0.35, v: 0.09, f0: 80, f1: 700, drive: 2 });   // 低い唸りがせり上がる
        Sfx.tone(ctx, B, t + 0.4, { f: 220, f2: 880, a: L * 0.8, d: 0.25, v: 0.05, type: 'sawtooth', detune: 7 });
        for (let i = 0; i < 46; i++) { const u = Math.pow(Math.random(), 0.8); Sfx.tone(ctx, B, t + 0.2 + u * L * 0.85, { f: rnd(1800, 5200) * (0.6 + u * 0.6), a: 0.002, d: rnd(0.03, 0.09), v: rnd(0.015, 0.04), pan: rnd(-0.9, 0.9) }); }
        break;
      }
      case 'online': {     // 完成（約2.4秒）：粒が駆け上がる → 光る一点で「キン」と締まる → 澄んだ和音が部屋いっぱいに広がる → きらめきの尾
        Sfx.blips(ctx, D, t, { n: 22, dur: 0.34, f0: 700, f1: 4600, v: 0.04, curve: 0.8, spread: 0.9 });
        Sfx.servo(ctx, B, t, { f0: 300, f1: 1500, d: 0.32, v: 0.045, pan0: -0.5, pan1: 0.5 });
        Sfx.air(ctx, G, B, t, { f0: 500, f1: 7000, q: 2, a: 0.3, d: 0.06, v: 0.12 });
        const h = t + 0.36;                                                  // 締まる瞬間
        Sfx.air(ctx, G, D, h, { f0: 9000, f1: 4000, q: 0.7, a: 0.001, d: 0.04, v: 0.22, type: 'highpass' });
        Sfx.thump(ctx, D, h, { f: 120, f2: 52, d: 0.9, v: 0.42, drive: 1.2 });
        Sfx.fm(ctx, B, h, { f: 523.3, ratio: 2.0, index: 2.2, d: 2.2, v: 0.07, pan: -0.2 });
        Sfx.fm(ctx, B, h + 0.03, { f: 783.99, ratio: 3.01, index: 1.6, d: 1.9, v: 0.05, pan: 0.25 });
        Sfx.pad(ctx, B, h, { notes: [130.8, 196, 261.6, 329.6, 392, 587.3], a: 0.06, d: 2.1, v: 0.034, open: [500, 7000, 1400] });
        Sfx.air(ctx, G, B, h + 0.05, { f0: 3500, f1: 11000, q: 5, a: 0.25, d: 1.6, v: 0.06, pan0: 0.6, pan1: -0.6 });   // きらめきの尾
        Sfx.blips(ctx, B, h + 0.25, { n: 10, dur: 1.2, f0: 5200, f1: 2600, v: 0.012, curve: 1.3, d: 0.04, bits: 8 });
        break;
      }
      case 'pop': {        // アイコンが点く（i 番目で音が上がる）
        const f = PENTA[(o.i ?? 0) % PENTA.length];
        Sfx.tone(ctx, B, t, { f, a: 0.002, d: 0.12, v: 0.09, pan: o.pan ?? 0 });
        Sfx.tone(ctx, D, t, { f: f * 2, a: 0.001, d: 0.03, v: 0.03, type: 'square', pan: o.pan ?? 0 });
        break;
      }
      case 'tick': {       // メーターのマス（p：0〜1 で音が上がる）
        const p = o.p ?? 0.5;
        Sfx.tone(ctx, D, t, { f: 1400 + 1800 * p, a: 0.001, d: 0.025, v: 0.05 * (o.v ?? 1), type: 'square', pan: o.pan ?? 0 });
        break;
      }
      case 'lock': {       // 選択OK（約0.7秒）：照準が合う「ピピッ」→ サーボが一瞬回って「カチッ」と留まる → 2音の澄んだ響き
        Sfx.chirp(ctx, D, t, { f: 1300, f2: 2600, d: 0.045, v: 0.05, bits: 5 });
        Sfx.chirp(ctx, D, t + 0.075, { f: 1950, f2: 3900, d: 0.05, v: 0.05, bits: 5 });
        Sfx.servo(ctx, B, t + 0.02, { f0: 700, f1: 1700, d: 0.14, v: 0.05, q: 8, pan0: -0.2, pan1: 0.2 });
        const c = t + 0.16;                                                   // 留まる瞬間
        Sfx.air(ctx, G, D, c, { f0: 8000, f1: 3500, q: 0.8, a: 0.0008, d: 0.02, v: 0.3, type: 'highpass' });
        Sfx.modal(ctx, D, c, { f: 1046.5, d: 0.18, v: 0.05 });
        Sfx.thump(ctx, D, c, { f: 150, f2: 70, d: 0.22, v: 0.3, drive: 1.1 });
        Sfx.pad(ctx, B, c, { notes: [659.3, 987.8, 1318.5], a: 0.008, d: 0.6, v: 0.03 });
        Sfx.air(ctx, G, B, c, { f0: 2500, f1: 9000, q: 4, a: 0.02, d: 0.35, v: 0.05 });
        break;
      }
      case 'transform': {  // 変形（約1.2秒）：スーツが組み替わるイメージ。2つのサーボが左右で唸り上がる＋細かいカチカチ＋電子のちらつき → 「チャッ」と留まり和音が開く
        Sfx.servo(ctx, B, t, { f0: 280, f1: 1600, d: 0.78, v: 0.06, pan0: -0.7, pan1: 0.3, wob: 42 });
        Sfx.servo(ctx, B, t + 0.12, { f0: 420, f1: 1150, d: 0.62, v: 0.045, pan0: 0.7, pan1: -0.2, wob: 31 });
        Sfx.clicks(ctx, G, D, t + 0.05, { n: 20, dur: 0.75, accel: 1.4, v: 0.13 });
        for (let i = 0; i < 7; i++) Sfx.chirp(ctx, D, t + 0.1 + i * rnd(0.06, 0.11), { f: rnd(500, 2600), d: rnd(0.01, 0.035), v: 0.035, bits: 4, pan: rnd(-0.8, 0.8) });
        Sfx.air(ctx, G, B, t + 0.05, { f0: 350, f1: 5000, q: 1.6, a: 0.65, d: 0.2, v: 0.12, pan0: -0.5, pan1: 0.5 });
        const e = t + 0.86;                                                   // 留まる瞬間
        Sfx.air(ctx, G, D, e, { f0: 7000, f1: 2500, q: 0.8, a: 0.0008, d: 0.03, v: 0.32, type: 'highpass' });
        Sfx.thump(ctx, D, e, { f: 130, f2: 58, d: 0.45, v: 0.38, drive: 1.15 });
        Sfx.modal(ctx, B, e, { f: 523.3, d: 0.45, v: 0.05 });
        Sfx.pad(ctx, B, e, { notes: [196, 293.7, 392, 587.3, 784], a: 0.03, d: 0.9, v: 0.03, open: [700, 6000, 1200] });
        break;
      }
      case 'unfold': {     // 2重目が開く：11/16「高い音は要らない」→ 低く柔らかい空気だけ（今は wheel.js から呼んでいない）
        Sfx.air(ctx, G, B, t, { f0: 200, f1: 900, q: 1.2, a: 0.3, d: 0.4, v: 0.06, pan0: -0.4, pan1: 0.4 });
        break;
      }
      case 'focus': {      // 機能を選んだ
        Sfx.tone(ctx, B, t, { f: 1318.5, a: 0.002, d: 0.14, v: 0.08 });
        Sfx.tone(ctx, D, t + 0.045, { f: 1975.5, a: 0.002, d: 0.1, v: 0.06 });
        break;
      }
      case 'step': {       // 値が1段変わった（値に合わせて音の高さ）
        const p = o.p ?? 0.5;
        Sfx.tone(ctx, D, t, { f: 600 * Math.pow(4, p), a: 0.001, d: 0.04, v: 0.06, type: 'triangle' });
        break;
      }
      case 'send': {       // 送信した
        Sfx.tone(ctx, B, t, { f: 1568, a: 0.002, d: 0.09, v: 0.08 });
        Sfx.tone(ctx, B, t + 0.08, { f: 2093, a: 0.002, d: 0.22, v: 0.08 });
        Sfx.air(ctx, G, D, t, { f0: 6000, f1: 12000, q: 1, a: 0.002, d: 0.08, v: 0.05, type: 'highpass' });
        break;
      }
      case 'page': {       // ページをめくる：左右へ流れる風＋カードを弾く音
        const dir = o.dir ?? 1;
        Sfx.air(ctx, G, B, t, { f0: 700, f1: 3500, q: 2.5, a: 0.18, d: 0.4, v: 0.15, pan0: -0.8 * dir, pan1: 0.8 * dir });
        for (let i = 0; i < 5; i++) Sfx.tone(ctx, D, t + 0.06 + i * 0.07, { f: 2200 - i * 120, a: 0.001, d: 0.02, v: 0.05, type: 'square', pan: (i / 2 - 1) * 0.6 * dir });
        break;
      }
      case 'detail': {     // 3Dウィンドウ：電子ノイズのちらつき＋広がる和音
        for (let i = 0; i < 9; i++) Sfx.tone(ctx, D, t + i * rnd(0.025, 0.06), { f: rnd(300, 2400), a: 0.001, d: rnd(0.01, 0.04), v: 0.05, type: 'square', pan: rnd(0.2, 0.9) });
        [220, 330, 440, 660].forEach((f, i) => Sfx.tone(ctx, B, t + 0.15, { f, a: 0.5, d: 0.9, v: 0.035, type: i % 2 ? 'triangle' : 'sine', pan: 0.5, detune: rnd(-6, 6) }));
        Sfx.air(ctx, G, B, t + 0.1, { f0: 200, f1: 3000, q: 1.5, a: 0.4, d: 0.5, v: 0.1, pan0: -0.3, pan1: 0.8 });
        break;
      }
      case 'back': {       // 戻る
        Sfx.tone(ctx, B, t, { f: 1046.5, f2: 523.3, a: 0.002, d: 0.18, v: 0.08 });
        Sfx.air(ctx, G, B, t, { f0: 2500, f1: 400, q: 2, a: 0.02, d: 0.25, v: 0.08 });
        break;
      }
      case 'close': {      // 消える（約0.8秒）：11/16「もっとしぼむデジタル音」→ 階段状に落ちる電子音＋粒が中心へ吸い込まれる＋左右の幅が真ん中に縮む → 小さな「プツッ」（ブラウン管が切れる感じ）
        const o = ctx.createOscillator(), sh = ctx.createWaveShaper(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'square'; sh.curve = Sfx.crushCurve(4); lp.type = 'lowpass'; lp.Q.value = 2;
        const S = 16, L = 0.5;
        for (let i = 0; i < S; i++) o.frequency.setValueAtTime(1500 * Math.pow(70 / 1500, i / (S - 1)), t + L * Math.pow(i / S, 0.8));   // 階段で下がる
        lp.frequency.setValueAtTime(7000, t); lp.frequency.exponentialRampToValueAtTime(260, t + L);
        Sfx.env(ctx, g, t, 0.004, 0.05, L); o.connect(sh); sh.connect(lp); lp.connect(g); g.connect(D); o.start(t); o.stop(t + L + 0.05);
        Sfx.tone(ctx, B, t, { f: 2600, f2: 110, a: 0.005, d: 0.48, v: 0.045 });                                 // 吸い込まれる正弦
        Sfx.blips(ctx, D, t + 0.02, { n: 14, dur: 0.38, f0: 3600, f1: 500, v: 0.03, pan0: 0.9, pan1: 0, curve: 0.9 });
        Sfx.blips(ctx, D, t + 0.04, { n: 12, dur: 0.36, f0: 3000, f1: 420, v: 0.026, pan0: -0.9, pan1: 0, curve: 0.9 });
        Sfx.air(ctx, G, B, t, { f0: 7000, f1: 300, q: 2.2, a: 0.01, d: 0.5, v: 0.08, pan0: 0.7, pan1: 0 });
        Sfx.air(ctx, G, B, t, { f0: 6000, f1: 280, q: 2.2, a: 0.01, d: 0.5, v: 0.08, pan0: -0.7, pan1: 0 });
        const e = t + 0.52;                                                   // 最後の「プツッ」
        Sfx.tone(ctx, D, e, { f: 3200, a: 0.0006, d: 0.022, v: 0.04 });
        Sfx.thump(ctx, D, e, { f: 120, f2: 60, d: 0.18, v: 0.16, drive: 1 });
        break;
      }
      // ---- 3D ウィンドウの音の案（11/16「詳細を作るときの音はいろいろ試したい」）----
      case 'detail_b': {   // B ホロ投影：光の筋が伸びて面になる（上がる正弦＋走査のさざめき＋淡い和音）
        Sfx.tone(ctx, B, t, { f: 180, f2: 1400, a: 0.32, d: 0.15, v: 0.04, type: 'triangle', pan: 0.5 });
        Sfx.air(ctx, G, B, t, { f0: 600, f1: 8000, q: 6, a: 0.35, d: 0.3, v: 0.08, pan0: 0.1, pan1: 0.8 });
        for (let i = 0; i < 14; i++) Sfx.chirp(ctx, D, t + 0.25 + i * 0.035, { f: 2200 + (i % 4) * 400, d: 0.012, v: 0.022, bits: 7, pan: 0.3 + (i / 14) * 0.6 });   // 走査線
        Sfx.pad(ctx, B, t + 0.32, { notes: [293.7, 440, 587.3, 880], a: 0.35, d: 1.0, v: 0.03, pan: 0.5, open: [800, 5000, 1500] });
        break;
      }
      case 'detail_c': {   // C 機械のパネル：サーボでパネルが滑り出て、カチカチ留まり、画面が点く
        Sfx.servo(ctx, B, t, { f0: 500, f1: 1100, d: 0.4, v: 0.05, pan0: 0, pan1: 0.7 });
        Sfx.air(ctx, G, B, t, { f0: 1200, f1: 400, q: 1.5, a: 0.15, d: 0.3, v: 0.08, pan0: 0, pan1: 0.7 });
        Sfx.clicks(ctx, G, D, t + 0.32, { n: 4, dur: 0.12, accel: 1, v: 0.15, spread: 0.3 });
        Sfx.thump(ctx, D, t + 0.44, { f: 160, f2: 80, d: 0.2, v: 0.25, drive: 1 });
        Sfx.chirp(ctx, D, t + 0.5, { f: 900, f2: 2700, d: 0.06, v: 0.04, pan: 0.6 });
        Sfx.pad(ctx, B, t + 0.52, { notes: [329.6, 493.9, 659.3], a: 0.15, d: 0.7, v: 0.028, pan: 0.6 });
        break;
      }
      case 'detail_d': {   // D 結晶の和音：ガラスの鈴が上へ並び、柔らかい和音に溶ける
        [659.3, 880, 1174.7, 1568].forEach((f, i) => Sfx.fm(ctx, B, t + i * 0.06, { f, ratio: 3.5, index: 1.2, d: 1.2, v: 0.04, pan: 0.2 + i * 0.18 }));
        Sfx.pad(ctx, B, t + 0.15, { notes: [220, 329.6, 440, 554.4], a: 0.4, d: 1.1, v: 0.03, pan: 0.5 });
        Sfx.air(ctx, G, B, t, { f0: 2000, f1: 9000, q: 3, a: 0.3, d: 0.6, v: 0.05, pan0: 0.2, pan1: 0.8 });
        break;
      }
      // ---- 背景の物（o.pan で左右の位置）----
      case 'servo': {      // アームが動く：o.up=false なら下がる（戻る）
        const pan = o.pan ?? 0, up = o.up !== false;
        Sfx.servo(ctx, B, t, { f0: up ? 260 : 900, f1: up ? 900 : 300, d: o.len || 0.9, v: 0.05, pan0: pan, pan1: pan, wob: 34, q: 5 });
        Sfx.clicks(ctx, G, D, t + 0.03, { n: 5, dur: (o.len || 0.9) * 0.9, accel: 1, v: 0.05, spread: 0.15, f: 3000 });
        Sfx.air(ctx, G, B, t + (o.len || 0.9) * 0.85, { f0: 2400, f1: 600, q: 1.2, a: 0.01, d: 0.25, v: 0.05, pan0: pan, pan1: pan });   // 止まるときの油圧
        break;
      }
      case 'weld': {       // 溶接の火花：パチパチと細かくはぜる（ASMR 寄り）
        const pan = o.pan ?? 0, n = 6 + (Math.random() * 6 | 0);
        for (let i = 0; i < n; i++) { const tt = t + Math.random() * 0.12, pp = pan + rnd(-0.15, 0.15); Sfx.air(ctx, G, D, tt, { f0: rnd(3000, 9000), f1: rnd(2000, 6000), q: rnd(2, 8), a: 0.0006, d: rnd(0.004, 0.02), v: rnd(0.05, 0.14), type: 'bandpass', pan0: pp, pan1: pp }); }
        Sfx.air(ctx, G, B, t, { f0: 5000, f1: 3000, q: 0.8, a: 0.004, d: 0.1, v: 0.025, type: 'highpass', pan0: pan, pan1: pan });     // 細いジー
        break;
      }
      case 'lightoff': {   // 照明が落ちる：電源が切れて唸りが下がる＋ちらつき
        Sfx.chirp(ctx, D, t, { f: 120, d: 0.25, v: 0.06, bits: 3, type: 'sawtooth' });
        for (let i = 0; i < 3; i++) Sfx.air(ctx, G, D, t + i * 0.07, { f0: 6000, f1: 3000, q: 1, a: 0.001, d: 0.015, v: 0.1, type: 'highpass' });
        Sfx.tone(ctx, B, t + 0.1, { f: 240, f2: 60, a: 0.01, d: 0.7, v: 0.07, type: 'triangle' });
        Sfx.thump(ctx, D, t + 0.1, { f: 110, f2: 55, d: 0.5, v: 0.25 });
        Sfx.air(ctx, G, B, t + 0.1, { f0: 3000, f1: 150, q: 1, a: 0.01, d: 0.8, v: 0.06, type: 'lowpass' });
        break;
      }
      case 'lighton': {    // 照明が点く：蛍光灯のように数回瞬いて、唸りが上がる
        for (let i = 0; i < 3; i++) Sfx.chirp(ctx, D, t + i * 0.09, { f: 100, d: 0.03, v: 0.06, bits: 3, type: 'sawtooth' });
        Sfx.tone(ctx, B, t + 0.25, { f: 60, f2: 240, a: 0.4, d: 0.4, v: 0.06, type: 'triangle' });
        Sfx.air(ctx, G, B, t + 0.25, { f0: 300, f1: 3000, q: 1.2, a: 0.4, d: 0.3, v: 0.05 });
        Sfx.chirp(ctx, D, t + 0.62, { f: 1200, f2: 1800, d: 0.05, v: 0.03 });
        break;
      }
      case 'holo': {       // 完成形の光の輪郭が出る：ホログラムが立ち上がるさざめき
        Sfx.air(ctx, G, B, t, { f0: 400, f1: 6000, q: 5, a: 0.5, d: 0.4, v: 0.07, pan0: -0.3, pan1: 0.3 });
        Sfx.blips(ctx, D, t + 0.05, { n: 18, dur: 0.6, f0: 900, f1: 3600, v: 0.02, bits: 7, spread: 0.5 });
        Sfx.pad(ctx, B, t + 0.2, { notes: [293.7, 440, 587.3], a: 0.4, d: 0.9, v: 0.025 });
        break;
      }
      case 'grab': {       // アームが部品をつかむ：電磁石がつく「ブッ・カチ」
        const pan = o.pan ?? 0;
        Sfx.chirp(ctx, D, t, { f: 180, d: 0.08, v: 0.06, bits: 4, type: 'sawtooth', pan });
        Sfx.air(ctx, G, D, t + 0.02, { f0: 6000, f1: 3000, q: 1, a: 0.0008, d: 0.02, v: 0.18, type: 'highpass', pan0: pan, pan1: pan });
        Sfx.modal(ctx, D, t + 0.02, { f: 740, d: 0.15, v: 0.04, pan });
        break;
      }
      case 'snap': {       // 部品がはまる：澄んだ「カチン」＋きらめき（はまるたびに少し高く：o.i）
        const k = Math.pow(1.122, o.i || 0);
        Sfx.air(ctx, G, D, t, { f0: 9000, f1: 4000, q: 0.8, a: 0.0006, d: 0.02, v: 0.26, type: 'highpass' });
        Sfx.thump(ctx, D, t, { f: 170, f2: 80, d: 0.2, v: 0.26, drive: 1 });
        Sfx.fm(ctx, B, t, { f: 880 * k, ratio: 2.76, index: 1.4, d: 0.7, v: 0.045 });
        Sfx.air(ctx, G, B, t + 0.02, { f0: 4000, f1: 10000, q: 5, a: 0.05, d: 0.5, v: 0.04 });
        break;
      }
      case 'scan': {       // スキャン：輪が下から上へ通るたびに「ヒューン」と上がる（o.len 秒・2往復）
        const L = o.len || 1.6;
        for (let r = 0; r < 2; r++) { const tt = t + r * L / 2; Sfx.tone(ctx, B, tt, { f: 500, f2: 2200, a: L / 2 - 0.05, d: 0.04, v: 0.035, type: 'triangle' }); Sfx.air(ctx, G, B, tt, { f0: 800, f1: 7000, q: 7, a: L / 2 - 0.05, d: 0.05, v: 0.06 }); }
        for (let i = 0; i < 24; i++) Sfx.chirp(ctx, D, t + i * L / 24, { f: 2600 + (i % 3) * 600, d: 0.01, v: 0.018, bits: 7, pan: Math.sin(i * 0.9) * 0.5 });
        break;
      }
      case 'assembled': {  // 組み立て完了：完成と同じ系統で短めに（粒が上がる → 締まる → 和音）
        Sfx.blips(ctx, D, t, { n: 14, dur: 0.25, f0: 900, f1: 4200, v: 0.035 });
        const h = t + 0.26;
        Sfx.air(ctx, G, D, h, { f0: 9000, f1: 4000, q: 0.7, a: 0.001, d: 0.03, v: 0.2, type: 'highpass' });
        Sfx.thump(ctx, D, h, { f: 120, f2: 55, d: 0.7, v: 0.36 });
        Sfx.fm(ctx, B, h, { f: 587.3, ratio: 2.0, index: 2, d: 1.8, v: 0.06 });
        Sfx.pad(ctx, B, h, { notes: [146.8, 220, 293.7, 370, 440, 659.3], a: 0.05, d: 1.7, v: 0.03, open: [500, 6500, 1300] });
        break;
      }
      case 'release': {    // 分解：留め金が外れて部品が離れていく（「プシュ」＋下がるサーボ）
        Sfx.air(ctx, G, D, t, { f0: 5000, f1: 1500, q: 0.8, a: 0.002, d: 0.25, v: 0.14, type: 'highpass' });
        Sfx.chirp(ctx, D, t, { f: 2400, f2: 900, d: 0.08, v: 0.04 });
        Sfx.servo(ctx, B, t + 0.05, { f0: 1100, f1: 350, d: 1.2, v: 0.045, pan0: -0.4, pan1: 0.4 });
        Sfx.air(ctx, G, B, t + 0.1, { f0: 3000, f1: 400, q: 1.4, a: 0.3, d: 0.9, v: 0.06, pan0: 0.5, pan1: -0.5 });
        break;
      }
    }
  }

  // ---- ずっと鳴る音：待機の唸りと、手を置いている間の上がっていく音 ----
  startHum() {
    const ctx = this.ctx, G = this.g;
    this.hum = ctx.createGain(); this.hum.gain.value = 0; this.hum.connect(G.dry);
    [55, 110.4, 164.6].forEach((f, i) => { const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = [0.3, 0.22, 0.08][i]; o.connect(g); g.connect(this.hum); o.start(); });
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), ng = ctx.createGain(); s.buffer = G.noise; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = 500; ng.gain.value = 0.15; s.connect(lp); lp.connect(ng); ng.connect(this.hum); s.start();
    this.dw = ctx.createOscillator(); this.dw.type = 'triangle'; this.dwG = ctx.createGain(); this.dwG.gain.value = 0;
    const dwF = ctx.createBiquadFilter(); dwF.type = 'lowpass'; dwF.frequency.value = 3000;
    this.dw.connect(dwF); dwF.connect(this.dwG); this.dwG.connect(G.bus); this.dw.start();
  }
  // 毎フレーム：present＝ホイールが出ている度合い、dwell＝手を置いている進み具合（0なら無音）
  update(present, dwell) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.hum.gain.setTargetAtTime(0.06 * present, t, 0.3);
    this.dwG.gain.setTargetAtTime(dwell > 0.01 ? 0.03 + 0.03 * dwell : 0, t, 0.04);
    if (dwell > 0.01) this.dw.frequency.setTargetAtTime(300 * Math.pow(4, dwell), t, 0.03);
  }

  // ---- 部屋の環境音（11/16「背景の効果音や環境音。未来に合った音や ASMR」）----
  // ずっと鳴る層：空調の空気（柔らかいノイズ）・機械の息づかい（ゆっくり揺れる低い和音）・窓の外の遠い街（揺れる帯域のノイズ）。
  // 時々鳴る粒：空中モニターのさざめき（小さなデータ音）・ほこりのきらめき・遠くを飛ぶ乗り物・機械の小さなカチ。
  startAmbient() {
    const ctx = this.ctx, G = this.g;
    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(G.dry);
    this.ambWet = ctx.createGain(); this.ambWet.gain.value = 0; this.ambWet.connect(G.bus);   // 粒は残響に通して遠くに
    const noise = (type, f, q, v, lfoHz, lfoAmt, pan = 0) => {
      const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
      s.buffer = G.noise; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = v; p.pan.value = pan;
      if (lfoHz) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = lfoHz; lg.gain.value = lfoAmt; l.connect(lg); lg.connect(fl.frequency); l.start(); }
      s.connect(fl); fl.connect(g); g.connect(p); p.connect(this.amb); s.start(0, Math.random() * 1.5);
      return g;
    };
    this.ambVent = [noise('lowpass', 420, 0.5, 0.5, 0.07, 120, -0.3), noise('bandpass', 1400, 0.6, 0.08, 0.11, 400, 0.3)];   // 空調
    this.ambCity = noise('bandpass', 520, 0.9, 0.22, 0.05, 220, 0.0);                                                   // 遠い街
    // 機械の息づかい：低い和音の音量がゆっくり揺れる
    this.ambBreath = ctx.createGain(); this.ambBreath.gain.value = 0.5; this.ambBreath.connect(this.amb);
    [98, 146.8, 196.2].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.frequency.value = f; o.detune.value = i * 3; g.gain.value = 0.07 / (i + 1); l.frequency.value = 0.08 + i * 0.03; lg.gain.value = 0.05 / (i + 1); l.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(this.ambBreath); o.start(); l.start(); });
    this.ambNext = { holo: 0.5, dust: 1, fly: 6, tick: 3 };
    this.ambT = 0;
  }
  // 毎フレーム：room＝部屋の明るさ 0〜1、dim＝ホイールの2重目・詳細を開いている度合い 0〜1
  ambient(dt, room = 1, dim = 0) {
    if (!this.ctx || !this.amb || this.muted) return;
    const ctx = this.ctx, G = this.g, t = ctx.currentTime, k = (this.opts.ambient ?? 0.8) * (1 - 0.55 * dim);
    this.amb.gain.setTargetAtTime(0.11 * k, t, 0.5);
    this.ambWet.gain.setTargetAtTime(1.0 * k, t, 0.5);
    this.ambVent[0].gain.setTargetAtTime(0.5 * (0.35 + 0.65 * room), t, 0.8);   // 暗くすると空調が落ちる（静けさ）
    this.ambBreath.gain.setTargetAtTime(0.5 * (0.5 + 0.5 * room), t, 0.8);
    this.ambT += dt; const N = this.ambNext, at = this.ambT, rnd = (a, b) => a + Math.random() * (b - a), W = this.ambWet;
    if (at > N.holo) {      // 空中モニター：左右の壁から小さなデータ音が数個（ASMR のささやき程度）
      N.holo = at + rnd(0.25, 1.6); const pan = Math.random() < 0.5 ? rnd(-0.9, -0.5) : rnd(0.5, 0.9), n = 1 + (Math.random() * 4 | 0);
      for (let i = 0; i < n; i++) Sfx.chirp(ctx, W, t + i * rnd(0.03, 0.07), { f: rnd(1800, 5200), d: rnd(0.006, 0.02), v: rnd(0.006, 0.014), bits: 7, pan });
    }
    if (at > N.dust) {      // ほこりのきらめき：とても高く小さな正弦
      N.dust = at + rnd(0.6, 2.2);
      Sfx.tone(ctx, W, t, { f: rnd(5500, 9500), a: 0.003, d: rnd(0.15, 0.4), v: rnd(0.003, 0.007), pan: rnd(-0.8, 0.8) });
    }
    if (at > N.fly) {       // 窓の外を飛ぶ乗り物：遠くで左右に流れる（ドップラーで少し下がる）
      N.fly = at + rnd(9, 22); const dir = Math.random() < 0.5 ? 1 : -1, L = rnd(2.5, 4);
      Sfx.air(ctx, G, W, t, { f0: rnd(900, 1400), f1: rnd(500, 700), q: 3, a: L * 0.5, d: L * 0.5, v: 0.02, pan0: -0.9 * dir, pan1: 0.9 * dir });
      Sfx.tone(ctx, W, t, { f: rnd(380, 520), f2: rnd(300, 360), a: L * 0.5, d: L * 0.5, v: 0.004, type: 'triangle', pan: 0 });
    }
    if (at > N.tick) {      // 機械の小さなカチ・サーボの一瞬（部屋が明るい時だけ）
      N.tick = at + rnd(3, 9);
      if (room > 0.5) { const pan = rnd(-0.7, 0.7); Math.random() < 0.6 ? Sfx.clicks(ctx, G, W, t, { n: 2 + (Math.random() * 3 | 0), dur: 0.15, accel: 1, v: 0.025, spread: 0.1 }) : Sfx.servo(ctx, W, t, { f0: rnd(500, 800), f1: rnd(900, 1300), d: rnd(0.15, 0.35), v: 0.008, pan0: pan, pan1: pan }); }
    }
  }

  // 書き出し用：一つの音を OfflineAudioContext で作って AudioBuffer を返す
  static async render(name, sec = 3, o = {}, opts = { volume: 1.0, reverb: 0.3 }) {
    const sr = 48000, ctx = new OfflineAudioContext(2, Math.ceil(sr * sec), sr);
    const G = Sfx.graph(ctx, opts);
    Sfx.synth(ctx, G, name, 0.02, o);
    return ctx.startRendering();
  }
}
