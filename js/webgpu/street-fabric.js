import { winterFabric } from './street-winter.js';
import { summerFabric } from './street-summer.js';

// Street-only clothing. Cut codes and the two packed matrices are defined in
// characters/street-clothes.js. Dimensions are in metres in the unposed rig.
export const streetFabricShader = /* wgsl */ `
${winterFabric}
${summerFabric}
// The atlas is in bind UVs before it is remapped to a tile for distant people.
// Only the street pass splits the original body mask into shoe, lining and tie.
fn streetPanel(v:Vertex, cut:vec4f, tie:f32) -> f32 {
  // The outside face interpolates the distance to the edge in metres.
  if (v.position.w == -12.) { return -12.-.5*v.uv.x; }
  let cell = floor(v.uv.x*8.) + 8.*floor(v.uv.y*4.);
  if (v.position.w==1. && v.position.y<.24 && (cell==11. || cell==19. || cell==24. || cell==25. || cell==26.)) { return -2.; }
  if (v.position.w==0.) {
    if (cell==cut.w && cut.w!=0.) { return -3.; }
    if (cell==26. || (cell==tie && tie>0.)) { return -4.; }
  }
  return v.position.w;
}

// Offsets precede skinning, including shadow poses. Never move a vertex of the
// underlying body. The cuffs and waistband anchor to the original garment.
fn streetPoint(v:Vertex, fit:vec4f, cut:vec4f, tie:f32, style:f32) -> vec3f {
  let p=v.position.xyz;
  let piece=streetPanel(v,cut,tie);
  if (cut.x>=20.) {return coldPoint(v,fit,cut,piece,tie);}
  if (style>=41. && style<=44. && piece==0.) {return summerSkirt(p,fit,style,cut.y==9.);}
  if (style>=45. && style<=46. && piece== -1.) {return summerSkirt(p,fit,style,false);}
  if (style>=47. && style<=49. && piece== -1.) {
    let hem=1.-smoothstep(.69,.96,p.y/fit.x);
    let lengthen=select(select(-.018,.0,style==48.),.081,style==49.);
    let cuff=select(.005,.011,style==48.);
    return p+vec3f(v.normal.x*cuff,-lengthen,v.normal.z*cuff)*hem;
  }
  if (piece == -2.) {
    // Deeper rubber over the toe and heel, retaining the sole's ground plane.
    let rise=smoothstep(.018,.062,p.y)*(1.-smoothstep(.085,.14,p.y));
    return p+vec3f(0.,.004*rise,clamp(p.z*7.,-1.,1.)*.004*rise)*cut.z;
  }
  if (piece>.5 || piece< -2.5) { return p; }
  let x=abs(p.x);
  let y=p.y-fit.x;
  let t=cut.x;
  let leg=cut.y;
  if (t>=10. || (piece<-.5 && leg>=5.)) {
    let a=clamp((-y+.11)/fit.x,0.,1.);
    let flare=t==11. || leg==5.;
    let bias=t==12. || leg==6.;
    let bell=a*a*select(.08,.58,flare);
    let sweep=select(0.,a*(.036+.29*p.x-.24*p.z),bias);
    // Let the advancing knee clear the front panel between the thigh weights.
    // At full stride the trailing shin bends behind the thigh-driven hem.
    // Raise the back and sides of long skirts, tapering to zero at the knee.
    let hem=smoothstep(.49,.81,a);
    let back=smoothstep(-.115,.073,p.z)*hem;
    let lift=select(0.,back*select(.13,.185,flare),t>=10.);
    let trail=.038+.084*hem;
    let room=smoothstep(.15,.55,a)*clamp(p.z*9.,-1.,1.)*select(trail,.096,p.z<0.);
    return vec3f(p.x*(1.+bell+.18*back),p.y+sweep+lift-select(0.,a*.065,flare),p.z*(1.+bell*.74)+room);
  }
  if (piece<-.5) {
    if (leg==0.) { return p; }
    let h=p.y/fit.x;
    let waist=1.-smoothstep(.77,1.04,h);
    let ankle=smoothstep(.095,.23,h);
    var volume=.17;
    if (leg==1.) { volume=.52-.32*smoothstep(.31,.79,h); }
    if (leg==2.) { volume=.28*ankle; }
    if (leg==3.) { volume=.26+.19*smoothstep(.56,.60,h)*(1.-smoothstep(.74,.77,h)); }
    let centre=.116+.060*(1.-smoothstep(.08,.80,h));
    let offset=clamp(x-centre,-.048,.09)*smoothstep(.015,.1,x);
    return p+vec3f(sign(p.x)*offset,.015*(1.-ankle),p.z*.79)*waist*volume;
  }
  if (t==0.) { return p; }
  let sleeve=smoothstep(fit.z-.034,fit.z+.060,x);
  let cuff=1.-smoothstep(fit.w-.042,fit.w+.025,x);
  let neck=1.-smoothstep(fit.y-.113,fit.y+.012,p.y);
  let edge=1.-smoothstep(.005,.22,y);
  let torso=1.-sleeve;
  let front=1.-smoothstep(-.079,-.04,p.z);
  var bulk=.012;
  var lengthen=.012;
  if (t==1. || t==2.) { bulk=.023; lengthen=.036; }
  if (t==3.) { bulk=.011+front*.011*(1.-smoothstep(.068,.095,x)); lengthen=.043; }
  if (t==4.) { bulk=torso*(.021+.004*cos(68.*y)); lengthen=.028; }
  if (t==5.) { bulk=.019; lengthen=.052; }
  if (t==6.) { bulk=.013; lengthen=0.; }
  if (t==7.) { bulk=.021; lengthen=0.; }
  if (t==8.) { bulk=.011+.017*edge; lengthen=.105; }
  if (t==9.) { bulk=.005; lengthen=.022; }
  if (t==2. || t==6. || t==7.) { bulk*=1.-.49*edge; }
  // Continuous displacement on torso seams. Sleeves follow the bent arms.
  let radial=vec3f(clamp(5.5*p.x,-1.,1.),0.,clamp(7.5*p.z,-1.,1.));
  var q=p+mix(radial,v.normal.xyz,sleeve)*bulk*cuff*neck;
  q.y-=lengthen*edge*torso;
  if (t==3. && cut.w>0.) {
    q.x+=front*sign(p.x)*.026*(1.-smoothstep(.035,.14,x))*neck;
  }
  return q;
}

fn hemBand(d:f32, w:f32, aa:f32) -> f32 {
  return 1.-smoothstep(w-aa,w+aa,abs(d));
}
fn repeatHem(x:f32, pitch:f32) -> f32 {
  return (fract(x/pitch+.5)-.5)*pitch;
}

// The fitted shell replaces the original jacket and trousers. Measure the
// seams before posing so they stay attached through a stride and LOD changes.
fn activeFabric(p:vec3f, piece:f32, cut:vec4f, skin:vec3f, fit:vec4f, dye:mat4x4f, aa:f32, detail:f32, style:f32) -> vec3f {
  let x=abs(p.x);
  if (x>.246 && piece> -11.5) { return skin; }
  let h=(p.y-fit.x)/(fit.y-fit.x);
  let rear=smoothstep(-.044,.045,p.z);
  let side=smoothstep(.096,.168,x);
  let tape=dye[1].rgb;
  let belt=.27-.035*(1.-side)*(1.-rear);
  if (h>belt && piece> -11.5) {
    let scoop=cut.x==13.;
    let rib=x/max(.15,fit.z);
    let front=mix(select(.67,.70,scoop),1.04,clamp(select(rib*2.,rib*rib*4.9,scoop),0.,1.));
    let neck=mix(front,.81+.23*smoothstep(.02,.47,rib),rear);
    let strap=mix(1.09,select(.70,.77,scoop),smoothstep(.59,.88,h));
    let opening=min((neck-h)*(fit.y-fit.x),(strap-rib)*fit.z);
    if (opening< -aa || h>1.08) { return skin; }
    if (style>=51.) {return summerTop(p,h,style,dye,skin,opening,aa,detail);}
    let edge=hemBand(opening-.005,.005,aa);
    let band=1.-smoothstep(.345,.353,h);
    let seam=hemBand((h-.35)*.5,.0013,aa)*detail;
    let panel=smoothstep(.72,.89,rib-.055*sin(h*12.));
    var jersey=mix(dye[0].rgb,dye[3].rgb,.34*panel);
    jersey*=1.-.18*band-.15*seam;
    jersey=mix(jersey,tape,.57*edge);
    return mix(skin,jersey,smoothstep(-aa,aa,opening));
  }
  // A curved hem sits a little lower at the back. Both cuts have flatlock
  // piping, a high waistband and a two-tone insert around the outer thigh.
  let shorts=cut.y==8.;
  if (shorts && cut.w==32.) {
    let back=smoothstep(-.046,.078,p.z);
    let arch=1.-pow(clamp(1.-(sqrt(x*x+.000144)-.012)/.133,0.,1.),2.);
    let frontLevel=-.288+.111*smoothstep(.042,.195,x);
    let backLevel=-.170+.151*arch-.021*smoothstep(.066,.177,x);
    let edge=(h-mix(frontLevel,backLevel,back))*(fit.y-fit.x);
    let free=piece< -11.5;
    let rise=select(edge,-piece-12.,free);
    if (dye[2].w>=3.) {
      if (piece< -12.8) {return dye[2].rgb*.51;}
      let denim=summerDenim(p,fit,dye[2].rgb,dye[2].w,rise,fit.x+belt*(fit.y-fit.x),aa,detail);
      if (free) {return denim;}
      let inset=select(.0,.010,piece== -11.);
      let cuff=1.-smoothstep(.145,.153,p.y);
      return mix(mix(skin,denim,smoothstep(inset-aa,inset+aa,edge)),vec3f(.7,.68,.64),cuff);
    }
    let outside=smoothstep(.115,.176,x);
    let insert=outside*(1.-smoothstep(.030-aa,.030+aa,abs(p.z+.004)-.021*smoothstep(-.13,.14,h)));
    let panel=mix(dye[2].rgb*1.35,dye[3].rgb,insert*.86);
    let trim=mix(dye[2].rgb,tape,.65);
    if (piece< -14.6) { return panel*.64; }
    if (piece< -13.6) { return trim*.62; }
    if (piece< -12.8) { return panel*.32; }
    let yoke=.148-.062*back*(1.-smoothstep(0.,.11,x));
    let welt=hemBand(rise-.005,.0051,aa);
    let seam=hemBand(rise-.013,.0011,aa*.72)*detail;
    let line=hemBand((h-yoke)*(fit.y-fit.x),.0014,aa);
    let rib=hemBand(rise-.008,.0016,aa)*detail;
    let crease=.057*outside*(1.-smoothstep(0.,.072,rise))*sin(243.*rise-63.*p.z)*detail;
    var cloth=mix(panel,trim,.88*welt+.21*seam);
    cloth*=1.+.21*rib+crease-.165*smoothstep(yoke-.003,yoke+.003,h)-.18*line;
    cloth*=1.-.26*back*(1.-smoothstep(.0,.032,x))-.17*hemBand(x-.002,.0012,aa)*back;
    if (free) { return cloth; }
    // Keep an inset backing under the shell during stride and LOD changes.
    let cuff=1.-smoothstep(.145,.153,p.y);
    let shade=1.-.33*smoothstep(-.023,.002,edge);
    let inset=select(.0,.010,piece== -11.);
    return mix(mix(skin*shade,cloth,smoothstep(inset-aa,inset+aa,edge)),vec3f(.7,.68,.64),cuff);
  }
  let hem=select(.163,p.y-(h+.31+.048*rear-.079*side)*(fit.y-fit.x),shorts);
  let rise=p.y-hem;
  if (rise< -aa) {
    let cuff=1.-smoothstep(.145,.153,p.y);
    return mix(skin,vec3f(.7,.68,.64),cuff);
  }
  if (shorts && dye[2].w>=3.) {
    let denim=summerDenim(p,fit,dye[2].rgb,dye[2].w,rise,fit.x+belt*(fit.y-fit.x),aa,detail);
    return mix(skin,denim,smoothstep(-aa,aa,rise));
  }
  let spoke=abs(p.z+.009+.022*sin(4.*h))-.021-.014*smoothstep(-.47,.02,h);
  let outside=smoothstep(.011,.05,x-fit.x*(.21-.098*p.y/fit.x));
  let inset=(1.-smoothstep(-aa,aa,spoke))*outside;
  let yoke=.103-.105*rear*(1.-side);
  let waistband=smoothstep(yoke-.005,yoke+.005,h);
  let seam=hemBand((h-yoke)*.49,.0018,aa);
  let piping=hemBand(rise-.006,select(.002,.005,shorts),aa);
  var lycra=mix(dye[2].rgb,dye[3].rgb,inset*(1.-waistband));
  lycra*=1.-.19*waistband-.21*seam*detail;
  lycra=mix(lycra,tape,select(.2,.52,shorts)*piping);
  return mix(skin,lycra,smoothstep(-aa,aa,rise));
}
fn poplin(q:vec2f, col:vec3f, b:vec3f, aa:f32) -> vec3f {
  let tile=floor(q/.091);
  let seed=fract(sin(dot(tile,vec2f(14.79,31.43)))*2192.3);
  let offset=vec2f(seed-.5,fract(6.7*seed)-.5)*.043;
  let c=(fract(q/.091)-.5)*.091+offset;
  let r=length(c);
  let flower=.009+.005*cos(5.*atan2(c.y,c.x)+seed*4.);
  var out=mix(col,b,(.64+.26*seed)*(1.-smoothstep(flower-aa,flower+aa,r)));
  out=mix(out,vec3f(.91,.43,.09),1.-smoothstep(.002,.005+aa,r));
  let leaf=c-vec2f(.013,-.012);
  return mix(out,vec3f(.09,.26,.12),.86*(1.-smoothstep(.006,.009+aa,length(vec2f(leaf.x+leaf.y,1.9*(leaf.y-leaf.x))))));
}
fn summitMark(q:vec2f, cloth:vec3f, ink:vec3f, sun:vec3f, aa:f32) -> vec3f {
  let d=length(q);
  let peak=max(.028-abs(q.x+.026)*.75,.008-abs(q.x-.03)*.9);
  let ridge=-.019-abs(q.x-.014)*.47;
  var motif=mix(cloth,sun,1.-smoothstep(.029-aa,.029+aa,length(q-vec2f(.028,.018))));
  motif=mix(motif,ink,1.-smoothstep(peak-aa,peak+aa,q.y));
  motif=mix(motif,cloth,1.-smoothstep(ridge-aa,ridge+aa,q.y));
  motif=mix(motif,sun,.93*hemBand(repeatHem(q.y,.014),.003,aa)*(1.-smoothstep(-.044,-.040,q.y)));
  let printColor=mix(cloth,motif,1.-smoothstep(.077-aa,.077+aa,d));
  return mix(printColor,ink,.88*hemBand(d-.086,.002,aa));
}
fn streetSample(p:vec4f, cut:vec4f, base:vec3f, fit:vec4f, dyes:mat4x4f, motif:f32, shoe:vec4f, d:f32, style:f32) -> vec3f {
  let aa=clamp(d*.00054,.0009,.011);
  let detail=1.-smoothstep(11.,22.,d);
  if (cut.x>=20.) {return coatColour(p,fit,cut,dyes,shoe,motif,base,aa,detail);}
  if (p.w< -4.5) { return activeFabric(p.xyz,p.w,cut,base,fit,dyes,aa,detail,style); }
  let lower=p.w<-.5;
  let light=dot(base,vec3f(.28,.57,.15));
  let referenceLuma=select(dyes[0].w,dyes[1].w,lower);
  if (p.w< -3.5) { return dyes[3].rgb*(.62+1.4*light); }
  if (p.w< -2.5) {
    let lining=mix(vec3f(.86,.82,.74),dyes[1].rgb,.39);
    return lining*(.35+.76*sqrt(light));
  }
  if (p.w< -1.5) {
    let leather=cut.z==0.;
    let rim=1.-smoothstep(.021,.03,p.y);
    let sole=select(vec3f(.57,.53,.45),vec3f(.021,.018,.016),leather);
    var toe=shoe.rgb*(.59+.67*sqrt(light));
    if (cut.z==2.) {
      let stripe=hemBand(p.z+.031+.65*p.y,.012,aa);
      toe=mix(toe,dyes[3].rgb,.78*stripe);
    }
    return mix(toe,sole,rim);
  }
  let strength=clamp(light/max(.02,referenceLuma),.025,1.68);
  let fabric=pow(strength,.68);
  if (d>=22.) {
    return select(dyes[0].rgb,dyes[2].rgb,lower)*fabric;
  }
  if (style>=41. && (style<=44. || (style<=46. && lower))) {
    return summerPrint(p.xyz,fit,style,dyes,aa,detail)*fabric;
  }
  if (lower && style>=47. && style<=49.) {
    let rise=p.y-fit.x*.688;
    return summerDenim(p.xyz,fit,dyes[2].rgb,dyes[2].w,rise,fit.x*1.103,aa,detail)*fabric;
  }
  let x=abs(p.x);
  let h=(p.y-fit.x)/(fit.y-fit.x);
  let y=p.y-fit.x;
  let wave=.0038*sin(33.*p.x+19.*p.y)+.0018*sin(58.*p.y+9.*p.z);
  let u=p.x+.40*p.z*sign(p.x)*smoothstep(.13,.25,x);
  let v=y+wave+.64*max(0.,x-fit.z);
  let trim=dyes[1].rgb;
  let printColor=dyes[3].rgb;
  let front=p.z<-.022;
  var tint=dyes[0].rgb;
  var foldShade=1.;
  if (lower) {
    tint=dyes[2].rgb;
    if (dyes[2].w==1.) {
      let thigh=1.-smoothstep(.032,.077,abs(x-.112));
      let fade=smoothstep(.15,.55,p.y/fit.x)*(1.-smoothstep(.87,1.04,p.y/fit.x));
      let whisker=sin(y*177.+x*34.+1.7*cos(y*71.+x*14.));
      let wash=thigh*fade*(.105+.018*whisker*detail);
      tint=mix(tint,vec3f(.44,.55,.69),wash*select(.38,1.,front));
      foldShade*=1.+detail*.04*whisker*fade;
      let edge=hemBand(x-.193+.03*max(0.,-y),.002,aa);
      tint=mix(tint,vec3f(.49,.29,.12),.42*edge*detail);
    } else if (dyes[2].w==2.) {
      let q=vec2f(u+.1*y,v-.4*p.z);
      tint=mix(tint,poplin(q,tint,printColor,aa),detail);
      if (y>.007) {tint*=.53;}
      foldShade*=1.+.11*sin(119.*p.x+13.*p.y);
    }
    let knee=1.-smoothstep(.032,.13,abs(p.y-.525*fit.x));
    let crease=(.026+.074*knee)*sin(p.y*94.+3.*sin(x*17.)+p.z*13.)+.024*sin(p.y*182.+x*54.);
    foldShade*=1.+crease*detail;
    if(dyes[2].w!=2.) {
      let belt=hemBand(y-.017,.017,aa);
      foldShade*=1.-.30*belt;
      if (front) {
        let pocket=hemBand(y+.041+1.3*(x-.173),.0025,aa)*hemBand(x-.171,.04,aa);
        let fly=hemBand(x-.014,.002,aa)*hemBand(y+.044,.05,aa);
        foldShade*=1.-.48*max(pocket,fly)*detail;
      }
    }
    if (cut.y==2.) {
      let tape=hemBand(x-.185+.031*y,.009,aa);
      tint=mix(tint,trim,tape*.91);
      foldShade*=.7+.3*smoothstep(.12,.17,p.y);
    } else if (cut.y==3.) {
      let pocket=hemBand(p.y-.659*fit.x,.081,aa)*smoothstep(.126,.18,x);
      let flap=hemBand(p.y-.714*fit.x,.017,aa);
      foldShade*=1.-pocket*(.18+.36*flap);
    }
    return mix(dyes[2].rgb,tint*foldShade,detail)*fabric;
  }
  let layer=dyes[3].w>0.;

  if(motif==1.) {
    let line=hemBand(repeatHem(v,.061),.010,aa);
    tint=mix(tint,trim,line);
    if(h>.77 && x<fit.z){tint=dyes[0].rgb;}
    if(h>.715 && h<.77 && x<fit.z){tint=printColor;}
  } else if(motif==2. || motif==5.) {
    let pitch=select(.103,.058,motif==5.);
    let a=abs(repeatHem(u+.013,pitch));
    let b=abs(repeatHem(v,pitch));
    if (motif==2.) {
      let stripe=(hemBand(a,.018,aa)+hemBand(b,.018,aa))*.42;
      tint=mix(tint,trim,stripe);
      let narrow=max(hemBand(a-.034,.002,aa),hemBand(b-.034,.002,aa));
      tint=mix(tint,printColor,narrow*.46*detail);
    }else{
      let threads=max(hemBand(a,.0017,aa),hemBand(b,.0017,aa));
      tint=mix(tint,trim,.29*threads*detail);
    }
    if(front && !layer && h<.95) {
      foldShade*=1.-.33*hemBand(x-.014,.002,aa);
      let button=length(vec2f(p.x,repeatHem(y-.009,.078)));
      tint=mix(tint,printColor,(1.-smoothstep(.003,.007+aa,button))*detail);
    }
  } else if(motif==3.) {
    foldShade*=.92+.08*cos(65.*y+.4*sin(p.x*23.));
    let band=hemBand(h-.145,.035,.008);
    tint=mix(tint,printColor,band*.94);
    if(front) {
      let zip=hemBand(x-.088+.028*h,.003,aa);
      tint=mix(tint,trim,zip*.72);
      foldShade*=1.-.62*hemBand(y-.068-1.42*(x-.151),.004,aa)*hemBand(x-.148,.028,aa);
    }
  } else if(motif==4. && front) {
    tint=summitMark(vec2f(p.x,y-(fit.y-fit.x)*.65),tint,trim,printColor,aa);
  } else if(motif==6.) {
    let turn=h-.55+.36*abs(p.x);
    tint=mix(tint,trim,smoothstep(-.012,.012,turn));
    tint=mix(tint,printColor,hemBand(turn+.058,.027,.014));
  } else if(motif==7.) {
    tint=mix(tint,poplin(vec2f(u,v+.26*p.z),tint,printColor,aa),detail);
    tint=mix(tint,trim,hemBand(y-.108,.017,aa));
  } else if(motif==8.) {
    let dotRow=floor(v/.047);
    let dotUV=vec2f(repeatHem(u+.024*dotRow,.048),repeatHem(v-.0235,.047));
    tint=mix(tint,trim,1.-smoothstep(.006-aa,.006+aa,length(dotUV)));
  } else if(motif==9.) {
    let pin=hemBand(repeatHem(u+.05*v,.024),.002,aa);
    tint=mix(tint,trim,.62*pin);
    if(front && h<.91){foldShade*=1.-.27*hemBand(x-.009,.003,aa);}
  } else if(motif==10.) {
    let band=repeatHem(v-.27*u,.14);
    tint=mix(tint,trim,hemBand(band,.023,aa));
    tint=mix(tint,printColor,hemBand(band+.034,.004,aa));
  } else if(motif==11.) {
    let hem=repeatHem(v+.22*abs(u),.129);
    tint=mix(tint,trim,hemBand(hem,.018,aa));
    tint=mix(tint,printColor,hemBand(abs(hem)-.029,.003,aa));
  }
  let top=cut.x;
  let sleeve=smoothstep(fit.z-.034,fit.z+.034,x);
  let edge=hemBand(y-.017,.018,aa);
  if (top==2.) {
    // Ribbing and the sloped pocket openings on a pullover.
    foldShade*=1.-.26*edge-.26*smoothstep(fit.w-.025,fit.w+.004,x);
    if(front && x<.157) {
      let pocket=hemBand(x-.138+.46*(y-.084),.005,aa)*hemBand(y-.104,.046,aa);
      foldShade*=1.-.51*pocket;
      let cord=hemBand(x-.050-.005*sin(32.*y),.0025,aa)*hemBand(h-.791,.12,.02);
      tint=mix(tint,trim,.86*cord);
    }
  } else if (top==3. && front) {
    // The opening follows the edges of a modelled overshirt. A closed
    // placket keeps its own cloth on the single-layer summer shirts.
    let gap=select(.005,.048+.023*h,cut.w>0.);
    let placket=hemBand(x-gap,.009,aa);
    foldShade*=1.-.26*placket;
    let button=length(vec2f(p.x-gap,repeatHem(y-.006,.074)));
    tint=mix(tint,printColor,(1.-smoothstep(.003,.006+aa,button))*detail);
  } else if (top==4.) {
    let border=hemBand(x-fit.z,.006,aa);
    let coat=tint*(.94+.08*cos(y*68.));
    tint=mix(coat,trim*.84,sleeve);
    foldShade*=1.-border*.32-edge*.33;
    if (front) {
      let gap=.006+.25*max(0.,h-.63);
      tint=mix(tint,trim,1.-smoothstep(gap-aa,gap+aa,x));
      foldShade*=1.-.5*hemBand(x-gap,.004,aa);
    }
  } else if (top==5.) {
    let panel=smoothstep(.69,.71,h+.29*x);
    tint=mix(tint,trim,.76*panel);
    if (front) {
      let pocket=hemBand(x-.101,.048,aa)*hemBand(h-.54,.108,.011);
      let flap=hemBand(x-.101,.050,aa)*hemBand(h-.619,.031,.009);
      foldShade*=1.-.52*hemBand(x,.006,aa)-.22*pocket-.31*flap;
      tint=mix(tint,printColor,hemBand(h-.665,.009,.006)*.86);
    }
  } else if (top==6.) {
    let tape=hemBand(y-.352+.7*(x-.232),.017,aa);
    tint=mix(tint,trim,tape*sleeve);
    if (front) { foldShade*=1.-.51*hemBand(x,.005,aa); }
    foldShade*=1.-.36*edge;
  } else if (top==7.) {
    foldShade*=1.-.35*edge-.38*smoothstep(fit.w-.028,fit.w+.01,x);
  } else if (top>=10.) {
    let belt=hemBand(y-.103,.019,aa);
    if (motif!=7.) { tint=mix(tint,trim,belt); }
    foldShade*=1.-.36*hemBand(y-.077,.004,aa);
    foldShade*=1.+.135*cos(104.*p.x+12.*p.z)*(1.-smoothstep(-.26,.05,y));
  }
  foldShade*=1.+detail*(.049*sin(v*107.+2.*sin(p.x*20.+p.z*23.))+.026*cos(v*159.+p.x*52.));
  return mix(dyes[0].rgb,tint*foldShade,detail)*fabric;
}
`;
