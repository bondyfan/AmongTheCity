import { canPay, pay } from '../../wallet.js';
import { charge } from '../../playrules.js';

export const TOOLS = [
  { id:'pick', name:'Paklíč', price:350, trust:0, wear:24, use:'Zámky 1–2' },
  { id:'pro', name:'Profi sada', price:2900, trust:1, wear:13, use:'Zámky 1–4' },
  { id:'starter', name:'Startovací zařízení', price:4500, trust:2, wear:10, use:'Start 3' },
  { id:'decoder', name:'Dekodér', price:15000, trust:5, wear:8, use:'Zámek 5 a start 4–5' },
];
export const XP_MAX = 240;
export const validTier = tier => Number.isInteger(tier) && tier >= 1 && tier <= 5;

// The character bag already commits a set of small strings with every save.
// Keep one namespaced record there. Trunk IDs are kind|parkingId, so neither
// a boot search nor a kit deposit can consume this entry. No extra storage
// key, inventory count, replacement of bag.store or account lookup.
const PREFIX = 'theft:1:';
const fields = ['xp','trust', ...TOOLS.map(t => t.id)];
const number = (n, max) => Number.isInteger(n) && n >= 0 && n <= max ? n : 0;

export function createTools({ bag, world, dealer, notify, enabled, tierOf }) {
  const store = bag?.store, key = bag?.key, records = store?.finds;
  const current = () => bag?.store === store && bag?.key === key &&
    (!world?.stores || world.stores.bag === bag);
  let record = records && Array.from(records).find(id => typeof id === 'string' && id.startsWith(PREFIX));
  const saved = record?.slice(PREFIX.length).split(':').map(Number) ?? [];
  const state = { xp:number(saved[0],XP_MAX), trust:number(saved[1],999999) };
  TOOLS.forEach(({id,trust},i) => {
    state[id] = state.trust >= trust ? number(saved[i+2],100) : 0;
  });
  const practice = new WeakMap();
  let changing = false, warned = false;

  function save() {
    if (!current()) return false;
    if (!records) return !store;
    const next = PREFIX + fields.map(id => state[id]).join(':');
    if (record === next) return true;
    if (record ? !records.has(record) : records.size >= 8192) return false;
    if (record) records.delete(record);
    records.add(next);
    if (bag.save()) { record = next; return true; }
    records.delete(next);
    if (record) records.add(record);
    return false;
  }
  function progress() {
    if (save()) warned = false;
    else if (!warned) {
      warned = true;
      notify('Batoh se nepodařilo uložit. Postup zatím platí jen v této hře.');
    }
  }

  function toolFor(tier,phase) {
    if (!current() || !validTier(tier)) return null;
    if (phase === 'start') {
      if (tier <= 2) return 'hands';
      return tier === 3 ? (state.starter ? 'starter' : null) : (state.decoder ? 'decoder' : null);
    }
    if (phase !== 'lock') return null;
    if (tier === 5) return state.decoder ? 'decoder' : null;
    if (state.pro) return 'pro';
    return tier <= 2 && state.pick ? 'pick' : null;
  }

  function quote(tool) {
    const health = state[tool.id];
    const cost = health ? Math.ceil(tool.price * (100-health) / 150) : tool.price;
    return { health, cost:charge(cost), unlocked:state.trust >= tool.trust };
  }
  function buy(tool) {
    if (changing || !current() || !enabled() || !TOOLS.includes(tool) || !dealer?.ready || !dealer.valid()) return false;
    const { health, cost, unlocked } = quote(tool);
    if (!unlocked || health === 100 || !canPay(cost)) return false;
    changing = true;
    try {
      state[tool.id] = 100;
      if (!save()) {
        state[tool.id] = health;
        notify('Nákup se neuložil do batohu. Peníze ti zůstaly.');
        return false;
      }
      if (pay(cost, (health ? 'Oprava · ' : '') + tool.name)) return true;
      state[tool.id] = health;
      progress();
      return false;
    } finally { changing = false; }
  }

  function mistake(id,severity = 1) {
    if (id === 'hands') return true;
    const tool = TOOLS.find(t => t.id === id);
    if (!current() || !tool || !state[id]) return false;
    if (!(severity > 0) || !Number.isFinite(severity)) return true;
    const before = state[id];
    state[id] = Math.max(0, before - Math.ceil(tool.wear * Math.min(1,severity)));
    progress();
    if (!state[id]) notify(tool.name + ' už nefunguje. Náhradu má Roman.');
    else if (before > 25 && state[id] <= 25) notify(tool.name + ' · zbývá ' + state[id] + ' %. Roman nabízí opravu.');
    return state[id] > 0;
  }
  function success(car,phase) {
    if (!current() || !car || typeof car !== 'object' || state.xp === XP_MAX) return;
    const bit = phase === 'lock' ? 1 : phase === 'start' ? 2 : 0;
    const done = practice.get(car) ?? 0;
    if (!bit || (done & bit)) return;
    const tier = tierOf(car);
    if (!validTier(tier)) return;
    practice.set(car, done | bit);
    state.xp = Math.min(XP_MAX, state.xp + 3 + tier * 2);
    progress();
  }
  function handedOver() {
    state.trust = Math.min(state.trust + 1,999999);
    progress();
    return TOOLS.find(tool => tool.trust === state.trust);
  }
  // The bag checks the active character and the last storage version on
  // write. Validate both before letting the host irreversibly remove a car.
  function canHandOver() {
    return current() && (!store || (records && (record ? records.has(record) : records.size < 8192) && bag.save()));
  }
  return { current, quote, buy, toolFor, mistake, success, handedOver, canHandOver,
    get skill() { return current() ? state.xp / XP_MAX : 0; },
    get xp() { return state.xp; }, get trust() { return state.trust; } };
}
