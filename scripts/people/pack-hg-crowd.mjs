// Offline conversion of the local HG far meshes with meshoptimizer 0.25.0. Run under atc-heavy with
// node scripts/people/pack-hg-crowd.mjs /path/to/meshoptimizer/meshopt_simplifier.module.js output.bin
// Only triangle indices ship. No simplifier dependency in the game.
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { crowdKey } from '../../js/webgpu/walker-lod.js';

const [modulePath, output] = process.argv.slice(2);
const { MeshoptSimplifier: opt } = await import(pathToFileURL(modulePath));
await opt.ready;
const root = new URL('../../public/assets/people/', import.meta.url);
const { avatars } = JSON.parse(await readFile(new URL('hg/manifest.json', root)));
const chunks = [Buffer.from('HGC1')], seen = new Set();
let before = 0, after = 0, worst = 0;
for (const e of avatars) {
  const raw = gunzipSync(await readFile(new URL(e.file, root)));
  if (raw.toString('ascii', 0, 4) !== (e.street ? 'HGL1' : 'HGB1')) throw Error(e.id);
  let at = 4 + 53*12;
  if (!e.street) at += 8 + 23*raw.readUInt32LE(at) + 2*raw.readUInt32LE(at+4);
  const n = raw.readUInt32LE(at), count = raw.readUInt32LE(at+4);
  at += 8;
  if (at + n*23 + count*2 !== raw.length) throw Error(e.id);
  const xyz = new Float32Array(3*n), attr = new Float32Array(5*n);
  for (let i=0; i<n; i++) {
    for (let j=0; j<3; j++) {
      xyz[3*i+j] = raw.readInt16LE(at + 6*i + 2*j)/16000;
      attr[5*i+j] = raw.readInt8(at + 10*n + 3*i+j)/127;
    }
    for (let j=0; j<2; j++) attr[5*i+3+j] = raw.readUInt16LE(at + 6*n + 4*i + 2*j)/65535;
  }
  const src = Uint32Array.from({ length: count }, (_,i) => raw.readUInt16LE(at + 23*n + 2*i));
  const key = crowdKey(src, n);
  if (seen.has(key)) throw Error('Duplicate topology key ' + e.id);
  seen.add(key);
  // Keep the original UV splits, normals, joints and weights of surviving vertices.
  const [tri, error] = opt.simplifyWithAttributes(src, xyz, 3, attr, 5,
    [.013,.013,.013,.11,.06], null, Math.round(count*.28/3)*3, .018, ['Prune','ErrorAbsolute']);
  if (!tri.length || tri.length>=count || tri.some(i=>i>=n)) throw Error(e.id);
  const block = Buffer.alloc(8 + 2*tri.length);
  block.writeUInt32LE(key, 0);
  block.writeUInt32LE(tri.length, 4);
  tri.forEach((v,i)=>block.writeUInt16LE(v, 8 + 2*i));
  chunks.push(block);
  before += count/3;
  after += tri.length/3;
  worst = Math.max(worst,error);
  if (seen.size<=4) console.log(e.id,count/3,tri.length/3,error);
}
const result = gzipSync(Buffer.concat(chunks), { level:9 });
await writeFile(output,result,{flag:'wx'});
console.log({models:seen.size,before,after,worst,bytes:result.length});
