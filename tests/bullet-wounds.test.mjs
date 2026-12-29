import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Combat } from '../js/combat.js';
import { trace } from '../js/foot-trace.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Group, Scene, Vector3 } = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { makeHuman } = await import('../js/characters/human.js');
const { clearWounds } = await import('../js/characters/wounds.js');
const { FightFx } = await import('../js/fightfx.js');
const [av] = installDummies();

function actor() {
  const cit = makeHuman(av, {height:1.75}, {near:true,calm:true});
  cit.group.position.set(6,23,-17);
  cit.group.rotation.y = .4;
  cit.pose();
  return {cit,mesh:cit.group,x:6,z:-17,hp:100};
}

function shoot(p, fx, damage, accept=true, head=false) {
  const j = p.cit.joints();
  const target = head ? j.head.clone().add(new Vector3(0,.06,0)) : j.chest.clone().lerp(j.hips,.25);
  const direction = new Vector3(0,0,1).applyQuaternion(p.mesh.quaternion);
  const from = target.addScaledVector(direction,-4);
  const source = {
    nearest(x,z,d,want) { want(p); },
    hurt(person,{dmg}) {
      if (!accept) return false;
      person.hp -= dmg;
      person.dead = person.hp<=0;
    },
  };
  const hit = trace({},from,direction,10,[],[source]);
  assert.equal(hit?.kind, head ? 'head' : 'body');
  return new Combat({fx}).bullet(hit,damage,{pos:from});
}

const stains = p => p.cit.parts.cluster.children.filter(o=>o.name==='bullet-stain');

test('only a confirmed wound marks the individual, and skin weights follow a change of pose',()=>{
  const fx = new FightFx(new Scene()), p = actor(), twin = actor();
  assert.equal(p.cit.parts.cluster.geometry,twin.cit.parts.cluster.geometry);
  shoot(p,fx,25,false);
  shoot(p,fx,0);
  assert.equal(stains(p).length,0);
  assert.equal(fx.live,0);
  assert.equal(shoot(p,fx,25),'body');
  assert.ok(fx.live>0);
  fx.update(1);
  assert.equal(fx.live,0);
  assert.equal(stains(p).length,1);
  const [mark] = stains(p);
  assert.equal(mark.skeleton,mark.parent.skeleton);
  assert.ok(mark.receiveShadow && mark.material.isMeshStandardMaterial);
  assert.equal(mark.material.emissive.getHex(),0);
  assert.ok(mark.material.transparent && mark.material.polygonOffset && !mark.material.depthWrite);
  const src = mark.parent.geometry.attributes, dst = mark.geometry.attributes;
  assert.ok(dst.position.count>0 && dst.position.count<src.position.count);
  const xyz = new Vector3().fromBufferAttribute(dst.position,0);
  // The box rig has several vertices at each corner, one per face.
  const normal = new Vector3().fromBufferAttribute(dst.normal,0);
  assert.ok(normal.length() > .98);
  const i = Array.from({length:src.position.count},(_,n)=>n).find(n=>
    new Vector3().fromBufferAttribute(src.position,n).equals(xyz) &&
    new Vector3().fromBufferAttribute(src.normal,n).distanceTo(normal) < 1e-5);
  assert.ok(i!==undefined);
  for (const key of ['skinWeight','skinIndex']) for (let k=0;k<4;k++)
    assert.equal(dst[key].getComponent(0,k),src[key].getComponent(i,k));
  const before = mark.skeleton.boneMatrices.slice();
  p.cit.sitPose(1,1);
  p.cit.pose();
  assert.notDeepEqual(mark.skeleton.boneMatrices,before);
  assert.equal(stains(p)[0],mark);
  assert.equal(stains(twin).length,0);
  let disposed = false;
  mark.geometry.addEventListener('dispose',()=>{disposed=true;});
  p.cit.dispose();
  assert.ok(disposed);
  twin.cit.dispose();
  fx.dispose();
});

test('a lethal hit leaves a mark, repeated fire stays bounded and a reused body starts clean',()=>{
  const fx = new FightFx(), p = actor();
  for (let i=0;i<5;i++) shoot(p,fx,4);
  assert.equal(stains(p).length,5);
  const [oldest] = stains(p);
  assert.equal(shoot(p,fx,4,true,true),'down');
  assert.equal(stains(p).length,5);
  assert.equal(oldest.parent,null);
  clearWounds(p.mesh);
  assert.equal(stains(p).length,0);
  p.cit.dispose();
});

test('a seated wound is projected once, survives the fall and leaves with the same body',async()=>{
  const { fallenDriver } = await import('../js/characters/fallen-driver.js');
  const { initSeated,updateSeated } = await import('../js/characters/seated.js');
  const frames = [];
  initSeated({
    getRenderTarget(){}, getClearAlpha(){}, getClearColor(){}, setClearColor(){},
    setRenderTarget(){}, clear(){},
    render(scene) {
      const marks = [];
      scene.traverse(o=>{if (o.name==='bullet-stain') marks.push(o.id);});
      frames.push(marks);
    },
  });
  const mesh = new Group(), body = new Group();
  const glassU = {uCabC:{value:{x:.32,y:.45}},uCabW:{value:{x:-.32}},uCabB:{value:{w:0}}};
  body.material = {userData:{glassU}};
  const st = mesh.userData.carState = {body,born:{dKey:'@civ0',D:[1,1,1,1],P:{x:0}}};
  const f = st.injured = fallenDriver({mesh},false);
  const camera = {position:new Vector3(-.32,1.6,-4)};
  f.hits.push({view:8,u:.5,v:.53,head:false});
  updateSeated(.1,camera);
  assert.equal(f.hits.length,0);
  assert.equal(frames[0].length,1);
  assert.equal(f.pose.y,2);
  updateSeated(.1,camera);
  assert.equal(frames.length,1);
  st.injured = null;
  st.fallen = f;
  f.hits.push({view:8,u:.5,v:.78,head:true});
  updateSeated(.2,camera);
  updateSeated(1,camera);
  assert.equal(f.pose.y,1);
  assert.equal(frames[2].length,2);
  assert.deepEqual(frames[2],frames[1]);
  assert.equal(frames[2][0],frames[0][0]);
  const driver = f.release(true);
  assert.equal(stains({cit:driver}).length,2);
  driver.dispose();
});
