const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9779;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-mobstat-' + Date.now());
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
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    const mobileState = await evalExpr(`(() => {
      const dim = document.querySelector('[data-testid="status-bar-dimensions"]');
      const mp = document.querySelector('[data-testid="status-bar-megapixels"]');
      return {
        dimDisplay: dim ? getComputedStyle(dim).display : null,
        mpDisplay: mp ? getComputedStyle(mp).display : null,
      };
    })()`);
    console.log('Mobile (390x844):', JSON.stringify(mobileState));
    if (mobileState.dimDisplay !== 'none' || mobileState.mpDisplay !== 'none') {
      throw new Error('Expected dimensions and megapixels hidden on mobile: ' + JSON.stringify(mobileState));
    }

    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const desktopState = await evalExpr(`(() => {
      const dim = document.querySelector('[data-testid="status-bar-dimensions"]');
      const mp = document.querySelector('[data-testid="status-bar-megapixels"]');
      return {
        dimDisplay: dim ? getComputedStyle(dim).display : null,
        mpDisplay: mp ? getComputedStyle(mp).display : null,
      };
    })()`);
    console.log('Desktop (1440x900):', JSON.stringify(desktopState));
    if (desktopState.dimDisplay === 'none' || desktopState.mpDisplay === 'none') {
      throw new Error('Expected dimensions and megapixels visible on desktop: ' + JSON.stringify(desktopState));
    }

    console.log('MOBILE STATUS BAR CHECK: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('MOBILE STATUS BAR CHECK: FAIL', err);
  process.exit(1);
});

