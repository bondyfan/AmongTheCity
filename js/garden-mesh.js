// One indexed batch plus optional foliage per address. Work relative to the door so even the
// narrow metalwork keeps its shape in distant regional coordinate frames.
import { bloom as flower, sprays } from './brozanska-ultra/gardens/plants.js';
import { Mesh } from 'three';
import { Batch, paint, pos, shift } from './brozanska-ultra/gardens/geometry.js';
import { hash32, rng } from './seeded.js';
import { gateMesh } from './garden-gates.js';

const dark = paint(0x2d3536), zinc = paint(0x898e89), brass = paint(0xbd965b);
const palettes = {
  // Posts, coping, infill, foliage, blooms
  cz: [
    [0xafa38d,0xd4c6a9,0x527560,0x61843e,0xf78591],
    [0xb9896b,0xb7a695,0x82594a,0x81934d,0xffd596],
    [0xa59c91,0xccc6b7,0x936748,0x557638,0xd7b5eb],
    [0x999488,0xb5b3aa,0x42494e,0x6a8738,0xeb5778],
  ],
  brick: [
    [0x965c44,0xb7b2a7,0x364238,0x547038,0xffadd3],
    [0xb27860,0xcac1b2,0x3c4651,0x7f913b,0xe29d88],
  ],
  coast: [
    [0xdac6a7,0xf2e5ce,0xe2d6bf,0x408030,0xff653f],
    [0xbdaf9a,0xe4ddca,0x38766c,0x458745,0xf05599],
  ],
};

function panel(batch,a,b,style,joints) {
  const {kind,high,infill,stone,cap,random,detail} = style;
  const length = Math.hypot(b.x-a.x,b.z-a.z);
  const x = (b.x-a.x)/length, z = (b.z-a.z)/length;
  const at = (u,h,v=0) => pos(a.x+x*u+z*v, a.y+(b.y-a.y)*u/length+h, a.z+z*u-x*v);
  const bar = (h,w,t,color,v=0) => batch.beam(at(.06,h,v),at(length-.06,h,v),w,t,color);
  bar(-.08,.176,.64,stone);
  bar(.25,.201,.055,cap);
  joints.push(batch.indices.length);
  if (kind === 1) {
    // Oiled boards with a small air gap on a recessed steel frame.
    for (const u of [.14,length-.14]) batch.box(at(u,(high+.26)/2),.052,high-.26,.052,dark);
    const count = detail ? 6 : 5, step = (high-.3)/count;
    for (let j=0; j<count; j++) {
      if (j && j%2===0) joints.push(batch.indices.length);
      bar(.3+(j+.5)*step,.045,step-.031,paint(infill,.75+random()*.42));
    }
    return;
  }
  const iron = kind === 2;
  for (const h of [.405,high-.16]) bar(h,.049,.051,dark,iron ? 0 : .033);
  const n = Math.max(2,Math.round((length-.15)/(iron ? .145 : .164)));
  for (let i=0; i<n; i++) {
    if (!iron && i && i%4===0) joints.push(batch.indices.length);
    const t = (i+.5)/n, u = .09 + (length-.18)*t;
    const top = high + (iron ? 0 : .096*Math.sin(Math.PI*t));
    const w = iron ? .028 : (length-.18)/n*.60;
    const tint = paint(infill,.82+random()*.3);
    batch.beam(at(u-w/2,(top+.305)/2),at(u+w/2,(top+.305)/2),.034,top-.305,tint);
    if (!detail) continue;
    if (iron) {
      batch.box(at(u,high-.035),.05,.044,.05,zinc);
      batch.box(at(u,high+.035),.006,.08,.006,tint,7);
    } else {
      batch.beam(at(u-w*.34,top+.018),at(u+w*.34,top+.018),.027,.036,tint,1.42);
    }
  }
}

