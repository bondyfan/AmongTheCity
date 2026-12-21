import { polygonArea } from '../../geo.js';
import { CLAY, STONE, ZINC } from './masonry.js';

// Find the pair of triangles joining this eave to its actual upper edge.
// The cap generator can shorten the slope to fit an irregular footprint.
function slope(position, edge) {
  if (!position) return null;
  const {x,z,ux,uz,length:L,base,top} = edge;
  const vertex = i => {
    const dx=position.getX(i)-x, dz=position.getZ(i)-z;
    return [ux*dx+uz*dz,position.getY(i)-base,ux*dz-uz*dx];
  };
  const lower = p => p[2]>.1 && p[2]<.51 && p[1]<top && p[1]>top-1;
  const upper = p => p[1]>top+.5 && p[2]<-.3;
  const ends = pair => pair.sort((a,b)=>a[0]-b[0]);
  let bottom, peak;
  for (let i=0; i+2<position.count; i+=3) {
    const tri = [vertex(i),vertex(i+1),vertex(i+2)];
    const lo = tri.filter(lower), hi = tri.filter(upper);
    if (lo.length+hi.length!==3 || tri.some(p=>p[0]<-.7 || p[0]>L+.7)) continue;
    if (lo.length===2 && Math.abs(lo[0][0]-lo[1][0])>L-.65) bottom=ends(lo);
    if (hi.length===2 && Math.abs(hi[0][0]-hi[1][0])>L-.7) peak=ends(hi);
  }
  return bottom && peak ? {bottom,peak} : null;
}

const fired = [0xb4694c,0x9c543e,0xac6449,0xbb6f50,0x994e39,0xc37a59,0xb8674b,0x8c4835];
const metal = 0x46474b;
const lerp = (a,b,t) => a+(b-a)*t;

function tiles(batch, {bottom:[a,b],peak:[c,d]}) {
  const height = c[1]-a[1], run = a[2]-c[2], length=Math.hypot(run,height);
  const rows=Math.round(length/.303), cols=Math.round((b[0]-a[0])/.224);
  const point = (s,t,h) => [
    lerp(lerp(a[0],b[0],s),lerp(c[0],d[0],s),t),
    a[1]+height*t+h*run/length, a[2]-run*t+h*height/length
  ];
  // Interlocking profile and an exposed underside at each overlap.
  const roll = [[0,.009],[.55,.004],[.74,.041],[.89,.038],[1,.009]];
  for (let row=0;row<rows;row++) for (let i=0;i<cols;i++) {
    // A common valley closes the join. Vary only the thrown crown and
    // fired colour so two adjacent pieces cannot expose the deck.
    let k=Math.imul(1+i+row*cols,0x45d9f3b) ^ Math.round(batch.edge.phase*97);
    k=Math.imul(k^(k>>>16),0x45d9f3b)>>>0;
    const hex=fired[k>>>29], lift=.044;
    let foot,head,rim;
    for (const [part,profile] of roll) {
      const h=profile>.03 ? profile+.009*((k & 255)/255-.5) : profile;
      const s=(i+part)/cols;
      const f=point(s,row/rows,lift+h), r=point(s,row/rows,h*.63+.007);
      const t=point(s,(row+1.02)/rows,.009+h*.66);
      if (foot) {
        batch.face(foot,f,t,head,hex,CLAY,part===.89 ? 1.16 : .99,.49);
        batch.face(rim,r,f,foot,hex,CLAY,.32,.6);
      }
      foot=f; head=t; rim=r;
    }
  }
  batch.pipe(point(0,1,.012),point(1,1,.012),.093,0x9a5039,CLAY);
  for (let i=0;i<cols;i+=2) {
    batch.pipe(point(i/cols,1,.012),point((i+.12)/cols,1,.012),.105,0xc9684b,CLAY,8);
  }
}

