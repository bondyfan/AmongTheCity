import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { BAR, DOG, CLUBS, STAIR, MARKS, clubFootprint, layout, push, rise } from '../js/clubs/plan.js';
import { transmission } from '../js/clubs/acoustics.js';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { loadCity, pointInPolygon } from '../js/geo.js';
import { indoorSound } from '../js/indoor-audio.js';
import { hasInterior } from '../js/interiors.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,PerspectiveCamera}=await import('three');
const {CityWorld}=await import('../js/city.js');
const {Player}=await import('../js/player.js');
const {MusicClubs}=await import('../js/clubs/world.js');
const {indoorSpace}=await import('../js/first-person/view.js');
const read=f=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+f,import.meta.url)));
const tile=decodeMap(read('tiles/0_-1.atc'));
const terrain=heightsFromBytes(read('terrain/0_-1.atg'),241);

test('doors in the actual 0_-1 buildings, adjacent shops retained',()=>{
  const shell=structuredClone(tile.buildings.find(b=>b.n==='Bio market'));
  const dog=structuredClone(tile.buildings.find(b=>b.n==='Žlutý pes'));
  const [x,z]=tile.venues.find(v=>v.n==='Prostě Bar').p;
  assert.ok(Math.hypot(x-BAR.x,z-BAR.z)<2);
  assert.ok(pointInPolygon(x,z,shell.o));
  assert.ok(pointInPolygon(1366.55,-2008.02,dog.o));
  clubFootprint(shell);
  clubFootprint(dog);
  assert.ok(dog.musicHall && !hasInterior(dog));
  assert.ok(!shell.sealed && pointInPolygon(1180,-524.8,shell.o));
  for(let i=0;i<STAIR.end;i+=.1) {
    const {x,z}=BAR.at(0,i);
    assert.ok(!pointInPolygon(x,z,shell.o));
  }
  for(const [i,p] of CLUBS.entries()) {
    const mark=MARKS[i];
    assert.equal(mark.label,p.label);
    assert.ok(Math.abs(p.local(mark.x,mark.z).v+1)<.001);
  }
});

test('both sound locks attenuate through the walls and open along the route',()=>{
  for(const p of CLUBS) {
    let last={hz:0,gain:0};
    for(let i=-340;i<Math.floor(p.stage*10);i++) {
      const now=transmission(p,0,i/10,i>=0);
      assert.ok(now.hz>=last.hz && now.gain>=last.gain);
      assert.ok(now.gain-last.gain<.03 && now.hz-last.hz<700);
      last=now;
    }
    assert.ok(last.hz>=18000 && last.width===1);
    const wall=transmission(p,4,p.stage,false);
    assert.ok(wall.gain<.025 && wall.hz<90);
    assert.ok(transmission(p,0,-6,false).gain>wall.gain);
  }
  assert.ok(transmission(BAR,-6,9,true).hz<transmission(BAR,0,9,true).hz*.5);
});

test('both sides of stair rails, baffles, booth tables, stage and counters are solid',()=>{
  for(const p of CLUBS) {
    const {blocks}=layout(p);
    for(const b of blocks.filter(b=>b.y===0)) {
      const pt={u:b.u,v:b.v};
      assert.equal(push(blocks,pt,.38,.49,1.72),true,b.kind);
      assert.ok(Math.abs(pt.u-b.u)>=b.w/2 || Math.abs(pt.v-b.v)>=b.d/2,b.kind);
    }
  }
});

test('Žlutý pes has two solid open leaves, a high table and space for two walkers',()=>{
  const {blocks}=layout(DOG);
  assert.equal(blocks.filter(b=>b.kind==='leaf').length,2);
  assert.equal(blocks.filter(b=>b.kind==='table').length,1);
  assert.ok(!layout(BAR).blocks.some(b=>b.kind==='leaf'||b.kind==='table'));
  for(const s of [-1,1]) {
    const hand={u:s*.86,v:1.04};
    assert.ok(push(blocks,hand,.38,.1,1.8));
    assert.ok(Math.abs(hand.u)<.68);
    for(let i=-16;i<=96;i++) {
      const centre={u:s*.46,v:i*.05};
      assert.equal(push(blocks,centre,.38,0,1.83),false);
    }
  }
  const guest={u:-1.55,v:2.96};
  assert.ok(push(blocks,guest,.38,0,1.83));
  assert.ok(guest.u> -1.21);
});

