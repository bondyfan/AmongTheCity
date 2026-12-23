import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {buildingPlan} from '../js/interiors.js';
import {chunkKey, pointInPolygon} from '../js/geo.js';
import {shellPieces} from '../js/pieces.js';
import {LAYER_Y} from '../js/config.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Batch,elevations,LEAVES,ZINC}=await import('../js/brozanska-ultra/houses/geometry.js');
const {estateDetails,estateFront,skirtRuns,GRAVEL,SKIRT}=await import('../js/world-ultra/estate-front.js');

function slab(reverse=false) {
  const ring=[[292.1,-2047.5],[368.9,-2060.3],[370.7,-2049.2],[294,-2036.5]];
  const f={_id:141566788,o:reverse?ring.reverse():ring,t:'residential',lv:7,h:22.9};
  const plan=buildingPlan(f,[],[],217);
  const pieces=shellPieces(plan), edges=elevations(plan,pieces);
  const cell={buildings:[f]};
  const city={chunkIndex:new Map([[chunkKey(...ring[0]),cell]])};
  const terrain={ready:()=>true,heightAt:()=>217};
  function draw(seed=94) {
    const batch=new Batch();
    estateDetails(batch,{plan,pieces},{city,terrain},edges,seed);
    return batch;
  }
  return {draw,plan,pieces,edges,cell,terrain};
}
function tagged(batch,t) {
  const result=[];
  for(let i=0;i<batch.data.length;i+=3)
    if(batch.data[i]===t) result.push(batch.pos.slice(i,i+3));
  return result;
}

test('only Czech panel flats receive the new street finish',()=>{
  const {plan}=slab();
  assert.ok(estateFront(plan,'cz'));
  for(const region of ['mahe','us-cape','be-liege']) assert.ok(!estateFront(plan,region));
  for(const change of [{use:'shop'},{nova:true},{typ:'house'},{rows:{family:'brick'}},
    {rows:{family:'panel',store:{}}}]) assert.ok(!estateFront({...plan,...change},'cz'));
});

test('only a fully covered face skips the old weather pass and retains the atlas shadow trace',async()=>{
  const {estateWall}=await import('../js/world-ultra/estate-finish.js');
  const {FX_MAP_FRAGMENT,FX_PARS}=await import('../js/facadefx.js');
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',
    fragmentShader:'fxSkip = vBounce;\n'+FX_MAP_FRAGMENT+'\n#include <normal_fragment_maps>'};
  estateWall(shader,slab().plan,94);
  const frag=shader.fragmentShader;
  const radius=Number(frag.match(/smoothstep\((\d+)\.,uFacadeFade/)[1]);
  const skip=frag.indexOf('if(vEstateSite.w>.5 && dot(vViewPosition,vViewPosition)<='+radius*radius+'.) fxSkip=1.;');
  assert.ok(skip>frag.indexOf('fxSkip = vBounce;'));
  assert.ok(frag.indexOf('fxTrace(')>skip);
  assert.match(FX_PARS,/fxSkip\s*>\s*0?\.5\) return col/);
  assert.equal(frag.split(FX_MAP_FRAGMENT).length,2);
});

test('both ring directions respect every entrance, actual panes and the plan footprint',()=>{
  for(const reverse of [false,true]) {
    const {plan,edges,pieces,draw}=slab(reverse);
    const edge=edges.find(e=>e.i===plan.entrance.i);
    assert.equal(plan.block.entrances.length,3);
    const spans=skirtRuns(edge,plan);
    assert.equal(spans.length,4);
    for(const door of plan.block.entrances) for(const [a,b] of spans)
      assert.ok(a>=edge.len*door.t+door.w/2+.2 || b<=edge.len*door.t-door.w/2-.2);
    const original=JSON.stringify(pieces);
    const batch=draw();
    assert.equal(JSON.stringify(pieces),original);
    assert.ok(batch.pos.every(Number.isFinite));
    assert.ok(batch.indices.length/3<10500);
    assert.ok(tagged(batch,SKIRT).length>0);
    const gravel=tagged(batch,GRAVEL);
    assert.ok(gravel.length>0);
    for(const [x,y,z] of gravel) {
      assert.ok(!pointInPolygon(x,z,plan.ring));
      assert.ok(Math.abs(y-217-LAYER_Y.green-.026)<.001);
    }
    const before=tagged(batch,ZINC).length;
    edge.panes[0].p.dead=true;
    assert.ok(tagged(draw(),ZINC).length<before);
  }
});

test('stable detailing and seasonal batch, with no gravel over paving, a road or missing terrain',()=>{
  const {draw,cell,terrain}=slab();
  const a=draw(),b=draw(),c=draw(112);
  assert.deepEqual(a.pos,b.pos);
  assert.deepEqual(a.colors,b.colors);
  assert.notDeepEqual(a.colors,c.colors);
  assert.ok(a.flowers.length>0);
  for(const index of a.flowers) assert.equal(a.data[index*3],LEAVES);
  for(const index of a.indices) assert.notEqual(a.data[index*3],LEAVES);
  cell.paved=[{o:[[274,-2070],[380,-2070],[380,-2012],[274,-2012]]}];
  assert.equal(tagged(draw(),GRAVEL).length,0);
  cell.paved=[];
  cell.roads=[{p:[[270,-2047],[375,-2047]],w:42}];
  assert.equal(tagged(draw(),GRAVEL).length,0);
  cell.roads=[];
  terrain.ready=()=>false;
  assert.equal(tagged(draw(),GRAVEL).length,0);
  terrain.ready=()=>true;
  terrain.heightAt=()=>215;
  assert.equal(tagged(draw(),GRAVEL).length,0);
});

test('one detail mesh follows the live shell, sheds flowers and releases on damage or downgrade',async()=>{
  const {Scene, Group, Vector3}=await import('three');
  const {BuildingModel}=await import('../js/destructible.js');
  const {fronts}=await import('../js/world-ultra/fronts.js');
  const {plan,cell,terrain}=slab();
  plan.cells={atlas:null,pin:[.0625,.9375]};
  const f=cell.buildings[0], scene=new Scene(), group=new Group();
  scene.add(group);
  const model=new BuildingModel(scene,f,plan,{}, {shellOnly:true});
  model.addShell();
  const wall=model._shell.material, pane=model._glass.material;
  const world={terrain,city:{chunkIndex:new Map()},interiors:{models:new Map([[plan.id,model]])}};
  const layer=fronts({group,world},'cz');
  const camera={position:new Vector3(328,220,-2063)};
  const climate={wet:0,snow:0,bare:false,autumn:0};
  const frame={camera,climate,world,settings:{preset:'ultra'},now:200};
  const update=()=>{frame.now+=220;layer.update(frame)};
  const released=()=>{
    assert.equal(layer.active.size,0);
    assert.equal(group.children.length,0);
    assert.equal(model._shell.material,wall);
    assert.equal(model._glass.material,pane);
  };
  try {
    update();
    assert.equal(group.children.length,1);
    const g=group.children[0].geometry;
    assert.equal(g.drawRange.count,g.index.count);
    assert.ok(g.userData.bareCount<g.index.count);
    assert.match(model._shell.material.customProgramCacheKey(),/estate-wall/);
    assert.match(model._glass.material.customProgramCacheKey(),/estate-window/);
    climate.bare=true;
    update();
    assert.equal(g.drawRange.count,g.userData.bareCount);
    frame.settings.streetDetails=false;
    update();
    released();
    frame.settings.streetDetails=true;
    update();
    assert.equal(group.children.length,1);
    model.damaged=true;
    update();
    released();
  } finally {
    layer.dispose();
    model.dispose();
  }
});
