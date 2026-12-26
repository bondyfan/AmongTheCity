export const mirror = /* wgsl */ `
// Mirrors see beyond the colour buffer. Trace the local roof field and the
// four nearest vehicles provided by driver-mirror, entirely in metres.
fn driverMirror(st:vec2f,item:Item) -> vec4f {
  let q=st*2.-1.;
  let uv=q*(.914+.086*dot(q,q));
  let back=item.glow.xyz;
  let right=normalize(vec3f(back.z,0.,-back.x));
  let ray=normalize(back+.325*(2.28*uv.x*right+uv.y*cross(back,right)));
  let start=item.color.xyz;
  let night=frame.ambient.w;
  let sky=mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(.02,.6,ray.y));
  var d=clamp(1.12/max(.001,-ray.y),1.,78.);
  var p=start+ray*d;
  var rgb=sky;
  if (d<77.) {
    let n=vec3f(0.,1.,0.);
    let pool=localLight(p,n,reflect(ray,n),frame.weather.y*.42,0.);
    let ground=mix(vec3f(.118,.115,.11),vec3f(.76,.81,.87),frame.weather.x);
    rgb=ground*(frame.ambient.rgb+pool.diffuse+frame.sunlight.rgb*max(0.,frame.sun.y))*.31831+pool.specular;
  }
  let slot=u32(item.more.x);
  for(var i=0u;i<4u;i++) {
    let box=bones[slot][i];
    if (box.w<=0.) { continue; }
    let tint=bones[slot+1u][i];
    let delta=box.xyz-start;
    let z=dot(delta.xz,ray.xz)/max(.01,dot(ray.xz,ray.xz));
    if (z<.1 || z>d) { continue; }
    let x=length(delta.xz-z*ray.xz)/box.w;
    let h=(z*ray.y-delta.y)/max(tint.w,.01);
    if (h<.04 || h>1.-.12*x*x || x>1.-smoothstep(.48,1.,h)*.32) { continue; }
    d=z;
    let glazing=smoothstep(.57,.63,h)*(1.-smoothstep(.85,.96,h));
    rgb=mix(tint.rgb*(.8+.2*h),vec3f(.083,.12,.17),glazing)*(.03+.87*(1.-night));
    rgb+=vec3f(1.,.86,.68)*night*exp(-430.*(h-.39)*(h-.39)-50.*(x-.72)*(x-.72));
  }
  if(frame.town.w>0.) {
    var lo=.1;
    for(var i=0.;i<14.;i+=1.) {
      var hi=min(d,1.5+i*(1.55+i*.405));
      let at=start+frame.eye.xyz-frame.town.xyz;
      let t=at+ray*hi;
      let tex=t.xz*frame.town.w;
      if (max(abs(tex.x),abs(tex.y))>.49) { break; }
      let roof=textureSampleLevel(field,repeatSampler,tex+.5,0.).gb*127.5-32.;
      if(roof.x>roof.y+1.6 && t.y<roof.x && t.y>roof.y-.12) {
        for(var j=0;j<4;j++) {
          let mid=(lo+hi)*.5;
          let b=at+ray*mid;
          let h=textureSampleLevel(field,repeatSampler,b.xz*frame.town.w+.5,0.).gb*127.5-32.;
          if(b.y<h.x && b.y>h.y-.12) { hi=mid; } else { lo=mid; }
        }
        d=hi;
        p=start+ray*d;
        let cell=vec2f(dot(p.xz+frame.ground.xy,vec2f(.36,.43)),(at.y+d*ray.y-roof.y)*.32);
        let edge=abs(fract(cell)-.5);
        let window=1.-smoothstep(.17,.29,max(edge.x,edge.y));
        let wall=mix(vec3f(.39,.34,.29),vec3f(.09,.12,.18),window);
        let lamp=localLight(p,-ray,ray,0.,0.);
        rgb=wall*(frame.ambient.rgb+lamp.diffuse)*.31831;
        rgb+=vec3f(.59,.36,.19)*night*window*step(.69,hash(floor(cell)));
        break;
      }
      if(hi>=d) { break; }
      lo=hi;
    }
  }
  let lens=vec3f(.83,.91,.98)*(1.-.31*smoothstep(.67,1.,dot(q,q)));
  return vec4f(lens*mix(rgb,sky,.68*smoothstep(29.,79.,d)),1.);
}
`;
