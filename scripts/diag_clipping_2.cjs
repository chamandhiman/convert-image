const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9594;
const PREVIEW_URL = 'http://localhost:5173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-diag2-' + Date.now());

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);

  let ws = null;
  let msgId = 1;

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const message = JSON.stringify({ id, method, params });
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method}`));
      }, 25000);

      const handler = (evt) => {
        try {
          const raw = typeof evt.data === 'string' ? evt.data : evt.data.toString();
          const res = JSON.parse(raw);
          if (res.id === id) {
            clearTimeout(timer);
            ws.removeEventListener('message', handler);
            if (res.error) reject(res.error);
            else resolve(res.result);
          }
        } catch (e) {}
      };
      ws.addEventListener('message', handler);
      ws.send(message);
    });
  }

  async function evalExpr(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }

  async function takeScreenshot(name) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const filePath = path.join(SCREENSHOT_DIR, name);
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
    console.log(`[Screenshot] Saved: ${name}`);
    return filePath;
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      try {
        const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        if (response.ok) {
          const targets = await response.json();
          const page = targets.find((t) => t.type === 'page') || targets[0];
          if (page && page.webSocketDebuggerUrl) {
            wsUrl = page.webSocketDebuggerUrl;
            break;
          }
        }
      } catch (e) {}
    }

    const WSClient = typeof WebSocket !== 'undefined' ? WebSocket : globalThis.WebSocket;
    ws = new WSClient(wsUrl);
    await new Promise((resolve) => { ws.onopen = resolve; });

    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await send('Page.navigate', { url: PREVIEW_URL });

    for (let i = 0; i < 40; i++) {
      const ready = await evalExpr(`Boolean(window.__editorAddShape && window.__editorSetTool && document.querySelector('[data-canvas-stage]'))`);
      if (ready) break;
      const hasWelcome = await evalExpr(`Boolean(document.querySelector('[data-testid="preset-card-ig-post"], [data-testid="welcome-card-new-project"]'))`);
      if (hasWelcome) {
        await evalExpr(`
          const card = document.querySelector('[data-testid="preset-card-ig-post"]') || document.querySelector('[data-testid="welcome-card-new-project"]');
          card?.click();
          setTimeout(() => {
            document.querySelector('[data-testid="new-project-submit-btn"]')?.click();
          }, 300);
        `);
      }
      await sleep(500);
    }

    // 1. Add purple rectangle
    await evalExpr(`
      window.__editorAddShape('rounded-rect', {
        name: 'Rectangle',
        x: 100,
        y: 100,
        width: 300,
        height: 250,
        fillColor: '#8b5cf6',
        strokeColor: '#7c3aed',
        strokeWidth: 0,
        borderRadius: 24,
      });
    `);
    await sleep(400);

    // 2. Add sample image
    await evalExpr(`
      (function() {
        const c = document.createElement('canvas');
        c.width = 200;
        c.height = 200;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(0, 0, 200, 200);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(100, 100, 70, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText('SAMPLE', 45, 110);
        const dataUrl = c.toDataURL();

        window.__editorAddLayer({
          id: 'test_img_1',
          name: 'Sample Image',
          type: 'image',
          dataUrl: dataUrl,
          x: 150,
          y: 120,
          width: 200,
          height: 200,
          opacity: 100,
        });
      })()
    `);
    await sleep(400);

    // 3. Toggle clipping mask
    await evalExpr(`window.__editorToggleClippingMask('test_img_1');`);
    await sleep(400);

    // Test 1: Direct transform on <path transform="...">
    await evalExpr(`
      (function() {
        const clipEl = document.querySelector('#clip-test_img_1');
        if (clipEl) {
          clipEl.innerHTML = '<path transform="translate(-50, -20)" d="M 24 0 L 276 0 Q 300 0 300 24 L 300 226 Q 300 250 276 250 L 24 250 Q 0 250 0 226 L 0 24 Q 0 0 24 0 Z"></path>';
        }
      })()
    `);
    await sleep(200);
    await takeScreenshot('diag2_01_path_with_transform.png');

    // Test 2: Direct path with coordinates offset baked into d="..." (no transform attribute)
    // Offset each coord by -50 x, -20 y:
    // M 24 0 -> M -26 -20
    // L 276 0 -> L 226 -20
    // Q 300 0 300 24 -> Q 250 -20 250 4
    // L 300 226 -> L 250 206
    // Q 300 250 276 250 -> Q 250 230 226 230
    // L 24 250 -> L -26 230
    // Q 0 250 0 226 -> Q -50 230 -50 206
    // L 0 24 -> L -50 4
    // Q 0 0 24 0 -> Q -50 -20 -26 -20 Z
    await evalExpr(`
      (function() {
        const clipEl = document.querySelector('#clip-test_img_1');
        if (clipEl) {
          clipEl.innerHTML = '<path d="M -26 -20 L 226 -20 Q 250 -20 250 4 L 250 206 Q 250 230 226 230 L -26 230 Q -50 230 -50 206 L -50 4 Q -50 -20 -26 -20 Z"></path>';
        }
      })()
    `);
    await sleep(200);
    await takeScreenshot('diag2_02_path_baked_offset.png');

    // Test 3: What if clipPath itself has transform, or clipPath has clipPathUnits="userSpaceOnUse" vs without?
    // What if <rect x="-50" y="-20" width="300" height="250" rx="24" ry="24" />
    await evalExpr(`
      (function() {
        const clipEl = document.querySelector('#clip-test_img_1');
        if (clipEl) {
          clipEl.innerHTML = '<rect x="-50" y="-20" width="300" height="250" rx="24" ry="24" />';
        }
      })()
    `);
    await sleep(200);
    await takeScreenshot('diag2_03_rect_rx_ry.png');

  } catch (err) {
    console.error('[Error]', err);
  } finally {
    if (ws) ws.close();
    edgeProcess.kill('SIGKILL');
  }
}

main();

