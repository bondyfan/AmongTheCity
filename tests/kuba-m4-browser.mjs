// Disposable anonymous save. Exercise the phone, boarding, actual ignition
// controls and cancellation in the live city. No profile traffic.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { FINISH } from '../server-city/races/course.js';
import { SHELTER } from '../js/welcome/story/m4/route.js';
import { bayPoint } from '../js/k-silu.js';
import { HALL } from '../js/welcome/story/m4/site.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors=[];
const checkpoints=!!process.env.CHECKPOINTS;
const rider=process.argv.includes('--rider');
const wanted=process.argv.includes('--wanted');
const fatal=process.argv.includes('--fatal');
assert.ok([checkpoints,wanted,fatal].filter(Boolean).length<=1);
// This optional test fixture skips the open road. It changes only the
// truck's distance in the disposable browser, never the state machine.
const seek={
  name:'m4-checkpoints',
  transform(source,id) {
    if (!id.endsWith('/story/m4/drive.js')) return;
    return source.replace('function follow(dt) {', `function follow(dt) {
      if (window.truckCheckpoint) {
        at=marks[window.truckCheckpoint]+(phase==='tail'?-67:30);
        window.truckCheckpoint=null;
        truck=road.pose(at);
      }`);
  },
};
let server,browser,page;
const button=name=>page.getByRole('button',{name,exact:true});
const press=key=>page.keyboard.press(key);
const wait=(fn,timeout=30000)=>page.waitForFunction(fn,null,{timeout});
const api=()=>page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
  document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice);
