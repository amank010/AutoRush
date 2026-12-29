import { test, expect, boot, ABROAD } from './helpers.js';

const raceOn = (page, track) => page.evaluate(async (track) => {
  const g = window.__game;
  g.profile.cityPurchases.delhi = { price: 1, at: 1 };
  g.profile.cities.add('delhi');
  g.profile.cityPurchases.mumbai = { price: 1, at: 1 };
  g.profile.cities.add('mumbai');
  g.profile.cityPurchases.bengaluru = { price: 1, at: 1 };
  g.profile.cities.add('bengaluru');
  g.profile.cityPurchases.manali = { price: 1, at: 1 };
  g.profile.cities.add('manali');
  g.profile.cityPurchases.bandung = { price: 1, at: 1 };
  g.profile.cities.add('bandung');
  g.profile.cityPurchases.bangkok = { price: 1, at: 1 };
  g.profile.cities.add('bangkok');
  g.settings.city = ['cyber', 'nh48', 'mahipalpur'].includes(track) ? 'gurugram' : ({ marine: 'mumbai', indiranagar: 'bengaluru', atal: 'manali', asiaafrika: 'bandung', yaowarat: 'bangkok' })[track] || 'delhi';
  g.params.set('track', track);
  g.startRace();
  for (let i = 0; i < 2400 && g.state !== 'race' && g.state !== 'countdown'; i++) await new Promise((r) => setTimeout(r, 50));
  return g.state;
}, track);

