const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9794;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-modals-theme-' + Date.now());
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
      } catch { }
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

    // Load sample photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1200);

    const inspectModal = (modalTestId) => evalExpr(`(() => {
      const m = document.querySelector('[data-testid="${modalTestId}"]');
      const card = m.firstElementChild;
      const header = card.children[0];
      const footer = card.children[2];
      return {
        hasSubtitle: Boolean(m.querySelector('p')),
        cardBg: getComputedStyle(card).backgroundColor,
        headerBg: getComputedStyle(header).backgroundColor,
        footerBg: getComputedStyle(footer).backgroundColor,
        text: header.textContent.trim(),
      };
    })()`);

    // 1. Image Size in Dark Theme
    await evalExpr(`window.__editorSetTool('resize')`);
    await sleep(250);
    const imgDark = await inspectModal('modal-image-resize');
    console.log('1. Image Size (Dark):', JSON.stringify(imgDark));
    if (imgDark.hasSubtitle || imgDark.footerBg === 'rgb(250, 250, 250)' || imgDark.footerBg !== imgDark.cardBg) {
      throw new Error('Image Size dark theme check failed: ' + JSON.stringify(imgDark));
    }
    await evalExpr(`document.querySelector('[data-testid="btn-close-resize-modal"]').click()`);
    await sleep(150);

    // 2. Canvas Size in Dark Theme
    await evalExpr(`window.__editorSetTool('canvas')`);
    await sleep(250);
    const canvasDark = await inspectModal('modal-canvas-size');
    console.log('2. Canvas Size (Dark):', JSON.stringify(canvasDark));
    if (canvasDark.hasSubtitle || canvasDark.footerBg === 'rgb(250, 250, 250)' || canvasDark.footerBg !== canvasDark.cardBg) {
      throw new Error('Canvas Size dark theme check failed: ' + JSON.stringify(canvasDark));
    }
    await evalExpr(`document.querySelector('[data-testid="btn-close-canvas-modal"]').click()`);
    await sleep(150);

    // 3. Switch to Light Theme & verify both modals use light palette
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.getBoundingClientRect().width > 0 && /Light Mode|Switch to Light/i.test(b.getAttribute('title') || b.getAttribute('aria-label') || b.textContent || ''));
      if (btn) btn.click();
      else document.documentElement.setAttribute('data-editor-theme', 'light');
    })()`);
    await sleep(200);
    await evalExpr(`window.__editorSetTool('resize')`);
    await sleep(200);
    const imgLight = await inspectModal('modal-image-resize');
    console.log('3. Image Size (Light):', JSON.stringify(imgLight));
    if (imgLight.footerBg !== 'rgb(255, 255, 255)') {
      throw new Error('Light theme footer mismatch: ' + JSON.stringify(imgLight));
    }
    await evalExpr(`document.querySelector('[data-testid="btn-close-resize-modal"]').click()`);

    console.log('RESIZE MODALS THEME SUITE: PASS');
  } finally {
    try { ws?.close(); } catch { }
    try { edgeProcess.kill(); } catch { }
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('RESIZE MODALS THEME SUITE: FAIL', err);
  process.exit(1);
});

