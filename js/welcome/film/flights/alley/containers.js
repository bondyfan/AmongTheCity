import { sides } from './model.js';

const iron=0x79848a, zinc=0xb6bdbb, tire=0x212429, dark=0x253339, rust=0x84472c;
const quarter=Math.PI/2;

// Screen-printed, cap height 55 mm. Measured strokes instead of a DOM
// font or an image which may still be loading when the camera drops.
const letters = {
  P:['000434433202'], A:['000314344340','0242'], R:['000434433202','2240'],
  Í:['2024','2536'], L:['040040'], S:['440402424000'], T:['0444','2420'],
  Y:['042244','2220'],
};
function plate(b,word) {
  const scale=.0137, start=-(word.length*6-2)*scale/2;
  b.box(0,0,0,.446,.173,.006,0xdedbc3);
  b.box(0,-.061,.004,.444,.032,.004,dark);
  for (let i=0; i<word.length; i++) {
    const x=start+6*i*scale;
    for (const stroke of letters[word[i]]) {
      const pt=j=>[x+Number(stroke[j])*scale,Number(stroke[j+1])*scale-.019,.005];
      for (let j=2; j<stroke.length; j+=2) b.rod(pt(j-2),pt(j),.01,dark);
    }
  }
  for (let j=0; j<13; j++) b.box(-.187+.008*j,-.06,.007,j%3===0 ? .005 : .002,.022,.002,0xb5b7a9);
  for (const s of sides) b.disc(.203*s,.062,.004,.013,.013,iron);
}

function wheel({matte,metal,at,mobile,shadow},caster,brake=false) {
  const r=caster ? .09 : .101;
  // A swivel fork trails its mounting pin by 37 mm.
  const trail=caster ? -.037 : 0;
  shadow(0,trail,.104,.143,.88);
  at(0,r,trail,0,()=>{
    matte.turn([[-.028,r-.008,tire],[-.021,r,0x353639],[.021,r,tire],[.028,r-.008,0x303236]],mobile ? 3 : 5);
    metal.turn([[-.032,r*.61,iron],[.032,r*.61,zinc]],3);
    matte.turn([[-.034,r*.44,dark],[.034,r*.44,dark]],3);
    metal.turn([[-.048,.014,zinc],[.048,.014,zinc]],2);
  },0,-quarter);
  if (!caster) return;
  metal.turn([[.177,.031,iron],[.203,.048,zinc],[.237,.048,iron]],3);
  for (const s of sides) {
    metal.box(s*.037,.146,-.016,.009,.122,.043,iron);
    metal.rod([s*.037,r,trail],[s*.037,.175,0],.014,zinc);
  }
  metal.box(0,.202,0,.087,.013,.075,zinc);
  if (brake) {
    // Foot lever on the two street-facing swivel locks.
    for (const s of sides) metal.rod([s*.041,.11,-.034],[s*.041,.119,.086],.014,iron);
    matte.box(0,.124,.082,.107,.017,.058,0x9a3e26);
    for (const z of [.069,.083,.097]) matte.box(0,.133,z,.093,.004,.004,0x5e2e25);
  }
}

function lid({at,plastic,matte,metal},color,trim,open) {
  for (const s of sides) {
    at(s*.408,1.18,-.51,0,()=>metal.turn([[-.114,.024,iron],[.114,.024,iron]],3),0,quarter);
    plastic.box(s*.405,1.151,-.503,.141,.07,.092,trim);
  }
  at(0,1.18,-.51,0,()=>{
    at(0,0,.518,0,()=>plastic.form([
      [0,1.266,1.038,.057,trim],[.014,1.299,1.064,.066,trim],
      [.044,1.299,1.064,.066,color],[.088,1.205,.975,.082,color],
      [.1,1.14,.91,.084,color],
    ]));
    for (const s of sides) {
      // Raised stiffeners and the undercut formed grips on the leading edge.
      for (const x of [.357,.479]) plastic.box(s*x,.1,.521,.048,.03,.878,color);
      const x=.346*s;
      for (const end of sides) plastic.box(x+.093*end,.062,1.047,.031,.067,.117,trim);
      plastic.box(x,.076,1.097,.211,.037,.036,color);
    }
    if (!open) {
      matte.box(0,.104,.59,.489,.017,.19,dark);
      for (let j=-5; j<=5; j++) matte.box(.042*j,.117,.59,.039,.013,.154,tire);
    }
  },open ? -.279 : 0);

  if (open) {
    // Folded corrugated board holds the front of the lid off its stop.
    at(.074,1.227,.29,.097,()=>{
      matte.box(0,0,0,.628,.303,.117,0x9a6337);
      matte.box(.144,0,.06,.066,.301,.004,0xc79962);
      matte.box(-.14,.084,.061,.183,.095,.003,0xe3dbc3);
      for (let i=0; i<3; i++) matte.box(-.163,.098-.017*i,.064,.101,.006,.003,0x76685a);
    });
    at(-.304,1.16,.393,-.16,()=>{
      for (let j=0; j<4; j++) matte.box(.007*j,0,j*.014,.381,.213+j*.011,.012,
        j%2===0 ? 0xb48b5f : 0xd2c7af,.034*j);
    },.27);
  }
}

