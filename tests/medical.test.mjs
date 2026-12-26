import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createLayer } from '../js/incidents/medical.js';
import { createIncidents } from '../js/incidents/index.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene } = await import('three');
const { Ambulance } = await import('../js/ambulance.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { makeCitizen } = await import('../js/citizen.js');

const site={id:1,buildingId:'test',x:0,z:6,y:1,groundY:0,radius:7,intensity:1,age:.05,phase:'ignite'};

test('empty or stale incidents never create patients, a ticket is requested once per person',()=>{
  let requests=0;
  const ctx={};
  const layer=createLayer(ctx);
  layer.update(.1,[site]);
  ctx.peds={peds:[]};
  ctx.ambulance={request(){requests++;return true;}};
  layer.update(.1,[site]);
  assert.equal(requests,0);
  const p={free:1,x:1,z:5,state:'down',mesh:{visible:true}};
  ctx.peds.peds.push(p);
  layer.update(.1,[site,{...site,id:2,age:30,phase:'burn'}]);
  assert.equal(requests,0,'a late arrival is not a victim');
  layer.update(.1,[{...site,id:3},{...site,id:4}]);
  layer.update(.1,[{...site,id:3},{...site,id:5}]);
  assert.equal(requests,1);
  layer.reset();
  layer.update(.1,[site]);
  layer.dispose();
  layer.update(.1,[site]);
  assert.equal(requests,2);
});

function setup(t) {
  const scene=new Scene(), occupants=[], hits=[], transfers=[];
  const world={scene,interiors:{occupants}},traffic={edges:[],world,cars:[]};
  let a={x:-300,z:0,out:[],inn:[]};
  for(let x=-250;x<=400;x+=50) {
    const b={x,z:0,out:[],inn:[]};
    const edge={a,b,len:50,speed:14,fdx:1,fdz:0,ldx:1,ldz:0,pts:[[a.x,0],[x,0]],cum:[0,50],offSign:1};
    traffic.edges.push(edge); a.out.push(edge); b.inn.push(edge); a=b;
  }
  const vehicles={cars:new Set(),add(kind,x,z,heading) {
    const car={kind,x,z,heading,mesh:new Scene()};
    scene.add(car.mesh); this.cars.add(car);return car;
  },remove(car) {scene.remove(car.mesh);this.cars.delete(car);}};
  const peds=Object.assign(Object.create(Pedestrians.prototype),{
    scene,peds:[],terrain:{heightAt:()=>0},_spawnBlood(){},panic(){},
    onPedHit(p){hits.push(p);ambulance.request(p);},
    onPedKilled(p){ambulance.request(p);},
    transfer(p){transfers.push(p);Pedestrians.prototype.transfer.call(this,p);},
  });
  const ambulance=new Ambulance({peds,scene,traffic,vehicles,hospital:{x:308,z:4}});
  let clock=0;
  ambulance.clock=()=>clock;
  ambulance.rescueRoll=()=>.85;
  ambulance._ambientAt=Infinity;
  function person(x,{resident=false,y=0}={}) {
    const cit=makeCitizen({seed:200+x,archetype:'m30'}),mesh=cit.group;
    scene.add(mesh);mesh.position.set(x,y,6);
    const p={cit,x,y,z:6,mesh,heading:1.2,hp:100,free:resident?0:1,dead:false,state:'walk',
      dispose:cit.dispose,lieY:0,standPose:cit.standPose,ragdollPose:cit.ragdollPose};
    if (resident) {p.model={};occupants.push(p);} else peds.peds.push(p);
    return p;
  }
  const ctx={scene,world,peds,ambulance};
  const system=createIncidents(ctx,{'./medical.js':async()=>({createLayer})});
  function tick(n=1) {
    for(let i=0;i<n;i++) {
      clock+=1/30;
      for (const p of peds.peds) if (!p.carried && p.state!=='walk') peds._ragStep(p,1/30);
      system.update(1/30);
      ambulance.update(1/30,{x:2,z:23});
    }
  }
  t.after(()=>{
    system.dispose(); ambulance.reset();
    for (const p of [...peds.peds,...occupants]) p.dispose();
  });
  return {ambulance,system,ctx,tick,hits,transfers,person,occupants};
}

test('overlapping breaches injure actual walkers and an occupant once, with two nearby crews and one funeral handover',async t=>{
  const {ambulance:s,system,tick,hits,transfers,person,occupants}=setup(t);
  await system.ready;
  const light=person(9), critical=person(4,{resident:true}), down=person(1);
  const outside=person(17), upper=person(2,{y:18}),hidden=person(-2),riding=person(-4);
  hidden.mesh.visible=false;riding.carried=true;
  system.ignite(site);system.ignite({...site,buildingId:'next'});
  tick(2);
  assert.deepEqual(hits,[down,critical,light]);
  assert.ok(down.dead && !critical.dead && critical.hp<=25 && light.hp>50);
  assert.equal(occupants.length,0);
  assert.equal(s.calls.jobs.size,3);
  assert.ok([outside,upper,hidden,riding].every(p=>!p.rescueCase && p.hp===100));
  assert.ok(critical.residentCasualty && s.peds.peds.includes(critical));
  const jobs=[down,critical,light].map(p=>p.rescueCase);
  tick(6*30);
  assert.deepEqual(jobs.map(j=>!!j.unit),[true,true,false],
    JSON.stringify(jobs.map(j=>[j.p.state,j.p.hp,j.incidentId,j.unit?.mode,j.age])));
  assert.equal(new Set(s.cars).size,2);
  for (let i=0;i<320 && s.calls.jobs.size;i++) tick(30);
  assert.equal(s.calls.jobs.size,0);
  assert.equal(transfers.length,3);
  assert.ok([down,critical,light].every(p=>transfers.includes(p)));
  assert.ok(jobs[0].confirmed && jobs[0].funeralCall.completed);
  assert.equal(hits.length,3);
});

test('screening orders critical patients ahead of earlier stable tickets and backs off after a full queue',t=>{
  const {ctx,person,ambulance:s,tick}=setup(t);
  const layer=createLayer(ctx);
  const patients=[];
  for(let i=0;i<9;i++) {
    const p=person(i);
    p.state='down';p.hp=i===5?12:65;
    patients.push(p);
    if(i<8) s.request(p);
  }
  layer.update(.1,[site]);
  assert.equal(s.calls.jobs.size,8);
  assert.ok(!patients[8].rescueCase);
  tick(30);
  assert.equal(s.units.length,1);
  assert.equal(s.units[0].job.p,patients[5]);
  s.calls.finish(patients[0].rescueCase);
  layer.update(.3,[]);
  assert.equal(s.calls.jobs.size,8);
  assert.equal(patients[8].rescueCase.incidentId,site.id);
  s.calls.finish(patients[8].rescueCase);
  layer.update(.3,[site]);
  assert.ok(!patients[8].rescueCase);
  layer.dispose();
});

test('a resident comes down under building physics before transfer and cannot walk an absent street route',t=>{
  const {ctx,person,hits,occupants,ambulance:s}=setup(t);
  const resident=person(7,{resident:true,y:4});
  const layer=createLayer(ctx);
  layer.update(.1,[site]);
  assert.ok(!resident.dead && resident.hp<100 && occupants.includes(resident));
  const hp=resident.hp;
  resident.y=0;resident.mesh.position.y=0;
  layer.update(.3,[]);
  assert.equal(occupants.length,0);
  assert.equal(resident.hp,hp);
  assert.deepEqual(hits,[resident]);
  s.calls.finish(resident.rescueCase);
  for(let i=0;i<300;i++) ctx.peds._ragStep(resident,1/30);
  assert.equal(resident.state,'down');
  layer.dispose();
});
