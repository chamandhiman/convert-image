const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9257;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit';
const ARTIFACTS_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-pen-zoom2-' + Date.now());

const results = {
  checks: [],
  screenshots: [],
};

function pass(name, details = '') {
  console.log(`[PASS] ${name}${details ? ` - ${details}` : ''}`);
  results.checks.push({ name, status: 'PASS', details });
}

function fail(name, details = '') {
  console.error(`[FAIL] ${name}${details ? ` - ${details}` : ''}`);
  results.checks.push({ name, status: 'FAIL', details });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log('[Test] Testing Pen Tool Starting Anchor Path Closing across Zoom Levels (25%, 50%, 100%, 200%)...');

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
    '--window-size=1440,900',
    'about:blank',
  ]);

  let ws = null;
  let msgId = 1;

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const msg = JSON.stringify({ id, method, params });
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method}`));
      }, 25000);

      const handler = (evt) => {
        try {
          const raw = typeof evt.data === 'string' ? evt.data : evt.data.toString();
          const resp = JSON.parse(raw);
          if (resp.id === id) {
            clearTimeout(timer);
            ws.removeEventListener('message', handler);
            if (resp.error) {
              reject(new Error(resp.error.message || JSON.stringify(resp.error)));
            } else {
              resolve(resp.result);
            }
          }
        } catch (e) {
          // ignore
        }
      };

      ws.addEventListener('message', handler);
      ws.send(msg);
    });
  }

  async function evaluate(expr) {
    const res = await sendCommand('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    return res.result?.value;
  }

  async function captureScreenshot(fileName) {
    const shot = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(ARTIFACTS_DIR, fileName);
    fs.writeFileSync(fullPath, Buffer.from(shot.data, 'base64'));
    console.log(`Saved screenshot: ${fileName}`);
    results.screenshots.push(fileName);
  }

  try {
    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const page = list.find((t) => t.type === 'page') || list[0];
          ws = new WebSocket(page.webSocketDebuggerUrl);
          break;
        }
      } catch (e) {
        await sleep(300);
      }
    }

    if (!ws) throw new Error('Could not connect to Edge');
    await new Promise((resolve) => (ws.onopen = resolve));

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');

    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // Accept cookies
    await evaluate(`
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
      document.documentElement.setAttribute('data-editor-theme', 'dark');
      localStorage.setItem('image_convert_editor_theme', 'dark');
    `);
    await sleep(300);

    // Load test artwork
    await evaluate(`
      new Promise((resolve) => {
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 600;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 800, 600);
        ctx.fillStyle = '#333333';
        ctx.font = '24px Poppins, sans-serif';
        ctx.fillText('Zoom Resilience Pen Test', 50, 100);
        canvas.toBlob((blob) => {
          const file = new File([blob], 'pen-zoom-test.png', { type: 'image/png' });
          const dt = new DataTransfer();
          dt.items.add(file);
          const input = document.querySelector('input[data-testid="main-file-input"]');
          if (input) {
            input.files = dt.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
          resolve(true);
        }, 'image/png');
      });
    `);
    await sleep(1500);

    await evaluate(`window.__editorSetTool('pen')`);
    await sleep(300);

    const zoomLevels = [0.25, 0.5, 1.0, 2.0];

    for (const z of zoomLevels) {
      console.log(`\n--- Testing Zoom Level: ${(z * 100).toFixed(0)}% ---`);

      // Set zoom & deselect any prior selected layers
      await evaluate(`
        window.__editorSetZoom(${z});
        window.__editorSelectLayer(null);
        window.__editorSelectLayers([]);
      `);
      await sleep(300);

      // Setup pen path
      const setupResult = await evaluate(`
        (() => {
          const startId = 'anchor-zoom-' + Date.now();
          const p = {
            points: [
              { id: startId, x: 250, y: 200, type: 'corner', isStartAnchor: true },
              { id: 'p2', x: 500, y: 200, type: 'corner' },
              { id: 'p3', x: 375, y: 400, type: 'corner' }
            ],
            closed: false,
            startAnchorId: startId,
            startAnchor: { x: 250, y: 200, id: startId }
          };
          if (typeof window.__editorSetPenPath === 'function') {
            window.__editorSetPenPath(p);
            return { called: true, pen: window.__editorGetPenPath() };
          }
          return { called: false, fnType: typeof window.__editorSetPenPath };
        })()
      `);
      console.log('setupResult for zoom', z, JSON.stringify(setupResult));
      await sleep(500);

      // Verify hit target exists with data-can-close
      const hitTargetInfo = await evaluate(`
        (() => {
          const allTargets = Array.from(document.querySelectorAll('[data-testid^="anchor-hit-target-"]'));
          const target = document.querySelector('[data-testid="anchor-hit-target-0"]');
          const overlay = document.querySelector('[data-testid="vector-path-overlay"]');
          const isDrawing = overlay?.getAttribute('data-drawing');
          if (!target) return { notFound: true, totalTargets: allTargets.length, hasOverlay: Boolean(overlay), isDrawing };
          const r = parseFloat(target.getAttribute('r') || '0');
          const canClose = target.getAttribute('data-can-close') === 'true';
          return { r, canClose };
        })()
      `);

      const expectedMinRadius = Math.max(16, 16 / z);
      if (hitTargetInfo && hitTargetInfo.canClose && hitTargetInfo.r >= Math.min(16, expectedMinRadius)) {
        pass(`Zoom ${(z * 100).toFixed(0)}% Hit Target`, `Radius is ${hitTargetInfo.r.toFixed(1)}px (expected >= 16px, zoom=${z}), canClose=true`);
      } else {
        fail(`Zoom ${(z * 100).toFixed(0)}% Hit Target`, JSON.stringify(hitTargetInfo));
      }

      // Close the path by clicking start anchor
      await evaluate(`
        (() => {
          const target = document.querySelector('[data-testid="anchor-hit-target-0"]');
          target?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
        })()
      `);
      await sleep(300);

      const closedCheck = await evaluate(`
        (() => {
          const pen = window.__editorGetPenPath();
          const layers = window.__editorGetLayers();
          const last = layers[layers.length - 1];
          return {
            penClosed: pen === null,
            layerType: last?.type,
            isClosed: last?.closed,
            pointCount: last?.points?.length
          };
        })()
      `);

      if (closedCheck.penClosed && closedCheck.isClosed && closedCheck.pointCount === 3) {
        pass(`Zoom ${(z * 100).toFixed(0)}% Path Closing`, `Cleanly closed into vector shape layer with exactly 3 points`);
      } else {
        fail(`Zoom ${(z * 100).toFixed(0)}% Path Closing`, JSON.stringify(closedCheck));
      }
    }

    await captureScreenshot('pen_close_05_zoom_resilience_verified.png');

    const allPassed = results.checks.every((c) => c.status === 'PASS');
    console.log('\n=========================================');
    console.log(`Zoom Resilience Verification: ${allPassed ? 'ALL PASSED' : 'SOME FAILED'}`);
    console.log(`Passed: ${results.checks.filter(c => c.status === 'PASS').length} / ${results.checks.length}`);
    console.log('=========================================');

    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'pen_tool_zoom_resilience_verification.json'),
      JSON.stringify(results, null, 2)
    );

  } catch (err) {
    console.error('Test execution error:', err);
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
  }
}

main();
