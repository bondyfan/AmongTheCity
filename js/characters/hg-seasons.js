import { mix32, strHash } from './cast.js';
import { SLOT } from './skeletonmap.js';
import { fittedSummer, summerPattern } from './hg-summer.js';

// Shell, contrasting weave, trousers, lining. Separate colour families keep
// dark trousers and light details distinct at the distant atlas resolution.
const summer = [
  [0xf6e7c9,0x35475e,0x7d99af,0xe27949],
  [0x32877f,0xf3dcbd,0xe5d6b7,0xfaf0d4],
  [0xdb6846,0xffd294,0x394358,0xffeed0],
  [0x486f9a,0xdbe7f3,0xe1d0b4,0xf3c057],
  [0xf1c04d,0x865725,0x345975,0xfcf1dc],
  [0xad435b,0xf3b5ae,0xe3c7b9,0xf5dfca],
  [0x416449,0xabb18b,0xb1845a,0xf8e4bf],
  [0xcfafdb,0x694e77,0x565e88,0xf1ecff],
  [0x273c5c,0xf7ecda,0xacb9c9,0xe35456],
  [0xa5c7bd,0x245d61,0x3e555a,0xf4deaf],
  [0x953644,0xf5dcd5,0x58423d,0xf7a645],
  [0xf2cec1,0x954052,0x9b7664,0xfff0d7],
  [0xaecceb,0xeaf0ea,0x354565,0xc44f41],
  [0xede8df,0x466555,0x3f5949,0xc68a44],
  [0xa07751,0xf3ddad,0x344055,0x552d33],
  [0x494063,0xedc4a4,0xc8bcb5,0xffb172],
];
const winter = [
  [0x283450,0xabbfd1,0x38435b,0xc06c39],
  [0xb09572,0x4c3025,0x343038,0xa43f3d],
  [0x37534a,0xb2ae89,0x333e4b,0xc68d4a],
  [0x8e3546,0xedc6b7,0x39313c,0xe8cda2],
  [0x515e72,0xd4e1e3,0x39354b,0x90404b],
  [0xd6c5ac,0x7e543d,0x4e5057,0x5b3933],
  [0xb85c37,0xf3d79a,0x313a49,0x354150],
  [0x4a364b,0xbba3ad,0x242434,0xd5a3a2],
  [0x2a6672,0xa3cfcd,0x424654,0xe6a66f],
  [0x484248,0x99837a,0x252835,0xc8a389],
  [0x9f6570,0xeed6c4,0x493a41,0x523349],
  [0x40516a,0x8097ad,0x292d34,0xe3cdb3],
  [0x737550,0xe0c698,0x453636,0x723638],
  [0xc99542,0x5e412e,0x30363c,0x5c2e36],
  [0x694835,0xead8be,0x35465b,0xb96639],
  [0x774f6b,0xa9a4bb,0x38344a,0xe3cab0],
  [0x324a40,0x8ea99c,0x503b35,0xe5bb86],
  [0xb43b32,0xf2dfc1,0x263040,0x263040],
];
const dresses = ['Dress','Springtime'];
const business = ['Pantsuit','Open_Suit','Stock_Exchange','Summer_Lawyer','Relaxed_Dresscode'];
const woven = [0,5,0,2,9,0,8,5];
const cotton = [8,4,0,9,10,7,1,11,6,2,0];
const wool = [21,25,22,21,23,20];
const casual = [24,23,22,25,20,21];

function dye(row, palette, linear) {
  for (let i=0;i<4;i++) row.set(linear(palette[i]),16+4*i);
}

// All dimensions stay in the original rig's space. The wardrobe is picked
// once per identity and saved street variant, never on a frame or LOD switch.
export function seasonalClothes(row, av, outfit, slot, linear) {
  const id=strHash(av.id);
  const a=mix32(id,slot+0x616d6265);
  const b=mix32(id,slot+0x776f6f6c);
  const skirt=dresses.includes(outfit.source);
  const office=outfit.source==='Office_Excursion';
  const smart=business.includes(outfit.source);
  const cold=new Float32Array(row);
  const family=smart || skirt || office ? wool : casual;
  const style=family[b%family.length];
  const colours=winter[(b>>>7)%winter.length];
  cold[5]=(a>>>7)%4; // weave or lapel variation
  cold[6]=(b>>>19)%3; // folded collar, snood or scarf
  cold[8]=style;
  // Match a one-piece dress, a separate skirt or a shorts layer to the
  // correct silhouette. Do not inflate the two trouser legs into a skirt.
  cold[9]=outfit.source==='Dress' ? row[8] : skirt ? 5 : office || outfit.source==='BBQ_Barbara' ? 7 : row[9];
  cold[10]=skirt || office || (a&1) ? 1 : 0;
  cold.set(linear([0x3a2d2b,0x24232b,0x624433,0x2c323b][(b>>>21)%4]),12);
  // The sleeve ends on a plane across the HG forearm, not a cut along
  // world X. The winter coat hides the tie, freeing its atlas cell slot.
  const hand=av.rig?.slotBone?.[SLOT.handR];
  const y=hand==null ? .14 : av.rig.worldP[3*hand+1]-row[0];
  const z=hand==null ? -.13 : av.rig.worldP[3*hand+2];
  cold[15]=.62*row[3]-.48*y-.62*z;
  dye(cold,colours,linear);
  cold.hat=(b>>>24)%5<2 && !['hg_maya','hg_vera','hg_magda','hg_rose','hg_adela'].includes(av.id);
  row.winter=cold;
  // Keep the original colourway in slot zero, and retain every fitted kit.
  if (!slot) return;
  if (row.activewear) {
    fittedSummer(row.activewear.rows,av.id,slot,linear);
    return;
  }
  // Give Ela burgundy windowpane checks to distinguish the three matching suits.
  const checkedSuit=av.id==='hg_ela' && slot===5;
  const palette=summer[checkedSuit ? 10 : (a>>>9)%summer.length];
  dye(row,palette,linear);
  const motifs=smart ? woven : cotton;
  row[5]=checkedSuit ? 5 : motifs[(a>>>17)%motifs.length];
  if (outfit.source==='Dress') row[5]=[7,8,11,1,9][a%5];
  if (outfit.source==='Springtime') {
    row[5]=[0,1,8][a%3];
    row[27]=a%3===0 ? 2 : 0;
  }
  if (outfit.finish==='denim') row.set(linear([0x314667,0x7094ad,0x4a6780,0x9eb7c6][a%4]),24);
  summerPattern(row,av.id,outfit.source,slot,a,linear);
  // A small dye-lot shift separates otherwise identical swatches on repeats.
  for (const k of [16,17,18]) row[k]*=1-.026*slot;
}
