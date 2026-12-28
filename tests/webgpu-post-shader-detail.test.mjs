import assert from 'node:assert/strict';
import test from 'node:test';
import { postShader } from '../js/webgpu/post-shader.js';

// Source checks and numerical bounds only. No WebGPU device is needed.
const half=postShader.slice(postShader.indexOf('fn visibility('),postShader.indexOf('fn daylightVisibility('));
const full=postShader.slice(postShader.indexOf('fn daylightVisibility('),postShader.indexOf('fn woodlandAir('));
const compose=postShader.slice(postShader.indexOf('fn compose('));
function coefficients(source,pattern) {
  const match=source.match(pattern);
  assert.ok(match,'Missing shader expression '+pattern);
  return match.slice(1).map(Number);
}

test('daylight uses the same gate for depth and visibility, night keeps its bilinear filter',()=>{
  assert.match(half,/smoothstep\(DAY_START,[\d.]+,u\.sun\.w\)/);
  assert.match(half,/if \(u\.effects\.x==0\. \|\| d>80\.\) \{ return 1\.; \}/);
  assert.match(half,/if \(day>0\. && max\(abs\(tx\.z\),abs\(ty\.z\)\)/);
  assert.match(compose,/if \(u\.sun\.w>DAY_START\) \{\s*shade=daylightVisibility\(v\.clip\.xy,z\);\s*\} else \{\s*var occ=f\.a\*2\./);
  assert.match(compose,/occ\+=textureSampleLevel\(filtered,bilinear,q,0\.\)\.a\*k/);
});

test('short AO taps can reach a kerb but reject a detached foreground surface',()=>{
  const [night,cap,base,scale]=coefficients(half,
    /reach2=mix\(([\d.]+),min\(([\d.]+),([\d.]+)\+([\d.]+)\*footprint\*footprint\),day\)/);
  const reach2=span=>Math.min(cap,base+scale*span*span);
  assert.equal(night,3.8);
  assert.ok(reach2(.02)>.12**2 && reach2(.02)<.40**2);
  assert.ok(reach2(.7)>1 && reach2(.7)<night);
  assert.match(half,/1\.-smoothstep\(inner2,reach2,r2\)/);
  assert.match(half,/for \(var i=0;i<9;i\+\+\)/);
});

test('five sun steps start close to the receiver and reject deep gaps near contact',()=>{
  const [linear,quadratic]=coefficients(half,/travel=s\*\(([\d.]+)\+([\d.]+)\*s\)/);
  const [base,slope]=coefficients(half,/thickness=([\d.]+)\+([\d.]+)\*travel/);
  const steps=[1,2,3,4,5].map(i=>i*(linear+quadratic*i));
  assert.ok(steps[0]>0 && steps[0]<.03);
  assert.ok(steps[4]>.40 && steps[4]<.50);
  assert.ok(base+slope*steps[0]<.08 && base+slope*steps[4]<.20);
  assert.match(half,/if \(contact>\.005\)[^]*for\(var i=1;i<=5;i\+\+\)/);
  assert.match(half,/if \(ray\.z>=0\.\) \{ break; \}[^]*linearDepth\(raw\(st\)\)/);
  assert.match(half,/smoothstep\(\.35\*thickness,thickness,dz-/);
});

test('four taps pair unfiltered alpha with the original depth on odd and even targets',()=>{
  assert.match(half,/ceil\(vec2f\(textureDimensions\(zmap\)\)\*\.5\)/);
  assert.match(half,/select\(floor\(uv\/u\.size\.xy\),2\.\*floor\(uv\*grid\),day>0\.\)/);
  assert.match(full,/for\(var i=0;i<4;i\+\+\)/);
  assert.match(full,/let at=q\*2\.\+\.5;[^]*linearDepth\(raw\(at\)\)[^]*textureLoad\(filtered,vec2i\(q\),0\)\.a/);
  assert.doesNotMatch(full,/textureSample/);
  const [falloff]=coefficients(full,/1\.-([\d.]+)\*dot\(delta,delta\)/);
  const [floor]=coefficients(full,/return 1\.-darkness\/max\(taps,([\d.]+)\)/);
  assert.match(full,/base=floor\(\(pixel-1\.\)\*\.5\)/);
  assert.match(full,/q=clamp\(base\+off,vec2f\(0\.\),last\)/);
  for (const size of [1,2,3,1080,1081,1919,1920]) {
    const grid=Math.ceil(size/2);
    for (let pixel=.5;pixel<size;pixel++) {
      const base=Math.floor((pixel-1)*.5);
      for (const offset of [0,1]) {
        const q=Math.max(0,Math.min(grid-1,base+offset));
        const at=q*2+.5;
        const uv=(q+.5)/grid;
        assert.equal(at,2*Math.floor(uv*grid)+.5);
        assert.ok(at<size);
        // The worst case in 2D has this offset on both axes.
        assert.ok(1-2*falloff*(at-pixel)**2>=floor);
      }
    }
  }
});

test('a dark pole cannot bleed over the wall, even if the wall has no half-size sample',()=>{
  const [offset,slope,cap]=coefficients(full,
    /tolerance=([\d.]+)\+z\*\(([\d.]+)\+min\(([\d.]+),z\/u\.camera\.x\)\)/);
  const [start]=coefficients(full,/smoothstep\(([\d.]+)\*tolerance,tolerance,gap\)/);
  const [floor]=coefficients(full,/return 1\.-darkness\/max\(taps,([\d.]+)\)/);
  // Four equidistant taps around a full-resolution pixel. Depth in metres.
  const resolve=(z,samples)=>{
    const tolerance=offset+z*(slope+Math.min(cap,z/900));
    let darkness=0, taps=0;
    for (const [depth,visibility] of samples) {
      const gap=Math.abs(depth-z)/tolerance;
      const t=Math.max(0,Math.min(1,(gap-start)/(1-start)));
      const k=1-t*t*(3-2*t);
      darkness+=(1-visibility)*k;
      taps+=k;
    }
    return 1-darkness/Math.max(taps,floor);
  };
  const pole=[9.5,.25], wall=[10.01,1];
  assert.equal(resolve(10,[pole,pole,pole,wall]),1);
  assert.equal(resolve(10,[pole,pole,pole,pole]),1);
  assert.equal(resolve(9.5,[pole,wall,wall,wall]),.25);
});

test('desktop world and post-processing retain multisampled depth', async () => {
  const { WORLD_SAMPLES } = await import('../js/webgpu/world-samples.js');
  assert.equal(WORLD_SAMPLES, 4);
  assert.match(postShader, /var zmap:texture_depth_multisampled_2d;/);
});
