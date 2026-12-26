import * as T from 'three';
import { rnd } from '../treeshapes.js';
import { woodlandUniforms } from '../forest-litter.js';

const TAU=Math.PI*2;
const matrix=new T.Matrix4(), tint=new T.Color();

// All the close details share three fixed meshes. Seeds belong to the trunk,
// so returning along the same trail never re-rolls its vegetation.
function model(points,colours,indices,capacity,kind) {
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.88});
  mat.userData.woodland=kind;
  const mesh=new T.InstancedMesh(geo,mat,capacity);
  mesh.receiveShadow=true;
  mesh.count=0;
  return mesh;
}

// A bracket grows outwards from a narrow foot. The bands wrap around the
// scalloped edge and fold under the cap to a pale, shaded pore surface.
function bracket() {
  const points=[],colours=[],idx=[];
  const profile=[
    [.03,.28,0x563325],[.31,.27,0x886345],[.48,.21,0x56311e],
    [.57,.20,0xa26b39],[.71,.14,0x794126],[.82,.12,0xab6440],
    [.91,.075,0xcb955a],[.98,.034,0xffdfa1],[1,-.024,0xf6daa9],
    [.9,-.08,0xd1ae83],[.04,-.23,0x866952],
  ];
  for (const [j,[r,y,c]] of profile.entries()) {
    for(let i=0;i<=16;i++) {
      const a=(i/16-.5)*Math.PI, wobble=.066*Math.cos(7*a+.7)+.035*Math.sin(a*17.);
      const radius=r*(1+wobble);
      points.push(Math.sin(a)*radius,y+wobble*r*.58,Math.cos(a)*radius);
      tint.setHex(c).multiplyScalar((.89+.11*Math.cos(a*11))*(.5+.5*r));
      colours.push(tint.r,tint.g,tint.b);
      const k=points.length/3-1;
      if (j && i) idx.push(k-18,k-1,k,k-18,k,k-17);
    }
  }
  return model(points,colours,idx,96,21);
}

// Arching stems with paired, folded leaflets and brighter growing tips.
function understory(fern) {
  const p=[],col=[],idx=[];
  for(let i=0;i<(fern?8:6);i++) {
    const a=2.4*i, c=Math.cos(a), s=Math.sin(a);
    const spread=.32+.48*rnd(i,3), height=(fern ? .73 : 1.04)*(.74+.32*rnd(i,2));
    const steps=fern?10:6;
    function put(t,side,rise,light) {
      const reach=t*spread;
      p.push(c*reach-s*side,height*t*(1.9-t*(fern?1.48:1.13))+rise,s*reach+c*side);
      col.push(.23*light,.4*light,.072*light);
      return p.length/3-1;
    }
    for(let j=0;j<=steps;j++) {
      const t=j/steps,l=.12+.88*t,w=.009-.007*t;
      const k=put(t,-w,0,l);
      put(t,w,0,l);
      if (j) idx.push(k-2,k-1,k,k,k-1,k+1);
      if (j===steps || !j) continue;
      for(const d of [-1,1]) {
        const size=(fern ? .15 : .19)*Math.sin(t*2.7+.39)*(.75+.4*rnd(i*31+j,d));
        const half=fern ? .028 : .071;
        const b=put(t,0,0,l*.58);
        put(t+.036-half,d*size*.48,-size*.09,l*.84);
        put(t+.057,d*size*.58,.017,l);
        put(t+.048+half,d*size*.46,-size*.13,l*.71);
        put(t+.145,d*size,-size*(fern ? .26 : .03),l*.98);
        idx.push(b,b+1,b+2,b,b+2,b+3,b+1,b+4,b+2,b+2,b+4,b+3);
      }
    }
  }
  return model(p,col,idx,220,22);
}

