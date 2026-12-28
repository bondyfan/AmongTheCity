import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { extractTile } from '../scripts/lib/osm-features.mjs';
import { isVenue, joinVenues } from '../scripts/lib/venues.mjs';
import { resolve, contains, wall } from '../scripts/butchers/resolve.mjs';
import { exception, frontage } from '../scripts/butchers/frontage.mjs';
import { streetAccess } from '../scripts/butchers/access.mjs';
import { read, root, tile, tileKey, unpack } from '../scripts/butchers/sources.mjs';
import { classify, signBrandOf } from '../js/interiors.js';
import { restoreButchers, tradeLabel, unitFrame } from '../js/stores/butcher/catalog.js';
import { WALK } from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {counterPlan}=await import('../js/stores/butcher/fixtures.js');
const {moveInUnit}=await import('../js/stores/alza/tenant.js');
const {atButcher,scanButchers}=await import('../js/stores/butcher/street.js');

const building=props=>({o:[[0,0],[18,0],[18,10],[0,10]],t:'residential',h:12,_id:1,...props});
const point=(x,n)=>({p:[x,1],n,t:'butcher'});

test('the splitter and extractor retain anonymous shops, indoor units and floors',()=>{
  assert.ok(isVenue({shop:'butcher'}));
  assert.equal(isVenue({shop:'shoes'}),false);
  const p={lat:50.0317084,lon:15.7560881};
  const elements=[
    {type:'node',id:10,...p,tags:{shop:'butcher'}},
    {type:'way',id:11,tags:{shop:'butcher',name:'Prodejna',indoor:'room',level:'1'},
      geometry:[p,{...p,lon:p.lon+.0001},{...p,lat:p.lat+.0001},p]},
  ];
  const {venues}=extractTile({owned:true,elements:[...elements,...elements]},0,0);
  assert.equal(venues.length,2);
  assert.equal(venues[0].t,'butcher');
  assert.ok(!venues[0].n);
  assert.equal(venues[1].level,'1');
  assert.equal(venues[1].indoor,'room');
  const f=building({n:'Palác'});
  const stats=joinVenues([f],[point(3,'Prodejna')]);
  assert.equal(stats.claimed.size,0);
  assert.equal(f.n,'Palác');
  assert.equal(f.u,undefined);
});

test('a shared tile edge, duplicate point, building and original node give one shop',()=>{
  const b=building({tile:'0_0',u:'butcher',n:'Řeznictví'});
  const v={...point(4,b.n),tile:'0_-1'};
  const {rows}=resolve({buildings:[b],venues:[v,{...v}],raw:[{id:'n1',n:b.n,p:v.p}]});
  assert.equal(rows.length,1);
  assert.equal(rows[0].f,b);
  assert.equal(rows[0].points.length,2);
  assert.deepEqual(rows[0].raw,['n1']);
  const host={buildings:[b]},neighbour={buildings:[],venues:[v,{...v}]};
  restoreButchers(neighbour,'cz',{points:[[0,4,1],[1,4,1]]});
  restoreButchers(host,'cz',{houses:[[0,0,0,1]],units:[[0,0,0,0,.25,4.1,'Řeznictví']]});
  assert.equal(neighbour.venues.filter(v=>!v._folded).length,0);
  assert.equal(host.butcherVenues.length,1);
  assert.equal(b._butchers.length,1);
  const two=resolve({buildings:[building()],venues:[point(3,'A'),point(15,'B')],
    roads:[{p:[[-5,-6],[24,-6]],t:'pedestrian'}]});
  assert.equal(two.rows.length,2);
  const e=frontage(two.rows[0],two.near,'cz');
  const other=frontage(two.rows[1],two.near,'cz',[e]);
  assert.ok(Math.hypot(e.x-other.x,e.z-other.z)>(e.w+other.w)/2);
});

test('a clear landing in a sealed yard needs a route back to the street',()=>{
  const fence={p:[[0,0],[6,0],[6,6],[0,6],[0,0]]};
  const {near}=resolve({buildings:[],venues:[],barriers:[fence],roads:[{p:[[-1,-3],[9,-3]]}]});
  const p=[3,3];
  assert.equal(streetAccess(near(p),p),false);
  fence.p[0]=[2,0];
  assert.equal(streetAccess(near(p),p),true);
});

test('courtyards, shared walls, ambiguous counters and inaccessible units stay clear',()=>{
  const f=building({i:[[[1,.2],[7,.2],[7,4],[1,4]]]});
  const {rows}=resolve({buildings:[f],venues:[point(4)]});
  assert.equal(exception(rows[0]),'footprint');
  const shop=building({u:'supermarket',n:'Globus'});
  const check=(extra)=>exception({points:[{}],f:shop,p:[4,1],...extra});
  assert.equal(check({}),'department');
  assert.equal(check({n:'Řeznictví Globus'}),'department');
  assert.equal(check({n:'Pobočka',indoor:'room'}),'indoor');
  assert.equal(check({n:'Pobočka',level:'-1'}),'indoor');
  assert.equal(check({n:'Pobočka',level:'0'}),undefined);
  assert.equal(check({n:'Masomat'}),'trade');
  assert.equal(check({conflict:true}),'trade');
  const blocked=resolve({buildings:[building({_pw:[1,1,1,1]})],venues:[point(3,'A')]});
  assert.equal(frontage(blocked.rows[0],blocked.near,'cz'),undefined);
});

