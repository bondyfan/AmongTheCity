// The street and the character picker use the same seams and wash.
export const hemBandShader = /* wgsl */ `fn hemBand(d:f32, w:f32, aa:f32) -> f32 {
  return 1.-smoothstep(w-aa,w+aa,abs(d));
}`;

export const denimShader = /* wgsl */ `// Denim on the existing knee-length models and on the fitted shorts shell.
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
}`;
