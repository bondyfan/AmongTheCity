import { armourParts, sides, paint, shade, deep, lip, iron, steel, seam, nickel,
  lens, head, tail, stop, amber, rail, rim, loft, vertical, forward, lathe, disc, serial } from './tank-metal.js';
import { runningGear } from './tank-running-gear.js';

function glacis(a){
  // Broad sloping nose ending just below the sliding driver's hatch.
  loft(a,[
    [deep,rim(.336,.822,-2.681,2.77,.093)],
    [shade,rim(.855,.982,-3.15,3.027,.073)],
    [paint,rim(.99,1.012,-3.181,3.075,.079)],
    [paint,rim(1.476,.974,-2.217,3.013,.097)],
    [lip,rim(1.515,.937,-2.143,2.975,.081)],
  ]);
  const top=(x,z,h)=>[x,1.476+(z+2.217)*.504+h,z];
  for(let i=-1;i<=1;i++){
    const x=i*.595;
    const plate=(l,r,t,b,h)=>[top(x+l,t,h),top(x+l,b,h),top(x+r,b,h),top(x+r,t,h)];
    a.face(deep,plate(-.296,.296,-3.098,-2.233,.007));
    a.face(paint,plate(-.283,.283,-3.064,-2.254,.016));
    a.close(()=>{
      a.face(lip,plate(-.283,.283,-3.081,-3.064,.015));
      for(const s of sides) for(const z of [-3.02,-2.32])
        a.box(steel,.037,.019,.036,...top(x+s*.233,z,.023),-.467);
    });
  }
  a.box(deep,1.824,.036,.044,0,1.011,-3.152);
  a.box(iron,1.188,.044,.071,0,.712,-3.043,-.66);
  a.close(()=>{
    // Two recessed runners beneath the lid and the inspection panel beside it.
    for(const s of sides){
      a.box(deep,.372,.066,.059,-1.092,1.465,-1.84+s*.317);
      a.box(iron,.759,.044,.032,-.883,1.518,-1.84+s*.317);
      a.box(shade,.303,.039,.037,.535+s*.235,1.533,-1.541);
    }
    a.box(deep,.673,.021,.529,.535,1.524,-1.834);
    a.box(paint,.639,.018,.504,.535,1.541,-1.834);
    a.box(iron,.146,.018,.021,.535,1.586,-2.011);
    for(const s of sides){
      a.box(iron,.022,.042,.022,.535+s*.064,1.565,-2.011);
      for(const z of [-2.032,-1.641]) disc(a,steel,vertical(.535+s*.278,1.552,z),0,.016,6);
    }
  });
  // Shallow periscope housings outside the moving hatch ring.
  for(let i=-1;i<2;i++){
    const x=-.533+i*.172;
    a.box(shade,.166,.123,.144,x,1.459,-2.263,-.17);
    a.box(seam,.137,.063,.041,x,1.475,-2.344);
    a.box(lens,.116,.036,.023,x,1.478,-2.358);
  }
  for(const s of sides){
    const x=s*1.231;
    a.box(iron,.448,.191,.19,x,1.315,-2.91);
    a.box(seam,.386,.168,.061,x,1.322,-2.994);
    const socket=forward(x-.069*s,1.327,-3.02);
    lathe(a,socket,[[iron,0,.095],[steel,.034,.093],[seam,.041,.08]],12);
    disc(a,head,socket,.044,.068,14);
    disc(a,amber,forward(x+.104*s,1.338,-3.033),0,.041);
    // Protective bent steel guard, rooted at both corners of the fender.
    a.close(()=>{
      for(const j of sides) {
        const u=x+j*.214;
        rail(a,deep,[u,1.198,-3.063],[u,1.484,-3.079],.014);
        rail(a,deep,[u,1.484,-3.079],[u,1.448,-2.818],.014);
      }
      for(const y of [1.484,1.391,1.257])
        rail(a,iron,[x-.221,y,-3.077],[x+.221,y,-3.077],y>1.45 ? .014 : .009);
    });
    a.box(shade,.152,.172,.163,s*.707,.863,-3.083,.28);
    a.box(steel,.201,.047,.067,s*.707,.846,-3.157);
    a.box(iron,.067,.088,.061,s*.707,.862,-3.166);
  }
}

