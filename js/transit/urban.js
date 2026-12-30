import * as THREE from 'three';
import { rect, rrect, ellipse } from '../carbody.js';
import { TRANSIT_BODY, cityBusJoints } from '../transitbody.js';

// Urbanway-inspired body on the existing game chassis. The centre of each
// boarding door stays on its simulation anchor. All dimensions in metres.
export const leaves = Object.entries(TRANSIT_BODY.bus.doors).map(([name,d])=>{
  const w=TRANSIT_BODY.bus.halfWidth[name];
  return [d-5.5-w,d-5.5+w];
});
const finish = (hex,r=.46,m=.05) => ({c:new THREE.Color(hex).toArray(),r,m});
const crimson = finish(0xd21c2c,.31);
const seal = finish(0x282f34,.67);
const aluminium = finish(0x92989c,.34,.45);
const yellow = finish(0xf6c02f);
const blue = finish(0x176793);
const clear = finish(0xc8d4d7,.14,.12);
const front = {h:.35,hu:.19};
const side = {h:1,hu:.16};
const twin = {...front,mirror:true};
const inset = (x,y,w,h,r=.025) => rrect(x,y,x+w,y+h,r,2);

function nose(c,{M,box}) {
  const d=(poly,mat,eps=.005,opt=front)=>c.d('front',poly,mat,{...opt,eps});
  const rr=c.lod ? rect : rrect;
  d(rr(-1.105,1.14,1.105,2.77,.088,3),M.gloss);
  c.g('front',rr(-1.039,1.217,1.039,2.543,.048,3),{...front,eps:.012});
  // Brushed brow, tapering red ribbon, chin intake and split lamp housings.
  d([[-.81,1.096],[-.52,.917],[.52,.917],[.81,1.096]],seal);
  d([[-.773,1.085],[-.50,.937],[.50,.937],[.773,1.085]],aluminium,.009);
  d([[-.635,.835],[-.572,.728],[.572,.728],[.635,.835]],crimson);
  d([[-.572,.724],[-.548,.699],[.548,.699],[.572,.724]],M.dark);
  d([[-.68,.375],[-.53,.624],[.53,.624],[.68,.375]],M.dark);
  d([[.674,.877],[1.028,1.059],[1.045,.818],[.69,.815]],seal,.006,twin);
  d([[.678,.812],[1.052,.827],[1.04,.615],[.711,.624]],M.lens,.007,twin);
  c.put(c.head,'front',rect(.736,.66,1.013,.775),null,{...twin,eps:.013,gate:1});
  c.put(c.head,'front',rect(.735,.635,1.013,.655),null,{...twin,eps:.014});
  c.put(c.indicator,'front',ellipse(.94,.906,.041,.035,10),null,{...front,eps:.022});
  c.near(()=>{
    d([[.731,.867],[.993,1.003],[1.009,.863]],aluminium,.011,twin);
    d(ellipse(.94,.906,.038,.03,10),M.amber,.016,twin);
    for(const x of [.80,.943]) {
      d(ellipse(x,.715,.062,.054,12),M.satin,.018,twin);
      c.put(c.head,'front',ellipse(x,.715,.044,.038,10),null,{...twin,eps:.024,gate:1});
    }
    d(ellipse(.894,.478,.064,.064,12),seal,.008,twin);
    d(ellipse(.894,.478,.046,.046,10),clear,.013,twin);
    for(let k=0;k<4;k++) d(rect(-.49,.405+.05*k,.49,.42+.05*k),seal,.01);
    d([[.459,.622],[.466,.639],[.701,.603],[.703,.585]],aluminium,.009,twin);
    d(rect(.703,.585,1.043,.603),aluminium,.009,twin);
    d([[.665,.34],[.686,.34],[.785,.58],[.771,.58]],aluminium,.007,twin);
    // A winged shield drawn for the game, clear of the plate below it.
    d([[-.08,.842],[.08,.842],[.065,.735],[0,.682],[-.065,.735]],M.white,.014);
    d([[-.048,.82],[.048,.82],[.042,.752],[0,.724],[-.042,.752]],crimson,.019);
    for(let k=0;k<3;k++) d(rect(.06,.753+.028*k,.144+.03*k,.765+.028*k),M.white,.015,twin);
    // Narrow cast ribs echo the trapezoid under the windshield.
    for(let k=0;k<3;k++) {
      const x=.017+k*.051;
      d([[x,.965],[x+.027,.965],[x+.081,1.05],[x+.048,1.05]],M.chrome,.016,twin);
    }
    // The WebGPU crew pass opens a 32 mm gasket behind every pane.
    // The wiper linkage and blades run outside it, along the curved glass.
    for(const [x0,x1] of [[-.94,-.08],[.06,.96]]) {
      d(ellipse(x0,1.17,.036,.035,10),M.dark,.023);
      d([[x0-.014,1.18],[x0+.012,1.16],[x0+.48,1.322],[x0+.46,1.351]],seal,.054);
      d([[x0+.047,1.30],[x1,1.341],[x1,1.367],[x0+.047,1.326]],M.rubber,.062);
    }
  });
  for (const s of [-1,1]) {
    const x=s*1.451;
    c.detail.add(box(.169,.382,.115,x,2.086,-5.43,-s*.2),M.dark);
    c.detail.add(box(.33,.041,.045,s*1.307,2.36,-5.36),M.rubber);
    c.detail.add(box(.04,.132,.052,x,2.32,-5.39),M.dark);
    c.near(()=>{
      c.detail.add(box(.146,.241,.015,x-s*.012,2.137,-5.364,-s*.2),M.mirror);
      c.detail.add(box(.143,.086,.016,x-s*.012,1.966,-5.364,-s*.2),aluminium);
      c.detail.add(box(.34,.023,.04,s*1.30,2.295,-5.38),seal);
      c.detail.add(box(.105,.129,.072,s*1.154,2.335,-5.33),M.dark);
    });
  }
}

