import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {resolve} from '../js/brezuvky/site.js';
import {INTERIOR,WALK} from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE=await import('three');
const {makeIndoor}=await import('../js/brezuvky/indoor.js');
function setup(t) {
  const group=new THREE.Group();
  const api=makeIndoor({THREE,group,width:34,depth:10.9,height:3.15});
  t.after(()=>api.dispose());
  return {api,group};
}

function route(api,start,...points) {
  const p={x:start[0],z:start[1],y:start[2]??0};
  for(const [x,z,height=0] of points) {
    const n=Math.ceil(Math.hypot(x-p.x,z-p.z)/.06);
    const dx=(x-p.x)/n,dz=(z-p.z)/n;
    for(let i=0;i<n;i++) {
      p.x+=dx;p.z+=dz;
      const before={...p};
      const collision=resolve(p,WALK.radius,p.y+INTERIOR.stepUp-.06,p.y+INTERIOR.headroom,api.solids);
      assert.ok(!collision,'collision at '+JSON.stringify(before)+' towards '+[x,z]);
      const next=api.floorY(p);
      assert.ok(Math.abs(next-p.y)<.06,'step at '+JSON.stringify(p)+' to '+next);
      p.y=next;
    }
    assert.ok(Math.abs(p.y-height)<.01,JSON.stringify(p));
  }
}

test('reception, bar, spa and pool walk to the pavilion and gallery',t=>{
  const {api}=setup(t);
  const aisle=[[0,0],[0,-.78],[3.56,-.78],[3.56,-4.12],[18.1,-4.12],[18.1,9.34],[28.1,9.34]];
  route(api,...aisle);
  route(api,...aisle.reverse());
  const gallery=[[19.4,-2.083],[19.4,3.98,3.15],[17.681,3.98,3.15],[17.681,9.316,3.15],
    [27.14,9.316,3.15],[27.14,-5.121,3.15],[13,-5.121,3.15]];
  route(api,...gallery);
  route(api,...gallery.reverse());
  route(api,[22.45,-4.12],[22.45,-8.12]);
  route(api,[7.92,-4.12],[7.92,-7.776]);
  route(api,[11.365,-4.12],[11.365,-6.14]);
  route(api,[14.43,-4.12],[14.43,-7.026]);
  route(api,[14.43,-4.12],[12.25,-4.12],[12.25,3.54],[9.14,3.54]);
  route(api,[3.56,-4.12],[-3.29,-4.12]);
  route(api,[3.56,-4.12],[3.56,-9.42],[3.56,-4.12]);
  route(api,[.33,-4.12],[.33,-8.33]);
});

test('the straight aisle passes reception on the left, restaurant and right stair door',t=>{
  const {api}=setup(t);
  const way=[[-5.37,-7.3,3.15],[2.46,-7.3,3.15],[2.46,-4.62,3.15],
    [7.31,-4.62,3.15],[7.31,-5.117,3.15],[27.212,-5.117,3.15]];
  route(api,...way);
  route(api,...way.slice().reverse());
  route(api,[2.23,-7.3,3.15],[2.23,-9.613,3.15]);
  route(api,[2.46,-4.62,3.15],[2.46,-3.91,3.15],[1.77,-3.91,3.15]);
  const stairs=[[12.25,-4.12],[12.25,3.54],[9.14,3.54],[9.14,-3.02,3.15],[9.14,-5.117,3.15]];
  route(api,...stairs);
  route(api,...stairs.reverse());
  route(api,[17.67,-5.117,3.15],[17.67,9.34,3.15]);
  const up=[[9.14,-5.117,3.15],[9.14,-3.02,3.15],[15.751,-3.02,6.3],[15.751,-5.117,6.3]];
  route(api,...up);
  route(api,...up.reverse());
  route(api,[-3.573,-5.117,6.3],[25.59,-5.117,6.3]);
  const lights=[];
  for(let i=0;i<9;i++) {
    const x=i<7?-.33+4.32*i:i===7?-3.573:18.09;
    const z=i<7?-7.169:-3.275;
    route(api,[x,-5.117,6.3],[x,z,6.3]);
    if(i>6)route(api,[x,-4.025,6.3],[x+5.61,-4.025,6.3]);
    const p={x,z,y:6.3};
    lights.push(p);
    assert.match(api.prompt(p),/Zhasnout/);
    assert.equal(api.interact(p),true);
    assert.match(api.prompt(p),/Rozsvítit/);
  }
  assert.ok(lights.every(p=>api.prompt(p).includes('Rozsvítit')));
});

