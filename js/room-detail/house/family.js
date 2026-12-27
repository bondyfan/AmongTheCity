import { paintIndex } from '../../households.js';

// Pick joinery and fabrics from the same five households as the street bays.
const families = [
  {wood:0x955734, front:0x9ab3a4, sofa:0x486454, linen:0xe9c78e, trim:0xc78642, tile:0xa2b9ae},
  {wood:0x6d402a, front:0xc99758, sofa:0x924939, linen:0xd9c699, trim:0x355d64, tile:0xc47856},
  {wood:0xb48651, front:0xede0c4, sofa:0x537586, linen:0xb1cfd1, trim:0xb94f34, tile:0x6d97ac},
  {wood:0x945f3b, front:0x40535a, sofa:0xa47744, linen:0x98b5b4, trim:0x315563, tile:0xa1aaaa},
  {wood:0x84563e, front:0x6b8f89, sofa:0x725264, linen:0xf2cbb1, trim:0xab5438, tile:0xad8460}
];

export function family(plan) {
  const seed=(plan.rows.seed || plan.id)>>>0;
  const n=paintIndex(seed,0);
  return {...families[n],seed,modern:plan.nova || plan.typ==='functional' || n===3};
}
