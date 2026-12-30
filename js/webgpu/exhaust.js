export const EXHAUST=112;

// The model matrix already includes grade, yaw, roll, pitch and heave.
// Feed one local emitter to the existing fire grid for the life of a pop.
export function packExhaust(out,k,jet,lights) {
  const {power,length,phase,cross,rotary}=jet;
  out[k+27]=EXHAUST;
  out[k+20]=power;
  out[k+21]=length;
  out[k+22]=phase;
  out[k+24]=cross;
  out[k+25]=rotary;
  const along=length*.32;
  const x=out[k+12]+out[k+8]*along;
  const y=out[k+13]+out[k+9]*along;
  const z=out[k+14]+out[k+10]*along;
  lights.push({x,y,z,fire:{nx:out[k+8],nz:out[k+10],offset:along+.16,
    range:1.45+power,power:power*16,amber:rotary ? 1.14 : .81}});
}

// Integrate overlapping hot gas lobes along the view ray. A single
// front face per pixel keeps the opacity stable even looking up the pipe.
export const exhaustShader=/* wgsl */ `
fn exhaustJet(item:Item, p:vec3f) -> vec4f {
  let basis=mat3x3f(item.model[0].xyz,item.model[1].xyz,item.model[2].xyz);
  let at=(p-item.model[3].xyz)*basis;
  let ray=normalize(p)*basis;
  let crossflow=item.surface.x;
  let rotor=item.surface.y;
  let phase=item.glow.z;
  let span=item.glow.y;
  // Shear the edge of the gas in the direction of flow. Project the
  // eddies once per ray, so the box faces never draw a seam.
  let mid=at-ray*dot(ray,at-vec3f(0.,0.,span*.4));
  let side=normalize(vec3f(ray.z+.00001,0.,-ray.x));
  let uv=vec2f(dot(mid,side),dot(mid,cross(ray,side)));
  let st=uv*vec2f(13.,36.)-vec2f(side.z*.49,.067)*phase;
  let curl=noise(st)*.7+noise(st*2.7)*.3;
  let turbulence=smoothstep(.15,.83,curl);
  var col=vec3f(0.);
  let hot=mix(vec3f(1.,.42,.067),vec3f(1.,.58,.21),rotor);
  let tip=mix(vec3f(1.,.083,.004),vec3f(1.,.171,.012),rotor);
  for (var i=0;i<11;i++) {
    let t=f32(i)*.1;
    let wave=sin(phase-13.*t);
    let z=(.04+.9*t)*span;
    let bend=t*t;
    let offset=vec2f(crossflow,.054)*bend+
      vec2f(wave,cos(phase*.82-16.*t))*(.004+.028*t);
    let delta=at-vec3f(offset,z);
    let proj=delta-ray*dot(ray,delta);
    let r=(.046+.027*sin(t*4.4)-.006*t)*(1.+.145*wave);
    let along=dot(proj,side)*side.z*t;
    let d=(dot(proj,proj)-.76*along*along)/(r*r);
    let lobe=1.-smoothstep(.06,.27+1.83*turbulence,d);
    let fringe=exp2(-.44*d);
    let flame=mix(hot,tip,smoothstep(.04,.77,t));
    let root=mix(vec3f(.05,.29,1.85),flame,smoothstep(.05,.38,t));
    col+=(root*lobe*(1.4+3.1*turbulence)+fringe*flame*.16)*(1.-.79*t);
  }
  let gain=item.glow.x*(1.-smoothstep(25.,55.,length(p)))*(1.55-.66*frame.ambient.w);
  // The destination alpha also holds the wet road's reflectivity. A
  // transparent part of the additive volume must leave that intact.
  let radiance=col*gain;
  let alpha=min(1.,max(radiance.x,radiance.z));
  return vec4f(radiance/max(.001,alpha),alpha);
}
`;
