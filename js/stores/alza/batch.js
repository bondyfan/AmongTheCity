import * as T from 'three';
import { printSheet } from './prints.js';
import { dimmer, indoorNight } from '../../indoor-light/core.js';

function balanceLight(renderer,scene,camera,geometry,material) {
  material.color.setScalar(dimmer(indoorNight.value));
}

// One batch of solids with baked light from the ceiling grid, one of prints.
// Work in metres around the doorway to retain small details far from Pardubice.
export function fixtureBatch(group,desks) {
  const block=new T.BoxGeometry(), pin=new T.CylinderGeometry(.5,.5,1,7);
  const pos=[],rgb=[],idx=[],points=[],uv=[],faces=[];
  const m=new T.Matrix4(),v=new T.Vector3(),s=new T.Vector3(),q=new T.Quaternion(),e=new T.Euler();
  const color=new T.Color(),up=new T.Vector3(0,1,0);
  const {canvas,tiles}=printSheet(desks);

  function add(geo,x,y,z,w,h,d,c,rotation=0,light=1) {
    if(rotation!==q) q.setFromEuler(Array.isArray(rotation)?e.set(...rotation):e.set(0,rotation,0));
    m.compose(v.set(x,y,z),q,s.set(w,h,d));
    const start=pos.length/3, a=geo.attributes;
    color.setHex(c);
    for(let i=0;i<a.position.count;i++) {
      v.fromBufferAttribute(a.normal,i).applyQuaternion(q);
      const side=.83+.21*v.y+.095*v.z-.075*v.x;
      v.fromBufferAttribute(a.position,i).applyMatrix4(m);
      const bounce=.91+.18*a.position.getY(i)+.08*Math.sin(v.x*1.83)*Math.cos(v.z*2.15);
      const gain=light*side*bounce*Math.min(1,.70+v.y*.55);
      pos.push(v.x,v.y,v.z);
      rgb.push(color.r*gain,color.g*gain,color.b*gain);
    }
    for(const i of geo.index.array) idx.push(start+i);
  }
  function rod(a,b,d,c) {
    v.fromArray(b).sub(s.fromArray(a));
    const len=v.length();
    q.setFromUnitVectors(up,v.normalize());
    add(pin,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,d,len,d,c,q);
  }
  function print(key,x,y,z,w,h,yaw=0) {
    const [u0,v0,u1,v1]=tiles[key],base=points.length/3;
    for(const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) {
      const t=(a-.5)*w;
      points.push(x+t*Math.cos(yaw),y+(b-.5)*h,z-t*Math.sin(yaw));
      uv.push(a?u1:u0,b?v1:v0);
    }
    faces.push(base,base+1,base+2,base,base+2,base+3);
  }
  function finish() {
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    for (const [name,p,indices,map] of [['vybavení',pos,idx,null],['potisk',points,faces,texture]]) {
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      if(map) geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      else geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
      const mat=new T.MeshBasicMaterial({map,vertexColors:!map});
      const mesh=new T.Mesh(geo,mat);
      mesh.onBeforeRender=balanceLight;
      mesh.name='Alza.cz / '+name;
      group.add(mesh);
    }
    block.dispose();
    pin.dispose();
  }
  return {box:(...args)=>add(block,...args),rod,print,finish};
}

// Stone tiles, joint lines and soft contacts under the fixtures. This sheet
// follows the actual floor plan including the open warehouse doorway.
export function floorTiles(group,{width,depth,items,split,gate}) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const g=canvas.getContext('2d');
  g.scale(1024/width,1024/depth);
  g.translate(width/2,depth);
  g.fillStyle='#888888';
  g.fillRect(-width/2,-depth,width,depth);
  for(let i=0;i<depth/.45;i++) for(let j=0;j<=width/.9+1;j++) {
    const x=-width/2+j*.9-.45*(i%2), z=-depth+i*.45;
    const c=(z>split?186:151)+Math.round(Math.cos(i*13.4+j*9.3)*5);
    g.fillStyle='rgb('+c+','+(c-3)+','+(c-9)+')';
    g.fillRect(x,z,.889,.439);
  }
  for(const {x,z,w,d} of items) {
    for(let i=1;i<=16;i++) {
      const t=i*.025;
      g.fillStyle='rgba(15,23,29,'+(.055-i*.0033)+')';
      g.beginPath();
      g.roundRect(x-w/2-t,z-d/2-t,w+2*t,d+2*t,t);
      g.fill();
    }
  }
  for(const side of [-1,1]){
    g.fillStyle='#e7b73a';
    g.fillRect(gate+side*.78-.035,split-.5,.07,.45);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const floor=new T.Mesh(new T.PlaneGeometry(width,depth),new T.MeshBasicMaterial({map}));
  floor.name='Alza.cz / dlažba';
  floor.onBeforeRender=balanceLight;
  floor.rotation.x=-Math.PI/2;
  floor.position.set(0,.014,-depth/2);
  group.add(floor);
}
