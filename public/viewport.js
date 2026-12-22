// Install before loading the game. Keep single-finger UI scrolling and
// pointer events for the two thumbs, including while a panel is open.
(() => {
  const block = event => { if (event.cancelable) event.preventDefault(); };
  const capture = { capture: true, passive: false };
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'])
    window.addEventListener(type, block, capture);
  window.addEventListener('touchmove', event => {
    if (event.touches.length > 1 || (event.scale != null && event.scale !== 1)) block(event);
  }, capture);
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) block(event);
  }, capture);
  window.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return;
    if (['+', '=', '-', '0'].includes(event.key)
        || ['Equal', 'Minus', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(event.code))
      block(event);
  }, capture);
})();
