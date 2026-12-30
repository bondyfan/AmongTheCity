// One offline guest at two mapped supermarkets. Use the same camera transforms before and after.
// Run via atc-heavy with PLAYWRIGHT_MODULE and a local output directory.
import { createServer } from 'vite';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir=process.argv[2];
if(!dir || !process.env.ATC_HEAVY_SLOT)throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let server,browser,page;
mkdirSync(dir,{recursive:true});
const run={entries:[],errors:[]};
const log=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(run,null,2));
const wait=(fn,arg,timeout=50000)=>page.waitForFunction(fn,arg,{timeout});
async function shot(name) {
  const count=await page.evaluate(()=>probe.frame);
  await wait(n=>probe.live() && probe.frame>n+4,count);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:18000});
}

async function openGame(url,x,z) {
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(75000);
  const error=s=>{if (run.errors.length<10) {run.errors.push(s);console.error(s);log();}};
  page.on('pageerror',e=>error(e.stack?.slice(0,480)));
  page.on('console',m=>{if (/GPUValidation|WebGPU:|Invalid ShaderModule|WGSL reader|shader error/i.test(m.text())) error(m.text().slice(0,550));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(([x,z])=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x,z,h:0}}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x,z,heading:0},carry:{devPlace:'Pardubice',live:{name:'Test',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      configure.call(this,opts);
      if (this.canvas.id==='atc-webgpu') {
        window.actualGPU=opts.device;
        opts.device.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
  },[x,z]);
  await page.goto(url+'?devmode&loanCar=off&region=cz',{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{(await import('/js/worldclock.js')).overrideTod(.55)});
  console.log('Loading local game');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),null,210000);
  run.gpu=await page.evaluate(()=>{
    const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (__atc.net || !(d instanceof GPUDevice) || d!==window.actualGPU || __atc.graphicsApi!=='webgpu') throw Error('Inactive renderer');
    return {api:__atc.graphicsApi,device:d.constructor.name,vendor:d.adapterInfo.vendor,architecture:d.adapterInfo.architecture};
  });
  console.log('GPU',run.gpu); log();
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {player,camera,world}=__atc;
    const p=window.probe={frame:0};
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===actualGPU &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    p.rec=()=>world.stores?.list.find(r=>r.site.key===p.key);
    p.place=([x,z])=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),vy:0,speed:0,grounded:true});
    };
    p.depth=()=>{
      const s=p.rec().site;
      return (s.door.x-player.pos.x)*s.nx+(s.door.z-player.pos.z)*s.nz;
    };
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      const visible=player.mesh.visible;
      if(p.view && frame.camera===camera) {
        const {eye,target,fov}=p.view;
        player.mesh.visible=false;
        camera.position.set(...eye);camera.lookAt(...target);
        camera.fov=fov;camera.near=.08;
        camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      try {return render.call(this,frame);}
      finally { p.frame++;player.mesh.visible=visible; }
    };
  });
  await wait(()=>probe.live());
  await page.addStyleTag({content:'body > :not(#atc-webgpu):not(:has(#atc-webgpu)) { visibility:hidden!important; }'}).then(s=>s.evaluate(e=>e.id='probe-hidden'));
}

