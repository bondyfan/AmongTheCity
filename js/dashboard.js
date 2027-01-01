// Geometry shared by cabins of one kind and wheel trim. Keep the steering
// wheel in its own local frame so the whole assembly turns about the column.
import * as THREE from 'three';
import { wheelParts, roundBox } from './cabinkit.js';
import { Soup } from './carbody.js';
import { panelGeometry } from './instruments.js';
import { classicCabin } from './classic-gauges.js';
import { roadsterDoor, roadsterDash, roadsterYoke } from './roadster-cabin.js';
import { classicDashboard } from './classic-dashboard.js';
import { phoneHolder, phoneParts, phoneShell } from './phone-holder.js';
import { phoneDisplay } from './dashboard-phone.js';
import { octaviaCabin } from './octavia-display.js';
import { octaviaDash, octaviaDoor } from './octavia-cabin.js';
import { octaviaWheel } from './octavia-wheel.js';

import { finish, dashboardMaterial, WOOD, BACKLIT } from './dashboard-finish.js';
export { dashboardMaterial };

const leather=finish(0x383b42,.73), rubber=finish(0x12151c,.85), gloss=finish(0x0c1016,.19);
const chrome=finish(0xc3cbd2,.29,.69), satin=finish(0x8e99a5,.41,.53);
const grip=finish(0x323236,.65), key=finish(0x34383b,.45);
const lit=hex=>finish(hex,.41,0,BACKLIT), icon=lit(0xe4f0fe);
const plain=new Map();
function material(colour){
  if(typeof colour==='object')return colour;
  if(!plain.has(colour))plain.set(colour,finish(colour));
  return plain.get(colour);
}

function kit(soup = new Soup(true), uv = [], frame = null) {
  function put(g, colour, x = 0, y = 0, z = 0, tilt = 0) {
    if (tilt) g.rotateX(-tilt);
    const mat=material(colour);
    g.translate(x,y,z);
    if (frame) g.applyMatrix4(frame);
    soup.add(g, mat);
    if(colour===grip) uv.push(...g.attributes.uv.array);
    else for(let i=0;i<g.attributes.position.count;i++) uv.push(mat.pattern,0);
  }
  function block(colour, w,h,d, x,y,z, r = 0, tilt = 0) {
    put(r ? roundBox(w,h,d,r) : new THREE.BoxGeometry(w,h,d), colour, x,y,z,tilt);
  }
  function build(){
    const geo=soup.build();
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    return geo;
  }
  return { put, block, build, inFrame: matrix => kit(soup, uv, matrix) };
}

export function pocketPhone() {
  return new THREE.Mesh(phoneShell(kit), dashboardMaterial);
}

// Parent to the door cards, so the extra trim disappears with the closed
// card when the game swaps in a moving door. Geometry shares its lifetime.
const doorTrim=new WeakMap();
export function fitDoorTrim(root,s) {
  const fitted=[];
  // The wheel has its own raised metal roundel over the shared decal.
  if(octaviaCabin(s.kind) && root.userData.badge)root.userData.badge.visible=false;
  root.userData.doorCards.forEach((card,i)=>{
    if(!card)return;
    let geometry=doorTrim.get(card.geometry);
    if(!geometry && octaviaCabin(s.kind)){
      geometry=octaviaDoor(s,i ? 1 : -1,kit());
      doorTrim.set(card.geometry,geometry);
    }
    if(!geometry && s.kind==='roadster'){
      geometry=roadsterDoor(s,i ? 1 : -1,kit());
      doorTrim.set(card.geometry,geometry);
    }
    if(!geometry){
      const side=i ? 1 : -1;
      const {block,build}=kit();
      const x=side*(s.dwHi-.044), y=s.beltY, a=s.dashZ+.035;
      const end=Math.min(s.bpillarZ-.036,s.seatZ+.26);
      const len=end-a, z=(end+a)*.5;
      block(leather,.044,.116,len,x,y-.061,z,.019);
      block(gloss,.007,.034,len-.024,x-side*.021,y-.051,z,.003);
      block(satin,.006,.010,len-.029,x-side*.024,y-.045,z,.002);
      block(0x69717a,.004,.002,len-.031,x-side*.024,y-.071,z);
      // Recess the release forward of the elbow and below the window cap.
      const handle=a+Math.min(.24,len*.32);
      block(rubber,.018,.065,.201,x-side*.021,y-.085,handle,.009);
      block(gloss,.013,.047,.18,x-side*.026,y-.085,handle,.006);
      block(chrome,.019,.016,.129,x-side*.030,y-.081,handle,.007,.07);
      block(satin,.022,.028,.027,x-side*.030,y-.086,handle-.063,.006);
      const rest=s.sillY-.080, pad=side*(s.dw-.115);
      block(leather,.110,.057,.48,pad,rest,s.seatZ-.058,.022);
      block(gloss,.067,.009,.124,pad,rest+.030,s.seatZ-.212,.004);
      for(const row of [-1,1]) for(const col of [-1,1]){
        const bx=pad+col*.014,bz=s.seatZ-.212+row*.025;
        block(key,.022,.010,.038,bx,rest+.036,bz,.004);
        block(satin,.017,.002,.004,bx,rest+.041,bz+.012);
      }
      geometry=build();
      doorTrim.set(card.geometry,geometry);
    }
    const mesh=new THREE.Mesh(geometry,dashboardMaterial);
    mesh.name='Driver door trim';
    card.add(mesh);
    fitted.push(mesh);
  });
  return fitted;
}

