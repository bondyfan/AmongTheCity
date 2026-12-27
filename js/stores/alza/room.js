import * as T from 'three';
import { PLAYER_SCALE } from '../../config.js';
import { makeCitizen } from '../../citizen.js';
import { peopleReady } from '../../characters/avatars.js';
import { pickupLayout } from './layout.js';
import { fixtureBatch, floorTiles } from './batch.js';
import { accessories, payBoxes, counter, demo, shelves, displayTable } from './fittings.js';

const dark=0x1b2028, lime=0xb1de25, white=0xf5f4ed, grey=0x9ca5ac;
function envelope({box,print},l,privateUnit) {
  const {width:w,depth:d,height:h,split,gate,cx,deskW,door}=l;
  for(const item of l.items) {
    if(!['wall','front','divider'].includes(item.type)) continue;
    const {x,z,w,d}=item;
    box(x,h/2,z,w,h,d,white);
    box(x,.066,z,w+.023,.118,d+.023,grey);
  }
  box(0,h+.033,-d/2,w,.066,d,0xe3e4e6);
  for(let i=0;i<d;i+=.61) box(0,h-.006,-i,w,.012,.014,0xb5babf);
  for(let i=0;i<w;i+=.61) box(i-w/2,h-.006,-d/2,.014,.012,d,0xb5babf);
  for(let x=0;x<w/2-.6;x+=2.44) {
    for(let i=1.2;i<d-.59;i+=2.44) for(const side of x?[-1,1]:[1]) {
      box(side*x,h-.024,-i,.615,.042,1.22,grey);
      box(side*x,h-.05,-i,.565,.024,1.165,0xf6fdff,0,3.8);
    }
  }
  if(!l.sideDoor)box(0,(h+2.18)/2,-.37,door,h-2.18,.12,white);
  if(privateUnit) {
    box(0,1.09,-.37,door,2.18,.12,0x97bac9);
    for(const x of [-door/4,door/4]) {
      box(x,1.04,-.445,door/2-.05,.184,.035,lime);
      box(x,1.54,-.445,.59,.185,.035,0xfdfdfd);
      print('logo',x,1.54,-.468,.56,.15,Math.PI);
      box(x*.084,1.12,-.49,.044,.669,.07,dark);
    }
  } else if(l.sideDoor) {
    box(-l.edge,2.68,-l.sideDoor,.071,.32,.94,dark);
    print('exit',-l.edge+.042,2.68,-l.sideDoor,.883,.272,Math.PI/2);
  } else {
    // Printed privacy film behind the street glazing. Keep the entrance open.
    const run=(w-door)/2;
    for (const side of [-1,1]) {
      const x=side*(w+door)/4;
      box(x,1.24,-.303,run,.70,.012,0x00539f);
      box(x,.85,-.303,run,.08,.012,lime);
      const width=Math.min(run-.16,1.65);
      print('window',side*(door/2+Math.min(1.19,run/2)),1.24,-.295,width,width*.266);
    }
  }
  if(!l.sideDoor)print('exit',0,2.377,-.439,.883,.272,Math.PI);
  const lintel=Math.min(2.19,h-.337);
  box(gate,(lintel+h)/2,split,1.7,h-lintel,.14,white);
  for(const k of [-1,1]) {
    box(gate+k*.845,lintel/2,split,.075,lintel,.226,0x525b60);
    box(gate+k*.845,.387,split,.085,.77,.234,0xeab130);
  }
  box(gate,lintel,split,1.77,.081,.225,0x525b60);
  print('warehouse',gate,lintel+.19,split+.081,1.067,.226);
  if(l.sideDoor) {
    print('exit',gate,lintel+.22,split-.081,.94,.29,Math.PI);
    // Location codes are visible from either end of each run, even
    // when the parcels on the nearest rack hide the next end plate.
    for (const rack of l.items) {
      if(rack.type!=='rack' || rack.row!==2)continue;
      const z=rack.z+rack.d/2, y=h-.49;
      for(const side of [-1,1])box(side*.54,h-.19,z,.026,.38,.026,grey);
      box(0,y,z,1.32,.34,.06,dark);
      for(const k of [-1,1])
        print('zone'+rack.section,0,y,z+k*.032,1.28,.306,k===1?0:Math.PI);
    }
    for(let i=1;i<=4;i++) {
      const x=(w-1.04)*(i-2.5)/4;
      print('desk'+(i-1),x,1.78,-d+.123,.52,.52);
    }
  }
  const panelH=Math.min(.59,h-2.125);
  box(cx,2.103+panelH/2,split+.227,w-2.17,panelH,.37,dark);
  const signW=Math.min(deskW*.82,panelH*4.29,3.21);
  print('pickup',cx,2.10+panelH/2,split+.416,signW,signW/4.36);
  // Ceiling-mounted number board, to the left of the wordmark.
  const sx=-w/2+.88, sy=Math.min(h-.42,2.565), sz=l.deskZ-.78;
  box(sx,(sy+h)/2,sz,.071,h-sy,.071,dark);
  box(sx,sy,sz,1.19,.722,.084,dark);
  print('queue',sx,sy,sz+.045,1.132,.663);
}

