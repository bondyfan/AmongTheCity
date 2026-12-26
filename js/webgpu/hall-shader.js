// The vaulted passage in tenement-hall.js is a separate, indexed mesh.
// Its bulletin board, brass trim and luminaires all use the same draw.
export const hallSurface=/* wgsl */`
fn hallBulb(p:vec3f,n:vec3f,eye:vec3f,bulb:vec3f) -> vec3f {
  let d=bulb-p;
  let l=d*inverseSqrt(max(.001,dot(d,d)));
  let h=normalize(l+eye+vec3f(.00001));
  let shine=pow(max(0.,dot(n,h)),32.);
  return vec3f(1.,.75,.46)*((.11+max(0.,dot(n,l)))*1.17+shine*.49)/(1.+.49*dot(d,d));
}
fn hallFinish(v:Varying,n:vec3f,eye:vec3f,poster:vec3f,aa:f32) -> vec3f {
  let p=v.params.xyz;
  let finish=round(v.params.w);
  var base=v.tint.rgb;
  let coord=select(select(p.xy,p.zy,abs(n.x)>.6),p.xz,abs(n.y)>.6);
  let grain=noise(coord*135.)-.5;
  if(finish==1.) {
    let q=p.xz/.3075;
    let d=abs(fract(q)-.5);
    let border=abs(abs(p.x)-1.011);
    let brass=1.-smoothstep(.006,.014+aa,abs(border-.054));
    let green=vec3f(.055,.105,.094);
    var tile=mix(vec3f(.69,.60,.44),green,smoothstep(.82-aa,.84+aa,d.x+d.y));
    if(p.z> -4.44 && p.z<0. && border<.105) {tile=mix(green,vec3f(.57,.30,.112),brass);}
    base*=tile*(.93+.126*hash(floor(q)))*(1.-.52*mallTile(q,aa*3.2));
  }
  if(finish==2.) { base*=.76+.41*noise(coord*vec2f(61.,2.)+.54*noise(coord*4.)); }
  if(finish==5.) {base=poster;}
  if(finish==6.) {base*=.74+.28*grain+.16*sin(p.x*590.)*(1.-smoothstep(.002,.021,aa));}
  let night=frame.ambient.w;
  var light=vec3f(.14,.141,.161)+.064*n.y;
  light+=hallBulb(p,n,eye,vec3f(0.,2.38,-1.7))+hallBulb(p,n,eye,vec3f(0.,2.38,-4.88));
  light+=hallBulb(p,n,eye,vec3f(.65,2.52,-7.77));
  light+=hallBulb(p,n,eye,vec3f(-3.7,2.45,-5.75))+hallBulb(p,n,eye,vec3f(3.7,2.45,-5.75));
  let street=vec3f(.78,.93,1.07)*(.6+.5*max(n.z,0.))/(1.+.41*pow(max(0.,-p.z),2.));
  let wall=1.-.32*exp(-abs(p.y)*7.)*(1.-abs(n.y));
  let edge=1.-.28*exp(-max(0.,1.22-abs(p.x))*8.)*abs(n.y)*smoothstep(-4.71,-4.43,p.z);
  var rgb=base*(light+street*(1.-night))*wall*edge*(1.+grain*.128);
  let spec=pow(max(0.,dot(reflect(-eye,n),normalize(vec3f(.04,.77,-.65)))),17.);
  if(finish==1.) {rgb+=vec3f(.138,.112,.07)*spec;}
  if(finish==3.) {rgb+=vec3f(.51,.42,.3)*(spec+.28*pow(1.-abs(dot(eye,n)),2.));}
  if(finish==4.) {rgb=base*(1.4+.68*dot(eye,n));}
  return rgb*frame.iris.z*min(1.,frame.iris.y);
}
`;
