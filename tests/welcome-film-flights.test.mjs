import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {createFlights}=await import('../js/welcome/film/flights.js');
const {registerWindow}=await import('../js/welcome/film/kitchen/casement.js');
const {frame}=await import('../js/welcome/film/kitchen/camera.js');
const {plazaFrame}=await import('../js/welcome/film/palac/camera.js');
const {studio}=await import('../js/welcome/film/kitchen/studio.js');
const {validView}=await import('../js/welcome/film/lens.js');

function fixture(t,aspect=16/9,reduced=false) {
  const ctx={camera:new T.PerspectiveCamera(51,aspect,.1,1400)};
  const root=new T.Group(), stage=new T.Group(), seal=new T.Group(), art=studio(false);
  stage.position.set(361.32,223.18,-278.65);
  stage.rotation.y=.4143;
  stage.updateMatrix();
  stage.add(seal);
  const world=(...coords)=>new T.Vector3(...coords).applyMatrix4(stage.matrix).toArray();
  const unit={depth:4.11,span:5.7,windows:[-1.438,1.897].map(x=>
    ({left:x-.95,right:x+.95,base:.786,top:2.882,reach:.308}))};
  function kitchen(t) {
    const view=frame(t,false,aspect<1?1:0,unit,{x:1.897,z:-4.74},{x:1.4,z:-2.09});
    return {...view,eye:world(...view.eye),target:world(...view.target)};
  }
  const from=kitchen(6.8);
  const glass=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),2);
  for (const [i,x] of [1.897,-1.438].entries()) {
    glass.setMatrixAt(i,stage.matrix.clone().multiply(new T.Matrix4().makeTranslation(x,1.834,-4.74))
      .scale(new T.Vector3(-1.9,2.096,-.056)));
  }
  const before=glass.instanceMatrix.array.slice();
  const close=registerWindow(ctx,{unit,glass,show:()=>true},stage,seal,art);
  const flights=createFlights({ctx,root,mobile:aspect<1,reduced,ground:()=>220.22});
  t.after(()=>{
    flights.dispose(); close(); art.dispose();
    glass.geometry.dispose(); glass.material.dispose(); glass.dispose();
  });
  return {flights,ctx,root,stage,from,kitchen,glass,before,close};
}

const vec=a=>new T.Vector3(...a);
const look=v=>vec(v.target).sub(vec(v.eye)).normalize();

function forward(prev,next,seconds) {
  const d=vec(next.eye).sub(vec(prev.eye));
  assert.ok(d.dot(look(next))>=-1e-6,'No dolly backwards');
  assert.ok(look(prev).angleTo(look(next))/seconds<2.55,'No snap in the pan');
  return d.length()/seconds;
}

