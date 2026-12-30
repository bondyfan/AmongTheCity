import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { makeCitizen } from '../../../citizen.js';
import { hockey } from '../cut.js';
import { ease, group } from './studio.js';
import { television } from './television.js';

// Yarn rows of the local supporters' scarf. Run adjacent stitches
// together, including on the low preset where no fonts are loaded.
function knit(box) {
  const letters=[
    [30,17,17,30,16,16,16], [14,17,17,31,17,17,17], [30,17,17,30,20,18,17],
    [30,17,17,17,17,17,30], [17,17,17,17,17,17,14], [30,17,17,30,17,17,30],
    [14,4,4,4,4,4,14], [15,16,16,16,16,16,15], [31,16,16,30,16,16,31],
  ];
  letters.forEach((rows,i)=>rows.forEach((row,j)=>{
    for(let k=0;k<5;k++) {
      if(!(row & (16>>k))) continue;
      const start=k;
      while(row & (16>>(k+1))) k++;
      const x=.148+(4-i)*.067+(2-(k+start)/2)*.0106;
      box(0xffefd0,[x,.402+(3-j)*.012,1.445],[(k-start+1)*.0106,.012,.004]);
    }
  }));
}

function livingRoom(art,room) {
  // All distances are from the window centre. The amber practical throws
  // a soft pool across the plaster opposite the blue light from the rink.
  art.batch(room,'Living room',({box,can,oval,lathe,tube,ring})=>{
    box(0x514b53,[0,-.24,1.596],[2.67,2.7,.032]);
    box(0x554435,[0,-1.521,.8],[2.67,.04,1.6]);
    box(0x483e40,[0,1.064,.8],[2.67,.04,1.6]);
    for(const s of [-1,1]) {
      box(0x514d51,[s*1.29,-.24,.808],[.04,2.7,1.59]);
      // Shallow folds along both jambs, with a second layer in shadow.
      for(let j=0;j<7;j++) {
        const x=s*(.984+.044*j);
        can(j%2?0x746056:0xaf8b6d,[x,-.21,.213+.024*Math.cos(j*2.7)],.037,2.47);
      }
    }
    const brass=0xb48c52;
    // Keep the reading light on a wall bracket, clear of the chair back.
    can(brass,[-.828,.091,1.543],.061,.064,[Math.PI/2,0,0]);
    tube(brass,[[-.828,.091,1.543],[-.828,.091,1.247],
      [-.828,.128,1.202],[-.828,.233,1.202]],.014);
    lathe(0xfaad57,[-.828,.184,1.202],[[.18,0],[.178,.013],[.126,.243],[.125,.252]],0,22);
    for(const [dy,r] of [[.186,.18],[.436,.126]]) ring(brass,[-.828,dy,1.202],r,.006);
    oval(0xffe6a2,[-.828,.19,1.202],[.128,.017,.127]);
    for(let j=0;j<24;j++) {
      const a=j*Math.PI/12, c=Math.cos(a), s=Math.sin(a);
      tube(0xf3b068,[[-.828+.18*c,.187,1.202+.18*s],
        [-.828+.127*c,.432,1.202+.127*s]],.002);
    }
    // The scarf and crossed sticks belong to this flat, above the bookcase.
    for(const s of [-1,1]) {
      const x=.148+.34*s;
      tube(0xcd9866,[[x,.67,1.512],[.148-.29*s,.114,1.512],[.148-.445*s,.129,1.512]],.016);
      tube(0x171420,[[.148-.27*s,.128,1.511],[.148-.3*s,.115,1.511],
        [.148-.448*s,.129,1.511]],.021);
    }
    box(0x991922,[.148,.402,1.461],[1.125,.16,.026]);
    knit(box);
    for(const s of [-1,1]) {
      box(0xf6e6c6,[.148,.402+.066*s,1.445],[1.125,.01,.004]);
      for(let i=0;i<3;i++)
        box(0xeee4cc,[.148+(.37+i*.076)*s,.402,1.442],[.038,.16,.01]);
      for(let i=0;i<14;i++) tube(i%2?0x9b1927:0xe9cd9b,[
        [.148+.563*s,.328+.011*i,1.451],[.148+(.61+.012*Math.sin(6*i))*s,.308+.011*i,1.445]],.004);
    }
    box(0x47312b,[.687,-.061,1.438],[1.1,.051,.281]);
    for(let i=0;i<12;i++) {
      const h=.143+.061*(1+Math.sin(7.5*i));
      box([0x18505f,0x651e26,0x9d7542,0xcebf98][i%4],[.59+i*.043,h/2-.035,1.401],[.041,h,.148]);
      box(0xd0b673,[.59+i*.043,.02,1.325],[.039,.008,.004]);
    }
    // A small silver cup on the shelf.
    can(0x312124,[.366,-.004,1.426],.071,.054);
    lathe(0xc8b591,[.366,.022,1.426],[[.047,0],[.018,.032],[.019,.09],
      [.057,.11],[.078,.207],[.073,.216],[.061,.158]],.81);
    for(const s of [-1,1]) ring(brass,[.366+.068*s,.172,1.426],.041,.007,[0,0,0]);
  },p=>.48+.55*Math.exp(-4*((p.x+.828)**2+(p.y-.259)**2)));
  const seat=group(room,'Reading chair',-.499,-1.018,1.015);
  seat.rotation.y=-.83;
  art.batch(seat,'Upholstery',({box,oval,tube})=>{
    box(0x182634,[0,-.211,0],[.79,.396,.64]);
    oval(0x284655,[0,-.011,0],[.392,.119,.356]);
    oval(0x274653,[0,.331,.312],[.479,.59,.159],[.19,0,0]);
    for(const x of [-.21,0,.21]) {
      for(const y of [.39,.605]) {
        const z=.31+.19*(y-.33)-.159*Math.sqrt(1-(x/.48)**2-((y-.33)/.59)**2);
        oval(0x183442,[x,y,z-.007],[.023,.022,.009]);
      }
    }
    for(const s of [-1,1]) {
      oval(0x243b4b,[s*.365,.065,.01],[.101,.193,.415]);
      tube(0x476271,[[s*.358,.161,-.34],[s*.364,.245,-.198],
        [s*.365,.261,.094],[s*.367,.207,.29]],.006);
    }
  });
  const soft=(name,x,y,z,w,h,color,opacity)=>{
    const plane=art.mesh(room,name,art.plane,art.paint({map:art.fade,color,transparent:true,
      depthWrite:false,opacity}));
    plane.position.set(x,y,z);
    plane.rotation.y=Math.PI;
    plane.scale.set(w,h,1);
    return plane.material;
  };
  soft('Warm plaster',-.82,.286,1.564,1.46,1.51,0xff9836,.66);
  soft('Pool under the lamp',-.83,.174,1.01,.57,.53,0xffbb5c,.19);
  soft('Shelf shadow',.64,-.117,1.568,1.65,.23,0x170e1a,.79);
  soft('Scarf shadow',.14,.36,1.549,1.72,.47,0x140e1b,.59);
  return soft('Light from the rink',.196,-.19,1.538,2.05,1.89,0x548fed,.21);
}

