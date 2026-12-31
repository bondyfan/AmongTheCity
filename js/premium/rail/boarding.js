import { hasPremium } from '../access.js';

// Only the mounted rail leg can authorise a mission fare. A campaign card,
// a replay or the separate prologue coach never opens a public train.
export function boardingMode(online, connection, train, premium = hasPremium()) {
  if (!online && connection?.fare) return connection.fare(train);
  return premium === true ? 'premium' : 'restricted';
}
