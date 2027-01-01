// One local guest and one live WebGPU canvas. Use atc-heavy and supply an
// output directory. Freeze the simulation only to repeat the camera angle.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createServer} from 'vite';
const dir=process.argv[2];
if(!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Run via atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(dir,{recursive:true});
let browser,server,page;
const report={errors:[],views:[],hits:[]};
const log=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(report,null,2));
const wait=(fn,arg,timeout=90000)=>page.waitForFunction(fn,arg,{timeout});
async function capture(name) {
  await wait(n=>probe.frames>=n,await page.evaluate(()=>probe.frames+4));
  const view=await page.evaluate(()=>probe.read());
  assert.equal(view.api,'webgpu');
  console.log(name,JSON.stringify(view));
  report.views.push({name,...view});
  log();
  await page.screenshot({path:join(dir,name+'.jpg'),quality:95,timeout:30000});
  return view;
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54987,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{report.errors.push(e.message); console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{if(/WebGPU:|GPUValidation|Invalid ShaderModule|WGSL/.test(m.text())) {
    report.errors.push(m.text().slice(0,520)); console.log(m.text().slice(0,520));
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(!u.startsWith(url)||r.request().method()!=='GET'||/\/(api|local-assets|assets\/(music|radio))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,mouseLook:false,
      season:'summer',weather:'clear',graphicsApi:'webgpu',volume:0,chatter:false,chatVoice:false,v:2}));
    window.gpu=()=>{
      const canvas=document.getElementById('atc-webgpu');
      return window.__atc?.graphicsApi==='webgpu' && canvas?.clientWidth &&
        !!canvas.getContext('webgpu')?.getConfiguration()?.device;
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click();
  await wait(()=>gpu() && __atc.game.mode==='play' && !document.getElementById('enter-overlay'),null,240000);
  console.log('Active WebGPU device');
  if(await page.evaluate(()=>__atc.career.welcome()?.phase==='film')) {
    await wait(()=>document.querySelector('.welcome-film'));
    await page.keyboard.press('Escape');
  }
  await wait(()=>__atc.career.welcome()?.phase==='explore' && !document.body.classList.contains('story-cinema') &&
    __atc.parked.some(c=>c.parkOrigin==='loan' && Math.hypot(c.x-__atc.player.pos.x,c.z-__atc.player.pos.z)<3.4));
  await prepare(true);
  report.device=await page.evaluate(()=>[probe.backend.label,__atc.settings.preset,probe.backend.canvas.width,probe.backend.canvas.height]);
  console.log(report.device);
  const fire=async(from,to,t=1)=>{
    const hit=await page.evaluate(([from,to,t])=>{const h=probe.fire(from,to);probe.advance(t);return h;},[from,to,t]);
    report.hits.push(hit);console.log('P12',hit);log();return hit;
  };
  await capture('00-bok');
  for(const [i,z] of [-.32,-.16,-.25].entries()) {
    const [,part]=await fire([1.98,1.15,z],[.1,1.15,z],i===2?.1:1);
    assert.equal(part,'glass');
    const view=await capture(['01-prasklina','02-praskliny','03-odlet'][i]);
    assert.ok(Object.values(view.panes).includes(i+1));
    if(i===2) assert.ok(view.burst>0);
  }
  await page.evaluate(()=>probe.advance(1));
  const side=await capture('04-okraj');
  assert.ok(side.draws && !side.burst);
  report.through=await page.evaluate(()=>{
    const p=probe;
    const h=p.trace(__atc.world,p.world(1.98,1.15,-.25),p.world(0,1.15,-.25).sub(p.world(1.98,1.15,-.25)).normalize(),5,__atc.footCombat.cars());
    return {opposite:h?.pane?.sign,distance:h?.distance};
  });
  assert.equal(report.through.opposite,-1);
  await page.evaluate(()=>probe.view([-2.8,1.45,-.66],[-.76,1.12,-.2],27));
  await capture('05-druha-strana');
  await page.evaluate(()=>probe.view([.42,1.95,-3.22],[0,1.15,-.79],26));
  for(let i=0;i<3;i++) assert.equal((await fire([.21,1.56,-2.61],[.22,1.08,-.74]))[1],'glass');
  await capture('06-celni');
  await page.evaluate(()=>probe.view([-.41,2.38,3.55],[0,1.23,1.44],28));
  for(let i=0;i<3;i++) assert.equal((await fire([.26,1.65,2.83],[.26,1.14,1.34]))[1],'glass');
  await capture('07-zadni');
  await page.evaluate(()=>{probe.side();probe.time(.98);});
  const night=await capture('08-noc');
  assert.ok(night.night>.9 && night.draws>0);
  await page.evaluate(()=>{
    const a=__atc,p=probe, at=p.world(7,0,-.2);
    const vehicle=a.vehicles.add('fabia',at.x,at.z,p.car.heading+Math.PI/2);
    p.lamp=vehicle;
    a.lightPools.update(.05,p.cam,a.world,a.sky,720,a.traffic.cars,vehicle);
  });
  await capture('08-svetla');
  await page.evaluate(()=>__atc.vehicles.remove(probe.lamp));
  await page.evaluate(()=>{probe.time(.58);probe.resume();});
  await page.keyboard.press('e');
  await wait(()=>__atc.game.car===probe.car && !__atc.player.boarding && !__atc.player.doorAnim);
  await page.keyboard.press('c');
  await wait(()=>__atc.cam().cabin);
  const cabin=await capture('09-zevnitr');
  assert.ok(cabin.draws>0);
  assert.ok(await page.evaluate(()=>!probe.car.mesh.getObjectByName('Driver rain')?.visible));
  await page.keyboard.press('c');
  await wait(()=>!__atc.cam().cabin);
  await page.evaluate(()=>{probe.pause();probe.side();});
  assert.ok((await capture('10-s-ridicem')).crew);
  await page.evaluate(()=>probe.view([2.85,3.8,-19],[0,1,0],8));
  assert.ok(!(await capture('11-odstup')).crew);
  await page.evaluate(()=>probe.setCarLod(probe.car.mesh,true));
  const far=await capture('11-vzdalene');
  assert.ok(far.far && far.draws===3);
  await page.evaluate(()=>probe.setCarLod(probe.car.mesh,false));
  await page.evaluate(()=>{probe.side();probe.straighten(probe.car);});
  assert.equal((await capture('12-oprava')).pieces,0);
  report.queue=await queue();
  console.log('Queue',report.queue);
  log();
  // The introduction limits the amount of traffic at the station. Switch
  // the same guest tab to free play to find a real car with an AI occupant.
  await page.evaluate(()=>{
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:25,z:-122,h:Math.PI}}));
    localStorage.setItem('atc-look-free','1-m06-m06');
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled').waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
  });
  await page.locator('.atc-mode.free').click();
  await page.locator('.atc-cities input').check();
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await wait(()=>gpu() && __atc.game.mode==='play' && !document.getElementById('enter-overlay'),null,180000);
  await wait(()=>gpu() && __atc.traffic.cars.size>3 && [...__atc.traffic.cars].some(c=>
    !c.ai?.ghost && c.mesh.visible && c.mesh.userData.carState?.lit &&
    c.mesh.userData.carState.body.material.userData.glassU.uCabP.value.x>=0));
  await prepare(false);
  report.traffic=await traffic();
  console.log('Traffic',report.traffic);
  log();
  report.architecture=[];
  for(const store of [false,true]) {
    const result=await architecture(store);
    console.log('Architecture',result);
    report.architecture.push(result);
    log();
  }
  assert.deepEqual(report.errors,[]);
} catch(error) {
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,mode:window.__atc?.game.mode,
    phase:window.__atc?.career?.welcome()?.phase,frames:window.probe?.frames})).catch(()=>{}));
  throw error;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}

