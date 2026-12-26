import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import * as T from '../libs/three.module.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {SP, SPECIES, groundOf, farTemplate, crownColor} = await import('../js/treeshapes.js');
const {Trees, treeQuality} = await import('../js/trees.js');
const {ultraModel, ultraTrees} = await import('../js/tree-ultra.js');
const {impostorFrame} = await import('../js/treeimpostor.js');
const {spruceBoughs} = await import('../js/webgpu/spruce.js');
const {nearModel} = await import('../js/treemodels.js');
const {treeReach} = await import('../js/tree-clearance.js');
const {climate} = await import('../js/climate.js');
const {scans,renderDetail} = await import('../js/miru-material.js');
const {packVertices} = await import('../js/webgpu/geometry.js');

const species=[SP.OAK, SP.LINDEN, SP.MAPLE, SP.ASH, SP.ROBINIA, SP.BIRCH, SP.POPLAR, SP.PINE, SP.SPRUCE];
const plain={preset:'high',treeDetailR:96};
const ultra={...plain,preset:'ultra'};
const custom={...plain,preset:'custom',customBase:'ultra'};
function season(t) {
  const saved=climate.bare;
  t.after(()=>{climate.bare=saved;});
  climate.bare=false;
}

test('Czech Ultra and inherited Ultra opt in without extending the tree budget',()=>{
  assert.equal(ultraTrees(ultra,'cz'),true);
  assert.equal(ultraTrees(custom,'cz'),true);
  for (const opts of [undefined,plain,{...custom,trees:false},{...ultra,trees:false},
    {preset:'medium',customBase:'ultra'},{preset:'low'},{preset:'custom',customBase:'high'}])
    assert.equal(ultraTrees(opts,'cz'),false);
  for (const region of ['mahe','us-cape']) assert.equal(ultraTrees(ultra,region),false);
  for (const treeDetailR of [28,54,96,150,220])
    assert.deepEqual(treeQuality({...custom,treeDetailR}),treeQuality({...plain,treeDetailR}));
});

test('both builds fit the existing facade and atlas envelopes and share the correct grounded, fluted bole', t=>{
  season(t);
  for(const sp of species) for(const variant of [0,1]) {
    const name=SPECIES[sp].name+' '+variant;
    const g=ultraModel(sp,variant), a=g.attributes, p=a.position;
    assert.ok(g.userData.ultraTree);
    assert.ok(p.count<1900 && g.index.count/3<3200,name+' geometry budget');
    const f=impostorFrame(g);
    assert.ok(f.half>.6 && f.half<1.9 && Math.abs(f.yc)<.5,name+' framing');
    assert.ok(g.index.array.every(i=>i<p.count));
    for (const attr of Object.values(a)) {
      assert.equal(attr.count,p.count,name);
      assert.ok(attr.array.every(Number.isFinite));
    }
    const limit=treeReach({sp,h:0,rx:1,lean:0})-.12;
    const ring=[];
    let min=0, max=0, foliage=0, anchor=0;
    for(let i=0;i<p.count;i++){
      const radius=Math.hypot(p.getX(i),p.getZ(i)), y=p.getY(i);
      assert.ok(radius<=limit,name+' clearance '+radius);
      min=Math.min(min,y);max=Math.max(max,y);
      if (a.uv.getY(i)) foliage++;
      if (a.uv1.getX(i)>=2 && a.uv1.getY(i)===0 && Math.abs(y+groundOf(sp))<.00001) {
        ring.push(radius);
        anchor+=a.uv.getX(i);
      }
    }
    assert.ok(min < -groundOf(sp) && max>.87 && max<1.27 && foliage>250,name);
    assert.equal(ring.length,17);
    assert.equal(anchor,0);
    assert.ok(Math.max(...ring)>1.15*Math.min(...ring));
    const clone=ultraModel(sp,variant);
    assert.deepEqual(clone.attributes.position.array,p.array,name+' repeatable');
    assert.deepEqual(impostorFrame(clone),f);
    const visible=sp===SP.SPRUCE ? spruceBoughs(g) : g;
    const packed=packVertices(visible.attributes);
    // The other words alias snorm8/unorm8 and joint bytes.
    for (let k=0;k<packed.length;k+=12) {
      for (const j of [0,1,2,3,6,7,8,9]) assert.ok(Number.isFinite(packed[k+j]), name);
    }
    const tag=visible.attributes.uv1;
    let wrapped=0,needles=0,roots=0;
    for(let i=0;i<tag.count;i++) {
      if(packed[i*12+8]>1.5) {
        ++wrapped;
        if (packed[i*12+9]<0) ++roots;
      }
      if(packed[i*12+8]<-1.5) ++needles;
    }
    assert.ok(wrapped>=100);
    assert.ok(roots>=20,name+' bark continues below ground on the buttress roots');
    assert.equal(needles>0,sp===SP.SPRUCE);
  }
});

