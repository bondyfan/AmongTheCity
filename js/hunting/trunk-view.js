import * as T from 'three';
import { Soup } from '../carbody.js';
import { carShape } from '../vehicles.js';
import { cutBody } from './trunk-cut.js';
import { vanDoors } from './van-doors.js';
import { RANGER_BED, setRangerTailgate } from '../ranger-bed.js';

function dimensions(kind) {
  const { S, K } = carShape(kind);
  const hatch = !['bmw','mercedes','tesla'].includes(kind);
  const hingeZ = hatch ? S.green.cZ + .014 : S.green.z1 - .012;
  const hingeY = S.topAt(hingeZ,0);
  const tail = S.z1;
  // The number plate either stays on the bumper or moves whole with the lid.
  const belt = S.yShoulder(tail);
  const sill = K.plateR < .53 ? K.plateR + .095 : Math.min(K.plateR - .094, belt * .57);
  const width = S.half * (kind==='octaviaCombi'||kind==='octavia' ? .705 : .665);
  const topWidth = hatch ? Math.min(width, S.edgeAt(hingeZ,9)[0] - .015) : width;
  const floor = Math.max(.375, sill - .105);
  const front = Math.min(hingeZ,tail - Math.min(1.13, K.len * .231));
  // Tilt the open edge above head height on a hatch. A saloon pivots just
  // behind the stationary rear screen, on much shorter gooseneck hinges.
  const angle = hatch ? Math.atan2(hingeY-sill,tail-hingeZ) + .58 : 1.65;
  const mountZ = hingeZ + (tail-hingeZ)*.62;
  const mountY = S.topAt(mountZ,topWidth-.033)-.026;
  return {hatch, hingeY, hingeZ, angle, tail, width, topWidth, belt, sill, floor, front, mountZ, mountY};
}

const finish = hex => ({c:new T.Color(hex).toArray(),r:.85,m:0});
const rubber = finish(0x15181c), carpet = finish(0x505054), plastic = finish(0x313336);
const trim = finish(0x737679), metal = finish(0xb7bdc2), glass = finish(0x223541);
const lining = new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.84,emissive:0x080705});
const tube = new T.MeshStandardMaterial({color:0x191c20,roughness:.45});
const piston = new T.MeshStandardMaterial({color:0xb6bdc2,roughness:.26,metalness:.63});
const rod = new T.CylinderGeometry(1,1,1,8);
const up = new T.Vector3(0,1,0);

function trimPanels({hatch,tail,width:w,topWidth,sill,floor,front,hingeY,hingeZ,belt,mountY,mountZ}, {lid,edges}) {
  const bay = new Soup(true), panel = new Soup(true);
  const box = (s,mat,x,y,z,dx,dy,dz) => s.add(new T.BoxGeometry(dx,dy,dz).translate(x,y,z),mat);
  function strip(s, mat, [a,b], [c,d]) {
    const [i,j,k,l] = [a,b,d,c].map(p => s.v(...p,null,mat));
    s.triFrom(i,j,k,0,floor,front);
    s.triFrom(i,k,l,0,floor,front);
  }
  // A reverse skin follows the metal even on a compound-curved hatch.
  const inner = ([x,y,z]) => [x*.985,y-.017,z-.019];
  const {position:p, cfx} = lid.attributes;
  for (let i=0; i<lid.index.count; i+=3) {
    const ids = [lid.index.getX(i),lid.index.getX(i+1),lid.index.getX(i+2)];
    if (cfx.getX(ids[0]) !== 1) continue;
    const mat = hatch && p.getY(ids[0]) > belt+.035 ? glass : plastic;
    const verts = ids.map(j => panel.v(...inner([p.getX(j),p.getY(j),p.getZ(j)]),j,mat));
    panel.i.push(verts[2],verts[1],verts[0]);
  }
  // Follow the actual cut edges. The lip is folded back into a rubber seal
  // and a carpeted reveal, including the swept corners at the bumper.
  for (const {plane,ends} of edges) {
    strip(panel,trim,ends,ends.map(inner));
    const lip = ends.map(([x,y,z]) => [x*.978,y-.014,z-.022]);
    strip(bay,rubber,ends,lip);
    if (plane === 0) {
      strip(bay,plastic,lip,lip.map(([x,y]) => [x,y-.025,front-.008]));
    } else if (plane === 1) {
      strip(bay,plastic,lip,lip.map(([x]) => [x,sill-.022,tail-.09]));
    } else {
      const side = lip.map(([x,y,z]) => [Math.sign(x)*(w+.042),y-.053,z-.046]);
      strip(bay,trim,lip,side);
      strip(bay,carpet,side,side.map(([x,,z]) => [x,floor-.02,z]));
    }
  }
  const depth=tail-front-.067, centre=front+depth/2;
  box(bay,carpet,0,floor-.025,centre,2*w+.108,.05,depth);
  // Rear seat backs, split seam, bolsters and two head restraints.
  const high = hingeY-.035, seat = Math.min(belt+.078,high);
  box(bay,rubber,0,(floor+seat)/2,front-.01,2*w+.112,seat-floor,.062);
  if (hatch) strip(bay,rubber,[[-w-.043,seat,front],[w+.043,seat,front]],
    [[-topWidth,high,front],[topWidth,high,front]]);
  for (const sign of [-1,1]) {
    // On estates the seat is well ahead of the roof hinge. Line the whole
    // return up to the headliner, including the area behind the D-pillar.
    const side=sign*(w+.042), top=sign*topWidth;
    const edge=(x,y)=>[[x,y,front-.01],[x,y,hingeZ+.002]];
    strip(bay,carpet,edge(side,floor),edge(side,seat));
    if (hatch) {
      strip(bay,plastic,edge(side,seat),edge(top,high));
      strip(bay,plastic,[[side,seat,hingeZ],[top,high,hingeZ]],
        [[side,seat,hingeZ-.052],[side,high,hingeZ-.052]]);
    }
    box(bay,plastic,sign*(w-.031),hingeY-.206,hingeZ-.006,.147,.061,.092);
    box(panel,trim,sign*(topWidth-.033),mountY,mountZ,.045,.036,.048);
    box(bay,carpet,sign*w*.5,(floor+seat)/2,front+.029,w-.012,seat-floor,.037);
    box(bay,plastic,sign*w*.58,seat-.082,front+.053,.113,.057,.015);
    box(bay,trim,sign*w*.58,seat-.086,front+.062,.073,.012,.007);
    if (hatch) {
      for (const post of [-.068,.068]) box(bay,metal,sign*w*.57+post,seat+.022,front+.023,.011,.058,.011);
      box(bay,plastic,sign*w*.57,seat+.102,front+.026,.248,.128,.089);
    }
    box(bay,plastic,sign*(w+.025),floor+.072,centre,.079,.144,depth);
    box(bay,trim,sign*(w-.036),floor+.007,tail-.221,.045,.014,.078);
    box(bay,metal,sign*(w-.036),floor+.016,tail-.221,.021,.005,.046);
    box(bay,trim,sign*w*.72,hingeY-.042,hingeZ,.079,.038,.094);
  }
  // Scuff plate, latch, longitudinal rubber ribs and the recessed pull.
  box(bay,plastic,0,(floor+sill)/2-.02,tail-.085,2*w+.085,sill-floor+.035,.052);
  box(bay,trim,0,sill-.015,tail-.078,2*w-.026,.019,.079);
  for (let n=-6; n<=6; n++)
    box(bay,plastic,n*w/7,floor+.003,centre+.007,.011,.006,depth-.22);
  box(bay,rubber,0,sill-.012,tail-.084,.133,.029,.084);
  box(bay,metal,0,sill+.002,tail-.084,.064,.013,.024);
  box(panel,plastic,0,sill+.058,tail-.035,w*1.72,.094,.041);
  box(panel,rubber,.23,sill+.064,tail-.059,.161,.044,.018);
  box(panel,trim,.23,sill+.041,tail-.067,.179,.014,.016);
  box(panel,metal,0,sill+.024,tail-.059,.052,.054,.035);
  return { bay:bay.build(), panel:panel.build() };
}

