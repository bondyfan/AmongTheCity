import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const {distantTree}=await import('../js/webgpu/trees.js');
const {packVertices,vertexLayout}=await import('../js/webgpu/geometry.js');
const {REVISION,Triangle,Vector3}=await import('three');

for (const winter of [false,true]) test('WebGPU forest retains every crown, trunk and limb triangle in '+(winter?'winter':'summer'),()=>{
  const tree=distantTree(winter);
  assert.equal(distantTree(winter),tree);
  const {index,attributes}=tree;
  assert.ok(index.array instanceof Uint16Array);
  const {position,normal,color,uv}=attributes;
  // Six conifer skirts or a two-frequency icosphere, one trunk, then
  // the winter stem and eleven groups of three tapered branches.
  // r160 emits two triangles per cone segment, the first has two apex vertices.
  const doubled=winter && REVISION==='160';
  const faces=[winter?6*8*(doubled?2:1):80,10,winter?(1+11*3)*6:0];
  assert.equal(index.count,faces.reduce((n,f)=>n+3*f,0));
  assert.equal(new Set(index.array).size,position.count);
  assert.equal(Math.max(...index.array),position.count-1);
  for (const attr of [normal,color,uv]) assert.equal(attr.count,position.count);
  const stride=vertexLayout.arrayStride;
  const packed=new Uint8Array(packVertices(attributes).buffer);
  const view=new DataView(packed.buffer);
  const full=new Uint8Array(packVertices(tree.toNonIndexed().attributes).buffer);
  const triangle=new Triangle();
  for(let i=0;i<index.count;i+=3) {
    triangle.a.fromBufferAttribute(position,index.getX(i));
    triangle.b.fromBufferAttribute(position,index.getX(i+1));
    triangle.c.fromBufferAttribute(position,index.getX(i+2));
    const area=triangle.getArea();
    if(doubled && i<faces[0]*3 && i%6===0) assert.equal(area,0);
    else assert.ok(Number.isFinite(area) && area>0, 'invalid tree face '+i/3);
  }
  assert.ok(packed.length+index.array.byteLength<full.length*.6);
  const direction=new Vector3();
  let i=0;
  for (const [part,count] of faces.entries()) {
    for (let k=0;k<count*3;k++,i++) {
      const j=index.getX(i);
      assert.equal(uv.getX(j),part);
      // The solid shadow shortcut relies on no twig cutout or spray UV.
      assert.equal(view.getFloat32(j*stride+32,true),0);
      assert.ok(Math.abs(direction.fromBufferAttribute(normal,j).length()-1)<1e-5);
      assert.deepEqual(packed.subarray(j*stride,(j+1)*stride),full.subarray(i*stride,(i+1)*stride));
    }
  }
});