async function visit(name,key,x,z) {
  await page.evaluate(async({key,x,z})=>{
    if(!probe.live())throw Error('Missing GPU');
    probe.view=null;probe.key=key;
    await __atc.world.city.ensureTiles(x,z);
    probe.place([x,z]);
    (await import('/js/worldclock.js')).overrideTod(.55);
  },{key,x,z});
  await wait(()=>probe.live() && probe.rec()?.full && __atc.world._detail.get(probe.rec().f._home)==='full',null,90000);
  const rec=await page.evaluate(extra=>{
    const r=probe.rec(),s=r.site,L=r.full.layout,R=L.room;
    const {c}=L.lane, side=s.side;
    probe.place(s.dw(0,3.8));
    const at=(a,b,h)=>{const [x,z]=R.at(a,b);return [x,r.base+s.floor+h,z];};
    const out=(u,v,h)=>{const [x,z]=s.dw(u,v);return [x,r.base+s.floor+h,z];};
    const t=L.tills[0], sign=R.bd<R.W/2?1:-1;
    const views={
      front:{eye:out(-side*4,15,2.1),target:out(side*4,0,2.65),fov:51},
      door:{eye:out(side*3,8.5,1.63),target:out(.1,0,2.55),fov:58},
      entry:{eye:at(1.7,c,1.65),target:at(13,c,1.55),fov:67},
      fresh:{eye:at(7.5,c+.16,1.68),target:at(13,c-sign*.7,1.39),fov:65},
      tills:{eye:at(L.crossA,c,1.65),target:at(4.5,t.b,1.36),fov:63},
      bakery:{eye:at(9,c,1.65),target:at(13,sign>0?.6:R.W-.6,1.49),fov:58},
      aisle:{eye:at(L.crossA,L.lanes[1],1.6),target:at(15,L.lanes[1],1.38),fov:64},
      night:{eye:out(-side*3,12,1.95),target:out(side*3,0,2.62),fov:52}
    };
    if(extra) {
      const {b}=L.tills[2];
      views.checkout={eye:at(L.crossA+.3,b+sign*3.1,1.62),target:at(5.2,b-sign*2,1.61),fov:63};
      const self=(L.selfs[0].b+L.selfs[1].b)*.5;
      views.self={eye:at(L.crossA+.65,self,1.62),target:at(5,self,1.56),fov:62};
      if(s.key===1496303255) {
        const wall=s.edges.find(e=>e.i===10),x=wall.a[0],z=wall.a[1];
        views.street={eye:[x+8,r.base+2.35,z+12],target:[x-7,r.base+2.6,z],fov:58};
      }
    }
    probe.views=views;
    return {key:s.key,id:r.f._id,door:s.door,normal:[s.nx,s.nz],base:r.base,floor:s.floor,room:[R.W,R.D],lane:c,views,
      models:r.fx.group.children.length,fixtures:L.fixtures.length,tills:L.tills.length,self:L.selfs.length};
  },process.argv.includes('--extra'));
  run.entries.push({name,...rec});log();console.log(name,rec.door,rec.room,rec.models);
  for (const v of Object.keys(rec.views)) {
    await page.evaluate(async v=>{
      if(!probe.live()) throw Error('Missing GPU');
      const r=probe.rec(),L=r.full.layout;
      if(v==='entry')probe.place(L.room.at(2,L.lane.c));
      if(v==='night') {
        probe.place(r.site.dw(0,4.2));
        (await import('/js/worldclock.js')).overrideTod(.96);
      }
      if(v==='checkout') {
        (await import('/js/worldclock.js')).overrideTod(.55);
        probe.place(L.room.at(2,L.lane.c));
      }
      if(v==='street')probe.place(r.site.dw(0,3.8));
      probe.view=probe.views[v];
    },v);
    await shot(name+'-'+v);
  }
  if(process.argv.includes('--buy') && name==='spravedlnost') {
    try {await buy();}
    catch(e) {
      run.purchaseError=String(e);console.error(e);log();
      await page.keyboard.press('Escape');
    } finally {
      await page.evaluate(()=>{probe.walk=null;});
      await page.addStyleTag({content:'body > :not(#atc-webgpu):not(:has(#atc-webgpu)) { visibility:hidden!important; }'});
    }
  }
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54962,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  await openGame(server.resolvedUrls.local[0],1089,256);
  await visit('spravedlnost',1496303255,1089,256);
  if(!process.argv.includes('--one'))await visit('popkovice',1285913156,-1830,1164);
  assert.deepEqual(run.errors,[]);
  if(process.argv.includes('--buy'))assert.equal(run.purchase,'ok');
  run.complete=true;
} catch(e) {
  run.failure=String(e);
  if(page && !page.isClosed())run.last=await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,mode:window.__atc?.game?.mode,canvas:!!window.actualGPU,
    at:window.__atc?.player?.pos,stores:window.__atc?.world?.stores?.list.map(r=>[r.site.key,r.f.n]),
    ui:document.body.innerText.slice(0,320)
  })).catch(()=>null);
  console.error(run.last);
  throw e;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}

