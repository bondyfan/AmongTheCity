import * as T from 'three';
import { makeCitizen } from '../citizen.js';
import { kc } from '../prices.js';
import { SPEAK, PASS } from './organizer-audio.js';

const ease=T.MathUtils.smoothstep;
const pulse=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));

// A race envelope with a few notes peeking out. Use the actual receipt even
// on the prop, without inventing a denomination or a stack for a one-crown bet.
function prize(stake) {
  const canvas=document.createElement('canvas');
  canvas.width=768; canvas.height=384;
  const g=canvas.getContext('2d');
  g.fillStyle='#ffedbf'; g.fillRect(0,0,768,384);
  g.fillStyle='#123740'; g.fillRect(0,0,768,102);
  g.fillStyle='#85ffcb';
  for (let i=0;i<8;i++) for (let j=0;j<2;j++) if ((i+j)%2===0) g.fillRect(39+i*28,24+j*28,28,28);
  g.font='900 italic 53px system-ui'; g.fillText('NA DUBINU!',293,70);
  g.textAlign='center'; g.fillStyle='#122738';
  g.font='900 100px system-ui'; g.fillText(kc(stake),384,255,680);
  g.fillStyle='#bd613c'; g.fillRect(65,305,638,8);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const root=new T.Group();
  root.name='dubina-envelope';
  const geometry=new T.BoxGeometry(1,1,1);
  function card(color,z,turn,print) {
    const ink=new T.MeshStandardMaterial({color,map:print,roughness:.82});
    const mesh=new T.Mesh(geometry,ink);
    mesh.scale.set(.238,.119,.006);
    mesh.position.set(0,z*.9,-z);
    mesh.rotation.z=turn;
    root.add(mesh);
  }
  card(0xffffff,0,0,map);
  if (stake>=100) {
    card(0x298675,.008,.065,null);
    card(0xc3ecc1,.015,-.048,null);
  }
  return {root,dispose() {
    root.removeFromParent();
    for (const card of root.children) card.material.dispose();
    geometry.dispose();
    map.dispose();
  }};
}

export function handover(group,place,playerCar,stake) {
  const driver=playerCar.seats?.[0];
  const host=makeCitizen({avatar:'m10',seed:920},{faceDetail:true});
  const player=makeCitizen({...driver?.look,uid:driver?.baseUid,seed:driver?.baseUid ? undefined : 891},{faceDetail:true});
  const cash=stake ? prize(stake) : null;
  const from=new T.Vector3(), to=new T.Vector3();
  host.group.name='dubina-organizer';
  player.group.name='dubina-winner';
  host.group.rotation.y=Math.PI;
  host.standPose();
  player.standPose();
  group.add(host.group,player.group);
  if (cash) group.add(cash.root);
  place(host.group.position,-1.88,-1.34);
  place(player.group.position,-1.88,-.04);
  const height=Math.min(host.group.position.y,player.group.position.y);
  const eye=host.group.position.y+host.headTop-.12;
  let frame=0;
  function animate(t,lips) {
    const j=host.parts, p=player.parts;
    const pass=t-PASS;
    const give=stake ? pulse(pass,-1.43,-.21,.1,.79) : 0;
    const take=stake ? pulse(pass,-.86,-.04,.35,1.2) : 0;
    const yes=pulse(t,SPEAK+.12,SPEAK+.53,SPEAK+.56,SPEAK+.91);
    const nod=pulse(t,SPEAK+1.12,SPEAK+1.43,SPEAK+1.46,SPEAK+1.94);
    const respect=stake ? 0 : pulse(t,SPEAK+1.93,SPEAK+2.4,SPEAK+3,SPEAK+3.46);
    host.mouth?.(lips);
    host.fist?.(.26+.31*(1-ease(pass,-.02,.16))*(stake ? 1 : 0));
    player.fist?.(.18+.43*ease(pass,-.12,.08)*(stake ? 1 : 0));
    j.head.rotation.set(-.04-.23*yes-.17*nod-.31*give-.23*respect,.08-.14*yes,-.067*nod);
    j.torso.rotation.set(-.03-.09*give,.08*give,.017*Math.sin(t*2.7));
    j.armL.rotation.set(.16+.27*yes,0,-.17-.26*yes);
    j.elbowL.rotation.x=.25+.68*yes;
    j.armR.rotation.set(.16+.79*give+.22*respect,0,.135-.11*give-.42*respect);
    j.elbowR.rotation.set(.23+.62*give+1.83*respect,0,-.06-.7*respect);
    p.torso.rotation.x=-.03-.13*take;
    p.head.rotation.x=-.33*take-.18*pulse(pass,.37,.69,.74,1.12);
    p.armL.rotation.set(.12+.74*take,0,-.12+.09*take);
    p.elbowL.rotation.set(.28+.55*take,0,.05);
    p.armR.rotation.z=.14;
    p.elbowR.rotation.x=.25;
    if (!cash) return;
    // Resolve the real skeleton sockets before the render pass. The player
    // can have different proportions, sleeves and a custom head.
    host.pose?.(--frame);
    player.pose?.(frame);
    from.set(0,-.065,0); to.copy(from);
    group.worldToLocal(j.handR.localToWorld(from));
    group.worldToLocal(p.handL.localToWorld(to));
    const grip=ease(pass,-.105,.18);
    from.z+=.084;
    to.z-=.084;
    cash.root.position.lerpVectors(from,to,grip);
    cash.root.position.x-=.024;
    cash.root.position.y+=.031;
    cash.root.rotation.set(0,-Math.PI/2,.12-.23*grip-.38*(1-Math.max(give,take)),'YXZ');
  }
  return {
    height,eye,animate,
    dispose(){
      cash?.dispose();
      for (const actor of [host,player]) {
        actor.group.removeFromParent();
        actor.dispose();
      }
    },
  };
}
