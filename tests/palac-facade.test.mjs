import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE,worldAt,local,gates } from '../js/palac/plan.js';
import { Solids } from '../js/palac/physics.js';
import { exterior } from '../js/palac/facade.js';

const s=new Solids(),panes=[],plaza=[];
s.ramps((x,z)=>BASE-1.1+.003*local(x,z).v);
exterior({
  solids:s,
  box(u,v,y,w,d,h,col,m,solid){
    if(solid)s.add(u,v,y,w,d,h);
  },
  sign(){},
  quad(a,b,c,d,col,material){
    if(material==='streetGlass')panes.push([a,b,c,d]);
    if(material==='paving')plaza.push([a,b,c,d]);
  }
});

test('The square meets the threshold continuously and uses the same diagonal as foot contact',()=>{
  const {u,v}=gates[0];
  const height=(x,z)=>{const p=worldAt(x,z);return s.floor(p.x,p.z,BASE+.1)-BASE;};
  assert.ok(plaza.length>0);
  for(const [a,b,c,d] of plaza){
    for(const q of [b,d]){
      const [x,z,y]=a.map((n,i)=>(n+c[i]+q[i])/3);
      assert.ok(Math.abs(height(x,z)-y)<1e-6,'misaligned paving at '+[x,z]);
    }
  }
  for(const offset of [-1.25,0,1.25]){
    let last=0;
    for(let i=0;i<95;i++){
      const y=height(u+.1*i,v+offset);
      assert.ok(Math.abs(y-last)<.04);
      last=y;
    }
    assert.ok(last<-.9);
  }
});

test('The Masaryk corner is a single layer of glazing, with a clear door and solid floor bands',()=>{
  const {u,v}=gates[0];
  function layers(z,y){
    return panes.filter(([a,b,c])=>a[0]>u-1&&a[0]===b[0]&&z>a[1]&&z<b[1]&&y>a[2]&&y<c[2]).length;
  }
  function blocked(z,y){
    return s.push(worldAt(u,z),.32,BASE+y,BASE+y+.15);
  }
  for(let y of [1,2.4,6,8,11,14]){
    assert.equal(layers(4,y),1);
    assert.ok(blocked(4,y));
  }
  for(let y of [4.9,10,15]){
    assert.equal(layers(4,y),0);
    assert.ok(blocked(4,y));
  }
  for(let z of [v-2.4,v+2.4]){
    assert.equal(layers(z,1.4),1);
    assert.ok(blocked(z,1.4));
  }
  assert.equal(layers(v,1.4),0);
  assert.ok(!blocked(v,1.4));
  assert.ok(blocked(v,3.38));
});
