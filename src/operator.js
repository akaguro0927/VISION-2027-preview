// 顔の画像上の位置・大きさだけを、追跡している間だけ保持する。
function candidate(face) {
  const x = (face.eyeL[0] + face.eyeR[0]) / 2, y = (face.eyeL[1] + face.eyeR[1]) / 2;
  // 旧 wintd には枠がない。目の外側の幅から、同じコマ内で比較できる大きさを得る。
  const width = face.box?.length === 4 ? face.box[2] - face.box[0] : Math.abs(face.eyeR[0] - face.eyeL[0]) * 2;
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, width, face };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function matches(last, next) {
  const ratio = next.width / last.width;
  return ratio >= 0.65 && ratio <= 1.5 && distance(last, next) <= last.width * 0.75;
}

export class OperatorLock {
  constructor() {
    this.generation = 0;
    this.reset();
  }

  reset() {
    this.state = 'waiting';
    this.anchor = this.pending = null;
    this.lostAt = null;
    this.tied = false;
    this.others = [];
  }

  remember(selected, candidates, now, graceMs) {
    const position = ({ x, y, width }) => ({ x, y, width });
    this.anchor = position(selected);
    const seen = candidates.filter(c => c !== selected)
      .map(face => ({ ...position(face), lastSeen: now }));
    // マスクや重なりで観客の顔だけ一時的に消えても、戻った顔を本人にしない。
    const missing = this.others.filter(old => now - old.lastSeen < graceMs &&
      !seen.some(face => matches(old, face)));
    this.others = seen.concat(missing);
  }

  observe(faces, now, graceMs, force = false) {
    if (force) this.reset();
    const candidates = faces.map(candidate).filter(Boolean);
    if (this.anchor) {
      if (this.lostAt !== null && now - this.lostAt >= graceMs) this.reset();
      else {
        const reachable = candidates.filter(c => matches(this.anchor, c));
        if (reachable.length === 1) {
          const next = reachable[0];
          // 保存するのは次に比べる位置だけ。顔の点や画像を蓄積しない。
          const ownerDistance = distance(this.anchor, next);
          const fitsSpectator = this.others.some(other => matches(other, next) &&
            distance(other, next) <= ownerDistance);
          if (fitsSpectator) {
            this.state = 'hold';
            this.lostAt ??= now;
            return null;
          }
          this.remember(next, candidates, now, graceMs);
          this.state = 'locked';
          this.lostAt = null;
          return next.face;
        }
        this.state = 'hold';
        this.lostAt ??= now;
        return null;
      }
    }

    // 中央からのずれを優先し、同じ距離なら大きい（手前の）候補を優先する。
    const central = candidates.filter(c => c.y >= 0 && c.y <= 1 && Math.abs(c.x - 0.5) <= 0.18);
    const priority = c => Math.abs(c.x - 0.5) - Math.min(c.width, 0.5) * 0.25;
    central.sort((a, b) => priority(a) - priority(b));
    const first = central[0];
    if (!first || (central[1] && priority(central[1]) - priority(first) < 0.03)) {
      this.pending = null;
      this.tied = !!first;
      return null;
    }
    this.tied = false;
    const previous = this.pending;
    let since = now;
    if (previous && matches(previous, first)) {
      const movement = distance(previous, first);
      // 直前の候補の位置に別の顔が残っている場合、新しい中央候補は自分の2秒を数え直す。
      const otherIsCloser = candidates.some(c => c !== first && matches(previous, c) && distance(previous, c) <= movement);
      if (!otherIsCloser) since = previous.since;
    }
    this.pending = { x: first.x, y: first.y, width: first.width, since };
    if (!force && now - this.pending.since < 2000) return null;
    this.remember(first, candidates, now, graceMs);
    this.generation++;
    this.state = 'locked';
    this.pending = null;
    return first.face;
  }
}
