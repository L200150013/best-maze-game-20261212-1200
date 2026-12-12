// render.js — everything the eye sees on the main canvas: stone floors,
// heavy walls, the glowing exit, pickups, traps, the explorer, the lamp
// darkness beyond the torchlight, and the confetti when a run lands.

import { cellKey, NORTH, EAST, SOUTH, WEST } from './maze.js';
import { lampRadius } from './player.js';

// One palette per level: the maze gets bigger AND darker as you descend.
export const PALETTES = [
  {
    name: 'Ember Halls',
    floorA: '#2e2a33', floorB: '#2a262e',
    wall: '#17131c', wallTop: '#4a3f57', wallEdge: '#0c0910',
    exit: '#39e6a3', exitGlow: 'rgba(57,230,163,ALPHA)',
    player: '#ffd166', playerRing: '#fff3c4',
    key: '#ffcf3f', door: '#c98a2e', portal: '#7aa8ff', torch: '#ff9f43',
    trapFloor: '#4a2430', trapSpike: '#e8e8e8',
    deadEndTint: 'rgba(214,48,49,ALPHA)',
    fog: 'rgba(6,4,9,ALPHA)',
    minimapBack: '#14101a', minimapFloor: '#8f86a3', minimapWall: '#17131c',
    text: '#f2ead8',
  },
  {
    name: 'Sunken Gallery',
    floorA: '#232c33', floorB: '#202830',
    wall: '#0f151a', wallTop: '#39525e', wallEdge: '#070b0e',
    exit: '#4dd8ff', exitGlow: 'rgba(77,216,255,ALPHA)',
    player: '#ffd166', playerRing: '#fff3c4',
    key: '#ffcf3f', door: '#c98a2e', portal: '#b48cff', torch: '#ff9f43',
    trapFloor: '#40222c', trapSpike: '#e8e8e8',
    deadEndTint: 'rgba(214,48,49,ALPHA)',
    fog: 'rgba(3,5,8,ALPHA)',
    minimapBack: '#0e1418', minimapFloor: '#7d94a3', minimapWall: '#0f151a',
    text: '#e6f0f2',
  },
  {
    name: 'The Deep Dark',
    floorA: '#1e1c26', floorB: '#1b1922',
    wall: '#0a0810', wallTop: '#2e2a44', wallEdge: '#050308',
    exit: '#ff5d8f', exitGlow: 'rgba(255,93,143,ALPHA)',
    player: '#ffd166', playerRing: '#fff3c4',
    key: '#ffcf3f', door: '#c98a2e', portal: '#7affd1', torch: '#ff9f43',
    trapFloor: '#381e28', trapSpike: '#e8e8e8',
    deadEndTint: 'rgba(214,48,49,ALPHA)',
    fog: 'rgba(2,1,4,ALPHA)',
    minimapBack: '#0b0912', minimapFloor: '#6f6a8c', minimapWall: '#0a0810',
    text: '#efe8ff',
  },
];

export function fitCell(canvas, maze) {
  return Math.floor(Math.min(canvas.width / maze.cols, canvas.height / maze.rows));
}

// A cell is "near" when the explorer can see it in the lamplight.
function litCells(maze, player) {
  const r = lampRadius(player);
  const seen = new Set();
  const cx = player.x;
  const cy = player.y;
  const R = Math.ceil(r);
  for (let y = cy - R; y <= cy + R; y += 1) {
    for (let x = cx - R; x <= cx + R; x += 1) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r + 0.6) seen.add(cellKey(x, y));
    }
  }
  return seen;
}

