// The bank wraps every 4800 m and the water is camera-relative. The
// gravel has the same phase on both, even when the camera changes sector.
export const brookGravel = /* glsl */ `
  vec3 brookPebbles(vec2 p,float px,vec2 warp,float grain) {
    vec2 grid=p*vec2(12.,16.)+1.4*(warp-.5);
    vec2 cell=floor(grid), f=fract(grid);
    float best=4., nextD=4., colour=0.;
    vec2 offset=vec2(0.);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 b=vec2(float(i),float(j));
      vec2 id=mod(cell+b,1920.);
      vec3 rnd=fract(id.xyx*vec3(.1031,.1030,.0973));
      rnd+=dot(rnd,rnd.yzx+33.33);
      rnd=fract((rnd.xxy+rnd.yzz)*rnd.zyx);
      vec2 d=b+.07+.86*rnd.xy-f;
      d.x+=d.y*1.3*(rnd.y-.5);
      float r=.13+.47*fract(rnd.x*18.);
      float v=dot(d,d)/(r*r);
      if(v<best){nextD=best;best=v;offset=d;colour=rnd.z;}
      else nextD=min(nextD,v);
    }
    float light=.92+dot(offset,vec2(.65,-.56))-.45*min(1.,best);
    vec3 rock=mix(vec3(.052,.043,.031),vec3(.346,.316,.257),colour);
    float mask=(1.-smoothstep(.46,1.14,best))*smoothstep(.01,.58,nextD-best);
    vec3 grainBed=vec3(.067,.051,.035)*(.4+grain);
    return mix(mix(grainBed,rock*light,mask),vec3(.087,.072,.054),smoothstep(.005,.032,px));
  }
`;

export const brookGLSL = /* glsl */ `
  ${brookGravel}
  vec3 brookColour(vec2 p,float px) {
    float depth=vBank.x/32., core=clamp(vBank.y-2.,0.,1.), lee=vBank.z;
    vec2 speed=vFlow.xy;
    vec2 tangent=speed/max(.02,length(speed));
    vec2 crossFlow=vec2(-tangent.y,tangent.x);
    float t=uTime;
    vec4 ripple=drift(p*.1875,speed*.1875,t)-.5;
    vec4 rough=drift(p*.375+vec2(.17,.53),speed*.27,t)-.5;
    float rapid=vFlow.z;
    float strength=.096+.105*rapid+.044*core+.24*lee;
    vec2 slope=(ripple.rg+.64*rough.rg)*strength;
    slope+=tangent*(.032+.086*rapid)*ripple.b+crossFlow*lee*rough.b*.28;
    slope+=rainRings(p,t,px);
    vec3 contact=surfaceContact(vWorld.xz,.5+rough.a);
    vec3 n=normalize(vec3(contact.x-slope.x,1.,contact.y-slope.y));
    vec3 eye=normalize(vec3(cameraPosition.xz-originXZ()-p,cameraPosition.y-vWorld.y).xzy);
    float facing=clamp(dot(n,eye),0.,1.);
    vec3 under=refract(-eye,n,.7502);
    float path=depth/max(.5,-under.y);
    vec2 bed=p+under.xz*path;
    float fine=grain(bed*.625);
    vec3 gravel=vec3(.087,.072,.054);
    if(uQuality>.5 && px<.036)
      gravel=brookPebbles(bed+mod(originXZ(),480.),px,texture2D(uWaves,bed*.25).rg,grain(bed*1.375));
    gravel*=.51+.91*fine+.23*ripple.b;
    vec3 water=mix(gravel,vec3(.024,.043,.033),1.-exp(-path*vec3(4.,2.8,3.2)));
    float day=1.-uNight;
    water*=(.032+.87*day)*(.68+.32*smoothstep(.0,.11,depth));
    // At a shallow viewing angle the nearby banks mask the horizon.
    // Avoid feeding glints from the previous frame back into the next.
    vec3 ray=reflect(-eye,n);
    ray.y=abs(ray.y)+.002;
    #ifdef ENVMAP_TYPE_CUBE_UV
      vec3 sky=textureCubeUV(envMap,normalize(ray),.34+.09*uRain).rgb;
    #else
      vec3 sky=uSky;
    #endif
    sky*=.29+.58*smoothstep(.04,.57,ray.y);
    vec3 mirror=mix(sky,reflectedScene(vWorld,ray,sky,1.),.52);
    float sheen=(.048+.46*pow(1.-facing,4.))*(.48+.52*core);
    water=mix(water,min(mirror,vec3(.84)),sheen);
    water+=min(vec3(.24),.32*sparkle(n,eye,px));
    float foam=smoothstep(.17,.43,rough.b+.31*ripple.a)*(.48*lee+.072*rapid*core);
    return mix(water,vec3(.78,.84,.82)*(.036+.87*day),foam+.42*contact.z);
  }
`;
