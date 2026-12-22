// Generate the city's handful of SFX via the ElevenLabs Sound Effects API.
//   ELEVENLABS_API_KEY=sk_... node scripts/gen-sounds.mjs
// Writes <name>.mp3 into public/assets/sounds/ (the folder js/audio.js streams
// from). Skips files that already exist unless FORCE=1, so re-running after
// adding a sound only bills the new one. Same endpoint + conventions as
// ../AmongTheWoods/scripts/gen-sounds.mjs — one API, two games.

import { writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) {
  console.error('ELEVENLABS_API_KEY is not set — nothing generated.');
  console.error('Run:   ELEVENLABS_API_KEY=sk_... node scripts/gen-sounds.mjs');
  console.error('Only missing files are billed (FORCE=1 regenerates everything);');
  console.error('the game falls back to procedural stand-ins for absent files.');
  process.exit(1);
}
const FORCE = process.env.FORCE === '1';

// public/, not the repo root: vite copies ONLY publicDir into dist, so sounds
// living outside it built fine and then 404'd in production (audio.js is
// defensive enough that nobody heard a crash — just silence).
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets', 'sounds');

// [filename, prompt, duration seconds, extraBody?] — names must match the
// sfx()/ambientStart() calls in main.js + audio.js. Keep prompts dry/close/
// no-music so they sit in the mix like the Woods set does. The engine while
// DRIVING is procedural (audio.js), and so is the helicopter rotor — only the
// start-up transients are samples, because a starter motor and a turbine
// spool are the two things synthesis makes sound like a kazoo.
//
// `extraBody` is merged into the request JSON for the one sound that needs a
// hint the others don't: the ambience must LOOP, and ElevenLabs can render it
// seamlessly (matched head/tail) if asked — which beats any crossfade we could
// bodge at runtime, since a wrap-around click in a bed that plays forever is
// the single most noticeable artefact in the whole mix.
const SOUNDS = [
  // Rain is mixed at the listener. Keep engines, wipers and traffic out
  // of these stems. Each tyre recording starts at contact, no approach.
  ['rain_street', 'Immersive stereo field recording standing outdoors on an empty city street in steady rain. Thousands of soft individual drops splattering on wet asphalt close to the microphone, a diffuse wide patter on pavement further away, a few larger bright splats. Continuous even natural rainfall only, no thunder, wind, cars, voices or music. Seamless loop.', 16, { loop: true }],
  ['rain_glass', 'Close up indoor recording of steady rain splattering against the windshield glass. Realistic rainfall ambience with little wet splats of heavier raindrops close in front. Rain only.', 11, { loop: true }],
  ['rain_roof', 'Rain on the roof of a car from inside. Relaxing field recording of a rain shower, constant soft background wash of rain with many gentle dull raindrop taps on the roof overhead, immersive stereo.', 13, { loop: true }],
  ['rain_body', 'Steady light rainfall on a sheet metal awning from underneath. Distinct little plinks and soft resonant pitter patter, relaxing natural rain ambience. Rain only.', 9, { loop: true }],
  ['puddle_light1', 'A single car tire rolling slowly through a small shallow puddle, quick soft wet slap then a short fizz of water droplets on asphalt. Starts immediately. Close isolated realistic foley, no engine sound or background.', .85],
  ['puddle_light2', 'One small splash of water kicked sideways by a rolling rubber tire on wet pavement. Instant liquid squish and light scattering of tiny spatters that die away quickly. Single close dry studio sound effect, water only.', .8],
  ['puddle_mid1', 'Car tire suddenly cuts through a puddle at street speed. One sharp water splash followed by a swishing fan of droplets spraying the wheel arch and falling on wet asphalt, quick decay. Isolated exterior close-up water foley, immediate start. No engine or traffic.', 1.15],
  ['puddle_mid2', 'Tire splash through shallow puddle, quick sudden burst of fine spraying water on pavement, soft hiss trailing off, isolated realistic sound effect.', 1.1],
  ['puddle_heavy1', 'Powerful single burst of water as a fast car tire plows through a deep puddle. Sudden loud bassy splash right at the start, an explosive wide rush of white water and scattered droplets raining back down on asphalt. Close isolated cinematic water foley only. No engine, no traffic.', 1.55],
  ['puddle_heavy2', 'Car driving through a large deep puddle at high speed, powerful prolonged splash of water, spraying into a long foamy hiss and fading away. Realistic vehicle pass by sound effect.', 1.4],
  ['paper_exchange', 'Quiet natural game foley. Jacket sleeve rises, then two palms meet at 0.95 seconds '
    + 'with a soft brush and a tiny folded paper slip crinkles twice between fingertips. Hands draw apart. '
    + 'Intimate, dry, crisp studio recording. No voice, cash register, music or ambience.', 2,
    { model_id: 'eleven_text_to_sound_v3' }],
  ['door_open',    'car door opening, quick mechanical latch click, exterior', 0.7],
  ['door_close',   'car door closing with a solid thunk', 0.8],
  ['engine_start', 'compact car engine starting, short crank then idle', 1.8],
  ['horn',         'short friendly car horn beep, city street', 0.8],

  // ---- v4: the city gets a soundtrack of its own ----
  // The bed under everything. It must be EVENTLESS: any siren, shout or door
  // slam baked into it becomes a tic that repeats every ten seconds forever,
  // and the ear finds that within a minute. Distance is the whole brief —
  // nothing in it should sound like it happened next to the player.
  ['city_ambience',
    'Continuous distant city ambience heard from a quiet street corner: a steady low hum of '
    + 'traffic rolling on asphalt several blocks away, faint indistinct murmuring voices of '
    + 'passers-by far off, one distant tram humming along its rails, soft wind moving between '
    + 'buildings. Even, calm and unchanging throughout, seamless 10 second loop with no start '
    + 'and no end, no sudden events, no nearby cars, no sirens, no horns, no music, no clear '
    + 'speech or words', 10.0, { loop: true }],
  // A car going PAST the player — the one traffic sound that is an event, so
  // the doppler is the point: approach, whoosh, recede.
  ['traffic_pass',
    'A single car passing close by at speed on a city street: approaching tyre roar swelling '
    + 'from a distance, a doppler whoosh sweeping past the microphone and a receding hiss of '
    + 'rubber on asphalt fading away, kerbside exterior perspective, dry. Single event, no '
    + 'music, no voice', 2.0],
  ['horn_far',
    'A car horn heard from a block away: two short beeps muffled and dulled by distance with a '
    + 'faint slapback off building facades, thin and far off, quiet street. Single dry event, '
    + 'no music, no voice', 1.0],
  ['horn_angry',
    'An angry driver leaning on the horn: one long aggressive blaring car horn blast with a '
    + 'hard sharp attack and a slight rasp, close and loud on a city street. Single dry event, '
    + 'no music, no voice', 1.4],
  // Covers the first ~4 s of spin-up; audio.js takes over with the procedural
  // rotor once the blades are turning, so this only has to sell the ignition.
  ['heli_start',
    'A small helicopter starting up: a whining turbine spooling up from silence with rising '
    + 'pitch while the main rotor begins to turn, slow heavy blade whooshes accelerating into '
    + 'a faster rhythmic beating, exterior close. Single dry event, no music, no voice', 4.0],
  ['siren_far',
    'A police siren several streets away: a European two-tone wailing siren rising and falling, '
    + 'thinned and reverberant with distance echoing between buildings, faint traffic hum '
    + 'underneath. No music, no voice', 4.0],

  // ---- v6: České dráhy ----
  // The rolling loop under a moving train is procedural (audio.js trainSet),
  // so these four are only the TRANSIENTS — the moments a synth cannot fake
  // because they are all attack: an air horn's valve crack, the doppler of a
  // set going past, a hall's reverb tail, a door seal. Durations follow the
  // physics rather than a house style: a horn blast is over in under two
  // seconds, a 150 m consist takes six to clear the microphone.
  ['train_horn',
    'A two-tone electric locomotive horn on a Czech railway: a single blast with two pitches '
    + 'sounding together, hard air-valve attack, brassy and loud, outdoors trackside with a '
    + 'faint distant echo off the line. Single dry event, no music, no voice', 1.8],
  // The one clip that is pure doppler, so the pass must happen INSIDE the
  // window — a long approach would leave no room for the sweep and the tail.
  ['train_pass',
    'A passenger train passing at speed on jointed rails, heard from the trackside: an '
    + 'approaching low rumble swelling with the rhythmic clattering of wheels over rail joints, '
    + 'a doppler whoosh sweeping past the microphone, then the clatter receding down the line '
    + 'and fading away. Single event, exterior, no music, no voice', 6.0],
  // Deliberately NOT dry: the reverb IS the station. The heavy no-speech
  // wording is load-bearing — a chime "before an announcement" is exactly the
  // prompt that talks the model into synthesising a station announcer.
  ['station_bell',
    'A railway station platform chime sounding before an announcement: three soft electronic '
    + 'tones descending gently, clean mellow and unhurried, ringing out into a large '
    + 'reverberant station hall with a long airy tail. Single event, no music, no voice, no '
    + 'speech, no words, no announcement', 3.0],
  ['train_doors',
    'A modern passenger train sliding door closing: a short repeating electronic warning beep, '
    + 'then a smooth pneumatic hiss as the leaf slides shut and a soft rubber-sealed thud as it '
    + 'seats home. Single dry event, no music, no voice', 2.2],

  // ---- v7: real horns, and the sound of things (and people) coming down ----
  // Horns first: the synthesized dyad in audio.js reads as "beep", never as
  // "car" ("není vůbec reálné"), so honks are real renders now — three car
  // horns and a truck, picked at random per honk by audio.js horn() with a
  // ±6 % playbackRate jitter at play time, which is cheaper than shipping ten
  // variants and sounds like more.
  ['car_horn_short',
    'single short car horn honk, city street, close, realistic. Single dry event, no music, '
    + 'no voice', 1.0],
  ['car_horn_long',
    'one long sustained car horn blast held for two seconds, impatient driver, close, city '
    + 'street, realistic. Single dry event, no music, no voice', 2.2],
  ['car_horn_double',
    'car horn honking twice in quick succession, two short impatient beeps, close, city '
    + 'street, realistic. Single dry event, no music, no voice', 1.4],
  ['truck_horn',
    'loud deep truck air horn blast, powerful low dual-tone, close, city street, realistic. '
    + 'Single dry event, no music, no voice', 2.0],
  // Destruction: the procedural explosion/rubble in audio.js stays as the bed
  // (it is a DIFFERENT explosion every shot); these are layered on top for the
  // texture a synth cannot fake — real concrete, real glass, real air.
  ['debris_crash',
    'rubble and concrete debris crashing to the ground, chunks falling, heavy chunks of '
    + 'masonry landing and tumbling, dust, exterior. Single dry event, no music, no voice', 2.8],
  ['glass_break',
    'large window pane shattering, glass breaking and shards falling onto concrete, exterior. '
    + 'Single dry event, no music, no voice', 1.5],
  ['rocket_launch',
    'military rocket launcher whoosh launch, sharp igniter crack then a fast rocket motor '
    + 'whoosh receding, exterior. Single dry event, no music, no voice', 1.4],
  ['explosion_big',
    'massive building explosion with debris, deep concussive blast, rumbling low tail and '
    + 'falling rubble, exterior. Single event, no music, no voice', 3.5],
  ['collapse_rumble',
    'building collapse, sustained concrete rumble, continuous low roar of masonry falling '
    + 'with cracking and grinding, exterior. No music, no voice', 5.0],
  // People. The occupants evacuate rather than die, and these are the sound of
  // exactly that — alarm, not gore.
  ['scream_female',
    'a woman screaming in sudden terror, one single short frightened scream, exterior city '
    + 'street. Single dry event, no music', 1.6],
  ['scream_male',
    'a man shouting out in sudden fear, one single short alarmed yell, exterior city street. '
    + 'Single dry event, no music', 1.6],
  ['crowd_panic',
    'panicked crowd screaming and running, exterior: many people shouting in alarm, fleeing '
    + 'footsteps, chaotic and urgent. No music, no clear speech or words', 5.0],

  // ---- v9: the Gripen ----
  // The continuous engine is procedural (audio.js JET) for the same reason the
  // rotor is: it has to track a lever that moves every frame. What synthesis
  // cannot do is a TRANSIENT — the moment a turbine lights and spools, and the
  // shockwave of going supersonic — so those two are renders.
  ['jet_start',
    'A fighter jet turbofan starting up on the apron: the whirr of the starter, '
    + 'ignition catching with a soft whoomph, then the turbine spooling up into a '
    + 'rising metallic whine that settles into a steady idle. Close, dry, exterior, '
    + 'no music, no voice', 4.5],
  ['jet_boom',
    'A single sonic boom heard from the ground: a sharp double crack like a giant '
    + 'whip, followed by a deep rolling rumble that fades across the sky. Dry, '
    + 'outdoors, no music, no voice', 3.0],
  ['jet_flyby',
    'A fighter jet passing low overhead at high speed: the roar rushing in, a '
    + 'hard doppler shift as it passes, then the thunder trailing away behind it. '
    + 'Exterior, no music, no voice', 3.5],

  // ---- v10: what fast actually sounds like ----
  ['jet_wind',
    'Sustained rushing airflow heard from inside a fast-moving aircraft: a broad, '
    + 'steady wind roar with a slight buffeting flutter, no engine, no music, no '
    + 'voice. Seamless loop', 6.0, { loop: true }],
  // The wind you hear with the window down at 140 km/h. It is NOT the jet's:
  // that one is a cockpit roar heard through a canopy, and played at car speeds
  // it reads as a fan — which is exactly what it was called. The brief here is a
  // microphone left out in a gale: gusting, irregular, with the low buffeting
  // thud of pressure on the diaphragm. The gusting is the whole point; steady
  // broadband noise is what a fan sounds like, and the ear knows.
  ['car_wind',
    'Real wind blowing across a microphone outdoors in a strong gale: a deep gusting roar '
    + 'that swells and dies away irregularly, heavy low-frequency buffeting and rumble '
    + 'thudding against the microphone windscreen, with a rushing airy edge on top. Recorded '
    + 'on an exposed hillside, raw and natural, constantly changing. No fan, no motor, no '
    + 'electrical hum, no whistling tone, no music, no voice. Seamless loop', 9.0, { loop: true }],
  // ---- engines, recorded rather than synthesised ----
  // audio.js builds a genuinely careful piston engine out of oscillators: the
  // firing order becomes a PeriodicWave so the harmonics land where a real
  // engine's do, with per-cylinder scatter and cycle-to-cycle jitter. It is
  // still identifiable as synthesis, and it always will be — combustion noise
  // is broadband and chaotic, and additive synthesis is neither.
  //
  // What every real driving game does instead is play RECORDINGS and crossfade
  // them by engine speed. So: four steady bands per engine archetype. At
  // runtime the two bands bracketing the current rpm both play, crossfaded by
  // where between them the engine is, and each is pitch-shifted by playbackRate
  // so the firing frequency lands exactly — that last part is what makes it
  // continuous instead of stepped.
  //
  // The brief every one of these shares, and the reason for each clause:
  //   · HELD STEADY — a clip that revs fights the pitch-shift and beats against
  //     the other band
  //   · exterior, close, engine only — tyres, wind and exhaust drone are their
  //     own layers in the mix and must not be baked in twice
  //   · seamless loop — this plays forever
  ...[
    ['petrol', 'a small four-cylinder petrol car engine'],
    ['diesel', 'a four-cylinder diesel van engine, clattery and gruff'],
    ['six', 'a smooth straight-six petrol engine'],
  ].flatMap(([id, what]) => [
    ['idle', 'idling steadily at about 800 rpm, lumpy and slow'],
    ['low', 'held steady at about 1800 rpm under light load'],
    ['mid', 'held steady at about 3200 rpm, pulling'],
    ['high', 'held steady at about 5000 rpm, close to its limit'],
  ].map(([band, how]) => [
    `eng_${id}_${band}`,
    `Close exterior recording of ${what} ${how}. Constant engine speed `
    + 'throughout, never rising or falling. Engine only: no tyres, no road '
    + 'noise, no wind, no doors, no music, no voice, no reverb. Dry and close, '
    + 'seamless loop', 3.0, { loop: true },
  ])),

  ['jet_brake',
    'A fighter jet decelerating hard on a runway after touchdown: tyres scrubbing '
    + 'on concrete, wheel brakes grinding and squealing, rumbling down to a stop. '
    + 'Exterior, dry, no music, no voice', 3.5],
  ['tyre_touchdown',
    'Aircraft tyres slamming onto a runway at landing: a sharp double chirp of '
    + 'rubber on concrete with a puff of scrub, then rolling. Dry, close, no music', 1.6],

  // ---- v13: the road under the wheels -----------------------------------
  // The complaint that started this: driving the Tesla, "it only hums like a
  // vacuum cleaner — I hear no DRIVING, no wheels turning". True, and not the
  // EV's fault: tyre noise was one bandpassed noise source whose gain rose with
  // speed, which is a fan with a volume knob. Rolling noise is not a level, it
  // is a SEQUENCE — tread blocks slapping the road one at a time — and what
  // changes with speed is whether the ear can still count them.
  //
  // So the bands below are written to differ in KIND, not in intensity, and
  // that is deliberate. The engine bands (eng_*) were generated as "the same
  // engine, louder" and came back spectrally indistinguishable — see the long
  // note in audio.js about the measured centroids — so crossfading them would
  // have been crossfading a sound with itself. Each prompt here names a
  // different audible MECHANISM (countable patter → fused hiss → hard roar),
  // which is a thing the generator can actually differentiate, and playbackRate
  // tracking then slides continuously between the three.
  // 450 characters is the API's hard ceiling on `text` (see the assert in gen())
  // — these three were written long, came back 400, and are deliberately terse.
  ['roll_asph_low',
    'Close recording of car tyres rolling slowly over dry asphalt at jogging pace, mic at the '
    + 'wheel arch: individual tread blocks slapping the road one after another in a slow '
    + 'countable patter, each with a hollow woody knock, fine grit crackling between them. '
    + 'Constant slow speed. Tyres and road only: no engine, no wind, no brakes, no squeal, no '
    + 'music, no voice. Dry and close, seamless loop', 4.0, { loop: true }],
  ['roll_asph_mid',
    'Close recording of car tyres rolling on dry asphalt at steady main-road speed, mic at the '
    + 'wheel arch: the separate tread slaps have fused into one continuous even hiss with a broad '
    + 'low roar of rubber beneath it, dense and unbroken, no rhythm left to count. Constant '
    + 'speed. Tyres and road only: no engine, no wind, no brakes, no squeal, no music, no voice. '
    + 'Dry and close, seamless loop', 4.0, { loop: true }],
  // Written twice. The first version asked for "a bright roar sizzling on top
  // with a heavy rumble beneath" and the generator delivered only the rumble:
  // measured centroid 521 Hz against the MID band's 810, i.e. the fast band came
  // back duller than the one below it, and crossfading up through it would have
  // sounded like slowing down. Naming the brightness and forbidding the bass
  // outright is what fixed it — the mistake to avoid is offering the generator
  // two characters and letting it pick.
  ['roll_asph_high',
    'Close recording of car tyres on coarse asphalt at very high motorway speed, mic at the wheel '
    + 'arch: a bright hard sizzling roar of rubber shearing over stone chippings, hissing and '
    + 'abrasive, thin and searing at the top of the range. Bright and treble-forward, NO deep '
    + 'rumble, no bass, no boom. Constant speed. Tyres only: no engine, no wind, no brakes, no '
    + 'squeal, no music, no voice. Dry and close, seamless loop', 4.0, { loop: true }],
  // Off the tarmac. Two bands is enough: the meadow caps the car near 90 km/h
  // through drag (see driveStep), so there is no third regime to render.
  ['roll_dirt_low',
    'Close recording of car tyres rolling slowly over a dry dirt and gravel track, microphone at '
    + 'the wheel arch: loose stones crunching and popping under the tread one at a time, dry soil '
    + 'grinding, the occasional pebble flicking up and pinging off the wheel arch. Constant slow '
    + 'speed throughout. Tyres and loose ground only: no engine, no exhaust, no wind, no skidding, '
    + 'no music, no voice. Dry and close, seamless loop', 4.0, { loop: true }],
  ['roll_dirt_high',
    'Close recording of car tyres tearing along a dry gravel track at speed, microphone at the '
    + 'wheel arch: a continuous harsh rush of grit and loose stone, gravel spraying up and '
    + 'rattling hard against the wheel arches and underbody, dense and gritty. Constant speed '
    + 'throughout, never rising or falling. Tyres and loose ground only: no engine, no exhaust, '
    + 'no wind, no skidding, no music, no voice. Dry and close, seamless loop', 4.0, { loop: true }],

  // ---- the air the car is pushing through --------------------------------
  // car_wind above is a mic in a gale and stays as the gusting layer. These
  // three are the airflow ITSELF at three speeds, and they too are written to
  // differ in kind: an airy rush with no bass, a buffeting roar, a howling
  // pressure wall. Five seconds each rather than four — wind has no rhythm to
  // hide a seam behind, so a longer loop is a less learnable one.
  ['wind_car_low',
    'Steady airflow rushing past an open car window at moderate town speed, heard from the '
    + 'driver seat: a soft airy rush with a light fluttering edge, thin and high with almost no '
    + 'bass, calm and even. Constant throughout, never rising or falling. Air only: no engine, no '
    + 'tyres, no road noise, no whistling tone, no music, no voice. Seamless loop', 5.0, { loop: true }],
  ['wind_car_mid',
    'Strong airflow past an open car window at fast main-road speed, heard from the driver seat: '
    + 'a full-bodied roaring rush of air with heavy low buffeting thudding against the door frame '
    + 'and a rough turbulent edge on top. Constant throughout, never rising or falling. Air only: '
    + 'no engine, no tyres, no road noise, no whistling tone, no music, no voice. Seamless loop',
    5.0, { loop: true }],
  ['wind_car_high',
    'Violent airflow past an open car window at extreme speed, heard from the driver seat: a '
    + 'deafening howling wall of air, deep pounding pressure buffeting and a harsh tearing roar '
    + 'over the top, overwhelming and physical. Constant throughout, never rising or falling. Air '
    + 'only: no engine, no tyres, no road noise, no whistling tone, no music, no voice. Seamless '
    + 'loop', 5.0, { loop: true }],

  // ---- the slide ---------------------------------------------------------
  // Two loops, because the whole point is that the ground answers back: rubber
  // that cannot let go SQUEALS, loose ground just gets thrown. jet_brake above
  // is the wrong sound for this — that is a braked wheel grinding on concrete,
  // this is a rolling tyre being dragged sideways.
  ['skid_asph',
    'Car tyres sliding sideways across dry asphalt, held in a long continuous skid: a loud '
    + 'sustained rubber squeal, rough and screaming with an unstable wavering edge, a gritty scrub '
    + 'of rubber tearing across stone underneath it. Held steady throughout, never starting or '
    + 'stopping. Tyres only: no engine, no wind, no crash, no music, no voice. Dry and close, '
    + 'seamless loop', 3.5, { loop: true }],
  ['skid_dirt',
    'Car tyres sliding sideways across loose dirt and gravel, held in a long continuous slide: a '
    + 'sustained gritty rushing scrape of stone and dry soil being ploughed and thrown, gravel '
    + 'spraying and rattling against the wheel arches, no squeal at all because the ground itself '
    + 'is giving way. Held steady throughout, never starting or stopping. Tyres and loose ground '
    + 'only: no engine, no wind, no crash, no music, no voice. Dry and close, seamless loop',
    3.5, { loop: true }],
  // The two transients the loops cannot supply: a loop faded in from zero has
  // no attack, and the bite of a slide is entirely in its first 200 ms.
  ['skid_chirp',
    'A single short chirp of car tyres breaking traction on dry asphalt: a sharp quick squeal of '
    + 'rubber that rises and cuts off almost immediately. One brief dry event, close, no engine, '
    + 'no music, no voice', 0.7],
  ['skid_bark',
    'A handbrake yanked on hard in a moving car: the metallic ratchet clack of the lever, then '
    + 'the rear tyres locking with a sudden barking screech of rubber that settles into a scrub. '
    + 'One dry event, close exterior, no engine, no music, no voice', 1.3],

  // ---- v9: a lamp column is an object you can hit --------------------------
  // Two cues, because felling a mast is two events several hundred milliseconds
  // apart: the car arriving at it, and seven metres of steel arriving at the
  // road. Splitting them lets poles.js play the second one when the mast is
  // actually flat rather than baking a guessed delay into one long sample —
  // which also means a hit at 30 km/h and one at 90 sound different for free,
  // since the fall rate scales with the blow.
  ['pole_hit',
    'A car at speed striking a hollow steel street-lamp column: a hard metallic '
    + 'bang with a bright ringing overtone, the mast shearing at its base with a '
    + 'brief tearing scrape of metal, a little glass tinkle from the lamp head. One '
    + 'dry event, close exterior, no engine, no music, no voice', 1.4],
  ['pole_land',
    'A tall hollow steel pole falling flat onto asphalt: a deep resonant clang with '
    + 'a long metallic ring-out, a short rattle as it settles, distant street reverb. '
    + 'One dry event, exterior, no music, no voice', 2.0],
];

