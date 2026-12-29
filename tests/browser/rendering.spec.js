import { test, expect, boot, capture } from './helpers.js';
import { mkdir, writeFile } from 'node:fs/promises';

test('nearby asphalt stays in front of the ground plane', async ({ page }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'GPU depth regression');
  await page.setViewportSize({ width: 960, height: 600 });
  await boot(page, 'track=nh48&view=track&dpr=1');
  const samples = await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.setView({ s: g.track.length * 0.12, h: 4, look: 50 });
    g._applyLook('morning', false);
    g.world.setRain(false, true);
    g.update(1 / 60);
    const rt = g.post.rtScene;
    const read = () => {
      g._qaDraw(g.scene, g.camera, 1 / 60);
      return [0.08, 0.15, 0.22].map(y => {
        const pixel = new Uint16Array(4);
        g.renderer.readRenderTargetPixels(rt, Math.floor(rt.width / 2), Math.floor(rt.height * y), 1, 1, pixel);
        return [...pixel.slice(0, 3)];
      });
    };
    const groundVisible = read();
    g.world.ground.visible = false;
    const groundHidden = read();
    g.world.ground.visible = true;
    g._qaDraw(g.scene, g.camera, 1 / 60);
    return { groundVisible, groundHidden };
  });
  expect(samples.groundHidden.flat().some(v => v > 0), 'GPU readback must contain scene colour').toBe(true);
  expect(samples.groundVisible).toEqual(samples.groundHidden);
  await capture(page, info, 'asphalt-depth-fixed');
});

test('every map renders all lighting and weather combinations with valid buildings and landmarks', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'world matrix; cross-engine rendering is covered separately');
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 960, height: 600 });
  await boot(page, 'view=track&dpr=1');
  const reports = [];
  for (let index = 0; index < 7; index++) {
    const report = await page.evaluate(async index => {
      const g = window.__game;
      await g.loadTrack(index);
      g.state = 'menu';
      const t = g.track;
      let meshes = 0, vertices = 0;
      const invalid = [];
      g.world.content.updateMatrixWorld(true);
      g.world.content.traverse(o => {
        if (!o.isMesh) return;
        meshes++;
        const p = o.geometry?.getAttribute('position');
        vertices += p?.count || 0;
        if (p && !p.array.every(Number.isFinite)) invalid.push(o.name || o.type);
        if (!o.matrixWorld.elements.every(Number.isFinite)) invalid.push('transform:' + o.name);
      });
      return { id: t.layout.id, length: t.length, meshes, vertices, invalid,
        landmarks: g.world.landmarks.map(l => l.name || l.label || 'landmark'),
        pickups: g.pickups.items.length, shortcuts: t.shortcuts.length,
        cityGroups: g.scene.children.filter(o => o.name.startsWith('city:')).length };
    }, index);
    expect(report.invalid, report.id).toEqual([]);
    expect(report.meshes).toBeGreaterThan(100);
    expect(report.pickups).toBeGreaterThan(0);
    expect(report.cityGroups, 'old city must be disposed on track change').toBe(1);
    reports.push(report);
    for (const time of ['morning', 'sunset', 'night']) {
      for (const rain of [false, true]) {
        await page.evaluate(({ time, rain }) => {
          const g = window.__game;
          g._applyLook(time, rain);
          g.world.setRain(rain, true);
          g.world.sky.mesh.visible = true;
          g.world.sky.skyline.group.visible = true;
          g.setView({ view: 'track', s: g.track.length * (time === 'morning' ? 0.12 : time === 'sunset' ? 0.46 : 0.75), h: 4, d: 0, look: 50 });
          // Settle animated wetness and lighting before taking a real GPU frame.
          for (let i = 0; i < 120; i++) g.update(1 / 60);
        }, { time, rain });
        await capture(page, info, `${report.id}-${time}-${rain ? 'rain' : 'clear'}`);
      }
    }
    const landmarks = await page.evaluate(() => window.__game.world.landmarks.filter(l => !['hotel', 'hospital', 'mall'].includes(l.name) && !/ gate$| metro$/.test(l.name)));
    for (const landmark of landmarks) {
      await page.evaluate(l => {
        const g = window.__game;
        g._applyLook('morning', false);
        g.world.setRain(false, true);
        const tower = /tower/i.test(l.name);
        const large = tower || /Parliament|Bhavan|Masjid/.test(l.name);
        g.setView({ view: 'free', x: l.x + (large ? 120 : 65), y: large ? 80 : 40, z: l.z + (large ? 140 : 75), tx: l.x, ty: tower ? 50 : large ? 22 : 10, tz: l.z });
        g.update(1 / 60);
      }, landmark);
      await capture(page, info, `${report.id}-landmark-${landmark.name.replace(/[^a-z0-9]+/gi, '-')}`);
    }
    await page.evaluate(() => {
      const g = window.__game, t = g.track;
      const minX = Math.min(...t.x), maxX = Math.max(...t.x), minZ = Math.min(...t.z), maxZ = Math.max(...t.z);
      g.setView({ view: 'top', x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, h: Math.max(maxX - minX, maxZ - minZ) * 1.6 });
      g._applyLook('morning', false);
      g.world.setRain(false, true);
      // Bird's-eye inspection is outside the normal driving camera. Remove
      // its atmospheric horizon/fog so the real road layout can be reviewed.
      g.world.sky.mesh.visible = false;
      g.world.sky.skyline.group.visible = false;
      g.scene.fog.density = 0.00001;
      g.camera.far = 10000;
      g.camera.updateProjectionMatrix();
      g.update(1 / 60);
    });
    await capture(page, info, `${report.id}-map`);
  }
  await mkdir('qa-artifacts', { recursive: true });
  await writeFile('qa-artifacts/world-matrix.json', JSON.stringify(reports, null, 2));
});

