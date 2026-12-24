import { shore, WATER } from './stamps.js';

const bx=17.15, bz=-27.72;
const arch=z=>2.02+.24*(1-((z-bz)/2.12)**2);
const lip=d=>WATER+.06+.55*Math.min(1,d/1.82);

export function bankY(x,z) {
  if (x<1||x>23||z< -55||z> -21) return null;
  if (Math.abs(x-bx)<=1.11) {
    const d=Math.abs(z-bz);
    if (d<=2.12) return arch(z);
    if (d<=2.92) return 2.02-.065*(d-2.12);
  }
  let min=Infinity;
  for(let i=0;i<shore.length;i++) {
    const [u,v]=shore[i], [U,V]=shore[(i+1)%shore.length];
    const a=U-u, b=V-v, t=Math.min(1,Math.max(0,((x-u)*a+(z-v)*b)/(a*a+b*b)));
    min=Math.min(min,(x-u-a*t)**2+(z-v-b*t)**2);
  }
  return min<=5.76 ? lip(Math.sqrt(min)) : null;
}

// Block the waterline in narrow strips, leaving the raised deck clear.
function waterCollision(k) {
  for(let z=-50.94;z< -25.1;z+=.42) {
    const cuts=[];
    for(let i=0;i<shore.length;i++) {
      const [x0,z0]=shore[i], [x1,z1]=shore[(i+1)%shore.length];
      if ((z0<=z)!==(z1<=z)) cuts.push(x0+(z-z0)*(x1-x0)/(z1-z0));
    }
    cuts.sort((a,b)=>a-b);
    for(let i=0;i<cuts.length;i+=2) {
      const a=cuts[i], b=cuts[i+1];
      if (b-a<.25) continue;
      // A walker ignores obstacles below their allowed step height.
      // Split out the deck so the water cannot block a bridge crossing.
      const fill=(x0,x1,top)=>{
        if (x1>x0) k.solid((x0+x1)/2,(top-1)/2,z,x1-x0,top+1,.43);
      };
      fill(a+.11,Math.min(b-.11,bx-.93),2.68);
      fill(Math.max(a+.11,bx-.93),Math.min(b-.11,bx+.93),1.84);
      fill(Math.max(a+.11,bx+.93),b-.11,2.68);
    }
  }
}

function bridge(k) {
  const rail=0x672d21;
  for(let i=0;i<25;i++) {
    const z=bz+4.24*((i+.5)/25-.5);
    k.box(bx,arch(z)-.062,z,2.17,.124,.165,
      [0xcbaf8b,0xa18d79,0xb7a58d,0xcab899][i%4],'wood',.107*(z-bz));
  }
  for(const s of [-1,1]) {
    const x=bx+s*.94;
    const end=bz+s*2.08;
    k.box(bx,1.71,end,2.14,.36,.33,0x64513c,'wood');
    k.box(bx,1.93,bz+s*2.52,2.17,.12,.8,0x988771,'soil',s*.065);
    for(const z of [bz-1.6,bz,bz+1.6]) {
      k.box(x,arch(z)+.17,z,.105,1.08,.105,rail,'wood');
      k.box(x,arch(z)+.73,z,.14,.08,.14,0x55231c);
      // Small inset lights keep the crossing legible after dark.
      if(z!==bz) k.box(x,arch(z)+.67,z,.125,.043,.125,0xffb55e,'lamp');
    }
    for(const h of [-.19,.13,.68]) for(let i=-6;i<6;i++) {
      const z=bz+i*.305, end=z+.305;
      k.rod([x,arch(z)+h,z],[x,arch(end)+h,end],h<0?.19:.084,rail,'wood');
    }
    k.solid(x,2.44,bz,.12,1.16,3.55);
  }
}

