// The shop writes immediately, including between checkpoints. An account
// checkpoint carries a copy so the same bag can resume on another device.
export function readFreeBag(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const bag = {};
  for (const [id,n] of Object.entries(raw).slice(0,512)) {
    if (id === 'trunkFinds' && Array.isArray(n))
      bag.trunkFinds = n.filter(s => typeof s === 'string' && s.length <= 96).slice(0,8192);
    else if (/^[a-zA-Z0-9_-]{1,64}$/.test(id) && Number.isSafeInteger(n) && n > 0) {
      if (id !== '__proto__' && id !== 'constructor' && id !== 'prototype') bag[id] = n;
    }
  }
  return bag;
}

export function bagSnapshot(key, base) {
  let local;
  try { local = readFreeBag(JSON.parse(localStorage.getItem(key))); } catch { return base; }
  return !local || (base?.atcBagAt || 0) > (local.atcBagAt || 0) ? base : local;
}

export function characterBag(key, saved, restart, active) {
  // Keep the old bag intact if the game closes before the reset checkpoint.
  let base = saved;
  if (restart) {
    const old = bagSnapshot(key);
    base = { atcBagAt: Math.max(Date.now(), (old?.atcBagAt || 0)+1, (saved?.atcBagAt || 0)+1) };
  }
  const snapshot = () => bagSnapshot(key,base);
  return {
    snapshot,
    getItem() {
      const current = snapshot();
      if (!current) return null;
      const { atcBagAt, ...items } = current;
      return JSON.stringify(items);
    },
    setItem(slot, raw) {
      if (slot !== key || !active()) throw Error('Postava se změnila.');
      const atcBagAt = Math.max(Date.now(),(snapshot()?.atcBagAt || 0)+1);
      localStorage.setItem(key,JSON.stringify({ ...JSON.parse(raw), atcBagAt }));
    },
  };
}