test('continuous WebGL renderer survives driving, rain and resize', async ({ page }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'continuous renderer on both available engines');
  await page.setViewportSize({ width: 800, height: 500 });
  await boot(page, 'dpr=0.5', { renderContinuously: true });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => page.evaluate(() => window.__game.player.speed), { timeout: 30_000 }).toBeGreaterThan(4);
  await page.keyboard.up('ArrowUp');
  await page.evaluate(() => window.__game.setWeather(true));
  await page.setViewportSize({ width: 500, height: 800 });
  await expect.poll(() => page.evaluate(() => window.__game.width)).toBe(500);
  expect(await page.evaluate(() => !!window.__game._qaDraw)).toBe(false);
  expect(await page.evaluate(() => window.__game.renderer.getContext().isContextLost())).toBe(false);
  await capture(page, info, 'continuous-rain');
});

test('hiding the player\'s auto (a cut scene\'s camera passing through it) compiles no shaders: the headlight stays in the frame', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'shader programs: one engine is enough');
  await boot(page, 'dpr=0.5&time=night');
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  const counts = await page.evaluate(() => {
    const g = window.__game;
    const programs = () => g.renderer.info.programs.length;
    const draw = () => g._qaDraw(g.scene, g.camera, 1 / 60);
    draw();
    const before = programs();
    // (Crashes._hideNearLens does this when the takedown shot's camera meets the auto; until
    // 2026-12-04 the headlight hid with it, every lit material recompiled, seconds frozen)
    g.player.model.root.visible = false;
    draw();
    const hidden = programs();
    g.player.model.root.visible = true;
    draw();
    return { before, hidden, after: programs(), headlightInScene: g.headlight.parent?.parent === g.scene };
  });
  expect(counts).toEqual({ before: counts.before, hidden: counts.before, after: counts.before, headlightInScene: true });
});

