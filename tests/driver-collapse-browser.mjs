// One local guest and one ordinary traffic trip. Script the camera, aim and
// optional passenger. Fire through FootCombat, including the shoulder ray.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy and supply CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors=[];
let server,browser,page;
try {
  await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1152,height:648},serviceWorkers:'block'});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,460))});
  page.on('console',m=>{
    if (/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL/.test(m.text())) {
      if(errors.length<4) console.error(m.text().slice(0,450));
      errors.push(m.text().slice(0,210));
    } else if (m.text().startsWith('[collapse]')) console.log(m.text());
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({v:2,preset:'medium',graphicsApi:'webgpu',
      season:'summer',weather:'clear',resScale:1,mouseLook:false,volume:0,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:25,z:-122,h:Math.PI}}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    window.readyGPU=()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
      !!document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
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
  await page.waitForFunction(()=>readyGPU() && !document.getElementById('enter-overlay'),null,{timeout:160000});
  console.log('Active WebGPU',await page.evaluate(()=>readyGPU()));
  await page.waitForFunction(()=>readyGPU() && __atc.traffic.cars.size>3 && __atc.footCombat &&
    [...__atc.traffic.cars].some(c=>!c.ai?.ghost && c.mesh.visible && c.mesh.userData.carState?.lit &&
    c.mesh.userData.carState.body.material.userData.glassU.uCabP.value.x>=0),null,{timeout:30000});
  if (process.env.FALL_KIND==='patrol') {
    await page.evaluate(()=>__atc.wanted.add(26,'kradezauta'));
    await page.waitForFunction(()=>__atc.police?.cars.some(c=>c.pursuit && c.mesh.visible &&
      c.mesh.userData.carState.lit && c.mesh.userData.carState.born.dKey==='@police'),null,{timeout:30000});
  }
  const result=await page.evaluate(async preferred=>{
    if(!readyGPU()) throw Error('WebGPU not active');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {chooseCollapse}=await import('/js/driver-pose/collapse.js');
    const {shotPath}=await import('/js/foot-trace.js');
    const {hasTrafficDriver}=await import('/js/shot-driver.js');
    const {setDoor,setPassenger}=await import('/js/cardoor.js');
    const {pedalTrapped}=await import('/js/traffic.js');
    const a=__atc, fc=a.footCombat, camera=a.camera;
    const Vector3=camera.position.constructor;
    const cases=preferred==='patrol' ? a.police.cars.filter(c=>c.pursuit && hasTrafficDriver(c) &&
      c.mesh.visible && c.mesh.userData.carState.born.dKey==='@police') : Array.from(a.traffic.cars)
      .filter(c=>c.ai && !c.ai.ghost && hasTrafficDriver(c) && c.mesh.visible &&
        !['truck','bus','trolleybus','semi','van'].includes(c.kind) && !pedalTrapped(c.ai.seed,c.ai.gen) &&
        c.mesh.userData.carState.body.material.userData.glassU.uCabP.value.x>=0);
    const kind=c=>chooseCollapse(c,{},1,false).kind;
    const distance=c=>camera.position.distanceTo(c.mesh.position);
    const requested=preferred==='passenger' ? 'across' : preferred;
    const score=c=>distance(c)*.16+Math.abs(c.speed)*.72+(kind(c)===requested ? -120 : kind(c)==='wheel' ? -25 : 0)
      +(preferred==='window' && c.kind==='fabia' ? -24 : 0);
    const candidates=cases.sort((a,b)=>score(a)-score(b));
    console.log('[collapse] candidates',cases.length,a.traffic.cars.size,JSON.stringify(candidates.slice(0,8).map(c=>[c.kind,kind(c),Math.round(distance(c))])));
    const car=candidates[0];
    if(!car) throw Error('No near driver with loaded portrait');
    if(car.pursuit) {
      // Stay outside the on-foot deployment radius but within the car LOD.
      a.player.pos.x=car.x-Math.sin(car.heading)*41;
      a.player.pos.z=car.z-Math.cos(car.heading)*41;
      a.player.y=car.y;
    } else if(distance(car)>37) {
      a.player.pos.x=car.x+Math.cos(car.heading)*3.2;
      a.player.pos.z=car.z-Math.sin(car.heading)*3.2;
      a.player.y=car.y;
    }
    const st=car.mesh.userData.carState, hull=st.body;
    let passenger;
    if (preferred==='passenger') {
      if (kind(car)!=='across' || st.passenger) throw Error('Need an unoccupied car with an across fall');
      const {seatAnchor}=await import('/js/vehicles.js');
      const {seatX,SIT_DROP}=await import('/js/seating.js');
      const {avatar}=await import('/js/characters/avatars.js');
      const {seatedBody}=await import('/js/characters/seated.js');
      const p=seatAnchor(car,1);
      passenger=seatedBody(avatar('m06'),null,false);
      passenger.group.position.set(seatX(p.x),p.y-SIT_DROP,p.z);
      car.mesh.userData.body.add(passenger.group);
      passenger.pose();
      setPassenger(car,passenger);
    }
    const u=hull.material.userData.glassU;
    const seat=new Vector3(Math.sign(u.uCabW.value.x)*u.uCabC.value.x,u.uCabC.value.y,u.uCabB.value.w);
    const render=WorldRenderer.prototype.render, shots=[], photos=[], track=[];
    const local=(x,y,z)=>hull.localToWorld(seat.clone().add(new Vector3(x,y,z)));
    const from=()=>local(0,.69,-2.62);
    const aim=camera.clone(false);
    const target=zone=>{
      const eye=from(), cars=fc.cars();
      for(const height of zone==='body' ? [.52,.54,.51,.56,.58,.49] : [.697,.72,.68,.74,.66,.76,.64]){
        const direction=local(0,height,-.02).sub(eye).normalize();
        const {hit}=shotPath(fc.world,eye,direction,eye,75,cars,fc.combat.targets);
        if (zone==='glass' ? hit?.part==='glass' && hit.object===car :
            hit?.kind===zone && hit.object?.car===car) return [eye,direction];
      }
      throw Error('Cannot line up '+zone+' on '+car.kind+' after '+JSON.stringify({shots,
        driver:hasTrafficDriver(car),active:!!car.mesh?.parent,visible:car.mesh?.visible,lit:st.lit}));
    };
    function fire(zone) {
      const [eye,dir]=target(zone);
      aim.position.copy(eye);aim.lookAt(eye.clone().add(dir));aim.updateMatrixWorld(true);
      const actor=Object.create(a.player);
      actor.pos={x:eye.x,z:eye.z};actor.y=eye.y-(actor._cit?.headTop??1.76)*.8;
      fc.arms.refillSlot(1);
      fc.arms.equip(1,false);
      fc.fire(actor,aim,0);
      fc.arms.equip(0,false);
      const h=fc.stats.last;
      shots.push({hit:h?.part??h?.kind,hp:car.driver?.hp??100,injured:!!st.injured,down:!!st.fallen});
      console.log('[collapse] fire',JSON.stringify(shots.at(-1)));
    }
    let step=-6, live, next=0, stopFrames=0;
    const times=[.04,.135,.225,.31,.405,.495,.64,.76,.85];
    return await new Promise((resolve,reject)=>{
      const fail=err=>{WorldRenderer.prototype.render=render;reject(err)};
      const timeout=setTimeout(()=>fail(Error('Timed out at '+step)),45000);
      WorldRenderer.prototype.render=function(frame) {
        try {
          if(!readyGPU()) throw Error('Lost WebGPU');
          const far=stopFrames===3;
          const side=stopFrames>=6;
          camera.position.copy(far ? local(-2,3.8,-20) : side ? local(-1.38,.66,.23) : local(-.33,.89,-2.38));
          camera.lookAt(local(.09,side ? .365 : .54,-.075));camera.fov=far ? 5 : side ? 39 : 23;
          camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
          const r=render.call(this,frame);
          const entry=this.draws.seats.crew.active.get(hull);
          const f=st.fallen??st.injured;
          const snap=label=>{
            photos.push([label,this.canvas.toDataURL('image/jpeg',.94)]);
            console.log('[collapse]',label,car.kind,kind(car),!!entry?.shown);
          };
          if(step===0) live=entry?.rig.cit;
          if(step>=0) track.push({step,t:f?.t,shown:!!entry?.shown,avatar:entry?.rig.cit.avatar.id,
            same:live===entry?.rig.cit,plan:f?.plan?.kind,steer:car.steer,speed:car.speed,
            pose:f?.silhouette && [...f.silhouette],grip:entry?.rig.curl,door:!!st.door});
          if(step===0) {
            if(!live || !entry.shown) throw Error('No visible rig for '+car.kind+' '+JSON.stringify({
              role:st.born.dKey,lit:st.lit,far:car.mesh.userData.lod.far_,hasDriver:hasTrafficDriver(car)}));
            snap('00-live');
            for(let i=0;i<3;i++) fire('glass');
          } else if(step===3) {
            snap('01-open');
            fire('body');
          } else if(step===6) {
            snap('02-injured');
            fire('head');
          } else if(step>6) {
            if(!st.fallen) throw Error('No lethal hit');
            if(f.t>=times[next]) {snap('fall-'+next);next++;}
            if(f.t>=.85 && Math.abs(car.speed)<.08) {
              if(far) snap('far');
              if(stopFrames===5) {snap('returned');setDoor(car,0,1);}
              if(stopFrames===7) {
                snap('door');
                if(car.ai) a.traffic.steal(car);
                const out=a.carjack.removeFallen(car);
                if(!out?.dead || out.body!==live || st.fallen || st.driver!==null)
                  throw Error('Wrong body transferred');
                setDoor(car,0,0);
                clearTimeout(timeout);WorldRenderer.prototype.render=render;
                if (passenger) {
                  if (st.passenger!==passenger || f.plan.kind!=='inward' || f.silhouette[8]*seat.x<=0)
                    throw Error('Occupied passenger seat was not respected');
                  setPassenger(car,null);
                  passenger.group.removeFromParent();
                  passenger.dispose();
                }
                resolve({api:a.graphicsApi,kind:car.kind,role:st.born.dKey,variant:f.plan.kind,passenger:!!passenger,shots,track,photos,removed:true});
              }
              stopFrames++;
            }
          }
          step++;
          return r;
        } catch(e){clearTimeout(timeout);fail(e)}
      };
    });
  },process.env.FALL_KIND||'across');
  for(const [name,url] of result.photos)
    await writeFile(join(dir,name+'.jpg'),Buffer.from(url.split(',')[1],'base64'));
  delete result.photos;
  await writeFile(join(dir,'run.json'),JSON.stringify({...result,errors},null,2));
  console.log('Result',result.kind,result.variant,result.shots,result.track.length,errors.slice(0,2));
  assert.equal(result.api,'webgpu');
  assert.deepEqual(result.shots.map(s=>s.hit),['glass','glass','glass','body','head']);
  assert.ok(result.shots[3].injured && result.shots[3].hp===66 && result.shots[4].down);
  assert.ok(result.track.filter(t=>t.shown).every(t=>t.same));
  assert.ok(result.track.some(t=>t.door && t.shown));
  assert.ok(result.track.some(t=>t.t===.85 && !t.shown));
  assert.equal(result.track.at(-1).speed,0);
  assert.equal(result.track.at(-1).grip<.12,true);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