function gutter(batch, y, d) {
  const L=batch.edge.length;
  // Half-round trough below the last tile, rolled bead, joints and straps.
  const r=.102;
  for (let j=0;j<10;j++) {
    const point = (x,k) => [x,y-r*Math.sin(k*Math.PI/10),d+r*Math.cos(k*Math.PI/10)];
    batch.face(point(0,j+1),point(L,j+1),point(L,j),point(0,j),metal,ZINC);
    batch.face(point(0,j),point(L,j),point(L,j+1),point(0,j+1),0x2d2b2b,ZINC);
  }
  batch.pipe([0,y,d+r],[L,y,d+r],.018,0x7d7e7b,ZINC,8);
  // Rolled socket seams wrap the outside of each length of zinc.
  for (let x=2.7;x<L-.09;x+=3) {
    for (let i=0;i<8;i++) {
      const p=(u,k)=>[u,y-(r+.006)*Math.sin(k*Math.PI/8),d+(r+.006)*Math.cos(k*Math.PI/8)];
      batch.face(p(x,i+1),p(x+.056,i+1),p(x+.056,i),p(x,i),0x87837c,ZINC);
    }
  }
  for(let x=.28;x<L;x+=.88) {
    batch.box(x,y-.054,d,.039,.127,.217,0x353639,ZINC);
    batch.box(x,y-.105,d/2,.037,.028,d,0x4b4846,ZINC);
  }
}

function downpipe(batch,x,y,d) {
  const z=.248;
  const path = [[x,.18,z],[x,y-.62,z],[x,y-.36,d],[x,y-.085,d]];
  for (let i=1;i<path.length;i++) batch.pipe(path[i-1],path[i],.069,metal);
  batch.pipe([x,y-.21,d],[x,y-.04,d],.102,0x555454);
  batch.pipe([x,.07,z],[x,.96,z],.086,0x333333);
  for (const h of [1.01,3.98,y-.66]) {
    batch.pipe([x,h-.092,z],[x,h,z],.074,0x5c5a57);
    batch.pipe([x,h-.018,z],[x,h+.01,z],.08,0x89857e);
  }
  for (const h of [.96,1.72,3.54,5.42,y-.62]) {
    batch.pipe([x,h-.035,z],[x,h+.044,z],.085,0x727274);
    batch.box(x,h,.159,.219,.044,.069,0x494541,ZINC);
    batch.box(x+.093,h,.2,.031,.034,.027,0xb3a38e,ZINC);
  }
}

// The party wall above El Patio is exposed because the neighbouring roof
// is lower. Turn a short hip around the corner of the original street slope.
function hip(batch, plane, a, b) {
  const front=batch.edge;
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const ux=(b[0]-a[0])/length, uz=(b[1]-a[1])/length;
  const [,y,d]=plane.bottom[1], [,peak,back]=plane.peak[1];
  const projection=.76;
  plane.bottom[1][0]+=projection;
  batch.edge={...front,x:a[0],z:a[1],ux,uz,length};
  const start=[-d,y,projection], end=[length+d,y,projection];
  const high=[-back,peak,.015], rear=[length+back,peak,.015];
  tiles(batch,{bottom:[start,end],peak:[high,rear]});
  batch.pipe(start,high,.098,0xae5a40,CLAY);
  batch.pipe(end,rear,.098,0xae5a40,CLAY);
  batch.face([length+d,y,0], [length+back,peak,0], rear, end,0x92523a,CLAY);
  batch.box(length/2,y-.073,projection/2,length+.64,.146,projection,0xe3ceb1,STONE);
  batch.box(length/2,y-.192,.241,length,.103,.515,0xe8d8c6,STONE);
  gutter(batch,y-.056,projection+.042);
  batch.edge=front;
}

export function roofing(batch, model, spec) {
  const plane = slope(model._roof?.geometry.attributes.position,batch.edge);
  if (!plane) return;
  const {length:L,top} = batch.edge;
  const [,y,d] = plane.bottom[0];
  if (spec.hip) hip(batch,plane,model.plan.ring[spec.i],model.plan.ring[spec.i-1]);
  if (!spec.highRoof) tiles(batch,plane);
  gutter(batch,y-.056,d+.042);
  if (spec.join) {
    // A projecting pier incorporates both original, square-section outlets.
    const left = spec.join==='left';
    batch.box(left ? .115 : L-.115,(y-.18)/2,.097,.23,y-.18,.18,0xe3ceb1,STONE);
    if (left) downpipe(batch,0,y,d+.042);
  }
  if (spec.stack) {
    const x = L*.39, z = plane.peak[0][2]-.42;
    const high=plane.peak[0][1]+.84;
    batch.box(x,(top+high)/2,z,.79,high-top,.51,0xc68a6e,STONE);
    batch.box(x,high-.12,z,.838,.057,.59,0x824c40,CLAY);
    batch.box(x,high,z,.93,.1,.69,0xb98770,STONE);
    for(const k of [-.194,.194]) {
      batch.pipe([x+k,high,z],[x+k,high+.223,z],.119,0x9a5d48,CLAY);
      batch.pipe([x+k,high+.21,z],[x+k,high+.262,z],.138,0x693f33,CLAY);
    }
  }
  return true;
}

