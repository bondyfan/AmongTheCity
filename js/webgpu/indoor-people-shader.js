import { C,S,worldAt } from '../palac/plan.js';

const origin=worldAt(0,0);

// Share the surfaces’ tube positions and live power map.
export const indoorPeopleShader=/* wgsl */`
fn parkingPerson(pos:vec3f,n:vec3f) -> vec3f {
  let d=pos.xz+(frame.eye.xz-vec2f(${origin.x},${origin.z}));
  let u=vec2f(${C},-${S});
  let v=vec2f(-${S},-${C});
  let q=vec2f(dot(d,u),dot(d,v));
  let tube=garageTube(q);
  let offset=tube.xy;
  let light=normalize(vec3f(offset.x,1.8,offset.y));
  let normal=vec3f(dot(n.xz,u),n.y,dot(n.xz,v));
  let pool=tube.z*exp(-.11*dot(offset,offset));
  let direct=.36+.55*max(0.,dot(normal,light));
  return vec3f(1.,.968,.887)*(.3+.102*n.y+pool*direct);
}

fn indoorPerson(style:u32,slot:u32,p:vec3f,n:vec3f,base:vec3f,gain:f32) -> vec3f {
  if(style==43u) {return base*parkingPerson(p,n)*gain;}
  let day=1.-frame.ambient.w;
  let wrap=.86+.36*n.y+.13*n.x-.09*n.z;
  if(style==44u) {
    let info=bones[slot];
    let layoutInfo=bones[slot+1u];
    let axes=layoutInfo[2];
    let d=p.xz-layoutInfo[1].xz;
    let q=vec2f(dot(d,axes.xy),dot(d,axes.zw));
    let field=textureSampleLevel(emission,texSampler,(q-info[1].xy)*info[1].zw,0.);
    let pool=shopPool(q-info[0].xz);
    let light=info[3].rgb*(.55+.38*pool)+day*(.11+.28*field.b);
    return base*light*wrap*info[0].w*min(1.,frame.iris.y);
  }
  if(style==46u) {return base*vec3f(.255,.169,.205)*wrap*gain;}
  if(style==47u) {return base*vec3f(.42,.409,.38)*(.94+.3*day)*wrap*gain;}
  // Use the room's own window, apartment lamps, ceiling and lift lights.
  var rgb=base*vec3f(.26,.232,.205)*wrap*(1.+.34*day)*gain;
  if(frame.flatOrigin.w>0.) {rgb=flatShade(p,n,base,rgb);}
  if(frame.roomLights[0].w>0.) {rgb+=ceilingFill(p,n,base)*sqrt(frame.iris.y);}
  if(frame.liftLamp.w>0.) {rgb+=liftFill(p,n,base);}
  return rgb;
}
`;
