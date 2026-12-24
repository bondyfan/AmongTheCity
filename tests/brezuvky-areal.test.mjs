import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { resolve, worldXZ, Y } from '../js/brezuvky/site.js';
import { COURT, STABLE, SHED, WATER, courtXZ } from '../js/brezuvky/areal/stamps.js';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {makeAreal}=await import('../js/brezuvky/areal.js');
const THREE=await import('three');
const { Terrain }=await import('../js/terrain.js');
const { WALK, INTERIOR }=await import('../js/config.js');
const terrain=new Terrain();
const tile=readFileSync(new URL('../public/data/regions/cz/terrain/29_20.atg',import.meta.url));
terrain.grids.set('29,20',heightsFromBytes(gunzipSync(tile),terrain.n));
const ground=(x,z)=>terrain.heightAt(...worldXZ(x,z))-Y;
const group=new THREE.Group();
const api=makeAreal({THREE,group,ground,width:34,depth:10.9,height:3.15});
const height=(x,z)=>api.floorY({x,z})??ground(x,z);
const hit=(x,z,y=height(x,z))=>resolve({x,z},WALK.radius,y+INTERIOR.stepUp-.06,y+INTERIOR.headroom,api.solids);
function walk(route) {
  let prev=height(...route[0]);
  for(let i=1;i<route.length;i++) {
    const [x0,z0]=route[i-1],[x1,z1]=route[i];
    const n=Math.ceil(Math.hypot(x1-x0,z1-z0)/.1);
    for(let j=0;j<=n;j++) {
      const x=x0+(x1-x0)*j/n, z=z0+(z1-z0)*j/n, y=height(x,z);
      assert.ok(Math.abs(y-prev)<INTERIOR.stepUp,'step at '+[x,z,prev,y]);
      assert.ok(!hit(x,z,prev),'blocked at '+[x,z,prev]);
      prev=y;
    }
  }
}

test('terrain stamps reach the local floor under each structure',()=>{
  for(const [x,z,floor] of [[...courtXZ(0,0),COURT],[...courtXZ(-8,17),COURT],
    [107.8,1,STABLE],[119,-11,STABLE],[111,-22,SHED]]) {
    assert.equal(height(x,z),floor);
    assert.ok(Math.abs(ground(x,z)-floor+.075)<.001);
  }
  assert.ok(ground(11,-38)<WATER-1);
  assert.equal(api.floorY({x:0,z:0}),null);
});

test('parking, bridge, pond perimeter and both gates, with solid banks, net and fence',()=>{
  walk([[-5.8,-22],[0,-21.5],[9,-21.3],[17.15,-23],[17.15,-30.1],[20.7,-33],
    [21,-43],[18,-51.8],[10,-56.5],[2.5,-57],[.7,-47],[.4,-32],[0,-21.5]]);
  walk([[2.5,-57],[3.1,-66],courtXZ(-6,17.74),courtXZ(-6,13),
    courtXZ(0,6),courtXZ(-7,2.25),courtXZ(-10.2,2.25)]);
  for(let z=-31;z<=-24.5;z+=.1)
    assert.ok(Math.abs(height(17.15,z)-height(17.15,z+.1))<.17,'bridge landing '+z);
  assert.ok(hit(10,-38,1.8));
  assert.ok(hit(16.21,-27.72));
  assert.ok(hit(...courtXZ(0,0)));
  assert.ok(hit(...courtXZ(8.92,-7)));
  assert.ok(hit(...courtXZ(0,-17.35)));
});

test('uphill track, club, room, feed store and all paired stalls',()=>{
  walk([[17.15,-23],[26,-21],[55,-30],[62,-42],[100,-8],[106,-5],[107.76,-.35],
    [107.76,2.4],[110,2.4],[110,1.8],[114.2,1.8]]);
  walk([[100,-8],[105,-15],[111,-20.9],[111,-22.2]]);
  for(const z of [-10.3,-6.24,-2.18]) {
    for(const s of [-1,1]) walk([[106,-5],[111,-5],[111,z],[114,z],[115.3,z],
      [115.35,z+s*.82],[119,z+s*.82]]);
    assert.ok(hit(117,z));
  }
  assert.ok(hit(111.94,.63));
  assert.ok(hit(108,4.74));
});

test('batched, finite geometry, day/night and complete resource cleanup',()=>{
  const meshes=group.children[0].children;
  assert.ok(meshes.length>0 && meshes.length<32);
  let count=0;
  const pending=new Set();
  function track(resource) {
    pending.add(resource);
    resource.addEventListener('dispose',()=>pending.delete(resource));
  }
  for(const mesh of meshes) {
    const {geometry,material}=mesh;
    for(const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
    count+=geometry.index.count/3;
    track(geometry);
    track(material);
    if(material.map) track(material.map);
    if(mesh.isInstancedMesh) track(mesh);
    if(mesh.customDepthMaterial) track(mesh.customDepthMaterial);
  }
  const lamp=meshes.find(mesh=>mesh.name==='Kurt / lamp');
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  lamp.material.onBeforeCompile(shader);
  assert.ok(count<110000,'triangles '+count);
  for(const b of api.solids) assert.ok(b.x1>b.x0 && b.y1>b.y0 && b.z1>b.z0);
  api.update(.016,{x:10,z:-35},0);
  assert.equal(shader.uniforms.uSite.value.y,0);
  api.update(.016,{x:10,z:-35},1);
  assert.equal(shader.uniforms.uSite.value.y,1);
  api.dispose();
  assert.equal(group.children.length,0);
  assert.equal(pending.size,0);
});
