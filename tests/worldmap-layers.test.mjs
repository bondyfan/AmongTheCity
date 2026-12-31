import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { WorldMap } from '../js/worldmap.js';
import { MapAtlas } from '../js/worldmap/atlas.js';
import { describe, contains, crops, names } from '../js/worldmap/land.js';
import { legendContent } from '../js/worldmap/legend.js';
import { reserveHall, hallHit, toolbar } from '../js/worldmap/controls.js';
import { HALL } from '../js/anti-strike/hall-site.js';
import { decodeMap } from '../js/mapcodec.js';
import { parcels } from '../js/webgpu/crops/survey.js';
import { readMapProps } from '../js/map-props/catalog.js';

const root = 'public/data/regions/cz/';
const bin = file => gunzipSync(readFileSync(root+file+'.bin'));
const json = file => JSON.parse(readFileSync(root+file+'.json'));
const turn = () => new Promise(resolve => setImmediate(resolve));

test('both zoom buttons are available for all regions, Czech filters only for cz', () => {
  for (const cz of [false,true]) {
    const html = toolbar(cz);
    assert.ok(html.includes('aria-label="Přiblížit"'));
    assert.ok(html.includes('aria-label="Oddálit"'));
    assert.equal(html.includes('Anti Strike'),cz);
  }
  for (const layer of ['landscape','atm','arena','stores','fuel','cemetery','public'])
    assert.ok(toolbar(true).includes('data-layer="'+layer+'"'));
});

test('one landscape checkbox, separate info button and a sample for every map style', () => {
  const bar = toolbar(true), legend = legendContent();
  assert.equal(bar.match(/type="checkbox"/g).length,1);
  assert.equal(bar.match(/data-layer=/g).length,7);
  assert.ok(bar.includes('aria-haspopup="dialog"') && !bar.includes('<select'));
  assert.ok(!toolbar(false).includes('landscape'));
  for (const key of [...Object.keys(names),'water',...crops.slice(1).map(([key])=>key)])
    assert.ok(legend.includes('data-sample="'+key+'"'),key);
});

