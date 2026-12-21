import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { setStreetCity, chunkKey, polylineLength, railGradeY } = await import('../js/geo.js');
const { tramGround } = await import('../js/tramground.js');
const { TramGear } = await import('../js/tramgear.js');
const { TRAM_BODY, TRACK_HALF, RUNNING_Y, AXLE_OFFSET, WHEEL_R, WIRE_H } = await import('../js/trambody.js');
const { buildTramLine, pathAtExt } = await import('../js/tramlines.js');
const { SURF } = await import('../js/surfaces.js');
const { sectionGeometry, SECTION_TYPES } = await import('../js/trammesh.js');
const { CHUNK, LAYER_Y } = await import('../js/config.js');

function fixture(turnout, x=-95749) {
  const z = -5290, key = chunkKey(x,z);
  const runs = [[[x-8,z],[x+10,z]]];
  if (turnout) runs.push([[x+10,z],[x+15,z+1]],[[x+15,z-1],[x+10,z]]);
  const rails = runs.map((p,i)=>({t:'tram',p,_id:i+1,_len:polylineLength(p),_home:key}));
  const cell = {rails,roads:[],buildings:[],trees:[],water:[],green:[],paved:[],furniture:[],
    signs:[],crossings:[],calming:[],barriers:[],power:[]};
  const city = {chunkIndex:new Map([[key,cell]]),tile:4800,pois:[],waterways:[],signals:[],roads:[]};
  const terrain = {res:20,tile:4800,missed:false,_loads:1,ready:()=>true,heightAt:a=>194+.025*(a-x)};
  setStreetCity(city);
  const mats = Object.assign(makeMaterials(),{terrain,trees:false,lamps:false,facades:false,
    canopy:null,ground:null,ortho:null,hidden:new Set(),tramMasts:false});
  const group = buildChunkMeshes(city,Math.floor(x/CHUNK),Math.floor(z/CHUNK),mats,'full');
  group.updateMatrixWorld(true);
  const mesh = group.children.find(m=>m.isMesh && m.material===mats.flat);
  const ground = tramGround(city,terrain);
  const ray = new THREE.Raycaster();
  function sample(dx,dz,wire=false) {
    const y = ground.groundY(x+dx,z);
    ray.set(new THREE.Vector3(x+dx,y+(wire?4:.3),z+dz),new THREE.Vector3(0,wire?1:-1,0));
    const hit = ray.intersectObject(mesh,false)[0];
    assert.ok(hit,'missing mesh contact');
    const attr = mesh.geometry.attributes;
    return {h:hit.point.y-y,surface:attr.surf.getX(hit.face.a),y,grade:railGradeY(rails[0],dx+8,terrain)};
  }
  return sample;
}

test('Prague: both treads, recessed inner grooves and wire agree with the graded mesh',()=>{
  const sample = fixture(false);
  for (const dx of [-5.7,-.32,1.52,6.27]) {
    const panel = sample(dx,0);
    assert.ok(Math.abs(panel.h)<.001);
    for(const side of [-1,1]) {
      const rail = sample(dx,side*TRACK_HALF);
      assert.equal(rail.surface,SURF.paint);
      assert.ok(Math.abs(rail.h-RUNNING_Y)<.001);
      const groove = sample(dx,side*(TRACK_HALF-.059));
      assert.ok(groove.h<-.012 && groove.h>-.016);
      assert.ok(sample(dx,side*(TRACK_HALF+.059)).h>=-.001);
    }
    assert.ok(Math.abs(sample(dx,0,true).h-WIRE_H)<.002);
  }
  // The cut and fill smooths the original terrain. Compare the panel to
  // the finished grade at a mesh station on the 18 m run (5 intervals).
  const station = sample(-.8,0);
  assert.ok(Math.abs(station.y-station.grade-LAYER_Y.road-.03)<.001);
});

test('one switch plate at the common approach, none on plain track or outside Prague',()=>{
  const fork = fixture(true), plain = fixture(false), outside = fixture(true,100);
  assert.equal(fork(9.34,0).surface,SURF.paint);
  assert.notEqual(plain(9.34,0).surface,SURF.paint);
  assert.equal(outside(9.34,0).surface,SURF.concrete);
  assert.ok(Math.abs(outside(0,TRACK_HALF).h-.004)<.001);
});

