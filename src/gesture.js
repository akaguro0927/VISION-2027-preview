// 手の状態から「ホイールを開くか」「どの手で操作するか」「決定（グー）したか」を決める。
// - 開け閉めは両手（11/16 15時「片手で操作できてしまう」「グーは決定・選択のはず」で片手のグーの開け閉めはやめた）：
//   両手のひらを openHoldSec 秒かざして開く／closeHoldSec 秒かざして閉じる
// - グーは決定：操作している手をにぎると、その瞬間に指しているコマ・機能・ボタン・背景の物を決める（click）。
//   手を置いて待つ決め方（dwell）もそのまま使える
// - 手が見えなくなっても閉じない（idleCloseSec 秒だれもいなければ閉じる＝展示の放置対策）
// - 開いた後は、ホイールに近い手で操作する（グーの手もカーソルのまま。にぎっても指している所がずれないよう、にぎる直前の位置に留める）
// - ホイールが閉じているときの片手は「背景の物を選ぶ手」になる
// 単位は cm（画面の中心が原点）。マウスは開発用に「片手」として扱い、右ボタン＝グー、W キーでホイールを開閉する。
import { OBSERVATION_HOLD_MS } from './observation_age.js';

/** @typedef {{x: number, y: number}} PointCm */
/** @typedef {PointCm & {open: boolean, fist?: boolean, pinch?: boolean, roll?: number | null, timeMs?: number, fistSince?: number, palmsSince?: number, ownerId?: number, handId?: string}} Hand */
/**
 * @typedef {object} GestureConfig
 * @property {number} openHoldSec
 * @property {number} minApartCm
 * @property {number} [closeHoldSec]
 * @property {number} [idleCloseSec]
 * @property {number} [clickSec]
 */
export class Gesture {
  constructor() {
    this.open = false;      // ホイールが開いているか
    this.both = 0;          // 両手を開いている時間
    this.lost = 0;          // 手が見えない時間
    /** @type {number | undefined} */
    this.lastObservation = undefined;
    /** @type {number | undefined} */
    this.palmsSince = undefined;
    /** @type {number | undefined} */
    this.fistSince = undefined;
    this.rearm = true;      // 両手の身ぶりを受け付けるか（開け閉めの直後は false、両手を下ろすと true）
    this.fistT = 0;         // 操作の手がグーになっている時間
    this.clicked = false;   // 今のグーで決定を出したか（ほどくまで次を出さない）
    /** @type {PointCm | null} にぎる直前の位置 */
    this.hold = null;
    /** @type {PointCm | null} 前のフレームの操作の手の位置 */
    this.prev = null;
    /** @type {Hand | null} 前の描画でカーソルに使った手 */
    this.cursorHand = null;
    /** @type {boolean | null} 開発用（W キー／自動テスト） */
    this.forced = null;
  }

  // 声などからホイールを開け閉めする。手の身ぶりはこの後もそのまま使える（forced と違って固定しない）
  /** @param {boolean} v */
  setOpen(v) {
    if (this.forced !== null) this.forced = !!v;
    this.open = !!v; this.both = 0; this.lost = 0; this.rearm = false;
  }

