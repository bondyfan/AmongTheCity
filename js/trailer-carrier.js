import { F, finish, FRONT, REAR, LENGTH, CENTRE, sides } from './trailer-body.js';

const blue = finish(0x235692,.42,.31), glass = {...finish(0x1e3547,.076,.24), glass:true};
const lamp = finish(0xdce9f3,.17,.41), chrome = finish(0xe4e9ec,.24,.68);
const lower = 1.235, upper = 2.682, bays = [1.12,CENTRE,10.08];

// These cars travel as cargo. Model the changing bonnet, shoulders, glass,
// roof and tail profiles directly on the deck. None of their lenses or
// tyres are part of the tractor's brake circuit or puncture simulation.
function cargoCar({d,face,box,close},y,z,dir,hex,estate) {
  const paint = finish(hex,.27,.25);
  const at = (u,v,t) => [u,y+v,z+dir*t];
  const panel = (mat,nx,ny,nz,...corners) =>
    face(mat,nx,ny,dir*nz,corners.map(p=>at(...p)));
  // [longitudinal station, half width, shoulder, bonnet/belt height]
  const profile = [
    [-2.06,.705,.57,.633],[-1.85,.855,.636,.7],[-1.33,.89,.693,.766],
    [-1.02,.89,.724,.789],[.18,.888,.766,.839],[1.33,.89,.794,.89],
    [1.81,.85,.793,.903],[2.06,.738,.727,.866],
  ];
  for (const s of sides) {
    let prev;
    for(const [t,w,b,h] of profile) {
      const row=[[w-.08,.165],[w,.361],[w,b],[w-.064,h]].map(([x,v])=>d.v(s*x,y+v,z+dir*t,null,paint));
      if(prev) for(let j=1;j<4;j++) d.quad(prev[j-1],prev[j],row[j],row[j-1],s,0,0);
      prev=row;
    }
  }
  for(let i=1;i<profile.length;i++) {
    const [a,u,,b]=profile[i-1], [c,w,,h]=profile[i];
    panel(paint,0,1,0,[-u+.064,b,a],[u-.064,b,a],[w-.064,h,c],[-w+.064,h,c]);
    panel(F.dark,0,-1,0,[-u+.08,.165,a],[u-.08,.165,a],[w-.08,.165,c],[-w+.08,.165,c]);
  }
  for(const s of sides) {
    const [t,w,b,h]=profile[s<0 ? 0 : profile.length-1];
    panel(paint,0,0,s,[-w+.08,.165,t],[w-.08,.165,t],[w,.361,t],[w,b,t],
      [w-.064,h,t],[-w+.064,h,t],[-w,b,t],[-w,.361,t]);
  }

  const back=estate ? 1.475 : .885, tail=estate ? 1.886 : 1.65;
  const roof=estate ? 1.281 : 1.253;
  for (const s of sides) {
    const a=[s*.822,.789,-1.02], b=[s*.669,1.235,-.28], c=[s*.666,roof,back], e=[s*.787,.893,tail];
    const left=[s*.819,.83,.164], right=[s*.819,.835,.251];
    const topLeft=[s*.674,1.248,.135], topRight=[s*.674,1.253,.219];
    panel(glass,s,1,0,a,b,topLeft,left);
    panel(F.dark,s,1,0,left,topLeft,topRight,right);
    panel(glass,s,1,0,right,topRight,c,e);
    panel(paint,s,1,0,a,b,[s*.599,1.246,-.28],[s*.748,.789,-1.02]);
    panel(paint,s,1,0,c,e,[s*.677,.893,tail],[s*.557,roof,back]);
    const crown=[s*.61,1.312,.132];
    panel(paint,s,1,0,b,topLeft,crown,[s*.615,1.266,-.28]);
    panel(paint,s,1,0,topLeft,topRight,crown);
    panel(paint,s,1,0,topRight,c,[s*.612,roof+.023,back],crown);
    panel(paint,s,0,0,c,e,[s*.816,.894,tail-.19],[s*.67,roof-.004,back-.089]);
    panel(paint,0,1,0,[s*.615,1.266,-.28],[s*.61,1.312,.132],
      [0,1.316,.132],[0,1.276,-.28]);
    panel(paint,0,1,0,[s*.61,1.312,.132],[s*.612,roof+.023,back],
      [0,roof+.03,back],[0,1.316,.132]);
    panel(lamp,0,0,-1,[s*.246,.463,-2.066],[s*.65,.484,-2.066],
      [s*.661,.597,-2.066],[s*.312,.561,-2.066]);
    panel(F.red,0,0,1,[s*.301,.589,2.067],[s*.699,.588,2.067],
      [s*.704,.742,2.067],[s*.269,.694,2.067]);
    for(const end of sides) {
      const x=end<0 ? .71 : .741, h=end<0 ? .51 : .654;
      panel(end<0 ? lamp : F.red,s,0,end,[s*x,h-.041,end*2.06],[s*.865,h+.024,end*1.837],
        [s*.865,h+.104,end*1.837],[s*x,h+.075,end*2.06]);
    }
    close(()=>{
      for(const t of [.021,1.005]) box(chrome,.019,.027,.161,s*.89,y+.704,z+t*dir);
      box(paint,.184,.085,.118,s*.896,y+.837,z-.707*dir);
      box(F.dark,.042,.043,1.89,s*.823,y+.208,z);
    });
  }
  panel(glass,0,1,-1,[-.748,.789,-1.02],[.748,.789,-1.02],[.6,1.246,-.28],[-.6,1.246,-.28]);
  panel(glass,0,1,1,[-.677,.893,tail],[.677,.893,tail],[.557,roof,back],[-.557,roof,back]);
  box(paint,1.227,.037,.036,0,y+1.254,z-dir*.28);
  box(paint,1.226,.036,.047,0,y+roof+.014,z+dir*back);
  box(F.dark,1.211,.117,.028,0,y+.282,z-2.057*dir);
  box(F.dark,.491,.143,.024,0,y+.504,z-2.058*dir);
  box(F.dark,1.27,.086,.026,0,y+.224,z+2.057*dir);
  box(F.white,.434,.104,.019,0,y+.519,z+2.065*dir);

  for(const s of sides) for(const t of [-1.323,1.323]){
    const hubZ=z+dir*t, hubY=y+.308;
    function ring(x,r) {
      return Array.from({length:12},(_,i)=>[s*x,hubY+r*Math.cos(i*Math.PI/6),hubZ+r*Math.sin(i*Math.PI/6)]);
    }
    const inner=ring(.69,.308), outer=ring(.904,.308);
    for(let i=0;i<12;i++){
      const j=(i+1)%12;
      face(F.rubber,0,outer[i][1]-hubY,outer[i][2]-hubZ,[inner[i],outer[i],outer[j],inner[j]]);
    }
    face(F.rubber,s,0,0,outer);
    face(F.hub,s,0,0,ring(.911,.199));
    close(()=>{
      face(F.dark,-s,0,0,inner);
      const spokes=ring(.916,.161), centre=[s*.916,hubY,hubZ];
      for(let i=0;i<12;i+=2) face(F.dark,s,0,0,[centre,spokes[i],spokes[i+1]]);
      face(chrome,s,0,0,ring(.923,.065));
      if (s*t>0) box(F.yellow,.221,.092,.121,s*.79,y+.046,hubZ+.317*dir*Math.sign(t));
    });
  }
}

