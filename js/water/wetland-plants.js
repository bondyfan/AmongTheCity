import * as T from 'three';
import { WEATHER, WIND } from '../weather-material.js';
import { GRASS_SEASON } from '../grass-colour.js';
import { jitter } from './brook.js';
import { wetlandGLSL, wetlandDirect } from './wetland-light.js';

// Two strips in linear colour. The first carries a pale midrib, fine
// parallel veins and thinning margins. The second wraps the seed cylinder.
// Both use the ordinary albedo sample so their fibres mip away in motion.
let fibres;
function plantMap() {
  if (fibres) return fibres;
  const data=new Uint8Array(128*64*4);
  for (let x=0;x<32;x++) {
    const u=(x-15.5)/15.5,edge=T.MathUtils.smoothstep(Math.abs(u),.85,1);
    const rib=x===15?51:x===16?23:x===14?-22:0;
    const vein=30*(jitter(x,4)-.5)+rib;
    for (let y=0;y<64;y++) {
      const i=4*(128*y+x);
      const grain=jitter(x,y,11)-.5;
      const line=159+vein+grain*17+16*(jitter(x,y>>3,4)-.5);
      const straw=(x===4 || x===26 ? .8 : edge)*T.MathUtils.smoothstep(y,19,59);
      data[i]=Math.min(255,line+edge*42+straw*46);
      data[i+1]=line+edge*23+straw*4;
      data[i+2]=line+edge*9-straw*18;
      data[i+3]=255*edge;
    }
  }
  // Fine hairs catch light over a coarser, mottled seed bed. Keep each
  // patch fixed to the head through wind, camera motion and world rebases.
  for (let y=0;y<64;y++) for (let x=32;x<128;x++) {
    const i=4*(128*y+x),grain=jitter(x,y,11)-.5;
    const seed=152+134*grain+60*(jitter(x>>2,y>>1,23)-.5);
    data[i]=Math.min(255,seed+20*grain);
    data[i+1]=seed;
    data[i+2]=seed-32*grain;
  }
  fibres=new T.DataTexture(data,128,64);
  fibres.name='Wetland fibres';
  fibres.generateMipmaps=true;
  fibres.minFilter=T.LinearMipmapLinearFilter;
  fibres.magFilter=T.LinearFilter;
  fibres.needsUpdate=true;
  return fibres;
}

