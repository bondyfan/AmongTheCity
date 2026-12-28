import { group } from './studio.js';

// Keep the apartment's existing sill, curtain rail and plaster reveals.
// The front seals and catches are visible for a moment on the way out.
export function windowsill(art,stage,unit,pane,reduced) {
  const {left,right,base,top,reach}=unit.windows.at(-1);
  const {x,y,z,w,h}=pane;
  const sill=-unit.depth-reach/2;
  art.batch(stage,'Window trim and catches',({box,can,dot,tube})=>{
    for (const sign of [-1,1]) {
      const jamb=x+sign*(w/2-.022);
      box(0xe4ddca,[jamb,y,z],[.049,h,.102]);
      box(0x5c5b51,[jamb-sign*.024,y,z-.026],[.008,h,.018]);
      box(0xe5e3d7,[x,y+sign*(h/2-.017),z],[w,.035,.092]);
      box(0xc5c1af,[jamb,base+.102,z-.053],[.035,.13,.01]);
      for (const dy of [.058,.146]) dot(0x61584b,[jamb,base+dy,z-.061],[.004,.004,.003]);
      can(0x897456,[right-.024,y+sign*h*.355,z-.058],.016,.138,undefined,.4);
      // Draw the tiebacks across the existing pleats, clear of the glass.
      const u=sign>0 ? right : left, d=-unit.depth;
      tube(0xa87243,[[u,1.58,d+.06],[u-.113*sign,1.56,d+.04],
        [u-.225*sign,1.58,d+.077],[u-.223*sign,1.59,d+.138]],.008);
    }
    box(0xbbb5a2,[x,base+.003,z-.111],[w+.08,.031,.249]);
    box(0x898776,[x,base-.009,z-.232],[w+.085,.024,.016]);
  });

  const planter=group(stage,'Basil on the sill',right-.32,base+.003,sill);
  art.shadow(planter,0,.002,0,.286,.24);
  art.batch(planter,'Glazed pot',({lathe,can,ring})=>{
    lathe(0x93492e,[0,0,0],[[0,0],[.074,0],[.087,.012],[.099,.14],[.107,.145],
      [.107,.17],[.096,.17],[.094,.144]],.25,24);
    ring(0xe8c69b,[0,.15,0],.106,.004);
    can(0x312116,[0,.154,0],.096,.012);
  });
  const crown=group(planter,'Basil stems',0,.159,0);
  art.batch(crown,'Leaves',({tube,oval})=>{
    for(let i=0;i<7;i++) {
      const a=i*2.4, dx=Math.sin(a), dz=Math.cos(a);
      const length=.142+.064*Math.sin(5.3*i);
      tube(0x52612c,[[.039*dx,0,.039*dz],[.062*dx,.51*length,.062*dz],
        [.093*dx,length,.093*dz]],.003);
      for(let j=1;j<=4;j++) {
        const k=j/4, v=a+(j%2 ? -.79 : .79);
        oval([0x43672b,0x72933b,0x345f2b,0x51702e][(i+j)%4],
          [(.039+.054*k)*dx+.032*Math.sin(v),length*k,(.039+.054*k)*dz+.032*Math.cos(v)],
          [.026,.008,.047],[.24*Math.cos(v),v,.39*Math.sin(v)],.13);
      }
    }
  });

  // Two cords hang under the track. Only the free ends swing, with a
  // small lag between the heavier pull and the leaves in the draft.
  const pull=group(stage,'Blind pull',left+.184,top-.036,sill);
  const length=Math.min(.94,h*.43);
  art.batch(pull,'Braided cord',({tube,lathe})=>{
    tube(0xb28958,[[-.026,0,0],[0,-length,0],[.026,0,0]],.0028);
    lathe(0xb0713a,[0,-length-.062,0],[[0,0],[.018,.002],[.019,.015],
      [.009,.053],[.014,.06],[0,.065]],.2,12);
  });
  return t=>{
    const breeze=reduced ? 0 : .65+.35*Math.sin(2.2*t);
    crown.rotation.x=breeze*(.058+.044*Math.sin(5.4*t));
    crown.rotation.z=breeze*(.03*Math.sin(4.5*t+.61)+.022*Math.sin(7.7*t));
    pull.rotation.x=-breeze*(.018+.016*Math.sin(3.21*t-.48));
    pull.rotation.z=breeze*.021*Math.sin(3.31*t+.84);
  };
}
