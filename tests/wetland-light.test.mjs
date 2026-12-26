import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const { WetlandLight }=await import('../js/water/wetland-light.js');
const { ShoreProfile }=await import('../js/water/shore-profile.js');

function finish(generator) {
  while (!generator.next().done) {}
}
function sample(map,x,z) {
  const {width:n,data}=map.image;
  const pixel=v=>((Math.floor(v*n/120)%n)+n)%n;
  const i=4*(pixel(x)+n*pixel(z));
  return Array.from(data.subarray(i,i+4));
}

test('root and overhead cover respond separately to height, season and nearby stems across a map seam',()=>{
  const light=new WetlandLight(),root={x:-120.125,z:-4800.125,h:1,tone:.8};
  function render(kind,plants,growth=1) {
    finish(light.survey(new Map([[kind,plants]]),growth));
    light.commit();
    return sample(light.map,root.x,root.z);
  }
  const single=render('cattail',[root]);
  assert.ok(single[1]>single[2] && single[2]>single[3] && single[3]>0);
  assert.deepEqual(single,sample(light.map,4799.875,4799.875));
  assert.ok(sample(light.map,root.x+.25,root.z)[1]>0);
  assert.ok(render('cattail',[root],.74)[3]<single[3]);
  const short=render('sedge',[root]);
  assert.ok(short[1]>0 && short[3]===0);
  const dense=render('cattail',[root,{...root,x:root.x+.36},{...root,z:root.z+.39}]);
  for (let i=0;i<4;i++) assert.ok(dense[i]>single[i]);
  assert.deepEqual(sample(light.map,root.x+9,root.z),[0,0,0,0]);
  const mat=render('duckweed',[root]);
  assert.ok(mat[0]>single[0]);
  assert.deepEqual(mat.slice(1),[0,0,0]);
  assert.ok(sample(light.map,root.x+3,root.z)[0]>0);
  light.map.dispose();
});

test('partial and abandoned surveys cannot leak into the live water texture',()=>{
  const light=new WetlandLight();
  const plants=new Map([['reed',Array.from({length:60},(_,x)=>({x,z:1,tone:.8,h:.9}))]]);
  const pending=light.survey(plants,1);
  assert.equal(pending.next().done,false);
  assert.deepEqual(sample(light.map,0,1),[0,0,0,0]);
  pending.return();
  finish(light.survey(new Map(),1));
  light.commit();
  assert.deepEqual(sample(light.map,0,1),[0,0,0,0]);
  finish(light.survey(plants,1));
  light.commit();
  const old=sample(light.map,0,1);
  assert.ok(old[1]>0);
  finish(light.survey(new Map(),1));
  assert.deepEqual(sample(light.map,0,1),old);
  light.commit();
  assert.deepEqual(sample(light.map,0,1),[0,0,0,0]);
  light.map.dispose();
});

test('irregular sloping rows cover the bank lip and enter water, leaving gaps by structures and steep walls',()=>{
  const ring=[[0,0],[32,0],[32,30],[0,30]], terrain={ready:()=>true,heightAt:x=>x>26?5:.39};
  const profile=new ShoreProfile(false,()=>false);
  finish(profile.segment(ring,0,1,16,0,terrain,(x,z)=>z>0?0:undefined,x=>x>10 && x<12));
  const g=profile.geometry(),p=g.attributes.position;
  assert.ok(g.index.count>1000);
  assert.ok(p.array.every(Number.isFinite));
  const edge=[];
  for (let i=0;i<p.count;i+=8) {
    const x=p.getX(i+3);
    assert.ok(x<=26 && (x<=10 || x>=12));
    assert.ok(p.getY(i)<.39 && p.getY(i+3)>.44 && p.getY(i+7)<0);
    for(let j=3;j<7;j++) assert.ok(p.getY(i+j)>p.getY(i+j+1));
    if (x>2 && x<24) edge.push(p.getZ(i+7));
  }
  assert.ok(Math.max(...edge)-Math.min(...edge)>.45);
  for (let i=0;i<g.index.count;i+=3) {
    const tri=Array.from(g.index.array.subarray(i,i+3),j=>p.getX(j));
    assert.ok(Math.max(...tri)-Math.min(...tri)<2);
  }
  assert.ok(g.attributes.normal.getY(8*15+4)>0);
  assert.ok(profile.heightAt(8,0)>.44);
  assert.ok(profile.heightAt(8,.32)<profile.heightAt(8,.1));
  assert.equal(profile.heightAt(11,.1),-Infinity);
  assert.equal(profile.heightAt(8,4),-Infinity);
  assert.ok(profile.dryAt(8,.12,0) && !profile.dryAt(8,4,0));
  g.dispose();
});
