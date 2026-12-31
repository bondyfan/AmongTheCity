import { denimShader } from './denim.js';

// Distances, folds and seams are evaluated before skinning. The hem travels
// with the skirt bones and has the same outline in the shadow pass.
export const summerFabric = /* wgsl */ `
fn skirtFold(p:vec3f) -> f32 {
  return cos(18.*atan2(p.x,p.z)+1.4*p.y);
}

fn summerSkirt(p:vec3f, fit:vec4f, style:f32, longHem:bool) -> vec3f {
  let a=clamp(1.-p.y/fit.x,0.,1.);
  let fall=smoothstep(.02,.66,a);
  let back=smoothstep(-.095,.071,p.z);
  let separate=style>=45.;
  let lift=select(fall*back*.13,.0,separate);
  let edge=smoothstep(.23,.66,a);
  var bell=.10*fall;
  var rise=lift;
  if (style==41.) {
    // The front panel of the wrap rises on one side.
    rise+=edge*(.106+.20*p.x-.21*p.z);
    bell+=.11*edge;
  } else if (style==42.) {
    bell+=.11*smoothstep(.20,.29,a)+.16*smoothstep(.42,.51,a);
    rise-=.039*fall;
  } else if (style==43. || style==45.) {
    let fold=skirtFold(p);
    bell+=fall*(.21+.068*fold);
    rise+=select(.177*edge,.061*fall,separate)+.008*fold*fall;
  } else if (style==44.) {
    rise+=.107*edge+.031*fall*smoothstep(.11,.23,abs(p.x));
    bell+=.032*fall;
  } else {
    bell+=.34*smoothstep(.30,.46,a);
    rise+=.028*fall*sin(8.*atan2(p.x,p.z));
  }
  if(longHem){
    rise=min(rise,.022*fall+.052*edge*back);
    bell+=.14*edge;
  }
  let clearance=clamp(p.z*8.,-1.,1.)*smoothstep(.10,.51,a)*mix(.09,.134,back);
  return vec3f(p.x*(1.+bell),p.y+rise,p.z*(1.+.67*bell)+clearance);
}

fn summerPrint(p:vec3f,fit:vec4f,style:f32,dye:mat4x4f,aa:f32,detail:f32) -> vec3f {
  let y=p.y-fit.x;
  let a=-y/fit.x;
  let x=abs(p.x);
  let side=1.-smoothstep(.15,.23,x);
  let outer=dye[0].rgb;
  let edge=dye[1].rgb;
  let trim=dye[3].rgb;
  let skirt=style>=45.;
  let band=hemBand(y-.105,.019,aa);
  let front=p.z<-.018 && x<fit.z+.05;
  let u=p.x+.27*p.z*sign(p.x);
  var col=select(outer,dye[2].rgb,skirt);
  var shade=1.;
  let drape=smoothstep(-.05,.44,a);
  if (style==41.) {
    let seam=p.x+.064-.58*abs(y-.102);
    let dotUV=vec2f(repeatHem(u+.02*floor(y/.041),.043),repeatHem(y,.041));
    col=mix(col,edge,.88*(1.-smoothstep(.004-aa,.004+aa,length(dotUV))));
    if(front){
      col=mix(col,trim,hemBand(seam,.008,aa));
      shade*=1.-.33*hemBand(seam-.012,.003,aa);
    }
    col=mix(col,trim,band);
  } else if (style==42.) {
    let join=min(abs(a-.207),abs(a-.428))*fit.x;
    let gather=cos(158.*u+3.*sin(p.y*19.));
    shade*=1.+.14*gather*drape-.30*hemBand(join,.007,aa);
    col=mix(col,edge,.9*hemBand(join-.015,.004,aa));
    col=mix(col,trim,.62*hemBand(join-.027,.002,aa)+.88*band);
    col=mix(col,edge,.22*smoothstep(.42,.432,a));
  } else if (style==43. || style==45.) {
    let pleat=skirtFold(p);
    shade*=1.+(.16*pleat-.17*smoothstep(.45,1.,-pleat))*smoothstep(-.095,.12,a);
    let line=hemBand(y+select(.603,.414,skirt)*fit.x,.009,aa);
    col=mix(col,edge,max(band,.72*line));
    if(!skirt && y>.124) {
      let stripe=hemBand(repeatHem(y+.026*x,.051),.006,aa);
      col=mix(col,edge,.68*stripe);
    }
  } else if (style==44.) {
    let stripe=hemBand(repeatHem(u+.018*y,.024),.003,aa);
    col=mix(col,edge,.62*stripe);
    if(front) {
      let button=length(vec2f(p.x,repeatHem(y+.011,.064)));
      col=mix(col,outer,hemBand(p.x,.014,aa));
      shade*=1.-.37*hemBand(p.x-.015,.002,aa);
      col=mix(col,trim,1.-smoothstep(.005,.007+aa,button));
      let flap=hemBand(x-.095,.047,aa)*hemBand(y-.273,.013,aa);
      shade*=1.-.29*flap*side;
    }
    col=mix(col,trim,band);
  } else {
    let s=a+.014*sin(p.x*39.+p.z*8.);
    let ruffle=smoothstep(.32,.33,s);
    col=mix(col,edge,.82*ruffle);
    col=mix(col,trim,hemBand((s-.35)*fit.x,.007,aa));
    shade*=1.+.16*ruffle*cos(121.*u)-.32*hemBand((s-.32)*fit.x,.006,aa);
  }
  shade*=1.+.07*drape*cos(91.*u+3.*p.y);
  return mix(select(outer,dye[2].rgb,skirt),col*shade,detail);
}

${denimShader}

fn summerTop(p:vec3f, h:f32, style:f32, dye:mat4x4f, skin:vec3f, opening:f32, aa:f32, detail:f32) -> vec3f {
  let edge=.444+select(.015*sin(22.*p.x),.044*p.x*5.,style==54.);
  let y=(h-edge)*.52;
  let trim=dye[1].rgb;
  var top=dye[0].rgb;
  let edging=hemBand(y-.009,.008,aa);
  let rib=.064*sin(410.*p.x+9.*h)*detail;
  if (style==51.) {
    top*=1.+rib;
    top=mix(top,trim,.74*edging);
  } else if (style==52.) {
    let cross=y-.14*abs(p.x*4.+.03)-.01;
    top=mix(top,trim,.90*hemBand(cross,.013,aa));
    top*=1.-.28*hemBand(cross+.018,.003,aa);
  } else if(style==53.) {
    let stripe=hemBand(repeatHem(y,.049),.007,aa);
    top=mix(top,trim,stripe*.87);
  } else {
    top=mix(top,trim,.62*hemBand(y-.043,.018,aa));
    top*=1.+rib;
  }
  top=mix(top,trim,.76*hemBand(opening-.005,.005,aa));
  top*=1.-.24*hemBand(y-.004,.003,aa);
  let shade=1.-.25*hemBand(y+.003,.005,aa);
  return mix(skin*shade,top,smoothstep(-aa,aa,min(y,opening)));
}
`;
