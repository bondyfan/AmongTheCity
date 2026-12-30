import { dark, chrome, cream, books, tea, plant, lamp } from './objects.js';

function picture({put,s,w,d,backed}) {
  if (!backed || w<1.38) return;
  const z=-d/2-.078;
  put(0,1.598,z,1.126,.755,.062,s.wood,'veneer');
  put(0,1.598,z+.035,1.049,.683,.016,cream);
  put(0,1.598,z+.048,.94,.577,.014,0xffffff,s.seed%2 ? 'lake' : 'print');
}

function sofa(a) {
  const {put,s,w,d,h,b}=a, n=Math.max(1,Math.round(w/.78)), col=b.col;
  const width=(w-.268)/n;
  put(0,h/2,0,w+.022,h+.01,d+.018,col,'fabric');
  put(0,h+.264,-d/2+.102,w+.018,.622,.254,col,'fabric');
  for (let i=0;i<n;i++) {
    const x=(i-(n-1)/2)*width;
    put(x,h+.029,.083,width-.014,.113,d-.149,col,'fabric');
    put(x,h+.292,-d/2+.222,width-.008,.55,.198,col,'fabric',0,-.153);
  }
  for (const sign of [-1,1]) {
    put(sign*(w/2-.066),h+.127,0,.165,.387,d+.047,col,'fabric');
    if (sign===1 || w>1.5) put(sign*(w/2-.367),h+.261,-.016,.356,.347,.148,
      sign===1 ? s.linen : s.trim,'fabric',sign*.165,-.294);
  }
  if (n>1) {
    put(-w/2+.22,h+.11,.253,.309,.032,.475,s.linen,'fabric');
    put(-w/2+.22,h-.055,d/2+.032,.309,.354,.047,s.linen,'fabric');
    for (let i=0;i<2;i++) put(-w/2+.22,h-.184+i*.032,d/2+.058,.307,.014,.012,s.trim);
    put(0,.014,.367,w+.15,.009,d+.68,s.seed%2 ? 0xb3855b : 0x87908a,'rug');
  }
  // The deep sofa has a pull-out footrest under the occupied cushion.
  if (b.footrest) {
    put(0,.113,.672,.69,.156,.43,s.wood,'veneer');
    put(0,.214,.672,.724,.077,.449,col,'fabric');
    put(0,.19,.897,.31,.012,.008,s.trim);
  }
  picture(a);
}

function bed(a) {
  const {put,s,w,d,h}=a, twin=w>1.2;
  put(0,.33,0,w+.024,.427,d+.018,s.wood,'veneer');
  put(0,.59,-d/2+.028,w+.047,.908,.111,s.wood,'veneer');
  put(0,h+.016,0,w+.018,.145,d-.089,cream,'fabric');
  put(0,h+.104,.271,w+.035,.148,d-.486,s.linen,'fabric');
  put(0,h+.174,-.321,w+.039,.073,.198,cream,'fabric',.018);
  put(0,h+.198,.712,w+.047,.063,.427,s.sofa,'fabric');
  for (let i=0;i<3;i++) put(0,h+.23,.814+i*.032,w-.008,.01,.014,s.linen);
  for (const side of twin ? [-1,1] : [0]) {
    put(side*w*.24,h+.148,-.688,twin ? .726 : .77,.173,.427,cream,'fabric',side*.086,-.14);
    put(side*w*.24,h+.182,-.508,twin ? .486 : .332,.156,.224,s.trim,'fabric',side*.09);
  }
  picture(a);
}

function storage({put,s,w,d,h,b}) {
  const z=d/2+.011, n=Math.max(2,Math.round(w/.49)), width=w/n;
  const wardrobe=b.propType==='wardrobe';
  put(0,h/2,0,w+.017,h+.014,d+.014,s.wood,'veneer');
  put(0,h+.017,0,w+.05,.044,d+.051,s.wood,'veneer');
  for (let i=0;i<n;i++) {
    const x=(i-(n-1)/2)*width, mirror=wardrobe && n>=3 && i===1;
    put(x,h/2+.036,z,width-.014,h-.108,.037,mirror ? 0xa2b4b1 : s.modern ? s.front : s.wood,
      mirror ? 'satin' : s.modern ? 'enamel' : 'veneer');
    const lock=x+(i%2 ? -1 : 1)*(width/2-.055);
    put(lock,h/2,z+.045,.023,.228,.045,chrome,'brushed');
  }
}

function night({put,s,w,h,d}) {
  put(0,h+.008,0,w+.02,.034,d+.027,s.wood,'veneer');
  for (const y of [.163,.404]) {
    put(0,y,d/2+.014,w-.026,.214,.034,s.front,'veneer');
    put(0,y,d/2+.052,.112,.023,.05,chrome,'brushed');
  }
  lamp(put,0,h+.028,-.02,s);
}

