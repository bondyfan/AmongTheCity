const ink=0x20232b, white=0xfcfcfb, steel=0x939fa7, blue=0x0053a1, lime=0xb6df31;

// Slatwall with chromed hooks, price flags and individual blister packs.
export function accessories({box,print},o,side) {
  const {x,z,w,d}=o, length=side?d:w, yaw=side?-Math.PI/2:0;
  const at=(u,y,v)=>side?[x-v,y,z+u]:[x+u,y,z+v];
  const board=(u,y,v,a,b,c,color)=>box(...at(u,y,v),a,b,c,color,yaw);
  const mark=(key,u,y,v,a,b)=>print(key,...at(u,y,v),a,b,yaw);
  board(0,1.055,.019,length,2.1,.28,0xe6e7ea);
  for(let i=0;i<16;i++) board(0,.19+i*.116,.161,length,.009,.006,steel);
  const n=Math.max(2,Math.round(length/1.53)),pitch=length/n;
  for(let i=0;i<n;i++) {
    const u=-length/2+pitch*(i+.5);
    board(u,1.044,.166,.012,1.99,.016,steel);
    board(u,2.02,.185,pitch-.01,.192,.098,ink);
    mark('section'+(i+(side?2:0))%6,u,2.02,.238,Math.min(pitch-.07,1.14),.181);
  }
  const cols=Math.floor(length/.197);
  for(let i=0;i<cols;i++) for(let j=0;j<5;j++) {
    const u=length*((i+.5)/cols-.5),y=.37+.335*j;
    const k=(i*17+j*31)%43, section=(Math.floor(i*n/cols)+(side?2:0))%6;
    const type=section===0 ? k%6 : section===2 ? (j%2?0:5) : [0,2,0,1,4,3][section];
    const a=type===1?.166:.127,b=type===3?.16:.217;
    board(u,y+.12,.227,.009,.011,.133,steel);
    board(u,y+.126,.298,.117,.059,.011,k%6===1?0xce2939:0xcfcece);
    mark('price'+type,u,y+.127,.307,.106,.049);
    if(k<3) continue;
    const v=.23+(k%4)*.009;
    board(u,y-.021,v,a,b,.072,type===0||type===4?0xbb935c:0xdbdee1);
    mark('pack'+type,u,y-.021,v+.038,a,b);
  }
}

export function payBoxes({box,print},{x,z,w,d,h,reverse}) {
  if(reverse) {
    const solid=box, decal=print;
    box=(u,y,v,...args)=>solid(2*x-u,y,2*z-v,...args);
    print=(key,u,y,v,a,b,angle)=>decal(key,2*x-u,y,2*z-v,a,b,angle+Math.PI);
  }
  const dir=Math.PI/2;
  box(x,h/2,z,w,h,d,ink);
  for (let i=0;i<2;i++) {
    const p=z+(i?1:-1)*d/4,at=x+w/2;
    box(at+.01,1.205,p,.024,2.41,d/2-.025,0x26272d);
    print('pay'+i,at+.031,1.52,p-.467,.28,1.58,dir);
    const center=p+.137;
    const a=i?.73:.525, b=i?1.52:1.04;
    box(at+.072,1.08,center,.14,b,a,i?0xb9bec5:white);
    box(at+.167,1.395,center,.062,.412,.493,i?0x152846:ink);
    print('screen'+i,at+.201,1.395,center,.448,.359,dir);
    box(at+.144,1.067,center+.116,.04,.055,.139,ink);
    box(at+.189,1.065,center-.11,.103,.155,.132,0x495157);
    box(at+.243,1.115,center-.11,.008,.036,.103,0x80e0ed);
    for(let n=0;n<12;n++)
      box(at+.244,1.077-.023*Math.floor(n/3),center-.11+(n%3-1)*.032,.012,.014,.024,n===11?lime:0xb8bcb7);
    print('terminal',at+.15,.804,center,a*.9,a*.235,dir);
    if(i) {
      for (let j=-1;j<=1;j++) box(at+.154,.559,center+j*.23,.045,.081,.162,ink);
      box(at+.2,.449,center,.17,.039,.71,steel);
    }
    box(at+.055,2.155,center,.083,.167,.65,white);
    print('logo',at+.101,2.155,center,.583,.15,dir);
  }
}

export function counter({box,rod,print},{x,z,w,d,h,desks}) {
  box(x,.50,z,w-.025,.98,d-.03,white);
  box(x,.063,z,w,.094,d,0x83939b);
  box(x,.998,z,w+.036,.055,d+.041,white);
  box(x,.952,z+d/2,w,.012,.018,steel);
  const logo=Math.min(w*.61,1.76);
  print('logo',x,.546,z+d/2+.011,logo,logo*.266);
  for(let i=0;i<desks;i++){
    const u=x+w*((i+.5)/desks-.5),side=i%2?1:-1;
    const a=u+side*.12, b=u-side*.19;
    const y=h+.459+(i%2)*.054;
    box(b,h+.025,z,.21,.044,.18,ink);
    rod([b,h+.039,z],[b-side*.12,h+.239,z],.05,ink);
    rod([b-side*.12,h+.239,z],[a,y,z],.05,ink);
    box(a,y,z-.084,.582,.354,.049,ink);
    box(a,y,z-.044,.138,.136,.041,0x141820);
    for(let j=0;j<10;j++) box(a-.14+.03*j,y+.127,z-.056,.015,.018,.009,0x0c1012);
    print('panel',a,y,z-.112,.56,.317,Math.PI);
    box(u,h+.024,z-.263,.438,.038,.143,ink);
    for(let j=0;j<4;j++) box(u,h+.046,z-.215-.03*j,.402,.007,.018,0x53575c);
    box(u+.31,h+.034,z-.26,.071,.061,.109,ink);
    box(u-.18,h+.055,z+.24,.126,.078,.182,ink,[.19,0,0]);
    box(u-.18,h+.095,z+.22,.093,.017,.067,0x59bedb,[.19,0,0]);
    print('desk'+i,u,.828,z+d/2+.012,.14,.14);
  }
}

