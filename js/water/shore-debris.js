import * as T from 'three';
import { ease, jitter } from './brook.js';

const peat=[.088,.044,.023],moss=[.19,.25,.037],bark=[.185,.099,.048];
const wood=[.39,.269,.153],straw=[.48,.327,.147],leaf=[.295,.146,.039],frost=[.57,.607,.65];

// One batch for the small, rigid bank details. Work along the local tangent
// and across the actual slope. Only the underlying soil supports the feet.
class Margin {
  positions=[];
  colors=[];
  uv=[];
  index=[];

  vertex(s,d,y,c,light) {
    const {x,z,ox,oz}=this.row;
    const px=x+s*oz+d*ox,pz=z-s*ox+d*oz;
    this.positions.push(px,y,pz);
    this.colors.push(c[0]*light,c[1]*light,c[2]*light);
    this.uv.push((px+.45*y)*.91,(pz-.62*y)*.91);
    return this.uv.length/2-1;
  }

  soil(f) {
    const i=Math.min(3,Math.floor(f*4)),t=f*4-i,j=(this.row.row+3+i)*3+1;
    return this.p[j]+t*(this.p[j+3]-this.p[j]);
  }

  // Broken cushions of turf over dark, exposed peat. Their skirts tuck
  // under the slope and their tops follow its local inclination.
  cushion(f,r,rand,green,winter) {
    const {toe,level}=this.row;
    const y=this.soil(f),height=r*(.23+.28*rand()),depth=Math.min(r*.83,toe*.22);
    const top=winter && y>level+.06?frost:green?moss:bark;
    const mid=this.vertex(0,toe*f,y+height,top,1.18),n=7;
    for (let i=0;i<n;i++) {
      const a=i*6.283/n+.36*rand(),size=.58+.69*rand();
      const s=Math.sin(a)*r*size,d=depth*Math.cos(a)*size;
      const edge=toe*f+d,h=this.soil(Math.min(1,f+d/toe));
      this.vertex(s,edge,h-.093,peat,.6);
      this.vertex(s*.94,edge,h+height*(.15+.33*rand()),green?peat:bark,.69+.38*rand());
      this.vertex(s*.74,edge-.21*d,.75*h+.25*y+height*(.48+.65*rand()),top,.42+.98*rand());
      const b=mid+1+3*i,c=mid+1+3*((i+1)%n);
      this.index.push(b,c,b+1,c,c+1,b+1,b+1,c+1,b+2,c+1,c+2,b+2,b+2,c+2,mid);
    }
    // Dead leaf bases and short shoots stick out of the crumbling lip.
    for (let i=0;i<9;i++) {
      const side=rand()-.5,s=side*r,d=toe*f+depth*rand()*.45;
      const c=green && rand()>.37?moss:straw;
      const k=this.vertex(s-.008,d,y+height*.48,c,.31);
      this.vertex(s+.008,d,y+height*.61,c,.48);
      this.vertex(s+side*.17,d+rand()*.125,y+height+.071*rand(),c,.94);
      this.index.push(k,k+1,k+2);
    }
  }

  // Tapered three-sided wood, including thin lateral rootlets. Each
  // section is slightly twisted to catch a different part of the sky.
  branch(nodes,r,c,along=false) {
    for (let j=0;j<nodes.length;j++) {
      const [x,z,y]=nodes[j],radius=r*(1-.84*j/(nodes.length-1)),base=this.uv.length/2;
      for (let i=0;i<3;i++) {
        const a=i*2.0944+j*.46;
        const side=Math.sin(a)*radius;
        this.vertex(along?x:x+side,along?z+side:z,y+Math.cos(a)*radius,c,.82+.48*Math.cos(a));
        const b=base+i,k=base+(i+1)%3;
        if (j) this.index.push(b-3,k-3,b,b,k-3,k);
      }
    }
  }

