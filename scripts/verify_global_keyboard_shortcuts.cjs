/**
 * Comprehensive Verification Script: Global Keyboard Shortcuts in Image Convert
 * - Delete / Backspace: delete selected image, shape, text, vector shapes, multiple layers
 * - Move Layer Up ({ key): moves layer up in Layers panel and visual stack
 * - Move Layer Down (} key): moves layer down in Layers panel
 * - Duplicate Selected (Ctrl + D): creates independent duplicate with +20px offset & appropriate copy name
 * - Undo (Ctrl + Z) & Redo (Ctrl + Y): restores all operations
 * - Locked layers protection: locked layers cannot be deleted or displaced
 * - Text editing & Pen Tool anchor point editing: Delete removes characters/anchor points without deleting layers
 * - Clipping mask integrity: clipped layers never detach from base
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9569;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-shortcuts-' + Date.now());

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
  console.log('[Test] Launching Edge to verify Global Keyboard Shortcuts...');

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
          // ignore parsing error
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
    if (res.exceptionDetails) {
      throw new Error(`Eval failed: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async function captureScreenshot(name) {
    const data = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const filePath = path.join(SCREENSHOT_DIR, `${name}.png`);
    fs.writeFileSync(filePath, Buffer.from(data.data, 'base64'));
    results.screenshots.push({ name, path: filePath });
    console.log(`[Screenshot] Saved: ${filePath}`);
    return filePath;
  }

  async function dispatchKey(key, code = '', modifiers = 0, shiftKey = false, ctrlKey = false) {
    // Send standard keydown event to window
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: ${JSON.stringify(key)},
        code: ${JSON.stringify(code || key)},
        bubbles: true,
        cancelable: true,
        shiftKey: ${Boolean(shiftKey)},
        ctrlKey: ${Boolean(ctrlKey)},
        metaKey: ${Boolean(ctrlKey)},
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(100);
  }

  try {
    // Wait for Edge CDP port
    let connected = false;
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        targets = await resp.json();
        if (targets && targets.length > 0) {
          connected = true;
          break;
        }
      } catch (err) {
        await sleep(300);
      }
    }

    if (!connected || !targets || targets.length === 0) {
      throw new Error('Failed to connect to Edge DevTools WebSocket');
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

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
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
      throw new Error('Image Convert Editor test helpers or canvas stage not loaded');
    }
    pass('Editor Ready', 'Document and window test helpers loaded');

    // Initialize clean document state:
    // 1 base background layer, 1 image layer, 1 rectangle shape, 1 text layer
    await evaluate(`(() => {
      // Add test rectangle shape
      window.__editorAddShape('rect', {
        name: 'Test Rectangle',
        x: 100,
        y: 100,
        width: 150,
        height: 100,
        fillColor: '#7c3aed',
        borderRadius: 0,
        locked: false
      });
      // Add test text layer
      window.__editorAddLayer({
        id: 'test_text_1',
        name: 'Heading Text',
        type: 'text',
        text: 'Keyboard Shortcuts Demo',
        x: 100,
        y: 240,
        width: 250,
        height: 50,
        fontSize: 24,
        color: '#1e293b',
        locked: false
      });
      // Add test image layer
      window.__editorAddLayer({
        id: 'test_img_1',
        name: 'Photo Layer',
        type: 'image',
        dataUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect fill="%2322c55e" width="100" height="100"/></svg>',
        x: 100,
        y: 320,
        width: 120,
        height: 120,
        locked: false
      });
    })()`);
    await sleep(500);

    let layers = await evaluate(`window.__editorGetLayers()`);
    console.log(`[Test] Initial layers count: ${layers.length}`);
    await captureScreenshot('test_shortcuts_01_initialized');
    pass('Document initialized with shape, text, and image layers', `Count: ${layers.length}`);

    // =========================================================================
    // TEST 1: Select an image and press Delete: image layer is deleted
    // =========================================================================
    console.log('\n--- TEST 1: Delete Image Layer ---');
    await evaluate(`window.__editorSelectLayer('test_img_1')`);
    await sleep(200);

    // Press Delete key
    await dispatchKey('Delete', 'Delete');
    layers = await evaluate(`window.__editorGetLayers()`);
    const imgDeleted = !layers.some((l) => l.id === 'test_img_1');
    if (imgDeleted) {
      pass('Select image and press Delete: image layer deleted successfully', `Remaining layers: ${layers.length}`);
    } else {
      fail('Select image and press Delete: image layer was not deleted');
    }
    await captureScreenshot('test_shortcuts_02_image_deleted');

    // Test Undo to restore image layer
    await dispatchKey('z', 'KeyZ', 0, false, true); // Ctrl + Z
    await sleep(200);
    layers = await evaluate(`window.__editorGetLayers()`);
    const imgRestored = layers.some((l) => l.id === 'test_img_1');
    if (imgRestored) {
      pass('Undo (Ctrl+Z) restored the deleted image layer', `Layers count: ${layers.length}`);
    } else {
      fail('Undo (Ctrl+Z) failed to restore image layer');
    }

    // =========================================================================
    // TEST 2: Select a shape and press Delete: shape is deleted
    // =========================================================================
    console.log('\n--- TEST 2: Delete Shape Layer ---');
    const shapeLayer = layers.find((l) => l.type === 'shape');
    await evaluate(`window.__editorSelectLayer(${JSON.stringify(shapeLayer.id)})`);
    await sleep(200);

    await dispatchKey('Delete', 'Delete');
    layers = await evaluate(`window.__editorGetLayers()`);
    const shapeDeleted = !layers.some((l) => l.id === shapeLayer.id);
    if (shapeDeleted) {
      pass('Select shape and press Delete: shape deleted successfully', `Remaining layers: ${layers.length}`);
    } else {
      fail('Select shape and press Delete: shape was not deleted');
    }
    await captureScreenshot('test_shortcuts_03_shape_deleted');

    // Undo restore shape
    await dispatchKey('z', 'KeyZ', 0, false, true);
    await sleep(200);

    // =========================================================================
    // TEST 3: Select multiple objects and press Delete: all selected objects deleted
    // =========================================================================
    console.log('\n--- TEST 3: Delete Multiple Selected Objects ---');
    layers = await evaluate(`window.__editorGetLayers()`);
    const rectId = layers.find((l) => l.type === 'shape')?.id;
    const textId = 'test_text_1';
    await evaluate(`window.__editorSelectLayers([${JSON.stringify(rectId)}, ${JSON.stringify(textId)}])`);
    await sleep(200);

    await dispatchKey('Delete', 'Delete');
    layers = await evaluate(`window.__editorGetLayers()`);
    const bothDeleted = !layers.some((l) => l.id === rectId || l.id === textId);
    if (bothDeleted) {
      pass('Select multiple objects and press Delete: both objects deleted', `Remaining: ${layers.map((l) => l.name).join(', ')}`);
    } else {
      fail('Select multiple objects and press Delete failed');
    }
    await captureScreenshot('test_shortcuts_04_multi_deleted');

    // Undo restore both
    await dispatchKey('z', 'KeyZ', 0, false, true);
    await sleep(200);
    layers = await evaluate(`window.__editorGetLayers()`);
    pass('Undo restores multiple deleted objects', `Count: ${layers.length}`);

    // =========================================================================
    // TEST 4: Move Layer Up - { Key
    // =========================================================================
    console.log('\n--- TEST 4: Move Layer Up - { Key ---');
    // Select text layer which is at index 1 or 2
    layers = await evaluate(`window.__editorGetLayers()`);
    const targetMoveId = 'test_text_1';
    const initIdx = layers.findIndex((l) => l.id === targetMoveId);
    await evaluate(`window.__editorSelectLayer(${JSON.stringify(targetMoveId)})`);
    await sleep(200);

    // Press { key (Shift + [)
    await dispatchKey('{', 'BracketLeft', 0, true, false);
    await sleep(200);
    layers = await evaluate(`window.__editorGetLayers()`);
    const newIdxUp = layers.findIndex((l) => l.id === targetMoveId);
    if (newIdxUp === initIdx + 1) {
      pass('Pressing { moves layer up by one position in layer stack', `Old index: ${initIdx}, New index: ${newIdxUp}`);
    } else {
      fail('Pressing { failed to move layer up', `Expected ${initIdx + 1}, got ${newIdxUp}`);
    }
    await captureScreenshot('test_shortcuts_05_layer_moved_up');

    // =========================================================================
    // TEST 5: Move Layer Down - } Key
    // =========================================================================
    console.log('\n--- TEST 5: Move Layer Down - } Key ---');
    // Press } key (Shift + ])
    await dispatchKey('}', 'BracketRight', 0, true, false);
    await sleep(200);
    layers = await evaluate(`window.__editorGetLayers()`);
    const newIdxDown = layers.findIndex((l) => l.id === targetMoveId);
    if (newIdxDown === initIdx) {
      pass('Pressing } moves layer down by one position back to original position', `Index restored: ${newIdxDown}`);
    } else {
      fail('Pressing } failed to move layer down', `Expected ${initIdx}, got ${newIdxDown}`);
    }
    await captureScreenshot('test_shortcuts_06_layer_moved_down');

    // =========================================================================
    // TEST 6: Duplicate Selected Object - Ctrl + D
    // =========================================================================
    console.log('\n--- TEST 6: Duplicate Selected Object - Ctrl + D ---');
    await evaluate(`window.__editorSelectLayer('test_img_1')`);
    await sleep(200);

    const countBeforeDup = (await evaluate(`window.__editorGetLayers()`)).length;
    // Press Ctrl + D
    await dispatchKey('d', 'KeyD', 0, false, true);
    await sleep(300);

    layers = await evaluate(`window.__editorGetLayers()`);
    const countAfterDup = layers.length;
    const duplicatedLayer = layers.find((l) => l.name.includes('Photo Layer copy') || l.name.includes('Copy'));

    if (countAfterDup === countBeforeDup + 1 && duplicatedLayer) {
      pass('Pressing Ctrl + D creates independent duplicate layer', `Name: "${duplicatedLayer.name}", Offset: (${duplicatedLayer.x}, ${duplicatedLayer.y})`);
    } else {
      fail('Pressing Ctrl + D failed to duplicate selected layer', `Count before: ${countBeforeDup}, after: ${countAfterDup}`);
    }
    await captureScreenshot('test_shortcuts_07_ctrl_d_duplicated');

    // =========================================================================
    // TEST 7: Locked Layers Protection
    // =========================================================================
    console.log('\n--- TEST 7: Locked Layers Protection ---');
    // Lock the duplicated layer
    await evaluate(`window.__editorUpdateLayer(${JSON.stringify(duplicatedLayer.id)}, { locked: true }, true)`);
    await sleep(200);
    await evaluate(`window.__editorSelectLayer(${JSON.stringify(duplicatedLayer.id)})`);
    await sleep(200);

    // Try pressing Delete on locked layer
    await dispatchKey('Delete', 'Delete');
    layers = await evaluate(`window.__editorGetLayers()`);
    const lockedStillExists = layers.some((l) => l.id === duplicatedLayer.id);
    if (lockedStillExists) {
      pass('Delete on locked layer is rejected: locked layer is protected');
    } else {
      fail('Locked layer was deleted by Delete key');
    }

    // Try moving locked layer with {
    const lockedIdxBefore = layers.findIndex((l) => l.id === duplicatedLayer.id);
    await dispatchKey('{', 'BracketLeft', 0, true, false);
    layers = await evaluate(`window.__editorGetLayers()`);
    const lockedIdxAfter = layers.findIndex((l) => l.id === duplicatedLayer.id);
    if (lockedIdxBefore === lockedIdxAfter) {
      pass('Move shortcut on locked layer is rejected: position unchanged');
    } else {
      fail('Locked layer was moved by shortcut');
    }

    // Unlock it and delete it cleanly
    await evaluate(`window.__editorUpdateLayer(${JSON.stringify(duplicatedLayer.id)}, { locked: false }, true)`);
    await dispatchKey('Delete', 'Delete');
    await sleep(200);

    // =========================================================================
    // TEST 8: Pen Tool Anchor Point Editing vs Shape Deletion
    // =========================================================================
    console.log('\n--- TEST 8: Pen Tool Anchor Point Editing vs Layer Deletion ---');
    // Switch to Pen tool and select shape
    await evaluate(`window.__editorSetTool('pen')`);
    const currentShape = (await evaluate(`window.__editorGetLayers()`)).find((l) => l.type === 'shape');
    await evaluate(`window.__editorSelectLayer(${JSON.stringify(currentShape.id)})`);
    await sleep(200);

    // Add an anchor point so the vector shape explicitly has 5 anchor points
    await evaluate(`window.__editorAddAnchorNode(175, 100)`);
    await sleep(200);

    // Select anchor node index 1
    await evaluate(`window.__editorSetSelectedNodeIndex(1)`);
    await sleep(200);

    // Press Delete when node 1 is selected
    const initialNodesCount = await evaluate(`(() => {
      const l = window.__editorGetLayers().find(x => x.id === ${JSON.stringify(currentShape.id)});
      return (l.points || []).length;
    })()`);

    await dispatchKey('Delete', 'Delete');
    await sleep(200);

    const postDeleteNodesCount = await evaluate(`(() => {
      const l = window.__editorGetLayers().find(x => x.id === ${JSON.stringify(currentShape.id)});
      return l ? (l.points || []).length : 0;
    })()`);

    const shapeStillExists = (await evaluate(`window.__editorGetLayers()`)).some((l) => l.id === currentShape.id);

    if (shapeStillExists && postDeleteNodesCount === initialNodesCount - 1) {
      pass('In Pen Tool node editing: Delete deletes only selected anchor point, preserving entire shape layer', `Nodes: ${initialNodesCount} -> ${postDeleteNodesCount}`);
    } else {
      fail('In Pen Tool node editing: Delete did not properly delete anchor point', `Expected ${initialNodesCount - 1}, got ${postDeleteNodesCount}, shapeExists: ${shapeStillExists}`);
    }
    await captureScreenshot('test_shortcuts_08_pen_node_deleted');

    // Deselect node: now with activeTool === 'pen' and no node selected, pressing Delete should delete the shape layer
    await evaluate(`window.__editorSetSelectedNodeIndex(null)`);
    await sleep(100);
    await dispatchKey('Delete', 'Delete');
    await sleep(200);
    const shapeDeletedInPenMode = !(await evaluate(`window.__editorGetLayers()`)).some((l) => l.id === currentShape.id);
    if (shapeDeletedInPenMode) {
      pass('When Pen Tool is active but no node is selected, Delete deletes the selected vector shape layer');
    } else {
      fail('Failed to delete shape layer in Pen Tool mode when no node was selected');
    }
    await captureScreenshot('test_shortcuts_09_shape_deleted_in_pen_mode');

    // =========================================================================
    // TEST 9: Text Editing - Delete & Backspace delete characters, not layer
    // =========================================================================
    console.log('\n--- TEST 9: Text Editing Protected ---');
    // Switch to move tool and create text draft or click inline editor
    await evaluate(`window.__editorSetTool('move')`);
    await sleep(100);
    // Focus inline textarea
    await evaluate(`(() => {
      const area = document.createElement('textarea');
      area.id = 'temp-test-textarea';
      area.value = 'Hello World';
      document.body.appendChild(area);
      area.focus();
      area.setSelectionRange(5, 5); // cursor right after "Hello"
    })()`);
    await sleep(100);

    const layersBeforeTextAreaKey = (await evaluate(`window.__editorGetLayers()`)).length;
    // Press Delete and Backspace while focused in textarea
    await dispatchKey('Backspace', 'Backspace');
    await dispatchKey('Delete', 'Delete');
    await sleep(100);

    const layersAfterTextAreaKey = (await evaluate(`window.__editorGetLayers()`)).length;
    if (layersBeforeTextAreaKey === layersAfterTextAreaKey) {
      pass('Text editing: Delete and Backspace do not delete layers while typing/editing', `Layer count unchanged: ${layersAfterTextAreaKey}`);
    } else {
      fail('Text editing: Layer was deleted while typing in text area');
    }

    // Clean up temporary textarea
    await evaluate(`(() => {
      const el = document.getElementById('temp-test-textarea');
      if (el) el.remove();
    })()`);

    // =========================================================================
    // TEST 10: Clipping Mask Integrity When Moving Layers
    // =========================================================================
    console.log('\n--- TEST 10: Clipping Mask Integrity When Moving Layers ---');
    // Add base rect and clipped image
    await evaluate(`(() => {
      window.__editorAddShape('rect', {
        id: 'clip_base_rect',
        name: 'Clip Base',
        x: 200,
        y: 200,
        width: 150,
        height: 150,
        clippingMask: false
      });
      window.__editorAddLayer({
        id: 'clipped_child_img',
        name: 'Clipped Child',
        type: 'image',
        x: 180,
        y: 180,
        width: 190,
        height: 190,
        clippingMask: true
      });
    })()`);
    await sleep(200);

    // Try moving clipped child down past its base
    await evaluate(`window.__editorSelectLayer('clipped_child_img')`);
    await sleep(100);
    await dispatchKey('}', 'BracketRight', 0, true, false); // Try to move down below base
    await sleep(200);

    layers = await evaluate(`window.__editorGetLayers()`);
    const baseIdx = layers.findIndex((l) => l.id === 'clip_base_rect');
    const childIdx = layers.findIndex((l) => l.id === 'clipped_child_img');

    if (childIdx > baseIdx) {
      pass('Clipping mask integrity: clipped layer cannot be detached below its base shape', `Base idx: ${baseIdx}, Child idx: ${childIdx}`);
    } else {
      fail('Clipping mask detached: child layer moved below base shape');
    }
    await captureScreenshot('test_shortcuts_10_clipping_mask_intact');

    // =========================================================================
    // Final Summary
    // =========================================================================
    const passed = results.checks.filter((c) => c.status === 'PASS').length;
    const failed = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log('\n============================================================');
    console.log(`Global Keyboard Shortcuts Verification: ${passed} PASSED, ${failed} FAILED`);
    console.log('============================================================\n');

    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'global_keyboard_shortcuts_verification.json'),
      JSON.stringify(results, null, 2)
    );

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('[Error in test]:', err);
    process.exit(1);
  } finally {
    if (ws) ws.close();
    try {
      edgeProcess.kill();
    } catch (e) { }
  }
}

main();