for(const aspect of [16/9,.46]) test('A continuous right turn past the outside window, stopping at the grounded cat at '+aspect,t=>{
  const {flights,ctx,root,stage,from,kitchen,glass,before,close}=fixture(t,aspect);
  flights.prepare('window');
  const prepared=root.children.slice();
  flights.prepare('window');
  assert.deepEqual(root.children,prepared);
  assert.deepEqual(glass.instanceMatrix.array,before);
  assert.equal(flights.sample('window',.2,null,null),null);
  const sample=u=>flights.sample('window',u,from,null);
  assert.deepEqual(sample(0),from);
  // Match linear and angular velocity at the actual kitchen handoff.
  const prevFrame=kitchen(6.7999),nextFrame=sample(.0001/3.8);
  for(const read of [v=>vec(v.eye),look]) {
    const before=read(from).sub(read(prevFrame)).multiplyScalar(1e4);
    const after=read(nextFrame).sub(read(from)).multiplyScalar(1e4);
    assert.ok(before.distanceTo(after)<.01);
  }
  assert.notDeepEqual(glass.instanceMatrix.array,before);
  const cat=root.getObjectByName('Street tabby');
  const alley=root.getObjectByName('Service alley');
  assert.ok(alley.visible && alley.getObjectByName('Recycling bay'));
  const head=cat.getObjectByName('Cat gaze');
  const leap=cat.getObjectByName('Tabby leap');
  const ears=head.children.filter(b=>b.name==='Ear');
  assert.equal(ears.length,2);
  const anchor=cat.position.clone();
  const feet=stage.worldToLocal(anchor.clone());
  assert.ok(Math.abs(feet.x-6.96)<.01 && Math.abs(feet.z+14.48)<.01);
  const camera=ctx.camera.clone();
  let prev=from,nearest=Infinity;
  const speeds=[];
  for(let i=1;i<=240;i++) {
    const u=i/240, view=sample(u);
    assert.ok(validView(view) && !view.interior);
    speeds.push(forward(prev,view,3.8/240));
    assert.ok(speeds.at(-1)<11);
    const pos=stage.worldToLocal(vec(view.eye));
    assert.ok(pos.z < -5.3 && pos.x > -2.54 && pos.y-feet.y>.37);
    assert.ok(pos.x<feet.x);
    nearest=Math.min(nearest,Math.hypot(pos.x-feet.x,pos.z-feet.z));
    assert.deepEqual(cat.position,anchor);
    assert.deepEqual(alley.position,anchor);
    assert.ok(Math.abs(alley.rotation.y-stage.rotation.y)<1e-6);
    // Frame the ears and gaze all the way to the cut.
    if (u>=.825) {
      camera.position.fromArray(view.eye);
      camera.lookAt(vec(view.target));
      camera.fov=Math.min(92,view.fov*(1+.82*Math.max(0,1-aspect/1.6)));
      camera.updateProjectionMatrix();camera.updateMatrixWorld();
      const face=head.getWorldPosition(new T.Vector3()).project(camera);
      assert.ok(Math.abs(face.x)<.79 && Math.abs(face.y)<.8 && Math.abs(face.z)<1,
        'Cat at '+u+' projects to '+face.toArray());
      for (const ear of ears) {
        const tip=ear.localToWorld(new T.Vector3(0,.084,0)).project(camera);
        assert.ok(Math.abs(tip.x)<.99 && Math.abs(tip.y)<.99);
      }
    }
    assert.equal(leap.position.y,0);
    prev=view;
  }
  assert.ok(nearest>1.24 && nearest<1.27);
  assert.ok(stage.worldToLocal(vec(prev.eye)).x<feet.x-.9);
  assert.ok(speeds[189]>speeds[215] && speeds[215]>speeds[235]);
  sample(.6);
  assert.deepEqual(sample(1),prev);
  assert.deepEqual(ctx.camera.position.toArray(),[0,0,0]);
  if(aspect>1) close();
  else flights.dispose();
  assert.deepEqual(glass.instanceMatrix.array,before);
  flights.dispose();flights.dispose();
  assert.equal(root.children.length,0);
  assert.equal(sample(.5),null);
});

test('A missing mark hides the street and a new take reopens just the borrowed pane',t=>{
  const {flights,root,from,glass,before}=fixture(t);
  const sample=mark=>flights.sample('window',.78,mark,null);
  const take=sample(from);
  assert.ok(validView(take));
  const groups=root.children.slice();
  const open=glass.instanceMatrix.array.slice();
  assert.equal(sample(null),null);
  assert.deepEqual(glass.instanceMatrix.array,before);
  assert.ok(root.children.every(o=>!o.visible));
  assert.deepEqual(sample(from),take);
  assert.deepEqual(glass.instanceMatrix.array,open);
  assert.deepEqual(root.children,groups);
  assert.equal(flights.sample('window',NaN,from,null),null);
  assert.deepEqual(glass.instanceMatrix.array,before);
});

// Wide and portrait endpoints from the live construction site.
const mason={eye:[61.282,221.472,-246.688],target:[61.525,221.422,-247],fov:20.2};
const portrait={eye:[61.086,221.510,-246.450],target:[61.539,221.422,-247],fov:20.2};
const palac=plazaFrame(0,16/9,false);

for(const from of [mason,portrait]) test('The crane and square meet with one cut from x='+from.eye[0],t=>{
  const aspect=from===portrait ? 390/844 : 16/9;
  const {flights}=fixture(t,aspect);
  const to=plazaFrame(0,aspect,false);
  const at=u=>flights.sample('afi',u,from,to);
  assert.deepEqual(at(0),from);
  assert.deepEqual(at(1),to);
  const incoming=vec(to.eye).sub(vec(at(1-.0001/3.65).eye)).multiplyScalar(1e4);
  const outgoing=vec(plazaFrame(.0001,aspect,false).eye).sub(vec(to.eye)).multiplyScalar(1e4);
  assert.ok(incoming.distanceTo(outgoing)<.01,'Keep the glide into the square');
  let last=at(0),cuts=0;
  for(let i=1;i<=360;i++) {
    const view=at(i/360);
    assert.ok(validView(view));
    if(last.eye[0]<100 && view.eye[0]>900) cuts++;
    else assert.ok(forward(last,view,3.65/360)<28);
    if(!cuts) assert.ok(view.eye[0]<61.58 && view.eye[1]>=last.eye[1]);
    else if(last.eye[0]>900) assert.ok(view.eye[0]>=to.eye[0] && view.eye[1]<=last.eye[1]);
    last=view;
  }
  assert.equal(cuts,1);
});

