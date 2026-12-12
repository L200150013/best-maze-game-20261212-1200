// player.js — the explorer: position, instant cell steps, lamp fuel and keys.
// Movement is one cell per key press with no tween, so it answers at once.

import { stepBlocked, isDoorStep, cellKey } from './maze.js';

export function makePlayer(start) {
  return {
    x: start.x,
    y: start.y,
    facing: { x: 1, y: 0 },
    keys: 0,
    lamp: 100,
    moves: 0,
    // Cells the explorer has stood on (drives the minimap fog of war).
    visited: new Set([cellKey(start.x, start.y)]),
    // Shortest path queued by a mouse click; walked one cell per tick.
    queuedPath: [],
    portalCooldown: 0,
  };
}

// Try one step. Returns a small event tag the game loop turns into
// sound, score and HUD updates: 'moved' | 'bump' | 'door' | 'locked'.
export function stepPlayer(player, maze, dx, dy) {
  const target = { x: player.x + dx, y: player.y + dy };
  if (target.x < 0 || target.y < 0 || target.x >= maze.cols || target.y >= maze.rows) {
    return 'bump';
  }
  if (stepBlocked(maze, player, target, player.keys > 0)) {
    return isDoorStep(maze, player, target) ? 'locked' : 'bump';
  }
  player.x = target.x;
  player.y = target.y;
  player.facing = { x: dx, y: dy };
  player.moves += 1;
  player.visited.add(cellKey(target.x, target.y));
  if (player.portalCooldown > 0) player.portalCooldown -= 1;
  return 'moved';
}

// Lamp fuel drains a little with every step; darkness closes in as it empties.
export function drainLamp(player, amount) {
  player.lamp = Math.max(0, player.lamp - amount);
}

export function refillLamp(player) {
  player.lamp = 100;
}

// Lamp radius in cells: bright while fuelled, a pinhole when nearly dry.
export function lampRadius(player) {
  if (player.lamp > 60) return 5.5;
  if (player.lamp > 30) return 4.2;
  if (player.lamp > 10) return 3.0;
  return 2.0;
}

export function atExit(player, maze) {
  return player.x === maze.exit.x && player.y === maze.exit.y;
}

export function onTrap(player, maze) {
  return maze.trapSet.has(cellKey(player.x, player.y));
}

export function onPortal(player, maze) {
  if (!maze.portals || maze.portals.length < 2) return null;
  if (player.portalCooldown > 0) return null;
  for (let i = 0; i < maze.portals.length; i += 1) {
    const p = maze.portals[i];
    if (p.x === player.x && p.y === player.y) {
      return maze.portals[1 - i];
    }
  }
  return null;
}

export function takeTorchIfHere(player, maze) {
  for (const t of maze.torches) {
    if (!t.taken && t.x === player.x && t.y === player.y) {
      t.taken = true;
      refillLamp(player);
      return true;
    }
  }
  return false;
}

export function takeKeyIfHere(player, maze) {
  if (!maze.keyPos) return false;
  if (player.keys > 0) return false;
  if (maze.keyPos.x === player.x && maze.keyPos.y === player.y) {
    player.keys += 1;
    maze.keyPos = null;
    return true;
  }
  return false;
}
