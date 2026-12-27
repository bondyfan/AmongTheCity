// Run from the repository root with atc-heavy. The original map and source
// extracts are inputs only. Paths and IDs in the supplement are independent
// of the ATC feature numbering used for saves.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { readPbf } from './lib/osmpbf.mjs';
import { xOf, zOf, REGION, TILE } from './lib/world-area.mjs';
import { parcels } from '../js/webgpu/crops/survey.js';
import { FRUITS, hash, inside, site } from '../js/orchards/layout.js';
import { CHUNK } from '../js/config.js';

const root='public/data/regions/cz';
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const round=m=>Math.round(m*10)/10;

// Resolve by node ID before projection. Both ways and relations may span
// extracts, and the same way can be reversed inside a multipolygon.
export function joinRings(segments) {
  const edges=segments.slice(), rings=[];
  while(edges.length) {
    const chain=edges.pop().slice();
    while(chain.at(-1)!==chain[0]) {
      const end=chain.at(-1);
      const n=edges.findIndex(p=>p[0]===end || p.at(-1)===end);
      if(n<0) return null;
      const [next]=edges.splice(n,1);
      chain.push(...(next[0]===end ? next : next.slice().reverse()).slice(1));
    }
    if(chain.length<4) return null;
    rings.push(chain.slice(0,-1));
  }
  return rings;
}

export function readOrchards(dir=process.env.OSM_DIR || 'data/raw-osm') {
  const files=readdirSync(dir).filter(f=>f.endsWith('.osm.pbf')).sort();
  if(REGION!=='cz'||!files.length) throw Error('Expected Czech OSM extracts');
  const ways=new Map(), relations=new Map(), members=new Set(), nodes=new Map();
  const stats={files,observations:0,points:0,ways:0,relations:0,invalid:0,memberWays:0};
  const scan=cb=>{for(const f of files) readPbf(join(dir,f),cb)};
  scan({
    onNode(id,lat,lon,t){if(t?.landuse==='orchard')stats.points++},
    onWay(id,refs,t) {
      if(t?.landuse!=='orchard')return;
      stats.observations++;
      ways.set(id,{refs,t});
    },
    onRelation(id,parts,t) {
      if(t?.landuse!=='orchard')return;
      stats.observations++;
      relations.set(id,{parts:parts.filter(p=>p.type==='way' && ['','outer','inner'].includes(p.role)),t});
    }
  });
  stats.ways=ways.size;
  stats.relations=relations.size;
  for(const {parts} of relations.values())for(const p of parts)members.add(p.ref);
  if(members.size)scan({onWay(id,refs,t){if(members.has(id))ways.set(id,{refs,t})}});
  for(const {refs} of ways.values())for(const id of refs) nodes.set(id,null);
  const mapped=new Map();
  scan({onNode(id,lat,lon,t) {
    if(nodes.has(id)) nodes.set(id,[round(xOf(lon)),round(zOf(lat))]);
    if(t?.natural==='tree')mapped.set(id,[round(xOf(lon)),round(zOf(lat))]);
  }});
  const areas=[], consumed=new Set();
  function add(id,t,outer,inner) {
    if(!outer.length || [...outer,...inner].some(p=>!p?.length || p.some(i=>!nodes.get(i))))return false;
    const shells=joinRings(outer), holes=joinRings(inner);
    if(!shells || !holes)return false; // Never fill a missing inner ring.
    const project=r=>r.map(i=>nodes.get(i));
    areas.push({id,t,shells:shells.map(project),holes:holes.map(project)});
    return true;
  }
  for(const [id,{parts,t}] of relations) {
    const refs=p=>ways.get(p.ref)?.refs;
    const outer=parts.filter(p=>p.role!=='inner'), inner=parts.filter(p=>p.role==='inner');
    for(const p of outer) consumed.add(p.ref);
    if(!add('r'+id,t,outer.map(refs),inner.map(refs)))stats.invalid++;
  }
  for(const [id,{refs,t}] of ways) {
    if(t?.landuse!=='orchard')continue;
    if(consumed.has(id)){stats.memberWays++;continue}
    if(!add('w'+id,t,[refs],[]))stats.invalid++;
  }
  return {stats,areas,trees:[...mapped.values()]};
}

const fruitNames=[
  /apple|malus|jablo/, /pear|pyrus|hruš/, /cherr|prunus avium|prunus cerasus|třeš|višň|sakur/,
  /plum|prunus domestica|švest|slivon/, /apricot|armeniaca|meruň/, /peach|persica|brosk/,
  /walnut|juglans|oře[chš]/, /chestnut|castanea|kaštan/,
];
const codes=value=>FRUITS.map((_,k)=>k).filter(k=>fruitNames[k].test(value));
const unit=(seed,k)=>hash(seed,k)/4294967296;
const fixed=v=>Number(v.toFixed(7));

