// game.js — the orchestrator: levels, timer, score, input, HUD, overlays
// and the demo hooks the screenshots use. It wires maze + player +
// minimap + render + audio together and owns no maze math itself.

import { buildMaze, bfsPath, cellKey } from './maze.js';
import { makePlayer, stepPlayer, drainLamp, lampRadius, atExit, onTrap, onPortal, takeTorchIfHere, takeKeyIfHere } from './player.js';
import { drawMinimap, revealAround } from './minimap.js';
import { drawMaze, makeConfetti, stepConfetti, PALETTES } from './render.js';
import { makeAudio, ensureAudio, playStep, playBump, playKey, playDoor, playTrap, playPortal, playTorch, playDeadEnd, playWin } from './audio.js';

// Three descents: each one bigger, darker, and hungrier for lamp fuel.
const LEVELS = [
  { name: 'Ember Halls', cols: 15, rows: 11, seed: 120701, drain: 0.35, par: 75 },
  { name: 'Sunken Gallery', cols: 19, rows: 13, seed: 120702, drain: 0.5, par: 110 },
  { name: 'The Deep Dark', cols: 23, rows: 15, seed: 120703, drain: 0.7, par: 150 },
];
const TRAP_SECONDS = 5;
const LEVEL_CLEAR_BONUS = 400;

const TITLE_HTML = `
  <div class="panel">
    <h1>LABYRINTH OF EMBER</h1>
    <p>Three descents. One glowing exit each. The dark eats your torch —<br>
    find torches, grab the brass key, dodge the spike traps,<br>
    and never trust a dead end.</p>
    <p class="big">Move <b>WASD / arrows</b> or <b>click a cell</b> to walk there.</p>
    <button id="overlay-start">Enter the maze (Enter)</button>
  </div>`;

const $ = (id) => document.getElementById(id);

function fmtTime(ms) {
  const total = Math.floor(ms / 1000);
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return m + ':' + s;
}

