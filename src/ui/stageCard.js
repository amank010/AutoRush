/**
 * An event's card on the home of an upright phone (Doomsday's, Jingle Rush's):
 * it sits on the stage beside the auto, between the coin chips over it (the
 * sound prompt, until the first tap) and the auto's row under it. The card
 * moves up or down to fit between them, and where there isn't the height for
 * it (a little phone, a mouse's two lines of prompt) it waits out of sight
 * (.away: hidden but still measured) rather than show half covered.
 * layout, s: home.js's 'homefit' (which layout, how much it is scaled).
 */
export function fitStageCard(card, layout, s = 1) {
  card.classList.remove('away');
  card.style.translate = '';
  if (layout !== 'tall' || card.classList.contains('hidden')) return;
  const row = document.getElementById('autoCard')?.getBoundingClientRect();
  if (!row?.height) return;
  const box = card.getBoundingClientRect();
  const over = [document.getElementById('soundHint'), document.querySelector('#menu .wallet-bar')]
    .map((el) => el?.getBoundingClientRect())
    .filter((r) => r?.height && r.left < box.right && r.right > box.left);
  // (4 px clear of what is over it, 2 px clear of the row)
  const least = Math.max(...over.map((r) => r.bottom + 4), 4) - box.top;
  const most = row.top - 2 - box.bottom;
  if (least > most) return void card.classList.add('away');
  const move = Math.min(Math.max(0, least), most);
  if (move) card.style.translate = `0 ${(move / (s || 1)).toFixed(1)}px`;
}

/** Fit it again whenever its own size changes: its font arriving late, a longer line on it. */
export const watchStageCard = (card, fit) => new ResizeObserver(fit).observe(card);
