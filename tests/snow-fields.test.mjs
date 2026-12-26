import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { SnowFields, snowFields, ploughAxis, winterDetail, SPAN }=await import('../js/snow-fields.js');
const { snowDeposit }=await import('../js/snow-settle.js');
const { SnowStubble }=await import('../js/snow-stubble.js');
const { snowCover }=await import('../js/snow-contact.js');
const { weatherField }=await import('../js/weather-material.js');
const { SURF, surfaceMaterial, surfaceTextures }=await import('../js/surfaces.js');
const { orthoDetail }=await import('../js/orthodetail.js');
const { ground }=await import('../js/webgpu/ground.js');

const ultra={preset:'ultra'};
const rect=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const farm={t:'farmland',o:rect(-200,-150,680,440)};
const city=(green)=>({chunkIndex:new Map([['0,0',{green}]])});
function survey(t,green=[farm]) {
  const local=new SnowFields();
  t.after(()=>local.dispose());
  local.update(city(green),60,60,1,ultra);
  return local;
}
const sample=(x,z)=>snowDeposit(x,z,weatherField(x/24,z/24),weatherField(z/8,x/8));

test('historic survey south of Pardubice, 40 cm rows stay on the parcel',t=>{
  const {green}=JSON.parse(readFileSync(new URL('../public/data/tiles/0_0.json',import.meta.url)));
  const field=new SnowFields();
  t.after(()=>field.dispose());
  field.update({chunkIndex:new Map([['16,23',{green}]])},2020,2855,1,ultra);
  const axis=sample(2020,2855);
  assert.ok(axis?.edge===1);
  assert.ok(Math.abs(48/Math.hypot(axis.x,axis.z)-.4)<.003);
  assert.ok(Math.abs(axis.x*(-282.8)+axis.z*640.5)<500);
  assert.equal(sample(2108,2871),undefined,'track at the edge');
});

test('coverage and bearing survive a chunk crossing and a 4800 m origin wrap',t=>{
  const fields=survey(t);
  const map=city([farm]);
  fields.update(map,119.9,63,1,ultra);
  const fixed={...sample(120.42,61.53)}, version=snowFields.map.version;
  fields.update(map,119.99,60,1,ultra);
  assert.equal(snowFields.map.version,version);
  fields.update(map,120.1,60,1,ultra);
  assert.deepEqual(sample(120.42,61.53),fixed);
  assert.equal(snowFields.map.version,version+1);
  const other={t:'farmland',o:rect(-200-4800,-150+4800,680,440)};
  fields.update({chunkIndex:new Map([['-39,40',{green:[other]}]])},120.1-4800,60+4800,1,ultra);
  const wrapped=sample(120.42-4800,61.53+4800);
  assert.ok(Math.abs(wrapped.deposit-fixed.deposit)<1e-8);
  assert.equal(wrapped.x,fixed.x);
  assert.equal(wrapped.z,fixed.z);
});

test('holes, adjacent parcels, non-arable surfaces and streaming invalidation',t=>{
  const left={...farm,o:rect(-180,-60,240,210),i:[rect(30,40,9,12)]};
  const right={...farm,o:rect(60,-55,90,310)};
  for(const type of ['forest','meadow','orchard','farmyard','pitch','vineyard'])
    assert.equal(ploughAxis({...left,t:type}),0);
  assert.equal(ploughAxis({t:'grass',o:rect(0,0,20,20)}),0);
  const fields=survey(t,[left,right]);
  assert.equal(sample(34,45),undefined);
  assert.equal(sample(60,60),undefined);
  const l={...sample(55,60)}, r=sample(65,60);
  assert.equal(l.x*r.x+l.z*r.z,0);
  fields.update(city([left,{...right,o:rect(60,40,110,50)}]),60,60,1,ultra);
  assert.equal(sample(60,60),undefined,'adjacent lots with parallel furrows');
  fields.update(city([]),60,60,1,ultra);
  assert.equal(sample(55,60),undefined);
  assert.equal(snowFields.centre.z,0);
});

test('partial cover breaks up over clods without changing roads, tracks or a full blanket',t=>{
  const ground={id:-1,u:0,v:0,up:1,y:0,across:.5};
  const at=(d,id,x=60,z=60)=>snowCover(d,x,z,{...ground,id});
  const ids=[SURF.asphalt,SURF.dirt,SURF.gravel,SURF.forest,SURF.paint];
  const before=ids.map(id=>at(.4,id)), full=at(1,-1);
  survey(t);
  assert.deepEqual(ids.map(id=>at(.4,id)),before);
  assert.equal(at(1,-1),full);
  assert.equal(at(0,-1),0);
  const depths=[.10,.31,.52,.78,1];
  const means=depths.map(d=>{
    const v=Array.from({length:400},(_,i)=>at(d,-1,50+(i%20)*.4,50+Math.floor(i/20)*.6));
    if (d===.31) {assert.ok(Math.min(...v)<.02); assert.ok(Math.max(...v)>.80);}
    return v.reduce((sum,n)=>sum+n,0)/v.length;
  });
  assert.ok(means.every((n,i)=>!i || n>means[i-1]));
});

