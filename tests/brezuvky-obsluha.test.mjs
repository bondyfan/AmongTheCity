import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {BONE} from '../js/bodyshape.js';
import {resolve} from '../js/brezuvky/site.js';
import {overrideTod,resetClock} from '../js/worldclock.js';
import {WALK} from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {makeNightBar}=await import('../js/brezuvky/indoor/night-bar.js');
const {makeIndoor}=await import('../js/brezuvky/indoor.js');
const fixture={x:0,z:0};
const p={x:0,z:.848,y:0};
const V=(...a)=>new T.Vector3(...a);
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
const skin=group=>group.getObjectByProperty('isSkinnedMesh',true);
function world(mesh,bone,...xyz) {
  return V(...xyz).applyMatrix4(bone.matrixWorld).applyMatrix4(mesh.matrixWorld);
}

function setup(t) {
  const root=new T.Group();
  const bar=makeNightBar({root,T,clock:new T.Vector4(),nightCounter:fixture});
  t.after(()=>bar.dispose());
  const frame=(time,show=true)=>{
    bar.step(time,p,show);
    root.updateMatrixWorld(true);
  };
  return {root,bar,frame,cast:root.getObjectByName('Noční obsluha')};
}

test('counter and HUD stay in sync on the first frame after a jump, exit or reload',t=>{
  const group=new T.Group();
  t.after(resetClock);
  for(const first of [23,4]) {
    const api=makeIndoor({THREE:T,group});
    t.after(()=>api.dispose());
    const cast=group.getObjectByName('Noční obsluha');
    assert.equal(cast.visible,false);
    cast.updateMatrix();
    const at=(x,z)=>V(x,0,z).applyMatrix4(cast.matrix);
    const p=at(0,.848);
    // Both customers must actually have seats, even if the hall layout changes.
    for(const s of [-1,1]) {
      const {x,z}=at(s*1.658,.812);
      assert.ok(api.solids.some(b=>Math.abs(.5*(b.x0+b.x1)-x)<.001 &&
        Math.abs(.5*(b.z0+b.z1)-z)<.001 && Math.abs(b.y1-.811)<.001));
    }
    for(const hour of [first,22+59/60,23,0,3+59/60,4,12,23]) {
      overrideTod(hour/24);
      api.update(.016,p,.5);
      assert.equal(cast.visible,true);
      assert.equal(cast.children.length,2);
      for(const pair of cast.children) {
        const {drawRange}=skin(pair.getObjectByName('Barmanka')).geometry;
        assert.equal(drawRange.start>0,hour>=23||hour<4);
        assert.equal(skin(pair.getObjectByName('Host na stoličce')).geometry.drawRange.start,0);
      }
    }
    api.update(.016,{x:11,y:3.15,z:-6},1);
    assert.equal(cast.visible,false);
    overrideTod(4/24);
    api.update(.016,p,1);
    assert.ok(cast.children.every(g=>skin(g).geometry.drawRange.start===0));
    for(let z=4.828;z>=.84;z-=.05)
      assert.equal(resolve(at(0,z),WALK.radius,.49,1.81,api.solids),false);
    assert.match(api.prompt(p),/limonádu/);
    assert.equal(api.interact(p),true);
    assert.equal(api.interact(p),false);
    api.update(3.1,p,1);
    assert.equal(api.prompt({x:10.491,y:0,z:2.1}),'');
    assert.match(api.prompt({x:3,y:3.15,z:-7.35}),/limonádu/);
    assert.equal(api.prompt({x:3,y:0,z:-7.35}),'');
    api.dispose();
    assert.equal(group.children.length,0);
  }
});