function flanks(c,{M,box}) {
  const windows = [
    [[-5.15,-3.96],[-3.88,-2.36],[-2.28,-.85],[-.77,.68],[.76,2.19],[2.27,3.8],[3.88,4.91]],
    [[-3.95,-2.43],[-2.35,-.988],[.59,1.533],[2.888,4.02],[4.10,4.94]],
  ];
  for (const s of [-1,1]) {
    const opt={...side,flip:s<0};
    const band=(a,b,y,t,mat,eps=.004)=>c.band(c.detail,a,b,y,t,mat,{...opt,eps});
    band(-5.235,5.19,1.264,2.674,M.gloss);
    band(-5.04,5.025,2.73,2.80,crimson);
    const runs=s<0 ? [[-5.03,-4.01],[-2.8,2.8],[4.01,5.035]] :
      [[-2.8,-.947],[.546,1.568],[4.01,5.035]];
    for(const [a,b] of runs) {
      band(a,b,.356,.517,crimson);
      if(!c.lod) {
        band(a,b,.336,.356,M.dark);
        band(a,b,.535,.551,seal);
      }
    }
    // Individual panes keep their gasket and shot metadata at close range.
    for(const [a,b] of windows[s>0?1:0]) {
      if(c.lod) {
        c.g('side',rect(a,1.313,b,2.555),{...opt,eps:.011});
        continue;
      }
      c.g('side',rrect(a,1.313,b,2.555,.034,2),{...opt,eps:.011});
      c.panes.at(-1).saloon=true;
      if (b-a>1.17 && !(s>0 && a< -2.42)) {
        // Exterior slider channels stand clear of the aperture mask.
        band(a,b,2.251,2.278,seal,.047);
        band(a+(b-a)*.64,a+(b-a)*.64+.025,2.27,2.56,M.dark,.047);
      }
    }
    c.near(()=>{
      for(const z of cityBusJoints) {
        if(s>0 && leaves.some(([a,b])=>z>=a && z<=b)) continue;
        band(z-.006,z+.006,.288,1.262,seal,.009);
      }
      band(4.055,4.825,.575,.799,seal);
      for(let j=0;j<6;j++) band(4.065,4.815,.58+j*.036,.594+j*.036,aluminium,.009);
      for(const z of [-3.4,3.4]) {
        // Radial trim around the real opening. End it at the wheel centre.
        const R=c.S.R;
        for(let i=0;i<18;i++) {
          const a=Math.PI*i/18,b=Math.PI*(i+1)/18;
          const p=(a,r)=>[z+r*Math.cos(a),c.K.wheelR+r*Math.sin(a)];
          c.d('side',[p(a,R+.004),p(a,R+.043),p(b,R+.043),p(b,R+.004)],seal,opt);
        }
      }
      for(const z of [-3.5,3.51,4.88]) {
        band(z-.074,z+.074,1.024,1.068,seal);
        band(z-.06,z+.06,1.031,1.061,M.amber,.01);
      }
      for(const z of [-2.4,2.57]) band(z-.08,z+.08,2.642,2.659,aluminium,.009);
    });
  }
  for(const [a,b] of leaves) {
    const m=(a+b)*.5;
    c.d('side',rect(a,.30,b,2.63),M.rubber,{...side,eps:.008});
    c.d('side',rect(a+.035,.325,b-.035,.372),aluminium,{...side,eps:.011});
    if(c.lod) for(const [u,v] of [[a+.057,m-.026],[m+.026,b-.057]])
      c.g('side',rect(u,.436,v,2.476),{...side,eps:.015});
    c.near(()=>{
      for(const [u,v] of [[a+.057,m-.026],[m+.026,b-.057]]) {
        c.g('side',inset(u,.436,v-u,2.04),{...side,eps:.015});
        c.panes.at(-1).saloon=true;
        c.d('side',rect(u,1.135,v,1.17),seal,{...side,eps:.052});
        c.detail.add(box(.03,1.51,.031,1.161,1.421,(u+v)/2),crimson);
        c.detail.add(box(.03,.094,.069,1.163,1.2,(u+v)/2),yellow);
      }
      c.d('side',rect(m-.008,.367,m+.008,2.57),aluminium,{...side,eps:.012});
      for (const z of [a+.023,b-.023]) for (const y of [.64,2.21])
        c.d('side',rect(z-.015,y,z+.015,y+.135),seal,{...side,eps:.014});
      c.d('side',ellipse(b-.039,1.245,.034,.034,10),yellow,{...side,eps:.021});
      if (m<1) {
        const x=m+.139;
        c.d('side',ellipse(x,1.402,.083,.083,16),blue,{...side,eps:.056});
        c.d('side',ellipse(x,1.439,.014,.014,8),M.white,{...side,eps:.059});
        c.d('side',rect(x-.027,1.381,x+.027,1.414),M.white,{...side,eps:.06});
        c.d('side',rect(x-.01,1.347,x+.01,1.384),M.white,{...side,eps:.06});
      }
    });
  }
}