function dumpster(art,paper) {
  const {plastic,matte,metal,at,shadow,mobile}=art;
  const color=paper ? 0x24649a : 0xe9aa31, trim=paper ? 0x154065 : 0xa3691d;
  shadow(0,0,.975,.816,.81);
  for (const s of sides) for (const f of sides) {
    at(.427*s,0,.308*f,.27*s+.62*f+(paper ? .3 : -.2),()=>wheel(art,true,f>0));
  }
  plastic.form([
    [.233,1.014,.747,.092,trim],[.267,1.052,.795,.096,trim],
    [.42,1.10,.864,.096,color],[1.113,1.223,1,.088,color],
    [1.124,1.299,1.077,.058,trim],[1.178,1.299,1.077,.058,color],
    [1.178,1.163,.947,.073,color],[.79,1.064,.798,.084,dark],
  ],mobile ? 2 : 4);
  for (const s of sides) {
    // Pickup trunnions, gussets and rubbed bands on the visible returns.
    at(.609*s,.973,0,0,()=>{
      plastic.turn([[-.054,.104,trim],[.058,.09,color],[.068,.066,trim]],4);
      metal.turn([[-.077,.032,iron],[.077,.032,iron]],3);
    },0,quarter);
    for (const z of [-.314,.314]) {
      plastic.box(s*.587,.802,z,.028,.642,.049,color,-.088*s);
    }
    if (!mobile) {
      for (let i=0; i<5; i++) {
        const y=.53+i*.036;
        matte.rod([s*(.563+.088*(y-.53)),y,-.239],[s*(.565+.088*(y-.53)),y+.012,-.19+.019*i],.004,trim);
      }
    }
  }
  at(0,.831,.474,0,()=>{
    // Keep the high-contrast type above the tabby's ears on the approach.
    at(0,.108,0,0,()=>plate(matte,paper ? 'PAPÍR' : 'PLASTY'));
    for (const s of sides) {
      const x=.426*s;
      plastic.box(.311*s,-.067,.003,.035,.696,.027,color);
      matte.box(x,.114,.003,.091,.268,.005,0xe1e0cf);
      for (let j=0; j<3; j++) {
        const y=.006+j*.081;
        matte.face(0xc14737,[x-.044*s,y,.006],[x+.044*s,y+.04,.006],
          [x+.044*s,y+.079,.006],[x-.044*s,y+.039,.006]);
      }
    }
    for (let j=-5; j<=5; j++) plastic.box(.083*j,.258,.019,.016,.063,.046,trim);
  },.098);
  lid(art,color,trim,paper);
}

function wheelie(art) {
  const {at,matte,plastic,metal,shadow}=art;
  const body=0x36554c, rim=0x203b39;
  shadow(0,0,.444,.453,.78);
  at(0,.102,-.213,0,()=>metal.turn([[-.242,.011,iron],[.242,.011,iron]],2),0,quarter);
  for (const s of sides) {
    at(.22*s,0,-.213,0,()=>wheel(art,false));
    plastic.box(.126*s,.027,.169,.069,.054,.096,rim);
    plastic.box(.17*s,.882,-.303,.035,.092,.146,rim);
    plastic.box(.18*s,.735,.273,.027,.236,.043,body);
  }
  plastic.form([
    [.047,.357,.431,.046,rim],[.087,.371,.457,.053,rim],[.226,.402,.506,.053,body],
    [.829,.471,.596,.059,body],[.844,.51,.629,.053,rim],[.873,.51,.629,.053,body],
  ]);
  at(0,.9,-.35,0,()=>plastic.turn([[-.231,.019,rim],[.231,.019,rim]],3),0,quarter);
  plastic.form([
    [.876,.505,.62,.045,rim],[.908,.522,.635,.045,0x42645a],[.949,.454,.54,.052,body],
  ]);
  for (const s of sides) plastic.box(.163*s,.95,0,.033,.019,.481,body);
  plastic.box(0,.908,.334,.196,.035,.06,rim);
  at(-.046,.65,.29,0,()=>{
    matte.box(0,0,0,.119,.093,.003,0xc5c5af,-.079);
    for (let i=0;i<8;i++) matte.box(-.04+i*.011,.009,.003,i%3 ? .005 : .009,.037,.002,dark);
    matte.box(.006,-.025,.003,.08,.008,.002,0x7d3529);
  },.074);
}

function dustbin({at,metal,shadow,mobile}) {
  shadow(0,0,.431,.43,.84);
  const steps=mobile ? 5 : 8;
  metal.turn([[0,.197,iron],[.027,.211,iron],[.045,.207,zinc],[.679,.237,0x949c9c],
    [.703,.244,iron],[.716,.239,zinc]],steps);
  for (const y of [.136,.579]) {
    const r=.205+.047*y;
    metal.turn([[y,r,iron],[y+.008,r+.011,zinc],[y+.023,r+.01,iron],[y+.032,r,zinc]],steps);
  }
  for (let i=0; i<18; i++) at(0,0,0,i*Math.PI/9,()=>{
    metal.rod([0,.197,.215],[0,.541,.231],.012,i%5 ? zinc : iron);
  });
  for (const s of sides) {
    metal.box(s*.239,.645,0,.015,.062,.12,rust);
    metal.box(s*.291,.65,0,.016,.019,.161,iron);
    for (const f of sides) metal.box(s*.26,.65,f*.073,.066,.019,.016,zinc);
  }
  metal.turn([[.711,.251,iron],[.745,.251,zinc],[.76,.233,iron],[.805,.091,zinc]],steps);
  metal.box(0,.852,0,.165,.016,.023,iron);
  for (const s of sides) metal.box(.072*s,.829,0,.018,.062,.025,rust);
}

export function containers(art) {
  // A narrow bend in the mapped lane runs just behind the camera. Keep
  // all the tall silhouettes along the apartment side of the kerb.
  art.at(-.744,0,1.923,-2.61,()=>dustbin(art));
  art.at(.036,0,1.831,-2.81,()=>wheelie(art));
  art.at(1.279,0,1.935,-3.04,()=>dumpster(art,true));
  art.at(2.943,0,2.035,-2.95,()=>dumpster(art,false));
}