function bounds(ring,c=1,s=0) {
  let a=Infinity,b=Infinity,d=-Infinity,e=-Infinity;
  for(const [x,z] of ring) {
    const u=c*x+s*z,v=c*z-s*x;
    a=Math.min(a,u); b=Math.min(b,v); d=Math.max(d,u); e=Math.max(e,v);
  }
  return [a,b,d,e];
}

// Estimate the long axis of a tight oriented rectangle. Long straight
// boundaries are tried first so that ties on square plots remain stable.
export function bearing(ring,degrees) {
  if(typeof degrees==='string' && /^\d{1,3}(\.\d+)?°?$/.test(degrees)) {
    const value=parseFloat(degrees);
    if(value<=360)return (value-90)*Math.PI/180;
  }
  const axes=ring.map(([x,z],i)=>{
    const [u,v]=ring[(i+1)%ring.length];
    return {angle:Math.atan2(v-z,u-x),len:(u-x)**2+(v-z)**2};
  }).sort((a,b)=>b.len-a.len);
  let min=Infinity, best=0;
  for(const {angle} of axes.slice(0,48)) {
    const [a,b,u,v]=bounds(ring,Math.cos(angle),Math.sin(angle));
    const area=(u-a)*(v-b);
    if(area<min*.998) {
      min=area;best=angle+(u-a<v-b?Math.PI/2:0);
    }
  }
  return best;
}

export function planPlot(id,t,ring) {
  const hints=[t.trees,t.crop,t.produce,t.species,t.genus].join(' ').toLowerCase();
  const name=t.name?.toLowerCase()??'';
  if(/\bhop|humulus|fast_growing_wood|truffle/.test(hints)||/borůvková plantáž|^vinohrady$/.test(name))return;
  const seed=hash(Number(id.slice(1)),id.charCodeAt(0));
  const angle=bearing(ring,t['row:direction']??t['trees:direction']??t.direction);
  const c=fixed(Math.cos(angle)),s=fixed(Math.sin(angle));
  const [a,b,u,v]=bounds(ring,c,s), area=(u-a)*(v-b);
  let kinds=codes(hints);
  if(!kinds.length) kinds=codes(name);
  const identified=!!kinds.length;
  const sparse=t.orchard==='meadow_orchard'||t.abandoned==='yes'||t.natural==='scrub'||
    /star[ýy]|starých/.test(name);
  const rows=/row|regular|intensive/.test(t.orchard??'') || t['row:direction']!=null;
  const old=sparse||(!rows && unit(seed,2)<(area<8500 ? .39 : .085));
  if(!identified) {
    const k=unit(seed,3);
    kinds=old && k<.37?[0,1,2,3]:[k<.52?0:k<.77?3:k<.92?2:1];
  }
  const nut=kinds.some(k=>k>=6), broad=nut||kinds.includes(2);
  const along=round((old?7.4:nut?7.1:broad?5.4:4.7)+unit(seed,6)*1.1);
  const across=round((old?8.6:nut?8.4:broad?6.6:6.1)+unit(seed,7)*1.1);
  const x=round(((a+u)*c-(b+v)*s)*.5),z=round(((a+u)*s+(b+v)*c)*.5);
  const height=parseFloat(t.height);
  const plan={id,seed,kinds,old,x,z,c,s,along,across};
  if(height>2 && height<10) plan.height=height;
  return {plan,identified,box:bounds(ring),ni:Math.ceil(.5*(u-a)/along)+1,nj:Math.ceil(.5*(v-b)/across)+1};
}

const key=(x,z)=>x+','+z;
const zone=(x,z)=>Math.floor(x/120)+Math.floor(z/120)*8192;
function file(index,box,feature,pad=0) {
  for(let i=Math.floor((box[0]-pad)/120);i<=Math.floor((box[2]+pad)/120);i++)
    for(let j=Math.floor((box[1]-pad)/120);j<=Math.floor((box[3]+pad)/120);j++) {
      const k=i+j*8192;
      if(!index.has(k))index.set(k,[]);
      index.get(k).push(feature);
    }
}

function cropIndex(src) {
  const fields=new Map();
  for(const {o,i,x0,z0,x1,z1} of parcels(gunzipSync(readFileSync(src))))
    file(fields,[x0,z0,x1,z1],{x0,z0,x1,z1,rings:[o,...i]},2);
  return fields;
}
function planted(fields,x,z) {
  return fields?.some(f=>x>=f.x0-2 && x<=f.x1+2 && z>=f.z0-2 && z<=f.z1+2 &&
    inside(f.rings,x,z,-1.7));
}