function tail(c,{M,box}) {
  const d=(poly,mat,eps=.005,opt=front)=>c.d('rear',poly,mat,{...opt,eps});
  d((c.lod ? rect : rrect)(-1.11,1.682,1.11,2.68,.075,2),M.gloss);
  c.g('rear',rect(-.98,1.752,.98,2.557),{...front,eps:.011});
  d(rect(-.819,.724,.819,.894),seal);
  d(rect(-.99,.366,.99,.475),crimson);
  d(rect(-.345,.513,.345,.68),seal);
  d((c.lod ? rect : rrect)(.915,.662,1.098,1.615,.065,2),M.lens,.006,twin);
  for(const y of [.852,1.348])
    c.put(c.tail,'rear',ellipse(1.005,y,.061,.071,c.lod?6:12),null,{...twin,eps:.014,gate:.9});
  c.put(c.indicator,'rear',ellipse(1.005,1.49,.061,.063,10),null,{...front,eps:.022});
  c.near(()=>{
    for(const y of [.852,1.046,1.2,1.348,1.49])
      d(ellipse(1.005,y,.072,.077,12),aluminium,.01,twin);
    for(const y of [1.046,1.2,1.49]) {
      d(ellipse(1.005,y,.058,.061,12),y===1.046?clear:y===1.2?M.ruby:M.amber,.014,twin);
      d(rect(.968,y+.006,1.042,y+.017),M.satin,.019,twin);
    }
    c.put(c.brake,'rear',ellipse(1.005,.96,.061,.044,10),null,{...twin,eps:.016});
    c.put(c.brake,'rear',rect(-.28,2.602,.28,2.647),null,{...front,eps:.014});
    for(let j=0;j<5;j++) d(rect(-.8,.737+j*.031,.8,.748+j*.031),aluminium,.01);
    for(const x of [-.839,.839]) d(rect(x-.006,.69,x+.006,1.642),seal);
    d(rect(-.838,1.62,.838,1.639),seal);
    d(rect(.615,.542,.784,.57),M.ruby,.009,twin);
    c.detail.add(box(.22,.087,.13,-.78,.315,5.448),M.dark);
  });
}

function roof(c,{M,box}) {
  const y=c.S.topAt(0,0);
  c.detail.add(box(1.71,.19,2.78,0,y+.066,.98),M.white);
  c.near(()=>{
    c.detail.add(box(1.58,.04,2.65,0,y+.159,.98),aluminium);
    for (const z of [-3.22,3.91]) {
      c.detail.add(box(.82,.063,.76,0,y+.014,z),seal);
      c.detail.add(box(.77,.054,.71,0,y+.058,z),M.white);
    }
    for (const z of [.33,1.61]) {
      const fan=new THREE.CylinderGeometry(.47,.47,.035,18).translate(0,y+.19,z);
      c.detail.add(fan,seal);
      for (let j=-4;j<=4;j++)
        c.detail.add(box(2*Math.sqrt(.21-j*j*.01),.019,.022,0,y+.21,z+j*.1),aluminium);
    }
  });
}

export function cityBus(c,tools) {
  nose(c,tools);
  flanks(c,tools);
  tail(c,tools);
  roof(c,tools);
}
