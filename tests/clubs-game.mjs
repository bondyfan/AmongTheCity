// Local Chrome regression. Set PLAYWRIGHT_MODULE to playwright-core/index.mjs.
// Use the actual street chunks in isolation so traffic, boot streaming and
// other neighbourhoods do not change between the two render measurements.
import { createServer } from 'vite';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { decodeMap } from '../js/mapcodec.js';
import { CLUBS } from '../js/clubs/plan.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const output = process.env.CLUB_OUT || mkdtempSync(join(tmpdir(),'atc-clubs-'));
const server = await createServer({server:{host:'127.0.0.1',port:5318,hmr:false,watch:null}});
const errors = [], report = [];
const data=decodeMap(gunzipSync(readFileSync('public/data/regions/cz/tiles/0_-1.atc')));
for(const [k,list] of Object.entries(data)) if(Array.isArray(list)) {
  data[k]=list.filter(f=>{
    let path=f.p||f.o||f;
    if(!Array.isArray(path[0])) path=[path];
    return path.some(([x,z])=>CLUBS.some(p=>Math.hypot(x-p.x,z-p.z)<140));
  });
}
let browser;
try {
  await server.listen();
  browser = await chromium.launch({channel:'chrome',timeout:240000,headless:true,args:['--enable-gpu','--mute-audio','--ignore-gpu-blocklist']});
  const page = await browser.newPage({viewport:{width:1280,height:768}});
  page.setDefaultTimeout(180000);
  page.on('pageerror',e=>{errors.push(e.message); console.log(e.stack?.slice(0,600));});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());console.log(m.text().slice(0,1500));});
  await page.route('**/districts.json',r=>r.fulfill({json:data}));
  await page.route('**/club-check',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0}</style>'}));
  await page.goto(server.resolvedUrls.local[0]+'club-check');
  console.log('Chrome ready',output);
  await page.evaluate(async()=>{
    const [T,{loadCity},{CityWorld},{buildChunkMeshes},{Player},{StationPassages},{CLUBS},{MusicClubs},
      {fetchGrid},{makeSky,updateSky},{indoorSpace},{loadPeople}]=await Promise.all([
        import('/libs/three.module.js'),import('/js/geo.js'),import('/js/city.js'),import('/js/meshes.js'),
        import('/js/player.js'),import('/js/station-passages.js'),import('/js/clubs/plan.js'),import('/js/clubs/world.js'),
        import('/js/mapgrid.js'),import('/js/sky.js'),import('/js/first-person/view.js'),import('/js/characters/peopleload.js')]);
    console.log('Game modules loaded');
    const bank=loadPeople();
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(1280,768);
    renderer.toneMapping=T.ACESFilmicToneMapping;
    document.body.appendChild(renderer.domElement);
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(75,1280/768,.075,350);
    scene.fog=new T.Fog(0x252031,90,200);
    const sky=makeSky(scene);
    const city=await loadCity('/districts.json');
    const terrace=city.venues.find(v=>v.n==='Prostě Bar');
    const world=new CityWorld(scene,city);
    world.terrain.grids.set('0,-1',new Int16Array(await fetchGrid('data/regions/cz/','terrain',0,-1,241)));
    world.stationPassages=new StationPassages(scene,world);
    world.mats.facades=true;
    const originals=await (await fetch('/districts.json')).json();
    const features=city.buildings.filter(f=>f.n==='Bio market'||f.musicHall);
    const after=features.map(f=>({...f}));
    const pieces=[];
    const cells=new Set(CLUBS.flatMap(p=>[Math.floor(p.x/120)+','+Math.floor(p.z/120),
      features.find(f=>p.drop?f.n==='Bio market':f.musicHall)._home]));
    window.build=async enabled=>{
      for(const o of pieces) o.removeFromParent();
      // Reproduce the original generated terrace on the unmodified frontage.
      if(terrace) terrace.n=enabled?'Prostě Bar':'bar';
      for(const [i,f] of features.entries()) {
        const original=originals.buildings.find(o=>o.n===f.n);
        f.o=enabled?after[i].o:original.o;
        f.musicHall=enabled && after[i].musicHall;
        f.sealed=enabled && after[i].sealed;
      }
      if(enabled) world.clubs=new MusicClubs(scene,world);
      for(const key of cells) {
        const [cx,cz]=key.split(',').map(Number);
        const g=buildChunkMeshes(city,cx,cz,world.mats);
        world.stationPassages.cut(g,cx,cz,120);
        pieces.push(g); scene.add(g);
      }
      console.log('Chunks ready',enabled);
    };
    let p,player,angle;
    window.place=i=>{
      p=CLUBS[i];angle=p.angle-Math.PI;
      player?._cit.dispose();
      const {x,z}=p.at(0,-8);
      player=new Player(scene,x,z,angle,'club-walker');
      player.mesh.visible=false;
      player.y=world.heightAt(x,z);
      world.clubs?.update(x,z);
      world.interiors.visit.eyeY=null;
    };
    window.info=()=>{
      const {x,z}=player.pos;
      const site=world.clubs?.near;
      return {...p.local(x,z),y:player.y,eye:camera.position.y,inside:indoorSpace(world,player),
        people:site?.guests?.people.length,count:renderer.info.render.calls,triangles:renderer.info.render.triangles};
    };
    window.walk=target=>{
      const dir=target>info().v?1:-1;
      const trace=[];
      let max=0;
      for(let i=0;i<1000 && dir*(target-info().v)>.04;i++) {
        const old=player.y;
        player.update(.025,{input:{moveX:0,moveZ:-dir,keys:new Set()},world,camYaw:angle});
        max=Math.max(max,Math.abs(old-player.y));
        if(i%12===0)trace.push(info().y);
      }
      if(Math.abs(info().v-target)>.1)throw Error('Blocked at '+JSON.stringify(info()));
      return {max,trace};
    };
    window.pose=()=>world.clubs?.animate(.033,player,{x:p.s,z:p.c},false,{});
    window.draw=(yaw=0,pitch=.16)=>{
      pose();
      world.interiors.visit.eyeY=null;
      world.interiors.visit.frame(camera,player,.033,angle+yaw,
        world.clubs?.look(player,angle+yaw,pitch) ?? pitch);
      updateSky(sky,20/24,camera,scene,player.y);
      renderer.toneMappingExposure=sky.exposure;
      renderer.render(scene,camera);
    };
    window.shot=()=>renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
    window.population=async()=>{
      const people=await bank;
      console.log('People bank',people);
      return people;
    };
    window.measure=async()=>{
      // Warm each view for the same period, including wardrobe uploads.
      const warm=performance.now();
      do {await new Promise(requestAnimationFrame);draw();}while(performance.now()-warm<2500);
      const start=performance.now();
      let n=0;
      do {await new Promise(requestAnimationFrame);draw();n++;}while(n<6 || performance.now()-start<1800);
      return {frames:n,fps:1000*n/(performance.now()-start),...info()};
    };
  });
  async function shot(key) {
    const data=await page.evaluate(()=>shot());
    writeFileSync(join(output,key+'.jpg'),Buffer.from(data,'base64'));
    console.log(key);
  }
  assert.ok(await page.evaluate(()=>population()));
  for(const enabled of [false,true]) {
    await page.evaluate(enabled=>build(enabled),enabled);
    for(const [i,name] of ['bar','pes'].entries()) {
      await page.evaluate(i=>{place(i);for(let j=0;j<20;j++)pose();draw()},i);
      const key=(enabled?'after':'before')+'-'+name;
      await shot(key+'-street');
      const stats=await page.evaluate(()=>measure());
      report.push({key,...stats});
      console.log(JSON.stringify({key,...stats}));
    }
  }
  for(const [i,name] of ['bar','pes'].entries()) {
    await page.evaluate(i=>place(i),i);
    for(const [v,label,yaw,pitch] of (i?
        [[2,'lobby'],[5.2,'bar',.63],[10.1,'floor'],[15,'stage'],[5,'return',Math.PI],[-6,'outside']]:
        [[.91,'top',0,.26],[4,'stairs',0,.26],[8.6,'bar',.97],[13.2,'hall'],[15.6,'floor'],[20.8,'decks'],[4.2,'return',Math.PI,.26],[-6,'outside']])) {
      const row=await page.evaluate(({v,yaw,pitch})=>{
        const route=walk(v);
        for(let j=0;j<20;j++) pose();
        draw(yaw,pitch);
        return {...route,...info()};
      },{v,yaw,pitch});
      const key=name+'-'+label;
      report.push({key,...row});console.log(JSON.stringify({key,...row}));
      await shot(key);
      assert.equal(row.inside,v>0);
      assert.ok(row.max<.35);
      if(label==='floor') {
        assert.ok(row.people>20);
        report.push({key:key+'-fps',...await page.evaluate(()=>measure())});
        await shot(key+'-dance');
      }
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  writeFileSync(join(output,'measurements.json'),JSON.stringify({report,errors},null,2));
  await browser?.close();
  await server.close();
}
