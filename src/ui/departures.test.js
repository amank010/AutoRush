import test from 'node:test';
import assert from 'node:assert/strict';
import { nameList, departureNote } from './departures.js';

const outs = (names, why = 'left') => names.map((name) => ({ name, why }));

test('names read as a sentence, and a long list stops at two and a count', () => {
  assert.equal(nameList(['Tez Tara']), 'Tez Tara');
  assert.equal(nameList(['Tez Tara', 'Rohit']), 'Tez Tara and Rohit');
  assert.equal(nameList(['A', 'B', 'C']), 'A, B and C');
  assert.equal(nameList(['A', 'B', 'C', 'D', 'E', 'F', 'G']), 'A, B and 5 more');
});

test('one racer leaving, others still on the road', () => {
  assert.deepEqual(departureNote(outs(['Speedy Sethi'])), { icon: 'friends', title: 'RACER LEFT', text: 'Speedy Sethi left the race', duration: 3 });
  assert.equal(departureNote(outs(['Speedy Sethi']), { pub: false }).text, 'Speedy Sethi left the room');
  assert.equal(departureNote(outs(['Speedy Sethi'], 'lost')).text, 'Speedy Sethi lost connection');
  assert.equal(departureNote(outs(['Speedy Sethi'], 'retired'), { pub: false }).text, 'Speedy Sethi is out of the race');
});

test('several at once are one banner, whatever mix of reasons', () => {
  const note = departureNote([{ name: 'A', why: 'left' }, { name: 'B', why: 'lost' }, { name: 'C', why: 'left' }]);
  assert.equal(note.title, '3 RACERS LEFT');
  assert.equal(note.text, 'A, B and C left the race');
  assert.equal(departureNote(outs(['A', 'B'], 'lost')).text, 'A and B lost connection');
});

test('everyone else gone at once: the race is the player’s, unless someone is over the line already', () => {
  const seven = outs(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  const note = departureNote(seven, { alone: true });
  assert.equal(note.title, 'EVERYONE ELSE LEFT');
  assert.equal(note.text, 'The race is yours — finish your laps to win');
  assert.equal(departureNote(seven, { alone: true, beaten: true }).text, 'You’re the last one racing — finish your laps');
  // (the last of the others going on their own)
  assert.deepEqual(departureNote(outs(['Rohit']), { alone: true }), { icon: 'friends', title: 'RACER LEFT', text: 'Rohit left the race — finish your laps to win', duration: 4 });
});
