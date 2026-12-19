import * as T from 'three';
import { SIT_DROP } from '../seating.js';

export const types = [
  {id:'rib', name:'Nafukovací člun', len:4.65, beam:2, speed:14, thrust:4.7, turn:1.04, seat:[0,.59,.65]},
  {id:'sport', name:'Dřevěný motorový člun', len:6.25, beam:2.22, speed:19, thrust:4.1, turn:.76, seat:[.43,.57,.07]},
  {id:'cabin', name:'Kajutová loď', len:7.7, beam:2.7, speed:8, thrust:1.75, turn:.49, seat:[.38,.8,-.52]},
];

const white=0xefe9dc, black=0x202731, rubber=0x343e45, steel=0xabb9c2, navy=0x133352;
const orange=0xf45221, oak=0xb06a36;
const cache=new Map();
const up=new T.Vector3(0,1,0);

// Bake hull, fittings and upholstery into one coloured mesh, plus glass.
// Local forward is -Z. The origin lies on the design waterline.
function build(type) {
  const opaque={p:[],n:[],c:[]}, glass={p:[],n:[],c:[]};
  function add(geo,col,group=opaque) {
    const {position:p,normal:n}=geo.attributes, index=geo.index, c=new T.Color(col);
    for(let i=0;i<(index?.count??p.count);i++) {
      const k=index?index.getX(i):i;
      group.p.push(p.getX(k),p.getY(k),p.getZ(k));
      group.n.push(n.getX(k),n.getY(k),n.getZ(k));
      group.c.push(c.r,c.g,c.b);
    }
    geo.dispose();
  }
  function box(x,y,z,w,h,d,c,tilt=0,group) {
    add(new T.BoxGeometry(w,h,d).rotateX(tilt).translate(x,y,z),c,group);
  }
  function tube(a,b,r,c,segments=8) {
    const d=new T.Vector3(...b).sub(new T.Vector3(...a));
    if(d.length()<.001) return;
    const g=new T.CylinderGeometry(r,r,d.length(),segments);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d.normalize()));
    add(g.translate(...a.map((v,i)=>(v+b[i])/2)),c);
  }
  function rail(points,r,c) {
    for(let i=1;i<points.length;i++) tube(points[i-1],points[i],r,c);
  }
  function strip(a,b,c) {
    const p=[];
    for(let i=1;i<a.length;i++) p.push(...a[i-1],...b[i-1],...b[i],...a[i-1],...b[i],...a[i]);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.computeVertexNormals();add(g,c);
  }
  const rib=type.id==='rib', sport=type.id==='sport', cabin=type.id==='cabin';
  const half=type.beam/2, L=type.len/2, H=cabin ? .72 : rib ? .34 : .53;
  const [sx,sy,sz]=type.seat;
  const skin=rib?rubber:sport?0x833720:navy;
  const profile=[[-1,.012,.22],[-.93,.31,.16],[-.78,.6,.1],[-.56,.81,.052],[-.3,.96,.015],[0,1,0],[.44,.992,0],[.8,.935,.025],[1,.87,.045]];
  const line=(x,y,bend=0)=>profile.map(([u,f,h])=>[x*f*half,y+h*bend,u*L]);
  for(const s of [-1,1]) {
    const x=s*(rib ? .80 : 1);
    strip(line(0,-.42,3),line(x*.82,-.075,1.3),skin);
    strip(line(x*.82,-.075,1.3),line(x*.87,.035,1),cabin?0xae322b:white);
    strip(line(x*.87,.035,1),line(x,H-.085,1),skin);
    strip(line(x,H-.085,1),line(x,H,1),rib?orange:white);
    strip(line(x,H,1),line(x*.82,H,1),sport?oak:white);
    strip(line(x*.82,H,1),line(x*.82,.115),sport?0x833720:white);
    strip(line(x*.82,.115),line(0,.115),rib?rubber:oak);
    strip(line(x*.82,H,1).slice(0,4),line(0,H,1).slice(0,4),sport?oak:white);
    rail(line(x,H-.035,1),.027,black);
    if(rib) {
      const collar=line(.766*s,.32,.6);
      rail(collar,.223,orange);
      for(const p of collar.slice(0,-1)) add(new T.SphereGeometry(.222,10,8).translate(...p),orange);
      rail(line(.99*s,.32,.6),.028,rubber);
      for(const i of [3,5,6,7]) {
        const [px,py,pz]=collar[i];
        tube([px,py,pz-.045],[px,py,pz+.045],.235,rubber,14);
      }
      rail(line(.77*s,.55,.6).slice(2,8),.017,black);
    } else {
      const railPts=line(s*.975,H+(cabin ? .46 : .18),1).slice(0,cabin?9:5);
      rail(railPts,.019,steel);
      for(const [x,y,z] of railPts.slice(1)) tube([x,y,z],[x,y-(cabin ? .46 : .18),z],.015,steel);
      for(const f of [.52,.82]) {
        const z=L*f;
        tube([s*half*.91,H+.1,z],[s*half*.96,H-.24,z],.05,white);
        box(s*half*.9,H+.07,z,.06,.05,.22,steel);
      }
    }
    const navX=s*half*.75;
    box(navX,H+.08,-L*.43,.08,.07,.155,s<0?0xd42021:0x159266);
    if(sport) {
      for(let j=1;j<=6;j++) rail(line(s,H-j*.065,.87),.006,0xd18c52);
      box(.43*s,.475,.1,.69,.19,.59,white);
      box(.43*s,.688,.36,.71,.55,.17,white,.14);
      box(.43*s,.74,.27,.68,.072,.036,0xb2472b,.14);
    }
  }
  const sternW=half*(rib?1.32:1.61);
  box(0,H*.5-.045,L-.03,sternW,H+.17,.085,skin);
  box(0,H+.019,L-.055,sternW,.059,.18,rib?black:oak);
  if(!rib) {
    for(let i=-5;i<=5;i++) box(i*.14,.12,L*.34,.132,.025,L*1.12,i%2?oak:0xa46030);
    box(0,.4,L*.78,half*1.36,.4,.55,white);
    box(0,.66,L*.86,half*1.37,.39,.17,white);
    box(0,.105,L+.14,half*1.44,.08,.34,oak);
    for(const x of [-.48,.48]) tube([x,.04,L],[x,-.01,L+.22],.07,steel);
  }
  if(rib) {
    box(0,.33,.72,.72,.42,.55,black);
    box(0,.542,.72,.77,.1,.58,rubber);
    box(0,.74,.99,.78,.36,.135,black,.12);
    tube([0,-.36,L+.25],[0,.6,L+.25],.104,black);
    box(0,.52,L+.215,.45,.58,.54,black,-.1);
    box(0,.61,L+.49,.36,.048,.03,orange);
    box(0,.23,L,.27,.14,.56,steel);
    rail([[-.59,H,1.6],[-.59,1.14,1.6],[.59,1.14,1.6],[.59,H,1.6]],.037,steel);
  }
  const dz=sz-.64, dash=sy+.39;
  box(0,(dash+.12)/2,dz,rib ? .68 : half*1.5,dash-.12,.31,rib?white:skin);
  box(sx,dash-.11,dz+.17,.46,.23,.062,black,.1);
  for(const i of [-1,0,1]) tube([sx+i*.117,dash-.09,dz+.18],[sx+i*.117,dash-.09,dz+.216],.045,white,12);
  add(new T.TorusGeometry(.164,.019,6,20).rotateX(-.52).translate(sx,dash-.075,dz+.29),black);
  for(const i of [-1,1]) tube([sx,dash-.075,dz+.26],[sx+i*.157,dash-.075,dz+.29],.017,steel);
  tube([sx,dash-.08,dz+.13],[sx,dash-.075,dz+.29],.04,black);
  const winWidth=rib ? .67 : cabin?1.77:1.84, wh=cabin ? .92 : rib ? .42 : .43;
  const winZ=cabin?-1.5:dz;
  box(0,dash+wh*.47,winZ,winWidth,wh,.034,0x61929e,.35,glass);
  for(const s of [-1,0,1]) {
    const x=s*winWidth/2;
    tube([x,dash,winZ-wh*.18],[x,dash+wh*.94,winZ+wh*.18],.021,steel);
  }
  tube([-winWidth/2,dash+wh*.94,winZ+wh*.18],[winWidth/2,dash+wh*.94,winZ+wh*.18],.025,steel);
  if(cabin) {
    box(sx,.48,sz,.54,.57,.48,navy);
    box(sx,.76,sz,.64,.105,.52,white);
    box(sx,1,sz+.24,.64,.55,.15,navy);
    box(0,.87,-1.47,1.86,.64,.44,white);
    box(0,.6,-1.94,1.79,.61,.8,white);
    box(0,2.095,-.45,2.08,.14,2.42,white);
    box(0,2.17,-.45,1.98,.034,2.32,navy);
    for(const s of [-1,1]) {
      box(s*.895,.88,-.52,.11,.56,1.95,white);
      box(s*.895,1.58,-.52,.022,.86,1.78,0x6996a3,0,glass);
      for(const z of [.43,-.35,-1.31]) box(s*.9,1.58,z,.075,.94,.085,white);
      box(s*.9,1.19,-.45,.09,.08,1.88,navy);
      for(const z of [1.35,2.32]) tube([s*1.2,.68,z],[s*1.2,1.09,z],.02,steel);
    }
    box(-.43,1.21,.38,.84,1.69,.13,white);
    add(new T.TorusGeometry(.255,.067,8,24).translate(-.43,1.42,.51),orange);
    for(let i=0;i<4;i++) add(new T.TorusGeometry(.255,.069,8,3,.32).rotateZ(i*Math.PI/2-.16).translate(-.43,1.42,.51),white);
    tube([0,2.18,-.14],[0,2.62,-.14],.032,steel);
    tube([0,2.37,-.14],[0,2.51,-.14],.19,white,16);
    tube([-.55,2.15,.22],[-.55,3,.43],.012,black);
  }
  const root=new T.Group();
  for(const b of [opaque,glass]) {
    const geo=new T.BufferGeometry();
    for(const [name,arr] of [['position',b.p],['normal',b.n],['color',b.c]])
      geo.setAttribute(name,new T.Float32BufferAttribute(arr,3));
    const tint=b===glass;
    const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
      transparent:tint,opacity:tint ? .44 : 1,depthWrite:!tint,roughness:tint ? .12 : .52,metalness:tint ? .24 : .12});
    const mesh=new T.Mesh(geo,m);
    mesh.castShadow=!tint; mesh.receiveShadow=true; root.add(mesh);
  }
  return root;
}

export function boatModel(type) {
  if(!cache.has(type)) cache.set(type,build(type));
  const mesh=cache.get(type).clone();
  mesh.name='boat-'+type.id;
  return mesh;
}

export function helm(cit,type) {
  const [x,y,z]=type.seat;
  cit.group.position.set(x,y-SIT_DROP,z);
  cit.group.rotation.set(0,0,0);
  cit.sitPose(1,1);
  const p=cit.parts;
  p.torso.rotation.x=-.11;
  for(const s of ['L','R']) {
    p['knee'+s].rotation.x=-1.2;
    p['foot'+s].rotation.x=-.25;
    p['arm'+s].rotation.x=.74;
    p['elbow'+s].rotation.x=.99;
  }
}
