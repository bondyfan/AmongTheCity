// Tileable noise for grain, clay, leaf edges and glints. No external images.
function grain(T,kind) {
  const size=128, bytes=new Uint8Array(size*size*4);
  let seed=812;
  const rand=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let y=0;y<size;y++) {
    let line=rand();
    for(let x=0;x<size;x++) {
      const i=4*(y*size+x);
      line=line*.91+.09*rand();
      const v=kind==='wood'?82+201*line+44*rand():
        kind==='leaves'?105+150*rand():kind==='clay'?181+74*rand():141+114*rand();
      bytes[i]=bytes[i+1]=bytes[i+2]=Math.min(255,v);
      bytes[i+3]=kind==='leaves' && rand()<.19?0:255;
    }
  }
  const tex=new T.DataTexture(bytes,size,size);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.anisotropy=4;
  tex.needsUpdate=true;
  tex.repeat.set(kind==='wood'?.38:.73,kind==='wood'?1.43:.73);
  return tex;
}

// Local spill is evaluated only on the surfaces served by these fittings.
// Adding the paired floodlights must not grow the scene-wide light list.
const spill = /* glsl */`
  vec3 p=vSite;
  float night=uSite.y;
  if (p.z < -66.) {
    vec2 d=abs(p.xz-vec2(10.25,-86.7));
    d=vec2(d.x-6.,min(d.y,abs(d.y-13.)));
    float k=1./(1.+.022*dot(d,d));
    totalEmissiveRadiance+=night*k*diffuseColor.rgb*vec3(1.,.98,.93)*.92;
  } else if (abs(p.x-17.15)<6. && abs(p.z+27.72)<6.) {
    vec3 d=vec3(abs(p.x-17.15)-.94,p.y-2.79,abs(p.z+27.72)-1.6);
    float k=1./(1.+2.65*dot(d,d));
    k*=1.-smoothstep(4.,6.,max(abs(p.x-17.15),abs(p.z+27.72)));
    totalEmissiveRadiance+=night*k*diffuseColor.rgb*vec3(1.,.51,.18);
  } else if (p.x>102. && p.y<13.1) {
    vec3 a=p-vec3(109.8,12.4,2.95);
    vec3 b=p-vec3(112.6,12.15,-6.24);
    b.z=mod(b.z+2.03,4.06)-2.03;
    vec3 c=p-vec3(116.7,12.5,-6.24);
    c.z=b.z;
    vec3 d=p-vec3(116.7,12.5,3.);
    float club=step(-.02,p.z)*step(p.x,113.05)*step(106.27,p.x)*step(p.z,6.06);
    float light=club*(.24+1.24/(1.+.34*dot(a,a)));
    if (p.z<0. && p.z> -12.56) {
      float bays=smoothstep(-12.56,-11.2,p.z)*(1.-smoothstep(-1.3,0.,p.z));
      light+=bays*(night*1.78/(1.+.65*dot(b,b))+1.24/(1.+dot(c,c)));
    }
    vec3 door=p-vec3(107.74,12.41,-.39);
    if(p.z<0.) light+=night*1.6/(1.+dot(door,door));
    if(p.z>0. && p.x>=113.05) light+=1.38/(1.+.56*dot(d,d));
    if(club>.5) {
      vec2 edge=min(p.xz-vec2(106.3,0.),vec2(112.93,6.)-p.xz);
      float rim=1.-smoothstep(.0,.56,min(edge.x,edge.y));
      light*=1.-rim*(.23+.43*(1.-smoothstep(.0,.62,p.y-10.02)));
    }
    light*=smoothstep(102.,105.,p.x)*(1.-smoothstep(12.54,12.86,p.y));
    totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.72,.41)*light;
  }
`;

