// MP_FLIGHT=1 selects this two-browser exercise from the Worker game test.
// Move only the test players and fast-forward only the local queue. Actual
// ticket purchase, passenger poses, room messages and transitions run live.
import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function flyTogether(pair, output) {
  const [a,b]=pair;
  const both = f=>Promise.all(pair.map(f));
  const check = () => both(page=>page.evaluate(()=>{
    const f=window.__atc?.airport?.flight;
    const r=[...(__atc.net?.remotes.values()??[])][0];
    const v=f?.packet()?.fly;
    const p=f?.plane;
    return {home:f?.home, phase:f?.phase, seat:f?.trip.seat, state:f?.trip.state,
      start:v?.group?.at, ready:v?.ready, vote:v?.vote, other:r?.state?.fly?.seat,
      visible:r?.cit?.group.visible, seated:r?.seated,
      pos:p&&[p.x,p.y,p.z], pose:v?.pose, arrive:v?.arriveAt};
  }));
  try {
    await both(page=>page.evaluate(async()=>{
      window.P=await import('/dev/airportprobe.js');
      const {SPAWNS}=await import('/js/airport-plan.js');
      const {x,z}=SPAWNS['pce-airport'];
      Object.assign(__atc.player.pos,{x,z});
      __atc.player.y=__atc.world.heightAt(x,z)+1;
    }));
    await both(page=>page.waitForFunction(()=>P.flight()?.home==='LKPD' && __atc.world.airport.terminal?.ready));
    await both(page=>page.evaluate(()=>{
      P.at('counter');
      if(!P.flight().use())throw Error('counter');
    }));
    await a.waitForTimeout(600);
    await a.screenshot({path:join(output,'lety.jpg')});
    await both(page=>page.locator('.atc-pn-row').filter({hasText:'Liège'}).getByRole('button').click());
    await both(page=>page.waitForFunction(()=>[...__atc.net.remotes.values()][0]?.state.fly?.seat &&
      [...__atc.net.remotes.values()][0].state.fly.seat!==P.flight().trip.seat));
    console.log('tickets',await check());
    await both(page=>page.evaluate(async()=>{
      const f=P.flight(), p=__atc.player;
      const {AIRLINER,seatAt}=await import('/js/airliner-layout.js');
      const step=s=>{for(let i=0;i<30*s;i++){f.update(1/30);f.posePlayer(1/30);}};
      const {toWorld,LANES}=await import('/js/airport-plan.js');
      const lane=LANES[0];
      P.at('lane'); f.use();
      Object.assign(p.pos,toWorld(lane.u,lane.arch+2.6)); step(4.3); f.use();
      if(f.trip.state!=='airside') throw Error('security '+f.trip.state);
      P.at('gate'); step(21); f.use();
      if(f.trip.state!=='boarding') throw Error('gate '+f.trip.state);
      const [x,z]=P.local(0,seatAt(parseInt(f.trip.seat),'A').z-.35);
      Object.assign(p.pos,{x,z});
      p.y=f.plane.y+AIRLINER.floorY;
      step(.2); f.use(); step(52);
      if(f.trip.state!=='seated')throw Error('seat '+f.trip.state);
      window.buckle=()=>{f.look('KeyU');f.use();if(!f.belted)throw Error('belt');};
    }));
    await a.evaluate(()=>buckle());
    await a.waitForTimeout(2100);
    assert.ok((await check()).every(c=>c.phase==='stand'));
    await b.evaluate(()=>buckle());
    await both(page=>page.waitForFunction(()=>P.flight()?.phase==='taxiOut'));
    const taxi=await check();
    console.log('taxi',taxi);
    assert.equal(taxi[0].start,taxi[1].start);
    assert.ok(taxi.every(c=>c.start && c.visible && c.seated));
    assert.ok(Math.hypot(...taxi[0].pos.map((v,i)=>v-taxi[1].pos[i]))<3);
    await a.screenshot({path:join(output,'kabina.jpg')});
    await a.keyboard.press('t');
    await a.waitForTimeout(1800);
    assert.ok((await check()).every(c=>c.phase==='taxiOut'));
    await b.keyboard.press('t');
    await both(page=>page.waitForURL(/region=be-liege/,{timeout:25000}));
    await both(page=>page.waitForFunction(()=>window.__atc?.game?.mode==='play' &&
      __atc.airport?.flight?.trip.state==='arrived',null,{timeout:165000}));
    const landed=await check();
    console.log('arrival',landed);
    assert.ok(landed.every(c=>c.home==='EBLG' && c.visible && c.seated && c.arrive));
    assert.equal(landed[0].arrive,landed[1].arrive);
    assert.deepEqual(landed.map(c=>c.seat),taxi.map(c=>c.seat));
    await a.evaluate(async()=>{
      const P=await import('/dev/airportprobe.js');
      const {LGG:h}=await import('/js/airport-halls.js');
      window.terminalView=(u,v,y,U,V,Y)=>{
        const [x,z]=h.point(u,v),[a,b]=h.point(U,V);
        P.view([x,h.floor+y,z],[a,h.floor+Y,b]);
      };
      terminalView(-29,46,5,0,0,6);
    });
    await a.waitForTimeout(1500);
    await a.screenshot({path:join(output,'liege.jpg')});
    await a.evaluate(()=>terminalView(2,-3,1.8,1,-23,3.8));
    await a.waitForTimeout(900);
    await a.screenshot({path:join(output,'hala.jpg')});
    // Walk out of the aircraft and back on via the Belgian terminal.
    const back=await a.evaluate(async()=>{
      const P=await import('/dev/airportprobe.js');
      const {LGG:h}=await import('/js/airport-halls.js');
      const {STAIRS_FOOT_X:f,STAIRS:s,DOOR_L1:d}=await import('/js/airliner-layout.js');
      P.unview();
      const flight=P.flight();
      function tick(seconds) {
        for(let i=0;i<seconds*30;i++){flight.update(1/30);flight.posePlayer(1/30);}
      }
      const walk=at=>{
        const result=P.walk(at,1800,.21);
        if(result!=='ok')throw Error(result+' towards '+at+' state '+flight.trip.state);
      };
      tick(15);
      flight.look('KeyU'); flight.use(); flight.use(); tick(5);
      const stairs=[[0,-16.2],[d.x+.3,d.z],[s.platformOuter+.3,s.zCentre],[f+.2,s.zCentre],[f-2,s.zCentre]];
      for(const pt of stairs) walk(P.local(...pt));
      walk(h.point(0,-78)); flight.use(); tick(2);
      if(flight.trip.state!=='done')throw Error('arrival '+flight.trip.state);
      walk(h.point(0,7)); walk(h.point(0,h.row+1.23));
      if(!flight.book('lggPrg',false))throw Error('LGG ticket');
      walk(h.point(0,h.row+8.45)); walk(h.point(8.55,h.row+8.45));
      walk(h.point(8.55,h.row+1.9)); flight.use();
      walk(h.point(8.55,h.row-3.1)); tick(4.3); flight.use(); flight.use(); tick(2);
      if(flight.trip.state!=='boarding')throw Error('LGG gate '+flight.trip.state);
      for(const pt of stairs.reverse()) walk(P.local(...pt));
      return [flight.trip.state,flight.trip.dir,flight.boardRows().length];
    });
    console.log('return',back);
    assert.deepEqual(back,['aboard','lggPrg',3]);
  } catch(e) {
    console.log('flight check',await check().catch(()=>null));
    await both((p,i)=>p.screenshot({path:join(output,'issue'+i+'.jpg')}).catch(()=>{}));
    throw e;
  }
}
