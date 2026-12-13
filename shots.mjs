// shots.mjs — takes the four real screenshots for the make.fun hand-in:
//   node serve.ts --port 8081   (in another shell)
//   node shots.mjs
// Captures ?demo=mid|start|exit|level3 in headless Chrome over CDP and
// writes PNGs to /tmp, then converts them to JPEGs in screenshots/.
// Nothing here is staged art: each shot is the live game mid-frame.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const CHROME = process.env.CHROME || '/home/hatch/workspace/tools/chrome-testing/chrome-linux64/chrome';
const PORT = 9223;
const BASE = 'http://localhost:8081';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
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
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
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
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    const shots = [
      ['mid', '1-cover'],
      ['start', '2-start'],
      ['exit', '3-exit'],
      ['level3', '4-deep'],
    ];
    for (const [demo, name] of shots) {
      await send('Page.navigate', { url: `${BASE}/?demo=${demo}` });
      await sleep(2500);
      const state = await evalJs(`({
        state: window.__labyrinth.state,
        level: window.__labyrinth.levelIndex + 1,
        moves: window.__labyrinth.player.moves,
        time: document.getElementById('hud-time').textContent,
        map: document.getElementById('map-progress').textContent,
        keys: window.__labyrinth.player.keys,
        px: window.__labyrinth.player.x, py: window.__labyrinth.player.y,
        ex: window.__labyrinth.maze.exit.x, ey: window.__labyrinth.maze.exit.y,
      })`);
      console.log(name, JSON.stringify(state));
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(`/tmp/${name}.png`, Buffer.from(shot.result.data, 'base64'));
    }
    console.log('SHOTS DONE');
  } finally {
    chrome.kill('SIGKILL');
  }
}

main().catch((e) => { console.error('SHOTS FAILED:', e.message); process.exit(1); });
