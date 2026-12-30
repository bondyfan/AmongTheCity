import { group } from './studio.js';

// The building at the end of the kitchen wing continues north along the
// courtyard. Mount the enclosed loggia on its east wall (x = -3.01 in
// the flat frame). Never cut or replace a streamed wall or a collision box.
export const bay = { face:-1.26, centre:-11.36, blind:-7.68, height:1.834 };
const plaster=0xb9b5a7, shade=0x8c9391, seam=0x585956;
const ivory=0xedece4, seal=0x343834, zinc=0x929e9f;

function reveal(art,parent,shut) {
  const w=2.24, h=1.78;
  art.batch(parent,'Enamel frame',({box,can,dot})=>{
    for(const s of [-1,1]) {
      const x=s*w/2, y=s*h/2;
      box(0x44433f,[x+s*.064,0,.03],[.134,h+.26,.25]);
      box(0x44433f,[0,y+s*.064,.03],[w+.08,.134,.25]);
      box(ivory,[x+s*.056,0,-.045],[.104,h+.21,.146]);
      box(ivory,[0,y+s*.056,-.045],[w,.104,.146]);
      box(seal,[x+s*.004,0,.026],[.014,h,.033]);
      box(seal,[0,y+s*.004,.026],[w,.014,.033]);
      box(0xc3c6c2,[x+s*.081,0,-.122],[.009,h+.156,.012]);
      box(0xc3c6c2,[0,y+s*.081,-.122],[w+.16,.009,.012]);
      can(zinc,[x+s*.027,.61,-.137],.014,.092);
      for (const a of [-1,1]) dot(0x57534a,[x+s*.054,.75*a,-.12],[.006,.006,.003]);
    }
    box(zinc,[0,-1.024,-.116],[w+.34,.054,.352],[.068,0,0]);
    box(0x656966,[0,-1.047,-.291],[w+.34,.045,.009]);
    box(0x424744,[0,-1.081,-.026],[w+.33,.032,.024]);
    if(!shut) return;
    box(0x312f30,[0,0,.14],[w,h,.035]);
    box(0x827766,[0,.852,.075],[w,.074,.115]);
    // The overlap is real, including along an oblique sight line.
    for(let i=0;i<35;i++) {
      const y=.804-i*.049;
      box(i%8===4 ? 0xb5b3a5 : 0xc3c1b6,[0,y,.077],[w,.059,.009],[.515,0,0]);
      box(0x767669,[0,y+.024,.092],[w,.006,.008]);
    }
    for (const x of [-.91,-.26,.26,.91]) {
      box(0xdacdb8,[x,0,.05],[.012,h,.009]);
    }
    box(0xe4e1ce,[0,-.872,.037],[w,.034,.054]);
    box(seal,[0,0,-.029],[.098,h,.074]);
    box(ivory,[0,0,-.077],[.072,h,.072]);
    box(0xcecec6,[0,.55,-.04],[w,.05,.082]);
  });
}

// Work in the wall frame, +X towards the internal corner and +Z inside.
// Matching reveals surround the two bays, with no plane across the room.
export function courtyard(art,stage,pane) {
  const wall=group(stage,'Courtyard return',bay.face,pane.y,bay.centre);
  wall.rotation.y=-Math.PI/2;
  const pitch=bay.blind-bay.centre;
  const room=group(wall,'Hockey window');
  const blind=group(wall,'Drawn blind',pitch);
  reveal(art,room,false);
  reveal(art,blind,true);

  // Fine, seeded render in a continuous coordinate system around the corner.
  const n=128, pixels=new Uint8Array(n*n*4);
  let seed=412;
  for(let i=0;i<n*n;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const c=215+Math.floor(39*seed/4294967296);
    pixels.set([c,c,c,255],i*4);
  }
  const stucco={map:art.texture(n,pixels,true),project:(uv,p)=>uv.push((p.x+p.z)*1.6,p.y*1.6)};
  const edge=-4.95-bay.centre;
  const lo=-2.56;
  art.batch(wall,'Loggia cladding',({box})=>{
    const span=(a,b,y,h,d=.2,c=plaster)=>box(c,[(a+b)/2,y,d*.5],[b-a,h,d]);
    span(lo,-1.235,0,2.01);
    span(1.235,pitch-1.235,0,2.01);
    span(pitch+1.235,edge,0,2.01);
    span(lo,edge,-1.42,.84,.21,shade);
    span(lo,edge,1.226,.46);
    span(lo,edge,-3.56,3.44,.2,plaster);
    span(lo,edge,4.73,6.55,.2,plaster);
    box(plaster,[lo+.035,1.35,.88],[.078,13.3,1.78]);
    // Return into the real panel joint. Cover the spare half-bay facing
    // the court, stopping before the original kitchen reveal.
    box(plaster,[edge-.045,0,.78],[.09,3.28,1.56]);
    box(plaster,[edge-.043,0,-.874],[.086,3.28,1.75]);
  },p=>.73+.16*Math.cos(p.y*1.9),stucco);
  art.batch(wall,'Zinc flashing and downpipe',({box,can,ring})=>{
    for(const y of [-1.824,1.42]){
      box(seam,[(lo+edge)/2,y,-.008],[edge-lo,.041,.018]);
      box(zinc,[(lo+edge)/2,y+.04,-.054],[edge-lo,.052,.154]);
      box(seam,[edge-.098,y,-.88],[.02,.04,1.76]);
    }
    for(const x of [-1.71,pitch/2,pitch+1.8]) {
      box(seam,[x,0,-.005],[.016,6.5,.015]);
      box(0xd7d1ba,[x+.012,0,-.01],[.008,6.5,.012]);
    }
    const x=edge-.23;
    can(0x737e7a,[x,.4,-.203],.073,10.6,undefined,.31);
    for(const y of [-1.35,-.84,.93,1.42]) {
      ring(0x454947,[x,y,-.203],.078,.009,[Math.PI/2,0,0]);
      box(zinc,[x,y,-.069],[.038,.033,.14]);
    }
  });
  return {room,wall};
}
