// Pointer capture can retarget pointerup. Require a real hit on the
// backdrop at both ends, including on touch screens.
export function outside(target, isOutside, dismiss, signal) {
  const pressed = new Set();
  const options = {capture:true, signal};
  function hit(e) {
    const root = target.getRootNode();
    return isOutside(e.target) && isOutside(root.elementFromPoint(e.clientX, e.clientY));
  }
  target.addEventListener('pointerdown', e => {
    pressed.delete(e.pointerId);
    if (e.button === 0 && hit(e)) pressed.add(e.pointerId);
  },options);
  target.addEventListener('pointercancel', e => pressed.delete(e.pointerId),options);
  target.addEventListener('pointerup', e => {
    if (pressed.delete(e.pointerId) && hit(e)) dismiss();
  },options);
}