  /**
   * @param {number} dt 前のフレームからの秒数
   * @param {readonly Hand[]} hands
   * @param {PointCm} wheelAt
   * @param {GestureConfig} g
   */
  update(dt, hands, wheelAt, g) {
    let previousTime = this.lastObservation;
    const timeMs = hands[0]?.timeMs;
    const observed = typeof timeMs === 'number' && Number.isFinite(timeMs);
    if (timeMs !== undefined && (!observed || (this.lastObservation !== undefined && timeMs < this.lastObservation))) {
      hands = [];   // 古いコマで手や保持開始位置を巻き戻さない。
    } else {
      if (observed && this.lastObservation !== undefined && timeMs - this.lastObservation > OBSERVATION_HOLD_MS) {
        // 描画が休んで途中に「手なし」が届かなかった場合も、古い握り位置と保持時間は失効する。
        previousTime = undefined;
        this.palmsSince = this.fistSince = undefined;
        this.hold = this.prev = null;
        this.clicked = false;
        this.rearm = true;
      }
      this.lastObservation = observed ? timeMs : undefined;
    }
    const openHands = hands.filter(h => h.open && !h.fist);
    // 両手とも開いていて、左右にある程度離れているとき
    const two = openHands.length >= 2 && Math.abs(openHands[0].x - openHands[1].x) > g.minApartCm;
    const capturedPalms = hands[0]?.palmsSince;
    if (two && previousTime !== undefined && capturedPalms !== undefined && capturedPalms > previousTime) {
      this.palmsSince = this.palmsSince === undefined ? timeMs : capturedPalms;
      this.rearm = true;
    }
    if (!two) this.rearm = true;
    // 選別したカメラ入力は撮影時刻で保持を測る。時刻のないマウス・旧入力には描画時間を使う。
    if (!two || !this.rearm || this.forced !== null) {
      this.palmsSince = undefined;
      this.both = 0;
    } else if (observed) {
      if (this.palmsSince === undefined || this.cursorHand?.ownerId !== hands[0].ownerId) this.palmsSince = timeMs;
      this.both = (timeMs - this.palmsSince) / 1000;
    } else {
      this.palmsSince = undefined;
      this.both += dt;
    }
    const toggle = () => { this.open = !this.open; this.both = 0; this.lost = 0; this.rearm = false; this.clicked = true; };
    if (this.forced !== null) this.open = this.forced;
    else if (!this.open) {
      if (this.both >= g.openHoldSec) toggle();
    } else {
      if (this.both >= (g.closeHoldSec ?? 0.8)) toggle();
      this.lost = hands.length ? 0 : this.lost + dt;
      if (this.lost >= (g.idleCloseSec ?? 60)) this.open = false;
    }
    // 操作する手：ホイールが開いていればホイールに近い手、閉じていれば開いた手（なければ最初の手）。グーの手も含める
    let hand = null;
    if (hands.length) {
      if (this.open) hand = hands.reduce((a, b) => (Math.hypot(a.x - wheelAt.x, a.y - wheelAt.y) <= Math.hypot(b.x - wheelAt.x, b.y - wheelAt.y) ? a : b));
      else hand = openHands[0] || hands[0];
    }
    const previous = this.cursorHand;
    this.cursorHand = hand;
    if (hand && previous && (hand.ownerId !== previous.ownerId || hand.handId !== previous.handId)) {
      // 操作する手が替わった瞬間は空のカーソルを渡し、前の手の握り・滞留を終える。
      hand = null;
    }
    // グーの決定：にぎりが clickSec 続いたら1回だけ click。両手で開け閉めしている最中は出さない
    let click = false, cursor = null;
    if (!hand?.fist || !observed) this.fistSince = undefined;
    if (hand) {
      if (hand.fist) {
        if (previous?.fist && hand.fistSince !== undefined && previousTime !== undefined && hand.fistSince > previousTime) {
          this.fistSince = hand.fistSince;
          this.hold = this.prev = null;
          this.clicked = false;
        }
        if (!this.hold) this.hold = this.prev ? { ...this.prev } : { x: hand.x, y: hand.y };   // にぎる直前の位置（にぎると手の中心がずれるため）
        if (observed) {
          this.fistSince ??= timeMs;
          this.fistT = (timeMs - this.fistSince) / 1000;
        } else this.fistT += dt;
        if (!this.clicked && this.fistT >= (g.clickSec ?? 0.12) && !two) { click = true; this.clicked = true; }
      } else { this.fistT = 0; this.clicked = false; this.hold = null; }
      cursor = { ...hand, x: this.hold ? this.hold.x : hand.x, y: this.hold ? this.hold.y : hand.y, click, grip: !!hand.fist };
      if (!hand.fist) this.prev = { x: hand.x, y: hand.y };
    } else { this.fistT = 0; this.clicked = false; this.hold = null; this.prev = null; }
    // arming：開くまでの溜め、closing：閉じるまでの溜め（どちらも 0〜1）、fist：決定の溜め
    const bothP = this.open ? Math.min(1, this.both / (g.closeHoldSec ?? 0.8)) : Math.min(1, this.both / g.openHoldSec);
    return { open: this.open, cursor, click, fist: Math.min(1, this.fistT / (g.clickSec ?? 0.12)), fistAt: hand?.fist ? hand : null,
      arming: this.open ? 0 : bothP, closing: this.open ? bothP : 0 };
  }
}
