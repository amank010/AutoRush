import test from 'node:test';
import assert from 'node:assert/strict';
import { RemoteDriver, FLAG } from './RemoteDriver.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { Track } from '../track/Track.js';
import { TRACKS } from '../track/layouts/index.js';
import { LIVERIES } from '../vehicles/liveries.js';

function setup() {
  const track = new Track(TRACKS[0]);
  const v = new Vehicle({ track, livery: LIVERIES[0], model: {} });
  v.syncModel = () => {};
  v.place(100, 0);
  const d = [1000, v.pos.x, v.pos.y, v.pos.z, v.heading, 0, 20, 20, 0, 0, 0, FLAG.throttle | FLAG.nitro, 100, 0];
  return { v, driver: new RemoteDriver(v, track), d };
}

test('remote poses reject malformed, stale, out-of-map and nonfinite data', () => {
  const { driver, d } = setup();
  for (const invalid of [null, [], d.map(() => NaN), [...d.slice(0, 1), 1e9, ...d.slice(2)]]) driver.push(invalid, 1000);
  assert.equal(driver.pose, null);
  driver.push(d, 1000);
  const pose = driver.pose;
  driver.push(d, 1000);
  driver.push([900, ...d.slice(1)], 1000);
  driver.push([1e9, ...d.slice(1)], 1000);
  assert.equal(driver.pose, pose);
});

test('remote racers predict briefly, disappear when stale and reappear on fresh data', () => {
  const { driver, v, d } = setup();
  driver.push(d, 1000);
  driver.update(1 / 60, 1100);
  assert.equal(v.absent, false);
  assert.equal(v.nitroActive, true);
  assert.equal(v.progress, 102);
  driver.update(1 / 60, 4000);
  assert.equal(v.absent, true);
  driver.push([4001, ...d.slice(1)], 4001);
  driver.update(1 / 60, 4010);
  assert.equal(v.absent, false);
  assert.ok(Number.isFinite(v.pos.x + v.pos.y + v.pos.z));
});
