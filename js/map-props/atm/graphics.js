// In eastern CZ the absolute Float32 grid can be 15.625 mm across. Keep the
// narrowest horizontal edge of each stroke above 18 mm before chunk rebasing.
const GLYPHS = {
  A: [[0,0,.31,0,.655,1,.345,1], [.69,0,1,0,.655,1,.345,1], [.24,.25,.76,.25,.76,.44,.24,.44]],
  T: [[0,.8,1,.8,1,1,0,1], [.345,0,.655,0,.655,.8,.345,.8]],
  M: [[0,0,.21,0,.21,1,0,1], [.79,0,1,0,1,1,.79,1],
    [.4,.32,.6,.32,.21,1,0,1], [.4,.32,.6,.32,1,1,.79,1]],
  K: [[0,0,.31,0,.31,1,0,1], [.11,.38,.47,.38,1,1,.63,1], [.63,0,1,0,.5,.56,.14,.56]],
  R: [[0,0,.31,0,.31,1,0,1], [.29,.81,.82,.81,.82,1,.29,1],
    [.66,.45,.97,.45,.97,.92,.66,.92], [.29,.39,.84,.39,.84,.57,.29,.57],
    [.64,0,1,0,.65,.48,.29,.48]],
};

function word(quad, text, x, y, z, width, height, ink) {
  const w = width / (text.length * 1.21 - .21);
  let u = x - width / 2;
  for (const letter of text) {
    for (const [a,b,c,d,e,f,g,h] of GLYPHS[letter]) {
      quad([u+a*w,y+b*height,z], [u+c*w,y+d*height,z],
        [u+e*w,y+f*height,z], [u+g*w,y+h*height,z], ink);
    }
    u += w * 1.21;
  }
}

export function signage(quad, face, light, accent) {
  const white = 0xf3ffff;
  word(light, 'ATM', .077, 1.733, .074, .402, .134, white);
  // A note entering a slot, also readable at street distance.
  face(-.248, 1.755, .074, .136, .026, white);
  quad([-.307,1.8,.074],[-.222,1.8,.074],[-.186,1.873,.074],[-.271,1.873,.074],accent);
  face(-.249, 1.826, .094, .044, .017, white);
}

export function display(quad, face, light) {
  const cx = -.073;
  light([cx-.194,1.238,.068],[cx+.194,1.238,.068],
    [cx+.194,1.502,.068],[cx-.194,1.502,.068],0xb8effa);
  face(cx, 1.482, .087, .387, .04, 0x1885b9);
  face(cx - .136, 1.482, .106, .081, .012, 0xddffff);
  // A card with magnetic stripe and a pair of arrows to the actual reader.
  face(cx - .043, 1.392, .087, .149, .094, 0x10385d);
  face(cx - .043, 1.415, .106, .149, .016, 0x5daac7);
  face(cx - .084, 1.377, .106, .031, .024, 0xfad570);
  for (const x of [.051, .098]) {
    const u = cx + x;
    for (const sign of [-1, 1]) {
      const v = 1.392 + sign * .041;
      const a = sign > 0 ? 1.392 : v, b = sign > 0 ? v : 1.392;
      const l = sign > 0 ? u + .033 : u, r = sign > 0 ? u : u + .033;
      quad([l,a,.087],[l+.024,a,.087],[r+.024,b,.087],[r,b,.087],0x00675b);
    }
  }
  word(quad, 'KARTA', cx, 1.256, .087, .348, .067, 0x0b3454);
}
