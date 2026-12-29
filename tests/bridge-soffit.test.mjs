import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { pointOn } from '../js/corridorgeom.js';
import { bridgeDeckHeight, setStreetCity } from '../js/geo.js';
import { LAYER_Y } from '../js/config.js';

const { Raycaster, Vector3, FrontSide } = await import('three');
const { makeMaterials, buildChunkMeshes } = await import('../js/meshes.js');
const { chunkSpec } = await import('../js/chunkspec.js');
const { buildChunkPayload, makeWorkerState } = await import('../js/meshworker.js');
const { decode } = await import('../js/geomcodec.js');
const { SURF } = await import('../js/surfaces.js');
const { landmarkBridge } = await import('../js/landmarks.js');

test('Kyjevská: closed soffit across z=-120 and free lanes below the remote owner', async t => {
  const { city, terrain } = await localWorld(t,['0,-1','0,0'],{x:2392,z:-118});
  const span = city.chunkIndex.get('19,-1').roads.find(r => r.br && r.d && r.n==='Kyjevská');
  assert.equal(span._home,'20,1');
  assert.equal(landmarkBridge(span),false);
  assert.ok(!city.chunkIndex.get(span._home).roads.some(r=>r.n==='Na Okrouhlíku'));
  const mats = {...makeMaterials(),terrain,trees:false,lamps:false,facades:false,hidden:new Set()};
  // Only the brand canvases on unrelated buildings need a DOM.
  mats.brandMat = () => mats.flat;
  for (const lod of ['full','roads']) for (const worker of [false,true]) {
    let group;
    if (worker) {
      const {spec,transfer} = chunkSpec({city,terrain,mats},20,1,lod,null);
      assert.ok(spec.cells['19,-1'] && spec.cells['19,-2']);
      setStreetCity(null);
      try {
        const out = buildChunkPayload(makeWorkerState(),structuredClone(spec,{transfer}));
        const codecMats = Object.fromEntries(Object.keys(out.brands).map(k=>[k,mats.flat]));
        group = decode(out.payload,{...mats,codecMats});
      } finally { setStreetCity(city); }
    } else group = buildChunkMeshes(city,20,1,mats,lod);
    group.updateMatrixWorld(true);
    const m = group.children.find(o=>o.userData.streetEnd!=null);
    assert.equal(m.material.side, FrontSide);
    m.geometry.drawRange.count = m.userData.streetEnd;
    const cast = (x,y,z,dx,dy,dz,max) => new Raycaster(new Vector3(x,y,z),
      new Vector3(dx,dy,dz).normalize(),0,max).intersectObject(m,false)[0];
    const label = lod+' worker='+worker;
    // Rays start below the concrete, with normal back-face culling.
    for (const d of [1.3,4,7.6,7.9,10,15,19,23,26,38,127,128,131]) {
      const s=span._len-d, {x,z,tx,tz}=pointOn(span,s);
      const y=bridgeDeckHeight(span,s,terrain)+LAYER_Y.road;
      for (const off of [-4.18,-3.02,-2,0,2,3.02,4.18]) {
        const hit=cast(x-tz*off,y-1.6,z+tx*off,0,1,0,1.6);
        const where=label+' d='+d+' offset='+off;
        assert.ok(hit && hit.face.normal.y < -.45,where);
        const drop=y-hit.point.y;
        assert.ok(drop>.19 && drop<.58,where+' drop='+drop);
        assert.equal(m.geometry.attributes.surf.getX(hit.face.a),SURF.concrete);
      }
    }
    for (const sign of [-1,1]) for (const off of [-3.6,-2,0,2,3.6]) {
      const {x,z,tx,tz}=pointOn(span,span._len-19.2);
      for (const y of [221.3,222.6,224.8]) {
        assert.ok(!cast(x+off*tx+sign*tz*6,y,z+off*tz-sign*tx*6,-sign*tz,0,sign*tx,12),
          label+' blocked at '+off+' height '+y);
      }
    }
    const {x,z,tx,tz}=pointOn(span,span._len-3);
    assert.ok(!cast(x,222,z,-tx,0,-tz,24),label+' pier in the turning area');
    const bearing=cast(x,223,z,tx,0,tz,3);
    assert.ok(bearing && bearing.distance>1.8,label+' missing ramp bearing');
  }
});
