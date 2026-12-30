// Only the two puzzle entry points receive these values. A practice round has
// no vehicle, street seed, inventory, trade, security or progression callbacks.
export function exercise(phase, tier) {
  if (!Number.isInteger(tier) || tier < 1 || tier > 5) throw RangeError('Neznámá třída');
  if (phase === 'lock') {
    if (tier === 5) return {
      name: 'Ladění vln', tool: 'decoder', steps: 6, symbol: 'wave',
      help: 'Tahem nebo šipkami srovnej obě vlny. Až pulz vjede do pruhu, klepni na Zachytit nebo stiskni mezerník.',
    };
    return {
      name: 'Odezva zámku', tool: tier < 3 ? 'pick' : 'pro', steps: tier + 1, symbol: 'dial',
      help: 'Tahem nebo šipkami najdi nejsilnější odezvu. Podrž tlačítko Páka nebo mezerník a pusť ho, až ukazatel vjede do pruhu.',
    };
  }
  if (phase !== 'start') throw RangeError('Neznámá minihra');
  if (tier < 3) return {
    name: 'Setrvačník', tool: 'hands', steps: tier + 2, symbol: 'dial',
    help: 'Podrž zvýrazněnou šipku na obrazovce nebo na klávesnici. Pusť ji, až ručička vjede do pruhu.',
  };
  if (tier === 3) return {
    name: 'Pulzní startér', tool: 'starter', steps: 6, symbol: 'pulse',
    help: 'Až čára vjede do pruhu, klepni na zvýrazněný symbol. Na klávesnici použij šipku vlevo pro ▲ a vpravo pro ◆.',
  };
  return {
    name: 'Světelná dráha', tool: 'decoder', steps: tier === 4 ? 2 : 3, symbol: 'tiles',
    help: (tier === 4 ? 'Spoj obě šipky.' : 'Spoj obě šipky přes ◆.') +
      ' Klepnutím otočíš dílek. Na klávesnici ho vyber šipkami a otoč mezerníkem. Hlídej počet tahů.',
  };
}

// Keep at most ten scorecards, in memory for this world and player only.
export function createSession() {
  const scores = new Map();
  let phase = 'lock', tier = 1, round = null;
  const key = () => phase + tier;
  function choose(mode, level) {
    if (round) return;
    exercise(mode, level);
    phase = mode;
    tier = level;
  }
  function pause(paused) {
    if (!round || paused === (round.since === null)) return;
    if (paused) {
      round.elapsed += performance.now() - round.since;
      round.since = null;
    } else round.since = performance.now();
  }
  function start(openGame, repeat, finished) {
    if (round) return;
    const previous = scores.get(key());
    const seed = repeat && previous ? previous.last.seed : crypto.getRandomValues(new Uint32Array(1))[0];
    const current = round = { mistakes: 0, elapsed: 0, since: performance.now() };
    try {
      current.game = openGame({
        tier, seed, tool: exercise(phase, tier).tool, skill: 0, carName: 'Trénink · ' + tier + '/5',
        onMistake() {
          if (round !== current) return false;
          current.mistakes++;
          return true;
        },
        onFinish(outcome) {
          if (round !== current) return;
          pause(true);
          round = null;
          const last = { seed, outcome, mistakes: current.mistakes, ms: current.elapsed };
          const won = outcome === 'success';
          const best = previous?.best;
          const improved = won && (!best || last.mistakes < best.mistakes ||
            (last.mistakes === best.mistakes && last.ms < best.ms));
          scores.set(key(), {
            last, best: improved ? last : best, completed: (previous?.completed ?? 0) + Number(won),
          });
          finished(outcome);
        },
      });
    } catch (error) {
      round = null;
      throw error;
    }
  }
  function stop() {
    const previous = round;
    round = null;
    previous?.game?.close();
  }
  function reset() {
    stop();
    scores.clear();
    choose('lock', 1);
  }
  return {
    choose, start, stop, reset, pause,
    get playing() { return !!round; },
    get phase() { return phase; },
    get tier() { return tier; },
    get score() { return scores.get(key()); },
    get hasScores() { return scores.size > 0; },
  };
}
