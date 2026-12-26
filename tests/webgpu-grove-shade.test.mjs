import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {GroveShade} from '../js/webgpu/grove-shade.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {TreeSolids} = await import('../js/treesolid.js');
const {treeSpec,treeMatrices,crownColor} = await import('../js/treeshapes.js');
const {Color,Matrix4} = await import('three');

function addTree(trunks,key,x,z) {
  const shape=treeSpec({seed:71,x,z,h:15,forest:true},0,{});
  const m=new Matrix4(), color=new Color();
  treeMatrices(shape,x,0,z,m,null);
  crownColor(shape,color);
  trunks.register(key,{a:m.elements,col:new Float32Array(color.toArray()),n:1,fold:1,gx:0,gy:0,gz:0});
}

function fixture() {
  const atlas=new GroveShade(), trunks=new TreeSolids(), writes=[];
  const tex={normals:{},groveLayer:13,device:{queue:{writeTexture(dest,src,layout,dims) {
    assert.equal(dest.texture,tex.normals);
    assert.deepEqual(dest.origin,[0,0,13]);
    assert.deepEqual(dims,[256,256]);
    assert.equal(layout.bytesPerRow,1024);
    writes.push(src.slice());
  }}}};
  const draw=(x=0,z=0,trees=true)=>atlas.update({trunks},{x,z},{trees},tex);
  const at=(x,z,c=0)=>atlas.data[4*((Math.floor(x/4)&255)+(Math.floor(z/4)&255)*256)+c];
  return {draw,at,trunks,writes};
}

test('crown field crosses the world origin without a gap and stays fixed between chunk centres',()=>{
  const {draw,at,trunks,writes}=fixture();
  addTree(trunks,'0,0',.1,.1);
  draw();
  for (const x of [-2,2]) for (const z of [-2,2]) assert.ok(at(x,z)>0);
  assert.ok(at(2,2,1)>0 && at(2,2,2)>0);
  assert.equal(at(22,22),0);
  draw(100,50);
  assert.equal(writes.length,1);
  draw(-2,-2);
  assert.deepEqual(writes.at(-1),writes[0]);
});

test('both sides contribute to a seam, and replaced or hidden trees leave no ghost',()=>{
  const {draw,at,trunks,writes}=fixture();
  addTree(trunks,'0,0',119.8,62);
  draw();
  const first=at(122,62);
  assert.ok(first>0);
  addTree(trunks,'1,0',120.2,62);
  draw();
  assert.ok(at(122,62)>first);
  trunks.unregister('1,0');
  draw();
  assert.equal(at(122,62),first);
  addTree(trunks,'0,0',50,50);
  draw();
  assert.equal(at(122,62),0);
  assert.ok(at(50,50)>0);
  draw(0,0,false);
  assert.ok(!writes.at(-1).some(Boolean));
  draw();
  assert.ok(at(50,50)>0);
  draw(1024,0);
  assert.equal(at(1074,50),0);
});

test('streaming a dense view spreads new chunks over frames and preserves collision results',()=>{
  const {draw,trunks,writes}=fixture();
  for (let i=-3;i<=3;i++) addTree(trunks,i+',0',120*i+14,38);
  const hits=[];
  assert.equal(trunks.near(14,38,10,undefined,hits),1);
  draw();
  assert.equal([...trunks.recs.values()].filter(r=>r.grid).length,3);
  draw();
  draw();
  assert.equal(writes.length,3);
  draw();
  assert.equal(writes.length,3);
  const after=[];
  assert.equal(trunks.near(14,38,10,undefined,after),1);
  assert.deepEqual(after,hits);
});
