import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { meadowAt, PASTURE, FIELD, parcelHeight } from '../js/meadow.js';
import { hasMeadowBed, uploadMeadowBed } from '../js/meadow-bed.js';
import { GrassMask, _test } from '../js/grassmask.js';
import { pointInPolygon } from '../js/geo.js';
import * as T from '../libs/three.module.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Grass }=await import('../js/grass.js');
const { grassAtlas }=await import('../js/grass-blades.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const rect=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const meadow={t:'meadow',o:rect(0,0,120,120)};
const cell=extra=>({roads:[],rails:[],buildings:[],water:[],paved:[],green:[meadow],...extra});
const city=extra=>({chunkIndex:new Map([['0,0',cell(extra)]])});
const settings={preset:'ultra'};
function fixture(extra) {
  const g=new Grass(new T.Scene(),{terrain:{heightAt:()=>216,ready:()=>true}},city(extra));
  g.setQuality(settings);
  return g;
}
function fill(g,x=60,z=60) {
  g._start(x,z);
  g._fill(Infinity);
  g.follow({x,z,y:218},.016);
}

test('map tags override shape, including adjacent fields and meadows in the Pardubice packs',()=>{
  const area=rect(0,0,240,190);
  for(const [t,h] of [['meadow',PASTURE],['grassland',PASTURE],['grass',FIELD],['village_green',17]])
    assert.equal(parcelHeight({o:area,t},PASTURE),h);
  const m=new GrassMask(city({green:[
    {o:rect(0,0,40,120),t:'grassland'}, {o:rect(40,0,40,120),t:'farmland'},
    {o:rect(80,0,40,120),t:'park'}
  ]}));
  m.ultra=true;m._build('0,0');
  assert.deepEqual([20,60,100].map(x=>m.heightAt(x,35)),[PASTURE,FIELD,_test.MOWN]);
  for(const [key,x,z,h] of [['0_0',2355,1161,PASTURE],['0_-1',1921,-3987,FIELD]]) {
    const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+key+'.atc',import.meta.url))));
    const green=data.green.filter(g=>pointInPolygon(x,z,g.o));
    assert.ok(green.length);
    const id=Math.floor(x/120)+','+Math.floor(z/120);
    const mask=new GrassMask({chunkIndex:new Map([[id,cell({green})]])});
    mask.ultra=true;mask._build(id);
    assert.equal(mask.heightAt(x,z),h);
  }
});

test('different swaths, lodging, species and seed clusters persist in world coordinates',()=>{
  const result={}, counts=[0,0,0,0,0], edge={distance:Infinity};
  let short=0,tall=0,laid=0,neighbours=0;
  for(let i=-105;i<108;i++) for(let j=0;j<90;j++) {
    const x=i*.8,z=j*.8, u=(i+105)%17/17, v=j%23/23;
    meadowAt(result,x,z,PASTURE,edge,true,u,v);
    short+=result.height<.19;
    tall+=result.height>.55;
    laid+=result.lean>.18;
    counts[result.plant]++;
    if(result.plant>=2) {
      const near={};
      meadowAt(near,x+.32,z,PASTURE,edge,true,u,v);
      neighbours+=near.plant===result.plant;
    }
    meadowAt(result,x,z,FIELD,edge,true,u,v);
    assert.ok(!result.plant && result.height<.4);
  }
  assert.ok(short>100 && tall>100 && laid>100);
  assert.ok(counts.every(n=>n>80));
  assert.ok(neighbours>counts.slice(2).reduce((a,b)=>a+b)*.65);
});

test('edge planting respects bus stops, platforms, doors, neighbouring rail and road corridors',()=>{
  const c=city({
    pois:[{t:'bus_stop',p:[35,30]}],
    roads:[{t:'footway',w:2,p:[[0,60],[120,60]]}],
    buildings:[{o:rect(62,23,11,12)}],
    paved:[{t:'platform',o:rect(11,14,9,38)}],
  });
  c.chunkIndex.set('1,0',cell({roads:[{t:'unclassified',w:8,p:[[121,0],[121,120]]}]}));
  c.chunkIndex.set('0,1',cell({rails:[{p:[[0,121],[120,121]]}]}));
  c.chunkIndex.set('-1,0',cell({green:[{o:rect(-90,0,89,120),t:'wood'}]}));
  const mask=new GrassMask(c);
  mask.ultra=true;mask._build('0,0');
  for(const [x,z] of [[35,30],[36,31],[15,19],[70,24],[55,60],[118,71],[35,119]])
    assert.equal(mask.heightAt(x,z,true,{}),0);
  const edge={};
  assert.equal(mask.heightAt(2,34,false,edge),PASTURE);
  assert.ok(edge.forest);
  assert.equal(mask.heightAt(116.9,71,false,edge),PASTURE);
  assert.ok(Math.abs(edge.distance-.1)<1e-5 && !edge.forest);
});

