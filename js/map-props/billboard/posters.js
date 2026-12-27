import { Ink } from './print.js';
import { campaigns } from '../../ads/campaigns.js';

const sheet = color => new Ink(color, [0,0,510,0,510,240,0,240]);
const ivory = 0xfff3d9, sun = 0xffbf43, navy = 0x122947;

function coffee() {
  const p = sheet(0x48212a);
  p.text(ivory,'KÁVA',24,45,245,88);
  p.rect(0xf0a867,24,151,247,56).text(0x45212a,'NA CESTU',35,165,225,28,0,2.4);
  const halo = p.disc(0xd9633b,392,120,101,108,28);
  const cup = halo.shape(ivory, 344,92, 439,92, 425,199, 361,199);
  cup.shape(0xf6c29d, 420,97, 435,97, 422,194, 409,194);
  const wrap = cup.shape(0x176659, 352,113, 415,113, 408,175, 361,175);
  const bean = wrap.disc(0xffd08f,384,144,16,22);
  bean.shape(0x693531, 389,126, 387,135, 379,148, 379,159, 376,153, 377,144, 384,134);
  halo.shape(0x38222a, 334,88, 337,77, 344,77, 347,68, 436,68, 439,77, 446,77, 449,88);
  for (const x of [365,390,415])
    halo.shape(0xffddaf, x,61, x-6,52, x-5,45, x+3,36, x+4,29, x+9,37, x+8,43, x+1,51);
  return p;
}

function orchard() {
  const grass = 0x124d38, red = 0xcb3028;
  const p = sheet(0xffe994);
  const apple = p.shape(red, 110,68, 79,56, 57,58, 39,68, 25,88, 20,113, 25,146, 41,183,
    66,211, 85,218, 112,212, 139,218, 162,208, 184,183, 199,149, 204,119, 202,95, 188,70, 165,58, 139,57);
  const light = apple.shape(0xf46334, 102,77, 73,63, 54,68, 36,86, 27,112, 33,146, 55,181, 78,193,
    114,194, 151,171, 168,142, 172,109, 162,83, 145,71);
  light.shape(ivory, 68,72, 50,87, 43,109, 43,124, 36,115, 39,91, 52,76);
  apple.shape(0x831e22, 122,202, 159,182, 183,150, 195,114, 191,151, 174,186, 152,206);
  p.shape(grass, 109,59, 98,32, 90,24, 102,21, 112,40, 114,58);
  p.shape(grass, 118,51, 123,31, 142,19, 178,14, 162,35, 145,46)
    .shape(0x8db43f, 125,45, 154,25, 143,40);
  p.text(grass,'MOŠT',227,55,254,80,.11);
  p.text(red,'ZE SADU',234,154,245,41,0,2.4);
  p.rect(grass,234,207,245,5);
  return p;
}

function mountains() {
  const p = sheet(0x9adddf);
  p.text(navy,'VLAKEM',20,29,259,59);
  p.text(navy,'NA HORY',21,100,258,37,0,2.3);
  p.disc(0xff682f,334,47,31);
  p.shape(ivory, 363,29, 377,22, 414,22, 423,17, 459,17, 478,29);
  const land = p.shape(0x2d8195, 9,177, 82,154, 174,171, 217,150, 268,157, 326,92,
    350,104, 407,39, 494,118, 501,232, 9,232);
  land.shape(ivory, 357,104, 408,45, 475,108, 431,87, 422,94, 402,73, 386,97, 382,90);
  land.shape(0xcdeff0, 284,146, 328,99, 353,117, 332,111, 321,126, 318,116);
  const ridge = land.shape(navy, 16,188, 100,169, 167,182, 236,163, 305,175, 393,128, 486,147, 493,225, 16,225);
  const railcar = ridge.shape(ivory, 35,192, 324,192, 357,205, 363,216, 35,216);
  railcar.rect(0xde3928,40,208,311,5);
  for (let i=0; i<10; i++) railcar.rect(navy,40+i*28,196,22,8);
  railcar.shape(0x224769, 324,196, 341,204, 319,204, 319,196);
  for (const [x,y,h] of [[387,160,40],[420,141,63],[455,158,51]])
    ridge.shape(0x52b998, x,y, x+12,y+h*.55, x+6,y+h*.55, x+15,y+h, x-15,y+h, x-6,y+h*.55, x-12,y+h*.55);
  return p;
}

