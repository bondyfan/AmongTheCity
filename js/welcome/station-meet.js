// East station car park. Follow the service road south from the terminal,
// then east along the aisle. The organizer is ahead on the passenger side.
export const STATION_HOST = {x:136, z:-72.2};
export const STATION_DROPOFF = {x:132, z:-75.65};

// The generated second row overlaps the service road. Leave its entrance,
// the driving aisle and the group beside the passenger door clear.
export function reservedBay({x,z}) {
  const dx=x-STATION_DROPOFF.x, dz=z-STATION_DROPOFF.z;
  return dx>=-25 && dx<49 && dz>-4.5 && dz<10 ||
    dx>=-25 && dx<-18 && dz>-11 && dz<=-4.5;
}
