import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { pointOn } from '../js/corridorgeom.js';
import './car-canvas.mjs';

const { driveStep, kindOf, makeCarMesh } = await import('../js/vehicles.js');
const { bridgeContact } = await import('../js/bridge-rail-contact.js');
const { railPlan, roadRail, STRIDE } = await import('../js/bridge-rails.js');
const { drawBridgeRails } = await import('../js/bridge-rail-mesh.js');
const coast={gas:0,steer:0,brake:false};

function carAt(x,z,y,heading,speed,mesh=false) {
  const {len,wid}=kindOf('octavia');
  const car={x,z,y,kind:'octavia',len,wid,heading,speed,steer:0,damage:0};
  if (mesh) {
    const {group,wheels}=makeCarMesh(0x3566ac,'octavia');
    Object.assign(car,{mesh:group,wheels});
  }
  return car;
}

test('Kyjevská over Na Okrouhlíku, measured free edge and protected deck', async t=>{
  const world=await localWorld(t,['0,-1','0,0'],{x:2392,z:-118});
  const bridge=world.city.roads.find(r=>r.br && r.d && r.p[0][0]===2432.4 && r.p[0][1]===164.8);
  assert.equal(bridge.n,'Kyjevská');
  assert.equal(bridge.w,8.5);
  const {x,z,tx,tz}=pointOn(bridge,280);
  const y=world.surfaceY(x,z,230).y;
  const bottom=world.surfaceY(x,z,221).y;
  assert.ok(y>227 && y<228 && y-bottom>6);
  const across=c=>(c.z-z)*tx-(c.x-x)*tz;
  const heading=angle=>Math.atan2(tz*Math.sin(angle)-tx*Math.cos(angle),-tx*Math.sin(angle)-tz*Math.cos(angle));

  await t.test('both folded faces follow the mesh and clear the traffic below',()=>{
    const runs=railPlan(bridge,world.terrain);
    assert.equal(runs.length,2);
    const points=[];
    drawBridgeRails({at(){},triFacing(...p){
      points.push(p.slice(0,3),p.slice(3,6),p.slice(6,9));
    }},bridge,world.terrain,{r:0,g:0,b:0});
    for (const {v} of runs) {
      let i=0;
      while (v[i+6]<280) i+=STRIDE;
      const [a,b,h,nx,nz]=v.slice(i,i+5);
      assert.ok(Math.abs(Math.abs(across({x:a,z:b}))-4.25)<1e-6);
      for (const [u,k] of [[.242,.48],[.16,.60],[.242,.68],[.13,1.08]]) {
        assert.ok(points.some(([X,Y,Z])=>Math.hypot(X-a-u*nx,Z-b-u*nz,Y-h-k)<1e-6));
      }
      const c=carAt(a+nx,b+nz,h,heading(0),0,true);
      // Measure clearance parallel to the grade. A level car here has
      // its uphill rear wheel several centimetres closer to the rail.
      c._gp=(v[i+STRIDE+2]-v[i-STRIDE+2])/(v[i+STRIDE+6]-v[i-STRIDE+6]);
      assert.ok(bridgeContact(world,c,{}));
      for (const height of [bottom,h+1.12,h-3]) {
        c.y=height;
        const out={};
        assert.ok(!bridgeContact(world,c,out),JSON.stringify({height,h,out}));
      }
    }
    const c=carAt(x+tz*9,z-tx*9,bottom,heading(Math.PI/2),14,true);
    for(let i=0;i<90;i++) {
      driveStep(c,coast,1/60,world,[]);
      assert.ok(!c.impactV && !c.damage && !c.air && c.y<222);
    }
    assert.ok(across(c)>7);
  });

  await t.test('free edge, real surfaces and contact tracks, no rail lookup',()=>{
    // Use the unmodified two-level city for both pavement and wall probes.
    // Omit only the index consumed by the additional whole-car barrier pass.
    const open={surfaceY:world.surfaceY.bind(world),collide:world.collide.bind(world),terrain:world.terrain};
    for (const hz of [20,30,60,120]) for (const side of [-1,1]) {
      const c=carAt(x,z,y,heading(side*Math.PI/2),12,true);
      let partial=false,flight=0,lastVy=0,firstSpeed,landed=false,minPitch=0;
      for (let i=0;i<2*hz;i++) {
        const lastY=c.y;
        driveStep(c,c.air ? {gas:-1,steer:1,brake:true} : coast,1/hz,open,[]);
        const contacts=c._ride.wheels.filter(w=>w.grounded).length;
        if (contacts===2) partial=true;
        assert.ok(Math.abs(c.y-lastY)<.7,'snapped between decks');
        if (c.air) {
          minPitch=Math.min(minPitch,c._gp);
          assert.equal(contacts,0);
          firstSpeed ??= c.vGround;
          assert.ok(Math.abs(c.vGround-firstSpeed)<1e-7);
          if (flight) assert.ok(Math.abs(c._vy-lastVy+9.81/hz)<1e-6);
          flight=c.air;
          lastVy=c._vy;
        } else if (flight) {
          assert.ok(c._thump && c._sag && minPitch<-.2);
          assert.equal(contacts,4);
          assert.equal(c.y,world.surfaceY(c.x,c.z,c.y).y);
          assert.ok(c.y<222 && side*across(c)>15);
          landed=true;
          break;
        }
      }
      assert.ok(partial && landed && flight>.9 && lastVy< -10);
      console.log('fall',hz,side,flight.toFixed(3),lastVy.toFixed(2),c.y.toFixed(2));
    }
  });

  await t.test('depart past the actual end of the rail with all collisions enabled',()=>{
    const p=pointOn(bridge,294);
    for (const hz of [20,30,60,120]) {
      const start=world.surfaceY(p.x,p.z,y).y;
      const c=carAt(p.x,p.z,start,heading(-22*Math.PI/180),13,true);
      let air=0,vy=0;
      for (let i=0;i<hz*2.5 && !c._thump;i++) {
        const last=c.y;
        driveStep(c,coast,1/hz,world,[]);
        assert.ok(!c.impactV && !c.damage && Math.abs(c.y-last)<.6);
        if (c.air) {
          assert.ok(c._ride.wheels.every(w=>!w.grounded));
          air=c.air;
          vy=c._vy;
        }
      }
      console.log('open end',hz,start.toFixed(2),air.toFixed(3),vy.toFixed(2),c.y.toFixed(2));
      assert.ok(c._thump && c._sag && !c.air && air>.65 && vy< -8 && c.y<221);
      assert.equal(c.y,world.surfaceY(c.x,c.z,c.y).y);
    }
  });

  await t.test('rigid body stops a square hit and deflects a glancing blow',()=>{
    world.applyHit=()=>assert.fail('rail impact demolished a building');
    for (const hz of [20,30,60,120]) for (const speed of [9,30]) {
      const crashes=[];
      for (const degrees of [90,-20]) {
        const c=carAt(x,z,y,heading(degrees*Math.PI/180),speed,true);
        let hit;
        for (let i=0;i<hz*1.5;i++) {
          driveStep(c,coast,1/hz,world,[]);
          assert.ok(Math.abs(across(c))<3.35 && !c.air && c.y>225,
            JSON.stringify({hz,speed,degrees,i,across:across(c),air:c.air,y:c.y,surf:c._surf}));
          if (c.impactV) {
            hit={impact:c.impactV,ground:c.vGround,yaw:c.yaw,damage:c.damage};
            break;
          }
        }
        assert.ok(hit,JSON.stringify({hz,speed,degrees}));
        crashes.push(hit);
      }
      const [square,skew]=crashes;
      console.log('impact',hz,speed,JSON.stringify(crashes));
      assert.ok(square.impact>speed*.85 && square.ground<speed*.5);
      assert.ok(skew.impact<square.impact*.55 && skew.ground>speed*.55);
      assert.ok(Math.abs(skew.yaw)>.2 && square.damage>skew.damage);
    }
  });
});

