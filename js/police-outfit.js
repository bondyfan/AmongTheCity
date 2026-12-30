import { flag, policeTape } from './police-stencil.js';

const web=0x202426, black=0x121619, clip=0x5d6363, lens=0x527386;
const sides=[-1,1];
const issue={
  army:{cloth:0x72734f,trim:0x96906a,plate:0x50583c,edge:0x3a4031},
  tactical:{cloth:0x353c46,trim:0x555f69,plate:0x272e35,edge:0x181e24},
};

// Cross-sections in head space. At the brow the shell lifts clear of
// the eyes. At the back it drops to protect the base of the skull.
export function helmet(a,role,fit) {
  const {eye,z,k}=fit, army=role==='army';
  const {cloth,trim,plate,edge}=issue[role];
  const at=(x,y,d)=>[x*k,eye+y*k,z+d*k];
  const box=(c,w,h,l,x,y,d,rx=0,ry=0,rz=0)=>a.box(c,w*k,h*k,l*k,...at(x,y,d),rx,ry,rz);
  function loft(rows,n) {
    let prev;
    for(const [color,w,h,depth,rise,offset=0] of rows){
      const ring=Array.from({length:n},(_,i)=>{
        const t=i*Math.PI*2/n;
        return at(w*Math.sin(t),h+rise*Math.cos(t),offset-depth*Math.cos(t));
      });
      if(!prev)a.face(color,ring);
      else for(let j=0;j<n;j++){
        const next=(j+1)%n;
        a.face(color,[prev[j],ring[j],ring[next],prev[next]]);
      }
      prev=ring;
    }
    a.face(rows.at(-1)[0],prev.reverse());
  }
  loft([[black,.107,-.004,.132,.047],[edge,.114,.005,.14,.046],
    [trim,.115,.013,.141,.046],[plate,.114,.026,.139,.043],
    [cloth,.107,.079,.13,.024],[cloth,.091,.111,.107,.013],
    [cloth,.059,.136,.068,.004],[cloth,.029,.144,.034,0]],20);
  // A low-profile shroud for optics, rail clips and ear protection.
  box(edge,.054,.049,.016,0,.082,-.135,.3);
  box(clip,.036,.027,.014,0,.082,-.143,.3);
  box(black,.022,.018,.014,0,.085,-.146,.3);
  for(const s of sides) {
    box(plate,.017,.024,.126,s*.108,.039,0,.195);
    box(trim,.019,.012,.097,s*.113,.042,0,.195);
    for(const t of sides) box(black,.021,.01,.011,s*.115,.042+t*.007,t*.036);
    a.oval(web,.021*k,.051*k,.044*k,...at(s*.093,-.012,.003));
    box(edge,.032,.066,.059,s*.104,-.011,.005,.11);
    box(cloth,.035,.057,.046,s*.107,-.012,.004,.11);
    box(trim,.009,.009,.031,s*.125,-.009,.004,.11);
    // Chin straps run under the ear pad, in front of the jaw.
    box(edge,.012,.118,.016,s*.072,-.063,-.05,.64,0,-s*.29);
    box(clip,.014,.017,.02,s*.067,-.076,-.061,.64,0,-s*.29);
    if(army) box(plate,.053,.015,.013,s*.039,-.115,-.094,0,-s*.48,s*.29);
  }
  if(army) box(edge,.042,.016,.014,0,-.122,-.105);
  if(!army) {
    // Stretch hood with a separate seam and three mesh vents. The actual
    // animated eyes, lids and brow of the avatar stay visible.
    loft([[web,.068,-.153,.076,0],[edge,.075,-.127,.092,0,-.013],
      [plate,.085,-.085,.108,.004,-.027],[edge,.088,-.049,.119,.021,-.026],
      [web,.089,-.045,.12,.021,-.026]],16);
    for(let i=0;i<3;i++) box(black,.039,.005,.005,0,-.053-i*.011,-.145+i*.002,.24);
  }
  // Microphone arm with a foam tip beside the mouth.
  box(black,.007,.007,.109,.106,-.053,-.061,-.51,.19);
  box(web,.066,.007,.008,.066,-.079,-.124,0,-.3);
  box(black,.029,.016,.018,.041,-.079,-.133);
}

