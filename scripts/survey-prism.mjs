// Survey ATC footways, road margins and static obstacles. See docs/PRISM.md.
// Inputs: downloaded RUIAN GeoJSON pages (argv), game tiles © OpenStreetMap contributors.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { dealerCount } from '../js/prism/routes.js';
import { pointInPolygon, distPointToSegment } from '../js/geo.js';
import { compactWalk } from './lib/prism-line.mjs';
import { segDist } from '../js/roofclear.js';

const read = file => file.endsWith('.atc') ? decodeMap(gunzipSync(readFileSync(file))) : JSON.parse(readFileSync(file));
const dist = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const round = x => Math.round(x*10)/10;
// Reserve the seating strip even at night when its tables are invisible.
const terraces=new Set(['cafe','restaurant','pub','bar','ice_cream','coffee','pastry',
  'confectionery','tea','biergarten']);
const inside = ([x,z], polygons) => !polygons || polygons.some(([outer,...holes]) =>
  pointInPolygon(x,z,outer) && !holes.some(h => pointInPolygon(x,z,h)));
function municipalities(region, data) {
  const {places,origin,mPerLat,mPerLon} = data;
  if (region !== 'cz') {
    // Verified municipal seats in these small packs. E.g. Ougrée belongs to Seraing.
    const seats = region==='mahe' ? ['Victoria'] : ['Liège','Seraing','Herstal','Ans','Flémalle','Saint-Nicolas',
      'Grâce-Hollogne','Chaudfontaine','Beyne-Heusay','Oupeye','Neupré','Juprelle','Awans','Engis','Fexhe-le-Haut-Clocher'];
    return seats.map((name,i) => {
      const hits = places.filter(p=>p.r<=2 && p.n===name);
      if (hits.length!==1) throw Error(name);
      return {...hits[0], id:i+1};
    });
  }
  const names = new Map(), ids = new Set(), towns = [];
  for (const p of places) if (p.r<=2 || p.t==='hamlet') {
    if (!names.has(p.n)) names.set(p.n,[]);
    names.get(p.n).push(p);
  }
  for (const file of process.argv.slice(2)) for (const f of read(file).features) {
    const {kod:id,nazev:n,statuskod} = f.properties;
    if (statuskod===1 || ids.has(id)) continue;
    ids.add(id);
    const g=f.geometry;
    const polygons=(g.type==='Polygon'?[g.coordinates]:g.coordinates).map(poly=>poly.map(ring=>
      ring.map(([lon,lat])=>[(lon-origin.lon)*mPerLon,(origin.lat-lat)*mPerLat])));
    const seat=names.get(n)?.find(p=>inside(p.p,polygons));
    // For composite municipalities choose a settlement in the polygon for the
    // walk only. A constituent village's population cannot stand for the town.
    const [ring]=polygons[0];
    const mid=[0,1].map(i=>ring.reduce((s,p)=>s+p[i],0)/ring.length);
    const center=seat || places.filter(p=>p.r<=2 && dist(p.p,mid)<12000 && inside(p.p,polygons))
      .sort((a,b)=>a.r-b.r || dist(a.p,mid)-dist(b.p,mid))[0];
    towns.push({id,n,p:center?.p??mid,pop:seat?.pop,polygons});
  }
  if (ids.size<6200) throw Error('Incomplete RUIAN input');
  return towns;
}

// Test whole segments, including bends, against nearby obstacles. Grid entries
// include the margin and longest step, so only the start cell needs a query.
function obstacles(tiles, x,z,R) {
  const grid=new Map(), pitch=32;
  function add(line,margin,area=false) {
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for (const [px,pz] of line) {
      l=Math.min(l,px);r=Math.max(r,px);t=Math.min(t,pz);b=Math.max(b,pz);
    }
    const pad=margin+5;
    if (l>x+R+pad || r<x-R-pad || t>z+R+pad || b<z-R-pad) return;
    const o={line,margin,area,l:l-pad,r:r+pad,t:t-pad,b:b+pad};
    for(let i=Math.floor((Math.max(l,x-R)-pad)/pitch);i<=(Math.min(r,x+R)+pad)/pitch;i++)
      for(let j=Math.floor((Math.max(t,z-R)-pad)/pitch);j<=(Math.min(b,z+R)+pad)/pitch;j++) {
        const key=i*65536+j;
        if(!grid.has(key)) grid.set(key,[]);
        grid.get(key).push(o);
      }
  }
  function edges(p,w) { for(let i=1;i<p.length;i++) add([p[i-1],p[i]],w); }
  for (const tile of tiles) {
    for(const a of tile.buildings) add(a.o,terraces.has(a.u)?4:.95,true);
    for(const a of tile.venues??[]) if(terraces.has(a.t)) add([a.p,a.p],16);
    for(const a of tile.water) add(a.o,2,true);
    for(const a of tile.roads) if(a.d) edges(a.p,a.w/2+.75);
    for(const a of tile.rails) edges(a.p,2.7);
    for(const a of tile.waterways??[]) edges(a.p,a.w/2+1.6);
    for(const a of tile.barriers??[]) edges(a.p,.85);
    for(const a of tile.trees??[]) add([a,a],.85);
    for(const a of tile.furniture??[]) add([a.p,a.p],1);
  }
  return (a,b)=>{
    const [px,pz]=a;
    for(const o of grid.get(Math.floor(px/pitch)*65536+Math.floor(pz/pitch))??[]) {
      if(px<o.l || px>o.r || pz<o.t || pz>o.b) continue;
      const p=o.line;
      if(o.area && pointInPolygon(px,pz,p)) return false;
      for(let i=o.area?0:1;i<p.length;i++)
        if(segDist(a,b,p[i?i-1:p.length-1],p[i])<o.margin) return false;
    }
    return true;
  };
}

