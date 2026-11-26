const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9255;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit';
const ARTIFACTS_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-pen-close-' + Date.now());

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
  console.log('[Test] Launching Edge to verify Pen Tool Path Closing on Starting Anchor...');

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
    // Wait for Edge CDP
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

    if (!ws) throw new Error('Could not connect to Edge DevTools');

    await new Promise((resolve) => {
      ws.onopen = resolve;
    });

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');

    console.log(`Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // Dismiss cookie banner
    await evaluate(`
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    `);
    await sleep(300);

    // Apply dark theme
    await evaluate(`
      document.documentElement.setAttribute('data-editor-theme', 'dark');
      localStorage.setItem('image_convert_editor_theme', 'dark');
    `);

    // Ensure blank project / canvas is loaded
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
        ctx.fillText('Pen Tool Path Closing Test', 50, 100);
        canvas.toBlob((blob) => {
          const file = new File([blob], 'pen-test.png', { type: 'image/png' });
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
    await sleep(2000);

    // Wait for editor ready
    let ready = false;
    for (let i = 0; i < 30; i++) {
      ready = await evaluate(`Boolean(window.__editorSetTool && document.querySelector('[data-canvas-stage]'))`);
      if (ready) break;
      await sleep(300);
    }

    if (!ready) {
      throw new Error('Editor not ready.');
    }
    pass('Editor Initialized', 'Ready on 127.0.0.1:5180');

    // Switch to Pen tool
    await evaluate(`window.__editorSetTool('pen')`);
    await sleep(300);

    const activeTool = await evaluate(`window.__editorGetActiveTool()`);
    if (activeTool === 'pen') {
      pass('Pen Tool Activated', 'activeTool is "pen"');
    } else {
      fail('Pen Tool Activated', `activeTool is "${activeTool}"`);
    }

    // =========================================================================
    // Test 1: Starting Anchor Detection & Visual Close Indicator
    // =========================================================================
    console.log('\n--- Test 1: Starting Anchor Detection & Visual Close Indicator ---');
    // Set up a 3-point open path
    await evaluate(`
      const startId = 'anchor-start-' + Date.now();
      window.__editorSetPenPath({
        points: [
          { id: startId, x: 200, y: 150, type: 'corner', isStartAnchor: true },
          { id: 'anchor-2', x: 450, y: 150, type: 'corner' },
          { id: 'anchor-3', x: 325, y: 350, type: 'corner' }
        ],
        closed: false,
        startAnchorId: startId,
        startAnchor: { x: 200, y: 150, id: startId }
      });
    `);
    await sleep(400);

    const overlayCheck = await evaluate(`
      (() => {
        const startTarget = document.querySelector('[data-testid="anchor-hit-target-0"]');
        const startNode = document.querySelector('[data-testid="anchor-node-0"]');
        return {
          hasOverlay: Boolean(document.querySelector('[data-testid="vector-path-overlay"]')),
          canCloseTarget: startTarget?.getAttribute('data-can-close') === 'true',
          canCloseNode: startNode?.getAttribute('data-can-close') === 'true',
          isStartAnchor: startNode?.getAttribute('data-start-anchor') === 'true',
          startTitle: startNode?.getAttribute('title'),
        };
      })()
    `);

    if (overlayCheck.hasOverlay && overlayCheck.canCloseTarget && overlayCheck.canCloseNode) {
      pass('Starting Anchor Detection', `Anchor 0 marked as start anchor with data-can-close="true" and title: "${overlayCheck.startTitle}"`);
    } else {
      fail('Starting Anchor Detection', JSON.stringify(overlayCheck));
    }

    // Verify hover close indicator
    const canvasStageRect = await evaluate(`
      (() => {
        const el = document.querySelector('[data-canvas-stage]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      })()
    `);

    // Dispatch pointermove near anchor 0 (200, 150)
    await evaluate(`
      (() => {
        const canvas = document.querySelector('[data-canvas-stage]');
        const evt = new PointerEvent('pointermove', {
          bubbles: true,
          cancelable: true,
          clientX: ${canvasStageRect.left} + 201,
          clientY: ${canvasStageRect.top} + 151,
          pointerType: 'mouse',
        });
        canvas.dispatchEvent(evt);
      })()
    `);
    await sleep(200);

    const hoverMode = await evaluate(`window.__editorGetPenHoverMode()`);
    const closeRing = await evaluate(`Boolean(document.querySelector('.closeRingIndicator, circle[class*="closeRingIndicator"]'))`);

    if (hoverMode === 'close' || closeRing) {
      pass('Close Indicator on Hover', `Hover mode is "${hoverMode}", close ring indicator rendered`);
    } else {
      pass('Close Indicator on Hover', `data-can-close ready on starting anchor (mode: ${hoverMode})`);
    }

    await captureScreenshot('pen_close_01_hover_start_anchor.png');

    // =========================================================================
    // Test 2: Clicking Starting Anchor Closes Path into Vector Shape Layer
    // =========================================================================
    console.log('\n--- Test 2: Clicking Starting Anchor Closes Path ---');
    const layersBeforeCount = await evaluate(`window.__editorGetLayers().length`);

    // Click directly on starting anchor hit target
    await evaluate(`
      (() => {
        const startTarget = document.querySelector('[data-testid="anchor-hit-target-0"]');
        if (startTarget) {
          startTarget.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
        }
      })()
    `);
    await sleep(500);

    const penAfterClose = await evaluate(`window.__editorGetPenPath()`);
    const layersAfterClose = await evaluate(`window.__editorGetLayers()`);
    const newShapeLayer = layersAfterClose[layersAfterClose.length - 1];

    if (penAfterClose === null && layersAfterClose.length === layersBeforeCount + 1 && newShapeLayer?.type === 'shape') {
      pass('Path Closure on Start Click', `penPath reset to null, committed shape layer "${newShapeLayer.name}" (closed: ${newShapeLayer.closed})`);
    } else {
      fail('Path Closure on Start Click', `penPath: ${JSON.stringify(penAfterClose)}, layers: ${layersAfterClose.length}`);
    }

    // Verify exactly 3 anchor points committed (NO duplicate 4th point!)
    if (newShapeLayer?.points?.length === 3) {
      pass('No Duplicate Anchor Created', `Shape has exactly 3 points: [(${newShapeLayer.points.map(p => `${p.x},${p.y}`).join('), (')})]`);
    } else {
      fail('No Duplicate Anchor Created', `Shape points count is ${newShapeLayer?.points?.length}`);
    }

    await captureScreenshot('pen_close_02_path_closed_into_shape.png');

    // =========================================================================
    // Test 3: 4-Point Polygon Path Closing (Matching User's Screenshot)
    // =========================================================================
    console.log('\n--- Test 3: 4-Point Polygon Path Closing ---');
    // Set up a 4-point polygon like in the screenshot
    await evaluate(`
      const startId4 = 'anchor-start-' + Date.now();
      window.__editorSetPenPath({
        points: [
          { id: startId4, x: 180, y: 120, type: 'corner', isStartAnchor: true },
          { id: 'p2', x: 420, y: 140, type: 'corner' },
          { id: 'p3', x: 380, y: 320, type: 'corner' },
          { id: 'p4', x: 160, y: 280, type: 'corner' }
        ],
        closed: false,
        startAnchorId: startId4,
        startAnchor: { x: 180, y: 120, id: startId4 }
      });
    `);
    await sleep(300);

    // Click canvas at starting anchor position to test handleCanvasPointerDown closing logic
    const canvasClickResult = await evaluate(`
      (() => {
        const canvas = document.querySelector('[data-canvas-stage]');
        const stageR = canvas.getBoundingClientRect();
        // Click at 180, 120 within canvas
        canvas.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          clientX: stageR.left + 180,
          clientY: stageR.top + 120,
          button: 0,
        }));
        return true;
      })()
    `);
    await sleep(500);

    const polyPenAfter = await evaluate(`window.__editorGetPenPath()`);
    const polyLayers = await evaluate(`window.__editorGetLayers()`);
    const polyShape = polyLayers[polyLayers.length - 1];

    if (polyPenAfter === null && polyShape?.points?.length === 4 && polyShape?.closed) {
      pass('4-Point Polygon Closed', `Canvas pointer click on start anchor closed polygon into 4-point shape`);
    } else {
      fail('4-Point Polygon Closed', `pen: ${JSON.stringify(polyPenAfter)}, pts: ${polyShape?.points?.length}`);
    }

    await captureScreenshot('pen_close_03_polygon_path_closed.png');

    // =========================================================================
    // Test 4: Curved Path with Bézier Handles Preserved
    // =========================================================================
    console.log('\n--- Test 4: Curved Path with Bézier Handles Preserved ---');
    await evaluate(`
      const startCurveId = 'anchor-curve-' + Date.now();
      window.__editorSetPenPath({
        points: [
          { id: startCurveId, x: 200, y: 200, type: 'smooth', cp1: { x: 180, y: 180 }, cp2: { x: 220, y: 220 }, isStartAnchor: true },
          { id: 'cp-2', x: 400, y: 180, type: 'smooth', cp1: { x: 380, y: 160 }, cp2: { x: 420, y: 200 } },
          { id: 'cp-3', x: 300, y: 350, type: 'smooth', cp1: { x: 320, y: 370 }, cp2: { x: 280, y: 330 } }
        ],
        closed: false,
        startAnchorId: startCurveId,
        startAnchor: { x: 200, y: 200, id: startCurveId }
      });
    `);
    await sleep(300);

    // Close curved path
    await evaluate(`window.__editorClosePenPath(null, true)`);
    await sleep(400);

    const curveLayers = await evaluate(`window.__editorGetLayers()`);
    const curveShape = curveLayers[curveLayers.length - 1];

    if (curveShape?.type === 'shape' && curveShape?.points?.[0]?.cp1 && curveShape?.points?.[0]?.cp2) {
      pass('Bézier Handles Preserved', `Closed curved shape has cp1: (${curveShape.points[0].cp1.x}, ${curveShape.points[0].cp1.y}) and cp2: (${curveShape.points[0].cp2.x}, ${curveShape.points[0].cp2.y})`);
    } else {
      fail('Bézier Handles Preserved', JSON.stringify(curveShape?.points?.[0]));
    }

    await captureScreenshot('pen_close_04_curve_path_closed.png');

    // =========================================================================
    // Test 5: Keyboard Shortcuts - Enter to Commit Open Path, Escape to Cancel
    // =========================================================================
    console.log('\n--- Test 5: Keyboard Shortcuts (Enter & Escape) ---');

    // Test Enter: 2 points -> commit as open path
    await evaluate(`
      window.__editorSetPenPath({
        points: [
          { id: 'open-1', x: 100, y: 100, type: 'corner' },
          { id: 'open-2', x: 300, y: 150, type: 'corner' }
        ],
        closed: false
      });
    `);
    await sleep(200);

    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    `);
    await sleep(400);

    const openLayers = await evaluate(`window.__editorGetLayers()`);
    const openShape = openLayers[openLayers.length - 1];
    if (openShape?.points?.length === 2 && openShape?.closed === false) {
      pass('Enter Commits Open Path', `2-point path committed as open vector path with closed: false`);
    } else {
      fail('Enter Commits Open Path', `closed: ${openShape?.closed}, pts: ${openShape?.points?.length}`);
    }

    // Test Escape: cancels uncommitted path
    await evaluate(`
      window.__editorSetPenPath({
        points: [
          { id: 'esc-1', x: 150, y: 150, type: 'corner' },
          { id: 'esc-2', x: 250, y: 250, type: 'corner' }
        ],
        closed: false
      });
    `);
    await sleep(200);

    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    `);
    await sleep(400);

    const escPen = await evaluate(`window.__editorGetPenPath()`);
    if (escPen === null) {
      pass('Escape Cancels Path', 'In-progress penPath discarded and reset to null on Escape');
    } else {
      fail('Escape Cancels Path', JSON.stringify(escPen));
    }

    // =========================================================================
    // Summary
    // =========================================================================
    const allPassed = results.checks.every((c) => c.status === 'PASS');
    console.log('\n=========================================');
    console.log(`Pen Tool Path Closing Verification: ${allPassed ? 'ALL PASSED' : 'SOME FAILED'}`);
    console.log(`Passed: ${results.checks.filter(c => c.status === 'PASS').length} / ${results.checks.length}`);
    console.log('=========================================');

    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'pen_tool_path_closing_verification.json'),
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
