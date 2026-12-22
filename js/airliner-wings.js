// The wing, including its moving slats and flaps, is part of the one body
// buffer. A spanwise hinge cuts the profile instead of duplicating a slab.
import * as THREE from 'three';
import { AIRLINER as A } from './airliner-layout.js';
import { PAINT, prismZY, tube } from './airliner-geom.js';
import { COAT } from './airliner-finish.js';

const DEG = Math.PI / 180;
const H = A.wingHalfSpan;
const leading = x => A.wingRootLeadingZ + x * Math.tan(A.wingSweepDeg*DEG);
const chord = x => A.wingRootChord + (A.wingTipChord-A.wingRootChord)*x/H;
const level = x => A.wingRootY + x * Math.tan(A.wingDihedralDeg*DEG) - .17;
const at = (x,f) => leading(x) + f*chord(x);
const camber = f => .057*Math.sin(Math.PI*f) - .036*f;
const profile = (x,f) => chord(x)*.40*(.2969*Math.sqrt(f) - .126*f -
  .3516*f*f + .2843*f**3 - .1015*f**4);
const point = (side,x,f,face=0) =>
  [side*x, level(x)+camber(f)+face*profile(x,f), at(x,f)];

function quad(a,b,c,d,flip) {
  const pos=flip ? [...a,...c,...b,...c,...a,...d] : [...a,...b,...c,...c,...d,...a];
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.computeVertexNormals();
  return g;
}

// The same endpoints define both hinge axis and panel boundaries. Surface
// normals are rotated together with the vertices when the pilot sets flaps.
function panel(body,side,x0,x1,stations,kind) {
  const start = body.vertexCount;
  for (const face of [1,-1]) {
    const p=(x,f)=>point(side,x,f,face);
    for(let i=1;i<stations.length;i++) {
      const f=stations[i-1], g=stations[i], metal=g<=.105;
      const shade = g===.12 || g===.72 || g===.965 ? 0x566270 :
        metal ? 0x9caab5 : g<=.72 ? 0xd8dfe6 : 0xe9ebef;
      body.part(quad(p(x0,f),p(x0,g),p(x1,g),p(x1,f),side*face<0),shade,
        metal ? COAT.metal : COAT.enamel);
    }
    const edge=face===1 ? x1 : x0;
    for(let i=1;i<stations.length;i++) {
      const a=stations[i-1], b=stations[i];
      body.add(quad(point(side,edge,a,1),point(side,edge,b,1),point(side,edge,b,-1),
        point(side,edge,a,-1),side*face<0),0x6a7280);
    }
  }
  for(const f of [stations[0],stations.at(-1)]) {
    if(f===0)continue;
    body.add(quad(point(side,x0,f,1),point(side,x1,f,1),point(side,x1,f,-1),
      point(side,x0,f,-1),(f===stations[0])!==(side===1)),0x536273);
  }
  if(!kind)return;
  const f=kind==='flap' ? .72 : .12;
  const p0=point(side,x0,f), p1=point(side,x1,f);
  const h=new THREE.Vector3(...p1).sub(new THREE.Vector3(...p0)).normalize().toArray();
  return {kind,start,count:body.vertexCount-start,p0,h,sign:kind==='flap'?side:-side};
}

function winglet(body,side) {
  // A blending radius at the tip, then an aft-swept blade and a silver edge.
  const stations=[
    [H-.45,0,0,1.59],[H-.23,.06,.02,1.50],[H-.095,.17,.08,1.41],
    [H,.34,.19,1.29],[H+.03,.53,.29,1.19],[H+.066,.8,.42,1.08],
    [H+.19,2.1,1.11,.58],
  ];
  const pt=([x,y,d,c],u,s)=>[side*(x+(y>.08 ? -.035*s : 0)),level(x)+y+(y<=.08 ? .044*s : 0),
    leading(H-.45)+d+c*u];
  for(let i=1;i<stations.length;i++) {
    const a=stations[i-1],b=stations[i];
    for(const s of [-1,1]) {
      const color=i<=2 ? PAINT.white : i===5 ? 0x15bdd1 : PAINT.navy;
      body.add(quad(pt(a,0,s),pt(a,1,s),pt(b,1,s),pt(b,0,s),s*side<0),color);
    }
    for(const u of [0,1])body.part(quad(pt(a,u,-1),pt(a,u,1),pt(b,u,1),pt(b,u,-1),
      (u===0)!==(side===1)),0x9eabb6,COAT.metal);
  }
  const end=stations.at(-1);
  body.add(quad(pt(end,0,-1),pt(end,1,-1),pt(end,1,1),pt(end,0,1),side>0),PAINT.navy);
}

