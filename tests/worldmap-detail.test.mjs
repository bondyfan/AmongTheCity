import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { WorldMap } from '../js/worldmap.js';
import { MapDetail, tilePaths } from '../js/worldmap/detail.js';
import { decodeMap } from '../js/mapcodec.js';

const turn = () => new Promise(resolve=>setImmediate(resolve));

function fixture() {
  const tiles = new Map();
  const city = {tile:4800, roads:[], buildings:[], tileAt(x,z) {
    const f = x+'_'+z;
    if (!tiles.has(f)) tiles.set(f,{tx:x,tz:z,state:0,f});
    return tiles.get(f);
  }};
  return Object.assign(Object.create(WorldMap.prototype),{city});
}

test('opening always centres the latest player or car once and keeps zoom and destination', t=>{
  const win = globalThis.window;
  globalThis.window = {devicePixelRatio:1};
  t.after(()=>{ if (win) globalThis.window=win; else delete globalThis.window; });
  const pin = {x:181765,z:21835};
  const m = Object.assign(fixture(),{
    cv:{width:1000,height:500,style:{}},body:{clientWidth:1000,clientHeight:500},
    rx0:-250000,rx1:250000,rz0:-125000,rz1:125000,_dpr:1,
    _open:true,zoom:1,cx:0,cz:0,waypoint:pin,_schedule(){},_draw(){},
  });
  const player = {pos:{x:25,z:-122}};
  const open = car => {
    m._justOpened = true;
    m._layout();
    m.update(player,car);
    m._layout(); // Tile arrivals trigger another layout after opening.
    const {x,z} = car ?? player.pos;
    assert.deepEqual([m.cx,m.cz],[x,z]);
    assert.equal(m.waypoint,pin);
  };
  open();
  assert.equal(m.cv.height/(m.k0*m.zoom),4000);
  m.cx+=500;
  m.cz-=300;
  m._clampView();
  m.update(player);
  assert.deepEqual([m.cx,m.cz],[525,-422]);
  assert.ok(m._inView(player.pos.x,player.pos.z));
  player.pos.x+=10;
  open();
  m.zoom=1;
  open({x:249850,z:124990});
  assert.equal(m.zoom,1);
  m._zoomAt(500,250,2);
  assert.ok(m.cx<249850 && m.cz<124990);
  m.zoom=140;
  m.cx=pin.x; m.cz=pin.z;
  open();
  assert.equal(m.zoom,140);
});

test('map camera crosses live and distant tiles without touching the 3D world',async()=>{
  const map = fixture(), {city} = map, calls=[];
  city.tileAt(-1,0).state = 2;
  city.tileAt(0,-1).state = 3;
  const detail = new MapDetail(map,()=>{},async t=>{
    calls.push(t.f);
    return {streets:[],paths:new Map()};
  });
  assert.equal(detail.view(0,0,1800,1200),true);
  assert.equal(detail.pending,3);
  assert.equal(calls.length,2);
  await turn();
  detail.view(0,0,1800,1200);
  assert.equal(detail.pending,0);
  assert.deepEqual(calls.sort(),['-1_-1','0_-1','0_0']);
  assert.ok(detail.hasOwner([-1,90]) && detail.hasOwner([12,90]));
  assert.equal(detail.hasOwner([9800,95]),false);
  assert.equal(city.tileAt(0,0).state,0);
  assert.equal(city.tileAt(0,-1).state,3);
  assert.deepEqual([city.roads,city.buildings],[[],[]]);
  city.tileAt(0,0).state = 2;
  detail.view(0,0,1800,1200);
  assert.equal(detail.packs.length,2);
  assert.equal(detail.view(0,0,120000,72000),false);
  assert.equal(detail.entries.size,0);
  assert.equal(calls.length,3);
});

test('obsolete queued and in-flight work cannot repaint the next view or closed map', async()=>{
  const calls = [];
  let changes=0;
  const detail = new MapDetail(fixture(),()=>changes++, (tile,signal)=>new Promise(resolve=>{
    calls.push({tile,signal,resolve});
  }));
  detail.view(0,0,18000,12000);
  assert.equal(calls.length,2);
  assert.ok(detail.queue.length>10);
  detail.view(181000,22000,800,400);
  assert.ok(calls.every(c=>c.signal.aborted));
  calls.forEach(c=>c.resolve({}));
  await turn();
  assert.equal(changes,0);
  assert.ok(calls.slice(2).every(c=>c.tile.tx>35));
  detail.close();
  assert.ok(calls.every(c=>c.signal.aborted));
  calls.slice(2).forEach(c=>c.resolve({}));
  await turn();
  assert.deepEqual([detail.active,changes,detail.entries.size],[0,0,0]);
});

