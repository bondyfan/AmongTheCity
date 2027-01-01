// Observe the actual film and the first walking frames in one local tab.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR:dir, MOBILE, REDUCED, HOUR, LOCAL_DATE, SOLO_HOUR } = process.env;
const viewport = MOBILE ? {width:390,height:844} : {width:1280,height:720};
const errors = [];
let server, browser, page;
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({
    server:{host:'127.0.0.1',port:5496,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'observe-orbit',enforce:'pre',transform(code,id) {
      // Start earlier to catch a scheduled coach in a longer cut.
      // Set the solo hour at boot only, never jump a running clock.
      if (SOLO_HOUR && id.split('?')[0].endsWith('/js/worldclock.js'))
        return code.replace('const wanted = Number(tod01);',
          'const wanted = '+Number(SOLO_HOUR)+'/24; window.orbitHour = wanted * 24;');
      if (id.endsWith('/js/welcome/film/director.js'))
        return code.replace('rig.frame(view, t);',
          "$& if (shots[index].name==='terminal') window.measureOrbit(ctx,t-shots[index].start);");
    }}],
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport,isMobile:!!MOBILE,hasTouch:!!MOBILE,
    reducedMotion:REDUCED ? 'reduce' : 'no-preference'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
    if (/\[welcome film\]|GPUValidationError/.test(m.text())) errors.push(m.text().slice(0,320));
  });
  await page.route('**/*',route=>{
    const req = route.request();
    if (req.url().startsWith(url+'account/')) return route.fulfill({json:{}});
    return req.url().startsWith(url) && req.method()==='GET' && !req.url().startsWith(url+'api/')
      ? route.continue() : route.abort();
  });
  // Select a timetable cycle for the private page, with traffic running normally.
  await page.addInitScript(date=>{
    if (date) {
      const now=Date.now, shift=Date.parse(date)-now();
      Date.now=()=>now()+shift;
    }
    for (const key of ['atc-settings','atc-settings-mobile'])
      localStorage.setItem(key,JSON.stringify({graphicsApi:'webgpu',preset:'high',mouseLook:false,
        season:'summer',weather:'clear',volume:0,v:2}));
    window.samples = [];
    window.checkSurface = ()=>{
      const canvas=document.querySelector('#atc-webgpu');
      if (window.__atc.graphicsApi!=='webgpu' || !canvas?.width || !canvas.height ||
          window.__atc.settings.preset!=='high') throw Error('Expected WebGPU High');
      return [canvas.width,canvas.height];
    };
    window.measureOrbit = ({camera,player,traffic,loanCar,scene,parked},t)=>{
      checkSurface();
      const {x,y,z} = camera.position;
      const {pos:p} = player;
      const stage = scene.getObjectByName('terminal-platform');
      const yaw = Math.atan2(p.x-x,p.z-z)*180/Math.PI;
      const projected = h=>camera.position.clone().set(p.x,player.y+h,p.z).project(camera).toArray();
      const clearance = (car,h)=>{
        const c = Math.cos(car.heading), s = Math.sin(car.heading);
        const a = x-car.x, b = z-car.z;
        return Math.hypot(Math.max(0,Math.abs(a*c-b*s)-(car.wid??2.6)/2),
          Math.max(0,Math.abs(a*s+b*c)-(car.len??5)/2),Math.max(0,y-(car.y??player.y)-h));
      };
      let people=100,vehicles=100,parking=100;
      for (const ped of __atc.peds.peds) {
        const v=ped.mesh.position;
        people=Math.min(people,Math.hypot(v.x-x,v.z-z,Math.max(0,y-v.y-(ped.headTop??1.95))));
      }
      const lane=[], coaches=[];
      for (const car of parked) {
        if (car===loanCar || Math.abs(car.x-x)>15 || Math.abs(car.z-z)>10) continue;
        parking=Math.min(parking,clearance(car,car.kind==='van' ? 2.05 : 1.65));
      }
      for (const car of traffic.cars) {
        if (car.ai?.fixed?.tag?.ref==='650606') coaches.push([car.x,car.z]);
        if (Math.abs(car.x-x)>20 || Math.abs(car.z-z)>12) continue;
        const tall = ['bus','trolleybus','truck','semi'].includes(car.kind);
        vehicles=Math.min(vehicles,clearance(car,tall ? 3.34 : 2.05));
        if (tall) lane.push([car.kind,car.x,car.z,car.ai?.fixed?.tag?.ref]);
      }
      samples.push({t,time:traffic.now(),coaches,eye:[x,y,z],rotation:camera.quaternion.toArray(),fov:camera.fov,
        berth:stage?.position.x,heading:player.heading,origin:[p.x,player.y,p.z],
        yaw:yaw< -90 ? yaw+360 : yaw,radius:Math.hypot(x-p.x,z-p.z),
        face:Math.hypot(x-p.x,z-p.z,y-player.y-1.65),head:projected(1.86),feet:projected(0),
        loan:loanCar && clearance(loanCar,1.56),people,vehicles,parking,lane});
    };
  },LOCAL_DATE);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:60000});
  if (HOUR) await page.evaluate(async h=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideSky(h/24);
    clock.overrideTod(h/24);
  },Number(HOUR));
  await page.locator('.atc-welcome').click();
  if (SOLO_HOUR) {
    await page.waitForFunction(()=>window.orbitHour!=null,null,{timeout:30000});
    assert.equal(await page.evaluate(()=>window.orbitHour),Number(SOLO_HOUR));
  }
  await page.waitForFunction(()=>samples.length || window.__atc?.career?.welcome()?.phase==='explore',
    null,{timeout:150000});
  console.log('WebGPU High',await page.evaluate(()=>checkSurface()));
  if (dir) for (const t of [3.74,4.34,4.92,5.28,5.78,6.37,6.97,7.63,8.52,9.21]) {
    await page.waitForFunction(t=>samples.at(-1)?.t>=t || __atc.career.welcome()?.phase==='explore',t);
    await page.screenshot({path:join(dir,t+'.jpg'),quality:82});
  }
  await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore',null,{timeout:35000});
  const {samples,walk} = await page.evaluate(()=>{
    const {camera,player,scene} = __atc;
    return {samples,walk:{eye:camera.position.toArray(),rotation:camera.quaternion.toArray(),
      fov:camera.fov,heading:player.heading,buffer:checkSurface(),left:!!scene.getObjectByName('terminal-platform')}};
  });
  const distance = (a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const turn = (a,b)=>2*Math.acos(Math.min(1,Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))))*180/Math.PI;
  const start = samples[0].berth ? 5.72 : 5.32;
  const orbit = samples.filter(s=>s.t>=start && s.t<=8.6);
  const end = samples.at(-1);
  const max = fn=>Math.max(...orbit.slice(1).map((s,i)=>fn(s,orbit[i])/(s.t-orbit[i].t)));
  const metrics = {walk,errors,count:samples.length,berth:samples[0].berth,
    worldStart:samples[0].time,routes:[...new Set(orbit.flatMap(s=>s.lane.map(c=>c[3])))],
    sweep:orbit.at(-1).yaw-orbit[0].yaw,closestFace:Math.min(...orbit.map(s=>s.face)),
    radius:Math.min(...orbit.map(s=>s.radius)),maxSpeed:max((s,a)=>distance(s.eye,a.eye)),
    maxTurn:max((s,a)=>turn(s.rotation,a.rotation)),handoff:distance(end.eye,walk.eye),
    rotation:turn(end.rotation,walk.rotation),fov:Math.abs(end.fov-walk.fov),
    traffic:orbit.filter(s=>s.lane.length).length};
  for (const key of ['loan','people','vehicles','parking']) metrics[key]=Math.min(...samples.map(s=>s[key]));
  console.log(metrics);
  if (dir) await writeFile(join(dir,'report.json'),JSON.stringify({metrics,samples}));
  assert.deepEqual(errors,[]);
  assert.ok(!walk.left && !walk.heading && samples.every(s=>s.heading===0));
  assert.ok(metrics.sweep>(REDUCED ? 145 : 175) && metrics.sweep<195);
  assert.ok(metrics.closestFace>2.5 && metrics.handoff<.01 && metrics.rotation<.1 && metrics.fov<.1);
  assert.ok(metrics.people>.28 && metrics.vehicles>.1 && metrics.loan>.2 && metrics.parking>.15);
  assert.ok(orbit.every(s=>[s.head,s.feet].every(([x,y,z])=>Math.abs(x)<1 && Math.abs(y)<1 && z<1)));
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
