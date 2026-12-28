// Run from the repository root under atc-heavy. Default is read-only.
// --write refreshes only the small storefront supplements, never the map packs.
import { register } from 'node:module';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { _setRegionForTest, unproject } from '../js/regions.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { unitFrame } from '../js/stores/butcher/catalog.js';
import { rawShops, root, surroundings, round } from './butchers/sources.mjs';
import { resolve, same } from './butchers/resolve.mjs';
import { exception, frontage } from './butchers/frontage.mjs';

if(!process.env.ATC_HEAVY_SLOT)throw Error('Use atc-heavy');
register(new URL('../tests/three-alias.mjs',import.meta.url));
const {landmarkOf}=await import('../js/landmarks.js');
const write=process.argv.includes('--write');
const report=[];
for(const region of readdirSync(root).sort()) {
  _setRegionForTest(region);
  const local=surroundings(region,region==='cz'?rawShops():[]);
  stampPartyWalls(local.buildings);
  const {rows,near,houses,venues}=resolve(local);
  const tiles={},placed=[],stats={};
  const add=(t,key,row)=>((tiles[t]??={})[key]??=[]).push(row);
  const resolved=new Set();
  for(const r of rows) {
    const {p,f,n,points,raw}=r;
    let reason=exception(r);
    const model=!reason && landmarkOf(f);
    if(model && !model.store)reason='structure';
    const e=!reason && frontage(r,near,region,placed);
    if(!reason && !e)reason=r.noAccess?'access':'wall';
    let door=null;
    if(e) {
      const t=+e.t.toFixed(7);
      const frame=unitFrame(f,e.i,t,e.w);
      if(!frame)throw Error('Invalid bay '+f._id);
      door=frame.door.map(round);
      placed.push(e);
      resolved.add(r);
      add(f.tile,'units',[f.j,...f.o[0],e.i,t,e.w,n||null]);
    }
    for(const [i,v] of points.entries())if(e || i)
      add(v.tile,'points',[v.j,...v.p]);
    const status=reason||'ok';
    stats[status]=(stats[status]||0)+1;
    const {lat,lon}=unproject(...p);
    const tagged=r.b?.u==='butcher' || points.some(v=>v.t==='butcher');
    report.push({region,status,name:n||null,source:p,lat:+lat.toFixed(6),lon:+lon.toFixed(6),
      evidence:tagged?'butcher':!points.length&&!r.b?'pbf':'name',raw,level:r.level,indoor:r.indoor,
      building:r.b?._id,points:points.map(v=>v.tile+'/'+v.j),host:f?._id,hostTile:f?.tile,hostName:f?.n,
      door,approach:e?e.door.map(round):null});
  }
  for(const f of houses) {
    const row=rows.find(r=>r.b===f);
    // Preserve independent building names and unresolved map labels.
    const clear=!!f.n && (!row || (resolved.has(row) && same(row.n,f.n)));
    add(f.tile,'houses',[f.j,...f.o[0],Number(clear)]);
  }
  console.log(region,JSON.stringify({houses:houses.length,points:venues.length,unique:rows.length,
    rawOnly:rows.filter(r=>!r.b&&!r.points.length).length,unnamed:report.filter(r=>r.region===region&&!r.name&&r.status==='ok').length,
    crossTile:rows.filter(r=>r.f && r.points.some(v=>v.tile!==r.f.tile)).length,stats}));
  if(!rows.length)continue;
  const path=root+region+'/butchers.json';
  const json=JSON.stringify({version:1,region,tiles})+'\n';
  if(write)writeFileSync(path,json);
  else if(readFileSync(path,'utf8')!==json)throw Error('Stale storefronts '+region);
}
const out=process.argv.indexOf('--report');
if(out>=0)writeFileSync(process.argv[out+1],JSON.stringify(report,null,2)+'\n');
