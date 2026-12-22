// Centimetres are smaller than the interpolation error of a 100 km world
// position. Interpolate near the camera, retaining tile phase across sectors.
export const localGLSL=/* glsl */`
  uniform vec4 uWakeBox;
  uniform sampler2D uWake;
  varying vec2 vLocal;
  vec2 originXZ() { return floor(cameraPosition.xz/4096.+.5)*4096.; }
  vec2 wakeUV(vec2 rel) { return .5+rel*uWakeBox.z+vec2(.5/256.); }
  vec2 windPhase(vec2 p,float t) {
    mat2 k=mat2(.73,-1.35,.91,.47);
    return k*p+mod(k*originXZ(),6.283185307)-vec2(3.45,3.98)*t;
  }
`;

export const breakersGLSL=/* glsl */`
  #ifdef INLAND
    ${localGLSL}
  #else
    uniform vec4 uWakeBox;
    uniform sampler2D uWake;
    vec2 wakeUV(vec2 rel) { return .5+rel*uWakeBox.z+vec2(.5/256.); }
  #endif

  // Keep the large waves and spent foam in world space. Animate air
  // entrained in the propeller jet on three much finer, sheared scales.
  vec3 breakingWake(vec2 p,vec4 boat) {
    #ifdef INLAND
      vec2 relative=vLocal-(uWakeBox.xy-originXZ());
      vec2 d=vLocal-(boat.xy-originXZ());
      vec2 q=vLocal;
    #else
      vec2 relative=p-uWakeBox.xy, d=p-boat.xy;
      vec2 q=p-floor(cameraPosition.xz/4096.+.5)*4096.;
    #endif
    vec2 dx=dFdx(q),dy=dFdy(q);
    vec2 uv=wakeUV(relative);
    float edge=max(abs(uv.x-.5),abs(uv.y-.5));
    if(edge>.49)return vec3(0.);
    vec4 wave=textureLod(uWake,uv,0.);
    float fade=1.-smoothstep(.38,.49,edge);
    vec2 normal=(wave.rg-128./255.)*2.024;
    float air=wave.b;
    if(air<.006 && dot(normal,normal)<.00015)return vec3(0.);
    float t=uTime;
    vec2 back=vec2(sin(boat.z),cos(boat.z));
    float side=dot(d,vec2(back.y,-back.x)),along=dot(d,back);
    float prop=exp(-side*side*1.17)*smoothstep(1.7,3.7,along)*(1.-smoothstep(4.,12.,along))*max(0.,boat.w);
    mat2 rot=mat2(.8,-.6,.6,.8);
    vec4 churn=textureGrad(uWaves,q*.32-vec2(.057,.041)*t,dx*.32,dy*.32)-.5;
    vec4 eddy=textureGrad(uWaves,q*.084+vec2(.02,-.04)*t,dx*.084,dy*.084)-.5;
    vec2 turn=churn.rg*.52+back*churn.b*prop*.44+eddy.rg*.64;
    vec4 lace=textureGrad(uWaves,rot*(q+turn)*1.12+vec2(-.21,.07)*t,rot*dx*1.12,rot*dy*1.12)-.5;
    vec4 bubbles=textureGrad(uWaves,q*3.35+churn.ba*.19+vec2(.14,.37)*t,dx*3.35,dy*3.35)-.5;
    vec4 roll=textureLod(uWake,wakeUV(relative+turn*.92+lace.rg*.14),0.);
    float steep=length(normal),crest=max(0.,wave.a-.502);
    float curl=smoothstep(.037,.175,crest)*(.26+.13*churn.b);
    float froth=.43*roll.b+.22*air+curl+.14*steep;
    float noise=eddy.b*.88+churn.a*.84+lace.b*.72+bubbles.b*.59;
    float white=smoothstep(.27,.78,froth+.83*noise);
    float cover=smoothstep(.035,.31,froth)*(.075+.82*white+.13*bubbles.a);
    normal=normal*.71+turn*.09+(lace.rg*.74+bubbles.rg*.49)*min(1.,froth*1.8);
    return vec3(normal,cover)*fade;
  }
`;
