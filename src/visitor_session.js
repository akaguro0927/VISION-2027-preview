// #32 の決定で来場者の交代時に取り除く、展示専用のブラウザ設定。
export const PURCHASE_KEY = 'vision.workshop.items';
export const TRAIN_TUNE_KEY = 'vision.train_shinkansen.tune';

export let visitorResetting = false;
export let visitorResetGeneration = 0;

export function bindVisitorSession() {
  addEventListener('keydown', async event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'Delete' && event.key !== 'F5') return;
    if (event.key === 'Delete' && (event.target?.isContentEditable || event.target?.closest?.('input, textarea, select'))) return;
    event.preventDefault();
    if (event.repeat || visitorResetting) return;

    try {
      if (event.key === 'F5') {
        visitorResetting = true;
        visitorResetGeneration++;
        dispatchEvent(new Event('vision:visitor-resetting'));
        // 展示PCの設定が戻る前に、新しい画面が古い設定を読み込まないようにする。
        if (location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
          const response = await fetch('/api/config/reset', { method: 'POST', mode: 'same-origin', redirect: 'error',
            signal: AbortSignal.timeout(10000),
            headers: { 'Content-Type': 'application/json' }, body: '{}' });
          if (!response.ok || !(await response.json()).ok) throw new Error('展示PCの設定を戻せませんでした');
        }
        localStorage.removeItem(TRAIN_TUNE_KEY);
      }
      localStorage.removeItem(PURCHASE_KEY);
      dispatchEvent(new Event('vision:visitor-cleared'));
      if (visitorResetting) location.reload();
    } catch (error) {
      visitorResetting = false;
      const toast = document.getElementById('wtoast') || document.getElementById('toast');
      toast.textContent = '初期化できませんでした。展示担当に確認してください。';
      toast.style.opacity = '1';
      console.error('来場者の初期化', error);
    }
  });

  // 戻る・進むで凍結中の文書が復活した時だけ、購入品を保持したまま画面と入力を作り直す。
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
}
