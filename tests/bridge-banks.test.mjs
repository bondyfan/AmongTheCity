import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { pointOn } from '../js/corridorgeom.js';
import { setStreetCity } from '../js/geo.js';
import { deckY } from '../js/mwplan.js';
import { edgeNear, roadCorr } from '../js/batter.js';

const { Raycaster, Vector3, Scene, Mesh, Group, BufferGeometry, Float32BufferAttribute } = await import('three');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { SURF } = await import('../js/surfaces.js');
const { chunkSpec } = await import('../js/chunkspec.js');
const { makeWorkerState, buildChunkPayload } = await import('../js/meshworker.js');
const { decode } = await import('../js/geomcodec.js');
const { Grass } = await import('../js/grass.js');
const { fitBridgeBanks } = await import('../js/bridge-banks.js');

function roadMesh(city, terrain, mats, key, worker) {
  const [cx,cz] = key.split(',').map(Number);
  let group;
  if (worker) {
    const {spec,transfer} = chunkSpec({city,terrain,mats},cx,cz,'roads',null);
    setStreetCity(null);
    try {
      const out = buildChunkPayload(makeWorkerState(),structuredClone(spec,{transfer}));
      const codecMats = Object.fromEntries(Object.keys(out.brands).map(k=>[k,mats.flat]));
      group = decode(out.payload,{...mats,codecMats});
    } finally { setStreetCity(city); }
  } else group = buildChunkMeshes(city,cx,cz,mats,'roads');
  group.updateMatrixWorld(true);
  const mesh = group.children.find(m=>m.userData.streetEnd!=null);
  mesh.geometry.drawRange.count = mesh.userData.streetEnd;
  return mesh;
}

test('Sedlice: both banks and the motorway ramp meet the deck across chunk boundaries', async t=>{
  const {city, terrain} = await localWorld(t,['-1,-3'],{x:-815,z:-13748});
  const mats = {...makeMaterials(),terrain,trees:false,lamps:false,facades:false,hidden:new Set()};
  mats.brandMat = () => mats.flat;
  for (const [start,end] of [[-910.4,0],[-910.4,1],[-1159.7,0]]) {
    const span = city.roads.find(r=>r.br && r.d && r.p[0][0]===start);
    const {road,at} = end ? span._ap1 : span._ap0;
    const s = end ? span._len : 0;
    const {x,z,tx,tz} = pointOn(span,s);
    const y = deckY(span,s,x,z,terrain);
    const intoBank = new Vector3(tx,0,tz).multiplyScalar(end ? 1 : -1);
    for (const worker of [false,true]) {
      const mesh = roadMesh(city,terrain,mats,road._home,worker);
      // Cast from the span just below the road, including the two grass
      // wings outside the slab. The approach must stop at the joining plane.
      for (const off of [0,span.w/2-.08,span.w/2+.24]) for (const sign of [-1,1]) {
        const origin = new Vector3(x+sign*tz*off,y-.36,z-sign*tx*off).sub(intoBank);
        const hit = new Raycaster(origin,intoBank,0,1.1).intersectObject(mesh,false)[0];
        const label = road._home+' offset='+sign*off+' worker='+worker;
        assert.ok(hit && Math.abs(hit.distance-1)<.025,label+' distance='+hit?.distance);
        assert.equal(mesh.geometry.attributes.surf.getX(hit.face.a),SURF.concrete,label);
      }
    }

    // A lower way clipping a corner of the bank must veto the return.
    const [a,b] = at===0 ? road.p.slice(0,2) : road.p.slice(-2).reverse();
    const q = [a,[a[0]+(b[0]-a[0])*.25,a[1]+(b[1]-a[1])*.25]];
    if (road.p[0]!==a) q.reverse();
    const X=x+tz*span.w/2, Z=z-tx*span.w/2;
    const crossing = {t:'service',w:2,p:[[X,Z],[X+tx,Z+tz]]};
    const entries = edgeNear(city,road);
    const fit = () => {
      let triangles = 0;
      const sink = {at(){},triFacing(){triangles++}};
      fitBridgeBanks(sink,city,road,{q,per:[]},[y,y],road.w/2,terrain,entries);
      return triangles;
    };
    assert.ok(fit()>0);
    entries.push(roadCorr(crossing,[X-1,Z-1,X+1,Z+1]));
    assert.equal(fit(),0);
  }
});

