import * as T from 'three';
import { Sculpt } from './sculpt.js';

import { grain, weather } from './finish.js';

export const bore = 1.395;
export const noise = i => (Math.sin(i*37.41+1.6)*38751.33)%1*.5+.5;

// Resolve the actual column and working deck emitted by pernerka/pit.js.
// Dimensions, finish and elevation all come from the streamed instances.
// Never change the shared instanced buffer, material or collision world.
export function locate(ctx,stage,ground) {
  const site=ctx.world?.pernerka?.root ?? ctx.scene.getObjectByName('Galerie Pernerka');
  const box=site?.getObjectByName('Pernerka / box');
  if (!box?.isInstancedMesh) throw Error('Pernerka is not streamed');
  const m=new T.Matrix4(), e=m.elements, colour=new T.Color();
  let face, width, top, floor=-Infinity;
  for(let i=0;i<box.count;i++) {
    box.getMatrixAt(i,m);
    if(e[12]===62 && e[14]===-247 && e[5]>8 && Math.abs(e[0]-.84)<.001) {
      face=e[12]-e[0]/2;
      width=e[10];
      top=e[13]+e[5]/2;
      box.getColorAt(i,colour);
      stage.userData.column=i;
    }
    if(Math.abs(e[5]-.44)<.001 && Math.abs(e[10]-10.98)<.001 &&
      Math.abs(e[12]-61)<e[0]/2 && Math.abs(e[14]+247)<e[10]/2 && e[13]+e[5]/2>floor) {
      floor=e[13]+e[5]/2;
      stage.userData.slab=i;
    }
  }
  if (face==null) throw Error('Pernerka column not found');
  const y=Number.isFinite(floor) ? site.position.y+floor : ground(face-1,-247);
  stage.position.set(face,y,-247);
  return {colour,width,height:site.position.y+top-y};
}

// A thin relief bound to the west face of the concrete, with board seams,
// exposed grain and pores picked up by low grazing light.
function concrete(parent,material,{colour,width,height}) {
  const g=new T.PlaneGeometry(width-.002,2.4,64,96);
  const {position:p,uv}=g.attributes, rgb=[];
  for(let i=0;i<p.count;i++) {
    const z=p.getX(i), q=p.getY(i);
    const y=q>.45 ? .45+(q-.45)*(height-bore-.45)/.75 :
      q<-.45 ? -.45+(q+.45)*(bore-.45)/.75 : q;
    p.setY(i,y);
    const seam=Math.abs(y+.088+.0011*Math.sin(z*61));
    const variation=.049*Math.sin(z*61+y*15)+.045*Math.sin(z*94-y*51)+noise(i)*.11;
    const edge=T.MathUtils.smoothstep(seam,0,.016);
    const beam=1-T.MathUtils.smoothstep(Math.abs(y-z*.41-.092),.048,.41);
    const light=.19+beam*(.62+.31*Math.tanh((y-z*.36+.052)*18)+variation);
    const scale=(.64+.36*edge)*light;
    const cool=beam*(1-T.MathUtils.smoothstep(light,0,1.3));
    rgb.push(colour.r*scale*(1.15-.49*cool),colour.g*scale*.9,colour.b*scale*(.67+.78*cool));
    p.setZ(i,.00022+.00074*noise(i*3)+.0009*(1-edge));
    uv.setXY(i,z*5.7+y*.34,y*5.7);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.computeVertexNormals();
  const mat=material.clone();
  mat.map=grain(true);
  const wall=new T.Mesh(g,mat);
  wall.name='mason-concrete';
  wall.rotation.y=-Math.PI/2;
  wall.position.y=bore;
  parent.add(wall);
  return wall;
}

// Soft shadow from the bit on the column, widening towards the chuck.
function penumbra(parent) {
  const n=64, data=new Uint8Array(n*n*4);
  for (let i=0;i<n*n;i++) {
    const x=(i%n+.5)/n, y=1-((i>>6)+.5)/n;
    const r=.024+.42*y;
    const d=(x-.79+.52*y)/r;
    const fade=Math.min(1,y*54)*(1-y)**1.5;
    data[i*4+3]=Math.round(174*fade*Math.exp(-d*d*2));
  }
  const map=new T.DataTexture(data,n,n);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  const shadow=new T.Mesh(new T.PlaneGeometry(.31,.31),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  shadow.name='mason-shadow';
  shadow.rotation.y=-Math.PI/2;
  shadow.renderOrder=-1;
  parent.add(shadow);
  return shadow;
}

export function pier(parent,material,site) {
  const wall=concrete(parent,material,site);
  const mark=new Sculpt();
  for (const sign of [-1,1]) {
    for(let i=0;i<12;i++){
      const d=(.004+i*.0023)*sign, h=.0004*noise(i);
      if (i!==7) mark.rod(0xa4391b,[-.0012,bore+d,h],[-.0012,bore+d+.0025*sign,h],.00078,.0006,5);
      mark.rod(0xb44519,[-.0013,bore+h,d],[-.0013,bore+h,d+.0025*sign],.00061,.00085,5);
    }
  }
  mark.finish(parent,'mason-chalk',material);
  const cut=new Sculpt();
  // Irregular spalling at the lip. The inside falls into deep occlusion.
  cut.loft(0x17181a,[
    [0,0],[.0003,.017,.017,0,0,0x756b61],[.001,.014,.014,0,0,0xb5ab9b],
    [.002,.011,.011,0,0,0x786952],[.0023,.009,.009,0,0,0x1d1b19],
    [.0024,.0075,.0075,0,0,0x090807],[.0025,0],
  ],48,1,p=>{
    const f=Math.round(Math.atan2(p.z,p.x)*24/Math.PI);
    const r=1+(p.y<.002 ? .56 : .082)*(noise(f)-.5);
    const relief=p.y<.0023 ? .0018*noise(f+301*p.y) : 0;
    p.set(-p.y-relief,p.x*r,p.z*r);
  });
  const hole=weather(cut.finish(parent,'mason-hole',wall.material),12);
  const {color}=hole.geometry.attributes;
  for(let i=0;i<color.count;i++) {
    const k=.48+1.6*noise(i);
    color.setXYZ(i,color.getX(i)*k,color.getY(i)*k,color.getZ(i)*k);
  }
  hole.position.set(-.0011,bore,0);
  return {hole,wall,shadow:penumbra(parent)};
}
