import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Track } from './Track.js';
import { CPC } from './layouts/cpc.js';
import { openWall } from '../world/corridor.js';

// Connaught Place at 1:1 (layouts/cpc.js): the lap traced from the map, its
// junctions where the real ones are, the parked cars narrowing the road.

/** Compass bearing (degrees) of a game point from Central Park's centre (the layout's origin). */
const bearing = (x, z) => ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;

test('the real CP loop: about 2 km, its turns at the real radial roads', () => {
  const t = new Track(CPC);
  assert.equal(CPC.geo.scale, 1, 'real size');
  assert.ok(t.length > 1900 && t.length < 2050, `${t.length.toFixed(0)} m`);
  const at = (mark) => {
    const f = t.frameAt(t.cpS[CPC.marks[mark]]);
    return { b: bearing(f.x, f.z), r: Math.hypot(f.x, f.z) };
  };
  // (Radial Road 4 due north, Radial Road 7 at 120°; the Outer Circle ~320 m out, the Inner ~125 m)
  const near = (a, b, tol) => Math.abs(((a - b + 540) % 360) - 180) < tol;
  assert.ok(near(at('rr4').b, 0.7, 4) && at('rr4').r > 300, 'into Radial Road 4 off the Outer Circle');
  assert.ok(near(at('innerN').b, 357, 6) && at('innerN').r < 160, 'onto the Inner Circle');
  assert.ok(near(at('rr7').b, 119, 6) && at('rr7').r < 140, 'out along Radial Road 7');
  assert.ok(near(at('barakhamba').b, 121, 4) && at('barakhamba').r > 280, 'back onto the Outer Circle at Barakhamba Road');
  assert.ok(near(at('janpath').b, 184, 4), 'past Janpath');
});

test('no parked cars: the whole 19 m of road is open, kerb to kerb, all the way round', () => {
  const t = new Track(CPC);
  assert.equal(CPC.parking, undefined);
  for (let i = 0; i < t.N; i += 7) {
    assert.equal(openWall(t, i, -1), t.halfWidth + 0.2);
    assert.equal(openWall(t, i, 1), t.halfWidth + 0.2);
  }
});

test('online, the real CP track needs a server that knows it and racers whose builds have it', async () => {
  // (a room picks its track from the server's list; a track one browser
  // can't build would have the room racing on different roads)
  const rooms = await readFile(new URL('../../server/app/rooms.py', import.meta.url), 'utf8');
  const client = await readFile(new URL('../net/Multiplayer.js', import.meta.url), 'utf8');
  assert.equal(CPC.needs, 'cpc');
  assert.ok(/"delhi": \([^)]*"cpc"/.test(rooms), 'the server races it in Delhi');
  assert.ok(/FEATURES = \([^)]*"cpc"/.test(rooms), 'and says so in its welcome');
  assert.ok(/TRACK_CAP = \{"cpc": "cpc"\}/.test(rooms), 'only with builds that list it');
  assert.ok(/const CAPS = \[[^\]]*'cpc'/.test(client), 'this build lists it');
});
