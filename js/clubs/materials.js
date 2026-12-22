import * as T from 'three';
import { hallLight } from './hall-light.js';
import { BAR } from './plan.js';

// One indexed batch per room for the architecture and all the tiny fittings.
// Bake metre-space positions into the batch so that tiled surfaces and the
// moving wash continue across adjacent parts without per-fixture lights.
export function studio(root,p,clock) {
  const boxGeo=new T.BoxGeometry(), cylGeo=new T.CylinderGeometry(.5,.5,1,16);
  const pos=[],col=[],nor=[],idx=[],surface=[];
  const point=new T.Vector3(),normal=new T.Vector3(),euler=new T.Euler(),tint=new T.Color();
  function add(geo,x,y,z,w,h,d,color,style=0,rx=0,ry=0,rz=0) {
    const {position,normal:N}=geo.attributes, offset=pos.length/3;
    euler.set(rx,ry,rz);
    tint.set(color);
    for(let i=0;i<position.count;i++) {
      point.fromBufferAttribute(position,i);
      point.set(point.x*w,point.y*h,point.z*d).applyEuler(euler);
      pos.push(x+point.x,y+point.y,z+point.z);
      normal.fromBufferAttribute(N,i).applyEuler(euler);
      nor.push(normal.x,normal.y,normal.z);
      col.push(tint.r,tint.g,tint.b);
      surface.push(style);
    }
    for(const i of geo.index.array) idx.push(i+offset);
  }
  function finish() {
    const g=new T.BufferGeometry();
    for(const [name,arr,size] of [['position',pos,3],['normal',nor,3],['color',col,3],['surface',surface,1]])
      g.setAttribute(name,new T.Float32BufferAttribute(arr,size));
    g.setIndex(idx);
    const mat=new T.MeshBasicMaterial({vertexColors:true});
    mat.customProgramCacheKey=()=> 'club-'+p.label;
    mat.onBeforeCompile=shader=>{
      shader.uniforms.clubTime=clock;
      const varying='varying vec3 clubP,clubN; varying float finish;\n';
      shader.vertexShader=varying+'attribute float surface;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n clubP=position; clubN=normal; finish=surface;');
      shader.fragmentShader=varying+'uniform vec2 clubTime;\n'+shader.fragmentShader;
      if(p!==BAR) return hallLight(shader);
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 n=normalize(clubN), p=clubP;
        float t=clubTime.x, beat=clubTime.y;
        vec2 uv=abs(n.y)>.7?p.xz:vec2(abs(n.z)>.7?p.x:p.z,p.y);
        float grain=fract(52.982*fract(dot(uv,vec2(23.27,81.89))));
        float hall=smoothstep(${p.gate-1}.0,${p.gate+1}.0,p.z);
        vec3 ruby=vec3(1.65,.115,.48);
        vec3 blue=vec3(.11,.47,1.66);
        vec3 warm=vec3(1.37,.68,.35);
        float wash=.5+.5*sin(p.z*1.52+p.x*.72+t*.63);
        vec3 hue=mix(blue,ruby,wash);
        float spot=pow(.5+.5*cos(p.x*1.69+p.z*.89+sin(t*.72+p.x)),5.);
        float shade=.56+.21*n.y+.12*n.x-.11*n.z;
        vec3 fill=mix(warm*(.66+.23*cos(2.4*p.z)+.12*sin(2.4*p.x)),hue*(.49+.44*spot+.32*beat),hall);
        vec3 base=outgoingLight;
        if(finish>1.5 && finish<2.5) {
          vec2 b=uv*vec2(2.96,8.);
          b.x+=mod(floor(b.y),2.)*.5;
          float brick=fract(sin(dot(floor(b),vec2(44.,2.2)))*143.55);
          vec2 edge=min(fract(b),1.-fract(b));
          base*=.69+.45*brick+.19*grain;
          base*=.62+.38*smoothstep(0.,.04,min(edge.x,edge.y*.5)+.01*grain);
        }
        if(finish>2.5 && finish<3.5) {
          float line=uv.x*6.+.018*sin(uv.y*13.);
          base*=.8+.15*sin(line*37.)+.11*grain+.18*fract(line);
          base*=smoothstep(.0,.017,fract(line))*.42+.58;
        }
        vec3 lit=base*(vec3(.17,.14,.19)+fill)*shade;
        if(finish>3.5 && finish<4.5) {
          // Glossy smoked tiles with a long reflection under each downlight.
          vec2 cell=uv*1.65;
          vec2 edge=min(fract(cell),1.-fract(cell));
          vec2 delta=p.xz-vec2(2.4*sin(t*.67),${p.stage-3.5});
          float pool=exp(-dot(delta,delta*vec2(.55,.14)));
          lit+=hue*hall*(.032+(.095+.14*beat)*spot+.31*pool);
          lit*=.52+.48*smoothstep(.002,.016,min(edge.x,edge.y));
          lit+=.008*grain;
        }
        if(finish>.5 && finish<1.5) lit=base*(1.17+.28*beat);
        if(finish>4.5) lit=base*(.63+.3*n.y+.08*n.x);
        // Compensate for the outdoor night exposure inside a lit room.
        #ifdef TONE_MAPPING
          lit /= max(1., toneMappingExposure*1.06);
        #endif
        outgoingLight=lit;
        #include <opaque_fragment>`);
    };
    root.add(new T.Mesh(g,mat));
    cylGeo.dispose(); boxGeo.dispose();
  }
  return {box:(...args)=>add(boxGeo,...args),cyl:(...args)=>add(cylGeo,...args),finish};
}

