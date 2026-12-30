import { peopleShader } from './people.js';
import { streetFabricShader } from './street-fabric.js';
import { responseFabric } from './response-fabric.js';

// Close HG hair. Reuse the same pigment as the tapered locks, including
// the temporary atlas tile while the full texture is streaming.
const rootColour = /* wgsl */ `
  if (p.w>2.5 && p.w<4.5) {
    let source=vec2f(26500.,55900.)/65535.;
    var uv=source*item.uv.xy+item.uv.zw+source.yx*item.more.xy;
    if (item.more.z>0.) { uv.y=1.-uv.y; }
    let dye=textureSampleLevel(albedo,texSampler,uv,0.).rgb;
    let detail=1.-smoothstep(2.,6.,length(item.model[3].xyz));
    let side=smoothstep(.038,.078,abs(p.x));
    let comb=mix(p.x,p.z*sign(p.x),side)+.002*sin(67.*p.y+31.*p.x);
    let cell=floor(vec2f(comb*720.,(p.y+.24*p.z)*280.));
    let strand=fract(52.982*fract(dot(cell,vec2f(.06711,.005837))))-.5;
    let fade=smoothstep(.035,1.,p.w-3.+.16*detail*strand);
    let roots=dye*(.82+.32*detail*strand);
    return mix(base,roots,.055+.94*fade);
  }
`;

