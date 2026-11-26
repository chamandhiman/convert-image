/**
 * Verification Script for Canvas and Resize Modal Closing Behavior
 *
 * Verifies:
 * 1. Disable closing when clicking outside the modal (background overlay).
 * 2. Clicking the background overlay must not close the modal.
 * 3. Only the top-right Close (×) button and Cancel button should close the modal.
 * 4. Clicking inside the modal works normally (inputs, buttons, radios, etc.).
 * 5. Pressing Escape must not close these modals.
 * 6. Preserve all existing inputs, values and functionality.
 * 7. Applies consistently to both Canvas Size and Image Resize modals.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9488;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-modal-closing-' + Date.now());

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
  console.log('[Test] Launching Edge for Canvas & Resize Modal Closing Verification...');

  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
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
          // ignore unrelated message parsing errors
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
    await sendCommand('Runtime.enable');
    await sendCommand('DOM.enable');

    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log(`Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(4000);

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(600);

    // Create blank document
    let hasNewProjectCard = await evaluate(`!!document.querySelector('[data-testid="welcome-card-new-project"]')`);
    if (hasNewProjectCard) {
      await evaluate(`document.querySelector('[data-testid="welcome-card-new-project"]').click()`);
      await sleep(800);
      await evaluate(`document.querySelector('[data-testid="new-project-submit-btn"]')?.click()`);
      await sleep(2500);
    }

    const hasCanvas = await evaluate(`Boolean(document.querySelector('[data-canvas-stage="true"]'))`);
    if (hasCanvas) {
      pass('Canvas Initialized and Loaded');
    } else {
      fail('Canvas Initialized and Loaded');
    }

    // =========================================================================
    // PART 1: CANVAS SIZE MODAL VERIFICATION
    // =========================================================================
    console.log('\n--- Testing Canvas Size Modal Closing Behavior ---');

    // 1.1 Open Canvas Size Modal via Image menu
    await evaluate(`
      (function() {
        const imageMenuBtn = Array.from(document.querySelectorAll('nav button')).find(b => b.textContent.trim().startsWith('Image'));
        if (imageMenuBtn) imageMenuBtn.click();
      })()
    `);
    await sleep(400);

    await evaluate(`
      (function() {
        const canvasItem = document.querySelector('[data-testid="menu-image-canvas-size"]');
        if (canvasItem) canvasItem.click();
      })()
    `);
    await sleep(600);

    let canvasModalOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-size"]'))`);
    if (canvasModalOpen) {
      pass('Canvas Size Modal Opens Successfully');
    } else {
      fail('Canvas Size Modal Opens Successfully');
    }

    // 1.2 Click background overlay (outside modal card)
    console.log('[Test] Clicking background overlay of Canvas Size modal...');
    await evaluate(`
      (function() {
        const backdrop = document.querySelector('[data-testid="modal-canvas-size"]');
        if (backdrop) {
          // Click directly on backdrop element, not on the card
          backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
        }
      })()
    `);
    await sleep(400);

    let canvasModalStillOpenAfterBackdrop = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-size"]'))`);
    if (canvasModalStillOpenAfterBackdrop) {
      pass('Canvas Size Modal: Clicking Background Overlay Does NOT Close Modal');
    } else {
      fail('Canvas Size Modal: Clicking Background Overlay Does NOT Close Modal');
    }

    // 1.3 Press Escape key
    console.log('[Test] Pressing Escape key on Canvas Size modal...');
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(400);

    let canvasModalStillOpenAfterEscape = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-size"]'))`);
    if (canvasModalStillOpenAfterEscape) {
      pass('Canvas Size Modal: Pressing Escape Key Does NOT Close Modal');
    } else {
      fail('Canvas Size Modal: Pressing Escape Key Does NOT Close Modal');
    }

    // 1.4 Click inside modal & test controls
    console.log('[Test] Interacting with controls inside Canvas Size modal...');
    await evaluate(`
      (function() {
        const widthInput = document.querySelector('#canvas-modal-width');
        if (widthInput) {
          const proto = Object.getPrototypeOf(widthInput);
          const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
          setter.call(widthInput, '1200');
          widthInput.dispatchEvent(new Event('input', { bubbles: true }));
          widthInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(300);

    const canvasWidthVal = await evaluate(`document.querySelector('#canvas-modal-width')?.value`);
    if (canvasWidthVal === '1200') {
      pass('Canvas Size Modal: Inputs & Internal Controls Work Normally', `Width changed to: ${canvasWidthVal}`);
    } else {
      fail('Canvas Size Modal: Inputs & Internal Controls Work Normally', `Width: ${canvasWidthVal}`);
    }

    await captureScreenshot('test_canvas_modal_backdrop_click_stays_open.png');

    // 1.5 Click top-right Close (×) button
    console.log('[Test] Clicking top-right Close (×) button on Canvas Size modal...');
    await evaluate(`
      (function() {
        const closeBtn = document.querySelector('[data-testid="btn-close-canvas-modal"]');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await sleep(400);

    let canvasModalClosedByX = await evaluate(`!document.querySelector('[data-testid="modal-canvas-size"]')`);
    if (canvasModalClosedByX) {
      pass('Canvas Size Modal: Top-Right Close (×) Button Successfully Closes Modal');
    } else {
      fail('Canvas Size Modal: Top-Right Close (×) Button Successfully Closes Modal');
    }

    // 1.6 Reopen and test Cancel button
    console.log('[Test] Testing Cancel button on Canvas Size modal...');
    await evaluate(`
      (function() {
        const imageMenuBtn = Array.from(document.querySelectorAll('nav button')).find(b => b.textContent.trim().startsWith('Image'));
        if (imageMenuBtn) imageMenuBtn.click();
      })()
    `);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-image-canvas-size"]')?.click()`);
    await sleep(500);

    await evaluate(`document.querySelector('[data-testid="btn-cancel-canvas-modal"]')?.click()`);
    await sleep(400);

    let canvasModalClosedByCancel = await evaluate(`!document.querySelector('[data-testid="modal-canvas-size"]')`);
    if (canvasModalClosedByCancel) {
      pass('Canvas Size Modal: Cancel Button Successfully Closes Modal');
    } else {
      fail('Canvas Size Modal: Cancel Button Successfully Closes Modal');
    }

    // =========================================================================
    // PART 2: IMAGE RESIZE MODAL VERIFICATION
    // =========================================================================
    console.log('\n--- Testing Image Resize Modal Closing Behavior ---');

    // 2.1 Open Image Resize Modal via Image menu
    await evaluate(`
      (function() {
        const imageMenuBtn = Array.from(document.querySelectorAll('nav button')).find(b => b.textContent.trim().startsWith('Image'));
        if (imageMenuBtn) imageMenuBtn.click();
      })()
    `);
    await sleep(400);

    await evaluate(`
      (function() {
        const resizeItem = document.querySelector('[data-testid="menu-image-resize"]');
        if (resizeItem) resizeItem.click();
      })()
    `);
    await sleep(600);

    let resizeModalOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (resizeModalOpen) {
      pass('Image Resize Modal Opens Successfully');
    } else {
      fail('Image Resize Modal Opens Successfully');
    }

    // 2.2 Click background overlay (outside modal card)
    console.log('[Test] Clicking background overlay of Image Resize modal...');
    await evaluate(`
      (function() {
        const backdrop = document.querySelector('[data-testid="modal-image-resize"]');
        if (backdrop) {
          backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
        }
      })()
    `);
    await sleep(400);

    let resizeModalStillOpenAfterBackdrop = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (resizeModalStillOpenAfterBackdrop) {
      pass('Image Resize Modal: Clicking Background Overlay Does NOT Close Modal');
    } else {
      fail('Image Resize Modal: Clicking Background Overlay Does NOT Close Modal');
    }

    // 2.3 Press Escape key
    console.log('[Test] Pressing Escape key on Image Resize modal...');
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(400);

    let resizeModalStillOpenAfterEscape = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (resizeModalStillOpenAfterEscape) {
      pass('Image Resize Modal: Pressing Escape Key Does NOT Close Modal');
    } else {
      fail('Image Resize Modal: Pressing Escape Key Does NOT Close Modal');
    }

    // 2.4 Click inside modal & test controls (e.g. preset 50%)
    console.log('[Test] Interacting with controls inside Image Resize modal...');
    await evaluate(`
      (function() {
        const preset50Btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === '50%');
        if (preset50Btn) preset50Btn.click();
      })()
    `);
    await sleep(300);

    const resizeWidthVal = await evaluate(`document.querySelector('#resize-modal-width')?.value`);
    if (resizeWidthVal === '540') {
      pass('Image Resize Modal: Inputs & Internal Controls Work Normally', `50% Preset changed width to: ${resizeWidthVal}`);
    } else {
      fail('Image Resize Modal: Inputs & Internal Controls Work Normally', `Width: ${resizeWidthVal}`);
    }

    await captureScreenshot('test_resize_modal_backdrop_click_stays_open.png');

    // 2.5 Click top-right Close (×) button
    console.log('[Test] Clicking top-right Close (×) button on Image Resize modal...');
    await evaluate(`
      (function() {
        const closeBtn = document.querySelector('[data-testid="btn-close-resize-modal"]');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await sleep(400);

    let resizeModalClosedByX = await evaluate(`!document.querySelector('[data-testid="modal-image-resize"]')`);
    if (resizeModalClosedByX) {
      pass('Image Resize Modal: Top-Right Close (×) Button Successfully Closes Modal');
    } else {
      fail('Image Resize Modal: Top-Right Close (×) Button Successfully Closes Modal');
    }

    // 2.6 Reopen and test Cancel button
    console.log('[Test] Testing Cancel button on Image Resize modal...');
    await evaluate(`
      (function() {
        const imageMenuBtn = Array.from(document.querySelectorAll('nav button')).find(b => b.textContent.trim().startsWith('Image'));
        if (imageMenuBtn) imageMenuBtn.click();
      })()
    `);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-image-resize"]')?.click()`);
    await sleep(500);

    await evaluate(`document.querySelector('[data-testid="btn-cancel-resize-modal"]')?.click()`);
    await sleep(400);

    let resizeModalClosedByCancel = await evaluate(`!document.querySelector('[data-testid="modal-image-resize"]')`);
    if (resizeModalClosedByCancel) {
      pass('Image Resize Modal: Cancel Button Successfully Closes Modal');
    } else {
      fail('Image Resize Modal: Cancel Button Successfully Closes Modal');
    }

    // =========================================================================
    // FINAL SUMMARY
    // =========================================================================
    console.log('\n==================================================');
    console.log('   CANVAS & RESIZE MODALS CLOSING AUDIT SUMMARY');
    console.log('==================================================');
    const passes = results.checks.filter((c) => c.status === 'PASS').length;
    const fails = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log(`Passed: ${passes} / ${results.checks.length}`);
    console.log(`Failed: ${fails} / ${results.checks.length}`);

    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'canvas_resize_modal_verification.json'),
      JSON.stringify(results, null, 2)
    );

  } catch (err) {
    console.error('[Verification Error]:', err);
    fail('Execution error', err.message);
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) { }
  }
}

main().catch(console.error);