// Printed signs, illuminated type and wayfinding. All type is drawn at
// native canvas resolution, with a second smaller line where needed.
export function sign(root,title,sub,x,y,z,w,h,ink,yaw=Math.PI,back='#140f1b') {
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=Math.round(1024*h/w);
  const g=canvas.getContext('2d'), H=canvas.height;
  g.fillStyle=back;g.fillRect(0,0,1024,H);
  g.lineWidth=5;g.strokeStyle=ink;
  g.strokeRect(10,10,1004,H-20);
  g.textAlign='center';g.textBaseline='middle';
  g.shadowColor=ink;g.shadowBlur=22;
  g.fillStyle=ink;
  g.font='900 '+Math.round(H*(sub?.53:.67))+'px Arial';
  g.fillText(title,512,H*(sub?.4:.52),940);
  if(sub) {
    g.font='bold '+Math.round(H*.145)+'px Arial';
    g.fillStyle='#ffedde';
    g.fillText(sub,512,H*.807,935);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
  mesh.position.set(x,y,z);
  mesh.rotation.y=yaw;
  root.add(mesh);
}

export function lights(root,p,H) {
  const beams=[];
  const bar=p===BAR;
  const colors=bar?[0xff267f,0x6588ff,0xa63cff,0x21ccff]:[0x2556ff,0x8c279d,0xff0c2e,0x2a5bff];
  const cone=new T.CylinderGeometry(.05,1,1,28,1,true);
  cone.translate(0,-.5,0);
  for(let i=0;i<6;i++) {
    const color=colors[bar?i%4:i%3];
    const m=new T.MeshBasicMaterial({color,transparent:true,opacity:.09,blending:T.AdditiveBlending,depthWrite:false});
    m.customProgramCacheKey=()=>bar?'club-cone':'hall-cone';
    m.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        diffuseColor.a*=.15+.85*pow(clamp(vUv.y,0.,1.),1.45);
        ${bar?'':`
          float facing=abs(dot(normalize(shaftN),normalize(shaftV)));
          diffuseColor.a*=pow(smoothstep(.0,.88,facing),1.55);
        `}
        #include <opaque_fragment>`);
      if(!bar){
        shader.vertexShader='varying vec3 shaftN,shaftV;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          #include <project_vertex>
          shaftN=normalMatrix*normal;shaftV=-mvPosition.xyz;`);
        shader.fragmentShader='varying vec3 shaftN,shaftV;\n'+shader.fragmentShader;
      }
    };
    m.defines={USE_UV:1};
    const b=new T.Mesh(cone,m);
    b.position.set((i%3-1)*2.65,H-.29,p.stage-(i<3?.65:5.7));
    root.add(b); beams.push(b);
  }
  return (time,pulse)=>{
    for(let i=0;i<beams.length;i++) {
      const b=beams[i];
      b.rotation.x=(i<3?.6:-.32)+.28*sin(time*.54+i);
      b.rotation.z=(1-i%3)*.51+.31*cos(time*.77+i);
      const radius=bar?.84:1.13;
      b.scale.set(radius,(H-.28)/(cos(b.rotation.x)*cos(b.rotation.z)),radius);
      b.material.opacity=bar?.102+.055*pulse:(i%3===1?.049:.161)+.09*pulse;
    }
  };
}
const {sin,cos}=Math;
