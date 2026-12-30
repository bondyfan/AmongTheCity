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

test('the mobile bus print releases its raster and reproduces all labels on a new device', async t=>{
  const { Group }=await import('three');
  const { printBus, sweepPrints }=await import('../js/transit/film.js');
  const { WIDTH, HEIGHT }=await import('../js/ads/bus-print.js');
  const previous=globalThis.document;
  t.after(()=>{ sweepPrints(); globalThis.document=previous; });
  mobileSheets(true);
  const cv=canvas(), g=cv.getContext();
  g.canvas=cv;
  g.fillText=(...args)=>g.painted.push(args);
  for (const fn of ['translate','beginPath','rect','clip','scale','lineTo','closePath','fill'])
    g[fn]=()=>{};
  globalThis.document={createElement:()=>cv};
  const shape={halfAt:()=>1,warp(){},z1:5};
  const {map}=printBus(new Group(),new Group(),shape,0).material;
  assert.deepEqual([cv.width,cv.height],[WIDTH,HEIGHT]);
  const a=uploads(), b=uploads();
  a.write(map);
  assert.equal(cv.width,0);
  a.write(map);
  assert.equal(a.copies.length,1);
  assert.ok(a.copies[0].some(([text])=>text==='PARDUBICE'));
  a.cache.dispose();
  b.write(map);
  assert.equal(cv.width,0);
  assert.deepEqual(b.copies,a.copies);
});

test('mobile retains live instruments but restores static panels and signs on demand', async t=>{
  const { Group }=await import('three');
  const { decal }=await import('../js/airframes/parts.js');
  const { sign }=await import('../js/clubs/materials.js');
  const previous=globalThis.document;
  t.after(()=>{ globalThis.document=previous; mobileSheets(false); });
  globalThis.document={createElement(){
    const cv=canvas(), g=cv.getContext();
    g.canvas=cv;
    g.strokeRect=()=>{};
    g.fillText=(...args)=>g.painted.push(args);
    return cv;
  }};
  function make() {
    const root=new Group();
    sign(root,'KLUB','VCHOD',0,0,0,4,1,'red');
    const panel=decal(3,2,(g,w,h)=>g.fillText('ALT',w,h),true);
    return [root.children[0].material.map,panel.material.map];
  }
  mobileSheets(false);
  const ordinary=make(), expected=uploads();
  for(const map of ordinary) expected.write(map);
  mobileSheets(true);
  const maps=make();
  for(const device of [uploads(),uploads()]) {
    for (const [i,map] of maps.entries()) {
      const cv=sheetCanvas(map);
      assert.equal(cv.width,0);
      device.write(map);
      const tex=device.cache.items.get(map).texture;
      assert.deepEqual([tex.width,tex.height],[ordinary[i].image.width,ordinary[i].image.height]);
      assert.equal(cv.width,0);
    }
    assert.deepEqual(device.copies,expected.copies);
    device.cache.dispose();
  }
  const live=decal(.25,.189,null,true,320).material.map;
  assert.equal(sheetCanvas(live),undefined);
  uploads().write(live);
  assert.equal(live.image.width,320);
});