test('trimmed ends, terminal contact and exceptions for separately modelled spans',()=>{
  const r={p:[[60,0],[60,80]],br:1,d:1,w:8,t:'tertiary',_len:80,_j0:5,_j1:8};
  const terrain={ready:()=>true,heightAt:()=>220};
  const world={terrain,city:{chunkIndex:new Map([['0,0',{roads:[r]}]])}};
  for (const {v} of railPlan(r,terrain)) {
    assert.equal(v[1],5);
    assert.equal(v.at(1-STRIDE),72);
    const c=carAt(v[0],3,v[2],Math.PI,10);
    const hit={};
    assert.ok(bridgeContact(world,c,hit) && hit.nz<-.95);
    c.z=1;
    assert.ok(!bridgeContact(world,c,{}));
    c.z=30;
    c.y=v[2]+1.09;
    assert.ok(!bridgeContact(world,c,{}));
  }
  for (const o of [{t:'footway'},{t:'track'},{t:'motorway'},{rb:1},{d:0},{br:0}])
    assert.ok(!roadRail({...r,...o}));
});

test('ordinary downhill and uphill approaches keep their wheels at 20 to 120 Hz',()=>{
  for (const hz of [20,30,60,120]) for (const slope of [-.08,.08]) {
    const world={collide:()=>false,surfaceY:(x,z)=>({road:true,y:227-z*slope})};
    const car=carAt(0,0,227,0,30);
    for (let i=0;i<hz;i++) {
      driveStep(car,coast,1/hz,world,[]);
      assert.equal(car.air,0);
      assert.ok(car._ride.wheels.every(w=>w.grounded));
      assert.equal(car.y,227-car.z*slope);
    }
  }
});

