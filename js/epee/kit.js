import * as T from 'three';
import { NIGHT } from '../facadeatlas.js';
import { world, angle } from './site.js';

// One indexed surface per visible material. Bake the furniture and fittings
// together in café coordinates, keeping the large city offset off the GPU.
export function kit(group, floor, solids, name) {
  const pos=[], normals=[], colors=[], idx=[], finish=[];
  const base=new T.BoxGeometry(), ball=new T.SphereGeometry(.5,7,4);
  const shadows=new Uint8Array(256*256).fill(255);
  const cylinder=new T.CylinderGeometry(.5,.5,1,16), leg=new T.CylinderGeometry(.5,.5,1,6);
  const pt=new T.Vector3(), up=new T.Vector3(0,1,0), q=new T.Quaternion(), e=new T.Euler();
  const matrix=new T.Matrix4(), normal=new T.Matrix3(), color=new T.Color(), scale=new T.Vector3();
  function vertex(x,y,z,nx,ny,nz,hex,glow,texture,shade=1) {
    pos.push(x,y,z);
    normals.push(nx,ny,nz);
    color.setHex(hex).multiplyScalar(shade);
    colors.push(color.r,color.g,color.b);
    finish.push(glow,texture);
  }
  function put(g,x,y,z,w,h,d,col,k=0,r=0,tex=0) {
    if(r!==q) q.setFromEuler(Array.isArray(r)?e.set(...r):e.set(0,r,0));
    matrix.compose(pt.set(x,y,z),q,scale.set(w,h,d));
    normal.getNormalMatrix(matrix);
    const start=pos.length/3, a=g.attributes;
    for(let i=0;i<a.position.count;i++) {
      pt.fromBufferAttribute(a.position,i).applyMatrix4(matrix);
      const {x,y,z}=pt;
      pt.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);
      vertex(x,y,z,pt.x,pt.y,pt.z,col,k,tex,.93+.14*a.position.getY(i));
    }
    for(const i of g.index.array) idx.push(start+i);
  }
  function box(...args){put(base,...args)}
  function drum(...args){put(args[3]<.14 ? leg : cylinder,...args)}
  function oval(...args){put(ball,...args)}
  function rod(a,b,d,col,k=0) {
    pt.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const l=pt.length();
    q.setFromUnitVectors(up,pt.normalize());
    put(leg,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,d,l,d,col,k,q);
  }
  function quad(a,b,c,d,col,k=0,tex=0) {
    const start=pos.length/3;
    const n=pt.fromArray(b).sub(scale.fromArray(a)).cross(new T.Vector3(...d).sub(scale)).normalize();
    for (const v of [a,b,c,d]) vertex(...v,n.x,n.y,n.z,col,k,tex);
    idx.push(start,start+1,start+2,start,start+2,start+3);
  }
  // Soffit and both faces above an elliptical opening, open below.
  function arch(x,z,w,spring,rise,top,depth,col) {
    const z1=z+depth/2,z2=z-depth/2;
    const rim=i=>[x-w*.5*Math.cos(i*Math.PI/28),spring+rise*Math.sin(i*Math.PI/28)];
    for(let i=0;i<28;i++) {
      const [a,y]=rim(i),[b,h]=rim(i+1);
      quad([a,y,z1],[b,h,z1],[b,top,z1],[a,top,z1],col);
      quad([b,h,z2],[a,y,z2],[a,top,z2],[b,top,z2],col);
      quad([b,h,z1],[a,y,z1],[a,y,z2],[b,h,z2],col,.11);
    }
  }
  function solid(x,z,w,d,h,base=0,yaw=0) {
    const p=world(x,z);
    solids.push({...p,hx:w/2,hz:d/2,yaw:angle+yaw,bot:floor+base,top:floor+base+h});
    // Soft contacts baked into the tile layer once, including on Low.
    if(z>0)return;
    for(let i=Math.max(0,Math.floor((x-w/2-.6)*16));i<Math.min(256,(x+w/2+.6)*16);i++){
      for(let j=Math.max(0,Math.floor((-z-d/2-.6)*16));j<Math.min(256,(-z+d/2+.6)*16);j++){
        const dx=Math.max(0,Math.abs((i+.5)/16-x)-w*.45);
        const dz=Math.max(0,Math.abs((j+.5)/16+z)-d*.45);
        shadows[i+j*256]*=1-.52*Math.exp(-12*(dx*dx+dz*dz));
      }
    }
  }
  function build() {
    for(const g of [base,ball,cylinder,leg])g.dispose();
    const g=new T.BufferGeometry();
    for(const [key,a,n] of [['position',pos,3],['normal',normals,3],['color',colors,3],['finish',finish,2]])
      g.setAttribute(key,new T.Float32BufferAttribute(a,n));
    g.setIndex(idx);
    const m=new T.MeshLambertMaterial({vertexColors:true});
    const ao=new T.DataTexture(shadows,256,256,T.RedFormat);
    ao.minFilter=ao.magFilter=T.LinearFilter;
    ao.needsUpdate=true;
    m.addEventListener('dispose',()=>ao.dispose());
    m.customProgramCacheKey=()=> 'epee-lime-oak-v1';
    m.onBeforeCompile=sh=>{
      sh.uniforms.epeeNight=NIGHT;
      sh.uniforms.epeeContact={value:ao};
      sh.vertexShader='attribute vec2 finish; varying vec2 coat; varying vec3 localP;\n'+sh.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\ncoat=finish;localP=position;');
      sh.fragmentShader='uniform sampler2D epeeContact; uniform vec2 epeeNight; varying vec2 coat; varying vec3 localP;\n'+sh.fragmentShader.replace(
        '#include <opaque_fragment>',lighting);
    };
    const mesh=new T.Mesh(g,m);
    mesh.name='Epeé • '+name;
    mesh.receiveShadow=mesh.castShadow=true;
    group.add(mesh);
    return mesh;
  }
  return {box,drum,oval,rod,quad,solid,arch,build};
}

