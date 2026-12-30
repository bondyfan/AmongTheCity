import test from 'node:test';
import assert from 'node:assert/strict';
import { register, registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./three-alias.mjs',import.meta.url));
const hook=registerHooks({load(url,ctx,next) {
  const mod=next(url,ctx);
  return url.endsWith('/js/meshes.js') ? {...mod,source:Buffer.from(mod.source)+'\nexport {TriSink,rnd};'} : mod;
}});
const {TriSink,rnd}=await import('../js/meshes.js');
hook.deregister();
const {chunkKey,loadCity}=await import('../js/geo.js');
const {furnitureInto}=await import('../js/furniture.js');
const {stampBins}=await import('../js/street-bin-sites.js');
const {bin}=await import('../js/street-bins.js');
const {fillBin}=await import('../js/street-bin-contents.js');
const {collect,finish}=await import('../js/street-details/index.js');
const {litter}=await import('../js/street-details/litter.js');
const {roll}=await import('../js/street-details/kit.js');
const {Color}=await import('three');
const col=hex=>new Color(hex).toArray();
const stand={heightAt:()=>220};
const randomAt=(x,z,i)=>rnd(Math.abs(Math.round(x*7+z*13))+i*9176,i);
const make=(x,z,style)=>({k:'bin',p:[[x,z]],_bin:style});
const models=['iron','park','transit','post'];
const ys=s=>s.pos.filter((v,i)=>i%3===1);

test('survey spans a chunk edge, respects park courtyards, transport and non-bin furniture',()=>{
  const ring=(x,z,w)=>[[x,z],[x+w,z],[x+w,z+w],[x,z+w]];
  const cell={green:[{t:'park',o:ring(4,4,50),i:[ring(18,18,14)]}],buildings:[],paved:[],roads:[]};
  const next={...cell,green:[],roads:[{p:[[123,0],[123,110]],s:'cobble'}]};
  const stage=new Map([['0,0',cell],['1,0',next]]);
  const row={k:'recycling',p:[[9,8]]};
  const list=[make(9,8),make(22,22),make(117,30),make(127,75),make(49,45),row];
  for (const _ of stampBins(stage,list,[{t:'bus_stop',p:[48,45]}])) {}
  assert.deepEqual(list.map(f=>f._bin),['park','post','iron','iron','transit',undefined]);
  assert.deepEqual(row,{k:'recycling',p:[[9,8]]});
});

test('four silhouettes, bounded geometry, contents sit in the mouth and below the hood',()=>{
  const heights=new Set();
  for (const style of models) {
    const sink=new TriSink(), x=53,z=47,h=1.27, f=make(x,z,style);
    const model=bin(sink,x,220,z,h,col,null,()=>.4,false,f);
    assert.ok(sink.pos.every(Number.isFinite) && sink.mark()/9<=340);
    heights.add(Math.max(...ys(sink)));
    const variants=new Set();
    for (const score of [.12,.03]) for (const value of [.01,.58,.77,.99]) {
      const contents=new TriSink(), site={x,y:220,z,h,bin:model,rnd:()=>value,score};
      const result=fillBin(site,{sink:contents,col});
      assert.equal(result,score===.03?'overflow':'full');
      assert.ok(contents.pos.every(Number.isFinite) && contents.mark()/9<=185);
      const low=Math.min(...ys(contents))-220, high=Math.max(...ys(contents))-220;
      assert.ok(low<model.rim && low>model.rim-.18 && high>model.rim+.04);
      if (result==='overflow') {
        assert.ok(high>model.rim+.14 && low<model.rim-.09);
        variants.add(contents.mark());
      }
      if (style==='post') assert.ok(high<1.068);
    }
    assert.equal(variants.size,4);
  }
  assert.equal(heights.size,4);
});

test('one pavement survey raises the anchor, contents and loose item together',()=>{
  const x=848.3,z=-489.7;
  assert.ok(roll('bin',x,z)<.07);
  for (const style of models) {
    const f={...make(x,z,style),a:24};
    const draw=floor=>{
      const sink=new TriSink();
      furnitureInto(sink,{furniture:[f]},chunkKey(x,z),stand,col,randomAt,chunkKey,null,floor);
      return ys(sink);
    };
    const original=draw(null);
    let surveys=0, samples=0;
    const raised=draw({near(){
      surveys++;
      return ()=>{samples++; return 220.161;};
    }});
    assert.equal(surveys,1);
    assert.ok(samples>=6);
    assert.equal(raised.length,original.length);
    assert.ok(raised.every((y,i)=>Math.abs(y-original[i]-.161)<1e-8));
  }
});

test('loose items clear every basket, use the sampled pavement and are suppressed on roads',()=>{
  const x=52,z=62,y=220,h=2.39;
  for (const style of models) for (const value of [.15,.51,.92]) {
    const f=make(x,z,style), sink=new TriSink(), rnd=()=>value;
    const model=bin(new TriSink(),x,y,z,h,col,null,rnd,false,f);
    const site={x,y,z,h,f,rnd,bin:model};
    const ctx={col,stand,sink,cell:{furniture:[f]},floor:{near:()=>()=>y+.12}};
    assert.ok(litter(site,ctx));
    assert.ok(Math.abs(Math.min(...ys(sink))-y-.12)<.013);
    for(let i=0;i<sink.mark();i+=3) {
      const u=(sink.pos[i]-x)*Math.cos(h)-(sink.pos[i+2]-z)*Math.sin(h);
      assert.ok(Math.abs(u)>model.half+.02);
    }
    ctx.cell.roads=[{p:[[22,z],[85,z]],w:7,d:1}];
    const blocked=new TriSink();
    finish([{...site,score:.01}],{...ctx,sink:blocked},'0,0');
    assert.ok(blocked.mark()>0 && Math.min(...ys(blocked))>y+.6);
  }
});

test('a basket mapped inside a recycling bell leaves the whole bank unchanged',()=>{
  const row={k:'recycling',p:[[-238.1,-6868]],a:-15};
  const bin={...make(-238.2,-6867.6,'transit'),a:-15};
  const draw=furniture=>{
    const sink=new TriSink();
    furnitureInto(sink,{furniture},chunkKey(-238.1,-6868),stand,col,randomAt,chunkKey);
    return sink;
  };
  const original=draw([row]);
  assert.ok(original.mark()>0);
  assert.deepEqual(draw([row,bin]),original);
  assert.deepEqual(draw([bin,row]),original);
  assert.ok(draw([row,make(-238.2,-6866.4,'transit')]).mark()>original.mark());
});

test('a recycling row keeps priority over a nearby overflowing basket',()=>{
  const base={x:45,y:220,z:58,h:0,rnd:()=>.95};
  const row={...base,score:.41,f:{k:'recycling'},row:{offsets:[-.65,.65]}};
  const basket=x=>{
    const f=make(x,base.z,'park');
    const model=bin(new TriSink(),x,base.y,base.z,0,col,null,base.rnd,false,f);
    return {...base,x,f,bin:model,score:.01};
  };
  const draw=list=>{
    const sink=new TriSink();
    finish(list,{sink,stand,col,cell:{}},'0,0');
    return sink.pos;
  };
  const alone=draw([row]);
  assert.ok(alone.length>0);
  assert.deepEqual(draw([basket(47.9),row]),alone);
  assert.deepEqual(draw([basket(48.1),row]),alone.concat(draw([basket(48.1)])));
});

test('one selection, 3 m separation and nine sites total, independent of visit order',()=>{
  const queue=[];
  for(let i=0;i<1200;i++) {
    const x=8+i%50*2,z=8+Math.floor(i/50)*3;
    const f=make(x,z,'iron'),random=j=>randomAt(x,z,j);
    const n=queue.length;
    collect(queue,f,x,220,z,0,random,bin(new TriSink(),x,220,z,0,col,null,random,false,f));
    assert.equal(queue.length>n,roll('bin',x,z)<.17);
  }
  assert.ok(queue.length>150 && queue.length<250);
  const draw=list=>{
    const sink=new TriSink();
    finish(list,{sink,stand,col,cell:{}},'0,0');
    return sink.pos;
  };
  const pos=draw(queue.slice());
  assert.deepEqual(pos,draw(queue.slice().reverse()));
  const chosen=new Set();
  for(let i=0;i<pos.length;i+=3) if(pos[i+1]>220.5)
    chosen.add(Math.round(pos[i])+','+Math.round(pos[i+2]));
  assert.equal(chosen.size,9);
  for (const a of chosen) for (const b of chosen) if(a!==b) {
    const [x,z]=a.split(',').map(Number), [u,v]=b.split(',').map(Number);
    assert.ok(Math.hypot(x-u,z-v)>=3);
  }
});

test('Pardubice and Němčice retain mapped styles and mesh after deep eviction',async t=>{
  const root='data/regions/cz/', path=root+'manifest.json';
  const local=file=>readFileSync(new URL('../public/'+file,import.meta.url));
  const manifest=JSON.parse(local(path));
  manifest.tiles=manifest.tiles.filter(r=>r.tx===0&&(r.tz===-1||r.tz===-2));
  t.mock.method(globalThis,'fetch',async url=>url===path?Response.json(manifest):new Response(local(url)));
  const city=await loadCity(path);
  await city.mapPropsReady;
  city.onTileReleased(()=>{});
  const sites=[[1652.3,-784.4,'iron'],[1641.6,-764.6,'iron'],[1194.4,-851.7,'transit'],[143,-129.4,'transit'],
    [1376.3,-1034.4,'park'],[3586.7,-6812.3,'post']];
  const visit=async()=>{
    const results=[];
    for (const [x,z,style] of sites) {
      await city.ensureTiles(x,z);
      const key=chunkKey(x,z), cell=city.chunkIndex.get(key);
      const f=cell.furniture.find(o=>o.k==='bin' && o.p[0][0]===x && o.p[0][1]===z);
      assert.equal(f._bin,style);
      const sink=new TriSink();
      furnitureInto(sink,{...cell,furniture:[f]},key,stand,col,randomAt,chunkKey);
      assert.deepEqual(sink.fixed,[0,sink.mark()]);
      assert.ok(sink.mark()>0);
      results.push([f._id,sink.pos,sink.col]);
    }
    return results;
  };
  const first=await visit();
  // ensureTiles releases one layer of one tile per call, first the
  // buildings and trees, then the remaining mapped furniture.
  for (let i=0;i<2*manifest.tiles.length;i++) {
    await city.ensureTiles(1e7,1e7);
    while(city.releasing) await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(city.tileAt(0,-1).state,0);
  assert.equal(city.tileAt(0,-2).state,0);
  assert.deepEqual(await visit(),first);
});
