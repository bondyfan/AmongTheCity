import { group } from './studio.js';

// The native coffee table already has a plant, a book and a mug.
export function portions(art,stage,unit) {
  const r=unit.span/2, w=Math.min(2.32,r-1);
  const x=r-w/2-.45, z=1.83-unit.depth;
  for(const s of [-1,1]) {
    const bowl=group(stage,'Soup plate',x+(s<0 ? -.232 : .408),.461,z+.149);
    art.shadow(bowl,0,.001,0,.258,.213);
    art.batch(bowl,'Stoneware',({lathe,ring,can,dot,oval,tube})=>{
      lathe(0xfff8de,[0,0,0],[[0,0],[.062,0],[.077,.009],[.096,.04],
        [.096,.043],[.092,.043],[.074,.016],[.057,.008],[0,.008]],.45);
      ring(0x467280,[0,.04,0],.095,.002);
      can(0x802611,[0,.027,0],.084,.005);
      for(let j=0;j<12;j++) {
        const a=j*2.4, r=.014+.005*j;
        dot(j%2?0xefaa53:0x338027,[r*Math.sin(a),.031,r*Math.cos(a)],[.009,.004,.006],[0,a,0]);
      }
      oval(0xb9bab7,[.026*s,.028,0],[.016,.005,.024],[.19,-1.34*s,0],.43);
      tube(0xb9b8b1,[[.04*s,.031,0],[.091*s,.049,-.025],[.162*s,.064,-.037]],.004);
      oval(0xd0cec6,[.153*s,.063,-.036],[.009,.003,.026],[.16,-1.34*s,0],.5);
    });
  }
  return {x,z,edge:x-w*.5-.02};
}
