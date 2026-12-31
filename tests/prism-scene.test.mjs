import { test } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RouteIndex, pose } from '../js/prism/routes.js';
import * as wallet from '../js/wallet.js';
import { _setRegionForTest } from '../js/regions.js';
register('./three-alias.mjs',import.meta.url);
const THREE=await import('three');
const {StreetTraders}=await import('../js/prism/street.js');
const {StorePanel}=await import('../js/stores/panels.js');

// Headless interaction, using real Three bodies, renderer-independent panel
// callbacks, and the same data as the browser.
class Element {
  children=[];style={};dataset={};classList={add(){},remove(){}};
  setAttribute(){}
  addEventListener(event,fn){this['on'+event]=fn;}
  appendChild(e){this.children.push(e);return e;}
  append(...els){this.children.push(...els);}
  replaceChildren(...els){this.children=els;}
  contains(child){return this===child || this.children.some(e=>e.contains(child));}
  getContext(){return canvas;}
  remove(){}
  find(text){return this.textContent===text?this:this.children.map(e=>e.find(text)).find(Boolean);}
}
const canvas={beginPath(){},lineTo(){},closePath(){},arc(){},fill(){},stroke(){},save(){},restore(){},translate(){},scale(){},strokeText(){},fillText(){}};

test('street bodies, minimap and world map share the two selected walks even with older city data',t=>{
  const rows=JSON.parse(readFileSync('public/data/regions/cz/prism.json'))
    .filter(r=>r[1]==='Praha' || r[1]==='Pardubice');
  const scene=new THREE.Scene();
  const street=Object.assign(Object.create(StreetTraders.prototype),{
    scene,player:{pos:{}},world:{surfaceY:()=>({y:1})},index:new RouteIndex(rows),
    actors:new Map(),marks:[],allowed:()=>false,
  });
  const original=globalThis.document, path=globalThis.Path2D;
  t.after(()=>{
    for (const actor of street.actors.values()) street.remove(actor);
    street.pin?.map.dispose(); street.pin?.dispose();
    if (original) globalThis.document=original; else delete globalThis.document;
    if (path) globalThis.Path2D=path; else delete globalThis.Path2D;
  });
  globalThis.document={createElement:()=>new Element()};
  globalThis.Path2D=class {};
  for (const [code,town,,paths] of rows) {
    const [x,z]=paths[0][0];
    const found=new Set();
    for (const path of paths.slice(0,2)) {
      street.player.pos={x:path[0][0],z:path[0][1]};
      street.step(.016);
      const pins=[];
      street.mapMarks(pins,x,z,5000,5000);
      assert.equal(pins.length,2);
      assert.ok(pins.every(p=>p.kind==='prism' && p.town===town));
      for (const actor of street.actors.values()) {
        found.add(actor.route.id);
        assert.ok(street.marks.some(p=>p.x===actor.x && p.z===actor.z));
        assert.ok(pins.some(p=>p.x===actor.x && p.z===actor.z));
      }
    }
    assert.deepEqual(found,new Set([code+'-0',code+'-1']));
  }
});

