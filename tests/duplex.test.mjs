import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeMap} from '../js/mapcodec.js';
import {heightsFromBytes} from '../js/mapgrid.js';
import {loadCity,pointInPolygon} from '../js/geo.js';
import {DUPLEX as p,MARKS,clubFootprint} from '../js/clubs/plan.js';
import {DOOR,LIFTS,levels,stair} from '../js/clubs/duplex/plan.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {CityWorld}=await import('../js/city.js');
const {Player}=await import('../js/player.js');
const {MusicClubs}=await import('../js/clubs/world.js');
const data=f=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+f,import.meta.url)));
const tile=decodeMap(data('tiles/-20_-2.atc'));
const terrain=heightsFromBytes(data('terrain/-20_-2.atg'),241);
const {abs,hypot,PI}=Math;

test('Prague venue, street marker and paired lifts fit the actual CZ entrance bay',()=>{
  const shell=structuredClone(tile.buildings.find(b=>b.n==='Desirred'));
  const [x,z]=tile.venues.find(v=>v.n==='Duplex').p;
  const marker=MARKS.find(m=>m.label===p.label);
  assert.ok(hypot(marker.x-x,marker.z-z)<3);
  const old=structuredClone(shell);
  clubFootprint(shell);
  assert.equal(shell.n,old.n);
  assert.deepEqual(shell.i,old.i);
  assert.equal(shell.o.length,old.o.length+4);
  for(const u of LIFTS)for(let v=0;v<=6;v+=.1) {
    const pt=p.at(u,v);
    assert.ok(!pointInPolygon(pt.x,pt.z,shell.o),JSON.stringify({u,v}));
  }
});

test('street, both lifts, spiral staircase, both terraces, gallery and lower room are connected',async t=>{
  const data={...tile};
  for(const [key,list] of Object.entries(tile))if(Array.isArray(list)) {
    data[key]=list.filter(f=>{
      let path=f.p||f.o||f;
      if(!Array.isArray(path[0]))path=[path];
      return path.some(([x,z])=>hypot(x-p.x,z-p.z)<110);
    });
  }
  const city=await loadCity('data:application/json,'+encodeURIComponent(JSON.stringify(data)));
  const scene=new Scene(),world=new CityWorld(scene,city);
  world.terrain.grids.set('-20,-2',terrain);
  const win=globalThis.window,doc=globalThis.document;
  globalThis.window=new EventTarget();
  globalThis.document=new EventTarget();
  globalThis.document.createElement=doc.createElement;
  t.after(()=>{globalThis.window=win;globalThis.document=doc});
  const clubs=world.clubs=new MusicClubs(scene,world);
  const start=p.at(DOOR,-5);
  const player=new Player(scene,start.x,start.z,p.angle-PI,'duplex-test');
  player.y=world.heightAt(start.x,start.z);
  const pos=()=>p.local(player.pos.x,player.pos.z);
  clubs.update(start.x,start.z);
  const site=clubs.duplex;
  assert.equal(site,clubs.near);
  for(const [j,lift] of LIFTS.entries()){
    const u=DOOR+(j?1:-1)*.5;
    assert.equal(site.action({u,v:5.2},0).lift,lift);
    assert.equal(site.action({u,v:9.7},levels[2]).lift,lift);
  }
  const verify=i=>assert.ok(abs(player.y-site.base-levels[i])<.17,
    JSON.stringify({i,pos:pos(),y:player.y-site.base}));
  const go=(u,v)=>{
    for(let n=0;n<1000;n++){
      const q=pos(),du=u-q.u,dv=v-q.v;
      if(hypot(du,dv)<.083)return;
      const dt=.02;
      clubs.update(player.pos.x,player.pos.z);
      player.update(dt,{input:{moveX:0,moveZ:-1,keys:new Set()},
        camYaw:p.angle+Math.atan2(-du,-dv),world});
    }
    assert.fail(JSON.stringify({target:[u,v],actual:pos(),y:player.y-site.base}));
  };
  const walk=path=>path.forEach(([u,v])=>go(u,v));
  const ride=()=>{
    assert.ok(clubs.use(player));
    assert.ok(site.ride);
    for(let n=0;n<120;n++){
      const last=player.y;
      if(!site.carry(.05,player))break;
      assert.ok(abs(last-player.y)<.62);
      assert.ok(clubs.inside(player.pos.x,player.pos.z,player.y));
    }
    assert.equal(site.ride,null);
  };
  const spin=[];
  for(let n=0;n<=90;n++) {
    const a=PI*.25+n*2*PI/90;
    spin.push([stair.u+2.35*Math.cos(a),stair.v+2.35*Math.sin(a)]);
  }
  walk([[DOOR,1],[LIFTS[0],4.6]]);
  verify(0);
  assert.match(clubs.hint(player),/6\. patra/);
  ride();
  verify(2);
  walk([[LIFTS[0],15],[-14,15],[-12,15],[-12,26]]);
  verify(1);
  go(-12,15);verify(2);
  const access=[[-9,15],[-7,13],[1,13],[1,22],spin[0]];
  walk(access);walk(spin);verify(3);
  walk(spin);verify(4);
  go(-1,23);go(6,23);verify(4);
  go(-1,23);go(...spin[0]);spin.reverse();walk(spin);verify(3);
  const terrace=[[-1,23],[-7.8,23],[-7.8,18.5],[-14,18.5]];
  walk(terrace);verify(3);assert.match(clubs.hint(player),/Terasa/);
  walk(terrace.reverse());go(...spin[0]);walk(spin);verify(2);
  go(1,22);go(4,21);
  assert.match(clubs.hint(player),/tančit/);
  player.speed=0;
  clubs.use(player);assert.ok(site.dancing);
  for(let n=0;n<22;n++)clubs.animate(.033,player,{x:1,z:0},false,{});
  assert.ok(site.floors[2].crowd.people.length>=35);
  walk([[4,13],[9,9],[11,8],[11,4],[16,5],[16,16],[13,16]]);
  verify(2);
  walk([[9,16],[9,13],[1,13],[-7,13],[-9,15],[-14,15],[LIFTS[1],15],[LIFTS[1],10.6]]);
  ride();verify(0);
  walk([[DOOR,1],[DOOR,-4]]);
  assert.equal(clubs.inside(player.pos.x,player.pos.z,player.y),false);
  clubs.update(p.x+100,p.z);
  assert.ok(site.floors.every(f=>!f.crowd&&!f.root?.visible));
  player._cit.dispose();
});

test('all three original stereo loops have headroom and the correct bar length',async()=>{
  const {instrumental,tempos}=await import('../js/clubs/duplex/music.js');
  const ctx={createBuffer(channels,n,hz){
    const planes=Array.from({length:channels},()=>new Float32Array(n));
    return {duration:n/hz,getChannelData:j=>planes[j]};
  }};
  for(const i of [1,2,3]){
    const buffer=instrumental(ctx,i);
    assert.ok(abs(buffer.duration-32*60/tempos[i])<.00005);
    const l=buffer.getChannelData(0),r=buffer.getChannelData(1);
    let peak=0,power=0,width=0;
    for(let n=0;n<l.length;n++){
      peak=Math.max(peak,abs(l[n]),abs(r[n]));
      power+=l[n]**2+r[n]**2;
      width+=abs(l[n]-r[n]);
    }
    assert.ok(peak>.25&&peak<1,JSON.stringify({peak,i}));
    assert.ok(power/l.length>.002&&width/l.length>.005);
  }
});