test('no stalks appear over a road, and a cached replant matches a fresh ring including the reserve',()=>{
  const roads=[{t:'unclassified',w:7,p:[[0,55],[120,65]]}];
  const g=fixture({roads}),fresh=fixture({roads});
  fill(g);
  g._start(73,60);g._fill(Infinity);
  fill(fresh,73,60);
  for (const [i,group] of g.plants.groups.entries()) {
    const ref=fresh.plants.groups[i], a=group.mesh.instanceMatrix.array;
    assert.equal(ref.full,group.full);
    assert.equal(ref.inner,group.inner);
    assert.ok(group.full<group.cap);
    assert.deepEqual(a.subarray(0,16*group.full),ref.mesh.instanceMatrix.array.subarray(0,16*group.full));
    for(let k=0;k<group.full;k++) {
      const x=a[16*k+12],z=a[16*k+14];
      assert.ok(Math.abs(z-55-x/12)>4.1);
    }
  }
  g.setEnabled(false); fresh.setEnabled(false);
});

test('Ultra to high, custom, winter, flight and grass off release all added draws, even mid-fill',()=>{
  const g=fixture();
  const eye={x:60,y:218,z:60};
  fill(g);
  assert.equal(g.scene.children.length,6);
  assert.notEqual(g.layers[0].mat.map,grassAtlas());
  const canopy=g.plants;
  for(let n=0;n<40;n++) g.follow(eye,.016,{preset:'custom',customBase:'ultra'});
  assert.equal(g.plants,canopy);
  assert.equal(g.layers[0].mesh.instanceMatrix.version,1);
  assert.ok(g.plants.groups[0].full>0);
  g.follow({...eye,y:420},.016,settings);
  assert.ok(g.scene.children.every(m=>!m.visible));
  g.follow(eye,.016,settings);
  assert.ok(g.scene.children.every(m=>m.visible));
  g._start(76,60);
  g.setQuality({preset:'custom',customBase:'high'});
  assert.equal(g.scene.children.length,0);
  assert.ok(!g.layers.some(l=>l.pending));
  fill(g);
  assert.equal(g.scene.children.length,2);
  assert.equal(g.layers[0].mat.map,grassAtlas());
  g.setQuality({...settings,groundDetail:false});
  fill(g);
  assert.equal(g.scene.children.length,2);
  g.setQuality(settings);
  fill(g);
  assert.equal(g.scene.children.length,6);
  g.follow(eye,.016,settings,true);
  assert.equal(g.scene.children.length,0);
  g.follow(eye,.016,{...settings,grass:false});
  assert.equal(g.scene.children.length,0);
  g.follow(eye,.016,settings);
  g._fill(Infinity);
  assert.equal(g.scene.children.length,6);
  g.setEnabled(false);
});

test('WebGPU retains material modes and geometry fits the same WebGL grass shader without UVs',()=>{
  const g=fixture();
  fill(g);
  const draws=new SceneDraws();
  for(const {mesh,mat} of [...g.layers,...g.plants.groups]){
    draws.count=0;
    draws.instance(mesh,mesh.geometry,mat,0,new T.Vector3());
    assert.equal(draws.instances[23],mat.userData.meadow);
    assert.equal(draws.instances[27],9);
    const shader={...T.ShaderLib.lambert,uniforms:{}};
    mat.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/vLeafTip/);
    if (!mat.map) assert.doesNotMatch(shader.vertexShader,/instanceColor.r|vMapUv/);
    for(const a of Object.values(mesh.geometry.attributes)) assert.ok(a.array.every(Number.isFinite));
    assert.ok(Math.max(...mesh.geometry.index.array)<mesh.geometry.attributes.position.count);
  }
  g.setEnabled(false);
});

test('city lawns and crop interiors never publish wildflower groups, field margins stay planted',()=>{
  const g=fixture({green:[{t:'park',o:meadow.o}]});
  fill(g);
  assert.ok(g.layers[0].full>0);
  assert.ok(g.plants.groups.every(group=>!group.full));
  const mask=g.mask;
  mask.city.chunkIndex.get('0,0').green=[{t:'farmland',o:meadow.o}];
  g.invalidate();
  fill(g);
  assert.ok(g.plants.groups.every(group=>!group.full));
  const edge={};
  assert.equal(mask.heightAt(1,36,false,edge),FIELD);
  assert.ok(edge.bank);
  mask.heightAt(22,36,false,edge);
  assert.equal(edge.bank,false);
  g.setEnabled(false);
});

