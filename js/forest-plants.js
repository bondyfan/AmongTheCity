import * as T from 'three';
import { rnd } from './treeshapes.js';

const TAU=Math.PI*2;
const tint=new T.Color();
const step=(p,a,l,h=0)=>[p[0]+l*Math.cos(a),p[1]+h,p[2]+l*Math.sin(a)];
const between=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);

// A single indexed mesh per species. Creased leaves keep a central vein
// and separate facets on either side, with progressively paler tips.
class Sprig {
  pos=[]; col=[]; uv=[]; index=[];
  point(p,hex,k,u=0,v=0) {
    this.pos.push(...p);
    this.uv.push(u,v);
    tint.setHex(hex).multiplyScalar(k);
    this.col.push(tint.r,tint.g,tint.b);
    return this.pos.length/3-1;
  }
  quad(a,b,c,d) { this.index.push(a,b,c,a,c,d); }
  stem(a,b,w,hex=0x775332) {
    const dir=Math.atan2(b[2]-a[2],b[0]-a[0])+Math.PI/2;
    const i=this.point(step(a,dir,-w),hex,.48);
    this.point(step(a,dir,w),hex,.77);
    this.point(step(b,dir,w*.48),hex,1);
    this.point(step(b,dir,-w*.48),hex,.83);
    this.quad(i,i+1,i+2,i+3);
  }
  blade(base,dir,l,w,h,hex,k,round=false) {
    if(round) {
      const i=this.point(base,hex,.53*k);
      for(const t of [.29,.66]) {
        const rib=step(base,dir,l*t,h*t+w*.21);
        const width=w*(t<.5?.92:.84);
        this.point(step(rib,dir+1.57,width,-w*.49),hex,.83*k,t,-1);
        this.point(rib,hex,(.92+.32*t)*k,t,0);
        this.point(step(rib,dir-1.57,width,-w*.27),hex,.98*k,t,1);
      }
      this.point(step(base,dir,l,h),hex,1.08*k,1,0);
      this.index.push(i,i+1,i+2,i,i+2,i+3,i+4,i+7,i+5,i+5,i+7,i+6);
      this.quad(i+1,i+4,i+5,i+2);
      this.quad(i+2,i+5,i+6,i+3);
      return;
    }
    // Two unequal shoulders on either side of the midrib soften the outline
    // without adding triangles to the most numerous leaves in the patch.
    const i=this.point(base,hex,.48*k);
    const lean=.57*(rnd(i,6)-.5),bend=.09+.26*rnd(i,7);
    for(const side of [1,-1]) {
      const t=.24+.13*rnd(i,side),s=.63+.12*rnd(i,side+4);
      const edge=dir+side*Math.PI/2,drop=w*(side*lean-bend);
      this.point(step(step(base,dir,l*t,h*t),edge,w*.81,drop),hex,.76*k,t,-side*.81);
      this.point(step(step(base,dir,l*s,h*s),edge,w*.94,drop*.8),hex,1.02*k,s,-side*.94);
    }
    this.point(step(base,dir,l,h),hex,1.19*k,1,0);
    this.quad(i,i+1,i+2,i+5);
    this.quad(i,i+5,i+4,i+3);
  }
  finish() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.col,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

function fern() {
  const g=new Sprig();
  for(let f=0;f<9;f++) {
    const a=2.4*f+.35*rnd(f,1),reach=.49+.47*rnd(f,21);
    const h=1.2-.48*reach+.28*rnd(f,4);
    const hex=f%3===0?0x86a647:f%3===1?0x537936:0x769439;
    const point=t=>step([0,-.074,0],a,reach*t*(.43+.57*t),h*t*(1.97-(.96+.71*reach)*t));
    for(let i=0;i<9;i++) {
      const t=i/9;
      g.stem(point(t),point(t+1/9),.012-.007*t,0x82934b);
      if(!i)continue;
      for(const sign of [-1,1]) {
        const base=point(t+sign*.012);
        const length=(.065+.17*Math.sin(3*t+.33))*(.83+.28*rnd(f*9+i,sign));
        const dir=a+sign*(1.42-.71*t);
        const width=.028+.016*Math.sin(t*3);
        const mid=step(base,dir,length*.51,.013);
        const b=g.point(base,hex,.23+.39*t);
        g.point(step(mid,dir+1.57,width),hex,.59+.38*t,.51,-1);
        g.point(step(mid,dir-1.57,width,-.015),hex,.55+.35*t,.51,1);
        g.point(step(base,dir,length,length*(.53-t*.84)),hex,.93+.42*t,1,0);
        g.index.push(b,b+1,b+2,b+2,b+1,b+3);
      }
    }
  }
  return g.finish();
}

// Bilberry spreads low on forked stems. Beech regeneration carries wider
// horizontal sprays in tiers up a bent leader, with a bare lower portion.
function broadleaf(tall) {
  const g=new Sprig();
  const base=[0,-.096,0], crook=[.07,.52,-.04], top=[-.05,1,.05];
  if(tall) {
    g.stem(base,crook,.028);
    g.stem(crook,top,.017);
    g.stem([0,-.096,.015],crook,.018);
  }
  for(let i=0;i<(tall?11:8);i++) {
    const a=2.4*i+.27*rnd(i,1),t=i/11;
    const root=tall?(t<.42?between(base,crook,.52+t):between(crook,top,(t-.42)*1.61)):base;
    const reach=tall?.68-.41*t+.095*rnd(i,5):.21+.46*rnd(i,3);
    const h=tall?.095+.08*rnd(i,4):1.21-.87*reach+.16*rnd(i,9);
    const elbow=step(root,a,.47*reach,h*.61);
    const end=step(elbow,a+.31,reach*.53,h*.39);
    g.stem(root,elbow,tall?.014:.019,tall?0x826341:0x607a32);
    g.stem(elbow,end,.011,0x728442);
    const hex=tall?(i%2?0x7d9d36:0x618b32):(i%2?0x65883b:0x41733c);
    const light=(tall?.53+.54*t:.7+.36*rnd(i,6));
    for(let j=0;j<7;j++) {
      const start=j<3?between(root,elbow,.44+.21*j):between(elbow,end,(j-3)/3);
      const dir=j===6?a:a+(j%2?1:-1)*(1.43-.12*j);
      const len=(tall?.241:.186)*(.74+.34*rnd(i*9+j,7));
      const pitch=(rnd(i*9+j,5)-.46)*(tall?.086:.107);
      const spread=.29+.089*rnd(i*9+j,6);
      g.blade(start,dir,len,len*spread,pitch,hex,light*(.63+.103*j),tall);
    }
  }
  return g.finish();
}

// Folded copper leaves, splayed needles and a weathered fork emerging from
// the layer of litter. Separate low and high edges catch grazing sunlight.
function litter() {
  const g=new Sprig(), leaf=[0x9e622e,0x805736,0xc2833e,0x745233,0x65523b];
  for(let i=0;i<24;i++) {
    const x=(rnd(i,1)-.5)*1.34,z=(rnd(i,4)-.5)*1.12;
    const a=TAU*rnd(i,7),l=.106+.185*rnd(i,10);
    g.blade([x,-.06,z],a,l,.35*l,.11+.14*rnd(i,16),leaf[i%5],.77+.42*rnd(i,3));
    const b=g.point([x,.07,z],0x592f19,1);
    g.point([x+.014,.16,z],0xbc7933,.8);
    g.point(step([x,.12,z],a+2,.16),0xc59145,.92);
    g.index.push(b,b+1,b+2);
  }
  for(const [a,b] of [[[-.87,-.08,-.06],[.24,.23,.14]],[[.24,.23,.14],[.83,.07,.07]],
    [[.24,.23,.14],[.65,.03,.44]]]) {
    const ring=(p,j,r)=>[p[0],p[1]+r*5*Math.sin(j),p[2]+r*Math.cos(j)];
    for(let j=0;j<5;j++) {
      const c=TAU*j/5,d=c+TAU/5,k=g.point(ring(a,c,.033),0x554331,.8);
      g.point(ring(a,d,.033),0x735237,1);
      g.point(ring(b,d,.018),0x947858,.98);
      g.point(ring(b,c,.018),0x60513d,1);
      g.quad(k,k+1,k+2,k+3);
    }
  }
  return g.finish();
}

export const plantModels={fern,beech:()=>broadleaf(true),berry:()=>broadleaf(false),fall:litter};
