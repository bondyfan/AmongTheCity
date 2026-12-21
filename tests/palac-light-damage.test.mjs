import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { BASE,H,worldAt } from '../js/palac/plan.js';
import { bake,relight } from '../js/palac/irradiance.js';
import { WorldRepairs,EMPTY_MS,UNUSED_MS } from '../js/world-repairs.js';
import { RoomChanges } from '../js/room-changes.js';
import { shotPath,applySurface,segment } from '../js/foot-trace.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,ShaderLib}=await import('three');
const {Interiors}=await import('../js/interiorsim.js');
const {streamPalac}=await import('../js/palac/world.js');
const up={x:0,y:1,z:0};
const origin=(u,v,n=0)=>({...worldAt(u,v),y:BASE+n*H+1.55});
const mall=worldAt(145,15),far=worldAt(1580,15);
const eye=origin(74,15.3);

// Only text layout requires a canvas. Use the actual stream, batches,
// collision, combat, repair and room code with a synchronous light bake.
function start(repairs,detail=true,load=true){
  const scene=new Scene();
  const world={terrain:{ready:()=>true},surfaceY:()=>({y:220}),heightAt:()=>220,scene,repairs};
  const sim=world.interiors=Object.assign(Object.create(Interiors.prototype),{
    scene,city:{buildings:[{n:'Palác Pardubice'}]},world,models:new Map(),prefetch:detail,
  });
  const stream=(focus=mall)=>{
    const previous=globalThis.document;
    globalThis.document={createElement:()=>({getContext:()=>new Proxy({
      measureText:()=>({width:200}),createLinearGradient:()=>({addColorStop(){}}),
    },{get:(t,k)=>t[k]??(()=>{})})})};
    try{
      do{streamPalac(sim,focus);}while(sim.palac?.todo.size);
    }finally{
      if(previous)globalThis.document=previous;
      else delete globalThis.document;
    }
  };
  stream(load?mall:worldAt(600,15));
  const trace=(o=eye,dir=up,max=5)=>sim.traceImpact(o,dir,max);
  const shoot=(o=eye)=>{
    const {hit}=shotPath(world,o,up,{...o,y:o.y-.16},12);
    assert.equal(hit?.kind,'light');
    assert.equal(hit.material,'glass');
    assert.equal(applySurface(world,hit,'bullet',34).destroyed,true);
    return hit.object;
  };
  return {sim,stream,shoot,trace,dispose:()=>sim.palac?.dispose()};
}

test('Fashion, grocery signs and the arcade share the same live light atlas and exposure',t=>{
  const s=start(undefined,true);
  t.after(s.dispose);
  const {materials,lighting}=s.sim.palac.k;
  const shaders=['hall','boutique','fashionPrint','retail'].map(name=>{
    const shader={...ShaderLib.basic,uniforms:{}};
    materials[name].onBeforeCompile(shader);
    return shader;
  });
  lighting.update(.81,true);
  const shared=shaders[0].uniforms;
  assert.ok(shared.mallLights.value.image.width>1);
  for(const shader of shaders.slice(1)){
    assert.ok(shader.uniforms.mallLights===shared.mallLights);
    assert.ok(shader.uniforms.mallPower===shared.mallPower);
    assert.equal(shader.uniforms.mallNight.value,.81);
    assert.match(shader.fragmentShader,/lightAt\(shopP\.xy,level\)/);
    assert.match(shader.fragmentShader,/diffuseColor\.rgb\*=bounce/);
  }
  for(const [u,v,n] of [[65.75,25.3,0],[45,40.3,0],[160,148.1,1]]){
    assert.ok(lighting.lamps.some(p=>p.n===n&&Math.hypot(u-p.u,v-p.v)<.2));
  }
});

test('Changing one footprint restores overlapping light at the atlas seam, leaving the other channels intact',()=>{
  const lamps=[{u:140,v:65.9,w:1.75,d:.11,n:1,id:'a'},{u:142,v:66.6,w:.8,d:.11,n:1,id:'b'},
    {u:140,v:65.9,w:1.75,d:.11,n:2,id:'c'}];
  const items=new Map(lamps.map(l=>[l.id,{off:false}]));
  const data=bake([],lamps);
  for(const [index,off] of [[0,true],[1,true],[0,false],[1,false]]){
    const changed=lamps[index];
    items.get(changed.id).off=off;
    relight(data,lamps,changed,items);
    assert.ok(Buffer.from(data).equals(Buffer.from(bake([],lamps.filter(l=>!items.get(l.id).off)))));
  }
});

test('A ray alone does nothing. Only the winning hit darkens its vertices, once, and the 30 minute repair restores them',t=>{
  let now=1000;
  const repairs=new WorldRepairs(()=>now),s=start(repairs);
  t.after(s.dispose);
  const {box}=s.trace(),{id,ranges}=box.item;
  assert.equal(id,'lamp:7400:1530:467');
  assert.equal(s.trace(eye,up,3),null);
  const {attr,start:offset,count}=ranges[0],read=()=>attr.array.slice(offset,offset+count);
  const original=read();
  assert.equal(s.sim.applyImpact(s.trace(),{kind:'bullet',damage:NaN}).handled,false);
  assert.equal(repairs.entries.size,0);
  const hit=s.shoot();
  assert.ok(read().every(v=>v<.02));
  assert.equal(repairs.entries.size,1);
  assert.equal(s.sim.applyImpact(hit,{kind:'bullet',damage:34}).destroyed,false);
  assert.equal(s.trace().box.kind,'slab');
  assert.equal(s.trace(origin(78,15.3)).kind,'light');
  now+=UNUSED_MS-300;
  repairs.tick(mall);
  assert.equal(s.trace().box.kind,'slab');
  now+=300;
  repairs.tick(mall);
  assert.deepEqual(read(),original);
  assert.equal(s.trace().box.item.id,id);
  assert.equal(repairs.entries.size,0);
  s.shoot();
});

