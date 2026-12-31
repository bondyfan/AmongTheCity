import * as T from 'three';
import { makeCitizen } from '../../../citizen.js';
import { PLAYER_SCALE } from '../../../config.js';
import { syllables } from '../../../characters/mouth.js';
import { makeCarMesh } from '../../../vehicles.js';
import { setHeadlights } from '../../../car-lights.js';
import { line, ramp } from './road.js';

// Dispose only things made here. Citizen clothing and car paints belong
// to the shared catalogues, including when a cut is interrupted.
function kit() {
  const root = new T.Group(), assets = [], cast = [];
  const own = asset => (assets.push(asset), asset);
  function close() {
    root.removeFromParent();
    for (const actor of cast.splice(0)) actor.dispose();
    for (const asset of assets.splice(0)) asset.dispose();
  }
  function board(parent, words, w, h, x, y, z, angle=0, bg='#173139', fg='#e1fff7') {
    const canvas = document.createElement('canvas');
    canvas.width=512;
    canvas.height=Math.round(512*h/w);
    const g=canvas.getContext('2d');
    g.fillStyle=bg;
    g.fillRect(0,0,512,canvas.height);
    g.textAlign='center';
    g.textBaseline='middle';
    g.fillStyle=fg;
    g.font='900 '+Math.round(canvas.height*.78)+'px system-ui, sans-serif';
    g.fillText(words,256,canvas.height*.49,470);
    const map=own(new T.CanvasTexture(canvas));
    map.colorSpace=T.SRGBColorSpace;
    const sign = new T.Mesh(own(new T.PlaneGeometry(w,h)),own(new T.MeshBasicMaterial({map})));
    sign.position.set(x,y,z);
    sign.rotation.y=angle;
    parent.add(sign);
    return sign;
  }
  const boxes = [];
  function box(color,x,y,z,w,h,d) { boxes.push({color,x,y,z,w,h,d}); }
  function finish() {
    const mesh=own(new T.InstancedMesh(own(new T.BoxGeometry()),own(new T.MeshBasicMaterial()),boxes.length));
    const m=new T.Matrix4(), tint=new T.Color();
    boxes.forEach(({color,x,y,z,w,h,d},i)=>{
      mesh.setMatrixAt(i,m.makeScale(w,h,d).setPosition(x,y,z));
      mesh.setColorAt(i,tint.setHex(color));
    });
    root.add(mesh);
  }
  function actor(look,x,z,yaw) {
    const a=makeCitizen(look,{faceDetail:true});
    cast.push(a);
    root.add(a.group);
    a.group.position.set(x,0,z);
    a.group.rotation.y=yaw;
    return a;
  }
  return {root,own,close,board,box,actor,finish};
}

export function tag(car) {
  const k=kit();
  try {
    car.mesh.add(k.root);
    const sticker=k.board(k.root,'017',.34,.175,.42,1.076,-.333,Math.PI,'#ffcb13','#171400');
    sticker.rotation.order='YXZ';
    sticker.rotation.x=-.85;
    return k.close;
  } catch (e) { k.close(); throw e; }
}

const yellow=0xfbbc28, white=0xe0edf2, teal=0x167d83;