test('wide grass clumps follow a sloping approach owned by another chunk', ()=>{
  const height = (x,z)=>225+.12*(x-25)+.38*(z-42);
  const road = {t:'tertiary',w:6,d:1,p:[[20,40],[160,40]],_abut:[0],_home:'1,0'};
  const cell = {roads:[road],rails:[],buildings:[],green:[],paved:[],water:[],trees:[]};
  const city = {chunkIndex:new Map([['0,0',cell]])};
  const geo = new BufferGeometry();
  const points = [[18,42],[18,56],[40,42],[40,56]];
  geo.setAttribute('position',new Float32BufferAttribute(points.flatMap(([x,z])=>[x,height(x,z),z]),3));
  geo.setAttribute('surf',new Float32BufferAttribute(points.map(()=>SURF.meadow),1));
  geo.setIndex([0,1,2,2,1,3]);
  const built = new Map([['1,0',new Group()]]);
  // This approach is too far into the neighbouring cell to be in the
  // local road mask, but its bank still reaches the local grass.
  const next = {...road,p:[[20,137],[70,137]],_home:'0,1'};
  city.chunkIndex.set('0,1',{...cell,roads:[next]});
  const bank = new Group().add(new Mesh(geo));
  bank.position.z = 68;
  built.set('0,1',bank);
  const ribbons = new Map([['1,0',new Group().add(new Mesh(geo))]]);
  const grass = new Grass(new Scene(),{built,_farRibbons:ribbons,terrain:{heightAt:()=>225,ready:()=>true}},city);
  grass.mask._build('0,0');
  const edge = {};
  assert.ok(grass.mask.heightAt(25,46,false,edge)>0);
  assert.ok(Math.abs(edge.floor-height(25,46))<.001);
  // The toe of the bank is outside the road's own cut.
  assert.ok(grass.mask.heightAt(36,54,false,edge)>0);
  assert.ok(Math.abs(edge.floor-height(36,54))<.001);
  assert.ok(Math.abs(edge.gradeZ-.38)<.001);
  assert.ok(grass.mask.heightAt(25,119,false,edge)>0);
  assert.ok(Math.abs(edge.floor-height(25,51))<.001);
  assert.equal(grass.mask.heightAt(25,40),0);
  grass.mask.heightAt(70,46,false,edge);
  assert.ok(Number.isNaN(edge.floor) && !edge.gradeX && !edge.gradeZ);
  grass._start(25,46);
  grass._fill(Infinity);
  for (const layer of grass.layers) {
    const m = layer.mesh.instanceMatrix.array;
    const p = layer.mesh.geometry.attributes.position;
    let seen = 0;
    for (let k=0;k<layer.full*16;k+=16) {
      const x=m[k+12], z=m[k+14];
      if (x<22 || x>30 || z<44 || z>51) continue;
      for (let j=0; j<p.count; j++) {
        if (p.getY(j)>0) continue;
        const u=p.getX(j), v=p.getZ(j);
        const h=height(x+m[k]*u+m[k+8]*v,z+m[k+2]*u+m[k+10]*v);
        const root=m[k+13]+m[k+1]*u+m[k+9]*v;
        assert.ok(root<=h && h-root<.01,layer.name+' root off slope');
        assert.ok(Math.abs(root-m[k+13])<.04+m[k+5],layer.name+' oversized tuft');
      }
      seen++;
    }
    assert.ok(seen>5,layer.name);
  }
  assert.equal(grass.mask.yards.changed(),false);
  built.set('1,0',ribbons.get('1,0'));
  ribbons.clear();
  assert.equal(grass.mask.yards.changed(),true);
  grass.mask.yards.seen.clear();
  assert.ok(grass.mask.heightAt(25,46,false,edge)>0);
  assert.ok(Math.abs(edge.floor-height(25,46))<.001);
  grass.setEnabled(false);
});
