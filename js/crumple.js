// Permanent deformation in the car's local frame. Rest coordinates keep
// separate layers of the same panel together across successive impacts.
import { breakCarPart, own } from './shot-car.js';
import { DRIVE_DAMAGE, frontPowerLoss } from './drive-damage.js';

const rest = new WeakMap();
const rails = new WeakMap();
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
function falloff(d) {
  const t=clamp(1-d,0,1);
  return t*t*(3-2*t);
}

// Dissipated work = F_yield * x + 1/2 k * x². Use tonnes and kJ.
// Flexible obstacles transmit only a fraction of their fracture work.
const YIELD=66, STIFFNESS=490;
export function crushDepth(work,side=false) {
  const yieldForce=side ? 104 : YIELD, stiffness=side ? 1000 : STIFFNESS;
  return Math.min(side ? .34 : .82,(Math.sqrt(yieldForce**2+2*stiffness*work)-yieldForce)/stiffness);
}

// A sliding contact can cross several panels or briefly miss a probe at a
// joint. Keep its peak work, separately for each car and each wall direction.
// The clock advances in simulation seconds, including collision substeps.
const contacts = new WeakMap();
export function impactContact(car,other,nx,nz) {
  let list=contacts.get(car);
  if (!list) contacts.set(car,list=[]);
  let hit=list.find(h=>h.other===other && h.nx*nx+h.nz*nz>.9);
  if (!hit) {
    hit={other,nx,nz,work:0};
    list.push(hit);
  }
  hit.x=car.x-(other?.x??0);
  hit.z=car.z-(other?.z??0);
  hit.gap=0;
  hit.touching=true;
  return hit;
}

export function finishContacts(car,dt) {
  const list=contacts.get(car);
  if (!list) return;
  for (let i=list.length-1;i>=0;i--) {
    const h=list[i];
    if (h.touching) { h.touching=false; continue; }
    const dx=car.x-(h.other?.x??0)-h.x, dz=car.z-(h.other?.z??0)-h.z;
    // A real gap rearms immediately, even for a rapid second impact.
    if (dx*h.nx+dz*h.nz>.1 || (h.gap+=dt)>=.075) list.splice(i,1);
  }
  if (!list.length) contacts.delete(car);
}

// Work per tonne controls condition. Keep the old 55% ceiling for a
// square 20 m/s hit, with the first 2 m/s absorbed by the bumper.
const loss = energy => clamp((energy-2)*.55/196,0,.55);
export function crushImpact(car,hit,mass,work,x,z,nx,nz,side,width) {
  const previous=hit.work;
  if (work<=previous) return false;
  hit.work=work;
  const damage=loss(work/mass)-loss(previous/mass);
  if (damage>0) car.damage=Math.min(1.2,(car.damage??0)+damage);
  dentFromWork(car,x,car.y+.55,z,nx,nz,mass,work,previous,width,side);
  return !previous;
}

// A heavy vehicle can reach the mesh's deformation limit at low speed.
// Keep the uncapped work per tonne for the motor and tyres, even if a
// stronger phase of this contact cannot push the vertices any further.
export function dentFromWork(car,x,y,z,nx,nz,mass,work,previous,width,side=false) {
  dentCar(car,x,y,z,nx,nz,crushDepth(work,side),width,crushDepth(previous,side),
    work/mass,previous/mass);
}

// Directly imposed dents have only a depth. Use the same spring law for
// a one-tonne reference car. Collision solvers always supply both energies.
const dentEnergy=depth=>depth*(YIELD+.5*STIFFNESS*depth);

