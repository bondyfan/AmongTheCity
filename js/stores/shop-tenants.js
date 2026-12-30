import { inRing } from './site.js';
import { isAlza } from './alza/branch.js';
import { stampAlbert } from './albert/tenant.js';
import { stampBilla } from './billa/tenant.js';

// The importer keeps a house name even when it knows the tenant's trade.
// Only resolve a matching venue inside the same outline. Multiple records
// of the same shop are common, two different names are ambiguous.
const architecture = /(?:^|\s)(?:palác|dům|pasáž|budova|rezidence|polyfunkční objekt)(?:\s|$)/i;
const tradingName = /^(?:obchodní dům|dům (?:knihy|knih|barev|nábytku|módy|obuvi|hraček|potravin))(?:\s|$)/i;
// Butchers have their own wall bay in butcher/catalog.js. This fallback is
// for older maps that still provide just the trade and a venue.
const unit = /^(?:clothes|shoes|books|jewelry|gift|florist|optician|chemist|pharmacy|bakery|butcher|hairdresser|electronics|stationery|cafe|restaurant|fast_food|convenience|supermarket)$/;
export function* stampShopTenants(buildings,venues) {
  if (!venues?.length) return;
  const byTrade = new Map();
  for (const f of buildings) {
    if (!f.u || !f.o || f.sealed || f.y>.5 || !unit.test(f.u)) continue;
    if (f.n && (!architecture.test(f.n) || tradingName.test(f.n)) && !/^(?:obchod|prodejna|shop)$/i.test(f.n)) continue;
    if (!byTrade.has(f.u)) byTrade.set(f.u,[]);
    byTrade.get(f.u).push(f);
    f._shopName='';
  }
  let count=0;
  for (const v of venues) {
    if (v.t==='supermarket') yield* stampAlbert(buildings,v,inRing);
    if (v.t==='supermarket') yield* stampBilla(buildings,v,inRing);
    // The trade on a mixed-use outline often describes a different tenant.
    // Keep that name intact. Only the matching point belongs to the branch.
    if (v.p && isAlza(v,v.t)) {
      for (const f of buildings) {
        if (++count%1500===0) yield;
        if (!f.o || f.sealed || f.y>.5 || f.t==='roof' ||
            !inRing(f.o,...v.p) || f.i?.some(h=>inRing(h,...v.p))) continue;
        (f._alza ??= []).push(v.p.slice());
      }
    }
    if (!v.n || !v.p || !byTrade.has(v.t)) continue;
    const [x,z]=v.p;
    for (const f of byTrade.get(v.t)) {
      if (++count%1500===0) yield;
      if (f._shopName===null || !inRing(f.o,x,z) || f.i?.some(h=>inRing(h,x,z))) continue;
      const name=v.n===f.n && v.b ? v.b : v.n;
      if (name===f.n) continue;
      f._shopName=f._shopName && f._shopName!==name ? null : name;
    }
  }
}
