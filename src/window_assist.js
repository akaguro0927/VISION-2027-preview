// Coordinates and rectangles use the open window's local 0..1 axes.
function contains(r, point, margin = 0) {
  return point.x >= r.left - margin && point.x <= r.right + margin &&
    point.y >= r.top - margin && point.y <= r.bottom + margin;
}

export class WindowAssist {
  constructor(settings = {}) {
    this.enabled = settings.enabled ?? false;
    this.strength = settings.strength ?? 0.6;
    this.reset();
  }

  reset() { this.previous = null; }

  toggle() {
    this.enabled = !this.enabled;
    this.reset();
    return this.enabled;
  }

  sample({ windowId, ownerId, handId, point, timeMs, targets }) {
    if (!windowId || ownerId == null || !handId || !point ||
        !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(timeMs)) {
      this.reset();
      return null;
    }
    const direct = targets.find(r => contains(r, point))?.id ?? null;
    const strength = Number.isFinite(this.strength) ? Math.max(0, Math.min(1, this.strength)) : 0;
    if (!this.enabled || !strength) {
      this.reset();
      return { ...point, target: direct };
    }
    let filtered = { ...point }, target = direct;
    const p = this.previous;
    const dt = p ? timeMs - p.timeMs : 0;
    if (p && windowId === p.windowId && ownerId === p.ownerId && handId === p.handId && dt >= 0 && dt <= 200) {
      // 停止時は時間に応じてならす。大きな移動はそのコマで追いつき、別のボタンを狙える。
      if (Math.hypot(point.x - p.x, point.y - p.y) < 0.08) {
        const alpha = 1 - Math.exp(-dt / (strength * 85));
        filtered = { x: p.x + (point.x - p.x) * alpha, y: p.y + (point.y - p.y) * alpha };
      }
      const held = targets.find(r => r.id === p.target);
      if (held && contains(held, point, strength * 0.025)) target = held.id;
      else target = targets.find(r => contains(r, filtered))?.id ?? null;
    }
    this.previous = { ...filtered, timeMs, target, windowId, ownerId, handId };
    return { ...filtered, target };
  }
}