function moth() {
  const p=[0,0,-.013, .003,0,0, 0,0,.009, -.003,0,0];
  const col=Array(12).fill(.085),idx=[0,1,2,2,3,0];
  for (const d of [-1,1]) {
    const i=p.length/3;
    p.push(0,0,0,.014*d,.001,-.008,.021*d,.003,.008,.015*d,.002,.013);
    col.push(.2,.14,.08,.54,.39,.2,.96,.8,.44,.77,.6,.35);
    idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  return model(p,col,idx,72,23);
}

function place(mesh,x,y,z,yaw,w,h,depth) {
  if (mesh.count>=mesh.instanceMatrix.count) return;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  matrix.set(w*c,0,depth*s,x, 0,h,0,y, -w*s,0,depth*c,z, 0,0,0,1);
  mesh.setMatrixAt(mesh.count,matrix);
  mesh.setColorAt(mesh.count++,tint);
}

export class Woodland {
  strength=0;
  meshes=[];
  update(world,eye,canopy,settings,climate,sky) {
    const map=woodlandUniforms.uWoodMask.value, centre=woodlandUniforms.uWoodCentre.value;
    if (!world?.trunks?.visitTrees || !canopy?.count || !map || !centre.z || settings.trees===false) {
      this.strength=0;
      this.site=null;
      return;
    }
    const {x,z}=eye;
    const plants=!world.forest?.ultraRange && settings.grass!==false && !climate.bare;
    const insects=climate.rain<.18 && climate.snow<.1 && sky.nightK<.52;
    const version=canopy.disc?.version;
    if (this.site===map && this.version===map.version && this.patch===version &&
        this.insects===insects && this.plants===plants && Math.hypot(x-this.x,z-this.z)<3) return;
    Object.assign(this,{x,z,site:map,version:map.version,patch:version,insects,plants});
    const {data,width}=map.image;
    const covered=(a,b)=>{
      const u=Math.floor((a-centre.x)*centre.z*width+width*.5);
      const v=Math.floor((b-centre.y)*centre.z*width+width*.5);
      return u>=0 && v>=0 && u<width && v<width && data[v*width+u]>180;
    };
    if (!this.meshes.length) this.meshes=[bracket(),understory(false),understory(true),moth()];
    for (const m of this.meshes) m.count=0;
    const [caps,brush,ferns,bugs]=this.meshes;
    let density=0;
    world.trunks.visitTrees(x,z,31,(tx,tz,r,y,h,cx,cz)=>{
      const dist=Math.hypot(tx-x,tz-z);
      if (dist>31 || Math.abs(y-eye.y)>18 || !covered(tx,tz)) return;
      density+=Math.max(0,1-dist/22);
      const key=Math.imul(Math.round(tx*23),8851)^Math.round(tz*23);
      let salt=0;
      const random=()=>rnd(key,++salt);
      const yaw=random()*TAU;
      if (random()<.33 && r>.14) {
        const base=.4+random()*Math.min(1.7,h*.29), size=Math.min(.235,r*.84)*(.68+random()*.55);
        const n=2+Math.floor(random()*4);
        for(let i=0;i<n;i++) {
          const elevation=base+i*.119, a=yaw+random()*1.74-.87, k=elevation/h;
          const radius=size*(.57+random()*.64);
          tint.setRGB(.86+random()*.34,.77+random()*.31,.59+random()*.38);
          place(caps,tx+(cx-tx)*k+Math.sin(a)*r*.60,y+elevation,
            tz+(cz-tz)*k+Math.cos(a)*r*.60,a,radius,radius*(.85+random()*.72),radius*1.36);
        }
      }
      const colony=random();
      const n=colony<.23?1:colony<.55?4:8;
      for(let j=0;plants && j<n;j++) {
        const angle=yaw+random()*2.9, reach=r+.24+random()*2.35;
        const a=tx+Math.sin(angle)*reach,b=tz+Math.cos(angle)*reach;
        const size=(.26+random()*.85)*(colony>.8?1.28:.89);
        const fern=random()<.46, turn=random()*TAU, shade=random();
        if (!covered(a,b)) continue;
        const base=world.terrain.heightAt(a,b);
        if (!Number.isFinite(base) || Math.abs(base-y)>1.65) continue;
        tint.setRGB(.32+.45*shade,.51+.42*shade,.29+shade*.63);
        place(fern?ferns:brush,a,base-.045,b,turn,size,size*(fern ? .83 : 1.26),size);
      }
      if (insects && dist<14 && random()<.53) {
        for(let i=0;i<5;i++) {
          const scale=.54+.53*random();
          tint.setRGB(1,.86+.14*random(),.68+random()*.31);
          place(bugs,tx+random()*4-2,y+.68+random()*1.86,tz+random()*4-2,random()*TAU,scale,scale,scale);
        }
      }
    });
    this.strength=Math.min(1,density*.086);
    for(const mesh of this.meshes) if(mesh.count) {
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.needsUpdate=true;
    }
  }
}
