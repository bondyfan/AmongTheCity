// WebKit supplies a cumulative scale. Chrome exposes trackpad pinch as
// Ctrl+wheel. A touchscreen instead has two independent captured pointers.
export function gestures(m) {
  const cv = m.cv, touches = new Map();
  let scale = 0, distance = 0;
  const clear = () => { scale = distance = 0; touches.clear(); };
  const zoom = (event,ratio) => {
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    if (m._dragging) m._dragMoved = Infinity;
    const rect = cv.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
    m._zoomAt(inside ? m._evX(event) : cv.width/2,inside ? m._evY(event) : cv.height/2,ratio);
  };
  for (const type of ['gesturestart','gesturechange','gestureend']) {
    cv.addEventListener(type,e => {
      e.preventDefault(); e.stopPropagation();
      if (type === 'gestureend') { scale = 0; return; }
      if (touches.size > 1 || !(e.scale > 0)) return;
      if (type === 'gesturechange' && scale) zoom(e,e.scale/scale);
      scale = e.scale;
    },{passive:false});
  }
  cv.addEventListener('wheel',e => {
    if (scale || distance) { e.preventDefault(); e.stopPropagation(); }
    else m._onWheel(e);
  },{passive:false});
  cv.addEventListener('pointerdown',e => {
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId,e);
      if (touches.size > 1) {
        e.preventDefault(); e.stopPropagation();
        m._endDrag();
        cv.setPointerCapture?.(e.pointerId);
        const [a,b] = touches.values();
        distance = Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
        scale = 0;
        return;
      }
    }
    m._onDown(e);
  });
  cv.addEventListener('pointermove',e => {
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId,e);
      if (touches.size === 2) {
        const [a,b] = touches.values();
        const next = Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
        if (distance > 0) zoom({clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2},next/distance);
        distance = next;
        return;
      }
    }
    if (m._dragging) m._onMove(e);
    else if (e.pointerType !== 'touch') m._inspect(e);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    cv.addEventListener(type,e => {
      if (touches.delete(e.pointerId)) distance = 0;
      if (type === 'pointerup') m._onUp(e);
      else if (e.pointerId === m._dragId) m._endDrag();
    });
  }
  cv.addEventListener('pointerleave',e => { if (e.pointerType !== 'touch') m._inspect(); });
  cv.addEventListener('contextmenu',e => e.preventDefault());
  return clear;
}
