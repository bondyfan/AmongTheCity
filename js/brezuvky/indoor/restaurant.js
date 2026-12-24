import { WOOD,BRASS,LAMP,TILE,RUG,WINDOW,LANDSCAPE,oak,walnut,gold,black,ivory,half } from './studio.js';
import { alongX,entry } from './layout.js';
import { ivy,plant,sofa,table } from './fittings.js';

function sixPanes({box},x,z,w,red) {
  const frame=0x33231d;
  box(x,4.822,z,w,1.646,.043,0xaecbdf,WINDOW);
  for(const u of [-.5,0,.5])box(x+u*w,4.822,z+.036,.055,1.713,.072,frame,WOOD);
  for(const h of [3.993,4.54,5.097,5.645])box(x,h,z+.036,w,.057,.063,frame,WOOD);
  box(x,3.951,z+.066,w+.19,.072,.237,ivory);
  box(x,5.82,z+.124,w+.26,.035,.04,gold,BRASS);
  for(const s of [-1,1])for(let i=0;i<5;i++) {
    const u=x+s*(w/2+.033),v=z+.117+.04*(i%2);
    const c=red?(i%2?0xa6371b:0xec6632):(i%2?0x28272a:0x58453a);
    box(u-i*s*.029,4.234,v,.07,.533,.048,c,0,0,0,i*s*.028);
    box(u-i*s*.044,5.136,v,.084,1.364,.048,c,0,0,0,i*s*.033);
  }
}

// Small hanging shades, turned brass caps and coloured glass petals.
function pendant(k,x,z,y) {
  const {rod,ball,cyl,light}=k;
  rod(x,y,z,x,6.01,z,.018,black);
  cyl(x,y+.13,z,.096,.088,.096,gold,BRASS);
  ball(x,y,z,.358,.272,.358,0xffcf84,LAMP);
  for(let i=0;i<10;i++) {
    const a=2*Math.PI*i/10;
    ball(x+.159*Math.sin(a),y-.023,z+.159*Math.cos(a),.106,.151,.036,
      [0x9b451e,0x458a63,0xe89b56,0x96a6a4][i%4],BRASS,.2,a,.33);
  }
  cyl(x,y-.071,z,.354,.019,.354,walnut,BRASS);
  light(x,z,.85,.23,.36,1);
}

function kitchen(k) {
  const {box,solid,rod,cyl,lamp,label}=k;
  // Left of the bar, with a service opening at the far end of the worktop.
  solid(.837,4.59,-9.769,.134,2.88,2.166,ivory);
  for(const [a,b] of [[.85,1.4],[2.99,3.92]])solid((a+b)/2,4.59,-8.712,b-a,2.88,.13,ivory);
  box(2.194,5.736,-8.712,1.61,.578,.132,ivory);
  for(const x of [1.39,3.01])box(x,4.336,-8.704,.09,2.37,.187,walnut,WOOD);
  label('KUCHYNĚ',2.2,5.71,-8.629,1.27,.259);
  solid(1.412,4.267,-9.335,.079,2.235,1.266,oak,WOOD);
  solid(6.26,4.59,-10.045,.136,2.88,1.607,ivory);
  box(3.55,3.168,-9.773,5.38,.026,1.968,0xc0b89f,TILE);
  box(3.55,4.59,-10.792,5.38,2.87,.059,ivory,TILE);
  for(let i=0;i<5;i++) {
    const x=1.48+i*1.04;
    solid(x,3.589,-10.443,1.02,.872,.651,0xaaa79c,BRASS);
    box(x,4.056,-10.43,1.04,.087,.754,ivory,BRASS);
    box(x,3.9,-10.09,.39,.033,.054,black);
    box(x,5.419,-10.541,1.02,.655,.472,0xdfd5bd);
    box(x,5.225,-10.269,.39,.033,.067,walnut);
  }
  box(2.47,4.106,-10.43,.816,.026,.478,0x435762);
  rod(2.46,4.108,-10.712,2.46,4.448,-10.712,.038,ivory);
  rod(2.46,4.448,-10.712,2.46,4.448,-10.467,.037,ivory);
  for(const x of [4.23,4.63])for(const z of [-10.565,-10.229])
    cyl(x,4.12,z,.271,.04,.271,black,BRASS);
  cyl(4.23,4.255,-10.565,.344,.25,.344,0xbfb9b4,BRASS);
  lamp(3.213,-9.69,6.01,.36);
}

export function restaurant(k) {
  const {box,solid,label}=k;
  box(-4.38,3.169,-7.3,1.64,.028,1.808,0x226044,RUG);
  // Dark inset ceiling framed by the white plaster beams.
  box(-.006,5.999,-4.019,8.312,.064,4.766,0x2d303d);
  for(const z of [-6.43,-1.62])box(-.006,5.912,z,8.62,.213,.184,ivory);
  for(const x of [-4.25,4.24])box(x,5.912,-4.019,.18,.213,4.982,ivory);
  for(const x of [-4.1,-1.986,1.394]) {
    solid(x,4.583,-5.796,.376,2.878,.48,ivory);
    box(x,3.208,-5.796,.392,.11,.496,walnut,WOOD);
  }
  box(-1.353,5.8,-5.796,5.91,.435,.48,ivory);
  ivy(k,-3.04,5.61,-5.522,2.33);
  plant(k,-3.107,-5.728,entry,1.57);
  const west=alongX(k,-5.056,0,0,1);
  for(const z of [-5.02,-2.91,-.92])sixPanes(west,-z,0,1.48,z< -2 && z> -4);
  const south=alongX(alongX(k,0,0,-.339),0,0,0);
  for(const x of [-3.9,-1.1,1.72,4.52])sixPanes(south,-x,0,1.655,x<0);
  const booths=alongX(k,0,0,-1.31);
  for(const x of [-3.584,-.626,2.332,5.29]) {
    sofa(k,x,-.767,2.807,-1,entry,0x9c8062);
    table(k,x,-1.853,1.528,entry);
    pendant(k,x,-1.853,5.22);
  }
  for(const x of [-4.712,-2.094,1.023,3.827,6.68])
    sofa(booths,0,-x,1.977,x===6.68?1:-1,entry,0x947356);
  sofa(k,-.006,-10.278,1.331,1,entry,0x99745c);
  for(const x of [-3.91,.158,2.31])pendant(k,x,-7.44,5.669);
  plant(k,-4.621,-4.945,entry,1.64);
  kitchen(k);
  label('BAZÉN   ›',6.319,5.645,-4.644,1.406,.277,-half);
  box(6.407,5.695,-4.644,.136,.658,1.693,walnut,WOOD);
  for(const [x,z] of [[-.055,-10.711],[6.62,-6.54]]) {
    box(x,4.92,z,1.023,.792,.066,walnut,WOOD);
    box(x,4.92,z+.041,.929,.694,.029,0x889299,LANDSCAPE);
  }
  k.flush('Restaurace u západního vstupu');
}
