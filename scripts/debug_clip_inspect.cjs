const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9589;
const PREVIEW_URL = 'http://localhost:5173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-clip-inspect-' + Date.now());

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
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

    // 1. Add purple rectangle shape layer
    await evalExpr(`
      window.__editorAddShape('rect', {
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

    // 3. Toggle clipping mask
    await evalExpr(`
      window.__editorToggleClippingMask('test_img_1');
    `);
    await sleep(500);

    // Now test elementFromPoint and pixel inspection
    const analysis = await evalExpr(`
      (function() {
        const stage = document.querySelector('[data-canvas-stage]');
        const stageRect = stage.getBoundingClientRect();
        // The image is at stage-relative x=150, y=120, size 200x200
        // Center of image is stage-relative x=250, y=220
        const checkPointX = stageRect.left + 250;
        const checkPointY = stageRect.top + 220;
        const topEl = document.elementFromPoint(checkPointX, checkPointY);

        // Also check what is rendered by drawing stage to a canvas or inspecting imgEl
        const imgEl = document.querySelector('[data-layer-id="test_img_1"]');
        const imgRect = imgEl ? imgEl.getBoundingClientRect() : null;

        // Check if imgEl has clientWidth and clientHeight
        const imgClientW = imgEl ? imgEl.clientWidth : 0;
        const imgClientH = imgEl ? imgEl.clientHeight : 0;

        // Check SVG clipPath element
        const clipPathEl = document.querySelector('#clip-test_img_1');
        const clipBBox = clipPathEl ? clipPathEl.getBBox?.() : null;

        return {
          stageRect: { left: stageRect.left, top: stageRect.top, width: stageRect.width, height: stageRect.height },
          checkPoint: { x: checkPointX, y: checkPointY },
          topElTag: topEl ? topEl.tagName : null,
          topElClass: topEl ? topEl.className : null,
          topElLayerId: topEl ? topEl.closest('[data-layer-id]')?.getAttribute('data-layer-id') : null,
          imgRect: imgRect ? { left: imgRect.left, top: imgRect.top, width: imgRect.width, height: imgRect.height } : null,
          imgClientW,
          imgClientH,
          clipPathOuterHTML: clipPathEl ? clipPathEl.outerHTML : null,
          clipBBox,
        };
      })()
    `);

    console.log('[Analysis]', JSON.stringify(analysis, null, 2));

  } catch (err) {
    console.error('[Error]', err);
  } finally {
    if (ws) {
      try { ws.close(); } catch (e) {}
    }
    try { edgeProcess.kill('SIGKILL'); } catch (e) {}
  }
}

main();

