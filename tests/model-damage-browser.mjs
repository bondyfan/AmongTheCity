// One synthetic local arrival. Use the live renderer and gameplay trace with
// a fixed camera so the before, broken and repaired views are comparable.
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'vite';
import {worldAt,BASE,C,S} from '../js/palac/plan.js';
import {point,nx,nz} from '../js/hospital-pardubice/plan.js';
import {worldXZ,Y,ANGLE} from '../js/brezuvky/site.js';
import {HALL} from '../js/anti-strike/hall-site.js';

const dir=process.env.CAPTURE_DIR;
if(!dir||!process.env.ATC_HEAVY_SLOT)throw Error('Use atc-heavy and set CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(dir,{recursive:true});
const tmp=mkdtempSync(join(tmpdir(),'atc-models-'));
const result={errors:[],shots:[],hits:[]};
let server,browser,page;
const save=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(result,null,2));
const wait=(fn,arg=null,timeout=90000)=>page.waitForFunction(fn,arg,{timeout});
async function visit([x,z]){
  await page.evaluate(async({x,z})=>{
    const {world,player}=__atc;
    probe.shot=null;
    await world.city.ensureTiles(x,z);
    Object.assign(player.pos,{x,z});player.y=world.walkY(x,z);player.vy=0;player.grounded=true;
    probe.frame=0;
  },{x,z});
  await wait(()=>active()&&probe.live&&probe.frame>35&&__atc.world.ready(__atc.player.pos));
}
async function shot(name,o,d,fov=57){
  const n=await page.evaluate(({o,d,fov})=>{
    if(!active()||!probe.live)throw Error('Lost WebGPU device');
    probe.shot={o,d,fov};
    return probe.frame+6;
  },{o,d,fov});
  await wait(n=>active()&&probe.live&&probe.frame>=n,n);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:30000});
  result.shots.push(name);
  save();
}
async function hit(o,d,action,range=6){
  const r=await page.evaluate(async({o,d,action,range})=>{
    if(!active()||!probe.live)throw Error('Lost WebGPU device');
    const {world:w,footCombat,weapons}=__atc;
    const {trace}=await import('/js/foot-trace.js');
    const cast=()=>trace(w,o,d,range);
    const describe=h=>{
      if(!h)return null;
      const b=h.object?.box;
      const pane=b?.hitFixture && [...w.interiors.palac.k.fittings.pieces.values()].find(p=>p.hit===b.hitFixture);
      return {point:h.point,distance:h.distance,material:h.material,kind:h.kind,id:pane?.id??b?.paneId};
    };
    const h=cast(),before=describe(h);
    let applied,duplicate,rocket;
    if(action==='bullet'&&h){
      footCombat.surface(h,action,30);
      applied=footCombat.stats.last.destroyed;
    }
    if(action==='blast'&&h){
      const blast={...h.point,r:4};
      applied=w.applyHit(blast);
      duplicate=w.applyHits([blast]);
    }
    if(action==='rocket'&&h){
      const ctx={cars:[]};
      const contact=weapons._trace(o.x,o.y,o.z,o.x+d.x*range,o.y+d.y*range,o.z+d.z*range,ctx,null,true);
      if(!contact)throw Error('Missing missile contact');
      const {x,y,z,b}=contact;
      weapons.detonate(x,y,z,b,ctx);
      rocket=w.hitLog.at(-1);
      applied=!!rocket&&Math.hypot(x-h.point.x,y-h.point.y,z-h.point.z)<.02;
      duplicate=w.applyHits([rocket]);
    }
    if(action==='repair'){
      const {UNUSED_MS}=await import('/js/world-repairs.js');
      w.repairs.tick({x:0,z:0},null,w.repairs.clock()+UNUSED_MS+2000);
    }
    return {action,o,d,before,applied,duplicate,rocket,after:describe(cast())};
  },{o,d,action,range});
  console.log(r);result.hits.push(r);save();
  return r;
}
try {
  server=await createServer({configFile:false,root:process.cwd(),cacheDir:tmp,logLevel:'error',
    resolve:{alias:{three:resolve('libs/three.module.js')}},worker:{format:'es'},
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1200,height:740}});
  page.on('pageerror',e=>{result.errors.push(e.message);console.error(e.message.slice(0,350));});
  page.on('console',m=>{
    if(/GPUValidation|WebGPU:|shader error|worker failed/i.test(m.text())){
      result.errors.push(m.text().slice(0,220)); console.log(result.errors.at(-1));
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>r.request().url().startsWith(url)&&['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
  await page.addInitScript(pose=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    const config=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      config.call(this,opts);
      if(this.canvas.id==='atc-webgpu'){window.cityDevice=opts.device;window.cityContext=this;}
    };
    window.active=()=>window.__atc?.graphicsApi==='webgpu'&&window.cityDevice instanceof GPUDevice&&
      document.querySelector('#atc-webgpu')?.getContext('webgpu')===window.cityContext;
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',v:2,graphicsApi:'webgpu',resScale:1,
      season:'summer',weather:'clear',volume:0,mouseLook:false,chatter:false,chatVoice:false,traffic:0,peds:0}));
    localStorage.setItem('atc-look','1-m01-m01');
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',pose,carry:{devPlace:'Palác',live}}));
  },{...worldAt(175,17.4),heading:0});
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await wait(()=>active()&&__atc.game.mode==='play',null,180000);
  result.device=await page.evaluate(async()=>{
    if(!active())throw Error('No WebGPU');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    const p=window.probe={frame:0};
    const present=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame){
      p.live=this.device===cityDevice;
      if(p.shot){
        const {o,d,fov}=p.shot,{camera}=__atc;
        camera.position.copy(o);camera.lookAt(o.x+d.x,o.y+d.y,o.z+d.z);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      const out=present.call(this,frame);
      p.frame++;
      return out;
    };
    const {vendor,architecture,description}=cityDevice.adapterInfo;
    return {api:__atc.graphicsApi,vendor,architecture,description,canvas:cityContext.canvas.id};
  });
  await wait(()=>active()&&probe.live&&probe.frame>3);
  result.device.rendererMatches=true;
  console.log(result.device);save();
  await wait(()=>active()&&__atc.world.ready(__atc.player.pos)&&__atc.world.interiors.palac&&probe.frame>30);
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  const at=(u,v,y)=>({...worldAt(u,v),y:BASE+y}),d={x:-C,y:0,z:S};
  const o=at(173,17.4,1.6),eye=at(175,17.4,1.8);
  await shot('afi-1',eye,d);
  const glass=await hit(o,d,'bullet');
  assert.equal(glass.before?.material,'glass');
  assert.equal(glass.applied,true);
  await shot('afi-2',eye,d);
  const wall=at(173,29,7),far=at(182,29,7);
  await shot('stena-1',far,d);
  const blast=await hit(wall,d,'blast');
  assert.equal(blast.applied,true);assert.equal(blast.duplicate,0);
  await shot('stena-2',far,d);
  assert.equal((await hit(o,d,'repair')).after?.material,'glass');
  await shot('afi-3',eye,d);
  await shot('stena-3',far,d);
  await wait(()=>!!__atc.world.interiors.palac.k.fittings.pieces.get('181.front0'));
  const shop=await page.evaluate(async()=>{
    const {world:w}=__atc,{worldAt,BASE,C,S}=await import('/js/palac/plan.js');
    const {trace}=await import('/js/foot-trace.js');
    const p=w.interiors.palac.k.fittings.pieces.get('181.front0'),b=p.boxes[0];
    const side=b.w<b.d;
    for(const dist of [2.4,-2.4,1.3,-1.3,.55,-.55,.18]){
      const o={...worldAt(b.u+(side?dist:0),b.v+(side?0:dist)),y:BASE+(b.top+b.y)/2};
      const dir=side?{x:-C,y:0,z:S}:{x:S,y:0,z:C};
      if(dist<0){dir.x*=-1;dir.z*=-1;}
      if(trace(w,o,dir,3)?.object?.box.hitFixture===p.hit)return {o,dir};
    }
  });
  assert.ok(shop);
  await shot('obchod-1',shop.o,shop.dir,72);
  assert.ok((await hit(shop.o,shop.dir,'bullet',3)).applied);
  await shot('obchod-2',shop.o,shop.dir,72);
  await visit([1530,-590]);
  const theatre=await page.evaluate(async()=>{
    const {world:w}=__atc,{fitFrame}=await import('/js/landmarksframe.js');
    const b=w.city.buildings.find(b=>b._lm==='divadlo');
    const {F}=fitFrame(null,b.o,-.35,-.94);
    const at=(u,h,v=24)=>{const [x,z]=F.xz(u,v);return {x,y:w._base(b)+h,z};};
    return {d:{x:-F.nx,y:0,z:-F.nz},o:at(.51,8.52),eye:at(.51,8.52,27),wall:at(12.4,2),far:at(8,6,39)};
  });
  await shot('divadlo-1',theatre.eye,theatre.d);
  const arch=await hit(theatre.o,theatre.d,'bullet');
  assert.ok(arch.applied);
  await shot('divadlo-2',theatre.eye,theatre.d);
  await shot('divadlo-3',theatre.far,theatre.d);
  const missile=await hit(theatre.wall,theatre.d,'rocket');
  assert.ok(missile.applied);assert.equal(missile.duplicate,0);
  await wait(n=>probe.frame>n,await page.evaluate(()=>probe.frame+130));
  await shot('divadlo-4',theatre.far,theatre.d);
  await visit(point(0,6));
  await wait(()=>[...__atc.world.modelDamage.buildings.values()].some(m=>m.protected));
  const y=await page.evaluate(([x,z])=>__atc.world.terrain.heightAt(x,z)+1.64,point(0,0));
  const cup=(u,v)=>{const [x,z]=point(u,v);return {x,y,z};};
  const dir={x:-nx,y:0,z:-nz},target=cup(2.52,2),view=cup(2.52,4);
  await shot('cup-1',view,dir);
  const pane=await hit(target,dir,'bullet');
  assert.equal(pane.before?.material,'glass');
  assert.equal(pane.applied,true);
  await shot('cup-2',view,dir);
  const door=await hit(target,dir,'blast');
  assert.equal(door.after?.material,'metal');
  await shot('cup-3',view,dir);
  await visit(worldXZ(18,15));
  await wait(()=>__atc.world.brezuvky?.parts.has('hall'));
  const pool=(u,v)=>{const [x,z]=worldXZ(u,v);return {x,y:Y+1.45,z};};
  const hd={x:-Math.sin(ANGLE),y:0,z:-Math.cos(ANGLE)};
  await shot('bazen-1',pool(18.3,15),hd);
  const poolPane=await hit(pool(18.3,12),hd,'bullet',2);
  assert.equal(poolPane.before?.id,'hotel.pool.0.1.1');assert.ok(poolPane.applied);
  await shot('bazen-2',pool(18.3,15),hd);
  await visit([HALL.x+9,HALL.z+154]);
  await wait(()=>!!__atc.antiStrike?.building);
  const lobby=(u,v)=>({x:HALL.x+u,y:HALL.y+1.6,z:HALL.z+v}),forward={x:0,y:0,z:-1};
  await shot('hala-1',lobby(4.58,152),forward);
  const light=await hit(lobby(4.58,148),forward,'bullet',4);
  assert.equal(light.before.id,'anti.10');assert.ok(light.applied);assert.ok(!light.after);
  await shot('hala-2',lobby(4.58,152),forward);
  const gate=await hit(lobby(0,148),forward,'blast',4);
  assert.equal(gate.after?.kind,'wall');
  await shot('hala-3',lobby(0,154),forward,68);
  await visit([1616,-1814]);
  await wait(()=>[...__atc.world.interiors.models.values()].some(m=>m.f.n==='Koupaliště Cihelna'));
  const kiosk=await page.evaluate(async()=>{
    const {world:w}=__atc,{trace}=await import('/js/foot-trace.js');
    const m=[...w.interiors.models.values()].find(m=>m.f.n==='Koupaliště Cihelna');
    for(const p of m.pieces.filter(p=>p.kind==='glass')){
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
      const d={x:-s,y:0,z:-c};
      const o={x:p.x+.5*s+.5*c*p.hx,y:p.y,z:p.z+.5*c-.5*s*p.hx};
      if(trace(w,o,d,1)?.object?.box===p)return {o,d,eye:{x:o.x+1.6*s,y:o.y,z:o.z+1.6*c}};
    }
  });
  assert.ok(kiosk);
  await shot('cihelna-1',kiosk.eye,kiosk.d);
  for(let i=1;i<=3;i++){
    const r=await hit(kiosk.o,kiosk.d,'bullet',1);
    assert.equal(r.before?.material,'glass');
    if(i===3)assert.ok(r.applied);
  }
  await shot('cihelna-2',kiosk.eye,kiosk.d);
  assert.deepEqual(result.errors,[]);
} catch(e) {
  result.failure=e.message;
  if(page)result.state=await page.evaluate(()=>[window.__atc?.game.mode,window.__atc?.graphicsApi,window.__atc?.player?.pos,window.probe?.frame]).catch(()=>null);
  console.error(result.state);
  throw e;
} finally {
  save();
  await page?.close();await browser?.close();await server?.close();
  rmSync(tmp,{recursive:true,force:true});
}