// Compress the longitudinal rails between the bumper and the windscreen.
// The plate and the patrol crossbar have vertices only at their ends.
// Interpolate between the mounts so even much finer trim takes the same
// bend. Sample the contact at the bumper for all layers.
function frontBend(car,lx,lz,u,v,depth,previous,width,radius) {
  const {noseZ=-car.len*.48,cowlZ=noseZ+1.4}=car.mesh.userData;
  const start=noseZ+.035, span=clamp(cowlZ-start,1,1.65);
  const limit=Math.min(.85,.59*span);
  const centre=lx+(noseZ-lz)*u/v;
  const skew=clamp(.42*centre+.5*u,-.32,.32);
  const mount=.38, wing=.76;
  // Limit travel at the mounts before interpolating. Clamping individual
  // vertices would push the grille through the flat plate on a second hit.
  let travel=rails.get(car.mesh);
  if (!travel) rails.set(car.mesh,travel=[0,0,0,0]);
  function push(x,i) {
    const r=Math.max(0,Math.abs((x-centre)*v)-width);
    const impulse=(depth-previous)*v*falloff(r/radius)*clamp(.94+skew*x,.67,1);
    const delta=Math.min(impulse,limit-travel[i]);
    travel[i]+=delta;
    return delta;
  }
  const left=push(-mount,0), right=push(mount,1);
  const leftWing=push(-wing,2), rightWing=push(wing,3);
  // An off-centre hit may only just reach the opposite plate mount.
  // Taper to zero at the contact boundary before the unaffected lamp.
  const reach=(radius+width)/v;
  const leftSpan=clamp(reach-centre-mount,0,wing-mount);
  const rightSpan=clamp(reach+centre-mount,0,wing-mount);
  return function bendFront(pos,base,mirror=1) {
    let touched=false;
    for (let i=0;i<pos.count;i++) {
      const x=mirror*base[3*i], y=base[3*i+1], z=base[3*i+2];
      if (z>=start+span) continue;
      const outside=Math.abs(x)-mount;
      const extent=x<0 ? leftSpan : rightSpan;
      const edge=outside<=0 ? 0 : outside>=extent ? 1 : outside/extent;
      const stroke=Math.abs(x)<=mount ? left+(right-left)*(.5+x/(2*mount))
        : x<0 ? left+(leftWing-left)*edge : right+(rightWing-right)*edge;
      if (!stroke) continue;
      // Even at full travel the longitudinal slope stays below one.
      const t=Math.max(0,(z-start)/span);
      const k=stroke*(1-t)*(1-.10*t)*falloff(Math.max(0,y-1)/1.15);
      if (k<=0) continue;
      // One low crown in the sheet metal. The front edge drops with the
      // lamps and the valance, while the top rises over the engine.
      const top=clamp((y-.34)/.42,0,1);
      const ridge=.41+.11*skew*x-.12*x*x;
      const crown=Math.max(0,1-Math.hypot(t-ridge,.04)/ridge);
      const fold=top*(.44-.12*edge)*crown-.045-.15*(y-.5)+.22*skew*x+.05*edge;
      const flare=.13*x*crown+.32*u;
      const bow=1-.23*Math.min(.32,Math.abs(y-.52));
      pos.setXYZ(i,pos.getX(i)+mirror*k*flare,Math.max(.018,pos.getY(i)+k*fold),pos.getZ(i)+k*bow);
      touched=true;
    }
    return touched;
  };
}

// Turn signals are mirrored and may first light up long after the impact.
// Keep their two LODs in the same repair/disposal list as the distant shell.
function bendSignals(car,bend) {
  const {indicator,lod}=car.mesh.userData;
  if (!indicator) return;
  for (const side of ['L','R']) {
    const pair=indicator[side] ??= {};
    for (const key of ['near','far']) {
      const original=indicator[key];
      if (!original) continue;
      const part=pair[key] ??= {geometry:original,userData:{}};
      const g=own(car,part), pos=g.attributes.position;
      if (bend(pos,original.attributes.position.array,side==='L'?-1:1)) {
        pos.needsUpdate=true;
        g.computeVertexNormals();
        g.computeBoundingSphere();
      }
    }
    const lamp=car._bl?.[side][0];
    if (lamp) lamp.geometry=pair[lod.far_?'far':'near'].geometry;
  }
}

