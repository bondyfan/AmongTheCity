// SignalBatch merges the housing and both sets of lenses. A phase change
// only updates sigState on the instance, never the shared mast geometry.
export const SIGNAL = 111;

export function signalInstance(out,k,phase,power) {
  out.fill(0,k+20,k+24);
  out[k+27]=SIGNAL;
  out[k+36]=phase;
  out[k+37]=power;
}

// The static mesh has neither joints nor a texture. Keep the two linear
// RGB palettes in the available bytes, and the lens ID in paint.x.
export function signalVertexData(a,floats,bytes) {
  const {sigLens:lens,sigOn:on,sigGlow:light}=a;
  for (let i=0;i<lens.count;i++) {
    floats[i*12+8]=lens.getX(i);
    for (let j=0;j<3;j++) {
      bytes[i*48+40+j]=on.array[i*3+j]*255;
      bytes[i*48+44+j]=light.array[i*3+j]*255;
    }
  }
}

export const signalShader = /* wgsl */ `
const SIGNAL=${SIGNAL}.;
fn signalLit(lens:f32,phase:f32) -> bool {
  // Vehicle lenses from top to bottom. The crossing runs at right
  // angles and opens only when this approach is stopped.
  return (lens>=0. && lens<=2. && phase==2.-lens)
    || (lens==3. && phase!=2.) || (lens==4. && phase==2.);
}
fn signalPower(power:f32) -> f32 {
  // The HDR resolve compresses the brightest channels towards white.
  // Leave the night exposure alone and ease the daytime peaks down.
  return power/(1.+max(0.,power-.4));
}
fn litSignal(emission:vec3f,diffuse:vec3f,base:vec3f) -> vec3f {
  return emission+min(diffuse,base*.18);
}
`;

export const signalVertex = /* wgsl */ `
  if (item.surface.w==SIGNAL && signalLit(v.paint.x,item.more.x)) {
    out.tint=vec4f(vec3f(v.joints.xyz)/255.,1.);
    out.finish=vec4f(v.weights.rgb*signalPower(item.more.y),1.);
  }
`;

export const signalColour = /* wgsl */ `
  if (kind==SIGNAL && v.finish.w>.5) {
    rgb=litSignal(v.finish.rgb,rgb,base);
  }
`;