test('All three terminal berths clear the south edge of the canopy before dropping under it',t=>{
  const {flights}=fixture(t);
  for (const dx of [0,19,-18,null]) {
    const to=dx==null ? {eye:[21,223.032,-133.57],target:[31,221.742,-131.46],fov:43} :
      {eye:[24.29+dx,221.73,-136.12+.019*dx],target:[34.73+dx,222.17,-131.46+.019*dx],fov:26};
    const at=u=>flights.sample('station',u,null,to);
    assert.deepEqual(at(1),to);
    let prev=at(0);
    for(let i=1;i<=500;i++) {
      const current=at(i/500),[x,y,z]=current.eye;
      assert.ok(validView(current) && prev.eye[1]>=y);
      assert.ok(forward(prev,current,3.1/500)<60);
      if(dx!=null && y<222.95) {
        const traveller=Math.hypot(x-23.802-dx,z+135.14-.019*dx);
        assert.ok(traveller>.65,'Clear the standing passenger at the door');
      }
      if(y>224.32 && y<225.69) assert.ok(z>-134.24+.019*(x-21)+.16);
      prev=current;
    }
  }
});

test('Reduced motion, missing marks and cancelled takes',t=>{
  const {flights,from,root}=fixture(t,.46,true);
  assert.equal(flights.sample('missing',.4,from,null),null);
  assert.equal(flights.sample('window',NaN,from,null),null);
  assert.equal(flights.sample('afi',.2,null,palac),null);
  assert.equal(flights.sample('station',.5,null,null),null);
  const first=flights.sample('window',0,from,null);
  const last=flights.sample('window',1,from,null);
  assert.deepEqual(first,last);
  assert.deepEqual(flights.sample('afi',.8,mason,palac),palac);
  assert.equal(root.getObjectByName('Street tabby').visible,false);
  assert.deepEqual(flights.sample('station',.1,null,palac),palac);
});

test('A damaged or replaced pane keeps its new transform when skipped',t=>{
  const {flights,from,glass,before,close}=fixture(t);
  flights.sample('window',.18,from,null);
  const pane=glass.instanceMatrix.array.slice(0,16).every((n,i)=>n===before[i]) ? 1 : 0;
  const changed=new T.Matrix4().makeTranslation(356,228,-280);
  glass.setMatrixAt(pane,changed);
  close();
  const after=new T.Matrix4();
  glass.getMatrixAt(pane,after);
  assert.ok(after.equals(changed));
});

test('The island crosses below the canopy and matches the forward speed of the crane shot',t=>{
  const {flights}=fixture(t);
  const x=16.9+.5*12.08/18.4;
  const cranes={eye:[x,221.88,-155.68],target:[53,247,-247],fov:55.5};
  const at=t=>flights.sample('island',t/2.55,null,cranes);
  let prev=at(0);
  for(let i=1;i<=255;i++) {
    const next=at(i/100);
    assert.ok(validView(next));
    assert.ok(next.eye[2]<prev.eye[2]);
    if(next.eye[2]<-135 && next.eye[2]>-143) assert.ok(next.eye[1]<224.25);
    assert.ok(look(prev).angleTo(look(next))<.025);
    prev=next;
  }
  assert.deepEqual(prev,cranes);
  const velocity=vec(cranes.eye).sub(vec(at(2.5499).eye)).multiplyScalar(1e4);
  assert.ok(velocity.distanceTo(vec([.037,0,-1.36]))<.01);
});

test('the station keeps the island orbit including both tangents',async t=>{
  const {sweep}=await import('../js/welcome/film/terminal/sweep.js');
  const {flights,ctx}=fixture(t);
  ctx.player={pos:{x:25,z:-122},y:221};
  const arc=t=>sweep(ctx,()=>220.22,t,false);
  const start=arc(-3.1), bus=arc(0);
  const at=t=>flights.sample('station',t/3.1,start,bus);
  assert.deepEqual(at(0),start);
  let prev=start;
  for(let i=1;i<=310;i++) {
    const next=at(i/100);
    assert.ok(validView(next));
    assert.ok(look(prev).angleTo(look(next))<.004);
    const step=vec(next.eye).distanceTo(vec(prev.eye));
    assert.ok(step>.013 && step<.037);
    assert.ok(next.eye[1]<224.25);
    prev=next;
  }
  assert.deepEqual(prev,bus);
  const velocity=(a,b)=>vec(b.eye).sub(vec(a.eye)).multiplyScalar(1e4);
  assert.ok(velocity(arc(-3.1001),start).distanceTo(velocity(start,at(.0001)))<.001);
  assert.ok(velocity(at(3.0999),bus).distanceTo(velocity(bus,arc(.0001)))<.001);
});
