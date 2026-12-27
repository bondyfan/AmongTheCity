// Run through atc-heavy with PLAYWRIGHT_MODULE and an output directory.
// The only substitute is a loopback connection at createHall's network boundary.
import {createServer} from 'vite';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2], before=process.argv[3]==='before';
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
mkdirSync(dir,{recursive:true});
const log={errors:[],shots:[]};
const wait=(fn,arg,timeout=20000)=>page.waitForFunction(fn,arg,{timeout});
const frames=async n=>wait(end=>probe.frames>=end,n+await page.evaluate(()=>probe.frames));
async function shot(name,position,target){
  await page.evaluate(({position,target})=>{Object.assign(probe,{position,target});},{position,target});
  await frames(8);
  const state=await page.evaluate(()=>{
    const {graphicsApi,world,antiStrike,scene,player}=__atc,{x,y,z}=probe.hall;
    if (graphicsApi!=='webgpu' || probe.renderer.device!==activeDevice || activeDevice!==document.getElementById('atc-webgpu').getContext('webgpu').getConfiguration().device) throw Error('GPU lost');
    const grass=[];
    scene.traverseVisible(o=>{
      if(!o.isInstancedMesh||!o.material?.userData?.grassFade)return;
      const m=o.instanceMatrix.array;
      let roots=0,above=0;
      for(let i=0;i<o.count;i++){
        const j=16*i;
        if(Math.abs(m[j+12]-x)>13.7||m[j+14]-z<130||m[j+14]-z>146)continue;
        roots++;
        if(m[j+13]+m[j+5]>y)above++;
      }
      grass.push({count:o.count,roots,above});
    });
    const body=player._cit?.parts.cluster;
    const skin={};
    if(body?.isSkinnedMesh && probe.readVertex) {
      const prop=player._cit.parts.handL.getObjectByName('Herní kapsle');
      const center=prop?.getWorldPosition(player.mesh.position.clone());
      const a=body.geometry.attributes,pt=player.mesh.position.clone();
      let sole=Infinity,grip=Infinity;
      for(let i=0;i<a.position.count;i++){
        probe.readVertex(a,body.skeleton.boneMatrices,i,pt).applyMatrix4(body.matrixWorld);
        sole=Math.min(sole,pt.y);
        if(center)grip=Math.min(grip,pt.distanceTo(center));
      }
      skin.sole=sole-player.y;
      if(center)skin.grip=grip;
    }
    return {api:graphicsApi,grass,skin,y,feet:player.y,ground:world.terrain.heightAt(x,z+138),
      floor:antiStrike.floor(x,z+138,y+.5),phase:antiStrike.tickets?.phase,opening:antiStrike.opening};
  });
  log.shots.push({name,...state});console.log(name,state);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:30000});
  return state;
}
try{
  server=await createServer({server:{host:'127.0.0.1',port:54972,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'test-hall-transport',transform(src,id){
      if(!before && id.endsWith('/js/anti-strike/hall.js'))return src.replace(/getNet\(\)/g,'(window.probe?.net || getNet())');
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:800},deviceScaleFactor:1});
  page.setDefaultTimeout(18000);
  page.on('pageerror',e=>{log.errors.push(e.message);console.error(e.message.slice(0,200));});
  page.on('console',m=>{if(/GPUValidation|shader error|WebGPU:/.test(m.text()))log.errors.push(m.text().slice(0,180));});
  await page.routeWebSocket(u=>u.host!==new URL(url).host,ws=>ws.close());
  await page.route('**/*',async r=>{
    const req=r.request(),u=req.url();
    if(u.startsWith(url+'account/'))return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/'))return r.fulfill({json:{top:[],best:null}});
    if(!u.startsWith(url)||!['GET','HEAD'].includes(req.method()))return r.abort();
    if(u.includes('anti_strike_foyer.mp3'))log.greetingRequested=true;
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'high',resScale:1,v:2,graphicsApi:'webgpu',
      volume:.6,season:'summer',weather:'clear',mouseLook:false,chatter:true,chatVoice:true}));
    window.voicePlays=0;
    const play=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(Math.abs(this.buffer?.duration-4)<.002 && this.buffer?.numberOfChannels===1)window.voicePlays++;
      return play.apply(this,args);
    };
    const config=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      config.call(this,opts);
      if(this.canvas.id==='atc-webgpu') window.activeDevice=opts.device;
    };
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:-49340,z:-11228,heading:0},carry:{devPlace:'Polabská',live:{name:'Host',choice:{
        mode:'single',freeroam:true,realistic:true,start:null}}}}));
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' && window.activeDevice &&
    __atc.world.ready(__atc.player.pos) && __atc.antiStrike?.building,null,150000);
  await page.keyboard.press('Shift');
  await page.evaluate(async()=>{const c=await import('/js/worldclock.js');c.overrideTod(.60);c.overrideSky(.60);});
  log.gpu=await page.evaluate(()=>{
    if(!(window.activeDevice instanceof GPUDevice))throw Error('Missing GPU');
    const {vendor,architecture,description}=activeDevice.adapterInfo;
    return {vendor,architecture,description,api:__atc.graphicsApi};
  });
  console.log(log.gpu);
  await page.evaluate(async before=>{
    const {HALL:hall}=await import('/js/anti-strike/hall-site.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {world,camera,player}=__atc,{x,y,z}=hall;
    const p=window.probe={frames:0,hall,move(u,v){
      Object.assign(player.pos,{x:x+u,z:z+v});Object.assign(player,{y,vy:0,grounded:true,heading:0,speed:0});
    }};
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame){
      p.renderer=this;
      if(p.position){
        const [u,h,v]=p.position,[a,b,c]=p.target;
        camera.position.set(x+u,y+h,z+v);camera.lookAt(x+a,y+b,z+c);camera.updateMatrixWorld(true);
      }
      p.frames++;return render.call(this,frame);
    };
    world.terrain.ensure(x,z,500);
    await world.city.ensureTiles?.(x,z);
    if(!before){
      p.readVertex=(await import('/js/characters/sole.js')).readVertex;
      const {Tickets}=await import('/js/anti-strike/hall-tickets.js');
      const other=p.other={x:x-4,y,z:z+137.5,joined:2};
      const peer={uid:'guest',online:true,net:{joined:2,sendEvent(e){
        queueMicrotask(()=>__atc.antiStrike.receive({...e,from:'guest'}));
      }},remotes:new Map([['alpha',{get lastSeen(){return performance.now();},get state(){return {...player.pos,y:player.y,joined:1};}}]])};
      p.net={uid:'alpha',online:true,net:{joined:1,sendEvent(e){
        if(e.type==='anti-hall')queueMicrotask(()=>p.partner.receive({...e,from:'alpha'}));
      }},remotes:new Map([['guest',{state:other,name:'Host',get lastSeen(){return performance.now();}}]])};
      p.partner=new Tickets({net:peer,player:{pos:other,y},bank:{canPay:()=>true,pay:()=>true,earn(){}},
        onEnter:s=>{p.entered=s;return true;}});
      setInterval(()=>p.partner.update(),32);
      const update=player.update;
      player.update=function(dt,args){
        if(p.destination) {
          const [u,v]=p.destination,dx=x+u-this.pos.x,dz=z+v-this.pos.z,d=Math.hypot(dx,dz);
          if(d<.24){p.destination=null;this.speed=0;}
          else args={...args,camYaw:0,input:{keys:new Set(),moveX:dx/Math.max(1,d),moveZ:dz/Math.max(1,d)}};
        }
        return update.call(this,dt,args);
      };
      p.move(4,194.7);
    }else p.move(6,142);
  },before);
  await wait(()=>__atc.antiStrike?.building);
  await frames(70);
  if(before)await shot('pred',[0,1.66,145.3],[0,1,135]);
  else{
    const walk=async (u,v)=>{
      await page.evaluate(([u,v])=>{probe.destination=[u,v];},[u,v]);
      await wait(()=>!probe.destination,null,36000);
      const point=await page.evaluate(()=>({x:__atc.player.pos.x-probe.hall.x,z:__atc.player.pos.z-probe.hall.z,
        y:__atc.player.y,gate:__atc.antiStrike.gate,phase:__atc.antiStrike.tickets?.phase}));
      log.walk.push(point);console.log('walk',point);
    };
    log.walk=[];
    await walk(4,183);await walk(0,180);await walk(0,149);
    await shot('rampa',[0,1.8,161],[0,2.1,146]);
    await walk(0,144);
    await shot('pozdrav',[-.88,1.68,142.8],[-2.65,1.32,140.5]);
    await walk(0,139);
    await walk(4,137.55);
    const fo=await shot('vstup',[0,1.66,145.3],[0,1,135]);
    assert.ok(Math.abs(fo.skin.sole)<.05);
    assert.ok(fo.grass.every(g=>!g.roots));
    assert.ok(fo.grass.some(g=>g.count>0));
    await page.keyboard.press('e');
    await wait(()=>__atc.antiStrike.open);
    const card=page.locator('.as-pass');
    const area=await card.boundingBox();
    await page.mouse.move(area.x+35,area.y+26);
    await page.mouse.down();await page.mouse.move(14,32);await page.mouse.up();
    assert.ok(await card.isVisible());
    await page.mouse.click(14,32);
    assert.ok(!await card.isVisible());
    await page.keyboard.press('e');
    await wait(()=>__atc.antiStrike.open);
    await page.keyboard.press('Escape');
    assert.ok(!await card.isVisible());
    await page.keyboard.press('e');
    await page.locator('.as-confirm:enabled').waitFor();
    await page.screenshot({path:join(dir,'pokladna.jpg'),quality:90});
    const cash=await page.evaluate(()=>__atc.wallet.money());
    await page.locator('.as-confirm').click();
    await wait(()=>__atc.antiStrike.tickets?.drawer===1);
    assert.equal(await page.evaluate(()=>__atc.antiStrike.open),false);
    await shot('zasuvka',[3.54,1.42,137.07],[4,.96,136.32]);
    assert.ok(await page.evaluate(()=>probe.partner.buy()));
    await page.keyboard.press('e');
    await wait(()=>__atc.antiStrike.tickets.carried);
    await walk(1,137.55);
    const capsule=await shot('kapsle',[.25,1.54,139.18],[1,1.16,137.55]);
    assert.ok(capsule.skin.grip<.04);
    assert.ok(await page.evaluate(()=>__atc.player._cit.parts.handL.children.some(o=>o.name==='Herní kapsle'&&o.visible)));
    await wait(()=>probe.partner.drawer===1);
    assert.ok(await page.evaluate(()=>probe.partner.take()));
    await walk(0,132);
    const hand=await shot('ruka',[-1.55,1.58,131],[0,1.22,132.16]);
    assert.ok(hand.skin.grip<.04);
    await wait(()=>__atc.antiStrike.gate===1);
    await shot('brana',[1.1,1.8,134.1],[0,2.4,129]);
    await walk(0,126);
    await page.evaluate(()=>Object.assign(probe.other,{x:probe.hall.x-3,z:probe.hall.z+115.5}));
    await shot('cekarna',[0,1.68,125],[0,5.75,111]);
    await walk(1,115.68);
    await wait(()=>__atc.antiStrike.tickets.companion && probe.partner.companion);
    await shot('stanice',[2.7,1.69,117.8],[.8,1.65,113]);
    await page.evaluate(()=>{Object.assign(probe,{position:[-.5,1.63,114.95],target:[1,1.36,115.9]});});
    assert.ok(await page.evaluate(()=>probe.partner.ready()));
    await page.keyboard.press('e');
    await wait(()=>__atc.antiStrike.tickets.used,null,4500);
    await wait(()=>performance.now()-__atc.antiStrike.tickets.activated>665,null,3200);
    await page.screenshot({path:join(dir,'aktivace.jpg'),quality:90});
    await wait(()=>__atc.antiStrike.tickets.progress>.43,null,40000);
    await page.screenshot({path:join(dir,'promena.jpg'),quality:90});
    await wait(()=>__atc.antiStrike.match.active,null,8000);
    log.visit=await page.evaluate(()=>{
      const {match,tickets}=__atc.antiStrike,r=match.renderer;
      if(__atc.graphicsApi!=='webgpu' || !(r.device instanceof GPUDevice) || r.canvas.getContext('webgpu').getConfiguration().device!==r.device)
        throw Error('Match GPU unavailable');
      return {wallet:__atc.wallet.money(),phase:match.state.phase,device:r.device.adapterInfo.vendor,partner:probe.entered,
        voice:window.voicePlays,capsule:tickets.paid};
    });
    console.log(log.visit);
    assert.equal(log.greetingRequested,true);
    assert.equal(log.visit.voice,1);
    assert.equal(log.visit.wallet,cash-250);assert.equal(log.visit.capsule,false);
    await page.keyboard.press('Escape');
    await wait(()=>!__atc.antiStrike.match.active);
    await walk(0,128);
    await walk(0,137);
    await walk(4,137.6);
    await page.keyboard.press('e');
    await page.locator('.as-confirm').click();
    await page.keyboard.press('Escape');
    await wait(()=>!__atc.antiStrike.tickets.paid);
    assert.equal(await page.evaluate(()=>__atc.wallet.money()),cash-250);
    await walk(0,139);await walk(0,150);
    log.returned=true;

  }
  assert.deepEqual(log.errors,[]);
} catch(e){
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,state:window.__atc?.game.mode,phase:window.__atc?.career?.welcome()?.phase,ticket:window.__atc?.antiStrike?.tickets?.phase,other:window.probe?.partner?.phase,pos:window.__atc?.player?.pos,dest:window.probe?.destination,text:document.body.innerText.slice(0,190)})).catch(()=>{}));
  throw e;
} finally {
  writeFileSync(join(dir,before?'before.json':'visit.json'),JSON.stringify(log,null,2));
  await page?.close().catch(()=>{});await browser?.close().catch(()=>{});await server?.close();
}
