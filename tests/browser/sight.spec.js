import { test, expect, boot, ABROAD } from './helpers.js';

/**
 * Only what can be seen is drawn (src/world/sight.js), from a file worked out ahead of time for each
 * track: for the phone's city, the phone's with High detail and the computer's. A city changed since (a wall moved, a
 * shop added) no longer fits its file, and the game then draws all of it: nothing looks wrong, it only
 * costs more. So these tests say it: `npm run sight <track>` puts it right.
 */
// (in the game's own order, layouts/index.js: they are asked for by number)
const TRACKS = ['cyber', 'nh48', 'mahipalpur', 'sansad', 'cp', 'kartavya', 'redfort', 'cpc', 'marine', 'indiranagar', 'atal', ...ABROAD];

/** This track's city up, at an hour; true if its file fits it (to the last corner, in a browser of the same arithmetic), and so is drawn by. */
async function cityOf(page, id, time, high = false) {
  const [up, fits, unlike] = await page.evaluate(async ([k, time, high]) => {
    const g = window.__game;
    g.settings.time = time;
    g.world.hiDetail = high; // (Settings → High detail, on a phone)
    await g.loadTrack(k);
    for (let i = 0; i < 200 && !g.world.sight; i++) await new Promise((r) => setTimeout(r, 25));
    return [g.track.layout.id, !!g.world.sight, g.world.sight?.same ? g.world.sight.unlike : 0];
  }, [TRACKS.indexOf(id), time, high]);
  expect(up).toBe(id);
  return fits && !unlike;
}

const BUILDS = { lite: "phone's", high: "phone's High detail", full: "computer's" };
for (const [build, whose] of Object.entries(BUILDS)) {
  test(`every track's city is as its sight file has it: the ${whose}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium' && !(info.project.name === 'webkit' && build === 'lite'), 'the same cities in every browser: WebKit, for the phones, to be sure');
    test.setTimeout(300_000);
    await boot(page, `police=off&dpr=0.5&quality=${build === 'full' ? 'full' : 'lite'}`);
    const stale = [];
    const hours = ['day', 'evening', 'night', 'morning'];
    for (const [k, id] of TRACKS.entries()) if (!(await cityOf(page, id, hours[k % 4], build === 'high'))) stale.push(id);
    expect(stale, 'changed since: npm run sight ' + stale.join(' ')).toEqual([]);
  });
}

test('what is left undrawn could not be seen: the pictures are the same, for a good deal less drawing', async ({ page }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'Chrome, whose files they are, and Safari');
  test.setTimeout(300_000);
  await boot(page, 'police=off&dpr=1&quality=lite&weather=clear');
  for (const id of info.project.name === 'chromium' ? ['cyber', 'sansad', 'marine', 'atal'] : ['mahipalpur', 'redfort', 'atal', 'asiaafrika']) {
    if (!TRACKS.includes(id)) continue;
    expect(await cityOf(page, id, 'evening'), `npm run sight ${id}`).toBe(true);
    const out = await page.evaluate(() => {
      const g = window.__game, W = g.world, S = W.sight, R = g.renderer, t = g.track, cam = g.camera.clone();
      R.setAnimationLoop(null);
      for (const v of g._allAutos()) v.model.root.visible = false;
      const w = 640, h = 300, rt = new g.post.rtScene.constructor(w, h, { depthBuffer: true }), px = [0, 1].map(() => new Uint8Array(w * h * 4));
      const N = 24, lap = t.raceLength || t.length;
      let worst = 0, drawn = [0, 0], known = 0;
      R.info.autoReset = false;
      for (let k = 0; k < N; k++) {
        // (from all over the road, an auto's height to a jump's, looking ahead, aside and now and then back)
        const s = ((k + 0.37) * lap) / N, i = t.indexAt(s), f = t.frameAt(s, {}), d = -t.wallL[i] + 0.6 + ((k * 0.382) % 1) * (t.wallL[i] + t.wallR[i] - 1.2);
        const yaw = Math.sin(k * 2.1) * 0.45 + (k % 8 === 7 ? Math.PI : 0), c = Math.cos(yaw), n = Math.sin(yaw), up = 1.6 + ((k * 0.618) % 1) * 3.8;
        cam.position.set(f.x + f.rx * d, f.y + up, f.z + f.rz * d);
        cam.lookAt(cam.position.x + (f.tx * c + f.rx * n) * 20, cam.position.y + 1, cam.position.z + (f.tz * c + f.rz * n) * 20);
        cam.fov = 72;
        cam.aspect = w / h;
        cam.near = 1;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld(true);
        for (const on of [0, 1]) {
          W.sight = on ? S : null;
          W.update(0, cam, cam.position);
          R.info.reset();
          R.setRenderTarget(rt);
          R.clear();
          R.render(g.scene, cam);
          drawn[on] += R.info.render.calls;
          R.readRenderTargetPixels(rt, 0, 0, w, h, px[on]);
        }
        if (W.cell >= 0) known++;
        let off = 0;
        for (let j = 0; j < px[0].length; j += 4) if (Math.abs(px[0][j] - px[1][j]) + Math.abs(px[0][j + 1] - px[1][j + 1]) + Math.abs(px[0][j + 2] - px[1][j + 2]) > 24) off++;
        worst = Math.max(worst, off);
      }
      R.info.autoReset = true;
      R.setRenderTarget(null);
      rt.dispose();
      return { worst, share: drawn[1] / drawn[0], known: known / N };
    });
    expect(out.worst, `${id}: pixels of 192,000 that differ`).toBeLessThan(60);
    expect(out.share, `${id}: of the draw calls`).toBeLessThan(0.92);
    expect(out.known, `${id}: places the file knows`).toBeGreaterThan(0.9);
  }
});
