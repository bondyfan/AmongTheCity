import { hasPremium } from '../access.js';
import { createWorkshop } from './model.js';

export function install(ctx) {
  if (!ctx.profileKey() || ctx.signal.aborted) return {};
  const dispose = ctx.theftActivity?.attachWorkshop?.(equipment => {
    const model = createWorkshop({
      profileKey:() => ctx.signal.aborted ? null : ctx.profileKey(),
      premium:hasPremium, equipment,
    });
    function open(body,showGear) {
      let closed = false, release;
      body.textContent = 'Otevírám dílnu…';
      import('./workshop.js').then(({ mount }) => {
        if (closed || ctx.signal.aborted) return;
        if (!model.available()) {
          body.textContent = 'Dílna není pro tento profil dostupná.';
          return;
        }
        release = mount(body,model,() => ctx.isBusy(),showGear);
      }).catch(() => {
        if (!closed) body.textContent = 'Dílna teď není dostupná. Nářadí si můžeš koupit i opravit vedle.';
      });
      return () => { closed = true; release?.(); };
    }
    return { open, observe:model.observe };
  });
  return { dispose };
}
