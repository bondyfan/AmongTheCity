import { hasLamps } from './lamp-grid.js';
import { clearDaylight } from './atmosphere.js';

const blockers=4;
export const citySize=8+8*blockers;
export const cityFields=/* wgsl */ `
  district:vec4f,
  skyline:vec4f,
  carShades:array<vec4f,${2*blockers}>,
`;

export function packDistrict(data,k,draws,eye,pools,sky,climate) {
  data.fill(0,k,k+citySize);
  if (hasLamps(pools)) {
    data[k]=pools._bx-eye.x;
    data[k+1]=pools._bz-eye.z;
    data[k+2]=pools._on;
  }
  data[k+3]=clearDaylight(sky,climate);
  const city=draws.panorama;
  if (city) {
    const u=city.material.uniforms;
    data.set([city.position.x-eye.x,city.position.z-eye.z,u.edge.value,u.blend.value],k+4);
  }
  if (!draws.carShades?.length) return;
  const cars=draws.carShades;
  cars.sort((a,b)=>a.d-b.d);
  for(let i=0;i<Math.min(cars.length,blockers);i++) {
    const c=cars[i];
    data.set([c.x,c.y,c.z,c.height,c.dx,c.dz,c.width,c.length],k+8+8*i);
  }
}

// Only the closest road receivers need a moving silhouette. Measure the
// shell itself, so the penumbra also follows vans and shorter hatchbacks.
export function carShade(cars,g,out,k) {
  const x=out[k+12], y=out[k+13], z=out[k+14], d=x*x+y*y+z*z;
  if (d>=24*24) return;
  if (!g.boundingBox) g.computeBoundingBox();
  const {min,max}=g.boundingBox;
  const width=(max.x-min.x)*.41,length=(max.z-min.z)*.43;
  if (width<.4 || length<.8) return;
  const dx=out[k+8],dz=out[k+10],mid=(min.z+max.z)*.5;
  cars.push({x:x+dx*mid,y,z:z+dz*mid,dx,dz,width,length,height:max.y,d});
}

// The halo's world matrix stays on the active LED bank. Its local Y is
// the normal of the bar, including suspension, banking and road grade.
export const beaconReach = 52;
export function beacon(lights,sprite,eye) {
  const power=sprite.userData.beaconPower ?? 1;
  if (!sprite.visible || !sprite.material.visible || power<=0) return;
  const m=sprite.matrixWorld.elements, x=m[12]-eye.x,y=m[13]-eye.y,z=m[14]-eye.z;
  if (x*x+y*y+z*z>=beaconReach*beaconReach) return;
  const s=1/Math.max(.001,Math.hypot(m[4],m[5],m[6]));
  lights.push({x,y,z,beacon:sprite.material.color,power,ux:m[4]*s,uy:m[5]*s,uz:m[6]*s});
}

export const cityLight=/* wgsl */ `
// Intersect the light path with the top and the lower body. The footprint
// widens towards the tip of the shadow. Leave room under the sill.
fn carShadow(p:vec3f,dir:vec3f) -> f32 {
  if (dir.y<.2 || dot(p,p)>784.) { return 1.; }
  var visibility=1.;
  for(var i=0;i<${blockers};i++) {
    let c=frame.carShades[2*i];
    if (c.w==0.) { break; }
    let off=p-c.xyz;
    let d2=dot(off.xz,off.xz);
    if (abs(off.y)>.48 || d2>=81.) { continue; }
    let box=frame.carShades[2*i+1];
    let axes=mat2x2f(box.yx,vec2f(-box.x,box.y));
    let local=axes*off.xz;
    let vec=axes*dir.xz;
    let t=clamp((c.w*.52-off.y)/dir.y,.0,.95);
    let at=abs(local+t*vec)-box.zw;
    let edge=.09+.44*t;
    let hit=1.-smoothstep(-edge,edge,max(at.x,at.y));
    let roof=abs(local+min(.95,1.66*t)*vec)-box.zw*vec2f(.89,.67);
    let far=1.-smoothstep(-edge*1.6,edge*1.6,max(roof.x,roof.y));
    // A long bus can contain its own beam origin. Clamping the ray to
    // the emitter would shade the entire road out to the 9 m cull edge.
    // Retain the underbody shadow and all intervening vehicles.
    let source=abs(local+vec)-box.zw;
    let inside=(1.-smoothstep(-.08,.18,max(source.x,source.y)))
      *(1.-smoothstep(.85*c.w,c.w,dir.y+off.y));
    let body=abs(local)-box.zw;
    let outside=smoothstep(-.14,.36,max(body.x,body.y));
    let fade=(1.-smoothstep(49.,81.,d2))*(1.-smoothstep(.32,.48,abs(off.y)));
    let shade=max(hit*.84,far*.69)*(1.-inside*outside)*fade;
    visibility=min(visibility,1.-shade*(1.-smoothstep(324.,576.,dot(c.xyz,c.xyz))));
  }
  return mix(visibility,1.,smoothstep(484.,784.,dot(p,p)));
}

// Block the lamp across a closed wall. Both heights use the damage-aware
// street field, so courtyards, overhangs and open entries retain their light.
fn streetPath(p:vec3f,dir:vec3f) -> f32 {
  if (frame.town.w<=0.) { return 1.; }
  let q=p+(frame.eye.xyz-frame.town.xyz)+dir*.43;
  let uv=q.xz*frame.town.w;
  let edge=max(abs(uv.x),abs(uv.y));
  if (edge>.49) { return 1.; }
  let h=textureSampleLevel(field,repeatSampler,uv+.5,0.).gb*127.5-32.;
  let block=smoothstep(.15,.83,h.x-q.y)*smoothstep(-.48,.24,q.y-h.y);
  return 1.-.94*block*(1.-smoothstep(.42,.49,edge));
}

// Stone and tiles retain skylight on faces angled away from the sun.
// At night a weak warm return from the street complements the blue moon.
fn masonryFill(ambient:vec3f,n:vec3f,shade:f32,cover:f32) -> vec3f {
  let up=max(n.y,0.);
  let incidence=max(0.,dot(n,frame.sun.xyz))*shade;
  let daylight=frame.district.w;
  let sky=ambient*mix(vec3f(1.),vec3f(.72,.80,.95),daylight*(1.-incidence)*(.92-.28*up));
  let dusk=smoothstep(.64,.99,frame.ambient.w);
  let returnLight=mix(vec3f(.061,.039,.028),vec3f(.045,.054,.072),up);
  return sky+dusk*cover*(returnLight+vec3f(.091,.087,.094)*incidence);
}
`;
