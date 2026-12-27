// A panel facade can have a conventional floor plan. Only a successful
// panelPlan owns a PanelHouse, its interactive fittings and its residents.
const ordinary = new Set(['house','office','flats','school','hospital','civic','hotel','industrial','garage']);
export function roomUse(p, fi = 0, f = {}) {
  if (!p || !ordinary.has(p.use) || p.block || p.arcade || p.epee || p.storeFittings ||
      p.brand || f.sealed || f._counter || f._sf != null) return;
  if (p.sign || p.customFront || (f.u && f.u !== 'office')) {
    // Flats may share a frontage with a ground-floor business.
    if (!(fi > 0 && p.use === 'flats' && p.sign?.shop)) return;
  }
  return p.use;
}
