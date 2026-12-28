// The street can be cached for a frame. A moving person's depth must
// always come from the same pose as the colour pass, including a separate
// head on a mixed avatar. Leave unrelated skinned actors on their own path.
export function personCaster(o) {
  return o.isSkinnedMesh && (o.userData.shNear != null ||
    o.parent?.children.some(m => m.isSkinnedMesh && m.userData.shNear != null));
}

// Skip the depth reads on streets and buildings outside the silhouettes.
// One float stores 24 exact bits, one per two-metre cell in the light plane.
// Clamp the outer cells so low sun and distant shadows are never cut off.
export const personFloats = 4 + 24;
export const personFields = 'personScale: vec4f, personCells: array<vec4f,6>,';
const cell = x => Math.max(0, Math.min(23, Math.floor(x * .5) + 12));
export function markPerson(cells, projection, eye, sphere, size) {
  const m = projection.elements;
  const width = 1 / Math.hypot(m[0],m[4],m[8]);
  const dx = sphere.center.x-eye.x, dy = sphere.center.y-eye.y, dz = sphere.center.z-eye.z;
  const x = (dx*m[0]+dy*m[4]+dz*m[8])*width;
  const y = (dx*m[1]+dy*m[5]+dz*m[9])*width;
  // Two texels of padding at the coarsest edge of the filter footprint.
  const extent = Math.max(Math.abs(x),Math.abs(y))+sphere.radius;
  const r = sphere.radius + 16*Math.hypot(4,extent)/size;
  const bits = (2 << cell(x+r)) - (1 << cell(x-r));
  for (let i=cell(y-r), end=cell(y+r);i<=end;i++) cells[4+i] |= bits;
  cells[0] = width;
  cells[1] = .5*Math.hypot(m[2],m[6],m[10]);
}

// Mip 0 holds the street and vehicle. Mip 1 is an independent render
// target, sharing the existing depth binding on devices with 16 textures.
// Concentrate its texels around the eye. Both projections use the same
// sun axes and forward depth, so walls still occlude a person's shadow.
export const personShadow = /* wgsl */ `
fn personProjection(p:vec3f) -> vec3f {
  let a=frame.shadow[0].xyz;
  let b=frame.shadow[1].xyz;
  let c=frame.shadow[2].xyz;
  let light=a*p.x+b*p.y+c*p.z;
  return vec3f(light.xy*frame.personScale.x,.5*(1.+light.z+frame.shadow[3].z));
}
fn personUV(metres:vec2f) -> vec2f {
  return asinh(metres*.25)/3.6;
}
@vertex fn personCaster(v:Vertex) -> @builtin(position) vec4f {
  let h=personProjection(plantPosition(v,pose(v)).xyz);
  return vec4f(personUV(h.xy),h.z,1.);
}

// A quadratic footprint has continuous weights and slopes as a thin
// silhouette crosses a texel. Compare depths before mixing the samples.
fn personWeights(f:f32) -> vec3f {
  return vec3f(.5*(1.-f)*(1.-f),.5+f*(1.-f),.5*f*f);
}
fn personVisibility(p:vec3f) -> f32 {
  let h=personProjection(p);
  let cell=vec2u(clamp(h.xy*.5+12.,vec2f(0.),vec2f(23.)));
  let row=u32(frame.personCells[cell.y/4u][cell.y%4u]);
  if ((row & (1u<<cell.x))==0u || h.z<=0. || h.z>=1.) { return 1.; }
  let uv=personUV(h.xy);
  if (any(abs(uv)>vec2f(.99))) { return 1.; }
  let xy=(uv*vec2f(.5,-.5)+.5)*vec2f(textureDimensions(depth,1));
  let centre=vec2i(xy);
  let wx=personWeights(fract(xy.x));
  let wy=personWeights(fract(xy.y));
  let zScale=frame.personScale.y;
  var covered=0.;
  for (var y=0;y<3;y++) {
    for (var x=0;x<3;x++) {
      let z=textureLoad(depth,centre+vec2i(x-1,y-1),1);
      covered+=wx[x]*wy[y]*smoothstep(.004*zScale,.06*zScale,h.z-z);
    }
  }
  return 1.-covered*(1.-smoothstep(.93,.99,max(abs(uv.x),abs(uv.y))));
}
`;