// The long runs behind the masonry frontage use a lighter fence on
// narrow posts. Keep each span independently removable in the same batch.
function sidePanel(batch,a,b,style,joints) {
  const {high,kind,infill}=style;
  const at=(p,h)=>shift(p,0,h,0);
  if (kind===2) {
    for (const h of [.16,high-.09]) batch.beam(at(a,h),at(b,h),.034,.042,infill);
    const n=Math.ceil(a.distanceTo(b)/.23);
    for (let i=1;i<n;i++) {
      const p=a.clone().lerp(b,i/n);
      batch.box(at(p,high*.52),.019,high-.13,.019,infill);
    }
    return;
  }
  const step=(high-.08)/5;
  for (let i=0;i<5;i++) {
    const h=.08+step*(i+.5);
    batch.beam(at(a,h),at(b,h),.044,step-.035,paint(infill,.86+style.random()*.24));
    if (i===1 || i===3) joints.push(batch.indices.length);
  }
}

function boundary(batch,plan,point,style) {
  const {high,stone,cap,infill,detail} = style;
  const enamel = paint(infill,.78);
  const seen = new Set();
  const parts = [];
  let first = batch.indices.length;
  function record(a,b,kind) {
    parts.push({a,b,kind,spans:[{start:first,end:batch.indices.length}]});
    first = batch.indices.length;
  }
  for (const pair of plan.sections) {
    const [a,b] = pair.map(point);
    const joints=[];
    if (pair.side) sidePanel(batch,a,b,style,joints);
    else panel(batch,a,b,style,joints);
    record(...pair,style.kind===2 ? 'iron' : 'wood');
    parts.at(-1).joints=joints;
    const v = b.clone().sub(a);
    v.y = 0;
    v.normalize();
    for (const p of [a,b]) {
      const base = p===a ? pair[0] : pair[1];
      if (plan.joints?.some(q=>(q.x-base.x)**2+(q.z-base.z)**2<.16**2)) continue;
      const key = Math.round(p.x*100)+','+Math.round(p.z*100);
      if (seen.has(key)) continue;
      seen.add(key);
      const pier = (h,w,t,color,taper) => {
        const c = shift(p,0,h,0);
        batch.beam(c.clone().addScaledVector(v,-w/2),c.addScaledVector(v,w/2),w,t,color,taper);
      };
      if (pair.side) {
        pier((high-.11)/2,.115,high+.27,style.kind===2?dark:enamel);
        pier(high+.095,.14,.045,dark,1.3);
      } else {
        pier((high-.12)/2,.217,high+.32,stone);
        if (detail) {
          pier(.206,.235,.12,cap);
          pier(high+.08,.225,.043,dark);
        }
        pier(high+.14,.29,.082,cap);
        pier(high+.204,.163,.052,cap,1.69);
      }
      record(base,base,'pier');
    }
  }
  for (const wing of plan.drives ?? []) {
    const [a,b]=wing.map(point);
    const at=(t,h)=>shift(a.clone().lerp(b,t),0,h,0);
    for (const h of [.22,high-.05]) batch.beam(at(0,h),at(1,h),.063,.059,enamel);
    for (let i=0;i<=12;i++) batch.box(at(i/12,(high+.17)/2),.04,high-.16,.04,enamel);
    batch.beam(at(.02,.24),at(.98,high-.072),.03,.035,zinc);
    batch.box(at(.98,.72),.087,.15,.084,dark);
    record(...wing,'gate');
  }
  // A mapped opening or one abutting a wall can have no generated pier.
  // Give its hinges a narrow steel support of their own.
  if (plan.yard) for (const g of plan.openings) for (const base of [g.a,g.b]) {
    if (parts.some(p=>p.kind==='pier' && Math.hypot(p.a.x-base.x,p.a.z-base.z)<.14)) continue;
    const p=point(base);
    batch.box(shift(p,0,(high-.1)/2,0),.142,high+.22,.142,enamel);
    batch.box(shift(p,0,high+.079,0),.16,.038,.16,zinc);
    record(base,base,'pier');
  }
  const wicket=plan.yard && plan.openings.find(g=>g.front && g.kind==='wicket' && !g.mapped);
  if (!plan.gate && !(plan.yard && wicket)) return parts;
  const a=point(plan.gate?.[0] ?? wicket.a);
  if (plan.gate) {
    const b=point(plan.gate[1]);
    const at = (t,h) => shift(a.clone().lerp(b,t),0,h,0);
    for (const h of [.285,high-.075]) {
      batch.beam(at(.06,h),at(1,h),.055,.052,enamel);
      batch.rod(at(.097,h-.063),at(.097,h+.063),.039,.039,zinc,6,true);
    }
    for (let i=0; i<=9; i++) {
      const t = .097+.10*i, r = i%9 ? .014 : .031;
      batch.rod(at(t,.245),at(t,high-.027),r,r,enamel,5,true);
    }
    batch.rod(at(.097,.284),at(1,high-.074),.016,.016,enamel,5);
    batch.box(at(.98,.86),.089,.172,.089,dark);
    batch.beam(at(.855,.9),at(.98,.9),.145,.021,brass);
  }
  // A small letter box with a recessed slot and an enamel rain lip.
  const along = pos(plan.nz,0,-plan.nx);
  const box = (h,w,t,offset,depth,color) => {
    const c = shift(a,plan.nx*offset,h,plan.nz*offset);
    batch.beam(c.clone().addScaledVector(along,-w/2),c.addScaledVector(along,w/2),depth,t,color);
  };
  box(.886,.337,.336,.152,.134,enamel);
  box(1.065,.366,.036,.158,.162,dark);
  box(.98,.267,.029,.223,.014,dark);
  box(.839,.163,.058,.222,.011,paint(0xe5dcc2));
  if (plan.gate) record(...plan.gate,'gate');
  else {
    const pier=parts.find(p=>p.kind==='pier' && Math.hypot(p.a.x-wicket.a.x,p.a.z-wicket.a.z)<.14);
    pier?.spans.push({start:first,end:batch.indices.length});
  }
  return parts;
}

