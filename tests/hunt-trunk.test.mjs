import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));

const T = await import('three');
const { Vehicles, carShape, setCarLod } = await import('../js/vehicles.js');
const { setCarState } = await import('../js/carmesh.js');
const { setDoor } = await import('../js/cardoor.js');
const { setPlayRules } = await import('../js/playrules.js');
const { makeAnimal, poseAnimal, disposeAnimal, ANIMALS } = await import('../js/wildlife/models.js');
const { createHuntTrunk } = await import('../js/hunting/trunk.js');

function setup(t,kind,heading=0) {
  const scene=new T.Scene(), fleet=new Vehicles(scene);
  const car=fleet.add(kind,42,-21,heading,0x24adcd);
  car.unlocked=true;
  const trunk=createHuntTrunk(), loads=new Map(), animals=[], notes=[];
  const ctx={
    scene,cars:[car],game:{},player:{grounded:true,pos:{},y:0},held:null,
    notify:m=>notes.push(m), cargo:c=>loads.get(c)?.[0]?.animal??null,
    ready:()=>!ctx.game.car && !ctx.player.boarding && !ctx.player.exiting,
    reach(){},
    manifest:c=>loads.get(c)??[],
    transfer(c,hand,load,entry) {
      const list=ctx.manifest(c);
      if (ctx.held!==hand || !!hand===!!load || (!!load && !list.includes(entry))) return false;
      ctx.held=load;
      if (hand) {
        list.push(entry);
        loads.set(c,list);
        poseAnimal(hand.root,{fall:1});
        hand.root.visible=false;
      } else list.splice(list.indexOf(entry),1);
      return true;
    },
  };
  function stand(c=car,side=0,z=carShape(c.kind).S.z1+.65) {
    const cs=Math.cos(c.heading),sn=Math.sin(c.heading);
    ctx.player.pos={x:c.x+cs*side+sn*z,z:c.z-sn*side+cs*z};
    ctx.player.y=c.y;
  }
  function hold(species='hare',scale=1) {
    const root=makeAnimal(species);
    poseAnimal(root,{fall:1});
    root.scale.setScalar(scale);
    scene.add(root);
    root.position.set(ctx.player.pos.x,1.58,ctx.player.pos.z);
    ctx.held={id:animals.length,species,root,scale};
    animals.push(root);
    return ctx.held;
  }
  function advance(seconds=1) {
    const n=Math.ceil(seconds*60);
    ctx.dt=seconds/n;
    for(let i=0;i<n;i++) trunk.update(ctx);
    scene.updateMatrixWorld(true);
  }
  const offer=()=>trunk.offer(ctx);
  function act(label,alt=false) {
    const o=alt ? offer()?.alt : offer();
    assert.equal(o?.label.split(' · ')[0],label,kind+' '+o?.label);
    assert.equal(o.run(),true);
  }
  stand();
  t.after(()=>{
    trunk.dispose();
    for(const root of animals) disposeAnimal(root);
    for(const c of fleet.cars) fleet.remove(c);
  });
  return {ctx,car,fleet,trunk,notes,stand,act,advance,offer,hold};
}

function area(geo) {
  const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3();
  const p=geo.attributes.position, i=geo.index.array;
  let total=0;
  for(let k=0;k<i.length;k+=3) {
    a.fromBufferAttribute(p,i[k]);
    b.fromBufferAttribute(p,i[k+1]).sub(a);
    c.fromBufferAttribute(p,i[k+2]).sub(a);
    total+=b.cross(c).length()/2;
  }
  return total;
}

