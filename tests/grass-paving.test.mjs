import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { GrassMask } from '../js/grassmask.js';
import { sealedRects } from '../js/sealed.js';
import { pavingBed } from '../js/paving-bed.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');

// Slanted ends of parallel paths. Between paths the renderer rounds off
// some two-metre cells and extends paving into others.
function fixture(surface) {
  const roads=[];
  for (let x=20;x<=100;x+=10)
    roads.push({t:'footway',w:1.8,s:'paving',p:[[x,20+.4*x],[x,100]]});
  const cell={roads,green:[],water:[],paved:[],rails:[],trees:[],buildings:[]};
  const city={chunkIndex:new Map([['0,0',cell]])};
  const group=new T.Group();
  group.position.set(60,0,60);
  const bed=new T.PlaneGeometry(120,120,30,30).rotateX(-Math.PI/2);
  const mat=new T.MeshBasicMaterial();
  mat.userData.orthoDetail=true;
  group.add(new T.Mesh(bed,mat));
  const out=[], patches=sealedRects(cell,0,0).map(rect=>({rect,layer:surface,out}));
  for (const _ of pavingBed(bed,60,60,0,0,patches)) {}
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(out,3));
  g.setAttribute('surf',new T.Uint8BufferAttribute(new Uint8Array(out.length/3).fill(surface),1));
  g.translate(-60,0,-60).scale(2,1,2);
  const paving=new T.Mesh(g,new T.MeshBasicMaterial());
  paving.scale.set(.5,1,.5);
  group.add(paving);
  group.updateMatrixWorld(true);
  const built=new Map();
  const mask=new GrassMask(city,null,null,built);
  mask._build('0,0');
  return {mask,built,group,paving};
}

for (const surface of [8,9]) test('roots match both sides of the smoothed paving edge, surface '+surface,()=>{
  const {mask,built,group,paving}=fixture(surface);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  const samples=[];
  for (let i=0;i<8;i++) for (const offset of [1.05,2.4,5,7.6,8.95]) for (let j=-40;j<=40;j++) {
    const x=20+i*10+offset, z=20+.4*x+j*.1+.017;
    ray.ray.origin.set(x,1,z);
    samples.push({x,z,coarse:mask.heightAt(x,z),paved:ray.intersectObject(paving).length>0});
  }
  built.set('0,0',group);
  assert.ok(mask.yards.changed());
  mask.yards.seen.clear();
  let reopened=0, protectedCount=0, trimmed=0;
  for (const {x,z,coarse,paved} of samples) {
    const edge={};
    const cm=mask.heightAt(x,z,false,edge);
    assert.equal(cm===0,paved,'wrong side of the paving at '+[x,z]);
    if (!coarse && cm) reopened++;
    if (coarse && !cm) protectedCount++;
    if (cm && edge.distance<.35) trimmed++;
    if (coarse!==cm) assert.ok(edge.dynamic);
  }
  assert.ok(reopened && protectedCount && trimmed,JSON.stringify({reopened,protectedCount,trimmed}));
  assert.equal(mask.heightAt(50,40.5),0,'explicit path was reopened');
  assert.equal(mask.heightAt(55,80),0,'interior paving was reopened');
  built.clear();
  assert.ok(mask.yards.changed());
  mask.yards.seen.clear();
  for (const {x,z,coarse} of samples) assert.equal(mask.heightAt(x,z),coarse);
});
