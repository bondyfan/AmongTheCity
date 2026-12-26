import * as THREE from 'three';
import { YZ } from './spec.js';
import { motoMud, mudPart } from '../mud-material.js';
import { contactShadow, shadeTyres } from './contact.js';
import { attachLamps, lightLenses, glowLenses, forkAxis as axis, forkPivot as pivot } from './lamps.js';
import { Parts, P, tyre, blue, navy, cyan, white, black, dark, metal, gold } from './parts.js';

function chassis() {
  const s = new Parts();
  // Raised tail, tank, non-slip saddle and air intake.
  s.shell([[-.971,1.076,.05,.01,.011],[-.75,1.044,.115,.016,.018],
    [-.49,.981,.157,.025,.048],[-.195,.94,.13,.024,.094],[.19,.982,.144,.012,.16]],blue,navy);
  s.box(0,1.032,.926,.161,.056,.091,black);
  s.box(0,1.032,.967,.148,.04,.016,0x64090d);
  s.shell([[-.59,1.032,.096,.008,.036],[-.394,1.001,.131,.021,.065],
    [-.095,.969,.121,.018,.063],[.126,.985,.124,.012,.069],[.304,1.043,.093,.017,.092]],0x223cc5,0x101943);
  for (let i=0;i<6;i++) {
    const f=-.42+i*.067;
    s.box(0,.973-(f+.095)*.104,-f,.189,.009,.012,navy);
  }
  s.shell([[.11,.949,.137,.037,.16],[.27,1.041,.149,.032,.21],[.386,1.032,.095,.028,.12]],blue);
  s.box(0,.764,.174,.26,.226,.237,black);
  s.box(0,.48,-.045,.244,.22,.295,dark);
  s.box(0,.63,-.074,.211,.175,.21,0x6a6d74);
  s.box(0,.723,-.07,.229,.056,.206,black);
  s.shell([[-.144,.377,.119,.01,.035],[.16,.373,.122,.01,.032],[.247,.473,.103,.015,.05]],dark);
  for (const k of [-1,1]) {
    const v=(f,y,x)=>P(f,y,k*x);
    // Alloy beams, cradle and rear triangle.
    s.path([v(-.12,.42,.121),v(-.084,.69,.134),v(.27,.9,.122),v(.439,1.009,.044)],.046,metal,0,8);
    s.path([v(-.13,.495,.094),v(-.099,.364,.099),v(.187,.376,.098),
      v(.29,.585,.074),v(.416,.947,.036)],.025,metal,0,8);
    s.path([v(-.104,.49,.109),v(-.427,.891,.128),v(-.093,.848,.125)],.018,dark);
    s.cylinder(v(-.128,.48,.12),v(-.128,.48,.172),.031,dark);
    s.cylinder(v(-.128,.48,.17),v(-.128,.48,.18),.017,metal,.017,6);
    s.box(k*.194,.366,.004,.117,.023,.067,dark);
    for(let i=0;i<6;i++) s.box(k*(.15+i*.017),.379,.004,.009,.009,.063,metal);
    // Clutch and ignition covers with fasteners.
    const cf=k>0 ? .032 : .083, r=k>0 ? .102 : .083;
    s.cylinder(v(cf,.485,.10),v(cf,.485,.161),r,0x766f64,r*.93,20);
    s.cylinder(v(cf,.485,.16),v(cf,.485,.17),r*.78,0x504d49,r*.72,20);
    for (let i=0;i<7;i++) {
      const t=2*Math.PI*i/7, f=cf+.83*r*Math.sin(t), y=.485+.83*r*Math.cos(t);
      s.cylinder(v(f,y,.159),v(f,y,.168),.006,metal,.006,6);
    }
    for (let i=0;i<6;i++) s.box(k*.106,.579+i*.021,-.077,.022,.005,.163,metal);
    // Louvers in the two radiators.
    s.box(k*.128,.79,-.274,.095,.241,.077,black);
    for (let i=0;i<8;i++) s.box(k*.129,.698+i*.027,-.316,.088,.009,.013,dark);
    s.number((u,vv)=>v(-.345+k*(u-4.5)*.016,.917-vv*.017,.169),black);
  }
  // Wraparound headpipe and tapered high exhaust.
  s.path([P(.016,.68,.069),P(-.027,.641,.144),P(.171,.606,.151),
    P(.215,.553,.156),P(.146,.526,.171),P(-.245,.613,.148),P(-.453,.753,.145)],.023,0x987447,0,10);
  s.cylinder(P(-.393,.713,.146),P(-.491,.778,.153),.031,dark,.072);
  s.cylinder(P(-.491,.778,.153),P(-.747,.896,.154),.072,metal,.059);
  s.cylinder(P(-.747,.896,.154),P(-.8,.92,.154),.059,dark,.037);
  s.cylinder(P(-.796,.918,.154),P(-.817,.929,.154),.028,0x0a0a0c);
  for (const f of [.519,.695]) s.cylinder(P(-f,.551+f*.46,.154),P(-f-.014,.558+f*.46,.154),.074-(f-.5)*.06,dark);
  // Shock spring in front of the swingarm.
  for(let i=0;i<9;i++) s.cylinder(P(-.288+.01*i,.482+.033*i),P(-.282+.01*i,.498+.033*i),.048,0xe73929);
  s.cylinder(P(-.301,.409),P(-.173,.82),.024,metal);
  s.panels([[-.593,.993,.147],[-.14,.919,.165],[-.204,.765,.166],[-.423,.798,.164]],white,.041);
  s.panels([[-.58,.994,.152],[-.138,.932,.17],[-.157,.899,.171],[-.507,.946,.162]],blue);
  s.panels([[-.17,.943,.143],[.199,.998,.177],[.36,.98,.194],[.247,.703,.196],[.093,.778,.174]],blue,.043);
  s.panels([[.36,.98,.197],[.439,.991,.188],[.28,.738,.198],[.238,.7,.198]],blue,.033);
  s.panels([[-.048,.904,.164],[.377,.968,.2],[.257,.868,.2],[.019,.827,.172]],navy);
  s.panels([[.002,.826,.172],[.268,.867,.201],[.246,.837,.201],[.102,.814,.183]],cyan);
  // Slashed YZ lettering.
  s.panels([[.033,.898,.19],[.072,.903,.19],[.115,.873,.193],[.089,.866,.193]],white);
  s.panels([[.135,.912,.195],[.179,.919,.197],[.099,.849,.195],[.06,.842,.192]],white);
  s.panels([[.19,.922,.199],[.319,.942,.203],[.29,.92,.203],[.17,.903,.2]],white);
  s.panels([[.261,.929,.204],[.301,.927,.204],[.173,.868,.203],[.138,.868,.201]],white);
  s.panels([[.153,.884,.203],[.269,.901,.204],[.242,.88,.204],[.129,.863,.202]],white);
  return s.build();
}

