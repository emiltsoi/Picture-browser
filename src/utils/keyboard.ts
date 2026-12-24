// Decides whether the global hotkey handler must stay out of an event's
// way. Two independent ownership rules:
//
// 1. Text-editing and value-changing controls own their keys: inputs,
//    textareas, contentEditable — and SELECTS, which change value on
//    arrows/letters. (Previously a focused sort dropdown both changed
//    selection AND flipped images.)
// 2. Modified combos belong to the system, the menu bar, or the control:
//    Ctrl+F / Alt+P / Ctrl+1 must not trigger the app's bare-key bindings.
//    Shift is deliberately NOT excluded — '?' is shift+/ by definition.
export function shouldIgnoreKeyEvent(event: {
  target: EventTarget | null
  ctrlKey: boolean
  altKey: boolean
  metaKey: boolean
}): boolean {
  if (event.ctrlKey || event.altKey || event.metaKey) {
    return true
  }
  const target = event.target as HTMLElement | null
  const tagName = target?.tagName ?? ''
  return (
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT' ||
    target?.isContentEditable === true
  )
}
