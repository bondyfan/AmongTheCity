import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';

register(new URL('./three-alias.mjs', import.meta.url));
const { Texture } = await import('three');
const { loadHG } = await import('../js/characters/hg.js');
const { coarseRoots } = await import('../js/characters/hg-roots.js');
const { clearPeople } = await import('../js/characters/avatars.js');
const { trimHG } = await import('../js/characters/hg-hair.js');
const { packVertices, vertexLayout } = await import('../js/webgpu/geometry.js');
const read = file => readFile(new URL('../public/assets/people/'+file, import.meta.url));

test('lower LODs raise just the opaque HG cap along the normal, keeping lashes, face and cards fixed', () => {
  const uv = [26994,55500, 26500,55900, 30245,53660, 26994,55500, 26994,42150];
  const feature = [2,2,2,1,2];
  for (const level of [1,2]) {
    const root=coarseRoots(uv,feature,level);
    assert.ok(root[0]<0);
    assert.equal(root.filter(x=>x!==0).length,1);
  }
});

test('HG roots follow a welded hairline and only the packed surface changes across LODs', async t => {
  t.mock.method(globalThis, 'fetch', async file => new Response(await read(file)));
  t.after(() => clearPeople());
  const bank=JSON.parse(await read('hg/manifest.json'));
  const examples=bank.avatars.filter(a=>['hg_tara','hg_hugo','hg_marek','hg_adam'].includes(a.id));
  assert.equal(examples.length,4);
  for (const e of examples) {
    const av=await loadHG('',e,new Texture(),false);
    av.hiUsers=1;
    av.selectDetail(1,av.geometry);
    await av.detailWait;
    await av.streetWait;
    for (const g of [av.streetGeometry ?? av.geometry,av.farGeometry]) {
      const { position,normal,feature,hgRoot,uv }=g.attributes;
      const src=position.array.slice();
      const data=packVertices(g.attributes);
      assert.deepEqual(position.array,src);
      assert.ok(hgRoot.array.some(n=>n<0));
      for (let i=0;i<position.count;i++) {
        const lift=-hgRoot.getX(i)*.0001;
        if (lift) assert.equal(feature.getX(i),2);
        assert.equal(data[12*i+6],Math.fround(lift ? 26500/65535 : uv.getX(i)));
        assert.equal(data[12*i+7],Math.fround(lift ? 55900/65535 : uv.getY(i)));
        assert.equal(data[12*i+3],feature.getX(i));
        for (let j=0;j<3;j++) {
          const target=src[3*i+j]+lift*normal.getComponent(i,j);
          assert.ok(Math.abs(target-data[12*i+j])<1e-6);
        }
      }
    }
    const g=av.nearGeometry;
    const { hgRoot,feature,position:p,uv }=g.attributes;
    const packed=packVertices(g.attributes);
    assert.equal(packed.byteLength,p.count*vertexLayout.arrayStride);
    let scalp=0, edge=0, covered=0, locks=0, brows=0, seam=0;
    const seen=new Map();
    for (let i=0;i<p.count;i++) {
      const root=hgRoot.getX(i), f=feature.getX(i), tag=packed[i*12+3];
      if (!root) {
        assert.equal(tag,f);
        if (f===2) brows++;
        continue;
      }
      assert.equal(f,2);
      if (root===127) {
        assert.equal(tag,5);
        assert.ok(uv.getX(i)<.5);
        locks++;
        continue;
      }
      assert.ok(uv.getX(i)>.5 && tag>=3 && tag<=4);
      const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
      if (seen.has(key)) {
        assert.equal(root,seen.get(key));
        if (root===126) seam++;
      }
      seen.set(key,root);
      scalp++;
      if (root===1) edge++;
      if (root===126) covered++;
    }
    assert.ok(locks && brows && edge && covered && seam && scalp>edge+covered,e.id);
    for (const i of trimHG(g).index.array) assert.equal(hgRoot.getX(i),0,e.id);
  }
});