test('the door is approached from street level, never through the wall or from upstairs',()=>{
  for(const o of [building().o,building().o.reverse()]) {
    const e=unitFrame({o},0,.5,4.1);
    const unit={name:'A',e},model={group:{position:{y:60}},dispose(){this.gone=true;}};
    const sim={butchers:new Map([[unit,model]])};
    const ask=(d,y=60)=>atButcher(sim,{y,pos:{x:e.door[0]+e.nx*d,z:e.door[1]+e.nz*d}});
    assert.equal(ask(1.35).name,'A');
    assert.equal(ask(-.5),undefined);
    assert.equal(ask(1,63),undefined);
    assert.equal(ask(3),undefined);
    scanButchers(sim,null,[]);
    assert.ok(model.gone);
    assert.equal(ask(1),undefined);
  }
  const l=counterPlan(),p={x:0,z:-1.05};
  for(let i=0;i<80;i++)moveInUnit(l,p,0,-.08);
  assert.equal(p.z,l.deskZ+.5+WALK.radius);
  for(let i=0;i<80;i++)moveInUnit(l,p,.08,0);
  assert.ok(p.x>2 && p.x<l.edge-WALK.radius);
  const exit={x:0,z:-1.05};
  for(let i=0;i<6;i++)moveInUnit(l,exit,0,.08);
  assert.ok(exit.z>-.69);
});

test('outdated wall and venue indices cannot rename an unrelated shop',()=>{
  const f=building({n:'Knihy',u:'books'}),v=point(12,'B');
  restoreButchers({buildings:[f],venues:[v]},'cz',{
    houses:[[0,0,0,1]],units:[[0,2,2,1,.5,3,'A']],points:[[0,4,1]],
  });
  assert.equal(f.n,'Knihy');
  assert.equal(f.u,'books');
  assert.ok(!f._butchers && !v._folded);
});

// Decode every affected tile, including the JSON map on Mahé. Each addition
// must still fit its actual facade and replace its source marker exactly once.
for(const [region,total,generic] of [['cz',797,85],['be-liege',28,3],['mahe',4,0]]) {
  test(region+' storefronts match the current map pack',()=>{
    const data=root+region+'/';
    const pack=read(data+'butchers.json');
    assert.equal(pack.region,region);
    const manifest=read(data+'manifest.json');
    const tiles=new Map(manifest.tiles.map(t=>[tileKey(t),t]));
    const doors=new Set();
    let unnamed=0;
    const branches=[];
    for(const [key,record] of Object.entries(pack.tiles)) {
      const t=tiles.get(key);
      assert.ok(t,key);
      const payload=unpack(tile(t),t);
      restoreButchers(payload,region,record);
      restoreButchers(payload,region,record);
      const {buildings,venues,butcherVenues}=payload;
      assert.equal(butcherVenues.length,record.units?.length||0,key);
      assert.equal(buildings.reduce((n,f)=>n+(f._butchers?.length||0),0),butcherVenues.length);
      for(const [j] of record.houses||[]) {
        const f=buildings[j];
        assert.ok(f._tenantOnly);
        assert.equal(f.u,undefined);
        assert.equal(signBrandOf(f,classify(f)),null);
      }
      for(const [j] of record.points||[])assert.ok(venues[j]._folded,key+'/'+j);
      for(const [k,[j,,,,,,name]] of (record.units||[]).entries()) {
        const f=buildings[j],v=butcherVenues[k];
        const unit=f._butchers.find(a=>a.e.door===v.p[0]);
        const {door,nx,nz}=unit.e;
        if(!name)unnamed++;
        assert.equal(unit.name,name||tradeLabel(region));
        assert.equal(v.n,unit.name);
        assert.equal(v.t,'butcher');
        assert.ok(wall(f,door)<.001);
        assert.ok(!contains(f,[door[0]+nx*1.35,door[1]+nz*1.35]));
        assert.ok(!doors.has(door.join(',')));
        doors.add(door.join(','));
        if(name==='Maso Francouz')branches.push([f.n,f.u]);
        if(name==='Uzenářství Hynek Cibulka')assert.equal(f.n,'U Cibulků');
        if(name==='La boucherie Leblanc')assert.equal(unit.e.i,2);
      }
    }
    assert.equal(doors.size,total);
    assert.equal(unnamed,generic);
    if(region==='cz') {
      assert.ok(!pack.tiles['-20_-4']?.points?.some(([j])=>j===6));
      assert.ok(!pack.tiles['-20_-5']?.units?.some(([j])=>j===2225));
      assert.equal(branches.length,5);
      assert.ok(branches.some(([n,u])=>n==='Adela Gold' && u==='jewelry'));
    }
  });
}
