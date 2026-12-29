import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { setCatalog } from '../js/characters/cast.js';
import { encodeLook, decodeLook, validLook, describeLook, withCut, sanitizeLook, setLookFor, lookOf,
  saveMyLook, loadMyLook, missingModel, newPlayerLook, defaultLook } from '../js/characters/appearance.js';
import { FACE_COUNT, neutralFace, packFace, pedestrianFace, randomFace } from '../js/characters/face-code.js';
import { faceGroups } from '../js/characters/creator-face.js';
import { shapeBody } from '../js/characters/body-geometry.js';
import { parse, serialize } from '../js/savegame.js';
import { Room } from '../server-city/room.js';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE = await import('three');
const { loadHG } = await import('../js/characters/hg.js');
const { trimHG } = await import('../js/characters/hg-hair.js');
const { clearPeople, setPeopleReady } = await import('../js/characters/avatars.js');
const { makeCitizen } = await import('../js/citizen.js');
const { readFaceBank, faceBank, shapeFace, matchesFace, bindFace } = await import('../js/characters/face-geometry.js');
const read = file => readFile(new URL('../public/'+file,import.meta.url));
const {avatars} = JSON.parse(await read('assets/people/hg/manifest.json'));
const body='hg_gwen';

test('all 50 fields are distinct, reversible and inside the wire limit', () => {
  const cols=faceGroups.flatMap(([,rows])=>rows.map(([i])=>i)).sort((a,b)=>a-b);
  assert.deepEqual(cols,Array.from({length:FACE_COUNT},(_,i)=>i));
  assert.equal(encodeLook({body,face:neutralFace()}),'1-hg_gwen-hg_gwen');
  for (const i of cols) for (let n=-3;n<=3;n++) {
    if (!n) continue;
    const face=neutralFace();
    face[i]=n;
    const code=encodeLook({body:'hg_abcdefghi',face});
    assert.ok(code.length<40);
    assert.deepEqual(decodeLook(code),{body:'hg_abcdefghi',head:'hg_abcdefghi',face});
  }
  const face=pedestrianFace(33);
  assert.equal(encodeLook({body:'m01',face}),'');
  assert.deepEqual(decodeLook(encodeLook({body,face,cut:'wave'})),{head:body,body,face,cut:'wave'});
  assert.equal(encodeLook({body,face,head:'hg_ben'}),'');
  for (const bad of [false,{},[],[...face,0],Array(50),face.with(0,4),face.with(0,1.3)]) {
    assert.equal(encodeLook({body,face:bad}),'');
  }
  for (const code of ['3-gwen-'+'_'.repeat(25),'3-gwen-'+'b'.repeat(25),'3-gwen-'+'a'.repeat(24),
    '3-gwen-x'+packFace(face),'3-gwen-'+packFace(face)+'-crop']) assert.equal(sanitizeLook(code),'');
});

test('v3 survives profile validation, a missing avatar, save reload and authenticated room pinning', t => {
  const face=pedestrianFace(795), look=encodeLook({body,face});
  const disk=new Map();
  globalThis.localStorage={getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)};
  t.after(()=>{delete globalThis.localStorage;setCatalog([]);});
  setCatalog(avatars);
  assert.equal(validLook(look),look);
  assert.deepEqual(describeLook(look).face,face);
  saveMyLook(look);
  setCatalog([]);
  assert.ok(missingModel(loadMyLook()));
  const saved=parse(serialize({v:3,look:loadMyLook()})).state;
  assert.equal(saved.look,look);
  setCatalog(avatars);
  for (const mode of ['realistic','relaxed']) {
    const room=new Room(mode,mode,12);
    room.restore('p',{player:{ap:look,nm:'Guest',world:mode}},null,1,true);
    assert.ok(room.onState('p',{x:0,z:0,ap:'1-hg_tara-hg_tara',cut:'wave'}));
    const packet=room.players.get('p').lastState;
    const code=withCut(packet.ap,packet.cut);
    assert.deepEqual(decodeLook(code),{head:body,body,face,cut:'wave'});
    assert.equal(withCut(code,''),look);
    setLookFor('peer',code);
    assert.deepEqual(lookOf('peer').face,face);
  }
});