const exists = async (p) => { try { await access(p); return true; } catch { return false; } };

const post = (body) => fetch('https://api.elevenlabs.io/v1/sound-generation', {
  method: 'POST',
  headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// The API caps `text` at 450 characters and answers a long one with a 400 that
// is indistinguishable, at a glance, from the {loop:true} rejection below — so
// three carefully written prompts were retried plain, rejected again, and lost.
// Catch it here, before either request, and name the actual problem.
const TEXT_MAX = 450;

async function gen([name, text, duration, extra]) {
  const path = join(OUT, name + '.mp3');
  if (!FORCE && await exists(path)) { console.log('skip (exists):', name); return; }
  if (text.length > TEXT_MAX) {
    throw new Error(`${name}: prompt is ${text.length} chars, the API allows ${TEXT_MAX} — shorten it`);
  }
  const base = { text, duration_seconds: duration, prompt_influence: 0.5 };
  let res = await post(extra ? { ...base, ...extra } : base);
  // A hint field the account's API revision doesn't know comes back 422 and
  // would cost us the whole sound over a nicety, so fall back to the plain
  // body once: a 10 s ambience we have to crossfade ourselves still beats an
  // empty assets folder. Only client-side rejections retry — a 5xx is the
  // service being down and hammering it again helps nobody.
  if (!res.ok && extra && (res.status === 400 || res.status === 422)) {
    const why = (await res.text()).replaceAll(KEY, "[redacted]").slice(0, 160);
    console.warn(`${name}: ${res.status} with {${Object.keys(extra)}} — retry plain · ${why}`);
    res = await post(base);
  }
  if (!res.ok) { throw new Error(`${name}: ${res.status} ${await res.text()}`); }
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
  console.log('wrote', name + '.mp3');
}

await mkdir(OUT, { recursive: true });
// Optional name filter: `node scripts/gen-sounds.mjs horn` (or ONLY=door)
// regenerates just the matching sounds, so a tweak doesn't re-bill the set.
const only = (process.argv.slice(2).join(',') || process.env.ONLY || '')
  .split(',').map(x => x.trim()).filter(Boolean);
const wanted = only.length ? SOUNDS.filter(([n]) => only.some(o => n.includes(o))) : SOUNDS;
if (only.length) console.log(`filter: ${only.join(', ')} → ${wanted.length} sound(s)`);
for (const s of wanted) {
  try { await gen(s); } catch (e) {
    console.error(String(e.message || e).replaceAll(KEY, '[redacted]'));
    process.exitCode = 1;
  }
}
console.log('done.');
