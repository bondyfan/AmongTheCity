// A moving window on a fixed world lattice. Advancing the window copies
// whole cells, never rotating the previous wake when the helm turns.
const N=256, CELL=5/32, STEP=1/60;
const C2=(3.9*STEP/CELL)**2; // Courant number squared, below the 2-D limit of .5
const limit=(v,min,max)=>Math.min(max,Math.max(min,v));
const byte=v=>limit(Math.round(v),0,255);

function scroll(a,dx,dz) {
  if(Math.abs(dx)>=N || Math.abs(dz)>=N) {a.fill(0);return;}
  const lo=Math.max(0,-dz), hi=N-Math.max(0,dz);
  a.copyWithin(lo*N,(lo+dz)*N,(hi+dz)*N);
  a.fill(0,0,lo*N); a.fill(0,hi*N);
  for(let j=lo*N;j<hi*N;j+=N) {
    if(dx>0) {a.copyWithin(j,j+dx,j+N);a.fill(0,j+N-dx,j+N);}
    else if(dx<0) {a.copyWithin(j-dx,j,j+N+dx);a.fill(0,j,j-dx);}
    a[j]=a[j+N-1]=0;
  }
  a.fill(0,0,N);a.fill(0,N*(N-1));
}

export class Wake {
  constructor() {
    this.size=N;
    this.width=N*CELL;
    this.height=new Float32Array(N*N);
    this.previous=new Float32Array(N*N);
    this.foam=new Float32Array(N*N);
    this.map=new Uint8Array(N*N*4);
    this.damping=new Float32Array(N*N);
    this.time=this.rest=0;
    this.idle=Infinity;
    for(let i=0;i<N*N;i++) {
      const x=i%N,z=Math.floor(i/N);
      const rim=Math.max(0,1-Math.min(x,z,N-1-x,N-1-z)/20);
      this.damping[i]=.982-.42*rim*rim;
    }
  }

  centre(x,z) {
    const ix=Math.round(x/CELL)-N/2, iz=Math.round(z/CELL)-N/2;
    if(ix===this.ix && iz===this.iz) return;
    if(this.ix!==undefined) for(const a of [this.height,this.previous,this.foam])
      scroll(a,ix-this.ix,iz-this.iz);
    this.ix=ix; this.iz=iz;
    this.x=ix*CELL; this.z=iz*CELL;
  }

  // Force the water along the two shoulders of the immersed hull. The
  // displaced volume returns through the narrow trough just inboard.
  excite(x,z,heading,speed,type) {
    const k=limit((Math.abs(speed)-.3)/12,0,1);
    if(k<=0)return;
    const c=Math.cos(heading),s=Math.sin(heading);
    const back=speed<0?-1:1, L=type.len*.5, B=type.beam*.5;
    const h=this.height,f=this.foam, t=this.time;
    const cx=(x-this.x)/CELL, cz=(z-this.z)/CELL, r=Math.ceil((L+2.6)/CELL);
    const upperX=Math.min(N-2,cx+r),upperZ=Math.min(N-2,cz+r);
    for(let j=Math.max(1,Math.floor(cz-r));j<=upperZ;j++){
      const dz=(j-cz)*CELL;
      for(let i=Math.max(1,Math.floor(cx-r));i<=upperX;i++) {
        const dx=(i-cx)*CELL, side=dx*c-dz*s, along=(dx*s+dz*c)*back;
        if(Math.abs(side)>B+1.3 || along< -L*.86 || along>L+2.1)continue;
        const idx=j*N+i, a=along/L, u=Math.abs(side);
        const load=limit((a+.86)*2.65,0,1)*limit((1.12-a)*1.32,0,1);
        const d=u-B*(.98-.48*Math.min(0,a)**2+.39*a);
        if(load>0 && Math.abs(d)<1.1) {
          const ridge=Math.exp(-9*d*d), trench=Math.exp(-8*(d+.52)**2);
          const target=(.13*ridge-.10*trench)*k;
          h[idx]+=(target-h[idx])*.48*load;
          f[idx]=Math.max(f[idx],ridge*load*k*.73);
        }
        // Split prop wash with staggered eddies aft of the transom.
        const aft=along-L;
        if(aft<-.46 || aft>2.1)continue;
        const width=.48+.20*aft, jet=side-.105*Math.sin(t*12.-aft*3.1);
        const force=Math.exp(-jet*jet/(width*width)-.92*(aft-.43)**2)*k;
        h[idx]+=force*(.016*Math.cos(t*21-aft*4)*Math.cos(side*7)+.008*Math.sin(13*t+aft*8+side*3));
        f[idx]=Math.max(f[idx],force*(.78+.18*Math.sin(t*19+side*9)));
      }
    }
  }

  integrate() {
    const h=this.height,v=this.previous,d=this.damping,f=this.foam;
    for(let j=N;j<N*(N-1);j+=N) {
      for(let i=j+1;i<j+N-1;i++) {
        const lap=h[i-1]+h[i+1]+h[i-N]+h[i+N]-4*h[i];
        const dy=(h[i]-v[i])*d[i]+C2*lap;
        v[i]=limit(h[i]+dy,-.235,.235);
        // Rapidly rising crests trap air. Old bubbles linger in the water.
        f[i]=Math.max(f[i]*.983,limit((dy-.010)*14,0,.7));
      }
    }
    this.height=v;this.previous=h;
    this.time+=STEP;
  }

  elevation(x,z) {
    const u=(x-this.x)/CELL,v=(z-this.z)/CELL;
    if(!(u>=0 && u<N-1 && v>=0 && v<N-1))return 0;
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    const h=this.height,n=j*N+i;
    return (h[n]*(1-a)+h[n+1]*a)*(1-b)+(h[n+N]*(1-a)+h[n+N+1]*a)*b;
  }

  encode() {
    const h=this.height, f=this.foam, out=this.map, scale=126/(2*CELL);
    for(let i=N+1;i<N*(N-1)-1;i++){
      out[4*i]=byte(128+(h[i-1]-h[i+1])*scale);
      out[4*i+1]=byte(128+(h[i-N]-h[i+N])*scale);
      out[4*i+2]=byte(f[i]*255);
      out[4*i+3]=byte(128+h[i]*512);
    }
  }

  update(dt,b) {
    if(b && this.boat && (this.boat!==b || Math.hypot(b.x-this.bx,b.z-this.bz)>6)) {
      this.height.fill(0);this.previous.fill(0);this.foam.fill(0);
      this.boat=null;
    }
    if(b && Math.abs(b.speed)>.3) this.idle=0;
    else this.idle+=dt;
    if(this.idle>3.6)return false;
    const steps=Math.floor((this.rest+dt+1e-8)/STEP);
    this.rest+=dt-steps*STEP;
    if(b) {
      const offset=limit(b.speed*.55,-5,7);
      this.centre(b.x+offset*Math.sin(b.heading),b.z+offset*Math.cos(b.heading));
    }
    for(let i=0;i<steps;i++){
      this.integrate();
      if(b) {
        const a=1-(i+1)/steps;
        const dx=this.boat===b?this.bx-b.x:Math.sin(b.heading)*b.speed*dt;
        const dz=this.boat===b?this.bz-b.z:Math.cos(b.heading)*b.speed*dt;
        this.excite(b.x+dx*a,b.z+dz*a,
          b.heading,b.speed,b.type);
      }
    }
    if(b) {this.bx=b.x;this.bz=b.z;this.boat=b;}
    this.encode();
    return true;
  }
}
