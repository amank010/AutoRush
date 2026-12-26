/**
 * Thai letters painted on vehicles (the tuk-tuks' names and plates, the police's
 * ตำรวจ). The game ships no Thai font: every computer and phone sold there has
 * one, and nearly every other does too; one that has none gets Latin letters
 * instead (hasThai), never a row of empty boxes.
 */
export const THAI = '"Sukhumvit Set", "Thonburi", "Noto Sans Thai", "Leelawadee UI", "Leelawadee", Tahoma, sans-serif';

let here = null;
/** Whether this device can letter Thai: two different letters it hasn't got come out as the same box. */
export function hasThai() {
  if (here !== null) return here;
  if (typeof document === 'undefined') return (here = false);
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d', { willReadFrequently: true });
  const shot = (t) => {
    g.clearRect(0, 0, 32, 32);
    g.font = `600 24px ${THAI}`;
    g.textBaseline = 'top';
    g.fillText(t, 3, 3);
    return g.getImageData(0, 0, 32, 32).data.join();
  };
  return (here = shot('ก') !== shot('ห'));
}
