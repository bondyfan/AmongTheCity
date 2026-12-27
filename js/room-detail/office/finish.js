import { reception } from './signs.js';

const graphite=0x232b34, alloy=0xb6bab7, ivory=0xe8e5d7;
const files=[0x4d817f,0xbb6848,0x354d65,0xa69673,0x73794e];

function mug(put,x,y,z,col) {
  put(x,y+.059,z,.088,.118,.088,col,'round');
  put(x,y+.119,z,.073,.004,.073,0x503329,'round');
  put(x+.05,y+.065,z,.056,.069,.021,col,'plastic');
}

function papers(put,x,y,z,c) {
  put(x,y+.013,z,.22,.026,.29,c.accent);
  put(x+.009,y+.028,z,.197,.008,.274,ivory);
  put(x+.01,y+.034,z-.093,.146,.004,.02,c.cloth);
  put(x+.104,y+.039,z+.023,.013,.012,.144,graphite);
}

function display(put,n,w,h,z,c) {
  // A paused workstation has a dark glass face. Working screens have either
  // a split editor or a chart, framed by the actual destructible bezel.
  const off=n%7===0;
  put(0,h/2,z+.004,w-.025,h-.026,.009,off?0x19232b:0x274658,'white');
  put(w*.44,.008,z+.007,.012,.005,.005,off?0xd89a4e:0x62e3be,'white');
  if (off) return;
  const line=(x,y,b,a,col)=>put(x,y,z+.011,b,a,.005,col,'white');
  line(0,h-.033,w-.034,.02,0x70919d);
  line(-w*.339,h*.449,w*.217,h*.69,0x192b3b);
  for (let i=0;i<5;i++) {
    const k=(n>>2*i)&3;
    if (n%2) {
      const width=.126+k*.046;
      line(width/2-.092,.24-i*.043,width,.014,[0x9ec9d8,0xf7cb84,0x8db6bc,0xc0e2e8][k]);
    } else {
      const height=.049+k*.046;
      line(-.061+i*.068,.048+height/2,.045,height,i===3?c.accent:0x8abbb4);
    }
  }
}

function writingDesk(put,w,h,c,n) {
  put(0,h+.006,0,w+.006,.019,.693,c.wood,'veneer');
  put(0,h+.024,.154,.431,.024,.153,graphite,'plastic');
  for (let i=0;i<4;i++) put(-.026,h+.037,.103+i*.032,.338,.004,.013,0x70747a);
  put(.332,h+.022,.148,.156,.008,.201,c.metal);
  put(.333,h+.047,.143,.062,.047,.108,0x909a96,'leaf');
  put(0,h+.023,-.163,.223,.014,.14,c.metal);
  if (n%3!==0) mug(put,-.345,h+.016,.119,n%2?c.accent:ivory);
  if (n%4===1 || n%3===0) papers(put,-.425,h+.016,-.126,c);
  if (n%2 && w>1.3) {
    // Suspended three-drawer pedestal behind the trestle.
    const x=w/2-.302;
    put(x,-.273,0,.323,.542,.58,c.metal);
    for(let i=0;i<3;i++) {
      const y=-.094-i*.175;
      put(x,y,.294,.311,.163,.027,ivory);
      put(x,y+.034,.315,.143,.016,.018,alloy,'brushed');
    }
  }
}

function meeting(put,w,h,d,c,n) {
  put(0,h+.004,0,w+.016,.022,d+.016,c.wood,'veneer');
  put(0,h+.02,0,.29,.012,.106,c.metal);
  if (d>.94) {
    const x=w*.295;
    put(x,h+.027,-.241,.356,.023,.24,graphite);
    put(x,h+.14,-.121,.35,.209,.017,graphite,'plastic',-.21);
    put(x,h+.14,-.133,.329,.181,.009,0x78a4ad,'white',-.21);
    papers(put,-x,h+.016,d/2-.21,c);
    mug(put,.134,h+.016,d/2-.115,c.accent);
  } else {
    put(0,h+.058,.18,.245,.09,.245,ivory,'round');
    for(let i=0;i<4;i++) put(.066*Math.cos(i*1.57),h+.12,.18+.066*Math.sin(i*1.57),
      .086,.082,.086,i%2?0xa94432:0x899f48,'leaf');
    mug(put,-.49,h+.016,.195,c.accent);
  }
  mug(put,-w*.31,h+.016,-d*.29,n%2?ivory:c.cloth);
}

