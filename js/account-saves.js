// The game reads synchronously. A verified profile supplies the initial slots.
// Keep guest saves untouched, queue writes per slot, and only retry a pending
// write for its original account and revision.
import { browserStore, makeStore, SAVE_KEY, FREE_SAVE_KEY } from './savegame.js';
import { regionKey } from './regions.js';
import { freeSlot, freeSlotId, nameConflict } from './free-slots.js';
import { bagSnapshot } from './free-bag.js';
import { FREE_BAG_KEY } from './playrules.js';

let current = null;
export const soloKey = key => current ? current.uid + ':' + key : key;
export const soloStore = (key = SAVE_KEY) => current ? current.store(key) : browserStore(key);
export function useSaves(account) { current = account; }

// Discover the saves themselves. A separate list could lose a character if
// the second write failed, or if two tabs created characters simultaneously.
export function freeIds(account = current) {
  const ids = new Set();
  function add(slot) {
    const id = freeSlotId(slot);
    if (id && slot === regionKey(freeSlot(id))) ids.add(id);
  }
  if (account) for (const key of account.slots?.() ?? []) add(key);
  const prefix = account ? account.uid + ':' : '';
  try {
    for (let i=0; i<localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix + FREE_SAVE_KEY + '-p-')) continue;
      if (!account) add(key);
      else if (key.endsWith(':pending')) add(key.slice(prefix.length,-8));
    }
  } catch { /* browser storage is unavailable */ }
  return [...ids];
}