test('body proportions share the old wire limit and neutral controls keep the original version',t=>{
  setCatalog(avatars);
  t.after(()=>setCatalog([]));
  const face=pedestrianFace(82), proportions=[3,-3,-1,2], neutral=[0,0,0,0];
  for (const look of [{body},{body,face},{body:'hg_owen',preset:'frank'},{body:'hg_owen',preset:'frank',face}]) {
    const original=encodeLook(look);
    assert.equal(encodeLook({...look,proportions:neutral}),original);
    const code=encodeLook({...look,proportions});
    assert.ok(code.startsWith('5-') && code.length<40);
    assert.deepEqual(describeLook(code).proportions,proportions);
    assert.deepEqual(decodeLook(code).face,look.face ?? neutralFace());
    assert.equal(decodeLook(code).preset,look.preset);
    assert.equal(validLook(code),code);
    assert.equal(parse(serialize({v:3,look:code})).state.look,code);
    const room=new Room('realistic','realistic',12);
    room.restore('p',{player:{ap:code,nm:'Guest',world:'realistic'}},null,1,true);
    assert.ok(room.onState('p',{x:0,z:0,ap:'1-hg_tara-hg_tara',cut:'wave'}));
    assert.equal(room.players.get('p').lastState.ap,code);
    const styled=withCut(code,'wave');
    assert.deepEqual(decodeLook(styled),{...decodeLook(code),cut:'wave'});
    assert.equal(withCut(styled,''),code);
    assert.equal(validLook(styled),styled);
    assert.equal(encodeLook({...decodeLook(code),proportions:neutral}),original);
  }
  const longest=encodeLook({body:'hg_abcdefghi',face,proportions});
  assert.equal(longest.length,39);
  assert.equal(withCut(longest,'crest').length,39);
  assert.equal(withCut(withCut(longest,'crest'),''),longest);
  assert.deepEqual(decodeLook(longest).proportions,proportions);
  for (const bad of [false,{},[],[...proportions,1],Array(4),proportions.with(1,4),proportions.with(1,1.3)]) {
    assert.equal(encodeLook({body,proportions:bad}),'');
  }
  for (const bad of [longest+'a',longest.slice(0,-1),longest.slice(0,-2)+'bb',longest.slice(0,-1)+'_']) {
    assert.equal(sanitizeLook(bad),'');
  }
  assert.equal(encodeLook({body:'m01',proportions}),'');
  assert.equal(encodeLook({body,proportions,head:'hg_owen'}),'');
});

test('randomization preserves locks and does not consume any pedestrian randomness', () => {
  const original=pedestrianFace(1);
  assert.deepEqual(pedestrianFace(1),original);
  assert.notDeepEqual(pedestrianFace(2),original);
  const locks=new Set([0,5,45]);
  const result=randomFace(original,locks,()=>.5);
  assert.deepEqual(result,original.map((v,i)=>locks.has(i) ? v : 0));
});

