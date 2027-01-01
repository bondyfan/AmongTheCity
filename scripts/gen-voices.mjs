// Street NPC pickups. The default and --stale are offline checks.
// Paid output is opt-in and is staged separately for review.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { allClips, clipId } from '../js/chatterlines.js';

const library = fileURLToPath(new URL('../public/assets/voices/', import.meta.url));
const provider = 'Seed Audio 1.5 / Segmind';
const voices = {
  m1: 'Male, 35, dark chest register with a hint of grain, direct, never shrill.',
  m2: 'Male, about sixty, weathered raspy bass, dry wit and a gruff measured cadence.',
  f1: 'Female, fifty, confident warm husky Czech alto, slightly hoarse and expressive.',
  f2: 'Female, 25, clear bright higher voice, quick, spontaneous and animated.',
};

async function audio(file) {
  try {
    return await readFile(join(library, file + '.mp3'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function check(clip) {
  const bytes = await audio(clip.file);
  if (!bytes) return 'missing';
  const tags = bytes.subarray(0, 1024);
  if (!tags.includes(provider)) return 'unknown source';
  if (!tags.includes(clip.text + '\0')) return 'changed text';
}

async function record(clip, out) {
  const { castKey, file, text, tts } = clip;
  const ref = await audio(clipId('idle_rain_again', castKey));
  if (!ref?.subarray(0, 1024).includes(provider)) throw new Error('Missing Seed reference for ' + castKey);
  const target = join(out, file + '.mp3');
  // Reserve the name before billing. A failed or interrupted POST must be checked
  // with the provider before another paid attempt, even if it returned no data.
  const ticket = target + '.json';
  const prompt = [
    'One native Czech actor from East Bohemia, matching @Audio1 exactly.',
    voices[castKey], 'Spontaneous dialogue, dry close mic. No music, effects or background.',
    'Only speak the quoted Czech words once. Never repeat the reference or directions.',
    tts + ': "' + text + '"',
  ].join(' ');
  await writeFile(ticket, JSON.stringify({ provider, file, text, prompt }, null, 2), { flag: 'wx' });
  const result = await fetch('https://api.segmind.com/v1/seed-audio-1.5', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(600000),
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.SEGMIND_API_KEY },
    body: JSON.stringify({
      prompt, reference_audios: ['data:audio/mpeg;base64,' + ref.toString('base64')],
      output_format: 'mp3', sample_rate: 44100,
    }),
  });
  if (!result.ok) throw new Error(file + ' HTTP ' + result.status);
  const raw = Buffer.from(await result.arrayBuffer());
  await writeFile(target + '.raw', raw, { flag: 'wx' });
  const { status } = spawnSync('ffmpeg', [
    '-v', 'error', '-n', '-threads', '1', '-f', 'mp3', '-i', 'pipe:0', '-map_metadata', '-1',
    '-af', 'loudnorm=I=-17:TP=-2:LRA=11,apad=pad_dur=0.1', '-ac', '1', '-ar', '44100',
    '-metadata', 'title=' + text, '-metadata', 'comment=' + provider, '-b:a', '96k', target,
  ], { input: raw, stdio: ['pipe', 'ignore', 'inherit'] });
  if (status !== 0) throw new Error('Check the saved raw audio for ' + file);
  console.log('Review', target);
}

const args = process.argv.slice(2);
const render = args[0] === '--render';
if (render) {
  const [, id, folder] = args;
  const clip = allClips().find(c => c.file === id);
  if (!clip || !folder || args.length !== 3) throw new Error('Usage: --render <exact_clip_id> <new_output_directory>');
  if (!process.env.ATC_HEAVY_SLOT || !process.env.SEGMIND_API_KEY) {
    throw new Error('Use atc-heavy and supply SEGMIND_API_KEY for paid pickups.');
  }
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) throw new Error('ffmpeg required');
  const out = resolve(folder);
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out, { mode: 0o700 });
  await record(clip, out);
} else {
  const only = args.filter(a => a !== '--stale');
  if (only.some(a => a.startsWith('--'))) throw new Error('Use --stale or --render <clip_id> <new_directory>');
  const clips = allClips();
  const names = new Set(clips.map(c => c.file + '.mp3'));
  const selected = clips.filter(c => !only.length || only.some(a => c.file.includes(a)));
  let changed = 0;
  for (const clip of selected) {
    const reason = await check(clip);
    if (reason) { console.log(reason, clip.file); changed++; }
  }
  if (args.includes('--stale')) {
    for (const file of await readdir(library)) {
      if (/__[mf][12]\.mp3$/.test(file) && !names.has(file)) console.log('outside cast list', file);
    }
  }
  console.log(selected.length, 'street clips checked,', changed, 'need review.');
  if (changed || !selected.length) process.exitCode = 1;
}
