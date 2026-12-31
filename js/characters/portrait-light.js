import { denimShader, hemBandShader } from '../webgpu/denim.js';
import { portraitGarmentShader } from '../webgpu/garments.js';

// Both passes use the same deformation and atlas, including the cutouts in
// the eyebrows and hair. No changes to the city's materials or skeletons.
export const portraitLight = /* wgsl */ `
struct View {
  mvp:mat4x4f, model:mat4x4f, tile:vec4f, tint:vec4f, glow:vec4f,
  shadow:mat4x4f, camera:vec4f, lamp:vec4f, age:vec4f
}
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> bones:array<mat4x4f>;
@group(0) @binding(2) var picture:texture_2d<f32>;
@group(0) @binding(3) var linearSampler:sampler;
@group(0) @binding(4) var surface:texture_2d<f32>;
@group(0) @binding(5) var depth:texture_depth_2d;
@group(0) @binding(6) var shadowSampler:sampler_comparison;
@group(0) @binding(7) var<storage,read> guides:array<vec4f>;

struct Vertex { position:vec4f, normal:vec4f, uv:vec2f }
struct Item { glow:vec4f }
struct Lighting { eye:vec4f, ambient:vec4f, bounce:vec4f }
var<private> frame:Lighting;
${portraitGarmentShader}
${hemBandShader}
${denimShader}
struct Portrait {
  @builtin(position) clip:vec4f,
  @location(0) normal:vec3f,
  @location(1) uv:vec2f,
  @location(2) color:vec3f,
  @location(3) bind:vec4f,
  @location(4) position:vec3f,
  @location(5) localUv:vec2f,
  @location(6) fibre:vec2f,
}
@vertex fn pose(@location(0) p:vec4f, @location(1) n:vec4f, @location(2) color:vec4f,
  @location(3) uv:vec2f, @location(4) fibre:vec2f, @location(5) j:vec4u, @location(6) w:vec4f,
  @builtin(vertex_index) vertex:u32, @builtin(instance_index) strand:u32) -> Portrait {
  var skin = bones[0];
  if (any(w>vec4f(0.))) { skin = bones[j.x]*w.x + bones[j.y]*w.y + bones[j.z]*w.z + bones[j.w]*w.w; }
  var out:Portrait;
  var pos = p.xyz;
  if (view.glow.w < 0.) { pos = garmentPoint(Vertex(p,n,uv),Item(view.glow)); }
  var norm = n.xyz;
  var tone = 1.;
  if (strand>0u) {
    // Follow the existing lock from root to tip. Jitter remains coherent
    // along the hair, across different camera angles and on re-opening.
    let guide = guides[vertex];
    let axis = guide.xyz / max(.00001,length(guide.xyz));
    let up = normalize(norm-axis*.36*fibre.x);
    let seed = fract(vec3f(3.21,17.13,5.07)*guide.w+f32(strand)*vec3f(.681,.382,.734));
    let s = fibre.y;
    let spread = (f32(strand)-5.+seed.x-.5)*.25;
    let bend = sin(4.*s+6.28*seed.y)*(.00024+.00045*s);
    let start = smoothstep(.0,.24,s);
    let lift = .00026+seed.z*(.00045+.0028*s)-.0021*(1.-start)*seed.y;
    let radius = (.000088+.00007*seed.x)*(1.-.75*s*s)*(.55+.45*start);
    let offset = spread*(length(guide.xyz)*1.5+.0013)*(.58+.42*start)+bend;
    pos += axis*(offset+radius*fibre.x)+up*lift-guide.xyz*fibre.x;
    norm = up+axis*(seed.x-.5)*.58;
    tone = .65+seed.y*.82;
  }
  let world = view.model * skin * vec4f(pos,1);
  out.bind = p;
  out.clip = select(view.mvp * world,view.shadow * world,view.camera.w < 0.);
  out.normal = (view.model * skin * vec4f(norm,0)).xyz;
  out.position = world.xyz;
  out.uv = view.tile.xy + uv * view.tile.zw;
  out.localUv = uv;
  out.fibre = select(fibre,vec2f(0.,2.+fibre.y),strand>0u);
  out.color = tone*view.tint.rgb * select(vec3f(1.),color.rgb,color.a>0);
  return out;
}

@fragment fn castDepth(v:Portrait) {
  let a = textureSample(picture,linearSampler,v.uv).a;
  if ((view.age.y==0. && a < .47) || abs(v.fibre.x) > .71 || (v.fibre.y<0. && v.fibre.y>-.36)) { discard; }
}

// Sample a disk on the key light. Bias the receiver along its normal and
// scale both the radius and bias with the size of the portrait.
fn visible(p:vec3f, n:vec3f) -> f32 {
  let q = view.shadow * vec4f(p + n*view.lamp.w*.42,1.);
  let uv = q.xy * vec2f(.5,-.5)+.5;
  var sum = 0.;
  var d = vec2f(.001,0.);
  for (var i=0; i<12; i++) {
    sum += textureSampleCompareLevel(depth,shadowSampler,uv+d*sqrt(f32(i)),q.z-view.lamp.w*.08);
    d = mat2x2f(-.7374,.6755,-.6755,-.7374)*d;
  }
  return sum/12.;
}

struct Colour { @location(0) rgb:vec4f, @builtin(sample_mask) mask:u32 }
// Coordinates on the shared 2048 x 1024 HG face atlas. Small ridges on
// one side soften the folds as they taper into the surrounding skin.
fn crease(d:f32) -> f32 {
  return exp(-d*d*.40)-.42*exp(-.30*(d-2.4)*(d-2.4));
}
fn folds(uv:vec2f) -> f32 {
  let x=abs(uv.x*2048.-1536.);
  let y=uv.y*1024.;
  let brow=y+.00055*x*x+1.6*sin(.073*x);
  let lines=(1.-smoothstep(42.,139.,x))*(.62*crease(brow-228.)+.8*crease(brow-251.)+crease(brow-272.));
  let corner=y-366.;
  let outer=x-133.;
  let eyes=smoothstep(0.,19.,outer)*(1.-smoothstep(21.,63.,outer))*
    (crease(corner+.3*outer)+crease(corner-5.-.06*outer)+crease(corner-10.-.39*outer));
  let under=(1.-smoothstep(11.,52.,abs(x-95.)))*crease(y-396.+.009*(x-90.)*(x-90.));
  let smile=smoothstep(448.,478.,y)*(1.-smoothstep(514.,560.,y))*
    crease(.62*(x-57.-.54*(y-454.)+.002*(y-480.)*(y-480.)));
  return lines+eyes+under+smile;
}

@fragment fn shade(v:Portrait) -> Colour {
  let uv = v.localUv;
  let hg = view.glow.x > .5;
  let frank = view.glow.x > 1.5;
  let isHair = hg && v.bind.w > 1.5;
  let uniformBody = view.age.y>0.;
  let isEye = !uniformBody && hg && abs(v.bind.w-1.)<.1 && uv.x >= .375 && uv.x < .5 && uv.y < .25;
  let isSkin = hg && abs(v.bind.w-1.)<.1 && (uniformBody || uv.x > .5 || uv.x < .375);
  let centre = vec2f(.4375,.125);
  let irisScale = select(1.,1.09,frank);
  let irisUV = (uv-centre)*vec2f(2.,1.)*irisScale;
  let tex = textureSample(picture,linearSampler,
    select(v.uv,view.tile.xy+(centre+(uv-centre)*.985*irisScale)*view.tile.zw,isEye));
  let faceUV = vec2f(uv.x*2.-1.,uv.y*view.glow.y);
  let pores = textureSample(surface,linearSampler,faceUV).rgb;
  let dx = dpdx(v.position);
  let dy = dpdy(v.position);
  let du = dpdx(faceUV);
  let dv = dpdy(faceUV);
  let E = normalize(view.camera.xyz-v.position);
  let L = view.lamp.xyz;
  let H = normalize(E+L);
  var N = normalize(v.normal);
  let shadow = visible(v.position,N);
  let detail = !uniformBody && isSkin && uv.x > .5 && faceUV.y < 1. && view.glow.y > 0.;
  if (detail) {
    // Surface gradients keep mirrored UV islands and posed heads consistent.
    let a = cross(dy,N);
    let b = cross(N,dx);
    let t = a*du.x+b*dv.x;
    let u = a*du.y+b*dv.y;
    let scale = sign(dot(dx,a))*inverseSqrt(max(1.e-19,max(dot(t,t),dot(u,u))));
    let bump = clamp(2.*pores.xy-1.,vec2f(-.58),vec2f(.58));
    N = normalize(N+scale*(t*bump.x-u*bump.y)*.86);
  }
  let nl = dot(N,L);
  let spec = max(0.,dot(N,H));
  let edge = pow(1.-clamp(dot(N,E),0.,1.),3.);
  let sky = .5+.5*N.y;
  let back = pow(max(0.,dot(N,normalize(vec3f(.8,.46,.54)))),2.);
  let fill = mix(vec3f(.265,.185,.16),vec3f(.455,.515,.61),sky);
  let direct = vec3f(1.38,1.235,1.13);
  let rim = vec3f(.61,.74,.96)*back;
  let lit = fill + direct*max(nl,0.)*shadow + rim*.65;
  var base = tex.rgb*v.color;
  if (view.glow.w < 0.) { base = garmentColour(v.bind,Item(view.glow),base); }
  if (uniformBody) {
    // The wearer's atlas has other clothes in these cells. Only the
    // trousers and shorts use indigo, leaving cotton and trainers separate.
    let swatch = view.tile.xy + vec2f(522./2048.,416./1024.)*view.tile.zw;
    let skin = textureSampleLevel(picture,linearSampler,swatch,0.).rgb;
    var fabric = select(vec3f(.92,.925,.93),vec3f(.58,.61,.65),v.bind.w < -1.5);
    if (abs(v.bind.w+1.)<.5) {
      // Work in a standard bind pose so pockets and stitches stay attached
      // while rotating or changing the height and weight of the wearer.
      let scale = .92/view.age.z;
      let p = v.bind.xyz*scale;
      let aa = max(.0001,.55*max(length(dx),length(dy))*scale);
      let rise = p.y-select(.073,.632,view.age.y>1.5);
      let indigo = vec3f(.038,.104,.213);
      // A fixed width would draw a loop across a wide thigh or calf.
      // Keep the side seam on the outer face of each leg.
      let width = select(.266,.246,view.age.y>1.5);
      fabric = summerDenim(p,vec4f(.92,1.45,width,0.),indigo,0.,rise,1.008,aa,.75);
      let side = smoothstep(.115,.17,abs(p.x));
      let stitch = hemBand(p.z-.02,.0015,aa)*side;
      fabric = mix(fabric,vec3f(.56,.35,.15),stitch*(.32+.12*sin(660.*p.y)));
    }
    base = select(fabric,skin,isSkin)*v.color;
  }
  var rgb = base*lit + (.008*pow(spec,12.)*shadow+.021*edge)*v.color;
  var coverage = select(tex.a,1.,uniformBody)*view.tint.a;
  if (isSkin) {
    if (uv.x>.5 && view.age.x!=0.) {
      let age=view.age.x;
      let fade=smoothstep(0.,.50,age);
      let tint=vec3f(dot(base,vec3f(.30,.59,.11)));
      base=mix(base,tint,.16*age);
      base*=1.-.41*fade*folds(uv);
    }
    let diffusion = vec3f(.45,.245,.18);
    let wrap = max((nl+diffusion)/(1.+diffusion),vec3f(0.));
    let transmit = mix(vec3f(.17,.067,.042),vec3f(1.),shadow);
    let cavity = select(.72,pores.b,detail);
    let lobe = .033*pow(spec,18.)+.088*pow(spec,94.);
    let sheen = lobe*shadow*(.34+.8*cavity)+(.035+.12*edge)*back;
    rgb = base*(fill+direct*wrap*transmit+rim*.76) + v.color*sheen;
  } else if (isEye) {
    // The exported iris has a concave centre. Reconstruct the cornea's
    // convex outer surface for reflections, using the original iris UVs.
    let pupil = length(irisUV);
    let cornea = normalize((view.model*vec4f(irisUV*vec2f(-20.,-20.),-1.,0.)).xyz);
    let wet = pow(max(dot(cornea,H),0.),720.)*.68;
    let reflection = max(0.,dot(cornea,normalize(E+vec3f(.32,.23,0.))));
    let glint = .49*pow(reflection,780.)+.026*pow(reflection,70.);
    let limbus = (1.-smoothstep(.0,.006,abs(pupil-.025)))*.55;
    let lid = .52+.48*smoothstep(-.018,.006,irisUV.y);
    let tint = mix(vec3f(.72,.67,.61),vec3f(.95,.86,.82),smoothstep(.022,.028,pupil));
    rgb = base*tint*lid*(1.-limbus)*(fill*.69+direct*(.20+.34*shadow))
        + vec3f(.96,.98,1.)*(wet*(.64+.36*shadow)+glint);
  } else if (isHair) {
    let strand = abs(v.fibre.x);
    let pigment = textureSampleLevel(picture,linearSampler,view.tile.xy+vec2f(.404,.853)*view.tile.zw,0.).rgb;
    if (uv.x>.5) {
      var blend = select(1.,smoothstep(0.,.9,-v.fibre.y),view.glow.z>.5);
      if (frank && view.glow.z>.5) {
        // Break up the close fade with short fibres anchored to the scalp.
        // Stable in UV space while rotating the portrait or moving the light.
        let px = uv*vec2f(2048.,1024.);
        let comb = px.x+sin(11.*uv.x)*px.y*.29;
        let cell = vec2f(floor(comb*1.7),floor(px.y*.36));
        let grain = fract(52.982*fract(dot(cell,vec2f(.06711,.005837))));
        let shortHair = .5+.5*cos(comb*5.2+.65*sin(px.y*.4));
        let side = smoothstep(.032,.076,abs(v.bind.x));
        let root = -v.fibre.y-.09+(grain-.5)*.38+(shortHair-.5)*.23;
        blend = smoothstep(.01,.87,root);
        coverage *= clamp(blend*(1.-side*.18)+.22*grain-.06,0.,1.);
        coverage *= 1.-.26*side*(1.-shortHair)*grain;
      }
      base = mix(tex.rgb*.8,pigment,.38+.62*blend)*v.color;
      if (!frank) { coverage *= .25+.75*blend; }
    }
    var gloss = pow(spec,22.);
    if (v.fibre.y > 1.5) {
      gloss *= 1.25;
      coverage *= .32+.68*smoothstep(2.,2.18,v.fibre.y);
    } else if (v.fibre.y > 0.) {
      // The near mesh has tapered ribbons. Break up broad flat locks with
      // fine highlights along the comb direction and feather their edges.
      let silk = .5+.5*cos(31.*strand+1.6*v.fibre.y);
      let root = smoothstep(.001,.21,v.fibre.y);
      coverage *= (1.-smoothstep(.42,1.,strand))*(.45+.55*root)*(.69+.31*silk);
      base *= (.73+.37*silk)*(.79+.21*root);
      gloss *= .31+.69*silk;
    }
    let pigmentLight = dot(pigment,vec3f(.21,.72,.07));
    let reflectance = 1.-.44*smoothstep(.18,.65,pigmentLight);
    rgb = base*reflectance*(lit+rim*.68) + v.color*(.032*gloss*shadow+.042*back);
  }
  if (coverage < .035) { discard; }
  // Shoulder compression protects pale skin and the highlights in grey hair.
  let excess = max(rgb-.67,vec3f(0.));
  let mapped = min(rgb,vec3f(.67))+excess/(1.+excess*3.);
  // Covered MSAA samples must be opaque. Using coverage for both alpha
  // and the sample count produces pale fringes against the UI backdrop.
  let samples = u32(round(clamp(coverage,0.,1.)*4.));
  return Colour(vec4f(pow(max(mapped,vec3f(0.)),vec3f(1./2.2)),1.),(1u<<samples)-1u);
}`;