function pathRows(batch,rows,point,random) {
  let prev;
  for (const row of rows) {
    const next = row.map(point);
    if (prev) for (let j=0; j<2; ++j) {
      const a=prev[j], b=prev[j+1], c=next[j+1], d=next[j];
      const mid=a.clone().lerp(c,.5);
      const inset=p=>p.clone().lerp(mid,.023);
      batch.slab(inset(a),inset(d),inset(c),inset(b),.122,paint(0xc8bcac,.82+random()*.22));
    }
    prev=next;
  }
}

// Irregular rings keep the silhouette legible without a material or
// alpha-tested sprite per plant. Shade the lower leaves into the soil.
function crown(batch,p,w,h,color,random,sides) {
  const top = shift(p,0,h,0), foot = shift(p,0,-.31*h,0);
  const lower=[], upper=[];
  for (let i=0;i<sides;i++) {
    const a=2*Math.PI*i/sides, r=w*(.78+random()*.21);
    const x=r*Math.cos(a), z=r*Math.sin(a);
    lower.push(shift(p,x,h*.26,z));
    upper.push(shift(p,x*.76,h*(.63+.22*random()),z*.76));
  }
  for (let i=0;i<sides;i++) {
    const j=(i+1)%sides;
    batch.face(foot,lower[i],lower[j],null,paint(color,.49),.42);
    batch.face(lower[j],lower[i],upper[i],upper[j],paint(color,.64+.33*random()),.53);
    batch.face(upper[j],upper[i],top,null,paint(color,.88+.41*random()));
  }
}

