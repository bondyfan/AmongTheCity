// One offline guest. Use atc-heavy and point PLAYWRIGHT_MODULE at playwright-core.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server, browser, page;
const errors = [];
try {
  server = await createServer({server:{host:'127.0.0.1',port:5493,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1024,height:576}});
  page.setDefaultTimeout(75000);
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,400));});
  page.on('console',m=>{
    if (/GPUValidation|Invalid ShaderModule|^WebGPU:|Chyba při načítání/.test(m.text())) {
      errors.push(m.text().slice(0,240));
      if (errors.length<4) console.error(errors.at(-1));
    }
  });
  const guard=process.env.DOG_YARD_ONLY==='guard';
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio))\//.test(u)) return r.abort();
    if (guard && /\/assets\/(loading|club-music)\/.*\.(mp3|wav|ogg)/.test(u)) return r.abort();
    return r.continue();
  });
  const yardOnly=guard || process.env.DOG_YARD_ONLY==='1';
  if (guard && process.env.CAPTURE_DIR) await (await import('./dog-guard-browser.mjs')).observeMix(page);
  await page.addInitScript(({yardOnly,guard})=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',resScale:.8,
      season:'summer',weather:'clear',mouseLook:false,volume:guard ? .8 : .28,chatter:false,chatVoice:false,v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    // Synthetic guest in this fresh browser only, already past the film.
    const pos=yardOnly ? {x:914,z:-3766,h:0} : {x:25,z:-122,h:Math.PI};
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos}));
    window.checkGPU=()=>{
      const el=document.querySelector('#atc-webgpu');
      const device=el?.getContext('webgpu')?.getConfiguration()?.device;
      if (window.__atc?.graphicsApi!=='webgpu' || !el?.clientWidth || !el.height || !(device instanceof GPUDevice))
        throw Error('Inactive WebGPU device');
      return device;
    };
  },{yardOnly,guard});
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.evaluate(async night=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(night?23/24:.6);
  },yardOnly);
  await page.locator('.atc-welcome:enabled').click();
  await page.waitForFunction(()=>document.querySelector('.fp-stage canvas[data-api=webgpu]')
    ?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice);
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil',exact:true}).click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,{timeout:210000});
  console.log('Active WebGPU',await page.evaluate(()=>{
    const device=checkGPU();
    return [device.constructor.name,device.adapterInfo?.vendor,device.adapterInfo?.architecture,device.label];
  }));
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!!checkGPU() && __atc.game.mode==='play' && !document.querySelector('.welcome-film') &&
    __atc.footCombat && !__atc.life.dogs.env.player.gone);
  if (guard) await (await import('./dog-guard-browser.mjs')).checkGuard(page);
  else if (yardOnly) await checkYard(page);
  else {
    await page.waitForFunction(()=>!!checkGPU() && __atc.peds.peds.some(p=>p.state==='walk' && !p.cit.compact));
    await checkAttack(page);
  }
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(await page?.evaluate(()=>{
    checkGPU();
    const {world,life,peds,player}=__atc;
    return {actors:peds.peds.length,visible:life.dogs.count,plots:world.gardens?.live.size,
      walker:!life.dogs.env.player.gone,x:player.pos.x,z:player.pos.z,
      yards:life.dogs.visible.filter(d=>d.route).map(d=>d.id)};
  }).catch(()=>null));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}

