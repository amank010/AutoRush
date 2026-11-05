import { test, expect, boot, capture } from './helpers.js';

/** A real race on this track (its city bought if it has to be), then the game stepped by hand. */
async function raceOn(page, track, query = '') {
  await boot(page, `police=off&${query}`);
  await page.evaluate((track) => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.profile.cityPurchases.delhi = { price: 1, at: 1 };
    g.profile.cities.add('delhi');
    g.settings.city = ['cyber', 'nh48', 'mahipalpur'].includes(track) ? 'gurugram' : 'delhi';
    g.params.set('track', track);
    g.startRace();
  }, track);
  await page.waitForFunction(() => window.__game.state === 'countdown');
  const on = await page.evaluate(() => {
    const g = window.__game;
    while (g.state !== 'race') g.update(1 / 60);
    g.autopilot = null;
    for (const v of g.vehicles) if (v !== g.player) v.absent = true;
    return g.track.layout.id;
  });
  expect(on).toBe(track);
}

test('a lamp knocked down takes its pool of light on the road with it', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'game logic');
  await raceOn(page, 'redfort');
  const out = await page.evaluate(() => {
    const g = window.__game;
    const so = g.world.solids;
    const br = so.breakables.find((b) => b.lamp && b.ranges.some((r) => r.b.key === 'pool'));
    const pool = br.ranges.find((r) => r.b.key === 'pool');
    const P = pool.b.mesh.geometry.attributes.position;
    const span = () => {
      let lo = Infinity, hi = -Infinity;
      for (let i = pool.v0; i < pool.v1; i++) { lo = Math.min(lo, P.getX(i)); hi = Math.max(hi, P.getX(i)); }
      return hi - lo;
    };
    const before = span();
    so._break(br, g.player, 12);
    g.update(1 / 60);
    return { lamps: so.breakables.filter((b) => b.lamp).length, withPool: so.breakables.filter((b) => b.lamp && b.ranges.some((r) => r.b.key === 'pool')).length, before, after: span(), broken: br.broken };
  });
  expect(out.withPool).toBeGreaterThan(0);
  expect(out.broken).toBe(true);
  expect(out.before).toBeGreaterThan(1);
  expect(out.after).toBeLessThan(0.01);
});

for (const track of ['sansad', 'cp', 'kartavya', 'redfort']) {
  test(`${track}: no metro gate stands on a road or a shortcut's lane`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', 'game logic');
    await raceOn(page, track);
    const out = await page.evaluate(() => {
      const g = window.__game;
      const tr = g.track;
      const half = Math.hypot(10.5, 12) / 2; // (metroKiosk's footprint, corner to corner)
      return g.world.landmarks.filter((l) => / gate$/.test(l.name)).map((l) => {
        let lane = Infinity;
        for (const sc of tr.shortcuts || []) for (let k = 0; k < sc.N; k++) lane = Math.min(lane, Math.hypot(sc.x[k] - l.x, sc.z[k] - l.z) - sc.halfWidth);
        const i = tr._globalNearest(l.x, l.z);
        return { name: l.name, lane: lane - half, road: Math.hypot(tr.x[i] - l.x, tr.z[i] - l.z) - half - tr.halfWidth };
      });
    });
    expect(out.length).toBeGreaterThan(0);
    for (const gate of out) {
      expect(gate.lane, `${gate.name}: clear of the lanes`).toBeGreaterThan(0);
      expect(gate.road, `${gate.name}: clear of the road`).toBeGreaterThan(0);
    }
  });
}

