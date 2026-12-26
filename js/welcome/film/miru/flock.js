import { Color, Object3D } from 'three';
import { makeBirdMesh, REST_TILT } from '../../../birdmodel.js';
import { xAt, zAt, yaw } from '../../../miru-ultra/life/walks.js';
import { ease } from '../cut.js';

// Individual launch times propagate outwards from the runner's left shoe.
// The initial jump is followed by forward acceleration and a banking climb.
export function flock(root,ground,u0) {
  const spots = [
    [.04,.18,1],[-.65,-.42,-1],[.55,.65,1],[.16,-1.12,-1],
    [1.01,-.54,-1],[1.73,.14,1],[2.25,-1.33,-1],[2.65,.91,1],
    [2.83,-.35,1],[3.6,.68,1],[4.27,-1.47,-1],[4.6,-.49,-1],
  ];
  const {mesh,kind,flap} = makeBirdMesh(spots.length);
  const pose = new Object3D(), tint = new Color();
  const rows = spots.map(([offset,v,side],i)=>{
    const u=u0+offset, y=ground(xAt(u,v),zAt(u,v));
    kind.setX(i,1);
    mesh.setColorAt(i,tint.setHex([0x96939e,0x646578,0xdedbd2,0x787785,0x727888][i%5]));
    return {u,v,side,y,delay:.72+.072*i+.085*Math.sin(2*i)};
  });
  mesh.count=rows.length;
  mesh.castShadow=mesh.receiveShadow=true;
  root.add(mesh);
  function sample(t) {
    for (let i=0;i<rows.length;i++) {
      const b=rows[i], age=Math.max(0,t-b.delay), spread=ease(age,0,.123);
      const beat=age*(37+i%4*2.7)+i*1.2;
      const speed=6.7+(i%3)*1.22;
      const dist=speed*(age-.39*(1-Math.exp(-age/.39)));
      const lateral=b.side*(.23+.085*(i%4));
      const u=b.u+dist, v=b.v+dist*lateral;
      const h=b.y+.018+age*(1.9+i%5*.42)+.47*(1-Math.exp(-age*8))+.035*spread*Math.sin(beat);
      const turn=ease(t,b.delay-.25,b.delay+.075);
      pose.position.set(xAt(u,v),h,zAt(u,v));
      pose.rotation.set(spread*(.23-.9*REST_TILT),yaw(1,lateral)+(1-turn)*Math.sin(i*7.4)*2.6,
        -lateral*spread*Math.cos(age*2.9),'YXZ');
      pose.scale.setScalar(.97+.04*(i%4));
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
      flap.setXYZW(i,beat,spread,1-.28*ease(age,.35,2.4),i/rows.length);
    }
    flap.needsUpdate=mesh.instanceMatrix.needsUpdate=true;
  }
  function dispose() {
    mesh.removeFromParent();
    mesh.dispose();
    mesh.geometry.dispose();
  }
  return {sample,dispose};
}
