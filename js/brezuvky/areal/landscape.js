import { worldXZ, local } from '../site.js';

// Same diagonal as the 4 m terrain triangles. Footpaths are narrow enough
// that sampling the continuous grid alone can bury them on an embankment.
function drawn(ground) {
  const cache=new Map();
  function sample(u,v) {
    const id=u+v*65536;
    if (!cache.has(id)) {
      const p=local(u,v);
      cache.set(id,ground(p.x,p.z));
    }
    return cache.get(id);
  }
  return (x,z)=>{
    const [X,Z]=worldXZ(x,z), u=Math.floor(X/4)*4, v=Math.floor(Z/4)*4;
    const a=(X-u)/4, b=(Z-v)/4;
    return a+b<=1 ? (1-a-b)*sample(u,v)+a*sample(u+4,v)+b*sample(u,v+4) :
      (a+b-1)*sample(u+4,v+4)+(1-b)*sample(u+4,v)+(1-a)*sample(u,v+4);
  };
}

function verge(k,x,y,z,h) {
  for(let j=0;j<7;j++) {
    const a=6.28*k.rand(), u=x+.09*Math.sin(a), v=z+.09*Math.cos(a);
    const top=y+h*(.38+.62*k.rand());
    k.face([[u-.025,y-.034,v-.015],[u+.025,y-.034,v+.015],
      [u+.105*Math.cos(a),top,v+.105*Math.sin(a)]],j%2?0x799142:0x798035,'leaves');
  }
}

function path(k,base,points,width) {
  let prev;
  for(let i=1;i<points.length;i++) {
    const [x,z]=points[i-1], [X,Z]=points[i], len=Math.hypot(X-x,Z-z);
    const dx=(Z-z)/len, dz=(x-X)/len, n=Math.ceil(len/.76);
    for(let j=0;j<=n;j++) {
      const u=x+(X-x)*j/n, v=z+(Z-z)*j/n;
      const row=[-.5,-.35,.35,.5].map(t=>{
        const w=t*(width+.16*k.rand());
        const a=u+dx*w, b=v+dz*w;
        return [a,base(a,b)+(.5===Math.abs(t)?.008:.045),b];
      });
      if(prev) for(let m=0;m<3;m++) k.face([prev[m],row[m],row[m+1],prev[m+1]],
        m===1?0xb7a787:0x8a8559,'soil');
      if(k.rand()<.68) {
        const [px,py,pz]=row[k.rand()<.5?0:3];
        verge(k,px,py,pz,.085+.15*k.rand());
      }
      prev=row;
    }
  }
}

export function landscape(k) {
  const base=drawn(k.ground);
  k.zone('Cesty');
  path(k,base,[[-6,-22],[0,-21.5],[9,-21.3],[17.15,-23],[26,-21],[55,-30],
    [62,-42],[100,-8],[106,-5],[108,-.35]],1.37);
  path(k,base,[[-.2,-21.5],[.4,-32],[.7,-47],[2.5,-57],[3.1,-66],[3.27,-69.43]],1.18);
  path(k,base,[[17.15,-23],[17.15,-25.58]],1.55);
  path(k,base,[[17.15,-29.85],[20.7,-33],[21,-43],[18,-51.8],[10,-56.5],[2.5,-57]],1.13);
  path(k,base,[[100,-8],[105,-15],[111,-20.9]],1.1);
  // The earth in front of the bays catches the cones of the stable lamps.
  // Sink the edges into the terrain instead of leaving a raised rectangle.
  for(let i=0;i<10;i++) for(let j=0;j<13;j++) {
    const vertex=(a,b)=>{
      const x=103.2+a, z=-12.6+b;
      return [x,base(x,z)+(a===0||b===0?-.04:.032),z];
    };
    k.face([vertex(i,j),vertex(i,j+1),vertex(i+1,j+1),vertex(i+1,j)],
      0x997d5c,'yard');
  }
  // Paddock rails frame the forecourt without cutting off either approach.
  for(const [[x,z],[X,Z]] of [[[99,-5],[99,4]],[[99,4],[103.2,4]],[[105,-12],[112.6,-12]]]) {
    const n=Math.ceil(Math.hypot(X-x,Z-z)/2.3);
    let prev;
    for(let i=0;i<=n;i++) {
      const u=x+(X-x)*i/n, v=z+(Z-z)*i/n, y=base(u,v);
      k.box(u,y+.56,v,.11,1.52,.11,0x593828,'wood');
      if(prev) {
        const [px,py,pz]=prev;
        for(const h of [.49,1.11])k.rod([px,py+h,pz],[u,y+h,v],.093,0x986842,'wood');
        k.solid((px+u)/2,(py+y)/2+.45,(pz+v)/2,Math.abs(px-u)+.11,1.56,Math.abs(pz-v)+.11);
      }
      prev=[u,y,v];
    }
  }
}
