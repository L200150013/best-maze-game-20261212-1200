// playtest.mjs — drives the real game in headless Chrome over CDP:
// title screen -> Enter -> walk to the key -> walk to the exit ->
// level-clear overlay -> Enter for level 2. Run with the server up:
//   node serve.ts --port 8080   (in another shell)
//   node playtest.mjs
import { buildMaze, bfsPath, cellKey } from './game/src/maze.js';

const CHROME = process.env.CHROME || '/home/hatch/workspace/tools/chrome-testing/chrome-linux64/chrome';
const PORT = 9222;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { spawn } = await import('node:child_process');
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, '--window-size=1280,800', 'about:blank',
  ], { stdio: 'ignore' });
  try {
    let targets;
    for (let i = 0; i < 30; i += 1) {
      await sleep(500);
      try {
        targets = await (await fetch(`http://localhost:${PORT}/json/list`)).json();
        break;
      } catch { /* not up yet */ }
    }
    if (!targets) throw new Error('chrome devtools did not come up');
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    const events = [];
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.method) {
        events.push(msg);
      }
    };
    const send = (method, params = {}) => new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error('page js error: ' + JSON.stringify(r.result.exceptionDetails));
      return r.result?.result?.value;
    };
    const key = async (code, k, vk) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, windowsVirtualKeyCode: vk });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk });
      await sleep(60);
    };
    const ARROWS = { '0,-1': ['ArrowUp', 'ArrowUp', 38], '0,1': ['ArrowDown', 'ArrowDown', 40], '-1,0': ['ArrowLeft', 'ArrowLeft', 37], '1,0': ['ArrowRight', 'ArrowRight', 39] };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: 'http://localhost:8080/' });
    await sleep(2000);

    const titleVisible = await evalJs(`!document.getElementById('overlay').classList.contains('hidden')`);
    console.log('title overlay visible:', titleVisible);
    if (!titleVisible) throw new Error('title screen did not show');

    await key('Enter', 'Enter', 13);
    await sleep(300);
    const playing = await evalJs(`window.__labyrinth.state`);
    console.log('state after Enter:', playing);
    if (playing !== 'playing') throw new Error('game did not start');

    // Compute real routes with the same seeded maze the page built.
    const maze = buildMaze(15, 11, 120701);
    const noDoor = (a, b) => {
      if (!maze.door) return true;
      const d = maze.door;
      const isDoor = (p, q) => p.x === d.a.x && p.y === d.a.y && q.x === d.b.x && q.y === d.b.y;
      return !(isDoor(a, b) || isDoor(b, a));
    };
    const toKey = bfsPath(maze, { x: 0, y: 0 }, maze.keyPos, noDoor);
    const toExit = bfsPath(maze, maze.keyPos, maze.exit, () => true);
    if (!toKey || !toExit) throw new Error('no route in test maze');
    console.log('route to key:', toKey.length, 'steps; key to exit:', toExit.length, 'steps');

    const portalSet = new Set(maze.portals.map((p) => cellKey(p.x, p.y)));
    // Test routes steer clear of portal cells: a human who steps on one
    // keeps walking from the far side, but a naive re-planner bounces.
    const avoidPortals = (allowDoor) => (a, b) => {
      if (!allowDoor && !noDoor(a, b)) return false;
      if (portalSet.has(cellKey(b.x, b.y))) return false;
      return true;
    };
    const walk = async (target, allowDoor) => {
      // Re-plan from the live position every step: portals can teleport
      // the explorer mid-route, so a fixed step list goes stale.
      for (let guard = 0; guard < 300; guard += 1) {
        const pos = await evalJs(`[window.__labyrinth.player.x, window.__labyrinth.player.y]`);
        if (guard % 10 === 0) console.log('  walk guard', guard, 'pos', JSON.stringify(pos), 'target', JSON.stringify(target));
        if (pos[0] === target.x && pos[1] === target.y) return;
        const route = bfsPath(maze, { x: pos[0], y: pos[1] }, target, avoidPortals(allowDoor));
        if (!route || route.length === 0) throw new Error('no route from ' + JSON.stringify(pos) + ' to ' + JSON.stringify(target));
        const step = route[0];
        const dx = step.x - pos[0];
        const dy = step.y - pos[1];
        const [code, k, vk] = ARROWS[`${dx},${dy}`];
        await key(code, k, vk);
      }
      throw new Error('walk did not reach ' + JSON.stringify(target));
    };
    await walk(maze.keyPos, false);
    const afterKey = await evalJs(`({ keys: window.__labyrinth.player.keys, moves: window.__labyrinth.player.moves, x: window.__labyrinth.player.x, y: window.__labyrinth.player.y })`);
    console.log('after key walk:', JSON.stringify(afterKey));
    if (afterKey.keys !== 1) throw new Error('key was not picked up');

    await walk(maze.exit, true);
    await sleep(500);
    const afterExit = await evalJs(`({ state: window.__labyrinth.state, score: window.__labyrinth.totalScore, level: window.__labyrinth.levelIndex, overlay: !document.getElementById('overlay').classList.contains('hidden') })`);
    console.log('after exit walk:', JSON.stringify(afterExit));
    if (afterExit.state !== 'levelClear' || afterExit.score <= 0) throw new Error('level did not clear with a score');

    await key('Enter', 'Enter', 13);
    await sleep(300);
    const level2 = await evalJs(`({ state: window.__labyrinth.state, level: window.__labyrinth.levelIndex })`);
    console.log('after Enter on clear screen:', JSON.stringify(level2));
    if (level2.level !== 1 || level2.state !== 'playing') throw new Error('did not advance to level 2');

    const errors = events.filter((e) => e.method === 'Runtime.exceptionThrown');
    console.log('page exceptions:', errors.length);
    if (errors.length > 0) throw new Error('page threw: ' + JSON.stringify(errors[0]));
    console.log('PLAYTEST PASSED');
  } finally {
    chrome.kill('SIGKILL');
  }
}

main().catch((e) => { console.error('PLAYTEST FAILED:', e.message); process.exit(1); });
