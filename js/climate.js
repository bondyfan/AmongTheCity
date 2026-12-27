// The clock used for fronts is real, synced time. A fast-forwarded game hour
// never makes a whole storm race past, and late joiners see the same thaw.
const TAU = 2 * Math.PI, rad = Math.PI / 180;
const months = { spring: 3, summer: 6, autumn: 9, winter: 0 };
const clamp = x => Math.max(0, Math.min(1, x));
function smooth(x) { x = clamp(x); return x * x * (3 - 2 * x); }

function lastSunday(year, month) {
  const d = new Date(Date.UTC(year, month + 1, 0, 1));
  return +d - d.getUTCDay() * 86400000;
}

function solar(date, origin, dst) {
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000;
  const b = TAU * (day - 81) / 365.24;
  const dec = 23.44 * rad * Math.sin(b);
  const eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  return {
    noon: 13 + Number(dst) - origin.lon / 15 - eq / 60,
    sl: Math.sin(origin.lat * rad), cl: Math.cos(origin.lat * rad),
    sd: Math.sin(dec), cd: Math.cos(dec),
  };
}

export function sunHeight(s, hour) {
  return s.sl * s.sd + s.cl * s.cd * Math.cos((hour - s.noon) * TAU / 24);
}

export function solarDirection(s, hour, out) {
  const h = (hour - s.noon) * TAU / 24;
  return out.set(-s.cd * Math.sin(h), sunHeight(s, hour), s.sl * s.cd * Math.cos(h) - s.cl * s.sd);
}

// Interpolate seeded weather observations. Rain uses five-minute samples,
// wind has its own shorter intervals on the same shared clock.
function front(t) {
  const i = Math.floor(t), f = smooth(t - i);
  const sample = n => (Math.imul(Math.imul(n ^ (n >>> 16), 0x45d9f3b) ^ 0x1af258, 0x27d4eb2d) >>> 0) / 4294967296;
  return sample(i) * (1 - f) + sample(i + 1) * f;
}

// Relative strength, with 1 matching the original tree animation. A front
// can settle for a minute even in clear weather. Smaller gusts ride on it,
// so they cannot bring back a loud wind on an otherwise still day.
function windStrength(ms, precipitation, fog) {
  const pressure = .72*front(ms/74000+415) + .28*front(ms/29000-137);
  const breeze = smooth((pressure-.19)/.63);
  const pulse = .85+.21*front(ms/11000+82);
  return (.018+1.23*breeze*pulse+.19*precipitation)*(1-.68*fog);
}

export const climate = {
  solar: null, snow: 0, autumn: 0, spring: 0, wet: 0, bare: false,
  rain: 0, flakes: 0, fog: 0, cloud: 0, wind: 0,
};

// Both settings tabs edit the same pair. A season pick must also dismiss
// forced snow, otherwise sampleClimate would keep overriding it with winter.
export function climateChoice(settings, key, value) {
  const season = key === 'season' ? value : settings.season;
  const weather = key === 'weather' ? value : settings.weather;
  if (weather !== 'snow') return { season, weather };
  if (key === 'season' && season !== 'winter') return { season, weather: 'auto' };
  return { season: 'winter', weather };
}

export function sampleClimate(ms, area, settings = {}, story = false) {
  const seasonal = area.czech || area.seasonal;
  const yr = new Date(ms).getUTCFullYear();
  const dst = ms >= lastSunday(yr, 2) && ms < lastSunday(yr, 9);
  let date = new Date(ms + (dst ? 2 : 1) * 3600000);
  // Keep the scripted sunset clear by default. An explicit weather choice
  // still takes effect immediately, even during the first walk in Kolín.
  const weather = story && (!settings.weather || settings.weather === 'auto') ? 'clear' : settings.weather;
  const selected = weather === 'snow' ? 'winter' : settings.season;
  if (Object.hasOwn(months, selected)) date = new Date(Date.UTC(yr, months[selected], 15));
  const month = date.getUTCMonth() + (date.getUTCDate() - 1) / 31;
  const cold = seasonal ? smooth((month > 6 ? month - 10 : 2.45 - month) / .86) : 0;
  const autumn = seasonal ? smooth((month - 8.25) / 1.3) * smooth((11 - month) / .86) : 0;
  const spring = seasonal ? smooth((month - 2.2) / .9) * smooth((5 - month) / 1.4) : 0;
  const t = ms / 300000;
  const intensity = at => smooth((front(at) - .56) / .29);
  let bank = 0, damp = 0;
  for (let i = 0; i < 6; i++) {
    const p = intensity(t - i);
    bank += p / 6;
    damp += p * (6 - i) / 21;
  }
  const auto = !['snow', 'rain', 'clear', 'fog'].includes(weather);
  const p = auto ? intensity(t) : Number(weather === 'snow' || weather === 'rain');
  const flakes = weather === 'rain' ? 0 : p * smooth((cold - .35) / .42);
  const rain = p - flakes;
  const snow = cold * (auto ? .72 + .28 * smooth(bank * 1.9) : weather === 'rain' ? .48 : 1);
  const fog = auto ? smooth((.19 - front(t * .62 + 394)) / .18) * .78 : Number(weather === 'fog');
  const wet = clamp(.43 * snow + rain + (auto ? damp * (1 - cold * .8) : 0) + .22 * fog);
  // The ground holds water after a shower, even when switching to clear
  // skies. Follow the shared weather clock, independent of active vehicles.
  const elapsed = ms - climate.soilTime;
  const target = snow >= .05 ? 0 : wet;
  const soilWet = elapsed >= 0 && climate.soilWet != null
    ? target + (climate.soilWet - target) * Math.exp(-elapsed / (target > climate.soilWet ? 9500 : 92000))
    : target;
  const summerTime = Object.hasOwn(months, selected) ? month >= 3 && month < 9.8 : dst;
  return {
    solar: seasonal && !story ? solar(date, area.origin, summerTime) : null,
    // Keep crops on the same local date as the sun, even in a scripted scene.
    cropDay: (Date.UTC(2025,date.getUTCMonth(),date.getUTCDate())-Date.UTC(2025,0,0))/86400000,
    snow, autumn, spring, bare: cold > .45, wet, rain, flakes, fog, soilWet, soilTime: ms,
    wind: windStrength(ms,p,fog),
    cloud: Math.max(fog * .75, p * .88, auto ? front(t) * .52 : 0),
  };
}
