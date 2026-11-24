// An auto's lamps (and the police's running lights). No three.js in here:
// Vehicle and PoliceUnit light their models through it, in the unit tests too.

/**
 * The running lights (headlamps and tail lamps) are on when the street
 * lights are: at dusk, at night and in the rain, never on a clear morning
 * (World.applyPreset calls autoModel's setAutoLamps). Brake lights and the
 * flashers work at any time of day.
 */
export const lamps = { on: true };

/**
 * Tail lamp brightness, times the red lens's colour: unlit (a dull red
 * lens), the running light, and a brake light or an indicator's flash.
 */
export const TAIL = { dark: 0.42, run: 1.6, bright: 5 };
/** The halo round a tail lamp at those levels (none round an unlit one). */
export const TAIL_GLOW = { run: 0.5, bright: 1 };
/** A front indicator's flash, on top of the amber lens's own faint glow. */
export const AMBER_FLASH = 3;

/**
 * One tail lamp's level. flash: its flasher (Indicators: -1 not flashing,
 * else how lit, 0..1; between flashes it is off, whatever the time of day,
 * so a flasher reads as on, off, on). Braking lights both, unless one is
 * flashing: that one keeps flashing, so the turn still shows.
 */
export function tailLevel(flash, braking) {
  if (flash >= 0) return TAIL.dark + (TAIL.bright - TAIL.dark) * flash;
  return braking ? TAIL.bright : lamps.on ? TAIL.run : TAIL.dark;
}

/** The halo round a tail lamp at a level: none round an unlit one, growing to TAIL_GLOW.bright. */
function glowOf(level) {
  if (level <= TAIL.dark) return 0;
  if (level >= TAIL.bright) return TAIL_GLOW.bright;
  if (level <= TAIL.run) return (TAIL_GLOW.run * (level - TAIL.dark)) / (TAIL.run - TAIL.dark);
  return TAIL_GLOW.run + ((TAIL_GLOW.bright - TAIL_GLOW.run) * (level - TAIL.run)) / (TAIL.bright - TAIL.run);
}

/**
 * Light an auto (autoModel.buildAuto's model): the tail lamps side by side
 * (m.tailSide: left, right), their halos, the headlamps' halos, and the
 * front indicators (m.blink). flash: its Indicators, or null (none).
 */
export function lightLamps(m, braking, flash = null) {
  const left = tailLevel(flash ? flash.left : -1, braking);
  const right = tailLevel(flash ? flash.right : -1, braking);
  m.tailSide?.value.set(left, right);
  for (const g of m.tailGlows || []) {
    const o = glowOf(g.position.x > 0 ? left : right); // (the model's left is +X)
    g.material.opacity = o;
    g.visible = o > 0;
  }
  for (const g of m.headGlows || []) g.visible = lamps.on;
  m.blink?.value.set(AMBER_FLASH * Math.max(0, flash ? flash.left : 0), AMBER_FLASH * Math.max(0, flash ? flash.right : 0));
}
