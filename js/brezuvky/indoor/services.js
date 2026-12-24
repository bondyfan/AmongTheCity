import { BRASS,STONE,TILE,WOOD,black,ivory,walnut,gold,half } from './studio.js';

// The lower service passage connects two shuttered bays and the laundry.
function shutter({box,rod,block},x,z,sign) {
  for(let i=0;i<9;i++)box(x,.182+i*.278,z,2.72,.265,.089,0x7c7774,BRASS);
  block(x,z,2.72,.089,2.52);
  box(x,.83,z+.079*sign,.64,.129,.082,black);
  for(const u of [x-1.397,x+1.397]) {
    rod(u,.1,z+.114*sign,u,2.714,z+.114*sign,.092,black);
    rod(u,2.714,z+.114*sign,u,2.714,z+4.864*sign,.088,black);
  }
}

export function services(k) {
  const {box,solid,block,rod,cyl,lamp,label}=k;
  for(const [a,b] of [[-.26,-3.18],[-5.08,-6.56]])
    solid(-1.36,1.51,(a+b)/2,.144,3.02,a-b,ivory);
  box(-1.36,2.69,-4.13,.14,.67,1.92,ivory);
  label('GARÁŽ  1',-1.28,2.66,-4.13,1.47,.31,half);
  for(const [a,b] of [[-5.15,-.5],[1.16,1.77]])
    solid((a+b)/2,1.51,-6.56,b-a,3.02,.148,ivory);
  box(.33,2.69,-6.56,1.68,.67,.15,ivory);
  label('PRÁDELNA',.33,2.66,-6.47,1.46,.31);
  solid(1.79,1.51,-8.71,.14,3.02,4.35,ivory);
  box(-3.26,.012,-3.4,3.69,.019,6.17,0x535960,STONE);
  for(const x of [-4.62,-1.92])box(x,.024,-3.44,.076,.01,5.51,0xefbc61);
  shutter(k,-3.69,-.287,-1);
  for(let i=0;i<4;i++)cyl(-4.42,.124+i*.241,-5.76,.721,.22,.721,black);
  block(-4.42,-5.76,.74,.74,.979);
  solid(-2.723,.433,-5.951,2.035,.868,.821,0x9a3e34);
  for(let i=0;i<5;i++)box(-2.723,.16+i*.157,-5.524,1.91,.039,.037,ivory,BRASS);
  box(-2.723,.931,-5.951,2.139,.085,.888,walnut,WOOD);
  lamp(-3.25,-3.21,3.01,.39);
  box(-1.727,.012,-8.71,6.81,.018,4.123,0xbaafa1,TILE);
  for(const x of [-4.44,-3.48,-2.52]) {
    solid(x,.58,-10.212,.932,1.16,.917,ivory);
    cyl(x,.506,-9.736,.669,.096,.669,black,BRASS,half);
    cyl(x,.506,-9.68,.484,.033,.484,0x37536c,BRASS,half);
    box(x,.98,-9.74,.762,.165,.029,0x656969);
    box(x+.217,.98,-9.721,.224,.098,.014,0x71bcbe);
  }
  for(const x of [-4.78,-1.23])rod(x,.061,-7.07,x,2.252,-7.07,.041,gold);
  for(let i=0;i<4;i++) {
    const y=.18+.49*i;
    box(-3,y,-7.07,3.62,.066,.619,walnut,WOOD);
    for(let j=0;j<4;j++)for(let n=0;n<3;n++)
      box(-4.342+j*.866,y+.096+n*.118,-7.07,.723,.113,.542,j%2?0xd4e2eb:ivory);
  }
  block(-3,-7.07,3.62,.619,2.02);
  lamp(-1.51,-8.43,3.01,.46);
  lamp(.33,-5.42,3.01);
  solid(1.79,1.51,-5.923,.14,3.02,1.269,ivory);
  solid(6.14,1.51,-5.569,.153,3.02,.512,ivory);
  for(const [a,b] of [[1.79,2.712],[4.408,6.158]])
    solid((a+b)/2,1.51,-5.362,b-a,3.02,.144,ivory);
  box(3.56,2.69,-5.362,1.71,.67,.144,ivory);
  label('GARÁŽ  2',3.56,2.66,-5.279,1.45,.31);
  shutter(k,3.84,-10.751,1);
  box(3.954,.011,-8.095,4.175,.021,5.309,0x5d6164,STONE);
  for(const x of [2.609,5.117])box(x,.027,-8.103,.076,.01,4.886,0xefbc61);
  for(const x of [2.161,5.827])for(const z of [-8.821,-6.486])
    rod(x,.042,z,x,2.194,z,.062,black);
  for(const x of [2.161,5.827]) {
    block(x,-7.653,.44,2.411,2.186);
    for(let i=0;i<4;i++) {
      const y=.18+.513*i;
      box(x,y,-7.653,.433,.064,2.398,0x808694,BRASS);
      for(let j=0;j<4;j++) {
        const z=-8.467+.549*j;
        if(i%2)cyl(x,y+.197,z,.302,.338,.302,j%2?0xa5352c:0x264274);
        else box(x,y+.21,z,.36,.359,.447,0xaf8556);
      }
    }
  }
  lamp(3.87,-7.931,3.002,.426);
  k.flush('Garáže a prádelna');
}
