// Compare the very same hit geometry in a single offline WebGPU game.
// Run with atc-heavy, PLAYWRIGHT_MODULE and an optional capture directory.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.argv[2], errors=[];
let server,browser,page;
try {
  if (dir) await mkdir(dir,{recursive:true});
  // Use the game's display-only canvas host. Only the WebGPU renderer
  // should acquire a 3D context, even during startup.
  const plugins=[{name:'hit-display',transform(code,id) {
    if (id.endsWith('/js/render-host.js')) return code+"\nbindNativeDisplay(document.createElement('canvas'));";
  }}];
  server=await createServer({plugins,server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:960}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,480));});
  page.on('console',m=>{
    if (/GPUValidation|WebGPU:|Invalid ShaderModule|error while parsing|GPUError/i.test(m.text())) {
      errors.push(m.text().slice(0,500));console.error(errors.at(-1));
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || u.startsWith(url+'local-assets/') || r.request().method()!=='GET') return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    const context=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args) {
      if (/webgl/i.test(type)) return null;
      return context.call(this,type,...args);
    };
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',v:2,graphicsApi:'webgpu',mouseLook:false,
      season:'summer',weather:'clear',traffic:0,peds:0,police:0,volume:0,showFps:false,resScale:1,chatter:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:621,z:-252.7,heading:Math.PI},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() &&
    __atc.game.mode==='play' && __atc.police && __atc.peds && __atc.world.ready(__atc.player.pos),null,{timeout:150000});
  const device=await page.evaluate(async()=>{
    const d=deviceForGame();
    if (!(d instanceof GPUDevice) || d.adapterInfo.isFallbackAdapter ||
        __atc.graphicsApi!=='webgpu' || __atc.net) throw Error('Offline hardware WebGPU required');
    await d.queue.onSubmittedWorkDone();
    return {api:__atc.graphicsApi,vendor:d.adapterInfo.vendor,chip:d.adapterInfo.architecture,
      fallback:d.adapterInfo.isFallbackAdapter};
  });
  console.log(device);
  assert.ok(device.vendor && !/swiftshader|software|llvmpipe/i.test(JSON.stringify(device)));
  const {photos,rows,geometry}=await page.evaluate(async capture=>{
    const T=await import('/libs/three.module.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {STRIDE}=await import('/js/webgpu/scene.js');
    const {makeCitizen}=await import('/js/citizen.js');
    const {takeShot}=await import('/js/player-hit/feedback.js');
    const clock=await import('/js/worldclock.js');
    const {scene,player,camera,police,fightFx,peds,vitals,traffic}=__atc;
    const feedback=police.gunfire.feedback, {x,y,z}=player.mesh.position;
    const npc=makeCitizen({uid:'hit-lighting',archetype:'m30'},{faceDetail:true});
    scene.add(npc.group);
    npc.group.position.set(x+1.32,y,z);
    npc.group.rotation.y=Math.PI;
    npc.group.scale.copy(player.mesh.scale);
    npc.pose();
    // Let the game resolve both close-up meshes before projecting marks.
    for(let i=0;i<8;i++) await new Promise(requestAnimationFrame);
    const target=cit=>{
      const j=cit.joints();
      return j.chest.clone().lerp(j.hips,.35).add(new T.Vector3(0,0,.14));
    };
    const pivot=new T.Vector3(x+.66,y+.98,z);
    const patrol=traffic.spawnPatrol(pivot.x,z+5.9,0);
    const shot=target(player._cit), other=target(npc);
    const source=shot.clone().add(new T.Vector3(-3,0,4));
    const direction=new T.Vector3(-.6,0,-.8);
    const oldRandom=Math.random;
    let seed=3412;
    Math.random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
    try {
      takeShot(vitals,27,feedback,'police',source,shot);
      fightFx.blood(other.x,other.y,other.z,direction.x,direction.z,1,
        {object:{cit:npc},point:other,direction,kind:'body'});
      peds.bloodAt(x+.65,z+.26,.25);
    } finally { Math.random=oldRandom; }
    // Hold one instant of the ballistic paths. All modes project identical centres.
    const savePlayer=feedback.update, saveNPC=fightFx.update;
    feedback.update(.147,camera);
    fightFx.update(.147,camera);
    feedback.update=fightFx.update=()=>{};
    peds._bloodStep(2);
    const floor=peds._blood.at(-1), stain=player.mesh.getObjectByName('bullet-stain');
    const objects={player:scene.getObjectByName('Player hit drops'),npc:scene.getObjectByName('Fight hit drops'),
      fabric:stain,ground:floor.discs[0]};
    for (const [k,obj] of Object.entries(objects)) if(!obj?.visible) throw Error('Missing '+k);
    const geometry=Object.fromEntries(Object.entries(objects).map(([k,o])=>[k,{
      vertices:o.geometry.attributes.position.count,count:o.count??1,roughness:o.material.roughness}]));
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    const rows=[],photos=[],modes=['day','dark','headlights','street','red','blue','dark-again'];
    const render=WorldRenderer.prototype.render;
    let index=0, step=-6;
    clock.overrideSky(.52); clock.overrideTod(.52);
    return new Promise((resolve,reject)=>{
      function restore() {
        WorldRenderer.prototype.render=render;
        feedback.update=savePlayer;
        fightFx.update=saveNPC;
        clearTimeout(timer);
      }
      const timer=setTimeout(()=>{restore();reject(Error('Missing frames '+index+'/'+step));},75000);
      WorldRenderer.prototype.render=function(frame) {
        try {
          if (__atc.graphicsApi!=='webgpu' || this.device!==deviceForGame()) throw Error('WebGPU changed');
          const mode=modes[index], lp=frame.lightPools;
          camera.position.set(pivot.x,y+1.44,z+3.26);
          camera.lookAt(pivot);
          camera.fov=38;
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld(true);
          frame.blur=frame.flare=0;
          frame.renderer.toneMappingExposure=frame.sky.exposure;
          const beacon=mode==='red'||mode==='blue';
          traffic.setSiren(patrol,beacon,0);
          if (beacon) traffic._tickSirens(mode==='red' ? .02 : .26);
          if (mode!=='street') lp.pools.visible=lp.glows.visible=false;
          lp.beams.visible=mode==='headlights';
          if (lp.beams.visible) {
            lp.beams.count=lp._beam(0,patrol,camera.position.x,camera.position.z,frame.world);
            lp.beams.instanceMatrix.needsUpdate=true;
          }
          const ret=render.call(this,frame);
          if (++step<1) return ret;
          const {width:w,height:h}=this.canvas;
          ctx.canvas.width=w; ctx.canvas.height=h;
          ctx.drawImage(this.canvas,0,0);
          const pixels=ctx.getImageData(0,0,w,h).data;
          function sample(at, radius) {
            const p=at.clone().project(camera), u=Math.floor((1+p.x)*w/2), v=Math.floor((1-p.y)*h/2);
            const rgb=[0,0,0];
            for(let i=u-radius;i<=u+radius;i++) for(let j=v-radius;j<=v+radius;j++) {
              for(let c=0;c<3;c++) rgb[c]+=pixels[4*(j*w+i)+c];
            }
            return {u,v,rgb:rgb.map(k=>Math.round(k/(radius*2+1)**2))};
          }
          const samples={};
          for(const [key,obj] of Object.entries(objects)) {
            const draw=[...this.draws.opaque,...this.draws.blended].find(d=>d.material===obj.material);
            if(!draw) throw Error('No draw for '+key);
            const k=draw.first*STRIDE, a=this.draws.instances;
            if(a[k+27]!==0 || a[k+39]!==1 || a.slice(k+20,k+24).some(Boolean))
              throw Error('Expected lit material with no emission for '+key);
            if(obj.isInstancedMesh) {
              samples[key]=Array.from({length:obj.count},(_,i)=>
                sample(new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(obj.instanceMatrix.array,i*16)),1));
            } else samples[key]=[sample(key==='ground'?obj.getWorldPosition(new T.Vector3()):shot,3)];
          }
          rows.push({mode,night:frame.sky.nightK,exposure:frame.sky.exposure,bank:patrol._cop.st,
            lamps:lp.pools.visible?lp.count:0,beams:lp.beams.visible?lp.beams.count:0,w,h,samples});
          if(capture) photos.push([mode,ctx.canvas.toDataURL('image/png').split(',')[1]]);
          if(++index===modes.length) {
            restore();
            resolve({photos,rows,geometry});
          } else {
            step=-4;
            clock.overrideSky(.006); clock.overrideTod(.006);
          }
          return ret;
        } catch(e) { restore(); reject(e); }
      };
    });
  },!!dir);
  const clear=()=>page.waitForFunction(()=>!__atc.scene.getObjectByName('Player hit drops').visible &&
    !__atc.fightFx.live && !__atc.scene.getObjectByName('Fight hit drops').visible,null,{timeout:10000});
  await clear();
  // Exercise an actual police shot through the normal game loop as well.
  const shot=await page.evaluate(async()=>{
    const {police,player,scene,vitals}=__atc, {x,y,z}=player.mesh.position;
    const gun=police.gunfire, rnd=gun.rnd, before=vitals.hp();
    let result;
    try {
      gun.rnd=()=>.25;
      result=gun.shoot(x,y+1.4,z+3,{foot:true,x,y,z},false);
    } finally { gun.rnd=rnd; }
    const mesh=scene.getObjectByName('Player hit drops');
    for(let i=0;i<6 && !mesh.visible;i++) await new Promise(requestAnimationFrame);
    if (__atc.graphicsApi!=='webgpu' || !deviceForGame()) throw Error('WebGPU changed');
    return {result,loss:before-vitals.hp(),count:mesh.count};
  });
  await clear();
  for (const row of rows) {
    // Use the median so that individual flecks behind a sleeve or the torso
    // cannot determine the result. Average 3x3 pixels around each centre.
    row.medianRed=Object.fromEntries(Object.entries(row.samples).map(([key,v])=>{
      const reds=v.map(a=>a.rgb[0]).sort((a,b)=>a-b);
      return [key,(reds[(reds.length-1)>>1]+reds[reds.length>>1])/2];
    }));
  }
  if(dir) {
    for(const [mode,data] of photos) await writeFile(join(dir,mode+'.png'),Buffer.from(data,'base64'));
    await writeFile(join(dir,'webgpu.json'),JSON.stringify({device,geometry,shot,errors,rows},null,2));
  }
  console.log(geometry,shot);
  for(const row of rows) {
    console.log(row.mode,row.night,row.lamps,row.beams,row.bank,row.medianRed);
    assert.equal(row.night>.9,row.mode!=='day');
  }
  const [day,dark,beams,street,red,blue,off]=rows;
  assert.ok(beams.beams===1 && street.lamps>0 && red.bank===1 && blue.bank===2);
  for (const key of ['player','npc','fabric','ground']) {
    const base=dark.medianRed[key];
    assert.ok(base<25 && Math.abs(off.medianRed[key]-base)<6,key+' should darken again');
    assert.ok(day.medianRed[key]>base+12 && beams.medianRed[key]>base+10,key+' reacts to light');
  }
  for (const key of ['player','npc']) {
    assert.ok(day.medianRed[key]<145 && street.medianRed[key]>dark.medianRed[key]+2,key+' street light');
    assert.ok(red.medianRed[key]>blue.medianRed[key]+3,key+' beacon colour');
  }
  const ground=day.samples.ground[0].rgb;
  assert.ok(ground[0]>ground[1]+15 && ground[0]<180,'visible mark above the crossing');
  assert.ok(shot.result==='foot' && shot.loss>0 && shot.count>0);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
