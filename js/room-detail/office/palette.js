// Timber, upholstery, identity colour, powder coat. Shared by the floor's
// joinery, the waiting area, acoustic panels and the workstation accessories.
const schemes = [
  [0xc59a6a,0x236065,0xe29b42,0x39464b],
  [0x966147,0x374963,0x8db8b1,0x31343d],
  [0xdab989,0x5c6650,0xb86440,0x373c34],
  [0xb98967,0x743f4e,0xd4ae71,0x39343b],
  [0xa57952,0x335675,0x66b2b6,0x2d3b49],
];

export function palette(plan) {
  const [wood,cloth,accent,metal]=schemes[((plan.rows?.seed||plan.id)>>>0)%schemes.length];
  return {wood,cloth,accent,metal};
}