// Same bind-space measurements and dyes as characters/fabric.js.
export const GARMENT = 27;
export const HELD_WEAPON = 28;
function garmentSource(street) {
  return /* wgsl */ `
const GARMENT = ${GARMENT}.;
const HELD_WEAPON = ${HELD_WEAPON}.;
${peopleShader}
${street ? streetFabricShader : ''}
${street ? responseFabric : ''}
fn garmentPoint(v: Vertex, item: Item) -> vec3f {
  let p = v.position.xyz;
  let slot = u32(-item.glow.w);
  let data = bones[slot];
  ${street ? 'if (data[1].x == -2.) { return streetPoint(v,data[0],data[2],data[3].w,data[1].z); }' : ''}
  if (v.position.w >= .5) {
    if (data[1].w>0.) { return facePoint(v,slot); }
    return p;
  }
  let cut = data[0];
  let style = data[1];
  let sleeve = abs(p.x);
  let waist = cut.x + .045;
  var loft = 0.;
  if (p.y > waist && p.y < cut.y && sleeve < cut.w - .018) {
    if (style.z > 0.) {
      loft = select(.009, .022 + .008*cos(p.y*68.), style.z > 200.) * smoothstep(0., .04, p.y-waist);
    } else if (style.x > 0. && sleeve > cut.z + .09) { loft = -.004; }
  }
  if (sleeve < .31 && p.y < waist && p.y > .12) {
    if (style.y == 16.) { loft = .011; }
    if (style.y == 64. && p.y < cut.x*.69) { loft = -.013; }
  }
  if (style.w>0. && style.z==0.) {
    let panel=1.-smoothstep(.14,.20,sleeve);
    let bunch=smoothstep(.02,.08,p.y-cut.x)*(1.-smoothstep(.13,.31,p.y-cut.x));
    loft+=panel*bunch*data[2].w*(.005+.004*sin(76.*p.y+12.*p.x));
  }
  return p + v.normal.xyz*loft;
}

fn garmentColour(p: vec4f, item: Item, base: vec3f) -> vec3f {
  ${street ? rootColour : ''}
  if (p.w > 1.) { return base; }
  let slot = u32(-item.glow.w);
  let data = bones[slot];
  let cut = data[0];
  let style = data[1];
  if (p.w>=.5 && (style.x!= -2. || data[2].x<20.)) { return base; }
  if (all(style.xyz==vec3f(0.))) { return base; }
  let dyes = bones[slot+1u];
  ${street ? 'if (style.x == -3.) { return uniformDye(p.xyz,cut,style.y>0.,base,length(item.model[3].xyz)); }' : ''}
  ${street ? `if (style.x == -2.) {
    var pigment=base;
    // The fitted atlas omits areas covered by the original jersey and shorts.
    // Extend the wearer's skin over both gaps, including the distant atlas.
    let panel=p.w< -4.5 && p.w> -11.5;
    let hem=data[2].w==32. && p.y>cut.x*.68 && p.y<cut.x*1.04;
    let waist=style.z>=51. && abs(p.x)<.21 && p.y>cut.x && p.y<cut.x+.55*(cut.y-cut.x);
    if (panel && (hem || waist)) {
      let source=vec2f(522.,416.)/vec2f(2048.,1024.);
      var uv=source*item.uv.xy+item.uv.zw+source.yx*item.more.xy;
      if (item.more.z>0.) { uv.y=1.-uv.y; }
      let swatch=textureSampleLevel(albedo,texSampler,uv,0.).rgb;
      pigment=mix(base,swatch,smoothstep(.68,.785,p.y/cut.x));
      if (waist) {
        let navel=length(vec2f(p.x*1.6,p.y-cut.x-.323*(cut.y-cut.x)));
        let front=1.-smoothstep(-.075,-.02,p.z);
        pigment*=1.-.26*front*(1.-smoothstep(.002,.009,navel));
      }
    }
    return streetSample(p,data[2],pigment,cut,dyes,style.y,data[3],length(item.model[3].xyz),style.z);
  }` : ''}
  if (style.x < 0.) {
    if (p.w < -.5) { return base; }
    // HG's garment mask excludes skin and hair. Preserve the texture's
    // light and dark accents, shoes and the original shading in the folds.
    let light = dot(base,vec3f(.28,.57,.15));
    let strength = .88*smoothstep(.115,.19,p.y)*(1.-smoothstep(.48,.93,light));
    return mix(base,light*dyes[0].rgb,strength);
  }
  let x = abs(p.x);
  let y = (p.y-cut.x)/(cut.y-cut.x);
  let h = p.y/cut.x;
  let sleeve = (x-cut.z)/(cut.w-cut.z);
  let fold = .76+.33*sqrt(dot(base,vec3f(.3,.55,.15)));
  var dye = base;
  // HG marks the neck and hands as skin, so its original shirt seam can
  // carry the print colour right up to the collar without dyeing the skin.
  let shirtSeam = style.x>=5. && dyes[0].w>0. && p.w>-.5 && y<1.18;
  if (y>.065 && sleeve<.94 && (shirtSeam || (y<1. && (y<.88 || x>.064 || p.z < -.064)))) {
    if (style.x>0.) {
      dye = dyes[0].rgb;
      if (style.x>=5.) {
        // The collection prints follow bind coordinates through a pose.
        // Keep a plain back, contrast trim and a second ink for the chest.
        let ivory=vec3f(.94,.84,.64);
        let mint=vec3f(.14,.66,.59);
        let chest=y-.55;
        if (sleeve>.23 || y<.11 || y>.91) {
          dye*=.38;
        } else if (p.z<0. && x<.157) {
          if (style.x==5.) {
            let ridge=chest+1.62*x-.13;
            if (abs(ridge)<.046) { dye=ivory; }
            if (abs(ridge+.1)<.022) { dye=mint; }
          } else if (style.x==6.) {
            let radius=length(vec2f(p.x,chest*.48));
            if (radius<.087) { dye=select(mint,ivory,chest>.012); }
            if (abs(radius-.108)<.005) { dye=ivory; }
          } else if (style.x==7.) {
            let diamonds=abs(fract(vec2f(p.x*11.+chest*5.,p.x*11.-chest*5.))-.5);
            if (abs(chest)<.16 && min(diamonds.x,diamonds.y)<.055) { dye=ivory; }
            if (abs(chest)<.16 && max(diamonds.x,diamonds.y)<.1) { dye=mint; }
          } else {
            let wave=chest+.055*sin(28.*p.x);
            if (abs(wave)<.041) { dye=ivory; }
            if (abs(wave+.102)<.028) { dye=mint; }
          }
        }
      }
      if (style.x==1. && (sleeve>.25 || y<.10)) { dye=vec3f(.14,.20,.27); }
      if (style.x==2. && fract(y*10.)<.47) { dye=vec3f(.87,.86,.75); }
      if (style.x==4.) {
        if (sleeve>-.1 || abs(y-.75)<.023) { dye=vec3f(.105,.014,.025); }
        let uv=vec2f(-p.x,(y-.53)*.48);
        let q=abs(uv+vec2f(.04,0.));
        let zero=max(q.x/.028,q.y/.058)<1. && max(q.x/.018,q.y/.047)>1.;
        let seven=abs(uv.x-.04)<.032 && q.y<.058 && (uv.y>.046 || abs(uv.x-.04-.41*uv.y)<.007);
        if (p.z<0. && (zero || seven)) { dye=vec3f(.95,.83,.62); }
      }
      if (sleeve>.31) { dye=dyes[3].rgb; }
    }
    let padded = style.z>200.;
    let gap = select(.032+.054*y,.003,padded);
    if (style.z>0. && (p.z>0. || x>gap)) {
      dye = dyes[1].rgb;
      if (padded) {
        let rib=cos(p.y*68.);
        dye*=.91+.14*rib-.32*smoothstep(.89,1.,-rib);
      } else if (y>.71-.42*x) { dye=vec3f(.022,.052,.064); }
      if (sleeve>.82 || y<.12 || (p.z<0. && x<gap+.012)) { dye*=.32; }
      if (p.z<0. && x<gap+.004) { dye=vec3f(.56,.52,.45); }
      if (p.z<0. && x>.094 && x<.171 && abs(y-.10-x*1.25)<.014) { dye*=.17; }
    } else if (style.x==0.) { return base; }
  } else if (x<.31 && y<=.065 && h>.139 && style.y>0.) {
    dye = dyes[2].rgb;
    if (style.y==8.) {
      dye*=.92+.19*cos(p.x*39.+2.);
      if (abs(x-.182)<.003 || abs(h-.18)<.006) { dye=vec3f(.42,.28,.13); }
    }
    if (style.y==16. && x>.128 && h>.58 && h<.79) { dye*=select(1.22,.51,h>.74); }
    if (style.y==32. && x>.157 && abs(p.z-.015)<.024 && abs(p.z-.015)>.006) { dye=vec3f(.86,.81,.74); }
    if (style.y==33.) {
      if (h<.23 || h>.97) { dye*=.56; }
      if (abs(h-.248)<.009 || abs(h-.274)<.004) { dye=vec3f(.14,.66,.59); }
    }
    if (style.y==64.) {
      if (h<.71) { dye*=.57; }
      if (h<.68) { dye=dyes[3].rgb; }
    }
    if (h>1.015) { dye*=.42; }
  } else { return base; }
  return dye*fold;
}
`;
}

