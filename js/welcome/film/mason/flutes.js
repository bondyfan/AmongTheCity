import * as T from 'three';
import { texture } from './finish.js';

const TAU=Math.PI*2;

// The two broad lands really twist around the core. Map reflections by
// normal angle, so the sky and work light stay put when the bit spins.
export function flutes(tool) {
  const pos=[], index=[], colour=[], count=24, rows=100;
  const radius=[.0091,.0091,.009,.0088,.0085,.0067,.0053,.005,.005,.0052,.0061,.0087];
  for(let i=0;i<=rows;i++) {
    const x=-.17+i*.0017;
    for(let j=0;j<count;j++) {
      const k=i*count+j, next=i*count+(j+1)%count;
      const a=j/count*TAU+x*111;
      const r=i===rows ? .0019 : i===rows-1 ? .0089 : radius[j%12];
      pos.push(x,r*Math.cos(a),r*Math.sin(a));
      const wear=(r>.0088 ? 1 : r>.0065 ? .56 : .17)*(.84+.16*Math.sin(i*12+j*.8));
      colour.push(wear,wear*.995,wear*.95);
      if (i<rows) index.push(k,next,k+count,next,next+count,k+count);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colour,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const normals=geo.attributes.normal, uv=[];
  for(let i=0;i<normals.count;i++){
    const row=Math.floor(i/count), j=i%count;
    const theta=Math.atan2(normals.getZ(i),normals.getY(i))/TAU;
    const base=j/count+(-.17+.0017*row)*111/TAU;
    uv.push(theta+Math.round(base-theta),row/rows);
  }
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const map=texture(256,(d,i,x,y)=>{
    const a=TAU*x/256;
    const sun=Math.max(0,Math.cos(a+.81))**20;
    const sky=Math.max(0,Math.cos(a-.68))**6;
    const strip=Math.max(0,Math.cos(a-1.54))**96;
    const bounce=Math.max(0,Math.cos(a-2.52))**30;
    const grind=3*Math.sin(y*17+x*.17)+6*Math.cos(y*123.7);
    d[i]=17+224*sun+110*sky+181*strip+112*bounce+grind;
    d[i+1]=20+176*sun+136*sky+190*strip+61*bounce+grind;
    d[i+2]=25+101*sun+165*sky+197*strip+35*bounce+grind;
    d[i+3]=255;
  });
  const mat=new T.MeshBasicMaterial({map,vertexColors:true});
  const bit=new T.Mesh(geo,mat);
  bit.name='mason-bit';
  tool.add(bit);
  return t=>{
    const angle=t*39-.53*Math.sin(10*t);
    bit.rotation.x=angle;
    map.offset.x=angle/TAU;
  };
}
