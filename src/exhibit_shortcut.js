// 展示用の一文字操作と、入力欄・IME・ブラウザ自身の操作を区別する。
export function isExhibitShortcut(event, allowRepeat = false) {
  const target = event.target;
  return !event.defaultPrevented && (!event.repeat || allowRepeat) && !event.isComposing && event.keyCode !== 229 &&
    !event.ctrlKey && !event.metaKey && !event.altKey && !target?.isContentEditable &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);
}
