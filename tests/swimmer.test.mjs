import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {WaterPlay}=await import('../js/boating/play.js');
const {ocean}=await import('../js/boating/navigation.js');
const {landing}=await import('../js/boating/swimmer.js');
const {swimPose}=await import('../js/boating/swim-pose.js');
const {Player}=await import('../js/player.js');
const {makeMaterials}=await import('../js/meshes.js');

function river(z=0) {
  const ring=(x,z,r,b)=>[[x,z],[r,z],[r,b],[x,b]];
  const w={o:ring(-250,0,250,80),i:[ring(40,20,50,30)]};
  const chunkIndex=new Map();
  for(let i=-2;i<=1;i++) for(let j=-1;j<=0;j++)
    chunkIndex.set(i+','+j,{water:[w],roads:[],paved:[]});
  const world={terrain:{ready:()=>true,heightAt:()=>10,tile:4800},
    city:{chunkIndex,waterways:[]},mats:makeMaterials(),supportY:()=>10,collide:()=>false};
  const scene=new Scene(), p=new Player(scene,0,z,Math.PI,'shore');
  const g=new WaterPlay(scene,world,null,p,{changed(){}});
  const s=g.waters,level=s.level(w,0,z);
  g.spawnIn=200;
  p.y=level;
  const input={keys:new Set(),moveX:0,moveZ:0};
  // Match the order of water control, walking and entry in stepGame.
  function tick(dt=1/60) {
    g.step(dt,input,0,1,0,false);
    if(!g.active) {
      p.update(dt,{input,world,camYaw:0,waterPlay:g});
      g.walkIn();
    }
  }
  return {p,g,w,s,world,level,input,tick};
}

test('depth follows the original shore, holes, a carved bed and the actual sea floor',()=>{
  const {s,w,world,level}=river();
  assert.ok(s.depth(w,0,.2,level)<.3);
  assert.ok(s.depth(w,0,1.3,level)>.6);
  assert.ok(s.depth(w,120,18,level)>1.3,'chunk edge is not a shore');
  assert.ok(s.depth(w,39.8,25,level)<.3,'island');
  world.terrain.heightAt=()=>level-2.2;
  assert.ok(s.depth(w,0,1.3,level)>2);
  world.terrain.heightAt=()=>-.42;
  assert.equal(s.depth(ocean,0,15,0),.42);
  assert.ok(s.depth({pool:true},0,1,level)>1.3);
});

for (const hz of [30,60]) test('walk, wade, swim and walk back through the hull exclusion strip at '+hz+' Hz',()=>{
  const {g,p,w,s,world,level,input,tick}=river(-.45);
  const heightAt=(_,z)=>z>=0 && z<=1.6 ? 10-.30*z : -Infinity;
  world.naturalBanks=world.wetlandBank={heightAt,dryAt:(x,z,y)=>heightAt(x,z)>=y-.065};
  world.supportY=(x,z)=>Number.isFinite(heightAt(x,z))?heightAt(x,z):10;
  p.y=10;
  assert.ok(!s.clear(0,1.5,w) && s.clear(0,1.5,w,.23,true));
  input.moveZ=1;
  let entered=false,afloat=false,back=false,maxDrop=0,maxPitch=0,intermediate=false;
  for(let i=0;i<12*hz;i++) {
    const y=p.y,pitch=p.mesh.rotation.x;
    tick(1/hz);
    maxDrop=Math.max(maxDrop,Math.abs(p.y-y));
    maxPitch=Math.max(maxPitch,Math.abs(p.mesh.rotation.x-pitch));
    if(g.swim) {
      assert.equal(g.packet().noReturn,1);
      assert.ok(!g.swim.climb,'a slope needs no pull-up');
      if(!afloat && p.grounded && !p.swimming) entered=true;
      if(g.swim.blend>.1 && g.swim.blend<.9) intermediate=true;
      if(p.swimming && p.mesh.rotation.x<-.8 && p.pos.z>5) { afloat=true; input.moveZ=-1; }
      if(afloat && p.grounded && !p.swimming) back=true;
    }
    if(back && !g.active && p.pos.z<-.1) break;
  }
  assert.ok(entered && intermediate && afloat && back);
  assert.ok(maxDrop<.17 && maxPitch<.2,JSON.stringify({maxDrop,maxPitch}));
  assert.ok(!g.active && p.grounded && !p.swimming && p.pos.z<0);
  assert.equal(p.mesh.rotation.x,0);
  assert.equal(g.packet(),null);
});

