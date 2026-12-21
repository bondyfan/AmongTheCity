const black = 0x170f0b, nose = 0x241d1b, cream = 0xf6e6c6;
const ear = s => s < 0 ? 4 : 5;

// Eye socket, iris, pupil, pinprick of reflected sky. The eyes are on
// the sides for prey and further forward on the wolf and bear.
function eye(m,s,y,f,r,light,iris) {
  const x=m.cheek(y,f);
  const tilt=Math.atan((m.cheek(y,f-r*.4)-m.cheek(y,f+r*.4))/(.8*r));
  const ax=Math.cos(tilt), af=Math.max(.08,Math.sin(tilt));
  // Concentric sections form an almond-shaped cup, flush with the face.
  const rings=[
    [-.86,1.64,1.27,light],[-.045,1.59,1.19,light],[.065,1.35,.93,black],
    [.21,1.13,.77,black],[.29,.87,.731,iris],[.39,.68,.621,iris],
    [.406,.58,.54,black],[.51,.18,.15,black],
  ];
  m.tube(rings.map(([out,w,h,c])=>[s*(x+ax*r*out),y,f+af*r*out,w*r,h*r,c,2]),12);
  m.oval(s*(x+.396*r*ax),y+.32*r,f+.407*r*af,.147*r,.147*r,.147*r,0xfff9ec,2,6);
}

function muzzle(m,x,y,f,w,h,d) {
  m.oval(x,y,f,w,h,d,nose,2,12);
  for (const s of [-1,1]) {
    m.oval(s*w*.47,y+.08*h,f+.83*d,w*.25,h*.28,d*.2,0x080606,2);
  }
}

function mouth(m,s,y,f,d,curve=0) {
  m.tube(Array.from({length:7},(_,i)=>{
    const t=i/6, h=y+curve*(1-t)**3;
    const r=i===0||i===6 ? .001 : .004;
    return [s*m.cheek(h,f+d*t),h,f+d*t,r,r,nose,2];
  }),6);
}

function antler(m,s) {
  // A beam sweeps back around the ear and splits into a palmate crown.
  function branch(rows) {
    m.tube(rows.map(([x,y,f,r,c=0x9b7852])=>[s*x,y,f,r,r,c,2]),7);
  }
  const ivory = 0xf3ddad, horn = 0xc3a475;
  branch([[.056,1.397,.714,.043,0x63442e],[.081,1.454,.728,.044,0x66442b],
    [.132,1.514,.708,.032],[.207,1.627,.618,.03],[.288,1.708,.478,.026],
    [.342,1.809,.346,.023,horn],[.332,1.92,.277,.019,horn],[.275,2.035,.243,.002,ivory]]);
  branch([[.089,1.458,.719,.023],[.103,1.489,.816,.02,horn],[.104,1.586,.902,.002,ivory]]);
  branch([[.151,1.533,.693,.018],[.156,1.593,.757,.015,horn],[.174,1.74,.787,.002,ivory]]);
  branch([[.241,1.665,.553,.022],[.25,1.764,.609,.017,horn],[.231,1.9,.614,.002,ivory]]);
  branch([[.327,1.781,.387,.019],[.381,1.861,.436,.016,horn],[.398,1.986,.447,.002,ivory]]);
  branch([[.338,1.856,.317,.015],[.41,1.9,.263,.013,horn],[.442,1.979,.204,.002,ivory]]);
}

// The ear cups have a rolled edge, a darker inner lining and a pale base.
function leaf(m,s,x,y,f,spread,h,back,w,c,lining,tip,pointed=false) {
  const shape = [
    [0,.48,.54,c],[.33,.96,.46,c],[.64,pointed ? .59 : 1,.32,c],[.88,pointed ? .24 : .59,.22,tip],[1,.055,.05,tip],
  ];
  function path(rows,offset) {
    m.tube(rows.map(([t,a,b,color]) =>
      [s*(x+spread*t),y+t*h,f-back*t+w*offset*(1-t*.65),a*w,b*w,color,ear(s)]),10,true);
  }
  path(shape,0);
  path([[.08,.22,.21,cream],[.34,.625,.19,lining],[.59,pointed ? .4 : .66,.16,lining],[.88,.05,.03,tip]],.434);
}

function tuft(m,s,x,y,f,r,h,tint,joint,lean=0) {
  m.tube([[s*x,y,f,r,r,tint,joint],[s*(x+.02),y+h*.61,f+lean*.7,r*.56,r*.67,tint,joint],
    [s*(x+.03),y+h,f+lean,.001,.002,tint,joint]],5);
}

