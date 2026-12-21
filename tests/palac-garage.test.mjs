import test from 'node:test';
import assert from 'node:assert/strict';
import { worldAt,local,BASE,H,lifts,approach } from '../js/palac/plan.js';
import { units } from '../js/palac/units.js';
import { Solids,garage } from '../js/palac/physics.js';
import { axis,driveY,garageCut,garageView,grade,end,mouth,threshold,bottom } from '../js/palac/garage-plan.js';
import { ramp,moveArms } from '../js/palac/garage-ramp.js';
import { hall } from '../js/palac/gallery.js';
import { shop } from '../js/palac/shops.js';
import { exterior } from '../js/palac/facade.js';

const sample=(x,z)=>local(x,z).u<128?219.003:219.55;
const s=new Solids();
s.ramps(sample);
const k={solids:s,
  box(u,v,y,w,d,h,c,m,solid) {
    assert.ok(Number.isFinite(u+v+y+w+d+h+c));
    if(solid)s.add(u,v,y,w,d,h,solid===true?'wall':solid);
  },
  sign(){},
  quad(...args){assert.ok(args.slice(0,4).flat().every(Number.isFinite));},
  flush(){return {position:{set(){}},scale:{},rotation:{}};}
};
exterior(k);
ramp(k,sample);
const mall={k};
moveArms(mall,0,null);
hall(k,-1);
hall(k,0);
for(const t of units)if(t.level<=0)shop(k,t);
const wheels=(p,y)=>driveY(p.x,p.z,y,s.street);
const floor=(p,y)=>s.floor(p.x,p.z,y+.55);

test('the open cut covers both lane surfaces, stops at the building and misses the street',()=>{
  const cut=garageCut(),box=cut.flights[0].span;
  const cutAt=(u,v)=>{
    const p=worldAt(u,v),dx=p.x-cut.x,dz=p.z-cut.z;
    const a=dx*cut.c+dz*cut.s,b=dz*cut.c-dx*cut.s;
    return a>=box.u0&&a<=box.u1&&b>=box.v0&&b<=box.v1;
  };
  for(let v=threshold+.05;v<mouth;v+=.1)for(const d of [-4.94,4.94])assert.ok(cutAt(axis(v)+d,v));
  for(const [u,v] of [[121,210],[132,180],[128,240],[98,285],[58,69]])assert.ok(!cutAt(u,v));
});

test('both lane centres and all four Octavia corners clear the ramp, gate and portal',()=>{
  for(const dir of [-1,1]){
    let height=dir===1?bottom:s.street.in;
    const lane=v=>axis(v)+dir*2.52;
    for(let i=0;i<=(mouth-120)*5;i++){
      const v=dir===1?120+i*.2:mouth-i*.2;
      const p=worldAt(lane(v),v),next=wheels(p,height);
      assert.ok(Math.abs(next-height)<.025,'grade at '+v+' / '+next);
      assert.ok(Math.abs(floor(p,height)-next)<.001,'walking surface at '+v);
      moveArms(mall,.025,{...p,y:next});
      assert.ok(garageView(p.x,p.z,next));
      for(const longitudinal of [-2.145,2.145])for(const side of [-.815,.815]){
        const q=worldAt(lane(v)+side,v+longitudinal);
        assert.ok(!s.pushVehicle(q,.5,next+.3),'corner at '+[v,dir,side,longitudinal]);
      }
      height=next;
    }
    assert.ok(Math.abs(height-(dir===1?s.street.out:bottom))<.001);
    for(let i=0;i<40;i++)moveArms(mall,.025,null);
    assert.ok(mall.arms.every(a=>a.open===0));
  }
});

test('right turn climbs the road join gradually, leaving the other lane and main street untouched',()=>{
  const solid=new Solids();
  solid.ramps((x,z)=>{
    const {u,v}=local(x,z);
    return v<280.15?219.63:u<133?219.82:220.02;
  });
  let prev=219.63;
  for(let i=0;i<=62;i++){
    const p=worldAt(132+.055*i,275+.1*i),next=driveY(p.x,p.z,prev,solid.street);
    assert.ok(Math.abs(next-prev)<.019);
    assert.equal(solid.floor(p.x,p.z,prev+.55),next);
    prev=next;
  }
  assert.equal(prev,220.02);
  for(const [u,v] of [[125,278],[143,278],[134,282],[132,274]]){
    const p=worldAt(u,v);
    assert.equal(driveY(p.x,p.z,220,solid.street),undefined);
  }
});

test('the gallery, upstairs and garage can share coordinates without sharing a surface',()=>{
  for(const [u,v] of [[129,172],[131,122],[132,32],[130,190]]){
    const p=worldAt(u,v);
    assert.equal(wheels(p),undefined);
    assert.equal(wheels(p,BASE),undefined);
    assert.ok(!garageView(p.x,p.z,BASE));
    assert.equal(floor(p,BASE),BASE);
    assert.equal(floor(p,BASE+H),BASE+H);
    assert.equal(wheels(p,bottom),v<end?bottom:grade(v,s.street,u));
  }
  assert.equal(wheels(worldAt(55,69),bottom),undefined);
});

test('the resident barrier, columns, gate island, closed arms and oversized vehicles stop the car',()=>{
  for(const [u,v] of [[81,22],[125.5,93.6],[131.4,164],[128.9,166],[133.9,166],[174,65],[126.2,119],[147,26],[99,29],[145,141]])
    assert.ok(s.pushVehicle(worldAt(u,v),.5,bottom+.3),String([u,v]));
  const van=worldAt(129,199.9);
  assert.ok(!s.pushVehicle(van,.5,217.4,{green:{sts:[[0,1,1.97]]}}));
  assert.ok(s.pushVehicle(van,.5,217.4,{cargo:{y:.9,h:2.05}}));
  assert.ok(local(van.x,van.z).v>=199.99);
});

test('walk from the street down the ramp past both lowered arms, and from a parked car to every lift and service',()=>{
  const open=(u,v,h=bottom)=>{
    const p=worldAt(u,v);
    return !s.push(p,.38,h+.49,h+1.72)&&Math.abs(floor(p,h)-h)<.04;
  };
  for(let v=mouth;v>144;v-=.2){
    const u=axis(v)-4.31;
    assert.ok(open(u,v,grade(v,s.street,u)),'pedestrian at '+v);
  }
  const queue=[[123,97.5]],seen=new Set(),reachable=new Set(),key=(u,v)=>u*1000+v*2;
  for(let i=0;i<queue.length;i++){
    const [u,v]=queue[i],id=key(u,v);
    if(seen.has(id))continue;
    seen.add(id);
    if(!garage(u,v)||!open(u,v))continue;
    reachable.add(id);
    queue.push([u+.5,v],[u-.5,v],[u,v+.5],[u,v-.5]);
  }
  const check=(u,v)=>assert.ok(reachable.has(key(Math.round(2*u)/2,Math.round(2*v)/2)),String([u,v]));
  check(127,145);
  for(const l of lifts.filter(l=>l.levels.includes(-1)))check(l.u,l.v-2.65);
  for(const t of units.filter(t=>t.level===-1))check(...approach(t,1));
});
