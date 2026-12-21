// Fixed timestep position-based dynamics. A fall owns only the nearby static
// collision boxes and a small patch of street. Sleeping bodies need no solver.
import { Vector3 } from '../libs/three.module.js';
const H = 1/90;
const radii = { hips:.138, chest:.145, head:.137, upperArm:.086, lowerArm:.067,
  hand:.059, upperLeg:.102, lowerLeg:.076, foot:.082 };

function boxesAround(world, x,y,z) {
  const local = new Set();
  function add(b) {
    if (!b || b.dead || b.kind==='glass' || b.y-b.hy>y+2.7 || b.y+b.hy<y-3) return;
    if (Math.hypot(b.x-x,b.z-z) > 4 + b.hx+b.hz) return;
    local.add(b);
  }
  world?.interiors?.palac?.solid?.fallBoxes?.(x,y,z,add);
  for (const m of world?.interiors?.models?.values() ?? []) {
    const b = m.bb;
    if (b && (x<b.minX-4 || x>b.maxX+4 || z<b.minZ-4 || z>b.maxZ+4)) continue;
    m._cellsAround?.(x,z,4,ids=>{ for(const i of ids) add(m.pieces[i]); });
    m.house?.trace(add);
  }
  for (const r of world?.stores?.list ?? []) {
    if (r.bb && (x<r.bb.minX-4 || x>r.bb.maxX+4 || z<r.bb.minZ-4 || z>r.bb.maxZ+4)) continue;
    for (const b of r.fx?.boxes ?? []) add(b);
    for (const b of r.full?.fit?.shotBoxes ?? []) add(b);
  }
  return [...local].map(b=>({b,c:Math.cos(b.yaw),s:Math.sin(b.yaw)}));
}

// Resolve a sphere against the nearest face. Prefer support on the tread
// while descending a step. Do not propel a joint out of overlapping scenery.
function contact(n, boxes) {
  const {p,r} = n;
  for (const {b,c,s} of boxes) {
    if (b.dead || Math.abs(p.y-b.y)>b.hy+r) continue;
    const dx=p.x-b.x, dz=p.z-b.z;
    const x=c*dx-s*dz, z=s*dx+c*dz;
    const a=b.hx+r-Math.abs(x), d=b.hz+r-Math.abs(z);
    if (a<=0 || d<=0) continue;
    const top=b.y+b.hy, depth=top+r-p.y;
    if (p.y>=b.y && (depth<=Math.min(a,d) || n.prev.y>=top+r-.025)) {
      p.y=top+r;
      n.touch=true;
    } else if (p.y<b.y && p.y+r-b.y+b.hy<Math.min(a,d)) {
      p.y=b.y-b.hy-r;
    } else if (a<d) {
      const t=Math.sign(x)*Math.min(.06,a);
      p.x+=c*t; p.z-=s*t;
    } else {
      const t=Math.sign(z)*Math.min(.06,d);
      p.x+=s*t; p.z+=c*t;
    }
  }
}

