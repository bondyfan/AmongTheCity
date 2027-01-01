// One offline Chrome page. Run under atc-heavy with PLAYWRIGHT_MODULE and a capture directory.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { gatePoint } from '../js/zelena-brana.js';

const dir = process.argv[2];
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy and supply an output directory');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir, {recursive:true});
let server, browser, page;
const report = {errors:[], shots:[]};
const save = () => writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2));
try {
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:768}});
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.message.slice(0,350));});
  page.on('console',m=>{ if (/GPUValidation|WebGPU:|Invalid ShaderModule|worker failed/i.test(m.text())) {
    report.errors.push(m.text().slice(0,350)); console.error(report.errors.at(-1));
  }});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const req=r.request(), u=req.url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || /\/(local-assets|assets\/(music|radio|club-music))\//.test(u) ||
        !['HEAD','GET'].includes(req.method())) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',v:2,resScale:1,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:1539,z:-690.3,heading:-1.13},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    window.active=()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() instanceof GPUDevice;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>active(),null,{timeout:145000});
  report.device=await page.evaluate(async()=>{
    const d=deviceForGame();
    await d.queue.onSubmittedWorkDone();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.57); clock.overrideSky(.57);
    return {api:__atc.graphicsApi,device:d instanceof GPUDevice,vendor:d.adapterInfo.vendor,
      chip:d.adapterInfo.architecture,fallback:d.adapterInfo.isFallbackAdapter};
  });
  console.log(report.device); save();
  assert.ok(report.device.device && !report.device.fallback && report.device.api==='webgpu');
  await page.waitForFunction(()=>active() && __atc.game.mode==='play' && __atc.world.ready(__atc.player.pos) &&
    __atc.world.terrain.ready(1565,-700) && !document.querySelector('#enter-overlay'),null,{timeout:120000});
  report.site=await page.evaluate(async()=>{
    if (!active() || __atc.net) throw Error('Need offline WebGPU');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {landmarkSolids,landmarkOf}=await import('/js/landmarks.js');
    const {world,player}=__atc;
    const p=window.probe={frame:0};
    const present=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if (!active() || this.device!==deviceForGame()) throw Error('Lost WebGPU');
      if (p.shot) {
        const {eye,target,fov}=p.shot, c=frame.camera;
        c.position.set(...eye); c.lookAt(...target);
        c.fov=fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
      }
      const out=present.call(this,frame);
      p.frame++;
      return out;
    };
    const nearby=world.city.buildings.filter(f=>f.o.some(([x,z])=>Math.hypot(x-1560,z+698)<14));
    return {start:{...player.pos},y:player.y,buildings:nearby.map(f=>({name:f.n,id:f._id,ring:f.o,
      model:landmarkOf(f)?.id,base:world._base(f),fall:f._gfall,solids:landmarkSolids(f),interior:world.interiors.isActive(f)}))};
  });
  console.log('Site',report.site.start,report.site.buildings.map(b=>[b.name,b.id,b.model,b.base,b.fall,b.interior]));save();
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  await page.waitForFunction(()=>probe.frame>18);
  const y=report.site.y;
  const view=(s,t,h)=>{
    const [x,z]=gatePoint(s,t);
    return [x,y+h,z];
  };
  async function capture(name,eye,target,fov) {
    const end=await page.evaluate(s=>{probe.shot=s;return probe.frame+4;},{eye,target,fov});
    await page.waitForFunction(n=>active() && probe.frame>=n,end);
    await page.screenshot({path:join(dir,name+'.jpg'),quality:90});
    report.shots.push({name,eye,target,fov}); save();
  }
  for(const shot of [
    ['west',[1541,y+1.68,-689],[1558,y+2.6,-696.7],58],
    ['east',[1586,y+1.68,-711],[1565,y+2.8,-700.4],50],
    ['yard',[1562.5,y+1.8,-694.5],[1560,y+1.8,-699],82],
    ['tower',[1562.9,y+1.7,-699.3],[1571,y+1.65,-703.5],71],
    ['arch',[1557,y+1.7,-696.2],[1550,y+1.6,-693],72],
    ['side',[1548,y+2.7,-684.2],[1556,y+3.1,-696],66],
    ['overview',[1524,y+18,-681],[1555,y+23,-695],83],
    ['west-wing',[1552.1,y+1.6,-686.95],[1559.5,y+1.77,-689.9],70],
    ['south',[1564.4,y+1.64,-692.2],[1568.5,y+1.95,-694.1],68],
    ['east-wing',[1570.35,y+1.78,-703.48],[1573.1,y+2.01,-697.2],68],
    ['lane',view(.05,6.27,1.96),view(-7,6.75,1.8),69],
    ['north',view(-14,-7,1.85),view(-1,-6.8,2.25),70],
    ['north-yard',view(-.04,-7.76,2),view(0,0,2.7),74],
    ['square',view(48,-.64,2),view(15,-.15,3.8),52],
    ['corner',view(11.25,7.23,1.88),view(5,6.77,1.92),79],
  ]) await capture(...shot);

  // The initial save puts the player on the west approach. Use only actual
  // on-foot input from now on, including all turns and return journeys.
  await page.evaluate(()=>{
    if(!active()) throw Error('Lost WebGPU');
    const {player,world}=__atc;
    const input={keys:new Set(),moveX:0,moveZ:-1};
    probe.walk=path=>{
      if(!active()) throw Error('Lost WebGPU');
      const track=[];
      let i=0, air=0, maxStep=0, length=0, ticks=0;
      for(;ticks<2500 && i<path.length;ticks++) {
        const [x,z]=path[i], from={...player.pos}, y=player.y;
        const camYaw=Math.atan2(from.x-x,from.z-z);
        player.update(1/60,{input,world,camYaw});
        if(!player.grounded) air++;
        maxStep=Math.max(maxStep,Math.abs(y-player.y));
        const p=player.pos, dist=Math.hypot(p.x-from.x,p.z-from.z);
        length+=dist;
        if(ticks%24===0) track.push([p.x,player.y,p.z]);
        if(Math.hypot(p.x-x,p.z-z)<.065) i++;
        if(dist<.00001 && ticks>20) break;
      }
      return {i,goals:path.length,end:{...player.pos},air,maxStep,length,ticks,track};
    };
  });
  report.walk={};
  async function walk(name,path) {
    const v=report.walk[name]=await page.evaluate(points=>probe.walk(points),path);
    console.log(name,v.i,v.goals,v.end,v.maxStep,v.air);
    save();
    const frame=await page.evaluate(()=>probe.frame+10);
    await page.waitForFunction(n=>active() && probe.frame>=n,frame);
  }
  const route=[[1544.8,-690.4],[1551.2,-693.2],[1555.1,-695.4],[1559.3,-697],
    [1562,-698.7],[1565.4,-700.4],[1568.7,-702.5],[1602.7,-719.56]];
  const a=[[1544.8,-690.4],[1549.6,-692.5],[1552.2,-686.7],[1555.55,-688.2]];
  const b=[[1556.3,-688.5],[1559.3,-689.7],[1563.5,-691.8],[1568.3,-694.1],
    [1573.6,-696.4],[1572.4,-698.9],[1570.4,-703.3]];
  const cross=[[1568.7,-702.5],[1565.4,-700.4],[1562,-698.7],[1560.6,-697.9],
    [1562.4,-694.1],[1562.7,-693.6],[1563.5,-691.8]];
  const reverse=points=>points.slice(0,-1).reverse();
  await walk('east',route);
  await walk('west',[...reverse(route),[1539,-690.3]]);
  await walk('sideStart',a);
  await walk('left',b);
  await walk('back',cross);
  await walk('rightStart',[...reverse(cross),b.at(-1)]);
  await walk('right',[...reverse(b),...a.slice().reverse()]);
  const north=[gatePoint(-13,0),gatePoint(-13,-6.8),gatePoint(0,-6.8),gatePoint(5.8,-6.8)];
  await walk('north',north);
  await walk('northBack',reverse(north));
  await walk('foregate',route.slice(1,3));
  await capture('at-foregate',view(-12,-.68,1.8),view(-6,.07,1.42),61);
  await walk('tower',route.slice(3,6));
  await capture('at-tower',view(.3,.27,2.1),view(5.1,.05,1.65),63);
  await walk('eastCorner',[route[6],b[6],b[5],b[4]]);
  await capture('at-corner',view(11,.7,1.98),view(11.1,7.2,1.63),61);
  const entrance=await page.evaluate(()=>__atc.world.city.buildings.find(f=>f._gateRoof)._ent);
  const step=out=>[entrance.x+entrance.nx*out,entrance.z+entrance.nz*out];
  await walk('doorApproach',[step(1.46)]);
  await page.waitForFunction(()=>active() && __atc.world.interiors.visit.nearFront(__atc.player)?.model.f._gateRoof);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(()=>active() && __atc.world.interiors.visit.front?.travel===1);
  await capture('door',view(9.1,5.92,1.97),view(8.82,9.24,1.68),74);
  await walk('enter',[step(-1.04)]);
  report.entered=await page.evaluate(()=>!!__atc.world.interiors.modelAt(__atc.player.pos.x,__atc.player.pos.z)?.f._gateRoof);
  await walk('leave',[step(1.94)]);
  await walk('westWing',[b[3],b[2],b[1],gatePoint(-6.43,6.6)]);
  await capture('at-wing',view(-11.5,6.5,1.63),view(-6.4,6.66,1.4),65);
  report.houses=await page.evaluate(()=>__atc.world.city.buildings
    .filter(f=>f.o.some(([x,z])=>Math.hypot(x-1560,z+698)<14))
    .map(f=>[f._id,__atc.world.interiors.isActive(f),f._ent]));
  save();
  assert.deepEqual(report.errors,[]);
  assert.ok(report.entered,'the east house is inaccessible');
  for (const [k,v] of Object.entries(report.walk)) {
    assert.equal(v.i,v.goals,k+' blocked');
    if (k==='enter' || k==='leave') continue; // the raised residential threshold
    assert.equal(v.air,0,k+' lost footing');
    assert.ok(v.maxStep<.04,k+' vertical step '+v.maxStep);
  }
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
