// One offline guest. Supply PLAYWRIGHT_MODULE and CAPTURE_DIR under atc-heavy.
import {createServer} from 'vite';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {CAPTURE_DIR:dir,PLAYWRIGHT_MODULE,ATC_HEAVY_SLOT}=process.env;
if (!dir || !ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const {chromium}=await import(PLAYWRIGHT_MODULE || 'playwright-core');
const preset=process.argv[2]??'medium', touch=process.argv.includes('--touch');
const errors=[], report=[];
const record=(name,value)=>{report.push({name,value});console.log(name,JSON.stringify(value));};
let server,browser,page;
const wait=(fn,arg,timeout=55000)=>page.waitForFunction(fn,arg,{timeout});
async function shot(name) {
  const frame=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.live() && probe.frame>=n+6,frame);
  record(name,await page.evaluate(()=>probe.status()));
  await page.screenshot({path:dir+'/'+preset+'-'+name+'.jpg',quality:94,timeout:14000});
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  const args=['--enable-gpu','--mute-audio'];
  browser=await chromium.launch({channel:'chrome',headless:true,args});
  page=await browser.newPage({serviceWorkers:'block',hasTouch:touch,viewport:{width:1280,height:720}});
  const error=s=>{if(errors.length<8){errors.push(s);console.error(s)}};
  page.on('pageerror',e=>error(e.stack?.slice(0,480)));
  page.on('console',m=>{
    if (/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) error(m.text().slice(0,300));
    if (/No WebGPU adapter|WebGPU: NotSupportedError/.test(m.text())) void page.close().catch(()=>{});
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/'))return r.fulfill({json:{top:[],best:null}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(([preset,touch])=>{
    localStorage.setItem(touch?'atc-settings-mobile':'atc-settings',JSON.stringify({graphicsApi:'webgpu',preset,v:2,
      season:'summer',weather:'clear',resScale:1,volume:.15,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Průchod',realistic:true},pos:{x:92774,z:62109,h:1.67}}));
  },[preset,touch]);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  const gpu=await page.evaluate(async()=>{
    const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
    return a ? {vendor:a.info.vendor,arch:a.info.architecture,fallback:a.info.isFallbackAdapter} : null;
  });
  if(!gpu || gpu.fallback) {
    const session=await browser.newBrowserCDPSession();
    const {gpu:info}=await session.send('SystemInfo.getInfo');
    record('unavailable',{webgpu:info.featureStatus.webgpu,devices:info.devices.map(d=>d.deviceString)});
    throw Error('Hardware WebGPU unavailable, stopped before game start');
  }
  console.log('Adapter',gpu);
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:85000});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,185000);
  record('API',await page.evaluate(async()=>{
    const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
    device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
    const {world,settings,player,camera,interiors:sim,game}=__atc;
    const {spatialState}=await import('/js/audio.js');
    const p=window.probe={frame:0,voices:[]};
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===device && p.backend.canvas.isConnected && !__atc.net;
    p.place=(x,z)=>{Object.assign(player.pos,{x,z});Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});};
    p.model=()=>sim.models.get(p.id);
    p.locate=id=>{
      p.id=id;
      const f=world.city.buildings.find(o=>o._id===id);
      p.e=sim._doors(f)[0];
      p.base=p.model()?.plan.y0??world.walkY(p.e.x,p.e.z);
    };
    p.point=(dist,side=0)=>{
      const {x,z,nx,nz}=p.e;
      return [x+nx*dist+nz*side,z+nz*dist-nx*side];
    };
    p.depth=()=>p.e && (player.pos.x-p.e.x)*p.e.nx+(player.pos.z-p.e.z)*p.e.nz;
    p.look=(d,u,dy=1.6,target=1.62,fov=44)=>{
      const [x,z]=p.point(d,u);
      p.angle=[x,p.base+dy,z,p.e.x,p.base+target,p.e.z,fov];
    };
    p.walk=(dist,limit)=>{
      const [x,z]=p.point(dist), start=p.frame, input=__atc.input;
      p.moving=true;
      function step() {
        const a=__atc.cam().camYaw,dx=x-player.pos.x,dz=z-player.pos.z,d=Math.hypot(dx,dz);
        const r=Math.max(d,.55);
        if(d<.15 || p.frame-start>limit || !p.live()) {
          Object.assign(input.touch,{active:false,mx:0,mz:0});
          p.moving=false;
          return;
        }
        Object.assign(input.touch,{active:true,mx:(dx*Math.cos(a)-dz*Math.sin(a))/r,mz:(dx*Math.sin(a)+dz*Math.cos(a))/r});
        requestAnimationFrame(step);
      }
      step();
    };
    p.status=()=>({pos:player.pos,y:player.y,mode:game.mode,hint:document.querySelector('#action-hint').textContent,
      api:p.live(),depth:p.depth(),travel:p.model()?.frontDoor?.travel,type:p.model()?.plan.typ,
      car:game.car && [game.car.x,game.car.z,game.car.speed],
      id:p.id,model:!!sim.models.get(p.id),inside:sim.modelAt(player.pos.x,player.pos.z)?.f._id,
      ready:sim.models.get(p.id)?.interiorBuilt,front:sim.exteriors.has(p.id),frame:p.frame});
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;p.frame++;
      if (p.sample) {
        const voice=spatialState().find(v=>Math.hypot(v.x-p.e.x,v.z-p.e.z)<.01 && v.gain>0);
        if(voice) {
          p.voices.push({id:p.id,action:p.sample,travel:p.model()?.frontDoor?.travel,...voice});
          p.sample=null;
        }
      }
      if (p.drive && game.car) {
        const c=game.car;
        p.angle=[c.x+4,c.y+2,c.z+.3,c.x-8,c.y+1.35,c.z-8,53];
        const state=p.model()?'shell':sim.exteriors.has(p.id)?'street':'city';
        if (p.lod.at(-1)?.[0]!==state) p.lod.push([state,c.x,c.z,p.frame]);
      }
      if (p.angle && frame.camera===camera) {
        const [x,y,z,tx,ty,tz,fov]=p.angle;
        camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      return render.call(this,frame);
    };
    await world.city.ensureTiles(92774,62090);
    p.place(92747,62092);
    return {api:__atc.graphicsApi,preset:settings.preset,prefetch:sim.prefetch,device:device instanceof GPUDevice};
  }));
  await wait(()=>probe.live() && probe.frame>20 && __atc.world.ready(__atc.player.pos),null,95000);
  assert.equal(report[0].value.preset,preset);
  const frames=async n=>wait(f=>probe.live() && probe.frame>=f,n+await page.evaluate(()=>probe.frame));
  const read=()=>page.evaluate(()=>probe.status());
  const act=async travel=>{
    await page.evaluate(t=>{probe.sample=t?'open':'close';},travel);
    if(touch) await page.locator('.touch-actions [aria-label="Dveře"]').tap({timeout:5000});
    else await page.keyboard.press('f');
    await wait(t=>probe.model()?.frontDoor?.travel===t,travel,7500);
    if(!travel) await frames(4);
  };
  const walk=async (d,n=100)=>{
    await page.evaluate(([d,n])=>probe.walk(d,n),[d,n]);
    await wait(()=>!probe.moving,null,12000);
    await frames(4);
    return read();
  };
  if(!process.argv.includes('--no-drive')) {
    await page.evaluate(()=>{
      probe.locate(2591031722);
      const {settings,traffic,world,vehicles,game,player}=__atc;
      settings.traffic=0;
      traffic.resetTrips();
      const c=vehicles.add('octavia',92800,62087.1,Math.atan2(60,-6.11),0x226089);
      probe.car=c;
      c.unlocked=true;c.ignition='running';
      c.y=world.surfaceY(c.x,c.z,player.y).y;
      game.car=c;
      player.setInCar(c);
      probe.lod=[];
      probe.drive=true;
    });
    await frames(36);
    if (touch) {
      await wait(()=>probe.live() && __atc.interiors.exteriors.has(probe.id),null,12000);
      await page.evaluate(()=>{probe.drive=false;probe.look(8.5,2,1.6,1.8,43);});
      await shot('approach');
      assert.ok((await read()).front);
      await page.evaluate(()=>{probe.drive=true;});
    }
    await page.keyboard.down('w');
    try {
      await wait(()=>__atc.game.car.x<92777,null,25000);
      await shot('drive');
      await wait(()=>__atc.game.car.x<92762,null,8500);
    } finally {await page.keyboard.up('w');}
    record('lod',await page.evaluate(()=>{
      const c=__atc.game.car;
      c.speed=c._lat=c._yawRate=0;
      probe.drive=false;
      return probe.lod;
    }));
    await page.keyboard.press('e');
    await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim,null,10000);
  }
  for(const [name,id] of [['church',2591032162],['house',2591031722],['flats',2591031965],['family',2591032131]]) {
    await page.evaluate(id=>{
      probe.locate(id);
      probe.place(...probe.point(3.2,-2.8));
      probe.look(6,2);
    },id);
    await wait(()=>probe.model()?.shelled,null,22000);
    await page.evaluate(()=>{probe.base=probe.model().plan.y0;probe.look(6,2);});
    if (name==='house' && touch) {
      await page.evaluate(()=>probe.look(8.5,2,1.6,1.8,43));
      await shot('approached');
      await page.evaluate(()=>probe.look(6,2));
    }
    await shot(name);
    if(name==='church') {
      await page.evaluate(()=>probe.look(8.7,.3,1.62,3.8,61));
      await shot('church-wide');
    }
    await page.evaluate(()=>{
      probe.place(...probe.point(1.34));
      probe.look(3.2,2.1,1.6,1.48,51);
    });
    await wait(()=>probe.model()?.interiorBuilt,null,18000);
    await frames(10);
    await shot(name+'-detail');
    assert.equal((await read()).travel,0);
    if(name==='church') {
      await act(1);
      const inside=await walk(-1.5);
      record('church-entered',inside);
      assert.equal(inside.inside,id);
      const out=await walk(1.48);
      assert.ok(out.depth>1.18);
      await act(0);
      continue;
    }
    if(name==='house') {
      await page.keyboard.press('k');
      const stopped=await walk(-1,32);
      record('stopped',stopped);
      assert.ok(stopped.depth>0 && stopped.depth<.62 && stopped.travel===0);
    }
    await act(1);
    const inside=await walk(-1.53);
    record(name+'-entered',inside);
    assert.ok(inside.depth< -1.2 && inside.inside===id);
    if (await page.evaluate(()=>__atc.cam().armFoot)) await page.keyboard.press('c');
    await page.evaluate(()=>probe.look(4.05,-1.15,1.55,1.51,48));
    await shot(name+'-open');
    await act(0);
    await page.evaluate(()=>probe.look(-2.87,-.87,1.9,1.49,62));
    await shot(name+'-inside');
    await act(1);
    const out=await walk(1.53);
    record(name+'-exit',out);
    assert.ok(out.depth>1.18 && !out.inside);
    await act(0);
    await page.evaluate(()=>{probe.place(...probe.point(3.1,-2));probe.look(2.88,.9,1.56,1.48,57);});
    await shot(name+'-closed');
  }
  record('doorAudio',await page.evaluate(()=>probe.voices));
  if (process.argv.includes('--panel')) {
    await page.evaluate(async()=>{
      const {world}=__atc;
      const x=292.1,z=-2047.5;
      await world.city.ensureTiles(x,z);
      const f=world.city.buildings.find(o=>o.o[0][0]===x && o.o[0][1]===z);
      probe.locate(f._id);
      probe.place(...probe.point(1.28));
      probe.angle=null;
    });
    await wait(()=>probe.live() && probe.model()?.house?.detail && probe.model().house.near(__atc.player)?.d?.entry,null,55000);
    await page.evaluate(()=>{
      probe.base=probe.model().plan.y0;
      probe.place(...probe.point(1.28));
      probe.look(5,2);
    });
    await frames(10);
    await shot('panel');
    await page.keyboard.press('f');
    await wait(()=>probe.model().house.floor.doors.some(d=>d.entry && probe.model().house.opening(d)>.97),null,9500);
    await shot('panel-open');
    const entered=await walk(-1.18);
    record('panel-entered',entered);
    assert.ok(entered.depth<-.65 && entered.inside===entered.id);
  }
  assert.deepEqual(errors,[]);
} catch(e) {
  if (page && await page.evaluate(()=>window.probe?.live?.()).catch(()=>false)) {
    record('failure',await page.evaluate(()=>window.probe?.status?.()).catch(()=>null));
    await page.screenshot({path:dir+'/'+preset+'-failure.jpg',timeout:4500}).catch(()=>{});
  }
  record('failed',e.message.slice(0,250));
  throw e;
} finally {
  if (page) await page.close().catch(()=>{});
  if (browser) await browser.close().catch(()=>{});
  if (server) await server.close();
  const suffix=report.at(-1)?.name==='failed' ? '-failed.json' : '-report.json';
  await writeFile(dir+'/'+preset+suffix,JSON.stringify({errors,report},null,2));
}