function plant(batch,p,i,style,buds) {
  const {leaf,bloom,detail,coast,seed} = style;
  const random = rng(seed+i*173), petals = rng(seed+i*7);
  const h = (coast ? 1.32 : 1.14)+random()*.9;
  const color = i%3===0 ? (coast ? 0x578431 : 0x728a3f) : leaf;
  // A shaded core under the outer sprays keeps small leaves legible
  // against the sky. All tiers have the same silhouette and bloom colour.
  crown(batch,p,.33,h*.78,color,random,7);
  for (let j=0;j<9;j++) {
    const a=j*2.4, r=.19+random()*.1;
    const x=r*Math.sin(a), z=r*Math.cos(a);
    const y=h*(.12+random()*.39);
    const b=shift(p,x,y,z), height=.23+(h-y)*.34;
    crown(batch,b,.194,height,color,random,5);
    const end=shift(b,0,height,0);
    if (detail) {
      // The same leaves as the surveyed front gardens, instanced together.
      for (let k=0;k<6;k++) {
        const angle=a+k*2.4;
        const tip=shift(b,.098*Math.sin(angle),height*(k/6+.08),.098*Math.cos(angle));
        const dir=pos(Math.sin(angle),.32+k*.16,Math.cos(angle)).normalize();
        buds.push({p:tip,dir,size:coast ? .96 : .82,color:paint(color,.66+k*.16)});
      }
    }
    if (j%2 || i%3===1) continue;
    const tint = j%6 ? bloom : 0xffe6ce;
    if (!detail) {
      crown(batch,end,.104,.12,tint,petals,5);
      continue;
    }
    const stalk = paint(0x637039);
    for (let k=0;k<3;k++) {
      const t=k*2.4;
      const tip=shift(end,.078*Math.sin(t),.13+.036*k,.078*Math.cos(t));
      batch.rod(shift(end,0,-.12,0),tip,.008,.004,stalk,3);
      flower(batch,tip,tint,petals,coast ? .098 : .081);
    }
  }
}

export function gardenMesh(id,plan,region,detail,material,foliage) {
  const seed = hash32(region+'/garden/'+id), random = rng(seed);
  const coast = region==='mahe' || region==='us-cape';
  const choices = coast ? palettes.coast : region==='be-liege' ? palettes.brick : palettes.cz;
  const [base,top,infill,leaf,bloom] = choices[seed%choices.length];
  const high = (coast ? .94 : 1.035) + random()*.23;
  const style = {seed,detail,random,coast,infill,leaf,bloom,high,kind:(seed>>>7)%3,stone:paint(base),cap:paint(top)};
  const batch = new Batch(), d = plan.door;
  const point = p => pos(p.x-d.x,p.y,p.z-d.z);
  pathRows(batch,plan.path,point,random);
  const pathCount = batch.indices.length;
  const parts = boundary(batch,plan,point,style);
  if (plan.sprinkler) {
    const p=point(plan.sprinkler), {nx,nz}=plan.sprinkler;
    const at=(u,h)=>shift(p,-u*nz,h,u*nx);
    batch.rod(at(0,-.04),at(0,.085),.106,.084,dark,10,true);
    batch.rod(at(0,.085),at(0,.19),.044,.039,zinc,8);
    batch.rod(at(-.23,.19),at(.23,.19),.027,.027,dark,8,true);
    for (const u of [-.21,.21]) batch.rod(at(u-.012,.19),at(u+.012,.19),.032,.032,brass,8);
  }
  const bareCount = batch.indices.length;
  const buds = [];
  const shrubs = plan.beds.map((p,i)=>{
    const first = batch.positions.length/3;
    plant(batch,point(p),i,style,buds);
    return {p,first,end:batch.positions.length/3};
  });
  const geometry = batch.finish();
  geometry.deleteAttribute('uv');
  const mesh = new Mesh(geometry,material);
  mesh.name = 'garden:'+id;
  mesh.position.set(d.x,0,d.z);
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  mesh.castShadow = detail;
  let leaves;
  if (buds.length) {
    const { shapes, skin } = foliage();
    leaves = sprays({buds,rand:random},shapes,skin);
    leaves.geometry = shapes.distant;
    mesh.add(leaves);
  }
  for (const part of parts) for (const span of part.spans) span.mesh=mesh;
  let gates,gateGeometry;
  if (plan.yard) {
    const moving=gateMesh(plan,style,material);
    gates=moving.gates;
    gateGeometry=moving.mesh.geometry;
    mesh.add(moving.mesh);
    for (const gate of gates) parts.push(...gate.leaves);
  }
  return { mesh, leaves, pathCount, bareCount, high, coast, parts, shrubs, gates, gateGeometry };
}
