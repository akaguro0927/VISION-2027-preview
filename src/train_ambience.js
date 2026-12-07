// 新幹線個室 2127 の環境音（12/05 あやと「環境音はほしいな。アナウンスとか未来の電車の音とか。そとの広告の音が流れていくように聞こえるところがあったりとか」）
// 音のファイルは使わず、Web Audio でその場で作る。
//   走る音：低いうなり・風・磁気浮上の細い音、ときどき高架の柱をくぐる音
//   アナウンス：チャイム。読み上げ（日本語の声があれば）は3回に1回だけ・小さく（声は控えめに）
//   外の広告：短い広告の音が、窓の外を前（画面の左）から後ろ（右）へ流れて過ぎる。過ぎる時に音が下がる（ドップラー）
//   雨：窓の雨の強さ（getRain が 0〜1 を返す）に合わせてガラスに当たる音
// 使い方：startAmbience({ getRain, getSpeed }) → { setMute(on), toggleMute(), ctx }。?nosound で鳴らさない。最初に触った時に音が出る（ブラウザの決まり）
export function startAmbience({ getRain = () => 0, getSpeed = () => 1, volume = 0.8 } = {}) {
  if (new URLSearchParams(location.search).has('nosound')) return { setMute() {}, toggleMute() {}, ctx: null };
  const ctx = new AudioContext();
  const master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.connect(master);
  const bus = ctx.createGain(); bus.connect(comp);

  // ---- 雑音の元 ----
  function noiseBuf(kind, sec = 4) {
    const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let last = 0, b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else if (kind === 'pink') { b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056; d[i] = (b0 + b1 + b2 + w * 0.05) * 1.6; }
        else d[i] = w;
      }
    }
    return b;
  }
  const BUF = { brown: noiseBuf('brown'), pink: noiseBuf('pink'), white: noiseBuf('white', 2) };
  function loopNoise(kind) { const s = ctx.createBufferSource(); s.buffer = BUF[kind]; s.loop = true; s.loopStart = Math.random(); s.start(); return s; }
  function filt(type, f, q = 0.7) { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }
  function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function lfo(freq, depth, target, offset = 0) { const o = ctx.createOscillator(); o.frequency.value = freq; const g = gain(depth); o.connect(g); g.connect(target); o.start(ctx.currentTime + offset); return o; }

  // ---- 走る音（ずっと） ----
  const ride = gain(0); ride.connect(bus);
  { const s = loopNoise('brown'), f = filt('lowpass', 140), g = gain(0.55); s.connect(f); f.connect(g); g.connect(ride); lfo(0.13, 0.12, g.gain); }      // 低いうなり
  { const s = loopNoise('pink'), f = filt('bandpass', 520, 0.5), g = gain(0.10); s.connect(f); f.connect(g); g.connect(ride); lfo(0.07, 0.04, g.gain); lfo(0.05, 160, f.frequency); }   // 風
  for (const [fq, v] of [[73.4, 0.05], [146.8, 0.022], [220.2, 0.008]]) {   // 磁気浮上のうなり（少し揺れる）
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fq; const g = gain(v); o.connect(g); g.connect(ride); o.start(); lfo(0.3 + Math.random() * 0.2, fq * 0.004, o.frequency);
  }
  { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1868; const g = gain(0.0045); const p = ctx.createStereoPanner(); p.pan.value = 0.3; o.connect(g); g.connect(p); p.connect(ride); o.start(); lfo(4.2, 6, o.frequency); lfo(0.11, 0.002, g.gain); }   // 細い高い音
  ride.gain.setTargetAtTime(1, ctx.currentTime + 0.2, 1.5);

  // 高架の柱をくぐる「スッ」（左から右へ）
  function whoosh() {
    const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = BUF.white;
    const f = filt('bandpass', 900, 1.2), g = gain(0), p = ctx.createStereoPanner();
    f.frequency.setValueAtTime(1600, t); f.frequency.exponentialRampToValueAtTime(380, t + 0.9);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.10, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.0);
    p.pan.setValueAtTime(-0.7, t); p.pan.linearRampToValueAtTime(0.8, t + 1.0);
    s.connect(f); f.connect(g); g.connect(p); p.connect(bus); s.start(t); s.stop(t + 1.1);
  }

  // ---- 雨がガラスに当たる音 ----
  const rainG = gain(0); rainG.connect(bus);
  { const s = loopNoise('white'), f = filt('highpass', 2400), f2 = filt('lowpass', 7000), g = gain(0.08); s.connect(f); f.connect(f2); f2.connect(g); g.connect(rainG); }
  function drip() {   // ときどき大きな粒
    const t = ctx.currentTime, o = ctx.createOscillator(), g = gain(0), p = ctx.createStereoPanner();
    o.type = 'sine'; o.frequency.setValueAtTime(1800 + Math.random() * 1600, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.05);
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.03 * getRain(), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    p.pan.value = 0.2 + Math.random() * 0.7; o.connect(g); g.connect(p); p.connect(bus); o.start(t); o.stop(t + 0.08);
  }

  // ---- アナウンス ----
  function bell(f, t, v = 0.08, dur = 1.6) {
    for (const [m, a] of [[1, 1], [2.01, 0.35], [3.02, 0.12], [4.2, 0.05]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * m; const g = gain(0);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / m ** 0.3);
      o.connect(g); g.connect(annBus); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  const annBus = gain(1); { const f = filt('highpass', 300); annBus.disconnect(); annBus.connect(f); f.connect(bus); }   // 天井の小さなスピーカーの感じ
  const ANN = [
    ['まもなく、第七区、セブンス・ワードです。お出口は右側です。', 'We will soon arrive at the Seventh Ward. The doors on the right side will open.'],
    ['本日も、ご乗車ありがとうございます。この列車は、時速六百キロで、静かに走行しています。', 'Thank you for traveling with us. This train is running quietly at six hundred kilometers per hour.'],
    ['窓の外の広告は、見るだけでお店に入れます。気になる看板を、指さしてください。', 'Point at any sign outside the window to step into the store.'],
  ];
  let annI = 0, annN = 0;
  const voices = () => (window.speechSynthesis ? speechSynthesis.getVoices() : []);
  function say(text, lang) {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = lang === 'ja-JP' ? 1.0 : 0.98; u.pitch = 1.05; u.volume = 0.3 * (muted ? 0 : 1);
    const v = voices().find(v => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)) && /Nanami|Haruka|Ayumi|Sayaka|Female|Aria|Jenny|Zira/i.test(v.name)) || voices().find(v => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)));
    if (!v) return; u.voice = v; speechSynthesis.speak(u);
  }
  function announce() {
    const t = ctx.currentTime + 0.05;
    [659.3, 523.3, 784.0, 1046.5].forEach((f, i) => bell(f, t + i * 0.32, 0.07));
    const [ja, en] = ANN[annI++ % ANN.length];
    if (++annN % 3 === 1) setTimeout(() => say(ja, 'ja-JP'), 1700);   // 12/05「声はあまり鳴らさないでほしい」：読み上げは3回に1回だけ（ほかはチャイムだけ）。英語は読まない
  }

  // ---- 外の広告の音が流れて過ぎる ----
  // 聞く人は画面の前。電車は画面の左へ進むので、外の物は左前から来て右後ろへ過ぎる
  const outBus = gain(1); { const f = filt('lowpass', 2600, 0.5); outBus.disconnect(); outBus.connect(f); f.connect(bus); }   // ガラスごしでこもる
  const AD = [
    { name: 'noodle', notes: [523.3, 659.3, 784, 659.3, 880], wave: 'triangle', step: 0.16 },
    { name: 'robot', notes: [392, 587.3, 784, 1174.7], wave: 'square', step: 0.12 },
    { name: 'drink', notes: [880, 1108.7, 1318.5, 1760, 1318.5], wave: 'sine', step: 0.10 },
    { name: 'city', notes: [261.6, 329.6, 392, 523.3, 392, 329.6], wave: 'sawtooth', step: 0.14 },
  ];
  function passAd(ad = AD[(Math.random() * AD.length) | 0]) {
    const t0 = ctx.currentTime + 0.05, dur = 3.6 + Math.random() * 1.4, side = 4 + Math.random() * 6;   // 窓から看板までの距離（m）
    const pan = ctx.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 3; pan.rolloffFactor = 1.2;
    const g = gain(0.0); g.connect(pan); pan.connect(outBus);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.5, t0 + 0.4); g.gain.setValueAtTime(0.5, t0 + dur - 0.6); g.gain.linearRampToValueAtTime(0, t0 + dur);
    // 位置：左前（x=-28）→ 右後ろ（x=+28）。窓は右なので少し右寄り
    const N = 40, xs = new Float32Array(N), det = new Float32Array(N), v = 56 / dur;
    for (let i = 0; i < N; i++) { const x = -28 + 56 * i / (N - 1); xs[i] = x; det[i] = -1200 * Math.log2(1 + (v * x / Math.hypot(x, side)) / 343); }   // 近づく時は高く、離れると低く
    pan.positionX.setValueCurveAtTime(xs, t0, dur); pan.positionY.value = 1; pan.positionZ.value = -side * 0.3;
    // 広告の短い音（くり返し）
    let t = t0; const oscs = [];
    while (t < t0 + dur - 0.2) {
      for (const f of ad.notes) {
        if (t > t0 + dur - 0.2) break;
        const o = ctx.createOscillator(); o.type = ad.wave; o.frequency.value = f; const eg = gain(0);
        eg.gain.setValueAtTime(0, t); eg.gain.linearRampToValueAtTime(ad.wave === 'sine' ? 0.22 : 0.09, t + 0.01); eg.gain.exponentialRampToValueAtTime(0.0005, t + ad.step * 1.6);
        o.connect(eg); eg.connect(g); o.start(t); o.stop(t + ad.step * 1.8); oscs.push(o); t += ad.step;
      }
      t += ad.step * 2;
    }
    for (const o of oscs) { try { o.detune.setValueCurveAtTime(det, t0, dur); } catch {} }
    // 12/05「声はあまり鳴らさないでほしい」：広告の声のようなざわめきは鳴らさない
  }

  // ---- 時間割 ----
  let muted = false, nextWhoosh = 3, nextAd = 6, nextAnn = 40, nextDrip = 0;
  const startT = performance.now();
  setInterval(() => {
    if (ctx.state !== 'running') return;
    const T = (performance.now() - startT) / 1000, sp = getSpeed(), r = getRain();
    rainG.gain.setTargetAtTime(r * 1.0, ctx.currentTime, 0.8);
    ride.gain.setTargetAtTime(0.35 + 0.65 * Math.min(1, sp), ctx.currentTime, 1.2);
    if (sp > 0.2 && T > nextWhoosh) { whoosh(); nextWhoosh = T + 6 + Math.random() * 9; }
    if (sp > 0.2 && T > nextAd) { passAd(); nextAd = T + 14 + Math.random() * 16; }
    if (T > nextAnn) { announce(); nextAnn = T + 150 + Math.random() * 60; }
    if (r > 0.15 && T > nextDrip) { drip(); nextDrip = T + 0.08 + Math.random() * 0.5 / r; }
  }, 50);

  const resume = () => { if (ctx.state !== 'running') ctx.resume(); };
  addEventListener('pointerdown', resume); addEventListener('keydown', resume);
  function setMute(on) { muted = on; master.gain.setTargetAtTime(on ? 0 : volume, ctx.currentTime, 0.1); if (on && window.speechSynthesis) speechSynthesis.cancel(); }
  return { ctx, setMute, toggleMute() { setMute(!muted); return muted; }, announce, passAd, whoosh };
}
