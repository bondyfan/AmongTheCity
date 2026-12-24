import { OAK, WEAVE, QUILT, FLORAL, TILE, LIT, GLASS, METAL, LINEN, ART, MIRROR } from './materials.js';

export const wall=0xeeeae0, wood=0x74332a, frame=0x302a2b, gold=0xcf9d59;
const cream=0xfff4da, steel=0xb3b4ba;

export function lamp({box,put,light},u,y,v) {
  box(u,y-.04,v,.39,.066,.39,0x92724b,METAL);
  put('ball',u,y-.08,v,.37,.11,.37,0xffe6bb,LIT);
  light(u,y,v,.84,.27,.25);
}

export function tree({put,rod,random},u,y,v,size=1) {
  put('pot',u,y+.145*size,v,.34*size,.29*size,.34*size,0xdbc69e,TILE);
  rod(u,y+.17*size,v,u,y+1.4*size,v,.036*size,0x56352a,OAK);
  const palette=[0x92a441,0x598632,0x285730,0x306e42];
  for(let i=0;i<10;i++) {
    const a=2.4*i,r=(.17+random()*.168)*size;
    const h=y+(.73+.083*i)*size, dx=Math.cos(a)*r,dz=Math.sin(a)*r;
    rod(u,h-.226*size,v,u+dx,h,v+dz,.018*size,0x594321);
    for(let j=0;j<7;j++) {
      const t=a+j*2.15,f=.54+j*.086;
      const x=u+dx*f+.07*size*Math.cos(t),z=v+dz*f+.07*size*Math.sin(t);
      put('leaf',x,h+(f-1)*.39*size,z,.215*size,.043*size,.105*size,
        palette[(i+j)%4],0,[random(),-t,random()-.74]);
    }
  }
}

export function ivy({box,put,random},u,y,v,dir=1) {
  for(const a of [-1,1]) for(let i=-3;i<=3;i++) {
    const o=i*.076;
    box(u,y+o,v+o*a,.026,.016,.78,frame,OAK,[a*Math.PI/4,0,0]);
  }
  put('pot',u+dir*.076,y-.097,v,.21,.21,.21,0xba8350);
  for(const s of [-1,1]) {
    for(let i=0;i<23;i++) {
      const a=i/22,dz=s*(.247*Math.sin(a*1.95)+.049*(i%2));
      put('leaf',u+dir*(.161+.079*random()),y+.19-.53*a*a-.05*(i%2),v+dz,
        .054,.139,.096,i%2?0x668c29:0x2b531a,0,[s*(a+1.53),0,.41]);
    }
  }
}

export function picture({box},u,y,v,w,side=1) {
  box(u,y,v,w,.67*w,.04,0x574335,OAK);
  box(u,y,v+.027*side,w-.05,.67*w-.05,.02,wall);
  box(u,y,v+.042*side,w-.17,.67*w-.17,.018,cream,ART);
}

// Recessed, opaque glazing follows the openings modelled on the outer shell.
export function windowX({box,rod,sun},u,y,v,tint) {
  box(u-.044,y,v,.07,1.66,1.78,frame,OAK);
  box(u-.088,y,v,.035,1.5,1.61,0xc0e2fa,GLASS);
  for(const dz of [-.49,.33]) box(u-.12,y,v+dz,.052,1.54,.043,frame,OAK);
  box(u-.12,y+.32,v,.053,.048,1.63,frame,OAK);
  box(u-.145,y-.79,v,.27,.06,1.9,cream);
  box(u-.09,y-1.174,v,.16,.53,1.29,0xdfdace,METAL);
  for(let i=-10;i<=10;i++) box(u-.176,y-1.18,v+i*.058,.028,.48,.027,cream);
  rod(u-.235,y+.982,v-1.18,u-.235,y+.982,v+1.18,.032,gold,METAL);
  for(const s of [-1,1]) for(let i=0;i<9;i++) {
    const z=v+s*(.703+.046*i), a=s*(i-4)*.013;
    box(u-.23-.028*(i%2),y+.019,z,.062,1.91-.015*(i%2),.065,
      i<2?0xe9d9cf:tint,LINEN,[a,0,0]);
    rod(u-.235,y+.956,z,u-.235,y+1.01,z,.026,gold,METAL);
  }
  sun(u,y,v,.04,.74);
}

