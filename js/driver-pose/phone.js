import { CatmullRomCurve3, Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { phoneAnchor } from '../phone-holder.js';
import { jawClosure } from './phone-ratchet.js';

const {smoothstep}=MathUtils;
const CONTACT=1.42, END=2.06;
const angles=new Euler();
const local=new Vector3();

// One clock per completed driver entry. Positions stay in the sprung body's
// frame, so neither the door nor a camera cut can restart the gesture.
export class PhonePlacement {
  time=0;
  glance=true;
  position=new Vector3();
  rotation=new Quaternion();
  closure=0;
  visible=false;
  constructor(eye,spec,click) {
    this.click=click;
    const side=eye.x<0 ? 1 : -1;
    const anchor=phoneAnchor(spec,eye.x);
    this.docked=new Vector3().setFromMatrixPosition(anchor);
    this.upright=new Quaternion().setFromRotationMatrix(anchor);
    const hip=(x,y,z)=>new Vector3(eye.x+side*x,eye.y-y,eye.z-z);
    const above=this.docked.clone().add(local.set(0,.026,.057).applyQuaternion(this.upright));
    this.pocket=hip(.114,.552,.125);
    this.lift=new CatmullRomCurve3([
      this.pocket,hip(.194,.389,.166),hip(.262,.283,.245),
      hip(.303,.185,.338),above,
    ]);
    this.flat=new Quaternion().setFromEuler(angles.set(-.94,-side*.44,-side*.22,'YXZ'));
    this.rotation.copy(this.flat);
    this.position.copy(this.pocket);
  }

  step(dt,action) {
    const before=this.time, side=action.side;
    const t=this.time+=dt;
    if(t>=END) return false;
    const draw=smoothstep(t,.38,1.24);
    const place=smoothstep(t,1.22,CONTACT);
    const release=smoothstep(t,1.30,1.55);
    this.visible=t>=.405;
    this.lift.getPoint(draw,this.position).lerp(this.docked,place);
    this.rotation.copy(this.flat).slerp(this.upright,smoothstep(t,.52,1.20));
    this.closure=jawClosure(t-CONTACT);
    if(before<CONTACT && t>=CONTACT) this.sound=this.click();
    // Slide fingertips off the back, guide the glass with the thumb, then
    // withdraw over the console before the hand takes the moving rim again.
    action.weight=smoothstep(t,0,.40)*(1-smoothstep(t,1.61,END));
    action.grasp=smoothstep(t,.30,.48)*(1-release);
    action.trigger=0;
    action.position.set(side*(.024+.059*release),-.037-.028*release,.003+.05*release)
      .applyQuaternion(this.rotation).add(this.position);
    // Pinch at the pocket opening, then slide into a full grip as it clears.
    const pinch=1-smoothstep(t,.42,.67);
    action.position.x+=side*.034*pinch;
    action.position.y+=.10*pinch;
    action.position.z-=.083*pinch;
    action.rotation.copy(this.rotation);
    this.yaw=-side*(.43+.32*(1-draw));
    this.pitch=-.33-.46*smoothstep(t,0,.36)*(1-smoothstep(t,.48,1.18))+.204*smoothstep(t,1.68,END);
    this.yaw*=1-smoothstep(t,1.68,END);
    return true;
  }

  cancel() {
    this.sound?.stop();
  }
}
