import {H,front} from '../plan.js';
import {lettering} from './printing.js';

export const paint=0, timber=1, metal=2, fabric=3, tile=4, glow=5, mirror=6, plank=7, hide=8;
export const milk=0xfff8ea, coal=0x20232a, gold=0xe9bd76, steel=0xbfc7cc;

// One shared finish for all opaque fittings. Derivatives give the flat
// normal on the actual curved profiles too. No reflection or light passes.
function materials(k){
  if(!k.materials||k.materials.boutique)return;
  const mat=k.materials.boutique=k.materials.light.clone();
  mat.customProgramCacheKey=()=> 'palac-fashion';
  mat.onBeforeCompile=shader=>{
    const vars='varying vec3 bayPos, bayView; varying float surfaceId;\n';
    shader.vertexShader=vars+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      bayPos = position;
      bayView = -(modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix);
      surfaceId = uv.x;
    `);
    shader.fragmentShader=vars+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 N = normalize(cross(dFdx(bayPos),dFdy(bayPos)));
      vec3 V = normalize(bayView);
      float h=mod(bayPos.y+0.01,5.2);
      vec2 panel = abs(N.y)>.65 ? bayPos.xz : vec2(abs(N.z)>.65?bayPos.x:bayPos.z,h);
      vec2 fw=max(fwidth(panel),vec2(.0001));
      float m=floor(surfaceId+.5);
      vec2 grid=cos(bayPos.xz*vec2(1.78,2.12));
      float pool=.5+.25*(grid.x+grid.y);
      float light=.77+.17*N.y+.10*N.z+.07*N.x+.38*pool*pool;
      light*=.74+.26*smoothstep(0.,.54,h);
      vec3 R=reflect(-V,N);
      vec3 shine=vec3(0.);
      if(m==1.||m==7.){
        vec2 p=panel;
        float grain=sin(p.x*128.+sin(p.y*3.)*1.6+sin(p.x*44.));
        light*=.99+.061*grain*max(0.,1.-fw.x*40.);
        if(m==7.){
          float board=floor(p.x*4.3);
          vec2 g=vec2(p.x*4.3,p.y*.54+board*.41);
          light*=.97+.048*cos(board*23.)-.15*(1.-smoothstep(0.,.021, min(abs(fract(g.x+.5)-.5),abs(fract(g.y+.5)-.5))))*max(0.,1.-fw.x*12.);
        }
      }else if(m==4.){
        vec2 edge=abs(fract(panel*.94+.5)-.5);
        float line=min(edge.x,edge.y);
        light*=.99-.16*(1.-smoothstep(.0,.006+fw.x,line))*max(0.,1.-fw.x*14.);
        shine=vec3(.035*pool+.12*pow(1.-clamp(dot(N,V),0.,1.),3.));
      }else if(m==3.){
        light*=.94+.06*sin(panel.x*79.)*max(0.,1.-fw.x*35.);
      }else if(m==2.||m==6.||m==8.){
        float strip=pow(abs(sin(6.*R.y+2.*R.x)),14.);
        float glint=pow(max(0.,dot(R,normalize(vec3(.3,1.,.2)))),18.);
        if(m==6.){
          light=.36+.39*smoothstep(-.6,.45,R.y)+.09*sin(R.x*12.+R.z*8.);
          shine=vec3(.16,.18,.21)*(.5+strip);
        }else{
          shine=vec3(.98,.91,.81)*(glint*.33+strip*(m==2.?.2:.034));
          if(m==2.)light*=.89+.28*cos(11.*R.y);
        }
      }
      if(m==5.)light=1.17;
      diffuseColor.rgb=diffuseColor.rgb*light*vec3(1.,.987,.96)+shine;
    `);
  };
}

// Local metres from the shopfront, x right, z towards the stockroom, h up.
// Collision boxes are independent of the optional near-view merchandise.
export function room(k,t,p,detail){
  materials(k);
  const {a,b,u,v,width:w,depth:d}=front(t),base=t.level*H;
  const point=([x,z,h])=>[u-b*x-a*z,v+a*x-b*z,h+base];
  function face(A,B,C,D,color,finish=paint,gain=1){
    k.quad(point(A),point(B),point(C),point(D),color,'boutique',gain,[finish,0,finish,0]);
  }
  function glass(A,B,C,D){
    k.quad(point(A),point(B),point(C),point(D),0xbadbe7,'glass',.86);
  }
  function solid(x,z,h,width,depth,height){
    const [U,V,Y]=point([x,z,h]);
    k.solids.add(U,V,Y,a?depth:width,a?width:depth,height);
  }
  function join(bottom,top,color,m){
    for(let i=0;i<bottom.length;i++){
      const j=(i+1)%bottom.length;
      face(bottom[i],bottom[j],top[j],top[i],color,m);
    }
  }
  function box(x,z,h,width,depth,height,color,m=paint,hit=false){
    if(hit)solid(x,z,h,width,depth,height);
    const l=x-width/2,r=x+width/2,f=z-depth/2,b=z+depth/2;
    const lower=[[l,f,h],[r,f,h],[r,b,h],[l,b,h]];
    const top=lower.map(([x,z])=>[x,z,h+height]);
    // Narrow horizontal LED diffusers read as a single lit face. A strip
    // inside a display or above eye level has no visible casing of its own.
    if(m===glow&&height<.075&&depth>.1&&width>.1){
      face(...(h>1.5?lower:top),color,m);
      return;
    }
    join(lower,top,color,m);
    // The deck and opaque ceiling hide these caps from a walking camera.
    if(h<2.4||height>.38)face(...top,color,m);
    if(h>.04&&(h>1.18||height>.2))face(...lower,color,m,.72);
  }
  // Stack elliptical rings, allowing a shift in either axis at each height.
  function lathe(x,z,h,rings,color,m=paint,n=detail?10:6){
    let prev;
    for(const [y,rx,rz=rx,dx=0,dz=0] of rings){
      const row=[];
      for(let i=0;i<n;i++){
        const theta=(i+.5)*Math.PI*2/n;
        row.push([x+dx+rx*Math.sin(theta),z+dz+rz*Math.cos(theta),h+y]);
      }
      if(prev)join(prev,row,color,m);
      prev=row;
    }
  }
  function rod(x,z,h,r,height,c,m=metal,n){
    lathe(x,z,h,[[0,r],[height,r],[height,0]],c,m,n);
  }
  function sign(x,z,h,width,height,part='title'){
    const uv=lettering(k,p,part);
    height=Math.min(height,width*(part==='title'?.174:.117));
    const at=(s,t)=>point([x+width*s/2,z,h+height*t/2]);
    k.quad(at(-1,-1),at(1,-1),at(1,1),at(-1,1),0xffffff,'fashionPrint',1,uv);
  }
  const color=i=>p.stock[(i+p.stock.length)%p.stock.length];
  return {k,p,t,w,d,detail,face,point,solid,glass,join,box,lathe,rod,sign,color};
}
