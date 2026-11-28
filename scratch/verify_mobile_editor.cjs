const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9778;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-mob-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=390,844',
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

  async function tapAt(x, y) {
    await send('Input.synthesizeTapGesture', { x: Math.round(x), y: Math.round(y), duration: 60, tapCount: 1 });
  }

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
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
      } catch { }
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
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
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

    // 1. Mobile layout geometry
    const mobLayout = await evalExpr(`(() => {
      const vp = document.querySelector('[data-testid="canvas-viewport"]')?.getBoundingClientRect();
      const tb = document.querySelector('[data-testid="left-tool-panel"]')?.getBoundingClientRect();
      const rw = document.querySelector('[data-testid="right-workspace"]')?.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="mobile-panels-bar"]')?.getBoundingClientRect();
      return {
        vpW: Math.round(vp?.width || 0),
        tbW: Math.round(tb?.width || 0),
        rwW: Math.round(rw?.width || 0),
        barVisible: Boolean(bar && bar.width > 0),
      };
    })()`);
    console.log('1. Mobile Layout (390x844):', JSON.stringify(mobLayout));

    // 2. Open Mobile Layers -> Properties -> History -> Close
    await evalExpr(`document.querySelector('[data-testid="mobile-panel-btn-layers"]').click()`);
    await sleep(250);
    const sheetOpen = await evalExpr(`(() => { const rw = document.querySelector('[data-testid="right-workspace"]').getBoundingClientRect(); return { w: Math.round(rw.width), h: Math.round(rw.height) }; })()`);
    await evalExpr(`document.querySelector('[data-testid="tab-properties"]').click()`);
    await sleep(150);
    await evalExpr(`document.querySelector('[data-testid="tab-history"]').click()`);
    await sleep(150);
    await evalExpr(`document.querySelector('[data-testid="btn-close-mobile-panel"]').click()`);
    await sleep(200);
    const sheetClosed = await evalExpr(`Math.round(document.querySelector('[data-testid="right-workspace"]').getBoundingClientRect().width)`);
    console.log('2. Mobile Panels Drawer:', JSON.stringify({ sheetOpen, sheetClosed }));

    // 3. Mobile Text Creation
    await evalExpr(`document.querySelector('[data-testid="tool-text"]').click()`);
    await sleep(200);
    const activeToolMob = await evalExpr(`document.querySelector('[data-tool-active="true"]')?.getAttribute('data-tool-id')`);
    const stageRect = await evalExpr(`(() => { const r = document.querySelector('[data-canvas-stage="true"]').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()`);
    await tapAt(Math.round(stageRect.left + stageRect.width / 2), Math.round(stageRect.top + stageRect.height / 2));
    await sleep(250);
    const hasMobDraft = await evalExpr(`Boolean(document.querySelector('[data-testid="text-draft-container"]'))`);
    console.log('DEBUG MobText:', { activeToolMob, stageRect, hasMobDraft });
    await send('Input.insertText', { text: 'MOBILE' });
    await sleep(150);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', modifiers: 2 });
    await sleep(200);
    const mobText = await evalExpr(`document.querySelector('[data-text-content="true"]')?.textContent`);
    console.log('3. Mobile Text:', mobText);

    // 4. Desktop Regression Check (1440x900)
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const deskLayout = await evalExpr(`(() => {
      const tb = document.querySelector('[data-testid="left-tool-panel"]')?.getBoundingClientRect();
      const rw = document.querySelector('[data-testid="right-workspace"]')?.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="mobile-panels-bar"]')?.getBoundingClientRect();
      return {
        tbW: Math.round(tb?.width || 0),
        rwW: Math.round(rw?.width || 0),
        barVisible: Boolean(bar && bar.width > 0),
      };
    })()`);
    console.log('4. Desktop Layout (1440x900):', JSON.stringify(deskLayout));

    const passed =
      mobLayout.vpW >= 300 &&
      mobLayout.tbW === 44 &&
      mobLayout.rwW === 0 &&
      mobLayout.barVisible &&
      sheetOpen.h > 200 &&
      sheetClosed === 0 &&
      mobText === 'MOBILE' &&
      deskLayout.tbW === 40 &&
      deskLayout.rwW === 290 &&
      !deskLayout.barVisible;

    console.log('\nMOBILE + DESKTOP REGRESSION SUITE:', passed ? 'PASS' : 'FAIL');
    if (!passed) process.exitCode = 1;
  } finally {
    try { ws?.close(); } catch { }
    try { edgeProcess.kill(); } catch { }
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});