async function checkAttack(page) {
  const setup=await page.evaluate(async()=>{
    checkGPU();
    const {player,peds,world,life,vitals,footCombat:gun,camera}=__atc;
    const {shotPath}=await import('/js/foot-trace.js');
    const {audioGraph,spatialState}=await import('/js/audio.js');
    const dogs=life.dogs, events=[];
    if (world.dogs!==dogs || !audioGraph()) throw Error('Missing live dog or audio wiring');
    const sound=dogs.env.sound;
    dogs.env.sound=(d,kind)=>{
      const played=sound(d,kind);
      const voice=spatialState().findLast(s=>s.x===d.x && s.z===d.z);
      events.push({kind,played,level:voice?.level,pan:voice?.pan});
      return played;
    };
    // Place the guest in a clear lane near a real walker. Prefer a natural
    // dog owner, otherwise give one pedestrian a large dog for this trial.
    const options=peds.peds.filter(p=>p.state==='walk' && !p.cit.compact);
    options.sort((a,b)=>+(!!b.dog&&b.breed===3)-+(!!a.dog&&a.breed===3));
    const aim=camera.clone();
    const fireAt=(x,y,z,slot)=>{
      gun.arms.refillSlot(slot);
      gun.arms.equip(slot,false);
      aim.position.set(player.pos.x,player.y+(player._cit?.headTop??1.76)*.8,player.pos.z);
      aim.lookAt(x,y,z);
      gun.fire(player,aim,0);
      return gun.stats.last?.kind;
    };
    for (const p of options) {
      const centre=p.cit.joints?.()?.chest ?? p.mesh.position.clone().add({x:0,y:1.04,z:0});
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4, x=p.x+Math.sin(angle)*3.2, z=p.z+Math.cos(angle)*3.2;
        const y=dogs.env.groundY(x,z);
        if (!Number.isFinite(y) || Math.abs(y-p.mesh.position.y)>.25) continue;
        const shoulder=aim.position.set(x,y+(player._cit?.headTop??1.76)*.8,z);
        const dir=centre.clone().sub(shoulder).normalize();
        if (shotPath(world,shoulder,dir,shoulder,60,gun.cars(),gun.combat.targets).hit?.object!==p) continue;
        const natural=!!p.dog && p.breed===3;
        const start=natural?p.dog:{x:p.x+.5*Math.cos(p.heading)-.5*Math.sin(p.heading),
          z:p.z-.5*Math.sin(p.heading)-.5*Math.cos(p.heading)};
        let blocked=false;
        for(let j=0;j<=30;j++){
          const q={x:x+(start.x-x)*j/30,z:z+(start.z-z)*j/30};
          if (world.collide(q,j===0?.42:.21,{interior:true,yLo:y+.03,yHi:y+.7,aboveY:y+.3})) {blocked=true; break;}
        }
        if (blocked) continue;
        Object.assign(player.pos,{x,z});
        player.y=y;
        if(!natural) Object.assign(p,{prop:4,breed:3,propTint:0x986633,leadSide:1,dog:null});
        dogs.env.choose=()=>.2;
        dogs.update(0,peds.peds,player.pos);
        const d=p.dog, hp=vitals.hp(), leads=dogs.leads.geometry.drawRange.count;
        const from=Math.hypot(d.x-x,d.z-z);
        const first=fireAt(centre.x,centre.y,centre.z,3);
        window.trial={p,d,events,hp,fireAt};
        return {natural,first,hp,from,leads,dead:p.dead,state:p.state,by:p.by,mode:d.mode};
      }
    }
    throw Error('No safe shooting lane');
  });
  console.log('Owner',setup);
  assert.ok(setup.leads>0 && setup.dead && setup.mode==='chase' && setup.by==='bullet');
  await page.waitForFunction(()=>!!checkGPU() && (trial.events.some(e=>e.kind==='bite') || !trial.d.incident),null,{timeout:45000});
  const result=await page.evaluate(()=>{
    checkGPU();
    const {player,life,vitals}=__atc,{p,d,hp,events,fireAt}=trial;
    const gap=Math.hypot(player.pos.x-d.x,player.pos.z-d.z);
    const loss=hp-vitals.hp();
    const hit=fireAt(d.x,d.gy+.38,d.z,1);
    return {loss,gap,hit,dead:d.dead,ownerState:p.state,mode:d.mode,events,rendered:life.dogs.visible.includes(d)};
  });
  console.log('Dog',result);
  assert.ok(result.loss>=14 && result.gap<.9);
  assert.ok(result.hit==='dog' && result.dead && result.rendered);
  assert.equal(result.events.filter(e=>e.kind==='yelp' && e.played && e.level>0).length,1);
  await page.waitForFunction(()=>!!checkGPU() && trial.d.fall===1);
  const end=await page.evaluate(async()=>{
    await checkGPU().queue.onSubmittedWorkDone();
    const {d,events}=trial;
    return {down:d.dead && !d.incident && !d.bite && __atc.life.dogs.visible.includes(d),
      yelps:events.filter(e=>e.kind==='yelp').length};
  });
  console.log('After fall',end);
  assert.deepEqual(end,{down:true,yelps:1});
}