async function shot(name) {
  assert.ok(await api(),'Active WebGPU required');
  if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.jpg',quality:86});
}
async function lookAtKuba() {
  await press('c');
  await wait(()=>__atc.cam().fpView && __atc.cam().cabin);
  await page.evaluate(()=>{ __atc.input.dragX+=1.46/(__atc.input.locked ? .0026 : .004); });
  await wait(()=>Math.abs(__atc.cam().camYaw-testVan.heading+1.46)<.05);
}
async function chaseCamera() {
  await press('c');
  await wait(()=>!__atc.cam().cabin);
}
async function park(point,mark) {
  await page.evaluate(async ({x,z})=>{
    const world=__atc.world;
    world.terrain.ensure(x,z);
    await world.city.ensureTiles(x,z);
  },point);
  await page.waitForFunction(({x,z})=>__atc.world.terrain.ready(x,z),point);
  await page.evaluate(({point:{x,z,h},mark})=>{
    const {game:{car},world}=__atc;
    const y=world.surfaceY(x,z).y;
    Object.assign(car,{x,y,z,heading:h,speed:0,_lat:0,yaw:0});
    car.mesh.position.set(x,y,z);
    window.truckCheckpoint=mark;
  },{point,mark});
}
try {
  server=await createServer({plugins:checkpoints?[seek]:[],server:{host:'127.0.0.1',port:5574,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const req=r.request(), u=req.url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(req.method())) return r.abort();
    return r.continue();
  });
  await page.addInitScript(({x,z})=>{
    localStorage.setItem('atc-car-camera-used','1'); // Start outside for the manual camera switch.
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',graphicsApi:'webgpu',mouseLook:false,
      season:'summer',weather:'clear',volume:.5,chatVoice:true,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:5782,played:220,savedAt:10,
      freeCharacter:{name:'Zkušební řidič',realistic:true},pos:{x,z,h:2.31},look:'1-m01-m01',
      welcome:{v:1,phase:'life',elapsed:220,kuba:{paid:true,outcome:'delivered'},
        next:{completed:true,won:true,offered:true}}}));
  },FINISH);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  await button('Pokračovat, kde jsem skončil').click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),180000);
  assert.ok(await api(),'Active WebGPU required');
  console.log('WebGPU active');
  // The actual van and Kuba should be waiting even if the phone stays shut.
  await wait(()=>__atc.scene.getObjectByName('Kuba') &&
    [...__atc.vehicles.cars].some(c=>c.story && c.kind==='van'),45000);
  const origin=await page.evaluate(()=>{
    const {player,world,vehicles,scene}=__atc;
    const van=window.testVan=[...vehicles.cars].find(c=>c.story && c.kind==='van');
    const p=scene.getObjectByName('Kuba').position;
    const x=p.x+Math.cos(van.heading)*1.5,z=p.z-Math.sin(van.heading)*1.5;
    Object.assign(player.pos,{x,z});
    player.y=world.walkY(x,z);
    return {x,z};
  });
  assert.equal(await page.locator('.kb-objective').count(),0);
  await button('Začít').waitFor();
  await press('e');
  await wait(()=>__atc.parked.includes(testVan) && testVan.seats?.[1]?.inCar===testVan,45000);
  await shot('m4-start');
  await page.evaluate(()=>{
    const {player,parked,world}=__atc;
    const c=parked.find(c=>c.story && c.kind==='van');
    const x=c.x-Math.cos(c.heading)*1.95,z=c.z+Math.sin(c.heading)*1.95;
    player.pos.x=x;
    player.pos.z=z;
    player.y=world.walkY(x,z);
  });
  await press('e');
  await wait(()=>__atc.game.car?.story && __atc.game.car.kind==='van' && __atc.game.car.seats[1]?.inCar===__atc.game.car);
  await wait(()=>document.querySelector('.kb-subtitle')?.textContent.includes('červený'));
  await shot('m4-tow');
  if (rider) {
    await lookAtKuba();
    await wait(()=>{
      const {camera,game}=__atc, c=game.car, a=c.seats[1]._cit;
      return camera.position.distanceTo(c.mesh.position)<3 &&
        a.parts.head.rotation.y>.65 && a.state.mouthSet>.15;
    });
    await shot('m4-rider-talk');
    await wait(()=>{
      const a=testVan.seats[1]._cit;
      return !document.querySelector('.kb-subtitle') && a.parts.head.rotation.y<.35 && !a.state.mouthSet;
    });
    await shot('m4-rider-road');
    const cabin=await page.evaluate(()=>{
      const {seats,mesh}=testVan, kuba=seats[1], a=kuba._cit;
      return {avatar:a.avatar.id,seat:kuba.seat,driver:seats[0]===__atc.player,
        parent:kuba.mesh.parent===mesh.userData.body,visible:a.parts.cluster.visible && kuba.mesh.visible,
        mouth:a.state.mouthSet, yaw:a.parts.head.rotation.y};
    });
    console.log('M4 driver view',cabin);
    assert.ok(cabin.parent && cabin.driver && cabin.seat===1 && cabin.visible);
    await chaseCamera();
  }
  if (checkpoints) {
    await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('Sleduj odtahovku'));
    const [x,z]=bayPoint(-7.8,28);
    await park({x,z,h:SHELTER.h-.12},'cover');
    await wait(()=>__atc.scene.getObjectByName('žluté stání')?.visible &&
      document.querySelector('.kb-objective')?.textContent.includes('obdélníku'));
    await shot('m4-bay');
    await park(SHELTER);
    await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('Zhasni'));
    assert.equal(await page.evaluate(()=>__atc.scene.getObjectByName('žluté stání')?.visible),false);
  }
  await press('f');
  await wait(()=>__atc.game.car?.headlights===false);
  await page.keyboard.down('f');
  await wait(()=>__atc.game.car?.ignition==='off');
  await page.keyboard.up('f');
  if (checkpoints) {
    if (rider) {
      await lookAtKuba();
      await wait(()=>testVan.seats[1]._cit.parts.torso.rotation.x<-.06 &&
        document.querySelector('.kb-objective')?.textContent.includes('potichu') &&
        !document.querySelector('.kb-subtitle'));
      await shot('m4-rider-patrol');
      await chaseCamera();
    }
    await wait(()=>[...__atc.vehicles.cars].some(c=>c.story && c.police && c.z<488));
    await shot('m4-patrol');
    await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('Nastartuj'));
  }
  await page.keyboard.down('f');
  await wait(()=>__atc.game.car?.ignition==='running');
  await page.keyboard.up('f');
  if (checkpoints) {
    await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('Sleduj odtahovku'));
    await park(HALL,'gate');
    await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('Sleduj červené'));
    await shot('m4-hall');
  } else if (wanted || fatal) {
    assert.ok(await api());
    // Move the real driver and van away from Lidl before the failure. No E
    // press, braking or other player input may be needed to remove the van.
    const distance=await page.evaluate(({origin,fatal})=>{
      const {player,game,wanted,vitals,world}=__atc;
      const car=window.testVan=game.car;
      const x=3363.6,z=-1343,y=world.surfaceY(x,z).y;
      Object.assign(car,{x,y,z,speed:5});
      car.mesh.position.set(x,y,z);
      Object.assign(player.pos,{x,z});
      if (fatal) vitals.damage(250,'havárie');
      else wanted.add(25,'rychlost');
      return Math.hypot(x-origin.x,z-origin.z);
    },{origin,fatal});
    assert.ok(distance>40);
    await page.locator('.kb-failure [role=alert]').filter({hasText:fatal?/Kvůli zranění/:
      /policie/i}).waitFor();
    await wait(()=>__atc.career.welcomeReady());
    if (fatal) await page.waitForTimeout(4600); // the ordinary hospital timer must be gone
    assert.ok(await api());
    const back=await page.evaluate(({x,z})=>{
      const {player,game,parked,vehicles,scene,vitals}=__atc;
      return {
        gap:Math.hypot(player.pos.x-x,player.pos.z-z), stars:__atc.wanted.stars(),
        onFoot:!game.car && !player.inCar && !player.exiting && !player.boarding && !player.doorAnim,
        alive:!vitals.down() && !player.ragdoll && vitals.hp()>0,
        removed:!testVan.seats.some(Boolean) && !vehicles.cars.has(testVan) && !parked.includes(testVan) &&
          !testVan.mesh.parent && !scene.getObjectByName('Odtah') && !document.querySelector('.kb-objective'),
      };
    },origin);
    console.log('Failure at the van', {distance,...back});
    assert.ok(back.onFoot && back.alive && back.removed && Math.abs(back.gap-distance)<4);
    if (!fatal) assert.ok(back.stars>0);
    await button('Pokračovat ve volné hře').click();
    await wait(()=>__atc.failureSpeed===1);
    if (!fatal) assert.ok(await page.evaluate(()=>__atc.wanted.stars()>0));
  } else {
    await press('p');
    await button('Kampaně').click();
    await button('Ukončit misi').click();
  }
  await wait(()=>!document.querySelector('.kb-objective'));
  assert.ok(await api());
  const result=await page.evaluate(()=>{
    const a=__atc;
    return {
      money:a.wallet.money(), won:a.career.kubaCampaign().next.won,
      through:a.career.kubaCampaign().next.story?.through??3,
      van:a.vehicles.cars.has(testVan) && testVan.delivered===4 && !testVan.unlocked,
      truck:!!a.scene.getObjectByName('Odtah'), onFoot:!a.player.inCar && !a.game.car,
    };
  });
  assert.deepEqual(result,{money:5782,won:true,through:checkpoints?4:3,van:checkpoints,truck:false,onFoot:true});
  assert.deepEqual(errors,[]);
  console.log('M4 phone, boarding, headlights, engine',checkpoints?'patrol and warehouse':wanted?'one-star failure':fatal?'fatal crash':'cancellation',result);
} catch(error) {
  console.error(errors.slice(-4));
  if (page && !page.isClosed() && await api().catch(()=>false)) console.error(await page.evaluate(()=>({
    phone:document.querySelector('.atc-phone-back.atc-open')?.innerText,
    hint:document.querySelector('.kb-objective')?.textContent,
    position:__atc.player?.pos, phase:__atc.career?.kubaCampaign()?.phase,
    van:__atc.parked.find(c=>c.kind==='van' && c.story)?.seats?.[1]?.boarding?.phase,
  })).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
