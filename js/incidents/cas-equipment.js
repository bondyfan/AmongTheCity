import { sides } from '../airframes/parts.js';
import { red, white, black, dark, amber, steel, alloy, lime, shell, label, registration } from './cas-parts.js';

function shutter(root,p,s,z,len,overWheel) {
  const lower=overWheel?1.271:.538, top=2.683;
  p.box(black,1.219*s,(lower+top)/2,z,.046,top-lower,len);
  for(const a of sides)p.box(steel,s*1.251,(lower+top)/2,z+a*(len/2-.022),.031,top-lower,.031);
  const stripes=[[lower,red],[1.274,white],[1.515,lime],[1.559,red],[1.906,white],
    [2.148,lime],[2.192,red],[2.431,lime],[2.625,alloy]];
  for(let i=0;i<stripes.length;i++){
    const [y,c]=stripes[i],end=stripes[i+1]?.[0]??top;
    if(end<=lower+.02)continue;
    p.box(c,s*1.246,(y+end)/2,z,.023,end-y,len-.082);
  }
  // The continuous slat seams cross all the printed colours.
  for(let y=2.625;y>lower+.054;y-=.061) {
    p.box(0x747b82,s*1.261,y,z,.009,.005,len-.086);
  }
  if(overWheel) {
    label(root,s*1.271,2.526,z,s*Math.PI/2,.779,.19,t=>t('☎ 112','#d11913',.986));
    label(root,s*1.271,2.026,z,s*Math.PI/2,1.152,.167,t=>t('CAS 20/4000/240 - S2T','#13202c',.837));
  }
  p.box(dark,s*1.266,lower+.071,z,.048,.045,len-.106);
  for(const k of [-.39,0,.39]){
    const v=z+k*len;
    p.box(black,s*1.281,lower+.103,v,.034,.103,.071);
    p.rod(alloy,.014,[1.297*s,lower+.122,v],[1.308*s,lower+.122,v]);
  }
}

function pump(p,s) {
  p.box(black,s*1.246,.899,.887,.075,.489,.933);
  p.box(steel,s*1.281,.899,.887,.024,.432,.871);
  for (const z of [.68,1.099]) {
    const ring=(r,x,w,c)=>p.rod(c,r,[s*x,.9,z],[s*(x+w),.9,z],r,16);
    ring(.138,1.293,.022,dark);
    ring(.117,1.314,.026,alloy);
    ring(.091,1.339,.012,black);
    ring(.067,1.351,.007,steel);
    for(const a of sides)p.box(alloy,s*1.337,.9+a*.104,z,.061,.041,.046);
  }
}

function roof(p,lamps) {
  p.box(steel,0,2.986,1.644,2.296,.08,4.52);
  // Nested extension ladder and a pair of clamped suction hoses.
  for (const s of sides) {
    p.box(alloy,1.173*s,3.051,1.62,.059,.127,4.646);
    p.box(alloy,.589+s*.309,3.112,1.634,.054,.127,4.593);
    p.box(steel,.589+s*.242,3.218,1.634,.049,.097,4.459);
    const x=-.526+s*.182;
    p.rod(black,.142,[x,3.155,-.539],[x,3.155,3.752],.142,14);
    for(const z of [-.566,-.221,1.208,2.851,3.639])p.rod(alloy,.155,[x,3.155,z],[x,3.155,z+.114],.155,14);
    for(const z of [.194,2.67])p.box(red,s*.582,3.027,z,.884,.091,.073);
    p.box(steel,s*.186,3.084,-.683,.051,.303,.094);
    p.box(black,s*.186,3.235,-.682,.34,.18,.087);
    lamps.box(0xdce9eb,s*.186,3.23,-.731,.281,.115,.014);
  }
  for(let i=0;i<15;i++) {
    p.rod(alloy,.022,[.28,3.111,-.484+i*.296],[.899,3.111,-.484+i*.296]);
    p.rod(alloy,.021,[.343,3.22,-.428+i*.296],[.835,3.22,-.428+i*.296]);
  }
}

export function equipment(root,p,lamps,flash) {
  shell(p,red,[[1.192,1.187,-.694,3.931,.083],[1.321,1.212,-.704,3.95,.072],
    [2.91,1.212,-.704,3.95,.072],[2.987,1.163,-.665,3.917,.064]]);
  p.box(red,0,.854,.32,2.416,.796,2.039);
  p.box(red,0,.876,3.369,2.416,.752,1.151);
  roof(p,lamps);
  for(const s of sides) {
    shutter(root,p,s,.322,1.93,false);
    shutter(root,p,s,2.077,1.525,true);
    shutter(root,p,s,3.372,1.009,false);
    pump(p,s);
    p.box(alloy,s*1.215,.46,.305,.154,.064,1.961);
    p.box(white,s*1.217,.46,3.363,.144,.082,1.075);
    p.box(red,s*1.227,2.829,1.627,.046,.263,4.557);
    label(root,s*1.255,2.825,1.627,s*Math.PI/2,3.763,.221,t=>t('HASIČSKÝ ZÁCHRANNÝ SBOR','white',.923),1024);
    for (const z of [-.45,3.694]) {
      p.box(black,s*1.26,2.847,z,.038,.113,.242);
      flash[s].box(white,s*1.284,2.847,z,.012,.07,.17);
      lamps.box(amber,s*1.277,.485,z,.026,.049,.09);
    }
    p.box(black,s*1.042,1.033,3.974,.251,.925,.058);
    for(let i=0;i<3;i++)lamps.box([0xff270d,amber,0xfe3118][i],s*1.042,.775+i*.223,4.013,.191,.165,.027);
    flash[s].box(white,s*1.047,2.822,3.97,.227,.098,.064);
    for(let j=0;j<7;j++)p.box(lime,s*.437,1.098+j*.219,3.964,.921,.102,.017,0,0,s*.389);
    p.rod(alloy,.027,[.765+s*.187,.645,4.037],[.765+s*.187,3.115,4.037]);
  }
  for(let j=0;j<9;j++)p.rod(steel,.02,[.567,.756+j*.274,4.028],[.961,.756+j*.274,4.028]);
  p.box(white,0,.483,3.913,2.437,.178,.255);
  p.box(black,-.31,.731,3.98,.594,.157,.052);
  registration(root,-.31,.731,4.016,0);
  label(root,-.105,2.764,3.967,0,1.912,.25,t=>t('HASIČI    150','white',1));
}
