import test from 'node:test';
import assert from 'node:assert/strict';
import { units } from '../js/palac/units.js';
import { BASE,H,front,island,worldAt } from '../js/palac/plan.js';
import { Solids,place } from '../js/palac/physics.js';
import { tenants } from '../js/palac/retail/catalog.js';
import { printSheet } from '../js/palac/retail/atlas.js';
import { retail } from '../js/palac/retail/index.js';
import { shop } from '../js/palac/shops.js';

// A directory snapshot, independent of the generic kind in units.js. COCO
// (181) has its own model and fixture tests, including the clipped corner.
const byFloor=[
  [385,'dhl-locker',61,384,'kartickomat'],
  [55,57,143,141,40,39,38,42,47,48,85,86,87,88,89,90,95,96,97,102,258,104,106,107,
    122,125,126,127,131,132,133,134,'bankomaty-v-palaci',389,'zakaznicke-skrinky',
    150,151,152,153,'infostanek-palac-pardubice','levandulomat',157,159,160,161,162,164,
    168,396,169,'detske-hriste'],
  [184,186,196,201,204,174,175,177,182,213,215,218,222,195,221,223,226,225,229,230,243,242,236,235,234,239],
  [617,360,366,356],
];
const list=units.filter(t=>tenants[t.id]);
const sheet=printSheet(null);

test('Directory coverage, floor and exclusions are explicit',()=>{
  assert.equal(list.length,86);
  for(const [i,ids] of byFloor.entries()){
    assert.deepEqual(new Set(list.filter(t=>t.level===i-1).map(t=>t.id)),new Set(ids));
  }
  for(const t of units)if(!byFloor.flat().includes(t.id))assert.equal(retail({},t,true),false,t.name);
  assert.equal(tenants[90][0],'drugstore');
  assert.equal(tenants[126][0],'candles');
  assert.equal(tenants[165],undefined);
});

test('The print atlas has separate, padded slots within the texture',()=>{
  const used=[];
  for(const [key,{uv}] of sheet){
    const [u,v,x,y]=uv;
    assert.ok(u>0&&v>0&&x<1&&y<1&&x>u&&y>v,key);
    for(const [a,b,c,d] of used)assert.ok(x<a||y<b||u>c||v>d,key);
    used.push(uv);
  }
});

function emit(t,detail){
  const solids=new Solids(),hits=[],prints=new Set();
  let count=0;
  const add=solids.add.bind(solids);
  solids.add=(...args)=>{hits.push(args);return add(...args);};
  function corner([u,v,h]){
    assert.ok(u>=t.u-.36&&u<=t.u+t.w+.36&&v>=t.v-.36&&v<=t.v+t.d+.36,t.name+' '+[u,v,h]);
    assert.ok(h<=H*t.level+4.75&&h>=H*t.level-(t.kind==='play'?1:0),t.name);
  }
  // Narrow end caps crop the texture about its centre.
  const centre=uv=>[Math.round(1024*(uv[0]+uv[2])),Math.round(1024*(uv[1]+uv[3]))].join();
  shop({solids,box(u,v,h,w,d,l,c,m,solid){
    assert.ok(Number.isFinite(c)&&w>0&&d>0&&l>0,t.name);
    corner([u-w/2,v-d/2,h]);corner([u+w/2,v+d/2,h+l]);
    if(solid)solids.add(u,v,h,w,d,l);
    count+=6;
  },quad(a,b,c,d,col,m,gain,uv){
    assert.ok(Number.isFinite(col+gain),t.name);
    for(const p of [a,b,c,d])corner(p);
    if(m==='retail'){
      assert.ok(uv.every(n=>n>0&&n<1),t.name);
      prints.add(centre(uv));
    }
    count++;
  }},t,detail);
  const has=key=>prints.has(centre(sheet.get(key).uv));
  assert.ok(has('brand'+t.id),t.name);
  const e=front(t);
  function blocked(x,z){
    const p=worldAt(e.u-e.b*x-e.a*z,e.v+e.a*x-e.b*z);
    return solids.push(p,.38,BASE+H*t.level+.49,BASE+H*t.level+1.72);
  }
  return {solids,hits,count,blocked,has};
}

test('Both detail levels fit the unit and preserve physical boxes, glazing and open doors',()=>{
  let low=0,high=0;
  for(const t of list){
    const a=emit(t,false),b=emit(t,true);
    assert.deepEqual(a.hits,b.hits,t.name);
    assert.ok(a.hits.length,t.name);
    if(!island(t)){
      for(let z=-1;z<=1.01;z+=.1)assert.equal(a.blocked(0,z),false,t.name);
      assert.equal(a.blocked(front(t).width/2-.37,.12),true,t.name);
    }
    low+=a.count;high+=b.count;
  }
  assert.ok(low<30000&&low<high*.7,'low '+low);
  assert.ok(high<50000,'high '+high);
});

for(const detail of [false,true])test('Tesco has cross aisles, checkout lanes, stock and cold cabinets, detail '+detail,()=>{
  const t=units.find(t=>t.id===57),m=emit(t,detail);
  for(const key of ['OVOCE','ZELENINA','PEČIVO','POKLADNY','Samoobslužné pokladny',
    'apples','veg','bread','buns','grain','pasta','soda','water','dairy','deli','meat','frozen']){
    assert.ok(m.has(key),key);
  }
  for(let z=-1;z<=50.8;z+=.2)assert.equal(m.blocked(0,z),false,'main aisle '+z);
  for(const z of [6.87,17.07,24.45,30.45,36.45,42.45,49.11]){
    for(let x=-11.4;x<=11.4;x+=.19)assert.equal(m.blocked(x,z),false,'cross aisle '+[x,z]);
  }
  for(const s of [-1,1]){
    for(const x of [4,6.7,9.4])assert.equal(m.blocked(s*x,3),true);
    for(const x of [5.35,8.05])assert.equal(m.blocked(s*x,3),false);
    assert.equal(m.blocked(s*12,20.5),true);
  }
  assert.equal(place(15,40.3,0),t);
});

for(const detail of [false,true])test('Dr.Max has four dispensing desks, a clear aisle and a separate skincare window, detail '+detail,()=>{
  const t=units.find(t=>t.id===131), m=emit(t,detail);
  assert.equal(t.level,0);
  for(const key of ['Volný prodej','Výdej na recept','dermo','skin','VICHY','BIODERMA',
    'PRVNÍ POMOC','rxMark','rxBlue','rxGold','rxClean'])assert.ok(m.has(key),key);
  for(let z=-1;z<=5.74;z+=.2)assert.equal(m.blocked(-1.3,z),false,'approach '+z);
  for(const x of [-3.78,-1.34,1.1,3.54]){
    assert.equal(m.blocked(x,5.68),false,'customer '+x);
    assert.equal(m.blocked(x,6.72),true,'counter '+x);
    assert.equal(m.blocked(x,7.68),false,'dispenser '+x);
  }
  assert.ok(m.blocked(3.47,1.09));
  assert.ok(m.blocked(-3.31,2.88));
});