function reedBed(k,x,z,r) {
  for(let j=0;j<20;j++) {
    const a=k.rand()*Math.PI*2, t=k.rand()*r;
    const u=x+t*Math.sin(a), v=z+t*Math.cos(a);
    const y=WATER-.12, h=.54+k.rand()*.96;
    const colour=j%3===0?0x9ca14a:j%3===1?0x657032:0x797739;
    for(let i=0;i<4;i++) {
      const ang=a+i*1.57, dx=Math.sin(ang)*.035, dz=Math.cos(ang)*.035;
      k.face([[u-dx,y,v-dz],[u+dx,y,v+dz],[u-dz*7,y+h*(.6+.1*i),v+dx*7]],colour,'leaves');
    }
    if(j%4===0) {
      k.rod([u,y,v],[u+.05,y+h,v],.021,0x707332);
      k.rod([u+.044,y+h-.09,v],[u+.06,y+h+.13,v],.049,0x522f1a);
    }
  }
}

export function pond(T,k) {
  k.zone('Jezírko');
  const outline=shore.map(([x,z])=>new T.Vector2(x,z));
  const indices=T.ShapeUtils.triangulateShape(outline,[]);
  for(const [a,b,c] of indices) {
    const pt=i=>[shore[i][0],WATER,shore[i][1]];
    k.face([pt(c),pt(b),pt(a)],0x2a4134,'water');
  }
  // Wrap the 4 m terrain mesh with finer gravel shelves. Follow the
  // averaged outward normal so neighbouring edge strips share vertices.
  const normals=shore.map(([x,z],i)=>{
    const [ax,az]=shore[(i+shore.length-1)%shore.length];
    const [cx,cz]=shore[(i+1)%shore.length];
    const a=Math.hypot(x-ax,z-az), c=Math.hypot(cx-x,cz-z);
    const u=(z-az)/a+(cz-z)/c, v=(ax-x)/a+(x-cx)/c;
    return [u/Math.hypot(u,v),v/Math.hypot(u,v)];
  });
  const point=(i,d)=>{
    const [x,z]=shore[i], [u,v]=normals[i];
    const X=x+d*u, Z=z+d*v;
    const y=d<0?WATER-.29:d>2.4?k.ground(X,Z)-.12:lip(d);
    return [X,y,Z];
  };
  for(let i=0;i<shore.length;i++) {
    const j=(i+1)%shore.length;
    const [x,z]=shore[i], [u,v]=shore[j];
    for(const [a,b,col] of [[-.35,0,0x645640],[0,.58,0x8c8268],[.58,1.74,0x6a773d],[1.74,3.45,0x5f7133]]) {
      k.face([point(i,a),point(j,a),point(j,b),point(i,b)],col,'soil');
    }
    const l=Math.hypot(u-x,v-z);
    for(let n=0;n<l*7;n++) {
      const t=k.rand(), d=.55+k.rand()*1.39;
      const A=point(i,d), B=point(j,d);
      const X=A[0]+t*(B[0]-A[0]), Z=A[2]+t*(B[2]-A[2]), y=lip(d)-.064;
      if(Math.abs(X-bx)<1.31 && Math.abs(Z-bz)<3.22) continue;
      for(let j=0;j<7;j++) {
        const a=k.rand()*6.28, dx=Math.sin(a)*.11, dz=Math.cos(a)*.11;
        k.face([[X+dx*.7,y,Z+dz*.7],[X+dx,y,Z+dz],
          [X+dx*2,y+.16+k.rand()*.23,Z+dz*2.7]],
          [0x7d8b37,0x637b32,0x7b8637][j%3],'leaves');
      }
    }
    for(let n=0;n<l*3.4;n++) {
      const t=k.rand(), d=k.rand()**2*1.4;
      const X=x+t*(u-x)+d*normals[i][0], Z=z+t*(v-z)+d*normals[i][1];
      const size=.16+k.rand()*.41;
      if(Math.abs(X-bx)<1.29 && Math.abs(Z-bz)<3.14) continue;
      k.stone(X,lip(d)-.045,Z,size,.62*size,.84*size,
        [0x726857,0x938469,0x9d9787,0x5a554a][n%4],'soil',0,6*k.rand());
    }
  }
  for(const [x,z,r] of [[5.6,-44,1],[6.5,-47.6,1],[10,-50,.74],[16.1,-37,.82],
    [15.55,-32,.56],[18.7,-27.5,.57],[14.5,-27.2,.46],[6.9,-27.3,.77],[5.5,-35,.52]])
    reedBed(k,x,z,r);
  waterCollision(k);
  bridge(k);
}
