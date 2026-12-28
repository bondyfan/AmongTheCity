// Local OSM extracts and the actual manifests used by the game. No map rebuild.
// © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readPbf } from '../lib/osmpbf.mjs';
import { decodeMap } from '../../js/mapcodec.js';
import { project } from '../../js/regions.js';

export const root = 'public/data/regions/';
export const read = path => JSON.parse(readFileSync(path,'utf8'));
export const round = x => +x.toFixed(1);
export const centre = o => [0,1].map(k=>round(o.reduce((n,p)=>n+p[k],0)/o.length));
export function point(lat,lon) {
  const {x,z}=project(lat,lon);
  return [round(x),round(z)];
}

export function rawShops() {
  const files=readdirSync('data/raw-osm').filter(s=>s.endsWith('.osm.pbf')).sort();
  const shops=new Map(),vertices=new Map();
  let duplicates=0;
  function keep(id,t,p) {
    if(t?.shop!=='butcher')return;
    if(shops.has(id)) { duplicates++;return; }
    shops.set(id,{id,t,p});
    if(id.startsWith('w'))for(const v of p)vertices.set(v,null);
  }
  for(const file of files)readPbf('data/raw-osm/'+file,{
    onNode(id,lat,lon,t) { if(t?.shop==='butcher')keep('n'+id,t,point(lat,lon)); },
    onWay(id,refs,t) {keep('w'+id,t,refs);},
    onRelation(id,refs,t) {if(t?.shop==='butcher')throw Error('Review relation '+id);},
  });
  for(const file of files)readPbf('data/raw-osm/'+file,{
    onNode(id,lat,lon) {if(vertices.has(id))vertices.set(id,point(lat,lon));},
  });
  const rows=[];
  for(const {id,t,p} of shops.values()) {
    const o=id.startsWith('w') ? p.slice(0,-1).map(v=>vertices.get(v)) : null;
    if(o && (p[0]!==p.at(-1) || o.some(q=>!q)))throw Error('Incomplete way '+id);
    const conflict=t['diet:vegan']==='only' || t.description==='jídelna';
    rows.push({id,p:o?centre(o):p,n:t.name||t.brand,level:t.level,indoor:t.indoor,building:t.building,conflict});
  }
  console.log({files,duplicates,raw:rows.length});
  return rows;
}

// Include explicit trade names on unclassified premises. Never infer a trade
// from a chain, processor, menu, deli department or another tagged shop.
export const named = f => (!f.u || f.u==='yes') && /^řeznictví(?: |$)|^Novák MASO-UZENINY$/iu.test(f.n);
export const tileKey = t => t.tx+'_'+t.tz;
export function tile(t) {
  const buf=readFileSync('public/'+t.f);
  return t.f.endsWith('.atc') ? gunzipSync(buf) : buf;
}
export function unpack(buf,t) {
  return t.f.endsWith('.atc') ? decodeMap(buf) : JSON.parse(buf);
}
function seeds(tiles,raw) {
  const points=raw.map(r=>r.p);
  for(const t of tiles) {
    const buf=tile(t);
    // ATC1 stores every string at least once as literal UTF-8.
    if(!['butcher','Řeznictví','řeznictví','ŘEZNICTVÍ','Novák MASO-UZENINY'].some(s=>buf.includes(s)))continue;
    const a=unpack(buf,t);
    for(const f of a.buildings)if(f.u==='butcher'||named(f))points.push(...f.o);
    for(const v of a.venues||[])if(v.t==='butcher'||named({...v,u:v.t}))points.push(v.p);
  }
  return points;
}

// Retain just local geometry for the second pass. Neighbour tiles contribute
// walls, roads and obstacles even when they have no butcher tag themselves.
export function surroundings(region,raw) {
  const {tiles,tile:size}=read(root+region+'/manifest.json');
  const points=seeds(tiles,raw);
  const local={region,raw,buildings:[],venues:[],roads:[],barriers:[],trees:[],water:[],rails:[],furniture:[]};
  const cells=new Set(),key=(x,z)=>x*65536+z;
  for(const [x,z] of points)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
    cells.add(key(Math.floor(x/80)+i,Math.floor(z/80)+j));
  function close(o) {
    let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
    for(const [x,z] of o) {
      const i=Math.floor(x/80),j=Math.floor(z/80);
      if(cells.has(key(i,j)))return true;
      a=Math.min(a,i);b=Math.min(b,j);c=Math.max(c,i);d=Math.max(d,j);
    }
    for(let i=a;i<=c;i++)for(let j=b;j<=d;j++)if(cells.has(key(i,j)))return true;
    return false;
  }
  for(const [i,t] of tiles.entries()) {
    if(!points.some(([x,z])=>Math.abs(x-(t.tx+.5)*size)<size/2+450 &&
      Math.abs(z-(t.tz+.5)*size)<size/2+450))continue;
    const data=unpack(tile(t),t);
    for(const k of ['buildings','venues','roads','barriers','trees','water','rails','furniture']) {
      for(const [j,f] of (data[k]||[]).entries()) {
        const p=f.o||f.p||f;
        if(!close(Array.isArray(p[0])?p:[p]))continue;
        if(k==='buildings'||k==='venues')Object.assign(f,{tile:tileKey(t),j,_id:(i+1)*1048576+j+1});
        local[k].push(f);
      }
    }
  }
  console.log(region,tiles.length,points.length,local.buildings.length);
  return local;
}
