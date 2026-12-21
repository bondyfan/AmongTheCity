// One periodic patch in the existing roof atlas. A raised roll fits into
// the channel of the next tile, so the rolls must align across all courses.
import { roofIndex } from './typologycells.js';

const COLS = 14, ROWS = 9;
export function paintPantiles(ctx, size, random) {
  const img = ctx.createImageData(size, size);
  const bell = (x, w) => Math.exp(-x*x / (w*w));
  for (let x = 0; x < size; ++x) {
    const u = (x + .5) * COLS / size, column = Math.floor(u);
    const s = u - column;
    const crest = bell(s - .32, .20);
    const flute = .79 + .29 * crest - .22 * bell(s - .68, .14) - .19 * bell(s - .95, .045);
    for (let y = 0; y < size; ++y) {
      // Canvas y runs downhill. The exposed lip dips a little in the channel.
      const v = (y + .5) * ROWS / size + .032 * crest + .051 * random(910 + column);
      const row = Math.floor(v), tile = column + COLS * (row % ROWS);
      const t = v - row;
      const lap = 1 - .60 * bell(t, .062) - .13 * bell(t, .21)
        + .18 * bell(t - .924, .040) - .35 * bell(1-t, .026);
      const kiln = random(tile + 150);
      const grit = random(2000 + x + size * y) - .5;
      const value = (161 + kiln * 74 + 27 * grit) * flute * lap;
      const i = 4 * (y * size + x);
      img.data[i] = value;
      img.data[i+1] = value * (.88 + .19 * random(tile + 400));
      img.data[i+2] = value * (.82 + .26 * random(tile + 700));
      img.data[i+3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Make the rolled profile respond to the scene lights in the common
// Lambert material. Ultra still adds its fine grain and damp streaks.
// Fade the two axes separately as the camera skims the roof.
export const clayMap = /* glsl */ `
  if (ri == ${roofIndex('pantile')} && lod < 4.9 && rn.y > .05) {
    vec2 count = vec2(${COLS}., ${ROWS}.);
    vec2 course = t * count;
    vec2 pixel = (abs(gx)+abs(gy)) * count / inner;
    vec2 visible = (1.-smoothstep(vec2(.12),vec2(.55),pixel)) * (1.-snowRoof);
    float roll = sin(6.283185 * (course.x - .32));
    float lip = 1.-smoothstep(.0,.16,fract(course.y));
    vec3 along = vec3(hd.x,0.,hd.y);
    claySlope = along*(.46*roll*visible.x) + cross(along,rn)*((.055-.46*lip)*visible.y);

    // Repaired areas are usually several courses high. Snap the repairs
    // to tile edges and vary firing colour independently of surface wear.
    float repair = smoothstep(.34,.68,roofWeather(floor(course)*vec2(.073,.14)));
    float wear = roofWeather(course * vec2(.112,.041));
    float change = 1.-smoothstep(3.2,4.9,lod);
    vec3 firing = mix(vec3(.72,.76,.82),vec3(1.07,1.05,.96),repair);
    tx.rgb *= mix(vec3(1.),firing * (.80+.41*wear) * (1.-.19*uWeather.y),change);
    glaze = change * (1.-snowRoof) * (.13 + .28*repair + .68*uWeather.y);
  }
`;

// Scale the diffuse light already attenuated by shadow maps and sunset.
// Glancing reflections are stronger on new and wet clay.
export const clayLight = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    if (glaze > .001) {
      vec3 halfRay = normalize(normalize(vViewPosition) + directionalLights[0].direction);
      float shine = pow(max(dot(halfRay,normal),0.), 18. + 24.*uWeather.y);
      reflectedLight.directDiffuse *= 1. + glaze * shine * vec3(1.,1.45,1.8);
    }
  #endif
`;
