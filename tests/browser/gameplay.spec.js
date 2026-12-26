import { test, expect, boot, capture, ABROAD } from './helpers.js';
import { mkdir, writeFile } from 'node:fs/promises';

test('every track completes a full simulated race in the actual game scene', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'complete scene gameplay; cross-engine UI and renderer have separate coverage');
  test.setTimeout(600_000);
  await boot(page);
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.profile.add(158400); // (Delhi 12,000, Mumbai 14,400, Bengaluru 48,000, Manali 84,000; Bandung and Bangkok are free)
    g.profile.unlockCity('delhi');
    g.profile.unlockCity('mumbai');
    g.profile.unlockCity('bengaluru');
    g.profile.unlockCity('manali');
    g.profile.unlockCity('bandung');
    g.profile.unlockCity('bangkok');
    // every track bought too (in order, at their prices): with one left to buy and the coins
    // for it, START turns into BUY & RACE and races that one instead of the track asked for
    for (const id of ['nh48', 'mahipalpur', 'cp', 'kartavya', 'redfort', 'cpc']) {
      g.profile.add(g.profile.trackCost(id));
      if (!g.profile.unlockTrack(id)) throw new Error(`could not buy ${id}`);
    }
    g._refreshWallet();
    g.params.set('police', 'off'); // (the autopilot running a red could get itself arrested: see police.spec.js)
  });
  const reports = [];
  const tracks = ['cyber', 'nh48', 'mahipalpur', 'sansad', 'cp', 'kartavya', 'redfort', 'cpc', 'marine', 'indiranagar', 'atal', ...ABROAD];
  for (const [index, id] of tracks.entries()) {
    await page.evaluate(async ({ index, id }) => {
      const g = window.__game;
      g.params.set('track', id);
      g.settings.city = index < 3 ? 'gurugram' : ({ marine: 'mumbai', indiranagar: 'bengaluru', atal: 'manali', asiaafrika: 'bandung', yaowarat: 'bangkok' })[id] || 'delhi';
      g.settings.laps = 1;
      g.settings.difficulty = 'normal';
      g.settings.time = ['morning', 'sunset', 'night'][index % 3];
      g.settings.weather = index % 2 ? 'rain' : 'clear';
      await g.loadTrack(index);
      await g.enterMenu();
    }, { index, id });
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => window.__game.state === 'countdown');
    const report = await page.evaluate(() => {
      const g = window.__game;
      const before = g.profile.points;
      g.debugAutopilot('normal');
      let frames = 0;
      // Advance actual Game.update, vehicle physics, AI, collisions, FX,
      // audio and reward logic. Never teleport or force a finish here.
      while (g.state !== 'results' && frames < 360 * 60) {
        g.update(1 / 60);
        frames++;
      }
      return {
        track: g.track.layout.id, state: g.state, frames, raceTime: g.race.time,
        finishTime: g.player.finishTime, bestLap: g.player.bestLap,
        // (a lap's length; a sprint's, start to finish)
        progress: g.player.progress, length: g.track.raceLength,
        finished: g.player.finished, earned: g.profile.points - before,
        finite: g.vehicles.every(v => Number.isFinite(v.pos.x + v.pos.y + v.pos.z + v.speed + v.progress)),
      };
    });
    reports.push(report);
    expect(report, id).toMatchObject({ track: id, state: 'results', finished: true, finite: true });
    expect(report.finishTime).toBeGreaterThan(30);
    expect(report.bestLap).toBeGreaterThan(30);
    expect(report.progress).toBeGreaterThanOrEqual(report.length);
    expect(report.earned).toBeGreaterThan(0);
    await expect(page.locator('#results')).toBeVisible();
    await expect.poll(async () => Number((await page.locator('#rwTotal').textContent()).replaceAll(',', ''))).toBe(report.earned);
    if (await page.locator('#upPopLater').isVisible()) await page.locator('#upPopLater').click();
    await capture(page, info, `${id}-full-race`);
  }
  await mkdir('qa-artifacts', { recursive: true });
  await writeFile('qa-artifacts/full-races.json', JSON.stringify(reports, null, 2));
});
