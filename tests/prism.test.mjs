import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { dealerCount, RouteIndex, pose } from '../js/prism/routes.js';
import { Pocket, strength, DURATION } from '../js/prism/inventory.js';
import { serialize, parse } from '../js/savegame.js';
import { setPlayRules } from '../js/playrules.js';
import { PRICE } from '../js/prices.js';
import * as wallet from '../js/wallet.js';

const file = (region,name='prism.json')=>readFileSync(new URL('../public/data/regions/'+region+'/'+name,import.meta.url));
const rows=JSON.parse(file('cz'));
test('one dealer per municipality, two from 20,000 inhabitants even in a capital',()=>{
  for(const [pop,n] of [[undefined,1],[null,1],[-1,1],[0,1],[9999,1],[10000,1],[10001,1],
    [19999,1],[20000,2],[20001,2],[88520,2],[1275406,2]]) assert.equal(dealerCount(pop),n);
});
test('one administrative code per town, no subdivisions or namesake merges',()=>{
  const pardubice=decodeMap(gunzipSync(file('cz','places.atc'))).places.filter(p=>p.n==='Pardubice');
  assert.ok(pardubice.some(p=>p.t==='neighbourhood'));
  assert.ok(pardubice.some(p=>p.t==='city' && p.pop===88520));
  assert.deepEqual(rows.filter(r=>r[1]==='Pardubice').map(r=>[r[0],r[2]]),[[555134,88520]]);
  assert.deepEqual(rows.filter(r=>r[1]==='Sezemice').map(r=>r[0]),[575640,599573]);
  assert.equal(rows.filter(r=>r[2]===null).length,35);
  for (const [region,towns,count] of [['cz',6254,6313],['be-liege',15,23],['mahe',1,1]]) {
    const data=JSON.parse(file(region));
    assert.equal(data.length,towns);
    assert.equal(new Set(data.map(r=>r[0])).size,towns);
    const active = new Map();
    for (const cell of new RouteIndex(data).cells.values()) for (const r of cell) active.set(r.id,r);
    assert.equal(active.size,count);
    for (const [code,,pop,paths] of data) for (let i=0; i<dealerCount(pop); i++) {
      const points=paths[i];
      assert.equal(active.get(code+'-'+i).points,points);
      let length=0;
      for(let j=1;j<points.length;j++){
        const d=Math.hypot(points[j][0]-points[j-1][0],points[j][1]-points[j-1][1]);
        assert.ok(d>0);
        length+=d;
      }
      assert.ok(length>11 && length<180);
    }
  }
});
test('two streaming orders, late arrival, bounded continuous motion across each turn',()=>{
  const a=new RouteIndex(rows), b=new RouteIndex([...rows].reverse());
  function at(index,x,z,t) {
    const actors=new Map();
    index.visit(x,z,230,230,r=>{assert.ok(!actors.has(r.id));actors.set(r.id,pose(r,t));});
    return actors;
  }
  for(const [x,z] of [[1657,-742],[3674,4310],[-95650,-6234]]) {
    const t=32104567.1, people=at(a,x,z,t);
    assert.ok(people.size>0 && people.size<30);
    assert.deepEqual(people,at(b,x,z,t));
    const later=at(a,x,z,t+40);
    assert.notDeepEqual(people,later);
    assert.deepEqual(people,at(a,x,z,t));
    a.visit(x,z,230,230,r=>{
      let p=pose(r,t);
      for(let i=1;i<=1800;i++){
        const n=pose(r,t+i*.25);
        assert.ok(Math.hypot(p.x-n.x,p.z-n.z)<.48);
        assert.ok(n.speed>=0 && n.speed<1.92);
        p=n;
      }
    });
  }
});
test('a debit adds an item only once, a separate local use, no active state in saves',()=>{
  setPlayRules({mode:'single',freeroam:true,realistic:true});
  wallet.setMoney(PRICE.lsd-1);
  const a=new Pocket(wallet), peer=new Pocket(wallet);
  const accept=a.offer();
  assert.equal(accept(),false);
  assert.equal(a.count,0);
  assert.equal(a.use(12),false);
  wallet.setMoney(PRICE.lsd*3);
  assert.ok(accept());
  assert.equal(accept(),false);
  assert.equal(a.active,false);
  assert.ok(a.offer()());
  assert.equal(wallet.money(),PRICE.lsd);
  assert.ok(a.use(30));
  assert.equal(a.use(30),false);
  assert.equal(a.count,1);
  assert.equal(peer.active,false);
  assert.equal(peer.count,0);
  const s=parse(serialize({lsd:a.count,money:wallet.money()})).state;
  a.restore(s.lsd);
  assert.equal(s.money,PRICE.lsd);
  assert.equal(a.count,1);
  assert.equal(a.active,false);
  for(const v of [10,-1,1.1,'1',undefined,null]) assert.equal(parse(serialize({lsd:v})).state.lsd,0);
  setPlayRules({mode:'single',freeroam:true,realistic:false});
  assert.ok(a.offer()());
  assert.equal(wallet.money(),PRICE.lsd);
  a.restore(9);
  assert.equal(a.offer()(),false);
  setPlayRules({});
});
test('soft onset, plateau and fade have no steps at either boundary',()=>{
  assert.equal(strength(0),0);
  assert.equal(strength(35),1);
  assert.equal(strength(DURATION),0);
  assert.equal(strength(DURATION+1),0);
  for(let t=0;t<=DURATION;t+=.05) assert.ok(Math.abs(strength(t+.05)-strength(t))<.007);
});

test('multi-buy is all or nothing even for invalid input, stale callbacks and free play',()=>{
  try {
    setPlayRules({mode:'single',freeroam:true,realistic:true});
    const p=new Pocket(wallet);
    wallet.setMoney(3*PRICE.lsd);
    const buy=p.offer();
    for(const n of [0,-5,2.4,NaN,'2',10,4]) assert.equal(buy(n),false);
    assert.deepEqual([p.count,wallet.money()],[0,3*PRICE.lsd]);
    assert.ok(buy(3));
    assert.equal(buy(1),false);
    assert.deepEqual([p.count,wallet.money()],[3,0]);
    setPlayRules({mode:'single',freeroam:true,realistic:false});
    assert.equal(p.offer()(7),false);
    assert.ok(p.offer()(6));
    assert.deepEqual([p.count,wallet.money()],[9,0]);
    assert.equal(p.offer()(1),false);
    const saved=parse(serialize({lsd:p.count})).state;
    p.restore(saved.lsd);
    assert.equal(p.count,9);
    for(const level of [0,1.1,'2',4,NaN]) assert.equal(p.use(100,level),false);
    for(const level of [1,2,3]){
      assert.ok(p.use(100,level));
      assert.equal(p.use(101,1),false);
      assert.equal(p.level,level);
      assert.equal(p.count,9-level);
      p.end();
    }
  } finally {setPlayRules({});}
});
