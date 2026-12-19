import * as THREE from 'three';
import { freezeStatic } from '../scenegraph.js';
import { GRADE, collideYard, nearYard } from './plan.js';
import { YardKit } from './kit.js';
import { cranes, hoists } from './cranes.js';
import { skyTod, worldPhase } from '../worldclock.js';
import { machines } from './machines.js';
import { pit } from './pit.js';

function offices(k,x,z,n,floors,angle) {
  k.at(x,z,angle);
  const w=n*6.12;
  for(let f=0;f<floors;f++) {
    const y=f*2.85;
    for(let i=0;i<n;i++) {
      const u=i*6.12;
      k.box(u,y+1.4,0,6.04,2.77,2.55,0xd7d8d1);
      k.box(u,y+2.76,0,6.15,.18,2.68,0x275286);
      k.box(u,y+1.32,1.31,1,2.31,.1,0x7d8faa,true);
      for(const s of [-1,1]) {
        k.box(u+1.69*s,y+1.55,1.33,1.51,1.29,.095,0x2a455b);
        k.box(u+1.69*s,y+1.55,1.4,.064,1.31,.07,0xf6efde,true);
        k.box(u+3*s,y+1.43,1.3,.15,2.77,.16,0x275286);
        k.box(u+1.69*s,y+1.52,-1.29,1.51,1.29,.095,0x2a455b,true);
      }
    }
    if(!f) continue;
    k.box(w/2-3,y,1.97,w,.16,1.51,0x697077);
    k.box(w/2-3,y+1.1,2.68,w,.083,.08,0x275286);
    for(let j=0;j<=2*n;j++) k.box(j*3.06-3,y+.52,2.68,.083,1.14,.08,0x275286,true);
  }
}

function yard(k) {
  // Site cabins and gatehouses along the level haul roads.
  offices(k,-46,-337,12,2,0);
  offices(k,94,-330,8,2,0);
  offices(k,88,-196,1,1,0);
  offices(k,-54,-299,1,1,Math.PI*.437);
  k.at(0,0);
  for(const [x,z] of [[-16,-199],[20,-199],[80,-199],[140,-218],[177,-293],[-49,-267]]) {
    k.box(x,4.87,z,.14,9.76,.14,0x373f44);
    k.box(x,9.73,z,1.63,.69,.36,0x393e44);
    for(const s of [-1,1]) k.box(x+s*.4,9.71,z+.2,.64,.5,.06,0xffefc6,false,'lamp');
  }
  for(const [x,z] of [[-15,-202],[31,-201],[74,-201],[139,-244],[176,-312],[-55,-309],[-35,-226]]) {
    k.box(x,1.24,z,6.08,2.48,2.39,x%2 ? 0xb54b23 : 0x23679a);
    for(let i=0;i<=20;i++) k.box(x-2.85+i*.285,1.24,z+1.21,.067,2.37,.092,0x624a3d,true);
    k.box(x,2.51,z,6.12,.08,2.44,0x938477,true);
  }
  // Aggregate piles, tyre ruts and bundles of pipe.
  for(const [x,z,r] of [[23,-201,2.3],[27,-204,1.1],[83,-202,1.8],[-46,-260,2.2],[179,-302,2.3],[51,-336,3.8],[36,-337,2.6],[59,-335,2.1]]) {
    k.box(x,r*.49,z,r*3.7,r,r*2.25,0x96623a,false,'heap');
    k.box(x+r,r*.31,z+.66,r*2.6,r*.65,r*1.86,0x7a5433,false,'heap');
  }
  for(const z of [-196,-202]) for(const i of [-1,1])
    k.box(30,.025,z+i,89,.03,.48,0x896e53,true);
  for(const x of [36,68,124]) for(let i=0;i<5;i++) {
    const z=x>100 ? -328 : -203;
    k.tube(x-2.55,.29,z+i*.58,x+2.55,.29,z+i*.58,.56,0x465059);
    if(i<4) k.tube(x-2.55,.79,z+i*.58+.29,x+2.55,.79,z+i*.58+.29,.56,0x566373);
  }
}

