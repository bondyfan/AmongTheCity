// Run via atc-heavy. The M map and the minimap read this small list without
// streaming the 3D tiles or expanding thousands of cemetery outlines.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { _setRegionForTest, REGIONS } from '../js/regions.js';
import { HOSPITALS } from '../js/config.js';
import { restoreCemeteries } from '../js/cemetery/catalog.js';
import { restoreButchers } from '../js/stores/butcher/catalog.js';
import { servicesInto } from '../js/d11services.js';
import { forecourtFrame } from '../js/forecourt.js';
import { stampFuelShops } from '../js/stores/fuel/sites.js';
import { carParcel } from '../js/stores/showgates.js';
import { replacesHotel } from '../js/brezuvky/site.js';
import { approach, levelName, worldAt } from '../js/palac/plan.js';
import { units } from '../js/palac/units.js';
import { municipalities } from './lib/map-municipalities.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const write = process.argv.includes('--write');
const files = process.argv.slice(2).filter(s => s !== '--write');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const round = v => Math.round(v*10)/10;
const rites = {j:'Židovský hřbitov',pet:'Zvířecí hřbitov',w:'Vojenský hřbitov'};
const kinds = new Set(['fuel','station','police','hospital','fire_station']);

// Midpoint of an interior span. Unlike a box centre or centroid this stays
// on the plot even for a crescent or a churchyard with the church cut out.
function pin({o,i}) {
  const zs = o.map(p => p[1]), lo = Math.min(...zs), hi = Math.max(...zs);
  let best, width = 0;
  for (const t of [.5,.375,.625,.25,.75,.125,.875]) {
    const z = lo+(hi-lo)*t, hits = [];
    for (const ring of [o,...(i ?? [])]) {
      let [a,b] = ring.at(-1);
      for (const [x,y] of ring) {
        if ((b>z)!==(y>z)) hits.push(a+(x-a)*(z-b)/(y-b));
        a=x; b=y;
      }
    }
    hits.sort((a,b) => a-b);
    for (let j=1; j<hits.length; j+=2) {
      const score = (hits[j]-hits[j-1])*(1-Math.abs(t-.5));
      if (score>width) {
        width = score;
        best = [(hits[j]+hits[j-1])/2,z];
      }
    }
  }
  return best;
}

for (const region of Object.values(REGIONS)) {
  const {id} = region, root = 'public/'+(region.map ?? region.data);
  _setRegionForTest(id);
  const manifest = json(root+'manifest.json');
  const supplement = name => existsSync(root+name+'.json') ? json(root+name+'.json').tiles : {};
  const butchers = supplement('butchers'), cemeteries = supplement('cemeteries');
  const town = region.czech && municipalities(files,manifest);
  const groups = {}, seen = new Set();
  function add(kind,[x,z],name) {
    if (!Number.isFinite(x+z)) throw Error('Invalid '+kind);
    const row = [round(x),round(z)];
    const key = kind+':'+row.join();
    if (seen.has(key)) return;
    seen.add(key);
    if (name || town) row.push(name || '');
    if (town) row.push(town(x,z)?.name ?? '');
    (groups[kind] ??= []).push(row);
  }
  // The Space Coast spawn is only a fallback position, not a hospital.
  const hospitals = id==='us-cape' ? [] : region.hospitals ?? HOSPITALS;
  for (const h of hospitals) add('hospital',[h.x,h.z],h.name);
  if (region.czech) {
    const coco = units.find(u => u.id===181), p = worldAt(...approach(coco));
    add('barber',[p.x,p.z],coco.name+' · '+levelName(coco.level));
  }
  for (const {tx,tz,f} of manifest.tiles) {
    const key = tx+'_'+tz;
    const data = f.endsWith('.atc') ? decodeMap(gunzipSync(readFileSync('public/'+f))) : json('public/'+f);
    restoreButchers(data,id,butchers[key]);
    for (const v of data.butcherVenues ?? []) add('butcher',v.p[0],v.n);
    restoreCemeteries(data,cemeteries[key]);
    for (const plots of [data.green,data.burials]) for (const plot of plots ?? []) {
      if (plot.t!=='cemetery' || plot._burialDuplicate || plot.o.length<3) continue;
      const p = pin(plot);
      if (p) add('cemetery',p,plot.n || rites[plot.rite]);
    }
    servicesInto(data);
    if (region.czech && data.pois?.some(p => p.t==='fuel')) {
      const hosts = data.buildings.filter(b => !carParcel(b) && !replacesHotel(b));
      for (const _ of stampFuelShops(data,hosts)) { /* resolve the shop flag */ }
    }
    for (const poi of data.pois ?? []) {
      if (!kinds.has(poi.t)) continue;
      if (poi.t==='fuel') {
        const {x,z} = forecourtFrame(poi,data.roads);
        add('fuel',[x,z],poi.shop ? (poi.n || 'Benzínka')+' · prodejna · popruhy' : poi.n);
      } else {
        if (poi.t==='hospital' && hospitals.some(h => Math.hypot(h.x-poi.p[0],h.z-poi.p[1])<120)) continue;
        add(poi.t,poi.p,poi.n);
      }
    }
  }
  const credit = '© OpenStreetMap contributors, ODbL 1.0'+(town ? ' · ČÚZK, RÚIAN Obec, 20. 12. 2026' : '');
  const content = JSON.stringify({region:id,credit,groups})+'\n';
  const file = root+'map-places.json';
  console.log(id,JSON.stringify(Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length]))));
  if (write) writeFileSync(file,content);
  else if (readFileSync(file,'utf8')!==content) throw Error('Stale '+file);
}