// Bake the fluorescent strips, contact shadows and joints into one
// floor instead of adding dynamic lights to the outdoor renderer.
function floor({own,root}) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=768;
  const g=canvas.getContext('2d');
  g.translate(384,384);
  g.scale(25.6,25.6);
  g.fillStyle='#19232b';
  g.fillRect(-15,-15,30,30);
  function pool(x,z,w,d,color) {
    g.save();
    g.translate(x,z);
    g.scale(w,d);
    const glow=g.createRadialGradient(0,0,0,0,0,1);
    glow.addColorStop(0,color);
    glow.addColorStop(1,'#0d162000');
    g.fillStyle=glow;
    g.fillRect(-1,-1,2,2);
    g.restore();
  }
  for (const z of [-9,-3,3,9]) {
    for (const x of [-8,-1.6,1.6,8]) pool(x,z,6,6,'#89a5aba0');
    for (const x of [-11,-4.9,4.9,11]) pool(x,z,1.3,1.5,'#050910fe');
  }
  for (let i=-12;i<=12;i+=3) {
    g.fillStyle='#15202a7a';
    g.fillRect(i,-15,.04,30);
    g.fillRect(-15,i,30,.04);
  }
  for(const [x,z] of [[-8,1.55],[-8,-4.5],[8,-4.5]]) pool(x,z,3.8,1.75,'#02080fff');
  for(const [x,z] of [[1.96,-3.16],[1.79,-.26],[-2.45,-2.55],[5.02,-1.7],[4.75,.36],[5.52,1.3]])
    pool(x,z,.72,.47,'#02080fef');
  pool(0,0,1.87,3.4,'#05080aff');
  const map=own(new T.CanvasTexture(canvas));
  map.colorSpace=T.SRGBColorSpace;
  const slab=new T.Mesh(own(new T.PlaneGeometry(30,30)),own(new T.MeshBasicMaterial({map})));
  slab.rotation.x=-Math.PI/2;
  root.add(slab);
}
function basement(kit) {
  const {box,board,root}=kit;
  floor(kit);
  box(0x172125,0,4.35,0,30,.28,27);
  for (const i of [-1,1]) {
    box(0x485961,0,2.1,i*13,30,4.2,.25);
    box(0x485961,i*14,2.1,0,.25,4.2,27);
    box(teal,0,1.4,i*12.82,30,.78,.16);
    box(teal,i*13.82,1.4,0,.16,.78,27);
    box(0x192529,0,.27,i*12.8,30,.54,.18);
    box(0xb13725,i*2.7,3.83,0,.105,.1,27);
    box(0x959b9c,i*2.5,3.83,0,.065,.07,27);
    for (let z=-9;z<=9;z+=6) {
      box(0x303d43,0,4,z,28,.32,.6);
      for (const x of [i*4.9,i*11]) {
        box(0x65727a,x,1.95,z,.66,3.9,.66);
        box(0x27323a,x,.42,z,.73,.84,.73);
        box(yellow,x,.61,z,.74,.12,.74);
        box(teal,x,1.98,z,.69,.79,.69);
      }
      for (const x of [i*1.6,i*8]) {
        box(0x879497,x,3.66,z,2.8,.11,.41);
        box(0xebffff,x,3.59,z,2.65,.06,.29);
      }
    }
    for (let z=-12;z<=12;z+=3) box(0x9ca5a3,8.35*i,.01,z,5.75,.02,.08);
    box(yellow,i*1.58,.011,0,.075,.016,5.8);
    box(yellow,0,.011,i*2.87,3.2,.016,.075);
    box(0x202c30,i*3.4,.01,0,.23,.015,26);
    for(let n=-12;n<=12;n++) box(0x596062,i*3.4,.021,n,.235,.01,.05);
  }
  box(0x273336,0,.005,0,2.1,.01,4.65);
  box(0x10191e,0,.01,0,1.76,.012,4.33);
  for (const z of [-3,3]) {
    board(root,'P2',.6,.41,4.9,1.98,z+.352);
    board(root,'P2',.6,.41,-4.9,1.98,z+.352);
  }
  board(root,'SOUKROMÁ DRAŽBA',5.2,.75,0,2.95,-12.84);
  board(root,'017    /    200 000 Kč',3.3,.51,0,1.45,-12.72,0,'#ffcb13','#131919');
  // The Dubina turquoise reappears just as the first bid is raised.
  board(root,'DUBINA',1.64,.42,-2.69,2.24,-4.22,.55,'#00e2bb','#102335');
  box(0x172127,-2.69,1.08,-4.22,.1,2.16,.1);
  // Roped aisle and auctioneer's lectern.
  box(0x1d282c,1.96,.5,-2.61,.71,1,.46);
  box(0x889295,1.96,1.02,-2.61,.8,.04,.5);
  board(root,'017',.46,.21,1.96,.77,-2.365,0,'#ffcb13','#151c21');
  for(const z of [-3,0,3]) {
    box(0xb5b69d,3.88,.5,z,.055,1,.055);
    box(0x202529,3.88,.04,z,.36,.08,.36);
  }
  box(0xb14231,3.88,.88,0,.05,.1,6);
}

