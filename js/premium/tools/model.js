import { TOOLS, validTier } from '../../theft/trade/tools.js';
import { decorate, finish } from './finish.js';

const limit = 12;
const findTool = id => TOOLS.find(t => t.id === id);
const validStat = (n,max) => Number.isInteger(n) && n >= 0 && n <= max;
const validAttempt = a => a && validTier(a.tier) && ['lock','start'].includes(a.phase) &&
  (a.tool === 'hands' || findTool(a.tool)) && ['success','broken','cancel'].includes(a.result) &&
  validStat(a.mistakes,9999) && validStat(a.wear,100);
const owned = (item,id) => id === 'stock' || !!item?.saved.includes(id);

function read(raw) {
  if (raw === null) return { v:1, items:{}, attempts:[] };
  if (typeof raw !== 'string' || raw.length > 8192) return null;
  const data = JSON.parse(raw);
  if (data?.v !== 1 || !data.items || typeof data.items !== 'object' || Array.isArray(data.items) ||
      !Array.isArray(data.attempts) || data.attempts.length > limit || !data.attempts.every(validAttempt)) return null;
  for (const [id,item] of Object.entries(data.items)) {
    if (!findTool(id) || !Array.isArray(item?.saved) || !item.saved.every(finish) || !owned(item,item.current)) return null;
  }
  return data;
}

// One local record per existing career and region. No entitlement or tool
// inventory in this record. Read again before every write, including a report.
export function createWorkshop({ profileKey, premium, equipment, storage = () => localStorage }) {
  const owner = profileKey();
  const key = 'atc-tools-v1:' + owner;
  let incomplete = false;
  const current = () => !!owner && owner === profileKey() && equipment.current();
  const available = () => current() && equipment.atShop();
  function load() {
    if (!current()) return null;
    try { return read(storage().getItem(key)); } catch { return null; }
  }
  function save(data) {
    if (!current()) return false;
    try { storage().setItem(key,JSON.stringify(data)); return true; }
    catch { return false; }
  }

  function inspect(tool) {
    if (!TOOLS.includes(tool) || !available()) return null;
    const data = load();
    const item = data?.items[tool.id];
    return { ...equipment.quote(tool), current:item?.current ?? 'stock', saved:item?.saved ?? [], readable:!!data };
  }
  function apply(tool,id) {
    if (!TOOLS.includes(tool) || !finish(id) || !available()) return 'unavailable';
    const { unlocked, health } = equipment.quote(tool);
    if (!unlocked || !health) return 'missing';
    const data = load();
    if (!data) return 'storage';
    const item = data.items[tool.id] ??= { current:'stock', saved:[] };
    if (!owned(item,id)) {
      if (!premium()) return 'premium';
      item.saved.push(id);
    }
    item.current = id;
    return save(data) ? 'saved' : 'storage';
  }

  function observe(card,{ tool, phase, tier }) {
    if (!current() || equipment.toolFor(tier,phase) !== tool) return;
    const info = findTool(tool);
    if (!info && tool !== 'hands') return;
    const data = load();
    if (!data) return;
    if (info) decorate(card,finish(data.items[tool]?.current));
    if (!premium()) return;
    const health = () => info ? equipment.quote(info).health : 0;
    const before = health();
    // An expiration during a game never interrupts it. Only record a completed
    // observation for the same profile. No car, position, seed or live advice.
    return (result, mistakes) => {
      if (!current() || (result === 'cancel' && !mistakes)) return;
      const latest = load();
      const entry = { tool, phase, tier, result, mistakes, wear:Math.max(0,before-health()) };
      if (!latest || !validAttempt(entry)) { incomplete = true; return; }
      latest.attempts = [entry, ...latest.attempts.slice(0,limit-1)];
      if (!save(latest)) incomplete = true;
    };
  }
  function diagnostics() {
    if (!available() || !premium()) return null;
    const data = load();
    if (!data) return null;
    const tiers = [1,2,3,4,5].map(tier => ({
      tier, lock:equipment.toolFor(tier,'lock'), start:equipment.toolFor(tier,'start'),
    }));
    return { tiers, attempts:data.attempts, incomplete };
  }
  return { available, inspect, apply, observe, diagnostics };
}
