/** The player's face for the account button and dialog: their Google picture, else their initial. */

/** The name to greet the player by: their first name, else what comes before the @. */
export function firstName(player) {
  const name = player?.givenName || player?.name?.split(/\s+/)[0] || player?.email?.split('@')[0] || 'Racer';
  return name.slice(0, 24);
}

/** Fill `el` with the player's picture (falling back to their initial if it won't load). */
export function renderAvatar(el, player) {
  const initial = () => {
    el.replaceChildren();
    el.textContent = firstName(player).charAt(0).toUpperCase();
    el.classList.add('initial');
  };
  el.classList.remove('initial');
  if (!player?.picture) return initial();
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer'; // (Google's picture server can refuse requests that name the site)
  img.addEventListener('error', initial, { once: true });
  img.src = player.picture;
  el.replaceChildren(img);
}
