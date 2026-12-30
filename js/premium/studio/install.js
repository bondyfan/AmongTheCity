export function install(ctx) {
  let disposed = false, loading = false, studio = null;
  const off = ctx.phoneHome.registerApp({ id: 'studio', title: 'Studio', open });
  const unregister = ctx.registerActivity?.('studio', () => !!studio?.filming());

  async function open() {
    if (disposed || loading || studio || ctx.signal.aborted) return;
    const owner = ctx.profileKey(), phone = ctx.phone;
    if (!owner || ctx.inInterior?.()) return ctx.hint('Studio otevři venku ve volné hře.');
    loading = true;
    try {
      const { showStudio } = await import('./studio.js');
      if (disposed || ctx.signal.aborted || owner !== ctx.profileKey() ||
          !phone.isOpen || phone.screen !== ctx.phoneHome || document.hidden) return;
      studio = showStudio(ctx, owner, () => { studio = null; });
    } catch (error) {
      if (!disposed) ctx.hint('Studio se nepodařilo otevřít.');
    } finally { loading = false; }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    ctx.signal.removeEventListener('abort', dispose);
    studio?.close();
    unregister?.();
    off?.();
  }
  ctx.signal.addEventListener('abort', dispose, { once: true });
  return { step() { studio?.check(); }, dispose };
}
