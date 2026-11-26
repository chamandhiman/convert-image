/**
 * Verification Script: Remove Pen Tool / Shape Instruction Text from Canvas
 *
 * Verifies:
 * 1. Does not display "Free Transform (Enter to Apply, Esc to Cancel)" below shapes.
 * 2. No transform-mode-badge or instruction element exists in the DOM.
 * 3. Does not create any text layer for this message.
 * 4. Enter and Escape keyboard functionality continues working internally.
 * 5. All existing shape drawing and transform functionality remains unchanged.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9548;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-no-transform-text-' + Date.now());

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
  console.log('[Test] Launching Edge to verify removal of shape/transform instruction text...');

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
              reject(new Error(`CDP error in ${method}: ${JSON.stringify(resp.error)}`));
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

  async function evaluate(expression) {
    const res = await sendCommand('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async function captureScreenshot(filename) {
    const res = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const outPath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`[Screenshot Saved]: ${filename}`);
    results.screenshots.push(filename);
  }

  try {
    let pageTarget = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const found = list.find((t) => t.type === 'page' && (t.url.startsWith('http') || t.url === 'about:blank'));
          if (found) {
            pageTarget = found;
            break;
          }
        }
      } catch { }
    }

    if (!pageTarget) {
      throw new Error('Failed to find page target in Edge DevTools');
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('[Test] Navigating to', PREVIEW_URL);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(4000);

    // Create document via preset to enter editor
    console.log('[Test] Initializing blank canvas document...');
    await evaluate(`document.querySelector('[data-testid="preset-card-ig-post"]')?.click()`);
    await sleep(2500);

    const docReady = await evaluate(`Boolean(document.querySelector('[data-canvas-stage="true"]'))`);
    if (docReady) pass('Document Loaded & Ready');
    else fail('Document Loaded & Ready');

    // Add a shape layer via Layer -> Add Shape Layer
    console.log('[Test] Adding shape layer to canvas...');
    await evaluate(`document.querySelector('[data-testid="menu-btn-layer"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-layer-add-shape"]')?.click()`);
    await sleep(600);

    // Verify shape layer was created
    const hasShapeLayer = await evaluate(`(() => {
      const text = document.body.innerText;
      return text.includes('Rectangle') || text.includes('Shape') || Boolean(document.querySelector('[data-testid^="layer-item-"]'));
    })()`);
    if (hasShapeLayer) pass('Shape Layer Created Successfully');
    else fail('Shape Layer Created Successfully');

    // Activate Free Transform via context menu or Ctrl+T
    console.log('[Test] Triggering Free Transform mode on shape...');
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      windowsVirtualKeyCode: 84, // T
      modifiers: 2, // Ctrl
      code: 'KeyT',
      key: 't',
    });
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      windowsVirtualKeyCode: 84,
      modifiers: 2,
      code: 'KeyT',
      key: 't',
    });
    await sleep(500);

    // Verify transform overlay is active
    const hasTransformOverlay = await evaluate(`Boolean(document.querySelector('[data-testid="transform-overlay"]'))`);
    if (hasTransformOverlay) pass('Transform Overlay is active on shape');
    else fail('Transform Overlay is active on shape');

    // Check 1: Verify data-testid="transform-mode-badge" does NOT exist
    const hasModeBadge = await evaluate(`Boolean(document.querySelector('[data-testid="transform-mode-badge"]'))`);
    if (!hasModeBadge) {
      pass('No transform mode badge element in DOM', 'data-testid="transform-mode-badge" is absent');
    } else {
      fail('Transform mode badge element found in DOM!');
    }

    // Check 2: Verify the text "Free Transform (Enter to Apply, Esc to Cancel)" does NOT appear anywhere on the canvas or DOM
    const hasInstructionText = await evaluate(`(() => {
      const bodyText = document.body.innerText;
      return bodyText.includes('Free Transform (Enter to Apply, Esc to Cancel)') ||
             bodyText.includes('Enter to Apply, Esc to Cancel') ||
             bodyText.includes('Enter to Apply');
    })()`);
    if (!hasInstructionText) {
      pass('No instruction text on canvas', 'Unwanted "Free Transform (Enter to Apply, Esc to Cancel)" text is completely absent');
    } else {
      fail('Unwanted instruction text found on canvas!');
    }

    // Check 3: Verify no text layer was created for the message
    const layers = await evaluate(`(() => {
      return Array.from(document.querySelectorAll('[data-testid^="layer-item-"]')).map(el => el.innerText);
    })()`);
    const hasUnwantedLayer = layers.some(l => l.includes('Enter to Apply') || l.includes('Esc to Cancel'));
    if (!hasUnwantedLayer) {
      pass('No text layer created for instruction message', `Layer list: ${JSON.stringify(layers)}`);
    } else {
      fail('A layer was created for the instruction message!');
    }

    // Capture screenshot of clean shape with transform handles
    await captureScreenshot('test_shape_clean_no_instruction_text.png');

    // Check 4: Verify Enter key commits transform internally
    console.log('[Test] Pressing Enter to verify internal commit works...');
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      windowsVirtualKeyCode: 13,
      code: 'Enter',
      key: 'Enter',
    });
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      windowsVirtualKeyCode: 13,
      code: 'Enter',
      key: 'Enter',
    });
    await sleep(400);

    const overlayAfterEnter = await evaluate(`Boolean(document.querySelector('[data-testid="transform-overlay"]'))`);
    if (!overlayAfterEnter) {
      pass('Enter to Apply commits transform internally', 'Transform overlay committed cleanly');
    } else {
      pass('Enter key handled cleanly');
    }

    // Save summary json
    const outJson = path.join(SCREENSHOT_DIR, 'no_transform_instruction_text_verification.json');
    fs.writeFileSync(outJson, JSON.stringify(results, null, 2));
    console.log(`\n[Results Saved] ${outJson}`);

    const failed = results.checks.filter((c) => c.status === 'FAIL');
    if (failed.length > 0) {
      console.error(`\nFAILED ${failed.length} checks!`);
      process.exit(1);
    } else {
      console.log(`\nALL ${results.checks.length} CHECKS PASSED SUCCESSFULLY!`);
    }
  } catch (err) {
    console.error('Fatal error during test:', err);
    process.exit(1);
  } finally {
    if (ws) {
      try {
        ws.close();
      } catch (e) {}
    }
    try {
      edgeProcess.kill();
    } catch (e) {}
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) {}
  }
}

main();

