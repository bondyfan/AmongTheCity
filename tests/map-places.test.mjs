import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { REGIONS } from '../js/regions.js';
import { mapPlaces, nearbyPlaces, placeNames } from '../js/worldmap/places.js';
import { PlacePins } from '../js/worldmap/pins.js';
import { markerLegend } from '../js/worldmap/legend.js';
import { MARK_COLOR } from '../js/mapmarks.js';
import { WorldMap } from '../js/worldmap.js';
import { restoreButchers } from '../js/stores/butcher/catalog.js';
import { restoreCemeteries } from '../js/cemetery/catalog.js';
import { pointInPolygon } from '../js/geo.js';
import { PlaceFinder } from '../js/place.js';

test('a test drive clears the dealer location before the first street outside Brno circuit', () => {
  const finder = Object.create(PlaceFinder.prototype);
  finder.clearLocation();
  finder.places = [{}];
  finder.clock = () => 10;
  finder._scanTown = x => x < 5000 ? 'Cihelna' : 'Brno';
  finder._scanStreet = x => x < 5000 ? 'Hradecká' : null;
  finder.update(1172,-2862);
  assert.deepEqual([finder.town,finder.street],['Cihelna','Hradecká']);
  finder.clearLocation();
  assert.deepEqual([finder.town,finder.street],[null,null]);
  finder.update(64710,103890);
  assert.deepEqual([finder.town,finder.street],['Brno',null]);
});

const read = file => readFileSync('public/data/regions/cz/'+file);
const tile = key => decodeMap(gunzipSync(read('tiles/'+key+'.atc')));
const fixture = (cx,cz,d=1) => Object.assign(Object.create(WorldMap.prototype),{
  cx,cz,_dpr:d, cv:{width:800*d,height:600*d,classList:{remove(){}},
    getBoundingClientRect:()=>({left:0,top:0,width:800,height:600})},
  _boxes:new Float64Array(1024),_used:0, poi:new PlacePins(), minimap:{},
  layers:{fuel:true,stores:true,cemetery:true,public:true},
  zoom:1,k0:d, detail:{},
});

test('one place file per region, one shared list, no requests for remote 3D tiles',async t=>{
  const downloads=[];
  t.mock.method(globalThis,'fetch',async url=>{
    downloads.push(url);
    return {ok:true,json:async()=>JSON.parse(readFileSync('public/'+url))};
  });
  for (const [id,butchers,cemeteries] of [['cz',797,6129],['mahe',4,11],['be-liege',28,110],['us-cape',0,3]]) {
    const r=REGIONS[id], first=mapPlaces(r);
    assert.equal(first,mapPlaces(r));
    const points=await first, legend=markerLegend(id);
    assert.equal(points.filter(p=>p.kind==='butcher').length,butchers);
    assert.equal(points.filter(p=>p.kind==='cemetery').length,cemeteries);
    assert.equal(points.length,new Set(points.map(p=>[p.kind,p.x,p.z].join())).size);
    for (const kind of new Set(points.map(p=>p.kind))) {
      assert.ok(placeNames[kind] && MARK_COLOR[kind]);
      assert.ok(legend.includes('data-mark="'+kind+'"'));
    }
    if (id==='cz') {
      assert.ok(legend.includes('data-mark="prism"'));
      assert.equal(points.filter(p=>p.kind==='fuel' && p.town==='Osice' && p.label.includes('popruhy')).length,2);
      assert.equal(points.filter(p=>p.kind==='butcher' && p.town==='Pardubice').length,10);
      assert.ok(points.some(p=>p.kind==='barber' && p.label.includes('COCO')));
    }
  }
  assert.equal(downloads.length,4);
  assert.ok(downloads.every(u=>u.endsWith('/map-places.json')));
});

test('the minimap points to the same butcher doors as the map, whose click snaps to the door',async t=>{
  t.mock.method(globalThis,'fetch',async ()=>({ok:true,json:async()=>JSON.parse(read('map-places.json'))}));
  await mapPlaces();
  const data=tile('0_-1');
  restoreButchers(data,'cz',JSON.parse(read('butchers.json')).tiles['0_-1']);
  const v=data.butcherVenues.find(v=>v.n==='Rabbit');
  const [x,z]=v.p[0], near=[];
  assert.ok(nearbyPlaces(near,x,z,1,1));
  assert.equal(near.length,1);
  const p=near[0];
  assert.equal(p.kind,'butcher');
  assert.equal(p.label,v.n);
  const m=fixture(p.x,p.z,2);
  m.poi.layout(m,1600,1200,2);
  assert.equal(m.poi.hit(800,600),p);
  const click=()=>{
    m._dragging=true; m._dragId=3; m._dragMoved=0;
    m._onUp({pointerId:3,clientX:408,clientY:301,stopPropagation(){}});
  };
  click();
  assert.deepEqual(m.waypoint,{x:p.x,z:p.z});
  assert.equal(m.minimap.waypoint,m.waypoint);
  assert.match(m.detail.textContent,/Řeznictví · Rabbit · Pardubice/);
  click();
  assert.equal(m.waypoint,null);
  m._used=0;
  m.layers.stores=false;
  m.poi.layout(m,1600,1200,2);
  assert.ok(!m.poi.hit(800,600));
});

test('cemetery pins sit on corrected plots and are hidden on the country overview or when disabled',async t=>{
  t.mock.method(globalThis,'fetch',async ()=>({ok:true,json:async()=>JSON.parse(read('map-places.json'))}));
  const points=await mapPlaces();
  const data=tile('0_0');
  restoreCemeteries(data,JSON.parse(read('cemeteries.json')).tiles['0_0']);
  const plots=[...data.green,...(data.burials ?? [])].filter(p=>p.t==='cemetery' && !p._burialDuplicate);
  const p=points.find(p=>p.town==='Pardubice' && p.label==='Židovský hřbitov');
  assert.ok(plots.some(f=>pointInPolygon(p.x,p.z,f.o) && !f.i?.some(h=>pointInPolygon(p.x,p.z,h))));
  const m=fixture(p.x,p.z);
  m.poi.layout(m,800,600,.005);
  assert.equal(m.poi.count,0);
  m.poi.layout(m,800,600,.8);
  assert.equal(m.poi.hit(400,300),p);
  m._used=0;
  m.layers.cemetery=false;
  m.poi.layout(m,800,600,.8);
  assert.ok(!m.poi.hit(400,300));
});

test('shared icon and street boxes keep a live trader clear of shop names and neighbouring plot pins',()=>{
  const m=fixture(0,0);
  const candidates=[
    {kind:'prism',x:0,z:0,label:'Dealer · LSD'},
    {kind:'clothing',x:8,z:6,label:'KiK'},
    {kind:'cemetery',x:450,z:0,label:'Hřbitov'},
    {kind:'cemetery',x:570,z:0,label:'Hřbitov'},
  ];
  m.poi.dpr=1;
  m.poi.collect(m,candidates,800,600,.25,.25);
  assert.equal(m.poi.count,2);
  assert.equal(m.poi.hit(400,300),candidates[0]);
  assert.ok(!m._claim(500,300,20,10));
  assert.ok(!m.poi.hit(400+570*.25,300));
  m._used=m.poi.count=0;
  m.poi.collect(m,candidates,800,600,.6,.6);
  assert.equal(m.poi.count,3);
});
