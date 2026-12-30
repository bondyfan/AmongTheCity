// Winter streets use the wearer's own HG rig. Fit in unposed metres so
// the same seams follow a stride, a shadow pose and the distant atlas.
export const winterFabric = /* wgsl */ `
fn wristDistance(p:vec3f, fit:vec4f, plane:f32) -> f32 {
  return dot(vec3f(abs(p.x),p.y-fit.x,p.z),vec3f(.62,-.48,-.62))-plane;
}
fn coldPoint(v:Vertex, fit:vec4f, cut:vec4f, piece:f32, plane:f32) -> vec3f {
  let p=v.position.xyz;
  if (piece>1.5) {return p;}
  let x=abs(p.x);
  let y=p.y-fit.x;
  let arm=smoothstep(fit.z+.043,fit.z+.128,x)*smoothstep(-.073,.049,y);
  let cuff=1.-arm*smoothstep(-.045,-.012,wristDistance(p,fit,plane));
  let stop=select(1.,1.-smoothstep(fit.y-.08,fit.y-.012,p.y),piece>.5);
  let height=p.y/fit.x;
  let boot=select(.16,.27,cut.z>0.);
  if (height<.35 || piece== -2.) {
    let rim=1.-smoothstep(boot-.025,boot,p.y);
    let lift=smoothstep(.02,.07,p.y);
    return p+vec3f(v.normal.x,.0,v.normal.z)*(.009*lift*rim);
  }
  let padded=cut.x==20. || cut.x==24. || cut.x==25.;
  let skirt=cut.y>=5. && cut.y!=7.;
  let dress=cut.y>=10.;
  let legs=piece< -.5 && piece> -1.5;
  let outer=(piece==0. || piece> .5) && (!skirt || dress || y>.17);
  if (cut.y==7. && (legs || (piece>.5 && y<-.055))) {
    // Continue the trousers below the baked hem down to the boots.
    let taper=smoothstep(.22,.55,height);
    let ease=select(.012*taper,.0,legs);
    return p+vec3f(v.normal.x,0.,v.normal.z)*ease;
  }
  let depth=clamp(p.z*7.,-1.,1.);
  let taper=smoothstep(-.14,.043,y);
  let hem=select(.027,.124,cut.x==21. || cut.x==23.);
  let bulk=select(.015,.023,padded);
  let rib=.0045*cos(68.*(y+.44*arm*x));
  let fill=bulk+select(0.,rib,padded);
  var q=p;
  if (skirt && (legs || (dress && piece==0.))) {
    // A one-piece coat has a flared skirt. Give a trailing knee room.
    let a=clamp(-y/fit.x,0.,1.);
    let flare=select(.15,.32,cut.y==11.);
    q.x+=p.x*flare*a*a;
    q.z+=depth*(.029+.128*a*a)*smoothstep(0.,.39,a);
    q.y+=.13*smoothstep(.49,.81,a)*smoothstep(-.115,.073,p.z);
  }
  if (!outer) {
    if (legs && !skirt) {q+=vec3f(v.normal.x,0.,v.normal.z)*.006*smoothstep(.4,.65,height);}
    return q;
  }
  let lower=select(1.,taper,piece>.5 || dress);
  let front=1.-smoothstep(-.085,-.04,p.z);
  let belt=.01*exp(-pow(abs((y-.115)/.042),2.));
  let radial=vec3f(clamp(5.5*p.x,-1.,1.),.05,depth);
  let waist=select(0.,belt,cut.x==21. || cut.x==23.);
  let extend=1.-smoothstep(.005,.245,y);
  let loft=fill-waist+.016*extend+.007*front;
  let sleeve=select(.007,.013,piece>.5)+select(.0,.003,padded)+.32*rib;
  let cover=mix(radial*loft,v.normal.xyz*sleeve,arm);
  q+=cover*cuff*stop*lower;
  if (!dress && piece==0.) {
    q.y-=hem*extend*(1.-arm);
  }
  return q;
}

fn coatColour(p:vec4f, fit:vec4f, cut:vec4f, dye:mat4x4f, shoe:vec4f, weave:f32,
              base:vec3f, aa:f32, detail:f32) -> vec3f {
  let x=abs(p.x);
  let y=p.y-fit.x;
  let h=y/(fit.y-fit.x);
  let sleeve=smoothstep(fit.z+.027,fit.z+.097,x)*smoothstep(-.062,.062,y);
  let arm=x>fit.z+.055 && y>-.01;
  let cuff=wristDistance(p.xyz,fit,shoe.w);
  let skin=p.w>.5;
  let dress=cut.y>=10.;
  let skirt=cut.y==5. || cut.y==6.;
  let lower=p.w<-.5 && p.w> -1.5;
  let front=p.z<-.018;
  let top=cut.x;
  let shell=dye[0].rgb;
  let trim=dye[1].rgb;
  let trouser=dye[2].rgb;
  let contrast=dye[3].rgb;
  let light=dot(base,vec3f(.28,.57,.15));
  let reference=select(dye[0].w,dye[1].w,lower);
  let tone=select(clamp(.65+.37*sqrt(light/max(.018,reference)),.62,1.22),1.,skin);
  let boot=select(.16,.27,cut.z>0.);
  if (p.y<boot || p.w== -2.) {
    let rim=hemBand(p.y-boot+.018,.006,aa);
    let sole=1.-smoothstep(.022,.031,p.y);
    return mix(shoe.rgb*(.78+.58*sqrt(light)+rim*.42*detail),vec3f(.016,.013,.012),sole);
  }
  if (cut.y==7. && (lower || (skin && !arm && y<-.055))) {
    let grain=.038*detail*sin(76.*p.y+11.*p.z+1.6*sin(12.*p.x));
    return trouser*(.96+grain);
  }
  if (skin && !arm && (y< -.055 || (skirt && h<.44 && x<fit.z+.042))) {
    return mix(trouser,vec3f(.019,.016,.024),.52)*(.82+.21*light);
  }
  if (skin && ((arm && cuff>-.012) || p.y>=fit.y-.008)) {return base;}
  if (lower) {
    let knee=1.-smoothstep(.04,.16,abs(p.y-.525*fit.x));
    let wrinkle=1.+(.023+.055*knee)*detail*sin(p.y*103.+p.z*24.+3.*sin(x*21.));
    var legs=trouser;
    if (skirt && weave>1.) {
      let a=hemBand(repeatHem(p.x+.12*y,.082),.009,aa);
      let b=hemBand(repeatHem(y,.082),.009,aa);
      legs=mix(legs,trim,.17*(a+b)*detail);
    }
    return legs*tone*wrinkle;
  }
  if (detail<=0.) {return shell*tone;}
  let height=y+.52*sleeve*(x-fit.z);
  let wave=.004*sin(p.x*34.+p.y*17.)+.005*cos(26.*p.z+height*14.);
  let u=p.x+.27*p.z*sign(p.x);
  let v=height+wave;
  let wrist=sleeve*smoothstep(-.073,-.063,cuff);
  var colour=shell;
  var shade=1.;
  let open=front && !arm;
  let edge=hemBand(y-.02,.02,aa)*(1.-sleeve);
  let chest=smoothstep(.21,.35,h);
  let zip=hemBand(x,.006,aa);
  if (top==20. || top==24. || top==25.) {
    let stripe=repeatHem(v,select(.091,.059,weave==2.));
    let channel=hemBand(stripe,.0028,aa);
    var seam=channel;
    if (top==25.) {
      let diag=abs(repeatHem(u+v,.10));
      let cross=abs(repeatHem(u-v,.10));
      seam=hemBand(min(diag,cross),.0025,aa);
      colour=mix(colour,trim,sleeve*.88);
    } else {
      shade*=1.-.065*cos(69.*v);
    }
    if (top==24.) {
      let band=h+.44*x-.055*sin(16.*p.x);
      colour=mix(colour,trim,smoothstep(.68,.70,band));
      colour=mix(colour,contrast,hemBand(band-.61,.033,aa));
    }
    shade*=1.-.31*seam;
    if (open) {
      let slant=hemBand(x-.134+.40*(y-.094),.006,aa)*hemBand(y-.101,.059,aa);
      colour=mix(colour,trouser,.85*max(zip,slant));
      shade*=1.-.26*hemBand(x-.012,.003,aa);
    }
  } else if (top==21.) {
    // Double row of buttons, a fabric belt and turned-back lapels.
    if (weave==1. || weave==3.) {
      let grid=max(hemBand(repeatHem(u,.073),.003,aa),hemBand(repeatHem(v,.073),.003,aa));
      colour=mix(colour,trim,grid*.28);
    }
    if (open) {
      let lapel=x-.016-.195*max(0.,h-.43);
      let fold=hemBand(lapel-.022,.022,aa)*chest;
      let button=length(vec2f(x-.053,repeatHem(y-.055,.093)));
      shade*=1.-.26*fold-.21*hemBand(p.x+.027,.002,aa);
      colour=mix(colour,contrast,1.-smoothstep(.008,.010+aa,button));
      colour=mix(colour,trim,(1.-smoothstep(.0,.004,lapel))*chest);
    }
    let belt=hemBand(y-.116,.021,aa)*(1.-sleeve);
    shade*=1.-.27*belt-.13*hemBand(y-.094,.005,aa);
  } else if (top==22.) {
    let fleece=hemBand(height-.022,.023,aa)*(1.-sleeve);
    let line=x-.02-.217*max(0.,h-.49);
    let fur=select(0.,hemBand(line,.022,aa)*chest,open);
    colour=mix(colour,mix(vec3f(.91,.81,.65),trim,.24),max(fleece,fur));
    if(open){ shade*=1.-.5*hemBand(p.x+.04-h*.10,.006,aa); }
  } else {
    let pocket=hemBand(x-.105,.049,aa)*hemBand(y-.115,.063,aa);
    let flap=hemBand(y-.158,.015,aa)*pocket;
    if(open){
      shade*=1.-.17*pocket-.22*flap-.42*zip;
      colour=mix(colour,trim,hemBand(x-.046,.005,aa)*smoothstep(.70,.76,h));
      let button=length(vec2f(p.x-.008,repeatHem(y-.02,.073)));
      colour=mix(colour,contrast,1.-smoothstep(.005,.008+aa,button));
    }
    shade*=1.-.23*hemBand(height-.03,.008,aa);
  }
  if (dress && y<-.10) {
    colour=mix(colour,trouser,.55*smoothstep(.1,.18,-y));
    shade*=1.+.082*cos(p.x*91.+p.z*21.);
  }
  colour=mix(colour,mix(colour*.53,trim*.42,.36),wrist);
  shade*=1.-.20*wrist*hemBand(cuff+.055,.003,aa);
  shade*=1.-.14*edge-.14*wrist+.026*cos(v*128.+2.*sin(p.x*21.));
  return mix(shell,colour*shade,detail)*tone;
}
`;