// Ribbon leaves twist away from each other as they open. Give both sides
// a little sky light and shade the lower, mutually occluded sheaths.
export function plantGeometry(kind,winter=false) {
  const pos=[],rgb=[],normal=[],uv=[],bend=[],index=[];
  let seed=0;
  const rand=()=>jitter(++seed,3521);
  function vertex(x,y,z,c,v,nx,ny,nz,u=.09,t=.25) {
    pos.push(x,y,z);
    rgb.push(c[0]*v,c[1]*v,c[2]*v);
    const k=1/Math.hypot(nx,ny,nz);
    normal.push(nx*k,ny*k,nz*k);
    uv.push(u,t);
    bend.push(Math.max(0,y)*.53);
    return bend.length-1;
  }
  // A single vertex closes the tip. This pays for the extra subdivisions
  // on the arches without a second triangle on every reed and sedge point.
  function strip(id,j,side) {
    if (!j || side<0) return;
    if (side===0) index.push(id-2,id-1,id);
    else index.push(id-3,id-2,id-1,id-1,id-2,id);
  }
  const edges=[-1,1],tip=[0];
  const olive=[.193,.256,.054], lime=[.273,.354,.068], leaf=[.104,.198,.044];
  const dry=[.49,.304,.121], gold=[.59,.427,.183], purple=[.47,.062,.24];
  function blade(x,y,z,angle,h,reach,drop,w,c,steps) {
    const dx=Math.cos(angle),dz=Math.sin(angle),turn=rand()*1.9-.95;
    const light=.71+.52*rand();
    for (let j=0;j<=steps;j++) {
      const t=j/steps,l=reach*t*(.25+.75*t),u=angle+turn*t;
      const a=x+l*dx,b=y+t*(h-drop*t*t),d=z+l*dz;
      const r=w*(.78+.23*Math.sin(4*t)-.3*t*t);
      const ox=Math.sin(u),oz=-Math.cos(u);
      for (const side of j===steps?tip:edges) {
        const id=vertex(a+r*side*ox,b,d+r*side*oz,c,
          light*(.68+.37*Math.min(1,(b+.19)*1.6)+side*.12),Math.cos(u)+.45*side*ox,.12+.78*t*t,Math.sin(u)+.45*side*oz,
          .125+side*(15.5/128),t);
        strip(id,j,side);
      }
    }
  }
  // Integrate along the midrib rather than interpolating height. The tip
  // can hang back down without stretching the leaf or pinching its width.
  // Spend most of the segments on the turn above the straight sheath.
  function arch(x,y,z,a,length,w,c,start,bendAngle,knee,steps,scorch) {
    const dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
    const twist=(rand()-.5)*1.94,roll=(rand()-.5)*.98;
    const light=.84+.33*rand(),sideSign=rand()<.5?-1:1;
    // Nearly equal angles around the crown avoid a hard kink at the apex.
    const tilt=t=>{
      const u=Math.max(0,(t-knee)/(1-knee));
      return start+bendAngle*u*(.85+.15*u);
    };
    let prev=0;
    for (let j=0;j<=steps;j++) {
      const t=j===0?0:knee+(1-knee)*(j-1)/(steps-1);
      const mid=tilt((prev+t)*.5),step=(t-prev)*length;
      x+=step*Math.sin(mid)*dx;
      y+=step*Math.cos(mid);
      z+=step*Math.sin(mid)*dz;
      prev=t;
      // Rotate the blade's cross section around its tangent, even where
      // the tip points down. Bow the two edge normals away from the keel.
      const phi=roll+twist*t*t,cs=Math.cos(phi),sn=Math.sin(phi);
      const along=Math.cos(tilt(t)),up=Math.sin(tilt(t));
      const wx=sx*cs+dx*along*sn,wy=-up*sn,wz=sz*cs+dz*along*sn;
      const nx=sx*sn-dx*along*cs,ny=up*cs,nz=sz*sn-dz*along*cs;
      const r=w*(.81+.19*Math.sin(3.5*t))*(1-t**3.6);
      for (const side of j===steps?tip:edges) {
        const face=side*sideSign;
        const dryPart=T.MathUtils.smoothstep(t,scorch+.08*face,scorch+.25+.08*face);
        const tint=dryPart>0?c.map((v,k)=>v+(dry[k]-v)*dryPart):c;
        const v=light*(.74+.32*Math.min(1,t*2.7)+face*.095);
        const cup=side*(.42-.26*t);
        const id=vertex(x+side*r*wx,y+side*r*wy,z+side*r*wz,tint,v,
          nx+cup*wx,ny+cup*wy,nz+cup*wz,.125+face*(15.5/128),t);
        strip(id,j,side);
      }
    }
  }
  // Tapered stalk and a softly rounded cylindrical seed head, with the
  // thinner spent male spike continuing above the dark brown head.
  function stalk(x,z,dx,dz,rings,n,c,head=false) {
    let prev,cap=false;
    for (const [y,r,v,slope=0] of rings) {
      const row=bend.length;
      const t=(y-rings[0][0])/(rings[rings.length-1][0]-rings[0][0]);
      if (!r) {
        const sign=prev==null?-1:1;
        vertex(x+dx*y,y,z+dz*y,c,v,dx*sign,sign,dz*sign,.625,t);
        if (prev!=null) for (let j=0;j<n;j++) index.push(prev+j,row,prev+j+1);
        prev=row;
        cap=true;
        continue;
      }
      for (let j=0;j<n+(head?1:0);j++) {
        const a=2*Math.PI*j/n,tx=Math.cos(a),tz=Math.sin(a);
        const tone=head?jitter(j%n,17):rand();
        const radius=head?r*(.96+.08*tone):r;
        vertex(x+dx*y+radius*tx,y,z+dz*y+radius*tz,c,v*(.89+.21*tone),tx,
          slope-dx*tx-dz*tz,tz,head?.258+.734*j/n:.09,t);
        if (prev!=null && j<n) {
          const k=head?j+1:(j+1)%n;
          if (cap) index.push(prev,row+j,row+k);
          else index.push(prev+j,row+j,row+k,prev+j,row+k,prev+k);
        }
      }
      prev=row;
      cap=false;
    }
  }
  function fan(n,h,span,drop,w,col,steps) {
    for (let i=0;i<n;i++) {
      const a=2.4*i+rand()*.63,u=rand();
      const tall=h*(.68+.39*rand());
      blade(.145*Math.cos(a),-.13,.145*Math.sin(a),a,tall,span*(.35+.71*u),
        drop*tall*u,w*(.64+.47*rand()),col[i%col.length],steps);
    }
  }
  // Alternate short forked sprays around the flowering reed. The upper
  // spikelets gather round the stem, the lower ones sag under their seeds.
  function panicle(x,z,dx,dz,h) {
    for (let i=0;i<15;i++) {
      const t=i/15,a=i*2.4+.42*rand(),y=h-.13+.31*t;
      const reach=(.033+.069*rand())*(1-.68*t);
      const rise=.048+.047*rand(),px=x+y*dx,pz=z+y*dz;
      blade(px,y,pz,a,rise,reach,.012,.005,i%3?dry:gold,2);
      blade(px+.3125*reach*Math.cos(a),y+.5*rise-.0015,pz+.3125*reach*Math.sin(a),
        a+.87,.053,.31*reach,.006,.007,i%2?gold:dry,1);
    }
  }
  if (kind==='cattail') {
    if (winter) {
      fan(8,1.1,.55,.88,.015,[dry,gold],3);
      // Fold the broken leaves back towards the ice.
      for (let i=0;i<5;i++) {
        const a=i*2.4,x=.14*Math.cos(a),z=.14*Math.sin(a),h=.44+.88*rand();
        stalk(x,z,0,0,[[-.13,.011,.52],[h,.007,.94]],3,dry);
        blade(x,h,z,a,.06,.24,.1+.25*rand(),.013,gold,2);
      }
    } else {
      const glaucous=[.152,.242,.112],willow=[.157,.284,.041];
      const greens=[leaf,olive,glaucous,willow,lime,leaf,olive,willow];
      for (let i=0;i<16;i++) {
        const a=2.4*i+rand()*.65,outer=i>=12,open=i>=9;
        const length=(i>12?1.26:open?1.63:1.73)+.44*rand();
        const r=.075+.007*i,w=(outer?.026:open?.022:.017)+.008*rand();
        const lean=.026+.13*rand();
        const turn=outer?2.49+.58*rand():open?1.17+.8*rand():.2+.49*rand();
        const knee=(i>12?.22:open?.38:.28)+.16*rand();
        const steps=outer?12:open?8:turn<.44?3:4;
        arch(r*Math.cos(a),-.13,r*Math.sin(a),a,length,w,greens[i%8],lean,turn,knee,
          steps,i===15?.41:i===12?.56:i%4===0?.84:1.2);
      }
    }
    for (const [x,z,dx,dz,h] of [[-.08,.066,-.047,.015,2.04],[.105,-.095,.079,-.027,1.77]]) {
      const base=h-(x<0?.253:.224),r=x<0?.022:.025;
      stalk(x,z,dx,dz,[[-.14,.015,.58],[base,.009,1.14],[h+(x<0?.081:.038),.0014,1]],3,winter?dry:olive);
      stalk(x,z,dx,dz,[[base,0,.76],[base+.013,r,.95,-.22],
        [h-.022,r*.97,1,.1],[h-.006,r*.76,1.03,.82],[h,0,1.12]],
        7,winter?[.245,.138,.066]:x<0?[.164,.052,.022]:[.126,.034,.014],true);
    }
  } else if (kind==='reed') {
    fan(6,1.25,.4,.42,.015,[olive,leaf,dry],3);
    for (let j=0;j<3;j++) {
      const x=rand()*.35-.17,z=rand()*.35-.17,dx=rand()*.22-.09,dz=rand()*.21-.1,h=1.46+.62*rand();
      stalk(x,z,dx,dz,[[-.13,.011,.51],[h+(j===0 ? .19 : 0),.004,1.03]],3,olive);
      const angle=rand()*6.28;
      for (let i=0;i<5;i++) {
        const a=angle+i*3.47,y=h*(.19+i*.151);
        arch(x+y*dx,y,z+y*dz,a,.32+.24*rand(),.013+.009*rand(),i<1?dry:i%2?olive:lime,
          .46+.39*rand(),.94+1.12*rand(),.08+.15*rand(),i>1?7:4,i===1?.59:1.2);
      }
      if (j===0) panicle(x,z,dx,dz,h);
    }
  } else if (kind==='sedge') {
    fan(15,.8,.44,.68,.014,[olive,lime,olive,dry,leaf],4);
    // The older blades drape over the lip and dip into the water.
    for (let i=0;i<7;i++) {
      const a=i*2.4;
      blade(.12*Math.cos(a),-.09,.12*Math.sin(a),a,.67,.31+.19*rand(),.79+.2*rand(),
        .014,i%3?olive:dry,4);
    }
  } else if (kind==='straw') {
    fan(11,.97,.45,.87,.011,[gold,dry],3);
    for (let j=0;j<6;j++) {
      const h=.55+rand()*.88;
      stalk(rand()*.29-.14,rand()*.29-.14,rand()*.6-.3,rand()*.5-.25,
        [[-.14,.01,.51],[h,.005,1.12]],3,dry);
    }
  } else if (kind==='herb') {
    for (let j=0;j<3;j++) {
      const x=rand()*.3-.15,z=rand()*.3-.15,dx=rand()*.31-.16,dz=rand()*.24-.12,h=.63+.44*rand();
      stalk(x,z,dx,dz,[[-.13,.009,.42],[h,.004,1]],3,leaf);
      for (let i=0;i<18;i++) {
        const y=h*(.09+i*.052),top=i>=13;
        for (const side of [0,Math.PI])
          blade(x+y*dx,y,z+y*dz,i*1.8+side,top ? .046 : .086,top ? .031 : .1+.11*rand(),top ? .009 : .106,
            top ? .016 : .024,top?(j===1?[.71,.56,.45]:purple):i%2?leaf:olive,top?1:2);
      }
    }
  }
  const g=new T.BufferGeometry();
  for (const [name,data,size] of [['position',pos,3],['normal',normal,3],['color',rgb,3],['uv',uv,2],['up01',bend,1]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  // The shared WebGPU vertex shader remaps UVs into a meadow atlas.
  // Reuse the auxiliary pair in the existing vertex layout for raw UVs.
  g.setAttribute('uv1',g.attributes.uv);
  g.setIndex(index);
  return g;
}

// up01 and grassFade go through the existing WebGPU blade and sun passes.
// Keep the roots, wind and distance fade identical in both WebGL passes.
export function plantMaterials(water,eye,fade,cover) {
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:plantMap()});
  mat.color.setScalar(1.6);
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  mat.userData.grassFade=fade;
  mat.userData.wetlandMap=cover;
  for (const m of [mat,depth]) {
    m.onBeforeCompile=shader=>{
      shader.uniforms.uTime=water.uniforms.uTime;
      shader.uniforms.uPlantEye={value:eye};
      shader.uniforms.uPlantRange={value:fade};
      shader.uniforms.uWeather=WEATHER;
      shader.uniforms.uWindStrength=WIND;
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
        attribute float up01;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec3 uPlantEye;
        uniform vec2 uPlantRange;
        uniform vec4 uWeather;
        ${GRASS_SEASON}
      `).replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;
        vec2 wind=sin(vec2(1.7,1.1)*uTime+mat2(.21,.07,.13,-.19)*root.xz);
        transformed.xz+=mat2(.066,-.023,.033,.055)*wind*up01*up01*uWindStrength;
        float fade=1.-smoothstep(uPlantRange.x,uPlantRange.y,distance(root,uPlantEye));
        transformed.y*=fade;
        transformed.xz*=smoothstep(0.,.28,fade);
      `).replace('#include <color_vertex>',`#include <color_vertex>
        vColor.rgb*=grassSeason(uWeather)*mix(vec3(.87,.86,.72),vec3(1.13,1.03,.86),smoothstep(.08,.98,up01));
      `);
      if (m!==mat) return;
      shader.uniforms.uWetland={value:cover};
      shader.uniforms.uMarshSun=water.uniforms.uSun;
      shader.vertexShader=wetlandGLSL+shader.vertexShader.replace('#include <project_vertex>',`
        vec3 probe=(instanceMatrix*vec4(transformed,1.)).xyz;
        probe.y-=root.y;
        vReedLight=reedLight(probe);
        #include <project_vertex>
      `);
      shader.fragmentShader='varying vec2 vReedLight;\n'+shader.fragmentShader
        .replace('#include <lights_lambert_pars_fragment>','#include <lights_lambert_pars_fragment>'+wetlandDirect)
        .replace('#include <lights_lambert_fragment>',`#include <lights_lambert_fragment>
          material.specularStrength=sampledDiffuseColor.a;
        `)
        .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;')
        .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
          reflectedLight.indirectDiffuse*=vReedLight.x;
          reflectedLight.directDiffuse*=vReedLight.y;
        `);
    };
  }
  return {mat,depth};
}