test('actual walking controller and indoor view, street to stage and back',async t=>{
  // Only the two districts of the real tile. Keep all mapped obstacles within reach.
  const pardubice=[BAR,DOG];
  const data={...tile};
  for(const [k,list] of Object.entries(tile)) if(Array.isArray(list)) {
    data[k]=list.filter(f=>{
      let path=f.p||f.o||f;
      if(!Array.isArray(path[0])) path=[path];
      return path.some(([x,z])=>pardubice.some(p=>Math.hypot(x-p.x,z-p.z)<140));
    });
  }
  const city=await loadCity('data:application/json,'+encodeURIComponent(JSON.stringify(data)));
  const scene=new Scene(),world=new CityWorld(scene,city);
  world.terrain.grids.set('0,-1',terrain);
  const win=globalThis.window,doc=globalThis.document;
  // The walk now paints the neighbouring shops' SVG signs on the mock canvas.
  if (!globalThis.Path2D) {
    globalThis.Path2D=class { constructor(path) { this.path=path; } };
    t.after(()=>{delete globalThis.Path2D;});
  }
  globalThis.window=new EventTarget();
  globalThis.document=new EventTarget();
  globalThis.document.createElement=doc.createElement;
  t.after(()=>{globalThis.window=win;globalThis.document=doc});
  world.clubs=new MusicClubs(scene,world);
  const camera=new PerspectiveCamera();
  for(const p of pardubice) {
    const start=p.at(0,-10.4), heading=p.angle-Math.PI;
    const player=new Player(scene,start.x,start.z,heading,'club-walker');
    player.y=world.heightAt(start.x,start.z);
    const step=(dir,dt)=>{
      const {x,z}=player.pos;
      world.clubs.update(x,z);
      world.interiors.update(dt,player.pos,true);
      player.update(dt,{input:{moveX:0,moveZ:-dir,keys:new Set()},camYaw:heading,world});
      world.interiors.visit.frame(camera,player,dt,heading,world.clubs.look(player,heading,.26));
      return p.local(player.pos.x,player.pos.z);
    };
    for(let n=0;n<21;n++) step(0,1/60);
    const site=world.clubs.near;
    assert.equal(site.p,p);
    if(p===DOG) {
      for(const root of [site.front,site.room]) {
        const batch=root.children.find(m=>m.geometry?.attributes.surface);
        assert.ok(batch,'missing architecture');
        batch.geometry.computeBoundingSphere();
        assert.ok(Number.isFinite(batch.geometry.boundingSphere.radius));
      }
      const finishes=new Set(site.front.children.find(m=>m.geometry?.attributes.surface).geometry.attributes.surface.array);
      const {finish}=await import('../js/clubs/hall-light.js');
      for(const style of [finish.door,finish.metal,finish.mat,finish.glass,finish.bulb]) assert.ok(finishes.has(style));
      for(let v=0;v<=p.end;v+=.25) for(const u of [-p.width,0,p.width]) {
        const {x,z}=p.at(u,v);
        assert.ok(site.base>world.terrain.heightAt(x,z)+.04,'hall floor clears the hillside');
      }
    }
    let far=0, change=0,indoorChange=0;
    for(const dir of [1,-1]) {
      for(let n=0;n<550;n++) {
        const old=player.y;
        const {u,v}=step(dir,.05);
        change=Math.max(change,Math.abs(old-player.y));
        assert.ok(Math.abs(u)<.04, JSON.stringify({u,v}));
        if(v>-5)indoorChange=Math.max(indoorChange,Math.abs(old-player.y));
        if(p===BAR && v>2 && v<5) {
          assert.ok(camera.rotation.x<-.39);
          assert.ok(world.clubs.look(player,p.angle,.26)<-.2);
          assert.equal(world.clubs.look(player,heading,.8),.8);
        }
        if(v>.2 && v<p.stage-1) {
          assert.ok(indoorSpace(world,player));
          assert.ok(Math.abs(player.y-site.base-rise(p,v))<.005);
          assert.ok(Math.abs(camera.position.y-player.y-1.55)<.13);
          if(n%25===0) assert.ok(indoorSound(world,player.pos.x,player.y,player.pos.z));
        }
        if(dir===1) far=Math.max(v,far);
        if(dir===-1 && v<-10) break;
      }
      if(dir===1) {
        for(let i=0;i<20;i++)world.clubs.animate(.05,player,{x:p.s,z:p.c},false,{});
        const {people}=site.guests;
        if(p===DOG) {
          const friends=people.filter(a=>a.role==='talk'&&a.v<DOG.gate);
          assert.equal(friends.length,2);
          assert.ok(friends.every(({u,v})=>u< -1.22 && v>1.6));
          assert.ok(friends[0].h*friends[1].h<0);
        }
        const dancers=people.filter(a=>a.role==='dance');
        assert.ok(dancers.length>=(p===DOG?20:36));
        assert.ok(dancers.filter(a=>a.lead===1).length>=3);
        assert.equal(new Set(dancers.map(a=>a.rate)).size,3);
        assert.equal(new Set(dancers.map(a=>a.style)).size,7);
        assert.ok(people.every(a=>a.c.headTop>1.45));
        assert.match(world.clubs.hint(player),/E  tančit/);
        assert.ok(world.clubs.use(player)&&world.clubs.dancing);
        assert.match(world.clubs.hint(player),/přestat tančit/);
        assert.ok(world.clubs.danceView(player,heading)>0);
        assert.ok(world.clubs.use(player)&&!world.clubs.dancing);
        site.guests.step(31,1,.62,{u:0,v:p.stage-2});
        const heads=dancers.map(a=>a.c.parts.head.rotation.x);
        site.guests.step(31.3,4,.34,{u:0,v:p.stage-2});
        assert.ok(dancers.every((a,i)=>a.c.parts.head.rotation.x!==heads[i]));
      }
    }
    const back=p.local(player.pos.x,player.pos.z).v;
    console.log(JSON.stringify({name:p.label,base:site.base,far,back,change,indoorChange,people:site.guests.people.length}));
    assert.ok(far>p.stage-.55 && far<p.stage-.36);
    assert.ok(back<-9.9 && change<.17 && indoorChange<.164);
    assert.ok(!indoorSpace(world,player));
    player._cit.dispose();
    const shadow=site.room.children.find(m=>m.isInstancedMesh&&m.material.color?.getHex()===0x100710);
    if(p===DOG) assert.ok(shadow?.count>0);
    world.clubs.update(p.x+100,p.z);
    if(shadow) assert.ok(!shadow.parent);
    assert.ok(!site.guests && !site.room.visible);
  }
});

