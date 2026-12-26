// The cockpit needs a 4 cm near plane and a horizon several kilometres
// away. Compute z directly from view distance before the perspective divide.
// Subtracting a rounded GL clip z from w would already lose the near term.
export const cameraDepth = 'depth32float';

export function packDepth(data,offset,{near,far}) {
  data[offset]=near*far/(far-near);
  data[offset+1]=near/(far-near);
}

export const viewDepth = /* wgsl */ `
fn project(pos:vec4f) -> vec4f {
  return vec4f(pos.xy,frame.aerial.x-pos.w*frame.aerial.y,pos.w);
}
// Keep the orthographic sun map and its PCF comparisons in forward Z.
fn sunProject(pos:vec4f) -> vec4f {
  return vec4f(pos.xy,(pos.z+pos.w)*.5,pos.w);
}
// Polygon offsets previously used constant 24-bit units. That moves the
// markings several metres at a distance. Bound the pull in relative depth,
// retaining close-up ordering (including the driver's mirror).
fn surfaceDepth(clip:vec4f,offset:f32) -> f32 {
  return clip.z-offset*min(max(clip.w,0.),frame.aerial.x*48.);
}
`;