export function demo({box,print},{x,z,w,d,h}) {
  box(x,h/2,z,w,h,d,white);
  box(x,h-.087,z,w+.032,.086,d+.026,blue);
  for(let i=-1;i<=1;i++) {
    const p=z+i*.47;
    box(x,h+.027,p,.331,.056,.266,steel);
    box(x,h+.163,p,.057,.274,.146,ink,[0,0,-.22]);
    box(x-.036,h+.176,p,.024,.20,.127,i?0x429dd7:lime,[0,0,-.22]);
    print('price'+(i+2),x-w/2-.006,.741,p,.21,.098,-Math.PI/2);
  }
}

// A slim table of demo phones along the window and a double-sided island.
export function displayTable({box,print},{x,z,w,d,type}) {
  const island=type==='island',top=island?.83:.90;
  for(const a of [-1,1]) for(const b of [-1,1])
    box(x+a*(w/2-.06),top/2,z+b*(d/2-.06),.078,top,.078,ink);
  box(x,top,z,w,.087,d,white);
  if(island) {
    box(x,.42,z,w-.025,.77,d-.025,ink);
    box(x,1.08,z,.103,.43,d-.12,steel);
    for(const side of [-1,1]) {
      print('logo',x+side*.053,1.08,z,1.19,.314,side*Math.PI/2);
      for(let j=-2;j<=2;j++) {
        const u=x+side*.312,v=z+j*.397;
        box(u,.903,v,.164,.063,.20,steel);
        box(u,1.014,v,.034,.186,.121,ink,[0,0,side*.22]);
        box(u+side*.019,1.018,v,.008,.153,.102,j%2?0x4ea2e8:0xb8d04b,[0,0,side*.22]);
        print('price'+(j+2),x+side*w/2,.83,v,.14,.065,side*Math.PI/2);
      }
    }
  } else {
    for(let i=0;i<7;i++) {
      const u=x+(i-3)*.423;
      box(u,.976,z,.20,.067,.16,steel);
      box(u,1.08,z,.128,.202,.026,ink,[.34,0,0]);
      box(u,1.084,z-.015,.109,.177,.008,[0x7774db,blue,0x52af90][i%3],[.34,0,0]);
      print('price'+i%6,u,top,z-d/2-.002,.14,.063,Math.PI);
    }
  }
}

export function shelves({box,print},{x,z,w,d,row,section}) {
  const columns=Math.max(1,Math.floor(d/.57)), pitch=d/columns;
  for(const a of [-1,1]) for(const b of [-1,1])
    box(x+a*(w/2-.021),1.145,z+b*(d/2-.025),.045,2.29,.047,blue);
  for(let i=0;i<5;i++){
    const y=.2+i*.506;
    box(x,y,z,w,.055,d,0x96a2aa);
    for(const a of [-1,1]) box(x+a*w/2,y,z,.037,.075,d,0xe78732);
    if(i===4) continue;
    for(let j=0;j<columns;j++){
      const n=(j*31+row*23+i*47+section*17)%37;
      if(n<4)continue;
      const p=z-d/2+pitch*(j+.5),a=.435+.018*(n%11),b=.219+(n%8)*.026,c=pitch*(.66+(n%5)*.045);
      const kraft=[0xd5a968,0xc79962,0xc8945b,0xb98551,0xd5b282,0xb78959][n%6];
      box(x,y+.028+b/2,p,a,b,c,kraft);
      box(x,y+.028+b/2,p,a+.006,b+.006,.057,n%5?0x956435:blue);
      for(const side of [-1,1])
        print('label'+n%6,x+side*(a/2+.006),y+.11+b*.2,p+c*.2,.136,.097,side*Math.PI/2);
      if(j===columns-1) print('label'+(n+3)%6,x+.095,y+.138,p+c/2+.005,.167,.119);
    }
  }
  box(x,2.225,z+d/2,.546,.239,.045,blue);
  const key='bay'+(section*5+row);
  print(key,x,2.225,z+d/2+.026,.457,.224);
  if(d>4) {
    box(x,2.225,z-d/2,.546,.239,.045,blue);
    print(key,x,2.225,z-d/2-.026,.457,.224,Math.PI);
    for(const side of [-1,1])for(const offset of [-1,1])
      box(x+side*(w/2-.021),1.145,z+offset*d/6,.045,2.29,.047,blue);
  }
}