test.describe('people', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'chromium', 'chromium covers the assets; the phone project runs the rest of the suite with them');
  });

  test('the crowd at Jantar Mantar is real bodies, a level of detail by distance, animated on the GPU', async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=0.5');
    await raceOn(page, 'sansad');
    const r = await page.evaluate(() => {
      const g = window.__game;
      const C = g.world.crowds.slice().sort((a, b) => b.items.length - a.items.length)[0]; // (the protest's)
      const bodies = new Set(C.items.map((i) => i.body));
      const clips = new Set(C.items.map((i) => i.clip));
      const mesh = Object.values(C.meshes).flat();
      // everyone near the middle of the crowd: pick as the camera there would
      const it = C.items[Math.floor(C.items.length / 2)];
      g.camera.position.set(it.x + 6, 2, it.z + 6);
      g.camera.lookAt(it.x, 1, it.z);
      g.camera.updateMatrixWorld(true);
      C.lastCam.set(1e9, 0, 0);
      C.pick(g.camera);
      return { n: C.items.length, bodies: [...bodies], clips: [...clips], drawn: mesh.reduce((a, m) => a + m.count, 0), near: mesh.filter((m) => m.count && m.geometry.index.count > 3000).length, crowd: g.world.crowdCount };
    });
    expect(r.n).toBeGreaterThan(100);
    expect(r.bodies.length).toBeGreaterThanOrEqual(4);
    expect(r.bodies).toContain('police');
    expect(r.clips).toEqual(expect.arrayContaining(['sit', 'hold', 'atEase']));
    expect(r.drawn).toBeGreaterThan(20);
    expect(r.near).toBeGreaterThan(0);
  });

  test("who's out: nobody in the rain, fewer at night (but those at work), and everybody back when it clears", async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=0.5');
    await raceOn(page, 'sansad'); // (the protest at Jantar Mantar: hundreds of people, its constables, the stalls)
    const r = await page.evaluate(() => {
      const g = window.__game;
      const crowds = g.world.crowds;
      const all = crowds.reduce((a, c) => a + c.items.length, 0);
      const work = crowds.reduce((a, c) => a + c.items.filter((i) => i.work).length, 0);
      const spots = g.world.people.length;
      // drawn as the camera over the protest would see them
      const C = crowds.slice().sort((a, b) => b.items.length - a.items.length)[0];
      const it = C.items[Math.floor(C.items.length / 2)];
      const look = () => {
        g.camera.position.set(it.x + 10, 5, it.z + 10);
        g.camera.lookAt(it.x, 1, it.z);
        g.camera.updateMatrixWorld(true);
        let drawn = 0;
        for (const c of crowds) {
          c.pick(g.camera);
          for (const m of Object.values(c.meshes || {}).flat()) drawn += m.visible ? m.count : 0;
        }
        return drawn;
      };
      const out = {};
      for (const [k, time, rain] of [['evening', 'sunset', false], ['morning', 'morning', false], ['night', 'night', false], ['rain', 'sunset', true], ['nightRain', 'night', true], ['clear', 'sunset', false]]) {
        g._applyLook(time, rain);
        out[k] = {
          out: crowds.reduce((a, c) => a + c.items.filter((i) => c.out(i)).length, 0),
          working: crowds.reduce((a, c) => a + c.items.filter((i) => i.work && c.out(i)).length, 0),
          drawn: look(),
        };
      }
      return { all, work, out, spots, spotsAfter: g.world.people.length, police: crowds.flatMap((c) => c.items).filter((i) => i.body === 'police').every((i) => i.work) };
    });
    expect(r.all).toBeGreaterThan(100);
    expect(r.work).toBeGreaterThan(5);
    expect(r.police, 'the police are at work').toBe(true);
    for (const k of ['evening', 'morning', 'clear']) expect(r.out[k].out, k).toBe(r.all);
    expect(r.out.evening.drawn).toBeGreaterThan(20);
    // at night, fewer: everyone at work still there, a share of the rest
    expect(r.out.night.working).toBe(r.work);
    expect(r.out.night.out).toBeLessThan(r.all * 0.55);
    expect(r.out.night.out).toBeGreaterThan(r.work);
    expect(r.out.night.drawn).toBeLessThan(r.out.evening.drawn);
    expect(r.out.night.drawn).toBeGreaterThan(0);
    // in the rain, nobody at all
    for (const k of ['rain', 'nightRain']) expect(r.out[k], k).toEqual({ out: 0, working: 0, drawn: 0 });
    expect(r.out.clear.drawn).toBe(r.out.evening.drawn);
    // (only who's drawn changes: everyone keeps their place, so the street is built the same)
    expect(r.spotsAfter).toBe(r.spots);
  });

  test('every track has people about, and the autos carry drivers', async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=0.5');
    await raceOn(page, 'cyber');
    const r = await page.evaluate(() => {
      const g = window.__game;
      const v = g.fleet[0];
      const near = v.model.detail.peopleNear;
      const far = v.model.detail.peopleFar;
      return { people: g.world.people.length, tris: near.geometry.index.count / 3, farTris: far.geometry.index.count / 3 };
    });
    expect(r.people).toBeGreaterThan(10);
    expect(r.tris).toBeGreaterThan(1500);
    expect(r.farTris).toBeLessThan(r.tris);
  });

  test('nobody stands where an auto can drive: no invisible wall closes NH-48 on the way to the expressway', async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=0.5');
    await raceOn(page, 'nh48');
    const r = await page.evaluate(() => {
      const tr = window.__game.track;
      const bad = [];
      for (const { i0, n } of tr.twoWay) {
        // (past the barriers easing the far side open at either end)
        for (let k = 90; k < n - 150; k++) {
          const i = (i0 + k) % tr.N;
          if (tr.wallR[i] < tr.exD[i] - 2 && tr.exD[i] > 0 && !tr.eased[i]) bad.push([i, +tr.wallR[i].toFixed(1), +tr.exD[i].toFixed(1)]);
        }
      }
      return { runs: tr.twoWay.length, bad: bad.slice(0, 8), n: bad.length };
    });
    expect(r.runs).toBeGreaterThan(0);
    expect(r.bad, 'walls short of the expressway').toEqual([]);
  });

  test('a phone and a desktop lay out the same street: props, walls, signals, nitro and what an auto can hit', async ({ page }) => {
    // (online, each browser knocks down what a friend's auto runs into on its own copy of the street)
    test.setTimeout(300_000);
    const layout = (p) => p.evaluate(() => {
      const g = window.__game;
      const tr = g.track;
      const so = g.world.solids;
      const pj = { index: 0, s: 0, d: 0, y: 0 };
      const r2 = (v) => Math.round(v * 100) / 100;
      const near = so.colliders.filter((c) => {
        tr.project(c.x, c.z, -1, pj);
        const wall = (pj.d < 0 ? tr.wallL : tr.wallR)[pj.index];
        return Math.abs(pj.d) - Math.max(c.hx, c.hz) < wall + 0.5;
      });
      return {
        props: so.breakables.map((b) => `${b.kind} ${r2(b.x)} ${r2(b.z)}`),
        solid: near.map((c) => `${c.mat} ${r2(c.x)} ${r2(c.z)} ${r2(c.hx)} ${r2(c.hz)}`),
        walls: [...tr.wallL, ...tr.wallR].map(r2),
        signals: g.world.signals.lights.map((l) => `${r2(l.x)} ${r2(l.z)} ${r2(l.phase)}`),
        nitro: g.pickups.items.map((it) => `${r2(it.s)} ${r2(it.d)}`),
        stations: g.world.stationNames.map((n) => `${n.key} ${r2(n.x)} ${r2(n.z)}`),
        people: g.world.people.length,
        drawn: g.world.crowdCount,
      };
    });
    const desktop = await page.context().newPage();
    await desktop.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (route) => route.fulfill({ status: 200, body: '' }));
    for (const track of ['sansad', 'cyber']) {
      await boot(page, 'police=off&quality=lite&dpr=0.5');
      await boot(desktop, 'police=off&quality=full&dpr=0.5');
      await raceOn(page, track);
      await raceOn(desktop, track);
      const [phone, full] = [await layout(page), await layout(desktop)];
      expect(phone.props, `${track}: props`).toEqual(full.props);
      expect(phone.solid, `${track}: what an auto can hit`).toEqual(full.solid);
      expect(phone.walls, `${track}: walls`).toEqual(full.walls);
      expect(phone.signals, `${track}: signals`).toEqual(full.signals);
      expect(phone.nitro, `${track}: nitro`).toEqual(full.nitro);
      expect(phone.stations, `${track}: stations`).toEqual(full.stations);
      expect(phone.people, `${track}: where people stand`).toEqual(full.people);
      expect(phone.drawn, `${track}: a phone draws fewer`).toBeLessThan(full.drawn * 0.8);
    }
    await desktop.close();
  });

  test('a city raced after another is the one it is by itself: who is in its streets, its bus stops, its trees, whatever is solid', async ({ page }) => {
    // (28 Dec 2026: Gurugram's crowd stayed on the world, and whichever city was raced after it had
    // nobody in its streets and bus stops nobody could see: World.js, PARK_KEYS)
    test.setTimeout(300_000);
    const street = () => page.evaluate(() => {
      const g = window.__game, W = g.world, tr = g.track, r2 = (v) => Math.round(v * 100) / 100;
      // (what is drawn there, but for the people: how many of them are drawn close by goes by where the camera is)
      let props = 0;
      W.content.getObjectByName('streetProps').traverse((o) => {
        if (o.isMesh && !o.geometry.isInstancedBufferGeometry) props += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
      });
      return {
        track: tr.layout.id,
        people: W.people.map(([x, z]) => `${r2(x)} ${r2(z)}`),
        crowds: W.crowds.map((c) => c.items.length),
        solid: W.solids.colliders.map((c) => `${c.mat} ${r2(c.x)} ${r2(c.z)} ${r2(c.hx)} ${r2(c.hz)}`),
        walls: [...tr.wallL, ...tr.wallR].map(r2),
        trees: W.treeCount,
        props,
      };
    });
    await boot(page);
    expect(await page.evaluate(() => {
      const p = window.__game.profile;
      p.add(100000);
      return ['delhi', 'mumbai'].map((c) => !!p.unlockCity(c));
    }), 'both cities bought').toEqual([true, true]);
    for (const track of ['cp', 'marine']) {
      await boot(page, `police=off&quality=full&dpr=0.5&view=track&track=${track}`); // (the first one built on its page)
      const alone = await street();
      expect(alone.track).toBe(track);
      expect(alone.crowds.reduce((a, n) => a + n, 0), `${track}: people about`).toBeGreaterThan(10);
      await boot(page, 'police=off&quality=full&dpr=0.5'); // (Cyber City behind the home screen)
      await raceOn(page, track);
      const after = await street();
      for (const k of Object.keys(alone)) expect(after[k], `${track} after Cyber City: ${k}`).toEqual(alone[k]);
    }
  });

  test('whoever sits, sits on the seat, whole and covered: legs on the cushion, not through it; no skin below the lap; nobody in a long garment sits on the ground', async ({ page }) => {
    test.setTimeout(240_000);
    await boot(page, 'police=off&quality=full&dpr=0.5');
    await raceOn(page, 'cyber');
    const autos = await page.evaluate(() => {
      const KIND = { skin: 0, pants: 2 };
      // the heights at which a geometry's triangles cross the vertical line through (x, z)
      const hits = (g, x, z, keep = () => true) => {
        const out = [];
        const p = g.attributes.position.array;
        const idx = g.index ? g.index.array : null;
        const n = idx ? idx.length : p.length / 3;
        for (let t = 0; t < n; t += 3) {
          const [a, b, c] = idx ? [idx[t], idx[t + 1], idx[t + 2]] : [t, t + 1, t + 2];
          if (!keep(a)) continue;
          const bx = p[b * 3] - p[a * 3], bz = p[b * 3 + 2] - p[a * 3 + 2];
          const cx = p[c * 3] - p[a * 3], cz = p[c * 3 + 2] - p[a * 3 + 2];
          const d = bx * cz - cx * bz;
          if (Math.abs(d) < 1e-9) continue;
          const dx = x - p[a * 3], dz = z - p[a * 3 + 2];
          const w = (dx * cz - cx * dz) / d;
          const u = (bx * dz - dx * bz) / d;
          if (w < 0 || u < 0 || w + u > 1) continue;
          out.push(p[a * 3 + 1] + w * (p[b * 3 + 1] - p[a * 3 + 1]) + u * (p[c * 3 + 1] - p[a * 3 + 1]));
        }
        return out;
      };
      return window.__game.fleet.map((v) => {
        const near = v.model.detail.peopleNear;
        const inks = new Set(v.model.detail.inks);
        const auto = near.parent.children.filter((o) => o.isMesh && o !== near && o !== v.model.detail.peopleFar && !inks.has(o)).map((o) => o.geometry);
        const G = near.geometry;
        const P = G.attributes.position.array;
        const K = G.attributes.uv.array;
        const kind = (i) => Math.round(K[i * 2]);
        // how far the underside of a thigh is over the seat under it (null: nobody sits here)
        const clearance = (x, z) => {
          const thigh = hits(G, x, z, (i) => kind(i) === KIND.pants).filter((y) => y > 0.6);
          if (!thigh.length) return null;
          // (the seat: the auto's highest surface below the shoulders, and within a hand of the thigh:
          // Dr. D's breastplate, drdKit.js, hangs 20 cm over his lap and is no seat)
          const low = Math.min(...thigh);
          return low - Math.max(...auto.flatMap((g) => hits(g, x, z)).filter((y) => y < Math.min(1.05, low + 0.12)));
        };
        // (the back seat, from the ankles to below the fingertips resting on the lap: only legs can be there)
        let bare = 0;
        for (let i = 0; i < P.length / 3; i++) {
          if (kind(i) === KIND.skin && P[i * 3 + 2] < -0.2 && P[i * 3 + 1] > 0.62 && P[i * 3 + 1] < 0.8) bare++;
        }
        // (from the hips forward: the tuk-tuk's people sit further back, tuktukKit.js `seats`)
        const [hip, hips] = v.livery.kit === 'tuktuk' ? [-0.02, -0.99] : [0, -0.78];
        return {
          id: v.livery.id,
          bare,
          driver: [-0.1, 0.1].flatMap((x) => [0.05, 0.15, 0.25].map((z) => clearance(x, hip + z))),
          back: [0.2, 0.36, -0.2, -0.36].flatMap((x) => [0.08, 0.18].map((z) => clearance(x, hips + z))).filter((d) => d !== null),
        };
      });
    });
    for (const a of autos) {
      expect(a.bare, `${a.id}: skin below a passenger's lap`).toBe(0);
      // (a person sinks into a cushion by a centimetre, no more; and doesn't hover over it either)
      expect(a.driver.length, a.id).toBe(6);
      for (const d of [...a.driver, ...a.back]) {
        expect(d, `${a.id}: thighs over the seat, all of them there`).not.toBeNull();
        expect(d, `${a.id}: thighs into the seat`).toBeGreaterThan(-0.015);
        expect(d, `${a.id}: thighs hovering over the seat`).toBeLessThan(0.09);
      }
    }
    await boot(page, 'police=off&quality=lite&dpr=0.5');
    await raceOn(page, 'sansad');
    const sitting = await page.evaluate(() => window.__game.world.crowds.flatMap((c) => c.items).filter((i) => i.clip === 'sit').map((i) => i.body));
    expect(sitting.length).toBeGreaterThan(0);
    for (const body of sitting) expect(['saree', 'woman_kurta', 'woman_lehenga']).not.toContain(body);
  });

  test("a man's painted face in the crowd has its moustache under the nose (the atlas's rows the right way up)", async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page, 'police=off&quality=full&dpr=1');
    await raceOn(page, 'cyber');
    const dark = await page.evaluate(() => {
      const g = window.__game;
      const r = g.renderer;
      r.setAnimationLoop(null);
      const gl = r.getContext();
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const out = [];
      const crowd = g.world.crowds.find((c) => c.meshes && Object.keys(c.meshes).some((k) => k.startsWith('man_')));
      const key = Object.keys(crowd.meshes).find((k) => k.startsWith('man_'));
      const k0 = crowd.items.findIndex((i) => i.body === key);
      const src = crowd.meshes[key][0];
      const G = src.geometry;
      const P = G.attributes.position.array;
      const I = G.attributes.aInfo.array;
      // the front of the head, in the body's rest pose
      let [x0, x1, y0, y1, zt] = [9, -9, 9, -9, -9];
      for (let i = 0; i < P.length / 3; i++) {
        if (I[i * 4 + 2] < 0.5) continue;
        x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]);
        y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]);
        zt = Math.max(zt, P[i * 3 + 2]);
      }
      // (the faces with moustaches)
      for (const face of [0, 3, 5, 7]) {
        const scene = new g.scene.constructor();
        const m = src.clone();
        m.count = 1;
        m.visible = true;
        m.frustumCulled = false;
        m.instanceMatrix.array.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        m.instanceMatrix.needsUpdate = true;
        const d = crowd.data;
        G.attributes.iColors.array.set(d.colors.subarray(k0 * 4, k0 * 4 + 4));
        G.attributes.iMore.array.set([d.more[k0 * 4], face, 0.9, 0]);
        // (the clip's first frame, held)
        G.attributes.iAnim.array.set([d.anim[k0 * 4], d.anim[k0 * 4 + 1], 0, 0]);
        G.attributes.iColors.needsUpdate = G.attributes.iMore.needsUpdate = G.attributes.iAnim.needsUpdate = true;
        m.updateMatrixWorld(true);
        scene.add(m);
        scene.add(g.world.hemi.clone());
        const cam = g.camera.clone();
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        cam.fov = 14;
        cam.aspect = W / H;
        cam.position.set(cx, cy, zt + 1.6);
        cam.lookAt(cx, cy, zt);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld(true);
        r.setRenderTarget(null);
        r.setClearColor(0xffffff, 1);
        r.clear();
        r.render(scene, cam);
        // the lower half of the face, where a moustache would be: how much of it is near black
        const px = new Uint8Array(4 * W * H);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let lit = 0, black = 0;
        const midX = W / 2, midY = H / 2;
        const half = H * 0.24; // (the head fills about this much of the frame)
        for (let y = Math.floor(midY - half); y < midY; y++) {
          for (let x = Math.floor(midX - half * 0.6); x < midX + half * 0.6; x++) {
            const k = (y * W + x) * 4;
            if (px[k] > 240 && px[k + 1] > 240 && px[k + 2] > 240) continue; // (the clear colour)
            lit++;
            if (px[k] + px[k + 1] + px[k + 2] < 110) black++;
          }
        }
        out.push(lit ? black / lit : 0);
      }
      return out;
    });
    expect(Math.max(...dark), `dark share of each moustached face's lower half: ${dark.map((d) => d.toFixed(3))}`).toBeGreaterThan(0.02);
  });

  test('the far towers stand on the ground: the far skyline is drawn before the near one, whatever the camera does', async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=0.5');
    await raceOn(page, 'cyber');
    const order = await page.evaluate(() => window.__game.world.sky.skyline.layers.map((l) => [l.radius, l.mesh.renderOrder]));
    const [far, near] = [...order].sort((a, b) => b[0] - a[0]);
    expect(far[1]).toBeLessThan(near[1]);
  });

  test('people stand where there is a reason to, and signals where the map has them', async ({ page }) => {
    test.setTimeout(300_000);
    for (const track of ['cyber', 'nh48', 'mahipalpur', 'cp', 'redfort']) {
      await boot(page, 'police=off&quality=full&dpr=0.5');
      await raceOn(page, track);
      const r = await page.evaluate(async () => {
        const g = window.__game;
        const W = g.world;
        const tr = g.track;
        const scale = tr.layout.geo.scale;
        const nodes = tr.geo.signals;
        const pj = { index: 0, s: 0, d: 0, y: 0 };
        const mapped = nodes.flatMap(([x, z]) => {
          tr.project(x, z, -1, pj);
          return Math.abs(pj.d) / scale <= 50 ? [pj.s] : [];
        });
        const lights = W.signals.lights.map((l) => l.s);
        const stray = lights.filter((s) => !mapped.some((m) => Math.abs(tr.deltaS(s, m)) < 60));
        const items = W.crowds.flatMap((c) => c.items);
        // round a cart, a stall, a bus shelter or a shop's door, at a metro station, at a signal's
        // crossing, or before a monument, on its forecourt (the Red Fort's visitors). (Whoever walks is on their way somewhere, up on a balcony they are at home:
        // Gurugram's footpaths and its gali, 28 Dec 2026.)
        const lonely = items.filter((i) => !i.walk && i.y < 2 && !(
          W.gatherings.some(([x, z]) => Math.hypot(x - i.x, z - i.z) < 6)
          || W.stationNames.some((n) => Math.hypot(n.x - i.x, n.z - i.z) < 48)
          || W.signals.lights.some((l) => Math.hypot(l.x - i.x, l.z - i.z) < 24) // (the pole's on one kerb, they may wait on the other)
          || (W.courts || []).some((c) => (tr.project(i.x, i.z, c.i, pj), Math.abs(tr.deltaS(pj.s, c.i * tr.ds)) < c.half + 1 && pj.d * c.side > 12 && pj.d * c.side < c.far))
        )).map((i) => [Math.round(i.x), Math.round(i.z), i.clip, i.body]);
        // (nor a fruit cart, a chai stall or a pani-puri man's tricycle by the road with nobody at it:
        // NH-48 had five, on the verge where nobody may stand)
        const empty = W.solids.breakables.filter((b) => {
          tr.project(b.x, b.z, -1, pj);
          return b.kind === 'cart' && Math.abs(pj.d) < 16 && !W.people.some(([x, z]) => Math.hypot(x - b.x, z - b.z) < 3);
        }).map((b) => [Math.round(b.x), Math.round(b.z)]);
        return { lights: lights.length, stray, people: items.length, lonely: lonely.slice(0, 6), lonelyN: lonely.length, empty };
      });
      expect(r.lights, `${track}: has real signals`).toBeGreaterThan(0);
      expect(r.stray, `${track}: signals not on the map`).toEqual([]);
      expect(r.people, `${track}: people about`).toBeGreaterThan(10);
      expect(r.lonelyN, `${track}: people standing about with nothing near them ${JSON.stringify(r.lonely)}`).toBe(0);
      expect(r.empty, `${track}: carts and stalls with nobody at them`).toEqual([]);
    }
  });

  test('Diwali only dresses the street: what an auto can hit, and where people stand, are the same without it', async ({ page }) => {
    test.setTimeout(240_000);
    const street = async (festival) => {
      await boot(page, `police=off&quality=lite&dpr=0.5&festival=${festival}`);
      await raceOn(page, 'cp');
      return page.evaluate(() => {
        const W = window.__game.world;
        const r2 = (n) => Math.round(n * 100) / 100;
        return {
          dressed: !!W.content.getObjectByName('diwali'),
          solid: W.solids.colliders.map((c) => `${r2(c.x)} ${r2(c.z)} ${r2(c.hx)} ${r2(c.hz)}`),
          people: W.people.map(([x, z]) => `${r2(x)} ${r2(z)}`),
          lights: W.signals.lights.map((l) => `${r2(l.x)} ${r2(l.z)} ${r2(l.phase)}`),
          greeting: getComputedStyle(document.querySelector('.home-top .logo-festive')).display,
        };
      });
    };
    const on = await street('diwali');
    const off = await street('off');
    expect(on.dressed).toBe(true);
    expect(off.dressed).toBe(false);
    expect(off.greeting).toBe('none');
    expect(on.solid).toEqual(off.solid);
    expect(on.people).toEqual(off.people);
    expect(on.lights).toEqual(off.lights);
  });

  test('nobody and nothing stands on the road, and no cart is left alone, on any track', async ({ page }) => {
    test.setTimeout(300_000);
    for (const track of ['cyber', 'nh48', 'mahipalpur', 'sansad', 'cp', 'kartavya', 'redfort', 'cpc', 'marine', 'indiranagar', 'atal', ...ABROAD]) {
      await boot(page, 'police=off&quality=lite&dpr=0.5');
      await raceOn(page, track);
      const on = await page.evaluate(() => {
        const g = window.__game;
        const tr = g.track;
        const pj = { index: 0, s: 0, d: 0, y: 0 };
        const out = [];
        for (const [x, z, y = 0] of g.world.people) {
          tr.project(x, z, -1, pj);
          // (crossing by a foot bridge, 6 m over the autos)
          if (y > tr.y[pj.index] + 4) continue;
          // (a road passing overhead isn't in the way: only one at their own level; its own width there)
          if (Math.abs(pj.d) < tr.hwAt(pj.index) + 0.3 && tr.y[pj.index] < 1) out.push(['road', Math.round(x), Math.round(z), +pj.d.toFixed(1)]);
          // nor in a shortcut's lane, where the player can drive
          for (const sc of tr.shortcuts || []) {
            let hit = false;
            for (let k = 0; k < sc.N && !hit; k++) hit = Math.hypot(sc.x[k] - x, sc.z[k] - z) < sc.halfWidth + 0.3;
            if (hit) out.push(['lane', Math.round(x), Math.round(z)]);
          }
        }
        // nor in a pond or a canal (India Gate's visitors stood in one, 28 Dec 2026), under a road as it may run
        const ponds = g.world.waters || [];
        const wet = (x, z) => ponds.some(({ P }) => {
          let c = false;
          for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c;
          return c;
        });
        for (const [x, z, y = 0] of g.world.people) if (y < 3 && wet(x, z)) out.push(['in the water', Math.round(x), Math.round(z)]);
        // and nothing solid across the race road's lanes, at the height of an auto (rivals use them all)
        const so = g.world.solids;
        for (const c of so.colliders) {
          tr.project(c.x, c.z, -1, pj);
          // (a sprint's road beyond its barricades is closed: they stand across it, as they should)
          if (tr.isClosed?.(pj.s)) continue;
          const ground = tr.y[pj.index];
          // (the road's own width there: a city's streets aren't all the standard width, track.hwAt)
          if (Math.abs(pj.d) < tr.hwAt(pj.index) - 0.4 && c.y0 < ground + 1.9 && c.y1 > ground + 0.3 && !(c.br >= 0)) out.push(['solid', c.mat, Math.round(c.x), Math.round(c.z), +pj.d.toFixed(1), +pj.s.toFixed(0)]);
        }
        // nor a cart or a stall anywhere with nobody at it (nine of them stood so in Kolkata and Bengaluru)
        for (const c of so.breakables) if (c.kind === 'cart' && !g.world.people.some(([x, z]) => Math.hypot(x - c.x, z - c.z) < 3)) {
          tr.project(c.x, c.z, -1, pj);
          out.push(['nobody at the cart', Math.round(pj.s), +pj.d.toFixed(1)]);
        }
        return out;
      });
      expect(on, `${track}: on the road`).toEqual([]);
    }
  });

  test('the camera passes step down without a fault, and back up', async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=0.5');
    await raceOn(page, 'cyber');
    const r = await page.evaluate(() => {
      const g = window.__game;
      const tiers = [];
      for (const t of [2, 1, 0, 2]) {
        g.post.setTier(t);
        g.post.render(g.scene, g.camera, 1 / 60);
        g.post.render(g.scene, g.camera, 1 / 60);
        tiers.push([t, !!g.post.lensMat, !!g.post.aoMat]);
      }
      return tiers;
    });
    expect(r).toEqual([[2, true, true], [1, true, false], [0, false, false], [2, true, true]]);
  });

  test('quality steps down once if it helps, and never flips back and forth on a slow machine', async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=1.5');
    const r = await page.evaluate(() => {
      const g = window.__game;
      g.renderer.setAnimationLoop(null);
      const tiers = [];
      const st = g.post.setTier.bind(g.post);
      g.post.setTier = (t) => { tiers.push(t); st(t); };
      const pr = [];
      const rs = g.resize.bind(g);
      g.resize = () => { pr.push(g.pixelRatio); rs(); };
      g.pixelRatio = g.maxPixelRatio = 1.5;
      // a machine that stays slow whatever it's given: 30 s of 30 ms frames
      g.qSum = g.qN = 0;
      g.qTrial = null;
      g.qDone = false;
      g.qTierDone = false;
      for (let i = 0; i < 1000; i++) g._adaptQuality(0.03);
      return { tiers, pr, done: g.qDone, tier: g.post.tier, ratio: g.pixelRatio };
    });
    expect(r.tiers, 'one try, undone').toEqual([1, 2]);
    expect(r.pr, 'one try at resolution, undone').toEqual([1.25, 1.5]);
    expect(r.done).toBe(true);
    expect(r.tier).toBe(2);
    expect(r.ratio).toBe(1.5);
  });

  test('a slow phone keeps its smooth edges: resolution is what steps down', async ({ page }) => {
    await boot(page, 'police=off&quality=lite&dpr=1.5');
    const r = await page.evaluate(() => {
      const g = window.__game;
      g.renderer.setAnimationLoop(null);
      const pr = [];
      const rs = g.resize.bind(g);
      g.resize = () => { pr.push(g.pixelRatio); rs(); };
      g.pixelRatio = g.maxPixelRatio = 1.5;
      g.qSum = g.qN = 0;
      g.qTrial = null;
      for (let i = 0; i < 1000; i++) g._adaptQuality(0.03);
      return { pr, done: g.qDone, edges: g.post.edges, ratio: g.pixelRatio };
    });
    expect(r.pr, 'one try at resolution, undone').toEqual([1.25, 1.5]);
    expect(r).toMatchObject({ done: true, edges: true, ratio: 1.5 });
  });

  test('the phone renderer smooths its edges: the picture survives the pass, a resize and turning it off', async ({ page }) => {
    await boot(page, 'police=off&quality=lite&dpr=1');
    await page.evaluate(() => window.__game.startRace());
    await page.waitForFunction(() => window.__game.state === 'race');
    const measure = () => page.evaluate(() => {
      const g = window.__game;
      g._qaDraw(g.scene, g.camera, 1 / 60);
      const can = g.renderer.domElement;
      const c = document.createElement('canvas');
      c.width = can.width;
      c.height = can.height;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(can, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      // how bright, and how hard the steps from each pixel to the next
      let sum = 0;
      let jumps = 0;
      for (let i = 0; i < d.length - 4; i += 4) {
        const l = d[i] + d[i + 1] + d[i + 2];
        sum += l;
        if (Math.abs(l - (d[i + 4] + d[i + 5] + d[i + 6])) > 150) jumps++;
      }
      return { size: [can.width, can.height], bright: sum / (d.length / 4) / 765, jumps, on: g.post.edges, rt: g.post.rtPicture ? [g.post.rtPicture.width, g.post.rtPicture.height] : null };
    });
    const on = await measure();
    expect(on.on).toBe(true);
    expect(on.rt).toEqual(on.size);
    expect(on.bright, 'a picture, not a black screen').toBeGreaterThan(0.08);
    await page.evaluate(() => window.__game.post.setEdges(false));
    const off = await measure();
    expect(off.rt).toBe(null);
    expect(off.bright).toBeGreaterThan(0.08);
    expect(on.jumps, 'fewer hard steps with it').toBeLessThan(off.jumps);
    await page.evaluate(() => window.__game.post.setEdges(true));
    await page.setViewportSize({ width: 500, height: 800 });
    await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(500);
    const again = await measure();
    expect(again.rt, 'follows the screen').toEqual(again.size);
    expect(again.bright).toBeGreaterThan(0.08);
  });

  test('the full renderer has no edge pass: MSAA does that job', async ({ page }) => {
    await boot(page, 'police=off&quality=full&dpr=1');
    expect(await page.evaluate(() => [window.__game.post.edges, window.__game.post.rtPicture ?? null])).toEqual([false, null]);
  });

  test('every nitro can stands where the asphalt plainly leads, and a driver on the race lanes gets there', async ({ page }) => {
    // (a player judges by what they see: a kerb, a footpath or a strip of grass in the way is no way at all,
    // even where an auto could bump over it)
    test.setTimeout(420_000);
    for (const track of ['cyber', 'nh48', 'mahipalpur', 'sansad', 'cp', 'kartavya', 'redfort', 'cpc', 'marine', 'indiranagar', 'atal', ...ABROAD]) {
      await boot(page, 'police=off&quality=lite&dpr=0.5');
      await raceOn(page, track);
      const r = await page.evaluate(() => {
        const g = window.__game, tr = g.track, so = g.world.solids, p = g.player, L = g.racing.lanes;
        const N = tr.N, DD = 0.5, R = 1.0, maxD = 45, W = Math.round((2 * maxD) / DD) + 1;
        const P = new g.camera.position.constructor();
        const free = new Uint8Array(N * W);
        for (let i = 0; i < N; i++) {
          for (let j = 0; j < W; j++) {
            const d = -maxD + j * DD;
            if (d < -tr.wallL[i] + 0.75 || d > tr.wallR[i] - 0.75) continue;
            if (g.debugGround(i, d) !== 'road') continue;
            tr.pointAt(i * tr.ds, d, P);
            if (so.clearAt(P.x, P.z, P.y, R)) free[i * W + j] = 1;
          }
        }
        // forward only, no more than 0.3 m sideways for each metre on, from anywhere on the race road's lanes
        const step = Math.max(1, Math.round((0.3 * tr.ds) / DD));
        const hwJ = Math.round((tr.halfWidth - 1) / DD), mid = Math.round(maxD / DD);
        const reach = new Uint8Array(N * W);
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < N; i++) {
            const prev = (i - 1 + N) % N;
            for (let j = 0; j < W; j++) {
              const k = i * W + j;
              if (!free[k]) { reach[k] = 0; continue; }
              let ok = Math.abs(j - mid) <= hwJ;
              for (let o = -step; o <= step && !ok; o++) if (j + o >= 0 && j + o < W && reach[prev * W + j + o]) ok = true;
              reach[k] = ok ? 1 : 0;
            }
          }
        }
        const noWay = [];
        for (const it of g.pickups.items) {
          const i = tr.indexAt(it.s), j = Math.round((it.d + maxD) / DD);
          let ok = false;
          for (let di = -2; di <= 2 && !ok; di++) for (let dj = -3; dj <= 3 && !ok; dj++) {
            if (j + dj >= 0 && j + dj < W && reach[((i + di + N) % N) * W + j + dj]) ok = true;
          }
          if (!ok) noWay.push([Math.round(it.s), +it.d.toFixed(1)]);
        }
        // and for real: on a race lane at racing speed, a thumb on the steering, for the gap and then the can
        g.renderer.setAnimationLoop(null);
        g.post.render = () => {};
        for (const v of g.vehicles) v.absent = v !== p;
        let target = null;
        g.autopilot = { update() {
          const c = p.controls;
          c.throttle = 1;
          c.brake = 0;
          c.nitro = c.drift = false;
          let e = Math.atan2(target.x - p.pos.x, target.z - p.pos.z) - p.heading;
          while (e > Math.PI) e -= 2 * Math.PI;
          while (e < -Math.PI) e += 2 * Math.PI;
          c.steer = Math.max(-1, Math.min(1, -e * 3));
        } };
        const point = (s, d) => {
          tr.pointAt(s, d, P);
          return { x: P.x, z: P.z };
        };
        const far = g.pickups.items.filter((it) => L.isFar(tr.indexAt(it.s), it.d));
        const missed = [];
        for (const it of far) {
          const s0 = it.s - 110;
          const f = tr.frameAt(s0, {});
          p.place(s0, 4);
          p.heading = Math.atan2(f.tx, f.tz);
          p.vx = f.tx * 27;
          p.vz = f.tz * 27;
          p.nitro = 0;
          p.crash = null;
          for (const o of g.pickups.items) {
            o.active = o === it;
            o.timer = o === it ? 0 : 99;
          }
          const gap = tr.openings.find((o) => {
            const past = tr.deltaS(o.s + o.n * tr.ds, it.s);
            return past >= 0 && past < 70;
          });
          const gapEnd = gap.s + gap.n * tr.ds;
          target = point(gap.s + (gap.n * tr.ds) / 2, tr.halfWidth + 2);
          let got = false;
          for (let t = 0; t < 60 * 9 && !got && !p.crash; t++) {
            if (tr.deltaS(gapEnd, p.proj.s) > -4) target = point(it.s, it.d);
            g.update(1 / 60);
            got = !it.active;
          }
          if (!got) missed.push([Math.round(it.s), +it.d.toFixed(1), p.crash ? 'crashed' : 'not reached']);
        }
        for (const o of g.pickups.items) {
          o.active = true;
          o.timer = 0;
        }
        p.crash = null;
        return { noWay, missed, far: far.length, cans: g.pickups.items.length, gaps: (tr.openings || []).length };
      });
      // (few and far apart since the weapons went down beside them: nitroSpots stations, 4 to 11 a lap)
      expect(r.cans, `${track}: canisters`).toBeGreaterThan(3);
      expect(r.noWay, `${track}: no way to them on asphalt`).toEqual([]);
      // (not the odd one a thumb overshoots: the way there must work)
      expect(r.missed.filter((m) => m[2] === 'crashed'), `${track}: crashed going for them`).toEqual([]);
      expect(r.missed.length, `${track}: of ${r.far} far side, missed ${JSON.stringify(r.missed)}`).toBeLessThanOrEqual(r.far * 0.25);
      if (!r.gaps) expect(r.far, `${track}: no gap in the median, no nitro across it`).toBe(0);
    }
  });

  test('a real station by the race road is a structure with its name on it, once to a track, and a driver reads it', async ({ page }) => {
    test.setTimeout(420_000);
    // (Gurugram's lines run overhead, so the road goes in under the station; Delhi's run underground, so it's the entrance)
    const expected = {
      cyber: ['st_mgroad', 'st_phase2', 'st_phase3', 'st_rapid_cyber', 'st_sikanderpur'],
      nh48: ['st_moulsari', 'st_rapid_cyber'],
      sansad: ['dst_centralsecretariat', 'dst_patelchowk'],
      cp: ['dst_barakhambharoad', 'dst_newdelhi', 'dst_rajivchowk'],
      kartavya: ['dst_centralsecretariat', 'dst_sevateerth'],
      redfort: ['dst_jamamasjid', 'dst_lalquila'],
    };
    for (const track of Object.keys(expected)) {
      await boot(page, 'police=off&quality=lite&dpr=0.5');
      await raceOn(page, track);
      const r = await page.evaluate(({ pixels }) => {
        const g = window.__game, tr = g.track, world = g.world, ren = g.renderer;
        const names = world.stationNames.map((n) => n.key);
        const boards = new Map();
        for (const n of world.stationNames) if (n.overRoad || n.gate) boards.set(n.key, tr._globalNearest(n.x, n.z) * tr.ds);
        const near = [...boards.keys()].sort();
        if (!pixels) return { names, near, read: {} };
        // the boards of each station in a colour of its own, the world in the way as usual
        g.renderer.setAnimationLoop(null);
        g.params.set('view', 'free');
        for (const v of g.vehicles) v.model.root.visible = false;
        g.pickups.group.visible = false;
        const sign = world.signMats.board;
        const meshes = [];
        g.scene.traverse((o) => { if (o.isMesh && o.material === sign) meshes.push(o); });
        const keys = [...boards.keys()];
        const rects = keys.map((k) => world.atlas.items.get(k).uv);
        const paint = new g.post.compMat.constructor({
          uniforms: { uR: { value: rects.flat() } },
          vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `varying vec2 vU; uniform float uR[${rects.length * 4}];
            void main() {
              for (int i = 0; i < ${rects.length}; i++) if (vU.x >= uR[i * 4] && vU.y >= uR[i * 4 + 1] && vU.x <= uR[i * 4 + 2] && vU.y <= uR[i * 4 + 3]) { gl_FragColor = vec4(1.0, 0.0, float(i + 1) * 16.0 / 255.0, 1.0); return; }
              discard;
            }`,
          side: sign.side,
        });
        for (const m of meshes) {
          m.material = paint;
          m.layers.enable(1);
        }
        const W = 640, H = 360;
        const rt = new g.post.rtScene.constructor(W, H, { depthBuffer: true });
        const px = new Uint8Array(W * H * 4);
        // the widest stretch of each station's boards in one piece, along any row of the picture
        const runs = () => {
          ren.setRenderTarget(rt);
          ren.setClearColor(0x000000, 1);
          ren.clear();
          ren.render(g.scene, g.camera);
          ren.readRenderTargetPixels(rt, 0, 0, W, H, px);
          ren.setRenderTarget(null);
          const out = new Map();
          for (let y = 0; y < H; y++) {
            let was = -1, run = 0;
            for (let x = 0; x <= W; x++) {
              const i = (y * W + x) * 4;
              const on = x < W && px[i] > 240 && px[i + 1] < 16;
              const id = on ? Math.round(px[i + 2] / 16) - 1 : -1;
              if (id === was) {
                if (on) run++;
                continue;
              }
              if (was >= 0 && run > (out.get(was) || 0)) out.set(was, run);
              was = id;
              run = on ? 1 : 0;
            }
          }
          return out;
        };
        g.camera.aspect = W / H;
        g.camera.fov = 66;
        g.camera.updateProjectionMatrix();
        const read = {};
        keys.forEach((key, id) => {
          read[key] = 0;
          // coming up to it, along the middle of the road
          for (let back = 120; back >= 12; back -= 12) {
            const s = boards.get(key) - back;
            const f = tr.frameAt(s, {}), a = tr.frameAt(s + 25, {});
            g.camera.position.set(f.x, f.y + 2.7, f.z);
            g.camera.lookAt(a.x, a.y + 1.3, a.z);
            g.camera.updateMatrixWorld(true);
            world.update(1 / 60, g.camera, g.camera.position);
            g.camera.layers.set(0);
            const seen = runs().get(id) || 0;
            g.camera.layers.set(1);
            const whole = runs().get(id) || 0;
            g.camera.layers.set(0);
            // wide enough to read (at 1280 across: twice this), and not cut in two by what's in front of it
            if (seen >= 40 && (seen >= whole * 0.9 || seen >= 110)) read[key] += 12 / 30;
          }
        });
        for (const m of meshes) {
          m.material = sign;
          m.layers.disable(1);
        }
        return { names, near, read };
      }, { pixels: track === 'cyber' || track === 'cp' });
      expect(r.near, `${track}: stations standing on the race road`).toEqual(expected[track]);
      expect(new Set(r.names).size, `${track}: no station twice: ${r.names}`).toBe(r.names.length);
      for (const [key, secs] of Object.entries(r.read)) expect(secs, `${track}: ${key}, seconds readable at 30 m/s`).toBeGreaterThan(0.7);
    }
  });

  test('the footer links show on a local server, as on the site', async ({ page }) => {
    await boot(page, 'police=off');
    await expect(page.locator('#siteLinks a')).toHaveCount(6);
    await expect(page.locator('#siteLinks')).toBeVisible();
  });
});

