// minimap.js — the fog-of-war map: it starts blank and fills in, cell by
// cell, only where the explorer has actually been. The exit is drawn on
// it only once its cell has been seen, so the map is earned, not given.

import { cellKey } from './maze.js';

export function makeMinimap() {
  return { pulse: 0 };
}

// Reveal the explorer's cell plus a small ring around it.
export function revealAround(player, radius) {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue;
      player.visited.add(cellKey(player.x + dx, player.y + dy));
    }
  }
}

export function drawMinimap(canvas, maze, player, level, palette) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const cell = Math.min(w / maze.cols, h / maze.rows);
  const ox = (w - cell * maze.cols) / 2;
  const oy = (h - cell * maze.rows) / 2;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = palette.minimapBack;
  ctx.fillRect(0, 0, w, h);

  const exitSeen = player.visited.has(cellKey(maze.exit.x, maze.exit.y));
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (!player.visited.has(cellKey(x, y))) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      const isExit = x === maze.exit.x && y === maze.exit.y;
      const isTrap = maze.trapSet.has(cellKey(x, y));
      ctx.fillStyle = isExit ? palette.exit : isTrap ? palette.trapFloor : palette.minimapFloor;
      ctx.fillRect(px, py, Math.ceil(cell), Math.ceil(cell));
      // Walls of explored cells, drawn as short bars.
      const walls = maze.walls[y * maze.cols + x];
      ctx.fillStyle = palette.minimapWall;
      if (walls & 1) ctx.fillRect(px, py, cell, Math.max(1, cell * 0.18));
      if (walls & 4) ctx.fillRect(px, py + cell - Math.max(1, cell * 0.18), cell, Math.max(1, cell * 0.18));
      if (walls & 8) ctx.fillRect(px, py, Math.max(1, cell * 0.18), cell);
      if (walls & 2) ctx.fillRect(px + cell - Math.max(1, cell * 0.18), py, Math.max(1, cell * 0.18), cell);
    }
  }

  // Locked door, once either side has been seen.
  if (maze.door) {
    const aSeen = player.visited.has(cellKey(maze.door.a.x, maze.door.a.y));
    const bSeen = player.visited.has(cellKey(maze.door.b.x, maze.door.b.y));
    if (aSeen || bSeen) {
      const mx = ox + ((maze.door.a.x + maze.door.b.x) / 2 + 0.5) * cell;
      const my = oy + ((maze.door.a.y + maze.door.b.y) / 2 + 0.5) * cell;
      ctx.fillStyle = palette.door;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(2, cell * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The explorer: a bright dot with a soft ring.
  const px = ox + (player.x + 0.5) * cell;
  const py = oy + (player.y + 0.5) * cell;
  ctx.fillStyle = palette.player;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2.5, cell * 0.45), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.playerRing;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(4, cell * 0.7), 0, Math.PI * 2);
  ctx.stroke();

  // Exit beacon, only after the exit cell has been explored.
  if (exitSeen) {
    const ex = ox + (maze.exit.x + 0.5) * cell;
    const ey = oy + (maze.exit.y + 0.5) * cell;
    const pulse = 0.6 + 0.4 * Math.sin(Date.now() / 300);
    ctx.strokeStyle = palette.exitGlow.replace('ALPHA', pulse.toFixed(2));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(4, cell * 0.8), 0, Math.PI * 2);
    ctx.stroke();
  }
  void level;
}