function kitchen(put,w,h,d,c) {
  put(0,h+.01,0,w+.036,.055,d+.043,0xc5c3b9,'aggregate');
  for (let i=-1;i<=1;i++) {
    put(i*.523,h/2,d/2+.011,.505,h-.045,.028,c.cloth);
    put(i*.523,h-.12,d/2+.047,.229,.026,.027,alloy,'brushed');
  }
  put(0,h+.343,-.32,w,.64,.035,0x91a69f);
  put(0,h+.97,-.171,w,.57,.327,c.wood,'veneer');
  put(0,h+.686,-.052,w-.09,.024,.044,0xffe6be,'diffuser');
  for(const x of [-.4,0,.4]) put(x,h+.97,0,.014,.564,.023,c.metal);
  put(-.368,h+.043,0,.545,.021,.38,alloy,'brushed');
  put(-.368,h+.055,0,.46,.01,.309,0x4e6367);
  put(-.368,h+.188,-.237,.035,.3,.035,alloy,'round');
  put(-.368,h+.336,-.164,.036,.035,.184,alloy,'brushed');
  put(.498,h+.217,-.068,.357,.362,.334,graphite,'plastic');
  put(.498,h+.312,.118,.336,.135,.077,0x848582,'brushed');
  put(.498,h+.152,.12,.315,.196,.059,0x151d22);
  put(.492,h+.274,.173,.088,.038,.047,c.metal);
  mug(put,.481,h+.056,.188,ivory);
  mug(put,.145,h+.04,.097,c.accent);
}

function storage(put,b,w,h,d,c,n) {
  if (b.propType==='shelf') {
    for(let i=0;i<4;i++) {
      const y=.094+i*.411;
      put(0,y,d/2,w+.024,.037,.089,c.wood,'veneer');
      for(let j=0;j<5;j++) {
        const x=(j-2)*.185, k=(n+i*2+j)%5;
        if(!k && i===3) continue;
        put(x,y+.182,d/2+.01,.169,.328,.04,files[k]);
        put(x,y+.228,d/2+.034,.122,.11,.015,ivory);
        put(x,y+.097,d/2+.04,.044,.026,.017,graphite);
      }
    }
  } else if (b.propType==='cabinet') {
    for(const dir of [-1,1]) {
      put(dir*w*.25,h/2,d/2+.006,w*.5-.024,h-.024,.029,c.wood,'veneer');
      put(dir*.057,h*.65,d/2+.038,.022,.175,.038,alloy,'brushed');
    }
    if (n%4) papers(put,-.18,h,0,c);
  } else if (b.propType==='printer') {
    put(0,h+.01,0,w-.048,.033,d-.047,graphite);
    put(0,h*.53,d/2,w-.066,.142,.019,graphite);
    put(0,h*.42,d/2+.071,.288,.027,.175,ivory);
    put(.154,h*.85,d/2,.13,.051,.035,0x43878f,'white');
  } else if (b.propType==='server') {
    for(let i=0;i<12;i++) {
      put(0,.154+i*.145,d/2,w-.059,.117,.02,0x151820);
      put(-.23,.154+i*.145,d/2+.014,.044,.026,.014,i%4?0x5da88d:c.accent,'white');
    }
  } else if (b.propType==='fridge') {
    put(0,h/2,d/2,w-.008,h-.02,.02,alloy,'brushed');
    put(0,.62,d/2+.014,w,.023,.01,graphite);
    put(-.213,1.08,d/2+.044,.035,.498,.054,c.metal);
    put(.089,1.37,d/2+.027,.142,.149,.01,0xecc173);
  }
}