export const garmentShader = garmentSource(true);
// The creator has a smaller Item struct and no random pedestrian outfits.
export const portraitGarmentShader = garmentSource(false);

export const garmentVertexShader = /* wgsl */ `
// Same bind-space motion and shading inputs as the world vertex path.
// The crowd never needs road, vehicle, building or vegetation attributes.
@vertex fn garmentVertex(v:Vertex) -> Varying {
  let item = items[v.index];
  let mat = pose(v);
  let p = mat * vec4f(garmentPoint(v,item),1.);
  var out: Varying;
  out.clip = project(frame.view * p);
  out.clip.z = surfaceDepth(out.clip,item.flags.z);
  out.position = p.xyz;
  let m = mat3x3f(mat[0].xyz,mat[1].xyz,mat[2].xyz);
  let squared = vec3f(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
  out.normal = normalize(m * (v.normal.xyz/max(squared,vec3f(1e-14))) + vec3f(0.,1e-10,0.));
  out.tint = item.color * mix(vec4f(1.),v.color,item.flags.x);
  out.uv = v.uv*item.uv.xy + item.uv.zw + v.uv.yx*item.more.xy;
  if (item.more.z>0.) { out.uv.y = 1.-out.uv.y; }
  out.params = v.position;
  let wardrobe = bones[u32(-item.glow.w)];
  if (wardrobe[1].x == -2.) { out.params.w = streetPanel(v,wardrobe[2],wardrobe[3].w); }
  if (v.position.w<= -11.5) {
    out.uv=vec2f(.625,.50)*item.uv.xy+item.uv.zw;
    out.tint=vec4f(1.);
  }
  if (item.surface.x<0. && v.position.w==1.) {
    let height=v.position.y+item.surface.x;
    let iris=v.uv.x>.375 && v.uv.x<.5 && v.uv.y<.25 && abs(height)<.05;
    if (iris || (v.uv.x>.5 && abs(height)<.225)) {
      out.finish=vec4f(v.uv,height,select(11.,12.,iris));
    }
  }
  // Both neck sections need the same coordinate, independent of atlas UVs.
  if (item.surface.x<0. && wardrobe[1].x== -2. && wardrobe[2].x>=13. && wardrobe[2].x<15. &&
      (v.position.w==1. || v.position.w== -5. || v.position.w== -11.)) {
    let collar=v.position.y-wardrobe[0].y;
    if (abs(collar)<.103 && abs(v.position.x)<.15) {
      out.finish=vec4f(-1.,collar,v.position.y+item.surface.x,11.);
    }
  }
  out.index = v.index;
  return out;
}
`;
