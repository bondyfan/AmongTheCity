// Local east/south offsets shared by furniture, seated guests and footways.
export const terraces = [
  [2,15],[6.3,12.9],[10.5,10.9],[14.5,9.1],
  [23.9,6.1],[28.1,4.8],[29,-28],[31,-23],[32.5,-18],[-13.8,32],
];
export const cafeYaw = Math.atan2(.36,.932);
export const tableOffset = .84, chairOffset = .81, seatHeight = .46;

export function cafeSeats() {
  const seats=[], dx=Math.sin(cafeYaw), dz=Math.cos(cafeYaw);
  for (const [i,[cx,cz]] of terraces.entries()) {
    for (const s of [-1,1]) {
      // Leave some tables available and a few patrons dining alone.
      if ((i*2+s+1)%7===0) continue;
      for (const t of [-1,1]) {
        if (t===1 && (i+s)%4===0) continue;
        seats.push({cx,cz, x:cx+dz*tableOffset*s+dx*chairOffset*t,
          z:cz-dx*tableOffset*s+dz*chairOffset*t, yaw:cafeYaw+(t<0?Math.PI:0)});
      }
    }
  }
  return seats;
}