export function accountSaves({ uid, saves = {} }, send, warn) {
  const stores = new Map();
  // Keep the same account and running game. Only replace clean free-play
  // slots whose server revision actually changed, including deletion markers.
  function refresh(snapshot) {
    if (current !== account || !snapshot) return;
    for (const slot of new Set([...Object.keys(saves), ...Object.keys(snapshot)])) {
      if (!slot.startsWith(FREE_SAVE_KEY)) continue;
      const next = snapshot[slot];
      if (saves[slot]?.revision === next?.revision) continue;
      const cached = stores.get(slot);
      if (cached && !cached.invalidate(next)) continue;
      if (next) saves[slot] = next;
      else delete saves[slot];
    }
    return saves;
  }
  function store(slot) {
    if (stores.has(slot)) return stores.get(slot).store;
    const key = uid + ':' + slot + ':pending';
    let base = saves[slot]?.revision ?? null;
    let raw = saves[slot]?.state ? JSON.stringify(saves[slot].state) : null;
    let pending, sending, transfer, rejectedName, deleting = false, conflict = false;
    function keepConflict(row) {
      const backup = key + ':conflict';
      const previous = localStorage.getItem(backup);
      const value = JSON.stringify(row);
      localStorage.setItem(previous && previous !== value ? backup + ':' + row.revision : backup, value);
      const disk = JSON.parse(localStorage.getItem(key));
      if (disk?.revision === row.revision) localStorage.removeItem(key);
    }
    try {
      const row = JSON.parse(localStorage.getItem(key));
      if (row && row.revision !== base) {
        if (row.base === base || row.previous === base) {
          pending = { ...row, base };
          raw = row.state ? JSON.stringify(row.state) : null;
        } else {
          keepConflict(row);
          warn('Na účtu je jiný postup. Místní kopie zůstala v prohlížeči.');
        }
      } else if (row) localStorage.removeItem(key);
    } catch { /* blocked storage */ }

    function flush() {
      if (!pending || sending || conflict || current !== account) return;
      const row = sending = pending;
      transfer = send('save', { uid, slot, base, revision: row.revision, state: row.state }).then(() => {
        base = row.revision;
        saves[slot] = {revision:base,state:row.state};
        sending = null;
        if (pending === row) pending = null;
        try {
          const disk = JSON.parse(localStorage.getItem(key));
          if (disk?.revision === base) localStorage.removeItem(key);
        } catch { /* nothing to clean */ }
        return flush();
      }, e => {
        sending = null;
        if (e.code === 'name_taken') {
          // A rejected name is not an offline save. Keep its data for recovery
          // without reserving that name or silently submitting it on login.
          rejectedName = nameConflict(e.mode);
          try {
            keepConflict(pending);
            pending = null;
            raw = saves[slot]?.state ? JSON.stringify(saves[slot].state) : null;
          } catch { conflict = true; }
          if (current === account) warn(rejectedName);
          return;
        }
        conflict = e.status === 409;
        if (current === account) warn(conflict
          ? 'Postup se změnil jinde. Kopie zůstala tady, znovu načti hru.'
          : 'Uloženo v prohlížeči. Přenos na účet se zatím nezdařil.');
      });
      return transfer;
    }
    function write(value) {
      if (current !== account || deleting || stores.get(slot)?.store !== local)
        throw Error('Účet nebo postava se změnily.');
      const disk = JSON.parse(localStorage.getItem(key));
      if (disk && disk.revision !== pending?.revision && disk.revision !== sending?.revision &&
          disk.revision !== base) throw Error('V jiné kartě čeká novější uložení.');
      const row = { base, previous: sending?.revision, revision: crypto.randomUUID(),
        state: value ? JSON.parse(value) : null };
      localStorage.setItem(key, JSON.stringify(row));
      rejectedName = null;
      raw = value;
      pending = row;
      flush();
    }
    // Unlike an autosave, a deletion needs an explicit server acknowledgement.
    // Never queue a destructive operation to run on a later login.
    async function deleteFree(stillCurrent) {
      if (deleting || current !== account || conflict || !raw ||
          (slot !== regionKey(FREE_SAVE_KEY) && !freeSlotId(slot))) return false;
      deleting = true;
      try {
        if (pending) await (sending ? transfer : flush());
        if (current !== account || conflict || pending || localStorage.getItem(key) !== null ||
            !stillCurrent()) return false;
        const revision = crypto.randomUUID();
        const reply = await send('save', { uid, slot, base, revision, state:null });
        if (reply?.revision !== revision) return false;
        base = revision;
        raw = null;
        saves[slot] = {revision,state:null};
        return true;
      } finally {
        deleting = false;
      }
    }
    const local = makeStore({
      getItem: k => k === slot ? raw : null,
      setItem(k, v) { if (k === slot) write(v); else localStorage.setItem(uid+':'+k, v); },
      removeItem(k) { if (k === slot) write(null); else localStorage.removeItem(uid+':'+k); },
    }, slot);
    local.deleteFree = deleteFree;
    local.deleted = () => base !== null && !raw;
    local.nameError = async () => {
      if (sending) await transfer;
      return rejectedName;
    };
    function invalidate(next) {
      if (sending || deleting) return false;
      if (pending) {
        // A confirmed deletion with an unrelated revision cannot accept a
        // checkpoint from before the deletion. Preserve it outside the roster.
        const deleted = next?.state === null && next.revision &&
          ![pending.base,pending.previous,pending.revision].includes(next.revision);
        if (!conflict && !deleted) return false;
        try { keepConflict(pending); } catch { return false; }
      }
      raw = null;
      stores.delete(slot);
      return true;
    }
    stores.set(slot, { store:local, flush, invalidate });
    flush();
    return local;
  }
  const account = { uid, store, refresh, slots:() => [...Object.keys(saves), ...stores.keys()],
    retry() { for (const s of stores.values()) s.flush(); } };
  return account;
}

// Import only on the player's request. Never overwrite an existing account save.
export function guestCopies() {
  if (!current) return [];
  return [SAVE_KEY, regionKey(FREE_SAVE_KEY), ...freeIds(null).map(id => regionKey(freeSlot(id)))].flatMap(slot => {
    const target = soloStore(slot);
    if (target.peek().reason !== 'empty') return [];
    const source = browserStore(slot).peek();
    if (!source.ok) return [];
    const person = source.state.freeCharacter;
    const name = person?.name;
    if (person && slot !== SAVE_KEY)
      person.bag = bagSnapshot(freeSlotId(slot) ? slot + '-bag' : regionKey(FREE_BAG_KEY),person.bag);
    return [{ name,label: slot === SAVE_KEY ? 'kampaň' : name ? 'postavu ' + name : 'volnou hru',
      copy: () => target.peek().reason === 'empty' && target.save(source.state, source.state.savedAt || Date.now()) }];
  });
}
