// maze.js — procedural maze generation for Labyrinth of Ember.
// A seeded recursive-backtracker carve plus extra loop openings, then
// placement of the exit, a locked door with its key, portals, torches
// and spike traps. Everything here is pure data: no DOM, no drawing.

export const NORTH = 1;
export const EAST = 2;
export const SOUTH = 4;
export const WEST = 8;

const DIRS = [
  { bit: NORTH, dx: 0, dy: -1, opposite: SOUTH },
  { bit: EAST, dx: 1, dy: 0, opposite: WEST },
  { bit: SOUTH, dx: 0, dy: 1, opposite: NORTH },
  { bit: WEST, dx: -1, dy: 0, opposite: EAST },
];

// Small deterministic PRNG (mulberry32) so a level seed always rebuilds
// the exact same maze.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellKey(x, y) {
  return x + ',' + y;
}

export function inside(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

// Breadth-first distances from (sx, sy) over open passages.
export function bfsDistances(maze, sx, sy) {
  const dist = new Map();
  const queue = [[sx, sy]];
  dist.set(cellKey(sx, sy), 0);
  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    const walls = maze.walls[cy * maze.cols + cx];
    for (const d of DIRS) {
      if (walls & d.bit) continue;
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (!inside(maze, nx, ny)) continue;
      const key = cellKey(nx, ny);
      if (dist.has(key)) continue;
      dist.set(key, dist.get(cellKey(cx, cy)) + 1);
      queue.push([nx, ny]);
    }
  }
  return dist;
}

