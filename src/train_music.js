// 電車のホイールの MUSIC：工房の音楽ウィンドウ（src/music3d.js の MV-07）をそのまま使う。11/18
// 工房は cm の 3D 空間（目は画面の 60cm 手前）なので、電車のページでは同じ寸法の空間とカメラを別に 1 つ持ち、
// 音楽を開いている間はこちらを描く（背景は電車の車内の絵を奥に貼る）。
// 手（MediaPipe の点）：手のひらを左右＝1枚ずつ選ぶ／グー＝再生・停止／ちょんとつまむ＝CD を押す／両手のひら 0.8 秒＝閉じる。
// マウス：CD を押す＝選ぶ・再生、動かす＝波紋、ホイール＝選ぶ。キー：←→ Enter Esc。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Music3D } from './music3d.js';

export class TrainMusic {
  // opt.overlay：一等車の上に重ねる時。奥の絵は描かず（本物の車内が透けて見える）
  constructor(renderer, bgTex, onClosed, opt = {}) {
    this.renderer = renderer; this.onClosed = onClosed;
    renderer.localClippingEnabled = true;   // 画面の中の空間は窓の 4 辺で切り取る（工房と同じ。これが無いと空間が手前いっぱいに広がる）
    const scene = this.scene = new THREE.Scene();
    // 工房と同じ見え方：目は画面の 90cm 手前、画面の高さ 33.6cm（config/scene.json の dev27・defaultEye）→ 縦の視野 約 21°
    const cam = this.camera = new THREE.PerspectiveCamera(2 * Math.atan(16.8 / 90) * 180 / Math.PI, 1, 1, 20000); cam.position.set(0, 0, 90);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5;
    scene.add(new THREE.AmbientLight(0x8fb8c8, 0.35));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-40, 60, 80); scene.add(key);
    const rim = new THREE.DirectionalLight(0x41d4ff, 1.0); rim.position.set(60, -20, -40); scene.add(rim);
    // 奥に電車の車内の絵（暗く沈める）
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bgTex, color: 0x55606a, toneMapped: false, depthWrite: false }));
    this.bg.position.z = -900; this.bg.renderOrder = -10; scene.add(this.bg); this.bg.visible = !opt.overlay;

    this.music = new Music3D(scene, renderer, { at: [0, -1, -58], bindVoice: opt.bindVoice, isMuted: opt.isMuted });
    this.music.camera = cam;
    this.music.onOpen = (o) => { if (!o) this.onClosed?.(); };

    this.H = { anchor: null, fist: 0, fistDone: false, both: 0, pinch: false, last: 0 };
    this.wheelDelta = 0;
    this.resize(); addEventListener('resize', () => this.resize());
    this.bindInput();
  }
  get isOpen() { return this.music.want; }
  get active() { return this.music.want || this.music.p > 0.002; }
  open() { this.music.setOpen(true); }
  close() { this.music.setOpen(false); }
  reset() {
    this.hands([], 0);
    this.wheelDelta = 0;
    this.music.reset();
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const dist = this.camera.position.z - this.bg.position.z, hh = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), img = 1600 / 900;
    const sw = Math.max(hh * this.camera.aspect, hh * img) * 1.04; this.bg.scale.set(sw, sw / img, 1);
  }
  ndc(x, y) { return { x: x / innerWidth * 2 - 1, y: -(y / innerHeight) * 2 + 1 }; }
  bindInput() {
    addEventListener('pointerdown', (e) => { if (!this.isOpen || e.button !== 0 || e.target.closest('button, #tuner')) return; this.music.pick(this.ndc(e.clientX, e.clientY), this.camera); });
    addEventListener('pointermove', (e) => { if (this.isOpen) this.music.touch(this.ndc(e.clientX, e.clientY), this.camera); });
    addEventListener('wheel', e => {
      if (!this.isOpen) return;
      this.wheelDelta += e.deltaY;
      if (Math.abs(this.wheelDelta) > 60) {
        this.wheelDelta > 0 ? this.music.next() : this.music.prev();
        this.wheelDelta = 0;
      }
    }, { passive: true });
    addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this.music.next();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') this.music.prev();
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.music.toggle(); }
      else if (e.key === 'u' || e.key === 'U') this.music.uiMode = this.music.uiMode % 3 + 1;
    });
  }
  // MediaPipe の手の点（0〜1・鏡になっていない）
  hands(list, now) {
    const H = this.H, m = this.music;
    if (!list.length) {
      H.anchor = null; H.fist = H.both = H.last = 0; H.fistDone = H.pinch = false;
      return;
    }
    const dt = Math.min(0.1, (now - (H.last || now)) / 1000); H.last = now;
    const h = list[0], d = (p, q) => Math.hypot(h[p].x - h[q].x, h[p].y - h[q].y), size = Math.max(1e-4, d(0, 9));
    const ext = (t, b) => d(t, 0) / Math.max(1e-4, d(b, 0)) > 1.35;
    let curl = 0; for (const [t, b] of [[8, 5], [12, 9], [16, 13], [20, 17]]) if (d(t, 0) / Math.max(1e-4, d(b, 0)) < 1.15) curl++;
    const open = ext(8, 5) && ext(12, 9) && ext(16, 13) && ext(20, 17), fist = curl >= 3;
    const x = (1 - (h[4].x + h[8].x) / 2) * innerWidth, y = (h[4].y + h[8].y) / 2 * innerHeight;
    m.touch(this.ndc(x, y), this.camera);
    // ちょんとつまむ＝CD を押す
    const pin = H.pinch ? d(4, 8) / size < 0.5 : d(4, 8) / size < 0.33;
    if (pin && !H.pinch) m.pick(this.ndc(x, y), this.camera);
    H.pinch = pin;
    // 手のひらを左右＝1枚ずつ（画面の幅の 7% ごと）
    if (open && !pin) {
      const px = 1 - h[9].x; if (H.anchor == null) H.anchor = px;
      const dd = px - H.anchor; if (dd > 0.07) { m.next(); H.anchor += 0.07; } else if (dd < -0.07) { m.prev(); H.anchor -= 0.07; }
    } else H.anchor = null;
    if (fist && !pin) { H.fist += dt; if (H.fist > 0.12 && !H.fistDone) { H.fistDone = true; m.toggle(); } } else { H.fist = 0; H.fistDone = false; }
    if (list.length >= 2 && open) { H.both += dt; if (H.both > 0.8) { H.both = 0; this.close(); } } else H.both = 0;
  }
  // にじみ（UnrealBloom）を通すとこの空間では数値が壊れて画面の大半が黒く潰れたので、直接描く（工房と見た目はほぼ同じ）
  render(dt, t) { this.music.update(dt, t); this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.camera); }
}
