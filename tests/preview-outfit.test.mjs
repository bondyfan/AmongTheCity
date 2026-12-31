import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const {Texture}=await import('three');
const {loadHG}=await import('../js/characters/hg.js');
const {clearPeople}=await import('../js/characters/avatars.js');
const {previewHead,previewOutfit}=await import('../js/characters/preview-outfit.js');
const read=file=>readFile(new URL('../public/assets/people/'+file,import.meta.url));

test('every HG picker identity keeps its face and wears the same cut without modifying the street mesh',async t=>{
  const {avatars}=JSON.parse(await read('hg/manifest.json'));
  t.mock.method(globalThis,'fetch',async file=>new Response(await read(file)));
  t.after(()=>clearPeople());
  const people=[];
  for (const meta of avatars) people.push(await loadHG('',meta,new Texture(),true));
  const short=people.find(av=>av.id==='hg_kamila');
  for (const street of [false,true]) {
    if (street) {
      short.selectStreet();
      await short.streetWait;
      assert.ok(short.streetGeometry);
    }
    const cuts=new Map();
    for (const av of people) {
      const actor={avatar:av}, original=av.geometry, source=original.attributes.position.array.slice();
      const head=previewHead(original,av);
      assert.ok(head.index.count>0 && head.index.count<original.index.count,av.id);
      assert.ok(head.index.array.every(i=>head.attributes.feature.getX(i)>0),av.id);
      const body=previewOutfit(actor);
      const {position,feature}=body.attributes;
      assert.ok(position.array.every(Number.isFinite),av.id);
      assert.equal(previewOutfit(actor),body);
      assert.ok(body.index.array.every(i=>i<position.count),av.id);
      if (!cuts.has(av.sex)) cuts.set(av.sex,body.index.array);
      assert.deepEqual(body.index.array,cuts.get(av.sex),av.id);
      let bottom=Infinity,top=0;
      for(let i=0;i<position.count;i++){
        if (feature.getX(i)===-1) bottom=Math.min(bottom,position.getY(i));
        if (feature.getX(i)===0) top=Math.max(top,position.getY(i));
      }
      assert.ok(top>av.rig.worldP[13]-.06,av.id);
      assert.ok(av.sex==='f' ? bottom>.48 && bottom<.8 : bottom<.2,av.id);
      const before=position.array.slice();
      actor.preview={size:{cm:170,kg:112,age:30}};
      assert.notDeepEqual(previewOutfit(actor).attributes.position.array,before,av.id);
      actor.preview=undefined;
      assert.deepEqual(previewOutfit(actor).attributes.position.array,before,av.id);
      assert.deepEqual(original.attributes.position.array,source,av.id);
    }
    assert.equal(cuts.size,2);
  }
  t.diagnostic('Checked '+people.length+' characters on both clothing detail levels');
});