// A local colour attribute keeps the TV light off other copies of this
// citizen. Project the direction through each joint once per pose, as in rim.js.
function screenLight(art,fan) {
  const mesh=fan.parts.cluster;
  if (!fan.human || !mesh?.isSkinnedMesh) return;
  const source=mesh.geometry, original=mesh.material;
  const {normal,skinIndex,skinWeight}=source.attributes;
  const lit=new BufferGeometry();
  for(const key of ['position','normal','uv','skinIndex','skinWeight'])
    if(source.attributes[key]) lit.setAttribute(key,source.attributes[key]);
  lit.setIndex(source.index);
  const color=new Float32BufferAttribute(new Float32Array(3*normal.count),3);
  lit.setAttribute('color',color);
  mesh.geometry=lit;
  mesh.material=art.paint({vertexColors:true,map:original.map,alphaTest:original.alphaTest});
  const axis=new Vector3(), axes=new Float32Array(3*mesh.skeleton.bones.length);
  function update(glow) {
    // The texture may sharpen between two samples during loading.
    mesh.material.map=original.map;
    const m=mesh.skeleton.boneMatrices;
    axis.set(.97,-.12,-.24).applyAxisAngle(up,-fan.group.rotation.y);
    for(let i=0,k=0;i<m.length;i+=16) for(let j=i;j<i+12;j+=4)
      axes[k++]=axis.x*m[j]+axis.y*m[j+1]+axis.z*m[j+2];
    for(let i=0;i<normal.count;i++) {
      let d=0;
      const x=normal.getX(i), y=normal.getY(i), z=normal.getZ(i);
      for(let j=0;j<4;j++) {
        const w=skinWeight.getComponent(i,j);
        if (!w) continue;
        const k=3*skinIndex.getComponent(i,j);
        d+=w*(x*axes[k]+y*axes[k+1]+z*axes[k+2]);
      }
      const cold=Math.max(0,d+.1)*glow, warm=Math.max(0,-d);
      color.setXYZ(i,.148+.32*warm+.346*cold,.093+.122*warm+.57*cold,.071+.04*warm+.86*cold);
    }
    color.needsUpdate=true;
    mesh.material.color.setRGB(1.68,2.06,2.91);
  }
  return {update,dispose(){mesh.material=original; mesh.geometry=source; lit.dispose();}};
}