function steering(s, type, fixedHub = null) {
  const rotating = kit();
  const { put, block } = fixedHub ?? rotating;
  const r = s.wheelR;
  const wheel = wheelParts(type, r);
  // Opposite points on the leather give the grip path, including the
  // flattened bottom of the sport wheel. Sample before merging the spokes.
  const torus = wheel.rim[0], { tubularSegments, radialSegments, tube } = torus.parameters;
  const p = torus.attributes.position, opposite = radialSegments / 2 * (tubularSegments + 1);
  const path = [];
  for (let i=0; i<tubularSegments; i++) {
    path.push((p.getX(i)+p.getX(i+opposite))/2, (p.getY(i)+p.getY(i+opposite))/2);
  }
  for (const geo of wheel.rim) rotating.put(geo, geo===torus ? grip : leather);
  if (fixedHub) {
    for (const angle of [-.9, Math.PI+.9]) {
      const strip = new THREE.BoxGeometry(r*.30,.005,.003).translate(r*.71,0,.012);
      rotating.put(strip.rotateZ(angle),satin);
    }
  }
  for (const geo of wheel.pad) put(geo, leather);
  const sports = s.kind === 'bmw';
  const tesla = s.kind === 'tesla';
  // Raised horn pad, a recessed badge surround and its satin return.
  const padZ=type===2 ? .028 : .0255;
  put(new THREE.CircleGeometry(.033,40),gloss,0,0,padZ);
  put(new THREE.TorusGeometry(.032,.0017,6,40),satin,0,0,padZ+.001);
  if(type!==2) {
    put(new THREE.TorusGeometry(r*.305,.0014,6,48),rubber,0,0,.025);
    put(new THREE.TorusGeometry(r*.318,.0016,6,48),satin,0,0,.022);
    block(gloss,.033,r*.53,.012,0,-r*.54,.014,.005);
  }
  if (sports) block(0xf04838, .014,.045,.045, 0,r,0, .005);
  for (const side of [-1,1]) {
    const x = side*r*.585, y = type === 2 ? .022 : 0;
    if (classicCabin(s.kind)) {
      block(rubber,.059,.03,.01,x,y,.012,.005);
      block(grip,.054,.025,.009,x,y,.016,.004);
      continue;
    }
    block(satin, .098,.048,.026, x,y-.003,.013,.012);
    block(gloss, .093,.04,.021, x,y,.02,.009);
    block(chrome,.066,.0016,.002,x,y-.018,.028);
    if (tesla) {
      put(new THREE.CylinderGeometry(.011,.011,.021,12).rotateZ(Math.PI / 2), satin, x,y,.03);
      for(let i=-2;i<=2;i++) block(gloss,.022,.001,.001,x,y+i*.003,.041-i*i*.0005);
    } else {
      for (let i=-1; i<=1; i++) {
        const kx=x+.026*i;
        block(key,.024,.026,.009,kx,y,.031,.004);
        if(i===0) {
          if(side<0) put(new THREE.TorusGeometry(.0045,.0011,5,16),icon,kx,y,.036);
          else for(let j=-1;j<=1;j++) block(icon,.010,.0014,.002,kx,y+j*.0035,.036);
        } else if(side<0){
          block(icon,.010,.0017,.002,kx,y,.036);
          if(i>0) block(icon,.0017,.010,.002,kx,y,.036);
        } else for(const j of [-1,1]){
          put(new THREE.BoxGeometry(.007,.0018,.002).rotateZ(-i*j*.73),icon,kx,y+j*.0022,.036);
        }
      }
    }
    if (type !== 2) {
      const spoke = new THREE.BoxGeometry(.012, r*.55, .013).translate(.018*side,-r*.535,.015);
      put(spoke.rotateZ(side*.12), satin);
    }
  }
  const geometry = rotating.build();
  geometry.userData.grip = { path, tube, type };
  return geometry;
}

