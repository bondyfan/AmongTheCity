import * as T from 'three';
import { bodyDims, BONE } from '../../../bodyshape.js';
import { buildJoints } from '../../../bodyjoints.js';
import { BodyMesh } from '../../../bodymesh.js';
import { buildBody } from '../../../bodybuild.js';
import { buildHead } from '../../../bodyhead.js';
import { pickOutfit, seededRnd } from '../../../wardrobe.js';
import { patchPeopleMaterial } from '../../../peoplemat.js';
import { Sculpt, v } from './sculpt.js';

// The citizen body uses a mitt and thumb at street distance. Replace only
// those two blobs on each hand with the close-up grip around the actual tool.
class WorkerBody extends BodyMesh {
  blob(x,y,z,rx,ry,rz,c,b,options) {
    if (b!==BONE.handL && b!==BONE.handR) super.blob(x,y,z,rx,ry,rz,c,b,options);
    return this;
  }
}

const down=v(0,-1,0);
function arm(J, side, wrist) {
  const upper=side>0 ? J.armR : J.armL;
  const lower=side>0 ? J.elbowR : J.elbowL;
  const hand=side>0 ? J.handR : J.handL;
  hand.name='mason-wrist-'+side;
  const a=lower.position.length(), b=hand.position.length();
  const inv=new T.Matrix4(), dir=v(), pole=v(), elbow=v();
  const rot=new T.Quaternion();
  return (chest,tool)=>{
    // Solve in the game's shoulder space. No dependency on last frame's
    // scene matrices or even on the visibility of the director's root.
    inv.multiplyMatrices(chest,upper.parent.matrix).invert();
    dir.copy(wrist).applyMatrix4(tool.matrix).applyMatrix4(inv);
    const d=dir.length();
    dir.divideScalar(d);
    pole.set(side*.69,-1,.21);
    pole.addScaledVector(dir,-pole.dot(dir)).normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    elbow.copy(dir).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    upper.quaternion.setFromUnitVectors(down,pole.copy(elbow).normalize());
    rot.setFromUnitVectors(down,dir.multiplyScalar(d).sub(elbow).normalize());
    lower.quaternion.copy(upper.quaternion).invert().multiply(rot);
  };
}

export function mason(parent, mat, drill) {
  const group=new T.Group(), body=new T.Group();
  group.name='mason-citizen';
  group.add(body);
  const dims=bodyDims('m30',1.81);
  const look=pickOutfit('m30',seededRnd(62247),{
    top:'jacket',open:false,jacket:0x344452,pants:0x273342,shoes:'boot',shoeColor:0x42362c,
    bag:null,hat:null,hairStyle:'crop',glasses:true,
  });
  look.vest=0xe16e1e;
  look.strips=0xd4dbcf;
  const shape=new WorkerBody();
  buildBody(shape,dims,look);
  buildHead(shape,dims,look);
  const {J,bones}=buildJoints(dims,group,body);
  group.updateMatrixWorld(true);
  const material=patchPeopleMaterial(new T.MeshStandardMaterial({vertexColors:true,roughness:.78,envMapIntensity:.55}));
  const citizen=new T.SkinnedMesh(shape.build(),material);
  citizen.bind(new T.Skeleton(bones),new T.Matrix4());
  citizen.boundingSphere=new T.Sphere(v(0,dims.hipY,0),1.4);
  group.add(citizen);
  const helmet=new Sculpt();
  helmet.loft(0xf49b0b,[[.19,0],[.193,.106,.145,0,-.013],[.203,.107,.144,0,-.013],
    [.209,.102,.113],[.251,.095,.105],[.283,.066,.079],[.294,0]],24);
  helmet.finish(J.head,'mason-helmet',mat);
  group.position.set(-.839,-.011,0);
  group.rotation.y=-Math.PI/2;
  group.updateMatrix();
  parent.add(group);
  const left=arm(J,-1,drill.brace), right=arm(J,1,drill.trigger);
  const chest=new T.Matrix4();
  return ({lean,kick,breath})=>{
    J.torso.rotation.x=-.14-.125*lean+kick;
    J.chest.rotation.x=-.033+breath;
    J.head.rotation.x=-.077;
    J.legL.rotation.x=.16;
    J.legR.rotation.x=-.16;
    J.footL.rotation.x=-.16;
    J.footR.rotation.x=.16;
    J.torso.updateMatrix();
    J.chest.updateMatrix();
    chest.multiplyMatrices(group.matrix,J.torso.matrix).multiply(J.chest.matrix);
    drill.tool.updateMatrix();
    left(chest,drill.tool);
    right(chest,drill.tool);
  };
}
