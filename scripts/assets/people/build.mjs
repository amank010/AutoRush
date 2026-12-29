// Turns the reference bodies (bodies.js) into src/people/models/people.glb:
// node scripts/assets/people/build.mjs [body…]   (run `npm i` in scripts/assets first)
// Needs Chrome: the reading and baking run in a page, for its WebGL and FBX loader.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../node_modules/playwright/index.mjs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { reorder, quantize } from '@gltf-transform/functions';
import { BODIES } from './bodies.js';
import { mend } from './mend.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const GAME = resolve(here, '../../..');
const ROOT = resolve(GAME, '..');
const MOUNTS = {
  '/three/': join(GAME, 'node_modules/three/'),
  '/people/': join(ROOT, 'People:NPC/'),
  '/assets/': resolve(here, '..') + '/',
  '/pipe/': resolve(here, '../node_modules') + '/',
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  for (const [m, dir] of Object.entries(MOUNTS)) {
    if (!url.startsWith(m)) continue;
    const f = normalize(join(dir, url.slice(m.length)));
    if (!f.startsWith(dir) || !existsSync(f) || !statSync(f).isFile()) break;
    res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' });
    createReadStream(f).pipe(res);
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(5191, '127.0.0.1');

// arm64 Chrome on Apple Silicon, whatever architecture this node is (x86_64 node: ~50x slower otherwise)
const wrapper = join(process.env.TMPDIR || '/tmp', 'chrome-arm64.sh');
writeFileSync(wrapper, '#!/bin/sh\nexec /usr/bin/arch -arm64 "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$@"\n', { mode: 0o755 });
const browser = await chromium.launch({ executablePath: wrapper, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 700 } });
page.on('pageerror', (e) => console.error('page error:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
await page.goto('http://127.0.0.1:5191/assets/people/extract.html');
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });

const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const previewDir = process.env.PREVIEW;
if (previewDir) mkdirSync(previewDir, { recursive: true });
const u8 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const asF32 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const asU32 = (s) => { const b = Buffer.from(s, 'base64'); return new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('people');
const meta = {};
for (const key of Object.keys(BODIES)) {
  if (only.length && !only.includes(key)) continue;
  const t0 = Date.now();
  const out = await page.evaluate((k) => window.buildBody(k), key);
  console.log(key, JSON.stringify(out.log), `${((Date.now() - t0) / 1000).toFixed(0)}s`);
  if (previewDir) {
    for (const lod of [0, 1, 2]) {
      const img = await page.evaluate(([o, l]) => window.preview(o, l), [out, lod]);
      writeFileSync(join(previewDir, `${key}_lod${lod}.jpg`), Buffer.from(img.split(',')[1], 'base64'));
    }
  }
  meta[key] = { joints: out.joints.map((j) => j.map((v) => +v.toFixed(4))), parents: out.parents, female: out.female, height: out.height, marks: out.log.marks };
  out.lods.forEach((L, l) => {
    const idx = asU32(L.idx);
    const wgtF = asF32(L.wgt);
    const n = wgtF.length / 4;
    const wgt = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      // whole weights summing to 255
      const w = [0, 1, 2, 3].map((q) => wgtF[i * 4 + q]);
      const q = w.map((x) => Math.round(x * 255));
      q[0] += 255 - (q[0] + q[1] + q[2] + q[3]);
      wgt.set(q, i * 4);
    }
    const part = u8(L.part);
    const ao = u8(L.ao);
    const fc = asF32(L.face);
    const hem = asF32(L.hem);
    // part, ambient occlusion, is it the front of the head (the painted face goes there), how far up a long garment
    const info = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { info[i * 4] = part[i]; info[i * 4 + 1] = ao[i]; info[i * 4 + 2] = fc[i * 3 + 2] > 0.5 ? 255 : 0; info[i * 4 + 3] = Math.round(hem[i] * 255); }
    const acc = (type, arr, normalized = false) => {
      const a = doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
      if (normalized) a.setNormalized(true);
      return a;
    };
    const prim = doc.createPrimitive()
      .setIndices(acc('SCALAR', idx.length < 65536 * 3 && Math.max(...idx) < 65535 ? new Uint16Array(idx) : idx))
      .setAttribute('POSITION', acc('VEC3', asF32(L.pos)))
      .setAttribute('NORMAL', acc('VEC3', asF32(L.nor)))
      .setAttribute('TEXCOORD_0', acc('VEC2', faceUv(fc)))
      .setAttribute('_JNT', acc('VEC4', u8(L.jnt)))
      .setAttribute('_WGT', acc('VEC4', wgt, true))
      .setAttribute('_INFO', acc('VEC4', info, true));
    const mesh = doc.createMesh(`${key}_${l}`).addPrimitive(prim);
    scene.addChild(doc.createNode(`${key}_${l}`).setMesh(mesh));
  });
}
function faceUv(f) { const o = new Float32Array((f.length / 3) * 2); for (let i = 0; i < f.length / 3; i++) { o[i * 2] = f[i * 3]; o[i * 2 + 1] = f[i * 3 + 1]; } return o; }
scene.setExtras({ people: meta });
await browser.close();
server.close();

// (its simplifier's mistakes put right, and the far level made: see mend.mjs)
if (!only.length) console.log(mend(doc).join('\n'));

await MeshoptEncoder.ready;
doc.createExtension(KHRMeshQuantization);
await doc.transform(
  // (only the standard attributes are quantized; ours are already whole numbers)
  quantize({ quantizePosition: 12, quantizeNormal: 8, quantizeTexcoord: 12, pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/ }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const outFile = process.env.OUTFILE || join(GAME, 'src/people/models/people.glb');
await io.write(outFile, doc);
console.log('wrote', outFile, `${(statSync(outFile).size / 1024).toFixed(0)} KB`);
