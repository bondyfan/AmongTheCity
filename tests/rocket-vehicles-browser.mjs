// One isolated WebGPU scene driven by the city's own launcher and vehicle code.
// Run with atc-heavy, Node capped at 4096 MB, and an output directory.
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
const out=process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !out) throw Error('Run through atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(out,{recursive:true});
let server,browser,page;
const report={errors:[],frames:[]};
try {
  server=await createServer({server:{host:'127.0.0.1',port:5537,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const base=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1088,height:612},serviceWorkers:'block'});
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') report.errors.push(m.text());});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.route('**/rocket-vehicles',r=>r.fulfill({contentType:'text/html',body:
    '<!doctype html><body style="margin:0;overflow:hidden"><div id="hud" hidden><div id="controls-hint"></div></div></body>'}));
  await page.goto(base+'rocket-vehicles');
  report.gpu=await page.evaluate(async()=>{
    const T=await import('/libs/three.module.js');
    const {openRenderer}=await import('/js/webgpu/renderer.js');
    const gpu=await openRenderer(reason=>console.error(reason.message));
    document.body.append(gpu.canvas);
    const check=()=>{
      const ctx=gpu.canvas.getContext('webgpu');
      if (!(ctx instanceof GPUCanvasContext) || !(gpu.device instanceof GPUDevice) ||
          ctx!==gpu.context || ctx.getConfiguration().device!==gpu.device) throw Error('Inactive WebGPU');
      return {api:'WebGPU',device:gpu.label,format:ctx.getConfiguration().format};
    };
    check();
    const {matchFrame}=await import('/js/anti-strike/match-gpu.js');
    const {Vehicles,driveStep}=await import('/js/vehicles.js');
    const {Helicopter}=await import('/js/helicopter.js');
    const {FootCombat}=await import('/js/foot-combat.js');
    const {Weapons}=await import('/js/weapons.js');
    const {WorldRepairs}=await import('/js/world-repairs.js');
    const {PublicCarRepairs}=await import('/js/public-car-repairs.js');
    const {RocketWrecks}=await import('/js/rocket-wrecks.js');
    const {rocketTargets}=await import('/js/rocket-impact.js');
    const {Debris,Dust}=await import('/js/destructible.js');
    const {CityWorld}=await import('/js/city.js');
    const {initAudio,setListener,audioGraph}=await import('/js/audio.js');
    initAudio();
    let fireSounds=0;
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer?.sampleRate===24000 && this.buffer.duration===4) fireSounds++;
      return start.apply(this,args);
    };
    let run;
    window.startTest=mode=>{
      run?.close();
      fireSounds=0;
      const rolling=mode==='drive', flying=mode==='flight', air=flying||mode==='pad';
      let ms=Date.now(), hitTime=0, shots=0;
      const scene=new T.Scene(), camera=new T.PerspectiveCamera(42,innerWidth/innerHeight,.05,480);
      const sun=new T.DirectionalLight(0xffeddb,2.6), hemi=new T.HemisphereLight(0xcce3ff,0xd4c2b9,1.35);
      sun.position.set(-25,40,9);
      sun.target.position.set(6,0,-18);
      sun.castShadow=true;
      sun.shadow.mapSize.set(1024,1024);
      Object.assign(sun.shadow.camera,{left:-25,right:25,top:25,bottom:-25,near:.1,far:150});
      sun.shadow.camera.updateProjectionMatrix();
      scene.add(sun,sun.target,hemi);
      scene.fog=new T.Fog(0xc9d9e3,44,138);
      const frame=matchFrame(scene,camera,{sun,hemi});
      frame.sky.sunDir.subVectors(sun.position,sun.target.position).normalize();
      Object.assign(frame.renderer.domElement,{width:innerWidth,height:innerHeight});
      function box(x,y,z,w,h,d,color) {
        const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
        mesh.position.set(x,y,z); mesh.receiveShadow=true; mesh.castShadow=h>1;
        scene.add(mesh);
      }
      box(0,-.12,-20,300,.24,270,0x64676c);
      for(let j=-15;j<=16;j++) {
        box(j*5,.004,-23,3,.008,.13,0xe4c359);
        box(j*5,.003,-15,.065,.006,5,0xf2eed9);
        box(j*5,-.001,-20,.012,.008,35,0x333333);
        box(j*5,4,-49,4.98,8,7,0x88939c);
        box(j*5,4,-45.45,3.8,1.8,.12,0x293f4d);
        box(j*5,7.88,-45.4,5,.34,.22,0xcacdd3);
      }
      const debris=new Debris(scene),dust=new Dust(scene);
      const world={scene,repairs:new WorldRepairs(()=>ms),interiors:{dust,debris},
        heightAt:()=>0,surfaceY:()=>({y:0,road:true}),collide:()=>false,crashDebris:CityWorld.prototype.crashDebris,
        applyHit(h){h.id='fixture'+ ++shots;hitTime=ms;}};
      const vehicles=new Vehicles(scene),game={},player={pos:{x:0,z:0},y:0,heading:0,speed:0};
      world.carRepairs=new PublicCarRepairs(world.repairs,vehicles);
      const h=air?new Helicopter(scene,flying?-1.8:0,-18,Math.PI/2,world):null;
      const c=h??vehicles.add('octavia',0,-18,Math.PI/2,0xdf342a);
      if (!h) c.parkIdx=0;
      const occupant={...player};
      if (rolling) {
        Object.assign(c,{speed:10,x:2.5,ignition:'running'});
        game.car=occupant.inCar=c;
      }
      if (flying) Object.assign(h,{airborne:true,vx:7,rotorSpeed:62,y:12});
      const helis=h?[h]:[];
      const cars=()=>rocketTargets(h||game.car?[]:[c],game,helis,[]);
      const wrecks=new RocketWrecks({scene,camera,world,vehicles,player:occupant,game,helis,fighters:[],climate:frame.climate,
        release:()=>{game.car=occupant.inCar=null;}});
      const gun=new Weapons(scene,world,{wrecks,dust,damage:v=>world.carRepairs.hit(v)});
      const foot=new FootCombat({world,scene,cars,combat:{targets:[],now:1},report(){}});
      foot.launch=(o,d)=>gun.launch(o,d);
      const input={mouse:{right:true},attackHeld:false,cancelCombat(){}};
      const slot=8;
      const sight=new T.PerspectiveCamera();
      sight.position.set(.56,1.79,1.3);
      sight.lookAt(0,c.y+(air?1.13:1),-18);
      const step=dt=>{
        ms+=dt*1000;
        h?.update(dt,{},world);
        if (game.car) driveStep(c,{},dt,world);
        vehicles.update(dt);
        gun.update(dt,{cars:cars()});
        wrecks.update(dt);
        dust.update(dt);
        debris.update(dt);
      };
      step(.001);
      run={
        close:()=>wrecks.dispose(),
        shoot(){
          const a=foot.arms;
          a.sandbox=true;a.restore([]);
          a.equip(a.selectGroup(slot),false);
          foot.update(.25,player,sight,input,true,false);
          input.attackHeld=true;
          foot.update(.016,player,sight,input,true,true);
          if(gun.live.length!==1||a.ammo.rounds!==0)throw Error('Missing R-1 projectile');
          for(let i=0;i<120 && !hitTime;i++) step(1/60);
          if(!c.rocketWreck || shots!==1)throw Error('Miss: '+mode+' '+JSON.stringify([shots,c.x,c.y,c.z,c.damage]));
        },
        async render(age){
          check();
          if(age>=0 && !hitTime)this.shoot();
          if(age>=0) {
            if (age>10) ms=hitTime+(age-9)*1000;
            while(ms<hitTime+age*1000-.01)step(Math.min(.05,(hitTime+age*1000-ms)/1000));
          }
          if (age===-2) {
            world.repairs.tick({x:3000,z:3000});
            ms+=301000;
            world.repairs.tick({x:3000,z:3000});
            step(.02);
          }
          const wide=age>=0 && age<.5;
          const range=wide?17:air?11:8;
          camera.position.set(c.x-range*(flying && c.airborne ? -.63 : .45),c.y+range*.34,c.z+range*.9);
          camera.lookAt(c.x,c.y+(air?1.45:1.13),c.z);
          setListener(camera.position.x,camera.position.z,0,-1);
          frame.renderer.shadowMap.needsUpdate=true;
          gpu.device.pushErrorScope('validation');
          gpu.render(frame);
          const validation=await gpu.device.popErrorScope();
          if(validation)throw Error(validation.message);
          await gpu.device.queue.onSubmittedWorkDone();
          const light=scene.userData.vehicleFireLights?.[0];
          const flame=scene.getObjectByName('Vehicle fire');
          return {mode,age,shots,damage:c.damage??0,x:c.x,y:c.y,z:c.z,speed:c.speed,airborne:c.airborne,fireSounds,
            rotor:c.rotorSpeed,impact:c.wreckImpact,flame:flame?.position.toArray(),light:light?.power??0,
            smoke:scene.getObjectByName('Fire smoke and steam')?.geometry.instanceCount??0,
            debris:debris.list.length,wrongDevice:check().device!==gpu.label,audio:audioGraph()?.ctx.state};
        },
      };
    };
    window.renderTest=age=>run.render(age);
    window.shutdown=()=>{run?.close();gpu.dispose();};
    return check();
  });
  console.log(report.gpu);
  for(const mode of ['car','flight','pad','drive']) {
    await page.evaluate(mode=>window.startTest(mode),mode);
    for(const age of (mode==='pad'?[-1,.12,4]:mode==='flight'?[-1,.12,1,2,6,34,58,-2]:[-1,.12,1,6,34,58,-2])) {
      const row=await page.evaluate(age=>window.renderTest(age),age);
      report.frames.push(row);
      console.log(JSON.stringify(row));
      assert.ok(!row.wrongDevice);
      assert.equal(row.damage>=1,age>=0);
      if([1,4,6].includes(age)) {
        assert.ok(row.flame && row.smoke>0 && row.light>0);
        assert.ok(Math.hypot(row.flame[0]-row.x,row.flame[2]-row.z)<2.1);
      }
      if(age>=34 || age<0) assert.ok(!row.flame && !row.light);
      if(age>=58 || age<0) assert.equal(row.smoke,0);
      if(mode==='flight' && age===6) assert.ok(!row.airborne && row.impact>8);
      if(mode==='drive' && age===6) assert.ok(row.speed===0 && row.x<-.5);
      if(age===6) assert.ok(row.fireSounds>0 && row.audio==='running');
      await page.screenshot({path:join(out,mode+'-'+(age===-1?'before':age===-2?'repaired':age+'s')+'.jpg'),quality:91});
    }
  }
  await page.evaluate(()=>window.shutdown());
  assert.deepEqual(report.errors,[]);
} finally {
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