export function buildDashboard(s, type, wx) {
  const parts = kit(), panels = [];
  if (octaviaCabin(s.kind)) {
    octaviaDash(s,wx,parts,panels);
    return { fascia:parts.build(), instruments:panelGeometry(panels),
      steering:octaviaWheel(kit(),s.wheelR,grip), wx };
  }
  if (s.kind==='roadster') {
    const panel=roadsterDash(s,wx,parts);
    return { fascia:parts.build(), instruments:panelGeometry([panel]), steering:roadsterYoke(kit(),s.wheelR,type), wx };
  }
  if (classicCabin(s.kind)) {
    classicDashboard(s,wx,parts,panels);
    const frame=phoneHolder(s,wx,parts);
    const phone=phoneParts(frame,kit,()=>panelGeometry([phoneDisplay]));
    return { fascia:parts.build(), instruments: panelGeometry(panels), steering: steering(s,type), wx, phone };
  }
  const { put, block, build } = parts;
  const { kind, beltY:y, dashZ:z, cowlZ, iwF:w } = s;
  const electric = kind === 'tesla', sport = kind === 'bmw';
  const luxury = kind === 'mercedes', pickup = kind === 'ranger';
  const accent=lit(pickup ? 0xf59638 : luxury ? 0x90adff : sport ? 0xef5526 : electric ? 0xd7e9f4 : 0x63c7b5);
  const inlay=luxury||kind==='tesla' ? finish(luxury ? 0x745144 : 0xb58d66,.4,0,WOOD)
    : sport||electric ? finish(0x626e79,.34,.56) : satin;
  const depth = z-cowlZ;
  // Padded brow, undercut fascia, a thin metal return and recessed slots.
  block(leather,2*w,.215,depth+.025,0,y-.123,z-depth/2,.027);
  block(finish(0x44484e,.76),2*w-.005,.048,depth+.035,0,y-.026,z-depth/2,.016);
  // French seam on the padded brow, set back from the ventilation slots.
  const seamZ=z-.010;
  block(rubber,w*2-.034,.002,.004,0,y-.002,seamZ);
  const thread=finish(pickup ? 0xf39744 : sport ? 0xb4573d : luxury ? 0xbfa990 : 0x858892,.78);
  const count=Math.floor((w-.03)/.011);
  const stitches=new THREE.PlaneGeometry(.006,.0016).rotateX(-Math.PI/2);
  for(let i=-count;i<=count;i++) put(stitches.clone(),thread,i*.011,y-.0002,seamZ+.004);
  block(inlay,2*w-.018,electric ? .046 : .031,.019,0,y-.074,z+.017,.006);
  block(chrome,2*w-.018,.004,.009,0,y-.096,z+.025);
  block(accent,2*w-.024,.004,.005,0,y-.052,z+.026);
  block(gloss,2*w-.05,.024,.009,0,y-.031,z+.019);
  for (let k=0; k<2; k++) block(0x616267,2*w-.055,.002,.01,0,y-.035+k*.009,z+.024);
  for (const side of [-1,1]) {
    const x = side*(w-.094);
    if (!electric) {
      if (luxury) {
        put(new THREE.TorusGeometry(.051,.005,6,36),chrome,x,y-.088,z+.037);
        put(new THREE.CircleGeometry(.051,32),gloss,x,y-.088,z+.035);
        for (let i=0;i<8;i++) put(new THREE.BoxGeometry(.043,.006,.007).translate(.026,0,0).rotateZ(i*Math.PI/4),0x6a6c72,x,y-.088,z+.04);
      } else {
        block(chrome,.135,.081,.02,x,y-.092,z+.028,.009);
        block(rubber,.125,.071,.016,x,y-.092,z+.034,.007);
        for(let i=-2;i<=2;i++) block(0x565960,.119,.004,.012,x,y-.092+i*.012,z+.04);
        block(chrome,.032,.009,.01,x,y-.092,z+.049);
      }
    }
    const vx=side*w*.58,vz=cowlZ+.061;
    block(satin,.235,.005,.032,vx,y-.001,vz,.002);
    block(gloss,.23,.004,.029,vx,y+.0005,vz,.0015);
    for(let i=-9;i<=9;i++)block(key,.002,.003,.026,vx+i*.011,y+.002,vz);
    block(0x42464a,.22,.002,.002,vx,y+.003,vz);
    // Moulded demister outlets and rubber surrounds at both corners.
    if(depth>.12) {
      const px=side*(w-.089), pz=z-.063;
      put(new THREE.CylinderGeometry(.040,.042,.006,24),rubber,px,y,pz);
      put(new THREE.TorusGeometry(.039,.0018,5,28),satin,px,y+.003,pz,Math.PI/2);
      for(let i=-4;i<=4;i++)block(key,.065-i*i*.0025,.002,.003,px,y+.004,pz+i*.007);
    }
    // Stalks behind the wheel, clear of the display.
    put(new THREE.CylinderGeometry(.011,.014,.15,9).rotateZ(Math.PI/2),leather,wx+side*.111,s.wheelY-.019,s.wheelZ-.074);
    block(rubber,.069,.032,.036,wx+side*.172,s.wheelY-.019,s.wheelZ-.074,.01);
  }
  // Recessed glove compartment, with a bright catch under the inlay.
  const span=w-.217, gx=-Math.sign(wx)*(.178+span/2);
  block(rubber,span,.128,.018,gx,y-.167,z+.018,.008);
  block(leather,span-.009,.12,.021,gx,y-.168,z+.019,.009);
  block(gloss,.106,.026,.008,gx,y-.134,z+.031,.004);
  block(satin,.085,.007,.006,gx,y-.127,z+.036,.002);
  function panel(x,cy,cz,pw,ph,tilt,centre) {
    const loc = (d) => [x,cy-Math.sin(tilt)*d,cz-Math.cos(tilt)*d];
    block(satin,pw+.023,ph+.025,.026,...loc(.019),.011,tilt);
    block(gloss,pw+.019,ph+.021,.018,...loc(.011),.008,tilt);
    panels.push({x,y:cy,z:cz,w:pw,h:ph,tilt,centre});
  }
  if (kind === 'picasso') {
    // Recessed digital strip high in the centre of the scuttle, above the radio.
    const centreZ = z - .133;
    block(leather,.539,.138,.169,0,y+.056,centreZ-.076,.026);
    block(rubber,.522,.012,.188,0,y+.122,centreZ-.058,.006);
    panel(0,y+.061,centreZ+.018,.469,.097,.186,false);
  } else if (!electric) {
    const width = Math.min(.302, (w-Math.abs(wx)-.022)*2);
    panel(wx,y-.054,z+.069,width,.135,.29,false);
    // Deep, radiused binnacle; keep its forward lip above the dial faces.
    const top=y+.034;
    block(rubber,width+.043,.016,.111,wx,top,z+.029,.007,.08);
    block(leather,width+.056,.027,.106,wx,top+.011,z+.024,.013,.08);
    block(satin,width+.017,.002,.004,wx,top-.003,z+.085);
    for(const side of [-1,1]){
      const x=wx+side*(width/2+.016);
      block(leather,.020,.073,.080,x,y+.002,z+.03,.009);
      block(rubber,.008,.075,.014,x,y-.002,z+.068,.004);
    }
  }
  if (pickup) {
    // Tall SYNC stack with a vertical vent bank along each edge.
    for(const sign of [-1,1]){
      const x=sign*.142;
      block(chrome,.066,.175,.038,x,y-.086,z+.059,.013);
      block(rubber,.059,.168,.034,x,y-.086,z+.067,.011);
      for(let i=0;i<8;i++)block(satin,.05,.004,.014,x,y-.152+i*.019,z+.081);
      block(chrome,.035,.008,.01,x,y-.081,z+.094);
    }
  }
  const screenW = pickup ? .184 : electric ? .365 : sport ? .33 : .29;
  const screenH = pickup ? .261 : electric ? .222 : luxury ? .22 : .154;
  const screenY = y - (pickup ? .122 : electric ? .055 : sport ? .054 : .086);
  panel(0, screenY,z+(electric ? .119 : .094),screenW,screenH,.215,true);
  if (!electric) {
    const by = screenY-screenH/2-.039;
    block(gloss,screenW,.048,.036,0,by,z+.091,.012);
    for(const side of [-1,1]){
      const x = side*(screenW/2-.032);
      put(new THREE.CylinderGeometry(.022,.022,.021,32).rotateX(Math.PI/2),rubber,x,by,z+.12);
      put(new THREE.TorusGeometry(.020,.002,6,32),chrome,x,by,z+.131);
      put(new THREE.CircleGeometry(.018,32),key,x,by,z+.132);
      for(let i=0;i<24;i++) {
        const a=i*Math.PI/12;
        put(new THREE.BoxGeometry(.0015,.0015,.015).translate(.022,0,0).rotateZ(a),satin,x,by,z+.12);
      }
      block(accent,.003,.008,.003,x,by+.012,z+.133);
    }
    for(let i=-2;i<=2;i++) {
      const x=i*.027;
      block(key,.025,.023,.008,x,by,z+.111,.003);
      if(i) block(icon,.008,.0018,.002,x,by,z+.116);
      else for(let k=0;k<3;k++){
        put(new THREE.BoxGeometry(.012,.002,.002).translate(0,-.0035,0).rotateZ(k*Math.PI*2/3),
          lit(0xf43a29),x,by,z+.116);
      }
    }
  }
  // Tie the stack into the tunnel. Leave the existing shifter stem inside
  // a stepped leather boot and keep the electric console clear.
  const floor=s.floorY+.24, cz=z+.24;
  const cw=Math.min(.32,w*.42);
  block(leather,cw,.066,.542,0,floor-.006,z+.354,.024);
  block(gloss,cw-.046,.012,.444,0,floor+.026,z+.354,.005);
  for(const side of [-1,1]){
    block(satin,.006,.006,.43,side*(cw/2-.022),floor+.030,z+.354,.002);
    block(leather,.026,(y-floor-.19),.084,side*(cw/2-.019),(y+floor-.19)/2,z+.076,.012);
  }
  if(!electric){
    block(satin,.141,.014,.15,0,floor+.036,cz,.006);
    block(rubber,.129,.014,.139,0,floor+.043,cz,.006);
    put(new THREE.CylinderGeometry(.036,.065,.067,12),leather,0,floor+.077,cz);
    block(leather,.068,.063,.071,0,floor+.126,cz,.027);
    block(satin,.050,.008,.052,0,floor+.155,cz,.004);
    block(gloss,.043,.007,.045,0,floor+.158,cz,.003);
  }
  for(const d of [.413,.523]){
    put(new THREE.CylinderGeometry(.052,.055,.01,24),rubber,0,floor+.034,z+d);
    put(new THREE.TorusGeometry(.051,.003,6,32),satin,0,floor+.039,z+d,Math.PI/2);
  }
  // Bake the stationary horn and controls into the fascia in column coordinates.
  const hub = kind === 'picasso'
    ? parts.inFrame(new THREE.Matrix4().makeRotationX(-s.rake).setPosition(wx,s.wheelY,s.wheelZ))
    : null;
  const wheel = steering(s,type,hub);
  return { fascia: build(), instruments: panelGeometry(panels), steering: wheel, fixedHub: !!hub, wx };
}