function engine(a) {
  // Twin fan grilles and a louvred radiator behind the turret's sweep.
  for(const s of sides){
    const x=s*.48;
    a.box(deep,.926,.039,1.307,x,1.505,2.347);
    a.box(shade,.899,.027,1.262,x,1.519,2.347);
    const fan=vertical(x,1.516,2.368);
    lathe(a,fan,[[iron,0,.408],[lip,.034,.398],[iron,.034,.369],[seam,.013,.359]],24);
    a.close(()=>{
      for(let j=-8;j<=8;j++){
        const w=Math.sqrt(.364**2-(j*.042)**2);
        a.box(iron,2*w,.012,.014,x,1.538,2.368+j*.042);
      }
      for(let j=-3;j<=3;j++){
        const w=Math.sqrt(.36**2-(j*.108)**2);
        a.box(steel,.008,.014,2*w,x+j*.108,1.548,2.368);
      }
      disc(a,shade,fan,.048,.095,14);
      disc(a,iron,fan,.05,.062,12);
      for(const z of [1.864,2.862]){
        a.box(seam,.793,.02,.146,x,1.531,z);
        for(let j=-2;j<=2;j++) a.box(iron,.777,.018,.014,x,1.546,z+j*.03,.3);
      }
    });
    a.box(seam,.813,.284,.064,x,1.219,3.055);
    for(let i=0;i<6;i++)a.box(iron,.785,.028,.074,x,1.105+i*.045,3.084,.34);
    a.box(deep,.25,.135,.138,x,.746,3.034);
    a.box(iron,.149,.112,.156,x,.734,3.077);
    a.box(steel,.204,.043,.039,x,.738,3.164);
    a.box(seam,.418,.135,.105,s*1.227,1.276,3.042);
    for(const [j,color] of [tail,stop,amber].entries())
      a.box(color,.097,.083,.045,s*(1.105+j*.122),1.284,3.093);
    // Hinged service lockers and a tow cable along each rear deck.
    for(let j=0;j<4;j++){
      const z=1.173+j*.51;
      a.box(paint,.464,.122,.493,s*1.251,1.45,z);
      a.box(lip,.461,.021,.481,s*1.251,1.511,z);
      a.close(()=>a.box(iron,.048,.062,.109,s*1.479,1.472,z));
    }
    const route=[[1.399,1.545,2.621],[1.13,1.545,2.538],[1.168,1.545,1.181],
      [1.417,1.545,.987],[1.406,1.545,2.422]];
    for(let j=1;j<route.length;j++){
      const at=k=>[route[k][0]*s,route[k][1],route[k][2]];
      rail(a,iron,at(j-1),at(j),.021,7);
    }
    for(const z of [1.424,2.44]) a.box(steel,.334,.012,.036,s*1.292,1.568,z);
  }
  a.box(deep,1.748,.103,.124,0,.926,3.079);
  a.box(steel,.876,.041,.071,0,.848,3.059);
  a.box(seam,.412,.12,.028,0,1.431,3.052);
  a.close(()=>{
    serial(a,(x,y)=>[x,1.431+y,3.068],.015,.012);
    for(const s of sides) disc(a,nickel,(t,u,v)=>[s*.175+u,1.431+v,3.069+t],0,.011,6);
  });
}

export function hull(){
  const a=armourParts('hull');
  glacis(a);
  for(const s of sides) runningGear(a,s);
  a.box(shade,2.324,.168,3.392,0,1.411,-.043);
  // A low dark gap separates the stationary hull and rotating turret.
  lathe(a,vertical(0,1.48,0),[[deep,0,1.134],[shade,.058,1.131],
    [iron,.108,1.108],[seam,.146,1.044],[iron,.169,1.073]],32);
  engine(a);
  return a.geometry();
}