// Shortest open path between two cells (for click-to-move).
export function bfsPath(maze, from, to, canPass) {
  const startKey = cellKey(from.x, from.y);
  const goalKey = cellKey(to.x, to.y);
  if (startKey === goalKey) return [];
  const prev = new Map();
  const seen = new Set([startKey]);
  const queue = [[from.x, from.y]];
  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    const walls = maze.walls[cy * maze.cols + cx];
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (!inside(maze, nx, ny)) continue;
      // A set wall blocks the step — except the locked door, which a
      // caller may allow through canPass (a player holding the key).
      if (walls & d.bit) {
        const doorStep = isDoorStep(maze, { x: cx, y: cy }, { x: nx, y: ny });
        if (!doorStep || !canPass || !canPass({ x: cx, y: cy }, { x: nx, y: ny })) continue;
      } else if (canPass && !canPass({ x: cx, y: cy }, { x: nx, y: ny })) {
        continue;
      }
      const key = cellKey(nx, ny);
      if (seen.has(key)) continue;
      seen.add(key);
      prev.set(key, cellKey(cx, cy));
      if (key === goalKey) {
        const path = [];
        let cur = key;
        while (cur !== startKey) {
          const [px, py] = cur.split(',').map(Number);
          path.unshift({ x: px, y: py });
          cur = prev.get(cur);
        }
        return path;
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

function farthestCell(maze, dist) {
  let best = null;
  let bestDist = -1;
  for (const [key, d] of dist) {
    if (d > bestDist) {
      bestDist = d;
      best = key;
    }
  }
  const [x, y] = best.split(',').map(Number);
  return { x, y, dist: bestDist };
}

function randomCellAtDistance(rng, dist, minD, maxD, avoid) {
  const candidates = [];
  for (const [key, d] of dist) {
    if (d < minD || d > maxD) continue;
    if (avoid.has(key)) continue;
    candidates.push(key);
  }
  if (candidates.length === 0) return null;
  const pick = candidates[Math.floor(rng() * candidates.length)];
  const [x, y] = pick.split(',').map(Number);
  return { x, y };
}

// Carve a perfect maze, then punch a few loops so routes can branch.
export function buildMaze(cols, rows, seed) {
  const rng = makeRng(seed);
  const walls = new Uint8Array(cols * rows).fill(NORTH | EAST | SOUTH | WEST);
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: 0 }];
  visited[0] = 1;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (!inside({ cols, rows }, nx, ny)) continue;
      if (visited[ny * cols + nx]) continue;
      options.push(d);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = options[Math.floor(rng() * options.length)];
    const nx = cur.x + d.dx;
    const ny = cur.y + d.dy;
    walls[cur.y * cols + cur.x] &= ~d.bit;
    walls[ny * cols + nx] &= ~d.opposite;
    visited[ny * cols + nx] = 1;
    stack.push({ x: nx, y: ny });
  }

  const maze = { cols, rows, walls, seed, start: { x: 0, y: 0 } };
  // Punch loops: knock down ~9% of the remaining interior walls.
  const loopTargets = Math.floor(cols * rows * 0.09);
  let punched = 0;
  let guard = 0;
  while (punched < loopTargets && guard < loopTargets * 30) {
    guard += 1;
    const x = Math.floor(rng() * cols);
    const y = Math.floor(rng() * rows);
    const d = DIRS[Math.floor(rng() * 4)];
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (!inside(maze, nx, ny)) continue;
    if (!(walls[y * cols + x] & d.bit)) continue;
    walls[y * cols + x] &= ~d.bit;
    walls[ny * cols + nx] &= ~d.opposite;
    punched += 1;
  }

  // Exit = the cell farthest from the start.
  const dist = bfsDistances(maze, 0, 0);
  const exit = farthestCell(maze, dist);
  maze.exit = { x: exit.x, y: exit.y };
  maze.maxDist = exit.dist;

  const avoid = new Set([
    cellKey(0, 0),
    cellKey(exit.x, exit.y),
  ]);
  // Keep pickups out of the exit's own doorway: the key should be a
  // find, not a gift sitting next to the goal.
  for (const d of DIRS) {
    const nx = exit.x + d.dx;
    const ny = exit.y + d.dy;
    if (inside(maze, nx, ny)) avoid.add(cellKey(nx, ny));
  }

  // Locked door: re-close one passage on the shortest start->exit route,
  // roughly two thirds along, so the key matters.
  const route = bfsPath(maze, { x: 0, y: 0 }, maze.exit, null) || [];
  maze.door = null;
  if (route.length > 6) {
    const cutAt = Math.floor(route.length * 0.66);
    const a = cutAt === 0 ? { x: 0, y: 0 } : route[cutAt - 1];
    const b = route[cutAt];
    const d = DIRS.find((dd) => a.x + dd.dx === b.x && a.y + dd.dy === b.y);
    if (d) {
      walls[a.y * cols + a.x] |= d.bit;
      walls[b.y * cols + b.x] |= d.opposite;
      maze.door = { a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } };
      avoid.add(cellKey(b.x, b.y));
    }
  }

  // Key, portals and torches are placed by distances measured AFTER the
  // door is shut, so every one of them is reachable without the key —
  // the key can never be stranded behind its own door.
  const openDist = bfsDistances(maze, 0, 0);
  const openMax = Math.max(...openDist.values());
  // Key: far from the start, but not past the door.
  maze.keyPos = randomCellAtDistance(rng, openDist, Math.floor(openMax * 0.35), Math.floor(openMax * 0.6), avoid);
  if (maze.keyPos) avoid.add(cellKey(maze.keyPos.x, maze.keyPos.y));

  // Portals: two distant cells that shortcut across the maze.
  const p1 = randomCellAtDistance(rng, openDist, Math.floor(openMax * 0.3), Math.floor(openMax * 0.55), avoid);
  if (p1) avoid.add(cellKey(p1.x, p1.y));
  const p2 = randomCellAtDistance(rng, openDist, Math.floor(openMax * 0.6), openMax, avoid);
  maze.portals = p1 && p2 ? [p1, p2] : [];

  // Torch pickups: two cells that refill the lamp.
  maze.torches = [];
  for (let i = 0; i < 2; i += 1) {
    const t = randomCellAtDistance(rng, openDist, Math.floor(openMax * 0.25), Math.floor(openMax * 0.85), avoid);
    if (t) {
      maze.torches.push({ ...t, taken: false });
      avoid.add(cellKey(t.x, t.y));
    }
  }

  // Dead ends (for the "you can feel it coming" telegraph) and traps.
  maze.deadEnds = [];
  maze.traps = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const w = walls[y * cols + x];
      let openings = 0;
      for (const d of DIRS) if (!(w & d.bit)) openings += 1;
      if (openings === 1 && !(x === 0 && y === 0) && !(x === exit.x && y === exit.y)) {
        maze.deadEnds.push({ x, y });
      }
    }
  }
  const trapPool = maze.deadEnds.filter((c) => !avoid.has(cellKey(c.x, c.y)));
  const trapCount = Math.min(3, trapPool.length);
  for (let i = 0; i < trapCount; i += 1) {
    const idx = Math.floor(rng() * trapPool.length);
    maze.traps.push(trapPool.splice(idx, 1)[0]);
  }
  maze.trapSet = new Set(maze.traps.map((c) => cellKey(c.x, c.y)));
  maze.deadEndSet = new Set(maze.deadEnds.map((c) => cellKey(c.x, c.y)));
  return maze;
}

// Is the step from `from` to `to` blocked? Doors need the key.
export function stepBlocked(maze, from, to, hasKey) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = DIRS.find((dd) => dd.dx === dx && dd.dy === dy);
  if (!d) return true;
  const walls = maze.walls[from.y * maze.cols + from.x];
  if (!(walls & d.bit)) return false;
  // The one re-closed wall is the locked door: it opens once the key is held.
  if (isDoorStep(maze, from, to)) return !hasKey;
  return true;
}

export function isDoorStep(maze, from, to) {
  if (!maze.door) return false;
  const pairs = [
    [maze.door.a, maze.door.b],
    [maze.door.b, maze.door.a],
  ];
  return pairs.some(([p, q]) => p.x === from.x && p.y === from.y && q.x === to.x && q.y === to.y);
}
