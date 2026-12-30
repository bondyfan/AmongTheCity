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

// Denim on the existing knee-length models and on the fitted shorts shell.
// The shell carries the distance to the true edge in the spare UV coordinate.
fn summerDenim(p:vec3f, fit:vec4f, base:vec3f, wash:f32, rise:f32, waist:f32, aa:f32, detail:f32) -> vec3f {
  let x=abs(p.x);
  let y=p.y-waist;
  let front=p.z<.0;
  let u=x/fit.z;
  let grain=sin(720.*p.y+410.*p.x)*sin(407.*p.x-389.*p.y);
  let fade=1.-smoothstep(.02,.42,abs(u-.64));
  let seam=hemBand(x-1.11*fit.z+.07*y,.0025,aa);
  let belt=hemBand(y+.022,.020,aa);
  let stitch=vec3f(.843,.566,.226);
  var cloth=mix(base,vec3f(.64,.74,.85),(.093+.031*sin(167.*y+21.*u))*fade);
  var shade=1.+.078*grain*(1.-smoothstep(.001,.004,aa))-.20*belt;
  let edge=hemBand(y+.042,.0018,aa);
  var seamDye=max(edge,seam);
  let beltLoop=hemBand(x-.102,.0055,aa)*hemBand(y+.025,.029,aa);
  shade+=beltLoop*.21;
  if (front) {
    let scoop=hemBand(y+.043+.049*sqrt(max(.0,1.-u)),.003,aa)*smoothstep(.48,.60,u);
    let fly=hemBand(x-.012,.002,aa)*hemBand(y+.065,.062,aa);
    let stud=length(vec2f(p.x,y+.021));
    cloth=mix(cloth,stitch,.92*(1.-smoothstep(.004,.008+aa,stud)));
    shade*=1.-.32*max(scoop,fly);
    seamDye=max(seamDye,.88*max(scoop,fly));
  } else {
    let pocket=max(abs(x-.093)-.056,abs(y+.12-.48*abs(x-.093))-.047);
    shade*=1.-.25*hemBand(pocket,.0024,aa);
    seamDye=max(seamDye,.76*hemBand(pocket+.005,.0013,aa));
  }
  if (wash==4.) {
    let cuff=1.-smoothstep(.027-aa,.027+aa,rise);
    cloth=mix(cloth,vec3f(.49,.61,.72),.62*cuff);
    shade*=1.-.32*hemBand(rise-.03,.0025,aa);
  } else if (wash==3.) {
    let fringe=.006+.003*sin(433.*p.x+92.*p.z)+.004*sin(203.*p.x);
    cloth=mix(cloth,vec3f(.88,.87,.79),.70*(1.-smoothstep(fringe-aa,fringe+aa,rise)));
  } else {
    seamDye=max(seamDye,hemBand(rise-.012,.0017,aa));
    shade*=1.-.20*hemBand(rise-.017,.003,aa);
  }
  let dashes=.54+.25*sin(661.*(x+p.y));
  cloth=mix(cloth,stitch,seamDye*dashes);
  return mix(base,cloth*shade,detail);
}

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
