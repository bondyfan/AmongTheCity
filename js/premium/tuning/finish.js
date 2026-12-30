// Local metres keep the vinyl continuous around curved panels. Only
// painted fragments enter this function. Trim, glass and lamps stay clear.
export const vehicleFinish = /* wgsl */ `
fn bucketLeather(color:vec3f, seat:vec3f) -> vec3f {
  return select(color,seat,all(color>vec3f(.88)));
}

fn stripeBand(distance:f32, radius:f32, width:f32) -> f32 {
  let aa=clamp(width*.65,.001,.12);
  return (1.-smoothstep(radius-aa,radius+aa,distance))*min(1.,radius/aa);
}
fn vinyl(base:vec3f, p:vec3f, code:f32, pixel:vec2f) -> vec3f {
  let style=floor(code*.25);
  let white=vec3f(.85,.89,.92);
  let ink=vec3f(.008,.012,.018);
  let red=vec3f(.94,.044,.012);
  if (style<2.5) {
    let edge=abs(abs(p.x)-.147);
    let stripe=max(stripeBand(edge,.088,pixel.x),stripeBand(abs(edge-.109),.006,pixel.x));
    return mix(base,select(white,ink,style>1.5),stripe);
  }
  let side=smoothstep(.57,.74,abs(p.x));
  if (style<3.5) {
    let line=p.z-.8*p.y;
    let band=stripeBand(abs(line+.37),.365,pixel.y);
    let cut=stripeBand(abs(line-.135),.059,pixel.y);
    let aa=clamp(pixel.y*.65,.001,.12);
    let stripe=mix(white,red,smoothstep(-.23-aa,-.23+aa,line));
    return mix(mix(base,stripe,side*band),ink,side*cut);
  }
  let path=.45+.055*p.z+.15*smoothstep(.18,.65,p.z);
  let line=abs(p.y-path);
  let mask=stripeBand(line,.061,pixel.y);
  let edge=stripeBand(abs(line-.082),.0065,pixel.y);
  return mix(mix(base,ink,side*mask),vec3f(1.,.52,.025),edge*side);
}

fn paneTint(code:f32) -> f32 {
  return (max(0.,code)%4.)*.34;
}
`;
