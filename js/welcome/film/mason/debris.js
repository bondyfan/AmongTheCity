import * as T from 'three';
import { bore, noise } from './wall.js';

function cloudTexture() {
  const size=64, data=new Uint8Array(size*size*4);
  for (let i=0;i<size*size;i++) {
    const x=(i%size+.5)/32-1, y=((i>>6)+.5)/32-1;
    const a=Math.max(0,1-x*x-y*y);
    const wisp=.51+.29*Math.sin(21*y+7*x+1.6*Math.cos(8*x))+.18*Math.cos(32*x+17*y);
    data.set([255,205,147,Math.round(223*a*wisp*(.6+.4*noise(i)))],4*i);
  }
  const map=new T.DataTexture(data,size,size);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export const START=.62, STOP=2.85;

export function debris(parent, mobile, reduced) {
  const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshBasicMaterial(),reduced ? 11 : mobile ? 24 : 85);
  const clouds=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    transparent:true, depthWrite:false, opacity:reduced ? .096 : .175, map:cloudTexture(),
  }),reduced ? 9 : mobile ? 16 : 27);
  chips.name='mason-chips';
  clouds.name='mason-dust';
  for (const mesh of [chips,clouds]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled=false;
    parent.add(mesh);
  }
  const m = new T.Object3D();
  const tints = [0xffdeac,0x948370,0x524943,0xe1b789].map(c=>new T.Color(c));
  chips.setColorAt(0,tints[0]);

  // Derive every birth and trajectory from film time. A seek or a missed
  // frame cannot add a second burst or leave an old cloud behind.
  function stream(mesh, t, eye) {
    const dust=mesh===clouds, period=dust ? .65 : .26;
    const capacity=mesh.instanceMatrix.count;
    let live=0;
    for (let i=0;i<capacity;i++) {
      const first=START + i*period/capacity;
      if (first>t) continue;
      const cycle=Math.floor((t-first)/period);
      const born=first+period*cycle;
      if (born>STOP) continue;
      const id=i+capacity*cycle, age=t-born;
      const a=noise(id+4), b=noise(id+75), c=noise(id+16);
      const u=age/(period*(.72+.28*c));
      if (u>=1) continue;
      const force=.75+.25*Math.sin((born-START)*15);
      if (dust) {
        const r=(.008+(.105+.15*a)*u)*Math.min(1,5*(1-u));
        m.position.set(-.012-(.09+b*.16)*age*force,
          bore-.01+(.43*c-.26)*age-.37*age*age,(a-.66)*age*.31);
        m.scale.set(r*1.24,r*.75,1);
        m.lookAt(eye);
        m.rotateZ(5*b+(a-.5)*age*3);
      } else {
        mesh.setColorAt(live,tints[id%4]);
        const vx=(.068+.73*b)*force, vy=.81*c-.27;
        m.position.set(-.004-vx*age,bore+vy*age-4.905*age*age,(a-.5)*age*1.04);
        const r=(.00039+.00148*a**4)*Math.min(1,6*(1-u));
        m.scale.set(r*.72,r*1.35,r*.95);
        m.rotation.set(16*age,8*b+21*age,a+33*age);
      }
      m.updateMatrix();
      mesh.setMatrixAt(live++,m.matrix);
    }
    mesh.count=live;
    mesh.visible=live>0;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    mesh.instanceMatrix.needsUpdate=true;
  }

  return (t,eye) => {
    stream(chips,t,eye);
    stream(clouds,t,eye);
  };
}
