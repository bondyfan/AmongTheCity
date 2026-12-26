import { MathUtils } from 'three';

const { smoothstep, lerp } = MathUtils;

// Cut on action. A tight vertical field keeps both faces out, including
// after the director widens the lens for portrait displays.
export function framing(world,canvas,mobile,reduced) {
  return t => {
    const aspect = canvas?.height ? canvas.width/canvas.height : mobile ? .46 : 16/9;
    const narrow = Math.max(0,1-aspect/1.6);
    const tall = smoothstep(narrow,.2,.72);
    const view = (eye,target,fov) => ({
      eye:world(...eye).toArray(),target:world(...target).toArray(),
      fov:fov/(1+narrow*.82),
    });
    if (reduced) return view([0,1.66,1.28],[0,1.093,.165],32);
    if (t<1.53) {
      // The cup, then the second hand reaching into the same frame.
      const rise = smoothstep(t,.12,1.04);
      const hand = .175-.24*rise+.124*smoothstep(t,1.07,1.42);
      return view([-.24+.19*rise,1.44,.81+.32*rise],
        [hand,1.16+.079*rise,-.084+.32*rise],lerp(21,27,rise)+tall*2);
    }
    if (t<2.22) {
      // Over the checked sleeve towards the pressure point in the coat.
      const q = smoothstep(t,1.5,2.38);
      return view([-.61+.07*q,1.5,-.555-.11*q],
        [.106+.108*q,1.301-.04*q,.02],23.5+2*tall);
    }
    if (t<3.12) {
      // The outside edge of the sole finds the stone before the knee softens.
      const q = smoothstep(t,2.14,2.73);
      return view([.06+.19*q,.154,1.08],[.5+.204*q+.085*tall,.139,.081],27+2*tall);
    }
    // Return on the same side of the hands. The drink lifts out of frame.
    const q = smoothstep(t,3.04,4.7);
    return view([-.26+.12*q+.43*tall,1.44,1.2+.22*q],
      [.09+.08*q+tall*(.21+.135*q),1.125-.052*q,.074],30);
  };
}
