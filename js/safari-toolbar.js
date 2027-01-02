// In landscape, Safari can collapse its controls on a real document pan.
// Compare the visible area with the short edge (iOS can report screen.width
// in portrait coordinates). An on-screen keyboard is not a browser bar.
export function toolbarState(screen, width, height, viewport, editing) {
  const short = Math.min(screen.width, screen.height);
  const long = Math.max(screen.width, screen.height);
  if (!short || editing || width <= height || Math.abs(width - long) > 4 ||
      Math.abs((viewport?.scale ?? 1) - 1) > .02) return 'unknown';
  const visible = viewport ? viewport.height + Math.max(0, viewport.offsetTop ?? 0) : height;
  const gap = short - visible;
  if (!Number.isFinite(gap) || gap < -4 || gap > short * .38 || height - (viewport?.height ?? height) > 110) return 'unknown';
  return gap > 20 ? 'bars' : 'expanded';
}

export function safariToolbar(allowed, activate, nativeAvailable, onChange) {
  if (window !== window.top || !/iPhone|iPod/.test(navigator.userAgent) ||
      !/Safari\//.test(navigator.userAgent) || /CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent)) return;
  const root = document.documentElement;
  const swipe = document.createElement('button');
  swipe.type = 'button';
  swipe.id = 'atc-safari-swipe';
  swipe.hidden = true;
  swipe.innerHTML = `
    <span class="swipe-track" aria-hidden="true">
      <svg viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 11 14 3l10 8"/><path d="M4 21l10-8 10 8"/>
      </svg>
      <span class="swipe-grip"></span>
    </span>
    <span>Táhni nahoru<small>Skryj lištu Safari</small></span>`;
  swipe.setAttribute('aria-label', nativeAvailable ? 'Táhni nahoru pro skrytí lišty Safari nebo klepni pro celou obrazovku'
    : 'Táhni nahoru pro skrytí lišty Safari nebo klepni pro návod');
  swipe.onclick = () => activate(swipe);
  swipe.addEventListener('keydown', event => {
    if (event.code === 'Space') event.stopPropagation();
  });
  // WebKit can pan the scrollable menu underneath the fixed button. Keep
  // menu scrolling available everywhere except during a swipe on the hint.
  swipe.addEventListener('touchstart', () => {
    root.classList.add('safari-drag');
    root.style.setProperty('--safari-start', Math.max(0, Math.ceil(scrollY)) + 'px');
  }, { passive: true });
  function release() {
    root.classList.remove('safari-drag');
    schedule();
  }
  for (const type of ['touchend','touchcancel']) swipe.addEventListener(type, release, { passive:true });
  document.body.append(swipe);

  let frame, timeout, settling, expired = false, fallback = !nativeAvailable;
  let expanded = state() === 'expanded';
  function state() {
    const active = document.activeElement;
    return toolbarState(screen, innerWidth, innerHeight, window.visualViewport,
      active?.isContentEditable || active?.matches('input, textarea, select'));
  }
  function show(visible) {
    clearTimeout(settling);
    settling = 0;
    // Read before changing either class. Measuring between the changes
    // forces layout without the spacer and snaps Safari back to the top.
    const keepOffset = !visible && allowed() && scrollY > 0;
    if (!visible) root.classList.remove('safari-drag');
    swipe.hidden = !visible;
    root.classList.toggle('safari-pan', visible);
    root.classList.toggle('safari-offset', keepOffset);
    if (!visible && !keepOffset) root.style.removeProperty('--safari-start');
    const inMenu = document.getElementById('atc-menu') || document.getElementById('enter-overlay');
    if (!visible || inMenu) {
      clearTimeout(timeout);
      timeout = 0;
    } else if (!timeout) {
      timeout = setTimeout(() => { expired = true; show(false); }, 8000);
    }
  }
  function measure() {
    frame = 0;
    if (!allowed()) return show(false);
    // Safari can transiently report the height of the whole scrollable
    // document while it hands the gesture off from the menu.
    if (root.classList.contains('safari-drag')) return;
    const view = state();
    // Keep the last reliable reading while the keyboard changes the viewport.
    if (view !== 'unknown' && expanded !== (view === 'expanded')) {
      expanded = view === 'expanded';
      onChange();
    }
    const menu = document.getElementById('atc-menu');
    // Hide the fixed hint when scrolling the menu credits or opening a panel.
    if (document.body.dataset.panelOpen || menu?.inert || menu?.scrollTop > 4 ||
        menu?.classList.contains('atc-menu-out')) return show(false);
    if (!menu && !fallback) return show(false);
    if (view === 'expanded') {
      expired = false;
      // Wait until momentum scrolling stops. Locking on the first resize
      // snaps Safari back to the top and restores its controls.
      if (!swipe.hidden) {
        clearTimeout(settling);
        settling = setTimeout(() => {
          if (root.classList.contains('safari-drag')) return;
          if (state() === 'expanded') show(false);
          else schedule();
        }, 220);
        return;
      }
    }
    show(view === 'bars' && (!!menu || !expired));
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure);
  }
  function rearm() {
    expired = false;
    schedule();
  }
  function hide() {
    cancelAnimationFrame(frame);
    frame = 0;
    show(false);
  }
  for (const type of ['resize','scroll']) {
    window.addEventListener(type, schedule, { passive:true });
    window.visualViewport?.addEventListener(type, schedule, { passive:true });
  }
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  document.addEventListener('scroll', event => {
    if (event.target.id === 'atc-menu') schedule();
  }, { capture: true, passive: true });
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', rearm);
  window.addEventListener('orientationchange', schedule);
  document.addEventListener('visibilitychange', () => document.hidden ? hide() : rearm());
  document.addEventListener('atc:orientation', () => allowed() ? rearm() : hide());
  new MutationObserver(schedule).observe(document.body, {
    childList:true, attributes:true, attributeFilter:['data-panel-open'],
  });
  schedule();
  return {
    schedule,
    retry() { fallback = true; rearm(); },
    dismiss() { fallback = false; },
    expanded: () => expanded,
  };
}
