// One gesture owns the mechanism. In particular a second finger can neither
// release the first nor confirm another turn while a button is held.
export function bindControls(panel, s, buttons, actions, signal) {
  const { root, card } = panel;
  const close = root.querySelector('.atc-pn-close');
  const on = (node, type, fn) => node?.addEventListener(type, fn, { signal, capture: true });
  let owner = null, outside = null, closePressed = false, current = s.board?.entry ?? 0;
  const cellMode = s.mode === 'tiles';

  function focusPad(i) {
    if (cellMode) {
      buttons[current].tabIndex = -1;
      buttons[i].tabIndex = 0;
    }
    current = i;
    buttons[i].focus({preventScroll:true});
  }
  function begin(source, id, i) {
    if (owner || s.phase !== 'ready') return;
    const b = buttons[i];
    owner = { source, id, i, b };
    if (source !== 'pointer' || cellMode) focusPad(i);
    if (source === 'pointer') {
      try { b.setPointerCapture(id); } catch { /* release is also watched at window */ }
    }
    if (!cellMode || source !== 'pointer') actions.press(i);
  }
  function end(cancel, event) {
    const prev = owner;
    owner = null;
    if (!prev) return;
    const { b, id, i, source } = prev;
    if (source === 'pointer' && b.hasPointerCapture?.(id)) b.releasePointerCapture(id);
    if (cancel) actions.interrupt();
    else if (cellMode && source === 'pointer') {
      if (b.contains(document.elementFromPoint(event.clientX,event.clientY))) actions.press(i);
    } else if (!cellMode) actions.release();
  }
  function reset() {
    outside = null;
    closePressed = false;
    end(true);
    actions.resetClock();
  }
  on(root, 'pointerdown', e => {
    outside = null;
    closePressed = false;
    if (owner || !e.isPrimary || e.button !== 0) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.target === root) outside = e.pointerId;
    closePressed = close.contains(e.target);
    const b = e.target.closest('[data-pad]');
    if (!b) return;
    e.preventDefault();
    begin('pointer', e.pointerId, Number(b.dataset.pad));
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    on(window, type, e => {
      if (type === 'pointercancel') {
        outside = null;
        closePressed = false;
      }
      if (owner?.source === 'pointer' && owner.id === e.pointerId) end(type !== 'pointerup', e);
    });
  }
  on(root, 'click', e => {
    // makePanel checks both ends of a backdrop click. Also invalidate it
    // after a blur, rotation or extra touch between the two ends.
    if (e.target === root && (outside == null || owner)) e.stopPropagation();
    outside = null;
    if (close.contains(e.target) && (owner || !closePressed && e.detail)) {
      e.stopPropagation();
      return;
    }
    const b = e.target.closest('[data-pad]');
    if (!b) return;
    e.stopPropagation();
    e.preventDefault();
    // An assistive click may arrive without pointer events. Toggle the
    // spring on successive activations, so it needn't synthesize a hold.
    if (e.detail !== 0) return;
    if (owner?.source === 'switch' && s.held != null) end(false);
    else if (!owner || owner.source === 'switch') {
      owner = null;
      begin('switch', 0, Number(b.dataset.pad));
      if (s.mode !== 'dial') end(false);
    }
  });

  on(window, 'keydown', e => {
    if (e.metaKey && owner?.source === 'key') end(true);
    if (e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    e.stopPropagation();
    const code = e.code;
    const focused = document.activeElement;
    if (code === 'Tab') {
      e.preventDefault();
      const ring = [close, ...(cellMode ? [buttons[current]] : buttons)];
      const i = ring.indexOf(focused);
      const start = i < 0 && e.shiftKey ? 0 : i;
      ring[(start + (e.shiftKey ? -1 : 1) + ring.length) % ring.length].focus({preventScroll:true});
      return;
    }
    const activate = ['Enter', 'NumpadEnter', 'Space'].includes(code);
    if (activate && focused === close) {
      if (owner || e.repeat) e.preventDefault();
      return;
    }
    e.preventDefault();
    if (e.repeat || owner) return;
    if (cellMode) {
      const cols = s.board.cols;
      const x = current % cols, y = Math.floor(current / cols);
      const next = {
        ArrowLeft: current - (x > 0 ? 1 : 0), ArrowRight: current + (x < cols-1 ? 1 : 0),
        ArrowUp: current - (y > 0 ? cols : 0), ArrowDown: current + (y < 2 ? cols : 0),
      }[code];
      if (next != null) focusPad(next);
      if (activate) begin('key', code, current);
    } else {
      const i = activate ? buttons.indexOf(focused) : { ArrowLeft:0, KeyA:0, ArrowRight:1, KeyD:1 }[code];
      if (i === 0 || i === 1) begin('key', code, i);
    }
  });
  on(window, 'keyup', e => {
    if (owner?.source === 'key' && owner.id === e.code) end(false);
  });
  for (const type of ['blur','pagehide','orientationchange','resize']) {
    on(window, type, e => { if (e.target === window) reset(); });
  }
  on(window.screen?.orientation, 'change', reset);
  on(document, 'visibilitychange', reset);
  on(document, 'atc:orientation', reset);
  on(card, 'contextmenu', e => e.preventDefault());
  return () => {
    if (owner?.source === 'pointer' && owner.b.hasPointerCapture?.(owner.id))
      owner.b.releasePointerCapture(owner.id);
    owner = null;
  };
}
