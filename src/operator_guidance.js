// 同じ操作者の判定結果から案内と印を描く。判定やカメラの取得はここでは行わない。
export function createOperatorGuidance() {
  const message = document.createElement('div');
  message.className = 'operator-message';
  message.setAttribute('role', 'status');
  const marker = document.createElement('div');
  marker.className = 'operator-marker';
  marker.setAttribute('aria-label', '操作中の人');
  marker.setAttribute('role', 'img');
  marker.hidden = true;
  document.body.append(message, marker);

  return function update(operator) {
    let text = '';
    if (operator?.state === 'waiting') {
      text = operator.tied ? '真ん中に一人で立ってください' : '真ん中に2秒立ってください';
    } else if (operator?.state === 'hold') {
      text = '顔が見える位置でお待ちください';
    }
    if (message.textContent !== text) message.textContent = text;

    const anchor = operator?.state === 'locked' && operator.anchor;
    marker.hidden = !anchor;
    if (anchor) {
      // 入力の左右はカメラ側から見た向き。来場者から見える向きに合わせる。
      marker.style.left = (1 - anchor.x) * 100 + '%';
      marker.style.top = anchor.y * 100 + '%';
      marker.style.width = anchor.width * 100 + 'vw';
    }
  };
}
