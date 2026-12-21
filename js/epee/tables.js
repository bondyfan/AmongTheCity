const oak=0xd4a775, bone=0xfff4dd, taupe=0x9f8584, bronze=0x8a603c;
const pi=Math.PI;
export function plant({drum,rod,oval,solid},x,y,z,s,pot=true) {
  if(pot) {
    solid(x,z,.301*s,.301*s,.27*s,y);
    drum(x,y+.135*s,z,.34*s,.27*s,.34*s,0xeee7d9);
    drum(x,y+.274*s,z,.31*s,.012,.31*s,0x41362b);
    y+=.27*s;
  }
  for(let i=0;i<11;i++) {
    const t=i*2.4, r=s*(.11+.015*i), h=s*(.61-.04*i);
    const a=x+r*Math.sin(t), b=z+r*Math.cos(t);
    rod([x,y,z],[a,y+h*.81,b],s*.009,0x657032);
    oval(a,y+h,b,s*.115,s*.35,s*.042,[0x647537,0x415c32,0x809243,0x315a29][i%4],.04,[.22+i*.119,t,0,'YXZ']);
  }
}

export function shade({drum,oval},x,y,z,d) {
  oval(x,y,z,d,d*.88,d,0xf6e7d6,.13);
  drum(x,y-d*.21,z,d*.92,d*.47,d*.92,0xfff1de,.11);
  drum(x,y-d*.45,z,d*.84,.018,d*.84,0xffe9bd,2.1);
  drum(x,y+d*.46,z,d*.21,d*.18,d*.21,0xeee2d0,.09);
  drum(x,(y+2.7)/2,z,.009,2.7-y,.009,0x5d5044);
}

export function cup({drum,oval},x,y,z) {
  drum(x,y+.007,z,.162,.014,.162,bone);
  drum(x,y+.052,z,.10,.079,.10,0xfffbef);
  drum(x,y+.093,z,.086,.004,.086,0x9f6138);
  oval(x,y+.096,z,.049,.004,.061,0xffdead);
  oval(x+.055,y+.06,z,.05,.043,.018,bone);
}
export function table(k,x,z,y,out=false) {
  const {box,drum,solid}=k;
  const steel=out?0x393435:0x493733;
  drum(x,y+.025,z,.48,.035,.48,steel);
  drum(x,y+.37,z,.075,.70,.075,steel);
  box(x,y+.71,z,.74,.044,.71,out?0xcebc9c:bone);
  solid(x,z,.71,.67,.74,y);
  cup(k,x+.14,y+.734,z+.13);
  if(!out) {
    drum(x-.17,y+.79,z-.18,.106,.12,.106,bone,1.12);
    drum(x-.17,y+.857,z-.18,.11,.015,.11,bronze);
    drum(x-.17,y+.746,z-.18,.11,.018,.11,bronze);
    for(const i of [-1,1])drum(x-.17+i*.056,y+.836,z-.18,.008,.18,.008,bronze);
    drum(x-.17,y+.926,z-.18,.12,.011,.014,bronze);
  }
}

// Chair faces local +Z. Turn the back rail around the cushion in short chords.
export function chair(k,seats,x,z,y,r,out=false) {
  const {box,rod,drum,solid}=k,c=Math.cos(r),s=Math.sin(r);
  const at=(u,h,v)=>[x+c*u+s*v,y+h,z+c*v-s*u];
  const col=out?0x51483c:oak;
  for(const a of [-1,1])for(const b of [-1,1])
    rod(at(a*.21,0,b*.208),at(a*.174,b<0 ? .747 : .43,b*.172),out ? .028 : .038,col);
  if(out) {
    for(let i=0;i<5;i++) {
      box(...at(0,.45,.08*(i-2)),.42,.022,.069,col,0,r);
      box(...at(0,.52+i*.066,-.19),.435,.046,.023,col,0,r);
    }
  } else {
    drum(x,y+.426,z,.46,.046,.436,col,0,r);
    drum(x,y+.46,z,.456,.064,.43,bone,0,r);
    for(let i=0;i<9;i++){
      const a=(i-4)*.305;
      box(...at(.259*Math.sin(a),.778,-.234*Math.cos(a)),.088,.075,.037,col,0,r-a,1);
    }
  }
  solid(x,z,.414,.404,.78,y,r);
  if(seats) seats.push({x,z,y,r});
}

