import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, Texture, Vector3 }=await import('three');
const { kitchenGarden }=await import('../js/village-gardens/site.js');
const { Gardener, VillageGardens }=await import('../js/village-gardens/residents.js');
const { soilHeight }=await import('../js/village-gardens/implements.js');
const { GardenContacts }=await import('../js/brozanska-ultra/contacts.js');
const { VILLAGE, CITY }=await import('../js/czech-districts.js');
const { climate }=await import('../js/climate.js');
const { overrideTod }=await import('../js/worldclock.js');
const { loadHG }=await import('../js/characters/hg.js');
const { clearPeople }=await import('../js/characters/avatars.js');
const home={_cz:VILLAGE,_id:141563624};
const lot={
  closed:true,door:{x:0,z:-8},path:[],openings:[],drives:[],beds:[],
  poly:[{x:-7,z:0},{x:7,z:0,edge:'street'},{x:7,z:-9},{x:-7,z:-9}],
};
const site={roads:[],obstacles:[]}, ground=p=>({...p,y:0});

test('bed stays inside a low-slope Czech village lot and away from reserved uses',()=>{
  const pick=(plan=lot,local=site)=>kitchenGarden(home,local,plan,ground);
  const a=pick();
  assert.ok(a && a.kind===0);
  assert.deepEqual(pick(),a);
  assert.equal(kitchenGarden({...home,_cz:CITY},site,lot,ground),undefined);
  for (const patch of [{closed:false},{yard:{}},{sprinkler:{}}]) assert.equal(pick({...lot,...patch}),undefined);
  const house={o:[[-7,0],[7,0],[7,-9],[-7,-9]]};
  assert.equal(pick(lot,{...site,obstacles:[[house,.5,'buildings']]}),undefined);
  assert.equal(kitchenGarden(home,site,lot,p=>({...p,y:p.x*.15})),undefined);
  assert.equal(kitchenGarden(home,site,lot,ground,{classAt:()=>1}),undefined);
  const occupied=pick({...lot,beds:[a]});
  assert.ok(Math.hypot(occupied.x-a.x,occupied.z-a.z)>2);
  assert.ok(pick({...lot,openings:[{a:lot.poly[0],b:lot.poly[1],kind:'drive'}]}).z< -3.35);
});

