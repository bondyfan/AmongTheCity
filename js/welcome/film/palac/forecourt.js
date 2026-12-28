import { Group } from 'three';
import { BASE, C, S, gates, worldAt } from '../../../palac/plan.js';
import { walkers } from '../walkers.js';
import { ease } from '../cut.js';
import { approachTime } from './camera.js';

// Metres from the middle of the opening, velocity and acceleration.
// The pair leaving together fan out towards the north after the mat.
// The two arrivals keep to the other side of the open sliding doors.
const paths=[
  ['f09','bag', .19,   .93, 1.28,  .145, -.085,  .158],
  ['m05',null,  .58,  .038, 1.35,  .107, -.024,   .11],
  ['f03',null, 3.84, -1.31,-1.28,  .215,  .035, -.028],
  ['m12','phone',5.21,-.85,-1.16,  .045,  -.06, -.078],
  ['f01','bag',5.57, -7.95,-.145,  1.49,  .117, -.038],
  ['m01',null, 3.04, -5.37,  .11, -1.29, -.042,  -.06],
  ['f08',null, 7.03,  6.52, -.30, -1.29,  .032, -.039],
  ['m03',null, 5.97,  7.44, -.15, -1.32, -.051,  .022],
  ['m07',null, 4.23,-10.65,  .17,  1.21,  .038,  .057],
];

function route(cast,solid,ground,[id,prop,u,v,du,dv,au,av]) {
  const step=cast.add(id,prop);
  const start=Math.hypot(du,dv);
  return t=>{
    const a=u+t*(du+.5*au*t), b=v+t*(dv+.5*av*t);
    const {x,z}=worldAt(gates[0].u+a,gates[0].v+b);
    const level=solid.floor(x,z,BASE+1);
    const mat=Math.abs(b)<2.8 ? .028*ease(a,-.32,-.1)*(1-ease(a,1.14,1.37)) : 0;
    const y=(Number.isFinite(level) ? level : ground(x,z))+mat;
    const vx=du+t*au, vz=dv+t*av, speed=Math.hypot(vx,vz);
    const yaw=Math.atan2(S*vz-C*vx,S*vx+C*vz);
    // Integrate speed along the curve for the gait, even when the
    // camera is still approaching the mark in the previous shot.
    const middle=Math.hypot(du+.5*t*au,dv+.5*t*av);
    const metres=t*(start+4*middle+speed)/6;
    step(x,y+.008,z,yaw,speed,metres/speed);
  };
}

// The director samples the destination only once before the flight.
// On this private group only, use the descending lens to lead in the
// footsteps before Three updates the actors' world matrices. Pausing
// the camera also pauses the cast. Regular shot time takes over at zero.
class Entrance extends Group {
  pose(t) {
    if (t===this.lastTime) return;
    for (const walk of this.routes) walk(t);
    this.lastTime=t;
  }
  updateMatrixWorld(force) {
    if (this.approaching && this.parent?.visible && this.camera?.position) {
      const t=approachTime(this.camera.position);
      if (t!==null) {
        this.visible=this.reveal();
        if (this.visible) this.pose(t);
      }
    }
    super.updateMatrixWorld(force);
  }
}

export function forecourt({root,solid,camera,ground,mobile,reduced,reveal}) {
  const people=new Entrance();
  people.camera=camera;
  people.reveal=reveal;
  people.name='welcome-film/afi-entrance';
  const cast=walkers(people,mobile);
  function dispose() {
    people.removeFromParent();
    cast.dispose();
  }
  try {
    people.routes=paths.map(path=>route(cast,solid,ground,path));
    root.add(people);
    return {
      sample(t) {
        people.visible=true;
        people.approaching=!reduced && t===0;
        people.pose(t);
      },
      dispose,
    };
  } catch (error) { dispose(); throw error; }
}
