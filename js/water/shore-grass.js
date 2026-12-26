import * as T from 'three';
import { ease, jitter } from './brook.js';
import { plantMaterials } from './wetland-plants.js';

// Local +Z points into the water. Older leaves on that side hook down
// beyond the soil, with fresh upright folds growing through the centre.
function tuft(sedge) {
  const pos=[],rgb=[],normal=[],uv=[],bend=[],index=[];
  let seed=0;
  const rand=()=>jitter(++seed,sedge?916:172);
  function point(x,y,z,c,v,nx,ny,nz,u=.18,t=.25) {
    pos.push(x,y,z);
    rgb.push(c[0]*v,c[1]*v,c[2]*v);
    const k=1/Math.hypot(nx,ny,nz);
    normal.push(k*nx,k*ny,k*nz);
    uv.push(u,t);
    bend.push(Math.max(0,y)*.53);
  }
  const green=[[.162,.281,.039],[.226,.319,.051],[.097,.215,.025],[.263,.328,.055]];
  const straw=[.412,.299,.138],husk=[.476,.385,.157];
  const arch=[0,.24,.36,.45,.54,.65,.79,1];
  for (let i=0;i<(sedge?26:19);i++) {
    const drape=sedge && i<9,seedHead=!sedge && i<2;
    const a=drape?(rand()-.5)*2.12:i*2.4+.68*rand(),dx=Math.sin(a),dz=Math.cos(a);
    const reach=drape?.39+.32*rand():seedHead?.22*rand():.11+.45*rand();
    const h=seedHead?1.09+.27*rand():.72+.53*rand();
    const fall=drape?h+.14+.37*rand():seedHead?.015:reach*(.52+.87*rand());
    const twist=(rand()-.5)*2.4,root=(sedge?.135:.22)*rand();
    const w=seedHead?.004:(sedge?.015:.012)*(.54+.68*rand());
    const colour=seedHead?husk:rand()<(drape?.23:.09)?straw:green[i%4];
    const tone=.79+.35*rand(),n=drape?arch.length-1:sedge?3:2;
    for (let j=0;j<=n;j++) {
      const t=drape?arch[j]:j/n,r=root+reach*t*(drape?.12+t*(2.14-1.26*t):.22+.78*t),b=a+t*twist;
      const x=r*dx,z=r*dz,y=-.095+t*(h-fall*t*t);
      const width=w*(seedHead && j===n?1.75:1-.97*t**2);
      const sideX=Math.cos(b),sideZ=-Math.sin(b);
      const id=bend.length;
      for (const side of [-1,1]) {
        point(x+side*width*sideX,y,z+side*width*sideZ,colour,
          tone*(.26+.73*ease(t*1.7)+side*.14),dx+side*.5*sideX,.36+.89*t,dz+side*.5*sideZ,
          .25+side*(14/64),t);
      }
      if (j) index.push(id-2,id-1,id,id,id-1,id+1);
    }
    if (seedHead) {
      // Sparse, leaning panicles poking through the finer leaves.
      for (let j=0;j<5;j++) {
        const u=(j%2?1:-1)*(.017+.031*rand()),y=h-fall-.25+j*.031;
        const t=(y+.095-(h*.5-fall*.125))/(h*.5-fall*.875),r=root+reach*(.305+.695*t);
        const x=r*dx,z=r*dz,id=bend.length;
        point(x,y,z,husk,.63,dx,.8,dz);
        point(x+u-.007,y+.046,z+u*dz,husk,.94,dx,.9,dz);
        point(x+u+.007,y+.071,z+u*dz,husk,1.15,dx,1,dz);
        index.push(id,id+1,id+2);
      }
    }
  }
  const g=new T.BufferGeometry();
  for (const [name,data,size] of [['position',pos,3],['normal',normal,3],['color',rgb,3],['up01',bend,1],['uv',uv,2]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  // The WebGPU wetland pass reads the unmodified fibre UVs from uv1.
  g.setAttribute('uv1',g.attributes.uv);
  g.setIndex(index);
  return g;
}

class TuftBed {
  constructor(group,water,eye,cover,sedge,max,fade) {
    const {mat,depth}=plantMaterials(water,eye,fade,cover);
    const mesh=this.mesh=new T.InstancedMesh(tuft(sedge),mat,max);
    mesh.name=sedge?'Shore sedges':'Wet meadow';
    mesh.customDepthMaterial=depth;
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(max*3),3);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.visible=false;
    this.max=max;
    this.matrix=new Float32Array(max*16);
    this.colour=new Float32Array(max*3);
    group.add(mesh);
  }

  add(x,y,z,yaw,w,h,light,dry) {
    const i=this.count++,c=Math.cos(yaw)*w,d=Math.sin(yaw)*w;
    matrix.set(c,0,d,x, 0,h,0,y, -d,0,c,z, 0,0,0,1);
    matrix.toArray(this.matrix,16*i);
    this.colour[3*i]=light*(.78+.48*dry);
    this.colour[3*i+1]=light*(1.07-.18*dry);
    this.colour[3*i+2]=light*(.83+.42*dry);
  }

  commit() {
    const m=this.mesh;
    m.count=this.count;
    m.visible=m.count>0;
    if (!m.visible) return;
    m.instanceMatrix.array.set(this.matrix);
    m.instanceColor.array.set(this.colour);
    m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
    m.computeBoundingSphere();
    m.boundingSphere.radius+=.2;
  }

  dispose() {
    const m=this.mesh;
    m.geometry.dispose();
    m.material.dispose();
    m.customDepthMaterial.dispose();
    m.dispose();
  }
}

const matrix=new T.Matrix4();
export class ShoreGrass {
  constructor(group,water,eye,cover) {
    this.sedge=new TuftBed(group,water,eye,cover,true,176,[23,35]);
    this.grass=new TuftBed(group,water,eye,cover,false,352,[18,30]);
  }

  *stage(bank,terrain,season) {
    const {sedge,grass}=this;
    sedge.count=grass.count=0;
    const winter=season==='winter',growth=winter?.46:season==='spring'?.76:1;
    const p=bank.positions;
    // Thin out distant rows in a spatially stable order. Otherwise two
    // opposite shores can exhaust the pool on one conspicuous straight line.
    const rows=bank.margin.sort((a,b)=>a.rank-b.rank);
    for (let i=0;i<rows.length;i++) {
      if (grass.count>=grass.max && sedge.count>=sedge.max) break;
      if (!(i%16)) yield;
      const {x,z,ox,oz,dist,row,turf,water}=rows[i];
      const u=Math.round(x*64),v=Math.round(z*64);
      const rand=k=>jitter(u,v,k);
      const yaw=Math.atan2(ox,oz);
      // The short layer has its own gaps, independent of reed cover.
      // A dense tuft can grow on a low spur even in a break in the reeds.
      if (sedge.count<sedge.max && rand(3)<(.13+.59*turf)*(winter?.36:1)) {
        const k=3*(row+(rand(4)<.58?5:6));
        const w=.67+.36*turf+.31*rand(5),h=(.56+.31*turf+.4*rand(6))*growth;
        if (!bank.blocked({x:p[k],z:p[k+2]},.9))
          sedge.add(p[k],p[k+1],p[k+2],yaw+(rand(7)-.5)*1.48,w,h,.67+.42*rand(8),winter?2.1:rand(9));
      }
      if (dist>40 || grass.count>=grass.max) continue;
      for (let j=0;j<3 && grass.count<grass.max;j++) {
        const n=20+j*10;
        if (rand(n)>(.29+.37*turf-.069*j)*(winter?.15:1)) continue;
        const d=j===0?.34*(rand(n+1)-.6):-.69*j-(j===2?1.13:.6)*rand(n+1);
        const px=x+d*ox,pz=z+d*oz;
        if (bank.blocked({x:px,z:pz},.72) || !terrain.ready(px,pz)) continue;
        if (d<0 && water(px,pz)!=null) continue;
        const y=d<-.8?-Infinity:bank.heightAt(px,pz);
        if (d>0 && !Number.isFinite(y)) continue;
        const ground=d>0?y:Math.max(y,terrain.heightAt(px,pz));
        const h=(.3+.32*rand(n+2)+.18*turf)*(1-j*.12)*growth;
        grass.add(px,ground,pz,rand(n+3)*6.283,.61+.52*rand(n+4),h,
          .71+.39*rand(n+5),winter?2.1:rand(n+6));
      }
    }
  }

  commit() { this.sedge.commit(); this.grass.commit(); }
  hide() { this.sedge.mesh.visible=this.grass.mesh.visible=false; }
  dispose() { this.sedge.dispose(); this.grass.dispose(); }
}