test('both stations pour into the glass, hand it over, wipe and recover it without a jump',t=>{
  const {frame,cast}=setup(t);
  frame(0,false);
  for(const [index,pair] of cast.children.entries()) {
    const s=index?1:-1;
    const staff=skin(pair.getObjectByName('Barmanka')),guest=skin(pair.getObjectByName('Host na stoličce'));
    const props=pair.getObjectByName('Barové náčiní');
    const get=name=>props.skeleton.getBoneByName(name);
    const at=(bone,...xyz)=>world(props,bone,...xyz);
    const cup=get('Sklenice'),bottle=get('Láhev'),cloth=get('Utěrka'),flow=get('Proud'),drink=get('Limonáda');
    const palm=(mesh,side)=>world(mesh,mesh.skeleton.bones[side<0?BONE.handL:BONE.handR],0,mesh===staff?-.07:-.082,0);
    const feet=[BONE.footL,BONE.footR].map(i=>world(staff,staff.skeleton.bones[i]));
    const previous=V();
    const elbows=new Map();
    for(let n=0;n<=360;n++) {
      const phase=n/20;
      frame(index?phase/.9+11.2:phase,n%2===0);
      const glass=at(cup);
      if(n>0)assert.ok(previous.distanceTo(glass)<.07);
      previous.copy(glass);
      assert.ok(glass.y>=1.13649);
      if(phase<=2.3||phase>=17.45) {
        near(glass.y,1.1365);
        near(glass.z,-.239);
      }
      if(phase>=2.4&&phase<6) {
        near(palm(staff,-s).distanceTo(at(bottle,s*.062,0,0)),0,.003);
      }
      if(phase>3.85&&phase<4.8) {
        const spout=at(bottle,0,.188,0);
        near(at(flow,0,1,0).distanceTo(spout),0);
        near(spout.x,glass.x);near(spout.z,glass.z);
        near(at(flow).y,at(drink,0,1,0).y);
        assert.ok(flow.scale.x>.99);
      }
      if(phase>=2.4&&phase<=7.4||phase>=16&&phase<=17.4)
        near(palm(staff,s).distanceTo(at(cup,-s*.057,.068,0)),0,.003);
      if(phase>=7.7&&phase<=15.45)
        near(palm(guest,-s).distanceTo(at(cup,-s*.056,.068,.007)),0,.003);
      if(phase===7.5) {
        near(glass.y,1.1365);near(glass.z,.076);
        near(drink.scale.y,.092);
      }
      if(phase===11.5) {
        assert.ok(glass.y>1.47 && cup.rotation.x>1);
        assert.ok(drink.scale.y<.03);
      }
      if(phase>=9.6&&phase<14.15) {
        near(at(cloth).y,1.1365);
        near(palm(staff,-s).distanceTo(at(cloth,0,.055,0)),0,.003);
      }
      for(const [i,b] of [BONE.footL,BONE.footR].entries())
        near(feet[i].distanceTo(world(staff,staff.skeleton.bones[b])),0);
      // A low elbow can put an otherwise correctly targeted hand through the slab.
      for(const who of [staff,guest])for(const joint of [BONE.elbowL,BONE.elbowR]) {
        const bone=who.skeleton.bones[joint],e=world(who,bone);
        if(Math.abs(e.z)<.455)assert.ok(e.y>1.17);
        if(n)assert.ok(e.distanceTo(elbows.get(bone))<.17,'elbow jump at '+phase);
        elbows.set(bone,e);
      }
    }
  }
});

