import * as T from 'three';
import { rnd } from './treeshapes.js';
import { CHUNK } from './config.js';
import { WEATHER } from './weather-material.js';

// A tangle of bent blades, a fallen fork and folded leaves. Placed in the
// existing clear forest cells. No additional colliders or shadow casters.
export function brushModel() {
  const pos=[],col=[];
  function tri(a,b,c,one,two,three) {
    for(const v of [a,b,c]) pos.push(...v);
    for(const hex of [one,two,three]) {
      const t=new T.Color(hex);
      col.push(t.r,t.g,t.b);
    }
  }
  const dark=0x493822, pale=0xac9d5a, green=0x7d913b;
  for(let i=0;i<34;i++) {
    const a=2.4*i, c=Math.cos(a),s=Math.sin(a);
    const r=.12+.34*rnd(i,4), h=.1+.29*rnd(i,7);
    const w=.009+.016*rnd(i,6);
    const x=-.22+.12*rnd(i,17), z=.19+.12*rnd(i,14);
    const l=[x-s*w,-.06,z+c*w], b=[x+s*w,-.06,z-c*w];
    const m=[x+r*c*.36,h*.77,z+r*s*.36], n=[m[0]+s*w,m[1],m[2]-c*w];
    const end=[x+r*c,h*(.42+.81*rnd(i,11)),z+r*s];
    const mid=i%3?green:pale;
    tri(l,b,m,dark,dark,mid);
    tri(m,b,n,mid,dark,green);
    tri(m,n,end,mid,green,0xdec689);
  }
  for(let i=0;i<23;i++){
    const a=i*2.4, r=.14+.46*rnd(i,12), c=Math.cos(a),s=Math.sin(a);
    const x=c*r,z=s*r;
    const dx=Math.cos(i*13.9)*.07,dz=Math.sin(i*13.9)*.07;
    const m=[x,.044,z], tip=[x+dx,.015,z+dz], foot=[x-dx,-.021,z-dz];
    for(const k of [-.57,.57]){
      const edge=[x-k*dz,.022*rnd(i,1),z+k*dx];
      tri(edge,m,tip,dark,0xb27c41,pale);
      tri(edge,foot,m,0x94582f,dark,0xb27c41);
    }
  }
  function stick(a,b,r,t) {
    const ring=(p,k,j)=>[p[0],p[1]+Math.sin(j)*k,p[2]+Math.cos(j)*k];
    for(let i=0;i<5;i++){
      const u=i*Math.PI*.4,v=(i+1)*Math.PI*.4;
      const A=ring(a,r,u),B=ring(a,r,v),C=ring(b,t,u),D=ring(b,t,v);
      tri(A,B,C,dark,0x716049,0x58452f);
      tri(C,B,D,0x58452f,0x716049,dark);
    }
  }
  const elbow=[.09,.053,-.08];
  stick([-.59,-.009,-.15],elbow,.043,.033);
  stick(elbow,[.67,.022,-.22],.033,.014);
  stick(elbow,[.39,.015,.25],.023,.008);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(col,3));
  g.computeVertexNormals();
  return g;
}

export function brushMaterial() {
  const m=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  m.onBeforeCompile=sh=>{
    sh.uniforms.uWeather=WEATHER;
    sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 foot=(modelMatrix*instanceMatrix[3]).xyz;
      transformed*=1.-smoothstep(17.,29.,distance(cameraPosition.xz,foot.xz));
    `);
    sh.fragmentShader='uniform vec4 uWeather;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float blade=smoothstep(.02,.11,vColor.g-vColor.r);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.8,.7,.62),blade*uWeather.z);
      diffuseColor.rgb*=1.-.24*uWeather.y;
    `);
  };
  return m;
}

// The extra margin accounts for the six metre population step and a
// third-person camera behind the player. Check the four adjacent cells too.
export function eachBrush(cells,terrain,x,z,put) {
  const R=42, grid=3;
  for(const {cx,cz,wood} of cells.values()) {
    if(!wood) continue;
    const x0=cx*CHUNK,z0=cz*CHUNK;
    if(x<x0-R||x>x0+CHUNK+R||z<z0-R||z>z0+CHUNK+R)continue;
    for(let i=0;i<CHUNK;i+=grid)for(let j=0;j<CHUNK;j+=grid) {
      const id=((Math.imul(x0+i,1640531513)^Math.imul(z0+j,73856093))>>>0)%1000003;
      if(rnd(id,1)>.53)continue;
      const u=i+.4+2.2*rnd(id,2),v=j+.4+2.2*rnd(id,3);
      const X=x0+u,Z=z0+v;
      if((x-X)**2+(z-Z)**2>R*R)continue;
      const at=Math.floor(u)+CHUNK*Math.floor(v);
      if(u<1||v<1||u>=CHUNK-1||v>=CHUNK-1||!wood[at]||
        !wood[at-1]||!wood[at+1]||!wood[at-CHUNK]||!wood[at+CHUNK]) continue;
      const y=terrain.heightAt(X,Z);
      const sx=terrain.heightAt(X+.5,Z)-terrain.heightAt(X-.5,Z);
      const sz=terrain.heightAt(X,Z+.5)-terrain.heightAt(X,Z-.5);
      if(!Number.isFinite(y)||!(sx*sx+sz*sz<.25))continue;
      const r=.5+.76*rnd(id,7);
      put({x:X,z:Z,y:y+.006,sx,sz,r,h:r*(.55+.53*rnd(id,4)),
        depth:r*(.66+.48*rnd(id,5)),yaw:6.283*rnd(id,6)},.67+.78*rnd(id,8));
    }
  }
}
