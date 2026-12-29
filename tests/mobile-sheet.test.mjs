import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
Object.defineProperty(globalThis,'navigator',{value:{ maxTouchPoints:5, userAgent:'iPhone' },configurable:true});
const { CanvasTexture } = await import('three');
const { mobileSheets, deferSheet, sheetCanvas } = await import('../js/loading/mobile-sheet.js');
const { Textures } = await import('../js/webgpu/textures.js');
const { ResourceCache } = await import('../js/webgpu/geometry.js');
const { atlasMark, releaseMark, setWordmarkRenderer } = await import('../js/wordmarkatlas.js');

function canvas() {
  const ctx = { painted:[], save(){}, restore(){}, setTransform(){}, clearRect(){}, fillRect(){},
    measureText:()=>({width:200}), fillText(text){ this.text=text; },
    drawImage(src,x,y){ this.painted.push([src.getContext().text,x,y]); },
  };
  let w=256;
  return { get width(){ return w; }, set width(v){ w=v; ctx.painted=[]; },
    height:128, getContext(){ return ctx; } };
}

function uploads() {
  const cache = new ResourceCache(), copies = [];
  const target = { plain:{}, device:{ limits:{maxTextureDimension2D:8192}, queue:{
    copyExternalImageToTexture({source}, {texture}, size) {
      assert.deepEqual(size, [source.width,source.height]);
      assert.deepEqual(size, [texture.width,texture.height]);
      copies.push(structuredClone(source.getContext().painted));
    },
  } }, create:(width,height)=>({width,height,destroy(){}}), mips:{generate(){}}, group:()=>({}) };
  return { write:map=>Textures.prototype.map.call(target,cache,map), cache, copies, target };
}

test('only opt-in sources are released, clones and a second device keep the original pixels', () => {
  const cv=canvas(), map=new CanvasTexture(cv), {write,copies,cache}=uploads();
  mobileSheets(false);
  assert.equal(deferSheet(map,()=>assert.fail()),false);
  write(map);
  assert.equal(cv.width,256);
  cache.dispose();
  mobileSheets(true);
  let painted=0;
  assert.ok(deferSheet(map,ctx=>{ painted++; ctx.painted.push(17); }));
  const clone=map.clone();
  assert.equal(sheetCanvas(clone),cv);
  assert.equal(cv.width,0);
  const first=write(map);
  assert.equal(write(map),first);
  assert.equal(painted,1);
  assert.equal(cv.width,0);
  write(clone);
  assert.equal(cv.width,0);
  assert.deepEqual(copies.slice(1),[[17],[17]]);
  const other=uploads();
  other.write(map);
  assert.deepEqual(other.copies,[[17]]);
  for(let i=0;i<181;i++)cache.advance();
  assert.notEqual(write(map),first);
  assert.equal(painted,4);
  assert.equal(map.image.width,256);
  const next=canvas();
  clone.image=next;
  assert.equal(map.image,next);
  write(map);
  assert.equal(next.width,256);
});

test('a measured label sheet is only painted again after release and eviction', () => {
  mobileSheets(true);
  const cv=canvas(), map=new CanvasTexture(cv), {write,copies,cache}=uploads();
  cv.getContext().painted.push('letters');
  let restores=0;
  deferSheet(map,ctx=>{ restores++; ctx.painted.push('letters'); },{painted:true});
  assert.equal(cv.width,256);
  const first=write(map);
  assert.equal(cv.width,0);
  assert.equal(write(map),first);
  assert.equal(restores,0);
  cache.dispose();
  const next=uploads();
  next.write(map);
  assert.equal(restores,1);
  assert.deepEqual(next.copies,copies);
});

test('a failed paint or external copy can be retried without accepting a blank upload', () => {
  mobileSheets(true);
  const cv=canvas(), map=new CanvasTexture(cv), {write,copies,target}=uploads();
  let first=true;
  deferSheet(map,ctx=>{
    if(first){ first=false; throw Error('paint'); }
    ctx.painted.push('full');
  });
  assert.throws(()=>write(map), /paint/);
  assert.equal(cv.width,0);
  const copy=target.device.queue.copyExternalImageToTexture;
  target.device.queue.copyExternalImageToTexture=()=>{ throw Error('copy'); };
  assert.equal(write(map),target.plain);
  target.device.queue.copyExternalImageToTexture=copy;
  assert.notEqual(write(map),target.plain);
  assert.deepEqual(copies,[['full']]);
  assert.equal(cv.width,0);
});

test('a mobile label refresh preserves other slots and reuses a released slot', t => {
  mobileSheets(true);
  const previous=globalThis.document;
  globalThis.document={createElement:canvas};
  let foreignCopies=0;
  setWordmarkRenderer({copyTextureToTexture:()=>foreignCopies++});
  t.after(()=>{ globalThis.document=previous; setWordmarkRenderer(null); });
  const {write,copies}=uploads(), brand={sign:0x334455};
  const first=atlasMark(brand,'A'), second=atlasMark(brand,'B');
  const page=first.userData.mark.page;
  write(page.tex);
  assert.equal(page.cv.width,0);
  assert.ok(releaseMark(first));
  const third=atlasMark(brand,'C');
  write(page.tex);
  assert.deepEqual(copies,[[['A',0,0],['B',512,0]],[['C',0,0],['B',512,0]]]);
  assert.equal(foreignCopies,0);
  assert.ok(releaseMark(second));
  assert.ok(releaseMark(third));
});
