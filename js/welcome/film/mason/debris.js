import * as T from 'three';
import { bore, noise } from './wall.js';

function cloudTexture() {
  const size=64, data=new Uint8Array(size*size*4);
  for (let i=0;i<size*size;i++) {
    const x=(i%size+.5)/32-1, y=((i>>6)+.5)/32-1;
    const a=Math.max(0,1-x*x-y*y);
    const wisp=.51+.29*Math.sin(21*y+7*x+1.6*Math.cos(8*x))+.18*Math.cos(32*x+17*y);
    data.set([240,214,178,Math.round(223*a*wisp*(.6+.4*noise(i)))],4*i);
  }
  const map=new T.DataTexture(data,size,size);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export const START=.62, STOP=2.85;

// A few larger flakes shear off as the carbide breaks through the skin
// of the concrete. Solve impact with the deck once, then evaluate the
// short rebound and final rest from the same clock as the drill.
function flakes(count) {
  const g=9.81;
  return Array.from({length:count},(_,i)=>{
    const r=.002+.003*noise(i*8+32), a=i*2.4;
    const born=START+.023+1.94*(i/count)**2;
    const vy=.85*noise(i+9)-.48, vx=.13+.33*noise(i+97), vz=.37*Math.cos(a);
    const y0=bore+.011*Math.sin(a), height=.53*r;
    const speed=Math.sqrt(vy*vy+2*g*(y0-height)), impact=(speed+vy)/g;
    const bounce=2*speed*(.11+.13*noise(i+23))/g;
    const flatX=Math.round((a+17*impact)/Math.PI)*Math.PI;
    const flatZ=Math.round((a-27*impact)/Math.PI)*Math.PI;
    return (t,m)=>{
      if (t<born) return false;
      const age=t-born, air=Math.min(age,impact);
      const hop=Math.max(0,Math.min(age-impact,bounce));
      const y=age<impact ? y0+air*(vy-.5*g*air) : height+.5*g*hop*(bounce-hop);
      const travel=air+.41*hop;
      m.position.set(-.008-vx*travel,y,.011*Math.cos(a)+vz*travel);
      m.scale.set(r*1.16,height,r*.89);
      const settle=T.MathUtils.smoothstep(hop,0,bounce);
      m.rotation.set(T.MathUtils.lerp(a+17*travel,flatX,settle),11*travel,
        T.MathUtils.lerp(a-27*travel,flatZ,settle));
      return true;
    };
  });
}

export function debris(parent, mobile, reduced) {
  const pieces=flakes(reduced ? 2 : mobile ? 5 : 14);
  const fragments=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),
    new T.MeshStandardMaterial({roughness:.98}),pieces.length);
  const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshBasicMaterial(),(reduced ? 11 : mobile ? 24 : 85)-pieces.length);
  const clouds=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    transparent:true, depthWrite:false, opacity:reduced ? .096 : .175, map:cloudTexture(),
  }),reduced ? 9 : mobile ? 16 : 27);
  chips.name='mason-chips';
  clouds.name='mason-dust';
  fragments.name='mason-flakes';
  for (const mesh of [chips,clouds,fragments]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.boundingSphere=new T.Sphere(new T.Vector3(-.14,bore*.5,0),1.03);
    parent.add(mesh);
  }
  const m = new T.Object3D();
  const tints = [0xffdeac,0x948370,0x524943,0xe1b789].map(c=>new T.Color(c));
  chips.setColorAt(0,tints[0]);
  for (let i=0;i<pieces.length;i++) fragments.setColorAt(i,tints[i%4]);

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
      const force=.72+.21*Math.sin((born-START)*15)+.15*Math.sin(94*born);
      const turn=id*2.4;
      const y0=bore+.009*Math.sin(turn), z0=.009*Math.cos(turn);
      if (dust) {
        const r=(.008+(.105+.15*a)*u)*Math.min(1,5*(1-u));
        const drift=(1-Math.exp(-4.3*age))/4.3;
        m.position.set(-.012-(.29+b*.37)*drift*force,
          y0-.01+(.56*c-.31)*drift-.25*age*age,z0+(a-.66)*drift*.51-.034*age);
        m.scale.set(r*1.24,r*.75,1);
        m.lookAt(eye);
        m.rotateZ(5*b+(a-.5)*age*3);
      } else {
        mesh.setColorAt(live,tints[id%4]);
        const vx=(.068+.73*b)*force, vy=.81*c-.27;
        m.position.set(-.004-vx*age,y0+vy*age-4.905*age*age,z0+(a-.5)*age*1.04);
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

  return (t,eye,brightness) => {
    let live=0;
    for (const place of pieces) {
      if (!place(t,m)) break;
      m.updateMatrix();
      fragments.setMatrixAt(live++,m.matrix);
    }
    fragments.count=live;
    fragments.visible=live>0;
    fragments.instanceMatrix.needsUpdate=true;
    chips.material.color.setScalar(brightness);
    clouds.material.color.setScalar(brightness);
    stream(chips,t,eye);
    stream(clouds,t,eye);
  };
}
