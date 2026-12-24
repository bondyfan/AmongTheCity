// Motorcycles share the player's two-wheel slot. Keep them out of the
// instanced pedal cycles, including the small bicycle at index 3.
export const MX = 4;
export const YZ = {
  key: 'yz250f', name: 'Yamaha YZ250F', paint: 0x1644f4,
  frontF: .775, rearF: -.70, wheelR: .358, rearR: .34,
  frontHalf: .044, rearHalf: .061,
  pivot: [.502, .88], top: [.395, 1.09],
  fit: { seatY: 1.065, seatF: -.104, bbY: .365, crank: 0, pedalX: .202,
    gripY: 1.195, gripF: .32, gripX: .35, lean: .42, standDrop: .065, standF: .04 },
};

// On loose ground lift the hips off the saddle, keeping the boots on the
// pegs and reaching for the same bars. crank is unused on the motorcycle.
export function riderFit(b) {
  const f = b.fit ??= { ...YZ.fit };
  f.seatY = YZ.fit.seatY + .117 * b.crank;
  f.seatF = YZ.fit.seatF + .065 * b.crank;
  f.lean = YZ.fit.lean + .19 * b.crank;
  // The retargeted fist extends past the wrist in the forearm direction.
  f.gripY = YZ.fit.gripY + (b.rider?.human ? .062 : 0);
  return f;
}
