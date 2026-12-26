// The police layer can arrive independently. Let Vite include it when present
// and keep the unbundled client usable during a partial checkout.
const path = './incidents/medic-alert.js';
const alerts = import.meta.env?.MODE
  ? import.meta.glob('./incidents/medic-alert.js', {eager:true})[path]
  : await import(/* @vite-ignore */ path).catch(() => null);

export function watchMedic(service, p) {
  p.medic = true;
  p.onHurt = blow => {
    if (!(blow.dmg > 0)) return;
    const by = blow.by;
    const byPlayer = !blow.remote && (blow.byPlayer ??
      (by === 'bullet' || by === 'melee' || by === 'player' || (!!by && by === service.focus?.car)));
    // CrimeLaw matches this exact actor synchronously inside Combat.bullet.
    alerts?.reportMedicAttack?.({x:p.x, z:p.z, byPlayer, fatal:!!p.dead, victim:p});
  };
}
