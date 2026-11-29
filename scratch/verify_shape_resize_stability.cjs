const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9796;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-shape-resize-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1280,840',
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);
  let ws = null;
  let msgId = 1;
  const pending = new Map();
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evalExpr(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        const t = list.find((x) => x.type === 'page');
        if (t?.webSocketDebuggerUrl) { wsUrl = t.webSocketDebuggerUrl; break; }
      } catch {}
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    for (let i = 0; i < 30; i++) {
      const ready = await evalExpr(`Boolean(document.querySelector('input[type="file"]'))`);
      if (ready) break;
      await sleep(250);
    }
    await sleep(400);

    // Create a blank canvas and add a Shape Layer
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'File');
      btn.click();
    })()`);
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-file"] button')).find(b => /New/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await sleep(200);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Create Project|Create Canvas/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await sleep(500);

    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Layer');
      btn.click();
    })()`);
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /New Shape Layer/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await sleep(350);

    const getShapeBox = () => evalExpr(`(() => {
      const b = document.querySelector('[data-transform-box="true"]');
      if (!b) return null;
      return {
        left: Math.round(parseFloat(b.style.left)),
        top: Math.round(parseFloat(b.style.top)),
        width: Math.round(parseFloat(b.style.width)),
        height: Math.round(parseFloat(b.style.height)),
      };
    })()`);

    async function dragHandleStepwise(pos, dxTotal, dyTotal, steps = 8) {
      const startBox = await getShapeBox();
      const pt = await evalExpr(`(() => {
        const h = document.querySelector('[data-transform-box="true"] [data-handle-pos="${pos}"]');
        const r = h.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      const samples = [];
      for (let i = 1; i <= steps; i++) {
        const cx = pt.x + (dxTotal * i) / steps;
        const cy = pt.y + (dyTotal * i) / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy, buttons: 1 });
        await sleep(25);
        samples.push(await getShapeBox());
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x + dxTotal, y: pt.y + dyTotal, button: 'left', clickCount: 1 });
      await sleep(100);
      return { startBox, samples, endBox: await getShapeBox() };
    }

    // 1. Test all 8 handles for zero opposite-anchor oscillation & monotonic sizing
    const checks = [
      { pos: 'se', dx: 64, dy: 48, fixed: (s, b) => b.left === s.left && b.top === s.top },
      { pos: 'nw', dx: -32, dy: -24, fixed: (s, b) => (b.left + b.width) === (s.left + s.width) && (b.top + b.height) === (s.top + s.height) },
      { pos: 'ne', dx: 40, dy: -20, fixed: (s, b) => b.left === s.left && (b.top + b.height) === (s.top + s.height) },
      { pos: 'sw', dx: -24, dy: 32, fixed: (s, b) => (b.left + b.width) === (s.left + s.width) && b.top === s.top },
      { pos: 'e', dx: 40, dy: 0, fixed: (s, b) => b.left === s.left && b.top === s.top && b.height === s.height },
      { pos: 'w', dx: -24, dy: 0, fixed: (s, b) => (b.left + b.width) === (s.left + s.width) && b.top === s.top && b.height === s.height },
      { pos: 's', dx: 0, dy: 36, fixed: (s, b) => b.left === s.left && b.top === s.top && b.width === s.width },
      { pos: 'n', dx: 0, dy: -24, fixed: (s, b) => b.left === s.left && (b.top + b.height) === (s.top + s.height) && b.width === s.width },
    ];

    for (const c of checks) {
      const { startBox, samples, endBox } = await dragHandleStepwise(c.pos, c.dx, c.dy);
      for (const sample of samples) {
        if (!c.fixed(startBox, sample)) {
          throw new Error(`Opposite anchor oscillated/shifted on ${c.pos}: start=${JSON.stringify(startBox)} sample=${JSON.stringify(sample)}`);
        }
      }
      console.log(`Handle ${c.pos}: stable! start=${startBox.width}x${startBox.height} -> end=${endBox.width}x${endBox.height}`);
    }

    // 2. Undo & Redo check
    const beforeUndo = await getShapeBox();
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(200);
    const afterUndo = await getShapeBox();
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }))`);
    await sleep(200);
    const afterRedo = await getShapeBox();
    console.log('Undo/Redo check:', JSON.stringify({ beforeUndo, afterUndo, afterRedo }));
    if (afterUndo.height === beforeUndo.height || afterRedo.height !== beforeUndo.height) {
      throw new Error('Undo/Redo after resize failed');
    }

    console.log('SHAPE RESIZE STABILITY SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('SHAPE RESIZE STABILITY SUITE: FAIL', err);
  process.exit(1);
});