function cinema() {
  const ink = 0x25183e, pink = 0xf55f74;
  const p = sheet(ink);
  p.text(sun,'KINO',24,37,244,99);
  p.text(ivory,'POD NEBEM',25,154,242,35,0,2);
  for (let i=0; i<15; i++) p.rect(pink,26+i*16.5,204,10,7);
  const reel = p.disc(pink,391,120,89,89,28).disc(ivory,391,120,80,80,24);
  reel.disc(ink,391,120,10);
  for (let i=0; i<5; i++) {
    const a = i * Math.PI * .4;
    reel.disc(ink,391+Math.sin(a)*48,120-Math.cos(a)*48,24,24,12);
  }
  for (const [x,y,r] of [[297,55,14],[464,28,10],[299,195,10],[473,210,14],[495,94,8]])
    p.shape(sun, x,y-r, x+3,y-3, x+r,y, x+3,y+3, x,y+r, x-3,y+3, x-r,y, x-3,y-3);
  return p;
}

function flats() {
  const teal = 0x005963, ochre = 0xda652e;
  const p = sheet(ivory);
  p.text(teal,'NOVÉ',257,40,228,60,0,2.5);
  p.text(teal,'BYTY',257,111,228,60,0,2.5);
  p.text(ochre,'U ŘEKY',260,195,221,24,0,4);
  p.disc(0xf9aa42,57,51,30);
  const front = p.shape(ochre, 20,108, 151,30, 151,191, 20,191);
  const side = p.shape(teal, 156,30, 228,78, 228,191, 156,191);
  for (let i=0; i<3; i++) {
    const y = 93 + i*34;
    front.shape(ivory, 31,y+16, 145,y-26, 145,y-7, 31,y+25);
    side.shape(0x5ca39b, 162,y-26, 222,y+2, 222,y+14, 162,y-7);
  }
  for (let i=0; i<2; i++) {
    const y = 200 + i*14;
    p.shape(teal, 20,y+6, 79,y, 157,y+6, 227,y, 227,y+5, 157,y+12, 79,y+6, 20,y+11);
  }
  return p;
}

function tyres() {
  const black = 0x191e2a, lemon = 0xffdb29;
  const p = sheet(lemon);
  p.text(black,'PNEU',22,37,230,75,.22);
  p.shape(black, 29,124, 261,124, 245,204, 13,204).text(ivory,'SERVIS',36,140,183,48,.22);
  for (let i=0; i<3; i++) {
    const x = 247+i*10;
    p.shape(0xd03822, x,200, x+16,125, x+24,125, x+8,200);
  }
  const tyre = p.disc(black,395,120,100,100,28);
  const wheel = tyre.disc(0xabb7c8,395,120,69,69,24);
  wheel.disc(black,395,120,14).disc(0xd03822,395,120,8,8,8);
  for (let i=0; i<8; i++) {
    const a = i*Math.PI/4, c = Math.cos(a), s = Math.sin(a);
    const pt = (u,v) => [395+c*u-s*v,120+s*u+c*v];
    wheel.shape(black,...pt(21,-4),...pt(55,-19),...pt(61,-12),...pt(57,12),...pt(25,6));
    tyre.shape(0x404550,...pt(77,-5),...pt(86,-23),...pt(93,-20),...pt(85,-3),...pt(93,20),...pt(86,23));
  }
  return p;
}

const designs = {coffee, orchard, mountains, cinema, flats, tyres};
export const artwork = name => designs[name]();
const cache = [];
export const POSTERS = campaigns.length;
export function poster(i) {
  return cache[i] ??= artwork(campaigns[i].billboard).plates();
}