// The shell tiles its deck and ceiling with rectangles. At El Patio their
// centres are inside, but the ends stick through the clay by up to 60 cm.
// Trim only those rendered ends back into the wall. Room layout, hit boxes
// and walkable surfaces keep the original dimensions.
export function fitEaves(model, edges) {
  const saved = [], version = model._ver;
  const {top} = model.plan;
  for (const [j,mesh] of [model._shell,model._solid].entries()) {
    if (!mesh) continue;
    const attr=mesh.instanceMatrix, a=attr.array;
    const count=model._roomCounts?.[j] ?? mesh.count;
    const changes=[];
    for (let i=0;i<16*count;i+=16) {
      const y=top-a[i+13];
      if (y<.08 || y>.72 || a[i+5]>.3) continue;
      for (const {x,z,ux,uz,length} of edges) {
        const dx=a[i+12]-x, dz=a[i+14]-z;
        const u=dx*ux+dz*uz, depth=dz*ux-dx*uz;
        if (u<-.8 || u>length+.8 || depth> .13 || depth< -3) continue;
        const nx=a[i+2]*ux-a[i]*uz, nz=a[i+10]*ux-a[i+8]*uz;
        const axis=Math.abs(nx)>Math.abs(nz) ? 0 : 8;
        const width=axis ? nz : nx;
        if (Math.abs(width)<.98*Math.hypot(a[i+axis],a[i+axis+2])) continue;
        const over=depth+(Math.abs(nx)+Math.abs(nz))*.5-.034;
        if (over<=.001 || over>=Math.abs(width)-.008) continue;
        const ratio=over/Math.abs(width);
        const before=a.slice(i,i+16);
        for (const k of [0,2]) {
          a[i+12+k]-=a[i+axis+k]*Math.sign(width)*ratio*.5;
          a[i+axis+k]*=1-ratio;
        }
        changes.push({i,before,after:a.slice(i,i+16)});
        break;
      }
    }
    if (changes.length) {
      saved.push({attr,changes});
      attr.needsUpdate=true;
    }
  }
  return () => {
    if (model._ver!==version) return;
    for (const {attr,changes} of saved) {
      const a=attr.array;
      for (const {i,before,after} of changes) {
        if (after.every((v,k)=>a[i+k]===v)) a.set(before,i);
      }
      attr.needsUpdate=true;
    }
  };
}

// An L-shaped lot can have a rectangular ridge roof projecting well past
// its short street wing. Fit the roof along the ridge, keeping its front
// gable, pitch, dormers and gutters together. The yard keeps its flat deck.
// The proxy borrows the model's buffers and is removed with the facade.
export function fitGable(mesh, model, front, rear) {
  const roof=model._roof;
  if (!roof?.visible || model.plan.roof?.shape!=='gable') return;
  const [x,z]=model.plan.ring[front], [a,c]=model.plan.ring[front+1];
  const sign=polygonArea(model.plan.ring)>0 ? 1 : -1;
  const k=sign/Math.hypot(a-x,c-z), nx=(z-c)*k, nz=(a-x)*k;
  const offset=x*nx+z*nz;
  const end=model.plan.ring[rear];
  const reach=end[0]*nx+end[1]*nz-offset;
  const p=roof.geometry.attributes.position;
  let length=0;
  for (let i=0;i<p.count;i++) length=Math.max(length,p.getX(i)*nx+p.getZ(i)*nz-offset);
  if (reach<4 || length-reach<2) return;
  const delta=(reach+.35)/length-1;
  const proxy=roof.clone(false);
  proxy.matrixAutoUpdate=false;
  proxy.matrix.set(
    1+delta*nx*nx,0,delta*nx*nz,-delta*nx*offset,
    0,1,0,0,
    delta*nx*nz,0,1+delta*nz*nz,-delta*nz*offset,
    0,0,0,1
  );
  mesh.add(proxy);
  roof.visible=false;
  return ()=>{
    proxy.removeFromParent();
    roof.visible=true;
  };
}
