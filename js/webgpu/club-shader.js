import { DOOR } from '../clubs/duplex/plan.js';
import { beamColour } from '../clubs/duplex/lightBeams.js';
import { Color } from 'three';

const lens=(floor,i)=>'vec3f('+new Color(beamColour(floor,i)).toArray().map(c=>c.toFixed(5)).join(',')+')';

// UV programmes follow the same clock, desk crop and palette as rooms.js.
export const clubSurfaces=/* wgsl */`
fn dxVideo(uv:vec2f,show:mat4x4f,wave:bool,aa:f32) -> vec3f {
  let t=show[0].x;
  let pulse=show[0].y;
  let mask=show[0].z;
  let p=(uv-.5)*vec2f(2.7,1.)+.045*vec2f(sin(t*1.6),cos(t));
  let logo=(1.-smoothstep(.259,.39,abs(uv.x-.5)))*smoothstep(.59,.7,uv.y);
  let pixels=1.-.19*cos(uv.x*1360.)*cos(uv.y*645.)*(1.-smoothstep(.001,.004,aa));
  if(!wave) {
    var trail=0.;
    let diamond=abs(p.x)*.58+abs(p.y);
    let speed=sin(13.*diamond+t*3.);
    if(show[0].w<1.5) {
      let x=floor(abs(uv.x-.5)*68.);
      let h=.22+.09*sin(x*.71+t*2.6)+.09*cos(x*2.15+t*4.)+.24*pulse;
      trail=(1.-smoothstep(h,h+.025,abs(uv.y-.5)))*step(.12,fract(uv.x*68.))*step(.15,fract(uv.y*28.));
    } else {
      trail=pow(.5+.5*cos(31.*diamond-t*6.+speed),12.);
    }
    let colour=mix(show[1].rgb,show[2].rgb,.5+.47*sin(atan2(p.y,p.x+.00001)*3.+t));
    let video=colour*(.047+trail*(1.3+pulse)+.21*speed*speed)+vec3f(.44,.55,.72)*pow(trail,8.);
    return video*pixels*(1.-mask*logo*.95);
  }
  let u=uv.x*2.-1.;
  let x=abs(u);
  let crest=.336+.42*x*x+.045*sin(8.*u+t*.9)+.038*sin(16.*x-1.6*t+.6*u);
  let v=uv.y-crest+.12*mask*sin(6.*u+t);
  var hot=0.;
  var light=0.;
  for(var j=-2;j<=2;j++){
    let f=f32(j);
    let line=v+f*(.041+.042*x)+.035*sin(11.*u+f*.79-t)
       +.024*sin(21.*x-t*1.6+f*2.7)+.008*sin(41.*x+t*2.4+f);
    let rate=.53+.34*cos(f*1.45+t+u*5.);
    let d=abs(line)/(rate+.36);
    hot+=exp(-117.*d)*rate;
    light+=exp(-22.*d)*rate;
  }
  let flare=.46+.64*pulse;
  let colour=vec3f(.039,.013,.027)+vec3f(.32,.08,.008)*exp(-6.*abs(v))
    +vec3f(.87,.187,.014)*light*(.67+flare*.5)+vec3f(2.4,1.14,.28)*hot*flare;
  return colour*pixels*(1.-.42*mask)*(1.-.94*logo*(1.-mask));
}
fn dxLocal(a:vec2f,p:vec3f) -> vec3f {
  return vec3f(dot(a,p.xz*vec2f(1.,-1.)),p.y,dot(a.yx,p.xz));
}
fn dxFalloff(p:vec2f,width:vec2f) -> f32 {
  let d=p/width;
  return exp(-dot(d,d));
}
fn stageRig(slot:u32,p:vec3f,n:vec3f,ray:vec3f,edm:bool,hall:bool,gloss:f32) -> vec3f {
  var sum=vec3f(0.);
  for(var i=0u;i<6u;i++) {
    let source=bones[slot+1u+i/4u][i%4u];
    let hit=bones[slot+2u+(i+2u)/4u][(i+2u)%4u];
    let axis=hit.xyz-source.xyz;
    let reach=max(.01,length(axis));
    let dir=axis/reach;
    let delta=p-source.xyz;
    let along=dot(delta,dir);
    let off=delta-dir*along;
    let radius=.09+hit.w*clamp(along/reach,0.,1.1);
    let r2=dot(off,off)/(radius*radius);
    let key=.16+.84*max(0.,dot(-dir,n));
    let lamp=key*max(0.,1.-r2)*smoothstep(.0,.24,along);
    let cool=select(${lens(3,0)},${lens(3,1)},i%2u==1u);
    let warm=select(${lens(2,0)},${lens(2,2)},i/2u==1u);
    var colour=select(warm,cool,edm);
    if(hall) {colour=bones[slot+4u][1u+i%3u].rgb;}
    var reflection=0.;
    if(gloss>0. && ray.y>.04) {
      let diff=delta.xz+ray.xz*(source.y/ray.y);
      reflection=.53*dxFalloff(diff,vec2f(.36,1.24))+.09*dxFalloff(diff,vec2f(.91,2.4));
    }
    sum+=source.w*colour*(2.15*lamp+gloss*reflection);
  }
  return sum;
}

fn dxGallery(p:vec4f,room:mat4x4f,base:vec3f,n:vec3f,edge:f32) -> vec3f {
  let uv=(p.xz-room[3].xy)*room[3].zw;
  let field=textureSampleLevel(emission,texSampler,uv,0.);
  let amber=vec3f(1.,.51,.21);
  let wash=mix(room[1].rgb,room[2].rgb,.5+.46*sin(.9*room[0].x+.44*p.x+.49*p.z));
  let contact=(1.-.81*field.r)*(1.-.83*field.a);
  let light=vec3f(.09,.069,.10)+wash*(.19+.12*room[0].y)+amber*field.g;
  let f=round(p.w);
  if(f==1.) {return base*(.48+.18*room[0].y);}
  if(f==10.) {return 1.94*amber;}
  return base*light*(.84+.37*n.y)*contact+edge*wash*select(.035,.22,f==7. || f==9.);
}
fn dxRoom(v:Varying,style:u32,slot:u32,base:vec4f,normal:vec3f,view:vec3f,aa:f32) -> vec4f {
  let info=bones[slot];
  let p=dxLocal(info[1].xy,v.position-info[0].xyz);
  let n=dxLocal(info[1].xy,normal);
  let eye=dxLocal(info[1].xy,view);
  let ray=reflect(-eye,n);
  let edge=pow(1.-clamp(abs(dot(n,eye)),0.,1.),3.);
  let uv=(p.xz-info[2].xy)*info[2].zw;
  let fieldAt=textureSampleLevel(emission,texSampler,uv,0.)*
    step(0.,min(min(uv.x,uv.y),1.-max(uv.x,uv.y)));
  let level=info[0].w;
  let edm=level==3.;
  let t=info[1].z;
  let beat=info[1].w;
  let gold=vec3f(1.,.48,.177);
  let blue=vec3f(.12,.32,1.);
  let violet=vec3f(.52,.095,1.);
  let pearl=vec3f(1.,.82,.67);
  let signZ=select(1.,-1.,edm);
  let decks=info[3].xy;
  let d=(p.xz-decks)*vec2f(1.,signZ);
  let screen=select(gold,mix(violet,blue,.5+.48*sin(t*.71+p.x)),edm);
  let key=normalize(vec3f(-d.x,3.38-p.y,(-1.28-d.y)*signZ));
  let lens=max(0.,dot(n,key));
  var light=vec3f(.044,.034,.064);
  var rim=vec3f(0.);
  var pool=vec3f(0.);
  var terrace=0.;
  let f=round(v.params.w);
  let floorImage=style==20u && f==4. && n.y>.5;
  if(level==0.) {
    let x=p.x-${DOOR};
    let hall=smoothstep(-.93,.7,p.z);
    let porch=dxFalloff(vec2f(x,p.z+1.14),vec2f(2.1,2.6));
    let sconce=dxFalloff(vec2f(abs(x)-.93,fract((p.z-.62)/1.35+.5)-.5),vec2f(.74,.37));
    let lift=dxFalloff(vec2f(x,p.z-5.62),vec2f(1.76,1.12));
    let source=normalize(vec3f(-x,3.35-p.y,-.92-p.z));
    light+=gold*hall*(.28+1.32*lift+sconce*(.46+1.12*max(0.,n.y)));
    light+=vec3f(.37,.22,1.)*porch*(.54+1.56*max(0.,dot(n,source)));
    light+=pearl*(1.-hall)*(.23+.41*max(0.,dot(n,vec3f(-.72,.59,-.34))));
    rim=violet*(.11+.35*porch)+gold*(.17+.18*hall);
    pool=gold*.28*sconce+violet*.26*porch;
  } else {
    let room=dxFalloff(d+vec2f(0.,5.),vec2f(8.,7.));
    let dj=dxFalloff(d,vec2f(2.66,1.97));
    let pan=.5+.5*sin(.91*t+d.x*.74+d.y*.39);
    let tint=select(mix(violet,gold,pan),mix(blue,violet,pan),edm);
    let side=max(0.,dot(n,vec3f(.51,.68,.51*signZ)));
    let bar=fieldAt.g*fieldAt.g;
    light+=gold*bar*(.41+1.42*exp(-abs(p.y-1.74)))*(.9+.31*n.y);
    light+=violet*(.061+.071*exp(-abs(length(p.xz-vec2f(-3.,18.))-2.3)));
    light+=room*(tint*(.38+.23*beat+.33*side)+screen*(.26+.2*beat)*lens);
    light+=dj*(vec3f(.43,.34,.31)+1.55*pearl*lens);
    light+=stageRig(slot,p,n,ray,edm,false,select(0.,1.,floorImage));
    terrace=select(max(smoothstep(13.9,14.2,p.x),1.-smoothstep(6.88,7.15,p.z)),
      1.-smoothstep(-9.2,-8.9,p.x),edm);
    let cove=select(min(abs(p.z-6.57),abs(p.x-13.84)),abs(p.x+9.),edm);
    light+=gold*(.38*exp(-cove*1.3)+.49*dxFalloff(p.xz-vec2f(${DOOR},10.),vec2f(3.,2.)));
    light*=1.-.64*smoothstep(2.71,4.2,p.y);
    rim=tint*(.23+.46*beat)+screen*(.12+.53*lens);
    pool=screen*(.067+.36*pow(.5+.5*sin(6.1*d.x+t+2.*d.y),3.))*room+gold*.17*bar;
  }
  let gain=frame.iris.z*min(1.,pow(frame.iris.y,.76));
  let day=1.-frame.ambient.w;
  let patio=vec3f(.22,.211,.23)+day*(frame.ambient.rgb*.36+frame.sunlight.rgb*.31*max(0.,dot(normal,frame.sun.xyz)));
  light=mix(light,patio+gold*.34*fieldAt.g,terrace);
  let metal=screen*(.07+.44*pow(max(0.,dot(ray,key)),12.))+
    pearl*(.081*edge+.24*exp(-15.*abs(abs(ray.y)-.24)));
  if(style==22u) {
    let reflected=mix(metal,mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(.04,.74,ray.y))*.65,terrace);
    return vec4f(gain*(.066*base.rgb+reflected),.081+.3*edge);
  }
  if(style==21u) {
    let exposed=smoothstep(.03,1.55,p.y);
    let fill=vec3f(.26,.205,.207)*(.52+.48*max(0.,n.y))*(1.-terrace);
    // Narrow hair ribbons catch the stage light at different grazing angles.
    let sheen=select(1.,.24,items[v.index].surface.w==GARMENT && v.params.w>2.5);
    let body=base.rgb*(light+fill)+sheen*(edge*rim*(.23+.48*exposed)+light*(.014*max(n.y,0.)));
    return vec4f(body*gain*(.53+.47*exposed),base.a);
  }
  let st=select(vec2f(select(p.z,p.x,abs(n.z)>.65),p.y),p.xz,abs(n.y)>.65);
  let grain=noise(st*29.)-.5;
  let veins=noise(st*2.4)-.5;
  var lit=base.rgb*light*(.95+.19*grain+.19*veins);
  if(f==1.) {lit=base.rgb*(1.47+.36*beat);}
  if(f==2.) {lit*=.91+.22*sin(st.x*9.+st.y*4.+veins*3.);lit+=pearl*edge*.045;}
  if(f==3.) {lit*=.66+.44*noise(st*vec2f(42.,1.6));}
  if(floorImage) {
    let q=st*1.52;
    let seam=mallTile(q,aa*1.52);
    lit=(lit*.73+pool*(.53+.77*edge)*(.87+grain*.38))*(1.-.82*fieldAt.r)*(1.-.54*seam);
  }
  if(f==5.) {lit*=.89+.31*edge;}
  if(f==6. || f==7. || f==9.) {
    let finish=select(.16,.88,smoothstep(.0,.44,max(base.r,base.b))>.43 && f!=9.);
    lit=lit*.73+metal*(finish+.14*grain)*mix(vec3f(1.),base.rgb,.45);
  }
  if(f==10.) {lit=vec3f(3.35,1.52,.47);}
  return vec4f(lit*gain,base.a);
}
`;
