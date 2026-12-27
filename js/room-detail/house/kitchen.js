import { dark, chrome, cream, oak, tap, tea, plant } from './objects.js';

function cooker(put,x,z,top,s,small) {
  put(x,.49,z,.55,.69,.041,s.modern ? dark : cream,'enamel');
  put(x,.428,z+.025,.485,.391,.019,dark,'satin');
  put(x,.403,z+.037,.395,.243,.012,0x21313a,'enamel');
  for (let i=0;i<4;i++) {
    put(x+(i-1.5)*.117,.759,z+.044,.052,.052,.054,dark,'spindle');
    put(x+(i-1.5)*.117,.773,z+.072,.006,.02,.005,chrome);
  }
  put(x,.64,z+.062,.483,.03,.046,chrome,'brushed');
  put(x+.094,.5,z+.091,.181,.307,.021,s.trim,'fabric');
  for (const y of [.389,.402]) put(x+.094,y,z+.104,.178,.006,.009,cream);
  put(x,top+.011,0,.548,.022,.49,dark,'enamel');
  for (const side of [-1,1]) for (const row of small ? [0] : [-1,1]) {
    const r=row*side>0 ? .153 : .196;
    put(x+.122*side,top+.025,row*.11,r,.009,r,0x767778,'round');
    put(x+.122*side,top+.032,row*.11,r-.019,.007,r-.019,0x353639,'round');
  }
  if (!s.modern) {
    put(x-.122,top+.10,small ? 0 : .11,.173,.147,.173,s.trim,'round');
    put(x-.122,top+.179,small ? 0 : .11,.182,.02,.182,chrome,'round');
    put(x-.122,top+.2,small ? 0 : .11,.043,.028,.043,dark,'round');
  }
}

function counter({put,w,d,h,s,backed,clear}) {
  const count=Math.round(w/.6), z=d/2+.012, top=h+.052;
  put(0,.068,z,w,.135,.021,0x473b32,'veneer');
  put(0,h+.026,0,w+.047,.054,d+.062,s.modern ? 0xada395 : 0xe9d5b3,'aggregate');
  const upper=backed && clear>2.19, skin=s.modern ? 'enamel' : 'veneer';
  if (upper) {
    put(0,1.23,-d/2,w,.644,.043,0x6f7369);
    for (let i=0;i<count*3;i++) for (let j=0;j<3;j++)
      put(-w/2+.1+i*.2,1.02+j*.2,-d/2+.023,.194,.194,.02,
        (s.seed+i+j)%7 ? 0xece5d2 : s.tile,'enamel');
  }
  for (let i=0;i<count;i++) {
    const x=(i+.5)*.6-w/2;
    if (upper) {
      put(x,1.826,-.17,.588,.605,.35,s.wood,'veneer');
      put(x,1.827,.014,.569,.583,.037,s.modern ? s.front : cream,skin);
      put(x,1.58,.052,.237,.019,.04,chrome,'brushed');
      if (i===count-1) put(x,1.486,-.11,.593,.077,.482,chrome,'brushed');
    }
    if (i===count-1) {
      cooker(put,x,z,top,s,count<3);
      continue;
    }
    const parts=i===1 ? 3 : 1;
    for (let j=0;j<parts;j++) {
      const cy=.136+(j+.5)*.714/parts;
      put(x,cy,z,.584,.714/parts-.012,.037,s.front,skin);
      put(x,cy+.357/parts-.065,z+.037,.245,.023,.045,chrome,'brushed');
    }
    if (!i) {
      put(x,top+.009,.035,.512,.021,.394,chrome,'brushed');
      put(x,top+.022,.035,.445,.012,.336,0x566367,'satin');
      for (const t of [-1,1]) put(x+t*.236,top+.029,.035,.023,.024,.362,chrome,'brushed');
      tap(put,x,top,-.199);
    } else if (i===1) {
      put(x,top+.015,.045,.437,.035,.305,oak,'veneer',.095);
      for (let j=0;j<4;j++) put(x-.148+j*.096,top+.078,.061+Math.sin(j)*.05,
        .094,.093,.092,j===1 ? 0xf0af42 : 0xc54325,'leaf');
    } else if (i===2) {
      put(x,top+.019,-.076,.224,.038,.224,dark,'round');
      put(x,top+.156,-.076,.178,.238,.178,cream,'round');
      put(x,top+.284,-.076,.17,.022,.17,dark,'round');
      put(x+.104,top+.173,-.076,.068,.168,.03,dark,'plastic');
      tea(put,x-.12,top,.147,s.trim);
    } else plant(put,x,top,-.071,.85);
  }
}

function fridge({put,d,h,s,clear}) {
  const z=d/2;
  for (const [low,high] of [[.055,.622],[.646,h]]) {
    put(0,(low+high)/2,z+.02,.605,high-low,.062,0xf2eee3,'plastic');
    put(-.236,low+.23,z+.078,.027,.325,.043,chrome,'brushed');
  }
  put(.072,1.22,z+.057,.206,.265,.009,cream,'paint',.055);
  for (let j=0;j<5;j++) put(.056,1.279-j*.029,z+.065,.143-.01*j,.007,.004,0x565553);
  for (const [i,col] of [s.trim,0xe6af37,0x3e768a].entries())
    put(-.093+i*.112,1.445-.04*i,z+.079,.068,.064,.03,col,'spindle');
  if (clear>h+.52 && s.seed%2) plant(put,.077,h,.04,.94);
}

export const kitchenDetails={counter,fridge};