test('Ultra and custom Ultra alone show stems above the real ground, never through an overlaid road',t=>{
  assert.equal(winterDetail({preset:'custom',customBase:'ultra'}),2);
  assert.equal(winterDetail({preset:'custom',customBase:'high'}),1);
  assert.equal(winterDetail({preset:'ultra',groundDetail:false}),0);
  const fields=survey(t);
  const group=new T.Group(), scene=new T.Scene();
  const floor=new T.Mesh(new T.PlaneGeometry(30,30).rotateX(-Math.PI/2),new T.MeshLambertMaterial());
  floor.material.userData.orthoDetail=true;
  floor.position.set(60,200,60);
  const road=new T.Mesh(new T.PlaneGeometry(4,30).rotateX(-Math.PI/2),new T.MeshLambertMaterial());
  road.geometry.setAttribute('surf',new T.Float32BufferAttribute(Array(4).fill(SURF.asphalt),1));
  road.position.set(60,200.08,60);
  group.add(floor,road);
  const world={built:new Map([['0,0',group]]),city:city([farm])};
  const stalks=new SnowStubble();
  t.after(()=>stalks.dispose());
  const update=(depth,options=ultra)=>{
    fields.update(world.city,60,60,depth,options);
    stalks.update(scene,world,60,60,depth,options);
  };
  update(1,{preset:'high'});
  assert.equal(scene.children.length,0);
  update(1);
  const mesh=stalks.mesh, n=mesh.count;
  assert.ok(n>0);
  update(.38);
  assert.ok(mesh.count>n && mesh.count<=mesh.instanceMatrix.count);
  const pose=new T.Matrix4();
  for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,pose);
    assert.equal(pose.elements[13],200);
    assert.ok(Math.abs(mesh.position.x+pose.elements[12]-60)>=2);
    assert.ok(pose.elements[5]>0 && pose.elements[5]<.26);
  }
  const v=mesh.instanceMatrix.version;
  update(.38);
  assert.equal(mesh.instanceMatrix.version,v);
  update(0);
  assert.equal(mesh.visible,false);
  assert.equal(snowFields.centre.z,0);
  update(1,{preset:'custom',customBase:'ultra'});
  assert.equal(mesh.count,n);
  assert.equal(mesh.visible,true);
  update(1,{preset:'ultra',grass:false});
  assert.equal(mesh.visible,false);
});

test('wind deposits are continuous across both seams, with slopes down the actual height gradient',()=>{
  const {normal,scale}=surfaceTextures();
  const {data,width:n,depth}=normal.image;
  assert.equal(depth,scale.length+1);
  const offset=(depth-1)*4*n*n;
  function channel(x,z,c) {
    return data[offset+4*((z+n)%n*n+(x+n)%n)+c]-128;
  }
  let resolved=0;
  for (let k=0;k<n;k++) for (const [x,z] of [[0,k],[n-1,k],[k,0],[k,n-1]]) {
    const dx=channel(x-1,z,0)-channel(x+1,z,0);
    const dz=channel(x,z-1,0)-channel(x,z+1,0);
    for (const [difference,c] of [[dx,1],[dz,2]]) if (Math.abs(difference)>2) {
      assert.equal(Math.sign(channel(x,z,c)),Math.sign(difference));
      resolved++;
    }
  }
  assert.ok(resolved>150);
});

test('both ground paths use filtered derivatives, fixed world coordinates and the same equations',()=>{
  const {normal,scale}=surfaceTextures();
  assert.equal(normal.image.width,SPAN);
  assert.equal(scale.length,13);
  for(const mat of [surfaceMaterial(),orthoDetail(new T.MeshLambertMaterial())]) {
    const shader={...T.ShaderLib[mat.isMeshLambertMaterial?'lambert':'standard'],uniforms:{}};
    mat.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uSnowPatch.value,snowFields.centre);
    for(const src of [shader.fragmentShader,ground]) {
      assert.match(src,/smoothstep\(\.052,\.185,width\)/);
      assert.match(src,/dot\(p,bearing\)\/48\./);
      assert.match(src,/quality>1\.5 && footprint<\.032/);
      assert.match(src,/layerSnow\.cover = mix\(coverage,patchy/);
    }
    mat.dispose();
  }
});