export function dentCar(car,wx,wy,wz,nx,nz,depth,width=0,previous=0,
  energy=dentEnergy(depth),priorEnergy=dentEnergy(previous)) {
  const hulls=car.mesh?.userData?.hulls;
  if (!hulls?.length || !(depth>.01) || energy<=priorEnergy) return;
  const c=Math.cos(car.heading),s=Math.sin(car.heading);
  const x=wx-car.x, z=wz-car.z;
  const lx=c*x-s*z, lz=s*x+c*z, ly=clamp(wy-car.y,.15,1.4);
  const norm=Math.hypot(nx,nz);
  if (!norm || !Number.isFinite(lx+ly+lz)) return;
  const u=(c*nx-s*nz)/norm, v=(s*nx+c*nz)/norm;
  const side=Math.abs(u)>.71;
  const max=side ? .34 : Math.min(.95,car.len*.22);
  const reach=side ? .72 : .85+Math.min(.8,depth*1.35);
  const radius=.49+depth*.95;
  const front=!side && v>0 && lz<-car.len*.22 && depth>previous;
  const bend=front
    ? frontBend(car,lx,lz,u,v,depth,previous,width,radius)
    : bendPanel;
  function bendPanel(pos,base) {
    let touched=false;
    for (let i=0;i<pos.count;i++) {
      const px=base[3*i], py=base[3*i+1], pz=base[3*i+2];
      const dx=px-lx,dz=pz-lz;
      const along=dx*u+dz*v, across=dx*v-dz*u;
      const r=Math.max(0,Math.abs(across)-width);
      if (r>=radius || along>reach || along<-.62) continue;
      const envelope=falloff(r/radius)*falloff(Math.max(0,along)/reach)*falloff(Math.abs(py-ly)/(side?.93:1.28));
      if (!envelope) continue;
      // The sill and passenger cell resist collapse.
      const cell=falloff(Math.abs(pz)/(car.len*.43));
      const crush=(1-.74*cell)*(py<.18 ? .61 : 1);
      const ox=pos.getX(i)-px, oz=pos.getZ(i)-pz;
      const room=Math.max(0,max*crush-Math.hypot(ox,oz));
      const k=Math.min(room,(depth-previous)*envelope*crush);
      if (!k) continue;
      const ridge=Math.sin(9*along+1.9*across+2*py);
      const fold=clamp((py-.48)*1.3,-.24,.5)*(.66+.56*ridge);
      const flare=clamp(across*1.7,-1,1)*.14*ridge;
      pos.setXYZ(i,px+ox+k*(u+v*flare),
        clamp(pos.getY(i)+k*fold,Math.max(.018,py-.22),py+.35),pz+oz+k*(v-u*flare));
      touched=true;
    }
    return touched;
  }
  const state=car.mesh.userData.carState;
  for (const mesh of state?.far ? [...hulls,state.far] : hulls) {
    if (depth<=previous) break;
    if (!mesh?.geometry) continue;
    const g=own(car,mesh), pos=g.attributes.position;
    let base=rest.get(g);
    // Cutting a pane can append new rim vertices between two impacts.
    if (!base || base.length!==pos.array.length) {
      const enlarged=pos.array.slice();
      if (base) enlarged.set(base.subarray(0,enlarged.length));
      rest.set(g,base=enlarged);
    }
    // Hinged panels supply their vertices in the same car frame as the shell.
    const touched=mesh.deformHull ? mesh.deformHull(base,bend) : bend(pos,base);
    if (touched) {
      pos.needsUpdate=true;
      g.computeVertexNormals();
      g.computeBoundingSphere();
      if (g.boundingBox) g.computeBoundingBox();
    }
  }
  if (front) bendSignals(car,bend);
  if (!car.wheels?.length || !car.mesh.userData.lod) return;
  const sag=car.crush ??= {toe:[0,0,0,0],bent:[0,0,0,0],mounts:car.wheels.map(w=>[w.position.x,w.position.z]),power:0};
  if (lz<-car.len*.32) {
    const extra=frontPowerLoss(energy)-frontPowerLoss(priorEnergy);
    sag.power=Math.min(DRIVE_DAMAGE.powerLimit,sag.power+extra);
  }
  for (let i=0;i<Math.min(4,car.wheels.length);i++) {
    const [x0,z0]=sag.mounts[i], sign=(i&1)?1:-1;
    const dist=Math.hypot(Math.max(0,Math.abs((x0-lx)*v-(z0-lz)*u)-width),(x0-lx)*u+(z0-lz)*v);
    const load=depth*falloff(dist/(1.28+depth));
    if (load>.042) {
      const w=car.wheels[i];
      const prior=previous*falloff(dist/(1.28+previous));
      sag.bent[i]=clamp(sag.bent[i]+(load-(prior>.042 ? prior : 0))*.68,0,.32);
      sag.toe[i]=sign*sag.bent[i]*.54;
      w.position.x=x0-sign*sag.bent[i]*.29;
      w.position.z=z0-Math.sign(z0)*sag.bent[i]*.78;
      w.rotation.z=sign*sag.bent[i]*.58;
      if (energy>DRIVE_DAMAGE.punctureStart && load>DRIVE_DAMAGE.wheelLoad)
        breakCarPart({object:car,part:'tyre',index:i});
    }
    const lampZ=(i<2?-1:1)*car.len*.5;
    if (depth>.195 && Math.abs(lampZ-lz)<.76 && Math.abs(lx-x0)<width+.68)
      breakCarPart({object:car,part:'lamp',index:i});
  }
  const b=sag.bent;
  car._crushR=(b[0]+b[2]-b[1]-b[3])*.105;
  const threshold=side ? .22 : .48;
  if (depth>threshold && previous<=threshold) crackPane(car,side,lx,lz);
}