test('every shipped field moves real geometry at every LOD and leaves the shared model intact', async t => {
  t.mock.method(globalThis,'fetch',async file=>new Response(await read(file.replace(/^\//,''))));
  t.after(()=>clearPeople());
  for (const entry of avatars.filter(a=>a.creator)) {
    const av=await loadHG('/assets/people/',entry,new THREE.Texture(),false);
    av.hiUsers=1;
    av.selectDetail(0,av.geometry);
    await av.detailWait;
    await av.streetWait;
    const bank=await faceBank(entry.id);
    assert.ok(bank,entry.id);
    const levels = [av.nearGeometry,av.streetGeometry ?? av.geometry,av.farGeometry];
    assert.deepEqual(levels.map(g=>g.userData.hgLevel),[0,1,2]);
    for (const g of levels) {
      const {position,normal,feature,skinWeight,skinIndex}=g.attributes;
      const level=bank[g.userData.hgLevel];
      assert.ok(matchesFace(g,level));
      for (const {indices,move} of level.fields) {
        assert.ok(indices.length && move.some(Boolean));
        assert.ok(indices.every(i=>feature.getX(i)===1 && position.getY(i)>av.height-.4),entry.id);
      }
      const src=position.array.slice(), norm=normal.array.slice();
      const a=shapeFace(g,level,pedestrianFace(91)), b=shapeFace(g,level,pedestrianFace(92));
      assert.equal(a.index,g.index);
      assert.equal(a.attributes.skinWeight,skinWeight);
      assert.equal(a.attributes.skinIndex,skinIndex);
      const trimmed=trimHG(a);
      assert.equal(trimHG(a),trimmed);
      assert.equal(trimmed.attributes.position,a.attributes.position);
      assert.equal(trimmed.attributes.skinIndex,skinIndex);
      assert.equal(trimmed.attributes.skinWeight,skinWeight);
      // Every non-hair index survives, in order. Even the coarse mesh
      // keeps the eyebrows, which share feature 2 with the scalp.
      const skin=i=>feature.getX(i)!==2;
      assert.deepEqual(trimmed.index.array.filter(skin),g.index.array.filter(skin));
      assert.ok(trimmed.index.array.some(i=>!skin(i)),entry.id);
      if (level.detail===0) assert.ok(trimmed.index.count < a.index.count,entry.id);
      assert.ok(a.attributes.position.array.some((v,i)=>v!==b.attributes.position.array[i]));
      assert.ok(a.attributes.normal.array.some((v,i)=>v!==norm[i]));
      assert.ok(a.attributes.position.array.every((v,i)=>Math.abs(v-src[i])<.025));
      const face=neutralFace();
      face[13]=3;
      assert.equal(shapeFace(g,level,face,a),a);
      assert.ok(a.attributes.position.array.some((v,i)=>Math.abs(v-src[i])>.003));
      for (let i=0;i<position.count;i++) {
        if (feature.getX(i)!==1 || g.attributes.uv.getX(i)<=.375 ||
          g.attributes.uv.getX(i)>=.5 || g.attributes.uv.getY(i)>=.25) continue;
        const x=position.getX(i);
        assert.ok(Math.abs(a.attributes.position.getX(i))-Math.abs(x)>.003,entry.id+' iris');
      }
      const before=a.attributes.position.array.slice(), normals=a.attributes.normal.array.slice();
      const {hipY, shoulderY}=av.rig.dims;
      for (let k=0;k<4;k++) {
        shapeBody(a,av.rig.dims,[0,0,0,0].with(k,k%2 ? -3 : 3));
        const deformed=a.attributes.position.array;
        let delta=0;
        for (let j=0;j<before.length;j+=3) {
          assert.equal(deformed[j+1],before[j+1]);
          const change=Math.max(Math.abs(deformed[j]-before[j]),Math.abs(deformed[j+2]-before[j+2]));
          const h=(before[j+1]-hipY)/(shoulderY-hipY);
          if (h>1.18 || h<-.6) assert.equal(change,0);
          delta=Math.max(delta,change);
        }
        assert.ok(delta>.004 && delta<.075,entry.id+' body '+k+' delta '+delta);
        shapeFace(g,level,face,a);
        assert.deepEqual(a.attributes.position.array,before);
        assert.deepEqual(a.attributes.normal.array,normals);
      }
      assert.deepEqual(position.array,src);
      assert.deepEqual(normal.array,norm);
      assert.equal(shapeFace(g,bank[(g.userData.hgLevel+1)%3],face),g);
      a.dispose(); b.dispose();
    }
    if (entry.id===body) {
      const mesh={geometry:av.nearGeometry};
      const actor={parts:{cluster:mesh},avatar:av,dispose(){}};
      const set=bindFace(actor,pedestrianFace(234));
      assert.equal(mesh.hgFace(mesh.geometry),mesh.geometry);
      await faceBank(body);
      const near=mesh.hgFace(mesh.geometry);
      assert.ok(near.userData.shaped);
      assert.equal(near,mesh.hgFace(mesh.geometry));
      const motion=mesh.geometry.clone();
      motion.userData={};
      const animated=mesh.hgFace(motion);
      assert.ok(animated.userData.shaped);
      assert.equal(animated.attributes.skinIndex,motion.attributes.skinIndex);
      mesh.geometry=av.geometry;
      assert.ok(mesh.hgFace(mesh.geometry).userData.shaped);
      set(null);
      assert.equal(mesh.hgFace(mesh.geometry),mesh.geometry);
      actor.dispose(); motion.dispose();
    }
    av.disposeStreet?.();
    av.disposeDetail?.();
  }
});

test('two instances of one civilian keep independent seeded faces, and special roles stay fixed',async t=>{
  t.mock.method(globalThis,'fetch',async file=>new Response(await read(file.replace(/^\//,''))));
  const entry=avatars.find(a=>a.id===body);
  const av=await loadHG('/assets/people/',entry,new THREE.Texture(),false);
  setCatalog([entry]);
  setPeopleReady(true);
  const people=[];
  t.after(()=>{for(const person of people) person.dispose();clearPeople();setCatalog([]);});
  for (const seed of [120,121,120]) people.push(makeCitizen({avatar:body,seed},{faceDetail:true}));
  people.push(makeCitizen({avatar:body,seed:120,role:'police'},{faceDetail:true}));
  assert.equal(people[3].parts.cluster.hgFace,undefined);
  const meshes=people.slice(0,3).map(p=>p.parts.cluster);
  for (const mesh of meshes) mesh.hgFace(av.geometry);
  await faceBank(body);
  const camera={position:new THREE.Vector3()};
  const [a,b,c]=meshes.map(m=>m.hgFace(av.geometry,camera).attributes.position.array);
  assert.deepEqual(a,c);
  assert.ok(a.some((v,i)=>v!==b[i]));
  camera.position.z=30;
  assert.equal(meshes[0].hgFace(av.geometry,camera),av.geometry);
  camera.position.z=1;
  assert.deepEqual(meshes[0].hgFace(av.geometry,camera).attributes.position.array,a);
});

test('truncated or mismatched face data never becomes a usable bank',async()=>{
  const data=gunzipSync(await read('assets/creator/morph/hg_gwen.bin'));
  const copy=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
  assert.throws(()=>readFaceBank(copy.slice(0,-1)));
  new DataView(copy).setUint16(26,65535,true);
  assert.throws(()=>readFaceBank(copy));
});

test('Frank is an explicit preset with reversible edits and a pinned player code',t=>{
  const owen='hg_owen', preset='frank';
  const entry=avatars.find(a=>a.id===owen);
  setCatalog([entry]);
  t.after(()=>{setCatalog([]);setLookFor('frank-test','');});
  const frank={body:owen,head:owen,preset,face:neutralFace()};
  assert.equal(encodeLook(frank),'4-frank');
  assert.equal(encodeLook({body:owen,preset}),'4-frank');
  assert.equal(defaultLook('frank-test'),'1-hg_owen-hg_owen');
  assert.equal(newPlayerLook('frank-test'),'1-hg_owen-hg_owen');
  for (const bad of [{body},{head:body},{body,head:body},{cut:'other'},{preset:'other'},{face:[]}]) {
    assert.equal(encodeLook({...frank,...bad}),'');
  }
  for (const bad of ['4-frank-','4-owen','4-frank-'+'b'.repeat(25),'4-frank-'+'_'.repeat(25),
    '4-frank-'+packFace(pedestrianFace(17))+'-crop']) assert.equal(sanitizeLook(bad),'');
  for (const look of [frank,{...frank,face:pedestrianFace(765)}]) {
    const code=encodeLook(look);
    assert.ok(code.length<40);
    assert.equal(validLook(code),code);
    assert.deepEqual(decodeLook(code),look);
    assert.equal(describeLook(code).preset,preset);
    assert.equal(parse(serialize({v:3,look:code})).state.look,code);
    const room=new Room('realistic','realistic',12);
    room.restore('p',{player:{ap:code,nm:'Guest',world:'realistic'}},null,1,true);
    assert.ok(room.onState('p',{x:0,z:0,ap:'1-hg_owen-hg_owen',cut:'crop'}));
    const packet=room.players.get('p').lastState;
    setLookFor('frank-test',withCut(packet.ap,packet.cut));
    assert.deepEqual(lookOf('frank-test'),{...look,cut:'crop'});
    setCatalog([]);
    assert.ok(missingModel(code));
    assert.equal(sanitizeLook(code),code);
    setCatalog([entry]);
  }
});

test('Frank keeps the original meshes untouched through edits, reset and LOD switches',async t=>{
  t.mock.method(globalThis,'fetch',async f=>new Response(await read(f.replace(/^\//,''))));
  const entry=avatars.find(a=>a.id==='hg_owen');
  const av=await loadHG('/assets/people/',entry,new THREE.Texture(),false);
  av.hiUsers=1;
  av.selectDetail(0,av.geometry);
  await Promise.all([av.detailWait,av.streetWait]);
  const mesh={geometry:av.nearGeometry};
  let releases=0;
  const actor={parts:{cluster:mesh},avatar:av,dispose(){releases++;}};
  t.after(()=>{actor.dispose();clearPeople();});
  const update=bindFace(actor,neutralFace(),null,'frank');
  await actor.faceWait;
  for (const g of [av.nearGeometry,av.streetGeometry ?? av.geometry,av.farGeometry]) {
    mesh.geometry=g;
    const original=g.attributes.position.array.slice(), colors=g.attributes.color.array.slice();
    const first=g.attributes.position.count, near=g.userData.hgLevel===0;
    const result=mesh.hgFace(g);
    assert.ok(result.userData.shaped);
    const {position,skinWeight,skinIndex}=result.attributes;
    assert.equal(position.count>first,near);
    for (const a of Object.values(result.attributes)) assert.equal(a.count,position.count);
    assert.ok(result.index.array.every(i=>i<position.count));
    for (let i=first;i<position.count;i++) {
      assert.equal(skinWeight.getX(i),1);
      assert.equal(skinIndex.getX(i),5);
    }
    const rest=position.array.slice();
    assert.ok(rest.every(Number.isFinite));
    assert.ok(original.some((v,i)=>Math.abs(rest[i]-v)>.002));
    update(pedestrianFace(184));
    assert.equal(mesh.hgFace(g),result);
    assert.ok(position.array.some((v,i)=>v!==rest[i]));
    update(neutralFace());
    assert.deepEqual(mesh.hgFace(g).attributes.position.array,rest);
    assert.deepEqual(g.attributes.position.array,original);
    assert.deepEqual(g.attributes.color.array,colors);
  }
  actor.dispose();
  actor.dispose();
  assert.equal(releases,1);
  assert.equal(mesh.hgFace(mesh.geometry),mesh.geometry);
});
