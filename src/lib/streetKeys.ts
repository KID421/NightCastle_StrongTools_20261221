/** 街道的快捷鍵現在能不能用：正在打字、或開著視窗與面板時不搶按鍵 */
export const freeKeys = (e: KeyboardEvent) =>
  !(e.target as HTMLElement).closest?.('input:not([type="range"]), textarea, select, [contenteditable="true"]') &&
  !document.querySelector('.modal-backdrop, .drawer-backdrop')
