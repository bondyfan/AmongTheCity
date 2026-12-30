import * as access from '../access.js';

// The runtime invokes us after WebGPU's first frame. Do not fetch a model
// or look up a river cell while the player is still in a different city.
export function install(ctx) {
  const { phoneHome, phone } = ctx;
  const key = ctx.profileKey();
  if (!key || ctx.regionId() !== 'cz' || !ctx.career.isFreePlay() || ctx.net || !ctx.waterPlay) return;
  let closed = false, port, screen, scene, pending, opening, mounting, delay = 0;
  const current = () => !closed && !ctx.signal?.aborted && key === ctx.profileKey() && ctx.graphicsApi === 'webgpu';
  function load() {
    return pending ??= import('./port.js').then(({ makePort }) => {
      if (current()) port = makePort(ctx, access);
    }).finally(() => { pending = undefined; });
  }
  async function open() {
    if (!current() || opening) return;
    opening = true;
    try {
      const [{ portScreen }] = await Promise.all([import('./screen.js'), port || load()]);
      if (!current() || !phone.isOpen || phone.screen !== phoneHome || !port) return;
      screen ??= portScreen(ctx, port);
      phone.show(screen);
    } catch (error) {
      if (current()) ctx.hint('Přístav se nepodařilo otevřít.');
      console.warn('[ventures]', error);
    } finally { opening = false; }
  }
  async function mount() {
    mounting = true;
    try {
      const [{ portScene }] = await Promise.all([import('./scene.js'), port || load()]);
      if (!current() || !port) return;
      scene = portScene(ctx);
      delay = 0;
    } catch (error) {
      console.warn('[ventures]', error);
      delay = 15;
    } finally { mounting = false; }
  }
  const unregister = phoneHome.registerApp({ id: 'ventures', title: 'Přístav', open });
  const unsubscribe = access.onPremiumChange(() => {
    delay = 0;
    if (screen && phone.isOpen && phone.screen === screen) screen.refresh();
  });
  return {
    step(dt) {
      if ((delay -= dt) > 0) return;
      const { x, z } = ctx.player.pos;
      const near = Math.abs(x-970) < 140 && Math.abs(z+1120) < 140;
      delay = port?.afloat ? .12 : near ? .32 : 1;
      if (near && !scene && !mounting && current()) void mount();
      if (!port || (!near && !scene && !port.afloat)) return;
      port.step();
      scene?.update(port.sceneState());
      if (scene && !near && !port.afloat) { scene.dispose(); scene = null; }
    },
    dispose() {
      closed = true;
      unregister?.();
      unsubscribe();
      if (screen && phone.screen === screen) {
        if (phone.isOpen) phone.close();
        screen.dispose();
      }
      scene?.dispose();
      port?.dispose();
    },
  };
}