test('in the rain every auto wipes its windscreen: the wiper sweeps the glass side to side, and parks once the rain stops', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'one model, every browser');
  await boot(page, 'weather=rain&police=off', { renderContinuously: true });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  // each auto's wiper now: how far through its sweep, and where the end of its blade is
  // (the corner furthest from the foot of the arm, at the middle of the windscreen's foot)
  const wipers = () =>
    page.evaluate(() =>
      window.__game.vehicles.map((v) => {
        const w = v.model.wiper;
        const p = w.mesh.geometry.attributes.position.array;
        let tip = null;
        let far = -1;
        for (let i = 0; i < p.length; i += 3) {
          const d = p[i] * p[i] + (p[i + 1] - 1.07) ** 2;
          if (d > far) [far, tip] = [d, [p[i], p[i + 1], p[i + 2]]];
        }
        return { phase: w.phase, tip, shown: w.mesh.visible, player: v === window.__game.player };
      })
    );
  const seen = [];
  for (let k = 0; k < 30; k++) {
    seen.push(await wipers());
    await page.waitForTimeout(80);
  }
  const mine = seen.map((s) => s.find((w) => w.player).tip);
  const xs = mine.map((t) => t[0]);
  expect(Math.max(...xs), 'over to one side').toBeGreaterThan(0.25);
  expect(Math.min(...xs), 'and right across to the other').toBeLessThan(-0.25);
  expect(Math.max(...mine.map((t) => t[1])), 'never up past the top of the glass').toBeLessThan(1.61);
  const autos = seen[0].length;
  for (let i = 0; i < autos; i++) expect(seen.some((s) => s[i].phase > 0), `auto ${i} wiping`).toBe(true);
  // the rain stops: each finishes its sweep and parks, every one of them the same, over to the left
  await page.evaluate(() => window.__game.setWeather(false));
  await page.waitForTimeout(2600);
  const after = await wipers();
  expect(after.every((w) => w.phase === 0)).toBe(true);
  const parked = after.filter((w) => w.shown).map((w) => w.tip);
  expect(parked.length).toBeGreaterThan(0);
  expect(after.find((w) => w.player).shown).toBe(true);
  for (const t of parked) for (let k = 0; k < 3; k++) expect(t[k]).toBeCloseTo(parked[0][k], 3);
  expect(parked[0][0], 'parked over to the left').toBeGreaterThan(0.25);
  await capture(page, info, 'wipers');
});

test('lamps: headlamps off on a clear morning and lit at night, hazards flash while parked and stop for the race, the front plate sits in its holder', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'one model, every browser');
  await boot(page, 'time=morning&police=off', { renderContinuously: true });
  // the showroom auto's lamps, over a second and a half
  const watch = () =>
    page.evaluate(async () => {
      const g = window.__game;
      const m = g.fleet[g.settings.livery].model;
      const out = [];
      for (let k = 0; k < 30; k++) {
        const e = m.headLens.material.emissive;
        out.push({ tail: [m.tailSide.value.x, m.tailSide.value.y], blink: [m.blink.value.x, m.blink.value.y], head: e.r + e.g + e.b, halos: m.headGlows.filter((h) => h.visible).length });
        await new Promise((r) => setTimeout(r, 50));
      }
      return out;
    });
  const day = await watch();
  expect(day.every((s) => s.head === 0 && s.halos === 0), 'headlamps off by day').toBe(true);
  // hazards: both tail lamps and both front indicators together, right off and fully lit
  expect(day.every((s) => s.tail[0] === s.tail[1] && s.blink[0] === s.blink[1])).toBe(true);
  const tails = day.map((s) => s.tail[0]);
  expect(Math.min(...tails), 'off between flashes').toBeLessThan(0.5);
  expect(Math.max(...tails), 'fully lit').toBeGreaterThan(4.5);
  expect(day.some((s) => s.tail[0] > 0.6 && s.tail[0] < 4.4), 'fading up and down, not jumping').toBe(true);

  // the front plate: on the black holder under the windscreen, between the indicators
  const plate = await page.evaluate(() => {
    const g = window.__game;
    let decal = null;
    g.fleet[g.settings.livery].model.chassis.traverse((o) => {
      if (o.isMesh && o.material.map && o.material.transparent && o.renderOrder === 1) decal = o.geometry;
    });
    const p = decal.attributes.position;
    const front = { x: [9, -9], y: [9, -9], z: [9, -9] };
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) < 0.85) continue;
      front.x = [Math.min(front.x[0], p.getX(i)), Math.max(front.x[1], p.getX(i))];
      front.y = [Math.min(front.y[0], p.getY(i)), Math.max(front.y[1], p.getY(i))];
      front.z = [Math.min(front.z[0], p.getZ(i)), Math.max(front.z[1], p.getZ(i))];
    }
    return front;
  });
  expect(plate.y[0], 'not down by the front wheel').toBeGreaterThan(0.94);
  expect(plate.y[1]).toBeLessThan(1.07);
  expect(plate.x[0]).toBeGreaterThan(-0.13);
  expect(plate.x[1]).toBeLessThan(0.12);
  expect(plate.z[0], 'standing just proud of the holder').toBeGreaterThan(0.91);
  await capture(page, info, 'lamps-day');

  // night: the headlamps on, glowing (the halos follow on the game's next frame, so wait for it:
  // sampled straight away, one in four runs caught the lamp lit and its halo not yet)
  await page.evaluate(() => window.__game.world.applyPreset('night'));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const night = await watch();
  expect(night.every((s) => s.head > 3 && s.halos > 0)).toBe(true);

  // the race: the hazards go off on the grid
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'countdown' || window.__game.state === 'race');
  const grid = await page.evaluate(() => window.__game.vehicles.map((v) => [v.hazard, v.signals.left, v.signals.right]));
  expect(grid.every(([hazard, l, r]) => !hazard && l === -1 && r === -1)).toBe(true);
});