// Small groups in high visibility gear on the deck edges. The crew are
// scenery and never get registered as pedestrians on the street network.
function crew(k) {
  for(const [x,z,y,angle] of [
    [35,-198,0,.4],[38,-196,0,2.4],[83,-195,0,1.8],[-13,-199,0,-.8],
    [4,-204,0,2.5],[21,-196,0,-1.7],[64,-203,0,.8],[100,-201,0,2.3],
    [48,-244,-.22,.7],[50,-245,-.22,-.7],[72,-246,-.22,1],[32,-265,5.35,1],
    [38,-266,5.35,-2],[55,-267,5.35,1],[56,-266,5.35,2],[9,-288,5.35,0],
    [78,-227,-8.6,0],[86,-229,-8.6,-1],[83,-228,-8.6,1],[117,-243,-8.6,2],
    [19,-233,-4.42,-.8],[22,-233,-4.42,1],[135,-230,0,.61],[142,-259,0,1]
  ]) {
    k.at(x,z,angle,y);
    const vest=x%3 ? 0xf57b14 : 0xe9f433;
    for(const i of [-1,1]) {
      k.box(i*.13,.09,i*.09,.18,.17,.31,0x28272a,true);
      k.rod(i*.13,.14,i*.09,i*.09,.92,0,.17,0x283950,true);
      k.rod(i*.225,1.39,0,i*.32,1.01,.12,.12,0x353c47,true);
      k.rod(i*.32,1.01,.12,i*.16,1.1,.32,.11,vest,true);
    }
    k.box(0,1.15,0,.44,.61,.29,vest,true);
    k.box(0,1.08,0,.45,.083,.32,0xe9e9da,true);
    k.box(0,1.61,.046,.23,.29,.23,0xba825b,true);
    k.tube(0,1.71,.045,0,1.86,.045,.32,x%2 ? 0xfcfaf4 : 0xffc72b);
    k.box(0,1.72,.133,.34,.044,.33,0xffe6a3,true);
  }
}

export function buildPernerka() {
  const root=new THREE.Group(), kit=new YardKit();
  root.name='Galerie Pernerka';
  root.position.y=GRADE;
  pit(kit);
  cranes(kit);
  yard(kit);
  machines(kit);
  crew(kit);
  kit.finish(root);
  const moving=new YardKit();
  hoists(moving,0);
  moving.finish(root);
  const lift=root.children.at(-1);
  lift.name='Pernerka / kladkostroje';
  lift.boundingSphere.radius+=15;
  lift.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  moving.motion=lift.instanceMatrix.array;
  moving.batches.clear();
  root.userData.hoists=phase=>{
    hoists(moving,phase);
    lift.instanceMatrix.needsUpdate=true;
  };
  return freezeStatic(root);
}

// The site straddles six streaming cells and two terrain tiles. Keep the
// towers together independently of which neighbouring cell finishes first.
export class Pernerka {
  constructor(scene) { this.scene=scene; }
  near(x,z) { return nearYard(x,z); }
  collide(p,r,y) { return collideYard(p,r,y); }
  update(focus) {
    const d=Math.max(Math.abs(focus.x-55),Math.abs(focus.z+268));
    if (d>2100) {
      if(!this.root) return;
      this.scene.remove(this.root);
      const mats=new Set();
      for(const child of this.root.children) {
        child.dispose?.();
        child.geometry.dispose();
        mats.add(child.material);
      }
      for(const mat of mats) { mat.map?.dispose(); mat.dispose(); }
      this.root=null;
      return;
    }
    if(!this.root && d<1400) {
      this.root=buildPernerka();
      this.scene.add(this.root);
    }
    if(!this.root) return;
    this.root.visible=d<1500;
    if (!this.root.visible) return;
    const hr=skyTod()*24;
    this.root.getObjectByName('Pernerka / lamp').material.emissiveIntensity=hr<6 || hr>18 ? 1.8 : .08;
    if(d<700) this.root.userData.hoists(worldPhase(64)*Math.PI/32);
    for(const child of this.root.children) if(child.userData.detail) child.visible=d<385;
  }
}
