export const windscreen = /* wgsl */ `
// Elapsed fraction of a cycle since the blade last passed this point.
// The two blades share the crank phase from driver-rain.js.
fn wipe(q:vec2f,phase:f32) -> vec3f {
  let r=length(q);
  let angle=atan2(q.y,q.x);
  let t=clamp((angle-.116)/1.509,0.,1.);
  let time=acos(1.-2.*t)*(.59/6.283185);
  let age=select(phase-time+select(0.,1.,phase<time),phase-.59+time,phase>=.59-time);
  let swept=r>.12 && r<1. && t>0. && t<1.;
  let d=r*(angle-.116-.7545*(1.-cos(6.283185*min(phase/.59,1.))));
  let arm=d+.028*max(0.,1.-abs(r-.29)/.27);
  let blade=(1.-smoothstep(.007,.011,abs(d)))*smoothstep(.11,.14,r)*(1.-smoothstep(.985,1.,r));
  let link=(1.-smoothstep(.009,.013,abs(arm)))*(1.-smoothstep(.54,.57,r));
  return vec3f(select(2.,age,swept),max(blade,link),blade*(1.-smoothstep(.001,.0035,abs(d+.005))));
}

fn beads(g:vec2f,age:f32,item:Item,aa:f32,density:f32,running:f32) -> vec2f {
  let id=floor(g);
  let seed=hash(id);
  let t=item.glow.z*(.18+.14*seed)+seed*37.;
  let swept=age<1.;
  let lap=item.surface.z-step(item.glow.x,age-.0001);
  let slot=select(floor(t),lap,swept);
  let cell=id+vec2f(1.71,3.83)*slot;
  let h=vec3f(hash(cell),hash(cell+7.),hash(cell+19.));
  let life=fract(t);
  let start=.115+h.z*h.z*.42;
  let grow=select(smoothstep(0.,.11,life)*(1.-smoothstep(.88,1.,life)),smoothstep(start,start+.078,age),swept);
  let ice=item.surface.y*(1.-smoothstep(.0,.32,select(life,age-start,swept)));
  let fall=running*(1.-ice)*smoothstep(.34,.95,select(life,age,swept))*(.34-.18*item.glow.w);
  var q=fract(g)-.5-(h.xy-.5)*vec2f(.62,.39)+vec2f(.018*sin(h.x*71.+fall*28.),fall-.14*running);
  q.y*=1.-.36*fall;
  q.x+=q.y*(h.z-.5)*.24;
  let radius=(.041+.128*h.y*h.y)*(.63+.37*grow)*(1.+ice*.38);
  let mask=1.-smoothstep(radius-aa,radius+aa,length(q));
  let n=q/radius;
  let sparkle=1.-smoothstep(.04,.40+aa,length(n-vec2f(-.28,.45)));
  let trail=(1.-smoothstep(.0,.031,abs(q.x)))*step(.0,q.y)*step(q.y,fall);
  let white=.47*smoothstep(.04,.68,-n.y)+.87*sparkle+.18*smoothstep(.53,1.,length(n))+.46*ice;
  return step(fract(h.y*13.+h.x),density)*grow*vec2f(mask*(.62+.23*ice)+.17*trail,mask*white+.13*trail);
}

fn glassRain(coord:vec2f,item:Item,pos:vec3f,pixel:vec2f) -> vec4f {
  let phase=item.glow.x;
  let amount=item.glow.y;
  let st=coord*item.uv.x;
  let p=vec2f(select(coord.x,-coord.x,item.color.x>0.),coord.y);
  let q=p+vec2f(.88*item.uv.y,.072);
  let s=p+vec2f(.05*item.uv.y,.072);
  let left=wipe(q,phase);
  let right=wipe(s,phase);
  let age=min(left.x,right.x);
  let radius=select(length(q),length(s),left.x>right.x);
  let blade=max(left.y,right.y);
  let metal=max(left.z,right.z);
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
  var a=vec2f(0.);
  if (amount>0.) {
    if (frame.bounds.w>0.) {
      let local=(frame.carLocal*vec4f(pos,1.)).xyz;
      for (var i=0;i<2;i++) {
        let lamp=frame.cabLights[i];
        if (lamp.w<=0.) { continue; }
        let facing=max(0.,dot(ray,normalize(lamp.xyz-local)));
        light+=frame.cabTint[i].rgb*((.12+.74*pow(facing,22.))*lamp.w*frame.bounds.w);
      }
    }
    a=beads(st*36.,age,item,min(.095,aa*23.),.58,1.);
    a+=beads((st+vec2f(.074,.05))*72.,age,item,min(.095,aa*47.),.64,0.);
    if (item.surface.x<.5) {
      a+=beads((st+vec2f(.51,.28))*135.,age,item,min(.095,aa*88.),.48,0.)*.65;
    }
    let pressure=hash(vec2f(floor(radius*221.),item.surface.z));
    let film=(.017+.043*pressure*pressure)*exp(-age*(15.+pressure*7.));
    a+=vec2f(film,film*.58);
  }
  let wet=clamp(a.x,0.,.89)*amount;
  let water=light*(.045+a.y*1.3/max(.001,a.x));
  let alpha=mix(opacity,1.,wet);
  let col=mix(glass*opacity,water,wet)/alpha;
  return vec4f(mix(col,vec3f(.004,.006,.008)*(1.-.91*night)+light*metal,blade),mix(alpha,.99,blade));
}
`;
