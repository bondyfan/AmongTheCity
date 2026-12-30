import { bindRoutes } from './model.js';

export function install(ctx) {
  let editor, opening = false;
  const session = bindRoutes(ctx, open);
  async function open() {
    if (opening || !session.valid()) return false;
    opening = true;
    const fromPhone = ctx.phone?.isOpen && ctx.phone.screen;
    try {
      const { createEditor } = await import('./editor.js');
      if (!session.valid() || (fromPhone && (!ctx.phone.isOpen || ctx.phone.screen !== fromPhone))) return false;
      editor ??= createEditor(ctx, session);
      editor.open();
      return true;
    } catch (error) {
      if (session.valid()) {
        ctx.hint?.('Trasy se nepodařilo otevřít.');
        console.warn('[routes]', error);
      }
      return false;
    } finally { opening = false; }
  }
  const unregister = ctx.phoneHome.registerApp({ id: 'routes', title: 'Trasy', open });
  return { dispose() {
    session.dispose();
    unregister?.();
    editor?.dispose();
  } };
}
