// One temporary Free Play save. Stage the initial encounter on a city street,
// then leave the seat changes, driving, aiming and firing to the real inputs.
import {createServer} from 'vite';
import {join} from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page,verified=false;
const errors=[];
const key=k=>page.keyboard.press(k);
const wait=(fn,arg,timeout=20000)=>page.waitForFunction(fn,arg,{timeout});
const shot=async label=>{
  if (!process.env.CAPTURE_DIR || !verified) return;
  await page.evaluate(()=>{probe.check();});
  await page.screenshot({path:join(process.env.CAPTURE_DIR,label+'.jpg'),quality:86});
};
const state=async label=>{
  const result=await page.evaluate(()=>probe.state());
  console.log(label,JSON.stringify(result));
  return result;
};
async function board() {
  await key('e');
  await wait(()=>__atc.player.boarding?.veh===probe.car || __atc.game.car===probe.car);
  await wait(()=>__atc.game.car===probe.car && __atc.player.inCar===probe.car && !__atc.player.boarding);
  assert.ok(await page.evaluate(()=>probe.single(false)));
}
async function leave() {
  await key('e');
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
  assert.ok(await page.evaluate(()=>probe.single(true)));
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',e=>{errors.push(e.message); if(errors.length<4) console.error(e.stack?.slice(0,480));});
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text()))
    errors.push(m.text().slice(0,240));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'low',v:2,
      season:'summer',weather:'clear',resScale:.8,volume:.35,mouseLook:false,chatter:false,chatVoice:false,traffic:0,peds:0}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:611,z:-258.8,h:-Math.PI/2}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  const resume=page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/});
  const name=page.getByRole('textbox',{name:'Jméno postavy'});
  await name.or(resume).waitFor({timeout:45000});
  if (await name.isVisible()) {
    await name.fill('Test jízdy');
    await page.getByRole('button',{name:'Uložit jméno'}).click();
  }
  await resume.waitFor();
  const rules=page.getByRole('checkbox',{name:/Realistická pravidla/});
  if (await rules.isVisible()) await rules.check();
  await resume.click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,180000);
  console.log('GPU',await page.evaluate(async()=>{
    function check() {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return device;
    }
    const device=check();
    await device.queue.onSubmittedWorkDone();
    const choice=__atc.career.live().choice;
    if (!choice.realistic || !choice.freeroam || !__atc.police || location.search) throw Error(JSON.stringify(choice));
    window.probe={check};
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor,choice];
  }));
  verified=true;
  await wait(()=>__atc.world.ready(__atc.player.pos),null,65000);
  await page.evaluate(async()=>{
    const {police,traffic,world,player,vehicles,game,weapons,parked,wanted,settings,vitals}=__atc;
    const {bore}=await import('/js/police-gear.js');
    const {enterFree}=await import('/js/policeram.js');
    const {copBody,CopTargets}=await import('/js/copfists.js');
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
    settings.traffic=0;traffic.resetTrips();
    const road=traffic.edges.filter(e=>!e.mw && !e.road.br && e.road.w>=6 && e.len>100 &&
      Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<260 && Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.995)
      .sort((a,b)=>Math.hypot(a.mx-621,a.mz+252.7,a.len-129.307)-Math.hypot(b.mx-621,b.mz+252.7,b.len-129.307))
      .find(e=>traffic.kerbOf?.(e.road)!==-e.offSign);
    if (!road) throw Error('Expected Pardubice street');
    const heading=Math.atan2(-road.fdx,-road.fdz), co=Math.cos(heading), si=Math.sin(heading);
    const spot=(along,side=0)=>({x:road.a.x-si*along+co*side,z:road.a.z-co*along-si*side});
    const p=window.probe;
    p.hits=[];
    weapons.onDetonate(({x,y,z})=>p.hits.push([x,y,z]));
    p.ammo=weapons.ammo;
    p.state=()=>{
      const c=p.car,m=bore(c);
      return {id:c?.mesh.id,kind:c?.armourKind,seat:game.car?.kind,mode:game.mode,
        boarding:player.boarding?.phase,exiting:player.exiting?.phase,pose:[c?.x,c?.y,c?.z,c?.heading],
        player:[player.pos.x,player.y,player.pos.z],speed:c?.speed,damage:c?.damage,
        crew:c?.pursuit?.mode,siren:c?.siren,ignition:c?.ignition,lights:c?.headlights,zoom:c?.armourZoom,
        stars:wanted.stars(),npc:police.stats.cannonShots,aim:m?.direction.toArray(),ready:m?.ready,
        reload:c?.cannonReload,hits:p.hits,target:p.target?.damage,ammo:weapons.ammo,hp:vitals.hp()};
    };
    p.single=park=>{
      const c=p.car;
      return c.mesh===p.mesh && c.armourModel===p.model && !!c.mesh.parent && vehicles.cars.has(c) &&
        !c.ai && !c.pursuit && !traffic.cars.has(c) && !police.cars.includes(c) && !c.siren &&
        !police.blockers.some(b=>b.hull===c) && !police._pool.some(u=>u.car===c) &&
        parked.filter(v=>v===c).length===+park && (park ? !c.seats[0] : c.seats[0]===player);
    };
    p.stage=(kind,along,npc=false)=>{
      p.check();
      wanted.clear();
      police.reset();
      const slot={tank:7,tactical:2,army:5}[kind];
      const u=police._recruit(player.pos.x,player.pos.z,slot);
      if (!u?.car?.armourModel) throw Error('No response unit '+kind);
      const c=p.car=u.car;
      p.model=c.armourModel;p.mesh=c.mesh;
      const {x,z}=spot(along), y=world.surfaceY(x,z,Infinity).y;
      const pose={x,y,z,heading,speed:0,yaw:0,steer:0,_lat:0};
      Object.assign(c,pose);
      Object.assign(u,pose,{mode:'parked',parkedAt:police._t+5});
      c.mesh.position.set(x,y,z); c.mesh.rotation.y=c.heading;
      const foot=spot(npc ? 27 : along+(kind==='tank' ? 1.84 : .08),npc ? 0 : -c.wid/2-.83);
      player.pos.x=foot.x;player.pos.z=foot.z;
      player.y=world.surfaceY(foot.x,foot.z,y).y;
      player.mesh.position.set(foot.x,player.y,foot.z);
      if (npc) {
        p.before=police.stats.cannonShots;
        vitals.addArmour(100);
        enterFree(u,police.P,police._t,null);
        wanted.restore({heat:999,victims:12});
      } else if (kind!=='tank') {
        police._deploy(u,2);
        if (!police.officers.count(u)) throw Error('No dismount');
        if (kind==='army') {
          const crew=new CopTargets(police.officers);
          for (const r of police.officers._rec) if (r.unit===u) {
            const body=copBody(r);
            crew.hurt(body,{dmg:120,by:'bullet',world,vx:0,vy:1,vz:1});
            crew.react(body,'dead',{key:'bullet'},player.pos.x,player.pos.z);
          }
          if (!police.officers.allDown(u)) throw Error('Expected disabled crew');
        }
      }
      police._sync();
      p.start=pose;
    };
    p.turn=()=>Math.abs(Math.atan2(Math.sin(p.car.heading-heading),Math.cos(p.car.heading-heading)));
    p.distance=()=>Math.hypot(p.car.x-p.start.x,p.car.z-p.start.z);
    p.ready=()=>bore(p.car)?.ready;
    p.aim=()=>bore(p.car).direction.x*co-bore(p.car).direction.z*si;
    p.van=()=>{
      const c=p.car,d=bore(c).direction;
      const van=p.target=vehicles.add('van',c.x+d.x*28,c.z+d.z*28,heading,0x444444);
      parked.push(van);
      return [van.x,van.y,van.z];
    };
  });
  for (const [kind,along] of [['tank',32],['tactical',74],['army',92]]) {
    await page.evaluate(([k,s])=>probe.stage(k,s),[kind,along]);
    const initial=await state('approach');
    if (kind==='tank') {
      await key('e');
      await wait(()=>__atc.player.boarding?.phase==='enter' && probe.car.armourDrive.lid.position.x<-.8);
      await key('e');
      assert.ok(await page.evaluate(()=>!__atc.player.boarding && probe.single(true) && probe.distance()<.01));
    }
    await board();
    assert.ok(await page.evaluate(()=>probe.distance()<.15 && probe.turn()<.02));
    // Let the theft register, then stand down between scenarios so the
    // dismounted crew cannot cuff a stationary driver during the checks.
    await page.evaluate(()=>__atc.wanted.clear());
    if (kind==='tank') {
      await wait(()=>probe.ready() && !document.querySelector('#reticle').classList.contains('hidden'));
      await shot('tank-seat');
      await key('f');
      await wait(()=>typeof probe.car.headlights==='boolean');
      await page.keyboard.press('f',{delay:780});
      await wait(()=>probe.car.ignition==='off');
      await key('v');
      assert.equal(await page.evaluate(()=>probe.car.cannonReload),0);
      await page.keyboard.press('f',{delay:780});
      await wait(()=>probe.car.ignition==='running');
      await key('c');
      await wait(()=>probe.car.armourZoom);
      await key('c');
      await page.mouse.move(544,310);
      await page.mouse.down({button:'right'});await page.mouse.move(611,310,{steps:4});
      await wait(()=>Math.abs(probe.aim())>.1);
      await page.mouse.move(544,310,{steps:4});await page.mouse.up({button:'right'});
      await wait(()=>Math.abs(probe.aim())<.01 && probe.ready());
    }
    await page.keyboard.down('w');
    await wait(()=>probe.distance()>2 && probe.car.speed>1);
    await page.keyboard.up('w');
    const drive=await state('drive');
    assert.equal(drive.id,initial.id);
    await page.keyboard.down('Space');
    await wait(()=>Math.abs(probe.car.speed)<.04);
    await page.keyboard.up('Space');
    if (kind==='tank') {
      await page.keyboard.down('a');
      await wait(()=>probe.turn()>.23);
      await page.keyboard.up('a');
      await wait(()=>Math.abs(probe.car.yaw)<.02 && probe.ready());
      console.log('target',await page.evaluate(()=>probe.van()));
      await wait(()=>/2[0-9] m/.test(document.querySelector('#reticle').textContent));
      await shot('tank-aim');
      await page.mouse.click(577,322);
      await wait(()=>probe.car.cannonReload>0);
      await key('v');
      await wait(()=>probe.hits.length && probe.target.damage>=1);
      await shot('tank-hit');
      const fired=await state('hit');
      await page.evaluate(()=>__atc.wanted.clear());
      assert.equal(fired.ammo,initial.ammo);
      assert.equal(fired.hits.length,1);
    } else await shot(kind);
    await leave();
    const landed=await state('exit');
    assert.ok(Math.hypot(landed.player[0]-landed.pose[0],landed.player[2]-landed.pose[2])<4.2);
    await wait(()=>document.getElementById('action-hint').textContent.includes(probe.car.armourDrive.name));
    await board();
    const again=await state('reboard');
    assert.equal(again.id,initial.id);
    if (kind==='tank') {
      await wait(()=>!probe.car.cannonReload && probe.ready());
      await key('v');
      await wait(()=>probe.car.cannonReload>0 && probe.hits.length===2);
      await page.evaluate(()=>__atc.wanted.clear());
      await state('second shot');
    }
    await leave();
  }
  await page.evaluate(()=>probe.stage('tank',6,true));
  await wait(()=>__atc.police.stats.cannonShots>probe.before);
  const npc=await state('npc');
  assert.equal(npc.stars,5);
  assert.ok(npc.npc>0);
  await shot('npc');
  // Stage a last encounter beside the AI tank that has just fired. Keep
  // its AI, reload clock, five stars and position intact through E.
  await page.evaluate(()=>{
    const {car:c}=probe,{player}=__atc;
    const h=c.heading, x=c.x-2.4*Math.cos(h)-1.84*Math.sin(h),z=c.z+2.4*Math.sin(h)-1.84*Math.cos(h);
    Object.assign(player.pos,{x,z});
    player.y=c.y;
    player.mesh.position.set(x,c.y,z);
    probe.start={x:c.x,z:c.z};
  });
  await board();
  const captured=await state('five-star takeover');
  assert.equal(captured.id,npc.id);
  assert.ok(captured.reload>0 && captured.stars===5);
  await shot('five-stars');
  await page.evaluate(()=>{probe.check();});
  assert.deepEqual(errors.slice(0,3),[]);
  console.log('PASS WebGPU free play, 3 transfers, drives, exits, reentries, player and NPC cannon');
} catch(e) {
  if (verified) {
    await state('failure').catch(()=>{});
    await shot('failure').catch(()=>{});
  }
  console.error(errors.slice(0,3),await page?.evaluate(()=>document.body.innerText.slice(-650)).catch(()=>null));
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
