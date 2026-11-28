const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9777;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-sel-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1440,900',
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

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async function dragFromTo(x1, y1, x2, y2, modifiers = 0) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1, modifiers });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1, modifiers });
    for (let i = 1; i <= 8; i++) {
      const t = i / 8;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, buttons: 1, modifiers });
      await sleep(15);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1, modifiers });
  }

  async function selectFlyoutTool(slotId, toolId) {
    const c = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="corner-trigger-${slotId}"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!c) throw new Error(`Missing flyout trigger ${slotId}`);
    await clickAt(c.x, c.y);
    await sleep(200);
    const btn = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="tool-${toolId}"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!btn) throw new Error(`Missing tool ${toolId}`);
    await clickAt(btn.x, btn.y);
    await sleep(200);
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        const list = await resp.json();
        const pageTarget = list.find((t) => t.type === 'page');
        if (pageTarget?.webSocketDebuggerUrl) {
          wsUrl = pageTarget.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    if (!fileInput?.nodeId) throw new Error('File input not found');
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    const stage = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      if (!s) return null;
      const r = s.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    if (!stage) throw new Error('Stage not found');

    // 1. Rect Marquee + Add mode
    await selectFlyoutTool('slot-marquee', 'marquee-rect');
    await dragFromTo(stage.left + 40, stage.top + 40, stage.left + 160, stage.top + 140);
    await sleep(150);
    const rectAnts = await evalExpr(`Boolean(document.querySelector('[data-testid="marching-ants-overlay"] rect'))`);
    // Switch to +Add mode and drag overlapping rect -> produces pixel mask <path>
    const addModeBtn = await evalExpr(`(() => { const el = document.querySelector('[data-testid="btn-sel-mode-add"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
    await clickAt(addModeBtn.x, addModeBtn.y);
    await sleep(100);
    await dragFromTo(stage.left + 120, stage.top + 100, stage.left + 240, stage.top + 200);
    await sleep(200);
    const combinedMaskAnts = await evalExpr(`Boolean(document.querySelector('[data-testid="marching-ants-overlay"] path'))`);
    console.log('1. Rect Marquee + Add:', { rectAnts, combinedMaskAnts });

    // Switch back to New mode & Deselect
    const newModeBtn = await evalExpr(`(() => { const el = document.querySelector('[data-testid="btn-sel-mode-replace"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
    await clickAt(newModeBtn.x, newModeBtn.y);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', modifiers: 2 });
    await sleep(100);

    // 2. Elliptical Marquee (Shift circle)
    await selectFlyoutTool('slot-marquee', 'marquee-ellipse');
    await dragFromTo(stage.left + 100, stage.top + 100, stage.left + 240, stage.top + 180, 8);
    await sleep(150);
    const ellipseCircle = await evalExpr(`(() => { const e = document.querySelector('[data-testid="marching-ants-overlay"] ellipse'); return e ? { rx: e.getAttribute('rx'), ry: e.getAttribute('ry') } : null; })()`);
    console.log('2. Elliptical Marquee (Shift):', JSON.stringify(ellipseCircle));

    // Deselect before Lasso
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', modifiers: 2 });
    await sleep(100);

    // 3. Freehand Lasso
    await selectFlyoutTool('slot-lasso', 'lasso');
    await dragFromTo(stage.left + 150, stage.top + 150, stage.left + 260, stage.top + 250);
    await sleep(150);
    const lassoAnts = await evalExpr(`Boolean(document.querySelector('[data-testid="marching-ants-overlay"] polygon'))`);
    console.log('3. Lasso:', lassoAnts);

    // 4. Polygonal Lasso (4 clicks + close)
    await selectFlyoutTool('slot-lasso', 'polygonal-lasso');
    const p1 = { x: stage.left + 100, y: stage.top + 100 };
    await clickAt(p1.x, p1.y);
    await sleep(100);
    await clickAt(stage.left + 220, stage.top + 100);
    await sleep(100);
    await clickAt(stage.left + 220, stage.top + 220);
    await sleep(100);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: stage.left + 140, y: stage.top + 200 });
    await sleep(100);
    const polyPreview = await evalExpr(`Boolean(document.querySelector('[data-testid="lasso-preview-overlay"]'))`);
    await clickAt(p1.x, p1.y);
    await sleep(150);
    const polyAnts = await evalExpr(`Boolean(document.querySelector('[data-testid="marching-ants-overlay"] polygon'))`);
    console.log('4. Polygonal Lasso:', { polyPreview, polyAnts });

    // 5. Magnetic Lasso
    await selectFlyoutTool('slot-lasso', 'magnetic-lasso');
    const mp1 = { x: stage.left + stage.width * 0.3, y: stage.top + stage.height * 0.3 };
    await clickAt(mp1.x, mp1.y);
    await sleep(250);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: stage.left + stage.width * 0.5, y: stage.top + stage.height * 0.3 });
    await sleep(100);
    await clickAt(stage.left + stage.width * 0.5, stage.top + stage.height * 0.5);
    await sleep(100);
    await clickAt(stage.left + stage.width * 0.3, stage.top + stage.height * 0.5);
    await sleep(100);
    await clickAt(mp1.x, mp1.y);
    await sleep(150);
    const magAnts = await evalExpr(`Boolean(document.querySelector('[data-testid="marching-ants-overlay"] polygon'))`);
    console.log('5. Magnetic Lasso:', magAnts);

    // 6. Magic Wand
    await selectFlyoutTool('slot-lasso', 'magic-wand');
    await clickAt(stage.left + stage.width * 0.5, stage.top + stage.height * 0.5);
    await sleep(400);
    const wandAnts = await evalExpr(`Boolean(document.querySelector('[data-testid="marching-ants-overlay"] path'))`);
    console.log('6. Magic Wand:', wandAnts);

    // 7. Object Selection (deselect first to verify fresh object selection)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', modifiers: 2 });
    await sleep(100);
    await selectFlyoutTool('slot-lasso', 'object-selection');
    await dragFromTo(stage.left + stage.width * 0.25, stage.top + stage.height * 0.2, stage.left + stage.width * 0.75, stage.top + stage.height * 0.8);
    await sleep(500);
    const objAnts = await evalExpr(`Boolean(document.querySelector('[data-testid="marching-ants-overlay"] path, [data-testid="marching-ants-overlay"] rect'))`);
    console.log('7. Object Selection:', objAnts);

    const passed =
      rectAnts &&
      combinedMaskAnts &&
      ellipseCircle &&
      ellipseCircle.rx === ellipseCircle.ry &&
      lassoAnts &&
      polyPreview &&
      polyAnts &&
      magAnts &&
      wandAnts &&
      objAnts;

    console.log('\nSELECTION SUITE:', passed ? 'PASS' : 'FAIL');
    if (!passed) process.exitCode = 1;
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});

