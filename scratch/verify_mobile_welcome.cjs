const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9780;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-mobwel-' + Date.now());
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

    const mobileState = await evalExpr(`(() => {
      const newCard = document.querySelector('[data-testid="welcome-card-new-project"]');
      const openCard = document.querySelector('[data-testid="welcome-card-open-file"]');
      const dropzone = document.querySelector('[data-testid="welcome-upload-dropzone"]');
      const presets = document.querySelector('[data-testid="popular-presets-row"]')?.parentElement;
      const newRect = newCard?.getBoundingClientRect();
      const openRect = openCard?.getBoundingClientRect();
      return {
        dropzoneDisplay: dropzone ? getComputedStyle(dropzone).display : null,
        presetsDisplay: presets ? getComputedStyle(presets).display : null,
        newRect: newRect ? { left: Math.round(newRect.left), right: Math.round(newRect.right), top: Math.round(newRect.top), width: Math.round(newRect.width), height: Math.round(newRect.height) } : null,
        openRect: openRect ? { left: Math.round(openRect.left), right: Math.round(openRect.right), top: Math.round(openRect.top), width: Math.round(openRect.width), height: Math.round(openRect.height) } : null,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
      };
    })()`);
    console.log('Mobile (390x844):', JSON.stringify(mobileState));
    if (mobileState.dropzoneDisplay !== 'none' || mobileState.presetsDisplay !== 'none') {
      throw new Error('Expected dropzone and presets hidden on mobile: ' + JSON.stringify(mobileState));
    }
    if (!mobileState.newRect || !mobileState.openRect || mobileState.newRect.width <= 0 || mobileState.openRect.width <= 0) {
      throw new Error('Expected both action cards visible on mobile');
    }

    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const desktopState = await evalExpr(`(() => {
      const dropzone = document.querySelector('[data-testid="welcome-upload-dropzone"]');
      const presets = document.querySelector('[data-testid="popular-presets-row"]')?.parentElement;
      const presetCards = document.querySelectorAll('[data-testid^="preset-card-"]');
      const customSize = document.querySelector('[data-testid="preset-card-custom-size"]');
      return {
        dropzoneDisplay: dropzone ? getComputedStyle(dropzone).display : null,
        presetsDisplay: presets ? getComputedStyle(presets).display : null,
        presetCount: presetCards.length,
        hasCustomSize: Boolean(customSize),
      };
    })()`);
    console.log('Desktop (1440x900):', JSON.stringify(desktopState));
    if (desktopState.dropzoneDisplay === 'none' || desktopState.presetsDisplay === 'none') {
      throw new Error('Expected dropzone and presets visible on desktop: ' + JSON.stringify(desktopState));
    }
    if (desktopState.hasCustomSize || desktopState.presetCount !== 4) {
      throw new Error('Expected 4 presets without Custom Size: ' + JSON.stringify(desktopState));
    }

    console.log('MOBILE WELCOME SCREEN CHECK: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('MOBILE WELCOME SCREEN CHECK: FAIL', err);
  process.exit(1);
});

