const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9588;
const PREVIEW_URL = 'http://localhost:5173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-clip-debug-' + Date.now());

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log('[Debug] Launching Edge...');
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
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
      await sleep(300);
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
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log(`[Debug] Navigating to ${PREVIEW_URL}...`);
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

    console.log('[Debug] Editor ready. Setting up base shape and image layer...');

    // 1. Add purple rectangle shape layer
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
    await sleep(500);

    // 2. Add an image layer above the rectangle
    // Create a 200x200 sample image dataUrl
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
    await sleep(500);

    // Screenshot BEFORE clipping mask
    await takeScreenshot('debug_clip_01_before_clipping.png');

    // 3. Toggle clipping mask on the image layer
    await evalExpr(`
      window.__editorToggleClippingMask('test_img_1');
    `);
    await sleep(500);

    // Screenshot AFTER clipping mask
    await takeScreenshot('debug_clip_02_after_clipping.png');

    // Inspect DOM & CSS of clipped image layer
    const debugInfo = await evalExpr(`
      (function() {
        const layers = window.__editorGetLayers();
        const imgLayer = layers.find(l => l.id === 'test_img_1');
        const shapeLayer = layers.find(l => l.name === 'Rectangle');
        const imgEl = document.querySelector('[data-layer-id="test_img_1"]');
        const clipPathEl = document.querySelector('#clip-test_img_1');
        const svgDefs = clipPathEl ? clipPathEl.parentElement.innerHTML : 'No clipPath found';

        const computed = imgEl ? window.getComputedStyle(imgEl) : null;

        return {
          layers: layers.map(l => ({ id: l.id, name: l.name, type: l.type, clippingMask: l.clippingMask, x: l.x, y: l.y, w: l.width, h: l.height })),
          imgElExists: Boolean(imgEl),
          clipPathCss: computed ? computed.clipPath : null,
          webkitClipPathCss: computed ? computed.webkitClipPath : null,
          display: computed ? computed.display : null,
          visibility: computed ? computed.visibility : null,
          opacity: computed ? computed.opacity : null,
          width: computed ? computed.width : null,
          height: computed ? computed.height : null,
          left: computed ? computed.left : null,
          top: computed ? computed.top : null,
          clipPathDef: clipPathEl ? clipPathEl.outerHTML : null,
          imgRect: imgEl ? imgEl.getBoundingClientRect() : null,
          baseShapeRect: shapeLayer ? { x: shapeLayer.x, y: shapeLayer.y, w: shapeLayer.width, h: shapeLayer.height } : null,
        };
      })()
    `);

    console.log('[Debug] Debug Info:', JSON.stringify(debugInfo, null, 2));

  } catch (err) {
    console.error('[Debug Error]', err);
  } finally {
    if (ws) {
      try { ws.close(); } catch (e) {}
    }
    try { edgeProcess.kill('SIGKILL'); } catch (e) {}
  }
}

main();

