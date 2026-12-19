import { join } from 'node:path';
import assert from 'node:assert/strict';
import { sleep } from './helpers.js';

// MP_CAR_RIDE=1, MP_START_SECONDS=30402606. Both browsers enter the same car.
// Opt in to a real live station with MP_CAR_LIVE=1. The default stays local.
export async function carRide(a,b,out) {
  const pair=[a,b];
  if (!process.env.MP_CAR_LIVE) {
    // Install both routes before entry. The driver now switches on at the seat.
    for (const p of pair) await p.route(/^https:\/\/(ice\.abradio\.cz|playerservices\.streamtheworld\.com)\//,route=>route.fulfill({
      headers:{'Access-Control-Allow-Origin':'*'},contentType:'audio/mpeg',
      path:new URL('../../../public/assets/loading/prvni-svetlo.mp3',import.meta.url).pathname
    }));
  }
  const arrivals = await Promise.all([a,b].map(p=>p.evaluate(()=>{
    const {traffic,player}=__atc;
    return [...traffic.cars].filter(c=>Math.hypot(c.x-player.pos.x,c.z-player.pos.z)<165).map(c=>({
      key:c.ai.key,x:c.x,z:c.z,kind:c.kind,s:c.speed,gen:c.ai.gen}));
  })));

  const options = arrivals[0].filter(c=>arrivals[1].some(v=>v.key===c.key&&v.gen===c.gen&&v.kind===c.kind));
  const c=options.find(v=>v.kind==='octaviaCombi')??options.find(v=>v.kind==='octavia')??options.find(v=>!['bus','trolleybus','semi','truck'].includes(v.kind));
  assert.ok(c,'find one shared car');
  await b.evaluate(({key,gen})=>{
    const f=[...__atc.traffic.cars].find(v=>v.ai.key===key&&v.ai.gen===gen);
    window.testCar=f;
    window.testRide={missing:0,doubled:0,total:0};
    requestAnimationFrame(function watch(){
      const obs=window.testRide;
      if(obs.done)return;
      const n=(f.mesh.parent&&f.mesh.visible?1:0)+__atc.ghosts.proxies().filter(v=>v.mesh.parent&&v.mesh.visible&&v.kind===f.kind).length;
      obs.total++;
      if(n===0)obs.missing++;
      if(n>1)obs.doubled++;
      requestAnimationFrame(watch);
    });
  },c);
  const started=await a.evaluate(({key,gen})=>{
    const {player,input,traffic}=__atc;
    const c=[...traffic.cars].find(v=>v.ai.key===key&&v.ai.gen===gen);
    c.speed=0;
    player.pos.x=c.x-1.6*Math.cos(c.heading);
    player.pos.z=c.z+1.6*Math.sin(c.heading);
    player.y=c.y;
    input.keyHandlers.get('KeyE')();
    return {match:player.boarding?.veh===c,kind:c.kind,x:c.x,z:c.z};
  },c);
  console.log('started',started);
  assert.ok(started.match);
  await a.waitForFunction(()=>!!__atc.game.car,null,{timeout:13000});
  await b.waitForFunction(()=>__atc.ghosts.proxies().length===1,null,{timeout:5000});
  const visibility=await b.evaluate(()=>{window.testRide.done=true;return window.testRide});
  console.log('visibility',visibility);
  assert.ok(visibility.total>0);
  assert.equal(visibility.missing,0);
  assert.equal(visibility.doubled,0);
  const passenger=await b.evaluate(()=>{
    const a=__atc,p=a.player,c=a.ghosts.proxies()[0];
    p.pos.x=c.x+1.5*Math.cos(c.heading);
    p.pos.z=c.z-1.5*Math.sin(c.heading);
    p.y=c.y;
    a.input.keyHandlers.get('KeyE')();
    return {match:p.boarding?.veh===c,speed:c.speed};
  });
  console.log('passenger',passenger);
  assert.ok(passenger.match);
  await b.waitForFunction(()=>__atc.player.inCar?.proxy,null,{timeout:13000});

  const station = (p,state)=>p.waitForFunction(state=>document.querySelector('#radio').dataset.state===state,state,{timeout:16000});
  const engine = p=>p.evaluate(async()=>{
    const { carAudioState }=await import('/js/caraudio.js');
    const { voices }=carAudioState(), f=voices.frameBuf;
    return {kind:voices.state[0]?.kind,active:f[2],rpm:f[3],load:f[4],speed:f[6]};
  });
  const signal = p=>p.evaluate(async()=>{
    const { audioGraph }=await import('/js/audio.js');
    const {ctx,dry}=audioGraph(),probe=ctx.createAnalyser();
    dry.connect(probe);
    const buf=new Float32Array(probe.fftSize);
    let peak=0;
    for(let i=0;i<30;i++){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      probe.getFloatTimeDomainData(buf);
      let power=0;
      for(const x of buf)power+=x*x;
      peak=Math.max(peak,Math.sqrt(power/buf.length));
    }
    dry.disconnect(probe);
    return peak;
  });
  await Promise.all(pair.map(p=>station(p,'live')));
  const preset=await a.locator('#radio strong').innerText();
  assert.ok(['Fajn rádio','Evropa 2'].includes(preset));
  assert.equal(await a.evaluate(()=>__atc.game.car.ignition),'running');
  await sleep(600);
  await Promise.all(pair.map(async (p,i)=>{
    const radio=await p.locator('#radio strong').innerText(), level=await signal(p);
    const motor=await engine(p);
    console.log('audio',i,JSON.stringify({radio,level,...motor}));
    assert.equal(radio,preset);
    assert.ok(level>.00001);
    assert.equal(motor.kind,c.kind);
    assert.equal(motor.active,1);
    await p.screenshot({path:join(out,i+'.jpg')});
  }));

  await b.keyboard.press('r');
  await station(b,'off');
  await station(a,'live');
  await b.keyboard.press('r');
  await station(b,'live');
  await a.keyboard.press('r');
  await Promise.all([station(a,'off'),station(b,'hidden')]);
  // The HUD changes on the packet. Let the 85 ms fade and WebAudio
  // output buffer finish before testing for silence on the dry bus.
  await sleep(250);
  const quiet=await signal(b);
  console.log('switched off',quiet);
  assert.ok(quiet<.00001);
  const idle=await engine(b);
  await a.keyboard.down('w');
  try {
    await b.waitForFunction(()=>__atc.player.inCar?.driveLoad>.18,null,{timeout:6000});
    await sleep(550);
    const gas=await engine(b);
    console.log('throttle',JSON.stringify({idle,gas}));
    assert.ok(gas.load>idle.load);
  } finally { await a.keyboard.up('w'); }
  await a.keyboard.down('s');
  await b.waitForFunction(()=>Math.abs(__atc.player.inCar?.speed)<.8,null,{timeout:4000});
  await a.keyboard.up('s');
  await b.keyboard.press('e');
  await b.waitForFunction(()=>!__atc.player.inCar,null,{timeout:10000});
  await sleep(300);
  assert.equal((await engine(b)).active,0);
  await a.keyboard.press('e');
  await b.waitForFunction(()=>window.testCar.mesh.visible&&__atc.parked.includes(window.testCar)&&!__atc.ghosts.proxies().length,null,{timeout:10000});
  await b.waitForFunction(()=>window.testCar.ignition==='running',null,{timeout:4000});
  console.log('passenger engine stopped, street car restored');
}
