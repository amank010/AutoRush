import test from 'node:test';
import assert from 'node:assert/strict';
import { rollFrom, tiltSteer, Tilt, AutoGas, TILT_FULL, STUCK_AFTER, BACK_FOR } from './touchDrive.js';
import { normalizeSettings } from './settingsData.js';

const near = (a, b, eps = 0.5) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

/**
 * The deviceorientation beta / gamma of a phone turned `angle` (the screen's
 * rotation), its screen leaning back `back` degrees from upright, turned like a
 * wheel `wheel` degrees (+ clockwise, as the player sees it).
 */
function held(angle, back, wheel) {
  const r = Math.PI / 180;
  // "down" in the screen's axes (x right, y up, z out of the glass)
  const sx = Math.sin(wheel * r) * Math.cos(back * r);
  const sy = -Math.cos(wheel * r) * Math.cos(back * r);
  const sz = -Math.sin(back * r);
  // into the phone's own axes
  const t = angle * r;
  const dx = sx * Math.cos(t) + sy * Math.sin(t);
  const dy = -sx * Math.sin(t) + sy * Math.cos(t);
  const beta = Math.asin(-dy) / r;
  const gamma = Math.atan2(dx, -sz) / r;
  return [beta, gamma, angle];
}

test('the roll is the wheel turn across the screen, upright or on either side', () => {
  for (const angle of [0, 90, -90, 270]) {
    for (const back of [10, 35, 60]) {
      for (const wheel of [-25, -8, 0, 12, 30]) {
        near(rollFrom(...held(angle, back, wheel)).roll, wheel, 0.01);
      }
    }
  }
  // flat on a table: hardly any of gravity across the screen
  assert.ok(rollFrom(0, 0, 0).weight < 0.05);
  assert.ok(rollFrom(...held(90, 30, 0)).weight > 0.8);
});

test('tilt steering: a dead zone, full lock by the sensitivity, calibrated', () => {
  assert.equal(tiltSteer(1, 0) + 0, 0);
  assert.equal(tiltSteer(-1, 0) + 0, 0);
  assert.equal(tiltSteer(40, 0), 1);
  assert.equal(tiltSteer(-40, 0), -1);
  near(tiltSteer(11.75, 0, 22), 0.5, 0.01);
  assert.ok(tiltSteer(15, 0, TILT_FULL[3]) === 1 && tiltSteer(15, 0, TILT_FULL[1]) < 0.5);
  // held at 20° is level after Calibrate
  assert.equal(tiltSteer(20, 20) + 0, 0);
  assert.ok(tiltSteer(30, 20) > 0.3);
  // across ±180
  assert.ok(tiltSteer(-175, 175) > 0.3);
});

test('the sensor: readings make it "yes"; none in time, "ask" where it can, else "no"', async () => {
  const listeners = new Map();
  const win = {
    DeviceOrientationEvent: function () {},
    screen: { orientation: { angle: 0 } },
    addEventListener: (t, f) => listeners.set(t, f),
    removeEventListener: (t) => listeners.delete(t),
  };
  const t = new Tilt(win);
  assert.equal(t.state, 'unknown');
  t.start();
  listeners.get('deviceorientation')({ beta: null, gamma: null }); // (a computer's empty one)
  assert.equal(t.state, 'unknown');
  const [beta, gamma] = held(0, 30, 25);
  for (let i = 0; i < 20; i++) listeners.get('deviceorientation')({ beta, gamma });
  assert.equal(t.state, 'yes');
  assert.ok(t.steer > 0.6);
  t.calibrate();
  for (let i = 0; i < 20; i++) listeners.get('deviceorientation')({ beta, gamma });
  assert.ok(Math.abs(t.steer) < 0.01, 'level after Calibrate');
  t.stop();
  assert.equal(listeners.size, 0);

  // a browser that asks first (iPhones): nothing comes until a tap grants it
  const ios = { ...win, DeviceOrientationEvent: { requestPermission: async () => 'granted' } };
  const t2 = new Tilt(ios);
  assert.equal(t2.state, 'unknown');
  t2.start();
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(t2.state, 'ask', 'no readings, and it can ask');
  assert.equal(t2.possible, true);
  assert.equal(await t2.ask(), true);
  assert.equal(t2.state, 'unknown');
  assert.equal(listeners.size, 1);
  t2.stop();
  const t3 = new Tilt({ ...win, DeviceOrientationEvent: { requestPermission: async () => 'denied' } });
  t3.state = 'ask';
  assert.equal(await t3.ask(), false);
  assert.equal(t3.possible, false);
  // no readings and nothing to ask: no Tilt
  const t4 = new Tilt(win);
  t4.start();
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(t4.state, 'no');
  t4.stop();
  assert.equal(new Tilt({}).possible, false, 'no sensor API at all');
});

test('auto-gas: on by itself, DRIFT straight brakes, a stuck auto backs off', () => {
  const g = new AutoGas();
  assert.deepEqual(g.step(0.1, { drift: false, steer: 0, speed: 20 }), { throttle: 1, brake: 0, drift: false });
  assert.deepEqual(g.step(0.1, { drift: true, steer: 0.8, speed: 20 }), { throttle: 1, brake: 0, drift: true }, 'DRIFT and steering: a drift');
  assert.deepEqual(g.step(0.1, { drift: true, steer: 0.1, speed: 20 }), { throttle: 0, brake: 1, drift: false }, 'DRIFT straight: the brake');
  // pressed against a wall
  let t = 0;
  let out;
  do {
    out = g.step(0.1, { drift: false, steer: 0, speed: 0.2 });
    t += 0.1;
  } while (out.throttle === 1 && t < 5);
  near(t, STUCK_AFTER + 0.1, 0.15);
  let back = 0.1;
  while (g.step(0.1, { drift: false, steer: 0, speed: -2 }).brake === 1) back += 0.1;
  near(back, BACK_FOR, 0.15);
  // moving again: no backing off
  for (let i = 0; i < 30; i++) assert.equal(g.step(0.1, { drift: false, steer: 0, speed: 15 }).throttle, 1);
});

test('touch settings: defaults, and old or odd saves', () => {
  const s = normalizeSettings({});
  assert.equal(s.drive, 'arrows');
  assert.equal(s.touchAlpha, 0.4);
  assert.equal(s.touchSize, 'm');
  assert.equal(s.lefty, false);
  assert.equal(s.tiltSens, 2);
  assert.equal(s.tiltZero, 0);
  assert.equal(s.drivePicked, false);
  const odd = normalizeSettings({ drive: 'wheel', touchAlpha: 7, touchSize: 'xl', lefty: 'yes', tiltSens: 9, tiltZero: 500 });
  assert.deepEqual([odd.drive, odd.touchAlpha, odd.touchSize, odd.lefty, odd.tiltSens, odd.tiltZero], ['arrows', 0.4, 'm', false, 2, 60]);
  assert.equal(normalizeSettings({ drive: 'tilt' }).drive, 'tilt');
  assert.equal(normalizeSettings({ drive: 'tilt' }, new URLSearchParams('drive=auto')).drive, 'auto');
});
