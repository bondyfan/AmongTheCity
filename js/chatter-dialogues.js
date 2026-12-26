// Each reply points at a complete recorded sentence. Keep its original id on
// the wire, so a client only needs the ordinary corpus to follow a new exchange.
import { BY_ID, CONVS } from './chatterlines.js';
import { climate } from './climate.js';
import { regionId } from './regions.js';

export const SPEECH = new Map(BY_ID);
for (const cv of CONVS) {
  cv.turns.forEach((turn, i) => {
    const id = cv.id + '_' + i;
    SPEECH.set(id, { ...turn, id, g: cv.g[turn.s] });
  });
}

// Different situations use the same wording, sometimes with a separate
// recording. Share one cooldown even between a solo and a dialogue.
const aliases = new Map();
const sentences = new Map();
for (const { id, text } of SPEECH.values()) {
  if (sentences.has(text)) aliases.set(id, sentences.get(text));
  else sentences.set(text, id);
}
aliases.set('weather_morning_trolejbus_ujel', 'idle_trolley_missed');
export const sentenceId = id => aliases.get(id) ?? id;

const exchanges = [
  ['player_near_dobry_den', 'player_near_muzu_pomoct', 'player_near_ohen'],
  ['player_near_dobry_den', 'player_near_nic_nekupuju', 'bump_aha_tak_nic'],
  ['player_near_znam_vas', 'player_near_nic_nekupuju'],
  ['player_near_nazdar', 'idle_payday'],
  ['player_near_nazdar', 'idle_back_hurts'],
  ['player_near_nazdar', 'idle_shoes_hurt'],
  ['weather_morning_dobre_rano_ironie', 'weather_morning_bez_kafe'],
  ['weather_morning_trolejbus_ujel', 'pardubice_machonka_prujezd'],
  ['weather_noon_obed_hlad', 'weather_noon_kratka_pauza'],
  ['phone_pivo_v_osm', 'phone_padam_na_hubu', 'bump_aha_tak_nic'],
  ['phone_pivo_v_osm', 'idle_one_beer'],
  ['phone_prines_chleba', 'idle_forgot_bread'],
  ['phone_prines_chleba', 'idle_forgot_milk'],
  ['idle_beer_price', 'pardubice_mlyny_hipsteri'],
  ['idle_late_again', 'pardubice_machonka_prujezd'],
  ['idle_dynamo_lost', 'conv_street_dynamo_zapas_2'],
  ['idle_paramo_smell', 'pardubice_paramo_smrad'],
  ['idle_rain_again', 'weather_rain_pod_destnik'],
  ['player_near_leje', 'conv_street_pocasi_predpoved_1', 'conv_street_pocasi_predpoved_2'],
  ['weather_night_kdo_tu_chodi', 'weather_night_opilec_bydliste'],
];

// A pair of adult walkers cannot be a car arguing with a pedestrian, a
// parent and child, or reliable witnesses to an event we never observed.
const scripted = new Set([
  'conv_street_mama_dite', 'conv_event_ridic_versus_chodec',
  'conv_event_bouracka_krizovatka', 'conv_event_vrtulnik_nad_nemocnici',
  'conv_event_zacpa_most', 'conv_event_sireny_v_noci',
]);
export const DIALOGUES = CONVS.filter(c => !scripted.has(c.id))
  .map(c => c.turns.map((_, i) => SPEECH.get(c.id + '_' + i)))
  .concat(exchanges.map(ids => ids.map(id => SPEECH.get(id))));

// Resolve both orders once. In particular a pair ordered f,m by seed can
// still have the man start an m,f scene without swapping the two voices.
const pairs = new Map();
for (const key of ['mm', 'ff', 'mf', 'fm']) {
  const choices = [];
  for (const turns of DIALOGUES) {
    const fits = first => turns.every((l, i) => l.g === 'a' || l.g === key[(first + i) % 2]);
    if (fits(0)) choices.push({ first: 0, turns });
    else if (fits(1)) choices.push({ first: 1, turns });
  }
  pairs.set(key, choices);
}
export const dialoguesFor = (a, b) => pairs.get((a.male ? 'm' : 'f') + (b.male ? 'm' : 'f'));

// The Czech map is measured from the main station in Pardubice. Keep the
// place-specific directions and landmarks in that area.
export const inPardubice = (p) => p.x * p.x + p.z * p.z < 12000 ** 2 && regionId() === 'cz';
const local = new Set([
  'idle_paramo_smell', 'idle_roadworks', 'idle_dynamo_lost', 'idle_pernik',
  'phone_sraz_zelena_brana', 'phone_cekej_u_samosky', 'player_near_od_grandu',
  'weather_morning_sichta_syntheska', 'weather_evening_jedno_u_brany',
  'weather_evening_dynamo_hraje', 'weather_fog_od_labe', 'horn_pardubice_normal',
  'bump_trida_miru', 'hit_phone_address', 'witness_normal_day', 'witness_rockets',
  'witness_semtin_boom', 'driver_bus_dubina', 'driver_rano_semtin',
]);

export function fitsScene(line, when, here, actor) {
  if (!here && (line.cat === 'local' || local.has(line.id))) return false;
  switch (line.id) {
    case 'conv_street_pocasi_predpoved_0': return climate.rain > .08;
    case 'conv_street_par_z_hospody_0':
    case 'conv_event_motorka_v_noci_0': return when === 'evening' || when === 'night';
    case 'driver_bus_dubina': return actor?.kind === 'bus' || actor?.kind === 'trolleybus';
    case 'driver_kuryr_baliky': return actor?.kind === 'van';
    case 'driver_naklad_brzda': return actor?.kind === 'truck' || actor?.kind === 'semi';
    case 'driver_taxi_tarif': return !!actor?.taxi;
    // A queue is not evidence of a collision or a red light. The phone
    // caller in this pool is on the pavement, never aboard a trolleybus.
    case 'hit_driver_excuse':
    case 'horn_its_red_genius':
    case 'phone_neslysim_trolejbus': return false;
  }
  switch (line.when) {
    case 'rain': return climate.rain > .1;
    case 'fog': return climate.fog > .35;
    case 'cold': return climate.snow > .25 || climate.flakes > .1;
    default: return !line.when || line.when === when;
  }
}
