// Load with the menu, before the phone, creator and panel capture handlers.
// A native modal makes the controls behind it inert, but not their window keys.
const handlers = new WeakMap();
globalThis.window?.addEventListener?.('keydown', event => {
  const handle = handlers.get(event.target?.closest?.('dialog[open]'));
  if (!handle) return;
  event.stopImmediatePropagation();
  handle(event);
}, true);

export function guardKeys(dialog, handle) {
  handlers.set(dialog, handle);
  return () => handlers.delete(dialog);
}