// Keyboard and stock player physics. Aim the camera bearing at waypoints
// without writing player coordinates after the initial placement on the apron.
async function buy() {
  const way=await page.evaluate(async()=>{
    if(!probe.live())throw Error('Missing GPU');
    (await import('/js/worldclock.js')).overrideTod(.55);
    document.querySelector('#probe-hidden')?.remove();
    probe.view=null;
    const {player,world}=__atc,sw=world.stores,r=probe.rec(),L=r.full.layout,c=L.lane.c;
    __atc.wallet.setMoney(2500);
    const fruit=L.points.find(pt=>pt.cat==='produce' && pt.b>c);
    const checkout=L.selfs[0];
    const update=player.update;
    probe.place(r.site.dw(0,3.8));
    probe.read=()=>({depth:probe.depth(),door:r.doorK,inside:sw.at(player.pos.x,player.pos.z)===r,
      pos:L.room.from(player.pos.x,player.pos.z),cart:sw.cart.count(),bag:sw.bag.count(),carrier:sw.cart.carrier,
      money:__atc.wallet.money(),total:sw.cart.total(),hint:r.full.shop.hint(player.pos.x,player.pos.z)});
    player.update=function(dt,args) {
      if(probe.walk) {
        const [tx,tz]=L.room.at(...probe.walk);
        const dx=player.pos.x-tx,dz=player.pos.z-tz;
        if(Math.hypot(dx,dz)<.23) {
          args.input.keys.delete('KeyW');
          probe.walk=null;
        } else args={...args,camYaw:Math.atan2(dx,dz)};
      }
      return update.call(this,dt,args);
    };
    return [[.8,c],[L.crossA,c],[L.crossA,fruit.b],[fruit.a,fruit.b],[L.crossA,fruit.b],
      [L.crossA,checkout.b+.26],[checkout.a,checkout.b+.26]];
  });
  const steps=run.shop=[];
  const snap=async()=>{
    const s=await page.evaluate(()=>probe.read());
    console.log(s);steps.push(s);log();return s;
  };
  const walk=async dest=>{
    await page.evaluate(d=>{probe.walk=d;},dest);
    await page.keyboard.down('KeyW');
    try {await wait(()=>!probe.walk && __atc.player.speed<.05,null,22000);}
    finally {await page.keyboard.up('KeyW');await snap();}
  };
  await wait(()=>probe.live() && probe.rec().open && probe.rec().doorK>.86);
  const start=await snap();
  assert.ok(!start.inside);
  await walk(way[0]);
  assert.ok(steps.at(-1).inside);
  await page.keyboard.press('KeyE');
  await wait(()=>__atc.world.stores.cart.carrier==='basket',null,6000);
  for(const wp of way.slice(1,4))await walk(wp);
  await page.keyboard.press('KeyE');
  const take=page.getByRole('button',{name:'Vzít',exact:true}).first();
  await take.waitFor({timeout:8000});
  await take.click();
  await page.screenshot({path:join(dir,'vyber.jpg'),quality:92,timeout:18000});
  await page.keyboard.press('Escape');
  assert.equal((await snap()).cart,1);
  for(const wp of way.slice(4))await walk(wp);
  await page.keyboard.press('KeyE');
  const pay=page.getByRole('button',{name:/^(Převzít|Zaplatit)$/}).first();
  await pay.waitFor({timeout:8000});
  await wait(()=>[...document.querySelectorAll('button:enabled')].some(b=>b.textContent==='Zaplatit'),null,9000);
  await page.screenshot({path:join(dir,'doklad.jpg'),quality:92,timeout:18000});
  await pay.click();
  await wait(()=>__atc.world.stores.cart.empty,null,5000);
  const end=await snap();
  assert.equal(end.bag,start.bag+1);assert.equal(end.cart,0);
  assert.ok(start.money>end.money);assert.equal(start.money-end.money,steps.at(-2).total);
  run.purchase='ok';log();
}