function deer(m,stag) {
  const h=stag ? .07 : 0, f=stag ? .03 : 0;
  for (const s of [-1,1]) {
    if (stag) antler(m,s);
    leaf(m,s,.065,1.306+h,.659+f,stag ? .207 : .153,stag ? .11 : .217,.058,.068,
      stag ? 0x804d2d : 0xba7549,0xc79475,0x58402c);
    eye(m,s,1.243+h,.802+f,.025,0xe5bc91,0x844724);
    m.tube([[s*.087,1.264+h,.761+f,.004,.004,0x3e291b,2],
      [s*.091,1.277+h,.806+f,.009,.009,0x50321e,2],
      [s*.073,1.251+h,.841+f,.003,.004,0x523526,2]],6);
    mouth(m,s,1.092+h,.863+f,.13,.025);
    if (stag) {
      for (let j=0; j<5; j++) tuft(m,s,.054+.008*j,.777+.076*j,.493+.013*j,.038,-.131,0x543322,1,.01);
    }
  }
  muzzle(m,0,1.135+h,.978+f,.056,.043,.038);
  m.tube([[0,.894,-.539,.062,.047,0x704323,3],
    [0,.835,-.598,.054,.041,0x91542e,3],[0,stag ? .695 : .78,-.639,.018,.012,cream,3]],9,true);
}

function wolf(m) {
  for (const s of [-1,1]) {
    leaf(m,s,.086,1.082,.681,.046,.183,.042,.076,0x5c554c,0xb38b75,0x302d28,true);
    eye(m,s,1.019,.88,.023,0x463c32,0xdd9232);
    for (let j=0; j<3; j++) {
      tuft(m,s,.131,.995-j*.041,.763-j*.024,.047,-.128,0xc9bea8,2,-.11);
      tuft(m,s,.156,.927-j*.06,.473-j*.018,.042,-.148,0xab9d87,1,-.101);
    }
    mouth(m,s,.866,.904,.16,.026);
  }
  muzzle(m,0,.937,1.055,.065,.044,.043);
  m.tube([[0,.876,-.523,.077,.068,0x514c46,3],[0,.804,-.689,.095,.089,0x72695f,3],
    [0,.676,-.824,.103,.119,0x867f70,3],[0,.484,-.921,.099,.12,0x797469,3],
    [0,.376,-1.035,.073,.079,0x403b33,3],[0,.34,-1.159,.006,.014,0x312f2c,3]],10,true);
}

function bear(m) {
  for (const s of [-1,1]) {
    m.oval(s*.158,1.033,.69,.085,.092,.057,0x503321,ear(s),10);
    m.oval(s*.171,1.037,.726,.055,.056,.024,0x271815,ear(s),10);
    eye(m,s,.92,.929,.028,0x774f33,0x94552c);
    mouth(m,s,.709,.949,.16,.03);
  }
  muzzle(m,0,.831,1.104,.097,.063,.039);
  m.oval(0,.68,-.65,.083,.086,.084,0x44291b,3);
}

function boar(m) {
  for (const s of [-1,1]) {
    leaf(m,s,.124,.817,.662,.137,.185,.054,.091,0x544032,0x977260,0x312722,true);
    eye(m,s,.706,.861,.022,0x956947,0x844926);
    mouth(m,s,.468,.99,.16,.006);
    m.tube([[.104*s,.474,.994,.025,.025,0xd3b69a,2],[.137*s,.481,1.031,.02,.02,cream,2],
      [.16*s,.527,1.049,.016,.016,cream,2],[.154*s,.598,1.067,.002,.003,0xfff7dc,2]],8);
    for(let i=0;i<17;i++) {
      const t=i/16;
      tuft(m,s,.012,.923+.079*Math.sin(t*Math.PI),-.16+.664*t,.024,.047+.012*Math.sin(12*t),0x312924,0,-.064);
    }
  }
  m.oval(0,.54,1.145,.096,.094,.046,0x402b27,2,12);
  for (const s of [-1,1]) m.oval(s*.044,.549,1.184,.018,.025,.009,0x1d1413,2);
  m.tube([[0,.799,-.541,.024,.021,0x473326,3],[0,.734,-.642,.017,.017,0x4a392e,3],
    [0,.553,-.678,.013,.012,0x4b392f,3],[0,.465,-.704,.032,.031,0x2a211e,3],
    [0,.382,-.741,.007,.006,0x312725,3]],7,true);
}

function hare(m,rabbit=false) {
  for (const s of [-1,1]) {
    if (rabbit) leaf(m,s,.114,1.164,.653,.077,.372,.16,.111,0x8c7967,0xf2bcaf,0x827362);
    else leaf(m,s,.092,1.154,.658,.115,.542,.238,.095,0xac8254,0xe0a490,0x372a22);
    eye(m,s,1.048,.855,rabbit ? .064 : .057,rabbit ? 0xead8bf : 0xe8c59c,0x924e26);
    m.oval(s*.059,.918,1.029,.073,.061,.069,cream,2);
    for (let i=0;i<3;i++) {
      m.tube([[s*.083,.927,1.077,.003,.003,cream,2],
        [s*.192,.908+.022*i,1.084,.002,.002,cream,2],
        [s*.279,.875+.05*i,1.054,.001,.001,cream,2]],4);
    }
  }
  m.oval(0,.961,1.083,.044,.028,.024,0x5b3931,2);
  if (rabbit) m.oval(0,.651,-.733,.161,.165,.168,[0xfffbf4,0xf6f0e2,0xd3c9b9],3,10);
  else m.oval(0,.625,-.731,.138,.152,.159,[cream,cream,0x584233],3,10);
}

export const features = { roe:m=>deer(m,false), stag:m=>deer(m,true), wolf, bear, boar, hare, rabbit:m=>hare(m,true) };