test('pinch, wheel and the zoom limits keep a Retina pointer anchored', () => {
  const box = {left:16,top:82,width:940,height:600};
  const m = Object.assign(Object.create(WorldMap.prototype), {
    cv:{width:1880,height:1200,getBoundingClientRect:()=>box},_dpr:2,scales:[{},{}],
    rx0:-94000,rx1:94000,rz0:-60000,rz1:60000,cx:2300,cz:1100,k0:.01,zoom:80,
  });
  const point = () => [m.cx+(2*735-940)/(.01*m.zoom), m.cz+(2*140-600)/(.01*m.zoom)];
  const start = point();
  for (const props of [{ctrlKey:true},{metaKey:true},{deltaMode:1},{}]) {
    let prevented = false, stopped = false;
    const before = m.zoom;
    m._onWheel({clientX:751,clientY:222,deltaY:-5,...props,
      preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
    assert.ok(prevented && stopped && m.zoom>before);
    assert.ok(Math.hypot(...point().map((p,i)=>p-start[i]))<1e-8);
  }
  m._zoomAt(940,600,1e6);
  assert.equal(m.zoom,m._zoomMax());
  assert.equal(m.scales[1].disabled,true);
  m._zoomAt(940,600,1e-7);
  assert.equal(m.zoom,1);
  assert.equal(m.scales[0].disabled,true);
  assert.equal(m.scales[1].disabled,false);
});

test('Anti Strike pin and callout share the door and both lose their click target on hide', () => {
  const m = {_dpr:2,_boxes:new Float64Array(8),cx:HALL.door.x+20000,cz:HALL.door.z,layers:{arena:true}};
  assert.equal(reserveHall(m,2000,1100,.02),2);
  assert.equal(m.hallPin.x,600);
  assert.ok(hallHit(m,600,550));
  assert.ok(hallHit(m,600,m.hallPin.top+10));
  m.layers.arena = false;
  assert.ok(!hallHit(m,600,550));
  assert.ok(!hallHit(m,600,m.hallPin.top+10));
  assert.equal(reserveHall(m,2000,1100,.02),0);
});

test('groups stay honest without verified labels and holes stay empty', () => {
  const a = {value:1*8+(5<<8)};
  assert.equal(describe(a,'all').label,'Ozimé obilniny');
  assert.equal(describe(a,'wheat'),null);
  assert.equal(describe({value:7*8},'maize').label,'Kukuřice');
  assert.equal(describe({value:16*8},'maize'),null);
  const parcel = {o:[[0,0],[10,0],[10,10],[0,10]],i:[[[2,2],[8,2],[8,8],[2,8]]]};
  assert.ok(!contains(parcel,5,5) && contains(parcel,9,9));
});

test('real LPIS names are bound to identical packs, with distinct maize and wheat in Pardubice', () => {
  const labels = JSON.parse(bin('map-land/labels'));
  const keys = json('crops-2026/index').tiles;
  assert.equal(Object.keys(labels.tiles).length,keys.length);
  const styles = new Set();
  for (const key of ['0_0','-1_0','-6_-2']) {
    const bytes = bin('crops-2026/'+key);
    const [sha,codes] = labels.tiles[key];
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
    const list = [...parcels(bytes)];
    assert.equal(list.length,codes.length);
    for (const [i,p] of list.entries()) {
      p.name = labels.names[codes[i]];
      const {style} = describe(p,'all');
      if (key === '0_0') styles.add(style);
      assert.equal(style === 'wheat',/^pšenice/i.test(p.name));
      assert.equal(style === 'maize',/^kukuřice/i.test(p.name));
    }
  }
  assert.ok(styles.has('wheat') && styles.has('maize'));
});

test('real M packs contain the local ATMs, natural features and the remote door district', () => {
  const index = json('map-land/index'), props = json('map-props');
  const here = decodeMap(bin('map-land/0_0'));
  const atms = readMapProps(props,0,0,0).filter(p=>p.k === 'atm');
  assert.ok(atms.length);
  for (const {p:[[x,z]]} of atms) assert.ok(here.atms.some(a=>a.p[0]===x && a.p[1]===z));
  for (const kind of ['orchard','pond','meadow','wetland']) assert.ok(here.areas.some(a=>a.t===kind));
  const remote = index.tiles['-11_-3'].flatMap(key=>decodeMap(bin('map-land/'+key)).areas);
  assert.ok(remote.some(a => a.t==='pond' && a.o.some(([x,z])=>Math.hypot(x-HALL.x,z-HALL.z)<5000)));
});

test('a remote view requests only overlapping packs, evicts old ones and aborts on close', async () => {
  const calls = [];
  let notices = 0;
  const tiles = {};
  for (let i=0;i<36;i++) tiles[i+'_0'] = [String(i)];
  const atlas = new MapAtlas('',()=>notices++,async (url,signal) => {
    calls.push({url,signal});
    if (url === 'crops-2026/index.json') return {tile:9600,tiles:[]};
    if (url === 'map-land/labels.bin') return {tiles:{}};
    if (url.endsWith('index.json')) return {tile:4800,tiles};
    if (url.endsWith('35.bin')) return new Promise(()=>{});
    return {areas:[{t:'pond'},{t:'wetland'}],atms:[{p:[8,8]}]};
  });
  const view = x => ({x0:x*4800,z0:0,x1:x*4800+1200,z1:1000});
  const filter = {landscape:true};
  atlas.view({...view(0),x1:150000},filter);
  atlas.view(view(0),{});
  assert.equal(calls.length,0);
  atlas.view(view(0),filter);
  await turn();
  for (let x=0;x<35;x++) {
    atlas.view(view(x),filter);
    await turn();
    assert.deepEqual(atlas.view(view(x),filter).areas,[{t:'pond'},{t:'wetland'}]);
    assert.deepEqual(atlas.view(view(x),{atm:true}),{areas:[],atms:[{p:[8,8]}],crops:[]});
    assert.ok(atlas.entries.size<=24);
  }
  assert.equal(calls.length,38);
  atlas.view(view(35),filter);
  atlas.close();
  assert.ok(calls.at(-1).signal.aborted);
  assert.equal(notices,38);
});

test('two-touch pinch zooms, cancels the previous drag and never leaves a waypoint', async () => {
  const {gestures} = await import('../js/worldmap/gestures.js');
  const cv = Object.assign(new EventTarget(),{width:1200,height:500,
    classList:{add(){},remove(){}},setPointerCapture(){},
    getBoundingClientRect:()=>({left:0,top:0,right:600,bottom:250,width:600,height:250})});
  const m = Object.assign(Object.create(WorldMap.prototype),{
    cv, _dpr:2, rx0:-60000,rx1:60000,rz0:-25000,rz1:25000,
    cx:0,cz:0,k0:.01,zoom:20,waypoint:null,scales:[{},{}],
  });
  const reset = gestures(m);
  const event = (type,id,x) => cv.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{
    clientX:x,clientY:100,pointerId:id,button:0,pointerType:'touch',
  }));
  event('pointerdown',1,250);
  event('pointerdown',2,350);
  event('pointermove',2,450);
  assert.equal(m.zoom,40);
  event('pointerup',1,250);
  event('pointerup',2,450);
  assert.equal(m.waypoint,null);
  assert.equal(m._dragging,false);
  event('pointerdown',3,90);
  event('pointercancel',3,90);
  assert.equal(m._dragging,false);
  reset();
});

test('actual remote packs decode without a live scene and reopen from compressed data', async t => {
  let requests = 0;
  t.mock.method(globalThis,'fetch',async url=>{
    requests++;
    return new Response(readFileSync(root+url));
  });
  const a = new MapAtlas('',()=>{});
  const box = {x0:-50400,x1:-48700,z0:-12300,z1:-10500};
  const layers = {landscape:true,atm:true};
  const read = async () => {
    for (let pass=0; pass<3; pass++) {
      const view = a.view(box,layers);
      if (![...a.entries.values()].some(entry=>entry.abort)) return view;
      await new Promise((resolve,reject)=>{
        const timeout = setTimeout(()=>reject(Error('supplement timeout')),3000);
        const check = () => {
          if ([...a.entries.values()].some(entry=>entry.abort)) return setTimeout(check,10);
          clearTimeout(timeout);
          resolve();
        };
        check();
      });
    }
  };
  const view = await read();
  assert.ok(view.areas.length && view.crops.some(p=>p.name));
  assert.deepEqual(a.view(box,{atm:true}),{areas:[],crops:[],atms:view.atms});
  assert.ok(![...a.wanted].some(url=>url.includes('crops-2026') || url.endsWith('labels.bin')));
  const n = requests;
  a.close();
  assert.ok([...a.entries.values()].every(row=>!row.data?.areas && !row.data?.fields));
  const next = await read();
  assert.equal(next.crops.length,view.crops.length);
  assert.equal(requests,n);
  a.close();
});
