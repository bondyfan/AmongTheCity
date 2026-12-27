import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { shoreGrid } from '../js/rain-shore.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { poolMesh }=await import('../js/webgpu/rain-pools.js');
const { packVertices }=await import('../js/webgpu/geometry.js');

// Reference form with sixteen taps, independent of the two separable
// refinement sweeps and the four filtered reads in the WebGPU fragment.
function cubic(field,n,x,z) {
  function basis(t) {
    t=Math.abs(t);
    return (t<1 ? 4-6*t*t+3*t*t*t : (2-t)**3)/6;
  }
  const clamp=k=>Math.min(n-1,Math.max(0,k));
  let sum=0;
  for(let j=Math.floor(z)-1;j<=Math.floor(z)+2;j++)
    for(let i=Math.floor(x)-1;i<=Math.floor(x)+2;i++)
      sum+=basis(i-x)*basis(j-z)*field[clamp(i)+n*clamp(j)];
  return sum;
}

function patch(depth,n=15) {
  const values=Float32Array.from({length:n*n},(_,k)=>depth(k%n,Math.floor(k/n)));
  const beds=new Float32Array(n*n).fill(212.25);
  return shoreGrid(n,.66,1433,-3250,beds,values,new Uint8Array(n*n).fill(1));
}

test('shore coefficients and half steps follow a continuous signed profile at submillimetre precision',()=>{
  const pool=patch((x,z)=>Math.max(-.08,.245-.009*((x-6)**2+(z-8)**2)));
  const mesh=poolMesh(pool), {data,width}=mesh.material.map.image;
  const decoded=Float32Array.from(data,d=>.38*d/255-.08);
  const packed=packVertices(mesh.geometry.attributes);
  assert.equal(width,15);
  assert.equal(pool.n,29);
  assert.equal(pool.step,.33);
  for(let k=0;k<pool.n**2;k++) {
    const x=packed[k*12+8],z=packed[k*12+9];
    assert.equal(x,k%pool.n/2);
    assert.equal(z,Math.floor(k/pool.n)/2);
    assert.ok(Math.abs(cubic(pool.source,width,x,z)-pool.capacities[k])<1e-6);
    assert.ok(Math.abs(cubic(decoded,width,x,z)-pool.capacities[k])<.00076);
  }
  assert.ok(mesh.renderOrder>0 && mesh.material.depthWrite);
});

test('a flooded diagonal or a concave corner never fills an excluded sample',()=>{
  for (const dry of [(x,z)=>x<z,(x,z)=>x===6 && z===6,(x,z)=>x>4 && z<7,x=>x<9 && x%2===0]) {
    const pool=patch((x,z)=>dry(x,z) ? -.08 : .30);
    assert.ok(pool);
    const bytes=poolMesh(pool).material.map.image.data;
    const decoded=Float32Array.from(bytes,d=>.38*d/255-.08);
    for(let z=0;z<15;z++) for(let x=0;x<15;x++){
      const d=pool.capacities[2*(x+z*pool.n)];
      if(dry(x,z)) {
        assert.ok(d<=0);
        assert.ok(cubic(decoded,15,x,z)<=0);
      }
      assert.ok(d<=.300001);
    }
  }
  // A single row wedged between two exclusions cannot collect deep water.
  assert.equal(patch(x=>x===7 ? .30 : -.08),null);
});

test('the retreating shoreline has no slope jump at survey cells or their diagonals',()=>{
  const {source}=patch((x,z)=>Math.max(-.08,.20-.007*((x-8)**2+1.4*(z-8)**2)));
  for(const loss of [0,.03,.095,.16]) {
    const radius=a=>{
      let lo=0,hi=6;
      for(let j=0;j<25;j++) {
        const mid=(lo+hi)/2;
        if(cubic(source,15,8+mid*Math.sin(a),8+mid*Math.cos(a))>loss+.005) lo=mid;
        else hi=mid;
      }
      return lo;
    };
    for(let i=0;i<360;i++) {
      const t=i*Math.PI/180, h=.005;
      assert.ok(Math.abs(radius(t+h)-2*radius(t)+radius(t-h))<.0005);
    }
  }
});