  roots(rand) {
    const {toe,level}=this.row;
    const end=(rand()-.5)*.72;
    const fork=[end*.46-.054,toe*.72,this.soil(.72)+.063];
    this.branch([[0,toe*.28,this.soil(.28)-.052],
      [end*.21+.021,toe*.52,this.soil(.52)+.037],fork,
      [end*.67+.04,toe*.91,this.soil(.91)+.079],
      [end,toe+.16*rand(),level-.045]],.009+.013*rand(),rand()<.25?bark:wood);
    for (const dir of [-1,1]) {
      const dx=dir*(.13+.28*rand());
      this.branch([fork,[fork[0]+dx*.64,toe*.86,this.soil(.86)+.11*rand()],
        [fork[0]+dx,toe*(.94+.23*rand()),level-.012]],.004+.005*rand(),wood);
    }
  }

  // The crease sits above the curled margins. Stranded leaves follow the
  // bank pitch while floating fragments lie on the drawn water plane.
  foldedLeaf(s,d,y,rand,stranded) {
    const a=rand()*6.28,dx=Math.cos(a),dz=Math.sin(a),l=.026+.051*rand(),w=l*(.26+.26*rand());
    const c=rand()<.37?straw:leaf;
    const k=this.vertex(s,d,y+.013,c,1.13);
    for (let j=0;j<7;j++) {
      const b=6.283*j/7,u=Math.cos(b)*l,v=Math.sin(b)*w*(.86+.25*rand());
      const edge=d+u*dz-v*dx;
      const h=stranded?this.soil(edge/this.row.toe):y;
      this.vertex(s+u*dx+v*dz,edge,h+.003+.009*rand(),c,.38+.55*rand());
      this.index.push(k,k+1+j,k+1+(j+1)%7);
    }
  }

  // Chipped sticks and straw caught in the lee of roots.
  drift(rand,autumn) {
    const {x,z,ox,oz,toe,water}=this.row;
    const n=2+Math.floor(rand()*(autumn?9:4));
    for (let i=0;i<n;i++) {
      const s=(rand()-.5)*.61,d=toe+.31*rand()**2;
      const y=water(x+s*oz+d*ox,z-s*ox+d*oz);
      if (y==null) continue;
      if (i===0 || rand()<.26) {
        const u=.084+.16*rand(),v=(rand()-.5)*.183;
        this.branch([[s-u,d-v,y-.009],[s,d,y+.012],[s+u,d+v,y+.002]],
          .003+.004*rand(),rand()<.53?straw:wood,true);
      } else this.foldedLeaf(s,d,y,rand,false);
    }
  }

  *finish() {
    if (!this.index.length) return null;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.index);
    yield;
    g.computeVertexNormals();
    yield;
    g.computeBoundingSphere();
    return g;
  }
}

export function* shoreDebris(bank,season) {
  const bed=new Margin();
  bed.p=bank.positions;
  let i=0;
  for (const row of bank.margin) {
    if (row.dist>=29 || bed.index.length>=42000) break;
    if ((++i%8)===0) yield;
    const {x,z,ox,oz,toe,turf,dist}=row;
    if (bank.blocked({x:x+toe*ox,z:z+toe*oz},.9)) continue;
    bed.row=row;
    const u=Math.round(x*64),v=Math.round(z*64);
    let j=0;
    const rand=()=>jitter(u,v,++j+92);
    const chance=1-ease((dist-20)/9);
    const pad=rand(),root=rand(),litter=rand();
    if (pad<(.34+.36*turf)*chance)
      bed.cushion(.36+.59*rand(),.075+rand()*.204,rand,rand()<.23+.72*turf,bank.winter);
    j=97;
    if (root<(.32+.14*turf)*chance) bed.roots(rand);
    j=122;
    if (!bank.winter && litter<chance*(season==='autumn'?.58:.28)) bed.drift(rand,season==='autumn');
    j=398;
    if (!bank.winter && rand()<chance*(season==='autumn'?.62:.22)) {
      const f=.28+.41*rand();
      bed.foldedLeaf(0,f*toe,bed.soil(f),rand,true);
    }
  }
  yield;
  return yield* bed.finish();
}
