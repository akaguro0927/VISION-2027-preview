// 声のアシスタントの画面側。V キーを押している間だけマイクの音をため、離したら声のサーバー（tools/voice, :8091）へ送る。
// 返ってきた声（wav）を鳴らし、画面の下に状態の印を出す（画面内の文字は英字のみ）。
// - ?novoice で切る。サーバーが居なければ印に OFFLINE と出すだけで、作品の他の部分は止めない
// - 展示では V キーを押しボタン（USB のフットスイッチ等）に割り当てる想定
// - window.__vw.voice.ask('テキスト') で文字から試せる（自動テスト用）
import { isExhibitShortcut } from './exhibit_shortcut.js';
import { runVoice } from './voicecmd.js';
import { NEAR, rms, pickNear } from './voice_gate.js';

const params = new URLSearchParams(location.search);
const SRV = params.get('voice') || 'http://127.0.0.1:8091';
const OFF = params.has('novoice');
const micId = params.get('mic');
const ratio = params.get('near') === '' ? NEAR.ratio : Number(params.get('near'));
const near = Number.isFinite(ratio) && ratio > 0 ? { ...NEAR, ratio } : null;
const KEY = 'v';
const PRE_MS = 300;   // 押す前から取っておく音の長さ

const css = `
#voice{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;
  font:600 11px/1 "Segoe UI",system-ui,sans-serif;letter-spacing:.18em;color:#9fdcec;pointer-events:none;z-index:20;
  padding:8px 16px 8px 10px;border:1px solid rgba(65,220,255,.25);border-radius:99px;background:rgba(4,10,14,.55);
  backdrop-filter:blur(6px);transition:opacity .3s,border-color .3s}
#voice.idle{opacity:.55}
#voice .orb{width:18px;height:18px;border-radius:50%;border:2px solid #41dcff;box-shadow:0 0 10px #41dcff88;transition:transform .08s}
#voice.listen{border-color:#41dcff;color:#dff8ff} #voice.listen .orb{background:#41dcff55}
#voice.think .orb{border-color:#ffb547;box-shadow:0 0 10px #ffb54788;animation:vspin 1s linear infinite;border-right-color:transparent}
#voice.speak .orb{background:#ffb54766;border-color:#ffb547}
#voice.off{opacity:.35;color:#6d7f86} #voice.off .orb{border-color:#6d7f86;box-shadow:none}
@keyframes vspin{to{transform:rotate(360deg)}}`;

export class Voice {
  constructor() {
    this.state = 'idle'; this.press = null; this.chunks = []; this.level = 0; this.last = null; this.busy = false;
    this.responses = new AbortController();
    this.conversation = null;
    this.floor = 0.005;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'voice';
    this.el.innerHTML = '<div class="orb"></div><span></span>';
    document.body.appendChild(this.el);
    this.orb = this.el.querySelector('.orb'); this.label = this.el.querySelector('span');
    this.set('idle');
    addEventListener('keydown', (e) => { if (e.key.toLowerCase() === KEY && isExhibitShortcut(e)) this.start(); });
    addEventListener('keyup', (e) => { if (e.key.toLowerCase() === KEY && this.press) this.stop(); });
    addEventListener('blur', () => this.cancel());
    const cancelConversation = () => {
      if (this.conversation) {
        // The next visitor gets a fresh ID even if the voice service is offline during handoff.
        const previous = this.conversation;
        this.conversation = null;
        fetch(SRV + '/conversation/end?session=' + previous, { method: 'POST', keepalive: true }).catch(() => {});
      }
      this.responses.abort();
      this.responses = new AbortController();
      this.busy = false;
      this.cancel();
    };
    addEventListener('pagehide', cancelConversation);
    addEventListener('vision:visitor-resetting', cancelConversation);
    if (params.has('miclist')) this.listMics();
    this.ping();
  }

  set(s) {
    this.state = s; this.el.className = s;
    this.label.textContent = { idle: 'HOLD V  TALK', listen: 'LISTENING', think: 'THINKING', speak: 'SPEAKING', off: 'VOICE OFFLINE' }[s];
  }

