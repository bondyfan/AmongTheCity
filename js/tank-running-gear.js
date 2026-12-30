import { parts } from './police-gear-parts.js';
import { sides, tyre, seam, shade, paint, lip, deep, iron, steel, nickel, lateral, lathe, disc } from './tank-metal.js';

// Local origin of a shoe is on the centreline of the belt. The bottom
// run faces down, then police-gear carries it around the end wheels.
export function tread(side) {
  const a=parts();
  for(const s of side ? [side] : sides){
    const x=s*1.219;
    // Keep even the outer pins inside the armour on the upper run.
    a.box(0x45453c,.606,.043,.194,x,.004,0);
    a.close(()=>{
      for(const j of sides) {
        const u=x+j*.147;
        // Round the contact patch so the edges clear the road on the arc.
        const strip=(y,z,h,t)=>a.face(tyre,[[u-.124,y,z],[u+.124,y,z],
          [u+.124,h,t],[u-.124,h,t]]);
        strip(-.017,-.077,-.036,0);
        strip(-.036,0,-.017,.077);
      }
      const at=(u,v)=>[s*1.523,v,-s*u];
      a.face(steel,[at(-.079,-.027),at(.079,-.027),at(.093,.007),
        at(.071,.032),at(-.071,.032),at(-.093,.007)]);
      disc(a,seam,lateral(s,1.524,0,.033),0,.022,6);
      disc(a,nickel,lateral(s,1.525,0,.033),0,.011,5);
      a.box(0x69685b,.596,.012,.017,x,-.021,.086);
    });
  }
  return a.geometry();
}

function hub(a,s,z,end) {
  const y=end ? .52 : .423;
  const at=lateral(s,0,y,z);
  const r=end ? .455 : .361;
  // Keep the silhouette and plain hub at distance. Near the camera the
  // dished rim seats over this disc, sharing the same draw and material.
  lathe(a,at,[[seam,.97,r],[tyre,1.432,r]],16);
  disc(a,shade,at,1.434,r-.068,16);
  a.close(()=>{
    lathe(a,at,[[tyre,1.432,r],[iron,1.461,r-.019],
      [tyre,1.461,r-.062],[lip,1.468,r-.07],[shade,1.44,.188],
      [deep,1.442,.159],[paint,1.481,.124],[shade,1.492,.082]],16,false);
    disc(a,shade,at,1.492,.082,16);
    disc(a,iron,at,1.494,.069,14);
    disc(a,steel,at,1.496,.049,12);
    for(let i=0;i<8;i++){
      const t=i*Math.PI/4;
      const pos=at(1.491,.108*Math.cos(t),.108*Math.sin(t));
      disc(a,nickel,lateral(s,Math.abs(pos[0]),pos[1],pos[2]),0,.011,5);
    }
    for(let j=0;j<(end?10:6);j++){
      const t=(j+.5)*Math.PI*2/(end?10:6), w=end ? .078 : .045;
      const hole=(r,b)=>at(1.446+(r-.188)*.27,r*Math.cos(t+b),r*Math.sin(t+b));
      a.face(end?seam:deep,[hole(.20,-w),hole(.24,-w*1.36),hole(.24,w*1.36),hole(.20,w)]);
    }
    if(z>2.6){
      for(let j=0;j<16;j++){
        const t=j*Math.PI/8;
        const tooth=(r,b)=>at(1.471,r*Math.cos(t+b),r*Math.sin(t+b));
        a.face(steel,[tooth(.363,-.141),tooth(.456,-.065),tooth(.456,.065),tooth(.363,.141)]);
      }
    }
  });
}

function skirt(a,s,i){
  const z=(i-2.5)*.98, foot=i===0 ? .735 : i===5 ? .817 : .669;
  const at=(x,u,y)=>[s*x,y,z-s*u];
  const face=(c,x,coords)=>a.face(c,coords.map(([u,y])=>at(x,u,y)));
  // A continuous dark recess behind individually hinged armour sections.
  const contour=[[-.475,foot+.065],[-.408,foot],[.435,foot],[.475,foot+.036],
    [.475,1.23],[.434,1.274],[-.436,1.274],[-.475,1.23]];
  face(paint,1.533,contour);
  for(let j=0;j<contour.length;j++){
    const k=(j+1)%contour.length;
    a.face(j===5?lip:shade,[at(1.43,...contour[j]),at(1.43,...contour[k]),
      at(1.533,...contour[k]),at(1.533,...contour[j])]);
  }
  a.close(()=>{
    face(shade,1.535,[[-.424,foot+.016],[.426,foot+.016],[.426,foot+.042],[-.424,foot+.042]]);
    for(const j of sides){
      const t=z+j*.293;
      a.box(deep,.016,.115,.118,s*1.54,1.214,t);
      a.box(lip,.032,.039,.151,s*1.541,1.247,t);
      disc(a,steel,lateral(s,1.549,1.183,t),0,.016,6);
      disc(a,iron,lateral(s,1.536,foot+.089,z+j*.394),0,.018,6);
    }
  });
}

export function runningGear(a,s) {
  a.box(seam,.357,.45,5.17,s*1.142,.654,0);
  a.box(tyre,.157,.478,5.788,s*1.431,1.002,0);
  for(let i=0;i<6;i++) hub(a,s,(i-2.5)*.737,false);
  for(const z of [-2.63,2.63]) hub(a,s,z,true);
  for(let i=0;i<6;i++) skirt(a,s,i);
  a.box(deep,.589,.062,5.985,s*1.238,1.303,0);
  a.box(shade,.582,.105,5.933,s*1.238,1.385,0);
  a.box(lip,.038,.034,5.909,s*1.515,1.441,0);
  for(const j of sides) {
    a.box(tyre,.591,.301,.056,s*1.234,.986,j*3.109,j*.17);
    a.box(shade,.604,.095,.35,s*1.232,1.224,j*2.995,j*.46);
    a.close(()=>{
      a.box(steel,.579,.029,.041,s*1.232,1.087,j*3.125);
      for(let i=-2;i<=2;i++) a.box(iron,.021,.022,.018,s*1.232+i*.116,1.087,j*3.149);
    });
  }
}
