import { BASE,C,S,H,worldAt } from '../palac/plan.js';

const origin=worldAt(0,0);

// The north wing folds onto the second half of each 72 m floor strip.
// The atlas is linear RGBA (contact, fixture, skylight, stair shadow).
export const mallSurfaces=/* wgsl */`
fn mallSample(pos:vec2f,level:f32) -> vec4f {
  var q=pos+vec2f(11.,2.);
  if(q.y>=68.) {q=vec2f(q.y+126.,q.x-120.);}
  q.y+=clamp(level,0.,2.)*72.;
  return textureSampleLevel(emission,texSampler,q/vec2f(332.,216.),0.);
}
const mallAmber=vec3f(1.,.823,.656);
fn mallBounce(field:vec4f,day:f32) -> vec3f {
  return vec3f(.228,.216,.204)+day*(.11+.17*field.b)+mallAmber*field.g*.54;
}
fn mallVisitor(pos:vec3f,n:vec3f) -> vec3f {
  // Animated vertices are eye-relative. The gallery itself uses plan metres.
  let delta=pos+(frame.eye.xyz-vec3f(${origin.x},${BASE},${origin.z}));
  let u=vec2f(${C},-${S});
  let v=vec2f(-${S},-${C});
  let level=floor((delta.y+.07)/${H});
  let field=mallSample(vec2f(dot(delta.xz,u),dot(delta.xz,v)),level);
  let h=max(0.,delta.y-level*${H});
  let contact=1.-.47*field.r*exp(-h*2.8);
  let wrap=.88+.35*n.y+.16*dot(n.xz,u)-.11*dot(n.xz,v);
  return mallBounce(field,1.-frame.ambient.w)*wrap*contact*(1.-.57*field.a);
}
fn mallTile(q:vec2f,aa:f32) -> f32 {
  let d=abs(fract(q+.5)-.5);
  return (1.-smoothstep(.001,.005+aa,min(d.x,d.y)))*(1.-smoothstep(.025,.16,aa));
}
fn honeycomb(p:vec2f) -> f32 {
  let q=vec2f(abs(p.x)-2.55,p.y-5.56);
  if(abs(q.x)>1.03 || abs(q.y)>2.86) {return 0.;}
  let size=vec2f(1.47,.8487);
  let a=(fract(q/size+.5)-.5)*size;
  let b=(fract(q/size)-.5)*size;
  let uv=abs(select(b,a,dot(a,a)<dot(b,b)));
  let dist=abs(max(dot(uv,vec2f(.866,.5)),uv.y)-.42435);
  return 1.-smoothstep(.012,.036,dist);
}
fn salonBasis(d:vec3f,a:vec4f) -> vec3f {
  return vec3f(vec2f(dot(d.xz,-a.yx),dot(d.xz,vec2f(-a.x,a.y)))*a.zw,d.y);
}
fn salonCoat(p:vec3f,eye:vec3f,n:vec3f,f:f32,tint:vec3f,aa:f32) -> vec4f {
  let x=abs(p.x);
  let r=reflect(-eye,n);
  let edge=pow(1.-clamp(abs(dot(n,eye)),0.,1.),3.);
  let panel=textureSampleLevel(emission,texSampler,vec2f(select(.5,1.5,p.x>0.),216.5)/vec2f(64.,224.),0.).r;
  let row=vec2f(x-2.55,(p.y-5.65)*.32);
  let wash=exp(-.65*dot(row,row))*panel;
  let stripe=abs(fract((p.y-2.95)*.5)-.5)*2.;
  let lamp=honeycomb(p.xy+r.xy*(2.91-p.z)/max(.04,r.z))*panel*smoothstep(.04,.31,r.z);
  let chrome=pow(max(0.,r.z),8.)+.7*pow(max(0.,-r.y),9.);
  var light=.46+.22*n.z+.17*n.x+.62*wash;
  var rgb=tint;
  if(f==8.) {
    let q=p+r*(6./max(.3,abs(r.y)));
    let flare=1.-smoothstep(.035,.18,abs(q.z-3.75-.04*q.x*q.x));
    return vec4f(vec3f(.28,.29,.31)+flare*.34,.046+.18*edge+.24*flare);
  }
  if(f==6.) {return vec4f(rgb*select(.85,2.1,abs(p.z-2.93)<.06),1.);}
  if(f==5.) {
    // Reflected opposite bank of mirrors and vertical station lights.
    let hit=p+r*((sign(r.x)*3.84-p.x)/(r.x+.00001));
    let moduleX=abs(fract((hit.y-2.95)*.5)-.5)*2.;
    let rail=exp(-45.*abs(moduleX-.54))*step(.4,hit.z)*step(hit.z,2.5);
    let station=smoothstep(.42,.55,moduleX)*smoothstep(.9,1.23,hit.z);
    rgb=vec3f(.048,.057,.076)+vec3f(.18,.16,.13)*station+rail*.65+lamp*.6+edge*.09;
  } else if(f==4.) {
    let cloud=noise(p.xy*1.35)+noise(p.xy*7.)*.28;
    let seam=abs(sin(p.x*2.47+p.y*.73+cloud*5.));
    let vein=.44*exp(-seam*28.)+.13*exp(-seam*5.);
    let pedestal=vec2f(x-.31,p.y-4.58);
    let seat=vec2f(x-2.52,stripe);
    let shadow=exp(-1.3*dot(pedestal,pedestal))+exp(-2.6*dot(seat,seat));
    rgb+=vec3f(vein*(.04+cloud*cloud)+.034*cloud*cloud)+vec3f(.12,.14,.17)*lamp;
    rgb*=max(.15,1.-.86*shadow)*(.56+.78*wash+.47*edge);
  } else if(f==3.) {
    var uv=p.xz*vec2f(3.34,6.68);
    uv.x+=.5*(floor(uv.y)%2.);
    let d=abs(fract(uv)-.5);
    let bevel=smoothstep(.39,.46,max(d.x,d.y))*(1.-smoothstep(.465,.49,max(d.x,d.y)));
    rgb=rgb*light+bevel*(.08+.31*chrome+.12*hash(floor(uv)))*(.5+wash)+.43*lamp;
  } else if(f==1.) {
    let streak=pow(max(0.,cos(8.*atan2(r.x,r.y+.00001))),16.);
    rgb=rgb*(.093+.74*chrome+.39*edge+.94*streak);
  } else {
    let fleck=noise(p.yz*vec2f(15.,42.));
    rgb*=light*(.81+.21*fleck);
    if(f==2. || f>8.) {rgb+=vec3f(.065,.057,.048)*(chrome+edge)*fleck;}
    if(f==7.) {rgb+=vec3f(.1,.12,.15)*exp(-6.*abs(p.z-2.9));}
  }
  return vec4f(rgb,1.);
}

fn gallery(v:Varying,style:u32,slot:u32,base:vec4f,n:vec3f,eye:vec3f,aa:f32) -> vec4f {
  let local=v.params.xyz;
  if(style>=15u) {
    let info=bones[slot];
    return salonCoat(salonBasis(local-info[0].xyz,info[1]),normalize(salonBasis(eye,info[1])),
      normalize(salonBasis(n,info[1])),round(v.uv.x),base.rgb,aa);
  }
  let p=vec2f(local.x,-local.z);
  let level=floor((local.y+.07)/5.2);
  let h=local.y-level*5.2;
  let fieldAt=mallSample(p,level);
  let day=1.-frame.ambient.w;
  let edge=1.-.47*fieldAt.r*exp(-max(0.,h)*2.8);
  let gloss=pow(1.-clamp(abs(dot(n,eye)),0.,1.),3.);
  let ray=reflect(-eye,n);
  let amber=mallAmber;
  let bounce=mallBounce(fieldAt,day);
  let side=.86+.105*n.y+.055*n.x+.04*n.z;
  var rgb=base.rgb;
  if(style==11u) {
    let q=p/vec2f(1.25,1.);
    let stone=.83+.12*hash(floor(q))+.102*noise(p*2.7)+.065*noise(p*23.);
    let light=vec3f(.151,.128,.116)+day*(.076+.175*fieldAt.b)+amber*.34*fieldAt.g;
    let hit=p+vec2f(ray.x,-ray.z)*(4.7/max(.055,ray.y));
    let reflected=mallSample(hit,level).g;
    let sheen=amber*(.12+.55*reflected*reflected)*(.19+.26*gloss);
    let contact=(1.-.84*fieldAt.r)*(1.-.91*fieldAt.a);
    rgb=(rgb*stone*light*contact+sheen*(.24+.76*contact))*(1.-.31*mallTile(q,aa));
  } else if(style==12u) {
    let rail=exp(-20.*abs(ray.y-.36));
    return vec4f(rgb*.18+amber*(.16+.42*rail),.064+.36*gloss+.07*rail);
  } else if(style==10u) {
    let coat=round(v.uv.x);
    let axis=select(p.x,p.y,abs(n.x)>.65);
    let uv=vec2f(axis,h);
    if(coat==1. || coat==5.) {
      rgb*=.68+.46*noise(uv*vec2f(49.,2.1)+.46*noise(uv*4.));
    }
    if(coat==2. || coat==3.) {
      let strip=exp(-16.*abs(ray.y-.38));
      rgb*=.58+.74*strip+.11*noise(uv*vec2f(3.,260.));
    }
    let ceiling=1.-smoothstep(-.8,-.4,n.y);
    rgb*=bounce*edge*side*(1.-.19*ceiling);
    rgb+=amber*(.022*gloss+.008*fieldAt.g);
  } else {
    // Printed labels, packaging and signs have a separate sRGB atlas.
    rgb*=mix(bounce*edge*side,vec3f(.84),smoothstep(2.98,3.54,h));
  }
  return vec4f(rgb,base.a);
}
`;
