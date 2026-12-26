import * as T from 'three';
import { Parts, decal } from '../airframes/parts.js';
import { audioGraph, gainAt, panAt } from '../audio.js';

const red=0xdb2023, white=0xf5f6ef, yellow=0xe6f436, black=0x17202b;
const rubber=0x15191d, alloy=0xb3bdc4, grey=0x596672, glass=0x263e50;
const sides=[-1,1];

// The parts builder batches the rigid details. Materials belong to this
// engine so a distant arrival or retirement can fade independently.
function assemble(parent,parts,name,lit=false) {
  const mesh=parts.mesh(name);
  mesh.material=lit ? new T.MeshBasicMaterial({vertexColors:true}) :
    new T.MeshStandardMaterial({vertexColors:true,metalness:.18,roughness:.46});
  parent.add(mesh);
  return mesh;
}

function sign(parent,caption,w,h,x,y,z,angle,ink='#172634',paper='#f7f8ef') {
  const plate=decal(w,h,(c,W,H)=>{
    c.fillStyle=paper;
    c.fillRect(0,0,W,H);
    c.font='900 '+Math.floor(H*.89)+'px Arial';
    c.textAlign='center';
    c.textBaseline='middle';
    c.fillStyle=ink;
    c.fillText(caption,W*.5,H*.56,W*.95);
  },false,512);
  plate.position.set(x,y,z);
  plate.rotation.y=angle;
  parent.add(plate);
}

function cab(p) {
  p.box(black,0,.67,0,1.67,.43,7.68);
  p.box(red,0,1.51,-2.36,2.38,.73,3.06);
  p.box(white,0,1.79,-2.41,2.4,.31,3);
  p.box(red,0,2.41,-2.34,2.29,1.02,2.8);
  p.box(white,0,2.98,-2.36,2.43,.16,2.99);
  p.box(black,0,2.43,-3.82,2.28,1.01,.12,.143);
  p.box(glass,0,2.44,-3.86,2.17,.9,.085,.143);
  p.box(black,0,1.28,-3.924,1.67,.59,.12);
  for (let i=0;i<5;i++) p.box(grey,0,1.08+i*.1,-3.993,1.52,.024,.035);
  p.box(white,0,.845,-3.83,2.47,.38,.48);
  p.box(black,0,.64,-3.85,2.34,.09,.38);
  p.box(black,0,.86,-4.075,.73,.19,.035);
  p.box(white,0,.86,-4.1,.48,.12,.02);
  p.box(black,0,3.09,-3.4,2.11,.07,.29);
  for (const s of sides) {
    p.rod(red,.066,[s*1.14,1.93,-3.88],[s*1.14,2.94,-3.75]);
    p.rod(black,.022,[s*.7,2.03,-3.98],[s*.23,2.12,-3.967]);
    p.rod(black,.03,[s*1.13,2.79,-3.64],[s*1.44,2.7,-3.75]);
    p.box(black,s*1.43,2.4,-3.74,.19,.54,.15);
    p.box(grey,s*1.43,2.4,-3.655,.155,.48,.035);
    for (const z of [-2.63,2.61]) {
      p.box(black,s*1.16,1.17,z,.18,.14,1.01);
      for (const end of sides) {
        p.box(black,s*1.16,1.035,z+end*.563,.18,.139,.362,end*.91);
        p.box(black,s*1.16,.727,z+end*.659,.17,.395,.092);
      }
    }
    p.box(grey,s*1.1,.63,-1.37,.35,.08,.85);
    p.box(grey,s*1.1,.91,-1.37,.35,.08,.85);
    p.box(white,s*1.11,1.08,-1.47,.26,.12,1.01);
    p.box(black,s*.967,.9,-4.07,.42,.2,.04);
    p.box(0xfa9425,s*1.164,.9,-4.094,.055,.17,.025);
  }
}

function equipment(p) {
  p.box(red,0,1.94,1.6,2.44,1.75,4.79);
  p.box(red,0,.852,.62,2.43,.55,2.65);
  p.box(red,0,.852,3.595,2.43,.55,.73);
  p.box(white,0,.685,3.895,2.5,.18,.35);
  p.box(alloy,0,2.86,1.59,2.39,.11,4.76);
  // Telescoping ladder with separate rails, rungs and a hose tray.
  for (const s of sides) {
    p.box(grey,s*1.16,2.97,1.57,.055,.15,4.8);
    p.box(alloy,.55+s*.31,3.02,1.43,.065,.185,4.99);
    p.rod(black,.123,[-.54+s*.135,3.04,-.66],[-.54+s*.135,3.04,3.84],.123,12);
    p.box(white,s*1.226,2.551,1.6,.02,.28,4.78);
    p.box(yellow,s*1.23,1.203,1.6,.025,.06,4.78);
    p.box(alloy,s*1.19,.57,.53,.18,.085,2.38);
    for (const [z,w] of [[-.08,1.22],[1.23,1.23],[2.935,1.995]]) {
      p.box(black,s*1.232,1.82,z,.015,1.12,w);
      p.box(alloy,s*1.243,1.82,z,.016,1.07,w-.08);
      for (let j=0;j<10;j++) p.box(grey,s*1.255,1.36+j*.099,z,.01,.012,w-.08);
      p.box(black,s*1.259,1.37,z,.025,.065,.44);
    }
    p.box(grey,s*1.22,.9,.98,.05,.41,1.16);
    for (const z of [.68,1.22]) {
      p.rod(alloy,.125,[s*1.22,.9,z],[s*1.32,.9,z],.125,12);
      p.rod(black,.079,[s*1.32,.9,z],[s*1.34,.9,z]);
    }
    for (const z of [-.51,1.68,3.77]) p.box(0xf6a318,s*1.242,.835,z,.015,.065,.115);
    p.box(black,s*1.05,1.05,4,.28,.48,.08);
    for (let j=0;j<6;j++) {
      const y=1.02+j*.27;
      p.box(yellow,s*.49,y,4.023,.94,.13,.032,0,0,s*.38);
    }
  }
  for (let i=0;i<17;i++) p.box(alloy,.55,3.025,-.91+i*.292,.6,.055,.055);
}

