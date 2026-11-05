// Turns reference props and buildings into src/world/models/props.glb, restyled:
// node scripts/assets/props/build.mjs   (run `npm i` in scripts/assets first)
// Only models whose licence allows it may go in here (see public/credits.txt):
// check `asset.extras.license` in a Sketchfab GLB before adding one.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../node_modules/playwright/index.mjs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { reorder, quantize } from '@gltf-transform/functions';

const here = dirname(fileURLToPath(import.meta.url));
const GAME = resolve(here, '../../..');
const ROOT = resolve(GAME, '..');

const PROPS = [
  {
    key: 'cart', file: 'panipuri_cart_indian_appetizers.glb', size: 2.6, licence: 'CC-BY-4.0 Bongblender',
    partFn: `() => 'body'`,
    tris: { body: [6500, 1100] },
  },
  {
    key: 'tower', file: 'free__atlanta_corperate_office_building.glb', size: 58, licence: 'CC-BY-4.0 99.Miles',
    partFn: `(m) => /^(Material|Cube\\.008)/.test(m) ? 'frame' : /^(Windows|Glass|Parralax)/.test(m) ? 'glass' : null`,
    grey: ['frame'],
    // (a frame needs its triangles: every floor's slab and every column has to survive)
    tris: { frame: [15000], glass: [3800] },
  },
  {
    key: 'office', file: 'office_building.glb', size: 100, licence: 'CC-BY-4.0 Nikitos & 3130',
    partFn: `(m, o) => /^office_chairs/.test(o) || /Color_|FrontColor|office_chairs|Blinds/.test(m) ? null : /glass/.test(m) ? 'glass' : 'frame'`,
    grey: ['frame'],
    tris: { frame: [7000], glass: [1400] },
  },
];

const MOUNTS = {
  '/three/': join(GAME, 'node_modules/three/'),
  '/env/': join(ROOT, 'Environment/'),
  '/assets/': resolve(here, '..') + '/',
  '/pipe/': resolve(here, '../node_modules') + '/',
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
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
}).listen(5192, '127.0.0.1');

const wrapper = join(process.env.TMPDIR || '/tmp', 'chrome-arm64.sh');
writeFileSync(wrapper, '#!/bin/sh\nexec /usr/bin/arch -arm64 "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$@"\n', { mode: 0o755 });
const browser = await chromium.launch({ executablePath: wrapper, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
await page.goto('http://127.0.0.1:5192/assets/props/extract.html');
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });

const f32 = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const u32 = (s) => { const b = Buffer.from(s, 'base64'); return new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('props');
const meta = {};
for (const spec of PROPS) {
  const out = await page.evaluate(async (p) => {
    const fn = (0, eval)(p.partFn);
    return window.buildProp({ ...p, part: fn });
  }, spec);
  meta[spec.key] = { size: out.size.map((v) => +v.toFixed(2)), licence: spec.licence };
  for (const [part, lods] of Object.entries(out.parts)) {
    lods.forEach((L, l) => {
      console.log(spec.key, part, 'lod', l, 'tris', L.tris);
      const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
      const idx = u32(L.idx);
      const col = f32(L.col);
      const prim = doc.createPrimitive()
        .setIndices(acc('SCALAR', new Uint32Array(idx)))
        .setAttribute('POSITION', acc('VEC3', f32(L.pos)))
        .setAttribute('NORMAL', acc('VEC3', f32(L.nor)))
        .setAttribute('COLOR_0', acc('VEC3', col));
      const name = `${spec.key}_${part}_${l}`;
      scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    });
  }
}
scene.setExtras({ props: meta });
await browser.close();
server.close();
await MeshoptEncoder.ready;
doc.createExtension(KHRMeshQuantization);
await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const outFile = process.env.OUTFILE || join(GAME, 'src/world/models/props.glb');
await io.write(outFile, doc);
console.log('wrote', outFile, `${(statSync(outFile).size / 1024).toFixed(0)} KB`);
