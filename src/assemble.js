// 粒子がホイールの形に集まってくる演出。
// ホイールの表面から点を取り出して「集まる先」にし、手をかざすと散らばった粒子が渦を巻きながら集まって形になる。
// 粒は、自分が向かう先のパーツの色を持つ（チタン＝金、琥珀＝橙、セラミック＝青、銅＝赤銅…）。飛んでいる間は強く光る。
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

// マテリアル名 → [着地したときの色, 飛んでいるときの色, 粒の配り方の重み]
const PALETTE = {
  Titanium:      ['#d9b380', '#ff8a1f', 1.0],
  TitaniumInset: ['#e0bf8f', '#ff9a30', 0.8],
  Polished:      ['#f2dcb0', '#ffad45', 1.6],
  Tick:          ['#f2dcb0', '#ffad45', 0.6],
  Amber:         ['#ff5a0a', '#ff4000', 6.0],
  AmberDim:      ['#ff5a0a', '#ff4000', 1.5],
  Ceramic:       ['#1f3cc0', '#2f6bff', 0.35],
  DarkSteel:     ['#4d40cc', '#7350ff', 0.6],
  Copper:        ['#ff7340', '#ff5326', 2.0],
  Knurl:         ['#4d40cc', '#7350ff', 0.2],
  Groove:        ['#4d40cc', '#7350ff', 0.1],
  Etch:          ['#fff0d8', '#ffb060', 0.5],
};

// ホログラム風：粒はほとんど水色〜青、光るパーツ（針・マーカー）と金の配管は差し色
function holoPalette(h) {
  const C = h.color, A = h.accent;
  return {
    Titanium: ['#2a6f9a', C, 1.0], TitaniumInset: ['#3a86b5', C, 0.8], Polished: ['#bfefff', C, 1.6], Tick: ['#bfefff', C, 0.8],
    Amber: [A, A, 6.0], AmberDim: [C, C, 1.5], Ceramic: ['#123a8a', '#2f6bff', 0.35], DarkSteel: ['#1d3f7a', '#3d7bff', 0.6],
    Copper: ['#f2b450', A, 2.0], Knurl: ['#1d3f7a', '#3d7bff', 0.2], Groove: ['#1d3f7a', '#3d7bff', 0.1], Etch: ['#dffaff', C, 0.6],
  };
}

export class Assembler {
  // parent：ホイールの tilt グループ（モデルと同じ座標で粒子を置く）
  constructor(parent, renderer) {
    this.parent = parent;
    this.renderer = renderer;
    this.points = null;
  }