// Keep the physical vehicle on the outbound driveway. For the auction
// shots only, draw its occupied mesh on P2, twelve metres below the roof.
export function auction(ctx,car) {
  const k=kit(), {root,actor}=k;
  const {scene,camera}=ctx;
  root.name='Černý Most · P2';
  root.position.set(-83734,car.y-12,-8286);
  try {
    basement(k);
    const buyer=actor({uid:'kupec',avatar:'bm02',archetype:'man',jacket:0x23262c,pants:0x1c1e22,seed:9113},1.96,-3.16,2.75);
    const host=actor({avatar:'m10',seed:920},-2.45,-2.55,-2.28);
    const friend=actor({uid:'welcome-kuba',avatar:'m06',archetype:'man'},1.79,-.26,1.58);
    friend.group.scale.setScalar(PLAYER_SCALE);
    const bidders=[actor({avatar:'m08',seed:981},5.02,-1.7,1.34),
      actor({avatar:'m20',seed:982},4.75,.36,1.07),actor({avatar:'m12',seed:983},5.52,1.3,1.09)];
    let bait;
    for (const [x,z,kind] of [[-8,1.55,'bmw'],[8,-4.5,'bmw'],[-8,-4.5,'fabia']]) {
      const {group}=makeCarMesh(kind==='fabia'?0xce241a:0x13181f,kind,52);
      if (kind==='fabia') {
        bait={mesh:group};
        k.board(group,'047',.36,.18,.3,1.15,-.48,Math.PI,'#ffcb13','#171400');
      }
      group.position.set(x,0,z);
      group.rotation.y=Math.sign(x)*Math.PI/2;
      root.add(group);
    }
    k.finish();
    scene.add(root);
    const target=new T.Vector3(), pos=root.position;
    let showing=false;
    function restore() {
      if (!showing) return;
      showing=false;
      car.mesh.position.set(car.x,car.y,car.z);
      car.mesh.rotation.set(0,car.heading,0);
    }
    function shoot(id,t,age) {
      showing=true;
      car.mesh.position.copy(pos);
      car.mesh.rotation.set(0,0,0);
      const speaks=(a,talk,i)=>{
        a.standPose();
        a.parts.head.rotation.x=.055*Math.sin(age*3+i);
        a.parts.head.rotation.y=.12*Math.sin(age+i);
        a.mouth?.(talk?syllables(t,i):0);
      };
      speaks(host,id==='bid'||id==='price',1);
      speaks(buyer,id==='auction'||id==='boss',2);
      speaks(friend,id==='tag',3);
      bidders.forEach((a,i)=>speaks(a,false,4+i));
      if (id==='bid'||id==='price') {
        host.parts.armR.rotation.x=id==='bid'?1.45:.61;
        host.parts.elbowR.rotation.x=.97+.22*Math.sin(t*4);
      }
      if (id==='auction') {
        buyer.parts.armL.rotation.set(.47+.25*Math.sin(t*2),0,-.51);
        buyer.parts.elbowL.rotation.x=.72;
      }
      const shot=(x,y,z,tx,ty,tz)=>{
        camera.position.set(x,y,z).add(pos);
        camera.lookAt(target.set(tx,ty,tz).add(pos));
      };
      if (id==='alarm') {
        setHeadlights(bait, Math.sin(t*11)>0);
        shot(-4.18,.81+.12*t,-5.85,-7.72,.88,-4.5);
      }
      else if (id==='tag' && t<2.1) shot(.6,1.64,-1.39+t*.1,.42,1.08,-.32);
      else if (id==='tag') shot(.53,1.44,-1.02+.075*t,1.79,1.42,-.26);
      else if (id==='auction' && t<3.6) shot(-2.2+.22*t,1.84,-5.7,0,.92,.35);
      else if (id==='auction'||id==='boss') shot(1.13+.048*t,1.52,-1.76,1.96,1.44,-3.16);
      else if (id==='bid') shot(.67-.36*t,1.36,-2.15,-2.47,1.51,-2.55);
      else if (id==='reveal') shot(-1.61,1.52,-.65-.13*t,-2.48,1.54,-2.55);
      else if (id==='price'&&t>5.3) shot(.62,1.43,-1.12,1.82,1.42,-.26);
      else shot(-1.5-.062*t,1.57,-1.57,-2.45,1.53,-2.55);
    }
    const point=new T.Vector3();
    const kubaPosition=()=>root.parent ? friend.group.getWorldPosition(point) : null;
    return {shoot,restore,kubaPosition,close(){restore(); k.close();}};
  } catch (e) { k.close(); throw e; }
}

