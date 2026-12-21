import assert from 'node:assert/strict';

// MP_DEV_CAR=1 MP_REPAIRS=1, after the parking and reconnect exercise.
export async function repairGame(pair) {
  const targets=['lamp:7400:1530:467','57.front-1.2','57.rack-1.1.9'];
  await Promise.all(pair.map(async (page,i)=>{
    await page.evaluate(async i=>{
      const {worldAt,BASE}=await import('/js/palac/plan.js');
      const p=__atc.player;
      Object.assign(p.pos,worldAt(49+i*1.5,12));
      p.y=BASE+.1;
      p.grounded=true;
      p.vy=p.speed=0;
    },i);
    await page.waitForFunction(([light,...pieces])=>{
      const m=__atc.world.interiors.palac;
      return m?.ready && m.lights.items.has(light) && pieces.every(id=>m.k.fittings.pieces.has(id));
    },targets,{timeout:65000});
  }));
  const shots=await pair[0].evaluate(async ([lamp,pane,rack])=>{
    const {worldAt,BASE}=await import('/js/palac/plan.js');
    const {shotPath,applySurface}=await import('/js/foot-trace.js');
    const world=__atc.world,m=world.interiors.palac;
    function fire(o,d,range) {
      const hit=shotPath(world,o,d,o,range).hit;
      if (!hit) return false;
      return !!applySurface(world,hit,'bullet',34)?.destroyed;
    }
    const hit=fire({...worldAt(74,15.3),y:BASE+1.55},{x:0,y:1,z:0},5);
    function fixture(id,du,dv,height){
      const b=m.k.fittings.pieces.get(id).boxes[0],aim=worldAt(b.u,b.v);
      const o={...worldAt(b.u+du,b.v+dv),y:BASE+(height??(b.y+b.top)/2)};
      return fire(o,{x:aim.x-o.x,y:0,z:aim.z-o.z},2);
    }
    return [hit,fixture(pane,1,0),fixture(rack,0,1,1.4)];
  },targets);
  assert.deepEqual(shots,[true,true,true]);
  await Promise.all(pair.map(p=>p.waitForFunction(([light,...pieces])=>{
    const m=__atc.world.interiors.palac;
    return m.lights.items.get(light)?.off && pieces.every(id=>m.k.fittings.pieces.get(id)?.hidden);
  },targets,{timeout:12000})));
  const result=await Promise.all(pair.map(p=>p.evaluate(([light,...pieces])=>{
    const {interiors,repairs}=__atc.world;
    const m=interiors.palac, far={x:4000,z:4000},t=repairs.clock()+300;
    const broken=()=>[m.lights.items.get(light).off,...pieces.map(id=>m.k.fittings.pieces.get(id).hidden)].map(Boolean);
    // Keep an actual peer in range. Then simulate the last player leaving.
    repairs.tick(far,__atc.net.remotes,t);
    repairs.tick(far,__atc.net.remotes,t+300000);
    const kept=broken();
    repairs.tick(far,null,t+301000);
    repairs.tick(far,null,t+601000);
    return [kept,broken()];
  },targets)));
  for (const r of result) assert.deepEqual(r,[[true,true,true],[false,false,false]]);
  console.log('Palac light, shop glass and rack repaired on both clients after five empty minutes');
}
