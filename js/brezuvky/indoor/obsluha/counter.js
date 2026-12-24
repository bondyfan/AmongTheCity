import { BodyMesh } from '../../../bodymesh.js';
import { localSkin } from './cast.js';

// Same slab as bars.js, 10.3 cm thick at y = 1.085.
export const TOP=1.1365, RIM=.124, NECK=.188;

// Bottle pivot at the grip, tumbler pivot at its foot. All the opaque
// parts of a station share a single draw, including the moving stream.
export function counter(T,parent,material,index) {
  const m=new BodyMesh(), drink=index?0xf35235:0xff900f;
  const brass=0xffd789,ice=0xd4faff,glass=index?0x2a7082:0x288065;
  const bones=[];
  function part(name,rows,segs=12) {
    const b=new T.Bone();
    b.name=name;
    m.tube(rows.map(([y,rx,c])=>({y,rx,c})),{b:bones.length,segs,far:false});
    bones.push(b);
    return b;
  }
  const bottle=part('Láhev',[[-.116,0,glass],[-.116,.037,glass],[-.106,.043,glass],
    [-.09,.043,glass],[-.089,.043,brass],[-.083,.043,brass],[-.082,.043,0xf5ebd2],
    [-.019,.043,0xf5ebd2],[-.018,.043,brass],[-.013,.043,brass],[-.012,.043,glass],
    [.057,.043,glass],[.091,.02,glass],[.145,.016,glass],[.146,.017,brass],
    [.161,.017,brass],[.162,.008,0x151531],[NECK,.006,brass],[NECK,0,0x271928]]);
  const cup=part('Sklenice',[[0,0,ice],[0,.036,0x74a7c7],[.007,.036,ice],[.011,.036,0x93bdce],[.011,0,0xa9dfe9]]);
  m.tube([{y:RIM-.004,rx:.042},{y:RIM,rx:.042},{y:RIM,rx:.038},{y:RIM-.004,rx:.038}],
    {b:1,c:ice,segs:16,far:false});
  const juice=new T.Bone();
  juice.name='Limonáda';
  bones.push(juice);
  m.tube([{y:.011,rx:.031,b:1},{y:.96,rx:.034},{y:1,rx:.034,c:brass},{y:1,rx:0,c:brass}],
    {b:2,c:drink,segs:12,far:false});
  const stream=part('Proud',[[0,.003,drink],[.08,.005,brass],[1,.006,drink]],6);
  const cloth=new T.Bone();
  cloth.name='Utěrka';
  bones.push(cloth);
  for(const z of [-.012,.003]) {
    const h=z<0?0:.008;
    m.tube([{y:h,rx:.081,rz:.059},{y:h+.006,rx:.081,rz:.059},
      {y:h+.008,rx:.076,rz:.054},{y:h+.008,rx:0}].map(r=>({...r,z})),
      {b:4,p:5,c:z<0?0x4e8f9e:0xf9e6d7,segs:12,far:false});
  }
  const rig=new T.Group();
  rig.add(...bones);
  cup.add(juice);
  const mesh=localSkin(T,m,material,rig,bones);
  mesh.name='Barové náčiní';
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1.42,0),1);
  parent.add(mesh);
  const wall=new T.Mesh(new T.CylinderGeometry(.041,.036,RIM-.01,16,1,true),
    new T.MeshBasicMaterial({transparent:true,opacity:.105,depthWrite:false,color:0x698aa4}));
  mesh.add(wall);
  juice.position.y=.011;
  juice.matrixAutoUpdate=false;
  const lip=new T.Vector3();
  function fill(level,flow) {
    wall.quaternion.copy(cup.quaternion);
    wall.position.set(0,.067,0).applyQuaternion(cup.quaternion).add(cup.position);
    juice.scale.y=Math.max(.0001,.092*level);
    // Keep the bottom fixed to the tumbler and shear only the surface
    // toward horizontal, stopping at the lip and the thick glass base.
    juice.updateMatrix();
    juice.matrix.elements[9]=Math.min(Math.tan(cup.rotation.x),juice.scale.y/.034,(.111-juice.scale.y)/.034);
    lip.set(0,NECK,0).applyQuaternion(bottle.quaternion).add(bottle.position);
    stream.position.set(lip.x,cup.position.y+.011+juice.scale.y,lip.z);
    stream.scale.set(flow,Math.max(.0001,lip.y-stream.position.y),flow);
    rig.updateMatrixWorld(true);
  }
  return {cup,bottle,cloth,fill,
    dispose(){
      wall.material.dispose();wall.geometry.dispose();
      mesh.skeleton.dispose();mesh.geometry.dispose();
    }
  };
}