test('empty trunk: a real cut, hinge and reversible lid on each passenger body', t=>{
  for (const kind of ['fabia','octavia','octaviaCombi','bmw','mercedes','tesla','picasso',
      'golf4','miniHatch','compactSUV','short4x4']) {
    const {car,fleet,act,advance}=setup(t,kind,1.33);
    const other=fleet.add(kind,21,0,0,0x24adcd);
    const body=car.mesh.userData.carState.body;
    const geo=body.geometry, mask=body.layers.mask;
    const {S}=carShape(kind);
    act('Otevřít kufr');
    const hinge=car.mesh.getObjectByName('trunk-hinge');
    const shell=car.mesh.getObjectByName('trunk-shell');
    const lid=car.mesh.getObjectByName('trunk-lid');
    assert.equal(body.layers.mask,0);
    assert.equal(other.mesh.userData.carState.body.geometry,geo);
    assert.equal(other.mesh.userData.carState.body.layers.mask,mask);
    assert.equal(other.mesh.getObjectByName('trunk'),undefined);
    assert.ok(car.mesh.getObjectByName('trunk-bay'));
    assert.ok(area(lid.geometry)>.42,kind);
    assert.ok(Math.abs(area(shell.geometry)+area(lid.geometry)-area(geo))<.0002,kind);
    const glass=lid.geometry.attributes.cpbr;
    const hasWindow=Array.from({length:glass.count},(_,i)=>glass.getZ(i)).some(v=>v>2.2);
    assert.equal(hasWindow,!['bmw','mercedes','tesla'].includes(kind),kind);
    assert.equal(Math.abs(hinge.rotation.x),0);
    advance(.41);
    const mid=hinge.rotation.x;
    assert.ok(mid<-.4);
    advance(.55);
    assert.ok(Math.abs(mid*2-hinge.rotation.x)<1e-6);
    const ray=new T.Raycaster(new T.Vector3(0,.676,S.z1+.3),new T.Vector3(0,0,-1),0,.41);
    ray.ray.applyMatrix4(car.mesh.matrixWorld);
    assert.equal(ray.intersectObject(car.mesh,true).length,0,kind+' clear aperture');
    setCarState(car.mesh,true,true);
    advance(.03);
    assert.equal(lid.material,body.material);
    assert.equal(shell.material,body.material);
    act('Zavřít kufr');
    advance(.32);
    assert.ok(Math.abs(hinge.rotation.x-mid)<1e-6);
    advance(.4);
    assert.equal(body.geometry,geo);
    assert.equal(body.layers.mask,mask);
    assert.equal(car.mesh.getObjectByName('trunk'),undefined);
  }
});

test('only accessible from the rear on foot, on the same level, for idle passenger cars',t=>{
  const {ctx,car,stand,offer,act,notes}=setup(t,'octavia',-2.7);
  const stale=offer();
  for (const [x,z] of [[1.14,0],[0,-3],[0,4.35],[1.30,2.56],[0,2]]) {
    stand(car,x,z);
    assert.equal(offer(),null);
  }
  assert.equal(stale.run(),false);
  stand();
  ctx.player.y=4;
  assert.equal(offer(),null);
  ctx.player.y=0;
  for(const [k,v] of Object.entries({speed:-1.6,_lat:2,ai:{},proxy:true,damage:1,seats:[1],police:true})) {
    const before=car[k];
    car[k]=v;
    assert.equal(offer(),null,k);
    car[k]=before;
  }
  ctx.game.car=car;
  assert.equal(offer(),null);
  ctx.game.car=null;
  car.unlocked=false;
  car._lockDraw=.99;
  act('Otevřít kufr');
  assert.match(notes[0],/zamčený/);
  assert.equal(offer().label,'Kufr je zamčený');
  assert.equal(car.mesh.getObjectByName('trunk'),undefined);
  setPlayRules({mode:'single',freeroam:true,realistic:false});
  try { act('Otevřít kufr'); }
  finally { setPlayRules({}); }
  for (const kind of ['bus','truck','roadster']) assert.equal(setup(t,kind).offer(),null);
});

test('a frozen drive speed after exiting does not lock a stationary boot',t=>{
  const {car,ctx,advance,offer}=setup(t,'fabia');
  car.speed=.63;
  assert.equal(offer(),null);
  car.ctl=null;
  ctx.player.exiting={veh:car};
  advance(.45);
  assert.equal(offer(),null);
  ctx.player.exiting=null;
  assert.equal(offer().label,'Otevřít kufr');
  car.x+=.1;
  assert.equal(offer(),null);
});