test('ankle-deep movement is faster than waist-deep movement and idle feet hold against current',()=>{
  const speed=[];
  for(const z of [.3,1.44]) {
    const {g,p,input,tick,s}=river(z);
    s.flow=()=>({fx:1,fz:0});
    assert.ok(g.walkIn());
    for(let i=0;i<90;i++) tick();
    assert.equal(p.pos.x,0);
    assert.ok(p.grounded && !p.swimming);
    input.moveX=1;
    for(let i=0;i<90;i++) tick();
    speed.push(p.speed);
    const packet=g.packet();
    assert.equal(packet.water.b,0);
    const peer=river().p;
    const r={cit:peer._cit,state:{...packet,wt:p.walkT,s:p.speed},x:p.pos.x,y:p.y,z,h:p.heading};
    assert.ok(g.pose(r,1/60));
    assert.equal(Math.abs(peer.mesh.rotation.x),0);
    assert.ok(Math.abs(peer.mesh.position.y-p.y)<1e-6);
  }
  assert.ok(speed[0]>speed[1]*1.4);
});

test('waterline jitter cannot flip the gait every tick, swimming rolls and alternates the arms',()=>{
  const {g,s,p,tick}=river(8);
  let d=1.12;
  s.depth=()=>d;
  assert.ok(g.walkIn());
  for(const depth of [1.01,1.04,.98,1.03]) { d=depth; tick(); assert.ok(p.swimming); }
  d=.90; tick();
  for(const depth of [.99,1.05,1,1.04]) { d=depth; tick(); assert.ok(!p.swimming); }
  const j=p._cit.parts;
  swimPose(p._cit,0,0,0,0,0,1);
  assert.ok(j.armR.rotation.x>j.armL.rotation.x+2 && p.mesh.rotation.z>0);
  swimPose(p._cit,0,0,0,0,Math.PI,1);
  assert.ok(j.armL.rotation.x>j.armR.rotation.x+2 && p.mesh.rotation.z<0);
  swimPose(p._cit,0,0,0,0,Math.PI/2,1);
  assert.ok(Math.abs(j.armL.rotation.z)>1 && Math.abs(j.armR.rotation.z)<.5);
});

test('a normal Space jump splashes once at contact, dips, recovers and cannot repeat on exit',()=>{
  const {g,p,world,level,input,tick}=river(8);
  const sounds=[];
  p.onLeap=sound=>sounds.push(sound);
  input.keys.add('Space');
  const impacts=[];
  const burst=g.fx.burst.bind(g.fx);
  g.fx.burst=(x,y,z,k,impact)=>{ if(impact) impacts.push(k); burst(x,y,z,k,impact); };
  tick();
  assert.ok(!g.active && p.jumped && p.vy>0);
  let deepest=0,air=false;
  for(let i=0;i<200;i++) {
    tick();
    if(g.swim?.fall) {
      assert.equal(impacts.length,0);
      assert.equal(g.world.mats.water.uniforms.uContact.value.w,0);
      air=true;
    }
    deepest=Math.max(deepest,level-p.y);
  }
  assert.ok(air && p.swimming && !p.jumped && p._spaceWas);
  assert.equal(impacts.length,1);
  assert.deepEqual(sounds,['jump']);
  assert.ok(impacts[0]>.75 && deepest>1.39 && deepest<1.8);
  assert.ok(Math.abs(level-p.y-1.29)<.1);
  g.reset();
  world.supportY=()=>10;
  p.pos.z=-1;
  tick();
  assert.ok(p.grounded && !p.jumped && !p.swimming);
});

test('a hard shallow landing bends the legs, stays on the bed and throws less spray than deep water',()=>{
  function drop(z) {
    const {p,g,tick,level}=river(z);
    p.vy=-8; p.grounded=false; p.jumped=true;
    assert.ok(g.walkIn());
    let knee=0;
    for(let i=0;i<24;i++) {
      tick();
      assert.ok(p.y>=level-g.swim.depth-.001);
      knee=Math.min(knee,p._cit.parts.kneeL.rotation.x);
    }
    return {k:g.fx.hit.k,knee,grounded:p.grounded};
  }
  const shallow=drop(.28),deep=drop(12);
  assert.ok(shallow.grounded && shallow.knee<-.65 && shallow.k<deep.k);
});

test('a blocked or high exit cannot teleport the player and reversing releases them',()=>{
  const {p,g,s,level,input,world,tick}=river(.15);
  world.supportY=()=>level+3;
  assert.equal(landing(s,0,0,0,level),null);
  world.supportY=()=>10;
  world.collide=q=>{ q.z+=.52; return true; };
  g.walkIn();
  input.moveZ=-1;
  for(let i=0;i<75;i++) tick();
  assert.ok(g.active && !g.swim.climb && p.pos.z>=0 && p.speed===0);
  input.moveZ=1;
  for(let i=0;i<120;i++) tick();
  assert.ok(p.pos.z>2 && p.swimming);
});

test('a pier has a passable outer margin and a staged pull-up onto the deck',()=>{
  const {p,g,level,input,world,tick}=river(9.07);
  world.piers={floor:(_,z)=>z<9?level+.47:-Infinity,blocked:(_,z,r)=>z<9+r,live:new Map()};
  world.supportY=(_,z)=>z<9?level+.47:level-2;
  assert.ok(g.walkIn());
  input.moveZ=1;
  for(let i=0;i<55;i++) tick();
  assert.ok(p.pos.z>9.7 && p.swimming && !g.swim.climb);
  input.moveZ=-1;
  let knee=false,wasClimbing=false;
  for(let i=0;i<220 && g.active;i++) {
    tick();
    if(g.swim?.climb) {
      wasClimbing=true;
      if(p._cit.parts.kneeR.rotation.x<-.86) knee=true;
    }
  }
  assert.ok(wasClimbing && knee && !g.active && p.grounded && p.pos.z<9);
  assert.equal(p.y,level+.47);
});