test('travelling away retires distant corridor links and preserves nearby masks',()=>{
  const g=fixture();
  fill(g);
  const local=g.mask.masks.get('0,0');
  for(let n=100;n<190;n++) g.mask.masks.set(n+',0',new Uint8Array(1));
  g._start(76,60);
  assert.ok(g.mask.masks.size<56);
  assert.equal(g.mask.masks.get('0,0'),local);
  g.setEnabled(false);
});

test('both grass silhouettes clear diagonal asphalt even at full distant spread',()=>{
  const g=fixture({roads:[{t:'unclassified',w:7,p:[[0,55],[120,65]]}]});
  fill(g);
  const slope=1/12, half=3.5*Math.hypot(1,slope);
  for(const layer of g.layers) {
    const a=layer.mesh.instanceMatrix.array, pos=layer.geo.attributes.position;
    let tested=0;
    for(let i=0;i<layer.full*16;i+=16) {
      const side=a[i+14]-55-slope*a[i+12];
      if(Math.abs(side)>half+2) continue;
      const t=Math.max(0,Math.min(1,(a[i+5]-.16)/.17));
      const far=layer.name==='tuft';
      const width=far ? .99+.77*t*t*(3-2*t) : 1;
      for(let j=0;j<pos.count;j++) {
        const x=pos.getX(j)*width,z=pos.getZ(j)*width,y=pos.getY(j)*(far ? 1.21 : 1);
        const shift=x*(a[i+2]-slope*a[i])+y*(a[i+6]-slope*a[i+4])+z*(a[i+10]-slope*a[i+8]);
        if ((side+shift)*Math.sign(side)<=half)
          assert.fail(layer.name+' touches asphalt at '+[a[i+12],a[i+14]]+' with clearance '+(Math.abs(side)-half));
      }
      tested++;
    }
    assert.ok(tested>50);
  }
  g.setEnabled(false);
});

test('aerial meadow colour is stable across refills, only under open grass and released on quality changes',()=>{
  const c={roads:[{t:'unclassified',w:8,p:[[0,60],[120,60]]}]};
  const g=fixture(c);
  fill(g);
  const at={x:60,z:60};
  const uploads=[];
  const gpu={bedLayer:13,device:{queue:{writeTexture(...args){uploads.push(args);}}}};
  assert.ok(hasMeadowBed(at));
  assert.ok(!hasMeadowBed({x:460,z:60}));
  uploadMeadowBed(gpu);
  uploadMeadowBed(gpu);
  assert.equal(uploads.length,1);
  const [target,pixels,,size]=uploads[0];
  assert.deepEqual(size,[256,256]);
  assert.deepEqual(target.origin,[0,0,13]);
  const value=(x,z)=>pixels[4*(Math.floor(x*.64)+256*Math.floor(z*.64))];
  assert.equal(value(61,67),255);
  assert.equal(value(61,61),0);
  g._start(76,60);
  uploadMeadowBed(gpu);
  assert.equal(uploads.length,1);
  g._fill(Infinity);
  uploadMeadowBed(gpu);
  assert.equal(uploads.length,2);
  const fresh=fixture(c);
  fill(fresh,76,60);
  assert.deepEqual(g.bed.pixels,fresh.bed.pixels);
  fresh.setEnabled(false);
  g.setQuality({...settings,ortho:false});
  fill(g);
  assert.ok(!g.bed && !hasMeadowBed(at));
  g.setQuality(settings);
  fill(g);
  assert.ok(hasMeadowBed(at));
  g.setQuality({preset:'high'});
  assert.ok(!hasMeadowBed(at));
});

test('the meadow texture leaves the final terrain slice available for snow',async()=>{
  const { Textures }=await import('../js/webgpu/textures.js');
  const t=Object.create(Textures.prototype);
  const writes=[];
  t.device={queue:{writeTexture(...args){writes.push(args);}}};
  t.mips={generate(){}};
  t.create=(w,h,srgb,layers)=>({layers});
  const a={depth:13,width:256,height:256};
  const terrain=t.layers(a,{data:[]},1);
  assert.equal(terrain.layers,15);
  assert.deepEqual(writes[1][0].origin,[0,0,14]);
});
