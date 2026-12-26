import { roof, axis, shade } from '../indoor-light/profiles.js';
import { flatLight } from '../roomlight.js';
import { dealerUniforms } from '../stores/showlight.js';

// The visited flat, its hallway and the showroom already maintain these
// coordinates for WebGL. Subtract the eye before conversion to float32.
export const roomSize=21*4;
const flatRows=['flatAxes','flatSize','flatSun','flatLamp','flatHall','flatLimits'];
function relative(data,k,pos,eye) {
  data[k]=pos.x-eye.x;
  data[k+1]=pos.y-eye.y;
  data[k+2]=pos.z-eye.z;
  data[k+3]=pos.w;
}
function liftLight(data,k,eye,house) {
  data.fill(0,k,k+8);
  if(!house?.lights || house.m?.damaged)return;
  let nearest=36;
  for(const lens of house.lights) {
    const cab=lens.target?.d?.cab;
    if(!cab || !(cab.rider || cab.open) || (house.ride && house.ride!==cab))continue;
    const x=lens.x-eye.x,z=lens.z-eye.z,y=lens.y-eye.y;
    const d=x*x+z*z+y*y;
    if(d>=nearest)continue;
    nearest=d;
    const {ux,uz,vx,vz}=house.p.fr;
    data.set([x,y,z,lens.y-cab.y,ux,uz,vx,vz],k);
  }
}
export function packRoom(data,k,eye,exposure,base,house) {
  data.set([roof[0]-eye.x,roof[1]-eye.z,roof[2],roof[3],
    axis[0],axis[1],shade[1]-eye.y,shade[2]-eye.y,
    shade[0],base/Math.max(.01,exposure),.86/Math.max(.01,base),0],k);
  const u=flatLight;
  relative(data,k+12,u.flatOrigin.value,eye);
  for(let j=0;j<flatRows.length;j++)u[flatRows[j]].value.toArray(data,k+16+4*j);
  for(let i=0;i<6;i++)u.flatPanes.value[i].toArray(data,k+40+4*i);
  const d=dealerUniforms;
  relative(data,k+64,d.dealerGate.value,eye);
  d.dealerAxes.value.toArray(data,k+68);
  d.dealerRoom.value.toArray(data,k+72);
  liftLight(data,k+76,eye,house);
}

export const roomFields=/* wgsl */`
  ceilingBox:vec4f, ceilingAxes:vec4f, iris:vec4f,
  flatOrigin:vec4f, flatAxes:vec4f, flatSize:vec4f, flatSun:vec4f,
  flatLamp:vec4f, flatHall:vec4f, flatLimits:vec4f,
  flatPanes:array<vec4f,6>,
  dealerGate:vec4f, dealerAxes:vec4f, dealerRoom:vec4f,
  liftLamp:vec4f, liftAxes:vec4f,
`;

export const roomLight=/* wgsl */`
fn underRoof(p:vec3f,rgb:vec3f) -> vec3f {
  if(frame.iris.x<=0.) { return rgb; }
  let d=p.xz-frame.ceilingBox.xy;
  let u=frame.ceilingAxes.xy;
  let edge=frame.ceilingBox.zw-abs(vec2f(dot(d,u),dot(d,vec2f(-u.y,u.x))));
  let slab=min(p.y-frame.ceilingAxes.z,frame.ceilingAxes.w-p.y);
  let weight=smoothstep(-.05,.26,min(edge.x,edge.y))*smoothstep(-.3,-.05,slab);
  // Only the room is sheltered. Retain the brightness difference through
  // a window, with a gentler roll-off when the eye faces a large opening.
  let peak=max(rgb.r,max(rgb.g,rgb.b));
  let hot=smoothstep(.88,3.,peak);
  let glare=mix(1.,pow(min(1.,frame.iris.y),.72),smoothstep(.15,.83,peak));
  let shade=1.-frame.iris.x*(1.-.16*hot);
  return rgb*mix(glare,shade,weight);
}

fn liftFill(p:vec3f,n:vec3f,base:vec3f) -> vec3f {
  let l=frame.liftLamp.xyz-p;
  let a=frame.liftAxes;
  let box=abs(vec2f(dot(l.xz,a.xy),dot(l.xz,a.zw)));
  if(l.y<-.12 || l.y>frame.liftLamp.w+.055 || box.x>.91 || box.y>.931) {return vec3f(0.);}
  // The wide diffuser above the passenger lights the timber and satin steel
  // even where the ceiling cuts off the directional light.
  let reach=1./(1.+.31*dot(l,l));
  let incidence=max(.0,dot(n,l)*inverseSqrt(max(.01,dot(l,l))));
  return base*vec3f(1.,.884,.714)*(.19+.56*incidence)*reach*frame.iris.z;
}

fn flatShade(p:vec3f,n:vec3f,base:vec3f,rgb:vec3f) -> vec3f {
  let s=frame.flatSize;
  let rel=p-frame.flatOrigin.xyz;
  if (rel.y<-.025 || rel.y>s.z+.025) { return rgb; }
  let a=frame.flatAxes;
  let q=vec2f(dot(rel.xz,a.xy),dot(rel.xz,a.zw));
  let N=vec3f(dot(n.xz,a.xy),n.y,dot(n.xz,a.zw));
  let h=frame.flatLimits;
  if(abs(q.y-h.x)<h.y+.035 && abs(q.x)<h.z) {
    let v=abs(frame.flatHall-q.x);
    let d=min(min(v.x,v.y),min(v.z,v.w));
    let pool=exp2(-d*d*.73)*smoothstep(0.,s.z,rel.y);
    return rgb*(.56+.23*pool)+base*vec3f(.18,.14,.088)*pool*frame.flatSun.w;
  }
  let depth=s.y-q.y;
  let edge=min(s.x-abs(q.x),min(q.y,depth+.1));
  if (s.x<=0. || edge<-.04) {return rgb;}
  var sky=0.;
  for(var i=0u;i<6u;i++) {
    let pane=frame.flatPanes[i];
    if(pane.w<=0.) { continue; }
    let ray=vec3f(pane.xy-vec2f(q.x,rel.y),depth+.13);
    let r2=dot(ray,ray);
    let room=mix(.11,1.,smoothstep(-.08,.12,(q.x-s.w)*(pane.x-s.w)));
    let incidence=max(dot(N,ray)*inverseSqrt(max(.02,r2)),0.);
    let spread=1./(1.+r2/(.58+pane.w*.58));
    let cone=1.-smoothstep(pane.z,pane.z+1.15+max(0.,depth),abs(ray.x));
    sky+=room*(.22+.78*incidence)*spread*(.16+.84*cone)*min(1.35,pane.w*.52);
  }
  let k=1.-exp2(-sky*2.7);
  let seam=(1.-smoothstep(0.,.27,edge))*(1.-smoothstep(.0,.32,min(rel.y,s.z-rel.y)));
  let L=vec3f(frame.flatLamp.x-q.x,s.z-.21-rel.y,frame.flatLamp.y-q.y);
  let lamp=frame.flatLamp.z*(.25+.75*max(dot(L,N)*inverseSqrt(max(.01,dot(L,L))),0.))/(1.+.53*dot(L,L));
  let tint=mix(vec3f(.79,.94,1.14),vec3f(1.25,.78,.45),frame.flatSun.y);
  let fill=tint*frame.flatSun.x*(1.15*k+.045)+vec3f(1.,.65,.36)*lamp*.64*frame.flatSun.w;
  let result=rgb*mix(.5,.71,k)+base*fill;
  return mix(rgb,result*(1.-.32*seam),smoothstep(-.04,.045,edge));
}
`;
