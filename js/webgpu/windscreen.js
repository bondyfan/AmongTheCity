export const windscreen = /* wgsl */ `
// Elapsed fraction of a cycle since the blade last passed this point.
// The two blades share the crank phase from driver-rain.js.
struct Sweep { age:f32, blade:f32, metal:f32, passId:f32, push:vec2f, water:f32, rim:f32 }
fn wipe(q:vec2f,phase:f32,cycle:f32,id:f32) -> Sweep {
  let r=length(q);
  let angle=atan2(q.y,q.x);
  let t=clamp((angle-.116)/1.509,0.,1.);
  let time=acos(1.-2.*t)*(.59/6.283185);
  // Before the outward stroke the last pass was the previous RETURN.
  let prev=phase<time;
  let outward=!prev && phase<.59-time;
  let lap=cycle-select(0.,1.,prev);
  let age=phase+select(0.,1.,prev)-select(.59-time,time,outward);
  let passId=(4.*lap+id+select(1.,0.,outward)+4096.)%4096.;
  let swept=r>.12 && r<1. && t>0. && t<1.;
  let swing=6.283185*min(phase/.59,1.);
  let d=r*(angle-.116-.7545*(1.-cos(swing)));
  let speed=sin(swing);
  let clip=1.-smoothstep(.032,.043,abs(r-.56));
  let bracket=1.-smoothstep(.012,.018,abs(abs(r-.56)-.234));
  let lip=.0067+.0047*clip+.0018*bracket;
  // A short exposure softens the moving tips only. The wet front and the
  // cleared area stay at the physical position of the rubber.
  let feather=.0013+.0065*r*abs(speed);
  let blade=(1.-smoothstep(lip-feather,lip+feather,abs(d)))*smoothstep(.115,.13,r)*(1.-smoothstep(.988,1.,r));
  let arm=d+.026*max(0.,1.-abs(r-.29)/.27);
  let width=.008+.011*(1.-smoothstep(.08,.27,r));
  let link=(1.-smoothstep(width-feather,width+feather,abs(arm)))*(1.-smoothstep(.54,.57,r));
  let metal=blade*(.115*(1.-smoothstep(.0008,.0026+feather,abs(d+.004)))+.063*clip+.038*bracket)
      +link*.075*(1.-smoothstep(.001,.0035,abs(arm+.005)));
  let front=d*sign(speed)-lip;
  let moving=smoothstep(.01,.45,abs(speed))*smoothstep(.12,.22,r)*(1.-smoothstep(.988,1.,r));
  let ridge=noise(vec2f(r*114.,cycle));
  let caught=moving*step(0.,front)*(1.-smoothstep(.0,.034,front));
  let push=vec2f(-q.y,q.x)/max(.01,r)*sign(speed)*caught*(.005+.009*ridge);
  let water=moving*(1.-smoothstep(.0007,.003+.004*ridge,abs(front-.0025)))*(.10+.58*ridge*ridge);
  // A broken bead follows the outer arc. Use the local lap so the water
  // already left on the glass does not blink when the motor wraps around.
  let arc=angle*116.;
  let seed=hash(vec2f(floor(arc),(lap+1024.)%1024.));
  let tip=length(vec2f((fract(arc)-.5)*.009,r-1.-.004*seed));
  let rim=(1.-smoothstep(.0004,.0016+.002*seed,tip))*smoothstep(.35,.91,seed)
      *smoothstep(.0,.015,t)*(1.-smoothstep(.982,1.,t));
  return Sweep(select(2.,age,swept),max(blade,link),metal,passId,push,water,rim);
}

// Coverage, reflected light and the two components of the lens slope.
// Use glass coordinates so a bead stays fixed as the driver looks around.
fn beads(g:vec2f,age:f32,passId:f32,item:Item,aa:f32,density:f32,running:f32) -> vec4f {
  let id=floor(g);
  let seed=hash(id);
  let t=item.glow.z*(.18+.14*seed)+seed*37.;
  let swept=age<1.;
  let slot=select(floor(t),passId,swept);
  let cell=id+vec2f(1.71,3.83)*slot;
  let h=vec3f(hash(cell),hash(cell+7.),hash(cell+19.));
  let life=fract(t);
  // Individual impacts arrive over time. Larger drops take longer to form,
  // then slide under gravity, leaving a narrow, tapering trail.
  let start=.095+.52*h.z*h.z+.075*h.y;
  let elapsed=select(life,age-start,swept);
  let hit=smoothstep(0.,.021+.042*h.y,elapsed)*select(1.-smoothstep(.88,1.,life),1.,swept);
  let seen=step(fract(h.y*13.+h.x),density)*hit;
  let ice=item.surface.y*(1.-smoothstep(.0,.32,elapsed));
  let weight=running*smoothstep(.41,.96,h.y)*(1.-ice);
  let fall=weight*smoothstep(.055,.54,elapsed)*(.39-.14*item.glow.w);
  let wobble=.029*sin(h.x*71.+fall*32.);
  var q=fract(g)-.5-(h.xy-.5)*vec2f(.59,.34)+vec2f(wobble,fall-.14*running);
  let tail=(1.-smoothstep(.004,.023,abs(q.x)))*step(.0,q.y)*step(q.y,fall);
  q.y*=1.-.41*fall;
  q.x+=q.y*(h.z-.5)*.39;
  let spread=1.+.21*exp(-max(0.,elapsed)*39.);
  let radius=(.032+.121*h.y*h.y)*(.63+.37*hit)*spread*(1.+ice*.38);
  let dist=length(q)*(1.+ice*.11*sin(q.x*57.)*sin(q.y*42.));
  let mask=1.-smoothstep(radius-aa,radius+aa,dist);
  let n=q/max(radius,.015);
  let sparkle=1.-smoothstep(.05,.38+aa,length(n-vec2f(-.27,.41)));
  let rim=smoothstep(.52,.98,length(n));
  let lens=smoothstep(.12,.86,-n.y);
  let shine=mix(.025+.37*lens+.82*sparkle+.094*rim,.86,ice);
  let slope=n*(.77+.39*rim)*(.43+.57*h.y)*(1.-ice);
  return seen*vec4f(mask*(.76+.15*ice)+.115*tail,mask*shine+.051*tail,mask*slope);
}

fn glassRain(coord:vec2f,item:Item,pos:vec3f,pixel:vec2f,screen:vec2f) -> vec4f {
  let phase=item.glow.x;
  let amount=item.glow.y;
  let st=coord*item.uv.x;
  let p=vec2f(select(coord.x,-coord.x,item.color.x>0.),coord.y);
  let q=p+vec2f(.88*item.uv.y,.072);
  let s=p+vec2f(.05*item.uv.y,.072);
  let left=wipe(q,phase,item.surface.z,0.);
  let right=wipe(s,phase,item.surface.z,2.);
  let age=min(left.age,right.age);
  let passId=select(left.passId,right.passId,left.age>right.age);
  let radius=select(length(q),length(s),left.age>right.age);
  let blade=max(left.blade,right.blade);
  let metal=max(left.metal,right.metal);
  let night=frame.ambient.w;
  let ray=normalize(pos)*mat3x3f(item.model[0].xyz,item.model[1].xyz,item.model[2].xyz);
  let pane=item.more.xyz;
  let normal=normalize(vec3f(-st.x*.19,item.more.w,item.uv.z));
  let side=mix(pane.y,pane.z,st.y/pane.x)-abs(st.x);
  let border=min(min(side,st.y+.017),pane.x-st.y);
  let aa=clamp(max(pixel.x,pixel.y)*item.uv.x,.0004,.005);
  let seal=1.-smoothstep(.033-aa,.033+aa,border);
  let dotSize=.48*(1.-smoothstep(.034,.057,border));
  let frit=(1.-smoothstep(dotSize-.13,dotSize+.13,length(fract(st/.0047)-.5)))
    *step(.001,dotSize)*(1.-smoothstep(.002,.006,aa));
  let rim=max(seal,frit*.72);
  let shade=smoothstep(.72,1.,st.y/pane.x);
  let skim=1.-clamp(-dot(ray,normal),0.,1.);
  let strength=.03+.06*skim*skim+.07*(1.-smoothstep(.035,.18,border))+.08*shade;
  let deck=reflect(ray,normal);
  let hit=vec2f(st.x,-st.y*item.more.w)+deck.xz*((st.y*normal.z+item.color.y)/max(.08,-deck.y));
  let brow=1.-smoothstep(.133,.205,abs(hit.x-item.color.x));
  let edge=hit.y-item.color.z-brow*.054+.035*hit.x*hit.x;
  let echo=((1.-smoothstep(-.01,.028,edge))*(.31+.29*brow)+.46*(1.-smoothstep(.002,.014,abs(edge))))
    *smoothstep(-.04,.02,hit.y)*smoothstep(.03,.24,-deck.y)*smoothstep(.01,.08,side)*(.14-.073*amount);
  let tint=mix(vec3f(.045,.126,.159),vec3f(.014,.058,.094),shade);
  let glass=mix((tint*strength+vec3f(.39,.48,.56)*echo)/(strength+echo)*(1.-.94*night),vec3f(.004,.008,.01),rim);
  let opacity=mix((strength+echo)*(1.-.46*night),.94,rim);
  var light=frame.haze.rgb*vec3f(1.2,1.2,1.14)+.028;
  var a=vec4f(0.);
  let at=pos+(frame.eye.xyz-frame.town.xyz);
  let uv=at.xz*frame.town.w;
  var covered=false;
  if (amount>0. && frame.town.w>0. && max(abs(uv.x),abs(uv.y))<.49) {
    let roof=textureSampleLevel(field,repeatSampler,uv+.5,0.).gb*127.5-32.;
    covered=roof.x>roof.y+1. && at.y<roof.x;
  }
  if (amount>0. && !covered) {
    if (frame.bounds.w>0.) {
      let local=(frame.carLocal*vec4f(pos,1.)).xyz;
      for (var i=0;i<2;i++) {
        let lamp=frame.cabLights[i];
        if (lamp.w<=0.) { continue; }
        let facing=max(0.,dot(ray,normalize(lamp.xyz-local)));
        light+=frame.cabTint[i].rgb*((.12+.74*pow(facing,22.))*lamp.w*frame.bounds.w);
      }
    }
    let drops=(p-left.push-right.push)*item.uv.x;
    a=beads(drops*33.,age,passId,item,min(.09,aa*22.),.53,1.);
    a+=beads((drops+vec2f(.074,.05))*69.,age,passId,item,min(.09,aa*45.),.55,0.)*vec4f(.88,.81,.62,.62);
    if (item.surface.x<.5) {
      a+=beads((drops+vec2f(.51,.28))*135.,age,passId,item,min(.09,aa*88.),.48,0.)*vec4f(.54,.4,.21,.21);
    }
    if (item.surface.y>0.) {
      let margin=max(st.y/pane.x,abs(p.x)/item.uv.y);
      let edgeIce=smoothstep(.62,.95,margin);
      let fresh=smoothstep(.04,.62,age);
      a*=mix(1.,.15+.27*fresh+.61*edgeIce,item.surface.y);
      let flakes=beads((drops+vec2f(.22,.14))*26.,age,passId,item,min(.09,aa*17.),.36+.36*edgeIce,0.);
      a+=item.surface.y*vec4f(flakes.x,flakes.y+flakes.x*.64,0.,0.)*(.25+.86*edgeIce)*fresh;
    }
    // Uneven rubber pressure leaves short-lived concentric trails in the wake.
    let pressure=noise(vec2f(radius*289.,passId));
    let film=(.014+.096*pressure*pressure)*exp(-age*(11.+pressure*8.));
    let outerBeads=left.rim*step(1.,right.age)+right.rim*step(1.,left.age);
    let ridge=left.water+right.water+.56*outerBeads;
    a+=vec4f(film+ridge,film*.46+ridge*.63,(left.push+right.push)*26.);
  }
  let wet=clamp(a.x,0.,.91)*amount;
  var water=light*(.045+a.y/max(.001,a.x));
  let size=vec2f(textureDimensions(emission));
  if (wet>.003 && size.x>1.) {
    // The local view has already been resolved. Bend the image in each
    // droplet, leaving the dry glass and the wiper silhouette untouched.
    let bend=clamp(a.zw,vec2f(-1.),vec2f(1.))*vec2f(select(-1.,1.,item.color.x>0.),1.);
    let view=textureSampleLevel(emission,texSampler,screen/size+bend*vec2f(size.y/size.x,1.)*.014,0.).rgb;
    water+=min(view,vec3f(3.))*.61*(1.-item.surface.y);
  }
  let alpha=mix(opacity,1.,wet);
  let col=mix(glass*opacity,water,wet)/alpha;
  let rubber=vec3f(.007,.009,.012)*(1.-.84*night)+min(light,vec3f(1.5))*metal;
  return vec4f(mix(col,rubber,blade),mix(alpha,.995,blade));
}
`;
