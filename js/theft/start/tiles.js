// Quarter turns in a fictional light puzzle. Edges clockwise from the top.
const N = 1, E = 2, S = 4, W = 8;
const edges = [N, E, S, W];
export const rotate = mask => ((mask << 1) & 15) | (mask >> 3);

export function trace(board) {
  const { cols, cells, entry, exit, jewel } = board;
  const path = [];
  let i = entry, from = W, via = jewel == null;
  while (cells[i] & from) {
    path.push(i);
    via ||= i === jewel;
    const out = cells[i] ^ from;
    const x = i % cols;
    if (out === E && x === cols - 1) {
      return { path, connected: i === exit && via, bypass: i === exit && !via };
    }
    if (out === W && x === 0) break;
    i += out === N ? -cols : out === S ? cols : out === E ? 1 : -1;
    from = rotate(rotate(out));
  }
  return { path, connected: false, bypass: false };
}

// The intended route never doubles back. Each column shifts the light up
// or down, then turns it towards the next column. Other solutions are legal.
function layout(cols, random) {
  const cells = Array.from({ length: 3 * cols }, () => {
    const pick = Math.floor(random() * 6);
    return [N | E, E | S, S | W, W | N, E | W, N | S][pick];
  });
  const start = Math.floor(random() * 3);
  const entry = start * cols;
  let row = start;
  const flat = Math.floor(random() * (cols + 2));
  const route = [];
  for (let x = 0; x < cols; x++) {
    const i = row * cols + x;
    route.push(i);
    if (x === flat) {
      cells[i] = W | E;
      continue;
    }
    const dest = (row + 1 + Math.floor(random() * 2)) % 3;
    const dir = Math.sign(dest - row);
    const step = dir < 0 ? N : S;
    cells[i] = W | step;
    while (row !== dest) {
      row += dir;
      const next = row * cols + x;
      route.push(next);
      cells[next] = rotate(rotate(step)) | (row === dest ? E : step);
    }
  }
  const exit = route.at(-1);
  const jewel = cols === 5 ? route[Math.floor(route.length * (.35 + random() * .3))] : null;
  return { cells, route, cols, entry, exit, jewel };
}

// Count the cheapest allowed solution, including shortcuts through spare
// tiles. A strand can't visit the same two-ended tile twice.
export function shortest(board) {
  const { cols, cells, exit, jewel } = board;
  let best = Infinity;
  function walk(i, from, seen, cost) {
    if (i < 0 || i >= cells.length || (seen & (1 << i)) || cost >= best) return;
    seen |= 1 << i;
    const initial = cells[i];
    let mask = initial, turns = 0;
    do {
      if (mask & from) {
        const out = mask ^ from;
        const x = i % cols;
        if (out === E && x === cols - 1) {
          if (i === exit && (jewel == null || seen & (1 << jewel))) best = Math.min(best, cost + turns);
        } else if (out !== W || x !== 0) {
          walk(i + [-cols, 1, cols, -1][edges.indexOf(out)], rotate(rotate(out)), seen, cost + turns);
        }
      }
      mask = rotate(mask);
      turns++;
    } while (mask !== initial);
  }
  walk(board.entry, W, 0, 0);
  return best;
}

export function makeBoard(tier, round, skill, random) {
  const cols = tier === 5 ? 5 : 4;
  const min = (cols === 5 ? 7 : 5) + round;
  const board = layout(cols, random);
  const { cells, route } = board;
  const solved = cells.slice();
  let cost = -1;
  let best;
  // Allocate a known turn count backwards from a legal board, then check
  // for easier alternative routes. No rare, 30-turn outliers on phones.
  for (let attempt = 0; attempt < 20 && cost < min; attempt++) {
    const pool = route.slice(round ? 0 : 1);
    let remaining = min + Math.floor(random() * 4);
    for (const i of route) cells[i] = solved[i];
    while (remaining && pool.length) {
      const [i] = pool.splice(Math.floor(random() * pool.length), 1);
      const straight = cells[i] === (N | S) || cells[i] === (E | W);
      const count = straight ? 1 : Math.min(remaining, 1 + Math.floor(random() * 3));
      for (let n = 0; n < 4 - count; n++) cells[i] = rotate(cells[i]);
      remaining -= count;
    }
    const candidate = shortest(board);
    if (candidate > cost) {
      best = cells.slice();
      cost = candidate;
    }
  }
  board.cells = best;
  const budget = cost + (tier === 5 ? 6 : 8) + Math.round(6 * skill);
  return { ...board, budget, left: budget, initial: best.slice(), ...trace(board) };
}

export function turn(board, i) {
  board.cells[i] = rotate(board.cells[i]);
  board.left--;
  Object.assign(board, trace(board));
}

export function reset(board) {
  board.cells = board.initial.slice();
  board.left = board.budget;
  Object.assign(board, trace(board));
}
