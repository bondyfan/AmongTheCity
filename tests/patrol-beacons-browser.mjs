// One offline guest in Pardubice. Run with atc-heavy, PLAYWRIGHT_MODULE
// and an optional capture directory. The wall is a neutral test receiver.
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.argv[2],sequence=process.argv[3],errors=[];
let server,browser,page;
try {
  if (dir) await mkdir(dir,{recursive:true});
  if (sequence) await mkdir(sequence,{recursive:true});
  // Use the game's display-only canvas host. Only the WebGPU renderer
  // should acquire a 3D context, even during startup.
  const plugins=[{name:'beacon-display',transform(code,id) {
    if (id.endsWith('/js/render-host.js')) return code+"\nbindNativeDisplay(document.createElement('canvas'));";
  }}];
  server=await createServer({plugins,server:{host:'127.0.0.1',port:54939,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1088,height:612}});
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
      season:'summer',weather:'clear',traffic:0,peds:0,volume:0,showFps:false,resScale:1,chatter:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:611,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() &&
    __atc.game.mode==='play' && __atc.traffic && __atc.world.ready(__atc.player.pos),null,{timeout:150000});
  const device=await page.evaluate(async()=>{
    const d=deviceForGame();
    if (!(d instanceof GPUDevice) || __atc.graphicsApi!=='webgpu' || __atc.net) throw Error('Offline WebGPU required');
    await d.queue.onSubmittedWorkDone();
    return {api:__atc.graphicsApi,vendor:d.adapterInfo.vendor,chip:d.adapterInfo.architecture};
  });
  console.log(device);
  const {photos,frames,...result}=await page.evaluate(async ([capture,sequence])=>{
    const T=await import('/libs/three.module.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const clock=await import('/js/worldclock.js');
    const {traffic,vehicles,player}=__atc;
    const edge=traffic.edges.filter(e=>!e.mw && !e.road.br && e.road.w>=6 && e.len>70 &&
      Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<260 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.995)
      .sort((a,b)=>Math.hypot(a.mx-621,a.mz+252.7,a.len-129.307)-Math.hypot(b.mx-621,b.mz+252.7,b.len-129.307))[0];
    const h=Math.atan2(edge.b.x-edge.a.x,edge.b.z-edge.a.z);
    const origin=new T.Vector3(edge.mx,0,edge.mz);
    const pw=(x,y,z)=>new T.Vector3(x,y,z).applyAxisAngle(new T.Vector3(0,1,0),h).add(origin);
    const c=traffic.spawnPatrol(origin.x,origin.z,h);
    origin.y=c.y;
    const right=pw(2.84,0,1.05);
    vehicles.add('octavia',right.x,right.z,h,0xcacdd2,0);
    const wall=new T.Mesh(new T.BoxGeometry(.2,3.8,10),new T.MeshStandardMaterial({color:0xb8b3a8,roughness:.9}));
    wall.position.copy(pw(-3.55,1.7,-.6));wall.rotation.y=h;wall.receiveShadow=true;
    vehicles.scene.add(wall);
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    const rows=[],photos=[],frames=[];
    const modes=['day','night','wet'],stages=[['red',.02],['gap',.09],['echo',.13],['blue',.26],['off',null]];
    const render=WorldRenderer.prototype.render;
    let mode=0,step=-6;
    let base=Math.ceil(traffic.now()/.48)*.48;
    let time=base;
    traffic.clock=()=>time;
    traffic.setSiren(c,true,0);
    clock.overrideSky(.52);clock.overrideTod(.52);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Missing frames '+mode+'/'+step)),90000);
      WorldRenderer.prototype.render=function(frame) {
        try {
          if (__atc.graphicsApi!=='webgpu' || this.device!==deviceForGame()) throw Error('WebGPU changed');
          const {camera}=frame,sky=modes[mode],wet=sky==='wet';
          camera.position.copy(pw(-2.87,1.74,7.85));
          camera.lookAt(pw(.15,.83,0));camera.fov=43;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
          frame.climate.wet=+wet;
          frame.climate.rain=0;
          frame.renderer.toneMappingExposure=frame.sky.exposure;
          frame.blur=frame.flare=0;
          const ret=render.call(this,frame);
          if (step>=stages.length) {
            frames.push(this.canvas.toDataURL('image/jpeg',.97).split(',')[1]);
          } else if (step>=0) {
            const tag=stages[step][0],bar=c._cop;
            const lights=[];
            for (let k=0;k<this.frame[47];k++) {
              const i=80+12*k;
              if (this.frame[i+7]===3) lights.push([...this.frame.slice(i,i+12)]);
            }
            const anchor=bar.st && (bar.st===1?bar.l:bar.r).getWorldPosition(new T.Vector3()).sub(camera.position);
            const error=anchor && lights.length ? anchor.distanceTo(new T.Vector3().fromArray(lights[0])) : null;
            const {width:w,height:h}=this.canvas;
            ctx.canvas.width=w;ctx.canvas.height=h;ctx.drawImage(this.canvas,0,0);
            function mean(p,r) {
              p.project(camera);
              const x=Math.round((p.x+1)*w/2),y=Math.round((1-p.y)*h/2);
              const data=ctx.getImageData(x-r,y-r,2*r,2*r).data;
              const channels=[0,0,0];
              for (let k=0;k<data.length;k+=4) for (let j=0;j<3;j++) channels[j]+=data[k+j];
              return {x,y,r,rgb:channels.map(v=>+(v*4/data.length).toFixed(2))};
            }
            const samples={wall:mean(pw(-3.44,1.46,1.8),18),road:mean(pw(-1.64,.01,2.7),15),
              car:mean(pw(1.95,.79,2),9),
              redTrail:mean(pw(-1.65,.01,4.2),16),blueTrail:mean(pw(-1.29,.01,4.2),16)};
            rows.push({sky,tag,night:frame.sky.nightK,wet:this.frame[61],bank:bar.st,power:bar.power,
              error,lights,samples});
            if (capture && tag!=='echo') photos.push([sky+'-'+tag,ctx.canvas.toDataURL('image/png').split(',')[1]]);
          }
          // Optional 25 fps trace with the measurement wall removed.
          const extra=sequence && sky!=='night' ? 60 : 0;
          if (++step===stages.length+extra) {
            if (++mode===modes.length) {
              WorldRenderer.prototype.render=render;
              clearTimeout(timer);
              resolve({rows,photos,frames,road:edge.road.n,origin:origin.toArray(),width:edge.road.w});
              return ret;
            }
            wall.visible=true;
            step=-5;base+=.48+(extra/25);time=base;
            clock.overrideSky(.006);clock.overrideTod(.006);
            traffic.setSiren(c,true,0);
          }
          if (step>=stages.length) {
            const tick=step-stages.length;
            wall.visible=false;
            time=base+.48+tick/25;
            if (tick===6 || tick===54) traffic.setSiren(c,tick===6,0);
          } else if (step>=0) {
            const t=stages[step][1];
            if (t==null) traffic.setSiren(c,false);
            else time=base+t;
          }
          return ret;
        } catch(e) { WorldRenderer.prototype.render=render;clearTimeout(timer);reject(e); }
      };
    });
  },[!!dir,!!sequence]);
  for (const [i,jpeg] of frames.entries())
    await writeFile(join(sequence,String(i).padStart(3,'0')+'.jpg'),Buffer.from(jpeg,'base64'));
  if (dir) {
    for (const [label,png] of photos) await writeFile(join(dir,label+'.png'),Buffer.from(png,'base64'));
    await writeFile(join(dir,'webgpu.json'),JSON.stringify({device,errors,...result},null,2));
  }
  console.log(result.road,result.origin,result.width);
  for (const r of result.rows) {
    console.log(r.sky,r.tag,r.night,r.bank,r.power,r.lights.length,...Object.values(r.samples).map(a=>a.rgb));
    assert.equal(r.bank,({red:1,gap:0,echo:1,blue:2,off:0})[r.tag]);
    assert.equal(r.lights.length,+!!r.bank);
    assert.equal(r.wet,+(r.sky==='wet'));
    assert.equal(r.night>.9,r.sky!=='day');
    if (r.bank) assert.ok(r.error<.00001);
  }
  for (const mode of ['day','night','wet']) {
    const [red,gap,echo,blue,off]=result.rows.filter(r=>r.sky===mode).map(r=>r.samples);
    for (const surface of ['wall','road','car']) {
      const delta=(frame,channel)=>frame[surface].rgb[channel]-off[surface].rgb[channel];
      const change=surface==='road' ? 1 : 8;
      assert.ok(delta(red,0)>change && delta(blue,2)>change,mode+' '+surface);
      assert.ok(Math.abs(delta(gap,0))<3 && Math.abs(delta(gap,2))<3,mode+' gap '+surface);
      if (surface!=='road') assert.ok(delta(red,0)>delta(echo,0) && delta(echo,0)>5);
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
