const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9591;
const PREVIEW_URL = 'http://localhost:5173/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-inspect-' + Date.now());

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

    await evalExpr(`
      (function() {
        const c = document.createElement('canvas');
        c.width = 200;
        c.height = 200;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(0, 0, 200, 200);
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

    await evalExpr(`window.__editorToggleClippingMask('test_img_1');`);
    await sleep(400);

    const info = await evalExpr(`
      (function() {
        const imgEl = document.querySelector('[data-layer-id="test_img_1"]');
        const clipEl = document.querySelector('#clip-test_img_1');
        const cs = window.getComputedStyle(imgEl);
        return {
          clipPathStyle: imgEl.style.clipPath,
          clipPathComputed: cs.clipPath,
          webkitClipPathComputed: cs.webkitClipPath,
          outerHTML_clip: clipEl?.outerHTML,
          parentSVG_outerHTML: clipEl?.closest('svg')?.outerHTML?.slice(0, 500),
          imgInnerCanvasOrImg: imgEl.innerHTML,
        };
      })()
    `);

    console.log('INFO:', JSON.stringify(info, null, 2));

  } finally {
    if (ws) ws.close();
    edgeProcess.kill('SIGKILL');
  }
}

main();