export function carrier(parts) {
  const {box,beam,face,close}=parts;
  const crossbars=[FRONT+.15,3.376,7.823,REAR-.15];
  for (const y of [lower,upper]) for (const z of crossbars) box(blue,2.346,.077,.131,0,y-.095,z);
  for (const s of sides) {
    const x=1.167*s;
    for (const y of [lower,upper]) {
      box(F.hub,.567,.071,LENGTH,.769*s,y-.0355,CENTRE);
      box(blue,.138,.152,LENGTH,x,y-.045,CENTRE);
      box(F.satin,.096,.043,LENGTH,1.06*s,y+.014,CENTRE);

      close(()=>{
        for (const z of crossbars) box(F.yellow,.019,.052,.279,s*1.246,y-.039,z);
        for(let i=0;i<29;i++){
          const z=FRONT+.225+i*.469;
          face(F.steel,0,1,0,[[s*.535,y+.004,z-.085],[s*.571,y+.004,z-.085],
            [s*.571,y+.004,z+.085],[s*.535,y+.004,z+.085]]);
        }
        for (const z of bays) box(F.white,.011,.033,2.11,s*1.239,y-.035,z);
      });
    }
    for (const [z,k] of [[-.94,1],[3.32,-1],[7.83,1],[12.1,-1]]) {
      const to=z+k*.188;
      beam(blue,x,1.207,z,2.697,to,.167,.13);
      beam(F.steel,x,1.207,z+k*.71,2.206,to,.081);
      close(()=>{
        beam(F.satin,x,1.18,z+k*.937,1.952,z+k*.178,.059);
        for (const [y,t] of [[1.239,z],[2.595,to]]) box(F.satin,.025,.079,.077,s*1.257,y,t);
      });
    }
    for (const z of [FRONT+.157,3.32,7.88,REAR-.157]) box(blue,.061,.408,.061,x,2.852,z);
    box(F.hub,.042,.044,LENGTH-.242,x,3.047,CENTRE);
    box(F.red,.08,.102,.083,x,2.635,REAR-.015);
    box(F.steel,.36,.069,.842,s*.789,1.096,REAR-.422);
  }
  cargoCar(parts,lower,bays[0],1,0xe5e8e5,true);
  cargoCar(parts,lower,bays[1],-1,0x145aa8,false);
  cargoCar(parts,lower,bays[2],1,0xb02222,true);
  cargoCar(parts,upper,bays[0],-1,0xe0981a,false);
  cargoCar(parts,upper,bays[1],1,0x275856,true);
  cargoCar(parts,upper,bays[2],1,0xc8d1d6,false);
}