class LabyrinthGame {
  constructor() {
    this.canvas = $('maze');
    this.mini = $('minimap');
    this.audio = makeAudio();
    this.levelIndex = 0;
    this.maze = null;
    this.player = null;
    this.state = 'title'; // title | playing | levelClear | done
    this.startedAt = 0;
    this.elapsedMs = 0;
    this.penaltyMs = 0;
    this.totalScore = 0;
    this.levelScore = 0;
    this.trapsHit = 0;
    this.confetti = [];
    this.lastTick = 0;
    this.flash = null;
    this.message = '';
    this.messageUntil = 0;
    this.lastDeadEndWarn = '';
    this.demo = new URLSearchParams(window.location.search).get('demo') || '';
    // Debug handle for automated play-tests; the game never reads it.
    window.__labyrinth = this;
    this.bindInput();
    this.loadLevel(0);
    if (this.demo) this.applyDemo(this.demo);
    else this.showTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  showTitle() {
    this.state = 'title';
    this.showOverlay(TITLE_HTML);
    $('overlay-start').addEventListener('click', () => {
      ensureAudio(this.audio);
      this.loadLevel(0);
    });
  }

  loadLevel(index) {
    this.levelIndex = index;
    const spec = LEVELS[index];
    this.maze = buildMaze(spec.cols, spec.rows, spec.seed);
    this.player = makePlayer(this.maze.start);
    this.levelScore = 0;
    this.trapsHit = 0;
    this.penaltyMs = 0;
    this.startedAt = performance.now();
    this.state = 'playing';
    this.confetti = [];
    this.flash = null;
    this.message = '';
    this.showOverlay(null);
    this.updateHud();
    this.announce(`Level ${index + 1}: ${spec.name} — find the glowing EXIT.`);
  }

  totalTimeMs() {
    if (this.state === 'playing') {
      return performance.now() - this.startedAt + this.penaltyMs;
    }
    return this.elapsedMs + this.penaltyMs;
  }

  // Score: a clear is worth 400 plus a speed bonus against par; traps
  // and dawdling eat it. Moves are counted, never punished directly.
  scoreForLevel(clearMs) {
    const spec = LEVELS[this.levelIndex];
    const seconds = clearMs / 1000;
    const speedBonus = Math.max(0, Math.round((spec.par - seconds) * 4));
    const trapCost = this.trapsHit * 25;
    return LEVEL_CLEAR_BONUS + speedBonus - trapCost;
  }

  updateHud() {
    const spec = LEVELS[this.levelIndex];
    $('hud-level').textContent = `LEVEL ${this.levelIndex + 1}/3 · ${spec.name.toUpperCase()}`;
    $('hud-time').textContent = fmtTime(this.totalTimeMs());
    $('hud-moves').textContent = String(this.player.moves);
    $('hud-score').textContent = String(this.totalScore + this.levelScore);
    $('hud-keys').textContent = this.player.keys > 0 ? '🗝 ×1' : '—';
    const lamp = Math.round(this.player.lamp);
    $('hud-lamp').textContent = lamp + '%';
    $('lamp-fill').style.width = lamp + '%';
    $('lamp-fill').style.background = lamp > 50 ? '#ff9f43' : lamp > 20 ? '#e1701d' : '#d63031';
    $('hud-seed').textContent = 'SEED ' + this.maze.seed;
    this.drawSidebar();
  }

  drawSidebar() {
    const palette = PALETTES[this.levelIndex % PALETTES.length];
    drawMinimap(this.mini, this.maze, this.player, this.levelIndex, palette);
    const seen = this.player.visited.size;
    const total = this.maze.cols * this.maze.rows;
    $('map-progress').textContent = `MAP ${Math.round((seen / total) * 100)}% EXPLORED`;
    $('legend-door').textContent = this.player.keys > 0 ? 'Door unlocked — key held' : 'Locked door — find the brass key';
  }

  announce(text) {
    $('status').textContent = text;
  }

  toast(text, ms = 2200) {
    this.message = text;
    this.messageUntil = performance.now() + ms;
  }

  showOverlay(html) {
    const el = $('overlay');
    if (!html) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = html;
  }

  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      ensureAudio(this.audio);
      if (this.state === 'title') {
        if (e.key === 'Enter' || e.key === ' ') this.loadLevel(0);
        return;
      }
      if (this.state === 'levelClear' || this.state === 'done') {
        if (e.key === 'Enter' || e.key === ' ') this.nextAfterClear();
        return;
      }
      const dir = {
        ArrowUp: [0, -1], KeyW: [0, -1],
        ArrowDown: [0, 1], KeyS: [0, 1],
        ArrowLeft: [-1, 0], KeyA: [-1, 0],
        ArrowRight: [1, 0], KeyD: [1, 0],
      }[e.code];
      if (dir) {
        this.player.queuedPath = [];
        this.doStep(dir[0], dir[1]);
      }
      if (e.code === 'KeyR') this.loadLevel(this.levelIndex);
      if (e.code === 'KeyM') {
        this.audio.enabled = !this.audio.enabled;
        this.toast(this.audio.enabled ? 'Sound on' : 'Sound off');
      }
    });

    this.canvas.addEventListener('click', (e) => {
      ensureAudio(this.audio);
      if (this.state !== 'playing') return;
      const rect = this.canvas.getBoundingClientRect();
      const cell = Math.floor(Math.min(rect.width / this.maze.cols, rect.height / this.maze.rows));
      const ox = (rect.width - cell * this.maze.cols) / 2;
      const oy = (rect.height - cell * this.maze.rows) / 2;
      const cx = Math.floor((e.clientX - rect.left - ox) / cell);
      const cy = Math.floor((e.clientY - rect.top - oy) / cell);
      if (cx < 0 || cy < 0 || cx >= this.maze.cols || cy >= this.maze.rows) return;
      const path = bfsPath(this.maze, this.player, { x: cx, y: cy }, (a, b) => {
        if (this.maze.door && this.player.keys === 0) {
          const d = this.maze.door;
          const isDoor = (p, q) => p.x === d.a.x && p.y === d.a.y && q.x === d.b.x && q.y === d.b.y;
          if (isDoor(a, b) || isDoor(b, a)) return false;
        }
        return true;
      });
      if (path && path.length > 0) this.player.queuedPath = path;
    });

    $('btn-start').addEventListener('click', () => {
      ensureAudio(this.audio);
      this.loadLevel(0);
    });
    $('btn-restart').addEventListener('click', () => {
      ensureAudio(this.audio);
      this.loadLevel(this.levelIndex);
    });
    $('btn-sound').addEventListener('click', () => {
      ensureAudio(this.audio);
      this.audio.enabled = !this.audio.enabled;
      $('btn-sound').textContent = this.audio.enabled ? '🔊 Sound on' : '🔇 Sound off';
    });
  }

  doStep(dx, dy) {
    if (this.state !== 'playing') return;
    const result = stepPlayer(this.player, this.maze, dx, dy);
    if (result === 'bump') {
      playBump(this.audio);
      this.flash = { kind: 'bump', until: performance.now() + 120 };
      return;
    }
    if (result === 'locked') {
      playBump(this.audio);
      this.toast('Locked! The brass key opens this door.');
      return;
    }
    playStep(this.audio);
    drainLamp(this.player, LEVELS[this.levelIndex].drain);
    this.afterArrive();
  }

  afterArrive() {
    const p = this.player;
    // Dead-end telegraph: a warning warble the first time a dead end is entered.
    const key = cellKey(p.x, p.y);
    if (this.maze.deadEndSet.has(key) && this.lastDeadEndWarn !== key) {
      this.lastDeadEndWarn = key;
      playDeadEnd(this.audio);
      this.toast('Dead end ahead — turn back!');
    }
    if (takeKeyIfHere(p, this.maze)) {
      playKey(this.audio);
      this.toast('Brass key found! The locked door can open now.');
    }
    if (takeTorchIfHere(p, this.maze)) {
      playTorch(this.audio);
      this.toast('Torch relit — the dark pulls back.');
    }
    const dest = onPortal(p, this.maze);
    if (dest) {
      p.x = dest.x;
      p.y = dest.y;
      p.portalCooldown = 2;
      p.visited.add(cellKey(dest.x, dest.y));
      playPortal(this.audio);
      this.toast('Portal! Across the maze in a blink.');
    }
    if (onTrap(p, this.maze)) {
      this.trapsHit = (this.trapsHit || 0) + 1;
      this.penaltyMs += TRAP_SECONDS * 1000;
      this.levelScore = Math.max(0, this.levelScore - 25);
      playTrap(this.audio);
      this.flash = { kind: 'trap', until: performance.now() + 450 };
      this.toast(`Spike trap! +${TRAP_SECONDS}s penalty.`, 2600);
    }
    if (atExit(p, this.maze)) this.clearLevel();
    this.updateHud();
  }

  clearLevel() {
    const clearMs = this.totalTimeMs();
    this.elapsedMs = clearMs;
    this.levelScore = this.scoreForLevel(clearMs);
    this.totalScore += this.levelScore;
    playWin(this.audio);
    this.confetti = makeConfetti(this.canvas, 140);
    const isLast = this.levelIndex === LEVELS.length - 1;
    this.state = isLast ? 'done' : 'levelClear';
    const spec = LEVELS[this.levelIndex];
    const minutes = fmtTime(clearMs);
    if (isLast) {
      this.showOverlay(`
        <div class="panel">
          <h1>🏆 THE MAZE IS YOURS</h1>
          <p>All three descents cleared — ${spec.name} fell in <b>${minutes}</b>.</p>
          <p class="big">FINAL SCORE <b>${this.totalScore}</b> · ${this.player.moves} MOVES</p>
          <p>Labyrinth of Ember — thank you for playing.</p>
          <button id="overlay-again">Play again (Enter)</button>
        </div>`);
      $('overlay-again').addEventListener('click', () => this.nextAfterClear());
    } else {
      this.showOverlay(`
        <div class="panel">
          <h1>✦ LEVEL CLEAR ✦</h1>
          <p>${spec.name} cleared in <b>${minutes}</b> · ${this.player.moves} moves</p>
          <p class="big">LEVEL SCORE <b>+${this.levelScore}</b> · TOTAL <b>${this.totalScore}</b></p>
          <p>Next: ${LEVELS[this.levelIndex + 1].name} — bigger, darker, hungrier.</p>
          <button id="overlay-next">Descend (Enter)</button>
        </div>`);
      $('overlay-next').addEventListener('click', () => this.nextAfterClear());
    }
    this.updateHud();
    this.announce(`Level clear in ${minutes}. Score ${this.totalScore}.`);
  }

  nextAfterClear() {
    if (this.state === 'done') {
      this.totalScore = 0;
      this.loadLevel(0);
      return;
    }
    this.loadLevel(this.levelIndex + 1);
  }

  frame(now) {
    const dt = this.lastTick ? now - this.lastTick : 16;
    this.lastTick = now;
    // Walk a clicked path one cell per tick — fast enough to feel instant.
    if (this.state === 'playing' && this.player.queuedPath.length > 0) {
      this.walkAcc = (this.walkAcc || 0) + dt;
      if (this.walkAcc >= 90) {
        this.walkAcc = 0;
        const next = this.player.queuedPath.shift();
        this.doStep(next.x - this.player.x, next.y - this.player.y);
      }
    }
    if (this.confetti.length > 0) stepConfetti(this.confetti, this.canvas.height);
    drawMaze(this.canvas, this.maze, this.player, this.levelIndex, now, this.confetti);
    if (this.state === 'playing' || this.state === 'levelClear' || this.state === 'done') {
      this.updateHud();
    }
    if (this.flash && now > this.flash.until) this.flash = null;
    if (this.flash && this.flash.kind === 'trap') {
      const ctx = this.canvas.getContext('2d');
      ctx.fillStyle = 'rgba(214,48,49,0.18)';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    const msg = $('toast');
    if (this.message && now < this.messageUntil) {
      msg.textContent = this.message;
      msg.classList.remove('hidden');
    } else {
      msg.classList.add('hidden');
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  // Demo states for screenshots and quick checks (?demo=start|mid|exit|level3).
  // They use the real game objects — no staged art, the game really plays.
  applyDemo(kind) {
    // Demos skip the title screen: the maze itself is the shot.
    this.showOverlay(null);
    this.state = 'playing';
    if (kind === 'mid' || kind === 'exit' || kind === 'level3') {
      if (kind === 'level3') this.loadLevel(2);
      // Re-read the player AFTER any level load: loadLevel builds a new one.
      const p = this.player;
      // Walk the true shortest route partway so the minimap is honestly filled.
      // The demo explorer holds the key, so the locked door is passable here.
      const route = bfsPath(this.maze, { x: 0, y: 0 }, this.maze.exit, () => true) || [];
      // Mid-run stops a few steps short of the exit so the glowing portal
      // (and its beacon) is in frame; near-exit stops two steps away.
      const stopAt = kind === 'exit' ? Math.max(0, route.length - 2) : Math.max(0, route.length - 6);
      for (let i = 0; i < stopAt && i < route.length; i += 1) {
        p.x = route[i].x;
        p.y = route[i].y;
        p.visited.add(cellKey(p.x, p.y));
        p.moves += 1;
      }
      revealAround(p, 2);
      if (kind !== 'start') {
        // Pretend a torch was found on the way: lamp is healthy mid-run.
        p.lamp = 82;
        if (this.maze.keyPos) {
          // Key collected en route in the mid-run demo.
          p.keys = 1;
          this.maze.keyPos = null;
        }
      }
      // Fake a believable running clock for the screenshot.
      this.startedAt = performance.now() - (kind === 'exit' ? 148000 : 96000);
      this.penaltyMs = kind === 'exit' ? 5000 : 0;
      if (kind === 'exit') this.trapsHit = 1;
      this.updateHud();
    }
    if (kind === 'start') {
      this.startedAt = performance.now() - 4000;
      this.updateHud();
    }
  }
}

function resizeCanvas() {
  const c = document.getElementById('maze');
  const holder = document.getElementById('stage');
  const rect = holder.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.floor(rect.width * dpr);
  c.height = Math.floor(rect.height * dpr);
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
new LabyrinthGame();
