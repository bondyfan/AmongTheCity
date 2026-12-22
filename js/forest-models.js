import * as T from 'three';
import { rnd } from './treeshapes.js';
import { WEATHER, weatherGround } from './weather-material.js';

// A broken stone has planes running through it. Clip the radial profile
// against a handful of angled cuts before carving a bedding seam. Shared
// vertices get the same displacement on both sides, including the UV seam.
export function rockModel(variant) {
  const g = new T.IcosahedronGeometry(1,variant === 0 ? 1 : 3);
  const p = g.attributes.position, n = g.attributes.normal;
  const seed = 576+variant*19, v = new T.Vector3(), cuts = [];
  for (let i=0; i<10; i++) {
    const a=2.4*i;
    cuts.push(new T.Vector3(Math.cos(a),1.6*rnd(seed,i)-.42,Math.sin(a))
      .normalize().multiplyScalar(1.02+.32*rnd(seed,i+10)));
  }
  cuts.push(new T.Vector3(.26*variant-.5,1.3,-.17));
  for (let i=0; i<p.count; i++) {
    v.fromBufferAttribute(p,i);
    let extent=.92;
    for (const plane of cuts) extent=Math.max(extent,plane.dot(v));
    const {x,y,z}=v;
    const seam = Math.abs(y+.23*x-.16*z-.23+.12*Math.sin(variant*5));
    const chip = .043*Math.sin(10*x-13*z)*Math.cos(17*y+variant);
    const edge = 1-.09*Math.max(0,1-seam*9);
    v.multiplyScalar(edge*(.98+chip)/extent);
    p.setXYZ(i,v.x,.14+1.04*v.y,v.z);
  }
  // Soften the surface between chips but keep the fracture planes visible.
  const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3();
  for (let i=0; i<p.count; i+=3) {
    a.fromBufferAttribute(p,i);
    b.fromBufferAttribute(p,i+1).sub(a);
    c.fromBufferAttribute(p,i+2).sub(a);
    b.cross(c).normalize();
    for (let k=i; k<i+3; k++) {
      v.fromBufferAttribute(n,k).lerp(b,.76).normalize();
      n.setXYZ(k,v.x,v.y,v.z);
    }
  }
  g.computeBoundingSphere();
  return g;
}

// Three projections share the terrain's filtered noise. The first channel
// breaks up mineral bands, the second is fine grit. Snow and moss gather on
// ledges, with a damp band at the foot that fades into the contact shadow.
export function rockMaterial() {
  const mat = new T.MeshLambertMaterial();
  mat.customProgramCacheKey = () => 'atc-forest-rock';
  mat.onBeforeCompile = shader => {
    weatherGround(shader);
    const varyings = 'varying vec3 vSlab, vFace;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vSlab=position;
      vFace=normal;
    `);
    shader.fragmentShader = varyings + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 weights = abs(normalize(vFace));
      weights *= weights;
      vec3 q = vSlab*.72 + 9.0*vColor.rgb;
      vec2 grain = texture2D(uBanks,q.yz).rg*weights.x
                 + texture2D(uBanks,q.xz).rg*weights.y
                 + texture2D(uBanks,q.xy).rg*weights.z;
      vec2 fine = texture2D(uBanks,(q.xy+vec2(.73,-.6)*q.z)*4.6).rg;
      float plane = dot(vSlab,vec3(.23,1.,-.16));
      float layer = abs(plane-.24+.24*(grain.x-.5)+.064*(fine.x-.5)-.17*sin(q.y*3.+q.z));
      float vein = abs(sin(plane*14.+grain.x*3.2));
      float mineral = smoothstep(.83,.94,grain.y)+.65*smoothstep(.71,.95,fine.y);
      float noise = grain.x + .46*(fine.x-.5) + .17*(grain.y-.5);
      float slope = normalize(vFace).y;
      float moss = smoothstep(.58,.68,noise+.19*slope+.11*vFace.z-.06);
      vec3 rock = diffuseColor.rgb*(.43+.75*noise+.22*grain.y+.16*fine.y+.43*mineral);
      rock *= .81+.19*smoothstep(.01,.20,vein);
      rock *= 1.-.52*smoothstep(.26,.65,fine.x)*(1.-smoothstep(.004,.024,layer));
      vec3 cushion = mix(vec3(.032,.046,.017),vec3(.21,.255,.070),grain.y*.55+fine.x*.45);
      vec3 tone = mix(rock,cushion,moss*.92);
      float fleck = smoothstep(.74,.82,fine.x+.19*(grain.x-.5));
      tone = mix(tone,vec3(.37,.40,.245),fleck*.52);
      tone *= 1.-uWeather.y*.25;
      float up = dot(normalize(vNormal),viewMatrix[1].xyz);
      float frost = smoothstep(.09,.36,up)*smoothstep(.15,.64,up+.77*(noise-.5))*uWeather.x;
      tone = mix(tone,vec3(.76,.815,.88)*(.83+.16*grain.r+.14*fine.y),frost);
      diffuseColor.rgb = tone*(.56+.56*smoothstep(-.04,.47,vSlab.y));
    `);
  };
  return mat;
}

