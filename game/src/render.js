// render.js — everything the eye sees on the main canvas: bright stone
// floors, heavy dark walls with a lit edge, the glowing exit gate,
// pickups, traps, the explorer, and the confetti when a run lands.
// The main view is always fully lit: fog of war lives only on the
// minimap, so the whole maze reads at a glance, even shrunk down.

import { cellKey, NORTH, EAST, SOUTH, WEST } from './maze.js';

// One bright palette per level: pale warm floors against dark walls,
// told apart by accent colour, never by darkness.
export const PALETTES = [
  {
    name: 'Ember Halls',
    floorA: '#f7e8c3', floorB: '#f0dcab',
    wall: '#2a1e33', wallTop: '#ffd166', wallEdge: '#120a18',
    exit: '#00a84f', exitGlow: 'rgba(0,168,79,ALPHA)',
    player: '#ff9d00', playerRing: '#4a2c00',
    key: '#8a5a00', door: '#8a5a00', portal: '#1d4ed8', torch: '#e8590c',
    trapFloor: '#f3c1bd', trapSpike: '#8f1d1d',
    deadEndTint: 'rgba(214,48,49,ALPHA)',
    minimapBack: '#17101d', minimapFloor: '#f7e8c3', minimapWall: '#2a1e33',
    text: '#241a05',
  },
  {
    name: 'Sunken Gallery',
    floorA: '#d9efe7', floorB: '#c8e7db',
    wall: '#0d2b2e', wallTop: '#2dd4bf', wallEdge: '#04181a',
    exit: '#0077e6', exitGlow: 'rgba(0,119,230,ALPHA)',
    player: '#ff9d00', playerRing: '#07332c',
    key: '#8a5a00', door: '#8a5a00', portal: '#6d28d9', torch: '#e8590c',
    trapFloor: '#f3c1bd', trapSpike: '#8f1d1d',
    deadEndTint: 'rgba(214,48,49,ALPHA)',
    minimapBack: '#0e1418', minimapFloor: '#d9efe7', minimapWall: '#0d2b2e',
    text: '#04263a',
  },
  {
    name: 'The Deep Dark',
    floorA: '#e9def5', floorB: '#ddd0ef',
    wall: '#1e1030', wallTop: '#b48cff', wallEdge: '#0d0618',
    exit: '#e6005c', exitGlow: 'rgba(230,0,92,ALPHA)',
    player: '#ff9d00', playerRing: '#2c1150',
    key: '#8a5a00', door: '#8a5a00', portal: '#00a84f', torch: '#e8590c',
    trapFloor: '#f3c1bd', trapSpike: '#8f1d1d',
    deadEndTint: 'rgba(214,48,49,ALPHA)',
    minimapBack: '#0b0912', minimapFloor: '#e9def5', minimapWall: '#1e1030',
    text: '#2c1150',
  },
];