function forks(lower) {
  const s = new Parts();
  for (const k of [-1,1]) {
    const v=(f,y,x)=>P(f,y,k*x);
    if (lower) {
      s.cylinder(v(.773,.356,.083),v(.586,.722,.083),.021,0xd7dbe0);
      s.cylinder(v(.769,.374,.09),v(.649,.611,.09),.033,white,.029);
      s.cylinder(v(.682,.546,.091),v(.671,.569,.091),.034,blue);
      s.cylinder(v(.775,.358,.046),v(.775,.358,.104),.029,dark);
      continue;
    }
    s.cylinder(v(.631,.64,.083),v(.379,1.124,.083),.028,gold,.031);
    s.cylinder(v(.634,.634,.083),v(.61,.681,.083),.032,black);
    s.cylinder(v(.39,1.101,.083),v(.372,1.14,.083),.032,blue);
    s.path([v(.398,1.081,.032),v(.382,1.155,.054),v(.368,1.197,.175),v(.311,1.195,.414)],.014,metal,0,10);
    s.cylinder(v(.345,1.196,.29),v(.311,1.195,.414),.021,black);
    s.cylinder(v(.346,1.196,.286),v(.344,1.196,.296),.033,navy);
    s.path([v(.356,1.194,.24),v(.407,1.18,.258),v(.383,1.173,.398)],.007,metal);
    s.path([v(.351,1.201,.232),v(.448,1.246,.119),v(.43,1.148,.063),v(.216,.978,.086)],.005,black);
  }
  if (lower) {
    s.box(-.068,.407,-.685,.038,.086,.057,dark);
    return s.build();
  }
  for(const [f,y] of [YZ.pivot,YZ.top]) s.box(0,y,-f,.214,.038,.077,metal);
  s.cylinder(P(.374,1.18,-.116),P(.374,1.18,.116),.041,blue);
  s.cylinder(P(.374,1.18,-.066),P(.374,1.18,.066),.042,navy);
  s.shell([[.35,.881,.051,.011,.018],[.56,.86,.084,.013,.028],[.756,.908,.098,.021,.018],
    [.967,.933,.092,.032,.014],[1.121,.911,.059,.016,.009]],blue,navy);
  s.face([P(.574,.882,-.095),P(.574,.882,.095),P(.477,1.152,.13),P(.477,1.152,-.13)],white);
  s.face([P(.494,1.119,-.128),P(.494,1.119,.128),P(.478,1.155,.131),P(.478,1.155,-.131)],blue);
  s.number((u,v)=>P(.500+v*.006,1.105-v*.016,(4-u)*.015),black);
  s.box(0,.963,-.56,.196,.083,.073,black);
  s.box(0,.963,-.593,.178,.059,.014,0x8eabc0);
  return s.build();
}