export function windowZ({box,sun},x,y,z,sign=1) {
  box(x,y,z,1.84,1.55,.058,frame,OAK);
  box(x,y,z+sign*.044,1.71,1.42,.041,0xc2e1f7,GLASS);
  for(const dx of [-.38,.38]) box(x+dx,y,z+sign*.079,.05,1.46,.06,frame,OAK);
  box(x,y+.22,z+sign*.08,1.76,.053,.05,frame,OAK);
  box(x,y-.72,z+sign*.087,1.89,.056,.22,cream);
  sun(x,y,z,.79,.05);
}

export function bed(b,x,y,z,tint,quilt,w=1.84,across=false) {
  // The headboard faces the gallery rail in the interior bays, the stairs
  // in the two gable bays. Use the same transform for mattress and collider.
  const part=(kind,u,h,v,width,height,depth,col,finish,rotation)=>{
    if (across) b.put(kind,x+v,y+h,z+u,depth,height,width,col,finish,rotation);
    else b.put(kind,x+u,y+h,z+v,width,height,depth,col,finish,rotation);
  };
  const linen=across?FLORAL:QUILT;
  part('box',0,.56,.102,w+.32,1.09,.135,tint,LINEN);
  part('box',0,.17,1.15,w+.07,.29,2.1,wood,OAK);
  part('cushion',0,.39,1.15,w+.14,.26,2.17,cream,LINEN);
  for(const s of [-1,1]) {
    const u=s*w*.25;
    part('cushion',u,.61,.49,w*.447,.225,.565,quilt,linen,[.12,s*.057,s*.025]);
    part('cushion',u,.56,1.51,w*.51,.17,1.58,quilt,linen,[0,s*.012,0]);
    part('cushion',u,.625,.96,w*.5,.087,.19,0xbfccdc,LINEN);
  }
  if(across)b.obstacle(x+1.14,z,2.18,w+.07,y,y+.66);
  else b.obstacle(x,z+1.14,w+.07,2.18,y,y+.66);
}

export function bedside(b,x,y,z) {
  b.box(x,y+.21,z,.384,.42,.454,wood,OAK);
  b.put('rod',x,y+.443,z,.166,.045,.166,gold,METAL);
  b.put('rod',x,y+.581,z,.039,.266,.039,gold,METAL);
  b.put('pot',x,y+.772,z,.275,.211,.275,0xffd294,LIT,[Math.PI,0,0]);
  b.light(x,y+.772,z,.97);
}

export function desk({box,obstacle},u,v,y,screen=true) {
  box(u,y+.71,v,1.58,.075,.55,wood,OAK);
  for(const s of [-1,1])box(u+s*.735,y+.35,v,.07,.7,.53,wood,OAK);
  box(u+.48,y+.32,v,.54,.62,.49,0x552f22,OAK);
  box(u+.48,y+.54,v-.26,.32,.022,.035,gold,METAL);
  obstacle(u,v,1.58,.54,y,y+.75);
  if(!screen)return;
  box(u-.17,y+.79,v,.57,.07,.33,frame);
  box(u-.17,y+1.068,v,.74,.54,.48,0x27232a);
  box(u-.17,y+1.08,v-.243,.65,.453,.022,0x45535b,MIRROR);
  box(u+.13,y+.831,v-.261,.018,.009,.009,0xc22b26,LIT);
}

export function sitting(b,r) {
  const {box,put,obstacle,rod,light}=b;
  const f=r.id===1 || r.id===4 ? WEAVE : LINEN;
  for(let i=0;i<3;i++) {
    const u=2.6+i*.88;
    put('cushion',u,.283,.71,1,.48,1.18,r.fabric,f);
    put('cushion',u,.776,.31,1.06,.87,.49,r.fabric,f,[-.14,0,0]);
  }
  for(const u of [2.26,4.85])put('cushion',u,.48,.78,.28,.63,1.24,r.fabric,f);
  put('cushion',2.57,.32,1.5,1.04,.55,.91,r.fabric,f);
  put('cushion',2.27,.68,1.46,.42,.99,1.08,r.fabric,f,[0,0,.15]);
  obstacle(3.55,.58,2.83,1.08,0,1.03);
  obstacle(2.56,1.52,.88,.84,0,.8);
  const x=3.78,v=1.84;
  box(x,.49,v,1.13,.052,.59,0xba8450,OAK);
  box(x,.521,v,1.008,.02,.49,0xcfa780,r.id%2?TILE:MIRROR);
  for(const d of [-.2,.2]) {
    rod(x-.45,.131,v+d,x+.45,.131,v+d,.03,gold,OAK);
    for(const s of [-.45,.45])rod(x+s,.026,v+d,x+s,.48,v+d,.046,gold,OAK);
  }
  obstacle(x,v,1.1,.56,0,.54);
  picture(b,3.54,2.17,.102,1.46);
  ivy(b,2.1,1.82,1.5);
  put('ball',4.69,2.22,.114,.38,.28,.195,0xffdb9c,LIT);
  light(4.69,2.22,.21);
  tree(b,5.044,0,.57,.928);
  desk(b,2.34,r.span-.48,0,r.id!==2);
}

