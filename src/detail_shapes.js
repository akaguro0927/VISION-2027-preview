// DETAIL の回転模型。輪郭と差し色をそれぞれ一つの LineSegments にまとめる。
const TAU = Math.PI * 2;

function stroke(lines, points) {
  for (let i = 1; i < points.length; i++) lines.push(...points[i - 1], ...points[i]);
}

function box(lines, x, y, z, width, height, depth) {
  const face = (side) => [
    [x - width / 2, y - height / 2, side], [x + width / 2, y - height / 2, side],
    [x + width / 2, y + height / 2, side], [x - width / 2, y + height / 2, side],
  ];
  const front = face(z + depth / 2), back = face(z - depth / 2);
  stroke(lines, [...front, front[0]]);
  stroke(lines, [...back, back[0]]);
  front.forEach((point, i) => stroke(lines, [point, back[i]]));
}

function curve(lines, pointAt, steps = 28) {
  const points = Array.from({ length: steps + 1 }, (_, i) => pointAt(i / steps));
  stroke(lines, points);
}

export function drawDeviceWire(id, outline, accent) {
  switch (id) {
    case 'plug':
      box(outline, 0, -0.25, 0, 2.8, 2.4, 1.8);
      for (const x of [-0.65, 0.65]) box(accent, x, 1.5, 0, 0.25, 1.1, 0.45);
      stroke(outline, [[0, -1.45, 0], [0, -2.1, 0], [0.6, -2.5, 0]]);
      break;
    case 'curtain':
      box(outline, 0, 2.15, 0, 6, 0.2, 0.25);
      for (const side of [-1, 1]) {
        const top = [], hem = [];
        for (let fold = 0; fold <= 6; fold++) {
          const z = fold % 2 ? 0.35 : -0.25;
          const start = [side * (0.18 + fold * 0.4), 2, z];
          const end = [side * (1.0 + fold * 0.29), -1.85, z];
          top.push(start); hem.push(end);
          stroke(fold === 0 ? accent : outline, [start, end]);
        }
        stroke(outline, top); stroke(outline, hem);
      }
      break;
    case 'fan':
      box(outline, 0, -2.25, 0, 2.6, 0.22, 1.8);
      stroke(outline, [[0, -2.14, 0], [0, 0.8, 0]]);
      for (const z of [-0.35, 0.35]) curve(outline, t => [1.65 * Math.cos(TAU * t), 0.8 + 1.65 * Math.sin(TAU * t), z]);
      for (let i = 0; i < 3; i++) {
        const a = TAU * i / 3;
        const blade = (r, angle) => [r * Math.cos(a + angle), 0.8 + r * Math.sin(a + angle), 0.4];
        stroke(accent, [blade(0.17, 0), blade(1.35, 0.1), blade(1.22, 0.7), blade(0.17, 0)]);
      }
      break;
    case 'aircon':
      box(outline, 0, 0.6, 0, 5.4, 1.65, 1.25);
      for (const y of [0.05, 0.35]) stroke(accent, [[-2.3, y, 0.65], [2.3, y, 0.65]]);
      for (const x of [-1.55, 0, 1.55]) curve(accent, t => [x, -0.27 - 1.1 * t, 0.55 + 0.35 * Math.sin(t * Math.PI)], 10);
      break;
    case 'tv':
      box(outline, 0, 0.55, 0, 5.4, 3.05, 0.32);
      stroke(accent, [[-2.45, -0.75, 0.18], [2.45, -0.75, 0.18], [2.45, 1.85, 0.18], [-2.45, 1.85, 0.18], [-2.45, -0.75, 0.18]]);
      box(outline, 0, -1.35, 0, 0.45, 0.75, 0.24);
      box(outline, 0, -1.83, 0, 2.9, 0.2, 1.0);
      break;
    case 'humid':
      for (const [y, radius] of [[-2, 1.5], [0.65, 1.2], [0.82, 0.65]]) {
        curve(outline, t => [radius * Math.cos(TAU * t), y, radius * Math.sin(TAU * t)]);
      }
      for (let i = 0; i < 6; i++) {
        const x = Math.cos(TAU * i / 6), z = Math.sin(TAU * i / 6);
        stroke(outline, [[1.5 * x, -2, 1.5 * z], [1.2 * x, 0.65, 1.2 * z]]);
      }
      for (const x of [-0.45, 0.45]) curve(accent, t => [x + 0.28 * Math.sin(TAU * t), 0.92 + 1.55 * t, 0], 16);
      break;
    case 'lock':
      box(outline, 0, -0.8, 0, 2.7, 2.3, 1.35);
      for (const z of [-0.21, 0.21]) {
        stroke(accent, [[-0.92, 0.35, z], [-0.92, 1.25, z]]);
        curve(accent, t => [-0.92 * Math.cos(Math.PI * t), 1.25 + 0.92 * Math.sin(Math.PI * t), z]);
        stroke(accent, [[0.92, 1.25, z], [0.92, 0.35, z]]);
      }
      curve(accent, t => [0.25 * Math.cos(TAU * t), -0.65 + 0.25 * Math.sin(TAU * t), 0.7]);
      stroke(accent, [[0, -0.9, 0.7], [0, -1.3, 0.7]]);
      break;
    default:
      box(outline, 0, 0.2, 0, 4, 2.8, 1.6);
  }
}
