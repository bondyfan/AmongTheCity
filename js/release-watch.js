// Query the same Pages deployment as the game, independently of the
// multiplayer Worker. A stale edge response must never ask for a downgrade.
export function newerRelease(current, next) {
  return typeof next?.id === 'string' && /^[a-f0-9-]{32,64}$/i.test(next.id) &&
    next.id !== current.id && Number.isSafeInteger(next.stamp) && next.stamp > current.stamp;
}

export function watchRelease(notify, doc = document, win = window) {
  const tag = doc.querySelector('meta[name="atc-release"]');
  const current = { id: tag?.content, stamp: Number(tag?.dataset.stamp) };
  if (!current.id || !Number.isSafeInteger(current.stamp)) return () => {};

  let timer, pending, stopped = false;
  const available = () => !doc.hidden && win.navigator.onLine !== false;
  function pause() {
    win.clearTimeout(timer);
    pending?.abort();
    pending = null;
  }
  function stop() {
    stopped = true;
    pause();
    doc.removeEventListener('visibilitychange', check);
    win.removeEventListener('online', check);
    win.removeEventListener('offline', pause);
    win.removeEventListener('pagehide', stop);
  }
  async function check() {
    if (stopped) return;
    if (!available()) return pause();
    if (pending) return;
    win.clearTimeout(timer);
    const request = pending = new AbortController();
    const timeout = win.setTimeout(() => request.abort(), 8000);
    try {
      const response = await win.fetch('/atc-release.json', {
        cache: 'no-store', credentials: 'omit', signal: request.signal,
      });
      if (!response.ok) return;
      const next = await response.json();
      if (!request.signal.aborted && available() && newerRelease(current, next)) {
        stop();
        notify();
      }
    } catch {
      // Offline, a timeout or an HTML fallback is no evidence of an update.
    } finally {
      win.clearTimeout(timeout);
      if (pending === request) {
        pending = null;
        if (!stopped && available()) timer = win.setTimeout(check, 60_000);
      }
    }
  }
  doc.addEventListener('visibilitychange', check);
  win.addEventListener('online', check);
  win.addEventListener('offline', pause);
  win.addEventListener('pagehide', stop);
  check();
  return stop;
}
