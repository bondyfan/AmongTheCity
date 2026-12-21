import test from 'node:test';
import assert from 'node:assert/strict';
import {units} from '../js/palac/units.js';
import {shop} from '../js/palac/shops.js';
import {BASE,H,front,worldAt} from '../js/palac/plan.js';
import {Solids,place} from '../js/palac/physics.js';
import {mirror,pane,stone,led} from '../js/palac/coco/geometry.js';

const unit=units.find(t=>t.id===181);

function model(t,detail){
  const solids=new Solids(),counts=new Map(),glass=[];
  const {a,b,u,v,width,depth}=front(t),floor=t.level*H;
  let quads=0;
  shop({solids,quad(p,q,r,s,color,material,gain,uv){
    ++quads;
    assert.ok(Number.isFinite(color+gain));
    for(const [x,z,h] of [p,q,r,s]){
      assert.ok(x>=t.u-1e-6&&x<=t.u+t.w+1e-6&&z>=t.v-1e-6&&z<=t.v+t.d+1e-6,
        'geometry outside unit '+t.side+' at '+[x,z]);
      assert.ok(h>=floor&&h<floor+H);
    }
    const finish=uv[0];
    counts.set(finish,(counts.get(finish)??0)+1);
    if(finish===pane)glass.push([p,q]);
  }},t,detail);
  const local=(x,z)=>[u-b*x*width/8-a*z*depth/10,v+a*x*width/8-b*z*depth/10];
  const y=BASE+floor;
  const blocked=(x,z)=>solids.push(worldAt(...local(x,z)),.38,y+.49,y+1.72);
  for(const [p,q] of glass)for(const f of [.07,.5,.93]){
    const pos=worldAt(p[0]+f*(q[0]-p[0]),p[1]+f*(q[1]-p[1]));
    assert.ok(solids.occupied(pos.x,y+1.53,pos.z,.01));
    assert.ok(!solids.occupied(pos.x,y+1.53-H,pos.z,.01));
    assert.ok(solids.push(pos,.38,y+.49,y+1.72));
  }
  return {counts,blocked,local,quads,solids};
}

function walk(bay){
  // Continuous 76 cm clearance from the arcade, down both aisles, across
  // the waiting area, between two chairs and back through the same door.
  const path=[[0,-1],[0,2.52],[-1.42,2.52],[-1.55,3.8],[-1.55,6.8],
    [1.55,6.8],[2.65,6.8],[1.55,6.8],[1.55,2.46],[-.61,2.46],[-.61,-1]];
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],[u,v]=path[i];
    for(let n=0;n<=70;n++){
      const p=[x+(u-x)*n/70,z+(v-z)*n/70];
      assert.ok(!bay.blocked(...p),'collision at '+p);
    }
  }
  for(const s of [-1,1]){
    for(const z of [3.95,5.95,7.95])assert.ok(bay.blocked(s*2.52,z));
    assert.ok(bay.blocked(s*.84,8.75));
    assert.ok(bay.blocked(s*.67,5.395));
  }
  assert.ok(bay.blocked(0,3.54));
  assert.ok(bay.blocked(0,4.7));
}

test('COCO 181 keeps its entrance, glazing, stations and local lights on low',()=>{
  assert.equal(unit.level,1);
  const full=model(unit,true),low=model(unit,false);
  for(const bay of [low,full]){
    assert.equal(bay.counts.get(pane),2);
    assert.equal(bay.counts.get(mirror),6);
    assert.ok(bay.counts.get(stone)>0&&bay.counts.get(led)>0);
    assert.equal(place(...bay.local(0,1.3),unit.level),unit);
    walk(bay);
  }
  assert.deepEqual(low.solids.cells,full.solids.cells);
  assert.ok(low.quads<full.quads*.6);
});

test('COCO follows moved, resized and rotated shop fronts on either axis',()=>{
  for(const [side,width,depth] of [['N',8,10],['W',8,7.9],['S',7.4,9],['E',9.2,11.3]]){
    const swap=side==='W'||side==='E';
    walk(model({...unit,u:74,v:31,side,w:swap?depth:width,d:swap?width:depth},false));
  }
});
