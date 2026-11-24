/**
 * The one-time sign-in bonus (routes/auth.js): when it was paid, so each
 * account gets it once. Null until then, so accounts made before the bonus
 * existed get theirs the next time they sign in.
 */
export default {
  id: '0002_signin_bonus',
  statements: ['ALTER TABLE players ADD COLUMN bonus_at INTEGER'],
};
