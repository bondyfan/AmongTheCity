import * as T from 'three';
import { STATIONS } from './hall-site.js';
import { MAPS } from './hall-tickets.js';

const dark=0x152732,steel=0x5c737c,ice=0x64ffec,orange=0xff7941;
const smooth=T.MathUtils.smoothstep;
function capsule() {
  const prop=new T.Group();
  prop.name='Herní kapsle';
  const shell=new T.CapsuleGeometry(.034,.083,8,24);
  const tint=[],color=new T.Color(),{normal,position}=shell.attributes;
  for(let i=0;i<position.count;i++){
    const h=position.getY(i);
    color.setHex(h>0?orange:0xf9fff1);
    color.multiplyScalar(.62+.26*normal.getX(i)+.15*normal.getZ(i));
    tint.push(color.r,color.g,color.b);
  }
  shell.setAttribute('color',new T.Float32BufferAttribute(tint,3));
  const cap=new T.Mesh(shell,new T.MeshBasicMaterial({vertexColors:true}));
  cap.rotation.z=-Math.PI/2;
  prop.add(cap);
  for(const [color,r,w] of [[dark,.035,.021],[ice,.036,.009]]) {
    const band=new T.Mesh(new T.CylinderGeometry(r,r,w,24),new T.MeshBasicMaterial({color}));
    band.rotation.z=Math.PI/2;prop.add(band);
  }
  return prop;
}

export function holdCapsule(cit,reach,raise) {
  // The relaxed display pose rests both hands on the belt. Drive the
  // arm and hand together, using the same joint path as other held props.
  if(cit.human)cit.state.kind='proc';
  const {armL,elbowL}=cit.parts;
  armL.rotation.set(.58+.5*reach+.68*raise,-.43*raise,.12+.17*raise);
  elbowL.rotation.x=1.05-.8*reach+1.13*raise;
  cit.fist?.(.67);
}

export function equipment(parent,boxes,signs) {
  const counter=new T.Group();
  counter.name='01 Dead Dust';
  parent.add(counter);
  const box=boxes(counter,new T.MeshStandardMaterial({roughness:.48,metalness:.22}));
  const lit=boxes(counter,new T.MeshBasicMaterial());
  const sign=signs(counter);
  const rings=[];
  for(const x of STATIONS) {
    box(dark,x,.09,114,.73,.18,.72);
    box(steel,x,.54,114,.4,.92,.4);
    box(dark,x,.97,114,.68,.19,.61);
    lit(ice,x,.77,114.21,.13,.28,.018);
    lit(orange,x,.97,114.316,.64,.065,.025);
    sign('E   /   KAPSLE',x,.57,114.224,.81,.21);
    const ring=new T.Mesh(new T.TorusGeometry(.194,.018,8,36),new T.MeshBasicMaterial({color:ice}));
    ring.position.set(x,1.08,114);ring.rotation.x=-Math.PI/2;
    counter.add(ring);rings.push(ring);
  }
  const map=MAPS[0];
  const label=map.number+'    '+map.name.toUpperCase();
  for(const d of [-1,1]) {
    for(const y of [.24,.64,1.04]){
      box(steel,d*13.7,y,120,.095,.082,20);
      box(steel,d*6.86,y,110,13.8,.082,.095);
    }
    for(let i=0;i<8;i++){
      box(dark,d*13.7,.54,111+i*2.5,.11,1.08,.13);
      box(dark,d*(.86+1.83*i),.54,110,.11,1.08,.13);
    }
    lit(orange,d*13.7,1.09,120,.06,.035,20);
    lit(orange,d*6.86,1.09,110,13.8,.035,.06);
    const x=d*9.5;
    box(dark,x,1.55,111,.29,3.1,.29);
    lit(ice,x,1.53,111.16,.11,2.95,.05);
    sign('ČEKÁRNA',x,3.3,111.26,4.35,.8);
    sign(label,x,2.42,111.26,4.35,.79,'#ffb18a');
  }
  const board=new T.Group();
  parent.add(board);
  const post=boxes(board,new T.MeshStandardMaterial({roughness:.5,metalness:.2}));
  signs(board)(label,0,2.13,112.52,4.7,.76);
  for(const s of [-1,1])post(steel,s*2.26,1,112.43,.074,2,.074);
  post(dark,0,2.13,112.43,4.8,.85,.15);
  post.finish();
  box.finish();lit.finish();
  const drawers=[];
  for(const x of [-4,4]){
    const tray=new T.Group();tray.name='Zásuvka '+x;parent.add(tray);
    const parts=boxes(tray,new T.MeshBasicMaterial());
    parts(steel,0,0,0,.92,.064,.62);
    parts(dark,0,.038,0,.75,.018,.5);
    parts(orange,0,.053,.29,.93,.12,.064);
    parts(ice,0,.074,.33,.41,.026,.014);
    for(const s of [-1,1])parts(steel,s*.43,.057,0,.064,.08,.56);
    parts.finish();
    tray.position.set(x,.85,135.88);
    drawers.push(tray);
  }
  const prop=capsule();
  parent.add(prop);prop.visible=false;
  let rest;
  function freeArm() {
    if(!rest)return;
    const {arm,y,z}=rest;
    arm.rotation.y=y;
    arm.rotation.z=z;
    rest=null;
  }
  function step(player,t,p) {
    const clock=performance.now();
    const ms=t?.used?t.localClock()-t.activated:0;
    for(const tray of drawers){
      const k=t?.machine!==tray.position.x?0:t.carried?1-smooth(t.localClock()-t.taken,80,540):smooth(t.drawer,0,1);
      tray.position.z=135.88+.61*k;
    }
    const parts=player._cit?.parts;
    const holding=t?.carried && parts?.handL && (!t.used || ms<940);
    if(!holding || rest?.arm!==parts.armL)freeArm();
    if(holding) {
      const arm=parts.armL;
      rest??={arm,y:arm.rotation.y,z:arm.rotation.z};
      if(prop.parent!==parts.handL)parts.handL.add(prop);
      prop.visible=true;
      prop.position.set(.039,-.068,.005);
      prop.rotation.set(0,.18,.46);
      const reach=1-smooth(t.localClock()-t.taken,0,420);
      const raise=t.used?smooth(ms,0,730):0;
      holdCapsule(player._cit,reach,raise);
    } else {
      const tray=drawers.find(o=>o.position.x===t?.machine);
      const owner=t?.phase==='paid' && tray?tray:parent;
      if(prop.parent!==owner)owner.add(prop);
      prop.visible=owner!==parent;
      prop.position.set(0,.1,.036);prop.rotation.set(0,.32,0);
    }
    if(t?.used && parts && ms<1700) {
      if(player._cit.human)player._cit.state.kind='proc';
      const reaction=smooth(ms,580,1050)*(1-smooth(ms,1050,1700));
      parts.head.rotation.x=-.24*reaction;
      parts.chest.rotation.x=-.1*reaction;
    }
    for(const ring of rings) {
      const active=t?.used && t.pad===ring.position.x || t?.occupied(ring.position.x);
      ring.material.color.setHex(active?orange:ice);
      const pulse=active?1+.34*Math.sin(clock*.009):1;
      ring.scale.setScalar(pulse);
      ring.position.y=1.08+(active?.24*(1+Math.sin(clock*.006)):0);
    }
    board.visible=p<.28;
    board.position.y=-2.65*smooth(p,0,.28);
    counter.visible=p<.8;
    counter.position.y=-3.9*smooth(p,.46,.8);
  }
  return {step,release(){freeArm();parent.add(prop);prop.visible=false;}};
}