test('two game clients preserve club elevations through the actual state codec and remote pose',async()=>{
  async function client(id) {
    const {connectCity,CityNetWS}=await import('../js/netcity.js?test-club-'+id);
    CityNetWS._connect=async()=>{};
    const session=await connectCity('guest'+id,{ticket:'loopback',character:{}});
    session._scene=new Scene();
    return session;
  }
  const a=await client('a'),b=await client('b');
  for(const [sender,peer] of [[a,b],[b,a]]) {
    sender.net.sendState=s=>peer._peerState('guest',JSON.parse(JSON.stringify(s)));
    for(const p of CLUBS) {
      for(const v of [-1,1,3.8,7.44,p.stage-3,3.8,1,-1]) {
        const pos=p.at(0,v),y=217+rise(p,v);
        const player={pos,y,speed:0,walkT:1,heading:p.angle-Math.PI};
        sender._sendState({player});
        peer._updateRemotes(.15,{player});
        const guest=peer.remotes.get('guest').cit.group;
        assert.ok(guest.visible && Math.abs(guest.position.y-y)<.006);
        assert.ok(Math.hypot(guest.position.x-pos.x,guest.position.z-pos.z)<.008);
      }
    }
    peer._peerState('guest',null);
  }
});

test('one live decoder with a parked car, no change to presets, retry and release',async t=>{
  const {CarRadio}=await import('../js/carradio.js');
  const {ClubSound}=await import('../js/clubs/audio.js');
  const {audioGraph,initAudio}=await import('../js/audio.js');
  const win=globalThis.window,doc=globalThis.document,Audio=globalThis.Audio;
  const streams=new Set();
  t.mock.timers.enable({apis:['setTimeout']});
  globalThis.window=new EventTarget();
  globalThis.document=new EventTarget();
  const param=()=>({value:0,setTargetAtTime(v){this.value=v}});
  function node() {
    return {
      gain:param(),pan:param(),Q:param(),frequency:param(),delayTime:param(),threshold:param(),
      knee:param(),attack:param(),release:param(),ratio:param(),targets:new Set(),
      connect(to){this.targets.add(to);return to;},
      disconnect(to){if(to)this.targets.delete(to);else this.targets.clear();},
      getByteFrequencyData(a){a.fill(135);},
    };
  }
  window.AudioContext=class {
    state='running'; sampleRate=44100; currentTime=1; destination=node();
    createGain=node; createBiquadFilter=node; createMediaElementSource=node;
    createAnalyser=node; createChannelSplitter=node; createDelay=node;
    createStereoPanner=node; createConvolver=node; createDynamicsCompressor=node;
    createBuffer(channels,n){return {getChannelData:()=>new Float32Array(n)}}
  };
  globalThis.Audio=class {
    play(){streams.add(this);this.onplaying();return Promise.resolve()}
    pause(){streams.delete(this)}
    removeAttribute(){}
    load(){}
  };
  const sound=new ClubSound(),radio=new CarRadio(audioGraph);
  t.after(()=>{
    sound.stop(true);radio.stop(true);
    globalThis.Audio=Audio;globalThis.window=win;globalThis.document=doc;
  });
  const dir={x:BAR.s,z:BAR.c},car=BAR.at(0,-12);
  const site={p:BAR,base:0,inside:(x,z)=>BAR.local(x,z).v>0};
  function at(v) {
    const player={pos:BAR.at(0,v),y:rise(BAR,v)};
    sound.update(site,player,dir,true,radio,.05);
    radio.frame(null,false,player.pos,player.pos,dir,0,{club:true,gain:.05,hz:275});
  }
  // An autoplay block before the first gesture must be recoverable.
  at(-3);
  assert.equal(sound.rx.status,'blocked');
  window.dispatchEvent(new Event('pointerdown'));
  assert.equal(sound.rx.status,'live');
  assert.equal(streams.size,1);
  assert.equal(sound.rx.media.crossOrigin,'anonymous');
  window.dispatchEvent(new Event('offline'));
  assert.equal(streams.size,0);
  window.dispatchEvent(new Event('online'));
  assert.equal(streams.size,1);
  sound.rx.media.onerror();
  assert.equal(streams.size,0);
  t.mock.timers.tick(2001);
  assert.equal(sound.rx.status,'live');
  at(-45); t.mock.timers.tick(100);
  assert.equal(streams.size,0);
  initAudio();
  radio.enter(car,()=>.9);
  const original=radio.mix, song=radio.media, outputs=original.input.targets.size;
  assert.equal(radio.station.name,'Evropa 2');
  at(-6); at(4); at(21);
  assert.equal(streams.size,1);
  assert.equal(sound.shared.input,original.input);
  assert.equal(original.input.targets.size,outputs+1);
  assert.equal(sound.rx.media,null);
  at(-41);
  assert.equal(radio.media,song);
  assert.equal(original.input.targets.size,outputs);
  assert.equal(radio.volume,60);
  at(4);
  radio.stop(true);
  at(5);
  assert.equal(sound.rx.status,'live');
  assert.equal(streams.size,1);
  document.hidden=true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(streams.size,0);
  assert.equal(sound.place,null);
});
