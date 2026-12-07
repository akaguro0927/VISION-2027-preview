// 来場者表示に戻す時は、現在表示中の開発用通知だけを消す。
export function createToast(element, defaultDuration) {
  let timer, diagnosticsOnly = false;
  function show(message, duration = defaultDuration, diagnostic = false) {
    if (!element) return;
    diagnosticsOnly = diagnostic;
    element.textContent = message;
    element.style.opacity = 1;
    clearTimeout(timer);
    timer = setTimeout(() => { element.style.opacity = 0; }, duration);
  }
  function dismissDiagnostic() {
    if (!diagnosticsOnly) return;
    clearTimeout(timer);
    element.style.opacity = 0;
    element.textContent = '';
    diagnosticsOnly = false;
  }
  return { show, dismissDiagnostic };
}