  build(model, opts, holo) {
    const PAL = holo ? holoPalette(holo) : PALETTE;
    if (this.points) { this.parent.remove(this.points); this.points.geometry.dispose(); }
    const count = opts.count;
    model.updateMatrixWorld(true);
    this.parent.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.parent.matrixWorld).invert();
    const meshes = [];
    model.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      const pal = PAL[o.userData.src || o.material.name];
      if (!pal) return;                               // サファイアなど透明なものには粒を置かない
      const sampler = new MeshSurfaceSampler(o).build();
      const area = sampler.distribution ? sampler.distribution[sampler.distribution.length - 1] : 1;
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const s = new THREE.Vector3(); m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
      meshes.push({ sampler, m, w: area * s.x * s.y * pal[2], a: new THREE.Color(pal[0]), b: new THREE.Color(pal[1]) });
    });
    const total = meshes.reduce((x, y) => x + y.w, 0) || 1;
    const target = new Float32Array(count * 3), start = new Float32Array(count * 3), seed = new Float32Array(count);
    const colA = new Float32Array(count * 3), colB = new Float32Array(count * 3);
    const p = new THREE.Vector3();
    let i = 0;
    meshes.forEach((me, k) => {
      const n = k === meshes.length - 1 ? count - i : Math.round((me.w / total) * count);
      for (let j = 0; j < n && i < count; j++, i++) {
        me.sampler.sample(p); p.applyMatrix4(me.m);
        target.set([p.x, p.y, p.z], i * 3);
        const v = 0.85 + Math.random() * 0.3;
        colA.set([me.a.r * v, me.a.g * v, me.a.b * v], i * 3);
        colB.set([me.b.r * v, me.b.g * v, me.b.b * v], i * 3);
      }
    });
    for (; i < count; i++) target.set([0, 0, 0], i * 3);
    // 散らばった状態：ホイールの外を回る薄い円盤（銀河のような帯）と、奥から来る少しの粒。
    // 集まる順番は「行き先の半径」で決める（中心の部品から外へ組み上がる）
    const rad = new Float32Array(count);
    for (let j = 0; j < count; j++) {
      const deep = Math.random() < 0.18;
      const r = deep ? 0.6 + Math.random() * 1.2 : 1.12 + opts.spread * 0.3 * Math.pow(Math.random(), 1.4);
      const a = Math.random() * Math.PI * 2;
      const z = deep ? -1.2 - Math.random() * 2.5 : (Math.random() - 0.5) * 0.12 * (r - 1.0);
      start.set([Math.cos(a) * r, Math.sin(a) * r, z], j * 3);
      seed[j] = Math.random();
      rad[j] = Math.min(1, Math.hypot(target[j * 3], target[j * 3 + 1]) / 1.1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(target, 3));
    g.setAttribute('start', new THREE.BufferAttribute(start, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('rad', new THREE.BufferAttribute(rad, 1));
    g.setAttribute('colA', new THREE.BufferAttribute(colA, 3));
    g.setAttribute('colB', new THREE.BufferAttribute(colB, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), opts.spread * 2);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uP: { value: 0 }, uT: { value: 0 }, uFade: { value: 1 },
        uSize: { value: opts.sizePx * this.renderer.getPixelRatio() },
        uFly: { value: opts.flyGlow ?? 2.4 },
      },
      vertexShader: `
        uniform float uP, uT, uSize, uFly;
        attribute vec3 start, colA, colB; attribute float seed, rad;
        varying vec3 vC; varying float vA;
        void main(){
          // 中心の部品の粒から先に飛ぶ（外の部品ほど遅い）。少しだけばらつかせる
          float d = 0.12 + rad * 0.42 + seed * 0.08;
          float p = clamp((uP - d) / 0.32, 0.0, 1.0);
          float e = 1.0 - pow(1.0 - p, 3.0);
          // 待っている間は外の帯の上をゆっくり回る（銀河）。飛ぶときは渦を巻いて吸い込まれる
          float orbit = uT * (0.25 + 0.35 / (length(start.xy) + 0.3)) * (1.0 - e);
          float ang = orbit + (1.0 - e) * (2.4 + seed * 1.6);
          vec3 q = mix(start, position, e);
          float c = cos(ang), s = sin(ang);
          q.xy = mat2(c, s, -s, c) * q.xy;
          q.z += sin(3.1416 * p) * 0.25 * (seed - 0.3);           // 飛んでいる途中は少し手前へふくらむ
          q += vec3(sin(uT*1.7+seed*60.), cos(uT*1.3+seed*40.), sin(uT*2.1+seed*20.)) * (0.012 * (1.0 - e) + 0.0012);
          vec4 mv = modelViewMatrix * vec4(q, 1.0);
          gl_Position = projectionMatrix * mv;
          float fly = sin(3.1416 * p);                             // 飛んでいる最中だけ大きく・強く光る
          float wait = 1.0 - step(0.001, p);
          gl_PointSize = uSize * (0.8 + fly * 0.7 + wait * 0.5) * (70.0 / max(8.0, -mv.z));
          vC = mix(mix(colA, colB, fly) * mix(1.0, uFly, fly), colB * 1.3, wait);   // 待っている帯は明るい色で見せる
          // 待っている帯は細かく瞬き、飛ぶ粒は明るく、着いた粒は落ち着く（重なって白飛びしないよう全体は控えめ）
          float tw = 0.65 + 0.35 * sin(uT * (3.0 + seed * 5.0) + seed * 40.0);
          vA = mix(0.55 * tw, 0.32 + 0.5 * fly, 1.0 - wait) * (0.6 + 0.4 * seed) * mix(1.0, smoothstep(0.0, 0.12, uP), wait);
        }`,
      fragmentShader: `
        uniform float uFade;
        varying vec3 vC; varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(vC * a * vA * uFade, 1.0);
        }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.renderOrder = 20;
    this.points.frustumCulled = false;
    this.parent.add(this.points);
  }

  // p：0（散らばり）〜1（ホイールの形）。fade：形ができたあと粒子をどれだけ残すか
  update(t, p, fade) {
    if (!this.material) return;
    this.material.uniforms.uT.value = t;
    this.material.uniforms.uP.value = p;
    this.material.uniforms.uFade.value = fade;
    this.points.visible = fade > 0.01;
  }
}
