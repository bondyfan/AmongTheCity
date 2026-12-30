import { parts } from './police-gear-parts.js';

// Revolve the cross-section about the existing X axle. The two sides of
// the shared wheel have the same recessed steel rim, bead and hub.
export function tyre() {
  const a=parts();
  const shoulder=0x262727, side=0x323234, tread=0x1d1f20, bead=0x16181a;
  const steel=0x525859, lip=0x777e7d, hub=0x383e41;
  const unit=Math.PI/8;
  for (const s of [-1,1]) {
    const point=(x,r,t)=>[s*x,r*Math.cos(t),r*Math.sin(t)];
    function band(color,x1,r1,x2,r2) {
      for (let i=0;i<16;i++) {
        const t=i*unit, u=t+s*unit;
        const patch=[point(x1,r1,t),point(x1,r1,u),point(x2,r2,u)];
        if (r2) patch.push(point(x2,r2,t));
        a.face(color,patch);
      }
    }
    if(s===1) band(tread,-.133,.46,.133,.46);
    band(shoulder,.133,.46,.169,.407);
    band(side,.169,.407,.156,.284);
    band(lip,.156,.284,.17,.266);
    band(hub,.17,.266,.124,.236);
    band(steel,.124,.236,.15,.111);
    band(steel,.15,.111,.184,.094);
    band(hub,.184,.094,.184,0);
    a.close(()=>{
      for (let i=0;i<8;i++) {
        const t=2*i*unit;
        const vent=[[.183,-.066],[.22,-.098],[.22,.098],[.183,.066]];
        a.face(bead,vent.map(([r,d])=>point(.154-(r-.111)*.208,r,t+s*d)));
        const nut=t+unit;
        a.face(0xa6a59d,Array.from({length:6},(_,j)=>{
          const q=nut+j*s*Math.PI/3;
          return [s*.153,.133*Math.cos(nut)+.014*Math.cos(q),.133*Math.sin(nut)+.014*Math.sin(q)];
        }));
      }
    });
  }
  // One raised block per facet. Its highest corners roll at 48 cm.
  a.close(()=>{
    for(let i=0;i<16;i++) {
      const t=(i+.5)*unit;
      a.box(shoulder,.325,.035,.126,0,.458*Math.cos(t),.458*Math.sin(t),t);
    }
  });
  return a.geometry();
}