for (const [kind,species] of [['bmw','rabbit'],['octaviaCombi','roe'],['fabia','hare']]) {
  test(kind+': same '+species+' on shoulder, in trunk, after simulated ride and back',t=>{
    const {car,ctx,advance,hold,act,stand,offer,fleet}=setup(t,kind,.92);
    const a=hold(species), root=a.root;
    act('Otevřít kufr'); advance();
    act('Zavřít kufr',true); advance();
    assert.equal(ctx.held,a);
    act('Otevřít kufr'); advance();
    const load=offer();
    const start=root.getWorldPosition(new T.Vector3());
    act('Naložit úlovek');
    assert.equal(load.run(),false);
    assert.equal(ctx.held,null);
    assert.equal(ctx.cargo(car),a);
    assert.ok(start.distanceTo(root.getWorldPosition(new T.Vector3()))<1e-6);
    advance(.3);
    assert.ok(root.getWorldPosition(new T.Vector3()).distanceTo(start)>.1);
    advance(.5);
    assert.equal(root.parent,car.mesh.userData.body);
    assert.equal(root.visible,true);
    const local=root.position.clone();
    const old=offer();
    act('Zavřít kufr',true);
    assert.equal(old.run(),false);
    advance();
    assert.equal(root.visible,false);
    assert.equal(ctx.cargo(car),a);
    const second=fleet.add(kind,123,15,.34,0x111111);
    second.owned=true;
    ctx.cars.push(second);
    ctx.game.car=car;
    car.speed=11;
    setCarLod(car.mesh,true);
    car.mesh.position.set(car.x=90,car.y=8,car.z=15);
    car.mesh.rotation.y=car.heading=2.1;
    car.mesh.userData.body.rotation.z=.04;
    advance();
    assert.ok(root.position.distanceTo(local)<1e-5);
    assert.ok(root.getWorldPosition(new T.Vector3()).distanceTo(car.mesh.position)<3);
    car.speed=0;
    ctx.game.car=null;
    setCarLod(car.mesh,false);
    stand(second);
    act('Otevřít kufr'); advance();
    assert.equal(offer().label,'Zavřít kufr');
    assert.equal(ctx.cargo(second),null);
    stand();
    act('Otevřít kufr'); advance();
    assert.equal(root.visible,true);
    assert.ok(root.position.distanceTo(local)<1e-5);
    act('Vyložit úlovek');
    advance(.33);
    assert.ok(root.position.distanceTo(local)>.1);
    assert.equal(ctx.cargo(car),a);
    advance(.4);
    assert.equal(ctx.held,a);
    assert.equal(ctx.held.root,root);
    assert.equal(root.parent,ctx.scene);
    assert.equal(root.scale.x,a.scale);
    assert.equal(ctx.cargo(car),null);
    act('Zavřít kufr',true); advance();
    assert.equal(ctx.held,a);
  });
}

test('opening never swaps two occupied slots, rejected transfers preserve the model',t=>{
  const {ctx,car,hold,act,advance,offer}=setup(t,'octavia');
  const a=hold();
  act('Otevřít kufr'); advance();
  const move=ctx.transfer;
  ctx.transfer=()=>false;
  assert.equal(offer().run(),false);
  assert.equal(a.root.parent,ctx.scene);
  ctx.transfer=move;
  act('Naložit úlovek');
  act('Zavřít kufr',true); advance(1.6);
  const b=hold('boar');
  act('Otevřít kufr'); advance();
  assert.match(offer().label,/Nevejde/);
  assert.equal(ctx.held,b);
  assert.equal(ctx.cargo(car),a);
  ctx.held=null;
  ctx.transfer=()=>false;
  const local=a.root.position.clone();
  act('Vyložit úlovek'); advance();
  assert.ok(a.root.position.distanceTo(local)<1e-6);
  assert.equal(a.root.parent,car.mesh.userData.body);
  assert.equal(ctx.cargo(car),a);
});

