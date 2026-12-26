import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { ground } from '../js/webgpu/ground.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { SURF, surfaceTextures } = await import('../js/surfaces.js');
const { shader } = await import('../js/webgpu/shaders.js');
const street = ground.slice(ground.indexOf('fn street(')).replace(/\/\/[^\n]*|\s+/g,'');
const asphalt = street.split('elseif(layer==6){')[1].split('}elseif(')[0];
const paving = street.split('elseif(layer==8||layer==12||layer==9){')[1].split('}elseif(')[0];

test('the per-stone finish follows both directions of the generated joints',()=>{
  const { normal:{image:{data,width:n}} } = surfaceTextures();
  // Read the three layouts in the shader and check them against the real
  // height-derived alpha, including odd rows and the repeat boundary.
  const layouts = paving.match(/letgrid=([^;]+)/)[1];
  const grids = [...layouts.matchAll(/vec3f\(([^)]+)\)/g)].map(m=>m[1].split(',').map(Number));
  assert.ok(layouts.includes(`layer==${SURF.cobble}),`));
  assert.ok(layouts.endsWith(`layer==${SURF.pavers})`));
  assert.ok(paving.includes('fract(floor(cell.y)*grid.z)'));
  const [low,high] = paving.match(/joint=smoothstep\(([.\d]+),([.\d]+),relief\.w\)/).slice(1).map(Number);
  const pixel = u => (Math.round(u*n)+n)%n;
  for (const [i,layer] of [SURF.paving,SURF.cobble,SURF.pavers].entries()) {
    const [cols,rows,shift] = grids[i];
    const alpha = (u,v) => data[4*((layer*n+pixel(v))*n+pixel(u))+3];
    for (let j=0;j<rows;j++) for (let k=0;k<cols;k++) {
      const x = (k-(j%2)*shift)/cols, y = j/rows;
      const cx = x+.5/cols, cy = y+.5/rows;
      assert.ok(alpha(cx,cy)<low*255,'a face was treated as a joint');
      assert.ok(alpha(x,cy)>=high*255-1,'missing vertical joint');
      assert.ok(alpha(cx,y)>=high*255-1,'missing horizontal joint');
    }
  }
});

test('asphalt flecks use filtered samples and fade before the coarser aggregate',()=>{
  const [start,end] = asphalt.match(/fine=dry\*\(1\.-smoothstep\(([.\d]+),([.\d]+),pixel\)/).slice(1).map(Number);
  const coarse = Number(street.match(/detail=1\.-smoothstep\(([.\d]+),/)[1]);
  const { scale,albedo:{image} } = surfaceTextures();
  const texel = scale[SURF.asphalt]/image.width;
  assert.ok(start<texel && texel<end && end<coarse);
  assert.ok((asphalt.match(/textureSample/g)??[]).length<=2);
  assert.doesNotMatch(asphalt.split('if(detail>0.)')[0],/textureSample/);
  assert.doesNotMatch(paving,/textureSample/);
  assert.match(asphalt,/fleck=fine\*smoothstep\([^;]+pattern\.g[^;]+grit\)/);
  assert.match(asphalt,/rough\+=[^;]+-[.\d]+\*fleck;/);
});

test('dry finishes precede the shared snow and water layers and exclude markings',()=>{
  assert.ok(shader.includes(ground));
  assert.doesNotMatch(ground,/@(group|binding)/);
  assert.ok(street.includes('dryDay=(1.-frame.ambient.w)*(1.-max(frame.weather.x,frame.weather.y))'));
  assert.ok(asphalt.includes('select(0.,dryDay,horizontal&&uv.y>=0.)'));
  assert.ok(paving.includes('dryDay*unitDetail'));
  const weather = street.slice(street.indexOf('varsnow='));
  assert.doesNotMatch(weather,/dryDay/);
  assert.ok(weather.includes(`if(layer==${SURF.paint}||`));
  assert.match(weather,/rough=mix\(rough,[.\d]+,snow\);.*wet=frame\.weather\.y\*up\*\(1\.-snow\);/);
  assert.match(weather,/returnStreet\(.*mix\(rough,wetRough-[.\d]+\*film,wet\)/);
});
