import * as THREE from 'three';
import { bodyDims, BONE } from '../bodyshape.js';
import { buildJoints } from '../bodyjoints.js';
import { BodyMesh } from '../bodymesh.js';
import { buildBody } from '../bodybuild.js';
import { buildHead } from '../bodyhead.js';
import { pickOutfit, seededRnd } from '../wardrobe.js';
import { patchPeopleMaterial } from '../peoplemat.js';

const shirts=[0xef3851,0x151a25,0xf6f1e4,0x208bea,0xf7b324,0x227e73,0x8029bc,0xf47741];
const ink=0x141826, chalk=0xfafff7;

// Keep a light replacement when the optional people pack is missing.
// The two starters have their own fitted kit and a checked chest band.
function outfit(i,starter) {
  const rand=seededRnd(8714+i);
  const archetype=starter || i%5<2 ? 'f30' : 'm30';
  const pins=starter ? {
    top:'tee',jacket:i ? 0x17edc0 : 0xff245e,bottom:'shorts',pants:ink,
    shoes:'sneaker',shoeColor:chalk,hair:i ? 0xd89547 : 0x211522,
    skin:i ? 0xe7a676 : 0xb97756,hairStyle:i ? 'bob' : 'pony',
    hat:null,glasses:false,bag:null,
  } : {
    top:['tee','hoodie','tee','jacket','tee','shirt'][i%6],
    jacket:shirts[(i*3)%shirts.length],bag:null,hat:i%4===0 ? 'cap' : null,
    hatColor:shirts[(i+2)%shirts.length],
  };
  return pickOutfit(archetype,rand,pins);
}

function kit(shape,d,look) {
  const k=d.k;
  const edge=(x,y)=>[k*x,k*y,-d.trunkAt(y*k).fz-.013*k+x*x*2.35*k];
  for (let col=0;col<8;col++) for (let row=0;row<2;row++) {
    const x=(col-4)*.027,y=1.302+row*.027;
    shape.fan([edge(x,y),edge(x+.027,y),edge(x+.027,y+.027),edge(x,y+.027)],
      (col+row)%2 ? chalk : ink,BONE.chest,{normal:[0,0,-1]});
  }
  for (const side of [-1,1]) {
    const x=side*(d.shoulderX+.004*k);
    const cuff=(y,rx,c)=>({x,y:y*k,rx:rx*k,c});
    shape.tube([cuff(.966,.032,ink),cuff(.935,.031,ink),cuff(.92,.03,look.topColor)],
      {b:side<0 ? BONE.elbowL : BONE.elbowR});
    shape.blob(side*.079*k,d.chinY+.022*k,-.004*k,.009,.017,.009,0xffcf61,BONE.head);
  }
}

// A supporter scarf stretched above the head. Sleeves, arms and scarf
// follow the same chest motion, so the ends stay in the raised hands.
function scarf(shape,d,color) {
  const k=d.k, y=d.shoulderY+.53*k;
  for(let n=0;n<12;n++) {
    const x=(n-6)*.09*k, b=x+.09*k;
    const edge=n===1 || n===10;
    for(let row=0;row<2;row++) {
      const top=y+row*.085*k;
      const point=(u,v)=>[u,v+.09*u*u,-.088*k];
      shape.fan([point(x,top),point(b,top),point(b,top+.085*k),point(x,top+.085*k)],
        edge ? chalk : n>=4 && n<=7 ? ((row+n)%2 ? chalk : ink) : color,BONE.chest,
        {normal:[0,0,-1]});
    }
  }
}

// Shorten the two shorts legs before lofting them, retaining the seam,
// shading, and the same knee and hip skinning as a pedestrian.
class StarterShape extends BodyMesh {
  tube(rings,opts) {
    if (opts?.b===BONE.legL || opts?.b===BONE.legR) {
      const k=this.scale;
      for (const r of rings) {
        if (Math.abs(r.y-.6*k)<.001) {
          r.y=.753*k;
          r.rx+=.008*k; r.fz+=.008*k; r.bz+=.008*k;
        } else if (r.y>.68*k && r.y<.72*k) {
          r.y=.78*k;
          r.c2=chalk;
        }
      }
    }
    return super.tube(rings,opts);
  }
}

// One skinned draw per row. Bind everyone at the origin before moving the
// individual rigs. 12 x 17 bones fits the byte palette on both renderers.
export function fallbackFigures(count,starter=false,seed=0) {
  const root=new THREE.Group(), people=[], bones=[];
  const shape=starter ? new StarterShape() : new BodyMesh();
  for (let i=0;i<count;i++) {
    const look=outfit(i+seed,starter);
    const height=starter ? (i ? 1.77 : 1.72) : (look.fem ? 1.68 : 1.79)+Math.sin((i+seed)*15)*.084;
    const d=bodyDims(look.arch,height);
    const group=new THREE.Group(), body=new THREE.Group();
    root.add(group);
    group.add(body);
    const rig=buildJoints(d,group,body), first=shape.bi.length;
    shape.scale=d.k;
    buildBody(shape,d,look);
    buildHead(shape,d,look);
    if (starter) kit(shape,d,look);
    if (!starter && i===3) {
      rig.J.scarf=true;
      scarf(shape,d,seed%2 ? 0x0bbe92 : 0xf22551);
    }
    for(let n=first;n<shape.bi.length;n++) shape.bi[n]+=bones.length;
    bones.push(...rig.bones);
    people.push(rig.J);
  }
  root.updateMatrixWorld(true);
  const geo=shape.build();
  const mat=patchPeopleMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.79}));
  const mesh=new THREE.SkinnedMesh(geo,mat);
  mesh.bind(new THREE.Skeleton(bones),new THREE.Matrix4());
  root.add(mesh);
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,0),22);
  mesh.castShadow=true;
  function detail(near) {
    const {farStart,farCount,nearCount}=geo.userData;
    geo.setDrawRange(near ? 0 : farStart,near ? nearCount : farCount);
    mesh.castShadow=near;
  }
  return {root,people,detail};
}