test('nitro pickups, audio, particles, skid marks and takedown recovery operate in the real scene', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'rendered systems integration');
  await boot(page);
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__game.state === 'race');
  const result = await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    const p = g.player, it = g.pickups.items[0];
    p.pos.copy(it.root.position); p.proj.s = it.s; p.proj.d = it.d; p.nitro = 0;
    p.pos.y += 10;
    const otherDeck = g.pickups.update(0.01, [p], g.time).length;
    p.pos.y = it.y;
    const picked = g.pickups.update(0.01, [p], g.time).length;
    const nitro = p.nitro;
    const twice = g.pickups.update(0.01, [p], g.time).length;
    g.pickups.update(7.1, [], g.time);
    const respawn = it.active;
    p.place(it.s, it.d);
    const victim = g.vehicles.find(v => v !== p);
    victim.place(it.s + 3, it.d);
    g.crashes.takedown(victim, p, 14);
    const flipped = !!victim.crash;
    // Run an actual AI-driven pack through the game update loop: this uses
    // collisions, pickups, FX and audio as well as vehicle physics.
    g.debugAutopilot('normal');
    for (let i = 0; i < 1800; i++) g.update(1 / 60);
    return { otherDeck, picked, nitro, twice, respawn, flipped, recovered: !victim.crash,
      finite: g.vehicles.every(v => Number.isFinite(v.pos.x + v.pos.y + v.pos.z + v.progress + v.speed)),
      audio: g.audio.ctx?.state, progress: p.progress };
  });
  expect(result).toMatchObject({ otherDeck: 0, picked: 1, nitro: 0.34, twice: 0, respawn: true, flipped: true, recovered: true, finite: true });
  expect(result.audio).toBe('running');
  expect(result.progress).toBeGreaterThan(100);
  await capture(page, info, 'pack-simulation');
});

test('at every quality step the motion blur remembers the last frame, not an old one (the smeared picture only a reload cured, the user, 29 Dec)', async ({ page }, info) => {
  test.skip(!['chromium', 'webkit'].includes(info.project.name), 'the renderer’s own sums: two engines are enough');
  await boot(page, 'quality=full&dpr=0.5&police=off');
  const off = await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    const out = {};
    for (const tier of [2, 1, 0]) {
      g.post.setTier(tier);
      const cam = g.camera;
      const vp = () => {
        cam.updateMatrixWorld();
        return cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse).elements;
      };
      g._qaDraw(g.scene, cam, 1 / 60);
      const was = vp();
      cam.position.x += 0.4;
      g._qaDraw(g.scene, cam, 1 / 60);
      const from = g.post.compMat.uniforms.prevVP.value.elements;
      out[tier] = { off: Math.max(...was.map((v, i) => Math.abs(v - from[i]))), ink: g.post.compMat.uniforms.inkFade.value.toArray() };
    }
    return out;
  });
  for (const tier of [2, 1, 0]) expect(off[tier].off, `tier ${tier}: blurred from the frame before`).toBeLessThan(1e-3);
  expect(off[0].ink).toEqual([40, 160]);
});

