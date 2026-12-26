import * as T from 'three';

const TAU=Math.PI*2;
const SIDES=12, ROWS=17, LAYERS=5;
const stride=(SIDES+1)*ROWS;
const circle=Array.from({length:SIDES+1},(_,i)=>[Math.cos(i*TAU/SIDES),Math.sin(i*TAU/SIDES)]);
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=t=>t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;

// Advect a periodic field of rolling eddies through the entire volume. A
// cold pocket can split a plume or detach its head, even in a still frame.
const field=new Float32Array(32*32*32);
let seed=31417;
for (let i=0;i<field.length;i++) {
  seed=Math.imul(seed,1664525)+1013904223|0;
  field[i]=seed/2147483648;
}

function eddy(x,y,z) {
  const i=Math.floor(x), j=Math.floor(y), k=Math.floor(z);
  const a=smooth(x-i), b=smooth(y-j), c=smooth(z-k);
  const l=i&31, r=(i+1)&31, u=(j&31)*32, v=((j+1)&31)*32;
  const p=(k&31)*1024, q=((k+1)&31)*1024;
  return mix(
    mix(mix(field[p+u+l],field[p+u+r],a),mix(field[p+v+l],field[p+v+r],a),b),
    mix(mix(field[q+u+l],field[q+u+r],a),mix(field[q+v+l],field[q+v+r],a),b),c);
}

// A common fuel surge arrives first at the base, then travels through each
// vent at its own speed. The street receives that same flash immediately.
export function firePulse(t,seed) {
  return .93+.29*eddy(seed,t*3.7,2.1)+.19*eddy(seed,t*7.9,14.4)+.09*eddy(seed,t*12.7,6);
}

// Fine filaments at sub-vertex scale. Distort the sampling domain twice
// before mixing frequencies so the rolling front folds back on itself.
// No flame silhouette is painted into this shared tile.
export function flameTexture() {
  const size=256, pixels=new Uint8Array(size*size*4);
  for (let j=0,k=0;j<size;j++) for (let i=0;i<size;i++) {
    const x=i*32/size, y=j*32/size;
    const u=x+2.7*eddy(x,y,3.8)+.94*eddy(2*x,2*y,9.3);
    const v=y+1.5*eddy(x,y,12)+.51*eddy(2*x,2*y,5);
    const n=.58*eddy(u,v,1.3)+.29*eddy(2*u,2*v,6)+.13*eddy(4*u,4*v,8);
    const flame=smooth(clamp(.38+n*2.5));
    const bright=smooth(clamp(.24+n*2.6));
    pixels[k++]=210+45*flame;
    pixels[k++]=91+164*bright;
    pixels[k++]=35+220*bright*bright;
    pixels[k++]=Math.round(255*flame);
  }
  const tex=new T.DataTexture(pixels,size,size);
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.needsUpdate=true;
  return tex;
}

export function flameVolume(sites,texture,origin) {
  const geometry=new T.BufferGeometry(), indices=[];
  const count=sites.length*LAYERS*stride;
  for (const [name,n] of [['position',3],['uv',2],['color',4]]) {
    geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(count*n),n).setUsage(T.DynamicDrawUsage));
  }
  const bounds=new T.Box3();
  for (let i=0;i<sites.length;i++) {
    const s=sites[i];
    bounds.expandByPoint(new T.Vector3(s.x-origin.x,s.y-origin.y,s.z-origin.z));
    for (let l=0;l<LAYERS;l++) {
      const start=(i*LAYERS+l)*stride;
      for (let j=1;j<ROWS;j++) for (let k=1;k<=SIDES;k++) {
        const v=start+j*(SIDES+1)+k;
        indices.push(v-SIDES-2,v-SIDES-1,v,v-SIDES-2,v,v-1);
      }
    }
  }
  geometry.setIndex(indices);
  geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
  geometry.boundingSphere.radius+=7;
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,map:texture,side:T.DoubleSide,depthWrite:false,
  }));
  mesh.name='Building flames';
  mesh.renderOrder=-1;
  return mesh;
}

