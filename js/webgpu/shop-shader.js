// One common grid for the luminaire, the floor and its image in the paint.
export const shopLights=/* wgsl */`
fn shopCell(p:vec2f) -> vec2f {
  let pitch=vec2f(4.4,3.8);
  return abs(fract((p+vec2f(2.2,0.))/pitch)-.5)*pitch;
}
fn shopPool(p:vec2f) -> f32 {
  let d=shopCell(p);
  let v=vec2f(d.x-1.24,max(0.,d.y-1.1));
  return exp(-1.26*dot(v,v));
}
fn shopLamp(p:vec2f,blur:f32) -> vec2f {
  let d=shopCell(p);
  let strip=(1.-smoothstep(.049,.073+blur,abs(d.x-1.24)))*(1.-smoothstep(1.29,1.33+blur,d.y));
  let spot=1.-smoothstep(.056,.067+blur,length(vec2f(d.x,d.y-.93)));
  return vec2f(strip,spot);
}
fn shopEdge(p:vec2f,b:vec4f) -> f32 {
  return min(min(p.x-b.x,b.y-p.x),min(-p.y,p.y+b.w));
}
fn dealerFinish(pos:vec3f,r:vec3f,base:vec3f,rgb:vec3f,gloss:f32,glass:f32) -> vec3f {
  let delta=pos-frame.dealerGate.xyz;
  let a=frame.dealerAxes;
  let p=vec2f(dot(delta.xz,a.xy),dot(delta.xz,a.zw));
  let b=frame.dealerRoom;
  let edge=shopEdge(p,b);
  if(edge<=0. || delta.y<-.05 || delta.y>b.z) {return rgb;}
  let dir=vec2f(dot(r.xz,a.xy),dot(r.xz,a.zw));
  let hit=p+dir*((b.z-delta.y)/max(.03,r.y));
  let inside=smoothstep(.0,.8,shopEdge(hit,b))*smoothstep(.0,.16,r.y);
  let lamp=shopLamp(hit,.095+.16*(1.-gloss));
  let light=dot(lamp,vec2f(1.75,2.4))+.18*shopPool(hit);
  let tint=vec3f(1.,.945,.862);
  let bay=abs(fract((p.x-dir.x*p.y/max(.1,dir.y))/1.85)-.5);
  let window=smoothstep(-.06,.12,r.y)*(1.-inside)*(.19+.81*smoothstep(.008,.051,bay));
  let env=tint*(.088+inside*(.12+light))+vec3f(.43,.58,.78)*window*(1.-frame.ambient.w);
  let bounce=(.25+.46*smoothstep(-.52,.38,r.y)+.31*shopPool(p))*mix(.32,1.,smoothstep(.06,.68,delta.y));
  let lit=base*tint*bounce*(1.-glass)+env*(.038+.28*gloss+.15*glass);
  return mix(rgb,rgb*mix(.17,.48,glass)+lit*frame.iris.z,frame.dealerGate.w*smoothstep(.0,1.3,edge));
}
`;

