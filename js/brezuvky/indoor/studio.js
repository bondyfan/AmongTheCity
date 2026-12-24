import { roomField, contact, pool, daylight } from '../../indoor-light/field.js';
import { hotelMaterial } from './surfaces.js';

export const WOOD=1, BRASS=2, LAMP=3, TILE=4, RUG=5, FABRIC=6, STONE=7,
  WATER=8, SPA=9, WINDOW=10, DISCO=11, RED=12, LAMP_ROOM=13, LANDSCAPE=14,
  LIMESTONE=15, LEAF=16, STREAM=17, SPRAY=18, DECK=19;
export const oak=0x9b4830, walnut=0x4c241c, gold=0xc99a51, black=0x211c23, ivory=0xefe3ca;
export const half=Math.PI/2;

// One indexed batch per static zone or movable object. Keep metre coordinates
// for surface patterns, light pools and contact shadows across adjoining pieces.
export function studio(T,root) {
  const boxGeo=new T.BoxGeometry(), cylGeo=new T.CylinderGeometry(.5,.5,1,12);
  const ballGeo=new T.SphereGeometry(.5,10,7), stoneGeo=new T.DodecahedronGeometry(.5);
  const potGeo=new T.CylinderGeometry(.5,.36,1,16), coneGeo=new T.CylinderGeometry(.18,.5,1,20);
  const field=roomField(-5.3,-11,29,10.6,3,9);
  const pos=[],nor=[],colors=[],style=[],idx=[],solids=[],labels=[];
  const point=new T.Vector3(),normal=new T.Vector3(),euler=new T.Euler(),tint=new T.Color();
  const mat=hotelMaterial(T,field);
  const clock=mat.userData.clock.value;
  let seed=81;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function add(geo,x,y,z,w,h,d,c,finish=0,rx=0,ry=0,rz=0) {
    const {position,normal:N}=geo.attributes, offset=pos.length/3;
    euler.set(rx,ry,rz,'YXZ');
    tint.set(c);
    for(let i=0;i<position.count;i++) {
      point.fromBufferAttribute(position,i);
      point.set(point.x*w,point.y*h,point.z*d).applyEuler(euler);
      pos.push(x+point.x,y+point.y,z+point.z);
      normal.fromBufferAttribute(N,i);
      normal.set(normal.x/w,normal.y/h,normal.z/d).normalize().applyEuler(euler);
      nor.push(normal.x,normal.y,normal.z);
      colors.push(tint.r,tint.g,tint.b);
      style.push(finish);
    }
    if(geo.index)for(const i of geo.index.array)idx.push(i+offset);
    else for(let i=0;i<position.count;i++)idx.push(offset+i);
  }
  const box=(...a)=>add(boxGeo,...a), cyl=(...a)=>add(cylGeo,...a), ball=(...a)=>add(ballGeo,...a);
  const pot=(...a)=>add(potGeo,...a),cone=(...a)=>add(coneGeo,...a),rock=(...a)=>add(stoneGeo,...a);
  function rod(x,y,z,X,Y,Z,r,c,f=BRASS) {
    const dx=X-x,dy=Y-y,dz=Z-z;
    cyl((x+X)/2,(y+Y)/2,(z+Z)/2,r,Math.hypot(dx,dy,dz),r,c,f,
      Math.atan2(Math.hypot(dx,dz),dy),Math.atan2(dx,dz));
  }
  function block(x,z,w,d,y1,y0=0) {
    solids.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2,y0,y1});
    if(y0<.12 || Math.abs(y0-3.15)<.1 || Math.abs(y0-6.3)<.1)
      contact(field.paint,{u:x,v:z,w:w/2,d:d/2},y0>6?2:y0>3?1:0,y1-y0>1.8);
  }
  function solid(x,y,z,w,h,d,c,f) {
    box(x,y,z,w,h,d,c,f);
    block(x,z,w,d,y+h/2,y-h/2);
  }
  function light(x,z,power=1,w=.08,d=.08,n=0) {
    pool(field.paint,{u:x,v:z,w,d,power,n});
  }
  function sun(x,z,w,d) {daylight(field.paint,{u:x,v:z,w,d});}
  function lamp(x,z,y=3.12,size=.22,c=0xffdb9f) {
    cyl(x,y-.04,z,size+.07,.08,size+.07,black,BRASS);
    cyl(x,y-.085,z,size,.02,size,c,LAMP);
    light(x,z,1,.08,.08,y>7?2:y>4?1:0);
  }
  function label(title,x,y,z,w,h,yaw=0,ink='#ffe6a4',base='#351119',font='bold Georgia') {
    const canvas=document.createElement('canvas');
    canvas.width=768;canvas.height=Math.round(768*h/w);
    const ctx=canvas.getContext('2d'),H=canvas.height;
    ctx.fillStyle=base;ctx.fillRect(0,0,768,H);
    ctx.strokeStyle=ink;ctx.lineWidth=3;ctx.strokeRect(7,7,754,H-14);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle=ink;
    ctx.font=font.replace(' ', ' '+Math.round(H*.63)+'px ');
    ctx.fillText(title,384,H*.54,720);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,toneMapped:false}));
    mesh.position.set(x,y,z);mesh.rotation.y=yaw;
    root.add(mesh);labels.push(mesh);
  }
  function flush(name) {
    const geo=new T.BufferGeometry();
    for(const [key,data,n] of [['position',pos,3],['normal',nor,3],['color',colors,3],['surface',style,1]]) {
      geo.setAttribute(key,new T.Float32BufferAttribute(data,n));
      data.length=0;
    }
    geo.setIndex(idx);idx.length=0;
    const mesh=new T.Mesh(geo,mat);
    mesh.name=name;root.add(mesh);
    return mesh;
  }
  function dispose() {
    mat.dispose();
    for(const g of [boxGeo,cylGeo,ballGeo,stoneGeo,potGeo,coneGeo])g.dispose();
    for(const mesh of labels) {
      mesh.material.map.dispose();mesh.material.dispose();
    }
    for(const m of root.children)m.geometry?.dispose();
    root.clear();root.removeFromParent();
  }
  return {T,root,clock,lights:mat.userData.lights,add,box,cyl,ball,pot,cone,rock,rod,block,solid,light,sun,lamp,label,flush,random,solids,dispose};
}
