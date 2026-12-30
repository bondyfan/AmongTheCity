import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {buildingPlan} from '../js/interiors.js';
import {chunkKey} from '../js/geo.js';
import {WALK, INTERIOR} from '../js/config.js';
import {trace, applySurface} from '../js/foot-trace.js';
import {findVault} from '../js/leap.js';
import {siteOf} from '../js/stores/site.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {CityWorld}=await import('../js/city.js');
const {Interiors}=await import('../js/interiorsim.js');
const {BuildingModel}=await import('../js/destructible.js');
const {Player}=await import('../js/player.js');
const {StoreWorld}=await import('../js/stores/world.js');
const {landmarkOf}=await import('../js/landmarks.js');
const {buildShellFx}=await import('../js/stores/shellfx.js');
await import('./car-canvas.mjs');
globalThis.Path2D??=class {};

const base=210;
const feature=(t='office',lv=2)=>({_id:33191,t,lv,h:lv*3.4+.4,o:[[20,20],[60,20],[60,40],[20,40]],
  _ent:{i:0,len:40,x:40,z:20,nx:0,nz:-1,t:.5,w:2}});
function city(t,f) {
  const scene=new Scene(),terrain={heightAt:()=>base,ready:()=>true};
  const cell={buildings:[f],roads:[],water:[],green:[],rails:[],barriers:[],junctions:[],trees:[]};
  const grid={buildings:[f],chunkIndex:new Map()};
  f._home=chunkKey(...f.o[0]);
  for (const [x,z] of f.o) grid.chunkIndex.set(chunkKey(x,z),cell);
  const world=Object.assign(Object.create(CityWorld.prototype),{
    scene,city:grid,terrain,built:new Map(),heightAt:terrain.heightAt,surfaceY:()=>({y:base}),_rebuildBuildings(){}
  });
  world.interiors=new Interiors(scene,grid,world);
  t.after(()=>world.interiors.dispose());
  return world;
}
function shell(world,f) {
  const p=buildingPlan(f,[],[],base);
  p.facades=false;
  const m=new BuildingModel(world.scene,f,p,{}, {shellOnly:true});
  const xs=f.o.map(a=>a[0]),zs=f.o.map(a=>a[1]);
  m.bb=f._bb={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
  m.addShell();
  world.interiors.models.set(f._id,m);
  world.interiors.hidden.add(f._id);
  return m;
}
function at(b,u,v) {
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  return {x:b.x+c*u+s*v,z:b.z-s*u+c*v};
}
function shoot(world,b,u=0,y=b.y,side=-1) {
  const o={...at(b,u,side*.4),y};
  const d={x:-side*Math.sin(b.yaw),y:0,z:-side*Math.cos(b.yaw)};
  const h=trace(world,o,d,.7);
  assert.equal(h?.material,'glass');
  assert.ok(h.object.box===b);
  return applySurface(world,h,'bullet',30);
}
function blocked(m,b,u,y,r=.2) {
  const hits=[-1,1].map(side=>{
    const pos=at(b,u,.09*side);
    const hit=m.pushOut(pos,r,y-.04,y+.04);
    if (hit) assert.ok(((pos.x-b.x)*Math.sin(b.yaw)+(pos.z-b.z)*Math.cos(b.yaw))*side>=r-.001);
    return hit;
  });
  assert.equal(hits[0],hits[1],'the pane must agree from both sides');
  return hits[0];
}
function sprint(world,b,side,y) {
  const q=at(b,0,side*.94), yaw=b.yaw+(side===1?0:Math.PI);
  const p=new Player(world.scene,q.x,q.z,yaw,'test:1');
  p.y=y;
  p.speed=WALK.sprint;
  p._sprintHeld=p._shiftWas=true;
  const input={moveX:0,moveZ:-1,keys:new Set(['ShiftLeft'])};
  // One update travels over two metres. The real controller must substep it.
  p.update(.24,{input,camYaw:yaw,world});
  assert.equal(p.speed,WALK.sprint);
  p.mesh.removeFromParent();
  return p;
}

test('rotated and straight shells block at the glass itself from both directions',t=>{
  for (const type of ['house','apartments','panel','office','school','hospital','hotel','retail','restaurant']) {
    const f=feature(type,type==='panel'?6:2);
    if (type==='restaurant') f.u='restaurant';
    if (type==='house') {
      f.o=[[20,20],[44,30],[39,42],[15,32]];
      delete f._ent;
    }
    const world=city(t,f),m=shell(world,f);
    m.ensureInterior();
    const panes=m.pieces.filter(p=>p.kind==='glass' && p.leaf==='ext' && p.hx>.36 && p.hy>.3);
    assert.ok(panes.length,type);
    for (const b of panes.slice(0,5)) assert.ok(blocked(m,b,0,b.y,.09),type);
  }
});

test('framed window keeps the upper and adjacent lights solid through cracks, break and repair',t=>{
  const f=feature('apartments'),world=city(t,f),m=shell(world,f);
  const b=m.pieces.find(p=>p.kind==='glass' && p.plain===false && p.hx>.5);
  assert.ok(b);
  const u=b.hx*.5;
  for (let i=1;i<=3;i++) {
    assert.ok(blocked(m,b,u,b.y));
    const hit=shoot(world,b,u,b.y,i===2?1:-1);
    assert.equal(hit.stage,i);
    assert.equal(hit.destroyed,i===3);
  }
  assert.equal(b.openMask,2);
  assert.equal(blocked(m,b,u,b.y),false);
  assert.ok(blocked(m,b,-u,b.y));
  assert.ok(blocked(m,b,u,b.y+.68*b.hy));
  assert.ok(m.pushOut(at(b,u,.05),.2,b.y,b.top));
  const windows=world.interiors.windows;
  windows.repair(f._id,windows.records.get(f._id).keys().next().value,m);
  assert.ok(blocked(m,b,u,b.y));
});

test('a real storefront blocks a sprint, opens only the hit bay, and closes again on repair',t=>{
  const f={...feature('retail',1),n:'Lidl',u:'supermarket',_sf:0,h:6};
  const world=city(t,f),l=landmarkOf(f);
  assert.ok(l?.store);
  const site=siteOf(f,l.chain,null),fx=buildShellFx(site,base);
  t.after(()=>fx.dispose());
  const rec={...fx,fx,site,f,base,chain:l.chain,store:true,pieces:fx.boxes,doorK:0,doorX:site.door.x,
    doorZ:site.door.z,bb:{minX:20,maxX:60,minZ:20,maxZ:40},tracePieces(o,d,max,test){fx.boxes.forEach(test)}};
  world.stores=Object.assign(Object.create(StoreWorld.prototype),{
    world,list:[rec],recs:new Map([[f._id,rec]])});
  const panes=fx.boxes.filter(p=>p.kind==='glass' && !p.leaf && p.y-p.hy<base+.4 && p.hx>.5);
  assert.ok(panes.length>=2);
  const y=base+site.floor+.03;
  function cross(b,open) {
    for (const side of [1,-1]) {
      const from=at(b,0,side*.94),inside=world.stores.covered(from.x,from.z);
      const {pos}=sprint(world,b,side,y);
      assert.equal(world.stores.covered(pos.x,pos.z),open?!inside:inside,JSON.stringify({side,open,from,pos}));
    }
  }
  const [b,next]=panes;
  cross(b,false);
  for (let i=1;i<=3;i++) {
    assert.equal(shoot(world,b,0,y+1.35,i===2?1:-1).stage,i);
    cross(b,i===3);
  }
  cross(next,false);
  world.interiors.windows.repair(f._id,b.windowId,rec);
  cross(b,false);
  const door={...site.door,yaw:Math.atan2(site.nx,site.nz)};
  cross(door,false);
  fx.setDoor(rec.doorK=1);
  cross(door,true);
});

test('street-only streaming prepares the actual floor at a rear window before releasing the footprint',t=>{
  const f=feature(),world=city(t,f),sim=world.interiors;
  sim.setPrefetch(false);
  const m=shell(world,f);
  const pos={x:40,z:40.8};
  assert.ok(Math.hypot(pos.x-f._ent.x,pos.z-f._ent.z)>12);
  sim.update(.03,pos,true);
  assert.equal(sim._doorTarget,f);
  assert.equal(sim.isActive(f),false);
  sim._stepFullQ(Infinity);
  assert.ok(sim.isActive(f) && m.interiorBuilt && m.pieces.some(b=>b.kind==='floor'));
  assert.ok(sim.modelAt(40,38)===m);
});

test('a vault cannot skip glass between the initial low probe and the landing',t=>{
  const f=feature(),world=city(t,f),m=shell(world,f);
  m.ensureInterior();
  const sill={x:35,z:13,y:base+.45,hx:2,hy:.45,hz:.1,yaw:0,kind:'wall',col:0xffffff};
  const pane={...sill,z:12.48,y:base+1.55,hz:.02,hy:.65,kind:'glass',plain:true};
  m.bb.minZ=12;
  m._add([sill,pane]);
  const player={pos:{x:35,z:13.75},heading:0,y:base};
  assert.equal(findVault(player,world),null);
  for (let i=0;i<3;i++) shoot(world,pane);
  assert.ok(findVault(player,world));
});

test('a tucked vault clears a broken lower light under a low transom from either side',t=>{
  const f={...feature('house',1),h:3.6},world=city(t,f),sim=world.interiors,m=shell(world,f);
  m.ensureInterior();
  const floor=m.plan.floors[0].y;
  const b=m.pieces.find(b=>b.kind==='glass' && !b.plain && b.hx>.55 && b.y+.36*b.hy<floor+1.9 &&
    [.75,1,1.3].every(z=>!m.pushOut(at(b,b.hx/2,z),WALK.radius,floor+.49,floor+1.72)));
  assert.ok(b);
  const vault=(side,u)=>{
    const pos=at(b,u,side*.75);
    return findVault({pos,y:world.supportY(pos.x,pos.z,floor+.45),
      heading:b.yaw+(side<0?Math.PI:0)},world);
  };
  for (const side of [-1,1]) assert.equal(vault(side,b.hx/2),null);
  for (let i=0;i<3;i++) shoot(world,b,b.hx/2);
  for (const side of [-1,1]) {
    assert.equal(vault(side,-b.hx/2),null);
    const v=vault(side,b.hx/2);
    assert.ok(v,'vault from side '+side);
    assert.equal(sim.modelAt(v.tx,v.tz)===m,side<0);
  }
});

for (const reverse of [false,true]) test('opened casement, fixed light, moving glass and street return, winding '+reverse,t=>{
  const f={_id:141563914,h:4.3,lv:1,t:'house',r:'gabled',
    o:[[912.3,-3912.8],[914.8,-3905.5],[905.2,-3902.1],[900.8,-3914.5],[911.9,-3918.4],[913.7,-3913.3]]};
  if (reverse) f.o.reverse();
  const i=reverse?f.o.length-3:1;
  const [x,z]=f.o[i],[a,b]=f.o[i+1],len=Math.hypot(a-x,b-z);
  f._ent={i,len,x:(x+a)/2,z:(z+b)/2,nx:(b-z)/len,nz:(x-a)/len,t:.5,w:2};
  const world=city(t,f),sim=world.interiors,m=shell(world,f);
  m.ensureInterior();
  const player={pos:{x:m.plan.fr.cx,z:m.plan.fr.cz},y:m.plan.floors[0].y};
  const ctrl=sim.visit.casements;
  ctrl.step(.016,m,0,player);
  const w=ctrl.list.find(s=>s.limit>1.1 && s.span>.44);
  assert.ok(w);
  const q=w.span*.32, h=w.leaf.y;
  const obstructed=(u,v)=>m.pushOut(at(w,u,v),.135,h-.1,h+.1);
  assert.ok(obstructed(q,-.05) && obstructed(q,.05));
  ctrl.use({w},false);
  ctrl.step(.04,m,0,player);
  assert.ok(obstructed(q,-.05),'the handle and blind cannot instantly open the window');
  ctrl.step(1,m,0,player);
  assert.ok(w.angle>1.1);
  assert.ok(m.pushOut({...w.leaf},.08,h-.1,h+.1));
  assert.ok(obstructed(-q,-.05) && obstructed(-q,.05));
  assert.equal(obstructed(q,-.05),false);
  assert.equal(obstructed(q,.05),false);
  assert.ok(m.pushOut(at(w,q,0),.08,w.pane.top-.16,w.pane.top-.02));
  ctrl.clear();
  player.pos=at(w,q,-1);
  assert.equal(sim.modelAt(player.pos.x,player.pos.z),null);
  sim.visit.step(.02,player,sim,w.yaw,true);
  assert.equal(obstructed(q,-.05),false);
  const restored=ctrl.list.find(s=>s.key===w.key);
  ctrl.use({w:restored},false);
  ctrl.step(1,m,0,player);
  assert.ok(obstructed(q,-.05) && obstructed(q,.05));
});

test('a generated restaurant is entered and exited through only a shattered full-height bay',t=>{
  const f={...feature('retail',1),u:'restaurant',h:4.6};
  const world=city(t,f),sim=world.interiors,m=shell(world,f);
  m.ensureInterior();
  const y=m.plan.floors[0].y;
  const b=m.pieces.find(b=>b.kind==='glass' && b.plain && b.hx>.55 && b.bot<y+.44 &&
    !m.pushOut(at(b,0,1.05),WALK.radius,y+INTERIOR.stepUp-.06,y+INTERIOR.headroom));
  assert.ok(b);
  const crosses=open=>{
    for (const side of [-1,1]) {
      const was=at(b,0,.94*side),{pos}=sprint(world,b,side,y);
      const inside=sim.modelAt(was.x,was.z)===m;
      assert.equal(sim.modelAt(pos.x,pos.z)===m,open?!inside:inside,JSON.stringify({side,open,was,pos}));
    }
  };
  crosses(false);
  for (let i=1;i<=3;i++) {
    assert.equal(shoot(world,b,0,y+1.3,i%2?1:-1).stage,i);
    crosses(i===3);
  }
  sim.windows.repair(f._id,sim.windows.records.get(f._id).keys().next().value,m);
  crosses(false);
});
