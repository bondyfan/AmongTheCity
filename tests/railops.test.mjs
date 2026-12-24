import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { consist } from '../js/railfleet/fleet.js';
import { brnoPlan, platforms, section } from '../js/brno-nadrazi/plan.js';
import { prepare, local, flightAt } from '../js/station-layout.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Trains }=await import('../js/trains.js');
const { lengthOf, service, dispatch, corridor }=await import('../js/railops/services.js');
const { towardPrague }=await import('../js/expressroute.js');
const { railPush,heavyAtGrade }=await import('../js/railbarrier.js');
const { motion }=await import('../js/railops/sound.js');
const D=await import('../js/traindeck.js');
const families=['comfortjet','railjet','pendolino','rychlik','regiojet'];
const scene={add(){},remove(){}};
const pce='Pardubice hlavní nádraží',brno='Brno hlavní nádraží';
function world(city={rails:[{_id:1,t:'rail',p:[[-5000,0],[5000,0]]}],
  pois:[{t:'station',n:pce,p:[-900,7]},{t:'station',n:'Kolín',p:[1200,7]}]}) {
  const tr=new Trains(scene,city);
  tr._ingest();
  tr._spawnT=1e6;
  return tr;
}
function stand(tr,r,st,id,dir,flip=0) {
  const t=tr._spawn(r,st.s,dir,0,{...service(id,true),flip});
  t.s=tr.stopS(t,st);tr._place(t,0);tr._halt(t,st,18);tr._doors(t,0);
  return t;
}
function tiles(names) {
  const data=names.map(n=>decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+n+'.atc', import.meta.url)))));
  return {rails:data.flatMap(d=>d.rails).map((w,i)=>({...w,_id:i+1})),pois:data.flatMap(d=>d.pois),
    paved:data.flatMap(d=>d.paved).filter(p=>p.t==='platform')};
}
test('real dispatcher cycles through the five families without a second train on the same line',()=>{
  const tr=world(),seen=new Set();
  tr._near=[...tr.routes];
  for(let n=0;n<6;n++) {
    assert.ok(dispatch(tr,-900,7));
    const t=[...tr.trains][0];
    assert.ok(!dispatch(tr,-900,7));
    seen.add(t.family);
    assert.ok(t.destination && t.label && t.only(pce));
    const dx=t.x+900;
    assert.ok(dx*t.dir<0);
    for(let i=0;i<1900&&!t.halted;i++)tr.update(1/15,{x:-900,z:7});
    assert.equal(t.stopName,pce);
    tr._remove(t);
  }
  assert.deepEqual(seen,new Set(families));
  assert.equal(service('pendolino',true).only(brno),false);
  assert.equal(service('railjet',true).only('Přelouč'),false);
  assert.equal(service('rychlik',true).only('Přelouč'),true);
  assert.equal(service('vysocina',true).only('Kutná Hora hlavní nádraží'),true);
});
test('the Kolín fork sends R9 to Kutná Hora and leaves a reserved approach free',()=>{
  const tr=world({rails:[{t:'rail',_id:1,p:[[-5000,0],[0,0],[500,0],[3100,3800]]}],
    pois:[{t:'station',n:'Kolín',p:[0,6]}]});
  const r=tr.routes[0],st=r.stops[0];
  for(let i=0;i<2;i++){
    assert.deepEqual(corridor(r,st).ids,['vysocina']);
    tr._reverseRoute(r);
  }
  tr._near=[r];
  tr.reservedR=r;
  assert.ok(!dispatch(tr,0,6));
  tr.reservedR=null;
  assert.ok(dispatch(tr,0,6));
  assert.equal([...tr.trains][0].line,'vysocina');
});
test('a long R changes platform at Libeň while keeping the platform centred',()=>{
  const tr=world({rails:[],pois:[]});
  const line=pts=>tr._addRoute({pts,ys:pts.map(()=>.18)});
  const a=line([[-85575,-5700],[-89575,-5700],[-92575,-5700]]);
  const b=line([[-85575,-5670],[-89575,-5670],[-94575,-5670]]);
  const poi={n:'Praha-Libeň'};
  a.stops=[{poi,name:poi.n,s:4000,x:-89575,z:-5700}];
  b.stops=[{...a.stops[0],z:-5670},{name:'Praha hlavní nádraží',s:b.len}];
  const t=stand(tr,a,a.stops[0],'rychlik',1);
  b.stops[0].served=false;
  assert.equal(towardPrague(tr,t),false);
  b.stops[0].served=true;
  assert.ok(towardPrague(tr,t));
  assert.equal(t.station,b.stops[0]);
  assert.equal(t.s,tr.stopS(t,t.station));
});
test('boarding, gangways, seats, departure, next station and changing trains',()=>{
  const tr=world(),r=tr.routes[0],player=tr.player={pos:{x:0,z:0},y:0};
  for(const family of families) {
    const t=stand(tr,r,r.stops[0],family,1);
    assert.equal(t.length,lengthOf(family));
    assert.deepEqual(t.frames.map(f=>f.spec),consist(family));
    const i=t.frames.findIndex(f=>f.enabled?.some(Boolean));
    const f=t.frames[i],u=f.spec.doors[f.enabled.indexOf(true)];
    for(const side of [-1,1]) {
      const p=D.toWorld(f,u,side*1.35);
      assert.equal(D.deckWalls(t.frames,p,.3,0),side!==f.side);
      const q=D.toWorld(f,u,side*2.1);
      assert.equal(D.atDoor(t.frames,q.x,q.z,0),side===f.side);
    }
    for(const v of [3.1,2.4,1.9,1.21,.5,0]) {
      Object.assign(player.pos,D.toWorld(f,u,v*f.side));
      tr.update(1/30,player.pos);
    }
    assert.equal(tr.riding,t);
    for(const g of t.frames){
      if(!g.spec.passenger) {assert.equal(D.insideCoach(g,0,0),false);continue;}
      assert.deepEqual(D.seatNear(g.spec.seats[0],g.spec),{u:g.spec.seats[0],v:.61});
    }
    Object.assign(player.pos,D.toWorld(f,1,0));
    tr.update(.05,player.pos);
    for(let n=0;n<400&&t.halted;n++)tr.update(1/15,player.pos);
    assert.ok(!t.halted && t.closed===1);
    assert.ok(!tr.alight());
    for(let n=0;n<150;n++)tr.update(1/15,player.pos);
    assert.ok(t.speed>3 && Math.abs(D.toLocal(f,player.pos.x,player.pos.z).u-1)<.01);
    t.s=tr.stopS(t,r.stops[1]);tr._place(t,0);tr._syncRide();tr._halt(t,r.stops[1],15);tr._doors(t,0);
    assert.ok(tr.alight());
    assert.equal(tr.riding,null);
    tr._remove(t);
  }
});
test('a passenger in the tail on diagonal track keeps the floor, and hints face the platform',()=>{
  const tr=world({rails:[{t:'rail',_id:1,p:[[-5000,-5000],[5000,5000]]}],
    pois:[{t:'station',n:pce,p:[-4,4]}]});
  const r=tr.routes[0],t=stand(tr,r,r.stops[0],'pendolino',1);
  const f=t.frames.find(f=>f.enabled.includes(true));
  const u=f.spec.doors[f.enabled.indexOf(true)];
  const here=D.toWorld(f,u,3.4*f.side),there=D.toWorld(f,u,-3.4*f.side);
  assert.equal(tr.nearestBoardable(here.x,here.z,9),t);
  assert.equal(tr.nearestBoardable(there.x,there.z,9),null);
  const pos=D.toWorld(t.frames.at(-1),0,0);
  tr.riding=t;
  assert.ok(tr.deck.carrying(pos.x,pos.z));
});
test('curved track, mixed lengths and reversal keep the inter-car gangway continuous',()=>{
  const radius=175;
  const tr=world({rails:[{t:'rail',_id:1,p:Array.from({length:220},(_,i)=>
    [radius*Math.sin(i*.024),radius*Math.cos(i*.024)])}],pois:[]});
  for(const id of families){
    const t=tr._spawn(tr.routes[0],525,1,0,service(id,true));
    const before=t.frames.map(f=>[f.x,f.z]);
    const assertWalk=()=>{
      for(let i=1;i<t.frames.length;i++) {
        const a=t.frames[i-1],b=t.frames[i];
        if(!a.spec.passenger||!b.spec.passenger)continue;
        const p=D.toWorld(a,a.spec.back,0),q=D.toWorld(b,b.spec.front,0);
        assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<.29);
        for(let k=-10;k<=10;k++) {
          const pt=D.toWorld(a,a.spec.back+k*.05,0);
          assert.ok(D.locate(t.frames,pt.x,pt.z));
          assert.ok(!D.deckWalls(t.frames,pt,.29,1));
        }
      }
    };
    assertWalk();
    t.turning=true;tr._depart(t);tr._place(t,0);
    assertWalk();
    assert.equal(t.destination,'Praha hl. n.');
    t.frames.forEach((f,i)=>assert.ok(Math.hypot(f.x-before[i][0],f.z-before[i][1])<.001));
    tr._remove(t);
  }
});
test('the motor pitch falls as the power car passes. The rider hears no self-Doppler',()=>{
  const tr=world(),t=tr._spawn(tr.routes[0],5000,1,0,service('regiojet',true));
  t.speed=38;
  assert.ok(motion(t,100,3,false).doppler>1.1);
  assert.ok(motion(t,-150,3,false).doppler<.92);
  assert.equal(motion(t,-70,0,true).doppler,1);
  assert.ok(motion(t,-140,3,false).nearest<=3.1);
});
for (const [name,names] of [[brno,['12_19']],[pce,['0_-1','-1_-1','0_0','-1_0']],['Kolín',['-9_0','-9_-1','-8_0','-8_-1']]]) {
  test('mapped doorways in both directions at '+name,ctx=>{
    const tr=world(tiles(names)),station=prepare(brnoPlan());
    const r=tr.routes.filter(r=>r.stops.some(s=>s.name===name&&s.served!==false)).sort((a,b)=>b.len-a.len)[0];
    const st=r.stops.find(s=>s.name===name);
    let checked=0;
    for(const family of families) for(const dir of [-1,1])for(const flip of [0,1]) {
      const t=stand(tr,r,st,family,dir,flip);
      let n=0;
      for(const f of t.frames) f.spec.doors.forEach((u,i)=>{
        if(!f.enabled[i])return;
        const q=D.toWorld(f,u,3.4*f.side);
        for(const v of [3.4,3.85]){
          const p=D.toWorld(f,u,v*f.side);
          assert.ok(!tr.city.rails.some(w=>heavyAtGrade(w) && railPush(w,p.x,p.z,.38,{})));
        }
        if(name===brno){
          const p=local(station,q.x,q.z);
          assert.ok(platforms.some(row=>{const pair=section(row,p.u);return pair&&p.v>=pair[0]&&p.v<=pair[1];}),JSON.stringify(p));
          assert.ok(!flightAt(station,p.u,p.v),JSON.stringify(p));
        }
        assert.ok(!D.deckWalls(t.frames,D.toWorld(f,u,f.side*1.4),.29,0));
        n++;checked++;
      });
      assert.ok(n>=2,family+' '+n);
      tr._remove(t);
    }
    ctx.diagnostic(checked+' open doorways');
  });
}