async function prepare(station) {
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  await page.evaluate(async station=>{
    const a=__atc;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {Clock,Vector3}=await import('/libs/three.module.js');
    const {trace,applySurface,shotPath}=await import('/js/foot-trace.js');
    const {overrideTod,overrideSky}=await import('/js/worldclock.js');
    const {straighten}=await import('/js/garage.js');
    const {setCarLod}=await import('/js/vehicles.js');
    const {updateSky}=await import('/js/sky.js');
    const car=a.parked.find(c=>c.parkOrigin==='loan' && Math.hypot(c.x-a.player.pos.x,c.z-a.player.pos.z)<3.4);
    const p=window.probe={frames:0,car,target:car,straighten,trace,applySurface,shotPath,setCarLod,Vector3};
    const delta=Clock.prototype.getDelta;
    p.pause=()=>{Clock.prototype.getDelta=()=>0;};
    p.resume=()=>{Clock.prototype.getDelta=delta;p.cam=null;};
    p.time=t=>{
      overrideTod(t);overrideSky(t);
      updateSky(a.sky,t,a.camera,a.scene,a.player.y);
      a.lightPools.update(.05,a.camera,a.world,a.sky,720,a.traffic.cars);
    };
    p.world=(x,y,z)=>p.target.mesh.userData.carState.body.localToWorld(new Vector3(x,y,z));
    p.view=(from,to,fov)=>{
      const cam=p.cam=a.camera.clone(false);
      cam.position.copy(p.world(...from));
      cam.lookAt(p.world(...to));cam.fov=fov;
    };
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      if(p.cam) {
        const c=frame.camera;
        c.position.copy(p.cam.position);c.quaternion.copy(p.cam.quaternion);
        c.fov=p.cam.fov;c.updateProjectionMatrix();c.updateMatrixWorld(true);
      }
      const result=render.call(this,frame);
      p.frames++;
      if(p.timing) p.timing.push(performance.now());
      return result;
    };
    p.read=()=>{
      if(!gpu() || !p.backend.canvas.isConnected || a.game.mode!=='play') throw Error('Lost WebGPU');
      const {blended,opaque,seats}=p.backend.draws, car=p.target;
      const body=car.mesh.userData.carState.body;
      const pieces=[];
      car.mesh.traverseVisible(m=>{if(m.name==='Broken glass') pieces.push(m);});
      const fragments=blended.filter(d=>d.kind===29 && pieces.some(m=>d.buffers?.attributes?.[0]===m.geometry.attributes.position));
      return {api:a.graphicsApi,kind:car.kind,night:a.sky.nightK,crew:!!seats.crew.active.get(body)?.shown,
        cabin:a.cam().cabin,far:car.mesh.userData.lod.far_,panes:Object.fromEntries(Object.entries(car.panes??{}).map(([k,r])=>[k,r.hits.length])),
        pieces:pieces.length,draws:fragments.length,triangles:fragments.reduce((s,d)=>s+d.size/3,0),
        burst:a.footCombat.fx.pool.filter(r=>r?.spin && r.m.visible).length,opaque:opaque.length};
    };
    // Use the ordinary torso-to-crosshair firing path with a reproducible
    // shoulder position. No direct damage flags or injected shader uniforms.
    p.fire=(from,to)=>p.fireAt(p.world(...from),p.world(...to));
    p.fireAt=(from,to)=>{
      if(!gpu()) throw Error('Lost WebGPU');
      const f=a.footCombat;
      const cam=a.camera.clone(false);
      cam.position.copy(from);cam.lookAt(to);
      const shoulder={pos:cam.position,y:cam.position.y-1.76*.8,heading:cam.rotation.y};
      f.arms.refillSlot(1); f.arms.equip(1,false);
      f.fire(shoulder,cam,0);
      f.arms.equip(0,false);
      const h=f.stats.last;
      return [h?.kind,h?.part,h?.material,h?.distance,Object.values(p.target.panes??{}).map(p=>p.hits.length)];
    };
    p.advance=t=>{for(let i=0;i<Math.round(60*t);i++) a.footCombat.fx.update(1/60);};
    p.pause();p.time(.58);
    p.side=()=>p.view([2.65,1.34,-.78],[.76,1.15,-.21],27);
    if(station) p.side();
  },station);
  await wait(()=>probe.frames>8);
}

