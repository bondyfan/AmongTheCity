import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { stubVehicles } from './flow-harness.mjs';
import { pointOn } from '../js/corridorgeom.js';
import { climate } from '../js/climate.js';

const { Traffic } = await import('../js/traffic.js');
const { bodyGap, makeRoom } = await import('../js/traffic-clearance.js');
const { kindOf } = await import('../js/vehicles.js');
const { bridgeContact } = await import('../js/bridge-rail-contact.js');
const dt = 1/20;
const gap = (p,b) => bodyGap(p.sx,p.sz,p.sh,p.body.len,p.body.wid,
  b.x,b.z,b.heading ?? 0,b.len ?? 1.1,b.wid ?? 1.1);

test('only the driver blocking the crossing yields, preserving the gap until clear',()=>{
  const sys={_obst:[],_targets:[],people:[]};
  function driver(x,z,h) {
    return {sx:x,sz:z,sh:h,px:x,pz:z,ph:h,sy:0,edge:{len:120},route:[],seed:0,bArc:10,
      body:{x,z,heading:h,len:4.6,wid:1.8,speed:0}};
  }
  // Reversing the diagonal car would put its tail across the other lane.
  const p=driver(0,0,Math.PI), other=driver(.81,3.5,-1.041);
  for (let i=0;i<240;i++) {
    if (i===36) sys.people.push({x:0,z:-4,y:0});
    if (i===72) sys.people=[];
    assert.ok(!makeRoom(sys,other,[p],dt));
    const held=makeRoom(sys,p,[other],dt);
    if (sys.people.length) assert.equal(p.body.z,p.sz);
    if (i>140) assert.ok(held && Math.abs(p.sz+2)<.001 && !p.reverse);
    p.pz=p.sz;
    p.sz=p.body.z;
  }
  assert.ok(!makeRoom(sys,p,[],dt));
  assert.ok(!p.gaveWay);
});

function fixture(world, bridge, lower) {
  const vehicles = stubVehicles(), add = vehicles.add;
  vehicles.add = function(kind,...args) {
    const c = add.call(this,kind,...args);
    const {len,wid} = kindOf(kind);
    return Object.assign(c,{len,wid});
  };
  const roads = [bridge,bridge._ap1.road,lower].map(r=>({...r}));
  const tr = new Traffic({roads,signals:[]},vehicles,world);
  let now = 100;
  tr.clock = () => now;
  tr._simT = now;
  tr.maxCars = 0;
  tr._scanT = Infinity;
  const towards = tr.edges.find(e=>e.road===roads[0] && e.offSign===1);
  const leaving = towards.b.out.find(e=>e!==towards.twin);
  const under = tr.edges.find(e=>e.road===roads[2] && e.offSign===1);
  const player = {x:2377.9,z:-112.8,y:227.2,footId:'me',half:2.3};
  function onDeck(s,offset) {
    const {x,z,tx,tz} = pointOn(bridge,s);
    return {x:x-tz*offset,z:z+tx*offset,y:player.y};
  }
  function put(key,kind,e,startS,speed,stops=[]) {
    const route = [{e,base:-startS,turnIn:0,turnOut:0}];
    let len = e.len-startS;
    if (e===towards) {
      route.push({e:leaving,base:len,turnIn:0,turnOut:0});
      len+=leaving.len;
    }
    const p = tr._fixed({key,seed:kind==='bus'?4:1,kind,t0:now,tEnd:now+120,vK:1,route,startS,len,stops});
    if (kind!=='bus') p.stops=null;
    tr._nomTo(p,now);
    tr._attach(p,now,tr._nomPose(p,now));
    assert.ok(p.car,key+' admitted');
    p.car.speed=p.body.speed=speed;
    return p;
  }
  const car = put('middle','octavia',towards,271,0);
  const line = put('28','bus',towards,232,11,[{arc:74,dwell:6}]);
  tr.actors = [player];
  function step() {
    now+=dt;
    tr.update(dt,player,null);
  }
  return {car,line,tr,player,onDeck,step,
    opposite:speed=>put('opposite','bus',towards.twin,towards.len-286,speed),
    below:()=>put('lower','octavia',under,1,6)};
}

