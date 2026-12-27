import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const { Textures }=await import('../js/webgpu/textures.js');
const { shader }=await import('../js/webgpu/shaders.js');
const { CHUNK }=await import('../js/config.js');
const { WoodlandMap, woodlandUniforms }=await import('../js/forest-litter.js');

test('forest litter survives the change from an aerial tile to an Ultra road batch',()=>{
  const bed=shader.slice(shader.indexOf('fn forestBed('),shader.indexOf('fn strip('));
  assert.match(shader,/var woodlandMap: texture_2d_array<f32>/);
  assert.equal(bed.match(/textureSampleGrad\(woodlandMap,/g)?.length,2);
  assert.doesNotMatch(bed,/\bemission\b/);
  assert.match(shader,/if \(ortho \|\| layer<3 \|\| .*\) \{\s*let bed=forestBed\(/);
  assert.match(shader,/textureSampleGrad\(emission,groundSampler,at\/spanMetres/);
});

test('one metre mask follows streamed cells without reuploading the litter or rebuilding its mips',t=>{
  const map=new WoodlandMap(), cells=new Map();
  t.after(()=>map.dispose());
  const wood=new Uint8Array(CHUNK*CHUNK);
  wood[37+22*CHUNK]=255;
  wood[38+22*CHUNK]=97;
  cells.set('-1,-1',{wood});
  const writes=[],mips=[], textures=Object.create(Textures.prototype);
  textures.white={};
  textures.device={queue:{writeTexture({texture,origin=[0,0,0]},data,layout,size){
    writes.push({texture,origin,bytes:new Uint8Array(data.buffer).slice(),layout,size});
  }}};
  textures.create=(width,height,srgb,layers)=>({width,height,srgb,layers,destroy(){}});
  textures.mips={generate:(tex,count)=>mips.push([tex,count])};
  function update(x) {
    map.update(cells,x,-1);
    return textures.forest(woodlandUniforms.uLitter.value,woodlandUniforms.uWoodMask.value);
  }
  assert.equal(update(-600),textures.white);
  const tex=update(-1);
  assert.equal(tex.layers,2);
  assert.equal(tex.srgb,false);
  assert.deepEqual(writes[0].size,[tex.width,tex.height]);
  function checkMask() {
    const {origin:[x,y,layer],bytes,layout,size}=writes.at(-1);
    const centre=woodlandUniforms.uWoodCentre.value;
    const i=tex.width/2+37-CHUNK-centre.x-x;
    const j=tex.height/2+22-CHUNK-centre.y-y;
    const at=i*4+j*layout.bytesPerRow;
    assert.equal(layer,1);
    assert.deepEqual(size,[CHUNK*3,CHUNK*3]);
    assert.equal(bytes[at],255);
    assert.equal(bytes[at+4],97);
  }
  checkMask();
  assert.equal(update(-2),tex);
  assert.equal(writes.length,2);
  assert.equal(update(1),tex);
  checkMask();
  assert.equal(writes.length,3);
  assert.deepEqual(mips,[[tex,1]]);
});
