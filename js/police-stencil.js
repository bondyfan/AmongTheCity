// Stencilled block letters, including the small chest and back tapes.
// Each run is a single flush quad, in the same draw as the plate below.
const letters = {
  P:[[0,0,1.25,7],[1,5.8,5,7],[3.75,3,5,6],[1,2.8,5,4]],
  O:[[0,0,1.25,7],[1,5.8,4,7],[3.75,0,5,7],[1,0,4,1.2]],
  L:[[0,0,1.25,7],[1,0,5,1.2]],
  I:[[0,0,1.25,7]],
  C:[[0,0,1.25,7],[1,5.8,5,7],[1,0,5,1.2],[3.75,4.7,5,6],[3.75,1,5,2.3]],
  E:[[0,0,1.25,7],[1,5.8,5,7],[1,2.9,4.4,4.1],[1,0,5,1.2]],
};
export function policeTape(a, color, width, height, point) {
  let left = -17;
  for (const letter of 'POLICIE') {
    const at = (u,v) => point((u+left)*width/34,(v/7-.5)*height);
    for (const [x,y,r,t] of letters[letter]) {
      a.face(color,[at(x,y),at(r,y),at(r,t),at(x,t)]);
    }
    left += letter==='I' ? 2.5 : 6;
  }
}

export function flag(a, width, point) {
  const corner=(x,y)=>point(x*width,y*width/3);
  a.face(0xe4e3d6,[corner(0,0),corner(.5,0),corner(.5,1),corner(-.5,1)]);
  a.face(0xb22c2b,[corner(-.5,-1),corner(.5,-1),corner(.5,0),corner(0,0)]);
  a.face(0x29508a,[corner(-.5,-1),corner(0,0),corner(-.5,1)]);
}
