import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { orthoQuad } = await import('../js/ortho.js');
const { pavingBed } = await import('../js/paving-bed.js');
const { CHUNK, LAYER_Y } = await import('../js/config.js');
const { SURF } = await import('../js/surfaces.js');

// Like Palackého, a narrow diagonal lawn cuts through a paved network.
// Probe both sides between the mapped paths. A raster hole under the lawn
// exposes the lower, differently coloured bed for part of each 2 m step.
for (const photo of [false, true]) test('vector lawn meets paving continuously, ortho=' + photo, () => {
  const green = [{ t:'grass', _home:'0,0', _id:1, o:[[10,25],[110,65],[110,69],[10,29]] }];
  const roads = [];
  for (let x=10; x<=110; x+=10) roads.push({ t:'footway', s:'paving', w:1.8, d:0,
    _id:roads.length+2, _home:'0,0', p:[[x,10],[x,100]] });
  const cell = { green, roads, rails:[], trees:[], paved:[], buildings:[], water:[] };
  const city = { chunkIndex:new Map([['0,0',cell]]), tile:4800 };
  const mats = makeMaterials();
  mats.trees = mats.facades = false;
  mats.terrain = { heightAt:()=>220, res:20, ready:()=>true };
  mats.ortho = photo ? { orthoGroundMesh:(x,z) =>
    orthoQuad(x,z,{lx:0,lz:0,S:4},mats.terrain,new THREE.MeshLambertMaterial()) } : null;
  const group = buildChunkMeshes(city,0,0,mats,'full');
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  for (let x=23; x<100; x+=10) {
    for (const dz of [-.12,.12,3.88,4.12]) {
      ray.ray.origin.set(x,221,21+.4*x+dz);
      const h = ray.intersectObject(group,true)[0];
      const lawn = dz>0 && dz<4;
      assert.equal(h.object.geometry.attributes.surf?.getX(h.face.a), lawn ? SURF.grass : SURF.paving);
      assert.ok(Math.abs(h.point.y - 220 - (lawn ? LAYER_Y.green : LAYER_Y.inferred)) < .001);
    }
  }
});

test('a rounded paving corner follows the sloped bed without subdividing the whole square', () => {
  const base = new THREE.PlaneGeometry(CHUNK,CHUNK,30,30);
  base.rotateX(-Math.PI/2);
  const p = base.attributes.position;
  for (let i=0; i<p.count; i++) p.setY(i, .05*p.getX(i) - .08*p.getZ(i));
  const out=[], patches=[{rect:{x0:40,z0:40,x1:120,z1:120},layer:SURF.paving,out}];
  for (const _ of pavingBed(base,60,60,0,0,patches)) {}
  const arc=new Set();
  let interior=0;
  for (let i=0; i<out.length; i+=3) {
    const x=out[i], z=out[i+2];
    assert.ok(Math.abs(out[i+1] - LAYER_Y.inferred - .05*(x-60) + .08*(z-60))<1e-5);
    if (x>40.01 && x<43.99 && z>40.01 && z<43.99 && (!Number.isInteger(x) || !Number.isInteger(z)))
      arc.add(x.toFixed(3)+','+z.toFixed(3));
    if (x>60 && z>60) {
      assert.equal(x%4,0);
      assert.equal(z%4,0);
      interior++;
    }
  }
  assert.ok(interior>0);
  assert.ok(arc.size>=5,'too few samples around the corner: '+arc.size);
});

test('inferred materials share a diagonal contour on the original bed across chunks', () => {
  const base = new THREE.PlaneGeometry(CHUNK,CHUNK,30,30);
  base.rotateX(-Math.PI/2);
  const p = base.attributes.position;
  const seams = [];
  for (const ox of [-60,60]) {
    for (let i=0; i<p.count; i++) p.setY(i, .02*(p.getX(i)+ox) + .03*p.getZ(i));
    const patches = [], left = [], right = [];
    for (let z=0; z<120; z+=4) {
      const cut = Math.max(ox-60, Math.min(ox+60, 2*(z-60)+4));
      if (cut > ox-60) patches.push({rect:{x0:ox-60,x1:cut,z0:z,z1:z+4},layer:SURF.paving,out:left});
      if (cut < ox+60) patches.push({rect:{x0:cut,x1:ox+60,z0:z,z1:z+4},layer:SURF.asphalt,out:right});
    }
    for (const _ of pavingBed(base,ox,60,ox-60,0,patches)) {}
    seams.push(Math.min(...left.filter((v,i)=>i%3===2 && left[i-2]===0)));
    let area = 0;
    for (const out of [left,right]) {
      assert.ok(out.some((x,i)=>i%3===0 && Math.abs(x-Math.round(x/4)*4)>.1), 'still following the 4 m raster');
      for (let i=0; i<out.length; i+=3) {
        const x=out[i], y=out[i+1], z=out[i+2];
        assert.ok(x>=ox-60 && x<=ox+60);
        assert.ok(Math.abs(y-LAYER_Y.inferred-.02*x-.03*(z-60))<1e-5);
        if (i%9===0) area += ((out[i+5]-z)*(out[i+6]-x)-(out[i+3]-x)*(out[i+8]-z))/2;
      }
    }
    assert.ok(Math.abs(area-CHUNK*CHUNK)<1e-6);
  }
  assert.ok(Math.abs(seams[0]-seams[1])<.001, 'material boundary moved across the chunk edge ' + seams);
});