async function traffic() {
  const car=await page.evaluate(async()=>{
    const {hasTrafficDriver}=await import('/js/shot-driver.js');
    const a=__atc,p=probe, f=a.footCombat;
    const distance=c=>c.mesh.position.distanceTo(a.camera.position);
    const cars=f.cars();
    for(const c of [...a.traffic.cars].sort((a,b)=>distance(a)-distance(b))) {
      const st=c.mesh.userData.carState;
      if(!st?.lit || !c.mesh.visible || c.ai?.ghost || !hasTrafficDriver(c)) continue;
      const u=st.body.material.userData.glassU;
      if(!u.uCabC.value.w || u.uCabP.value.x<0) continue;
      p.target=c;
      const x=Math.sign(u.uCabW.value.x)*u.uCabC.value.x,y=u.uCabC.value.y,z=u.uCabB.value.w;
      const from=[x,y+.69,z-2.65], to=[x,y+.66,z];
      p.check=to=>{
        const o=p.world(...from), d=p.world(...to).sub(o).normalize();
        return p.shotPath(a.world,o,d,o,75,cars,f.combat.targets).hit;
      };
      const h=p.check(to);
      if(h?.part!=='glass'||h.object!==c) continue;
      p.setCarLod(c.mesh,false);
      p.view([x-.31,y+.98,z-2.86],[0,y+.61,z],30);
      p.shot={from,to};
      return c.kind;
    }
    throw Error('No near driver with a loaded portrait');
  });
  const before=await capture('13-provoz');
  assert.ok(before.crew);
  const hits=await page.evaluate(()=>{
    const p=probe,{from,to}=p.shot;
    const hits=[];
    for(let i=0;i<3;i++) {
      hits.push(p.fire(from,to)[1]);
      p.advance(1);
    }
    return hits;
  });
  assert.deepEqual(hits,['glass','glass','glass']);
  const broken=await capture('14-provoz-okraj');
  assert.ok(broken.crew && broken.draws);
  const hit=await page.evaluate(()=>{
    const p=probe,{from,to}=p.shot, c=p.target;
    p.rim=c.mesh.userData.carState.body.getObjectByName('Broken glass');
    for(const dy of [-.11,-.14,-.095,-.08,-.06,-.035,.02,.05]) {
      const aim=[to[0],to[1]+dy,to[2]];
      const h=p.check(aim);
      if((h?.kind!=='body' && h?.kind!=='head') || h.object.car!==c) continue;
      const result=p.fire(from,aim);
      p.advance(1);
      return {zone:result[0],hp:c.driver?.hp};
    }
    throw Error('No unobstructed driver ray');
  });
  await wait(n=>probe.frames>n,await page.evaluate(()=>probe.frames+4));
  const after=await page.evaluate(()=>({...probe.read(),same:probe.rim===probe.target.mesh.userData.carState.body.getObjectByName('Broken glass')}));
  assert.ok(hit.hp<100 && after.same && after.draws);
  return {car,hits,hit,after};
}

