import { clearDaylight } from './atmosphere.js';

function smooth(x) {
  const t=Math.max(0,Math.min(1,x));
  return t*t*(3-2*t);
}

// Woodland already weighs the standing trees within 22 m, excluding trees
// outside the forest polygons. Its samples arrive in steps of several metres.
// Meter that signal in stops, independently of lamps, the HUD and bright gaps.
export class ForestLight {
  strength=0;
  stops=0;
  air=0;

  update(s,sky,climate,canopy,draws,eye,now) {
    const ultra=(s?.preset === 'custom' ? s.customBase : s?.preset) === 'ultra';
    const day=ultra && s.trees!==false && draws.shadows && canopy?.count && !climate.bare
      ? clearDaylight(sky,climate)*smooth((sky.sunDir.y-.27)/.27)*(1-climate.snow) : 0;
    const cut=this.time==null || (eye.x-this.x)**2+(eye.z-this.z)**2+(eye.y-this.y)**2>32**2;
    const dt=cut ? 0 : Math.max(0,Math.min(.1,now-this.time));
    this.time=now;
    this.x=eye.x;
    this.y=eye.y;
    this.z=eye.z;
    const density=draws.woodland.strength;
    const target=day*smooth((density-.055)/.42);
    if (!day || cut) {
      this.air=density;
      this.strength=target;
      this.stops=.48*target;
    } else {
      const response=-Math.expm1(-dt/.22);
      this.air+=(density-this.air)*response;
      this.strength+=(target-this.strength)*response;
      const delta=.48*this.strength-this.stops;
      this.stops+=delta*(-Math.expm1(-dt/(delta>0 ? .62 : .24)));
      if (!target && this.strength<.0005 && this.stops<.0005) {
        this.strength=this.stops=0;
        this.air=density;
      }
    }
    return this.strength;
  }
}

export const forestLight = /* wgsl */ `
// Project every layer of one crown onto the same plane through its centre.
// A hole in a thick clump must go through both faces. Neighbouring crowns
// have independent patterns. Trunks and the scanned sprays keep their depth.
fn crownPlane(offset:vec3f,model:mat4x4f,leaf:f32) -> vec3f {
  if (frame.sunlight.w<=0. || leaf<.5) { return vec3f(0.); }
  let uv=offset.xz-offset.y*frame.sun.xz/max(.27,frame.sun.y);
  // The orientation and radius stay fixed across camera and patch rebases.
  let anchor=model[0].xz*3.1;
  return vec3f(uv+anchor,frame.sunlight.w*(1.-smoothstep(31.,54.,length(model[3].xz))));
}
fn crownOpening(q:vec3f) -> bool {
  if (q.z<=0.) { return false; }
  let spray=noise(q.xy*1.41);
  let leaves=noise(mat2x2f(3.9,2.4,-2.4,3.9)*q.xy);
  return .54*spray+.46*leaves>1.-.33*q.z;
}

// A visible sun patch already passed the depth test. Apply the sky loss
// to indirect light, keeping the penumbra from the original PCF samples.
fn forestBeam(sky:f32,visibility:f32,k:f32) -> f32 {
  let open=visibility*(1.12-.12*visibility);
  return mix(sky*visibility,open*(.99+.32*(1.-sky)),k);
}
fn forestBounce(ambient:vec3f,hemi:vec3f,cover:f32,visibility:f32,k:f32) -> vec3f {
  let shade=1.-visibility;
  let floorLight=hemi*vec3f(1.05,1.08,.88)*(.23+.47*cover+.15*shade);
  return mix(ambient,max(ambient*vec3f(1.02,1.03,.96),floorLight),k);
}
fn forestScatter(kind:f32,base:vec3f,n:vec3f,eye:vec3f,sun:vec3f,sky:vec3f,
                 leaf:f32,shell:vec2f,k:f32) -> vec3f {
  let forward=smoothstep(.04,.98,dot(-eye,frame.sun.xyz));
  let incidence=dot(n,frame.sun.xyz);
  if (leaf>0. || kind==22. || kind==30. || kind==31.) {
    let tree=kind==10. || kind==12. || kind==13.;
    let thin=select(1.,leaf*(.22+.78*shell.y),tree);
    let through=select(.86,.24+.76*shell.x,tree);
    let back=max(0.,-incidence);
    let transmitted=sun*through*(.052+.25*back+forward*(.20+.49*back));
    // A small waxy sky reflection survives on the dark side of needles.
    let sheen=sky*(.008+.024*abs(incidence))*(1.-.7*leaf)*vec3f(.89,1.,.78);
    return k*(thin*base*vec3f(1.16,1.,.57)*(transmitted+sky*.16)+sheen);
  }
  if (kind==10. || kind==12. || kind==13. || kind==32.) {
    let edge=1.-saturate(dot(n,eye));
    let rim=edge*edge*forward*smoothstep(-.17,.48,incidence);
    return k*rim*sun*vec3f(1.,.91,.73)*(.055+.56*base);
  }
  return vec3f(0.);
}
`;

export const forestPost = /* wgsl */ `
// Average coverage across the solar disc so a single needle crossing
// its centre cannot switch the whole lens flare on and off.
fn discVisibility(inv:vec2f) -> f32 {
  let p=u.sun.xy/inv;
  let centre=step(.99998,raw(p));
  if (u.light.w<=0.) { return centre; }
  let r=vec2f(max(1.,.0065*u.camera.x),0.);
  let ring=step(.99998,raw(p+r))+step(.99998,raw(p-r))
          +step(.99998,raw(p+r.yx))+step(.99998,raw(p-r.yx));
  return mix(centre,(centre+ring)*.2,u.light.w);
}
`;
