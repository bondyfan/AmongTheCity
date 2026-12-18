import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { encodeMap } from '../scripts/lib/encode-map.mjs';
import { decodeMap, readMap } from '../js/mapcodec.js';
import { extendEdge, heightsFromBytes, pruneGrids } from '../js/mapgrid.js';
import { nearbyTiles } from '../js/map-index.js';
import { cleanBuildings, changedHouses, restoreHouses } from '../js/building-changes.js';
import { serialize, parse, blank } from '../js/savegame.js';
import { countryPack } from '../js/country-packs.js';
import { REGIONS, mapUrl, project, unproject } from '../js/regions.js';
import { shipPublicFile } from '../scripts/lib/publish-data.mjs';

test('ATC1 retains decimal and nondecimal coordinates, dictionaries, Unicode and nested rings', async()=>{
  const house={t:'apartments',n:'Šťastný',o:[[-4800.2,0],[0.1,-1.2],[11.3,-3333.7]],holes:[[[1,2],[5,4]]]};
  const raw={tx:-2,tz:10,buildings:[house,house],big:123456789012,n:null,meta:[true,false,1/3],empty:[]};
  const b=encodeMap(raw);
  assert.deepEqual(decodeMap(b),raw);
  assert.deepEqual(await readMap(new Response(gzipSync(b)),'city.atc?v=1'),raw);
  assert.deepEqual(await readMap(new Response(JSON.stringify(raw)),'legacy.json'),raw);
  for (const bad of [b.subarray(0,10),b.subarray(0,b.length-1),Buffer.concat([b,Buffer.of(1)])])
    assert.throws(()=>decodeMap(bad));
  assert.throws(()=>decodeMap(encodeMap(JSON.parse('{"__proto__":{}}'))));
});

test('sparse queries match exhaustive owner and water queries across boundaries',()=>{
  const by=new Map(), tiles=[];
  for(let i=-16;i<=16;i++) for(let j=-15;j<=16;j++) {
    if((i+j)%5===0)continue;
    const t={tx:i,tz:j,slot:tiles.length+1,wb:[100*i-280,100*j-120,100*i+130,100*j+110]};
    by.set(i+','+j,t);tiles.push(t);
  }
  tiles[0].wb=[-90000,-2000,3100,3000];
  const nearby=nearbyTiles(tiles,by,100);
  for(let x=-1990;x<=1800;x+=95) for(const r of [0,10,110,11000]) {
    const z=x*0.8;
    const hits=([a,b,c,d])=>Math.hypot(Math.max(0,a-x,x-c),Math.max(0,b-z,z-d))<=r;
    const within=t=>hits([t.tx*100,t.tz*100,(t.tx+1)*100,(t.tz+1)*100]) || hits(t.wb);
    assert.deepEqual(nearby(x,z,r,true).filter(within),tiles.filter(within));
  }
});

test('height predictor supports negative differences, nodata and cache expiry',()=>{
  assert.deepEqual([...heightsFromBytes(Uint8Array.from([2,1,253,0,0,0,255,0]),2)],[1,0,-32766,-32767]);
  const edge=new Int16Array(9).fill(-32768);
  assert.equal(extendEdge(edge,3),false);
  edge[4]=1250; edge[8]=1300;
  assert.equal(extendEdge(edge,3),true);
  assert.ok(!edge.includes(-32768));
  assert.equal(edge[4],1250);
  assert.equal(edge[8],1300);
  const g={grids:new Map([['0,0',1],['15,0',1]]),tile:4800,_conformed:new Set(['0,0'])};
  pruneGrids(g,15*4800,0,1800);
  assert.deepEqual([...g.grids.keys()],['15,0']);
  assert.equal(g._conformed.size,0);
});

test('only changed components survive a save and are local to the visited region',()=>{
  const key='-4.12/300.00/8', ledger=new Map([[key,{V0:4,V1:15,'L1.3':{hp:0},
    'D0.0':{hp:100,open:false,knocks:0},'D2.5':{hp:36,open:true,knocks:2},cabV0:{hp:0},junk:{hp:0}}]]);
  const buildings=changedHouses(ledger,undefined,'cz');
  const saved=parse(serialize({...blank(),buildings})).state.buildings;
  const restored=new Map();
  restoreHouses(restored,saved,'mahe');
  assert.equal(restored.size,0);
  restoreHouses(restored,saved,'cz');
  assert.deepEqual(restored.get(key),{V0:4,'L1.3':{hp:0,open:false,knocks:0},
    'D2.5':{hp:36,open:true,knocks:2},cabV0:{hp:0,open:false,knocks:0}});
  assert.equal(cleanBuildings({cz:{[key]:{V0:0}}}),undefined);
  assert.ok(!('buildings' in parse(serialize(blank())).state));
});

test('each country gets a local frame and path, Mahé keeps JSON, fixtures stay out of distribution',()=>{
  const pack=countryPack('xx',{origin:{lat:48,lon:16},envelope:{latS:47,latN:49,lonW:15,lonE:17},
    home:'capital',spawns:{capital:{x:50,z:-50}}});
  const p=project(48.5,16.3,pack);
  assert.deepEqual(unproject(p.x,p.z,pack),{lat:48.5,lon:16.3});
  assert.equal(mapUrl('places',pack),'data/regions/xx/places.atc');
  assert.equal(mapUrl('lights',REGIONS.mahe),'data/regions/mahe/overview.json');
  assert.equal(mapUrl('manifest',REGIONS.cz),'data/regions/cz/manifest.json');
  for(const path of ['data/ground','data/pardubice.json','data/regions/cz/tiles','assets','worklets']) assert.ok(shipPublicFile(path));
  for(const path of ['data/tiles','data/overview.json','data/terrain/1_1.bin']) assert.ok(!shipPublicFile(path));
});
