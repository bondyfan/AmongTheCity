// Runs inside the single isolated page of anti-strike-webgpu-browser.mjs.
// Use both real ticket controllers and one real match renderer. The second
// seat exchanges only local messages and never allocates a game surface.
export async function lifecycle() {
  const {createMatch}=await import('/js/anti-strike/match.js');
  const {Tickets}=await import('/js/anti-strike/hall-tickets.js');
  const {HALL,TICKET}=await import('/js/anti-strike/hall-site.js');
  const {GraphicsApi}=await import('/js/graphics-api.js');
  const assert=(ok,what)=>{if(!ok)throw Error(what);};
  const ids=['a','b'],wire=[],exits=[],operations=[];
  let time=100000,prepared,session;
  const clock=()=>time;
  const clients=ids.map((uid,i)=>{
    const state={x:HALL.x+4,y:HALL.y,z:HALL.z+137.5,joined:i+1};
    const net={uid,online:true,remotes:new Map(),net:{joined:i+1,sendEvent(event,to){
      if(event.type==='anti-hall')wire.push({event:{...event,from:uid},to});
    }}};
    const bank={cash:1000,canPay(cost){return this.cash>=cost;},
      pay(cost){this.cash-=cost;if(!i)operations.push(-cost);return true;},
      earn(cost){this.cash+=cost;if(!i)operations.push(cost);}};
    const tickets=new Tickets({net,bank,clock,localClock:clock,player:{pos:state,y:HALL.y},onEnter:()=>true});
    return {state,net,bank,tickets};
  });
  const [{net,bank,tickets}]=clients;
  const match=createMatch({net,clock,onExit:(text,failed)=>{exits.push({text,failed});tickets.finish(failed);}});
  const graphics=new GraphicsApi({setApi(){}},()=>{});
  graphics.backend=window.city;
  graphics.world(true);
  graphics.present('webgpu');
  tickets.onPrepare=s=>{session=s;return prepared=match.prepare(s);};
  tickets.onEnter=s=>match.enter(s);
  tickets.onCancel=()=>match.cancelPreparation();
  clients.forEach((c,i)=>c.net.remotes.set(ids[1-i],{state:clients[1-i].state,lastSeen:time}));
  function step(ms){
    for(let n=0;n<ms;n+=40) {
      time+=40;
      for(const c of clients)for(const peer of c.net.remotes.values())peer.lastSeen=time;
      for(const {event,to} of wire.splice(0))clients[ids.indexOf(to)].tickets.receive(event);
      for(const c of clients)c.tickets.update();
    }
  }
  try {
    for(const c of clients)assert(c.tickets.choose('elimination') && c.tickets.buy(),'purchase');
    step(720);
    clients.forEach((c,i)=>{
      assert(c.tickets.take(),'capsule');
      Object.assign(c.state,{x:HALL.x-7+i*2,z:HALL.z+116});
    });
    step(1100);
    for(const c of clients)assert(c.tickets.ready(),'ready');
    step(2600);
    assert(await prepared,'ready GPU');
    assert(!match.active && document.querySelector('#anti-match')?.inert,'early activation');
    step(4800);
    assert(match.active && bank.cash===1000-TICKET,'admission '+tickets.phase);
    const gpu=match.renderer;
    const info=window.assertGPU(gpu);
    graphics.world(false,gpu);
    assert(graphics.active==='webgpu' && !graphics.inWorld && window.city.canvas.isConnected,'city underlay');
    match.update(.016);
    await gpu.device.queue.onSubmittedWorkDone();
    const lost=gpu.device.lost;
    gpu.device.destroy();
    await lost;
    await new Promise(resolve=>requestAnimationFrame(resolve));
    assert(!match.active && !document.querySelector('#anti-match') && exits[0]?.failed,'device loss');
    tickets.finish(true);
    assert(bank.cash===1000 && operations.length===2,'single refund');
    const attempt=match.prepare(session);
    match.cancelPreparation();
    assert(!await attempt && !match.enter(session) && !document.querySelector('#anti-match'),'late cancellation');
    assert(await match.prepare(session) && match.enter(session),'re-entry');
    window.assertGPU(match.renderer);
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));
    assert(!match.active && !document.querySelector('#anti-match') && exits.length===2 && !exits[1].failed,'Escape');
    return {info,mode:session.mode,cash:bank.cash,operations,exits,cancelled:true,reentered:true};
  } finally {match.dispose();}
}