const ripple = /* glsl */`
  vec2 q=vSite.xz;
  float t=uSite.x;
  float detail=1.-smoothstep(.022,.14,length(fwidth(q)));
  q+=.14*vec2(sin(q.y*1.7+t*.2),cos(q.x*1.1+t*.3));
  vec2 waves=vec2(sin(q.x*4.+q.y*11.+t*1.6)+sin(q.y*29.-q.x*6.-t*1.9),
                  cos(q.x*9.+q.y*6.-t*1.4)+sin(q.y*46.+q.x*5.+t*2.7));
  vec3 eye=normalize(vViewPosition);
  vec3 viewN=normalize(normal+vec3(waves*(.012+.014*detail),0.));
  float fres=pow(1.-abs(dot(viewN,eye)),3.);
  vec3 ray=inverseTransformDirection(reflect(-eye,viewN),viewMatrix);
  vec2 hit=q+ray.xz*(5./max(.06,ray.y));
  float crown=.5+.24*sin(hit.x*1.2)+.18*cos(hit.y*2.1)+.11*sin(hit.x*5.7+hit.y);
  float sky=smoothstep(.09,.27,ray.y-(.16+.2*detail)*crown);
  vec3 env=mix(vec3(.024,.043,.031),vec3(.42,.54,.66),sky);
  float day=1.-uSite.y;
  float sparkle=detail*pow(max(0.,waves.x*waves.y*.25),7.);
  vec2 rail=abs(vSite.xz-vec2(17.15,-27.72)+waves*.065)-vec2(.94,1.6);
  totalEmissiveRadiance+=uSite.y*vec3(.25,.105,.032)/(1.+dot(rail,rail)*3.);
  totalEmissiveRadiance+=day*day*(env*(.13+.5*fres)+sparkle*.36)
    +uSite.y*(vec3(.009,.014,.026)*(.27+fres)+vec3(.075,.052,.025)*sparkle);
`;

export function material(T,kind,clock) {
  const mesh=kind==='wire'||kind==='net', leaves=kind==='leaves';
  const mat=new T.MeshLambertMaterial({vertexColors:true,
    side:mesh||leaves||kind==='soil'||kind==='yard'||kind==='water'?T.DoubleSide:T.FrontSide});
  if (['wood','soil','clay','leaves','yard'].includes(kind)) mat.map=grain(T,kind);
  if (leaves) mat.alphaTest=.46;
  if (mesh) {
    mat.transparent=true;
    mat.depthWrite=false;
    mat.forceSinglePass=true;
  }
  const yard=kind==='yard'? /* glsl */`
    vec2 pEdge=vSite.xz;
    float noise=texture2D(map,pEdge*.087).r;
    float edge=min(pEdge.x-103.2,pEdge.y+12.6);
    float fade=smoothstep(.35,2.9,edge+(noise-.76)*3.2);
    diffuseColor.rgb*=.71+.38*noise;
    diffuseColor.a*=fade;
  `:'';
  if(yard) {
    mat.transparent=true;
    mat.depthWrite=false;
    mat.forceSinglePass=true;
  }
  const wire=mesh? /* glsl */`
    vec2 wireUV=${kind==='wire'?'vec2(vWire.x+vWire.y,vWire.x-vWire.y)*12.':'vWire*23.'};
    vec2 aa=max(vec2(.001),fwidth(wireUV));
    vec2 line=abs(fract(wireUV+.5)-.5);
    vec2 mask=(1.-smoothstep(vec2(.027),.027+aa,line))*min(vec2(1.),.065/aa);
    diffuseColor.a=max(${kind==='net'?'.28':'.11'},max(mask.x,mask.y));
  `:'';
  const light=kind==='water'?ripple:kind==='lamp'?'totalEmissiveRadiance+=diffuseColor.rgb*(.18+uSite.y*4.);':spill;
  mat.customProgramCacheKey=()=> 'brezuvky-areal-'+kind;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uSite=clock;
    const decl='varying vec3 vSite; varying vec2 vWire;\n';
    shader.vertexShader=decl+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvSite=position; vWire=uv;');
    shader.fragmentShader=decl+'uniform vec2 uSite;\n'+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+wire+yard)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+light);
  };
  return mat;
}
