import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { packVertices } from '../js/webgpu/geometry.js';
import { water } from '../js/webgpu/water.js';

// Inspect the WGSL constants directly, without a second copy of the shader.
const source=water.replace(/\/\/.*/g,'').replace(/\s/g,'');
const river=source.slice(source.indexOf('fnriver('),source.indexOf('fnwetStone('));

test('WebGPU river crests stay river-sized and in phase across the camera wrap',()=>{
  const crests=[...river.matchAll(/riverCrest\(w,vec2f\(([-.\d]+),([-.\d]+)\)/g)];
  assert.ok(crests.length>=2);
  for (const [,x,z] of crests) {
    const wavelength=1/Math.hypot(+x,+z);
    assert.ok(wavelength>.5 && wavelength<4);
    for (const k of [x,z]) assert.ok(Number.isInteger(4800*k));
  }
  const turn=river.match(/turn=mat2x2f\(([^)]+)\)/)[1].split(',').map(Number);
  const broad=Number(river.match(/broadMetres=([\d.]+)/)[1]);
  const fine=Number(river.match(/fineMetres=([\d.]+)/)[1]);
  assert.ok(fine<broad && Number.isInteger(4800/broad));
  for (const k of turn) assert.ok(Number.isInteger(4800*k/fine));
});

test('WebGPU river filters projected cycles and skips unresolved texture detail',()=>{
  assert.match(source,/cycles=max\(abs\(dot\(dx,k\)\),abs\(dot\(dy,k\)\)\)/);
  assert.match(source,/1\.-smoothstep\([\d.]+,\.5,cycles\)/);
  assert.match(river,/if\(pixel<([\d.]+)\)\{[^}]*fine=drift\([^}]*smoothstep\([\d.]+,\1,pixel\)/);
  assert.equal((river.match(/drift\(/g) ?? []).length,2);
  assert.equal((source.match(/textureSampleGrad\(/g) ?? []).length,2);
  assert.doesNotMatch(source,/@binding|textureSample\(/);
});

test('WebGPU river texture drift follows the packed Labe current against the wind',async()=>{
  register(new URL('./three-alias.mjs',import.meta.url));
  const T=await import('three');
  const {paintSurface}=await import('../js/water/field.js');
  const tile=k=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+k+'.json',import.meta.url)));
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([869,0,-1066],3));
  paintSurface(g,tile('0_-2').water[0],tile('0_-1').waterways,[],840,-1080,120);
  const [red,green]=new Uint8Array(packVertices(g.attributes).buffer,20,2);
  const vx=2*red/255-1, vz=2*green/255-1;
  const [,still,flowing]=river.match(/moving=smoothstep\(([\d.]+),([\d.]+),length\(speed\)\)/);
  assert.ok(Math.SQRT2/255 < +still, 'quantized neutral velocity must stay still');
  assert.ok(Math.hypot(vx,vz)>+flowing);
  const speed=Number(river.match(/current=speed\*\(([\d.]+)\*moving\)/)[1]);
  const winds=[...river.matchAll(/w-vec2f\(([\d.]+),([\d.]+)\)\*t/g)];
  assert.equal(winds.length,2);
  for (const [,x,z] of winds) {
    assert.ok(+x+speed*vx<0);
    assert.ok(+z+speed*vz>0);
  }
});

test('WebGPU river foam separates quiet banks, pier wakes and mapped weirs',()=>{
  assert.match(river,/eddy=select\(bank\.z\*moving,cover,brook\)/);
  assert.match(river,/weir=select\(flow\.b,0\.,legacy\|\|brook\)/);
  assert.match(river,/flecks=[^;]*edge\*moving[^;]*eddy/);
  assert.match(river,/foam=flecks\+weir\*smoothstep/);
  assert.match(river,/min\([\d.]+,foam\+contact\.z\)/);
});
