// 画面を「窓」として扱う Off-Axis 投影。
// 単位は cm。画面の中心が原点、画面の面が z=0、見る人の側が +z。
import * as THREE from 'three';

export class OffAxisWindow {
  constructor(camera) {
    this.camera = camera;
    this.eye = new THREE.Vector3(0, 0, 90);
    this.widthCm = 59.8;
    this.heightCm = 33.6;
    this.near = 1;
    this.far = 20000;   // 窓の外の街（60m 先）まで描く
  }

  setScreen(widthCm, heightCm) {
    this.widthCm = widthCm;
    this.heightCm = heightCm;
  }

  // 目の位置から画面の四隅へ向かう視錐台を作り直す
  update() {
    const cam = this.camera;
    const e = this.eye;
    const ez = Math.max(5, e.z);
    const n = this.near;
    const hw = this.widthCm / 2;
    const hh = this.heightCm / 2;
    cam.position.set(e.x, e.y, ez);
    cam.quaternion.identity();
    cam.updateMatrixWorld(true);
    const s = n / ez;
    cam.projectionMatrix.makePerspective((-hw - e.x) * s, (hw - e.x) * s, (hh - e.y) * s, (-hh - e.y) * s, n, this.far);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
}
