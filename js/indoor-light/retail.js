import * as T from 'three';

// The same recessed strips and spots illuminate the stone, the soffit and
// polished surfaces such as display cars. All coordinates are local metres.
export const fittings = /* glsl */ `
  vec2 indoorCell(vec2 p) { return abs(mod(p+vec2(2.2,0.),vec2(4.4,3.8))-vec2(2.2,1.9)); }
  vec2 indoorLamp(vec2 p,float blur) {
    vec2 d=indoorCell(p);
    float slot=abs(d.x-1.24);
    float strip=(1.-smoothstep(.049,.073+blur,slot))*(1.-smoothstep(1.29,1.33+blur,d.y));
    float spot=1.-smoothstep(.056,.067+blur,length(vec2(d.x,d.y-.93)));
    return vec2(strip,spot);
  }
  float indoorPool(vec2 p) {
    vec2 d=indoorCell(p);
    d.x-=1.24;
    d.y=max(0.,d.y-1.1);
    return exp(-1.26*dot(d,d));
  }
`;

const stone = /* glsl */ `
  vec3 stoneFloor(vec2 p,float day,float edge,vec3 ray,vec4 bounds,vec4 field) {
    vec2 q=p/vec2(1.2,.9);
    vec2 aa=max(vec2(.0001),fwidth(q));
    vec2 gap=1.-smoothstep(vec2(.0008),.0025+aa,abs(fract(q)-.5));
    float joint=max(gap.x,gap.y)*(1.-smoothstep(.02,.16,max(aa.x,aa.y)));
    float tile=indoorHash(floor(q+.5));
    float cloud=indoorGrain(p*3.+tile*12.);
    float stone=.856+.084*tile+.078*cloud+.048*indoorGrain(p*27.+cloud);
    vec3 base=stoneTint*stone*(1.-.33*joint);
    float light=indoorPool(p);
    float windowGlow=field.b;
    vec3 ambient=lampTint*(.37+.39*light+.16*exp(-abs(p.y+6.)*.29));
    ambient+=vec3(.83,.924,1.)*day*(.16+.58*windowGlow);
    vec2 arrival=indoorReflection(p,ray.xz,-ray.y,bounds.z);
    float blur=.18+.24*abs(ray.y)+.1*cloud;
    vec2 lamp=indoorLamp(arrival,blur);
    float interior=smoothstep(.15,1.2,min(min(arrival.x-bounds.x,bounds.y-arrival.x),
                           min(-arrival.y,arrival.y+bounds.w)));
    float visibility=smoothstep(.035,.31,-ray.y);
    vec3 sheen=lampTint*interior*visibility*(.093*lamp.x+.046*lamp.y+.032*indoorPool(arrival));
    sheen+=vec3(.54,.65,.76)*(.55+.45*day)*(1.-interior)*.14;
    return (base*ambient+sheen*(.91-.36*joint))*(1.-.65*edge)*indoorContact(field);
  }
`;

const soffit = /* glsl */ `
  vec3 litCeiling(vec2 p,float day,float edge) {
    vec2 d=indoorCell(p);
    vec2 aa=max(fwidth(p),vec2(.0001));
    float blur=min(.18,max(aa.x,aa.y));
    float slot=abs(d.x-1.24);
    float trim=(1.-smoothstep(.078,.092+aa.x,slot))*(1.-smoothstep(1.35,1.38+aa.y,d.y));
    float housing=1.-smoothstep(.084,.115+blur,length(vec2(d.x,d.y-.93)));
    float rail=.68*(1.-smoothstep(.024,.037+aa.x,2.2-d.x));
    vec2 seams=1.-smoothstep(vec2(.001),.003+aa,abs(mod(p,vec2(1.1,.95))-vec2(.55,.475)));
    float grid=max(seams.x,seams.y)*(1.-smoothstep(.014,.07,blur));
    float plaster=(.39+.054*day+.064*indoorPool(p))*(1.-.25*grid);
    vec2 lamp=indoorLamp(p,blur);
    vec3 panel=vec3(1.,.975,.925)*plaster*(1.-.6*edge)*(1.-.91*max(max(trim,rail),housing));
    float power=1.-.86*smoothstep(.034,.23,blur);
    return panel+lampTint*((3.3*lamp.x+5.*lamp.y)*power+.11*exp(-slot*7.));
  }
`;

const wall = /* glsl */ `
  vec3 litWall(vec2 p,float day,float edge,float h) {
    float skirt=smoothstep(.1,.11,h);
    float pool=.5+.5*cos(p.x*2.85+p.y*2.85);
    vec3 wall=vec3(.69,.66,.61)*(.36+.24*day+.33*pool*exp(-abs(2.7-h)*.68));
    return mix(vec3(.067),wall,skirt)*(1.-.44*exp(-2.*max(h,0.)))*(.61+.39*lampTint);
  }
`;


export function retailProfile(kind) {
  const warm=kind==='fast'||kind==='restaurant';
  const gallery=kind==='mall';
  return {
    lampTint:{value:new T.Vector3(...(warm?[1,.72,.44]:gallery?[1,.844,.677]:[1,.927,.813]))},
    stoneTint:{value:new T.Vector3(...(warm?[.263,.187,.134]:[.365,.347,.318]))},
  };
}

export const retailGLSL=fittings+`
  uniform vec3 lampTint,stoneTint;
`+stone+soffit+wall;
