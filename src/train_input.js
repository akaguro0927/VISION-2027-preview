import { WINTD_HOLD_MS } from './tracking.js';

// 車内とホイールは別々に描画する。復帰時にどちらが先でも、途切れた手は一度離す。
export function createTrainInputReader() {
  let lastRender, lastEpoch, discarded;
  return (snapshot, now) => {
    const epoch = snapshot?.tracker?.inputEpoch;
    const revoked = snapshot?.inputEpoch !== undefined && snapshot.inputEpoch !== epoch;
    const paused = lastRender !== undefined && now - lastRender > WINTD_HOLD_MS;
    const interrupted = lastEpoch !== undefined && epoch !== lastEpoch;
    if (revoked || paused || interrupted) discarded = snapshot;
    lastEpoch = epoch;
    lastRender = now;
    if (!snapshot || snapshot === discarded || now - snapshot.t > WINTD_HOLD_MS) return null;
    discarded = undefined;
    return snapshot;
  };
}
