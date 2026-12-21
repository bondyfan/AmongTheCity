import test from 'node:test';
import assert from 'node:assert/strict';
import { xOf,zOf } from '../scripts/lib/world-area.mjs';
import { BASE,H,flights,onFlight,along,rise,local,worldAt,openAt,lifts,front } from '../js/palac/plan.js';
import { Solids,place } from '../js/palac/physics.js';
import { hall,deck } from '../js/palac/gallery.js';
import { units } from '../js/palac/units.js';
import { shop } from '../js/palac/shops.js';
import { exterior } from '../js/palac/facade.js';

function floors(detail){
  const solids=new Solids();
  const k={solids,quad(){},sign(){},box(x,z,y,w,d,h,c,m,solid){
    if(solid&&w>0&&d>0)solids.add(x,z,y,w,d,h,solid===true?'wall':solid);
  }};
  exterior(k);deck(k,3);
  for(const n of [0,1,2])hall(k,n);
  for(const unit of units)if(unit.level>=0)shop(k,unit,detail);
  return solids;
}

test('Registration against the centre map and the two ends of the shopping gallery',()=>{
  const pos=local(xOf(15.76697557763),zOf(50.03604730738));
  assert.ok(Math.hypot(pos.u+9,pos.v)<.4);
  const bay=id=>units.find(t=>t.id===id);
  const coco=front(bay(181));
  assert.equal(bay(181).level,1);
  assert.deepEqual([coco.a,coco.b],[0,1]);
  assert.ok(Math.abs(coco.width-8)<.2&&Math.abs(coco.depth-9.8)<.2);
  assert.ok(Math.hypot(coco.u-143.4,coco.v-9.8)<.4);
  const aisle=(a,b)=>Math.abs(front(bay(a)).u-front(bay(b)).u);
  assert.ok(Math.abs(aisle(95,119)-7.8)<.2);
  assert.ok(Math.abs(aisle(202,187)-14.5)<.2);
  assert.ok(Math.abs(front(bay(57)).u-45)<.25);
  assert.ok(Math.abs(front(bay(236)).v-148.1)<.25);
  assert.ok(front(bay(356)).v>164);
});

test('The five mapped passenger escalators follow their actual axes and storeys',()=>{
  // Centres of the lower polygons (not logo positions). The two maps have
  // different offsets. Test the direction as well as the distance.
  for(const [id,upper,n,u,v,du,dv,len] of [
    [144,244,0,49.85,41.1,0,1,15],[147,245,0,89.4,18.95,-1,0,16.2],
    [154,246,0,150.5,24.45,-.895,.445,16],[166,247,0,145.75,132.4,0,1,16.4],
    [259,278,1,151.15,151.8,0,1,9.8],
  ]){
    const f=flights.find(f=>f.id===id);
    assert.deepEqual([f.upper,f.level,f.stairs],[upper,n,false]);
    const [x,z]=onFlight(f,f.len/2);
    assert.ok(Math.hypot(x-u,z-v)<1.3);
    assert.ok(f.du*du+f.dv*dv>.999&&Math.abs(f.len-len)<1);
    assert.equal(rise(f,.55),0);
    assert.equal(rise(f,f.len-.55),H);
  }
  assert.ok(lifts.some(l=>l.u===139.9&&l.v===167.8&&l.levels.join()==='1,2'));
  assert.ok(lifts.some(l=>l.u===121&&l.v===136.1&&l.levels.join()==='-1,0,1'));
});

for(const detail of [false,true]){
  const s=floors(detail);
  const clear=(u,v,y)=>{
    const p=worldAt(u,v);
    assert.ok(!s.push(p,.38,y+.49,y+1.72),'barrier '+[u,v,y]);
    assert.ok(!s.occupied(p.x,y+1.55,p.z,.12),'eye '+[u,v,y]);
    assert.ok(Math.abs(s.floor(p.x,p.z,y+.55)-y)<.01,'floor '+[u,v,y]);
  };
  test('Comb plates, handrails and headroom on both lanes, detail '+detail,()=>{
    for(const f of flights.filter(f=>f.level>=0)){
      for(const q of f.stairs?[0]:[-f.r/2,f.r/2])for(let i=-10;i<=110;i++){
        const t=i*f.len/100,[u,v]=onFlight(f,t,q),[a,b]=along(f,u,v);
        assert.ok(Math.hypot(a-t,b-q)<1e-6);
        clear(u,v,BASE+H*f.level+rise(f,t));
      }
      for(const q of f.stairs?[-f.r,f.r]:[-f.r,0,f.r]){
        const p=worldAt(...onFlight(f,f.len/2,q));
        const y=BASE+H*(f.level+.5);
        assert.ok(s.push(p,.38,y+.49,y+1.72));
      }
    }
  });
  test('Corridor from rotunda to COCO and continuous cinema transfer, detail '+detail,()=>{
    for(const [level,...route] of [
      [1,[142.5,27.8],[141.55,25.25],[141.55,17],[144,11.3],[144,7.35]],
      [1,[147.27,141.55],[147.27,145],[152,145],[152,146.8]],
      [2,[152,157.3],[150,165],[150,172]],
      [1,[167.75,31.2],[167.75,32.4],[169.6,32.4],[169.6,31.2]],
    ]){
      for(let j=1;j<route.length;j++){
        const [u,v]=route[j-1],[x,z]=route[j];
        for(let i=0;i<=100;i++)clear(u+(x-u)*i/100,v+(z-v)*i/100,BASE+H*level);
      }
    }
    assert.equal(place(144,7.35,1)?.id,181);
    assert.equal(place(150,172,2)?.id,356);
  });
  test('Bridge, long gallery, Prior and rotunda have distinct open edges, detail '+detail,()=>{
    for(const [u,v,n] of [[43,40,1],[147,44,1],[148,18,1],[148,18,2],[80,21,2],[141,137,2]]){
      const p=worldAt(u,v),y=BASE+H*n;
      assert.ok(openAt(n,u,v));
      assert.ok(s.floor(p.x,p.z,y+.5)<y-.3);
      assert.ok(!s.occupied(p.x,y-.18,p.z));
    }
    for(const [u,v] of [[45,31.6],[147,55],[147,83],[147,103],[101.8,22],[136,22]])clear(u,v,BASE+H);
    for(const [u,v] of [[144,45],[55.8,40],[150.2,15.15]]){
      assert.ok(s.push(worldAt(u,v),.38,BASE+H+.49,BASE+H+1.72));
    }
  });
  test('Walking along the curved balustrade to COCO does not snag on pane joints, detail '+detail,()=>{
    for(const step of [.03,.06,.12]){
      let u=142.18,v=28.26;
      for(let i=0;i<12/step;i++){
        const p=worldAt(u-.056*step,v-step);
        s.push(p,.38,BASE+H+.49,BASE+H+1.72);
        ({u,v}=local(p.x,p.z));
        assert.ok(!openAt(1,u,v));
      }
      assert.ok(v<17,'blocked at '+[u,v]);
    }
  });
}
