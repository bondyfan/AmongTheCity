// Geometry shared by cabins of one kind and wheel trim. Keep the steering
// wheel in its own local frame so the whole assembly turns about the column.
import * as THREE from 'three';
import { wheelParts, roundBox } from './cabinkit.js';
import { Soup } from './carbody.js';
import { panelGeometry } from './instruments.js';

const leather = 0x363941, rubber = 0x141619, gloss = 0x0c1016, chrome = 0xc3cbd2;
const materials = new Map();
function material(hex) {
  if (!materials.has(hex)) {
    const c = new THREE.Color(hex);
    materials.set(hex, { c: c.toArray(), r: .55, m: 0 });
  }
  return materials.get(hex);
}
export const dashboardMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: .53, metalness: .14, envMapIntensity: .7, emissive: 0x090b0d,
});

function kit() {
  const soup = new Soup(true);
  function put(g, colour, x = 0, y = 0, z = 0, tilt = 0) {
    if (tilt) g.rotateX(-tilt);
    soup.add(g.translate(x,y,z), material(colour));
  }
  function block(colour, w,h,d, x,y,z, r = 0, tilt = 0) {
    put(r ? roundBox(w,h,d,r) : new THREE.BoxGeometry(w,h,d), colour, x,y,z,tilt);
  }
  return { put, block, build: () => soup.build() };
}

function steering(s, type) {
  const { put, block, build } = kit();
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
  for (const geo of wheel.rim) put(geo, 0x292a30);
  for (const geo of wheel.pad) put(geo, leather);
  const sports = s.kind === 'bmw' || s.kind === 'roadster';
  const tesla = s.kind === 'tesla' || s.kind === 'roadster';
  if (sports) block(0xf04838, .014,.045,.045, 0,r,0, .005);
  for (const side of [-1,1]) {
    const x = side*r*.585, y = type === 2 ? .022 : 0;
    block(0x9ca5b0, .098,.046,.026, x,y-.004,.013,.012);
    block(gloss, .093,.04,.021, x,y,.02,.009);
    if (tesla) {
      put(new THREE.CylinderGeometry(.011,.011,.021,12).rotateZ(Math.PI / 2), 0x72787d, x,y,.03);
    } else {
      for (let i=-1; i<=1; i++) {
        block(0x46494f,.023,.024,.009,x+.027*i,y,.031,.004);
        block(0xffffff,.011,.002,.003,x+.027*i,y,.036);
        if (!i) block(0xffffff,.002,.011,.003,x,y,.036);
      }
    }
    if (type !== 2) {
      const spoke = new THREE.BoxGeometry(.012, r*.55, .013).translate(.018*side,-r*.535,.015);
      put(spoke.rotateZ(side*.12), 0x838991);
    }
  }
  const geometry = build();
  geometry.userData.grip = { path, tube, type };
  return geometry;
}

export function buildDashboard(s, type, wx) {
  const { put, block, build } = kit(), panels = [];
  const { kind, beltY:y, dashZ:z, cowlZ, iwF:w } = s;
  const electric = kind === 'tesla' || kind === 'roadster', sport = kind === 'bmw';
  const luxury = kind === 'mercedes', small = kind === 'fabia';
  const accent = luxury ? 0x90adff : sport ? 0xef5526 : electric ? 0xd7e9f4 : 0x63c7b5;
  const inlay = electric ? (kind === 'roadster' ? 0x4c5258 : 0xb58d66)
    : luxury ? 0x745144 : sport ? 0x666f79 : 0x858d95;
  const depth = z-cowlZ;
  // Padded brow, undercut fascia, a thin metal return and recessed slots.
  block(leather,2*w,.215,depth+.025,0,y-.123,z-depth/2,.027);
  block(0x484b50,2*w-.005,.048,depth+.035,0,y-.026,z-depth/2,.016);
  block(inlay,2*w-.018,electric ? .046 : .031,.019,0,y-.074,z+.017,.006);
  block(chrome,2*w-.018,.004,.009,0,y-.096,z+.025);
  block(accent,2*w-.024,.004,.005,0,y-.052,z+.026);
  block(gloss,2*w-.05,.024,.009,0,y-.031,z+.019);
  for (let k=0; k<2; k++) block(0x616267,2*w-.055,.002,.01,0,y-.035+k*.009,z+.024);
  for (const side of [-1,1]) {
    const x = side*(w-.094);
    if (!electric) {
      if (luxury || small) {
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
    block(rubber,.225,.005,.028,side*w*.58,y-.001,cowlZ+.065);
    // Stalks behind the wheel, clear of the display.
    put(new THREE.CylinderGeometry(.011,.014,.15,9).rotateZ(Math.PI/2),leather,wx+side*.111,s.wheelY-.019,s.wheelZ-.074);
    block(rubber,.069,.032,.036,wx+side*.172,s.wheelY-.019,s.wheelZ-.074,.01);
  }
  function panel(x,cy,cz,pw,ph,tilt,centre) {
    const loc = (d) => [x,cy-Math.sin(tilt)*d,cz-Math.cos(tilt)*d];
    block(0x767d85,pw+.023,ph+.025,.026,...loc(.019),.011,tilt);
    block(gloss,pw+.019,ph+.021,.018,...loc(.011),.008,tilt);
    panels.push({x,y:cy,z:cz,w:pw,h:ph,tilt,centre});
  }
  if (!electric) {
    const width = Math.min(.302, (w-Math.abs(wx)-.022)*2);
    panel(wx,y-.054,z+.069,width,.135,.29,false);
    if (!sport) block(leather,width+.053,.028,.096,wx,y+.038,z+.03,.013,.1);
  }
  const screenW = electric ? .365 : sport ? .33 : small ? .246 : .29;
  const screenH = electric ? .222 : luxury ? .22 : .154;
  const screenY = y - (electric ? .055 : sport ? .054 : .086);
  panel(0, screenY,z+(electric ? .119 : .094),screenW,screenH,.215,true);
  if (!electric) {
    const by = screenY-screenH/2-.039;
    block(gloss,screenW,.048,.036,0,by,z+.091,.012);
    for(const side of [-1,1]){
      const x = side*(screenW/2-.032);
      put(new THREE.CylinderGeometry(.021,.021,.023,24).rotateX(Math.PI/2),chrome,x,by,z+.12);
      put(new THREE.CircleGeometry(.018,24),rubber,x,by,z+.132);
      block(accent,.003,.008,.003,x,by+.012,z+.133);
    }
    for(let i=-2;i<=2;i++) block(i===0 ? 0xe34938 : 0xa2adb7,.014,.005,.004,i*.027,by,z+.112);
  }
  return { fascia: build(), instruments: panelGeometry(panels), steering: steering(s,type), wx };
}