test('moving across a gap keeps yaw and momentum, streaming and teleport re-seat',()=>{
  let level=228;
  const world={collide:()=>false,surfaceY:(x,z)=>({road:true,y:z<0 ? 221 : level})};
  const c=carAt(0,6,228,0,15);
  for (let i=0;i<45 && !c.air;i++) driveStep(c,coast,1/60,world,[]);
  assert.ok(c.air);
  c.yaw=.9;
  const speed=c.speed, z=c.z;
  for (let i=0;i<10;i++) driveStep(c,{gas:-1,steer:1,brake:true},1/20,world,[]);
  assert.ok(Math.abs(c.x)<1e-6 && Math.abs(c.z-z+speed*.5)<1e-6 && c.heading>.4);
  const restored={...c,_ride:null,_roadContact:{},y:221};
  driveStep(restored,coast,1/60,world,[]);
  assert.ok(!restored.air && !restored._vy && !restored._thump && restored.y===221);
  c.z=100;
  driveStep(c,coast,1/60,world,[]);
  assert.ok(!c.air && !c._vy && c.y===228);
  level=221;
  driveStep(c,coast,1/60,world,[]);
  assert.ok(!c.air && !c._vy && c.y===221 && !c._thump);
});

test('a same-level entrance interrupts only its side, including across a chunk boundary',async t=>{
  const {JUNCTIONS}=await import('../js/geo.js');
  const r={p:[[118,0],[118,45],[118,90]],br:1,d:1,w:8,t:'tertiary',_len:90};
  const link={p:[[118,45],[135,45]],d:1,w:6,t:'service',_len:17};
  const old=JUNCTIONS.get('0,0');
  t.after(()=>old ? JUNCTIONS.set('0,0',old) : JUNCTIONS.delete('0,0'));
  JUNCTIONS.set('0,0',[{padR:7,arms:[{r,s:45,end:false},{r:link,s:0,end:true}]}]);
  const terrain={ready:()=>true,heightAt:()=>220};
  const world={terrain,city:{chunkIndex:new Map([['0,0',{roads:[r,link]}]])}};
  const runs=railPlan(r,terrain);
  assert.equal(runs.length,3);
  const c=carAt(122,45,runs[0].v[2],Math.PI/2,4);
  assert.ok(!bridgeContact(world,c,{}));
  c.x=114;
  assert.ok(bridgeContact(world,c,{}));
});

test('Sedlice interchange, both roadside beams meet the one deck rail at its actual height',async t=>{
  const {barrierPlan}=await import('../js/mwplan.js');
  const world=await localWorld(t,['-1,-3'],{x:-1159.7,z:-13377.6});
  const {city,terrain}=world;
  const deck=city.roads.find(r=>r.br && r.t==='motorway_link' &&
    r.p[0][0]===-1159.7 && r.p[0][1]===-13377.6);
  assert.ok(roadRail(deck));
  const runs=railPlan(deck,terrain);
  assert.equal(runs.length,2);
  const v=runs[1].v;
  const plan=['-10,-112','-11,-112'].flatMap(key=>
    barrierPlan(city.chunkIndex.get(key),key,terrain,0,city));
  assert.ok(!plan.some(r=>r.id===deck._id),'second motorway collision on the same deck');
  for (const entering of [true,false]) {
    const node=entering ? deck.p[0] : deck.p.at(-1);
    const ramp=city.roads.find(r=>r.t==='motorway_link' && !r.br &&
      r.p.at(entering ? -1 : 0).every((n,i)=>n===node[i]));
    const i=entering ? 0 : v.length-STRIDE;
    const x=v[i]+.17*v[i+3], z=v[i+1]+.17*v[i+4];
    const aligned=plan.find(run=>{
      if (run.id!==ramp._id || (run.ends & (entering ? 2 : 1))) return false;
      const j=entering ? run.v.length-STRIDE : 0;
      return Math.hypot(run.v[j]-x,run.v[j+1]-z,run.v[j+2]-v[i+2])<.001;
    });
    assert.ok(aligned,'no full height joint at '+node);
  }
  const {x,z,tx,tz}=pointOn(deck,28);
  const c=carAt(x,z,world.surfaceY(x,z,237).y,Math.atan2(-tx,-tz),12,true);
  for (let i=0;i<60;i++) {
    driveStep(c,coast,1/60,world,[]);
    assert.ok(!c.air && !c.impactV && c.y>235);
  }
});
