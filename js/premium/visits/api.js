// One active game world. Expose a fresh roster, never the invitation or the decor.
let active = null;
const listeners = new Set();

export function openVisits() { return active?.open() ?? false; }
export function leaveVisit() { return active?.leave() ?? false; }
export function currentVisit() { return active?.current() ?? null; }
export function visitingHome(id) {
  const row = active?.guest;
  return !!id && row?.place === 'home' && row.home?.id === id;
}

export function onVisitChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function publishVisit() {
  for (const fn of [...listeners]) {
    try { fn(currentVisit()); } catch (error) { console.error('[visits]', error); }
  }
}

export function bindVisits(controller) {
  active = controller;
  return () => {
    if (active !== controller) return;
    active = null;
    publishVisit();
  };
}