function shelf({put,s,h,w,d,clear}) {
  const z=d/2+.048, n=Math.floor(h/.345);
  put(0,h*.5,z-.04,w-.048,h-.063,.025,0x48382a,'veneer');
  for (let i=0;i<=n;i++) {
    const y=.035+i*(h-.054)/n;
    put(0,y,z,w,.034,.128,s.wood,'veneer');
    if (i===n) continue;
    const edge=(i+s.seed)%3;
    books(put,-w/2+.063,y+.019,z,edge===0 ? 6 : 10,s.seed+i);
    if (edge!==1) {
      put(.241,y+.131,z,.249,.211,.116,s.front,'enamel');
      put(.241,y+.153,z+.066,.102,.049,.016,cream);
    } else for (let j=0;j<4;j++) put(.223,y+.044+j*.047,z,.281,.041,.14,j%2 ? s.trim : cream);
  }
  for (const side of [-1,1]) put(side*(w/2-.017),h/2,z,.034,h,.136,s.wood,'veneer');
  if (clear>h+.52) plant(put,.174,h,.04,.89);
}

function media({put,s,h,w,d,b}) {
  const tv=Math.min(1.195,w-.132), z=d/2+.021;
  put(0,h+.007,0,w+.035,.039,d+.026,s.wood,'veneer');
  for (const side of [-1,1]) {
    put(side*w*.25,h*.52,z,w*.5-.026,h-.109,.041,s.modern ? s.front : s.wood,'veneer');
    put(side*.099,h*.63,z+.042,.128,.018,.032,chrome,'brushed');
    put(side*tv*.32,h+.069,0,.039,.127,.21,dark);
  }
  put(0,h+.12+tv*.281,0,tv,tv*.562,.066,dark,'plastic');
  const y=h+.121+tv*.281;
  put(0,y,.037,tv-.045,tv*.562-.047,.015,b.playing?0xffffff:0x1e2a35,b.playing?'lake':'satin');
  if (b.playing) {
    put(-tv*.368,y+tv*.18,.046,tv*.145,.047,.005,0xb51b2c,'white');
    put(-tv*.334,y+tv*.18,.05,.058,.013,.004,cream,'white');
    put(0,y-tv*.19,.047,tv-.047,.053,.005,0x16385b,'white');
    for (let i=0;i<5;i++) put((i-2)*tv*.17,y-tv*.19,.051,tv*.135,.01,.004,cream,'white');
  }
  put(.024,h+.034,.135,.186,.018,.048,dark,'plastic',.208);
}

function tabletop({put,s,h,w,d,b}) {
  const y=h+.028, type=b.household.variant;
  put(0,h-.034,0,w+.013,.092,d+.018,s.wood,'veneer');
  if (b.laptop) {
    const side=b.laptop, x=side*(w/2-.205), angle=side*Math.PI/2;
    put(x,y,.05,.373,.02,.264,chrome,'plastic',angle);
    for (let i=0;i<5;i++) put(x+(i-2)*side*.024,y+.011,.05,.317,.005,.019,dark,'paint',angle);
    put(x-.123*side,y+.124,.05,.375,.235,.018,dark,'plastic',angle,-.12);
    put(x-.111*side,y+.124,.05,.352,.207,.009,0xffffff,'officeChart',angle,-.12);
    tea(put,-x,y,-.12,s.front);
  } else if (type==='dining') {
    put(0,y-.012,0,w*.294,.009,d+.012,s.linen,'fabric');
    put(0,y+.016,0,.235,.047,.235,s.front,'round');
    for (let i=0;i<4;i++) put(.072*Math.sin(i*1.6),y+.078,.072*Math.cos(i*1.6),
      .098,.111,.098,i%2 ? 0xc8442c : 0xebbb41,'leaf');
    for (const side of [-1,1]) {
      const x=side*w*.313;
      put(x,y,0,.211,.028,.211,cream,'round');
      put(x,y+.017,0,.17,.007,.17,0xe5d6bd,'round');
      tea(put,x-.062,y,-.184,s.trim);
    }
  } else {
    put(-.132,y,.043,.341,.036,.235,s.trim,'veneer',.15);
    put(-.132,y+.021,.043,.31,.012,.215,cream,'paint',.15);
    tea(put,.228,y,.067,s.front);
    if (type==='study') {
      put(-.178,y+.038,.032,.213,.015,.013,dark,'paint',.31);
      put(.428,y+.09,-.128,.104,.18,.104,s.trim,'round');
      for (let j=0;j<4;j++) put(.395+j*.017,y+.192,-.124,.014,.16,.012,j%2 ? dark : s.linen);
      books(put,-.452,y,-.203,6,s.seed);
    }
  }
}

function chair({put,s,w,d,h}) {
  put(0,h,0,w+.018,.074,d+.011,s.sofa,'fabric');
  for (const side of [-1,1]) put(side*(w/2-.046),.661,-d/2+.032,.044,.535,.044,s.wood,'veneer');
  put(0,.829,-d/2+.032,w-.032,.178,.057,s.wood,'veneer');
}

export const livingDetails={sofa,armchair:sofa,bed,wardrobe:storage,pantry:storage,night,
  shelf,media,coffee:tabletop,dining:tabletop,study:tabletop,chair};