export function dress(items,b,c,floor) {
  const w=b.hx*2, d=b.hz*2, h=b.hy*2, n=b.office.variant;
  const cs=Math.cos(b.yaw), sn=Math.sin(b.yaw);
  const put=(x,y,z,width,height,depth,col,style='enamel',pitch=0)=>{
    items.push({x:b.x+cs*x+sn*z,y:b.y-b.hy+y,z:b.z-sn*x+cs*z,
      hx:width/2,hy:height/2,hz:depth/2,col,style,yaw:b.yaw,pitch});
  };
  if (b.bot-floor<.025 && b.propType!=='leg' || ['desk','table','reception'].includes(b.propType)) {
    const size=b.propType==='base'?.73:0;
    put(0,floor-b.bot+.013,0,size||w+.2,.003,size||d+.21,0x282017,'contact');
  }
  switch(b.propType) {
    case 'desk': case 'reception': return writingDesk(put,w,h,c,n);
    case 'monitor': return display(put,n,w,h,d/2,c);
    case 'table': return meeting(put,w,h,d,c,n);
    case 'counter': return kitchen(put,w,h,d,c);
    case 'base':
      for(const s of [-1,1]) {
        put(.12*s,.059,0,.28,.036,.041,c.metal);
        put(0,.059,.12*s,.041,.036,.28,c.metal);
        put(.234*s,.028,0,.067,.065,.063,graphite,'leaf');
        put(0,.028,.234*s,.067,.065,.063,graphite,'leaf');
      }
      break;
    case 'chair': case 'bench':
      put(0,h+.009,0,w+.014,.065,d+.019,b.col,'fabric');
      if (b.propType==='chair' && b.office.role!=='meeting') for(const s of [-1,1]) {
        put(s*.236,.147,.029,.026,.219,.034,c.metal);
        put(s*.236,.26,.011,.062,.037,.207,graphite,'plastic');
      }
      break;
    case 'backrest':
      put(0,h/2,-.024,w+.025,h+.025,d+.032,b.col,'fabric');
      break;
    case 'fascia':
      put(0,h+.012,0,w+.084,.052,.255,c.wood,'veneer');
      for(let i=0;i<12;i++) put((i-5.5)*w/12,h/2,-.041,.051,h,.037,c.wood,'veneer');
      reception((x,y,z,...args)=>put(-x,h*.705+y,-.087-z,...args),Math.min(w-.09,1.15),0,c);
      break;
    case 'plant':
      put(0,h-.01,0,w+.051,.058,d+.051,0x836454,'round');
      put(0,h+.019,0,.303,.009,.303,0x48362c,'round');
      for(let j=0;j<8;j++) {
        const a=j*2.39, l=.43+((n>>j)%5)*.064;
        put(.13*Math.cos(a),h+l*.45,.13*Math.sin(a),.154,l,.19,
          [0x365735,0x58713f,0x68834c][j%3],'leaf',.39*Math.sin(a));
      }
      break;
    case 'directory': case 'whiteboard': {
      const board=b.propType==='whiteboard';
      for(const s of [-1,1]) put(0,h/2+s*h/2,0,w+.064,.035,d+.063,alloy,'brushed');
      for(let i=0;i<4;i++) {
        const x=w*(i-1.5)*.22;
        put(x,h*.79,d/2+.012,w*.203,.068,.025,board?c.cloth:c.accent);
        for(let j=0;j<2+(i+n)%2;j++) {
          put(x,h*.62-j*.153,d/2+.013,w*.149,.106,.019,board?[0xe7be61,0xb6d5bf,0xe49987][(i+j)%3]:ivory);
          put(x,h*.633-j*.153,d/2+.026,w*.082,.011,.012,c.metal);
        }
      }
      break;
    }
    case 'fireext':
      put(0,h+.041,0,.056,.103,.071,graphite);
      put(.037,h+.09,0,.158,.024,.042,c.metal);
      put(0,.33,.09,.147,.164,.018,ivory);
      break;
    default: storage(put,b,w,h,d,c,n);
  }
}
