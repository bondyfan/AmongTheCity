// ELEVENLABS_API_KEY in the process environment. Preview the cost first:
// node scripts/gen-shot-audio.mjs [--only p12_fire,s30_fire] [--render]
import { access, writeFile } from 'node:fs/promises';

const clips = [
  ['p12_fire', .95, 'One loud heavy service pistol gunshot, close range. Immediate sharp crack, deep punchy boom and short outdoor slapback fading to silence.'],
  ['s30_fire', .55, 'A single compact submachine gun shot, very close. One sharp dry snappy gunshot with metallic bolt chatter and short tail. Single shot only.'],
  ['s30_cycle', .5, 'One short loud submachine gun shot. Tight high pressure crack with mechanical clack of the reciprocating bolt, short outdoor tail. Single shot only.'],
  ['p12_out', .5, 'Pistol magazine release clicks and an empty metal magazine slides out of the grip with a short steel scrape.'],
  ['p12_in', .5, 'Pistol reload, a magazine slides into the grip and snaps home with a hard metallic click.'],
  ['p12_ready', .5, 'Sharp metallic double ka-chunk of a handgun slide racking shut under spring tension.'],
  ['s30_out', .5, 'Submachine gun reload, thumb release clunks and a long steel magazine slides out with a mechanical rattle.'],
  ['s30_in', .5, 'Firm insertion of a long submachine gun magazine into the receiver, metal sliding then a solid palm slap and latch.'],
  ['s30_ready', .5, 'Submachine gun heavy charging handle pulled and released, springy metallic scrape ending with a loud bolt slam.'],
  ['hit_metal', .55, 'One sharp bullet strike on a thin steel car panel, hollow metallic dent with a high ringing ping.'],
  ['hit_flat', 1.45, 'Car tyre suddenly punctured. A rubber pop then pressurized air escaping in a strong continuous hiss that dies away.'],
  ['tyre_leak', 1.4, 'Continuous hiss of compressed air leaking under high pressure from a small hole in a rubber tyre, close and bright, long smooth sssss fading away. Hiss only, no impact or bang.'],
  ['hit_wood', .5, 'Single fast bullet impact into a hard wood plank. Dry splitting crack and small splinters falling.'],
  ['hit_concrete', .5, 'One bullet impact on concrete, sharp stone chip crack with fine gravel debris scattering.'],
  ['hit_brick', .5, 'Single hard strike shatters a dry clay brick. Crunchy ceramic crack and fragments clattering.'],
  ['hit_earth', .5, 'Single projectile hitting loose dirt, muffled thud and a spray of sand and grit.'],
  ['hit_water', .58, 'A single small fast projectile smacks into deep water. Sharp splash followed by a hollow plop and droplets.'],
  ['hit_snow', .5, 'A single hard impact in deep fresh powder snow, close muffled crunch and a puff of powder.'],
];
const args = process.argv.slice(2);
const only = args.includes('--only') && args[args.indexOf('--only')+1].split(',');
if (only && only.some(id => !clips.some(c => c[0] === id))) throw Error('Unknown effect');
const missing = [];
for (const [id, seconds, prompt] of clips) {
  if (only && !only.includes(id)) continue;
  const file = new URL('../public/assets/sounds/' + id + '.mp3', import.meta.url);
  try { await access(file); continue; }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  missing.push({id, seconds, prompt, file});
}
const estimate = missing.reduce((s,c) => s + Math.ceil(40*c.seconds),0);
console.log('Missing:', missing.map(c=>c.id).join(', '), 'Estimated credits:', estimate);
if (!missing.length || !args.includes('--render')) process.exit(0);
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw Error('Set ELEVENLABS_API_KEY');
const headers = {'xi-api-key':key, 'Content-Type':'application/json'};
async function balance() {
  const r = await fetch('https://api.elevenlabs.io/v1/user/subscription',{headers});
  if (!r.ok) throw Error('Cannot check credits: ' + r.status);
  const a = await r.json();
  return a.character_limit-a.character_count;
}
const before = await balance();
if (!(before >= estimate)) throw Error('Insufficient included credits');
for (const {id, seconds, prompt, file} of missing) {
  // Never replay a billable request on timeout.
  const body = {model_id:'eleven_text_to_sound_v3', duration_seconds:seconds, prompt_influence:.65,
    text:'Isolated realistic video game foley. '+prompt+' No voices, music or background noise.'};
  const r = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    headers, method:'POST', body:JSON.stringify(body)
  });
  if (!r.ok || !r.headers.get('content-type')?.includes('audio')) throw Error(id+' HTTP '+r.status);
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length < 500) throw Error('Invalid audio '+id);
  await writeFile(file,data,{flag:'wx'});
  console.log(id, data.length, r.headers.get('character-cost') ?? '');
}
console.log('Account credit delta:', before-await balance());