// Store runs of occupied row indices by 120 m home cell. Only the positions
// which survive the outline, tree survey and LPIS masks need reach the game.
// No list of millions of coordinates and no LPIS fetch on a mesh worker.
function append(cells,x,z,row,i) {
  const runs=cells[key(Math.floor(x/CHUNK),Math.floor(z/CHUNK))]??=[];
  const n=runs.length;
  if(n && runs[n-3]===row && runs[n-1]===i)runs[n-1]++;
  else runs.push(row,i,i+1);
}

export function survey({stats,areas,trees}) {
  const dir=join(root,'orchards');
  const existing=new Set(json(join(root,'manifest.json')).tiles.map(t=>key(t.tx,t.tz)));
  const crops=json(join(root,'crops-2026/index.json'));
  if(crops.tile!==2*TILE || TILE%CHUNK) throw Error('Incompatible orchard grid');
  const lpis=new Set(crops.tiles.map(([x,z])=>key(x,z)));
  const points=new Map(), polygons=new Map(), packs=new Map();
  for(const [x,z] of trees)file(points,[x,z,x,z],[x,z],5);
  Object.assign(stats,{excluded:0,identified:0,holes:0,overlap:0,lpis:0,mapped:0,sites:0,areas:0,old:0});
  for(const {id,t,shells,holes} of areas) {
    for(const ring of shells) {
      const plot=planPlot(id,t,ring);
      if(!plot){stats.excluded++;continue}
      const {box,identified}=plot;
      plot.rings=[ring,...holes.filter(h=>inside([ring],...h[0]))];
      stats.holes+=plot.rings.length-1;
      if(identified)stats.identified++;
      file(polygons,box,plot,2);
      for(let x=Math.floor(box[0]/crops.tile);x<=Math.floor(box[2]/crops.tile);x++)
        for(let z=Math.floor(box[1]/crops.tile);z<=Math.floor(box[3]/crops.tile);z++) {
          const k=key(x,z);
          if(!packs.has(k))packs.set(k,[]);
          packs.get(k).push(plot);
        }
    }
  }
  mkdirSync(dir,{recursive:true});
  const tiles=[],live=new Set(),old=new Set();
  for(const [k,plots] of packs) {
    const name=k.replace(',','_');
    const fields=lpis.has(k)?cropIndex(join(root,'crops-2026',name+'.bin')):null;
    const pack={};
    for(const plot of plots) {
      const {plan,rings,ni,nj}=plot;
      const owned=new Map();
      for(let row=-nj;row<=nj;row++)for(let i=-ni;i<=ni;i++) {
        const {x,z,id}=site(plan,row,i);
        if(key(Math.floor(x/crops.tile),Math.floor(z/crops.tile))!==k)continue;
        if(!inside(rings,x,z,plan.old?2.45:1.9))continue;
        const tile=key(Math.floor(x/TILE),Math.floor(z/TILE));
        if(!existing.has(tile))continue;
        if(unit(id,7)<(plan.old ? .18 : .038))continue;
        const sector=zone(x,z);
        if(points.get(sector)?.some(([u,v])=>(x-u)**2+(z-v)**2<21)){stats.mapped++;continue}
        if(planted(fields?.get(sector),x,z)){stats.lpis++;continue}
        if(polygons.get(sector)?.some(p=>p.plan.id<plan.id && inside(p.rings,x,z,-1.7))){stats.overlap++;continue}
        if(!owned.has(tile))owned.set(tile,{});
        append(owned.get(tile),x,z,row,i);
        stats.sites++;
      }
      for(const [tile,cells] of owned) {
        (pack[tile]??=[]).push({plan,rings,cells});
        live.add(plan.id);
        if(plan.old)old.add(plan.id);
      }
    }
    const keys=Object.keys(pack);
    if(!keys.length)continue;
    tiles.push(...keys);
    writeFileSync(join(dir,name+'.bin'),gzipSync(JSON.stringify(pack),{level:9}));
  }
  stats.areas=live.size; stats.old=old.size;
  const index={version:1,tile:TILE,chunk:CHUNK,tiles:tiles.sort(),stats,
    credit:'© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright',
    mask:'MZe LPIS 2026',placement:'Estimated rows within regional orchard boundaries. Tree positions and untagged species are inferred.'};
  writeFileSync(join(dir,'index.json'),JSON.stringify(index)+'\n');
  console.log(stats,'tiles',tiles.length);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if(!process.env.ATC_HEAVY_SLOT)throw Error('Use atc-heavy -- node --max-old-space-size=3072 scripts/survey-orchards.mjs');
  survey(readOrchards());
}
