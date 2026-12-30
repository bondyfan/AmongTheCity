import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { readActivewear, fitSurface } from '../js/webgpu/activewear.js';
import { readShorts } from '../js/webgpu/shorts.js';
import { streetClothes } from '../js/characters/street-clothes.js';
import { tailor } from '../scripts/people/shorts-pattern.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const {Texture}=await import('three');
const {loadHG}=await import('../js/characters/hg.js');
const {clearPeople}=await import('../js/characters/avatars.js');
const read=f=>readFile(new URL('../public/assets/people/'+f,import.meta.url));
const {avatars}=JSON.parse(await read('hg/manifest.json'));
async function unzip(path) {
  const b=gunzipSync(await read(path));
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}

async function detailed(meta) {
  const av=await loadHG('',meta,new Texture(),false);
  av.hiUsers=1;
  av.selectDetail(1,av.geometry);
  await av.detailWait;
  await av.streetWait;
  return av;
}

test('HG portrait fits each adult jaw in all LODs, preserves eyes, nose, and unrelated faces',async t=>{
  t.mock.method(globalThis,'fetch',async f=>new Response(await read(f)));
  t.after(clearPeople);
  let faces=0;
  for (const meta of avatars) {
    if (meta.sex!=='f') {
      const av=await loadHG('',meta,new Texture(),true);
      assert.equal(av.hgPortrait,null);
      assert.equal(av.material.userData.portraitY,undefined);
      continue;
    }
    const av=await detailed(meta);
    const y=av.hgPortrait.eyeY;
    assert.ok(y>av.rig.worldP[16]+.05 && y<av.rig.worldP[16]+.08,meta.id);
    assert.equal(av.material.userData.portraitY,y);
    assert.equal(av.farMaterial.userData.portraitY,y);
    const base=await unzip(meta.file), header=4+53*12;
    const view=new DataView(base);
    const far=meta.street ? header : header+8+23*view.getUint32(header,true)+2*view.getUint32(header+4,true);
    const levels=[[av.nearGeometry,await unzip(meta.detail),4],
      meta.street?[av.streetGeometry,await unzip(meta.street),4]:[av.geometry,base,header],
      [av.farGeometry,base,far]];
    for (const [g,data,start] of levels) {
      const {position:p,feature,uv,normal}=g.attributes;
      // The packed preceding LOD can end on an odd byte boundary.
      const src=new Int16Array(data.slice(start+8,start+8+p.count*6));
      let moved=0,eyes=0;
      for(let i=0;i<p.count;i++){
        const py=Math.fround(src[3*i+1]/16000);
        if (py<y-.165) continue;
        const dy=p.getY(i)-py,dx=p.getX(i)-Math.fround(src[3*i]/16000),dz=p.getZ(i)-Math.fround(src[3*i+2]/16000);
        if (feature.getX(i)===1 && uv.getX(i)>.375 && uv.getX(i)<.5 && uv.getY(i)<.25) eyes++;
        if (!(dy||dx||dz)) continue;
        assert.ok(py<y-.049 && feature.getX(i)===1 && uv.getX(i)>.5,meta.id);
        assert.ok(Math.abs(dx)<.003 && dy>=0 && dy<.008 && dz>=0 && dz<.006,meta.id);
        assert.ok(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))>.98);
        moved++;
      }
      assert.ok(moved && eyes,meta.id);
    }
    av.disposeStreet?.();av.disposeDetail?.();faces++;
  }
  assert.equal(faces,60);
});

test('raised hems use two closed leg loops, a waistband and the right rig, without changing leggings or the far batch',async t=>{
  t.mock.method(globalThis,'fetch',async f=>new Response(await read(f)));
  t.after(clearPeople);
  let selected=0;
  for (const meta of avatars.filter(m=>m.sex==='f')) {
    const av=await loadHG('',meta,new Texture(),false);
    const kits=Array.from({length:96},(_,seed)=>streetClothes(av,{street:true,seed})?.activewear);
    const kit=kits.find(k=>k?.hem);
    if (!kit) continue;
    selected++;
    assert.ok(meta.ageYears>=18);
    assert.ok(kits.every(k=>!k?.hem || (k.rows[9]===8&&k.rows[11]===32)));
    const leggings=kits.find(k=>k?.rows[9]===7);
    assert.ok(leggings && !leggings.hem);
    av.hiUsers=1;
    av.selectDetail(1,av.geometry);
    await av.detailWait;await av.streetWait;
    const data=await unzip(kit.hem), hems=readShorts(data), parts=readActivewear(await unzip(kit.url));
    assert.throws(()=>readShorts(data.slice(0,-2)));
    for (const [l,g] of [av.nearGeometry,av.streetGeometry,av.farGeometry].entries()) {
      const part=parts[l], hem=hems[l];
      const plain=fitSurface(g,part,leggings,hem);
      assert.equal(plain.attributes.position.count,part.n);
      const dressed=fitSurface(g,part,kit,hem);
      if (l===2) {
        assert.equal(dressed.userData.hgHem,undefined);
        assert.equal(dressed.userData.crowdIndex.index,part.distant);
      } else {
        const {report,out}=tailor(plain,plain.index.array,Array.from(kit.rows),l===0);
        assert.equal(report.rings[0].length,2);
        assert.equal(report.rings[1].length,1);
        assert.ok(report.gapMM[1]>7 && report.gapMM[1]<12);
        assert.equal(hem.n,out.length);
        assert.ok(dressed.userData.hgHem);
        const p=dressed.attributes.position;
        assert.equal(p.count,part.n+hem.n);
        assert.ok(dressed.index.array.every(i=>i<p.count));
        if (p.count>65535) assert.ok(dressed.index.array instanceof Uint32Array);
        for (let i=0;i<hem.n;i++) for(let j=0;j<3;j++)
          assert.ok(Math.abs(p.array[(i+part.n)*3+j]-out[i][j])<.000033);
      }
    }
    av.disposeStreet?.();av.disposeDetail?.();
  }
  assert.equal(selected,4);
});
