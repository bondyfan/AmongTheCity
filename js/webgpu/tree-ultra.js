// Include crownBreadth, the asymmetric spread and the tip flex in every
// view's culling box. No per-frame recomputation for individual trees.
export function growthBounds(g) {
  g.computeBoundingBox();
  const {min,max}=g.boundingBox;
  for (const axis of ['x','z']) {
    min[axis]=Math.min(0,min[axis])*1.2-.1;
    max[axis]=Math.max(0,max[axis])*1.2+.1;
  }
  min.y-=.066;
  max.y+=.066;
}

// The instance colour carries the taxon, even for the leaf-tip batch.
export const ultraTreeShader = /* wgsl */ `
fn treeTaxon(item:Item) -> u32 {
  let tag=vec2u(round(item.color.rb*255.)) & vec2u(3u);
  return tag.x*4u+tag.y;
}

// Preserve surveyed heights. Within a stand, vigorous trees close the
// canopy and smaller neighbours keep a narrower juvenile crown. Matrix
// orientation decorrelates adjacent crowns even in a single-species stand.
fn crownBreadth(item:Item) -> f32 {
  let m=item.model;
  let world=m[3].xz+frame.eye.xz-select(vec2f(0.),frame.shift.xz,item.flags.y<0.);
  let site=sin(dot(world,vec2f(.089,.053)))+sin(dot(world,vec2f(-.035,.119)));
  let variation=fract(3.21*m[0].x+2.01*m[0].z);
  let mature=smoothstep(1.7,6.3,m[1].y);
  let minimum=select(.72,.96,treeTaxon(item)==6u);
  return clamp(.82+.128*mature+.077*site+.17*(variation-.43),minimum,1.08);
}
// Same lean for the detailed scaffold, the distant stem and its atlas.
// The ground contact stays fixed, including in shadows and reflections.
fn leaderLean(item:Item) -> vec2f {
  let seed=item.model[0].xz;
  return .086*sin(seed*vec2f(2.07,1.76)+seed.yx);
}
fn grownPoint(p:vec3f,item:Item) -> vec3f {
  let radial=length(p.xz);
  let spread=crownBreadth(item);
  let yaw=item.model[0].z;
  let limb=smoothstep(.12,.56,radial)*smoothstep(-1.11,-.74,p.y);
  let skew=.12*limb*sin(4.5*p.y+yaw);
  let scale=mix(1.,spread,limb);
  let spruce=treeTaxon(item)==6u;
  var offset=p.xz*vec2f(scale+skew,scale-skew);
  if (spruce) {
    offset*=1.+.56*smoothstep(0.,.79,p.y)*smoothstep(.033,.15,radial);
  }
  offset+=leaderLean(item)*smoothstep(-1.14,-.25,p.y);
  // Small lateral flex, shared by colour, sun shadows and reflections.
  // 133 cycles per 512 s tree clock. The wind switch zeroes the direction.
  let phase=frame.wind.x*1.6321556+yaw*2.7;
  offset+=limb*.009*frame.wind.zw*sin(phase+p.y*2.+p.x)*frame.wind.y;
  let limit=select(1.394,1.71,spruce);
  offset*=min(1.,limit/max(.001,length(offset)));
  return vec3f(offset.x,p.y+.065*limb*sin(yaw+p.z*4.4+p.x*2.5),offset.y);
}

fn farBark(item:Item,stem:f32) -> vec3f {
  let sp=treeTaxon(item);
  let grey=vec3f(.19,.155,.119);
  let rust=mix(vec3f(.143,.12,.099),vec3f(.313,.185,.116),stem);
  let paper=mix(grey,vec3f(.69,.67,.59),stem);
  let tone=select(select(grey,rust,sp==7u),paper,sp==5u);
  return tone*(.8+.4*fract(dot(item.model[0].xz,vec2f(1.47,3.83))));
}

// A species tag steals low bits from red and blue. Drive foliage value
// from green so that even a dark crown can turn russet or gold. Keep the
// phase fixed in the instance, including through atlas and view changes.
fn deciduous(c:vec3f,gold:f32) -> vec3f {
  let fresh=vec3f(.72*c.g+.23*c.r,1.52*c.g,.54*c.b+.052*c.g);
  let autumn=c.g*mix(vec3f(2.07,.53,.065),vec3f(2.68,1.62,.16),gold);
  return mix(mix(c,fresh,frame.season.y),autumn,frame.season.z);
}
fn treePigment(item:Item) -> vec3f {
  let sp=treeTaxon(item);
  let gold=fract(item.model[0].x*1.485+item.model[0].z*.56);
  if (sp==15u) { return item.color.rgb; }
  if (sp==6u || sp==7u) {
    if (frame.wood.w==0.) { return item.color.rgb; }
    // The stand lightness offset can drive all three linear channels
    // almost to zero on spruce. Preserve a shaded needle reflectance.
    let needles=max(item.color.rgb,vec3f(.041,.087,.028));
    return needles*mix(vec3f(.99,1.06,1.02),vec3f(1.47,1.22,.74),gold);
  }
  let lush=mix(vec3f(.97,1.03,.96),vec3f(1.32,1.12,.73),gold);
  return deciduous(item.color.rgb*select(vec3f(1.),lush,frame.wood.w>0.),gold);
}

struct Bark { base:vec3f, normal:vec3f }
// A continuous unwrap carries metres along the bole even far from the
// world origin. Broken vertical plates, fissures in their edges and
// individual horizontal birch lenticels are filtered by pixel footprint.
fn treeBark(item:Item,st:vec2f,base:vec3f,n:vec3f,pixel:f32) -> Bark {
  let sp=treeTaxon(item);
  let seed=item.model[0].xz;
  let girth=length(item.model[0].xyz)*select(.417,.509,sp==10u || sp==6u);
  let uv=vec2f((st.x-2.)*girth,st.y*length(item.model[1].xyz));
  let patchTone=noise(uv*vec2f(4.2,2.1)+seed);
  let ripple=noise(uv*vec2f(13.,6.)+seed);
  let q=uv+vec2f(.061*patchTone+.019*ripple,.051*ripple)+seed;
  let scales=sp==6u || sp==7u;
  let grain=q*vec2f(select(25.,17.,scales),select(4.,8.,scales));
  let coarse=noise(grain);
  let medium=noise(grain*2.7);
  let fine=1.-smoothstep(.004,.028,pixel);
  let fleck=mix(.5,noise(q*vec2f(147.,89.)),fine);
  let relief=coarse*.56+medium*.31+fleck*.13;
  let split=smoothstep(.28,.53,relief);
  var albedo=base*(.34+split*.64+.74*(fleck-.5)+.52*medium);
  if (sp==7u) {
    let grey=dot(albedo,vec3f(.33,.51,.16));
    albedo=mix(albedo,vec3f(grey),.14+.35*patchTone);
  }
  var slope=(noise(grain+vec2f(.38,0.))-coarse)*1.6+(medium-.5)*.49;
  if (sp==5u) {
    let line=noise(q*vec2f(11.,155.));
    let scars=smoothstep(.7,.82,line*.68+patchTone*.19+fleck*.13)*fine;
    let pale=smoothstep(.46,1.54,uv.y+1.6*(ripple-.5)+.74*(coarse-.5));
    let paper=vec3f(.76,.745,.68)*(.59+.45*patchTone+.19*fleck);
    albedo=mix(albedo*.44,paper*(1.-scars*.92),pale);
    slope*=1.-.81*pale;
  }
  let moss=smoothstep(.48,.73,patchTone*.51+ripple*.29+fleck*.2-.13*n.x)
    *(1.-smoothstep(.09,1.56,uv.y));
  albedo=mix(albedo,vec3f(.115,.145,.041)*(.51+medium),moss*.87);
  let across=vec3f(n.z,0.,-n.x);
  let detail=1.-smoothstep(.023,.073,pixel);
  return Bark(max(albedo,base*.09),normalize(n+detail*across*slope));
}

// Use the widest plane of the actual triangle for the fine cutouts.
// One fixed projection stretches into stripes on nearly parallel boughs.
fn crownPattern(p:vec3f,face:vec3f) -> vec2f {
  let q=select(select(p.xy,p.zy,face.x>face.z),p.xz,face.y>max(face.x,face.z));
  return mat2x2f(.87,.49,-.49,.87)*q;
}

// Unequal paired shoots, a narrow exposed spine and a sawtooth fringe.
// Both the depth and colour passes use the same cutout.
fn spruceTips(q:vec2f) -> f32 {
  let t=-q.x-2.;
  let s=abs(q.y);
  let whorl=t*21.+q.y*.61-3.1*s+1.25*s*s;
  let phase=whorl+.23*sin(whorl*1.72+q.y*2.7)+.095*sin(q.y*13.+t*19.);
  let stem=abs(fract(phase)-.5);
  let bud=hash(vec2f(floor(phase),sign(q.y)));
  let feather=abs(fract(s*8.-stem*1.9+bud)-.5);
  let lengthMask=.55+.47*bud-s-.28*feather;
  let widthMask=1.-1.55*stem-.54*s-.51*feather;
  return max(.74-7.*s,min(lengthMask,widthMask));
}
`;