test('one unavailable tile leaves the overview in place without a request loop', async()=>{
  let tries=0;
  const detail = new MapDetail(fixture(),()=>{},async()=>{tries++; throw Error('missing');});
  for (let i=0;i<3;i++) {
    detail.view(2400,2400,400,400);
    await turn();
  }
  assert.deepEqual([detail.pending,detail.failed,tries],[0,1,1]);
  assert.equal(detail.hasOwner([2400,2400]),false);
});

test('a remote Ostrava tile produces buildings, streets and real label candidates', async t=>{
  class Path {
    moveTo() {}
    lineTo() {}
    closePath() {}
  }
  const prev = globalThis.Path2D;
  globalThis.Path2D = Path;
  t.after(()=>{ if (prev) globalThis.Path2D=prev; else delete globalThis.Path2D; });
  const map = fixture();
  const data = decodeMap(gunzipSync(readFileSync('public/data/regions/cz/tiles/37_4.atc')));
  const {paths,streets} = await tilePaths(data,map,new AbortController().signal);
  for (const layer of ['buildings','green','paved','water','residential','rails']) assert.ok(paths.has(layer),layer);
  assert.equal(streets.length,data.roads.filter(r=>r.n).length);
  assert.ok(streets.some(r=>r.n==='Kostelní'));
  assert.ok(!paths.has('trees') && !paths.has('signs'));
  Object.assign(map,{zoom:300,_dpr:1,_wx0:180000,_wz0:20700,_wx1:182400,_wz1:23000,
    _st:[],_stScore:[],_stRoad:[]});
  map._collectStreets([],180000,20700,182400,23000,.75);
  map._collectStreets(streets,180000,20700,182400,23000,.75,true);
  assert.ok(map._stN>10 && map._stN<=320);
});

test('route preview fits detours and ignores the driven leg, including on a phone', async()=>{
  const {fitRoute} = await import('../js/worldmap/itinerary.js');
  const pin = {x:181765,z:21835};
  for (const [width,height] of [[800,280],[370,580],[1480,700]]) {
    const m = Object.assign(fixture(), {
      cv:{width,height}, k0:Math.min(width/500000,height/300000), _dpr:1,
      scales:[{},{}],rx0:-260000,rx1:240000,rz0:-125000,rz1:175000,
      _px:25,_pz:-122,waypoint:pin,
      nav:{destination:pin,routeI:1,route:[[-245000,0],[25,-122],[107119,48680],[181817,21821]]},
    });
    fitRoute(m);
    for (const [x,z] of m.nav.route.slice(1)) assert.ok(m._inView(x,z));
    assert.ok(!m._inView(-245000,0));
    assert.ok(m._inView(pin.x,pin.z));
  }
});

test('regional view requests intersecting roads, then releases them at country scale', async()=>{
  const {MapAtlas} = await import('../js/worldmap/atlas.js');
  const root = 'public/data/regions/cz/';
  const calls = [];
  const atlas = new MapAtlas(root,()=>{},async path=>{
    calls.push(path);
    const bytes=readFileSync(path);
    return path.endsWith('.json') ? JSON.parse(bytes) : decodeMap(gunzipSync(bytes));
  });
  const box={x0:5500,z0:-13000,x1:40500,z1:3000};
  atlas.view(box,{},box);
  await turn();
  atlas.view(box,{},box);
  await turn();
  const view=atlas.view(box,{},box);
  assert.ok(calls.length>1 && calls.length<10);
  assert.ok(calls.every(path=>path.startsWith(root+'map-roads/')));
  for (const kind of ['tertiary','unclassified','residential'])
    assert.ok(view.roads.some(pack=>pack.some(r=>r.t===kind && r.p.length>1)));
  atlas.view({x0:-255000,z0:-120000,x1:230000,z1:170000},{});
  assert.equal(atlas.entries.size,1);
});