export function vest(a,role,fit) {
  const {y,front,back,k,width}=fit, army=role==='army';
  const {cloth,trim,plate,edge}=issue[role];
  const box=(c,w,h,l,x,dy,z,rx=0,rz=0)=>a.box(c,w,h*k,l,x,y+dy*k,z,rx,0,rz);
  const x=width*.33;
  for(const s of sides){
    const z=s>0?back:front;
    a.plate(plate,width,.337*k,.05,0,y-.178*k,z-s*.011,width*.72,.039,-s*.004);
    // Shoulder pads, webbing and the two buckles follow the vest.
    for(const sign of sides){
      box(cloth,.057,.128,.03,sign*x,-.012,z-s*.044,-s*.67,-sign*.087);
      box(edge,.061,.033,.031,sign*x,-.035,z-s*.022,-s*.56);
      box(trim,.044,.014,.038,sign*x,-.036,z-s*.021,-s*.56);
    }
    const rows=s>0?5:2;
    for(let j=0;j<rows;j++){
      const dy=-.138-j*.042;
      box(cloth,width*.86,.022,.012,0,dy,z+s*.014);
      for(let i=-2;i<=2;i++){
        const seam=i*width*.16;
        const pt=(u,v)=>[seam+s*u,y+(dy+v)*k,z+s*.021];
        a.face(edge,[pt(-.002,-.011),pt(.002,-.011),pt(.002,.011),pt(-.002,.011)]);
      }
    }
    const size=s>0 ? .232 : .164;
    box(edge,size+.015,.064,.013,0,-.082,z+s*.014);
    if(army){
      flag(a,.072,(u,v,d=0)=>[s*u,y-.082*k+v,z+s*(.022+d)]);
      for(const sign of sides)box(trim,.032,.011,.006,sign*.057,-.081,z+s*.021);
    }else policeTape(a,0xd4dedf,size,.04,(u,v)=>[s*u,y-.082*k+v,z+s*.023]);
    const depth=back-front;
    box(plate,.045,.147,depth-.036,s*(width/2-.022),-.266,(front+back)/2);
    for(let j=0;j<3;j++)box(cloth,.049,.023,depth-.044,s*(width/2-.022),-.226-.04*j,(front+back)/2);
  }
  for(const s of sides){
    box(plate,.057,.032,back-front-.107,s*x,.032,(front+back)/2,0,-s*.1);
    box(trim,.022,.164,.013,s*x,-.241,back+.023);
  }
  // Separate magazine pockets with tapered flaps and retaining straps.
  for(let i=-1;i<=1;i++){
    const dx=i*width*.271;
    box(black,.061,.13,.04,dx,-.242,front-.041);
    a.plate(cloth,.079,.108*k,.057,dx,y-.274*k,front-.049,.084,.063);
    box(trim,.08,.04,.019,dx,-.23,front-.076,.18);
    box(plate,.025,.085,.011,dx,-.27,front-.085);
    box(edge,.03,.021,.015,dx,-.286,front-.087);
  }
  // Radio to the left of the tape, push-to-talk key and lens.
  box(web,.06,.113,.048,-x-.017,-.136,front-.031);
  box(black,.009,.119,.01,-x-.037,-.046,front-.029,-.19);
  box(clip,.042,.023,.009,-x-.017,-.11,front-.056);
  for(let i=0;i<3;i++)box(black,.04,.005,.009,-x-.017,-.14-i*.012,front-.056);
  box(black,.038,.057,.022,x+.004,-.124,front-.026);
  box(lens,.022,.021,.009,x+.004,-.117,front-.041);
  box(0xc7371c,.009,.005,.007,x+.004,-.14,front-.04);
}