function wheel(parent,s,z) {
  const p=new Parts();
  const ring=(r,x,w,c)=>p.rod(c,r,[s*x,0,0],[s*(x+w),0,0],r,20);
  ring(.537,-.19,.38,rubber);
  ring(.336,.184,.023,grey);
  ring(.31,.204,.014,alloy);
  ring(.115,.211,.044,grey);
  for (let i=0;i<8;i++) {
    const t=i*Math.PI/4;
    p.oval(black,s*.218,.23*Math.cos(t),.23*Math.sin(t),.008,.043,.043,8);
  }
  const m=assemble(parent,p,'CAS wheel');
  m.position.set(s*1.02,.537,z);
  return m;
}

export function makeEngine() {
  const root=new T.Group(),p=new Parts(),lamps=new Parts();
  root.name='HZS ČR • CAS 20';
  root.rotation.order='YXZ';
  cab(p);
  equipment(p);
  assemble(root,p,'CAS 20');
  sign(root,'HASIČI',1.33,.291,0,1.79,-3.922,Math.PI,'#ce121a');
  sign(root,'2E5  0150',.47,.112,0,.86,-4.114,Math.PI);
  sign(root,'HASIČI    150',2.03,.319,0,2.678,4.035,0);
  const wheels=[],doors=[],blues=[];
  for (const s of sides) {
    sign(root,'HASIČI     150',2.75,.259,s*1.244,2.551,1.65,s*Math.PI/2);
    for (const z of [-2.63,2.61]) wheels.push(wheel(root,s,z));
    for (const z of [-3.727,-2.327]) {
      const d=new Parts();
      d.box(red,0,1.822,.657,.072,.881,1.309);
      d.box(white,0,1.79,.657,.086,.311,1.31);
      d.box(black,0,2.49,.657,.084,.886,1.307);
      d.box(glass,0,2.49,.657,.09,.78,1.17);
      d.box(black,s*.045,2.005,1.115,.037,.063,.21);
      const door=assemble(root,d,'CAS door');
      door.position.set(s*1.191,0,z);
      if (z<-3) sign(door,'HZS ČR',.76,.196,s*.049,1.79,.657,s*Math.PI/2);
      doors.push({door,s});
    }
    lamps.box(0xfff3cf,s*.95,.909,-4.105,.315,.135,.03);
    lamps.box(0xff3020,s*1.05,1.11,4.051,.235,.215,.025);
    const b=new Parts();
    b.box(0xffffff,s*.71,3.186,-3.4,.645,.144,.284);
    b.box(0xffffff,s*.65,1.427,-4.022,.18,.097,.04);
    b.box(0xffffff,s*1.073,2.956,3.854,.21,.16,.24);
    b.box(0xffffff,s*1.243,2.76,.04,.034,.08,.23);
    blues.push(assemble(root,b,'CAS beacon',true));
  }
  assemble(root,lamps,'CAS headlights',true);
  const materials=[];
  root.traverse(o=>{ if (o.material) materials.push(o.material); });
  let opacity=1;
  function show(p,travel,t,alarm,doorSide,open,alpha=1) {
    root.position.set(p.x,p.y,p.z);
    root.rotation.set(p.pitch ?? 0,p.heading,0,'YXZ');
    for (const wheel of wheels) wheel.rotation.x=-travel/.537;
    for (const {door,s} of doors) door.rotation.y=doorSide===s ? s*open*1.05 : 0;
    for (let i=0;i<2;i++) {
      const beat=(t+i*.35)%.7;
      const on=alarm && (beat<.085 || beat>.135 && beat<.225);
      const c=blues[i].material.color;
      if (on) i ? c.setRGB(4,.05,.025) : c.setRGB(.055,.64,5);
      else c.setHex(i ? 0x64090d : 0x123975);
    }
    if (opacity!==alpha) {
      opacity=alpha;
      for (const m of materials) {
        m.transparent=alpha<1;
        m.opacity=alpha;
      }
    }
  }
  return {root,show};
}

// A two-tone warning on the game's exterior bus. The envelope also goes
// silent when the game stops ticking while a tab or menu is paused.
export function warning() {
  let voice=null;
  function stop() {
    if (!voice) return;
    const {osc,pan,gain}=voice;
    osc.stop();
    osc.disconnect();
    pan.disconnect();
    gain.disconnect();
    voice=null;
  }
  function update(p,t) {
    const bus=audioGraph(),volume=bus && gainAt(.15,p.x,p.z,290);
    if (!volume) return stop();
    const {ctx,exterior}=bus,now=ctx.currentTime;
    if (!voice) {
      const osc=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
      osc.type='triangle';
      gain.gain.value=0;
      osc.connect(gain).connect(pan).connect(exterior);
      osc.start();
      voice={osc,gain,pan};
    }
    const {osc,gain,pan}=voice;
    osc.frequency.setTargetAtTime(t%.86<.43 ? 435 : 580,now,.018);
    pan.pan.setTargetAtTime(panAt(p.x,p.z),now,.04);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(volume,now,.045);
    gain.gain.setTargetAtTime(0,now+.21,.06);
  }
  return {update,stop};
}
