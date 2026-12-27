import { dark, chrome, cream, tap } from './objects.js';

function tub({put,w,d,h,s,b,clear,backed}) {
  const shower=b.household.variant==='shower';
  const x=w/2-.155;
  put(0,h+.016,0,w+.024,.049,d+.024,cream,'plastic');
  put(0,h+.042,0,w-.15,.027,d-.159,0x829c9c,'plastic');
  put(0,h+.056,0,w-.228,.022,d-.236,0xc0d6d3,'plastic');
  for (const sign of [-1,1]) {
    put(sign*(w/2-.039),h+.064,0,.097,.083,d,cream,'plastic');
    put(0,h+.064,sign*(d/2-.042),w,.083,.101,cream,'plastic');
  }
  put(x,h+.072,.013,.067,.012,.067,chrome,'round');
  if (backed && clear>2.065) {
    const n=shower ? 3 : 6, z=-d/2-.022;
    put(0,1.321,z-.021,w+.012,1.448,.036,0x899490);
    for (let i=0;i<n;i++) for (let j=0;j<5;j++)
      put(w*((i+.5)/n-.5),.746+j*.287,z,w/n-.006,.281,.018,j===3 ? s.tile : cream,'enamel');
  }
  if (clear>2.065) {
    put(x,1.336,-d/2+.033,.027,1.36,.027,chrome,'round');
    put(x,1.975,-d/2+.157,.029,.029,.262,chrome,'spindle');
    put(x,1.945,-d/2+.268,.166,.051,.166,chrome,'round');
    put(x,.881,-d/2+.062,.267,.05,.067,chrome,'bar');
    if (shower) for (const side of [-1,1]) {
      put(side*(w/2-.027),1.324,.015,.022,1.37,d-.079,0x87a5af,'glass');
      put(side*(w/2-.027),1.324,d/2-.032,.029,1.38,.034,chrome,'brushed');
      put(side*(w/2-.027),2.01,0,.035,.034,d,chrome,'brushed');
    }
  }
  for (let i=0;i<3;i++) {
    const x=-w/2+.153+i*.087, z=-d/2+.038;
    put(x,h+.203,z,.061,.189,.062,[s.trim,s.tile,cream][i],'round');
    put(x,h+.306,z,.042,.026,.043,dark,'round');
  }
  if (!shower) {
    put(-.312,h+.118,d/2-.008,.321,.035,.202,s.sofa,'fabric');
    put(-.312,h-.117,d/2+.053,.321,.484,.038,s.sofa,'fabric');
    put(-.312,h-.296,d/2+.078,.32,.034,.01,s.linen);
  }
}

function sink({put,s,h,w,d}) {
  put(0,h/2,.016,w+.019,h+.018,d+.031,s.front,'veneer');
  put(0,h+.047,0,w+.057,.088,d+.058,cream,'plastic');
  put(0,h+.09,.045,w-.105,.027,d-.192,0xaec6c6,'plastic');
  tap(put,0,h+.081,-d/2+.068);
  put(0,1.326,-d/2+.012,w-.012,.961,.076,s.wood,'veneer');
  put(0,1.454,-d/2+.058,w-.057,.652,.024,0x94afb5,'satin');
  put(0,1.094,-d/2+.089,w+.024,.028,.208,cream,'enamel');
  put(-.146,1.164,-d/2+.126,.078,.115,.078,s.trim,'round');
  for (let i=0;i<2;i++) put(-.166+i*.032,1.256,-d/2+.129,.014,.132,.02,i ? cream : dark);
  for (const sign of [-1,1]) put(sign*.041,.641,d/2+.045,.023,.163,.039,chrome,'brushed');
}

function washer({put,d,h,s}) {
  const front=d/2;
  for (const [i,col] of [chrome,dark,0x344458].entries()){
    const r=.42-i*.058;
    put(0,.388,front+.022+i*.016,r,r,.045,col,'spindle');
  }
  put(0,.757,front+.026,.589,.14,.037,cream,'enamel');
  put(.152,.751,front+.049,.204,.063,.02,dark);
  put(-.048,.75,front+.063,.082,.082,.052,chrome,'spindle');
  for (let i=0;i<3;i++) put(-.053,h+.046+i*.079,-.032,.384,.086,.293,i===1 ? cream : s.tile,'fabric',i*.047);
}

function toilet({put,d,h,w}) {
  put(0,.628,-d/2+.064,w,.469,.165,cream,'plastic');
  put(0,.868,-d/2+.064,.056,.02,.056,chrome,'round');
  put(0,h+.013,.079,w+.035,.068,d-.087,cream,'plastic');
  put(0,h+.059,.079,w-.048,.033,d-.164,0xc6cdc9,'plastic');
}

function coats({put,s,h,w,d}) {
  const n=w>1 ? 3 : 2;
  put(0,h/2,.01,w+.014,h+.017,d+.034,s.wood,'veneer');
  for (let i=0;i<2;i++) {
    put(0,.172+i*.248,d/2+.04,w-.029,.233,.026,s.front,'veneer');
    put(0,.243+i*.248,d/2+.064,.173,.018,.037,chrome,'brushed');
  }
  put(0,1.173,-d/2+.014,w-.067,1.37,.068,s.wood,'veneer');
  put(0,1.852,-d/2+.083,w+.016,.054,.285,s.wood,'veneer');
  for (let i=0;i<n;i++) {
    const x=w*((i+.5)/n-.5), col=[s.trim,s.sofa,dark][i];
    put(x,1.68,-d/2+.086,.042,.046,.115,chrome,'spindle');
    if (i===n-1) {
      put(x,1.354,-d/2+.129,.098,.69,.067,s.linen,'fabric');
      for (let j=0;j<3;j++) put(x,1.068+j*.028,-d/2+.166,.096,.011,.008,col);
      continue;
    }
    put(x,1.246,-d/2+.152,.273,.761,.163,col,'fabric');
    put(x,1.604,-d/2+.158,.179,.147,.165,col,'fabric');
    for (const dir of [-1,1]) put(x+dir*.134,1.308,-d/2+.171,.084,.561,.139,col,'fabric');
    put(x,1.214,-d/2+.239,.009,.686,.012,chrome,'brushed');
  }
  for (const x of [-.092,.092]) {
    put(x,1.929,-.089,.116,.102,.212,dark,'plastic');
    put(x,1.899,-.089,.118,.028,.213,s.linen,'plastic');
  }
}

export const utilityDetails={tub,shower:tub,sink,washer,toilet,coats};
