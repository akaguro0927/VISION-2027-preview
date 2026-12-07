// 声を拾う範囲をすぼめる門（計算だけ。画面に依らないので node で試せる）
// 考え方：マイクに近い人の声は大きく、遠くのテレビや周りの話し声は小さい。
// 押している間の音を「かたまり（chunk）」ごとに見て、
//   ・声の大きさ（かたまりの大きさの上から pct の位置）が「線」を越えなければ、送らない（TOO FAR）
//   ・越えていれば、線より小さいかたまりは捨てる（遠くの音が混ざった所を切る）。
//     声の前後は margin 個だけ残す（語頭・語尾を切らないため）
// 線 = max(minLevel, 周りの音の大きさ × ratio)。周りの音の大きさは、押していない間に少しずつ覚える（voice.js）。
// 数字を変えると、どこまで近い声を拾うかが変わる。大きい ratio ほどすぼめる（近くだけ）。

export const NEAR = {
  minLevel: 0.02,  // 最低の線（RMS）。これより小さい音は、周りがどんなに静かでも拾わない
  ratio: 3.0,      // 周りの音の何倍以上を「近い声」とみなすか
  margin: 1,       // 声の前後に残すかたまりの数
  pct: 0.9,        // 声の大きさとして見る位置（最大より外れ値に強い）
};

export function rms(x) {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, x.length));
}

// chunks: [{ x: Float32Array, level: RMS }]、floor: 周りの音の大きさ（RMS）
// 返り値: { ok, voice（声の大きさ）, gate（線）, keep（残すかたまりの配列） }
export function pickNear(chunks, floor, opts = NEAR) {
  if (!chunks.length) return { ok: false, voice: 0, gate: opts.minLevel, keep: [] };
  const sorted = chunks.map(c => c.level).sort((a, b) => a - b);
  const voice = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * opts.pct))];
  const gate = Math.max(opts.minLevel, floor * opts.ratio);
  if (voice < gate) return { ok: false, voice, gate, keep: [] };
  const idx = new Set();
  chunks.forEach((c, i) => {
    if (c.level < gate) return;
    for (let k = i - opts.margin; k <= i + opts.margin; k++) if (k >= 0 && k < chunks.length) idx.add(k);
  });
  const keep = [...idx].sort((a, b) => a - b).map(i => chunks[i].x);
  return { ok: true, voice, gate, keep };
}