test('Replay before shop streaming, across quality settings and reload, sends no echo. A nearby peer prevents early repair',t=>{
  let now=2000;
  const sent=[],a=new WorldRepairs(()=>now),b=new WorldRepairs(()=>now);
  const room=uid=>new RoomChanges({uid,net:{sendEvent:event=>sent.push(event)}});
  const first=room('frank'),second=room('guest');
  a.connect(first);b.connect(second);
  const source=start(a),receiver=start(b,false,false);
  t.after(source.dispose);t.after(receiver.dispose);
  const shop=origin(72.9,12.3);
  const id=source.shoot(shop).box.item.id;
  assert.equal(sent.length,1);
  assert.equal(sent[0].row[1],'palac-light:'+id);
  assert.equal(second.accept(structuredClone(sent[0].row)),true);
  assert.equal(second.accept(structuredClone(sent[0].row)),false);
  assert.ok(!receiver.sim.palac.lights.items.has(id));
  receiver.stream();
  assert.equal(receiver.trace(shop).box.kind,'slab');
  const item=receiver.sim.palac.lights.items.get(id);
  assert.ok(item.off&&item.ranges[0].original);
  receiver.stream(worldAt(3000,0));
  assert.equal(b.listeners.get('palac-light').size,0);
  receiver.stream();
  assert.equal(receiver.trace(shop).box.kind,'slab');
  const peers=new Map([[1,{state:mall}]]);
  b.tick(far,peers);
  now+=EMPTY_MS;
  b.tick(far,peers);
  assert.equal(receiver.trace(shop).box.kind,'slab');
  peers.clear();
  now+=1000;b.tick(far,peers);
  now+=EMPTY_MS-250;b.tick(far,peers);
  assert.equal(receiver.trace(shop).box.kind,'slab');
  now+=250;b.tick(far,peers);
  assert.equal(receiver.trace(shop).box.item.id,id);
  assert.equal(sent.length,1);
});

test('Downlights, strip sectors, garage, hanging shades and COCO panels have their own repairable targets',t=>{
  const repairs=new WorldRepairs(()=>10),s=start(repairs);
  t.after(s.dispose);
  const lights=s.sim.palac.lights;
  const dot=s.trace(origin(158.4,11.2)).box.item;
  assert.ok(dot.id.startsWith('dot:'));
  for(const bad of [{off:false},{off:true,extra:1},true,{},[]])repairs.notify('palac-light:'+dot.id,bad,dot);
  repairs.notify('palac-light:'+dot.id,{off:true},far);
  assert.equal(dot.off,false);
  const boxSet=new Set([...lights.cells.values()].flat());
  for(const type of ['dot','garage','tunnel','shade','ring','salon','salonspot','belt','trim']){
    let hit;
    for(const box of boxSet){
      if(!box.item.id.startsWith(type+':'))continue;
      for(const sign of [-1,1]){
        const side=type==='belt'||type==='trim';
        const d=side?{x:sign*Math.sin(box.yaw),y:0,z:sign*Math.cos(box.yaw)}:up;
        const dist=(side?box.hz:box.hy)+.25;
        const o={x:box.x-dist*d.x,y:box.y-dist*d.y,z:box.z-dist*d.z};
        const h=s.trace(o,d,dist);
        if(h?.box?.item===box.item){hit=h;break;}
      }
      if(hit)break;
    }
    assert.ok(hit,type);
    const item=hit.box.item;
    assert.equal(s.sim.applyImpact(hit,{kind:'bullet',damage:15}).destroyed,true);
    assert.ok(item.off);
    if(item.address!=null)assert.equal(lights.power[item.address],0);
    for(const r of item.ranges)assert.ok(r.original);
    repairs.notify('palac-light:'+item.id,null,item);
    assert.equal(item.off,false);
    if(item.address!=null)assert.equal(lights.power[item.address],255);
    for(const r of item.ranges)assert.equal(r.original,null);
  }
});

test('Without repairs, closer cover still wins, damaged lights stay off and a stale model cannot receive hits',t=>{
  const s=start(undefined,false);
  t.after(s.dispose);
  const h=s.trace();
  const aisle=origin(74,19.7);
  const {dir}=segment(aisle,{...worldAt(74,15.3),y:BASE+4.69});
  assert.equal(s.trace(aisle,dir,8).box.kind,'wall','the fascia masks the light behind it');
  const wall=s.sim.palac.solid.add(74,15.3,2,1,1,.05);
  assert.equal(s.trace().box.kind,'wall');
  assert.equal(h.box.item.off,false);
  wall.raised=true;
  s.shoot();
  assert.equal(s.trace().box.kind,'slab');
  const old=s.trace(origin(78,15.3));
  s.stream(worldAt(3000,0));
  assert.equal(old.box.hitFixture(old).handled,false);
});
