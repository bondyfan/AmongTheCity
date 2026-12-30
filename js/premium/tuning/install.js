import * as fleet from '../fleet/model.js';
import { registerGarageAction } from '../garages/api.js';
import { isStock, readAppearance, blocked } from './model.js';

export function install(ctx) {
  let clear, editor, dressed, opening = false, disposed = false, generation = 0;
  const profile = ctx.profileKey();
  const events = new AbortController();
  const { signal } = events;
  const current = () => !disposed && !ctx.signal.aborted && profile && ctx.profileKey()===profile;

  async function refresh() {
    const turn = ++generation;
    const car = fleet.activeCar(), id = fleet.activeCarId();
    if (dressed!==car?.mesh || !current() || !car?.owned || !id || car.fleetId!==id) {
      clear?.();
      clear = dressed = null;
    }
    if (!current() || !car?.mesh || !id || car.fleetId!==id || !car.owned) return;
    const saved = readAppearance(profile,{id,kind:car.kind});
    if (isStock(saved)) {
      clear?.();
      clear = dressed = null;
      return;
    }
    try {
      const { applyAppearance } = await import('./appearance.js');
      if (turn===generation && current() && car===fleet.activeCar() && car.fleetId===id && car.owned) {
        clear = applyAppearance(car.mesh,car,saved);
        dressed = car.mesh;
      }
    } catch (error) {
      console.warn('Vzhled vozu se nepodařilo načíst.',error);
    }
  }

  async function open(id, options = {}) {
    if (!current() || editor || opening) return;
    const usable = () => current() && (!options.canUse || options.canUse());
    if (!usable()) return;
    opening = true;
    try {
      const { openEditor } = await import('./editor.js');
      if (!usable()) return;
      const reason = blocked(ctx);
      if (reason) return ctx.hint(reason);
      editor = openEditor(ctx, fleet, id ?? fleet.activeCarId(), usable, options.anchor, () => { editor = null; });
    } catch (error) {
      if (current()) ctx.hint('Tuning se teď nepodařilo otevřít.');
      console.warn('Tuning',error);
    } finally { opening = false; }
  }

  const phone = ctx.phoneHome?.registerApp({id:'tuning',title:'Tuning',open:()=>open()});
  const bench = registerGarageAction({id:'tuning',title:'Tuning',open:options=>open(null,options)});
  window.addEventListener('atc:tuning-open',e=>open(e.detail?.id),{signal});
  window.addEventListener('atc:fleet-change',refresh,{signal});
  window.addEventListener('atc:tuning-change',refresh,{signal});
  window.addEventListener('storage',e=>{
    if (e.key===null || e.key.startsWith('atc:tuning:1:')) refresh();
  },{signal});
  refresh();
  return { dispose() {
    disposed = true;
    events.abort();
    phone?.();
    bench();
    editor?.close();
    clear?.();
  }};
}