  async listMics() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      console.table(devices.filter(d => d.kind === 'audioinput').map(({ label, deviceId }) => ({ label, deviceId })));
    } catch (err) { console.warn('voice: microphone list', err); }
  }

  async ping() {
    try { const r = await fetch(SRV + '/health'); this.online = r.ok; } catch { this.online = false; }
    if (!this.busy && !this.press) this.set(this.online ? 'idle' : 'off');
    setTimeout(() => this.ping(), this.online ? 15000 : 5000);
  }

  async mic(press) {
    if (this.stream) return;
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: !near, channelCount: 1 };
    if (micId) audio.deviceId = { exact: micId };
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    if (this.press !== press) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    if (params.has('miclist')) this.listMics();
    this.stream = stream;
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    // ScriptProcessor は古いが、ここでは押している間の生の音をためるだけなので十分
    this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
    // 押す前の少しの音（PRE_MS）も取っておく。V を押すのと同時に話し始めても、最初の音が切れない
    // （11/27 マイクの試しで「百年後の家は」が「年後の家は」になった）。2回目からの押下で効く
    this.pre = []; this.preLen = 0;
    const preMax = this.ctx.sampleRate * PRE_MS / 1000;
    this.proc.onaudioprocess = (ev) => {
      const x = ev.inputBuffer.getChannelData(0);
      this.level = rms(x);
      if (near && this.state === 'idle') {
        // 突発音で線を跳ね上げず、持続する会場の雑音には少しずつ追従する。
        const ambient = Math.min(this.level, this.floor * 2 + 0.002);
        this.floor = this.floor * 0.97 + ambient * 0.03;
      }
      // near の時は、押す前の音も押している間の音も「音と大きさの組」でためる（門の判定をそろえるため）
      const samples = new Float32Array(x);
      const chunk = near ? { x: samples, level: this.level } : samples;
      if (this.state === 'listen') {
        this.chunks.push(chunk);
        this.orb.style.transform = `scale(${1 + Math.min(0.8, this.level * 8)})`;
        return;
      }
      this.pre.push(chunk); this.preLen += samples.length;
      const len = (c) => (near ? c.x : c).length;
      while (this.pre.length > 1 && this.preLen - len(this.pre[0]) >= preMax) this.preLen -= len(this.pre.shift());
    };
    src.connect(this.proc); this.proc.connect(this.ctx.destination);
  }

  async start() {
    if (OFF || this.busy || !this.online || this.press) return;
    const press = {};
    this.press = press;
    try {
      await this.mic(press);
      if (this.press !== press) return;
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      if (this.press !== press) return;
    } catch (e) {
      if (this.press !== press) return;
      console.warn('voice: mic', e);
      this.cancel();
      this.set('off');
      return;
    }
    this.audio?.pause();
    this.chunks = this.pre ?? []; this.pre = []; this.preLen = 0; this.set('listen');
  }

  cancel() {
    this.press = null;
    this.chunks = [];
    this.orb.style.transform = '';
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {});
    this.ctx = null;
    if (!this.busy) this.set(this.online ? 'idle' : 'off');
  }

  async stop() {
    if (!this.press) return;
    this.press = null;
    if (this.state !== 'listen') {
      this.cancel();
      return;
    }
    this.orb.style.transform = '';
    let chunks = this.chunks;
    this.chunks = [];
    if (near) {
      const result = pickNear(chunks, this.floor, near);
      if (!result.ok) {
        this.set('idle');
        this.label.textContent = 'VOICE TOO QUIET';
        return;
      }
      chunks = result.keep;
    }
    const pcm = this.to16k(chunks, this.ctx.sampleRate);
    if (pcm.length < 16000 * 0.3) { this.set('idle'); return; }
    await this.send('/talk', pcm.buffer, 'application/octet-stream');
  }

  ask(text) { return this.send('/ask', JSON.stringify({ text }), 'application/json'); }

  // 答えは1行ずつの JSON で順に届く（?stream=1）。届いた声から順に鳴らし、鳴っている間に次の文を受け取る。
  //   heard → say（決まった答え1つ／AI は1文ずつ／遅い機体だけ先にひと言）→ done
  async send(path, body, type) {
    const { signal } = this.responses;
    this.busy = true; this.set('think');
    let chain = Promise.resolve();
    let applied = true;
    try {
      this.conversation ??= Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte => byte.toString(16).padStart(2, '0')).join('');
      const r = await fetch(SRV + path + '?stream=1&session=' + this.conversation, { method: 'POST', headers: { 'Content-Type': type }, body, signal });
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await rd.read();
        if (done || signal.aborted) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while (!signal.aborted && (i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line) continue;
          const m = JSON.parse(line);
          // キャラや字幕を後で足す時の受け口（type: heard / say / done）
          if (m.type === 'cmd') {
            applied = await runVoice(m, signal);
            if (signal.aborted) break;
            m.applied = applied;
          }
          if (!applied && m.kind === 'cmd') {
            if (m.type === 'say') continue;
            m.kind = 'unavailable';
            m.reply = 'この画面では操作できません。';
          }
          window.dispatchEvent(new CustomEvent('vw-voice', { detail: m }));
          if (m.type === 'say' && m.wav) chain = chain.then(() => { if (!signal.aborted) return this.play(m.wav, signal); });
          if (m.type === 'done') this.last = m;
        }
      }
    } catch (e) { if (!signal.aborted) console.warn('voice:', e); }
    await chain;
    if (signal.aborted) return;
    this.busy = false; this.set(this.online ? 'idle' : 'off');
    if (!applied && this.online) this.label.textContent = 'UNAVAILABLE HERE';
    return this.last;
  }

  play(b64, signal) {
    return new Promise((done) => {
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bin], { type: 'audio/wav' }));
      const audio = this.audio = new Audio(url);
      this.set('speak');
      const end = () => {
        if (!audio.onended) return;
        audio.onended = audio.onerror = null;
        signal.removeEventListener('abort', cancel);
        URL.revokeObjectURL(url);
        if (!signal.aborted) this.set('think');
        done();
      };
      const cancel = () => { audio.pause(); end(); };
      signal.addEventListener('abort', cancel, { once: true });
      audio.onended = audio.onerror = end;
      audio.play().catch(end);
    });
  }

  // マイクの音（例 48kHz の Float32）を 16kHz の 16bit に変換
  to16k(chunks, rate) {
    const n = chunks.reduce((a, c) => a + c.length, 0), x = new Float32Array(n);
    let o = 0; for (const c of chunks) { x.set(c, o); o += c.length; }
    const k = rate / 16000, m = Math.floor(n / k), y = new Int16Array(m);
    for (let i = 0; i < m; i++) {
      const a = Math.floor(i * k), b = Math.min(n, Math.floor((i + 1) * k));
      let s = 0; for (let j = a; j < b; j++) s += x[j];
      const v = s / Math.max(1, b - a);
      y[i] = Math.max(-32768, Math.min(32767, v * 32767));
    }
    return y;
  }
}

if (!OFF) {
  const v = new Voice();
  window.__voice = v;   // main.js が window.__vw を作り直しても消えないよう別の名前に置く
}
