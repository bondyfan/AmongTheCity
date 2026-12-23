import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { riverbank } = await import('../js/landmarks-tyn-riverbank.js');
const { panoramaBlock } = await import('../js/old-town-panorama.js');
const { squareDaylight } = await import('../js/landmarks-tyn-daylight.js');
const { climate } = await import('../js/climate.js');

const box = (x,z,w,h) => [[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
function build(height, cover, canopy=0) {
  const cells=new Map([['0,0',cover]]);
  const triangles=[];
  riverbank({
    city:{chunkIndex:cells},
    terrain:{ready:()=>true,heightAt:()=>height},
    canopy:{ready:()=>true,heightAt:()=>canopy},
  }, 0,0, (...args)=>triangles.push(args))(0,0);
  return triangles;
}

test('Old Town river follows banks and islands, not an elevation cutoff', () => {
  const water = [{o:box(0,0,120,120),i:[box(30,30,60,60)]}];
  for (const height of [184,220]) {
    const surface=build(height,{water});
    assert.equal(surface.filter(t=>t[3]===-2).length,24);
    assert.equal(surface.filter(t=>t[3]===-1).length,8);
  }
  assert.ok(build(184,{}).every(t=>t[3]===-1));
});

test('Each distant roof covers the parcel once, with no open seams at the ridge', () => {
  const terrain={ready:()=>true,heightAt:()=>190};
  for(const [w,d,r] of [[5,2,'hipped'],[15,18,'hipped'],[22,6,'flat']]) {
    const o=box(-95620,-6180,w,d);
    for (const outline of [o,[...o].reverse()]) {
      let area=0;
      const edges=new Map();
      panoramaBlock({o:outline,h:18,r,rh:7},terrain,(a,b,c,tone)=>{
        if(tone<1)return;
        const signed=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
        assert.ok(signed>0);
        area+=signed/2;
        for(const [p,q] of [[a,b],[b,c],[c,a]]) {
          assert.ok(p[0]>=0 && p[0]<=w && p[2]>=0 && p[2]<=d);
          const key=[p.join(),q.join()].sort().join('|');
          edges.set(key,(edges.get(key)??0)+1);
        }
      });
      assert.ok(Math.abs(area-w*d)<1e-6);
      assert.deepEqual([...edges.values()].sort(),
        r==='flat' ? [1,1,1,1,2] : [1,1,1,1,2,2,2,2,2,2,2]);
    }
  }
});

test('Survey relief stays inside green parcels, with reproducible trails and no live trees', () => {
  const cell={green:[{o:box(0,0,60,120),t:'park'}],
    roads:[{t:'footway',w:2,p:[[5,10],[45,60]]}]};
  const surface=build(214,cell,12);
  assert.deepEqual(surface,build(214,cell,12));
  assert.ok(surface.some(t=>t[3]===-6));
  const high = surface.filter(t=>t[3]<-4 && t[3]>-5);
  assert.ok(high.length>0);
  for(const [a,b,c] of high) for (const [x,y,z,nx,ny,nz] of [a,b,c]) {
    assert.ok(x<66 && y<=226 && Number.isFinite(z));
    assert.ok([nx,ny,nz].every(n=>Number.isFinite(n) && Math.abs(n)<=1));
    if(y===226)assert.deepEqual([nx,ny,nz],[0,1,0]);
  }
  assert.ok(!build(214,{},12).some(t=>t[3]<-4));
  assert.ok(!build(214,cell,0).some(t=>t[3]<-4 && t[3]>-5));
});

test('A diagonal street keeps contrast until the distant panorama takes over', () => {
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog(0xdddddd,418.176,633.6);
  scene.add(new THREE.DirectionalLight(0xffffff,3),new THREE.HemisphereLight());
  const run=squareDaylight(scene), dir=new THREE.Vector3(), saved=climate.fog;
  try {
    climate.fog=1;
    run(0,1,dir);
    assert.equal(scene.fog.near,418.176);
    climate.fog=0;
    run(0,1,dir);
    assert.ok(scene.fog.near>540 && scene.fog.near<scene.fog.far);
    assert.equal(scene.fog.far,633.6);
  } finally { climate.fog=saved; }
});