async function checkYard(page) {
  await page.evaluate(async()=>{
    checkGPU();
    const {world,player,life:{dogs}}=__atc;
    const {overrideTod}=await import('/js/worldclock.js');
    const {spatialState}=await import('/js/audio.js');
    const {distPointToSegment,pointInPolygon}=await import('/js/geo.js');
    const {dogCover}=await import('/js/dog-shot.js');
    const calls=[], play=dogs.env.sound;
    dogs.env.sound=(d,kind)=>{
      const played=play(d,kind);
      if (kind==='yard') {
        const voice=spatialState().findLast(v=>v.x===d.x&&v.z===d.z);
        calls.push({id:d.id,played,pan:voice?.pan,level:voice?.level});
      }
      return played;
    };
    const move=(x,z)=>{
      Object.assign(player.pos,{x,z});
      player.y=world.walkY(x,z);
    };
    window.yardTrial={calls,move,distPointToSegment,pointInPolygon,dogCover};
    overrideTod(23/24);
    const x=914,z=-3766;
    await world.city.ensureTiles(x,z);
    world.terrain.ensure?.(x,z);
    move(x,z);
  });
  await page.waitForFunction(()=>!!checkGPU() &&
    __atc.life.dogs.visible.some(d=>d.route && !d.present && !d.silentUntil),null,{timeout:85000});
  const site=await page.evaluate(()=>{
    checkGPU();
    const {world,life:{dogs}}=__atc;
    const {pointInPolygon,move,dogCover}=yardTrial;
    const ids=[];
    world.gardens.forEachDogYard(__atc.player.pos,135,y=>ids.push(y.id));
    const choices=dogs.visible.filter(d=>d.route&&!d.present&&!d.silentUntil);
    for (const d of choices) {
      const plan=[...world.gardens.live.values()].find(i=>i.plan.yard?.id===d.id)?.plan;
      if (!plan?.closed || !ids.includes(d.id)) continue;
      const ring=plan.poly.map(p=>[p.x,p.z]);
      for (let i=0;i<32;i++) {
        const angle=i*Math.PI/16, dx=Math.sin(angle), dz=Math.cos(angle);
        const x=d.x+dx*5,z=d.z+dz*5,y=dogs.env.groundY(x,z);
        if (pointInPolygon(x,z,ring) || world.collide({x,z},.45,{interior:true,yLo:y+.03,yHi:y+1.6,aboveY:y+.3})) continue;
        const cover=dogCover(world,{x,z,y:d.gy+.3},{x:-dx,y:0,z:-dz},5);
        if (!cover) continue;
        Object.assign(yardTrial,{d,ring,start:dogs.now,x:d.x,z:d.z});
        move(x,z);
        return {id:d.id,breed:d.breed.key,cover,ids,hour:dogs.env.hourOf()};
      }
    }
    throw Error('No safe point across a live garden fence ('+ids.join(',')+')');
  });
  console.log('Loaded garden',site);
  assert.ok(site.hour>21 && site.cover>0);
  await page.waitForFunction(()=>{
    checkGPU();
    const {d,ring,distPointToSegment,pointInPolygon,start}=yardTrial;
    if (!pointInPolygon(d.x,d.z,ring) || distPointToSegment(d.x,d.z,...d.route)>.002 || d.incident)
      throw Error('Dog left the patrol path');
    return __atc.life.dogs.now-start>5;
  },null,{timeout:105000});
  const result=await page.evaluate(async()=>{
    await checkGPU().queue.onSubmittedWorkDone();
    const {d,x,z,calls}=yardTrial;
    return {travel:Math.hypot(d.x-x,d.z-z),visible:__atc.life.dogs.visible.includes(d),calls};
  });
  console.log('Patrol',result);
  assert.ok(result.visible && result.travel>.01);
  assert.ok(result.calls.filter(s=>s.id===site.id).length<=2);
}