test('fingers clear the inside of the glass during the handoff and return',t=>{
  const {frame,cast}=setup(t);
  frame(0);
  const q=V(),toCup=new T.Matrix4(),local=new T.Matrix4();
  for(const [index,pair] of cast.children.entries()) {
    const props=pair.getObjectByName('Barové náčiní');
    const cup=props.skeleton.getBoneByName('Sklenice');
    for(const [name,side] of [['Barmanka',index],['Host na stoličce',1-index]]) {
      const mesh=skin(pair.getObjectByName(name));
      const ids=mesh.geometry.attributes.skinIndex,points=[];
      for(let i=0;i<ids.count;i++)if(ids.getX(i)===(side?BONE.handR:BONE.handL))points.push(i);
      assert.ok(points.length);
      for(const start of [7.28,15.38])for(let n=0;n<40;n++) {
        const phase=start+n/50;
        frame(index?phase/.9+11.2:phase);
        toCup.multiplyMatrices(props.matrixWorld,cup.matrixWorld).invert();
        local.multiplyMatrices(toCup,mesh.matrixWorld);
        let closest=Infinity;
        for(const i of points) {
          mesh.getVertexPosition(i,q).applyMatrix4(local);
          if(q.y>0 && q.y<.124)closest=Math.min(closest,Math.hypot(q.x,q.z));
        }
        assert.ok(closest>.036,`${name} finger inside glass at ${phase}`);
        if(phase<=7.4 || phase>=16 || (phase>=7.7 && phase<=15.45)) {
          const staffHolding=phase<=7.4 || phase>=16;
          if(staffHolding===(side===index))assert.ok(closest<.044);
        }
      }
    }
  }
});

test('only the club counter gets staff when the hall moves the furniture',t=>{
  const root=new T.Group();
  const k={root,T,clock:new T.Vector4(),solids:[
    {x0:8.373,x1:12.609,z0:1.098,z1:1.878,y0:0,y1:1.14}
  ]};
  const empty=makeNightBar(k);
  empty.step(1,p,true);
  assert.equal(root.children.length,0);
  empty.dispose();
  k.solids.push({x0:19.58,x1:25.32,z0:-9.338,z1:-8.558,y0:0,y1:1.14});
  const bar=makeNightBar(k);
  t.after(()=>bar.dispose());
  const cast=root.getObjectByName('Noční obsluha');
  near(cast.position.x,22.45);
  near(cast.position.z,-8.948);
});

test('skin matrices stay local when the entire counter rotates at the actual city offset',t=>{
  const root=new T.Group();
  root.position.set(140127.123,367.25,97119.811);
  root.rotation.y=.39;
  const nightCounter={x:22,z:-4,yaw:Math.PI/2};
  const bar=makeNightBar({root,T,clock:new T.Vector4(),nightCounter});
  t.after(()=>bar.dispose());
  bar.step(4.1,p,true);
  root.updateMatrixWorld(true);
  const cast=root.getObjectByName('Noční obsluha');
  near(cast.position.x,nightCounter.x);
  near(cast.rotation.y,nightCounter.yaw);
  cast.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    o.skeleton.update();
    assert.ok(o.skeleton.boneMatrices.every(n=>Math.abs(n)<4));
  });
  const tools=cast.children[0].getObjectByName('Barové náčiní');
  const cup=tools.skeleton.getBoneByName('Sklenice');
  const wall=tools.children.find(m=>m.material.transparent);
  near(world(tools,cup,0,.067,0).distanceTo(V().setFromMatrixPosition(wall.matrixWorld)),0);
  bar.step(5,{x:20,z:8.6,y:3.15},false);
  assert.ok(cast.visible && skin(cast).geometry.drawRange.start===0);
  bar.step(5,{x:11,z:-6,y:3.15},true);
  assert.equal(cast.visible,false);
});

test('one material for the cast and tools, released once with every skin and glass',t=>{
  const {root,bar,frame,cast}=setup(t);
  frame(1);
  const items=new Set(),materials=new Set();
  cast.traverse(o=>{
    if(o.isMesh)items.add(o.geometry).add(o.material);
    if(o.isSkinnedMesh) {
      items.add(o.skeleton);
      materials.add(o.material);
    }
  });
  const skins=[...items].filter(a=>a.isBufferGeometry&&a.attributes.skinIndex);
  assert.equal(skins.length,6);
  assert.equal(materials.size,1);
  const disposed=new Map();
  for(const item of items) {
    const dispose=item.dispose.bind(item);
    item.dispose=()=>{disposed.set(item,(disposed.get(item)||0)+1);dispose();};
  }
  bar.dispose();bar.dispose();frame(0);
  assert.equal(root.children.length,0);
  assert.equal(disposed.size,items.size);
  assert.ok([...disposed.values()].every(n=>n===1));
});