test('creek drag applies at the bed only, without taking over walking on the bridge',async()=>{
  const {brookAt}=await import('../js/water/brook.js');
  const {p,world,g,input}=river(20);
  const cell=world.city.chunkIndex.get('0,0');
  cell.water=[]; cell.brooks=[{p:[[5,20],[100,20]],w:2.5}];
  p.pos.x=5;
  p.y=brookAt(cell,5,20,world.terrain).y;
  input.moveX=1;
  g.step(1/60,input,0,1,0,false);
  assert.ok(g.brookSpeed<.95 && !g.active);
  p.y+=3;
  g.step(1/60,input,0,1,0,false);
  assert.equal(g.brookSpeed,null);
  assert.equal(g.fallFloor(5,20,p.y),p.y);
});

test('overlapping a moored hull permits escaping, blocks re-entry and still allows boarding',async()=>{
  const {craft}=await import('../js/boating/motion.js');
  const {types}=await import('../js/boating/models.js');
  const {g,p,w,input,tick}=river(12);
  const boat=craft(types[0],w,0,12,0);
  g.add(boat);
  assert.ok(g.walkIn());
  input.moveX=1;
  for(let i=0;i<95;i++) tick();
  assert.ok(p.pos.x>1.3);
  input.moveX=-1;
  for(let i=0;i<120;i++) tick();
  assert.ok(p.pos.x>=1.2 && p.pos.x<1.3);
  input.moveX=0;
  assert.ok(g.use());
  for(let i=0;i<46;i++) tick();
  assert.ok(g.ride===boat && !p.swimming && p.mesh.parent===boat.mesh);
  assert.ok(g.use());
  for(let i=0;i<48;i++) tick();
  assert.ok(g.swim && p.swimming && p.mesh.parent===g.scene);
});

test('an escaping driver emerges on the side without a boat and can swim away',async()=>{
  const {Group}=await import('three');
  const {craft}=await import('../js/boating/motion.js');
  const {types}=await import('../js/boating/models.js');
  const {g,p,w,level,input,tick}=river(20);
  g.add(craft(types[0],w,-1.78,19,0));
  const c={mesh:new Group(),x:0,z:20,y:level,speed:2.6,heading:0};
  g.scene.add(c.mesh); p.setInCar(c);
  const calls=[];
  g.host.release=car=>calls.push(car);
  g.host.retire=car=>calls.push(car);
  assert.ok(g.driveIn(c));
  for(let i=0;i<58;i++) tick();
  assert.equal(p.inCar,null);
  assert.ok(p.swimming && p.pos.x>1.5 && p.y<level-1.29);
  input.moveX=1;
  for(let i=0;i<210;i++) tick();
  assert.ok(p.pos.x>5 && !g.escape && g.swim && !g.sinking.length);
  assert.deepEqual(calls,[c,c]);
});

test('one long step down a steep bank can cross the toe without snapping back up to LiDAR height',()=>{
  const {p,g,level,world,input,tick}=river(1.735);
  const heightAt=(_,z)=>z<1.95?level+1.83-z:-Infinity;
  world.naturalBanks=world.wetlandBank={heightAt,dryAt:(x,z,y)=>heightAt(x,z)>=y-.065};
  world.supportY=(x,z)=>Number.isFinite(heightAt(x,z))?heightAt(x,z):10;
  p.y=heightAt(0,p.pos.z);
  p.speed=2.3;
  input.moveZ=1;
  tick(.05);
  assert.ok(p.grounded && !g.active && Math.abs(p.y-heightAt(0,p.pos.z))<.001);
  tick(.05);
  assert.ok(g.swim && !g.swim.fall && !p.swimming && p.y<level);
  assert.ok(g.fx.hit.k<.39);
});

test('a wave crest stays below the first-person camera during a dip without lifting a wader',async()=>{
  const {Travel}=await import('../js/first-person/travel.js');
  const {PerspectiveCamera}=await import('three');
  const camera=new PerspectiveCamera(),view=new Travel();
  for(const z of [.3,9]) {
    const {g,s,p,tick,level}=river(z);
    s.wave=()=>.31;
    p.vy=-8; p.grounded=false;
    assert.ok(g.walkIn());
    for(let i=0;i<45;i++) {
      tick();
      assert.ok(view.select(p,g,false));
      view.frame(camera,p,0,0);
      assert.ok(camera.position.y>level+.37);
    }
    if(z<1) {
      assert.ok(p.grounded && !p.swimming);
      assert.ok(Math.abs(camera.position.y-(level-g.swim.depth+1.55))<.001);
    } else assert.ok(p.swimming);
  }
});