export const shopSurfaces=/* wgsl */`
fn shopCarShade(p:vec2f,ray:vec2f,slot:u32) -> f32 {
  var strength=0.;
  let count=u32(bones[slot+1u][1].w);
  for(var i=0u;i<count;i++){
    let j=i+7u;
    let c=bones[slot+j/4u][j%4u];
    let d=p-c.xy;
    if(dot(d,d)>18.) {continue;}
    let across=vec2f(-c.w,c.z);
    let uv=vec2f(dot(d,across),dot(d,c.zw));
    let offset=vec2f(dot(ray,across),dot(ray,c.zw));
    let q=max(abs(uv)-vec2f(.66,1.83),vec2f(0.));
    let hood=max(abs(uv+offset*.53)-vec2f(.81,2.1),vec2f(0.));
    strength=max(strength,.54*exp(-4.3*dot(q,q))+.13*exp(-2.6*dot(hood,hood)));
  }
  return 1.-strength;
}

fn shopFinish(v:Varying,style:u32,slot:u32,tex:vec3f,n:vec3f,aa:f32) -> vec3f {
  let info=bones[slot];
  let layoutInfo=bones[slot+1u];
  let ax=layoutInfo[2];
  let delta=v.position-layoutInfo[1].xyz;
  let pos=vec3f(dot(delta.xz,ax.xy),delta.y,dot(delta.xz,ax.zw));
  let p=pos-info[0].xyz;
  let gate=p.xz;
  let fieldAt=textureSampleLevel(emission,texSampler,(pos.xz-info[1].xy)*info[1].zw,0.);
  let day=1.-frame.ambient.w;
  let light=shopPool(gate);
  let lamp=info[3].rgb;
  let bounds=info[2];
  let edge=exp(-2.*max(.0,shopEdge(gate,bounds)));
  let gain=info[0].w;
  let ray=normalize(delta+layoutInfo[1].xyz);
  let dir=vec2f(dot(ray.xz,ax.xy),dot(ray.xz,ax.zw));
  // Only the restaurant supplies a window head. Use the actual light
  // direction, facade frame and building shadow, including the entrance hood.
  var windowLight=vec3f(0.);
  let head=layoutInfo[0].w;
  if(head>0. && (style==1u || style==7u)) {
    let facing=dot(frame.sun.xz,ax.zw);
    let distanceToGlass=max(0.,-gate.y)/max(.025,facing);
    let hit=vec2f(gate.x,p.y)+vec2f(dot(frame.sun.xz,ax.xy),frame.sun.y)*distanceToGlass;
    let glazing=smoothstep(.04,.25,facing)*smoothstep(.0,.24,hit.y)*(1.-smoothstep(head-.28,head,hit.y));
    let span=smoothstep(.0,.55,min(hit.x-bounds.x,bounds.y-hit.x));
    let beam=glazing*span*max(0.,dot(n,frame.sun.xyz));
    if(beam>.001 && frame.sun.w>0.) {
      windowLight=frame.sunlight.rgb*(.25*beam*shadowAt(v.position,n));
    }
    windowLight+=vec3f(.21,.242,.28)*fieldAt.b*day*(.45+.55*max(0.,dot(n.xz,ax.zw)));
  }
  if(style<=2u) {
    let q=gate/vec2f(1.2,.9);
    let d=abs(fract(q)-.5);
    let joint=(1.-smoothstep(.0008,.0025+aa,min(d.x,d.y)))*(1.-smoothstep(.02,.16,aa));
    let tile=hash(floor(q+.5));
    let cloud=noise(gate*3.+tile*12.);
    let stone=.794+.12*tile+.105*cloud+.055*noise(gate*27.+cloud);
    let ambient=lamp*(.36+.44*light+.16*exp(-abs(gate.y+6.)*.29))
      +vec3f(.83,.924,1.)*day*(.16+.58*fieldAt.b);
    let slope=info[3].a;
    let arrival=gate+dir*((bounds.z+slope*pos.z)/max(.035,-ray.y-dir.y*slope));
    let blur=.12+.21*abs(ray.y)+.12*cloud;
    let inside=smoothstep(.15,1.2,shopEdge(arrival,bounds))*smoothstep(.035,.31,-ray.y);
    let sheen=lamp*inside*(dot(shopLamp(arrival,blur),vec2f(.142,.075))+.042*shopPool(arrival))
      +vec3f(.054,.065,.076)*(.55+.45*day)*(1.-inside);
    var contact=(1.-.84*fieldAt.r)*(1.-.91*fieldAt.a);
    if(style==2u) { contact*=shopCarShade(gate,dir,slot); }
    return gain*(layoutInfo[0].rgb*stone*(ambient+windowLight)+sheen)*(1.-.4*joint)*(1.-.65*edge)*contact;
  }
  if(style<=4u) {
    let dark=style==4u;
    let grid=shopCell(gate);
    let gap=abs(grid.x-1.24);
    let blur=min(.18,aa);
    let trim=(1.-smoothstep(.078,.106+blur,gap))*(1.-smoothstep(1.35,1.38+blur,grid.y));
    let housing=1.-smoothstep(.084,.115+blur,length(vec2f(grid.x,grid.y-.93)));
    let pitch=select(vec2f(1.1,.95),vec2f(.6),dark);
    let d=abs(fract(gate/pitch)-.5)*pitch;
    let lines=(1.-smoothstep(.001,.005+blur,min(d.x,d.y)))*(1.-smoothstep(.014,.07,blur));
    let shade=select(.32+.054*day+.064*light,.058+.019*day+.022*noise(gate*31.),dark);
    let panel=vec3f(.98,.966,.947)*shade*(1.-.42*lines)*(1.-.6*edge)*(1.-.89*max(trim,housing));
    let power=1.-.86*smoothstep(.034,.23,blur);
    let led=dot(shopLamp(gate,blur),vec2f(select(2.7,1.46,dark),4.6));
    return gain*(panel+mix(lamp,vec3f(1.),.43)*(led*power+.09*exp(-gap*9.)));
  }
  if(style==5u) {
    let pool=.5+.5*cos((gate.x+gate.y)*2.85);
    let wall=vec3f(.68,.65,.61)*(.31+.19*day+.36*pool*exp(-abs(2.7-p.y)*.68));
    return gain*mix(vec3f(.067),wall,smoothstep(.10,.11,p.y))*(1.-.44*exp(-2.*max(p.y,0.)))*(.61+.39*lamp);
  }
  if(style==8u) {
    if(v.params.w>.5 && v.params.w<1.5) {
      // The cover glass reflects the room up to the front glazing.
      // Intersect in store coordinates, independent of atlas UV packing.
      let face=vec3f(ax.z,0.,ax.w);
      let r=reflect(ray,face);
      let rz=dot(r.xz,ax.zw);
      let run=-gate.y/max(.03,rz);
      let hit=vec2f(gate.x,p.y)+vec2f(dot(r.xz,ax.xy),r.y)*run;
      let opening=smoothstep(0.,.2,rz)*smoothstep(.18,.7,hit.y)*(1.-smoothstep(head-.23,head+.21,hit.y));
      let frameGap=smoothstep(.01,.04,abs(fract(hit.x/1.7+.5)-.5));
      let fresnel=pow(1.-clamp(abs(rz),0.,1.),4.);
      let shine=(.016+.18*fresnel)*opening*day*(.36+.64*frameGap)*smoothstep(.15,2.4,hit.y);
      return gain*(tex*1.04+shine*vec3f(.79,.91,1.));
    }
    if(v.params.w>1.5) {return gain*tex*(.43+.32*light)*vec3f(1.,.88,.75);}
    return tex*gain*.91;
  }
  var illum=vec3f(.46,.416,.386)+day*(.088+.14*fieldAt.b)+lamp*light*.49;
  let foot=1.-.58*fieldAt.r*exp(-3.9*max(0.,p.y));
  let side=.81+.18*n.y+.084*dot(n.xz,ax.xy)+.07*dot(n.xz,ax.zw);
  let rim=pow(1.-clamp(dot(n,-ray),0.,1.),3.);
  let f=round(v.params.w);
  var base=tex;
  var gloss=.027;
  if(style==7u) {
    let towardGlass=dot(n.xz,ax.zw);
    let wallWash=.16+.48*exp(-abs(p.y-2.51)*1.58);
    illum=vec3f(.35,.326,.296)+lamp*(.57*light+wallWash*.52)+windowLight
      +vec3f(.145,.172,.208)*day*max(0.,towardGlass)*exp(-abs(gate.y)*.19);
    let uv=select(vec2f(select(p.z,p.x,abs(dot(n.xz,ax.zw))>.66),p.y),gate,abs(n.y)>.75);
    if(f==1. || f==5.) {
      base*=.62+.42*noise(uv*vec2f(72.,2.)+.54*noise(uv*6.))+.23*noise(uv*vec2f(9.,.95));
      if(f==5.) {
        let slat=smoothstep(.024,.1+4.*aa,abs(fract(uv.x*13.)-.5));
        base*=mix(.22+.78*slat,.888,smoothstep(.014,.066,aa));
      }
    } else if(f==2.) {
      let r=reflect(ray,n);
      base*=.48+.56*smoothstep(-.4,.4,r.y)+.1*noise(uv*vec2f(3.,320.));
      base+=vec3f(.4,.37,.31)*pow(abs(cos(r.x*6.+1.8*r.z)),17.);
      gloss=.39;
    } else if(f==3. || f==6.) {
      var q=uv*select(vec2f(4.,8.),vec2f(2.28,7.3),f<4.);
      q.x+=.5*(floor(q.y)%2.);
      let d=abs(fract(q)-.5);
      base*=.69+.41*hash(floor(q));
      base=mix(base,vec3f(.15),smoothstep(.478-3.*aa,.5,max(d.x,d.y))*.54);
      gloss=.11;
    } else if(f==7.) {
      let r=reflect(ray,n);
      let bright=smoothstep(-.4,.74,r.y)*(.24+.76*max(0.,dot(r.xz,ax.zw)));
      let edgeGlow=pow(1.-clamp(dot(n,-ray),0.,1.),4.);
      base=base*(.85+.22*bright)+vec3f(.76,.87,1.)*(.041*bright+.17*edgeGlow)*day;
      gloss=.21;
    } else if(f==4.) {return base*gain*2.7;}
  }
  return gain*(base*illum*foot*side+gloss*(rim*.24+.05*light));
}
`;
