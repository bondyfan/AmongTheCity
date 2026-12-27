// From the project root, after checking atc-heavy --status:
// ~/.local/bin/atc-heavy -- node --max-old-space-size=4096 scripts/survey-wetlands.mjs
// Optional arguments replace the seven regional extracts (e.g. a full Czech PBF).
// Writes only the wetlands supplement. © OpenStreetMap contributors, ODbL 1.0.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readPbf } from './lib/osmpbf.mjs';
import { REGION, TILE, xOf, zOf } from './lib/world-area.mjs';

const root='public/data/regions/cz/';
const credit='© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright';
const wanted=t=>t?.natural==='wetland';

function area(ring) {
  let a=0;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++)
    a+=ring[j][0]*ring[i][1]-ring[i][0]*ring[j][1];
  return Math.abs(a/2);
}
function inside([x,z],ring) {
  let yes=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i],[c,d]=ring[j];
    if ((b>z)!==(d>z) && x<a+(z-b)*(c-a)/(d-b)) yes=!yes;
  }
  return yes;
}

// Join by node ID before quantising. Never bridge missing ways or lose an
// unresolved inner ring, even when an extract cuts through a relation.
export function rings(parts,nodes) {
  if(parts.some(r=>!r || r.length<2)) return null;
  const open=parts.slice(), result=[];
  while(open.length) {
    const ids=open.shift().slice();
    while(ids[0]!==ids.at(-1)) {
      const end=ids.at(-1);
      const ix=open.findIndex(p=>p[0]===end || p.at(-1)===end);
      if(ix<0) return null;
      const p=open.splice(ix,1)[0];
      ids.push(...(p[0]===end?p.slice(1):p.slice(0,-1).reverse()));
    }
    ids.pop();
    const ring=ids.map(n=>nodes.get(n));
    if(ring.length<3 || !ring.every(Boolean) || area(ring)<.01) return null;
    result.push(ring);
  }
  return result;
}

export function polygons(members,ways,nodes) {
  const role=inner=>rings(members.filter(m=>(m.role==='inner')===inner).map(m=>ways.get(m.ref)),nodes);
  const outer=role(false),inner=role(true);
  if(!outer?.length || !inner) return null;
  const parts=outer.map(o=>({o,i:[]})).sort((a,b)=>area(a.o)-area(b.o));
  for(const h of inner) {
    const part=parts.find(f=>inside(h[0],f.o));
    if(!part) return null;
    part.i.push(h);
  }
  return parts;
}

function read(files) {
  const relations=new Map(), standalone=new Map(), points=new Set(), ways=new Map(), nodes=new Map();
  // Select globally before resolving. A member can live across a regional
  // border, and node, way and relation ID spaces are independent.
  for(const path of files) readPbf(path,{
    onRelation(id,members,t) {
      if(!wanted(t) || relations.has(id)) return;
      const parts=members.filter(m=>m.type==='way' && ['','outer','inner'].includes(m.role));
      for(const m of parts) ways.set(m.ref,null);
      relations.set(id,{parts,t});
    },
  });
  for(const path of files) readPbf(path,{
    onWay(id,refs,t) {
      if(wanted(t) && !standalone.has(id)) standalone.set(id,t);
      else if(!ways.has(id)) return;
      if(ways.get(id)) return;
      ways.set(id,refs);
      for(const n of refs) nodes.set(n,null);
    },
  });
  for(const path of files) readPbf(path,{
    onNode(id,lat,lon,t) {
      if(wanted(t)) points.add(id);
      if(nodes.has(id) && !nodes.get(id)) nodes.set(id,[+xOf(lon).toFixed(1),+zOf(lat).toFixed(1)]);
    },
  });
  const result=[], used=new Set();
  const stats={nodes:points.size,ways:standalone.size,relations:relations.size,unresolved:0,outerWays:0};
  function add(id,t,parts) {
    if(!parts) {stats.unresolved++;return;}
    parts.forEach(({o,i},j)=>result.push({id:id+(j?'.'+j:''),t:t.wetland||'wetland',o,...(i.length?{i}:{})}));
  }
  for(const [id,{parts,t}] of relations) {
    const shapes=t.type==='multipolygon'?polygons(parts,ways,nodes):null;
    add('r'+id,t,shapes);
    if(shapes) for(const m of parts) if(m.role!=='inner') used.add(m.ref);
  }
  for(const [id,t] of standalone) {
    if(used.has(id)) { stats.outerWays++; continue; }
    add('w'+id,t,polygons([{ref:id}],ways,nodes));
  }
  return {result,stats};
}

function survey(paths) {
  if(REGION!=='cz') throw Error('Czech projection required');
  const files=(paths.length?paths:readdirSync('data/raw-osm').filter(f=>f.endsWith('.osm.pbf')).map(f=>'data/raw-osm/'+f)).sort();
  const manifest=JSON.parse(readFileSync(root+'manifest.json','utf8'));
  const tiles=new Set(manifest.tiles.map(t=>t.tx+'_'+t.tz));
  const {result,stats}=read(files);
  const groups=new Map(), index={},types={};
  let holes=0,polygons=0;
  // Store every full polygon once. Index its owner from ALL covered
  // 4.8 km tiles. No straight edges at the cuts and no dedup at runtime.
  for(const f of result.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)) {
    const xs=f.o.map(p=>p[0]),zs=f.o.map(p=>p[1]),keys=[];
    const x0=Math.floor(Math.min(...xs)/TILE),x1=Math.floor(Math.max(...xs)/TILE);
    const z0=Math.floor(Math.min(...zs)/TILE),z1=Math.floor(Math.max(...zs)/TILE);
    for(let i=x0;i<=x1;i++) for(let j=z0;j<=z1;j++)
      if(tiles.has(i+'_'+j)) keys.push(i+'_'+j);
    if(!keys.length) continue;
    const owner=Math.floor(x0/3)+'_'+Math.floor(z0/3);
    for(const k of keys) (index[k]??=new Set()).add(owner);
    if(!groups.has(owner)) groups.set(owner,[]);
    groups.get(owner).push(f);
    polygons++; holes+=f.i?.length??0;
    types[f.t]=(types[f.t]??0)+1;
  }
  if(!polygons) throw Error('No wetlands matched the Czech map');
  for(const k in index) index[k]=[...index[k]].sort();
  const dir=root+'wetlands/';
  mkdirSync(dir,{recursive:true});
  const save=(key,payload)=>writeFileSync(dir+key+'.json',JSON.stringify({credit,...payload})+'\n');
  for(const [key,areas] of groups) save(key,{areas});
  const counts={...stats,polygons,holes,outside:result.length-polygons,types};
  save('index',{tile:TILE,sources:files.map(f=>basename(f)),counts,tiles:index});
  console.log(counts,{packs:groups.size,tiles:Object.keys(index).length});
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) survey(process.argv.slice(2));