export class Fall {
  constructor(points, blow, world, floor, velocity={}) {
    this.world=world;
    this.base=this.ground=floor;
    this.nodes=[];
    this.links=[];
    this.axis=new Vector3();
    this.time=this.rest=this.bank=0;
    this.cache=new Map();
    const nodes=this.byName={};
    const speed=Math.hypot(blow.vx||0,blow.vz||0);
    const car=typeof blow.by==='object' && blow.by || null;
    // Keep moving sheet metal under the upper body while the bumper
    // sweeps the legs. A side swipe should roll off the near edge.
    if (car?.len && car.wid && Number.isFinite(car.x+car.z+car.heading+car.y)) this.car=car;
    this.bend=new Vector3();
    this.dir=new Vector3();
    this.knees=[];
    this.lean=0;
    const push=car ? Math.min(9.2,speed*.65) : Math.min(1.35,speed*.52);
    for(const [key,p] of Object.entries(points)) {
      const part=key.replace(/[LR]$/,'');
      if(!radii[part]) continue;
      const r=radii[part];
      const hip=part==='hips' || part==='upperLeg';
      const k=car ? (hip ? 1.24 : part==='head' ? .61 : .86)
        : part==='head' ? 1.65 : part==='foot' ? .04 : hip ? .38 : .81;
      const v=new Vector3(velocity.x||0,velocity.y||0,velocity.z||0);
      if (part==='foot' && p.y<floor+.13) v.multiplyScalar(.16);
      v.x+=(blow.vx||0)*k*push/(speed||1);
      v.z+=(blow.vz||0)*k*push/(speed||1);
      v.y+=car ? Math.min(2.6,blow.vy||0)*k : -.22;
      const n={p,r,v,prev:p.clone(),weight:hip || part==='chest' ? .45 : 1};
      this.nodes.push(n);
      nodes[key]=n;
    }
    const tie=(a,b,min,max)=>{
      const A=nodes[a],B=nodes[b],length=A.p.distanceTo(B.p);
      this.links.push({A,B,min:min??length,max:max??length});
      return length;
    };
    // Two braced triangles support the pelvis and shoulder girdle.
    tie('hips','chest');
    tie('chest','head');
    tie('upperLegL','upperLegR');
    tie('upperArmL','upperArmR');
    for (const side of ['L','R']) {
      const shoulder='upperArm'+side, hip='upperLeg'+side;
      tie('hips',hip);
      tie('chest',hip);
      tie('chest',shoulder);
      tie('hips',shoulder);
      tie('head',shoulder);
      tie(shoulder,hip);
      tie(shoulder,'upperLeg'+(side==='L'?'R':'L'));
      for(const [a,b,c] of [[shoulder,'lowerArm'+side,'hand'+side],[hip,'lowerLeg'+side,'foot'+side]]) {
        const length=tie(a,b)+tie(b,c);
        // Limit elbow and knee flexion, plus hip and shoulder swing.
        tie(a,c,length*.35,length);
        if (a===hip) {
          tie('chest',b,.30,.98);
          this.knees.push([nodes[a],nodes[b],nodes[c]]);
        }
        else tie('hips',b,.21,.9);
      }
    }
    tie('lowerLegL','lowerLegR',.14,.56);
    tie('footL','footR',.14,.91);
    tie('head','hips',points.head.distanceTo(points.hips)*.95,points.head.distanceTo(points.hips)*1.02);
  }

  height(p) {
    const key=Math.floor(p.x*5)+Math.floor(p.z*5)*10000000;
    let h=this.cache.get(key);
    if(h===undefined) {
      const w=this.world;
      h=w?.footing?.heightAt(p.x,p.z) ?? w?.heightAt?.(p.x,p.z,this.base+.32);
      // The room floor can be tens of metres above the street. Its actual
      // slab and stairs are individual colliders, including the void between.
      if(!Number.isFinite(h) || h>this.base+.42) h=this.base;
      const shop=w?.stores?.floor?.(p.x,p.z,this.base+.32);
      if(Number.isFinite(shop)) h=shop;
      if (Math.abs(h-this.base)>.48 && !this.onSlab) h=this.base;
      this.cache.set(key,h);
    }
    return h;
  }

  limitKnees() {
    // Limit extension on the back of each knee in the pelvis frame.
    // The leg may still swing and the whole body may roll onto either side.
    const n=this.byName;
    const back=this.bend.subVectors(n.upperLegR.p,n.upperLegL.p)
      .cross(this.dir.subVectors(n.chest.p,n.hips.p)).normalize();
    for(const [a,b,c] of this.knees) {
      const along=this.dir.subVectors(c.p,a.p).normalize();
      const normal=this.axis.copy(back).addScaledVector(along,-along.dot(back));
      if(normal.lengthSq()<.12) continue;
      normal.normalize();
      const bend=b.p.dot(normal)-a.p.dot(normal);
      if(bend<=.025) continue;
      const correction=Math.min(.008,(bend-.025)*.31);
      b.p.addScaledVector(normal,-correction);
      a.p.addScaledVector(normal,correction*.24);
      c.p.addScaledVector(normal,correction*.76);
    }
  }