// Tiled shower corner and pedestal sink in the entrance vestibule.
export function bath(b,u,y,v) {
  const {box,put,rod,obstacle}=b;
  box(u+1.02,y+.008,v+1.26,1.94,.014,2.36,0xe3ddd0,TILE);
  box(u+1.017,y+1.27,v+.071,1.94,2.54,.035,0xe7d1b3,TILE);
  box(u+.084,y+1.27,v+1.26,.036,2.54,2.38,0xe7d1b3,TILE);
  box(u+1.99,y+1.27,v+1.26,.032,2.54,2.38,0xe7d1b3,TILE);
  box(u+.56,y+.09,v+.58,.91,.16,.91,cream,TILE);
  for(const h of [.21,2.09]) {
    rod(u+.11,y+h,v+1.02,u+1.01,y+h,v+1.02,.04,steel,METAL);
    rod(u+1.01,y+h,v+.12,u+1.01,y+h,v+1.02,.04,steel,METAL);
  }
  for(const [a,d] of [[.12,1],[1,.12],[1,1]])rod(u+a,y+.14,v+d,u+a,y+2.09,v+d,.041,steel,METAL);
  const chrome=0x777e87;
  for(const a of [1.01,1.78]) {
    rod(u+.083,y+a,v+.62,u+.181,y+a,v+.62,.062,chrome,METAL);
  }
  rod(u+.18,y+1.01,v+.62,u+.18,y+1.87,v+.62,.032,chrome,METAL);
  rod(u+.18,y+1.01,v+.503,u+.18,y+1.01,v+.732,.061,steel,METAL);
  rod(u+.18,y+1.87,v+.62,u+.406,y+1.904,v+.62,.044,steel,METAL);
  rod(u+.546,y+.171,v+.56,u+.546,y+.179,v+.56,.089,chrome,METAL);
  for(const t of [.22,.326])box(u+t,y+1.345,v+.161,.079,.206,.083,t<.3?0x719579:0x9caab5);
  box(u+.28,y+1.226,v+.172,.378,.037,.164,steel,METAL);
  box(u+.765,y+1.149,v+1.044,.034,.226,.069,chrome,METAL);
  put('ball',u+.43,y+1.9,v+.62,.17,.047,.17,steel,METAL);
  obstacle(u+.55,v+.56,.94,.94,y,y+2.11);
  box(u+1.55,y+.615,v+.213,.46,.51,.22,cream);
  box(u+1.55,y+.873,v+.213,.48,.034,.24,0xf5ebdf);
  box(u+1.55,y+.898,v+.213,.072,.013,.046,chrome,METAL);
  put('pot',u+1.55,y+.241,v+.49,.431,.41,.573,cream);
  put('ball',u+1.55,y+.46,v+.49,.456,.083,.614,0xfdfdfc);
  obstacle(u+1.55,v+.48,.48,.72,y,y+.74);
  put('pot',u+.288,y+.4,v+1.83,.21,.8,.25,cream);
  put('ball',u+.328,y+.808,v+1.83,.49,.21,.68,0xffffff);
  put('ball',u+.362,y+.895,v+1.83,.321,.071,.51,0xc3c6c7,MIRROR);
  box(u+.129,y+1.56,v+1.83,.058,.834,.775,0xfdfdfc);
  box(u+.163,y+1.56,v+1.83,.025,.78,.72,steel,MIRROR);
  box(u+.174,y+2.037,v+1.83,.086,.057,.59,0xffefdb,LIT);
  rod(u+.193,y+.861,v+1.83,u+.193,y+1.056,v+1.83,.045,steel,METAL);
  rod(u+.193,y+1.05,v+1.83,u+.331,y+1.05,v+1.83,.042,steel,METAL);
  obstacle(u+.31,v+1.83,.49,.69,y,y+.91);
  lamp(b,u+1.1,y+2.52,v+1.39);
}
