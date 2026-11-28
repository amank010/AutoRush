import { test, expect, boot } from './helpers.js';

// The soundtrack in the real game: the menu song outside races, the newest
// race songs first, the ♪ button / Q skipping to the next song with its name
// in the banner (on a phone too), the pause screen's licence, and the menu
// song picking up where it was after the race.

const song = (page) => page.evaluate(() => {
  const j = window.__game.audio.jukebox;
  return j?.song ? { title: j.song.title, loop: !!j.song.loop, old: !!j.song.old, licence: j.song.licence, src: j.el.src, want: j.want } : null;
});

test('menu song at home, new songs first in a race, ♪ and Q change the song, the menu song comes back where it was', async ({ page }, info) => {
  await boot(page);
  // (the first key press switches sound on)
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => window.__game.audio.live && window.__game.audio.jukebox.song);
  const home = await song(page);
  expect(home).toMatchObject({ title: 'Overlove (feat. Tellingbass)', loop: true, want: true });
  expect(home.src).toMatch(/music\/john-tasoulas-overlove\.m4a$/);
  // (let it play a moment, so there is a place to come back to)
  await page.waitForFunction(() => window.__game.audio.jukebox.el.currentTime > 0.5, null, { timeout: 20_000 });

  await page.locator('#startBtn').click();
  await page.waitForFunction(() => ['countdown', 'race'].includes(window.__game.state));
  const first = await song(page);
  expect(first.loop).toBe(false);
  expect(first.old, 'the first race song is one of the new ones').toBe(false);
  const chip = page.locator('#hudMusic');
  await expect(chip).toBeVisible();
  // beside pause, not on it
  const [c, p] = await Promise.all([chip.boundingBox(), page.locator('#pauseBtn').boundingBox()]);
  expect(c.x + c.width).toBeLessThanOrEqual(p.x + 12);

  // ♪: the next song, named in the banner (a phone too: the player asked)
  await page.evaluate(() => window.__game.clearNotes());
  if (info.project.name === 'phone') await chip.tap();
  else await chip.click();
  await page.waitForFunction((t) => window.__game.audio.jukebox.song.title !== t, first.title);
  const second = await song(page);
  await expect(page.locator('#notify')).toHaveClass(/show/);
  await expect(page.locator('#notifyTitle')).toHaveText('NOW PLAYING');
  await expect(page.locator('#notifyText')).toContainText(second.title);
  // Q: the one after, taking over the banner rather than queuing behind it
  await page.keyboard.press('q');
  await page.waitForFunction((t) => window.__game.audio.jukebox.song.title !== t, second.title);
  const third = await song(page);
  expect(third.title).not.toBe(first.title);
  await expect(page.locator('#notifyText')).toContainText(third.title);
  expect(await page.evaluate(() => window.__game.notes.filter((n) => n.song).length)).toBe(0);
  // (and the chip gave the focus back: Space is the nitro)
  expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('hudMusic');

  // the pause screen credits it with its own licence
  await page.keyboard.press('p');
  await expect(page.locator('#pause')).toBeVisible();
  await expect(page.locator('#pauseSong')).toContainText(third.title);
  await expect(page.locator('#pauseSongLic')).toHaveText(third.licence);
  // (music stops while paused: ♪ / Q do nothing then)
  await page.evaluate(() => window.__game.onAction('song'));
  expect((await song(page)).title).toBe(third.title);

  // back home: the menu song again, from where it was left
  await page.locator('#quitBtn').click();
  await page.waitForFunction(() => window.__game.state === 'menu');
  await page.waitForFunction(() => window.__game.audio.jukebox.song?.loop);
  const left = await page.evaluate(() => {
    const j = window.__game.audio.jukebox;
    return j.at.get(j.song);
  });
  expect(left).toBeGreaterThan(0.5);
  await page.waitForFunction((t) => window.__game.audio.jukebox.el.currentTime >= t - 0.05, left, { timeout: 20_000 });
  await expect(chip).toBeHidden();
});
