import test from 'node:test';
import assert from 'node:assert/strict';

/** A canvas that draws nothing, but takes every call the painters make. */
function fakeCanvas() {
  const c = { width: 1, height: 1, style: {}, addEventListener() {} };
  const g = new Proxy({ canvas: c }, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10 });
      if (/^create(Linear|Radial|Conic)Gradient$/.test(k)) return () => ({ addColorStop() {} });
      if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (k === 'createPattern') return () => ({ setTransform() {} });
      if (k === 'getImageData' || k === 'createImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * Math.max(1, (w ?? x) * (h ?? y))), width: w ?? x, height: h ?? y });
      return () => undefined;
    },
    set(o, k, v) {
      o[k] = v;
      return true;
    },
  });
  c.getContext = () => g;
  return c;
}

test('every cell of every painted sheet paints: no city fails to load for a painter gone missing (29 Dec: the metro post lost its)', async () => {
  const doc = globalThis.document, path = globalThis.Path2D;
  globalThis.document = { createElement: fakeCanvas, fonts: { ready: Promise.resolve(), check: () => true } };
  globalThis.Path2D ||= class { constructor() { return new Proxy(this, { get: () => () => undefined }); } };
  try {
    const [d, g, b, o, s, st] = await Promise.all(['delhiSheet', 'gurugramSheet', 'bangkokAtlas', 'bangkokOrnament', 'bangkokSignSheet', 'bangkokStallSheet'].map((f) => import(`./${f}.js`)));
    const sheet = (m) => Object.values(m).find((f) => typeof f === 'function' && /paintSheet\(/.test(String(f)) && !/^function paintSheet/.test(String(f)));
    for (const lite of [false, true]) {
      for (const town of [false, true]) {
        const A = d.delhiSheet(lite, town).items;
        for (const k of ['metro_wall', 'metro_disc']) assert.ok(A[k], `${k} is on Delhi's ${town ? 'town' : 'avenue'} sheet`);
        assert.ok(Object.keys(A).some((k) => k.startsWith('mp_')), 'the metro posts');
        for (const [k, i] of Object.entries(A)) assert.ok(i.uv.every((v) => v >= 0 && v <= 1), `${k} lies on the sheet`);
      }
    }
    for (const m of [g, b, o, s, st]) assert.ok(Object.keys(sheet(m)(false).items).length > 0);
  } finally {
    globalThis.document = doc;
    globalThis.Path2D = path;
  }
});