function swingarm() {
  const s=new Parts();
  s.panels([[-.734,.364,.107],[-.132,.527,.127],[-.112,.412,.127],[-.728,.313,.107]],metal,.038);
  for (const side of [-1,1]) s.cylinder(P(-.7,.34,.052*side),P(-.7,.34,.119*side),.021,dark);
  s.path([P(-.71,.478,-.089),P(-.082,.555,-.089),P(-.067,.425,-.089),P(-.72,.208,-.089)],.009,0x807356);
  s.box(.075,.374,.588,.043,.076,.057,dark);
  return s.build();
}

let geometry, material;
const hinge = new THREE.Vector3(0,.47,.12);

export function makeMotoBody() {
  geometry ??= [chassis(),forks(false),forks(true),swingarm(),tyre(true),tyre(false)];
  material ??= new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,
    roughness:.49,metalness:.27,envMapIntensity:.7});
  const [body,fork,slider,arm,front,rear]=geometry.map(g=>{
    const mesh=new THREE.Mesh(g,material);
    mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  });
  body.name=YZ.name;
  body.add(fork,arm);
  fork.add(slider);
  slider.add(front);
  arm.add(rear);
  front.position.set(0,YZ.wheelR,-YZ.frontF);
  rear.position.set(0,YZ.rearR,-YZ.rearF);
  return {body,fork,slider,arm,front,rear};
}

function machine(scene) {
  const parts=makeMotoBody();
  scene.add(parts.body);
  return {...parts,...attachLamps(parts.body,parts.fork),shade:contactShadow(scene)};
}

// Geometry shared across starts, parked bikes and network peers. Only the
// moving transforms are per machine. Reuse slots as chunks leave the view.
export class MotoFleet {
  constructor(scene) { this.scene=scene; this.slots=[]; }

  begin() { this.count=0; }

  put(b) {
    if (this.count>=24) return;
    const slot=this.slots[this.count++] ??= machine(this.scene);
    const {body,fork,slider,arm,front,rear,shade}=slot;
    const mud=motoMud.get(b.id);
    if (slot.mud !== mud) {
      slot.mud=mud;
      if (mud && !mud.frame) {
        mud.frame=mudPart(material,mud.data);
        mud.tyres=mud.wheels.map(w=>mudPart(material,w));
      }
      body.material=fork.material=slider.material=arm.material=mud?.frame ?? material;
      front.material=mud?.tyres[0] ?? material;
      rear.material=mud?.tyres[1] ?? material;
    }
    lightLenses(slot,b);
    shadeTyres(shade,b);
    body.visible=true;
    body.position.set(b.x,b.y,b.z);
    body.rotation.set(b.pitch,b.heading,-b.roll,'YXZ');
    body.scale.setScalar(b.scale);
    fork.quaternion.setFromAxisAngle(axis,-b.steer);
    fork.position.copy(pivot).applyQuaternion(fork.quaternion).negate().add(pivot);
    slider.position.set(0,b.dive || 0,.51*(b.dive || 0));
    arm.rotation.x=-(b.squat || 0)/.58;
    arm.position.copy(hinge).applyQuaternion(arm.quaternion).negate().add(hinge);
    front.rotation.x=-b.spin;
    rear.rotation.x=-(b.rearSpin ?? b.spin*YZ.wheelR/YZ.rearR);
  }

  end(glows) {
    if (glows) for (let i=0;i<this.count;i++) glowLenses(this.slots[i], glows);
    for(let i=this.count;i<this.slots.length;i++) {
      this.slots[i].body.visible=false;
      this.slots[i].shade.visible=false;
    }
  }
}
