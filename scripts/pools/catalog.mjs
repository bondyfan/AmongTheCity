// Match the surveyed basins against the buildings actually in the Czech pack.
// Sample points just INSIDE the rim so a common wall is not an indoor pool.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../../js/mapcodec.js';
import { pointInPolygon, polygonArea } from '../../js/geo.js';

const root = 'public/data/regions/cz/';
const src = JSON.parse(readFileSync(process.argv[2]+'/survey.json'));
const manifest = JSON.parse(readFileSync(root+'manifest.json'));
const groups = new Map(), stats = {};
const count = name => stats[name] = (stats[name] ?? 0)+1;
for (const f of src) {
  const [tx,tz] = f.tile.split('_').map(Number);
  const x = f.o.reduce((s,p)=>s+p[0],0)/f.o.length;
  const z = f.o.reduce((s,p)=>s+p[1],0)/f.o.length;
  f.samples = f.o.map(([a,b])=>[.83*a+.17*x,.83*b+.17*z]);
  // Include adjacent owners for a building straddling a tile boundary.
  for (let i=tx-1;i<=tx+1;i++) for (let j=tz-1;j<=tz+1;j++) {
    if (Math.max(Math.abs(x-(i+.5)*manifest.tile), Math.abs(z-(j+.5)*manifest.tile))>manifest.tile/2+150) continue;
    const k = i+'_'+j;
    if (!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(f);
  }
}
for (const t of manifest.tiles) {
  const list = groups.get(t.tx+'_'+t.tz);
  if (!list) continue;
  const { buildings } = decodeMap(gunzipSync(readFileSync('public/'+t.f)));
  for (const b of buildings) {
    if (!b.o || b.t==='roof' || b.y>1) continue;
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for (const [x,z] of b.o) {
      x0=Math.min(x,x0); x1=Math.max(x,x1);
      z0=Math.min(z,z0); z1=Math.max(z,z1);
    }
    for (const f of list) {
      const [a,d] = f.samples[0];
      if (a<x0-60 || a>x1+60 || d<z0-60 || d>z1+60) continue;
      let inside=0;
      for (const [x,z] of f.samples) {
        if (x>=x0 && x<=x1 && z>=z0 && z<=z1 && pointInPolygon(x,z,b.o) &&
            !b.i?.some(h=>pointInPolygon(x,z,h))) inside++;
      }
      if (inside) f.touchesBuilding = true;
      if (inside < .55*f.samples.length) continue;
      if (f.kind==='roof') {
        if (inside===f.samples.length && (b.h??6)>(f.roof?.h??0)) f.roof = {o:b.o,h:b.h??6};
      } else if (f.kind!=='indoor') {
        f.kind='indoor';
        count('in building');
      }
    }
  }
}

function pack(ring) {
  let x=0,z=0;
  const arr=[];
  for (const [a,b] of ring) {
    const i=Math.round(a*10), j=Math.round(b*10);
    arr.push(i-x,j-z);
    x=i; z=j;
  }
  return arr;
}
const tiles = {};
for (const f of src) {
  // Some local mappers used location=roof for a sliding garden enclosure.
  // Only infer this for small private footprints clear of all buildings.
  if (f.kind==='roof' && !f.touchesBuilding && f.private && Math.abs(polygonArea(f.o))<85) {
    f.kind='covered';
  }
  const row = [f.key, f.kind, f.private?1:0, pack(f.o)];
  if (f.i || f.roof) row.push(f.i?.map(pack) ?? []);
  if (f.roof) row.push([f.roof.h,pack(f.roof.o)]);
  (tiles[f.tile] ??= []).push(row);
  count(f.kind);
  count(f.key[0]);
  if (f.private) count('private');
  if (f.roof) count('supported roof');
}
const credit = '© OpenStreetMap contributors (ODbL 1.0), © ČÚZK, 2026, ZABAGED® + Ortofoto ČR (CC BY 4.0)';
writeFileSync(process.argv[3] ?? root+'pools.json', JSON.stringify({credit,tiles})+'\n');
console.log(src.length,'pools on',Object.keys(tiles).length,'tiles',stats);
