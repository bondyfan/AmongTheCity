// One spare sampler on inland water. A wetland needs its reed atlas, so
// keep its analytical wake. Elsewhere reuse the simulation from Splashes.
export function wakeMap(material) {
  if (material.name==='Inland water' && !material.userData.wetlandMap)
    return material.uniforms.uWake.value;
}

function packContact(out,k,contact,eye) {
  // Subtract before writing to float32. At the Vltava a world-space
  // float has already lost several millimetres of movement.
  out[k]=contact.x-eye.x;
  out[k+1]=contact.y-eye.z;
  out[k+2]=contact.z;
  out[k+3]=contact.w;
}

export function packInland(out,k,material,eye) {
  // Opaque water reuses the alpha cutoff to select its auxiliary map.
  const u=material.uniforms;
  if (material.userData.wetlandMap) out[k+26]=-1;
  else if (wakeMap(material)) {
    const box=u.uWakeBox.value;
    out[k+16]=box.x-eye.x;
    out[k+17]=box.y-eye.z;
    out[k+18]=box.z;
    out[k+26]=1;
  }
  const hit=u.uImpact.value;
  out[k+19]=hit.w;
  out[k+36]=hit.x-eye.x; out[k+37]=hit.y-eye.z; out[k+38]=hit.z;
  out[k+24]=u.uWind.value;
  out[k+25]=u.uTime.value;
  packContact(out,k+20,u.uContact.value,eye);
  packContact(out,k+28,u.uPassing.value,eye);
}

export const inlandWake = /* wgsl */ `
fn hullWake(w:vec2f,p:vec2f,dx:vec2f,dy:vec2f,item:Item,fallback:vec3f) -> vec3f {
  let uv=(p-item.color.xy)*item.color.z;
  let edge=max(abs(uv.x),abs(uv.y));
  // Scroll in whole lattice cells, sampling their centres. Fade before
  // reaching the damping boundary, never repeat the opposite edge.
  if (edge>.48) { return vec3f(0.); }
  let st=uv+.5+vec2f(.5)/vec2f(textureDimensions(emission));
  let wave=textureSampleLevel(emission,texSampler,st,0.);
  let slope=(wave.rg-128./255.)*2.024;
  let energy=smoothstep(.008,.11,wave.b+length(slope));
  if (energy==0.) { return vec3f(0.); }
  let fade=(1.-smoothstep(.38,.48,edge))*energy;
  let t=item.surface.y;
  let back=vec2f(sin(item.glow.z),cos(item.glow.z));
  let d=p-item.glow.xy;
  let side=dot(d,vec2f(back.y,-back.x));
  let aft=dot(d,back);
  let prop=exp(-side*side*1.17)*smoothstep(1.7,3.7,aft)*(1.-smoothstep(4.,12.,aft))*max(0.,item.glow.w);
  // Large eddies travel with the displaced water. The shorter-lived
  // froth is fed by the propeller. Anchor its finest scales to the jet
  // so a chase camera cannot skip a dozen bubble crests every frame.
  let jet=vec2f(side,aft);
  let churn=textureSampleGrad(albedo,texSampler,jet*.3125-vec2f(.057,.32)*t,dx*.3125,dy*.3125)-.5;
  let eddy=textureSampleGrad(albedo,texSampler,w/12.+vec2f(.02,-.04)*t,dx/12.,dy/12.)-.5;
  let turn=churn.rg*.52+back*churn.b*prop*.44+eddy.rg*.64;
  let rot=mat2x2f(.8,-.6,.6,.8);
  let lace=textureSampleGrad(albedo,texSampler,rot*(jet+churn.rg*.29)*1.125-vec2f(.14,.25)*t,rot*dx*1.125,rot*dy*1.125)-.5;
  let bubbles=textureSampleGrad(albedo,texSampler,jet*3.35+churn.ba*.19-vec2f(.14,.37)*t,dx*3.35,dy*3.35)-.5;
  let roll=textureSampleLevel(emission,texSampler,st+(turn*.92+lace.rg*.14)*item.color.z,0.);
  let curl=smoothstep(.037,.175,wave.a-.502)*(.26+.13*churn.b);
  let foam=.43*roll.b+.22*wave.b+curl+.14*length(slope);
  let white=smoothstep(.27,.78,foam+.83*(eddy.b*.88+churn.a*.84+lace.b*.72+bubbles.b*.59));
  let cover=smoothstep(.035,.31,foam)*(.075+.82*white+.13*bubbles.a);
  let normal=slope*.71+turn*.09+(lace.rg*.74+bubbles.rg*.49)*min(1.,foam*1.8);
  // A small fresh bow ripple bridges the first two simulation steps.
  return (vec3f(normal,cover)+fallback*.075)*fade;
}
`;