// Find a hit on the actual glass surface nearest the buckled pillar.
// The laminated screen cracks but stays in the car after a collision.
function crackPane(car,side,x,z) {
  const glass=car.mesh.userData.lod.near.children.find(m=>m.geometry?.userData.panes);
  if (!glass) return;
  const g=glass.geometry, {position,normal}=g.attributes;
  const sign=Math.sign(side ? x : z), face=side ? 'side' : z<0 ? 'front' : 'rear';
  let best=Infinity, hit;
  for (const [i,pane] of g.userData.panes.entries()) {
    // Raked windscreens use a top projection on most passenger cars.
    const raked=!side && pane.view==='top';
    if (pane.view!==face && !raked) continue;
    for (let j=pane.start;j<pane.end;j++) {
      const px=position.getX(j), py=position.getY(j), pz=position.getZ(j);
      if (Math.sign(side ? px : pz)!==sign) continue;
      const d=(px-x)**2+(pz-z)**2+(py-.9)**2;
      if (d>=best) continue;
      best=d;
      const planeSign=raked ? 1 : sign;
      hit={object:car,pane:{i,sign:planeSign,key:i+'/'+planeSign},
        localHit:{p:[px,py,pz],n:[normal.getX(j),normal.getY(j),normal.getZ(j)]}};
    }
  }
  if (hit && best<4 && (car.panes?.[hit.pane.key]?.hits.length??0)<(face==='front'?2:3)) breakCarPart(hit);
}

export function straightenFrame(car) {
  contacts.delete(car);
  rails.delete(car.mesh);
  const data=car.mesh?.userData;
  if (car._bl && data?.indicator) {
    const original=data.lod.far_ ? data.indicator.far : data.indicator.near;
    for (const side of ['L','R']) car._bl[side][0].geometry=original;
  }
  const frame=car.crush;
  if (frame) for (const [i,[x,z]] of frame.mounts.entries()) {
    const w=car.wheels[i];
    w.position.x=x;
    w.position.z=z;
    w.rotation.z=0;
    w.rotation.y=i<2 ? -car.steer : 0;
  }
  car._crushR=0;
  delete car.crush;
}
