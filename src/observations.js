// 左上が原点。座標は画像の幅・高さに対する割合。画面外に出た点も丸めない。
const xy = p => [p.x, p.y];

export function browserFace(points) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { eyeL: xy(points[33]), eyeR: xy(points[263]), box: [left, top, right, bottom] };
}

export function browserHand(points, category, aspect) {
  const wrist = points[0], palm = points[9];
  const handedness = category?.categoryName;
  const dw = k => Math.hypot(points[k].x - wrist.x, points[k].y - wrist.y);
  let extended = 0, curled = 0;
  for (const [tip, mcp] of [[8, 5], [12, 9], [16, 13], [20, 17]]) {
    const ratio = dw(tip) / Math.max(1e-4, dw(mcp));
    if (ratio > 1.55) extended++;
    if (ratio < 1.15) curled++;
  }
  const dx = palm.x - wrist.x, dy = (palm.y - wrist.y) * aspect;
  return {
    palm: xy(palm), wrist: xy(wrist), size: Math.hypot(dx, dy),
    handedness: handedness === 'Left' || handedness === 'Right' ? handedness : null,
    handednessScore: category?.score ?? null,
    open: extended >= 3, fist: curled >= 3,
    roll: Math.atan2(-dx, -dy) * 180 / Math.PI,
    pinch: Math.hypot(points[4].x - points[8].x, points[4].y - points[8].y) / Math.max(1e-4, dw(9)) < 0.33,
  };
}