test('spruces shed lower whorls in the atlas and WebGPU together without losing their foot', t=>{
  season(t);
  const skirt=g=>{
    const {position,uv}=g.attributes;
    let low=Infinity;
    for(let i=0;i<position.count;i++) if(uv.getY(i)>.5) low=Math.min(low,position.getY(i));
    return low;
  };
  const models=[0,1].map(v=>ultraModel(SP.SPRUCE,v));
  const original=nearModel(SP.SPRUCE,0);
  assert.equal(original.userData.spruce.lift,undefined);
  for (const [low,high] of [models, models.map(spruceBoughs)]) {
    assert.ok(skirt(high)>skirt(low)+.1);
    assert.ok(skirt(low)>-groundOf(SP.SPRUCE));
  }
  const tree=spruceBoughs(models[1]);
  const box=tree.boundingBox;
  assert.ok(box);
  const vertex=new T.Vector3(),p=tree.attributes.position;
  for (let i=0;i<p.count;i++) {
    vertex.fromBufferAttribute(p,i);
    vertex.x*=1.2;vertex.z*=1.2;vertex.y+=.065;
    assert.ok(box.containsPoint(vertex));
  }
});

test('bare crowns keep the same stem, forks and twig attachment points, evergreens retain needles', t=>{
  season(t);
  for(const sp of species) for(const variant of [0,1]) {
    climate.bare=false;
    const summer=ultraModel(sp,variant);
    climate.bare=true;
    const winter=ultraModel(sp,variant);
    if(sp===SP.SPRUCE || sp===SP.PINE){
      assert.deepEqual(winter.attributes.position.array,summer.attributes.position.array);
      continue;
    }
    const p=winter.attributes.position;
    assert.ok(winter.userData.fork);
    const wood=new Set();
    const key=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)].join('/');
    for(let i=0;i<p.count;i++) {
      assert.equal(winter.attributes.uv.getY(i),0);
      wood.add(key(p,i));
    }
    const {position,uv}=summer.attributes;
    for(let i=0;i<position.count;i++) if(uv.getY(i)===0)
      assert.ok(wood.has(key(position,i)),SPECIES[sp].name+' displaced fork');
  }
});

test('stationary Ultra, custom, High, winter and F8 transitions leave one pool per build and unmodified world data', t=>{
  season(t);
  const old=[scans.leaves.value,scans.alpha.value,renderDetail.value];
  t.after(()=>{[scans.leaves.value,scans.alpha.value,renderDetail.value]=old;});
  scans.leaves.value=scans.alpha.value={};
  renderDetail.value=1;
  const group=new T.Group();
  const world={built:new Map([[0,group]]),mats:{crown:new T.MeshLambertMaterial()},terrain:{heightAt:()=>0}};
  const trees=new Trees(new T.Scene(),world,null),camera=new T.PerspectiveCamera(58,16/9,.05,1000);
  trees.landscape=null;
  let bakes=0;
  trees._impostors=px=>{if(trees._impPx!==px) ++bakes;trees._impPx=px;};
  const crown=new T.InstancedMesh(farTemplate(),world.mats.crown,species.length);
  group.add(crown);
  species.forEach((sp,i)=>{
    crown.setMatrixAt(i,new T.Matrix4().makeScale(3,4,3).setPosition(2*i+1,4*groundOf(sp),-6));
    crown.setColorAt(i,crownColor({sp,light:0,variant:i%2},new T.Color()));
  });
  const matrix=crown.instanceMatrix.array.slice(), tags=crown.instanceColor.array.slice();
  function frame(s,gpu=true) {
    trees.setQuality(s);
    trees.update(camera,.043,0,null,gpu);
    assert.equal(trees.count,species.length);
    assert.equal(trees.root.children.length,trees.pools.size);
    assert.equal([...trees.pools].filter(([key])=>key<64).reduce((n,[,p])=>n+p.count,0),species.length);
    assert.deepEqual(crown.instanceMatrix.array,matrix);
    assert.deepEqual(crown.instanceColor.array,tags);
    return trees.pools.get(SP.OAK*2);
  }
  const first=frame(ultra);
  assert.ok(first.geometry.userData.ultraTree);
  assert.equal(frame(custom),first);
  assert.equal(frame(ultra,false),first);
  assert.equal(frame(ultra),first);
  assert.equal(bakes,1);
  let disposed=0;
  first.addEventListener('dispose',()=>disposed++);
  const normal=frame(plain);
  assert.equal(disposed,1);
  assert.ok(!normal.geometry.userData.ultraTree);
  assert.equal(trees.templates,null);
  assert.equal(first.parent,null);
  assert.equal(bakes,2);
  assert.equal(frame({...custom,trees:false}),normal);
  const back=frame(custom);
  assert.deepEqual(back.geometry.attributes.position.array,first.geometry.attributes.position.array);
  assert.equal(bakes,3);
  climate.bare=true;
  const winter=frame(ultra);
  assert.ok(winter.geometry.userData.fork);
  assert.ok([...trees.pools.keys()].every(k=>k<64));
  climate.bare=false;
  assert.equal(frame({...custom,treeDetailR:28}).geometry.userData.ultraTree,true);
  assert.equal(trees.radius,28);
  assert.equal(trees.sprayReach,0);
  assert.equal(bakes,5);
});
