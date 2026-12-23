// Every room uses the same lighting program and shadows. A new venue
// can use the default concert colours or supply its own palette.
const concert={left:[.036,.16,1],right:[1,.016,.093],beams:[0x2556ff,0x8c279d,0xff0c2e]};
export const dance={left:[.043,.31,1],right:[1,.022,.28],beams:[0x28baff,0x923adf,0xff1673]};
export const palette=p=>p.palette??concert;