test('Kyjevská: return from an interrupted pass between two buses, without shuttling',async t=>{
  const world = await localWorld(t,['0,-1','0,0'],{x:2377,z:-109});
  world.interiors={hidden:new Set()};
  const bridge = world.city.roads.find(r=>r.br && r.d && r.p[0][0]===2432.4 && r.p[0][1]===164.8);
  const lower = world.city.roads.find(r=>r.n==='Na Okrouhlíku' && r.p[0][0]===2383.8 && r.p[1][0]===2370.2);
  const {wet,rain} = climate;
  t.after(()=>Object.assign(climate,{wet,rain}));
  climate.wet=climate.rain=1;
  const cases=[
    {name:'already enough turning space',speed:0},
    {name:'one reverse opens the turn',speed:7},
    {name:'a parked vehicle occupies the exit',speed:7,wall:true},
    {name:'a walker behind the bus prevents reversing',speed:5,rear:true},
  ];
  for (const scenario of cases) await t.test(scenario.name,()=>{
    const blocked=scenario.wall || scenario.rear;
    const {car,line,tr,player,onDeck,step,opposite,below} = fixture(world,bridge,lower);
    let bus,under,min=Infinity,foot=Infinity,reverse=0,wasBacking=false,dwell=0,right=false;
    const wall = {...onDeck(280,2),heading:car.sh,len:2,wid:2.2};
    const walker = onDeck(291.5,-2.1);
    for (let i=0;i<(blocked?74:58)/dt;i++) {
      // The local clock and route are fixed. Let the driver actually signal
      // and steer out. Admit the other bus after the pass has started.
      if (!bus && car.pass?.d>=5) bus=opposite(scenario.speed);
      if (i===220) {
        under=below();
        if (scenario.wall) tr.parkedHulls=[wall];
        if (scenario.rear) tr.people=[walker];
      }
      if (i>=320 && i<344) Object.assign(player,onDeck(282.9,1.39+2.2*(i-319)/24));
      if (blocked && i===640) {
        assert.ok(car.sR<6 && Math.abs(car.body.speed)<.05);
        assert.equal(reverse,0);
        tr.parkedHulls=[];
        tr.people=[];
      }
      step();
      if (!bus) continue;
      const drivers=[car,line,bus];
      for (const [j,p] of drivers.entries()) {
        assert.ok(tr.cars.has(p.car) && p.car.ai===p);
        assert.equal(p.car.mesh.position.x,p.car.x);
        assert.equal(p.car.mesh.position.z,p.car.z);
        assert.equal(p.sx,p.body.x);
        assert.equal(p.sz,p.body.z);
        assert.ok(Math.hypot(p.sx-p.px,p.sz-p.pz)<1.4);
        assert.ok(!bridgeContact(world,{...p.body,y:p.sy},{}));
        foot=Math.min(foot,gap(p,player));
        if (tr.parkedHulls?.length) assert.ok(gap(p,wall)>.08);
        if (tr.people?.length) assert.ok(gap(p,walker)>.08);
        for (const o of drivers.slice(j+1)) min=Math.min(min,gap(p,o.body));
      }
      if (bus.body.speed<-.08 && !wasBacking) reverse++;
      wasBacking=bus.body.speed<-.08;
      if (line.atStop>=0) dwell+=dt;
      if (car.body.steer>.4 && car.body.speed>.3 && car.sR>5.5) right=true;
      if (i===245) assert.ok(under.sR>5 && car.sy-under.sy>4);
      if (i>=300 && i<(blocked?640:320)) {
        assert.ok(car.sR<6 && Math.abs(bus.body.speed)<.05 && Math.abs(line.body.speed)<.05);
      }
    }
    assert.ok(bus && min>.19 && foot>.3,JSON.stringify({min,foot}));
    assert.equal(reverse,scenario.speed ? 1 : 0);
    assert.ok(right && dwell>=4.9 && line.stand===1,'turn, serve stop and depart');
    assert.ok(car.sR>35 && line.sR>76 && bus.sR>35,JSON.stringify([car.sR,line.sR,bus.sR]));
  });
});