test('a shoulder beside the first seat slides into the aisle, including from the other end',()=>{
  const tr=world(),r=tr.routes[0],t=stand(tr,r,r.stops[0],'comfortjet',1);
  const f=t.frames[5];
  for(const sign of [-1,1]) {
    const start=sign>0 ? f.spec.hi : f.spec.lo;
    const p=D.toWorld(f,start+sign*.36,.27);
    for(let i=0;i<22;i++){
      p.x-=sign*.05*f.c; p.z-=sign*.05*f.s;
      D.deckWalls(t.frames,p,.38,0);
    }
    const a=D.toLocal(f,p.x,p.z);
    assert.ok(Math.abs(a.v)<.14 && (start-a.u)*sign>.6);
  }
});
test('a terminating train reverses after boarding without stopping a second time',()=>{
  const tr=world({rails:[{t:'rail',_id:1,p:[[0,-5000],[0,5000]]}],
    pois:[{t:'station',n:'Blansko',p:[6,-2000]},{t:'station',n:brno,p:[6,0]}]});
  const r=tr.routes[0],st=r.stops.find(s=>s.name===brno);
  const t=stand(tr,r,st,'rychlik',1);
  const where=t.frames.map(f=>[f.x,f.z]);
  assert.ok(t.frames.some(f=>f.enabled?.some(Boolean)));
  t.dwellT=1.5;
  for(let n=0;n<100&&t.halted;n++)tr.update(.05,{x:6,z:0});
  assert.equal(t.closed,1);
  assert.equal(t.dir,-1);
  assert.equal(t.destination,'Praha hl. n.');
  assert.equal(tr._nextStop(t).name,'Blansko');
  t.frames.forEach((f,i)=>assert.ok(Math.hypot(f.x-where[i][0],f.z-where[i][1])<.001));
});
test('a train change on foot fires two separate board callbacks',()=>{
  const tr=world({rails:[0,11].map((z,i)=>({_id:i+1,t:'rail',p:[[-5000,z],[5000,z]]})),
    pois:[{t:'station',n:pce,p:[-900,5]}]});
  const player=tr.player={pos:{x:50,z:5},y:0};
  const calls=[];
  tr.opts.onBoard=t=>calls.push(t.family);
  tr.opts.onAlight=()=>calls.push('platform');
  for(const [i,id] of ['regiojet','railjet'].entries()) {
    const r=tr.routes[i],t=stand(tr,r,r.stops[0],id,1);
    const f=t.frames.find(f=>f.enabled.includes(true));
    const u=f.spec.doors[f.enabled.indexOf(true)];
    for(const v of [3.4,2.4,1,.4,1.1,1.7,2.5,3.4]) {
      Object.assign(player.pos,D.toWorld(f,u,v*f.side));
      tr.update(.04,player.pos);
    }
  }
  assert.deepEqual(calls,['regiojet','platform','railjet','platform']);
});
