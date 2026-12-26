// Explicit local browser test. Run through atc-heavy, with PLAYWRIGHT_MODULE
// pointing at playwright-core if it is installed outside this checkout.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server=await createServer({server:{host:'127.0.0.1',port:5419,hmr:false,watch:null},logLevel:'error'});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text())});
  await page.route('**/bird-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
  await page.goto(server.resolvedUrls.local[0]+'bird-test');
  const result=await page.evaluate(async()=>{
    const T=await import('/libs/three.module.js');
    const {openRenderer}=await import('/js/webgpu/renderer.js');
    const {makeSky,updateSky}=await import('/js/sky.js');
    const {gradeFor}=await import('/js/postfx.js');
    const {Birds}=await import('/js/birds.js');
    const {makeBird,routeTo,launch,stepBird,MODE}=await import('/js/birdflight.js');
    const {SPECIES}=await import('/js/birdsites.js');
    const {birdClock}=await import('/js/birdmodel.js');
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    const gpu=await openRenderer(error=>console.error(error.message));
    const scene=new T.Scene(), sky=makeSky(scene), camera=new T.PerspectiveCamera(36,1.5,.04,500);
    const owner=new Birds(scene,{});
    const frame={renderer,scene,sky,camera,climate:{rain:0,wet:0,snow:0},grade:gradeFor(0,0),
      settings:{preset:'medium',shadows:false,ao:false,bloom:false,rays:false},blur:0,vertical:0,flare:0};
    const width=420,height=280;
    renderer.setSize(width,height);
    renderer.toneMapping=T.ACESFilmicToneMapping;
    const canvas=document.createElement('canvas');
    canvas.width=2*width; canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    // A flat saturated background separates coverage from lighting and tone mapping.
    const panel=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshBasicMaterial({color:0xff00ff,side:T.DoubleSide}));
    scene.add(panel);
    const seat={x:0,y:0,z:0,yaw:0};
    // This seed sets the wings during the descent to the second seat.
    const bird=owner._add(makeBird(seat,.02),SPECIES.pigeon,0x646c77);
    bird.pecks=true;
    owner.mesh.count=1;
    const samples=[];
    async function compare(stage,range) {
      const target=new T.Vector3(bird.x,bird.y+.13,bird.z);
      camera.position.copy(target).addScaledVector(new T.Vector3(.58,.3,-1).normalize(),range);
      camera.lookAt(target);
      camera.zoom=range/1.65;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      panel.position.copy(target).addScaledVector(camera.getWorldDirection(new T.Vector3()),3);
      panel.quaternion.copy(camera.quaternion);
      updateSky(sky,.5,camera,scene);
      renderer.toneMappingExposure=sky.exposure;
      owner._write(bird);
      owner.mesh.instanceMatrix.needsUpdate=owner.flap.needsUpdate=true;
      renderer.render(scene,camera);
      ctx.drawImage(renderer.domElement,0,0);
      gpu.render(frame);
      ctx.drawImage(gpu.canvas,width,0);
      await gpu.device.queue.onSubmittedWorkDone();
      const data=ctx.getImageData(0,0,width*2,height).data;
      const inside=i=>data[i]-data[i+1]<90;
      let both=0,either=0;
      for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
        const i=(y*width*2+x)*4;
        const a=inside(i), b=inside(i+width*4);
        if(a&&b) both++;
        if(a||b) either++;
      }
      if (either<500 || either>width*height*.35) throw new Error('Empty or obscured silhouette '+stage+' '+either);
      samples.push({stage,range,iou:both/either,area:either});
    }
    try {
      birdClock.value=(1.04-bird.seed)/.23;
      await compare('peck',1.65);
      const dest={x:34,y:0,z:4,yaw:1.2};
      launch(bird,-1,0,{pts:routeTo(0,0,0,34,0,4,-1,0),seat:dest},.2);
      let landing=0;
      for(let i=0;i<1200;i++) {
        stepBird(bird,1/60,bird.sp);
        if (i===6) await compare('opening',2);
        if (i>=12 && i<42 && i%2===0) await compare('beat',[1.65,14,100][i%3]);
        if (bird.mode===MODE.FLY && i>60 && bird.amp<.22 && !samples.some(s=>s.stage==='glide'))
          await compare('glide',56);
        if (bird.mode===MODE.LAND && landing++%8===0) await compare('flare',4);
        if (bird.mode===MODE.SEAT) {
          await compare('touchdown',3);
          for(let j=0;j<20;j++) {
            stepBird(bird,1/60,bird.sp);
            if(j%4===0) await compare('fold',2);
          }
          break;
        }
      }
      return {device:gpu.label,samples};
    } finally { owner.dispose();gpu.dispose();renderer.dispose(); }
  });
  assert.deepEqual(errors,[]);
  for(const name of ['peck','opening','beat','glide','flare','touchdown','fold']) {
    const samples=result.samples.filter(s=>s.stage===name);
    assert.ok(samples.length>0,name);
    const min=Math.min(...samples.map(s=>s.iou));
    console.log(result.device,name,samples.length,'minimum silhouette IoU',min.toFixed(4));
    assert.ok(min>.94,JSON.stringify(samples));
  }
  const areas=result.samples.filter(s=>s.stage==='beat').map(s=>s.area);
  assert.ok(Math.max(...areas)>1.3*Math.min(...areas),'the wing silhouette changes through a beat');
} finally {
  await browser?.close();
  await server.close();
}