test.describe('lanes', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'chromium', 'simulation only: one engine is enough');
  });

  test('in a chase on a two-way road the police use the other side too, and come back over at the player', async ({ page }) => {
    await boot(page, 'quality=lite&dpr=0.5');
    await raceOn(page, 'cyber');
    const r = await page.evaluate(async () => {
      const g = window.__game;
      for (let i = 0; i < 400 && g.state !== 'race'; i++) await new Promise((res) => setTimeout(res, 50));
      g.debugAutopilot('normal');
      g.renderer.setAnimationLoop(null);
      g.post.render = () => {};
      const po = g.police;
      const L = g.racing.lanes;
      let on = 0, far = 0, overs = 0, rescues = 0;
      for (const u of po.pool) {
        const f = u.rescue.bind(u);
        u.rescue = (...a) => { rescues++; return f(...a); };
      }
      const seen = new Map();
      for (let i = 0; i < 60 * 120 && g.state === 'race'; i++) {
        if (!po.active && i % 300 === 0) po.redLight();
        g.update(1 / 60);
        for (const u of po.units) {
          const d = po.drivers.get(u);
          if (u.parked || !L.farC[u.proj.index]) continue;
          on++;
          if (d.plan.onFar) far++;
          if (d.plan.cross && seen.get(u) !== d.plan.cross) { overs++; seen.set(u, d.plan.cross); }
        }
        if (i % 240 === 0) await new Promise((res) => setTimeout(res));
      }
      return { on, far, overs, rescues };
    });
    expect(r.on, 'units along two-way road').toBeGreaterThan(500);
    expect(r.far / r.on, 'of that on the far side').toBeGreaterThan(0.12);
    // (only by the gaps in the median, so not often: a few a couple of laps)
    expect(r.overs, 'times over the median').toBeGreaterThan(1);
    expect(r.rescues, 'units stuck').toBeLessThan(8);
  });

  test('on a two-way road rivals spread over both carriageways, and none gets stuck going over', async ({ page }) => {
    await boot(page, 'police=off&quality=lite&dpr=0.5');
    await raceOn(page, 'cyber');
    const r = await page.evaluate(async () => {
      const g = window.__game;
      for (let i = 0; i < 400 && g.state !== 'race'; i++) await new Promise((res) => setTimeout(res, 50));
      g.debugAutopilot('normal');
      g.renderer.setAnimationLoop(null);
      g.post.render = () => {};
      const L = g.racing.lanes;
      const riv = g.vehicles.filter((v) => v !== g.player);
      let on = 0, far = 0, crossed = 0, rescues = 0;
      const lanes = new Set();
      for (const v of riv) {
        const f = v.rescue.bind(v);
        v.rescue = (...a) => { rescues++; return f(...a); };
      }
      const seen = new Map();
      for (let i = 0; i < 60 * 80 && g.state !== 'results'; i++) {
        g.update(1 / 60);
        for (const v of riv) {
          const d = g.ai.get(v);
          if (L.runOf[v.proj.index] >= 0 && L.farC[v.proj.index]) { on++; if (d.plan.onFar) far++; }
          lanes.add(d.plan.lane);
          if (d.plan.cross && seen.get(v) !== d.plan.cross) { crossed++; seen.set(v, d.plan.cross); }
        }
        if (i % 240 === 0) await new Promise((res) => setTimeout(res));
      }
      return { share: far / Math.max(1, on), crossed, rescues, lanes: lanes.size };
    });
    expect(r.share).toBeGreaterThan(0.15);
    // (4 to 11 crossings in the 80 s since the far side's cans went down to one between stations, from
    // ten to a lap on Cyber City, that drew them over: it's the crossing at all, and nobody stuck, that counts)
    expect(r.crossed).toBeGreaterThan(2);
    expect(r.lanes).toBeGreaterThanOrEqual(3);
    expect(r.rescues).toBeLessThan(6);
  });
});
