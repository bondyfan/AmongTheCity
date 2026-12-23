import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {DUPLEX} from '../js/clubs/plan.js';
import {DOOR,LIFTS,stage,planFor} from '../js/clubs/duplex/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {entry,shell}=await import('../js/clubs/duplex/architecture.js');
const {room,palettes}=await import('../js/clubs/duplex/rooms.js');
const clock={value:new T.Vector2(2.5,.4)};
const settings=i=>({...DUPLEX,palette:palettes[i],gate:i?6:9,stage:stage[i]?.[1]??18});

function blocked(root,x,y,z,distance){
  root.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(x,y,z),new T.Vector3(0,0,Math.sign(distance)),0,Math.abs(distance));
  return ray.intersectObject(root,true).some(hit=>!hit.object.material.transparent);
}

function doors(root,i){
  const z=i?10.3:4.7,span=i?-1.8:1.8;
  for(const [j,lift] of LIFTS.entries()) {
    const move=root.userData.leaves[j];
    for(const k of [0,1,0]){
      move(k);
      for(const d of [-.26,.26])assert.equal(blocked(root,lift+d,1.41,z,span),!k);
    }
  }
}

test('DupleX entrance clears the pedestrian route, follows the pavement and opens both lift pockets',()=>{
  const front=new T.Group(),root=new T.Group(),plan=planFor(0);
  shell(front);
  plan.streetY=(x,z)=>-.13+.027*(x-DOOR)+.018*z;
  entry(root,settings(0),clock,plan,.15);
  for(const x of [DOOR-.8,DOOR,DOOR+.8]){
    for(const g of [root,front])assert.equal(blocked(g,x,1.56,-4.75,8),false);
  }
  const posts=root.getObjectByName('DupleX / chrome');
  const planned=plan.blocks.filter(b=>b.kind==='post');
  assert.equal(posts.count,planned.length);
  const m=new T.Matrix4(),v=new T.Vector3();
  for(let i=0;i<posts.count;i++){
    posts.getMatrixAt(i,m);
    v.setFromMatrixPosition(m);
    assert.ok(planned.some(b=>Math.hypot(b.u-v.x,b.v-v.z)<.00001));
    assert.ok(Math.abs(v.y-plan.streetY(v.x,v.z))<.00001);
  }
  doors(root,0);
});

test('DupleX stages face their dance floors and the two video panels share the music clock',()=>{
  for(const i of [1,2,3,4]){
    const root=new T.Group();
    room(root,settings(i),planFor(i),clock)(2.5,.4);
    if(!stage[i])continue;
    const mark=root.getObjectByName('DupleX');
    assert.equal(mark.geometry.type,'ExtrudeGeometry');
    assert.equal(mark.position.x,stage[i][0]);
    assert.equal(Math.sign(Math.cos(mark.rotation.y)),i===3?1:-1);
    if(i!==2)continue;
    doors(root,i);
    for(const name of ['waves','console']){
      const panel=root.getObjectByName('DupleX / '+name);
      const shader={uniforms:{},fragmentShader:T.ShaderLib.basic.fragmentShader};
      panel.material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.showTime,clock);
      assert.equal(shader.uniforms.desk.value,Number(name==='console'));
    }
  }
});