export function pickupRoom(size,privateUnit=false) {
  const l=pickupLayout(size), group=new T.Group();
  group.name='Alza.cz / výdejna';
  const k=fixtureBatch(group,l.desks,!!l.sideDoor);
  floorTiles(group,l);
  envelope(k,l,privateUnit);
  for(const item of l.items) {
    switch(item.type) {
      case 'desk': counter(k,item);break;
      case 'accessories': accessories(k,item,false);break;
      case 'sides': accessories(k,item,true);break;
      case 'pay': payBoxes(k,item);break;
      case 'rack': shelves(k,item);break;
      case 'demo': demo(k,item);break;
      case 'phones': case 'island': displayTable(k,item);break;
      case 'bench': {
        const {x,z,w,d}=item;
        k.box(x,.217,z,w,.43,d,0x939795);
        for(let i=-1;i<=1;i++) k.box(x,.511,z+i*.56,w+.03,.19,.542,lime);
        break;
      }
    }
  }
  k.finish();
  let staff,clock=0;
  return {group,layout:l,
    update(dt) {
      if(!staff && peopleReady()) {
        staff=makeCitizen({avatar:'m16',seed:613,indoors:true});
        staff.group.name='Alza.cz / obsluha';
        staff.setLod?.('near');
        staff.standPose();
        staff.group.scale.setScalar(PLAYER_SCALE);
        staff.group.position.set(l.clerkX,.018,l.deskZ-.79);
        group.add(staff.group);
      }
      if(!staff) return;
      clock+=dt;
      staff.group.rotation.y=Math.PI+.13*Math.cos(clock*.7);
      staff.parts.head.rotation.x=.1+.09*Math.sin(clock*1.14);
      staff.parts.elbowR.rotation.x=.99+.095*Math.sin(clock*3.1);
    },
    dispose() {
      staff?.group.removeFromParent();
      staff?.dispose();
      group.removeFromParent();
      for(const mesh of group.children) {
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
      group.clear();
    },
  };
}

export function streamPickup(model,focus,dt) {
  const {plan:p}=model, e=p.entrance;
  const d=Math.hypot(focus.x-e.x,focus.z-e.z);
  // A broken street window alone must not undress the entire shop.
  if (model.roomsHidden || !model.interiorBuilt || d>42 ||
      (model.damaged && (model._fall || model.pieces.some(piece=>piece.pickup && piece.dead)))) {
    model.pickup?.dispose();
    model.pickup=null;
    return;
  }
  if(!model.pickup && d<32) {
    const room=model.pickup=pickupRoom(p.alza),frame=p.alza.frame??e;
    room.group.position.set(frame.x,p.floors[0].y,frame.z);
    room.group.rotation.y=Math.atan2(frame.nx,frame.nz);
    model.group.add(room.group);
  }
  model.pickup?.update(dt);
}
