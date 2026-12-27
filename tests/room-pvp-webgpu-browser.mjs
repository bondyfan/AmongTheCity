// One isolated city renderer, two local RoomPvp instances and no live room.
// Run through atc-heavy with the output directory as the first argument.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';

const out=process.argv[2];
if (!out || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with a capture directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const results={shots:[],errors:[]};
try {
  await mkdir(out,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const base=server.resolvedUrls.local[0];
  const manifest=JSON.parse(await readFile('public/assets/people/manifest.json','utf8'));
  manifest.avatars=manifest.avatars.filter(a=>['m01','m06'].includes(a.id));
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1080,height:720},serviceWorkers:'block'});
  page.on('pageerror',e=>results.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') results.errors.push(m.text().slice(0,350))});
  // Keep the Vite client on a local mock socket, with no server connection.
  await page.routeWebSocket('**/*',ws=>{
    if (!ws.url().startsWith(base.replace(/^http/,'ws'))) ws.close();
  });
  await page.route('**/*',route=>{
    const url=route.request().url();
    if (!url.startsWith(base) || route.request().method()!=='GET') return route.abort();
    if (url===base+'assets/people/manifest.json') return route.fulfill({json:manifest});
    if (url===base+'pvp-view') return route.fulfill({contentType:'text/html',body:
      '<!doctype html><link rel="stylesheet" href="/css/foot-arms.css"><body style="margin:0;overflow:hidden"><div id="hud" style="position:fixed;inset:0"><div id="controls-hint" hidden></div></div></body>'});
    return route.continue();
  });
  await page.goto(base+'pvp-view');
  results.gpu=await page.evaluate(async()=>{
    const {openRenderer}=await import('/js/webgpu/renderer.js');
    const gpu=await openRenderer(reason=>console.error(reason.message));
    document.body.prepend(gpu.canvas);
    window.shutdown=()=>gpu.dispose();
    window.check=()=>{
      const ctx=gpu.canvas.getContext('webgpu');
      if (!(ctx instanceof GPUCanvasContext && ctx===gpu.context && gpu.device instanceof GPUDevice &&
          ctx.getConfiguration().device===gpu.device)) throw Error('No active WebGPU device');
      const {vendor,architecture,description}=gpu.device.adapterInfo;
      return {api:'webgpu',device:gpu.device.constructor.name,vendor,architecture,description,label:gpu.label};
    };
    window.gpu=gpu;
    return check();
  });
  console.log(results.gpu);
  results.scene=await page.evaluate(async()=>{
    check();
    const T=await import('/libs/three.module.js');
    const {makeSky,updateSky}=await import('/js/sky.js');
    const {loadPeople}=await import('/js/characters/peopleload.js');
    const {makeCitizen}=await import('/js/citizen.js');
    const {setLookFor}=await import('/js/characters/appearance.js');
    const {RoomPvp}=await import('/js/room-pvp.js');
    const {FootCombat}=await import('/js/foot-combat.js');
    const {Armory}=await import('/js/armory.js');
    const {WeaponHud}=await import('/js/weapon-hud.js');
    const {PLAYER_SCALE}=await import('/js/config.js');
    if (!await loadPeople()) throw Error('Missing people');
    const arms=new Armory();
    arms.equip(3,false);
    arms.draw=0;arms.zoom=1;arms.lens=1;
    const hud=new WeaponHud();
    hud.update(.1,arms,true,false);
    const w=innerWidth,h=innerHeight;
    const cross=hud.scope.firstElementChild.getBoundingClientRect();
    if (Math.abs(cross.x+cross.width/2-w/2)>.01 || Math.abs(cross.y+cross.height/2-h/2)>.01)
      throw Error('Scope offset');
    const scene=new T.Scene(), sky=makeSky(scene), camera=new T.PerspectiveCamera(arms.fov,w/h,.075,450);
    camera.position.set(.36,1.52,1.13);
    camera.lookAt(0,.84,-14);
    updateSky(sky,.5,camera,scene,0);
    const renderer={domElement:{width:w,height:h},toneMappingExposure:sky.exposure,
      shadowMap:{needsUpdate:true},info:{render:{frame:0}}};
    const frame={scene,sky,camera,renderer,settings:{preset:'high',shadows:false,ao:false,bloom:false,rays:false},
      climate:{snow:0,wet:0,rain:0,cloud:.1,fog:0,flakes:0},blur:0,vertical:0,flare:0,
      grade:{lift:new T.Color(0),gain:new T.Color(0xffffff),sat:1,bloom:0,vignette:0}};
    const sample=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
    function read() {
      check();
      gpu.render(frame);
      sample.drawImage(gpu.canvas,0,0);
      return sample.getImageData(0,0,w,h).data;
    }
    const empty=read();
    await gpu.device.queue.onSubmittedWorkDone();
    const make=()=>{
      const c=makeCitizen({uid:'target'});
      c.group.scale.setScalar(PLAYER_SCALE);
      c.group.position.set(0,0,-14);
      c.group.rotation.y=Math.PI;
      return c;
    };
    setLookFor('target','1-m06-m06');
    const target=make(), local=make();
    if (target.avatar?.id!=='m06') throw Error('Unexpected avatar '+target.avatar?.id);
    scene.add(target.group);
    const picture=read();
    local.pose();
    await gpu.device.queue.onSubmittedWorkDone();
    const joints=target.joints();
    const head=joints.head.clone();
    head.y+=.078;
    const toPixel=p=>{
      const v=p.clone().project(camera);
      return [Math.floor(w*(1+v.x)/2),Math.floor(h*(1-v.y)/2)];
    };
    const [x,y]=toPixel(head);
    const solid=(i,j)=>{
      const k=(j*w+i)*4;
      return Math.max(...[0,1,2].map(c=>Math.abs(picture[k+c]-empty[k+c])))>36;
    };
    const row=j=>Array.from({length:300},(_,i)=>i+x-150).filter(i=>solid(i,j));
    const cheeks=row(y);
    const top=Array.from({length:y+1},(_,i)=>i).find(i=>solid(x,i));
    const shoulderY=toPixel(joints.upperArmL)[1];
    const shoulders=row(shoulderY);
    const torso=toPixel(joints.chest);
    const legY=toPixel(new T.Vector3(0,.28,-14))[1];
    const legs=row(legY);
    const gap=legs.map((i,k)=>[i,legs[k+1]-i]).filter(r=>r[1]>5).sort((a,b)=>b[1]-a[1])[0];
    if (!top || cheeks.length<20 || shoulders.length<50 || !gap)
      throw Error(JSON.stringify({top,x,y,cheeks:cheeks.length,shoulders:shoulders.length,gap,legs:legs.length}));
    const aim={left:[cheeks[0]-4,y],right:[cheeks.at(-1)+4,y],above:[x,top-4],
      shoulderL:[shoulders[0]-4,shoulderY],shoulderR:[shoulders.at(-1)+4,shoulderY],
      gap:[Math.round(gap[0]+gap[1]/2),legY],head:[x,y],body:torso};
    const goals={};
    for (const [name,[i,j]] of Object.entries(aim))
      goals[name]=new T.Vector3(2*(i+.5)/w-1,1-2*(j+.5)/h,.5).unproject(camera);
    let hp=100,now=9000,event;
    const vitals={hpMax:()=>100,hp:()=>hp,down:()=>hp<=0,onRevive(){},armour:()=>0,damage:n=>{hp=Math.max(0,hp-n)}};
    const shooter={pos:{x:0,z:0},y:0,heading:0,_cit:{headTop:1.75}};
    const player={mesh:local.group,_cit:local};
    const foot=Object.assign(Object.create(FootCombat.prototype),{arms,hud,combat:{now:10,targets:[]},
      world:{},stats:{shots:0},cars:()=>[],sounds:{fire(){}},hands:{},fx:{fire(){}},report(){},
      emit:ev=>{event=JSON.parse(JSON.stringify({...ev,from:'shooter'}))}});
    const receiver={uid:'target',net:{joined:2,code:'realistic',sendEvent(){}},online:true,
      remotes:new Map([['shooter',{state:{pvp:now,joined:1,gun:[3],x:0,y:0,z:0}}]])};
    const incoming=new RoomPvp(receiver,foot,vitals,()=>true,()=>now);
    const state={pvp:incoming.sample(player),joined:2};
    const sender={uid:'shooter',net:{joined:1,code:'realistic'},online:true,
      remotes:new Map([['target',{uid:'target',cit:target,x:0,z:-14,state}]])};
    foot.pvp=new RoomPvp(sender,foot,vitals,()=>true,()=>now);
    window.shoot=async name=>{
      check();
      hp=100;
      camera.lookAt(goals[name]);
      // Keep exactly the measured pose while changing the sight direction.
      renderer.info.render.frame=target.state.frame-1;
      read();
      foot.fire(shooter,camera,.25);
      const accepted=!!event.pvp && incoming.receive(event,player);
      await gpu.device.queue.onSubmittedWorkDone();
      return {name,pixel:aim[name],foreground:solid(...aim[name]),zone:event.pvp?.zone??null,accepted,hp};
    };
    window.sprint=async()=>{
      check();
      scene.remove(target.group);
      setLookFor('target','1-m01-m06');
      const peer=make(), owner=make();
      if (peer.headAvatar.id!=='m01' || peer.avatar.id!=='m06') throw Error('Expected separate head');
      scene.add(peer.group);
      const r=sender.remotes.get('target');
      r.cit=peer;
      hp=100;
      for (let i=0;i<6;i++) {
        now+=100;
        for (const c of [peer,owner]) {
          c.group.rotation.y=-Math.PI/2;
          c.group.position.x=(i-4.5)*.8;
          c.walk(1.28*i,1.25,1,8);
          c.pose();
        }
        state.pvp=incoming.sample({_cit:owner,mesh:owner.group});
      }
      receiver.remotes.get('shooter').state.pvp=now;
      r.x=peer.group.position.x=0;
      const mark=peer.joints().head;
      mark.y+=.078;
      camera.lookAt(mark);
      renderer.info.render.frame=peer.state.frame-1;
      read();
      foot.fire(shooter,camera,.25);
      now+=250;
      owner.group.position.x=2.4;
      const victim={mesh:owner.group,_cit:owner};
      incoming.sample(victim);
      const accepted=!!event.pvp && incoming.receive(event,victim);
      await gpu.device.queue.onSubmittedWorkDone();
      return {head:peer.headAvatar.id,body:peer.avatar.id,zone:event.pvp?.zone,accepted,hp,
        speed:8,observedX:r.x,receivedX:owner.group.position.x,delayMs:250};
    };
    return {avatar:target.avatar.id,scale:PLAYER_SCALE,zoom:arms.magnification,range:14,headWidth:cheeks.length,
      top,shoulderY,gapWidth:gap[1]-1,scopeOffset:[cross.x+cross.width/2-w/2,cross.y+cross.height/2-h/2]};
  });
  console.log(results.scene);
  for(const name of ['left','right','above','shoulderL','shoulderR','gap','head','body']) {
    const row=await page.evaluate(name=>shoot(name),name);
    results.shots.push(row);
    console.log(JSON.stringify(row));
    await page.screenshot({path:join(out,name+'.jpg'),quality:90});
  }
  for(const {name,foreground,zone,accepted,hp} of results.shots) {
    const hit=name==='head' || name==='body';
    assert.deepEqual([foreground,zone,accepted,hp],[hit,hit?name:null,hit,hit?0:100],name);
  }
  results.sprint=await page.evaluate(()=>sprint());
  console.log(results.sprint);
  await page.screenshot({path:join(out,'sprint.jpg'),quality:90});
  assert.equal(results.sprint.zone,'head');
  assert.ok(results.sprint.accepted && results.sprint.hp===0);
  assert.deepEqual(results.errors,[]);
} finally {
  await page?.evaluate(()=>window.shutdown?.()).catch(()=>{});
  try { await browser?.close() } finally { await server?.close() }
  await writeFile(join(out,'webgpu.json'),JSON.stringify(results,null,2));
}