async function architecture(store) {
  const found=await page.evaluate(store=>{
    if(!gpu()) throw Error('Lost WebGPU');
    const a=__atc,p=probe,f=a.footCombat;
    const models=store ? a.world.stores.list : [...a.world.interiors.models.values()];
    const candidates=[];
    for(const m of models) {
      if(!m.group?.visible || !m.group.parent) continue;
      for(const b of m.pieces??[]) {
        if(b.kind!=='glass'||b.dead||b.hx<.34||b.hy<.4) continue;
        if(store ? b.leaf : b.plain!==false) continue;
        const dist=Math.hypot(b.x-a.player.pos.x,b.z-a.player.pos.z,3*(b.y-a.player.y));
        candidates.push({m,b,dist});
      }
    }
    for(const {m,b} of candidates.sort((a,b)=>a.dist-b.dist).slice(0,100)) {
      const {x,y,z,yaw,hx,hy}=b;
      const n=new p.Vector3(Math.sin(yaw),0,Math.cos(yaw));
      const center=new p.Vector3(x,y,z);
      const to=center.clone();
      if(b.plain===false) to.add(new p.Vector3(.485*hx*n.z,-.315*hy,-.485*hx*n.x));
      for(const sign of [1,-1]) {
        const d=n.clone().multiplyScalar(-sign);
        const o=to.clone().addScaledVector(d,-1.7);
        const check=()=>p.shotPath(a.world,o,d,o,3,f.cars(),f.combat.targets).hit;
        const h=check();
        if(h?.object?.box!==b || h.object.section===-1) continue;
        p.facade={m,b,check,section:h.object.section};
        const cam=p.cam=a.camera.clone(false);
        cam.position.copy(center).addScaledVector(d,-3.3*Math.max(hy,.6*hx));
        cam.lookAt(center);cam.fov=45;
        const shots=[];
        for(let i=0;i<3;i++) {
          shots.push(p.fireAt(o,to)[2]);
          p.advance(1);
        }
        const part=h.object.section==null ? b : b.sections[h.object.section];
        p.facade.mark=part.cracks;
        return {store,id:m.f._id,section:h.object.section,shots,opening:check()?.object?.box!==b,mark:part.cracks?.name};
      }
    }
    return {store,models:models.length,candidates:candidates.length,skipped:true};
  },store);
  if(found.skipped) return found;
  assert.deepEqual(found.shots,['glass','glass','glass']);
  assert.ok(found.opening && found.mark==='Broken glass');
  await wait(n=>probe.frames>n,await page.evaluate(()=>probe.frames+4));
  const name=store?'16-vyloha':'15-dum';
  await page.screenshot({path:join(dir,name+'.jpg'),quality:95});
  const result=await page.evaluate(()=>{
    if(!gpu()) throw Error('Lost WebGPU');
    const {m,b,mark,check}=probe.facade;
    const windows=__atc.world.interiors.windows;
    const draws=probe.backend.draws.blended.filter(d=>d.kind===29 &&
      d.buffers?.attributes?.[0]===mark.geometry.attributes.position).length;
    const key=windows.records.get(m.f._id).keys().next().value;
    windows.repair(m.f._id,key,m);
    return {draws,restored:!mark.parent && check()?.object?.box===b};
  });
  assert.ok(result.draws===1 && result.restored);
  return {name,...found,...result};
}

