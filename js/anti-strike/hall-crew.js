import * as T from 'three';
import { HALL, STAFF } from './hall-site.js';

const graphite=0x172b37,seal=0x334a55,pearl=0xe0e7e2,ice=0x70fff0,amber=0xff793b;
const clamp=T.MathUtils.clamp;
function joint(parent,x,y,z) {
  const part=new T.Object3D();
  part.position.set(x,y,z);
  parent.add(part);
  return part;
}

// A lightweight articulated rig per operator. Both suits are submitted as
// one batch, with separate pivots for the spine, helmet, arms and gloves.
export function crew(group) {
  const rig=new T.Group(),pieces=[];
  function suit(node,col,x,y,z,w,h,d,angle=0) {
    const piece=joint(node,x,y,z);
    piece.scale.set(w,h,d);
    piece.rotation.z=angle;
    pieces.push({piece,col});
  }
  const staff=STAFF.map(([x,z],i)=>{
    const coat=i?0xe5a356:pearl,trim=i?ice:amber;
    const root=joint(rig,x,0,z);
    root.scale.setScalar(i?1.06:.99);
    root.rotation.y=i?-.78:.59;
    const hips=joint(root,0,.91,0),chest=joint(hips,0,.14,0);
    suit(hips,coat,0,.02,0,.22,.19,.15);
    suit(chest,coat,0,.19,0,.23,.33,.158);
    suit(chest,0x59707b,0,.18,-.135,.19,.27,.11);
    suit(chest,graphite,0,.21,.151,.012,.228,.015);
    suit(chest,seal,0,-.045,0,.241,.069,.17);
    suit(chest,trim,.014,-.055,.16,.072,.041,.016);
    suit(chest,seal,-.104,.254,.145,.074,.059,.022);
    suit(chest,ice,-.104,.269,.166,.046,.014,.006);
    suit(chest,graphite,0,.43,0,.19,.086,.165);
    const head=joint(chest,0,.46,0);
    suit(head,coat,0,.143,0,.188,.207,.19);
    suit(head,graphite,0,.14,.069,.176,.163,.157);
    suit(head,0x26546a,0,.166,.098,.165,.125,.139);
    suit(head,0x497e95,-.018,.203,.133,.137,.063,.099,-.08);
    suit(head,0xc0ebe9,-.034,.23,.2,.073,.008,.01,-.08);
    suit(head,ice,.07,.217,.202,.019,.007,.013);
    suit(head,seal,0,.039,.19,.079,.053,.051);
    for(let n=-1;n<=1;n++)suit(head,graphite,n*.029,.032,.236,.006,.02,.006);
    const arms=[];
    for(const side of [-1,1]) {
      const fx=side*.128;
      suit(root,coat,fx,.728,0,.108,.29,.12,side*.038);
      suit(root,seal,fx,.514,.035,.096,.105,.114);
      suit(root,coat,fx,.329,0,.098,.221,.112);
      suit(root,trim,fx,.293,0,.103,.049,.12);
      suit(root,graphite,fx,.168,0,.112,.127,.123);
      suit(root,seal,fx,.084,.056,.117,.088,.173);
      suit(root,graphite,fx,.039,.054,.12,.04,.183);
      suit(head,seal,side*.175,.117,0,.036,.088,.082);
      suit(head,trim,side*.203,.121,0,.014,.043,.045);
      suit(chest,trim,side*.127,.345,.098,.031,.102,.035,-side*.39);
      suit(hips,seal,side*.211,.008,.008,.05,.101,.092);
      const upper=joint(chest,side*.214,.337,0);
      suit(upper,coat,0,-.142,0,.097,.215,.106);
      suit(upper,trim,0,-.104,0,.101,.056,.11);
      suit(upper,seal,0,-.302,0,.079,.097,.089);
      const elbow=joint(upper,0,-.305,0);
      suit(elbow,coat,0,-.134,0,.087,.164,.093);
      suit(elbow,trim,0,-.214,0,.079,.046,.079);
      suit(elbow,graphite,0,-.259,0,.071,.061,.071);
      const hand=joint(elbow,0,-.273,0);
      suit(hand,seal,0,-.065,0,.057,.086,.046);
      for(let f=0;f<4;f++)suit(hand,graphite,(f-1.5)*.024,-.131,0,.014,.057-.004*Math.abs(2-f),.02);
      suit(hand,graphite,-side*.055,-.065,.024,.021,.047,.022,-side*.43);
      arms.push({side,upper,elbow,hand});
    }
    return (time,u,v,hello)=>{
      const t=time+i*1.72,breath=Math.sin(t*2.08),gaze=Math.atan2(u-x,v-z);
      const turn=clamp(gaze-root.rotation.y,-1.05,1.05);
      const active=hello*(i?.54:1);
      chest.rotation.set(.027+.012*breath,.2*turn,.021*Math.sin(t*.92));
      chest.position.y=.14+.009*breath;
      head.rotation.set(.035+active*.115*Math.sin(t*5),.71*turn+.05*Math.sin(t),-.051*active);
      for(const {side,upper,elbow,hand} of arms) {
        const wave=side===-1?active:0;
        const show=side===1 && i?.46+.31*Math.sin(t*.8):0;
        upper.rotation.set(-.085-.04*breath-wave*1.51-show,0,side*(.14+.7*wave+show*.7));
        elbow.rotation.set(-.19-.047*breath-wave*1.37-show*.8,0,side*.19);
        hand.rotation.z=wave*Math.sin(t*9)*.58;
      }
    };
  });
  const geo=new T.SphereGeometry(1,14,10),normal=geo.attributes.normal,shade=[];
  for(let i=0;i<normal.count;i++) {
    const v=.46+.29*normal.getY(i)+.15*normal.getZ(i)-.12*normal.getX(i);
    shade.push(v,v*1.04,v*1.09);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(shade,3));
  const body=new T.InstancedMesh(geo,new T.MeshBasicMaterial({vertexColors:true}),pieces.length);
  body.name='Obsluha Anti Strike';
  body.boundingSphere=new T.Sphere(new T.Vector3(1.5,1,138),7);
  pieces.forEach(({col},i)=>body.setColorAt(i,new T.Color(col)));
  group.add(body);
  return (player,wave)=>{
    const time=performance.now()/1000;
    for(const act of staff)act(time,player.pos.x-HALL.x,player.pos.z-HALL.z,
      T.MathUtils.smoothstep(wave,0,.65)*T.MathUtils.smoothstep(3.6-wave,0,.48));
    rig.updateMatrixWorld(true);
    pieces.forEach(({piece},i)=>body.setMatrixAt(i,piece.matrixWorld));
    body.instanceMatrix.needsUpdate=true;
  };
}