test('interactive fixtures, contact geometry and release on streaming out',t=>{
  const {api,group}=setup(t);
  const rotor=group.getObjectByName('Lopatky mlýna');
  const p={x:-3.72,z:-7.3,y:3.15};
  assert.ok(rotor.position.y>3.15);
  assert.match(api.prompt(p),/Zastavit mlýn/);
  assert.equal(api.prompt({x:0,z:-1.6,y:0}),'');
  assert.equal(api.interact({...p,y:0}),false);
  for(const [x,z] of [[-3.851,-9.73],[-2.15,-9.44],[-.32,-3.88],[4.5,-7.35]])assert.ok(resolve({x,z},WALK.radius,3.64,4.96,api.solids));
  const angle=rotor.rotation.z;
  api.update(.2,p,.2);
  assert.notEqual(rotor.rotation.z,angle);
  assert.equal(api.interact(p),true);
  const held=rotor.rotation.z;
  api.update(.2,p,1);
  assert.equal(rotor.rotation.z,held);
  const jets={x:11.364,z:-5.51,y:0};
  assert.match(api.prompt(jets),/Zapnout trysky/);
  assert.equal(api.interact(jets),true);
  assert.match(api.prompt(jets),/Vypnout trysky/);
  assert.equal(api.interact({...jets,y:3.15}),false);
  assert.equal(api.interact({x:22.45,z:-7.68,y:0}),true);
  assert.equal(api.interact({x:22.45,z:-7.68,y:0}),false);
  const cue=group.getObjectByName('Kulečníková koule');
  const start=cue.position.clone();
  assert.equal(api.interact({x:12.49,z:4.44,y:0}),false);
  assert.match(api.prompt({x:1.777,z:-3.91,y:3.15}),/kulečník/);
  assert.equal(api.interact({x:1.777,z:-3.91,y:3.15}),true);
  api.update(.2,p,.8);
  assert.ok(cue.position.distanceTo(start)>.6);
  assert.equal(api.interact({x:32,z:0,y:0}),false);
  for(const b of api.solids)assert.ok(b.x1>b.x0 && b.z1>b.z0 && b.y1>b.y0);
  for(const [x,z] of [[22.42,-.97],[22.4,8.339],[25.77,3.02],[-3.26,-.37],[22.65,4.6]])
    assert.ok(resolve({x,z},WALK.radius,.49,1.81,api.solids));
  let released=0;
  for(const item of [rotor.geometry,rotor.material])
    item.addEventListener('dispose',()=>released++);
  api.dispose();api.dispose();
  assert.equal(released,2);
  assert.equal(group.children.length,0);
});

test('the pool reflects only its room, caches the still view and releases the target',t=>{
  const {group,api}=setup(t);
  const surface=group.getObjectByName('Bazén s mozaikovým lemem a vstupními schůdky');
  const map=surface.material.userData.pool.poolMap;
  const camera=new THREE.PerspectiveCamera(72,1.67,.075,100);
  const frame={autoClear:false,pass:0,target:null,
    setRenderTarget(q){this.target=q;},
    getRenderTarget(){return this.target;},
    render(scene,view) {
      this.pass++;
      assert.notEqual(view,camera);
      assert.ok(view.position.y<0);
      assert.ok(scene.children.every(o=>o.geometry!==surface.geometry));
      this.buffer=this.target;
    }
  };
  function render(x,z) {
    camera.position.set(x,1.55,z);
    camera.updateMatrixWorld();
    surface.onBeforeRender(frame,null,camera);
    assert.equal(frame.target,null);
    assert.equal(frame.autoClear,false);
  }
  render(-4,-7.3);
  assert.equal(map.value,null);
  render(22,-2);render(22,-2);
  assert.equal(frame.pass,1);
  assert.equal(map.value,frame.buffer.texture);
  render(22.5,-2);
  assert.equal(frame.pass,2);
  let released=0;
  frame.buffer.addEventListener('dispose',()=>released++);
  api.dispose();
  assert.equal(released,1);
  assert.equal(map.value,null);
});
