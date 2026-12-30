import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { BufferGeometry, BufferAttribute, Texture, Vector3 } from '../libs/three.module.js';
import { hgFigure, applyHGFigure, matchesHGSource } from '../js/characters/hg-figure.js';

const bank = JSON.parse(await readFile(new URL('../public/assets/people/hg/manifest.json',import.meta.url)));
const kamila = bank.avatars.find(m=>m.id==='hg_kamila');
const profile = (overrides={}) => hgFigure({...kamila,...overrides},.90865);

test('HG silhouettes keep adult age bands, build variety and identity across outfit choices',()=>{
  for (const meta of [{kind:'child'},{sex:'m'},{hg:false},{ageYears:17},{ageYears:51},
    {ageYears:'25'},{ageYears:NaN},{ageYears:undefined,age:'old'}]) assert.equal(profile(meta),null);
  assert.ok(profile({ageYears:18}).shape>profile({ageYears:39}).shape);
  assert.ok(profile({ageYears:39}).shape>profile({ageYears:50}).shape);
  assert.ok(profile({ageYears:null,age:'young'}).shape>profile({ageYears:null,age:'adult'}).shape);
  const people=bank.avatars.filter(m=>hgFigure(m,.9));
  assert.equal(people.length,41);
  assert.equal(people.filter(m=>m.build==='full').length,7);
  assert.equal(new Set(people.map(m=>hgFigure(m,.9).shape)).size,people.length);
  for (const m of people) {
    const body=hgFigure(m,.9);
    assert.deepEqual(body,hgFigure({...m,style:'work',tone:3},.9));
    if (m.build==='full') assert.ok(body.legs<0 && body.waist>0);
  }
});

function surface() {
  const g = new BufferGeometry();
  const points=[.08,.89,.14, -.08,.89,.14, .2,.7,0, .2,.7,0, .16,.32,.05,
    .13,1.53,.1, .2,.09,.04, .52,.9,.03, .17,1.06,0];
  const n=points.length/3;
  g.setAttribute('position',new BufferAttribute(new Float32Array(points),3));
  g.setAttribute('normal',new BufferAttribute(new Int8Array(n*3).fill(73),3,true));
  g.setAttribute('feature',new BufferAttribute(new Int8Array([1,1,1,-1,1,1,0,1,0]),1));
  return g;
}

test('HG shaping preserves contacts, face, UV splits and the original motion and face checks',()=>{
  const g=surface(), p=g.attributes.position, raw=p.clone();
  const points=[0,p.count>>1,p.count-1].flatMap(i=>[raw.getX(i),raw.getY(i),raw.getZ(i)]);
  const matches=(value,i)=>value===points[i];
  applyHGFigure(g,profile());
  assert.ok(p.getZ(0)>raw.getZ(0)+.02);
  assert.equal(p.getX(0),-p.getX(1));
  assert.equal(p.getZ(0),p.getZ(1));
  assert.ok(p.getX(2)<raw.getX(2));
  assert.equal(p.getX(2),p.getX(3));
  assert.deepEqual(p.array.slice(15,24),raw.array.slice(15,24));
  assert.ok(matchesHGSource(p,matches));
  assert.equal(matchesHGSource(p,(v,i)=>v===points[i]+.01),false);
  p.setZ(0,p.getZ(0)+.001);
  assert.equal(matchesHGSource(p,matches),false);
  const layers=surface();
  layers.attributes.position.setXYZ(1,.08,.89,.14);
  layers.attributes.feature.setX(0,0).setX(1,-1);
  applyHGFigure(layers,profile());
  const cloth=layers.attributes.position;
  assert.ok(cloth.getZ(0)>cloth.getZ(1)+.008,'the back of the jacket clears the shorts');
});

test('The fitted shell skips retained vertices and uses the same shape as the rest pose',()=>{
  const base=surface(), fitted=surface(), raw=base.attributes.position.array.slice();
  fitted.attributes.feature.array.fill(-5,2);
  applyHGFigure(base,profile());
  applyHGFigure(fitted,profile(),2);
  const dst=fitted.attributes.position.array;
  assert.deepEqual(dst.slice(0,6),raw.slice(0,6));
  assert.deepEqual(dst.slice(6),base.attributes.position.array.slice(6));
  const full=surface();
  applyHGFigure(full,profile({build:'full'}));
  assert.ok(full.attributes.position.getX(2)>raw[6]);
  assert.ok(full.attributes.position.getX(8)>raw[24]);
});

test('wide hems keep the winding of the thin triangles in simplified street and far meshes',async t=>{
  register(new URL('./three-alias.mjs',import.meta.url));
  const {loadHG}=await import('../js/characters/hg.js');
  const {clearPeople}=await import('../js/characters/avatars.js');
  t.mock.method(globalThis,'fetch',async f=>new Response(await readFile(new URL('../public/assets/people/'+f,import.meta.url))));
  t.after(clearPeople);
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  function face(p,i,j,k,out) {
    a.fromBufferAttribute(p,i);
    b.fromBufferAttribute(p,j).sub(a);
    c.fromBufferAttribute(p,k).sub(a);
    return out.crossVectors(b,c);
  }
  const before=new Vector3(), after=new Vector3();
  for (const id of ['hg_maya','hg_dorota','hg_radka','hg_abby']) {
    const meta=bank.avatars.find(m=>m.id===id);
    // Load the source without a shape, then compare the same triangles in place.
    const av=await loadHG('',{...meta,ageYears:65},new Texture(),true);
    av.selectStreet?.(1);
    await av.streetWait;
    if (meta.street) assert.ok(av.streetGeometry);
    const shape=hgFigure(meta,av.rig.worldP[1]);
    assert.ok(shape);
    for (const g of [av.streetGeometry??av.geometry,av.farGeometry]) {
      const p=g.attributes.position, raw=p.clone(), idx=g.index.array;
      applyHGFigure(g,shape);
      for (let n=0;n<idx.length;n+=3) {
        const i=idx[n], j=idx[n+1], k=idx[n+2];
        face(raw,i,j,k,before);
        if (before.lengthSq()>1e-20) assert.ok(before.dot(face(p,i,j,k,after))>0,id+' triangle '+n/3);
      }
    }
    av.disposeStreet?.();
  }
});
