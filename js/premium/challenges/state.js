let active = null;
export const isChallengeActive = () => active !== null;

export function beginChallenge() {
  if (active) return null;
  const token = active = {};
  return () => { if (active === token) active = null; };
}
