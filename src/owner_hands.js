// カメラ画像上で手首と顔の位置を比べる。左右ラベルを画面の x で上書きしない。
const distance = (a, b, aspect) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * aspect);
const visible = point => Array.isArray(point) && point.length === 2 &&
  point.every(v => Number.isFinite(v) && v >= 0.015 && v <= 0.985);
const armSpan = 2; // 顔幅に対する、左右に手が届く範囲

function reach(hand, face, aspect) {
  const dx = (hand.wrist[0] - face.x) / face.width;
  const dy = (hand.wrist[1] - face.y) * aspect / face.width;
  const scale = hand.size / face.width;
  if (scale < 0.08 || scale > 1.1 || Math.abs(dx) > armSpan || dy < -1.2 || dy > 2.8) return Infinity;
  return Math.hypot(dx, dy);
}

export class OwnerHands {
  constructor() { this.reset(); }

  reset() { this.previous = []; }

  select(hands, owner, others, timeMs, aspect, accept = true) {
    if (!owner) { this.reset(); return []; }
    const next = [];
    const recent = this.previous.filter(old => timeMs >= old.timeMs && timeMs - old.timeMs <= 300);
    const missingForeign = new Set(recent.filter(old => old.foreign));
    for (const hand of hands) {
      if (!visible(hand.wrist) || !visible(hand.palm) || !Number.isFinite(hand.size) ||
          !['Left', 'Right'].includes(hand.handedness) || !Number.isFinite(hand.handednessScore) ||
          hand.handednessScore < 0.6) continue;
      const own = reach(hand, owner, aspect);
      const rival = Math.min(...others.map(face => reach(hand, face, aspect)));
      const near = recent.filter(old => old.side === hand.handedness &&
        distance(hand.wrist, old.wrist, aspect) < owner.width * 0.8);
      for (const old of near) missingForeign.delete(old);
      // 観客の手が連続して入ってきた場合、伸ばした先が本人の顔に近くても受け付けない。
      const enteredFromOutside = !near.length && Math.abs(hand.wrist[0] - owner.x) > owner.width * armSpan;
      const foreign = enteredFromOutside || rival < own * 0.75 || near.some(old => old.foreign);
      const eligible = accept && Number.isFinite(own) && own < rival * 0.75 && !foreign && near.length <= 1;
      next.push({ hand, side: hand.handedness, wrist: hand.wrist, eligible, foreign, timeMs,
        since: eligible && near[0]?.eligible ? near[0].since : timeMs });
    }

    const chosen = [];
    for (const side of ['Left', 'Right']) {
      const sameSide = next.filter(entry => entry.side === side && entry.eligible);
      if (sameSide.length === 1 && timeMs - sameSide[0].since >= 200) chosen.push(sameSide[0].hand);
      if (sameSide.length > 1) for (const entry of sameSide) entry.eligible = false;
    }
    // 観客の手が一瞬検出されなくてもその続きと照合する。本人の確定待ちは引き継がない。
    this.previous = next.map(({ hand, ...track }) => track).concat([...missingForeign]);
    return chosen;
  }
}