test('once the lights go green no shader is compiled and no picture of the city goes up: not at a hit, a wreck or the police', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'shader programs: one engine is enough');
  test.setTimeout(150_000);
  await boot(page, 'quality=full&dpr=0.5&time=night&weather=rain', { renderContinuously: true });
  await page.evaluate(() => {
    const g = window.__game;
    g.qDone = true;
    g.startRace();
  });
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  // (the pictures go up a few a frame while the lights count down: a slow machine may still be at it)
  await page.waitForFunction(() => window.__game.world._pictures?.length === 0, null, { timeout: 60_000 });
  const late = await page.evaluate(async () => {
    const g = window.__game;
    const gl = g.renderer.getContext();
    const out = [];
    let mat = null;
    let obj = null;
    const own = g.renderer.renderBufferDirect.bind(g.renderer);
    g.renderer.renderBufferDirect = (c, s, ge, m, o, gr) => {
      mat = m;
      obj = o;
      return own(c, s, ge, m, o, gr);
    };
    for (const k of ['linkProgram', 'texStorage2D']) {
      const f = gl[k].bind(gl);
      gl[k] = (...a) => {
        out.push(`${k} ${mat?.name || mat?.type} on ${obj?.name || obj?.type}`);
        return f(...a);
      };
    }
    g.debugAutopilot('hard');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(500);
    // a round lands, a rocket wrecks a rival, the police turn out
    const near = () => g.vehicles.filter((v) => v !== g.player && !v.wrecked && !v.crash).sort((a, b) => a.pos.distanceTo(g.player.pos) - b.pos.distanceTo(g.player.pos))[0];
    const hit = (o, dmg, w) => {
      const at = o.pos.clone();
      at.y += 0.9;
      g.combat._hit(o, dmg, g.player, w, at, g.player.pos);
    };
    hit(near(), 1, 'mg');
    await wait(600);
    const o = near();
    o.hp = 1;
    hit(o, 5, 'rocket');
    await wait(3500);
    const c = g.police.pool.map((u) => u.model.root);
    for (const r of c) r.visible = true;
    await wait(400);
    return out;
  });
  expect(late).toEqual([]);
});

test('a loading screen never costs the picture its extras; a 120 Hz screen just short of its rate lets go of the lightest thing first', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'one engine is enough');
  await boot(page, 'quality=full&dpr=1&police=off');
  await page.evaluate(() => window.__game.startRace());
  await page.waitForFunction(() => window.__game.state === 'race', null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    const feed = (raw, n) => {
      for (let i = 0; i < n; i++) g._adaptQuality(raw);
    };
    const now = () => ({ tier: g.post.tier, ratio: g.pixelRatio, samples: g.post.rtScene.samples });
    g.pixelRatio = g.maxPixelRatio = 1.5;
    g.qDone = g.qTierDone = false;
    g.qTrial = null;
    g.qHold = 0;
    const out = { start: now() };
    // a city going up: nine seconds of 60 ms frames, and the first two of the race
    g.state = 'loading';
    feed(0.06, 150);
    g.state = 'race';
    feed(0.06, 33);
    feed(0.012, 80);
    out.loaded = now();
    // racing at 100 of 120: the edges' samples go first, and stay gone as it helps
    g.params.delete('dpr');
    g.clock.hz = 120;
    feed(0.01, 310);
    out.short = now();
    const programs = g.renderer.info.programs.length;
    feed(1 / 120, 800);
    out.kept = now();
    g._qaDraw(g.scene, g.camera, 1 / 60);
    out.compiled = g.renderer.info.programs.length - programs;
    return out;
  });
  expect(r.loaded).toEqual(r.start);
  expect(r.start.samples).toBe(4);
  expect(r.short).toEqual({ ...r.start, samples: 2 });
  expect(r.kept).toEqual(r.short);
  expect(r.compiled).toBe(0);
});