function strut(parent, sign, s) {
  const x = sign*(s.topWidth-.033);
  const base = new T.Vector3(sign*(s.width-.067),s.hingeY-.206,s.hingeZ+.017);
  const mount = new T.Vector3(x,s.mountY-s.hingeY,s.mountZ-s.hingeZ);
  const cylinder = new T.Mesh(rod,tube), shaft = new T.Mesh(rod,piston);
  parent.add(cylinder,shaft);
  const dir = new T.Vector3();
  return pivot => {
    dir.copy(mount).applyQuaternion(pivot.quaternion).add(pivot.position).sub(base);
    const len=dir.length(), sleeve=Math.min(len*.8,.245);
    dir.normalize();
    cylinder.quaternion.setFromUnitVectors(up,dir);
    shaft.quaternion.copy(cylinder.quaternion);
    cylinder.scale.set(.014,sleeve,.014);
    shaft.scale.set(.008,len-sleeve,.008);
    cylinder.position.copy(base).addScaledVector(dir,sleeve*.5);
    shaft.position.copy(base).addScaledVector(dir,(len+sleeve)*.5);
  };
}

export function openTrunkView(car) {
  if (car.kind==='van') return vanDoors(car);
  if (car.kind==='ranger') return {
    spec:{...RANGER_BED,tail:RANGER_BED.back,width:RANGER_BED.halfWidth},
    move:k=>setRangerTailgate(car,k), dispose:()=>setRangerTailgate(car,0),
  };
  const spec = dimensions(car.kind);
  const source = car.mesh.userData.carState.body;
  const cut = cutBody(source.geometry,spec);
  const {bay,panel} = trimPanels(spec,cut);
  const assembly = new T.Group(), pivot = new T.Group(), leaf = new T.Group();
  assembly.name='trunk';
  pivot.name='trunk-hinge';
  pivot.position.set(0,spec.hingeY,spec.hingeZ);
  leaf.position.copy(pivot.position).negate();
  pivot.add(leaf);
  assembly.add(pivot);
  function part(parent,name,geo,mat) {
    const mesh = new T.Mesh(geo,mat);
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.renderOrder=source.renderOrder;
    parent.add(mesh);
    return mesh;
  }
  const shell=part(assembly,'trunk-shell',cut.shell,source.material);
  const lid=part(leaf,'trunk-lid',cut.lid,source.material);
  part(assembly,'trunk-bay',bay,lining);
  part(leaf,'trunk-lining',panel,lining);
  const struts=[-1,1].map(s => strut(assembly,s,spec));
  // Leave the original damage target, shared geometry and LOD bookkeeping
  // untouched. Only the two complementary pieces go to the renderer.
  const layers=source.layers.mask;
  source.layers.disableAll();
  source.parent.add(assembly);
  function move(k) {
    shell.material=lid.material=source.material;
    pivot.rotation.x=-spec.angle*k*k*(3-2*k);
    for (const update of struts) update(pivot);
  }
  move(0);
  return {
    spec, move,
    dispose() {
      assembly.removeFromParent();
      source.layers.mask=layers;
      for (const g of [cut.shell,cut.lid,bay,panel]) g.dispose();
    },
  };
}
