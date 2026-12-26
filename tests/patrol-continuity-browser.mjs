// One local guest. No room traffic, account services or score submission.
// Use atc-heavy, CAPTURE_DIR and (if needed) PLAYWRIGHT_MODULE.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy and CAPTURE_DIR');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const errors=[];
try {
  await mkdir(dir,{recursive:true});
  const baseline=process.env.PATROL_BASELINE;
  const plugins=baseline ? [{name:'patrol-baseline',enforce:'pre',load(id){
    const file=id.match(/\/(js\/(?:police|policeram|police-clearance|traffic|traffic-clearance|room-cars|shot-car)\.js)$/)?.[1];
    if(file) return execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'});
  }}] : [];
  plugins.push({name:'patrol-exit',transform(code,id) {
    if(id.endsWith('/js/main.js')) return code+'\nwindow.exitTestCar=leaveCar;';
  }});
  server=await createServer({plugins,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:960,height:540},serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320))});
  page.on('console',m=>{
    if (/GPUValidation|WebGPU:|Invalid ShaderModule/.test(m.text())) errors.push(m.text().slice(0,220));
    if (m.text().startsWith('[patrol]')) console.log(m.text());
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',v:2,resScale:1,graphicsApi:'webgpu',
      season:'summer',weather:'clear',traffic:0,peds:0,police:0,volume:0,mouseLook:false,chatter:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:611,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() &&
    __atc.game.mode==='play' && __atc.police && __atc.world.ready(__atc.player.pos),null,{timeout:145000});
  const device=await page.evaluate(async()=>{
    const d=deviceForGame();
    await d.queue.onSubmittedWorkDone();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    return {api:__atc.graphicsApi,gpu:d.adapterInfo?.vendor,chip:d.adapterInfo?.architecture,
      choice:__atc.career.live().choice,online:!!__atc.net};
  });
  console.log(device);
  assert.ok(device.choice.realistic && device.choice.freeroam && !device.online);
  const data=await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {shotPath}=await import('/js/foot-trace.js');
    const {carId}=await import('/js/room-cars.js');
    const {pedalTrapped}=await import('/js/traffic.js');
    const {vehicles,police,traffic:t,game,player,wanted,footCombat:fc,camera}=__atc;
    const V=camera.position.constructor, aim=camera.clone(false);
    const photos=[],frames=[],shots=[],handoffs=[];
    const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
    const roads=t.edges.filter(e=>!e.mw && !e.road.br && e.road.w>=6 && e.len>70 &&
      Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<260 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.995)
      .sort((a,b)=>Math.hypot(a.mx-621,a.mz+252.7,a.len-129.307)-Math.hypot(b.mx-621,b.mz+252.7,b.len-129.307));
    let road,c;
    function put(patrol,startS) {
      let seed=5;
      while(pedalTrapped(seed,0)) seed++;
      const e=road, now=t.now();
      const p=t._fixed({key:patrol?'0,0/-'+startS:'0,0/9',kind:'octavia',seed,t0:now,tEnd:now+120,vK:1,
        route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[],color:0x3260b9});
      p.police=+patrol;p.stops=null;
      t._nomTo(p,now);
      t._attach(p,now,t._nomPose(p,now));
      if(!p.car) return;
      p.car.speed=p.body.speed=patrol ? 13 : 0;
      return p.car;
    }
    for (road of roads) {
      if (t.kerbOf?.(road.road)===-road.offSign) continue;
      c=put(true,30);
      if(c) break;
    }
    if(!c) throw Error('No available lane among '+roads.length);
    console.log('[patrol] road',road.road.n,road.len,road.mx,road.mz);
    const startH=c.heading, fx=-Math.sin(startH),fz=-Math.cos(startH);
    const me=vehicles.add('octavia',c.x-fx*16,c.z-fz*16,c.heading,0x444444);
    me.y=c.y;me.speed=10;me.ignition='running';
    game.car=me;player.setInCar(me);
    let elapsed=0,phase='before',dt=0,step=0,idx=0;
    const drive=police.update.bind(police);
    const sample=()=>[c.x,c.y,c.z,c.heading,c.speed,c.steer];
    police.update=(d,ctx)=>{
      dt=d;elapsed+=d;
      const before=c.ai && sample();
      drive(d,ctx);
      if(before && c.pursuit) handoffs.push({before,after:sample()});
    };
    const render=WorldRenderer.prototype.render;
    function fire(zone) {
      const body=c.mesh.userData.carState.body,u=body.material.userData.glassU;
      const local=(x,y,z)=>body.localToWorld(new V(x,y,z));
      const seat=(x,y,z)=>local(x+Math.sign(u.uCabW.value.x)*u.uCabC.value.x,
        y+u.uCabC.value.y,z+u.uCabB.value.w);
      let eye,dir;
      if(zone==='miss') {
        eye=local(-3,1.5,-4);dir=local(-3,1.5,4).sub(eye).normalize();
      } else {
        const cars=fc.cars();
        const pairs=[];
        if(zone==='tyre') {
          for(const w of c.wheels) for(const dy of [.23,.25,.27,.19,-.22]) {
            const to=w.getWorldPosition(new V());to.y+=dy;
            pairs.push([local(w.position.x<0?-3:3,.55,w.position.z),to]);
          }
        } else if(zone==='body') pairs.push([local(-4,.65,0),local(0,.65,0)]);
        else for(const h of [.697,.72,.68,.74,.66,.76,.64,.59]) pairs.push([seat(0,.69,-2.62),seat(0,h,-.02)]);
        for(const [a,b] of pairs) {
          const d=b.sub(a).normalize();
          const hit=shotPath(fc.world,a,d,a,75,cars,fc.combat.targets).hit;
          if(hit && (zone==='head' ? hit.kind==='head' && hit.object.car===c : hit.part===zone && hit.object===c)) {
            eye=a;dir=d;break;
          }
        }
        if(!eye) throw Error('No '+zone+' ray after '+JSON.stringify(shots));
      }
      aim.position.copy(eye);aim.lookAt(eye.clone().add(dir));aim.updateMatrixWorld(true);
      const actor=Object.create(player);
      actor.pos={x:eye.x,z:eye.z};actor.y=eye.y-(actor._cit?.headTop??1.76)*.8;
      fc.arms.refillSlot(3);fc.arms.equip(3,false);
      fc.fire(actor,aim,0);fc.arms.equip(0,false);
      const h=fc.stats.last;
      shots.push({zone,hit:h?.part??h?.kind,damage:c.damage,flat:c.flatTyres,dead:!!c.driver?.dead});
      console.log('[patrol]',JSON.stringify(shots.at(-1)));
    }
    return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Timeout '+phase)),55000);
      WorldRenderer.prototype.render=function(frame) {
        try {
          if(__atc.graphicsApi!=='webgpu' || this.device!==deviceForGame()) throw Error('Renderer changed');
          camera.position.set(c.x-10*fx+4*fz,c.y+5,c.z-10*fz-4*fx);
          camera.lookAt(c.x,c.y+.8,c.z);camera.fov=36;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
          const r=render.call(this,frame);
          const {body,far}=c.mesh.userData.carState, lod=c.mesh.userData.lod.far_;
          const node=lod?far:body;
          const member=c.mesh.userData.members?.find(m=>m.node===node);
          let drawn=false;
          const collect=this.draws.opaque;
          if(member && !member.solo) {
            const pool=frame.scene.getObjectByName('carpool:'+member.spec.key);
            if(pool && collect.some(d=>d.material===pool.material)) for(let j=0;j<pool.count;j++){
              const a=pool.instanceMatrix.array, b=node.matrixWorld.elements;
              if(Math.hypot(a[16*j+12]-b[12],a[16*j+14]-b[14])<.01) drawn=true;
            }
          } else drawn=collect.some(d=>d.material===node.material);
          const live=vehicles.cars.has(c) && c.mesh.parent===frame.scene;
          const id=carId(c), copies=id && [...vehicles.cars].filter(v=>carId(v)===id).length;
          frames.push({phase,elapsed,dt,stars:wanted.stars(),id,copies,mesh:c.mesh.id,x:c.x,y:c.y,z:c.z,h:c.heading,
            distance:Math.hypot(me.x-c.x,me.z-c.z),parked:__atc.parked.includes(c),flat:c.flatTyres,
            delta:wrap(c.heading-startH),speed:c.speed,mode:c.pursuit?.mode,traffic:t.cars.has(c),
            police:police.cars.includes(c),live,drawn,lod,damage:c.damage,dead:!!c.driver?.dead,
            meshError:c.mesh.position.distanceTo(c)+Math.abs(wrap(c.mesh.rotation.y-c.heading))});
          const snap=label=>photos.push([label,this.canvas.toDataURL('image/jpeg',.9)]);
          if(phase==='before') {
            snap('00-start');wanted.add('rychlost');phase='star';elapsed=0;
          } else if(phase==='star') {
            if(elapsed>=[.1,.5,1,1.42][idx]) snap('0'+(++idx)+'-star');
            if(idx===4){wanted.clear();phase='release';step=0;}
          } else if(phase==='release') {
            if(step===1 && c.pursuit) c.pursuit.releaseAt=police._t;
            if(++step===5) {
              snap('05-deadline');
              police.reset();wanted.reset();
              c=put(true,8);
              if (!c) throw Error('No free lane behind suspect');
              wanted.add('rychlost');phase='tail';elapsed=0;
            }
          } else if(phase==='tail') {
            if(elapsed>1.8) {
              snap('05-tail');police.reset();wanted.reset();
              game.car=null;player.setInCar(null);__atc.parked.push(me);
              c=put(false,36) || put(false,30);
              if (!c) throw Error('No free lane for shooting test');
              phase='shot';step=-6;
              player.pos.x=c.x+3*fz;player.pos.z=c.z-3*fx;player.y=c.y;
            }
          } else if(phase==='witness') {
            if(step===3) {
              // Separate this incident from the previous gunfire cooldown.
              // The actual shot, witness test and wanted rules must trigger pursuit.
              fc.alertAt=0;
              fire('body');
            }
            if(++step===22) {
              snap('11-witness');
              WorldRenderer.prototype.render=render;
              clearTimeout(timer);
              resolve({frames,shots,photos,handoffs,gpu:this.label});
            }
          } else {
            if(step===0) snap('06-intact');
            if(step>=0 && step<7) fire(['miss','body','tyre','glass','glass','glass','head'][step]);
            if(step===8){snap('07-hit');vehicles.forceLod='far';}
            if(step===11){snap('08-lod');vehicles.forceLod=null;}
            if(step===15 && c.ai?.wreck) {c.ai.ghostT=121;c.ai.recoverUntil=0;t._ghostSweep(.3);}
            if(step===18) {
              snap('09-wreck');
              if(live) {
                t.steal(c);__atc.carjack.removeFallen(c);
                game.car=c;player.setInCar(c);
                window.exitTestCar();
                phase='exit';
              }
            }
            if((step===18 && !live) || step===48) {
              if(live) snap('10-exit');
              police.reset();wanted.reset();
              c=put(true,62);
              if(!c) throw Error('No free lane for a police witness');
              phase='witness';step=-1;elapsed=0;
            }
            step++;
          }
          return r;
        }catch(e){WorldRenderer.prototype.render=render;clearTimeout(timer);reject(e);throw e}
      };
    });
  });
  for(const [name,dataUrl] of data.photos) await writeFile(join(dir,name+'.jpg'),Buffer.from(dataUrl.split(',')[1],'base64'));
  delete data.photos;
  await writeFile(join(dir,'run.json'),JSON.stringify({device,errors,...data},null,2));
  const star=data.frames.filter(f=>f.phase==='star');
  console.log(data.gpu,star.length,'frames, peak turn (deg)',Math.max(...star.map(f=>Math.abs(f.delta)))*180/Math.PI,
    'missing',data.frames.filter(f=>!f.live || !f.drawn).map(f=>f.phase));
  assert.deepEqual(errors,[]);
  assert.ok(star.some(f=>f.stars===1 && f.police && !f.traffic));
  const tail=data.frames.filter(f=>f.phase==='tail');
  console.log('Tail',tail[0]?.distance,tail.at(-1)?.distance,'handoffs',data.handoffs);
  if(!baseline) {
    assert.ok(tail.at(-1).distance<tail[0].distance-4 && tail.at(-1).police);
    assert.equal(data.handoffs.length,3);
    for (const h of data.handoffs) assert.deepEqual(h.before,h.after);
    assert.ok(star.every(f=>Math.abs(f.delta)<.25 && f.id===data.frames[0].id));
    assert.ok(data.frames.every(f=>f.live && f.drawn && f.meshError<.001 && f.copies===1));
    const exit=data.frames.findLast(f=>f.phase==='exit'), shot=data.frames.find(f=>f.phase==='shot');
    assert.ok(exit.parked && exit.flat && exit.damage>=.1 && exit.mesh===shot.mesh && exit.id===shot.id);
    const witness=data.frames.filter(f=>f.phase==='witness');
    assert.ok(witness[0].traffic && !witness[0].stars && witness.at(-1).stars===1);
    assert.ok(witness.at(-1).police && witness.at(-1).damage>=.016);
    assert.ok(witness.every(f=>f.id===witness[0].id && f.mesh===witness[0].mesh));
  }
  assert.ok(data.shots.find(f=>f.zone==='head')?.dead);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