function details(body,side) {
  // Printed walkway and joints, conformed to each chord. Short sections
  // follow the upper surface even in the close passenger window view.
  function stripe(x0,x1,f0,f1,color) {
    const p=(x,f)=>{const a=point(side,x,f,1);a[1]+=.006;return a;};
    body.add(quad(p(x0,f0),p(x0,f1),p(x1,f1),p(x1,f0),side<0),color);
  }
  for(const f of [.218,.61])stripe(2,7,f,f+.008,0x405063);
  for(let x=3.12;x<H-.5;x+=1.55)
    for(const [a,b] of [[.12,.22],[.22,.34],[.34,.5],[.5,.61],[.61,.71]])
      stripe(x,x+.016,a,b,0x95a3af);
  for(const [a,b] of [[.22,.34],[.34,.5],[.5,.61]])stripe(6.96,7,a,b,0x405063);

  // Walkway chevrons and the paired inspection covers on the inboard wing.
  for(const x of [3.84,5.25,6.54]) {
    const y = level(x)+camber(.28)+profile(x,.28)+.009;
    const mark = new THREE.CircleGeometry(.098,12).rotateX(-Math.PI/2)
      .rotateZ(side*.061).translate(side*x,y,at(x,.28));
    body.add(mark,0x89949f);
    for(const dir of [-1,1]) {
      const chevron = new THREE.PlaneGeometry(.172,.027).rotateX(-Math.PI/2)
        .rotateY(dir*.54).rotateZ(side*.061)
        .translate(side*x+dir*.062,y+.002,at(x,.28)-.165);
      body.add(chevron,0x524d4a);
    }
  }

  // Streamlined flap track fairings. These stay fixed to the torque box.
  for(const x of [4.5,7.8,11.1,14.4]) {
    const z=at(x,.86), scale=1-x/35;
    const sections=[[-1.42,.09],[-.65,.19],[.32,.19],[.94,.118],[1.51,.012]];
    const rings=sections.map(([dz])=>z+dz*scale);
    body.add(tube(rings,t=>{
      const r=sections[rings.indexOf(t)][1]*scale;
      return {xc:side*x,yc:level(x)-.19*scale,a:r,b:r*1.35};
    },12),0xaeb8c2);
  }

  const x = A.engineX;
  body.add(prismZY([[-3.38,2.49],[-3.12,2.82],[-2.78,2.94],[-.23,3.15],
    [.42,3.25],[2.25,3.13],[1.68,2.93],[-.6,2.15],[-2.62,2.26]],.318,side*x-.159),0xc7d1dc);
  body.part(prismZY([[-3.29,2.67],[-3.03,2.82],[-1.7,2.95],[-2.95,2.73]],.34,side*x-.17),
    0x909da9,COAT.metal);
}

function stabilizer(body,side) {
  const p=(x,f,face)=>{
    const chord=A.stabRootChord+(A.stabTipChord-A.stabRootChord)*x/A.stabHalfSpan;
    return [side*x,A.stabY+.108*x+.036*chord*Math.sin(Math.PI*f**.65)*face,
      A.stabRootLeadingZ+x*Math.tan(A.stabSweepDeg*DEG)+chord*f];
  };
  const fs=[0,.05,.22,.52,.78,1];
  for(let i=1;i<fs.length;i++)for(const s of [1,-1]) {
    const f=fs[i-1],g=fs[i],x=A.stabHalfSpan;
    body.part(quad(p(0,f,s),p(0,g,s),p(x,g,s),p(x,f,s),s*side<0),
      i===1 ? 0x9da7b0 : PAINT.white, i===1 ? COAT.metal : COAT.enamel);
    if(s===1)body.add(quad(p(x,f,1),p(x,g,1),p(x,g,-1),p(x,f,-1),side<0),PAINT.white);
  }
}

export function addAirframe(body) {
  const panels=[];
  for(const side of [1,-1]) {
    for(const [a,b] of [[1.52,4.5],[4.5,7.8],[7.8,11.1],[11.1,14.4],[14.4,H-.45]]) {
      const slat=panel(body,side,a,b,[0,.004,.016,.045,.105,.115,.12],a>=7.8 && b<=14.4?'slat':null);
      panel(body,side,a,b,[.12,.22,.34,.50,.61,.715,.72]);
      const flap=panel(body,side,a,b,[.72,.84,.958,.965,1],b<=14.4?'flap':null);
      if(slat)panels.push(slat);
      if(flap)panels.push(flap);
    }
    winglet(body,side);
    details(body,side);
    stabilizer(body,side);
    // A convex fillet blends the root into the lower fuselage.
    const fairing=new THREE.SphereGeometry(1,24,12).scale(.61,.74,4.56)
      .translate(1.746*side,2.57,1.41);
    body.add(fairing,0xd7dfe4);
  }
  const tip=A.finRootLeadingZ+Math.tan(A.finSweepDeg*DEG)*(A.height-A.finRootY);
  body.add(prismZY([[8.4,5.1],[9.85,5.49],[10.35,5.83],[tip-.14,A.height-.18],
    [tip+.15,A.height],[tip+A.finTipChord-.03,A.height],[15.8,5]],.32,-.16),PAINT.navy);
  // Rudder seam, dorsal VHF aerials and an aft antenna blister.
  body.add(prismZY([[14.56,5.44],[16.27,11.67],[16.32,11.67],[14.63,5.44]],.333,-.1665),0x0d2041);
  for(const z of [-12.9,1.6,6.52])
    body.add(prismZY([[z,5.41],[z+.12,5.77],[z+.24,5.77],[z+.32,5.41]],.059,-.0295),PAINT.white);
  body.add(new THREE.SphereGeometry(1,16,8).scale(.33,.178,.84).translate(0,5.4,-3.3),PAINT.white);
  return panels;
}
