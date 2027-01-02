// One temporary offline guest and a straight stretch of road near Pardubice.
// Run via atc-heavy with PLAYWRIGHT_MODULE pointing at playwright-core/index.mjs.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
const errors=[], report=[];
let server,browser,page;
const wait=fn=>page.waitForFunction(fn,null,{timeout:95000});
const use=()=>page.keyboard.press('e');
async function sample(label) {
  const values=await page.evaluate(()=>{
    checkGPU();
    const {game,player,cam}=__atc, c=car;
    return {speed:c.speed,lat:c._lat,yaw:c.yaw,x:c.x,y:c.y,z:c.z,dist:Math.hypot(c.x-92800,c.z-62087.1),
      player:[player.pos.x,player.y,player.pos.z],inside:game.car===c&&player.inCar===c,
      phase:player.ragdoll?.phase??player.exiting?.phase,fp:cam().fpView,
      pitch:player.ragdoll?.pitch,ground:player.ragdoll?.gy};
  });
  report.push({label,...values});
  console.log(label,JSON.stringify(values));
  return values;
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,480));});
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,300));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-car-camera-used','1'); // Start outside for the manual camera switch.
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Dojezd',realistic:true},pos:{x:92774,z:62109,h:1.67}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:85000});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,{timeout:185000});
  console.log(await page.evaluate(async()=>{
    window.checkGPU=()=>{
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
    };
    checkGPU();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
    const {world,settings,player,traffic,vehicles,game}=__atc;
    settings.traffic=0;
    traffic.resetTrips();
    const c=window.car=vehicles.add('octavia',92800,62087.1,Math.atan2(60,-6.11),0x226089);
    c.unlocked=true;
    c.ignition='running';
    c.y=world.surfaceY(c.x,c.z,player.y).y;
    game.car=c;
    player.setInCar(c);
    return 'Active '+__atc.graphicsApi+' with configured GPUDevice';
  }));
  await page.waitForTimeout(1000);
  const ready=()=>wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.ragdoll && !__atc.player.doorAnim);
  const board=async label=>{
    await use();
    await wait(()=>__atc.game.car===car && !__atc.player.doorAnim);
    const again=await sample(label);
    assert.ok(again.inside);
    assert.deepEqual([again.speed,again.lat,again.yaw],[0,0,0]);
  };
  await page.evaluate(()=>{checkGPU();car.speed=2/3.6;});
  await use();
  await sample('slow');
  await ready();
  const slow=await sample('slow-stop');
  assert.ok(slow.dist>0 && slow.dist<.2 && !slow.speed);
  await board('slow-reentry');
  await page.keyboard.press('c');
  await wait(()=>__atc.cam().fpView);
  await page.evaluate(()=>{checkGPU();car.speed=14;});
  await use();
  const exit=await sample('exit');
  assert.ok(!exit.fp && !exit.inside);
  await wait(()=>__atc.player.ragdoll?.phase==='fly');
  const jump=await sample('jump');
  assert.ok(jump.dist>exit.dist+1 && jump.speed>8);
  await wait(()=>__atc.player.ragdoll?.phase==='slide');
  await sample('slide');
  await wait(()=>__atc.player.ragdoll?.phase==='lie');
  const down=await sample('ground');
  assert.ok(down.dist>jump.dist+8);
  await ready();
  const up=await sample('recovered');
  assert.ok(up.dist>down.dist);
  await wait(()=>!car.speed && !car._lat && !car.yaw && !car.air);
  const stop=await sample('stop');
  assert.ok(stop.dist>30);
  // Place the offline test actor back within reach. Leave the car untouched.
  await page.evaluate(()=>{
    checkGPU();
    const {player,world}=__atc;
    player.pos.x=car.x-1.72*Math.cos(car.heading);
    player.pos.z=car.z+1.72*Math.sin(car.heading);
    player.y=world.supportY(player.pos.x,player.pos.z,car.y+.33);
  });
  await board('fast-reentry');
  await page.waitForTimeout(500);
  const still=await sample('no-launch');
  assert.equal(still.dist,stop.dist);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  if(dir) await writeFile(dir+'/after.json',JSON.stringify({report,errors},null,2));
}
