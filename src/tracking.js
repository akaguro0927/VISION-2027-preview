// Webカメラ1台で「頭の位置（奥行き用）」と「手の位置（ホイール操作用）」を取る。
// MediaPipe Tasks (FaceLandmarker / HandLandmarker) をブラウザの GPU で動かす。
// face/hands は画面中心を原点とする cm。observation は画像上の全候補。
import { OwnerHands } from './owner_hands.js';
import { OperatorLock } from './operator.js';
import { browserFace, browserHand } from './observations.js';
import { OBSERVATION_HOLD_MS as WINTD_HOLD_MS } from './observation_age.js';
const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
export { WINTD_HOLD_MS };
// 同じ展示 PC の Python とブラウザで、時計の刻み方に少し差が出る。未来側のずれは最大50msまで許す。
const WINTD_CLOCK_SKEW_MS = 50;
const HAND_GAIN = 1.6;

// 画面の端を越える座標も MediaPipe の正しい出力。値を丸めず、受信時に形だけを確かめる。
function isPoint(p) {
  return Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

function isWintdFrame(w) {
  if (!w || !Number.isSafeInteger(w.w) || w.w <= 0 || !Number.isSafeInteger(w.h) || w.h <= 0) return false;
  if (w.faces === undefined && w.hands === undefined) return false;
  // 顔だけ、手だけのフレームも受け取れる。送られなかった方は検出なしとして扱う。
  const { faces = [], hands = [] } = w;
  return Array.isArray(faces) && faces.every(f => f && isPoint(f.eyeL) && isPoint(f.eyeR))
    && Array.isArray(hands) && hands.every(h => h && isPoint(h.palm)
      && typeof h.open === 'boolean' && (h.fist === undefined || typeof h.fist === 'boolean')
      && (h.roll == null || Number.isFinite(h.roll)));
}

export class Tracker {
  constructor(getConfig, { selectOperator = false } = {}) {
    this.operator = selectOperator ? new OperatorLock() : null;
    this.ownerHands = selectOperator ? new OwnerHands() : null;
    this.operatorInputStarted = false;
    this.getConfig = getConfig;
    this.status = 'off';           // off | starting | running | error
    this.message = '';
    this.face = null;              // { x, y, z } cm
    this.hands = [];               // [{ x, y, open }] cm（画面の面上の位置）
    this.inputEpoch = 0;           // 別の描画ループにも、手の追跡が途中で切れたことを伝える
    this.observation = null;       // 撮影した新しいコマが来るまで候補はない
    this._frameTimes = [];
    this.observationListeners = new Set();
  }

  clearWintdInput() {
    this.inputEpoch++;
    this.operator?.reset();
    this.ownerHands?.reset();
    // wintd は新しい接続に直前のコマを再送する。切断前の入力を新しい操作に使わない。
    this._wintdIgnoreThroughMs = Math.max(Date.now(), this._wintdIgnoreThroughMs ?? 0);
    this._wintdNeedsNeutral = true;
    this._holds = null;
    this._wintd = null;
    this.observation = null;
    this._wintdAt = this._faceSeen = 0;
    this.face = null;
    // 車窓のホイールとトーク画面には同じ配列が渡っている。次の描画を待たずに取り消す。
    this.hands.length = 0;
    this._frameTimes.length = 0;
  }

  // wintd（Windows 版 appletd、tools/wintd）が動いていれば、そちらの追跡結果を WebSocket で受け取る
  connectWintd(url) {
    return new Promise((resolve) => {
      const ws = new WebSocket(url);
      let pending = true;
      const finish = (ok) => {
        if (!pending) return;
        pending = false;
        clearTimeout(timeout);
        resolve(ok);
      };
      const timeout = setTimeout(() => { finish(false); ws.close(); }, 1500);
      ws.onopen = () => {
        if (!pending) return;
        this.ws = ws;
        this.source = 'wintd';
        this.operatorInputStarted = !!this.operator;
        this.status = 'running';
        this.message = 'wintd';
        finish(true);
      };
      ws.onerror = () => finish(false);
      ws.onmessage = (e) => {
        if (this.ws !== ws) return;
        let frame;
        try { frame = JSON.parse(e.data); } catch { return; }
        if (!isWintdFrame(frame)) return;
        const receivedAt = performance.now();
        let age = 0; // 撮影時刻のない旧形式は受信時刻から数える。
        if (frame.t !== undefined) {
          if (!Number.isFinite(frame.t)) return;
          const nowMs = Date.now();
          const captureMs = frame.t * 1000; // wintd.py の time.time() は Unix 秒
          age = nowMs - captureMs;
          if (age > WINTD_HOLD_MS || age < -WINTD_CLOCK_SKEW_MS) return;
          // 時計が大きく戻された時だけ、それ以前の時刻との前後関係をリセットする。
          if (captureMs <= this._wintdIgnoreThroughMs && this._wintdIgnoreThroughMs <= nowMs + WINTD_CLOCK_SKEW_MS) return;
          this._wintdIgnoreThroughMs = captureMs;
        }
        this._wintdAt = receivedAt;
        this.receiveWintdObservation(frame, receivedAt - Math.max(0, age));
      };
      ws.onclose = () => {
        finish(false);
        if (this.ws !== ws) return;
        this.ws = null;
        this.clearWintdInput();
        this.status = 'off';
        this.source = null;
        this.message = 'wintd が止まりました（つなぎ直します）';
        this._retry = setTimeout(() => this.start(), 2000);
      };
    });
  }

  async start() {
    if (this._starting || this.status === 'running') return this._starting;
    this._starting = this.startCamera();
    try { await this._starting; } finally { this._starting = null; }
  }

  async startCamera() {
    clearTimeout(this._retry);
    // 車窓の C キーは実行中の接続も開き直す。古い接続から届く最後の通知は使わない。
    if (this.ws) {
      const previous = this.ws;
      this.ws = null;
      this.source = null;
      this.clearWintdInput();
      previous.close();
    }
    this.status = 'starting';
    this.message = 'カメラを準備中…';
    const c0 = this.getConfig().camera;
    if ((c0.source || 'auto') !== 'browser') {
      // wintd は起動に数秒かかるので、少しのあいだ繰り返し接続を試す
      const until = performance.now() + (c0.wintdWaitSec ?? 12) * 1000;
      while (performance.now() < until) {
        if (await this.connectWintd(c0.wintdUrl || 'ws://127.0.0.1:8765')) return;
        this.message = 'wintd を待っています…';
        await new Promise(r => setTimeout(r, 1000));
      }
    }
    if (c0.source === 'wintd') {
      // ブラウザはカメラに触らない（触ると wintd がカメラを開けなくなる）。wintd が立つまで待ち続ける
      this.status = 'off'; this.message = 'wintd を待っています…（start.bat で起動）';
      this._retry = setTimeout(() => this.start(), 3000);
      return;
    }
    this.source = 'browser';
    try {
      const cfg = this.getConfig().camera;
      let deviceId;
      const devs = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const want = (cfg.labelContains || '').toLowerCase();
      const hit = devs.find(d => d.kind === 'videoinput' && want && d.label.toLowerCase().includes(want));
      if (hit) deviceId = hit.deviceId;
      // 11/19 GitHub Pages で起動しない時に訳が分かるよう、カメラを開く所と追跡の AI を読む所を分けて、訳ごとに案内する
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: cfg.videoW || 1280 }, height: { ideal: cfg.videoH || 720 }, frameRate: { ideal: 30 } },
          audio: false,
        });
      } catch (e) {
        // 決まった名前のカメラが無い・高い解像度を受け付けない時は、条件を外してもう一度
        if (e.name === 'OverconstrainedError' || e.name === 'NotFoundError') stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        else throw e;
      }
      const video = document.createElement('video');
      video.playsInline = true; video.muted = true; video.srcObject = stream;
      await video.play();
      this.video = video;
      this.message = '追跡の AI を読み込み中…';

      const vision = await import('@mediapipe/tasks-vision');
      const fs = await vision.FilesetResolver.forVisionTasks(VISION_URL);
      // GPU で作れない機体（ドライバ・ブラウザの設定）では CPU で作り直す
      const make = async (Kind, opts) => {
        try { return await Kind.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' } }); }
        catch (e) { console.warn('[tracking] GPU で作れないので CPU で作る', e); return await Kind.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' } }); }
      };
      this.faceLm = await make(vision.FaceLandmarker, { baseOptions: { modelAssetPath: FACE_MODEL }, runningMode: 'VIDEO', numFaces: cfg.maxFaces ?? 3, minFaceDetectionConfidence: cfg.faceDetectionConfidence ?? 0.5 });
      if (cfg.trackHands) this.handLm = await make(vision.HandLandmarker, { baseOptions: { modelAssetPath: HAND_MODEL }, runningMode: 'VIDEO', numHands: cfg.maxHands ?? 4, minHandDetectionConfidence: cfg.handDetectionConfidence ?? 0.5 });
      this.status = 'running';
      this.operatorInputStarted = !!this.operator;
      this.message = '';
    } catch (err) {
      console.warn('[tracking]', err);
      this.status = 'error';
      const n = err?.name || '';
      this.errorName = n;
      this.message = !window.isSecureContext ? 'カメラは https か localhost のページでしか使えません'
        : n === 'NotAllowedError' || n === 'SecurityError' ? 'カメラが許可されていません（アドレス欄の左のマークから「カメラ：許可」にして、押してつなぎ直す）'
        : n === 'NotReadableError' || n === 'AbortError' ? 'ほかのアプリ（wintd・Zoom など）がカメラを使っています（閉じてから押してつなぎ直す）'
        : n === 'NotFoundError' ? 'カメラが見つかりません（つないでから押してつなぎ直す）'
        : `カメラを使えません：${n || err?.message || '不明'}（押してつなぎ直す・マウスでも操作できます）`;
      this.video?.srcObject?.getTracks?.().forEach(t => t.stop()); this.video = null;
    }
  }

  // 毎フレーム呼ぶ。screen = { widthCm, heightCm }
  // 目の外側の端 2 点（画像の 0..1、左上が原点）から、見る人の目の位置（cm）を出す
  faceFrom(a, b, aspect, screen, now) {
    const cfg = this.getConfig().camera;
    const t = Math.tan((cfg.hfovDeg * Math.PI) / 360);
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
    const span = Math.hypot(b[0] - a[0], (b[1] - a[1]) * aspect);
    const d = cfg.eyeSpanCm / (2 * t * Math.max(span, 1e-3));
    const x = (0.5 - cx) * 2 * d * t;
    const y = (0.5 - cy) * 2 * d * t * aspect + screen.heightCm / 2 + cfg.aboveScreenCm;
    this.face = { x, y, z: Math.max(20, d) };
    this._faceSeen = now;
  }

  handFrom(p, open, screen, fist = false, roll = null) {
    return { x: (0.5 - p[0]) * screen.widthCm * HAND_GAIN, y: (0.5 - p[1]) * screen.heightCm * HAND_GAIN, open, fist: !!fist, roll };
  }

  receiveWintdObservation(frame, sampleAt) {
    // 途中のコマにも、観客の手がどこから入ったかを示す手掛かりがある。
    // 選別は撮影順に行い、画面に配る分は最新の1コマだけを残す。
    this.expireObservation(sampleAt);
    this._wintd = this.useObservation(sampleAt, frame.h / frame.w, frame.faces || [], frame.hands || []);
  }

  // D 表示は直近 1 秒の選別済み観測数。入力が止まれば、描画を続けても 0 に戻る。
  recentFrames(now) {
    while (this._frameTimes.length && this._frameTimes[0] <= now - 1000) this._frameTimes.shift();
    return this._frameTimes.length;
  }

  get fps() { return this.recentFrames(performance.now()); }

  recordObservation(timeMs) {
    this.recentFrames(timeMs);
    this._frameTimes.push(timeMs);
    for (const count of this.observationListeners) count(timeMs, this.operator?.state);
  }

  useObservation(now, aspect, faces, hands, screen = null, force = false) {
    this.operatorInputStarted = !!this.operator;
    this.observation = { timeMs: now, aspect, faces, hands };
    const face = this.operator ? this.operator.observe(faces, now, this.operatorGraceMs(), force) : faces[0];
    if (!force && this.status === 'running') this.recordObservation(now);
    if (this.operator) {
      if (force) this.ownerHands.reset();
      hands = this.ownerHands.select(hands, this.operator.anchor, this.operator.others, now, aspect,
        this.operator.state === 'locked');
      this.recordHolds(hands, now, screen || this._wintdScreen, force);
    }
    const selection = { timeMs: now, aspect, face, hands, holds: this._holds };
    if (screen) this.publishSelection(selection, screen);
    return selection;
  }

  // 描画に届かない中間コマでも、握り・両手開きが切れたらその時刻から数え直す。
  recordHolds(hands, now, screen, force) {
    const owner = this.operator.generation;
    const last = this._holds;
    const previous = !force && last?.owner === owner && now >= last.timeMs && now - last.timeMs <= WINTD_HOLD_MS ? last : null;
    const fists = new Map();
    for (const hand of hands) {
      if (hand.fist) fists.set(hand.handedness, previous?.fists.get(hand.handedness) ?? now);
    }
    const [a, b] = hands;
    const minApart = this.getConfig().gesture?.minApartCm;
    const open = a?.open && b?.open && !a.fist && !b.fist &&
      (!screen || minApart == null || Math.abs(a.palm[0] - b.palm[0]) * screen.widthCm * HAND_GAIN > minApart);
    const palmsSince = open ? previous?.palmsSince ?? now : undefined;
    this._holds = { owner, timeMs: now, fists, palmsSince };
  }

  publishSelection({ timeMs: now, aspect, face, hands, holds }, screen) {
    if (face) this.faceFrom(face.eyeL, face.eyeR, aspect, screen, now);
    else if (this.operator ? this.operator.state !== 'hold' : now - (this._faceSeen || 0) > WINTD_HOLD_MS) this.face = null;
    this.hands = hands.slice(0, 2).map(h => {
      const hand = this.handFrom(h.palm, h.open, screen, h.fist, h.roll ?? null);
      if (this.operator) {
        hand.ownerId = this.operator.generation;
        hand.handId = h.handedness;
        hand.timeMs = now;
        hand.fistSince = holds.fists.get(h.handedness);
        hand.palmsSince = holds.palmsSince;
      }
      if (h.pinch !== undefined) hand.pinch = h.pinch;
      return hand;
    });
  }

  operatorGraceMs() {
    return Math.max(0, this.getConfig().camera.operatorLossSec ?? 2) * 1000;
  }

  reselect(now, screen) {
    if (!this.operator) return;
    this.inputEpoch++; // 車内と重ね表示の描画の間でRが押されても、旧発行分の手を確定に使わない。
    this._wintd = null; // 次の描画で選び直す前の結果を使わない。
    const frame = this.observation;
    if (frame && now - frame.timeMs <= WINTD_HOLD_MS) {
      this.useObservation(frame.timeMs, frame.aspect, frame.faces, frame.hands, screen, true);
    } else {
      this.operator.reset();
      this.face = null;
      this.hands = [];
    }
  }

  expireObservation(now) {
    if (this.observation && (this.status !== 'running' || now - this.observation.timeMs > WINTD_HOLD_MS)) {
      if (this.operator) {
        this.operator.observe([], this.observation.timeMs, this.operatorGraceMs());
        this.ownerHands.reset();
        if (this.source !== 'wintd') this.hands = [];
      }
      this.observation = null;
    }
  }

  update(now, screen) {
    this._wintdScreen = screen;
    // 切断と再接続が描画の合間に済んでも、握りや両手の溜めを一度解除する。
    // 次のソケットに届いたコマは、空の手を1コマ見せた後で使う。
    if (this._wintdNeedsNeutral) { this._wintdNeedsNeutral = false; return; }
    this.expireObservation(now);
    if (this.operator && !this.observation) {
      this.operator.observe([], now, this.operatorGraceMs());
      if (this.operator.state !== 'hold') this.face = null;
    }
    if (this.status === 'running' && this.source === 'wintd') {
      if (!this.operator && now - (this._faceSeen || 0) > WINTD_HOLD_MS) this.face = null;
      // 最後に操作側へ渡した手を基準にする。描画の休止中に新しいコマが何枚届いても、
      // 期限の切れた握りから決定を引き継がず、最新のコマを次の描画に残す。
      if (this.hands.length && now - this._wintdHandsAt > WINTD_HOLD_MS) {
        this.inputEpoch++;
        this.hands.length = 0;
        return;
      }
      const selection = this._wintd;
      this._wintd = null;
      if (!selection || now - selection.timeMs > WINTD_HOLD_MS) return;
      this.publishSelection(selection, screen);
      this._wintdHandsAt = selection.timeMs;
      return;
    }
    if (this.status !== 'running' || !this.video || this.video.readyState < 2) return;
    const v = this.video;
    if (v.currentTime === this._vt) return;     // 新しいコマが来たときだけ解析
    this._vt = v.currentTime;
    const aspect = v.videoHeight / v.videoWidth;
    const faces = (this.faceLm.detectForVideo(v, now).faceLandmarks || []).map(browserFace);
    const result = this.handLm?.detectForVideo(v, now);
    const hands = (result?.landmarks || []).map((points, i) =>
      browserHand(points, result.handedness?.[i]?.[0], aspect));
    this.useObservation(now, aspect, faces, hands, screen);
  }
}
