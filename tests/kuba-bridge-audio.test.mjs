import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
import { lines } from '../js/welcome/story/m2/lines.js';
import { bridgeLines } from '../js/welcome/story/m7/bridge-lines.js';

const cast = {
  m2: {
    Kuba: 'remind cars genius ticket board sit races curious off missed keys service pass wait lost park introduce',
    Ty: 'well drive whose why tag',
  },
  m7: {
    Ty: 'herken together buyer',
    Vašek: 'wherefrom trouble origin findhim',
  },
};

test('the station handoff, train, cars and garage have the expected speakers and captions', () => {
  for (const [mission, script] of Object.entries({ m2: lines, m7: bridgeLines })) {
    const roles = cast[mission];
    assert.deepEqual(Object.keys(script).sort(), Object.values(roles).join(' ').split(' ').sort());
    for (const [who, ids] of Object.entries(roles)) {
      for (const id of ids.split(' ')) {
        assert.equal(script[id][0], who, id);
        assert.match(script[id][1], /\S/u, id);
      }
    }
  }
  assert.equal(lines.ticket[1], 'Kup si lístek přes mobil. Jdu na tebe počkat na perón.');
});

test('each line has a distinct, decodable Czech dialogue clip in its mission folder', async () => {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  const heard = new Set();
  try {
    for (const [mission, script] of Object.entries({ m2: lines, m7: bridgeLines })) {
      for (const [id, [, words]] of Object.entries(script)) {
        const path = `../public/assets/sounds/dubina/${mission}/${id}.mp3`;
        const data = readFileSync(new URL(path, import.meta.url));
        const { channelData, sampleRate, errors } = decoder.decode(data);
        assert.deepEqual(errors, [], path);
        assert.equal(sampleRate, 44100, path);
        const pcm = channelData[0];
        const seconds = pcm.length / sampleRate;
        assert.ok(seconds > Math.max(0.25, words.length / 28) && seconds < 10, path);
        let energy = 0, peak = 0;
        for (const sample of pcm) {
          energy += sample * sample;
          peak = Math.max(peak, Math.abs(sample));
        }
        assert.ok(Math.sqrt(energy / pcm.length) > 0.025 && peak < 1, path);
        const signature = createHash('sha256').update(data).digest('hex');
        assert.ok(!heard.has(signature), path);
        heard.add(signature);
        await decoder.reset();
      }
    }
  } finally {
    decoder.free();
  }
});
