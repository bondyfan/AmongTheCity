import * as T from 'three';
import { graphics,tickets } from './displays.js';
import { furniture,print } from './materials.js';

// Use the same coordinates as the interaction plan. x runs left to right
// and depth increases away from the door. Bake the meshes once, on arrival.
export function kitchenKit(site,layout,group,lighting,art=null) {
  const {r}=layout.room,fl=site.floor+.03;
  const {tiles,texture}=art ?? graphics(),ticket=art ? null : tickets();
  const solid={pos:[],idx:[],color:[],normal:[],finish:[]};
  const sheet={pos:[],idx:[],uv:[],finish:[]},status={pos:[],idx:[],uv:[]};
  const block=new T.BoxGeometry(),round=new T.CylinderGeometry(.5,.5,1,16);
  const color=new T.Color(),point=new T.Vector3(),normal=new T.Vector3();
  const shapes=new Map();
  function add(geo,x,y,a,w,h,d,c,style=0,yaw=0) {
    const {position,normal:N}=geo.attributes,base=solid.pos.length/3,cos=Math.cos(yaw),sin=Math.sin(yaw);
    color.setHex(c);
    for(let i=0;i<position.count;i++) {
      point.fromBufferAttribute(position,i);normal.fromBufferAttribute(N,i);
      const u=point.x*w,v=point.z*d;
      solid.pos.push(r.u0+x+cos*u+sin*v,fl+y+point.y*h,r.v1-a+cos*v-sin*u);
      solid.normal.push(cos*normal.x+sin*normal.z,normal.y,cos*normal.z-sin*normal.x);
      solid.color.push(color.r,color.g,color.b);solid.finish.push(style);
    }
    const ids=geo.index?.array;
    for(let i=0;i<(ids?.length??position.count);i++)solid.idx.push(base+(ids?ids[i]:i));
  }
  const box=(...args)=>add(block,...args);
  const cyl=(x,y,a,w,h,c,style)=>add(round,x,y,a,w,h,w,c,style);
  function soft(x,y,a,w,h,d,radius,c,style,yaw) {
    const key=[w,h,d,radius].join('/');
    if(!shapes.has(key)) {
      const s=new T.Shape(),u=w/2,v=h/2,t=radius;
      s.moveTo(-u+t,-v);s.lineTo(u-t,-v);s.quadraticCurveTo(u,-v,u,-v+t);
      s.lineTo(u,v-t);s.quadraticCurveTo(u,v,u-t,v);
      s.lineTo(-u+t,v);s.quadraticCurveTo(-u,v,-u,v-t);
      s.lineTo(-u,-v+t);s.quadraticCurveTo(-u,-v,-u+t,-v);
      const geo=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:4});
      shapes.set(key,geo.translate(0,0,-d/2));
    }
    add(shapes.get(key),x,y,a,1,1,1,c,style,yaw);
  }
  function panel(id,x,y,a,w,h,yaw=0) {
    const live=id==='ticket',q=live?status:sheet;
    const [u0,v0,u1,v1]=live?[0,0,1,1]:tiles[id],base=q.pos.length/3;
    const glass=id.startsWith('kiosk') ? 1 : id.startsWith('print') ? 2 : 0;
    for(const [i,j] of [[0,0],[1,0],[1,1],[0,1]]) {
      const u=(i-.5)*w;
      q.pos.push(r.u0+x+u*Math.cos(yaw),fl+y+(j-.5)*h,r.v1-a-u*Math.sin(yaw));
      q.uv.push(i?u1:u0,j?v1:v0);
      q.finish?.push(glass);
    }
    q.idx.push(base,base+1,base+2,base,base+2,base+3);
  }
  function finish() {
    const meshes=[];
    for(const [q,tex] of [[solid,null],[sheet,texture],[status,ticket?.texture]]) {
      if(!q.idx.length)continue;
      const geo=new T.BufferGeometry();
      for(const [key,arr,n] of [['position',q.pos,3],['normal',q.normal,3],['color',q.color,3],['finish',q.finish,1],['uv',q.uv,2]])
        if(arr)geo.setAttribute(key,new T.Float32BufferAttribute(arr,n));
      geo.setIndex(q.idx);
      const mat=tex?print(tex,lighting.uniforms):furniture(lighting.uniforms);
      const mesh=new T.Mesh(geo,mat);
      mesh.name=(art?.label ?? 'McDonald’s')+' '+(q===solid?'interiér':q===sheet?'menu':'výdej');
      group.add(mesh);meshes.push(mesh);
    }
    for(const g of [block,round,...shapes.values()])g.dispose();
    return {
      updateOrder(order,now){ticket?.show(order,site.key,now);},
      dispose(){
        for(const m of meshes){m.removeFromParent();m.geometry.dispose();m.material.dispose();}
        ticket?.texture.dispose();
      }
    };
  }
  return {box,cyl,soft,panel,finish};
}
