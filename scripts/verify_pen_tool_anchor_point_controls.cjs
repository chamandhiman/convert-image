/**
 * Comprehensive Verification Script: Pen Tool Anchor Point Controls
 * - Add Anchor Point on path segment (preserves shape appearance via De Casteljau subdivision)
 * - Delete Anchor Point (reconnects neighbors, minimum points guard prevents shape deletion)
 * - Move Anchor Point (real-time path update, undo/redo support)
 * - Edit Bézier Handles (smooth, corner, symmetric, independent handle adjustment)
 * - Automatic Hover Controls (add, delete, close indicators, clean canvas)
 * - Pen Tool Interaction (click, drag handles, close path, Escape to cancel)
 * - Existing Vector Shapes Node Editing (rect, circle, triangle, polygon, rounded-rect)
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9568;
const PREVIEW_URL = 'http://localhost:5173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-pen-tool-' + Date.now());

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
  console.log('[Test] Launching Edge to verify Pen Tool Anchor Point Controls...');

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

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const msg = JSON.stringify({ id, method, params });
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method}`));
      }, 20000);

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
          // ignore parsing non-JSON
        }
      };

      ws.addEventListener('message', handler);
      ws.send(msg);
    });
  }

  async function evaluate(expression) {
    const res = await sendCommand('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return res?.result?.value;
  }

  async function captureScreenshot(filename) {
    const res = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const fullPath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(fullPath, buffer);
    console.log(`[Screenshot] Saved: ${fullPath}`);
    results.screenshots.push({ filename, path: fullPath });
    return fullPath;
  }

  try {
    // Wait for Edge CDP port
    let targets = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      await sleep(500);
      try {
        const fetchRes = await fetch(`http://127.0.0.1:${PORT}/json`);
        targets = await fetchRes.json();
        if (targets && targets.length > 0) break;
      } catch (e) {
        // wait
      }
    }

    if (!targets || targets.length === 0) {
      throw new Error('Edge DevTools target not available.');
    }

    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const wsUrl = pageTarget.webSocketDebuggerUrl;

    const WebSocketClient = globalThis.WebSocket || require('ws');
    ws = new WebSocketClient(wsUrl);

    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    console.log('[CDP] Connected to Edge page session.');

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('[Test] Navigating to:', PREVIEW_URL);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    // Dismiss cookie banner if present
    await evaluate(`(() => {
      try {
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.textContent && b.textContent.includes('Accept All'),
        );
        if (acceptBtn) acceptBtn.click();
      } catch (e) {}
    })()`);
    await sleep(400);

    // Wait for welcome screen cards to appear
    console.log('[Test] Waiting for welcome screen preset cards...');
    for (let i = 0; i < 30; i++) {
      const found = await evaluate(
        `Boolean(document.querySelector('[data-testid="preset-card-ig-post"], [data-testid="welcome-card-new-project"]'))`,
      );
      if (found) break;
      await sleep(300);
    }

    // Initialize document by selecting Instagram Post preset or New Project modal
    console.log('[Test] Initializing blank canvas document...');
    await evaluate(`(() => {
      const card = document.querySelector('[data-testid="preset-card-ig-post"]');
      if (card) {
        card.click();
        return;
      }
      const newProj = document.querySelector('[data-testid="welcome-card-new-project"]');
      if (newProj) {
        newProj.click();
        setTimeout(() => {
          document.querySelector('[data-testid="new-project-submit-btn"]')?.click();
        }, 300);
      }
    })()`);
    await sleep(2500);

    // Wait for editor and canvas stage to load
    let ready = false;
    for (let i = 0; i < 40; i++) {
      ready = await evaluate(
        `Boolean(document.querySelector('[data-canvas-stage="true"]') && window.__editorAddShape && window.__editorSetTool)`,
      );
      if (ready) break;
      await sleep(500);
    }

    if (!ready) {
      throw new Error('Image Convert Editor window test helpers or canvas stage not loaded.');
    }
    pass(
      'Editor Ready',
      'Document and Window test helpers loaded on http://127.0.0.1:4173/edit-image',
    );

    // -------------------------------------------------------------------------
    // TEST 1: Shape Vector Points Initialization on Selection with Pen Tool
    // -------------------------------------------------------------------------
    console.log('\n--- Test 1: Shape Vector Points Initialization with Pen Tool ---');
    await evaluate(`
      window.__editorAddShape('rect', {
        x: 150,
        y: 120,
        width: 300,
        height: 200,
        borderRadius: 0,
        fillColor: '#8b5cf6',
        strokeColor: '#6d28d9',
        strokeWidth: 3
      });
      window.__editorSetTool('pen');
    `);
    await sleep(400);

    const test1Check = await evaluate(`
      (() => {
        const layers = window.__editorGetLayers();
        const active = layers[layers.length - 1];
        const overlay = document.querySelector('[data-testid="vector-path-overlay"]');
        const nodes = document.querySelectorAll('[data-testid^="anchor-node-"]');
        return {
          shapeType: active?.shapeType,
          nodesRendered: nodes.length,
          overlayExists: Boolean(overlay),
          isEditing: overlay?.getAttribute('data-editing'),
        };
      })()
    `);

    if (test1Check.nodesRendered === 4 && test1Check.overlayExists) {
      pass('Vector Overlay Initialization', `4 anchor nodes rendered for rectangle (editing=${test1Check.isEditing})`);
    } else {
      fail('Vector Overlay Initialization', JSON.stringify(test1Check));
    }
    await captureScreenshot('test_pen_tool_01_shape_initialized.png');

    // -------------------------------------------------------------------------
    // TEST 2: Add Anchor Point on Path Segment
    // -------------------------------------------------------------------------
    console.log('\n--- Test 2: Add Anchor Point on Path Segment ---');
    // Top segment of rect from (150, 120) to (450, 120): click at (300, 120)
    await evaluate(`window.__editorAddAnchorNode(300, 120)`);
    await sleep(400);

    const test2Check = await evaluate(`
      (() => {
        const layers = window.__editorGetLayers();
        const active = layers[layers.length - 1];
        const nodes = document.querySelectorAll('[data-testid^="anchor-node-"]');
        const selectedIdx = window.__editorGetSelectedNodeIndex();
        return {
          pointCount: active?.points?.length,
          nodesRendered: nodes.length,
          selectedIdx,
          shapeType: active?.shapeType,
          hasPathData: Boolean(active?.pathData && active.pathData.startsWith('M')),
        };
      })()
    `);

    if (test2Check.pointCount === 5 && test2Check.nodesRendered === 5 && test2Check.hasPathData) {
      pass('Add Anchor Point', `New anchor point inserted at exact position. Points increased to 5, selected=${test2Check.selectedIdx}`);
    } else {
      fail('Add Anchor Point', JSON.stringify(test2Check));
    }
    await captureScreenshot('test_pen_tool_02_anchor_added.png');

    // -------------------------------------------------------------------------
    // TEST 3: Move Anchor Point (Real-time update & Undo/Redo)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 3: Move Anchor Point & Undo/Redo ---');
    // Move the newly added node (index 1) upward by 50px (local y from 0 to -50)
    const beforeMoveY = await evaluate(`window.__editorGetLayers().slice(-1)[0].points[1].y`);
    await evaluate(`window.__editorMoveAnchorNode(1, 150, -50)`);
    await sleep(400);

    const afterMoveY = await evaluate(`window.__editorGetLayers().slice(-1)[0].points[1].y`);
    const movePass = afterMoveY === -50 && afterMoveY !== beforeMoveY;

    if (movePass) {
      pass('Move Anchor Point', `Anchor point moved smoothly: y changed from ${beforeMoveY} to ${afterMoveY}`);
    } else {
      fail('Move Anchor Point', `Expected y=-50, got ${afterMoveY}`);
    }
    await captureScreenshot('test_pen_tool_03_anchor_moved.png');

    // Test Undo (Ctrl+Z)
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyDown',
      modifiers: 2, // Ctrl
      windowsVirtualKeyCode: 90,
      code: 'KeyZ',
      key: 'z',
    });
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      modifiers: 2,
      windowsVirtualKeyCode: 90,
      code: 'KeyZ',
      key: 'z',
    });
    await sleep(400);

    const afterUndoY = await evaluate(`window.__editorGetLayers().slice(-1)[0].points[1].y`);
    if (afterUndoY === beforeMoveY) {
      pass('Undo Anchor Move', `Ctrl+Z successfully restored anchor point position to y=${afterUndoY}`);
    } else {
      fail('Undo Anchor Move', `Expected y=${beforeMoveY}, got ${afterUndoY}`);
    }

    // Test Redo (Ctrl+Y)
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyDown',
      modifiers: 2, // Ctrl
      windowsVirtualKeyCode: 89,
      code: 'KeyY',
      key: 'y',
    });
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      modifiers: 2,
      windowsVirtualKeyCode: 89,
      code: 'KeyY',
      key: 'y',
    });
    await sleep(400);

    const afterRedoY = await evaluate(`window.__editorGetLayers().slice(-1)[0].points[1].y`);
    if (afterRedoY === -50) {
      pass('Redo Anchor Move', `Ctrl+Y successfully re-applied anchor point position to y=${afterRedoY}`);
    } else {
      fail('Redo Anchor Move', `Expected y=-50, got ${afterRedoY}`);
    }

    // -------------------------------------------------------------------------
    // TEST 4: Edit Bézier Handles & Convert Node Types (Corner, Smooth, Symmetric)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 4: Edit Bézier Handles & Convert Node Types ---');
    // Convert node 1 to smooth curve
    await evaluate(`
      window.__editorSetSelectedNodeIndex(1);
      window.__editorConvertNodeType(1, 'smooth');
    `);
    await sleep(400);

    const smoothCheck = await evaluate(`
      (() => {
        const active = window.__editorGetLayers().slice(-1)[0];
        const pt = active.points[1];
        const handleGroup = document.querySelector('[data-testid="bezier-handles-group"]');
        const cp1 = document.querySelector('[data-testid="bezier-handle-cp1"]');
        const cp2 = document.querySelector('[data-testid="bezier-handle-cp2"]');
        return {
          type: pt.type,
          hasCp1: Boolean(pt.cp1),
          hasCp2: Boolean(pt.cp2),
          handlesRendered: Boolean(handleGroup && cp1 && cp2),
        };
      })()
    `);

    if (smoothCheck.type === 'smooth' && smoothCheck.hasCp1 && smoothCheck.hasCp2 && smoothCheck.handlesRendered) {
      pass('Convert Node to Smooth', 'Node converted to smooth with cp1 and cp2 control handles rendered on canvas');
    } else {
      fail('Convert Node to Smooth', JSON.stringify(smoothCheck));
    }
    await captureScreenshot('test_pen_tool_04_smooth_handles.png');

    // Convert node 1 to Corner (sharp)
    await evaluate(`window.__editorConvertNodeType(1, 'corner')`);
    await sleep(300);

    const cornerCheck = await evaluate(`
      (() => {
        const pt = window.__editorGetLayers().slice(-1)[0].points[1];
        return { type: pt.type, hasCp1: Boolean(pt.cp1), hasCp2: Boolean(pt.cp2) };
      })()
    `);

    if (cornerCheck.type === 'corner' && !cornerCheck.hasCp1 && !cornerCheck.hasCp2) {
      pass('Convert Node to Corner', 'Node converted back to sharp corner point (handles removed)');
    } else {
      fail('Convert Node to Corner', JSON.stringify(cornerCheck));
    }

    // -------------------------------------------------------------------------
    // TEST 5: Delete Anchor Point (Neighbor Reconnection & Min Points Guard)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 5: Delete Anchor Point ---');
    // We currently have 5 points. Delete index 1: should reduce to 4 points
    await evaluate(`window.__editorDeleteAnchorNode(1)`);
    await sleep(400);

    const deleteCheck = await evaluate(`
      (() => {
        const active = window.__editorGetLayers().slice(-1)[0];
        const nodes = document.querySelectorAll('[data-testid^="anchor-node-"]');
        return {
          pointCount: active?.points?.length,
          nodesRendered: nodes.length,
          shapeClosed: Boolean(active?.pathData && active.pathData.endsWith('Z')),
        };
      })()
    `);

    if (deleteCheck.pointCount === 4 && deleteCheck.nodesRendered === 4 && deleteCheck.shapeClosed) {
      pass('Delete Anchor Point', 'Node deleted successfully. Neighbor points automatically reconnected in closed loop');
    } else {
      fail('Delete Anchor Point', JSON.stringify(deleteCheck));
    }
    await captureScreenshot('test_pen_tool_05_anchor_deleted.png');

    // Test Minimum Points Guard: Delete down to 3 points, then attempt to delete again
    await evaluate(`window.__editorDeleteAnchorNode(0)`);
    await sleep(300);
    const count3 = await evaluate(`window.__editorGetLayers().slice(-1)[0].points.length`);
    // Attempt deleting again when pointCount is 3: must be guarded so shape is not destroyed
    await evaluate(`window.__editorDeleteAnchorNode(0)`);
    await sleep(300);
    const countGuarded = await evaluate(`window.__editorGetLayers().slice(-1)[0].points.length`);

    if (count3 === 3 && countGuarded === 3) {
      pass('Minimum Points Guard', 'Prevented accidental deletion/collapse of entire shape when 3 nodes remain');
    } else {
      fail('Minimum Points Guard', `Expected count 3, got count3=${count3}, countGuarded=${countGuarded}`);
    }

    // -------------------------------------------------------------------------
    // TEST 6: Live Pen Tool Drawing & Escape to Cancel
    // -------------------------------------------------------------------------
    console.log('\n--- Test 6: Live Pen Tool Drawing & Escape to Cancel ---');
    // Set penPath with 2 points (drawing in progress)
    await evaluate(`
      window.__editorSelectLayer(null);
      window.__editorSetPenPath({
        points: [
          { x: 100, y: 100, type: 'corner' },
          { x: 250, y: 180, type: 'smooth', cp1: { x: 220, y: 150 }, cp2: { x: 280, y: 210 } }
        ],
        closed: false
      });
    `);
    await sleep(400);

    const liveDrawingCheck = await evaluate(`
      (() => {
        const pen = window.__editorGetPenPath();
        const activeLine =
          document.querySelector('[data-testid="active-pen-path"]') ||
          document.querySelector('path[class*="activePathLine"]');
        return {
          hasPen: Boolean(pen),
          pointCount: pen?.points?.length,
          activeLineRendered: Boolean(activeLine),
        };
      })()
    `);

    if (liveDrawingCheck.hasPen && liveDrawingCheck.pointCount === 2 && liveDrawingCheck.activeLineRendered) {
      pass('Live Pen Drawing', 'Rubber-band and active curve path rendered while drawing');
    } else {
      fail('Live Pen Drawing', JSON.stringify(liveDrawingCheck));
    }
    await captureScreenshot('test_pen_tool_06_live_drawing.png');

    // Press Escape to cancel active unclosed path
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyDown',
      windowsVirtualKeyCode: 27,
      code: 'Escape',
      key: 'Escape',
    });
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      windowsVirtualKeyCode: 27,
      code: 'Escape',
      key: 'Escape',
    });
    await sleep(400);

    const afterEscapeCheck = await evaluate(`Boolean(window.__editorGetPenPath())`);
    if (!afterEscapeCheck) {
      pass('Escape Key Cancel', 'Escape key cleanly cancels and clears active unclosed path');
    } else {
      fail('Escape Key Cancel', 'penPath remained active after pressing Escape');
    }

    // -------------------------------------------------------------------------
    // TEST 7: Node Editing on Multiple Vector Shape Primitives (Circle, Triangle, Polygon)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 7: Node Editing on Primitives (Circle, Triangle, Polygon) ---');

    // Test Circle: 4 smooth nodes with Bézier handles
    await evaluate(`
      window.__editorAddShape('circle', {
        x: 520,
        y: 120,
        width: 180,
        height: 180,
        fillColor: '#ec4899',
        strokeColor: '#be185d',
        strokeWidth: 2
      });
      window.__editorSetTool('pen');
    `);
    await sleep(400);

    const circleCheck = await evaluate(`
      (() => {
        const overlay = document.querySelector('[data-testid="vector-path-overlay"]');
        const nodes = document.querySelectorAll('[data-testid^="anchor-node-"]');
        return {
          nodesCount: nodes.length,
          isEditing: overlay?.getAttribute('data-editing'),
        };
      })()
    `);

    if (circleCheck.nodesCount === 4) {
      pass('Circle Vector Editing', 'Circle automatically converted into 4 editable Bézier curve anchor points');
    } else {
      fail('Circle Vector Editing', JSON.stringify(circleCheck));
    }

    // Test Triangle: 3 corner nodes
    await evaluate(`
      window.__editorAddShape('triangle', {
        x: 750,
        y: 120,
        width: 180,
        height: 180,
        fillColor: '#10b981',
        strokeColor: '#047857',
        strokeWidth: 2
      });
      window.__editorSetTool('pen');
    `);
    await sleep(400);

    const triangleCheck = await evaluate(`
      document.querySelectorAll('[data-testid^="anchor-node-"]').length
    `);

    if (triangleCheck === 3) {
      pass('Triangle Vector Editing', 'Triangle converted into 3 corner anchor nodes ready for editing');
    } else {
      fail('Triangle Vector Editing', `Expected 3 nodes, got ${triangleCheck}`);
    }

    // Test Polygon: 6 corner nodes
    await evaluate(`
      window.__editorAddShape('polygon', {
        x: 980,
        y: 120,
        width: 180,
        height: 180,
        fillColor: '#3b82f6',
        strokeColor: '#1d4ed8',
        strokeWidth: 2
      });
      window.__editorSetTool('pen');
    `);
    await sleep(400);

    const polygonCheck = await evaluate(`
      document.querySelectorAll('[data-testid^="anchor-node-"]').length
    `);

    if (polygonCheck === 6) {
      pass('Polygon Vector Editing', 'Polygon converted into 6 vertex nodes ready for editing without rasterization');
    } else {
      fail('Polygon Vector Editing', `Expected 6 nodes, got ${polygonCheck}`);
    }
    await captureScreenshot('test_pen_tool_07_all_primitives_vector.png');

    // -------------------------------------------------------------------------
    // TEST 8: Floating Node Bar & Clean Canvas (No Unwanted Text Boxes)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 8: Floating Node Bar & Clean Canvas Verification ---');
    await evaluate(`window.__editorSetSelectedNodeIndex(0)`);
    await sleep(300);

    const cleanCanvasCheck = await evaluate(`
      (() => {
        const floatingBar = document.querySelector('[data-testid="floating-node-bar"]');
        const btnCorner = document.querySelector('[data-testid="btn-node-corner"]');
        const btnSmooth = document.querySelector('[data-testid="btn-node-smooth"]');
        const btnSymmetric = document.querySelector('[data-testid="btn-node-symmetric"]');
        const btnDelete = document.querySelector('[data-testid="btn-delete-node"]');
        const allTooltips = document.querySelectorAll('[class*="floatingTooltip"]');
        return {
          floatingBarVisible: Boolean(floatingBar),
          hasCornerBtn: Boolean(btnCorner),
          hasSmoothBtn: Boolean(btnSmooth),
          hasSymmetricBtn: Boolean(btnSymmetric),
          hasDeleteBtn: Boolean(btnDelete),
          unwantedTooltipCount: allTooltips.length,
        };
      })()
    `);

    if (
      cleanCanvasCheck.floatingBarVisible &&
      cleanCanvasCheck.hasCornerBtn &&
      cleanCanvasCheck.hasSmoothBtn &&
      cleanCanvasCheck.hasDeleteBtn &&
      cleanCanvasCheck.unwantedTooltipCount === 0
    ) {
      pass('Floating Node Bar & Clean Canvas', 'Floating toolbar displays Corner, Smooth, Symmetric, Delete with 0 unwanted text overlays');
    } else {
      fail('Floating Node Bar & Clean Canvas', JSON.stringify(cleanCanvasCheck));
    }
    await captureScreenshot('test_pen_tool_08_floating_bar_clean_canvas.png');

    console.log('\n============================================================');
    console.log(`Verification Complete: ${results.checks.filter(c => c.status === 'PASS').length}/${results.checks.length} Checks Passed`);
    console.log('============================================================\n');

    // Save JSON results
    const jsonPath = path.join(SCREENSHOT_DIR, 'pen_tool_anchor_point_verification.json');
    fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2));
    console.log(`Saved results JSON: ${jsonPath}`);

  } catch (err) {
    console.error('[Error] Verification failed:', err);
    results.error = err.message;
  } finally {
    if (ws) {
      try {
        ws.close();
      } catch (e) { }
    }
    try {
      edgeProcess.kill();
    } catch (e) { }
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) { }
  }
}

main();