test('stream across the two municipalities, confirm the marks, buy, use and clean up',async t=>{
  const keys=new Map(),scene=new THREE.Scene(),player={pos:{x:1657,z:-742},y:1};
  const world={surfaceY:()=>({y:1}),scene};
  const doc={createElement:()=>new Element(),body:new Element(),querySelector:()=>null};
  const globals={Path2D:class {},matchMedia:()=>({matches:false}),document:doc,window:new Element(),fetch:async url=>{
    const data=readFileSync(new URL('../public/'+url,import.meta.url));
    return {ok:true,json:async()=>JSON.parse(data)};
  }};
  for(const [key,value] of Object.entries(globals)){
    const before=globalThis[key];
    globalThis[key]=value;
    t.after(()=>{if(before===undefined)delete globalThis[key];else globalThis[key]=before;});
  }
  const store=new StorePanel();
  const street=new StreetTraders({scene,player,wallet,world,input:{onKey:(key,fn)=>keys.set(key,fn)},hint(){},allowed:()=>true,cars:()=>[]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(street.index instanceof RouteIndex);
  let previous=null;
  for(const [code,x,z] of [[555134,1760,-860],[575437,3580,4295],[555134,1760,-860]]){
    Object.assign(player.pos,{x,z});
    street.step(.02);
    const a=street.actors.get(code+'-0');
    assert.ok(a && a.body.group.parent===scene);
    if(previous) assert.equal(previous.body.group.parent,null);
    previous=a;
    const mark=pose(a.route,street.time);
    assert.deepEqual(a.body.group.position.toArray(),[mark.x,1,mark.z]);
    assert.ok(street.marks.some(m=>m.x===mark.x && m.z===mark.z));
    const pins=[];
    street.mapMarks(pins,x,z,500,300);
    assert.ok(pins.some(p=>p.kind==='prism' && p.label==='Dealer · LSD' && p.x===mark.x && p.z===mark.z));
    assert.ok(pins.length<=2);
    Object.assign(player.pos,{x:a.x+1,z:a.z});
    world.solidAt=()=>true;
    street.step(.02);
    assert.equal(street.talk(),false);
    delete world.solidAt;
    street.step(.02);
    const balance=wallet.money();
    assert.ok(street.talk());
    const at=street.time;
    const frozen=pose(a.route,at+30);
    assert.deepEqual([frozen.x,frozen.z,frozen.speed],[a.x,a.z,0]);
    street.time+=30;
    const stale=street.panel.body.find('Koupit 1 ks');
    street.panel.close();
    const resumed=pose(a.route,street.time);
    assert.deepEqual([resumed.x,resumed.z],[a.x,a.z]);
    assert.equal(a.route.pausedAt,undefined);
    street.shared=true;
    assert.ok(street.talk());
    assert.equal(a.route.pausedAt,undefined);
    street.shared=false;
    stale.onclick();
    assert.equal(wallet.money(),balance);
    const accept=street.panel.body.find('Koupit 1 ks');
    assert.equal(accept.disabled,false);
    accept.onclick();accept.onclick();
    assert.equal(wallet.money(),balance-420);
    assert.equal(street.pocket.active,false);
    assert.equal(street.pocket.count,1);
    store.bag({bag:{list:()=>[],count:()=>0},traders:street});
    const use=store.panel.body.find('Použít');
    assert.equal(use.disabled,false);
    use.onclick();use.onclick();
    assert.equal(street.pocket.active,true);
    assert.equal(street.pocket.count,0);
    street.pocket.started-=20;
    const direct=(cam,scene,geometry,mat)=>mat;
    const renderer={renderBufferDirect:direct};
    const camera=new THREE.PerspectiveCamera();
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial());
    const draw=(cam=camera,sc=scene)=>renderer.renderBufferDirect(cam,sc,mesh.geometry,mesh.material,mesh);
    street.vision.begin(renderer,scene,camera,player);
    assert.equal(street.vision.uniforms.power.value,1);
    assert.equal(draw(camera,null),mesh.material);
    assert.equal(draw(new THREE.Camera()),mesh.material);
    const mat=draw();
    assert.notEqual(mat.id,mesh.material.id);
    assert.equal(draw(),mat);
    const sh={...THREE.ShaderLib.lambert,uniforms:{}};
    mat.onBeforeCompile(sh,renderer);
    assert.match(sh.vertexShader,/mvPosition.xyz \+= shift/);
    assert.match(sh.fragmentShader,/prismMineral\(outgoingLight/);
    assert.equal(sh.uniforms.prismPower,street.vision.uniforms.power);
    assert.doesNotMatch(THREE.ShaderLib.lambert.vertexShader,/prismPower/);
    street.vision.finish();
    assert.equal(renderer.renderBufferDirect,direct);
    assert.equal(draw(),mesh.material);
    keys.get('Digit9')();
    street.vision.begin(renderer,scene,camera,player);
    assert.equal(street.vision.uniforms.power.value,.28);
    assert.equal(draw(),mat);
    keys.get('Digit9')();
    let disposed=false,originalDisposed=false;
    mat.addEventListener('dispose',()=>{disposed=true;});
    mesh.material.addEventListener('dispose',()=>{originalDisposed=true;});
    if(code===555134) keys.get('Digit0')();
    else {street.pocket.started-=100;street.vision.begin(renderer,scene,camera,player);}
    assert.ok(disposed);
    assert.equal(originalDisposed,false);
    assert.equal(renderer.renderBufferDirect,direct);
    assert.equal(street.vision.materials,null);
    assert.equal(street.pocket.active,false);
  }
  street.clear();
  assert.equal(street.actors.size,0);
  assert.equal(street.marks.length,0);
  t.after(()=>_setRegionForTest(null));
  for(const [region,name] of [['be-liege','Liège'],['mahe','Victoria']]){
    _setRegionForTest(region);
    street.index=null;
    await street.load();
    const r=[...street.index.cells.values()].flat().find(route=>route.name===name);
    assert.ok(r);
    Object.assign(player.pos,{x:r.x,z:r.z});
    street.step(.02);
    assert.ok(street.actors.has(r.id));
    street.clear();
  }
});

test('actual city shaders share animated uniforms, keep their original maps and release streamed variants',async()=>{
  const {VisionMaterials}=await import('../js/prism/materials.js');
  const {surfaceMaterial}=await import('../js/surfaces.js');
  const {makeSky}=await import('../js/sky.js');
  const {makeWaterMaterial}=await import('../js/water/inland.js');
  const {nearTreeMaterial,farTreeMaterials}=await import('../js/treeshader.js');
  const camera=new THREE.PerspectiveCamera(),scene=new THREE.Scene();
  const uniforms={power:{value:1},t:{value:15},origin:{value:new THREE.Vector3()}};
  const pass=new VisionMaterials(uniforms);
  const direct=(cam,sc,g,m)=>m;
  const renderer={renderBufferDirect:direct};
  const mesh=new THREE.Mesh();
  const sky=makeSky(scene).dome.material;
  const cases=[
    [surfaceMaterial(),'road',/atcST = vWorldXZ \+ prismCurrent/,THREE.ShaderLib.standard],
    [nearTreeMaterial(),'tree',/prismLiving/,THREE.ShaderLib.lambert],
    [farTreeMaterials().crown,'tree',/prismLiving/,THREE.ShaderLib.lambert],
    [makeWaterMaterial(),'water',/prismStrata/],
    [sky,'sky',/night \+= glow/]
  ];
  const draw=m=>renderer.renderBufferDirect(camera,scene,mesh.geometry,m,mesh);
  pass.begin(renderer,scene,camera);
  for(const [source,role,pattern,template] of cases){
    const variant=draw(source);
    assert.equal(pass.variants.get(source).role,role);
    const {vertexShader,fragmentShader}=template??variant;
    const shader={vertexShader,fragmentShader,uniforms:variant.uniforms??{}};
    variant.onBeforeCompile(shader,renderer);
    assert.equal(shader.uniforms.prismTime,uniforms.t);
    assert.match(shader.fragmentShader,pattern);
    if(role!=='sky') assert.match(shader.vertexShader,/gl_Position \+= projectionMatrix/);
    if(role==='road') assert.match(shader.fragmentShader,/vSurf<6.5/);
    if(source.uniforms) {
      assert.equal(source.uniforms.prismPower,undefined);
      assert.equal(source.fragmentShader,fragmentShader);
      assert.equal(source.uniforms.uTime,variant.uniforms.uTime);
    }
    source.opacity=.61;
    assert.equal(variant.opacity,.61);
    let freed=0;
    variant.addEventListener('dispose',()=>freed++);
    source.dispose();
    assert.equal(freed,1);
    assert.equal(pass.variants.size,0);
  }
  for(const other of [new THREE.ShaderMaterial(),new THREE.MeshBasicMaterial({depthTest:false}),new THREE.SpriteMaterial()]){
    assert.equal(draw(other),other);
  }
  pass.dispose();
  assert.equal(renderer.renderBufferDirect,direct);
});

test('first frames spread material preparation, preserve the origin and ignore secondary cameras',async()=>{
  const {VisionMaterials}=await import('../js/prism/materials.js');
  const uniforms={t:{value:.3},power:{value:.003},origin:{value:new THREE.Vector3(256,210,-896)}};
  const pass=new VisionMaterials(uniforms);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
  const mesh=new THREE.Mesh(),sources=[new THREE.MeshStandardMaterial(),new THREE.MeshLambertMaterial()];
  const direct=(cam,sc,g,m)=>m;
  const renderer={renderBufferDirect:direct};
  const draw=(m,c=camera)=>renderer.renderBufferDirect(c,scene,mesh.geometry,m,mesh);
  pass.begin(renderer,scene,camera);
  const first=draw(sources[0]);
  assert.notEqual(first,sources[0]);
  assert.equal(draw(sources[1]),sources[1]);
  pass.finish();
  camera.position.set(312,225,-810);
  camera.rotateY(1.7);
  pass.begin(renderer,scene,camera);
  assert.equal(draw(sources[0]),first);
  assert.equal(draw(sources[0],new THREE.Camera()),sources[0]);
  assert.notEqual(draw(sources[1]),sources[1]);
  const sh={...THREE.ShaderLib.standard,uniforms:{}};
  first.onBeforeCompile(sh,renderer);
  assert.deepEqual(sh.uniforms.prismOrigin.value.toArray(),[256,210,-896]);
  assert.doesNotMatch(sh.fragmentShader,/gl_FragCoord|sampler2D frame/);
  pass.dispose();
  assert.equal(renderer.renderBufferDirect,direct);
  assert.equal(pass.variants.size,0);
});

test('the giant uses two distinct roofs and releases all scene resources',async()=>{
  const {Colossus}=await import('../js/prism/colossus.js');
  const player={pos:{x:12,z:21},y:7};
  const scene=new THREE.Scene();
  const world={roofY:(x,z)=>x<0?22:31};
  const pole=new THREE.Vector3(0,.35,-1).normalize();
  const giant=new Colossus(scene,world,player,pole,0);
  giant.step(14,1,false,player);
  const palms=g=>g.hands.map(h=>Math.round(h.palm.getWorldPosition(new THREE.Vector3()).y));
  assert.deepEqual(palms(giant),[22,31]);
  assert.ok(giant.hands.every(h=>h.palm.name==='Roof hand'));
  const anchor=giant.frame.position.clone();
  player.pos.x+=40;
  giant.step(22,.6,true,player);
  assert.ok(giant.frame.position.equals(anchor));
  let count=0,disposed=0;
  giant.frame.traverse(m=>{
    if(!m.isMesh)return;
    count++;
    for(const n of m.geometry.attributes.position.array)assert.ok(Number.isFinite(n));
    m.geometry.addEventListener('dispose',()=>disposed++);
    m.material.addEventListener('dispose',()=>disposed++);
  });
  assert.ok(count>=9);
  giant.dispose();
  assert.equal(scene.children.length,0);
  assert.equal(disposed,2*count);
  player.pos.x=12;
  const last=new Colossus(scene,world,player,pole,2);
  last.step(14,1,false,player);
  assert.ok(last.frame.scale.x>giant.frame.scale.x);
  assert.deepEqual(palms(last),[22,31]);
  last.dispose();
  const inland=new Colossus(scene,{roofY:()=>0},player,pole,1);
  assert.ok(inland.hands.every(h=>h.palm.name==='Reaching hand'));
  inland.dispose();
});

test('the handover stays in frame and releases its hands, cue and marker',async()=>{
  const {makeCitizen}=await import('../js/citizen.js');
  const {Exchange}=await import('../js/prism/exchange.js');
  for(const archetype of ['f30','m30']){
    const body=makeCitizen({seed:761,archetype});
    const actor={body,pin:{visible:true},x:31,z:48,heading:.55};
    body.group.scale.setScalar(.9);
    body.group.position.set(actor.x,217,actor.z);
    const player={pos:{x:30,z:49},_cit:body};
    const camera=new THREE.PerspectiveCamera(54,16/9,.036,1000);
    const exchange=new Exchange(actor,player,4);
    let stops=0;
    exchange.stopSound=()=>stops++;
    const slip=new THREE.Vector3();
    const last=new THREE.Vector3();
    for(let i=0;i<120;i++) {
      const t=i/60;
      exchange.frame(t);
      camera.fov=exchange.camera(camera);
      camera.updateProjectionMatrix();camera.updateMatrixWorld();
      exchange.slip.getWorldPosition(slip);
      if(i)assert.ok(last.distanceTo(slip)<.065);
      last.copy(slip);
      if(t>=.75 && t<=1.36) {
        slip.project(camera);
        assert.ok(Math.abs(slip.x)<.65 && Math.abs(slip.y)<.8 && slip.z<1);
      }
    }
    assert.equal(actor.pin.visible,false);
    exchange.dispose();
    assert.equal(stops,1);
    assert.equal(exchange.root.parent,null);
    assert.equal(actor.pin.visible,true);
    assert.equal(body.group.rotation.y,.55);
    body.dispose();
  }
});