  bonnet(n) {
    const car=this.car, dx=n.p.x-car.x, dz=n.p.z-car.z;
    const s=Math.sin(car.heading),c=Math.cos(car.heading);
    const x=dx*c-dz*s, z=dx*s+dz*c;
    const edge=car.wid*.5-Math.abs(x), depth=car.len*.5-Math.abs(z);
    if(edge<=0 || depth<=0 || n.p.y<car.y+.45) return;
    const top=car.y+.68+Math.min(.67,depth*.4)+n.r;
    if(n.p.y>=top) return;
    const push=Math.min(.018,top-n.p.y);
    n.p.y+=push;
    const slide=Math.sign(x)*Math.min(.008,push);
    n.p.x+=slide*c;
    n.p.z-=slide*s;
    n.onCar=true;
  }

  integrate() {
    const center=this.byName.hips.p;
    if(!this.origin || this.origin.distanceToSquared(center)>3.24) {
      this.origin=center.clone();
      this.boxes=boxesAround(this.world,center.x,center.y,center.z);
      this.onSlab=this.boxes.some(({b})=>['floor','stair'].includes(b.kind) && Math.abs(b.y+b.hy-this.base)<.4);
    }
    for(const n of this.nodes) {
      n.prev.copy(n.p);
      n.v.y-=9.81*H;
      n.p.addScaledVector(n.v,H);
      n.touch=n.onCar=false;
      if(this.car && this.time<1.3) this.bonnet(n);
      n.min=this.height(n.p)+n.r;
    }
    for(let i=0;i<6;i++) {
      for(const {A,B,min,max} of this.links) {
        const v=this.axis.subVectors(B.p,A.p), len=v.length();
        if(len<1e-6 || (len>=min && len<=max)) continue;
        const f=(len-(len<min?min:max))/len/(A.weight+B.weight);
        A.p.addScaledVector(v,f*A.weight);
        B.p.addScaledVector(v,-f*B.weight);
      }
      if (i===0 || i===3) this.limitKnees();
      for(const n of this.nodes) {
        if(this.boxes.length && (i===1 || i===5)) contact(n,this.boxes);
        if(n.p.y<n.min) { n.p.y=n.min; n.touch=true; }
      }
    }
    let energy=0, contacts=0;
    const n=this.byName;
    const seated=this.time>.45 && this.time<1.55 && (n.hips.touch || n.upperLegL.touch || n.upperLegR.touch)
      && n.head.p.y-center.y>.24 && !n.upperArmL.touch && !n.upperArmR.touch;
    for(const n of this.nodes) {
      n.v.subVectors(n.p,n.prev).multiplyScalar(1/H).clampLength(0,12);
      if(n.onCar) n.v.y=Math.min(n.v.y,1.3);
      if(n.touch) {
        // A limp arm cannot brace the whole body against the ground.
        const grip=seated && n.r<.1 ? .012 : .085;
        const friction=Math.max(0,1-grip/(Math.hypot(n.v.x,n.v.z)||.001));
        n.v.x*=friction; n.v.z*=friction; n.v.y=Math.min(0,n.v.y);
        contacts++;
      }
      n.v.multiplyScalar(this.time>1.3 ? .967 : .994);
      energy+=n.v.lengthSq();
    }
    // A folded leg or planted wrist can otherwise hold a balanced torso
    // upright indefinitely. Let the higher shoulder roll over the lower hip
    // while the pelvis is supported. A wall can still catch that shoulder.
    if (seated) {
      const across=this.dir.subVectors(n.upperArmR.p,n.upperArmL.p);
      if (!this.lean) this.lean=across.y<0 ? 1 : -1;
      across.y=0;
      across.normalize().multiplyScalar(this.lean*H*7.5);
      n.head.v.add(across);
      n.chest.v.addScaledVector(across,.6);
      n.hips.v.addScaledVector(across,-.52);
      for(const elbow of [n.lowerArmL,n.lowerArmR]) {
        elbow.v.addScaledVector(this.axis.subVectors(elbow.p,n.chest.p).normalize(),H*2);
      }
      energy+=1;
    }
    this.time+=H;
    this.rest=contacts && energy<.16 ? this.rest+H : 0;
    this.ground=Math.min(this.base,center.y-.135);
    this.asleep=this.rest>.22 || (this.time>4 && contacts>=3);
  }

  step(dt) {
    this.bank+=Math.min(.1,dt);
    while(this.bank>=H && !this.asleep) { this.integrate(); this.bank-=H; }
    return !!this.asleep;
  }
}