function walks(town, tiles, radius) {
  const {p:[x,z],polygons}=town, need=dealerCount(town.pop);
  const clear=obstacles(tiles,x,z,radius);
  const candidates=[];
  function survey(path,penalty) {
    let run=[],length=0;
    function flush(){
      if(length>=12) {
        const mid=run[run.length>>1];
        const score=dist(mid,town.p)+penalty-2*Math.min(length,105)+Math.max(0,55-length)*5;
        candidates.push({run,mid,score});
      }
      run=[];length=0;
    }
    for(let i=1;i<path.length;i++){
      let a=path[i-1],end=path[i];
      if(distPointToSegment(x,z,...a,...end)>radius){flush();continue;}
      const n=Math.ceil(dist(a,end)/4);
      for(let j=1;j<=n;j++){
        const b=j===n?end:end.map((v,k)=>round(path[i-1][k]+(v-path[i-1][k])*j/n));
        if(dist(b,town.p)>radius || !clear(a,b)) flush();
        else {
          if(!run.length) run.push(a);
          length+=dist(a,b);run.push(b);
          if(length>=175) flush();
        }
        a=b;
      }
    }
    flush();
  }
  for(const tile of tiles) for(const r of tile.roads){
    if(r.br || r.l || !r.p.some(p=>dist(p,town.p)<radius+200)) continue;
    if(!r.d && /^(footway|pedestrian|path|track|cycleway)$/.test(r.t))
      survey(r.p,/^(footway|pedestrian)$/.test(r.t)?0:130);
    else if(r.d && /^(residential|unclassified|living_street|tertiary|secondary)$/.test(r.t)) {
      for(const sign of [-1,1]) survey(r.p.map(([px,pz],i,p)=>{
        const a=p[i-1]??p[i], b=p[i+1]??p[i], k=sign*(r.w/2+1.45)/(dist(a,b)||1);
        return [round(px+(b[1]-a[1])*k),round(pz-(b[0]-a[0])*k)];
      }),210);
    }
  }
  const picked=[];
  candidates.sort((a,b)=>a.score-b.score);
  for(const spacing of [Math.min(350,100+need*12),85,28]) for(const c of candidates) {
    if(picked.some(p=>dist(p.mid,c.mid)<spacing) || !c.run.every(p=>inside(p,polygons))) continue;
    picked.push(c);
    if(picked.length===need) return picked.map(p=>p.run);
  }
  return [];
}

for(const region of ['mahe','be-liege','cz']) {
  const root='public/data/regions/'+region+'/';
  const {tiles,tile:size,format}=read(root+'manifest.json');
  const towns=municipalities(region,read(root+'places.'+(format?'atc':'json')));
  const cache=new Map(), files=new Map(tiles.map(t=>[t.tx+','+t.tz,t.f]));
  function around([x,z],r) {
    const result=[];
    for(let i=Math.floor((x-r)/size);i<=Math.floor((x+r)/size);i++)
      for(let j=Math.floor((z-r)/size);j<=Math.floor((z+r)/size);j++){
        const f=files.get(i+','+j);
        if(!f) continue;
        const t=cache.get(f)??read('public/'+f);
        cache.delete(f);cache.set(f,t);result.push(t);
        if(cache.size>18) cache.delete(cache.keys().next().value);
      }
    return result;
  }
  const row=p=>Math.floor(p.p[1]/size);
  towns.sort((a,b)=>row(a)-row(b)||a.p[0]-b.p[0]);
  const rows=[];
  for(const town of towns) {
    const {id,n,pop}=town;
    const r=Math.max(440,Math.sqrt(dealerCount(pop))*275);
    let paths=walks(town,around(town.p,r+390),r);
    if(!paths.length) paths=walks(town,around(town.p,r+1800),r+1400);
    if(!paths.length) {console.log('missing',id,n,town.p);continue;}
    rows.push([id,n,pop??null,paths.map(compactWalk)]);
    if(rows.length%1000===0) console.log(region,rows.length);
  }
  console.log(region,rows.length,towns.length,rows.reduce((s,r)=>s+r[3].length,0),rows.filter(r=>!r[2]).length);
  if(rows.length!==towns.length) throw Error('Some municipalities lack a safe route');
  writeFileSync(root+'prism.json',JSON.stringify(rows.sort((a,b)=>a[0]-b[0])));
}