// Occlusion along the skirting, pools of warm wall light, limestone tiles,
// grain on timber. The sun and street shadows are retained on the terrace.
const lighting = /* glsl */ `
  vec3 p=localP;
  float night=epeeNight.x;
  vec3 warm=mix(vec3(1.,.89,.76),vec3(1.,.69,.42),night);
  float inside=1.-smoothstep(-.40,-.12,p.z);
  float side=min(p.x-.4,12.85-p.x);
  float edge=min(min(side,11.56+p.z),-p.z);
  float occ=.56+.44*smoothstep(0.,.5,min(edge,min(p.y,2.7-p.y))+.02);
  float lamp=0.;
  if (inside>.0) {
    vec2 l=vec2(mod(p.x-6.58,2.465)-1.2325,abs(p.y-1.6)-.32);
    lamp=1.2*exp(-dot(l*l,vec2(18.,7.)))*max(0.,1.-abs(p.z+4.4)*3.);
    float led=mod(p.y-.96,.483);
    lamp+=(.12+.92*exp(-led*9.))*max(0.,1.-abs(p.z+7.5)*3.)*step(p.x,5.4);
    lamp+=.13*max(0.,1.-abs(p.z+5.)*.46);
    float halo=length(p.xy-vec2(9.,1.94))-.55;
    lamp+=.85*exp(-22.*halo*halo)*step(p.z,-7.);
  }
  float grain=fract(52.982*fract(dot(floor(p*480.),vec3(.06711,.00583,.0233))));
  float surface=.967+grain*.066;
  if(coat.y>.5 && coat.y<1.5) {
    float x=p.x+p.y*.67+p.z*.4;
    surface*=.91+.06*sin(164.*x+2.3*sin(7.*p.z+1.3*x))+.05*sin(315.*x+sin(11.*p.z));
  }
  if(coat.y>1.5 && coat.y<2.5) {
    vec2 tile=p.xz/.82;
    vec2 dist=abs(fract(tile)-.5);
    float seam=smoothstep(.494-fwidth(tile.x),.5,max(dist.x,dist.y));
    surface*=texture2D(epeeContact,vec2(p.x,-p.z)/16.).r;
    surface*=(1.-.25*seam)*(.92+.047*sin(dot(floor(tile),vec2(8.7,13.2)))+.025*sin(24.*p.z+7.*sin(4.*p.x)));
  }
  if(coat.y>2.5) surface*=.89+.11*smoothstep(.02,.16,fract(p.x*22.));
  vec3 bounce=warm*(.39-.17*night+lamp)*occ;
  outgoingLight=(outgoingLight*mix(1.,.32,inside)+vColor.rgb*(inside*bounce+coat.x*vec3(1.,.79,.52)))*surface;
  #include <opaque_fragment>`;