export function drawMaze(canvas, maze, player, levelIndex, now, confetti) {
  const ctx = canvas.getContext('2d');
  const palette = PALETTES[levelIndex % PALETTES.length];
  const cell = fitCell(canvas, maze);
  const mazeW = cell * maze.cols;
  const mazeH = cell * maze.rows;
  const ox = Math.floor((canvas.width - mazeW) / 2);
  const oy = Math.floor((canvas.height - mazeH) / 2);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#050308';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const lit = litCells(maze, player);
  const pulse = 0.65 + 0.35 * Math.sin(now / 350);

  // Floors first: a quiet checker so corridors read at a glance.
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const px = ox + x * cell;
      const py = oy + y * cell;
      const isTrap = maze.trapSet.has(cellKey(x, y));
      ctx.fillStyle = isTrap ? palette.trapFloor : (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
      ctx.fillRect(px, py, cell, cell);
    }
  }

  // Dead-end telegraph: a faint red wash creeps over a dead-end corridor,
  // so a wrong turn feels wrong before the trap at its end bites.
  for (const end of maze.deadEnds) {
    if (!lit.has(cellKey(end.x, end.y))) continue;
    ctx.fillStyle = palette.deadEndTint.replace('ALPHA', '0.10');
    ctx.fillRect(ox + end.x * cell, oy + end.y * cell, cell, cell);
  }

  // Exit portal: concentric rings that breathe, plus a beam when close.
  const ex = ox + (maze.exit.x + 0.5) * cell;
  const ey = oy + (maze.exit.y + 0.5) * cell;
  const exitLit = lit.has(cellKey(maze.exit.x, maze.exit.y));
  if (exitLit) {
    ctx.save();
    ctx.strokeStyle = palette.exitGlow.replace('ALPHA', (0.35 * pulse).toFixed(2));
    ctx.lineWidth = Math.max(2, cell * 0.12);
    ctx.beginPath();
    ctx.arc(ex, ey, cell * (0.42 + 0.06 * pulse), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = palette.exit;
    ctx.beginPath();
    ctx.arc(ex, ey, cell * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#06281c';
    ctx.font = `bold ${Math.max(10, cell * 0.42)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', ex, ey + cell * 0.02);
    ctx.restore();
  }

  // Portals: twin rings that hum the same colour.
  if (maze.portals && maze.portals.length === 2) {
    for (const p of maze.portals) {
      if (!lit.has(cellKey(p.x, p.y))) continue;
      const px = ox + (p.x + 0.5) * cell;
      const py = oy + (p.y + 0.5) * cell;
      ctx.strokeStyle = palette.portal;
      ctx.lineWidth = Math.max(2, cell * 0.08);
      ctx.beginPath();
      ctx.arc(px, py, cell * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, cell * 0.14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Key, torches, traps: small glyphs, readable at a glance.
  if (maze.keyPos && lit.has(cellKey(maze.keyPos.x, maze.keyPos.y))) {
    const kx = ox + (maze.keyPos.x + 0.5) * cell;
    const ky = oy + (maze.keyPos.y + 0.5) * cell;
    drawKeyGlyph(ctx, kx, ky, cell, palette.key);
  }
  for (const t of maze.torches) {
    if (t.taken || !lit.has(cellKey(t.x, t.y))) continue;
    const tx = ox + (t.x + 0.5) * cell;
    const ty = oy + (t.y + 0.5) * cell;
    drawTorchGlyph(ctx, tx, ty, cell, palette.torch, now);
  }
  for (const trap of maze.traps) {
    if (!lit.has(cellKey(trap.x, trap.y))) continue;
    const tx = ox + (trap.x + 0.5) * cell;
    const ty = oy + (trap.y + 0.5) * cell;
    drawSpikes(ctx, tx, ty, cell, palette.trapSpike);
  }

  // Locked door: a brass bar across the sealed passage.
  if (maze.door) {
    const a = maze.door.a;
    const b = maze.door.b;
    const horizontal = a.y === b.y;
    const mx = ox + ((a.x + b.x) / 2 + 0.5) * cell;
    const my = oy + ((a.y + b.y) / 2 + 0.5) * cell;
    const seen = lit.has(cellKey(a.x, a.y)) || lit.has(cellKey(b.x, b.y));
    if (seen) {
      ctx.fillStyle = palette.door;
      if (horizontal) ctx.fillRect(mx - cell * 0.1, my - cell * 0.5, cell * 0.2, cell);
      else ctx.fillRect(mx - cell * 0.5, my - cell * 0.1, cell, cell * 0.2);
      ctx.fillStyle = '#3a2405';
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(2, cell * 0.12), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Walls: drawn over the floors so corridors read instantly.
  ctx.fillStyle = palette.wall;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const w = maze.walls[y * maze.cols + x];
      const px = ox + x * cell;
      const py = oy + y * cell;
      const t = Math.max(3, Math.floor(cell * 0.16));
      if (w & NORTH) ctx.fillRect(px, py, cell, t);
      if (w & SOUTH) ctx.fillRect(px, py + cell - t, cell, t);
      if (w & WEST) ctx.fillRect(px, py, t, cell);
      if (w & EAST) ctx.fillRect(px + cell - t, py, t, cell);
    }
  }
  // Outer border, thick and unmistakable.
  ctx.strokeStyle = palette.wallTop;
  ctx.lineWidth = Math.max(3, cell * 0.14);
  ctx.strokeRect(ox, oy, mazeW, mazeH);

  // The explorer: a warm glowing ember with a facing tick.
  const px = ox + (player.x + 0.5) * cell;
  const py = oy + (player.y + 0.5) * cell;
  const glow = ctx.createRadialGradient(px, py, 1, px, py, cell * 0.9);
  glow.addColorStop(0, 'rgba(255,209,102,0.55)');
  glow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, cell * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.player;
  ctx.beginPath();
  ctx.arc(px, py, cell * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.playerRing;
  ctx.lineWidth = Math.max(1.5, cell * 0.05);
  ctx.beginPath();
  ctx.arc(px, py, cell * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#5a3d00';
  ctx.beginPath();
  ctx.arc(px + player.facing.x * cell * 0.12, py + player.facing.y * cell * 0.12, cell * 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Lamp darkness: the maze beyond the torchlight sinks into shadow,
  // but never to pure black — the walls and corridors must still read.
  const radiusPx = lampRadius(player) * cell;
  const darkness = ctx.createRadialGradient(px, py, radiusPx * 0.45, px, py, radiusPx * 1.6);
  darkness.addColorStop(0, palette.fog.replace('ALPHA', '0'));
  darkness.addColorStop(0.75, palette.fog.replace('ALPHA', '0.30'));
  darkness.addColorStop(1, palette.fog.replace('ALPHA', '0.72'));
  ctx.fillStyle = darkness;
  ctx.fillRect(ox, oy, mazeW, mazeH);

  // Exit beacon: when the glowing exit is near, its pulse shines through
  // the dark so the goal stays findable even before it is lit.
  const exitDist = Math.hypot(maze.exit.x - player.x, maze.exit.y - player.y);
  if (!exitLit && exitDist <= 9) {
    const strength = (1 - exitDist / 10) * (0.5 + 0.5 * pulse);
    ctx.save();
    ctx.strokeStyle = palette.exitGlow.replace('ALPHA', (0.7 * strength).toFixed(2));
    ctx.lineWidth = Math.max(2, cell * 0.1);
    ctx.beginPath();
    ctx.arc(ex, ey, cell * (0.38 + 0.05 * pulse), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = palette.exitGlow.replace('ALPHA', (0.85 * strength).toFixed(2));
    ctx.font = `bold ${Math.max(10, cell * 0.32)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', ex, ey);
    ctx.restore();
  }

  // Confetti rain on a cleared level.
  if (confetti && confetti.length > 0) {
    for (const piece of confetti) {
      ctx.fillStyle = piece.color;
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.rot);
      ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      ctx.restore();
    }
  }
  return palette;
}

function drawKeyGlyph(ctx, x, y, cell, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, cell * 0.08);
  ctx.beginPath();
  ctx.arc(x - cell * 0.08, y - cell * 0.05, cell * 0.16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + cell * 0.06, y + cell * 0.02);
  ctx.lineTo(x + cell * 0.3, y + cell * 0.22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + cell * 0.18, y + cell * 0.12);
  ctx.lineTo(x + cell * 0.22, y + cell * 0.02);
  ctx.stroke();
}