export function salon(k,seats) {
  const {box,drum,oval,solid,arch}=k, plaster=0xfff2d9;
  box(6.6,-.015,-5.96,12.5,.049,11.44,0xd4c0aa,0,0,2);
  box(6.62,2.707,-5.85,12.46,.06,11.62,0xf4ebda);
  for(const x of [.46,12.81]){
    box(x,1.34,-5.9,.12,2.7,11.2,plaster);
    box(x,.08,-5.9,.146,.15,11.2,0xa4846d);
    box(x,2.58,-5.9,.175,.038,11.2,0xffe1ae,1.22);
  }
  // Timber lattice ceiling above the front tables.
  for(let i=0;i<55;i++)box(.63+i*.22,2.641,-2.36,.052,.061,3.54,0x967555);
  for(let i=0;i<16;i++)box(6.54,2.626,-.69-i*.224,12,.037,.036,0x926f49);
  // Two planted, recessed bays over the channel-stitched banquette.
  box(10.27,1.34,-4.59,5.08,2.7,.14,0xf5e4ce);
  solid(10.27,-4.49,5.08,.32,2.7);
  for(const x of [9.05,11.53]) {
    arch(x,-4.42,2.25,1.41,1.066,2.695,.22,plaster);
    for(const i of [-1,0,1])plant(k,x+i*.62,1.055,-4.165,.8,false);
  }
  for(const x of [7.825,10.29,12.755]){
    box(x,1.345,-4.42,.237,2.69,.22,plaster);
    drum(x,1.6,-4.255,.097,.241,.097,0xa69985);
    for(const i of [-1,1])drum(x,1.6+i*.122,-4.255,.088,.012,.088,0xffe7c7,1.8);
  }
  box(10.26,.236,-3.91,4.92,.427,.79,oak,0,0,1);
  box(10.26,.47,-3.91,4.92,.109,.78,taupe);
  box(10.26,.795,-4.21,4.93,.55,.31,taupe);
  for(let i=0;i<31;i++) {
    const x=7.878+i*.159;
    drum(x,.80,-4.06,.162,.55,.138,i%2?taupe:0xa68c88);
  }
  solid(10.26,-3.92,4.92,.81,1.08);
  for(const x of [8.52,10.25,11.98]) {
    table(k,x,-3.122,0);
    chair(k,seats,x,-2.37,0,pi+.095*Math.sin(x*3));
    shade(k,x,2.21,-3.16,.228);
  }
  // Window tables and a pair of low upholstered lounge chairs.
  for(const x of [3.51,9.97]) {
    table(k,x,-1.11,0);
    for(const s of [-1,1])chair(k,seats,x+s*.73,-1.11,0,-s*1.52);
  }
  for(const z of [-1.57,-3.37]) {
    drum(1.16,.25,z,.83,.31,.8,0xb39374);
    oval(1.16,.42,z,.88,.18,.82,bone);
    for(let i=-4;i<=4;i++)oval(1.16-.37*Math.cos(i*.32),.635,z+.37*Math.sin(i*.32),.184,.64,.24,bone,0,[0,i*.32,.15]);
    solid(1.16,z,.82,.83,.9);
  }
  drum(1.54,.244,-2.46,.19,.46,.19,oak);
  drum(1.54,.499,-2.46,.67,.055,.67,oak,0,0,1);
  solid(1.54,-2.46,.6,.6,.54);
  cup(k,1.55,.529,-2.45);
  plant(k,12.24,.01,-1.02,1.6);
  plant(k,7.89,.01,-5.04,1.35);
  plant(k,.96,.01,-.77,1.32);
  for(const x of [5.47,7.25])shade(k,x,2.3,-1.42,.275);
  // Back room with a lit, half-round display and ceramics.
  for(const x of [2.91,10.095]){
    box(x,1.344,-11.53,4.73,2.69,.108,0x5c4235,0,0,1);
    solid(x,-11.36,3.34,.4,2.7);
    arch(x,-11.42,3.32,1.06,1.47,2.69,.1,0x54382f);
    box(x,1.48,-11.468,3.32,2.07,.03,0xffdea6,.83);
    for(let i=-2;i<=2;i++)box(x+i*.53,1.48,-11.315,.04,1.97,.25,0x452a24);
    for(const y of [.89,1.39,1.89]){
      box(x,y,-11.31,3.34,.044,.3,0x49312b);
      for(let j=-2;j<=2;j++){
        oval(x+(j-.49)*.53,y+.16,-11.29,.21,.27,.19,j%2?0xa88662:0x643a2d);
        drum(x+(j-.49)*.53,y+.27,-11.29,.09,.16,.09,0x936b4a);
      }
    }
    table(k,x,-9.88,0);
    for(const i of [-1,1])chair(k,seats,x+i*.71,-9.88,0,-1.48*i);
    shade(k,x,2.09,-9.88,.286);
  }
  arch(6.45,-11.55,2.1,1.74,.81,2.7,.21,plaster);
}