// Sample several nested shells of the gas in local metres. The outer
// layers are cooler and shear away from the rising interior. Vertices at
// the geometric cap are cold, so density alone sets the visible boundary.
export function bendFlames(mesh,sites,f,origin,time,heat,wind,radius,eye) {
  const {position,uv,color}=mesh.geometry.attributes;
  const scale=Math.sqrt(heat);
  const seed=origin.x*.77+origin.z*.41;
  let v=0;
  for (const s of sites) {
    const phase=(s.x*2.9+s.z*1.7+s.y)%32;
    const width=Math.sqrt(s.width)*(.6+.4*scale);
    const fuel=.95+.16*Math.sin(phase*1.35)+.15*eddy(phase,time*3.1,16);
    const length=Math.min((s.headroom ?? Infinity)*.91,
      (1.55+Math.min(2.35,radius*.32))*(.48+.65*width)*fuel)*scale;
    const wall=s.kind==='opening' || s.kind==='breach';
    const speed=8.15+1.22*Math.cos(phase);
    const gust=.31*eddy(phase,time*2.7,19.5);
    const dx=(eye?.x ?? s.x+1)-s.x, dz=(eye?.z ?? s.z)-s.z;
    const dist=Math.hypot(dx,dz)||1;
    const side=(dx*f.ux+dz*f.uz)/dist, front=(dx*f.nx+dz*f.nz)/dist;
    for (let layer=0;layer<LAYERS;layer++) {
      const r=(layer+.65)/LAYERS;
      const rate=speed*(1.13-.29*r);
      for (let j=0;j<ROWS;j++) {
        // Decreasing travel time per metre accelerates buoyant gas at the
        // tip. Animate the texture in that same frame of reference.
        const h=j/(ROWS-1), travel=h*(7.8-2.55*h);
        const flow=travel-time*rate, surge=firePulse(time-travel/rate,seed)-.93;
        const roll=eddy(phase,flow*.72,7.15), spin=eddy(phase,flow*1.23,8.5);
        const drift=h*(.17*wind*length+width*(gust+.81*roll+.29*spin));
        const forward=wall ? .18+.54*r+h*(.8+.32*spin) : .13*spin+.34*h*roll;
        const y=s.y-origin.y-.045+h*length;
        const breadth=width*r*(1.28+.21*spin-.67*h+.34*surge);
        const cutoff=.8-h*1.19-r*r*.61+.51*surge;
        const temp=clamp(1.13-h*1.32-r*r*.62+.28*surge);
        for (let k=0;k<=SIDES;k++,v++) {
          const [c,b]=circle[k];
          const x=phase+c*r*1.45+.53*roll, z=b*r*1.45+.4*spin;
          const body=eddy(x,flow,z);
          const fold=eddy(x*2.4,flow*1.73+time,z*2.4);
          const local=body+.36*fold;
          const w=breadth*(1+.25*local);
          const u=drift+c*w, n=width*forward+b*w*.68;
          const lift=h*(1-h)*length*(.35*local+.16*spin);
          const density=smooth(clamp(1.66*(cutoff+.68*local)))*smooth(clamp((.96-h)*3.25));
          const hot=clamp(temp+.31*local);
          // A grazing ray crosses less hot gas. Fade the tangent even
          // when a turbulent pocket is still burning near the boundary.
          const chord=Math.abs(side*c+front*b);
          const opacity=density*(.12+.78*chord)*(.96-.38*r)*(j ? 1 : .47);
          position.setXYZ(v,s.x-origin.x+f.ux*u+f.nx*n,y+lift,s.z-origin.z+f.uz*u+f.nz*n);
          // Keep the seam periodic. Faster flow in the core pulls the
          // texture upwards as cool eddies are shed from the sides.
          uv.setXY(v,k/SIDES+phase+.024*body+.008*fold+.041*roll,
            flow*.051+layer*.29+.018*body+.008*fold);
          color.setXYZW(v,.76+.24*hot,.103+.89*hot*hot,.012+.94*hot**4,opacity);
        }
      }
    }
  }
  position.needsUpdate=uv.needsUpdate=color.needsUpdate=true;
}
