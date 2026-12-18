// The procedural layout lives in code. A save contains only differences
// from pristine rooms, indexed by region, footprint centre and storeys.
const houseKey = /^-?\d{1,7}\.\d{2}\/-?\d{1,7}\.\d{2}\/([1-9]\d{0,2})$/;
const partKey = /^(?:[DL]\d{1,3}\.\d{1,4}|cabV\d{1,3})$/;
const entries = obj => obj && typeof obj === 'object' && !Array.isArray(obj) ? Object.entries(obj) : [];

export function cleanBuildings(raw) {
  const regions = {};
  let remaining = 20000;
  for (const [region, houses] of entries(raw)) {
    if (!/^[a-z][a-z0-9-]{0,15}$/.test(region) || region==='constructor' || region==='prototype') continue;
    const valid = {};
    for (const [key, state] of entries(houses)) {
      const match = houseKey.exec(key);
      if (!match) continue;
      const changes = {};
      for (const [id, value] of entries(state)) {
        if (!remaining) break;
        if (/^V\d{1,3}$/.test(id)) {
          if (!Number.isInteger(value) || value<=0 || value>=+match[1]) continue;
          changes[id] = value;
        } else if (partKey.test(id) && value && typeof value === 'object') {
          const hp = Number.isFinite(value.hp) ? Math.min(100,Math.max(0,value.hp)) : 100;
          const knocks = Number.isInteger(value.knocks) ? Math.min(1e6,Math.max(0,value.knocks)) : 0;
          const open = value.open === true;
          if (hp===100 && !open && !knocks) continue;
          changes[id] = { hp, open, knocks };
        } else continue;
        remaining--;
      }
      if (Object.keys(changes).length) valid[key]=changes;
      if (!remaining) break;
    }
    if (Object.keys(valid).length) regions[region]=valid;
    if (!remaining) break;
  }
  return Object.keys(regions).length ? regions : undefined;
}

export function restoreHouses(ledger, saved, region) {
  for (const [key, parts] of entries(cleanBuildings(saved)?.[region])) ledger.set(key,parts);
}

export function changedHouses(ledger, saved, region) {
  if (!ledger) return saved;
  return cleanBuildings({ ...saved, [region]:Object.fromEntries(ledger) });
}
