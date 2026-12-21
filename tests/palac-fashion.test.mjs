import test from 'node:test';
import assert from 'node:assert/strict';
import {units} from '../js/palac/units.js';
import {shop} from '../js/palac/shops.js';
import {BASE,H,front,worldAt,island} from '../js/palac/plan.js';
import {Solids,place} from '../js/palac/physics.js';
import {profiles} from '../js/palac/fashion/profiles.js';
import {fashionShop} from '../js/palac/fashion/index.js';
import {room} from '../js/palac/fashion/geometry.js';
import {shoe} from '../js/palac/fashion/shoes.js';
import {dressNearby} from '../js/palac/fashion/stock.js';

// Snapshot of the centre's store links and map floors. 185 is the second
// part of 56, and 197 follows the front edge of map polygon 198.
const ground=[41,43,44,45,46,49,50,52,53,56,84,90,91,92,94,98,99,101,108,109,119,120,121,123,124,129,135,156,158];
const upper=[176,178,179,180,185,187,190,191,194,197,199,200,202,203,205,207,208,210,211,212,214];
const targets=units.filter(t=>profiles.has(t.id));
const bata=targets.find(t=>t.id===84);
test('49 directory entries, two floors of New Yorker, both jewellery islands',()=>{
  assert.deepEqual(new Set(profiles.keys()),new Set([...ground,...upper]));
  assert.equal(new Set(targets.map(t=>t.name)).size,49);
  for(const [level,ids] of [ground,upper].entries()){
    assert.deepEqual(new Set(targets.filter(t=>t.level===level).map(t=>t.id)),new Set(ids));
  }
  assert.equal(profiles.get(200).range,'suit');
  for(const t of units)if(!profiles.has(t.id))assert.equal(fashionShop({},t,true),false);
});

function build(t,detail){
  const {a,b,u,v,width:w,depth:d}=front(t),base=H*t.level;
  let quads=0,prints=0,panes=0;
  const k={solids:new Solids(),quad(A,B,C,D,c,m,gain,uv){
    ++quads;
    assert.ok(Number.isFinite(c+gain));
    if(m==='fashionPrint'){
      ++prints;
      assert.ok(uv.every(x=>x>=0&&x<=1));
    }else if(m==='glass')++panes;
    for(const [U,V,Y] of [A,B,C,D]){
      const x=(V-v)*a-(U-u)*b,z=-(U-u)*a-(V-v)*b;
      // Fascia projects 32 mm over the threshold.
      assert.ok(Math.abs(x)<=w/2+1e-5&&z>=-.033&&z<=d+1e-5&&Y>=base&&Y<base+H,
        t.name+' outside unit '+[x,z,Y]);
    }
  }};
  shop(k,t,detail);
  const fixed=quads;
  const solidCount=new Set([...k.solids.cells.values()].flat()).size;
  for(const cell of k.boutiques?.values()??[])for(const draw of cell.items)draw();
  assert.equal(new Set([...k.solids.cells.values()].flat()).size,solidCount,'merchandise must be visual only');
  assert.ok(prints>=2&&panes>=2,t.name);
  const at=(x,z)=>[u-b*x-a*z,v+a*x-b*z];
  const blocked=(x,z)=>k.solids.push(worldAt(...at(x,z)),.38,BASE+base+.49,BASE+base+1.72);
  if(!island(t)){
    for(const x of [-.6,0,.6])for(let i=-10;i<=21;i++)assert.ok(!blocked(x,i/10),t.name+' entrance');
    assert.equal(place(...at(0,1),t.level),t);
    for(const s of [-1,1])assert.ok(blocked(s*(w/2-.38),.12),t.name+' pane');
  }else assert.ok(blocked(0,d*.5));
  return {fixed,quads,blocked,solids:k.solids};
}

test('All shells, tills, glazing and stock fit their floors and share collision geometry across LOD',()=>{
  let low=0,high=0,fixedLow=0,fixedHigh=0;
  for(const t of targets){
    const a=build(t,false),b=build(t,true);
    assert.deepEqual(a.solids.cells,b.solids.cells,t.name);
    low+=a.quads;high+=b.quads;fixedLow+=a.fixed;fixedHigh+=b.fixed;
    if(t===bata)for(const {blocked} of [a,b]){
      for(let i=-10;i<154;i++)assert.ok(!blocked(0,i*.1),'Baťa middle aisle '+i);
      assert.ok(blocked(-1.69,4.23),'fitting bench');
      assert.ok(blocked(1.69,4.23),'shoe gondola');
      assert.ok(!blocked(-.76,4.23),'trying on a pair');
    }
  }
  // Original 50 generic units emitted 64,408 permanent quads.
  assert.ok(fixedLow<60000&&fixedHigh<64408);
  assert.ok(low<high*.8);
});

test('Baťa has six different shoe meshes independent of colour, with a shaft and raised heel',()=>{
  for(const detail of [false,true]){
    const shapes=new Set();
    for(const style of ['pump','boot','runner','oxford','sandal','loafer']){
      const points=[];
      const g=room({quad(...args){points.push(...args.slice(0,4));}},bata,profiles.get(84),detail);
      shoe(g,0,0,0,style,0x222222);
      shapes.add(JSON.stringify(points));
      const height=Math.max(...points.map(p=>p[2]));
      if(style==='boot')assert.ok(height>.33);
      else assert.ok(height<.24);
      if(style==='pump')assert.ok(points.some(([x,,h])=>x<front(bata).u-.11&&h===0));
    }
    assert.equal(shapes.size,6);
  }
});

test('Near stock streams once, releases geometry after leaving, and rebuilds on return',()=>{
  let created=0,disposed=0,n=0;
  const k={solids:new Solids(),quad(){n++;},flush(){
    assert.ok(n>0);
    ++created;n=0;
    return {removeFromParent(){},children:[{geometry:{dispose(){++disposed;}}}]};
  }};
  shop(k,bata,true);n=0;
  const visit=()=>dressNearby(k,65.75,29.3,0);
  visit();
  assert.equal(created,1);
  for(let i=0;i<50;i++)visit();
  const first=created;
  assert.ok(first>1);
  visit();assert.equal(created,first);
  dressNearby(k,155,122,0);
  assert.equal(disposed,first);
  visit();assert.equal(created,first+1);
});