test('closing or walking away mid-lift returns the same catch to the boot',t=>{
  const {ctx,car,hold,act,advance,stand}=setup(t,'golf4');
  const a=hold();
  act('Otevřít kufr'); advance();
  act('Naložit úlovek'); advance();
  const local=a.root.position.clone();
  act('Vyložit úlovek'); advance(.44);
  stand(car,1.3,0);
  advance();
  assert.ok(a.root.position.distanceTo(local)<1e-6);
  stand();
  act('Vyložit úlovek'); advance(.32);
  act('Zavřít kufr',true); advance(1.5);
  assert.equal(ctx.held,null);
  assert.equal(ctx.cargo(car),a);
  assert.equal(a.root.visible,false);
});

test('Fabia checks the folded mesh at the original scale, including during handoff',t=>{
  const {car,hold,act,advance,ctx,offer}=setup(t,'fabia');
  act('Otevřít kufr'); advance();
  for(const name of Object.keys(ANIMALS)) {
    const a=hold(name,1.04);
    if(!['hare','rabbit'].includes(name)) {
      assert.match(offer().label,/Nevejde/,name);
      assert.ok(offer().run());
      assert.equal(ctx.held,a);
      assert.equal(ctx.cargo(car),null);
      assert.equal(a.root.scale.x,1.04);
      ctx.held=null;
      continue;
    }
    for(const action of ['Naložit úlovek','Vyložit úlovek']) {
      act(action);
      for(let i=0;i<55;i++) {
        advance(1/60);
        assert.ok(a.root.scale.distanceTo(new T.Vector3(1.04,1.04,1.04))<1e-8);
      }
      if(ctx.held) continue;
      const bounds=new T.Box3().setFromObject(a.root,true).translate(car.mesh.position.clone().negate());
      assert.ok(bounds.min.y>.36 && bounds.max.y<1.1,name);
      assert.ok(bounds.min.x>-.61 && bounds.max.x<.61,name);
      assert.ok(bounds.min.z>1.09 && bounds.max.z<2.01,name);
    }
    assert.equal(ctx.held,a);
    ctx.held=null;
  }
});

test('front door, despawn and disposal leave original parts and input intact',t=>{
  const {ctx,car,trunk,act,advance,offer}=setup(t,'octaviaCombi');
  const body=car.mesh.userData.carState.body, mask=body.layers.mask;
  act('Otevřít kufr'); advance();
  assert.ok(setDoor(car,0,.4));
  ctx.player.boarding={veh:car};
  advance();
  assert.equal(offer(),null);
  assert.equal(body.layers.mask,mask);
  assert.ok(car._door);
  setDoor(car,0,0);
  ctx.player.boarding=null;
  act('Otevřít kufr'); advance();
  ctx.cars=[];
  advance();
  assert.equal(body.layers.mask,mask);
  ctx.cars=[car];
  act('Otevřít kufr'); advance();
  const old=offer();
  trunk.dispose();
  assert.equal(body.layers.mask,mask);
  assert.equal(old.run(),false);
  assert.equal(offer(),null);
});

