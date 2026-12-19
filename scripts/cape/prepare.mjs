// Adapt the Florida split extract to the standard ATC1 importer. Keep OSM
// routes and footprint identifiers separate from the renderer.
import { readFileSync,writeFileSync,mkdirSync,copyFileSync } from 'node:fs';
import { REGION, ORIGIN, OFFSET, M_PER_LAT, M_PER_LON, wantedTiles, xOf,zOf,lonOf,latOf } from '../lib/world-area.mjs';
import { extractTile } from '../lib/osm-features.mjs';
import { CAPE_PADS, VAB, HANGARS, PAD_B, PAD_41 } from '../../js/cape/site.js';

const root=process.argv[2];
if(!root || REGION!=='us-cape') throw Error('Set ATC_REGION=us-cape and pass scratch directory');
mkdirSync(root+'/clean',{recursive:true});
const roads=[], tiles=wantedTiles();
const frame={origin:ORIGIN,offset:OFFSET,mPerLat:M_PER_LAT,mPerLon:M_PER_LON};
const pads=[
  ...CAPE_PADS.map(p=>[p.x,p.z+25,p.id==='lc39a'?195:148,217,p.groundY,p.id==='lc39a'?129:38]),
  [VAB.x,VAB.z+40,214,278,VAB.groundY,30],
  ...HANGARS.map(p=>[p.x,p.z,76,108,p.groundY,19]),
  [PAD_B.x,PAD_B.z,204,192,14,100],
  [PAD_41.x,PAD_41.z,130,124,5,50],
];
// Transporter rails are modelled on the slab. Treating them as mainline
// rail would cut the launch mound to enforce a railway grade.
const replaced=new Set([26929904,152954278,475501780,569088673,1445875980,
  1218842323,1218842324,1218842325,1218842326,96332348,96332360]);
function keep(e) {
  const t=e.tags??{};
  // All water has the same 0 datum and is handled by the sea layer. Do
  // not carve holes with the inland-river engine on top of that surface.
  if(t.natural==='water' || t.waterway || t.highway==='proposed' ||
    (t.traffic_sign && t.highway!=='stop') || t.barrier?.includes('gate')) return false;
  if(e.type==='way' && replaced.has(e.id)) return false;
  const g=e.geometry ?? e.members?.flatMap(m=>m.geometry??[]) ?? [e];
  let l=Infinity,r=-Infinity,a=Infinity,b=-Infinity;
  for(const p of g) {
    const x=xOf(p.lon),z=zOf(p.lat);
    l=Math.min(l,x);r=Math.max(r,x);a=Math.min(a,z);b=Math.max(b,z);
  }
  if(l>14450 || r< -14450 || a>OFFSET.z+14450 || b<OFFSET.z-14450) return false;
  const x=(l+r)/2, z=(a+b)/2;
  if(t.building==='yes' && !t.amenity && !t.shop) {
    t.building='industrial';
    t['roof:shape']??='flat';
    t['building:colour']??=['#b5bdc0','#b3aea2','#c6c6bd'][e.id%3];
  }
  if(!t.highway && (t.building || t.barrier || t.landuse || t.natural==='tree')) {
    if(CAPE_PADS.some(p=>Math.abs(p.x-x)<60 && z>p.z-52 && z<p.z+108)) return false;
    if(Math.hypot(x-867,z+192914)<15) return false;
  }
  if(t.highway) {
    // The game reads km/h. Posted American limits are tagged in mph.
    if(/mph/i.test(t.maxspeed)) t.maxspeed=String(Math.round(parseFloat(t.maxspeed)*1.609344));
    if(t.name==='Crawlerway') Object.assign(t,{width:'12.2',surface:'gravel'});
    if(t.highway==='unclassified' && t.name && !t.width) t.width='7.2';
    if(t.highway==='service' && t.name && !t.width) t.width='5.4';
    if(e.id===96332341) {
      // Keep the drivable end of the service lane out of the boarding bay.
      e.geometry=[{lon:lonOf(3208),lat:latOf(-187691)},e.geometry.at(-1)];
    }
    if(e.id===780026262) {
      // The centreline is drawn straight through the HIF on the survey.
      // Route gameplay traffic around its western wall.
      e.geometry.splice(1,e.geometry.length-2,...[[3141,4374],[3129,4467],[3137,4497],[3168,4497]]
        .map(([x,z])=>({lon:lonOf(x),lat:latOf(z+OFFSET.z)})));
    }
  }
  return true;
}
for(const [tx,tz] of tiles) {
  const file='/'+tx+'_'+tz+'.json';
  const tile=JSON.parse(readFileSync(root+'/split'+file,'utf8'));
  tile.elements=tile.elements.filter(keep);
  for(const [i,p] of CAPE_PADS.entries()) {
    if(Math.floor(p.x/4800)!==tx || Math.floor(p.z/4800)!==tz) continue;
    const geometry=[[-51,-50],[51,-50],[51,109],[-51,109],[-51,-50]].map(
      ([x,z])=>({lat:latOf(p.z+z),lon:lonOf(p.x+x)}));
    tile.elements.push({type:'way',id:-1-i,tags:{aeroway:'apron',area:'yes'},geometry});
  }
  writeFileSync(root+'/clean'+file,JSON.stringify(tile));
  for (const {p,w,br,d,n} of extractTile(tile,tx,tz).roads)
    if(d || n==='Crawlerway') roads.push({p,w,br});
}
copyFileSync(root+'/split/_routes.json',root+'/clean/_routes.json');
writeFileSync(root+'/frame.json',JSON.stringify({...frame,tiles,pads,roads}));
const named=[
  ['Kennedy Space Center · LC-39A',CAPE_PADS[1]],['Cape Canaveral · SLC-40',CAPE_PADS[0]],
  ['Vehicle Assembly Building',VAB],['Launch Complex 39B',PAD_B],['Space Launch Complex 41',PAD_41],
  ['Playalinda Beach',{x:-1941,z:-197820}],['Kennedy Space Center Visitor Complex',{x:-7149,z:-183618}],
  ['Launch and Landing Facility',{x:-8253,z:-193649}],
];
const places=named.map(([n,p])=>({n,t:'suburb',r:3,p:[Math.round(p.x),Math.round(p.z)]}));
writeFileSync(root+'/places.json',JSON.stringify({...frame,places}));
console.log({tiles:tiles.length,roads:roads.length});