// Synthetic grid in the live game. Toggle only the added draws, preserving
// the same 24 damaged, unpooled cars and camera in both sample sets.
async function queue() {
  const setup=await page.evaluate(()=>{
    const a=__atc,p=probe;
    p.target=p.car;
    p.queue=[];p.parts=[];
    p.view([0,17,-23],[0,6,-3],51);
    const start=performance.now();
    for(let i=0;i<24;i++) {
      const at=p.world((i%6-2.5)*2.65,5,Math.floor(i/6)*5.4-11);
      const c=a.vehicles.add('octavia',at.x,at.z,p.car.heading);
      c.y=c.mesh.position.y=at.y;
      const b=c.mesh.userData.carState.body;
      const o=b.localToWorld(new p.Vector3(.26,1.58,-2.61));
      const d=b.localToWorld(new p.Vector3(.26,1.08,-.74)).sub(o).normalize();
      for(let j=0;j<3;j++) p.applySurface({},p.trace({},o,d,6,[c]),'bullet',34);
      p.setCarLod(c.mesh,i>=12);
      p.queue.push(c);
      c.mesh.traverseVisible(m=>{if(m.name==='Broken glass') p.parts.push(m);});
    }
    return {cars:p.queue.length,patches:p.parts.length,setupMs:performance.now()-start};
  });
  assert.equal(setup.patches,24);
  const samples=[];
  for(const on of [false,true,true,false]) {
    const n=await page.evaluate(on=>{for(const m of probe.parts) m.visible=on;return probe.frames;},on);
    await wait(n=>probe.frames>=n+7,n);
    await page.evaluate(()=>{probe.timing=[];});
    await wait(()=>probe.timing.length>=30);
    samples.push(await page.evaluate(on=>{
      if(!gpu()) throw Error('Lost WebGPU');
      const p=probe, t=p.timing;
      p.timing=null;
      const draws=p.backend.draws.blended.filter(d=>d.kind===29 && p.parts.some(m=>d.buffers?.attributes?.[0]===m.geometry.attributes.position));
      const times=t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b);
      return {on,draws:draws.length,triangles:draws.reduce((n,d)=>n+d.size/3,0),
        frames:times.length,median:times[Math.floor(times.length*.5)],p90:times[Math.floor(times.length*.9)]};
    },on));
  }
  await page.evaluate(()=>{for(const c of probe.queue) __atc.vehicles.remove(c);});
  assert.ok(samples.every(s=>s.draws===(s.on?24:0)),JSON.stringify(samples));
  return {...setup,samples};
}