test('van doors, measured clearance, selective removal and freed capacity', t=>{
  const {ctx,car,stand,act,advance,hold,offer}=setup(t,'van');
  act('Otevřít kufr');advance();
  assert.ok(car.mesh.getObjectByName('van-door-left').rotation.y < -1.5);
  assert.ok(car.mesh.getObjectByName('van-door-right').rotation.y > 1.5);
  hold('stag',1.18);
  assert.match(offer().label,/Nevejde/);
  const a=hold('stag',1), b1=offer();
  assert.match(b1.label,/0\/4.*\+2/);
  act('Naložit úlovek');advance();
  const b=hold('stag',.96);
  assert.match(offer().label,/2\/4/);
  act('Naložit úlovek');advance();
  const [A,B]=[a,b].map(v=>new T.Box3().setFromObject(v.root,true).translate(car.mesh.position.clone().negate()));
  assert.ok(A.max.x<B.min.x && A.min.x>-.75 && B.max.x<.75);
  for(const box of [A,B]) {
    assert.ok(box.min.y>.55 && box.max.y<1.91);
    assert.ok(box.min.z>.13 && box.max.z<2.32);
  }
  assert.equal(offer().label.includes('4/4'),true);
  const extra=hold('rabbit');
  assert.match(offer().label,/Nevejde/);
  assert.equal(ctx.held,extra);
  ctx.held=null;
  stand(car,-.55);
  const stale=offer();
  stand(car,.55);
  assert.equal(stale.run(),false);
  assert.match(offer().label,/2\. Jelen/);
  act('Vyložit úlovek');advance();
  assert.equal(ctx.held,b);
  assert.deepEqual(ctx.manifest(car).map(e=>e.animal),[a]);
  assert.match(offer().label,/2\/4/);
  act('Naložit úlovek');advance();
  stand(car,-.55);
  act('Vyložit úlovek');advance();
  assert.equal(ctx.held,a);
  act('Zavřít kufr',true);advance();
  assert.equal(car.mesh.getObjectByName('van-door-left'),undefined);
  assert.equal(b.root.visible,false);
});

test('open Ranger bed has a hinged tailgate and a persistent exposed load', t=>{
  const {car,act,advance,hold,offer,ctx}=setup(t,'ranger');
  act('Otevřít čelo korby'); advance();
  const pivot=car.mesh.userData.rangerTailgate;
  assert.ok(pivot.rotation.x>1.5);
  hold('stag');
  assert.match(offer().label,/Chybí upínací sada/);
  const a=hold('boar');
  act('Naložit úlovek');advance();
  act('Zavřít čelo korby',true);advance();
  assert.equal(pivot.rotation.x,0);
  assert.ok(a.root.visible);
  assert.equal(a.root.parent,car.mesh.userData.body);
  act('Otevřít čelo korby');advance();
  act('Vyložit úlovek');advance();
  assert.equal(ctx.held,a);
});

test('four small loads fill all van units, each remains selectable', t=>{
  const {ctx,car,stand,act,advance,hold,offer}=setup(t,'van');
  act('Otevřít kufr');advance();
  const catches=[];
  for(const species of ['rabbit','hare','rabbit','hare']) {
    catches.push(hold(species));
    act('Naložit úlovek');advance();
  }
  const list=ctx.manifest(car);
  assert.equal(list.length,4);
  hold('rabbit');
  assert.match(offer().label,/Nevejde se.*4\/4/);
  ctx.held=null;
  for(let i=3;i>=0;i--) {
    stand(car,.69);
    act('Vyložit úlovek');advance();
    assert.ok(catches.includes(ctx.held));
    catches.splice(catches.indexOf(ctx.held),1);
    ctx.held=null;
    assert.equal(list.length,i);
  }
  act('Zavřít kufr');
});

test('bed sides and closed tailgate contain sliding cargo, lowered gate extends its travel',async t=>{
  const {slideCargo}=await import('../js/hunting/cargo-physics.js');
  const {ctx,car,act,advance,hold}=setup(t,'ranger');
  act('Otevřít čelo korby');advance();
  for(const species of ['rabbit','hare']) {
    hold(species);
    act('Naložit úlovek');advance();
  }
  const list=ctx.manifest(car),[a,b]=list;
  for(let i=0;i<60;i++) {
    car.speed+=.18;
    car._lat-=.18;
    for(const e of list) {
      assert.equal(slideCargo(car,e,1/60,list,false),undefined);
      assert.ok(Math.abs(e.x)+e.w*.5<=e.space.half+.0001);
      assert.ok(e.z+e.d*.5<=e.space.back+.0001);
    }
    assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2-.0001 || Math.abs(a.z-b.z)>=(a.d+b.d)/2-.0001);
  }
  let fell;
  for(let i=0;i<70 && !fell;i++) {
    car.speed+=.22;
    fell=slideCargo(car,a,1/60,list,true);
  }
  assert.ok(fell && a.z>a.space.back+.5);
});
