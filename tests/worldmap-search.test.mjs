import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { WorldMap } from '../js/worldmap.js';
import { mountSearch, selectDestination } from '../js/worldmap/search.js';
import { SearchData, searchSession } from '../js/worldmap/search-data.js';
import { toolbar } from '../js/worldmap/controls.js';

const root = 'public/data/regions/';
const binary = path => gunzipSync(readFileSync(root+path));
const streets = region => JSON.parse(binary(region+'/map-streets.bin')).rows;

test('all four regions have searchable streets and the keyboard combobox', () => {
  for (const cz of [true,false]) {
    const html = toolbar(cz);
    assert.match(html,/id="map-search".*role="combobox"/);
    assert.match(html,/id="map-search-results" role="listbox"/);
  }
  for (const region of ['mahe','us-cape','be-liege']) {
    const rows = streets(region);
    assert.ok(rows.length>50);
    assert.ok(rows.every(([name,,x,z]) => name && Number.isFinite(x+z)));
  }
});

test('real Czech streets search from Pardubice works in either order, with or without accents', () => {
  const data = new SearchData();
  const {places} = decodeMap(binary('cz/places.atc'));
  for (const p of places) data.add(p.n,'',...p.p,p.t);
  for (const row of streets('cz')) data.add(...row,'street');
  assert.ok(data.rows.length>100000);
  const hits = q => data.find(q,0,0);
  assert.deepEqual(hits('?! '),[]);
  assert.equal(hits('prá')[0].name,'Praha');
  assert.equal(hits('PRAHA')[0].kind,'city');
  assert.equal(hits('hradec král')[0].name,'Hradec Králové');
  assert.equal(hits('parizska')[0].town,'Praha');
  assert.equal(hits('dlouha')[0].town,'Pardubice');
  assert.equal(hits('dlouha praha')[0].town,'Praha');
  assert.equal(hits('Brno, Krenova')[0].name,'Křenová');
  assert.equal(hits('tr. miru, pardubice')[0].name,'třída Míru');
  for (const q of ['Vaclavske namesti','praha vaclavske nam.','VÁCLAVSKÉ náměstí, Praha']) {
    const [hit] = hits(q);
    assert.equal(hit.name,'Václavské náměstí');
    assert.equal(hit.town,'Praha');
    assert.ok(Math.hypot(hit.x+95270,hit.z+5517)<200);
  }
  assert.ok(hits('dlo').length<=8);
  assert.equal(hits('neexistujici ulice').length,0);
});

test('late markers enrich only the latest query, even without the street download', async () => {
  const replies = [];
  const receive = searchSession(reply => replies.push(reply));
  await receive({rows:[['Praha','',-95639,-6202,'city']]});
  await receive({id:1,text:'Praha',x:0,z:0});
  assert.equal(replies.at(-1).hits[0].name,'Praha');
  await receive({id:2,text:'pumpa Praha',x:0,z:0});
  await receive({url:'data:application/octet-stream,'});
  await receive({rows:[['OMV','Praha',-95000,-6000,'fuel']]});
  const result = replies.at(-1);
  assert.equal(result.pending,0);
  assert.equal(result.missing,true);
  assert.equal(result.id,2);
  assert.equal(result.hits[0].kind,'fuel');
});

test('selecting a destination centres and sets a real flag shared with the minimap', () => {
  const m = Object.assign(Object.create(WorldMap.prototype),{
    cv:{width:1480,height:700}, k0:.002, zoom:20, scales:[{},{}],
    rx0:-180000,rx1:180000,rz0:-125000,rz1:125000,minimap:{},followUid:'another',
  });
  const point = {x:-95639,z:-6202};
  selectDestination(m,{...point,kind:'city'});
  assert.deepEqual(m.waypoint,point);
  assert.strictEqual(m.minimap.waypoint,m.waypoint);
  assert.equal(m.followUid,null);
  assert.equal(m.cx,point.x);
  assert.equal(m.cz,point.z);
  const cityZoom = m.zoom;
  selectDestination(m,{...point,kind:'street'});
  assert.ok(m.zoom>cityZoom && m.zoom<=m._zoomMax());
});

test('quick Enter waits for the current full response, and Escape invalidates pending requests', () => {
  const element = () => ({
    children:[], hidden:true, dataset:{}, setAttribute(){}, removeAttribute(){}, blur(){},
    append(){}, replaceChildren(...rows){ this.children = rows; }, scrollIntoView(){},
  });
  const elements = new Map(), root = new EventTarget();
  root.querySelector = key => {
    if (!elements.has(key)) elements.set(key,element());
    return elements.get(key);
  };
  const m = Object.assign(Object.create(WorldMap.prototype),{
    root,cv:{width:1250,height:750},k0:.002,rx0:-180000,rx1:180000,rz0:-125000,rz1:125000,
  });
  let latest, render;
  const ui = mountSearch(m,()=>{},(_,publish) => {
    render = publish;
    return {query(q){ latest = q.id; },close(){}};
  });
  const input = root.querySelector('#map-search');
  const key = key => ui.keydown({target:input,key,stopPropagation(){},preventDefault(){}});
  const early = {name:'Praha',kind:'city',x:0,z:0};
  const final = {name:'Václavské náměstí',kind:'street',x:-95161,z:-5470};
  const previous = globalThis.document;
  try {
    globalThis.document = {createElement:element};
    input.value = 'pra';
    input.oninput();
    key('Enter');
    const stale = latest;
    input.value = 'praha vaclavske nam';
    input.oninput();
    render({id:stale,hits:[early],pending:0});
    assert.equal(m.waypoint,undefined);
    render({id:latest,hits:[early],pending:1});
    key('Enter');
    assert.equal(m.waypoint,undefined);
    render({id:latest,hits:[final],pending:0});
    assert.deepEqual(m.waypoint,{x:final.x,z:final.z});
    input.oninput();
    key('Enter');
    key('Escape');
    render({id:latest,hits:[early],pending:0});
    assert.deepEqual(m.waypoint,{x:final.x,z:final.z});
    ui.close();
  } finally {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  }
});