async function cast(t) {
  const base=new URL('../public/assets/people/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('hg/manifest.json',base)));
  t.mock.method(globalThis,'fetch',async f=>new Response(await readFile(new URL(f,base))));
  t.after(clearPeople);
  const avatars=[];
  for (const id of ['hg_jana','hg_alena','hg_daniela']) {
    const meta=manifest.avatars.find(a=>a.id===id);
    assert.ok(meta.sex==='f' && meta.ageYears>=65);
    const av=await loadHG('',meta,new Texture(),true);
    avatars.push(av);
  }
  return avatars;
}

test('entire gesture cycles maintain grip and cane support on sloping terrain',async t=>{
  const avatars=await cast(t);
  for (const slope of [-.06,0,.06]) for (const [kind,av] of avatars.entries()) {
    const height=(x,z)=>z*slope;
    const person=new Gardener(av,kind,height);
    const {rig,figure,tool}=person;
    const before=av.rig.bones.map(b=>b.quaternion.toArray());
    let last,planted=0,highest=-Infinity,lowest=Infinity;
    for (let frame=0;frame<690;frame++) {
      person.update(frame/30,4);
      figure.updateMatrixWorld(true);
      const tip=new Vector3(0,0,[0,.118,.033][kind]).applyMatrix4(tool.matrixWorld);
      const above=tip.y-height(tip.x,tip.z)-(kind?soilHeight:0);
      highest=Math.max(highest,above);
      lowest=Math.min(lowest,above);
      if (!kind && Math.abs(above)<1e-6) {
        if (last) {
          assert.ok(last.distanceTo(tip)<.00001);
          planted++;
        }
        last=tip;
      } else last=null;
      for (const {hand,centre} of kind?[rig.left,rig.right]:[rig.right]) {
        const grip=centre.clone().applyMatrix4(hand.matrixWorld).sub(tool.position)
          .applyQuaternion(tool.quaternion.clone().invert());
        const gap=Math.hypot(grip.x,grip.z,kind?0:grip.y-person.length);
        assert.ok(gap<.006,av.id+' frame '+frame+' grip '+gap);
        assert.ok(grip.y>.45 && grip.y<=person.length+.001);
      }
      if (kind) assert.ok(Math.abs(tip.x)<.27 && tip.z<-.06 && tip.z>-.86);
    }
    assert.ok(highest>.04);
    if (!kind) assert.ok(Math.abs(lowest)<1e-6 && planted>320);
    else assert.ok(lowest<-.012 && lowest>-.055);
    assert.deepEqual(av.rig.bones.map(b=>b.quaternion.toArray()),before);
    person.dispose();
  }
});

test('summer stream keeps one resident per identity and releases grass masks and actors',async t=>{
  await cast(t);
  const saved={...climate};
  t.after(()=>{overrideTod(null);Object.assign(climate,saved);});
  const village=new VillageGardens(), scene=new Scene(), contacts=new GardenContacts();
  const stream={world:{scene,terrain:{heightAt:()=>0}},contacts,revision:0};
  const a=kitchenGarden(home,site,lot,ground);
  const b={...a,x:a.x+15};
  village.sites.add(a);
  village.sites.add(b);
  Object.assign(climate,{cropDay:194,rain:0,snow:0,bare:false});
  overrideTod(.5);
  village.update(stream,a);
  const plot=village.plots.get(a);
  assert.ok(plot.person);
  assert.ok(!village.plots.get(b).person);
  assert.equal(scene.children.length,2);
  assert.equal(contacts.floor(a.x,a.z+.5,Infinity),0);
  assert.equal(contacts.floor(a.x,a.z-.63,Infinity),0);
  assert.equal(contacts.floor(a.x,a.z-1.6,Infinity),-Infinity);
  village.update(stream,b);
  assert.equal(plot.person,null);
  assert.ok(village.plots.get(b).person);
  overrideTod(.95);
  village.update(stream,a);
  assert.ok(!village.plots.get(b).person && scene.children.length===2);
  overrideTod(.52);
  climate.rain=.75;
  village.update(stream,a);
  assert.ok(!plot.person);
  climate.rain=0;
  village.update(stream,a);
  assert.ok(plot.person);
  village.drop(a);
  assert.equal(scene.children.length,1);
  assert.equal(contacts.floor(a.x,a.z+.5,Infinity),-Infinity);
  climate.cropDay=285;
  village.update(stream,b);
  assert.equal(scene.children.length,0);
  assert.equal(contacts.paths.size,0);
  assert.equal(village.plots.size,0);
});

test('actual Czech parcels keep their residents through refits, surveying and a warp',async t=>{
  const { loadCity }=await import('../js/geo.js');
  const { Terrain }=await import('../js/terrain.js');
  const { fetchGrid }=await import('../js/mapgrid.js');
  const { GroundClass, decodeRLE }=await import('../js/groundclass.js');
  const { GardenStream }=await import('../js/garden-stream.js');
  await cast(t);
  const saved={...climate};
  Object.assign(climate,{cropDay:196,rain:0,snow:0,bare:false});
  overrideTod(.61);
  t.after(()=>{overrideTod(null);Object.assign(climate,saved);});
  const data=new URL('../public/',import.meta.url);
  t.mock.method(globalThis,'fetch',async path=>{
    const base=path.startsWith('data/') ? data : new URL('assets/people/',data);
    return new Response(await readFile(new URL(path,base)));
  });
  const city=await loadCity('data/regions/cz/manifest.json'), terrain=new Terrain(city.tile);
  await city.ensureTiles(1800,-4100);
  terrain.grids.set('0,-1',new Int16Array(await fetchGrid(city.gridDir,'terrain',0,-1,terrain.n)));
  const ground=new GroundClass();
  const grid=await readFile(new URL('data/ground/0_-1.bin',data));
  ground.grids.set('0,-1',decodeRLE(grid.buffer.slice(grid.byteOffset,grid.byteOffset+grid.byteLength),1200**2));
  const scene=new Scene(), stream=new GardenStream({city,terrain,ground,scene},'cz');
  t.after(()=>stream.dispose());
  for (const [id,name] of [[141563624,'hg_jana'],[141566688,'hg_alena'],[141563540,'hg_daniela']]) {
    const f=city.buildings.find(o=>o._id===id);
    const focus={x:f.o[0][0],z:f.o[0][1]};
    function scan(distance) {
      stream.scan([[distance,f]],{focus,models:new Map(),drawR:230,prefetch:true});
      for (let i=0;i<8 && stream.queue.length;i++) stream.step(focus,.016);
    }
    scan(18);
    const site=stream.live.get(id).plan.kitchen;
    const plot=stream.village.plots.get(site), person=plot.person;
    assert.equal(person.av.id,name);
    assert.equal(ground.classAt(site.x,site.z),0);
    scan(60);
    assert.equal(stream.live.get(id).detail,false);
    assert.equal(stream.village.plots.get(site).person,person);
    stream.surveyed(id,true);
    assert.equal(stream.village.plots.size,0);
    assert.equal(person.figure.parent,null);
    stream.surveyed(id,false);
    stream.step(focus,.016);
    assert.equal(stream.village.plots.get(site).person.av.id,name);
    stream.step({x:focus.x+130,z:focus.z},.016);
    assert.equal(stream.village.plots.size,0);
    assert.equal(stream.village.sites.size,0);
    assert.equal(stream.contacts.paths.size,0);
    assert.equal(scene.children.length,0);
  }
});
