// Run via atc-heavy. Uses one offline page with the actual Pernerka scene,
// the vendored renderer and fixed daylight, without starting the game loop.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
if (dir) await mkdir(dir,{recursive:true});
const errors=[];
const browser=await chromium.launch({channel:'chrome',headless:true});
let page;
try {
  page=await browser.newPage({serviceWorkers:'block'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if (url.origin!=='http://127.0.0.1') return route.abort();
    if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:
      '<!doctype html><link rel="icon" href="data:,"><script type="importmap">'+
      '{"imports":{"three":"/libs/three.module.js"}}</script>'});
    if (!/^\/(js|libs)\/[a-zA-Z0-9._/-]+\.js$/.test(url.pathname)) return route.abort();
    return route.fulfill({contentType:'text/javascript',
      path:fileURLToPath(new URL('..'+url.pathname,import.meta.url))});
  });
  await page.goto('http://127.0.0.1/');
  const result=await page.evaluate(async () => {
    const T=await import('three');
    const {createShot}=await import('/js/welcome/film/mason/index.js');
    const {buildPernerka}=await import('/js/pernerka/world.js');
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(54,16/9,.045,1400);
    const renderer=new T.WebGLRenderer({antialias:true});
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.86;
    const sun=new T.DirectionalLight(0xfff2dd,3.46);
    sun.position.set(.5,.8,.42);
    const site=buildPernerka();
    scene.add(site,sun,new T.HemisphereLight(0xdfe7f0,0x927c63,.8));
    scene.background=new T.Color(0xc0dced);
    scene.fog=new T.FogExp2(0xc5d5e0,.006);
    const output=[], ctx={scene,camera,renderer,world:{pernerka:{root:site}}};
    for(const [w,h,reduced,times] of [
      [1280,720,false,[0,.62,1.85,2.52,3.7]],
      [390,844,false,[0,1.85,2.52,3.7]],
      [844,390,true,[2.23]],
    ]) {
      const root=new T.Group();
      scene.add(root);
      renderer.setSize(w,h);
      camera.aspect=w/h;
      const shot=createShot({ctx,root,mobile:w<1000,reduced,ground:()=>220.25});
      for (const t of times) {
        const {eye,target,fov}=shot.sample(t);
        camera.fov=Math.min(92,fov*(1+Math.max(0,1-camera.aspect/1.6)*.82));
        camera.position.fromArray(eye);
        camera.lookAt(...target);
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
        let draws=0,triangles=0;
        root.traverseVisible(o=>{
          if (!o.isMesh) return;
          draws++;
          triangles+=(o.geometry.index?.count ?? o.geometry.attributes.position.count)/3*(o.count ?? 1);
        });
        output.push({name:'mason-'+w+'-'+t,draws,triangles,
          image:renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1]});
      }
      shot.dispose();
      scene.remove(root);
    }
    renderer.dispose();
    return output;
  });
  for(const {name,draws,triangles,image} of result) {
    console.log(name,draws,triangles);
    assert.ok(draws<=20 && image.length>10000);
    if(dir) await writeFile(join(dir,name+'.jpg'),Buffer.from(image,'base64'));
  }
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser.close();
}
