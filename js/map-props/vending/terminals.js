import { payment } from './cabinet.js';

const dark = 0x202c34, shadow = 0x111921, steel = 0x89959c, ivory = 0xd7d8c8;

// Sloping lid folded down at the front. The top faces up and towards the user.
function visor({ tri, quad, block }, w, b, d, solar) {
  const l = -w/2, r = w/2;
  block(0, b, 0, w, .044, 2*d, dark);
  const front = b+.044, back = b+.122;
  quad([l,front,d], [r,front,d], [r,back,-d], [l,back,-d], solar ? 0x28455d : steel);
  quad([r,front,-d], [l,front,-d], [l,back,-d], [r,back,-d], dark);
  tri([r,front,d], [r,front,-d], [r,back,-d], dark);
  tri([l,front,d], [l,back,-d], [l,front,-d], dark);
}

function printer({ block, face }, u, b, v, w) {
  block(u, b, v+.012, w, .106, .052, dark);
  face(u, b+.02, v+.051, w-.034, .059, shadow);
  block(u, b-.013, v+.042, w+.012, .023, .087, steel);
  face(u, b+.042, v+.065, .088, .011, 0xb9ae8b);
}

function display({ face, glass }, u, b, v, w, height, ink) {
  face(u, b, v+.016, w, height, 0x173644);
  face(u-w*.15, b+height*.68, v+.032, w*.53, height*.14, ivory);
  for (let i = -1; i <= 1; i++)
    face(u+w*.29*i, b+height*.17, v+.032, w*.214, height*.25, i===1 ? ink : 0x58808a);
  glass(u, b, v+.048, w, height);
}

export function meter(m, color, solar) {
  const { block, face } = m;
  block(0, .09, 0, .296, .655, .244, dark);
  block(0, .16, .127, .22, .516, .035, 0x47535d);
  block(0, .745, -.032, .388, .816, .28, color);
  block(0, .745, .14, .318, .816, .064, 0x46525b);
  printer(m, 0, .819, .172, .244);
  payment(m, .042, 1.089, .172, false);
  for (let j = 0; j < 3; j++) face(-.101, 1.093+j*.069, .191, .052, .044,
    [0xc65342, 0xb1b5b3, 0x53a86f][j]);
  display(m, 0, 1.319, .172, .274, .157, 0x69ac82);
  block(0, 1.561, 0, .388, .276, .346, 0x215598);
  // A cut-out P, readable even from the far side of the street.
  for (const z of [-.192,.192]) {
    const sign = Math.sign(z);
    for (const [u,b,w,t] of [[-.052,1.598,.047,.201],[.012,1.761,.085,.038],
      [.012,1.681,.085,.037],[.056,1.696,.036,.091]]) {
      const points = [[u-w/2,b,z], [u+w/2,b,z], [u+w/2,b+t,z], [u-w/2,b+t,z]];
      m.quad(...(sign < 0 ? points.reverse() : points), ivory);
    }
  }
  visor(m, .436, 1.837, .221, solar);
}

// A broader, high-visibility ticket terminal. Only public transport machines
// get the bus pictogram. Other ticket / payment kiosks have a plain fascia.
export function terminal(m, kind, color) {
  const { block, face } = m;
  block(0, .09, 0, .45, .559, .32, dark);
  block(0, .649, -.049, .592, 1.04, .36, color);
  block(0, .649, .167, .496, .842, .084, 0x394550);
  block(0, 1.491, .171, .496, .198, .092, color);
  if (kind === 'tickets') {
    face(0, 1.531, .233, .181, .12, dark);
    face(0, 1.579, .248, .139, .051, 0x91aab1);
    for (const u of [-.058,.058]) {
      face(u, 1.509, .233, .031, .022, dark);
      face(u, 1.545, .248, .025, .017, ivory);
    }
  }
  display(m, -.034, 1.16, .209, .366, .272, color);
  for (let j = 0; j < 4; j++) face(.195, 1.176+j*.066, .228, .045, .038, ivory);
  payment(m, .126, .92, .209, false);
  for (let j = 0; j < 3; j++) {
    face(-.105, .929+j*.06, .23, .216, .038, steel);
    face(-.03, .929+j*.06, .245, .066, .038, j===0 ? 0x66a680 : color);
  }
  printer(m, -.054, .724, .209, .296);
  visor(m, .622, 1.689, .265, false);
}

export function bags({ block, face, quad }, color) {
  block(0, 0, -.048, .058, 1.328, .058, steel);
  block(0, .927, .046, .312, .388, .131, color);
  block(0, 1.315, .028, .339, .035, .21, dark);
  face(0, .974, .128, .226, .061, shadow);
  quad([-.069,.891,.172], [.071,.874,.157], [.083,1.014,.144], [-.082,1.014,.144], 0xaaa477);
  // Paw print above the pull slot.
  quad([-.052,1.097,.13], [.052,1.097,.13], [.025,1.16,.13], [-.025,1.16,.13], ivory);
  for (const i of [-1.5,-.5,.5,1.5]) face(i*.041, 1.196-Math.abs(i)*.026, .13, .029, .042, ivory);
}