// A rosette of divided fronds. Each leaflet has a lighter tip and a folded
// spine. The two sides of a frond are slightly staggered along its stem.
export function fernModel() {
  const pos=[], col=[];
  const base=new T.Color(0x314422), leaf=new T.Color(0x647b32), tip=new T.Color(0xa6aa51);
  function tri(a,b,c,one,two,three) {
    for (const p of [a,b,c]) pos.push(p.x,p.y,p.z);
    for (const t of [one,two,three]) col.push(t.r,t.g,t.b);
  }
  for (let j=0; j<10; j++) {
    const yaw = j*2.4;
    const out = new T.Vector3(Math.cos(yaw),0,Math.sin(yaw));
    const side = new T.Vector3(-out.z,0,out.x);
    const h = .32+.31*rnd(j,54), span = .17+.38*rnd(j,82);
    function point(t,lift=0) {
      const v=out.clone().multiplyScalar(span*(.48*t+.52*t*t));
      v.y=h*(1.9*t-1.28*t*t)+lift-.04;
      return v;
    }
    const edge = leaf.clone().lerp(tip,rnd(j,17)*.65);
    for (let i=0; i<10; i++) {
      const t=i*.1, a=point(t), b=point(t+.1);
      const left = a.clone().addScaledVector(side,-.005), right = a.clone().addScaledVector(side,.005);
      tri(left,right,b,base,base,edge);
      tri(right,b,b.clone().addScaledVector(side,.005),base,edge,leaf);
      if (i<2) continue;
      for (const s of [-1,1]) {
        const at=t+.016*s, w=(.032+.064*Math.sin(t*3.4))*(.8+.35*rnd(i,j));
        const l=point(at), r=point(at+.087);
        const mid=point(at+.09,.018).addScaledVector(side,s*w*.62);
        const end=point(at+.13,-.014).addScaledVector(side,s*w);
        tri(l,mid,r,base,leaf,edge);
        tri(r,mid,end,edge,leaf,tip);
        tri(mid,l,end,leaf,base,edge);
      }
    }
  }
  // Sedge rises through the collapsed fronds. Some of last year's copper
  // leaves still sit just above the ground between its clumps.
  const rust=new T.Color(0x905835), straw=new T.Color(0xc49352);
  for (let j=0; j<18; j++) {
    const angle=j*2.4, r=.14+.36*rnd(j,9);
    const v=new T.Vector3(r*Math.cos(angle),-.046,r*Math.sin(angle));
    for (let i=0; i<10; i++) {
      const yaw=angle+i*2.4, cos=Math.cos(yaw), sin=Math.sin(yaw);
      const start=v.clone().add(new T.Vector3(cos*.04,0,sin*.04));
      const up=start.clone().add(new T.Vector3(cos*.08,.09+.21*rnd(j,i+60),sin*.08));
      const s=new T.Vector3(-sin*.013,0,cos*.013);
      tri(start.clone().sub(s),start.clone().add(s),up,base,base,i>7 ? straw : tip);
    }
    v.y=.023;
    const along=new T.Vector3(.13*Math.sin(angle),.007,-.13*Math.cos(angle));
    const side=new T.Vector3(-along.z*.26,.012,along.x*.26);
    const mid=v.clone().addScaledVector(along,.52);
    const end=v.clone().add(along);
    tri(v,mid.clone().add(side),end,rust,straw,rust);
    tri(v,end,mid.clone().sub(side),rust,straw,rust);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
  geo.computeVertexNormals();
  return geo;
}

export function fernMaterial() {
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide, vertexColors:true});
  mat.customProgramCacheKey = () => 'atc-forest-fern';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uWeather=WEATHER;
    shader.fragmentShader='uniform vec4 uWeather;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float straw=max(.76*uWeather.z,uWeather.x);
      diffuseColor.rgb*=mix(vec3(1.+.18*uWeather.w,1.,1.),vec3(1.5,.57,.45),straw);
      float up=dot(normalize(vNormal),viewMatrix[1].xyz)*(gl_FrontFacing ? 1. : -1.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.67,.71),.58*uWeather.x*smoothstep(.15,.86,up));
    `);
  };
  return mat;
}

export function shadowMaterial() {
  const mat = new T.MeshBasicMaterial({color:0x100f09,transparent:true,opacity:.39,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  mat.customProgramCacheKey = () => 'atc-forest-contact';
  mat.onBeforeCompile = shader => {
    weatherGround(shader);
    shader.vertexShader = 'varying vec2 vContact;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vContact=position.xz;
    `);
    shader.fragmentShader='varying vec2 vContact;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 grain=texture2D(uBanks,vContact*.94).rg;
      float edge=dot(vContact,vContact)+.21*(grain.r-.5);
      diffuseColor.a*=(1.-smoothstep(.20,.98,edge))*(.84+.35*grain.g)*(1.+.17*uWeather.x);
    `);
  };
  return mat;
}
