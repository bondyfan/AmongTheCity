// The game reads synchronously. A verified profile supplies the initial slots.
// Keep guest saves untouched, queue writes per slot, and only retry a pending
// write for its original account and revision.
import { browserStore, makeStore, SAVE_KEY, FREE_SAVE_KEY } from './savegame.js';
import { regionKey } from './regions.js';

let current = null;
export const soloKey = key => current ? current.uid + ':' + key : key;
export const soloStore = (key = SAVE_KEY) => current ? current.store(key) : browserStore(key);
export function useSaves(account) { current = account; }

export function accountSaves({ uid, saves }, send, warn) {
  const stores = new Map();
  function store(slot) {
    if (stores.has(slot)) return stores.get(slot).store;
    const key = uid + ':' + slot + ':pending';
    let base = saves[slot]?.revision ?? null;
    let raw = saves[slot]?.state ? JSON.stringify(saves[slot].state) : null;
    let pending, sending, conflict = false;
    try {
      const row = JSON.parse(localStorage.getItem(key));
      if (row && row.revision !== base) {
        if (row.base === base || row.previous === base) {
          pending = { ...row, base };
          raw = row.state ? JSON.stringify(row.state) : null;
        } else {
          localStorage.setItem(key + ':conflict', JSON.stringify(row));
          localStorage.removeItem(key);
          warn('Na účtu je jiný postup. Místní kopie zůstala v prohlížeči.');
        }
      } else if (row) localStorage.removeItem(key);
    } catch { /* blocked storage */ }

    function flush() {
      if (!pending || sending || conflict || current !== account) return;
      const row = sending = pending;
      send('save', { uid, slot, base, revision: row.revision, state: row.state }).then(() => {
        base = row.revision;
        sending = null;
        if (pending === row) pending = null;
        try {
          const disk = JSON.parse(localStorage.getItem(key));
          if (disk?.revision === base) localStorage.removeItem(key);
        } catch { /* nothing to clean */ }
        flush();
      }, e => {
        sending = null;
        conflict = e.status === 409;
        if (current === account) warn(conflict
          ? 'Postup se změnil jinde. Kopie zůstala tady, znovu načti hru.'
          : 'Uloženo v prohlížeči. Přenos na účet se zatím nezdařil.');
      });
    }
    function write(value) {
      if (current !== account) throw Error('Účet se změnil.');
      const row = { base, previous: sending?.revision, revision: crypto.randomUUID(),
        state: value ? JSON.parse(value) : null };
      localStorage.setItem(key, JSON.stringify(row));
      raw = value;
      pending = row;
      flush();
    }
    const local = makeStore({
      getItem: k => k === slot ? raw : null,
      setItem(k, v) { if (k === slot) write(v); else localStorage.setItem(uid+':'+k, v); },
      removeItem(k) { if (k === slot) write(null); else localStorage.removeItem(uid+':'+k); },
    }, slot);
    stores.set(slot, { store:local, flush });
    flush();
    return local;
  }
  const account = { uid, store, retry() { for (const s of stores.values()) s.flush(); } };
  return account;
}

// Import only on the player's request. Never overwrite an existing account save.
export function guestCopies() {
  if (!current) return [];
  return [SAVE_KEY, regionKey(FREE_SAVE_KEY)].flatMap(slot => {
    const target = soloStore(slot);
    if (target.load().reason !== 'empty') return [];
    const source = browserStore(slot).load();
    if (!source.ok) return [];
    return [{ label: slot === SAVE_KEY ? 'kampaň' : 'volnou hru',
      copy: () => target.load().reason === 'empty' && target.save(source.state, source.state.savedAt || Date.now()) }];
  });
}
