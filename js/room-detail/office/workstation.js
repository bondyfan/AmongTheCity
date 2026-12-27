const graphite=0x29323b, steel=0x778387, ivory=0xede8d8;

export function display(put,n,w,h,z) {
  const off=n%7===0;
  put(0,h/2,z+.004,w-.025,h-.029,.009,off?0x15202a:0xffffff,
    off?'white':n%2?'officeWeek':'officeChart');
  put(w*.44,.008,z+.007,.012,.005,.005,off?0xd89a4e:0x62e3be,'white');
  // Rear shroud, ventilation slot, service label, VESA arm and signal lead.
  put(0,h*.48,-z,.412,.229,.042,0x394550,'plastic');
  put(0,h*.75,-z-.022,.345,.015,.006,0x101923);
  put(.115,h*.27,-z-.023,.084,.032,.006,steel);
  put(0,.122,-z-.033,.107,.116,.028,graphite,'plastic');
  put(0,.029,-z-.056,.059,.207,.052,steel,'brushed');
  put(0,-.088,-z-.027,.066,.059,.094,graphite);
  put(.061,-.024,-z-.036,.009,.202,.009,graphite,'round',-.21);
}

function succulent(put,x,y,z,c) {
  put(x,y+.045,z,.115,.09,.115,ivory,'round');
  put(x,y+.092,z,.119,.022,.119,c.accent,'round');
  put(x,y+.105,z,.106,.007,.106,0x43332a,'round');
  for(let i=0;i<7;i++){
    const a=2.4*i;
    put(x+.04*Math.cos(a),y+.138,z+.042*Math.sin(a),.045,.07+.013*(i%3),.084,
      [0x476953,0x6a8d62,0x819c67][i%3],'leaf',.77*Math.sin(a),a);
  }
}

export function desktop(put,n,w,h,c) {
  const y=h+.016;
  // Shared cable raceway under the rear edge. Grommet on the desktop.
  put(0,-.074,-.261,w-.27,.075,.137,c.metal);
  put(.174,y+.002,-.27,.063,.005,.063,graphite,'round');
  put(.175,y+.006,-.27,.032,.005,.039,0x11151c,'round');
  put(0,y+.002,.114,.464,.004,.279,n%2?c.cloth:0x4b595c);
  if(w<1.3) return;
  if(n%4===0) {
    put(.479,y+.003,.096,.088,.009,.162,graphite,'plastic',0,-.14);
    put(.479,y+.009,.096,.078,.004,.15,0x233640,'white',0,-.14);
  }
  // Narrow objects at the outer edge leave both singles and pairs of
  // displays clear. Each desk has a single personal accessory group.
  switch(n%5) {
    case 0: case 2:
      succulent(put,.524,y,-.172,c);
      break;
    case 3: {
      put(.529,y+.061,-.195,.089,.122,.089,c.cloth,'round');
      for(let i=-1;i<=1;i++) put(.528+.018*i,y+.126,-.195+i*.008,.009,.16,.009,
        [c.accent,ivory,graphite][i+1],'round',i*.11);
      put(.512,y+.012,-.027,.1,.024,.094,0xffd883);
      break;
    }
    default:
      put(.536,y+.021,-.085,.208,.042,.28,c.cloth,'veneer');
      put(.533,y+.046,-.086,.199,.011,.267,ivory);
      put(.546,y+.067,-.084,.185,.032,.256,n%2?0xb27256:c.accent,'fabric',0,.08);
      put(.583,y+.086,-.086,.014,.006,.25,graphite,'paint',0,.08);
  }
}