for (const [track, names] of [['cyber', ['Belvedere Towers', 'DLF Phase 2', 'Moulsari Avenue', 'Phase 3', 'Cyber City']], ['nh48', ['Belvedere Towers', 'DLF Phase 2', 'Moulsari Avenue', 'Phase 3', 'Cyber City']]]) {
  test(`${track}: every station lies along its viaduct, and the viaduct has no knots`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', 'game logic');
    await raceOn(page, track);
    const out = await page.evaluate(() => {
      const list = window.__game.world.stationBoxes;
      const P = list[0].path;
      const V = P.p[0].constructor;
      const a = new V(), b = new V(), c = new V();
      let worst = 0;
      for (let u = 8; u < P.length - 8; u += 4) {
        P.at(u - 8, a); P.at(u, b); P.at(u + 8, c);
        let dh = Math.abs(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z));
        if (dh > Math.PI) dh = 2 * Math.PI - dh;
        worst = Math.max(worst, dh);
      }
      return { stations: list.map((s) => ({ name: s.name, wander: s.wander })), worst: worst * 57.3 };
    });
    for (const name of names) expect(out.stations.map((s) => s.name), `${name} is built`).toContain(name);
    for (const s of out.stations) expect(s.wander, `${s.name}: the box lies along the rails`).toBeLessThanOrEqual(1.6);
    expect(out.worst, 'no knot in the viaduct').toBeLessThan(35);
  });
}

test('NH-48: over the expressway median to the far lanes and back, with a barrier beyond', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'game logic');
  await raceOn(page, 'nh48');
  const out = await page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    const tr = g.track;
    // well inside an open stretch beside the expressway, a spot with nothing solid
    // on the way over and back (the verges' trees and lamps are meant to be solid)
    const LEG = 60;
    const clearAt = (s) => {
      const k0 = tr.indexAt(s);
      if (!tr.exD[k0]) return false;
      for (let ds = -4; ds <= LEG * 2; ds += 2) {
        const k = tr.indexAt(s + ds);
        if (!tr.exD[k] || tr.wallR[k] < tr.exD[k] - 1) return false;
        const f = tr.frameAt(s + ds, {});
        const t = Math.abs(ds - LEG) / LEG; // over, then back: a V across the road
        const d = tr.exD[k] - 2 + (tr.halfWidth - 2 - (tr.exD[k] - 2)) * Math.min(1, t);
        if (g.world.solids.matNear(f.x + f.rx * d, f.z + f.rz * d, 3)) return false;
      }
      return true;
    };
    let start = 0;
    for (const run of tr.twoWay.slice().sort((a, b) => b.n - a.n)) {
      for (let off = 100; off < run.n - 200 && !start; off += 5) {
        const s = (run.i0 + off) * tr.ds;
        if (clearAt(s)) start = s;
      }
    }
    const f = tr.frameAt(start, {});
    p.place(start, tr.halfWidth - 2);
    p.vx = f.tx * 20;
    p.vz = f.tz * 20;
    const exD = tr.exD[tr.indexAt(start)];
    // steered by the keys alone, as a player would: hold a line about 25 degrees off the road's
    const hold = (rel) => {
      const k = p.proj.index;
      let e = rel - (p.heading - Math.atan2(tr.tx[k], tr.tz[k]));
      e = Math.atan2(Math.sin(e), Math.cos(e));
      g.input.keys.delete('left');
      g.input.keys.delete('right');
      if (e > 0.04) g.input.keys.add('left');
      else if (e < -0.04) g.input.keys.add('right');
    };
    g.input.keys.add('up');
    let most = 0;
    let wallGap = Infinity;
    for (let t = 0; t < 6 && most < exD - 2; t += 1 / 60) {
      hold(-0.44);
      g.update(1 / 60);
      most = Math.max(most, p.proj.d);
      wallGap = Math.min(wallGap, tr.wallR[p.proj.index] - p.proj.d);
    }
    let least = most;
    for (let t = 0; t < 6 && least > tr.halfWidth - 2; t += 1 / 60) {
      hold(0.44);
      g.update(1 / 60);
      least = Math.min(least, p.proj.d);
    }
    g.input.keys.clear();
    return { exD, start, most, least, wallGap, hw: tr.halfWidth };
  });
  expect(out.start, 'a clear stretch to test on').toBeGreaterThan(0);
  expect(out.most, 'reaches the far lanes').toBeGreaterThan(out.exD - out.hw);
  expect(out.least, 'and comes back').toBeLessThan(out.hw);
  expect(out.wallGap, 'never past the barrier').toBeGreaterThanOrEqual(-0.2);
});