export function exitSet(ctx) {
  const k=kit(), {root,own,board,box}=k;
  try {
    const at=ramp(16);
    const surface=(m,r=0)=>{const a=ramp(m,r); return ctx.world.walkY(a.x,a.z);};
    root.position.set(at.x,surface(16),at.z);
    root.rotation.y=at.h;
    root.name='017 · výjezd';
    const y=(m,r)=>surface(m,r)-root.position.y;
    const post=y(16,3.96);
    box(0x48515b,3.96,post+1.65,0,.67,3.7,.67);
    box(yellow,3.96,post+1.17,0,.71,1.34,.71);
    board(root,'P2',.59,.43,3.96,post+1.57,.36,0,'#ffcb13','#171400');
    board(root,'KUBA',1.48,.46,3.55,post+2.35,.4,0,'#06463d','#9bffdf');
    for (const m of [13,19]) {
      box(0x2defb6,0,y(m)+.07,16-m,3.58,.05,.14);
    }
    const gate=new T.Group();
    gate.position.set(-2.6,y(line)+1.08,16-line);
    root.add(gate);
    const strip=own(new T.BoxGeometry(.52,.14,.12));
    const colors=[0xef3521,white].map(color=>own(new T.MeshBasicMaterial({color})));
    for(let i=0;i<10;i++) {
      const slat=new T.Mesh(strip,colors[i%2]);
      slat.position.x=(i+.5)*.52;
      gate.add(slat);
    }
    box(0x25282c,-2.6,y(line)+.61,16-line,.45,1.37,.46);
    box(0xf33723,0,y(line)+.07,16-line,5.5,.05,.18);
    board(root,'VÝJEZD',1.5,.44,-2.61,y(line)+1.62,16-line);
    const beacon=new T.Mesh(own(new T.BoxGeometry(.32,.23,.33)),colors[0]);
    beacon.position.set(3.96,post+3.62,0);
    root.add(beacon);
    k.finish();
    ctx.scene.add(root);
    return {close:k.close,update(dt,age,open) {
      gate.rotation.z=T.MathUtils.damp(gate.rotation.z,open?1.49:0,7,dt);
      beacon.visible=Math.sin(age*12)>0;
    }};
  } catch(e) { k.close(); throw e; }
}

export function tailCars(scene) {
  const root=new T.Group();
  root.name='Doprovod pořadatele';
  const cars=[22,65].map(look=>{
    const {group,wheels}=makeCarMesh(0x12161a,'bmw',look);
    setHeadlights({mesh:group},true);
    root.add(group);
    group.visible=false;
    return {group,wheels};
  });
  scene.add(root);
  return {close:()=>root.removeFromParent(),move(points) {
    for (const [i,{group,wheels}] of cars.entries()) {
      const p=points[i];
      if (p) {
        const d=group.visible ? Math.min(3,group.position.distanceTo(p)) : 0;
        group.position.set(p.x,p.y,p.z);
        group.rotation.y=p.heading;
        for (const w of wheels) w.rotation.x-=d/.33;
      }
      group.visible=!!p;
    }
  }};
}
