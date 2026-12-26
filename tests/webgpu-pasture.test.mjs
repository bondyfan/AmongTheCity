import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Pasture } from '../js/webgpu/pasture.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { PendingGround }=await import('../js/webgpu/pending-ground.js');
const { initOrtho }=await import('../js/ortho.js');
const { Grass }=await import('../js/grass.js');

const rect=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const cell=(...green)=>({green,buildings:[],water:[],roads:[],paved:[],rails:[]});
function survey() {
  const map=new Pasture(), city={chunkIndex:new Map()}, pixels=new Uint32Array(256*256);
  let writes=0;
  const textures={normals:{},groveLayer:21,device:{queue:{writeTexture(dst,data,layout,[w,h]){
    const [x,z,layer]=dst.origin;
    assert.equal(layer,20);
    assert.equal(layout.bytesPerRow,w*4);
    for(let i=0;i<h;i++) pixels.set(data.subarray(i*w,(i+1)*w),(z+i)*256+x);
    writes++;
  }}}};
  return {
    cells:city.chunkIndex,
    at:(x,z)=>pixels[(Math.floor(z/7.5)&255)*256+(Math.floor(x/7.5)&255)],
    move(x,z) {
      writes=0;
      map.update(city,{x,z},textures);
      return writes;
    }
  };
}

test('a late parcel continues across a negative tile seam and leaves no alias after a jump',()=>{
  const {cells,at,move}=survey();
  const plot={t:'meadow',o:rect(-120,-4920,240,240)};
  for(const key of ['-1,-40','0,-40','0,-41']) cells.set(key,cell(plot));
  assert.equal(move(-3,-4780),3);
  assert.equal(at(-1,-4801),0);
  cells.set('-1,-41',cell(plot));
  assert.equal(move(-3,-4780),1);
  for(let z=-4780;z>-4900;z-=2.7) {
    assert.equal(move(2,z),0);
    for(const x of [-1,1]) assert.equal(at(x,z),255);
  }
  move(1922,-4890);
  assert.equal(at(1922,-4890),0);
});

test('land uses, holes, linear features and late exclusions override pasture',()=>{
  const {cells,at,move}=survey();
  const c=cell({t:'park',o:rect(0,0,120,120),i:[rect(0,0,15,15)]},
    {t:'farmland',o:rect(15,0,15,120)}, {t:'forest',o:rect(30,0,15,120)});
  c.paved.push({o:rect(45,0,15,120)});
  c.water.push({o:rect(60,0,15,120)});
  c.roads.push({p:[[0,35],[120,35]],w:7});
  c.rails.push({p:[[0,58],[120,58]]});
  c.brooks=[{p:[[0,80],[120,80]]}];
  cells.set('0,0',c);
  cells.set('1,0',cell({t:'grass',o:rect(120,0,300,120)}));
  move(60,60);
  assert.equal(at(20,18),255<<8);
  assert.equal(at(150,18),255<<8);
  for(const [x,z] of [[5,5],[35,18],[50,18],[65,18],[85,35],[85,58],[85,80]])
    assert.equal(at(x,z),0);
  assert.equal(at(95,18),255);
  c.buildings.push({o:rect(75,0,30,30)});
  assert.equal(move(60,60),1);
  assert.equal(at(95,18),0);
  assert.equal(at(115,18),255);
  cells.delete('0,0');
  move(60,60);
  assert.equal(at(115,18),0);
});

test('a temporary floor shares photo UVs, reacts to heights, and retires before the city draws',()=>{
  const pending=new PendingGround(), mat=new T.MeshLambertMaterial();
  const plan=()=>({mat,lx:1,lz:3,S:4});
  const eye={x:125,z:-2};
  let y=200;
  const world={mats:{ortho:{plan}},terrain:{tile:4800,heightAt:()=>y},
    city:{tileAt:(x,z)=>x===0 && z===-1},viewChunks:1,built:new Map([['1,-1',null]])};
  pending.update(world,eye);
  const quad=pending.meshes.get('1,-1');
  assert.equal(pending.meshes.size,2);
  assert.equal(quad.material,mat);
  assert.equal(quad.geometry.attributes.position.getY(0),200);
  assert.equal(quad.geometry.attributes.uv.getX(0),.25);
  assert.equal(quad.geometry.attributes.uv.getY(0),.25);
  assert.equal(world.built.get('1,-1'),null);
  let dropped=0;
  quad.geometry.addEventListener('dispose',()=>dropped++);
  y=220;
  world.terrain._loads=1;
  pending.update(world,eye);
  assert.equal(dropped,1);
  assert.equal(pending.meshes.get('1,-1').geometry.attributes.position.getY(0),220);
  world.built.set('1,-1',new T.Group());
  pending.update(world,eye);
  assert.ok(!pending.meshes.has('1,-1'));
  assert.ok(!pending.meshes.has('1,0'));
  world.mats.ortho=null;
  pending.update(world,eye);
  assert.equal(pending.meshes.size,0);
});

test('a second tier change keeps the displayed coarse photo while both upgrades wait',t=>{
  const loads=[];
  t.mock.method(T.TextureLoader.prototype,'load',(url,loaded)=>{
    const tex=new T.Texture();
    loads.push({tex,loaded});
    return tex;
  });
  const ortho=initOrtho();
  ortho.setFocus(4000,0);
  const far=ortho.plan(0,0);
  assert.equal(far.px,256);
  loads[0].loaded();
  ortho.pump();
  assert.ok(Number.isFinite(far.mat.userData.photoAt));
  ortho.setFocus(1800,0);
  const mid=ortho.plan(0,0);
  assert.equal(mid.px,512);
  loads[1].loaded();
  ortho.pump({stagePhoto:()=>false});
  ortho.setFocus(0,0);
  const near=ortho.plan(0,0);
  assert.equal(near.px,2400);
  assert.equal(near.mat.map,loads[0].tex);
  assert.equal(mid.mat.map,loads[0].tex);
  loads[2].loaded();
  ortho.pump();
  ortho.pump();
  assert.equal(near.mat.map,loads[2].tex);
  assert.equal(near.mat.userData.photoAt,undefined);
});

test('fast grass refills lead each layer separately and return to the car on braking',()=>{
  const grass=new Grass(new T.Scene(),{terrain:{heightAt:()=>217}},{chunkIndex:new Map()});
  const [near,far]=grass.layers;
  grass._px=grass._pz=0;
  grass._travel=grass._vx=50;
  grass._cycle=.8;
  near.latency=.4;
  far.latency=.8;
  grass._start(0,0);
  assert.equal(near.pending.cx,12);
  grass.predict=true;
  grass._start(0,0);
  assert.equal(near.pending.cx,40);
  assert.ok(Math.abs(far.pending.cx-60)<.01);
  grass._time=.8;
  grass._fill(Infinity);
  assert.equal(grass._needRefill,true);
  grass.update(0,0,.05);
  assert.ok((near.pending?.cx ?? near.last.i0*near.spacing+near.radius)<=12);
  grass.setEnabled(false);
});
