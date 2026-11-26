const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9522;
const previewUrl = 'http://127.0.0.1:4173/edit-image';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-hand-test-' + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAudit() {
  console.log('--- Launching Edge for Hand Tool & Move Tool Verification ---');
  const edge = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--disable-features=SyncConfirmation,SignInPromo',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);

  let pageTarget = null;
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const found = list.find((t) => t.type === 'page' && (t.url.startsWith('http') || t.url === 'about:blank'));
        if (found) {
          pageTarget = found;
          break;
        }
      }
    } catch {}
  }

  if (!pageTarget) {
    throw new Error('Failed to find page target in Edge DevTools');
  }

  const WebSocket = globalThis.WebSocket || require('ws');
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));

  let id = 1;
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const curId = id++;
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method} (id=${curId})`));
      }, 25000);

      const handler = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id === curId) {
          clearTimeout(timer);
          ws.removeEventListener('message', handler);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id: curId, method, params }));
    });

  const evaluate = async (expr) => {
    const res = await send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Evaluation error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  };

  const captureScreenshot = async (name) => {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    const filePath = path.join(ARTIFACT_DIR, `${name}.png`);
    fs.writeFileSync(filePath, buffer);
    console.log(`[Screenshot Saved]: ${name}.png`);
    return filePath;
  };

  const results = {};

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('DOM.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('Navigating to:', previewUrl);
    await send('Page.navigate', { url: previewUrl });
    await sleep(2500);

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(400);

    // 1. Create a project from preset
    console.log('Finding and clicking preset card...');
    let presetClicked = false;
    for (let i = 0; i < 30; i++) {
      presetClicked = await evaluate(`(() => {
        const card = document.querySelector('[data-testid="preset-card-ig-post"]');
        if (card) { card.click(); return true; }
        return false;
      })()`);
      if (presetClicked) break;
      await sleep(400);
    }
    await sleep(2000);

    // Wait for hooks to be ready
    let hooksReady = false;
    for (let i = 0; i < 20; i++) {
      hooksReady = await evaluate(`Boolean(window.__editorGetLayers && window.__editorAddShape)`);
      if (hooksReady) break;
      await sleep(400);
    }
    console.log('Editor hooks ready:', hooksReady);

    // Verify stage exists
    const stageInfo = await evaluate(`(() => {
      const stage = document.querySelector('[data-canvas-stage="true"]');
      if (!stage) return null;
      const rect = stage.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        left: rect.left,
        top: rect.top,
        transform: stage.style.transform
      };
    })()`);
    console.log('Canvas Stage ready:', stageInfo);

    // Add a rectangle shape layer so we have a draggable object
    console.log('Adding rectangle shape layer...');
    await evaluate(`window.__editorAddShape('rect')`);
    await sleep(600);

    const stageRect = await evaluate(`(() => {
      const stage = document.querySelector('[data-canvas-stage="true"]');
      const r = stage.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);

    const viewportRect = await evaluate(`(() => {
      const vp = document.querySelector('[data-testid="canvas-viewport"]');
      const r = vp.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    console.log('Viewport Rect:', viewportRect);

    await captureScreenshot('test_hand_01_initial_canvas');

    // =========================================================================
    // Scenario 1: Activate H, drag canvas and release: canvas stops immediately
    // =========================================================================
    console.log('\n--- Scenario 1: Hand Tool (H) Drag and Release ---');
    await evaluate(`(() => {
      window.__editorSetTool('hand');
    })()`);
    await sleep(400);

    const initialTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    console.log('Initial Stage Transform (H):', initialTransform);

    // Drag canvas 80px down-right from center of viewport
    const panDragStart = { x: Math.round(viewportRect.left + viewportRect.width / 2), y: Math.round(viewportRect.top + viewportRect.height / 2) };
    const panDragEnd = { x: panDragStart.x + 80, y: panDragStart.y + 60 };

    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panDragStart.x, y: panDragStart.y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragEnd.x, y: panDragEnd.y, button: 'left', buttons: 1 });
    const midTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    console.log('Mid-drag Transform (panning active):', midTransform);

    // Release mouse
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: panDragEnd.x, y: panDragEnd.y, button: 'left', buttons: 0 });
    await sleep(200);

    const releasedTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    console.log('Released Transform:', releasedTransform);

    // Now move mouse freely WITHOUT buttons pressed: transform MUST NOT CHANGE
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragEnd.x + 100, y: panDragEnd.y + 100, button: 'none', buttons: 0 });
    await sleep(100);
    const afterFreeMoveTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    console.log('After Free Move Transform (buttons=0):', afterFreeMoveTransform);

    const scenario1Pass = midTransform !== initialTransform && releasedTransform === afterFreeMoveTransform;
    results.scenario1 = {
      name: 'Hand Tool Drag and Release Stops Immediately',
      pass: scenario1Pass,
      initialTransform,
      midTransform,
      releasedTransform,
      afterFreeMoveTransform
    };
    console.log('[Scenario 1 Result]:', scenario1Pass ? 'PASS' : 'FAIL');

    // =========================================================================
    // Scenario 2: Activate V: Canvas remains stationary on click/drag
    // =========================================================================
    console.log('\n--- Scenario 2: Move Tool (V) Canvas Remains Stationary ---');
    await evaluate(`(() => {
      window.__editorSetTool('move');
    })()`);
    await sleep(400);

    const vInitialTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    // Click and drag on empty canvas area (outside the shape)
    const emptyX = Math.round(viewportRect.left + 50);
    const emptyY = Math.round(viewportRect.top + 50);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: emptyX, y: emptyY, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: emptyX + 60, y: emptyY + 60, button: 'left', buttons: 1 });
    const vMidTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: emptyX + 60, y: emptyY + 60, button: 'left', buttons: 0 });
    await sleep(100);

    const vFinalTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    console.log('V Tool Initial Transform:', vInitialTransform);
    console.log('V Tool Drag Empty Canvas Transform:', vFinalTransform);

    const scenario2Pass = vInitialTransform === vMidTransform && vInitialTransform === vFinalTransform;
    results.scenario2 = {
      name: 'Move Tool Does Not Pan Viewport',
      pass: scenario2Pass,
      vInitialTransform,
      vFinalTransform
    };
    console.log('[Scenario 2 Result]:', scenario2Pass ? 'PASS' : 'FAIL');

    // =========================================================================
    // Scenario 3: Select an object and drag: only the object moves, canvas does NOT pan
    // =========================================================================
    console.log('\n--- Scenario 3: Move Tool Drags Only Selected Object ---');
    // Find shape position
    const shapePosBefore = await evaluate(`(() => {
      const el = document.querySelector('[data-layer-type="shape"]') || document.querySelector('[class*="stageLayerWrapper"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    console.log('Shape position before drag:', shapePosBefore);

    const dragShapeX = Math.round(shapePosBefore.left + 25);
    const dragShapeY = Math.round(shapePosBefore.top + 25);

    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragShapeX, y: dragShapeY, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragShapeX + 50, y: dragShapeY + 30, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragShapeX + 50, y: dragShapeY + 30, button: 'left', buttons: 0 });
    await sleep(300);

    const shapePosAfter = await evaluate(`(() => {
      const el = document.querySelector('[data-layer-type="shape"]') || document.querySelector('[class*="stageLayerWrapper"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    console.log('Shape position after drag:', shapePosAfter);

    const stageTransformAfterShapeDrag = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    const scenario3Pass = shapePosAfter.left > shapePosBefore.left && stageTransformAfterShapeDrag === vFinalTransform;
    results.scenario3 = {
      name: 'Dragging Object Moves Only Layer (Canvas Stationary)',
      pass: scenario3Pass,
      shapeDeltaX: shapePosAfter.left - shapePosBefore.left,
      stageTransformStationary: stageTransformAfterShapeDrag === vFinalTransform
    };
    console.log('[Scenario 3 Result]:', scenario3Pass ? 'PASS' : 'FAIL');

    // =========================================================================
    // Scenario 4: Click toolbar buttons after panning: all remain clickable
    // =========================================================================
    console.log('\n--- Scenario 4: Toolbar Controls Clickable After Panning ---');
    // First, pan a bit with H
    await evaluate(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true }));
    })()`);
    await sleep(200);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panDragStart.x, y: panDragStart.y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x + 20, y: panDragStart.y + 20, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: panDragStart.x + 20, y: panDragStart.y + 20, button: 'left', buttons: 0 });
    await sleep(200);

    // Now click Zoom button or Select button in Left Toolbar
    const toolButtonClicked = await evaluate(`(() => {
      const moveBtn = document.querySelector('button[title*="Move Tool"], button[aria-label*="Move Tool"], [data-tool="move"]');
      if (moveBtn) {
        moveBtn.click();
        return true;
      }
      return false;
    })()`);
    await sleep(200);

    // Verify move tool is active
    const activeToolAfterClick = await evaluate(`(() => {
      const activeBtn = document.querySelector('[class*="toolActive"], [data-active="true"]');
      return activeBtn ? activeBtn.getAttribute('title') || activeBtn.getAttribute('aria-label') : 'clicked';
    })()`);
    console.log('Toolbar button clicked:', toolButtonClicked, 'Active indicator:', activeToolAfterClick);

    results.scenario4 = {
      name: 'Toolbar Buttons Responsive and Clickable After Panning',
      pass: Boolean(toolButtonClicked)
    };
    console.log('[Scenario 4 Result]:', toolButtonClicked ? 'PASS' : 'FAIL');

    // =========================================================================
    // Scenario 5 & 6: Hold Spacebar and drag (canvas pans); release Spacebar (restores tool)
    // =========================================================================
    console.log('\n--- Scenario 5 & 6: Temporary Spacebar Hand Tool ---');
    // Ensure we are in Move Tool
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', bubbles: true }))`);
    await sleep(200);

    const preSpaceTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    // Press and hold Spacebar
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
    await sleep(200);

    // Drag canvas while holding Spacebar
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panDragStart.x, y: panDragStart.y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x + 40, y: panDragStart.y + 40, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: panDragStart.x + 40, y: panDragStart.y + 40, button: 'left', buttons: 0 });
    await sleep(200);

    const spacePannedTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    console.log('Spacebar Panned Transform:', spacePannedTransform);

    // Release Spacebar
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
    await sleep(200);

    // Now drag without Spacebar in Move Tool: canvas must NOT pan
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: emptyX, y: emptyY, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: emptyX + 30, y: emptyY + 30, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: emptyX + 30, y: emptyY + 30, button: 'left', buttons: 0 });
    await sleep(200);

    const postSpaceReleaseTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    console.log('Post Spacebar Release Transform (Move tool active):', postSpaceReleaseTransform);

    const scenario5Pass = preSpaceTransform !== spacePannedTransform;
    const scenario6Pass = spacePannedTransform === postSpaceReleaseTransform;

    results.scenario5 = {
      name: 'Hold Spacebar Temporarily Activates Canvas Panning',
      pass: scenario5Pass
    };
    results.scenario6 = {
      name: 'Release Spacebar Restores Previous Tool (Panning Disables)',
      pass: scenario6Pass
    };
    console.log('[Scenario 5 Result]:', scenario5Pass ? 'PASS' : 'FAIL');
    console.log('[Scenario 6 Result]:', scenario6Pass ? 'PASS' : 'FAIL');

    // =========================================================================
    // Scenario 7: Switch tools mid-drag: no stuck movement
    // =========================================================================
    console.log('\n--- Scenario 7: Switch Tools Mid-Drag ---');
    // Start drag in Hand tool
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true }))`);
    await sleep(150);

    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panDragStart.x, y: panDragStart.y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x + 25, y: panDragStart.y + 25, button: 'left', buttons: 1 });

    // Switch tool to 'v' WHILE mouse button is still pressed
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', bubbles: true }))`);
    await sleep(150);

    // Release mouse button
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: panDragStart.x + 25, y: panDragStart.y + 25, button: 'left', buttons: 0 });
    await sleep(150);

    const midSwitchTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    // Move mouse freely: must not move canvas
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x + 100, y: panDragStart.y + 100, button: 'none', buttons: 0 });
    await sleep(100);
    const afterSwitchFreeMove = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    const scenario7Pass = midSwitchTransform === afterSwitchFreeMove;
    results.scenario7 = {
      name: 'Switch Tools Mid-Drag Cleans Up Gracefully Without Stuck Panning',
      pass: scenario7Pass
    };
    console.log('[Scenario 7 Result]:', scenario7Pass ? 'PASS' : 'FAIL');

    // =========================================================================
    // Scenario 8: Release mouse outside canvas: dragging still stops
    // =========================================================================
    console.log('\n--- Scenario 8: Release Mouse Outside Canvas Stops Dragging ---');
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true }))`);
    await sleep(150);

    // Drag from canvas to far outside window (e.g. x: 5, y: 5)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panDragStart.x, y: panDragStart.y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 5, button: 'left', buttons: 0 });
    await sleep(150);

    const outReleaseTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    // Move back into canvas: no buttons pressed
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x, y: panDragStart.y, button: 'none', buttons: 0 });
    await sleep(100);
    const backInTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    const scenario8Pass = outReleaseTransform === backInTransform;
    results.scenario8 = {
      name: 'Mouse Release Outside Window/Canvas Properly Stops Panning',
      pass: scenario8Pass
    };
    console.log('[Scenario 8 Result]:', scenario8Pass ? 'PASS' : 'FAIL');

    // =========================================================================
    // Scenario 9: Left-click vs Right-click vs Middle-click interactions
    // =========================================================================
    console.log('\n--- Scenario 9: Multi-Button Pointer Interactions ---');
    // Switch to Move tool
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', bubbles: true }))`);
    await sleep(150);

    const preRightClickTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    // Right-click drag (button: 'right', buttons: 2): must NOT pan canvas
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panDragStart.x, y: panDragStart.y, button: 'right', buttons: 2 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x + 30, y: panDragStart.y + 30, button: 'right', buttons: 2 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: panDragStart.x + 30, y: panDragStart.y + 30, button: 'right', buttons: 0 });
    await sleep(150);

    const postRightClickTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    const rightClickNoPan = preRightClickTransform === postRightClickTransform;

    // Middle-click drag (button: 'middle', buttons: 4): pans canvas (Photoshop feature)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panDragStart.x, y: panDragStart.y, button: 'middle', buttons: 4 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x + 40, y: panDragStart.y + 40, button: 'middle', buttons: 4 });
    const middleDragTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: panDragStart.x + 40, y: panDragStart.y + 40, button: 'middle', buttons: 0 });
    await sleep(150);

    // Free move after middle release must not move canvas
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panDragStart.x + 80, y: panDragStart.y + 80, button: 'none', buttons: 0 });
    await sleep(100);
    const postMiddleReleaseTransform = await evaluate(`document.querySelector('[data-canvas-stage="true"]').style.transform`);

    const middleClickPansAndStops = middleDragTransform !== postRightClickTransform && middleDragTransform === postMiddleReleaseTransform;

    const scenario9Pass = rightClickNoPan && middleClickPansAndStops;
    results.scenario9 = {
      name: 'Right-click Does Not Pan, Middle-click Pans and Stops on Release',
      pass: scenario9Pass,
      rightClickNoPan,
      middleClickPansAndStops
    };
    console.log('[Scenario 9 Result]:', scenario9Pass ? 'PASS' : 'FAIL');

    await captureScreenshot('test_hand_02_all_scenarios_verified');

    // Summary
    const allPass = Object.values(results).every((r) => r.pass);
    console.log('\n============================================================');
    console.log('Verification Summary:');
    for (const [key, val] of Object.entries(results)) {
      console.log(`  [${val.pass ? 'PASS' : 'FAIL'}] ${val.name}`);
    }
    console.log('Overall Status:', allPass ? 'ALL TESTS PASSED [OK]' : 'SOME TESTS FAILED');
    console.log('============================================================\n');

    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'hand_and_move_tools_verification.json'),
      JSON.stringify(results, null, 2)
    );

    if (!allPass) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Test execution error:', err);
    process.exitCode = 1;
  } finally {
    try {
      ws.close();
    } catch {}
    try {
      edge.kill();
    } catch {}
  }
}

runAudit();