const up=new Vector3(0,1,0);
const pulse=(t,a,b,c,d)=>ease(t,a,b)-ease(t,c,d);

// The first two calls are short. Hold the jaw open on the long final
// vowel, then lower the arms separately as the window slips out of sight.
export function hockeyRoom(art,parent) {
  const room=group(parent,'Hockey night');
  const wash=livingRoom(art,room);
  const televisionAt=television(art,room);
  const fan=makeCitizen({avatar:'m05',archetype:'m60',seed:1978,height:1.82,indoors:true},{faceDetail:true});
  fan.setLod('near');
  fan.group.name='Hockey fan';
  room.add(fan.group);
  const light=screenLight(art,fan), J=fan.parts;
  let closed=false, held=false;
  function sample(t) {
    if(closed) return;
    // Park the fan back in his seat once the camera passes the corner.
    if(held && t>=hockey.duration) return;
    held=t>=hockey.duration;
    if(held) t=4.2;
    const glow=televisionAt(t);
    wash.opacity=.22*glow;
    const lean=pulse(t,.05,.97,1.1,1.49);
    const rise=pulse(t,1.09,1.49,2.65,3.54);
    const first=pulse(t,.39,.53,.62,.75), second=pulse(t,1.01,1.14,1.34,1.46);
    const goal=pulse(t,1.44,1.59,2.25,2.4);
    const voice=.69*first+.85*second+goal;
    // Pivot over the knees. The hips must clear the front of the seat
    // before the torso straightens. The lower legs stay under the knees.
    const bend=Math.acos(rise), forward=.423*(1-Math.sin(bend));
    fan.sitPose(bend/(Math.PI/2),0,true);
    fan.group.rotation.y=-.84-.087*lean-.049*rise;
    fan.group.position.set(-.435+.752*forward,-.857-J.torso.position.y+.344*rise,.924-.659*forward);
    J.torso.rotation.set(-.18-.286*lean+.212*rise,-.119,.032*voice);
    J.chest.rotation.set(-.057+.109*rise,-.073-.044*first,.049*goal);
    J.head.rotation.set(.195+.244*lean-.523*rise+.053*goal,-.221+.064*ease(t,.05,1.24),.029*voice);
    for(const s of [-1,1]) {
      const side=s>0?'R':'L', delay=s>0?0:.092;
      const lift=pulse(t-delay,1.13,1.515,2.15+delay,2.78);
      const pump=pulse(t-delay,1.55,1.77,1.84,2.077);
      J['arm'+side].rotation.set(.446+.178*first+1.91*lift-.44*pump,
        .12*s,(.12+.32*lift)*s,'YXZ');
      J['elbow'+side].rotation.x=1.054+.37*first-.48*lift+.37*pump;
    }
    if(fan.state) fan.state.mouth=voice;
    fan.mouth?.(voice);
    fan.fist?.(.57+.41*rise);
    fan.pose?.();
    light?.update(glow);
  }
  function dispose() {
    if(closed) return;
    closed=true;
    light?.dispose();
    fan.dispose();
    room.removeFromParent();
  }
  return {sample,dispose};
}