export function fitCell(canvas, maze) {
  return Math.floor(Math.min(canvas.width / maze.cols, canvas.height / maze.rows));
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
  ctx.fillStyle = '#14101a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const pulse = 0.65 + 0.35 * Math.sin(now / 350);

  // Floors first: a pale checker so corridors read at a glance,
  // even when the whole board is shrunk to a thumbnail.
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
    ctx.fillStyle = palette.deadEndTint.replace('ALPHA', '0.10');
    ctx.fillRect(ox + end.x * cell, oy + end.y * cell, cell, cell);
  }

  // Portals: twin rings that hum the same colour.
  if (maze.portals && maze.portals.length === 2) {
    for (const p of maze.portals) {
      const px = ox + (p.x + 0.5) * cell;
      const py = oy + (p.y + 0.5) * cell;
      ctx.strokeStyle = palette.portal;
      ctx.lineWidth = Math.max(2, cell * 0.1);
      ctx.beginPath();
      ctx.arc(px, py, cell * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, cell * 0.15, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Key, torches, traps: bold glyphs in dark colours on the pale floor,
  // readable at a glance.
  if (maze.keyPos) {
    const kx = ox + (maze.keyPos.x + 0.5) * cell;
    const ky = oy + (maze.keyPos.y + 0.5) * cell;
    drawKeyGlyph(ctx, kx, ky, cell, palette.key);
  }
  for (const t of maze.torches) {
    if (t.taken) continue;
    const tx = ox + (t.x + 0.5) * cell;
    const ty = oy + (t.y + 0.5) * cell;
    drawTorchGlyph(ctx, tx, ty, cell, palette.torch, now);
  }
  for (const trap of maze.traps) {
    const tx = ox + (trap.x + 0.5) * cell;
    const ty = oy + (trap.y + 0.5) * cell;
    drawSpikes(ctx, tx, ty, cell, palette.trapSpike);
  }

  // Walls: dark bars over the pale floors so corridors read instantly,
  // each with a bright accent line on its corridor side.
  const t = Math.max(3, Math.floor(cell * 0.16));
  ctx.fillStyle = palette.wall;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const w = maze.walls[y * maze.cols + x];
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (w & NORTH) ctx.fillRect(px, py, cell, t);
      if (w & SOUTH) ctx.fillRect(px, py + cell - t, cell, t);
      if (w & WEST) ctx.fillRect(px, py, t, cell);
      if (w & EAST) ctx.fillRect(px + cell - t, py, t, cell);
    }
  }
  ctx.strokeStyle = palette.wallTop;
  ctx.lineWidth = Math.max(2, cell * 0.05);
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const w = maze.walls[y * maze.cols + x];
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (w & NORTH) { ctx.moveTo(px, py + t); ctx.lineTo(px + cell, py + t); }
      if (w & SOUTH) { ctx.moveTo(px, py + cell - t); ctx.lineTo(px + cell, py + cell - t); }
      if (w & WEST) { ctx.moveTo(px + t, py); ctx.lineTo(px + t, py + cell); }
      if (w & EAST) { ctx.moveTo(px + cell - t, py); ctx.lineTo(px + cell - t, py + cell); }
    }
  }
  ctx.stroke();
  // Outer border, thick and unmistakable.
  ctx.strokeStyle = palette.wallTop;
  ctx.lineWidth = Math.max(3, cell * 0.14);
  ctx.strokeRect(ox, oy, mazeW, mazeH);

  // Exit gate and locked door, drawn last so no wall bar or border
  // ever clips them: the goal must always read in full.
  const ex = ox + (maze.exit.x + 0.5) * cell;
  const ey = oy + (maze.exit.y + 0.5) * cell;
  ctx.save();
  ctx.strokeStyle = palette.exitGlow.replace('ALPHA', (0.55 + 0.35 * pulse).toFixed(2));
  ctx.lineWidth = Math.max(2, cell * 0.09);
  ctx.beginPath();
  ctx.arc(ex, ey, cell * (0.52 + 0.05 * pulse), 0, Math.PI * 2);
  ctx.stroke();
  const gate = cell * 0.86;
  ctx.fillStyle = palette.exit;
  ctx.fillRect(ex - gate / 2, ey - gate / 2, gate, gate);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, cell * 0.05);
  ctx.strokeRect(ex - gate / 2, ey - gate / 2, gate, gate);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(10, cell * 0.30)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', ex, ey + cell * 0.02);
  ctx.restore();

  // Locked door: a thick brass bar across the sealed passage.
  if (maze.door) {
    const a = maze.door.a;
    const b = maze.door.b;
    const horizontal = a.y === b.y;
    const mx = ox + ((a.x + b.x) / 2 + 0.5) * cell;
    const my = oy + ((a.y + b.y) / 2 + 0.5) * cell;
    ctx.fillStyle = palette.door;
    if (horizontal) ctx.fillRect(mx - cell * 0.13, my - cell * 0.5, cell * 0.26, cell);
    else ctx.fillRect(mx - cell * 0.5, my - cell * 0.13, cell, cell * 0.26);
    ctx.fillStyle = '#3a2405';
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(2, cell * 0.13), 0, Math.PI * 2);
    ctx.fill();
  }

  // The explorer: a warm amber ember with a soft glow and a dark
  // pulsing ring, bright against the pale floor.
  const px = ox + (player.x + 0.5) * cell;
  const py = oy + (player.y + 0.5) * cell;
  const glow = ctx.createRadialGradient(px, py, 1, px, py, cell * 0.9);
  glow.addColorStop(0, 'rgba(255,157,0,0.45)');
  glow.addColorStop(1, 'rgba(255,157,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, cell * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.player;
  ctx.beginPath();
  ctx.arc(px, py, cell * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.playerRing;
  ctx.lineWidth = Math.max(1.5, cell * 0.06);
  ctx.beginPath();
  ctx.arc(px, py, cell * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = palette.playerRing;
  ctx.lineWidth = Math.max(1.5, cell * 0.05);
  ctx.beginPath();
  ctx.arc(px, py, cell * (0.42 + 0.05 * pulse), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = palette.playerRing;
  ctx.beginPath();
  ctx.arc(px + player.facing.x * cell * 0.12, py + player.facing.y * cell * 0.12, cell * 0.08, 0, Math.PI * 2);
  ctx.fill();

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
  ctx.lineWidth = Math.max(2, cell * 0.09);
  ctx.beginPath();
  ctx.arc(x - cell * 0.08, y - cell * 0.05, cell * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + cell * 0.07, y + cell * 0.02);
  ctx.lineTo(x + cell * 0.32, y + cell * 0.24);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + cell * 0.19, y + cell * 0.13);
  ctx.lineTo(x + cell * 0.24, y + cell * 0.02);
  ctx.stroke();
}

function drawTorchGlyph(ctx, x, y, cell, color, now) {
  const flick = 0.75 + 0.25 * Math.sin(now / 120 + x);
  ctx.fillStyle = color;
  ctx.globalAlpha = flick;
  ctx.beginPath();
  ctx.arc(x, y - cell * 0.1, cell * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#5a3d00';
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