test('running gear follows each axle and the overhead line through Prague curves',()=>{
  const material = new THREE.MeshStandardMaterial(), scene = new THREE.Scene();
  const gear = new TramGear(scene,material,1), m = new THREE.Matrix4(), p = new THREE.Vector3();
  const height = (_,arc)=>190+Math.sin(arc*.12)*.38;
  const near = (a,b) => assert.ok(Math.abs(a-b)<.005,a+' vs '+b);
  for(const [file,id,body,start] of [['-20_-1',7109654,'T3',3980],['-19_-1',7043670,'15T',10610]]) {
    const data = JSON.parse(readFileSync(new URL('../public/data/routes/'+file+'.json',import.meta.url)));
    const line = buildTramLine(data,data.routes.find(r=>r.id===id)), B = TRAM_BODY[body];
    for(let s=start; s<=start+42; s+=.5) {
      gear.begin();
      for (const b of B.bogies) gear.bogie(line,s-b,height);
      assert.equal(gear.axles.count,B.bogies.length*2);
      let i=0;
      for(const b of B.bogies) for(const j of [-1,1]){
        const d = s-b+j*AXLE_OFFSET, at = pathAtExt(line.P,d,{});
        gear.axles.getMatrixAt(i++,m);
        for(const side of [-1,1]) {
          p.set(side*TRACK_HALF,-WHEEL_R,0).applyMatrix4(m);
          near(p.x,at.x-side*TRACK_HALF*at.dz);
          near(p.z,at.z+side*TRACK_HALF*at.dx);
          near(p.y,height(line,d)+RUNNING_Y);
        }
      }
      const a=s-B.pantograph.at, top=pathAtExt(line.P,a,{});
      const section=new THREE.Matrix4().makeRotationY(.46).setPosition(top.x+.54,height(line,a)-.12,top.z-.14);
      gear.collector(body,section,line,s,height);
      (body==='T3'?gear.classic:gear.modern).getMatrixAt(0,m);
      p.set(0,1,0).applyMatrix4(m);
      near(p.x,top.x); near(p.z,top.z); near(p.y,height(line,a)+WIRE_H);
      gear.end(false);
      assert.ok(gear.pools.every(pool=>pool.count===0));
    }
  }
  gear.dispose(); material.dispose();
  assert.equal(scene.children.length,0);
});

test('a rounded trip point uses the right rail at a crossing in either direction',()=>{
  const x=-95749, z=-5290;
  const rails = [
    {t:'tram',p:[[x,z-10],[x,z+10]]},
    {t:'tram',p:[[x-10,z],[x+10,z]]},
  ];
  const ground = tramGround({chunkIndex:new Map([[chunkKey(x,z),{rails}]])},null);
  for (const dir of [-1,1]) {
    const raw = {x:x+.01,z:z+.12,dx:dir,dz:0}, contact = {...raw};
    ground.groundY(raw.x,raw.z,contact);
    assert.equal(contact.x,raw.x);
    assert.equal(contact.z,z);
    assert.equal(contact.dx,dir);
    assert.equal(Math.abs(contact.dz),0);
    const far = {...raw,z:z+.8}, copy = {...far};
    ground.groundY(far.x,far.z,far);
    assert.deepEqual(far,copy);
  }
});

test('both 15T lamp strips face away from the cab on the nose and tail',()=>{
  for (const [type,dir] of [['A',-1],['C',1]]) {
    const g=sectionGeometry(type), {position,normal}=g.attributes;
    const {start,count}=g.groups.find(group=>group.materialIndex===2);
    const sides = new Set();
    for (let i=start;i<start+count;i++) {
      if (position.getY(i)>.63) continue;
      assert.ok(normal.getZ(i)*dir>.99);
      sides.add(Math.sign(position.getX(i)));
    }
    assert.deepEqual(sides,new Set([-1,1]));
    g.dispose();
  }
});

test('near sections have finite geometry and contiguous material groups',()=>{
  for (const type of SECTION_TYPES) {
    const g=sectionGeometry(type);
    const a=g.attributes;
    assert.ok(a.position.array.every(Number.isFinite));
    assert.ok(a.normal.array.every(Number.isFinite));
    assert.equal(a.position.count,a.color.count);
    let offset=0;
    for(const group of g.groups) { assert.equal(group.start,offset); offset+=group.count; }
    assert.equal(offset,a.position.count);
    g.dispose();
  }
});