function drawTorchGlyph(ctx, x, y, cell, color, now) {
  const flick = 0.75 + 0.25 * Math.sin(now / 120 + x);
  ctx.fillStyle = color;
  ctx.globalAlpha = flick;
  ctx.beginPath();
  ctx.arc(x, y - cell * 0.1, cell * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#7a4a12';
  ctx.fillRect(x - cell * 0.05, y + cell * 0.05, cell * 0.1, cell * 0.25);
}

function drawSpikes(ctx, x, y, cell, color) {
  ctx.fillStyle = color;
  const s = cell * 0.16;
  for (let i = -1; i <= 1; i += 1) {
    for (let j = -1; j <= 1; j += 1) {
      const cx = x + i * s * 1.4;
      const cy = y + j * s * 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy - s);
      ctx.lineTo(cx - s * 0.6, cy + s * 0.7);
      ctx.lineTo(cx + s * 0.6, cy + s * 0.7);
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function makeConfetti(canvas, count) {
  const colors = ['#ffd166', '#39e6a3', '#7aa8ff', '#ff5d8f', '#ff9f43'];
  const pieces = [];
  for (let i = 0; i < count; i += 1) {
    pieces.push({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.4,
      vy: 1.5 + Math.random() * 2.5,
      vx: (Math.random() - 0.5) * 1.2,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.15,
      size: 6 + Math.random() * 8,
      color: colors[i % colors.length],
    });
  }
  return pieces;
}

export function stepConfetti(pieces, height) {
  for (const p of pieces) {
    p.y += p.vy;
    p.x += p.vx;
    p.rot += p.vr;
    if (p.y > height + 20) p.y = -20;
  }
}
