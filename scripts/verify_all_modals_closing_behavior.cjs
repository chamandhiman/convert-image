/**
 * Verification Script for All Existing Modals Closing Behavior
 *
 * Verifies across ALL modals:
 * 1. Clicking outside / backdrop does NOT close the modal.
 * 2. Pressing Escape does NOT close the modal.
 * 3. The existing Close (×) and Cancel buttons close the modal normally.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9540;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-all-modals-closing-' + Date.now());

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
  console.log('[Test] Launching Edge to verify closing behavior of all modals...');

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

    // Helper to send Escape key via CDP Input
    async function pressEscape() {
      await sendCommand('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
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
      await sleep(250);
    }

    // Helper to click outside at coordinate (30, 30)
    async function clickBackdrop() {
      await sendCommand('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: 30,
        y: 30,
        button: 'left',
        clickCount: 1,
      });
      await sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: 30,
        y: 30,
        button: 'left',
        clickCount: 1,
      });
      await sleep(250);
    }

    // ==========================================
    // 1. TEST NEW PROJECT MODAL
    // ==========================================
    console.log('\n--- 1. Testing NewProjectModal ---');
    await evaluate(`document.querySelector('[data-testid="welcome-card-new-project"]')?.click()`);
    await sleep(600);

    let isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="new-project-modal"]'))`);
    if (isOpen) pass('NewProjectModal opened successfully');
    else fail('NewProjectModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="new-project-modal"]'))`);
    if (isOpen) pass('NewProjectModal remains OPEN after clicking backdrop');
    else fail('NewProjectModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="new-project-modal"]'))`);
    if (isOpen) pass('NewProjectModal remains OPEN after pressing Escape');
    else fail('NewProjectModal CLOSED on Escape!');

    await captureScreenshot('test_modal_01_new_project_persists.png');

    // Click Cancel button
    await evaluate(`document.querySelector('[data-testid="new-project-cancel-btn"]')?.click()`);
    await sleep(500);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="new-project-modal"]'))`);
    if (!isOpen) pass('NewProjectModal closes properly on Cancel button');
    else fail('NewProjectModal failed to close on Cancel button');

    // ==========================================
    // CREATE DOCUMENT VIA PRESET TO ENTER EDITOR
    // ==========================================
    console.log('\n--- Creating document to enter editor ---');
    await evaluate(`document.querySelector('[data-testid="preset-card-ig-post"]')?.click()`);
    await sleep(2500);

    const docReady = await evaluate(`Boolean(document.querySelector('[data-canvas-stage="true"]'))`);
    console.log('Document loaded and ready:', docReady);

    // ==========================================
    // 2. TEST CANVAS SIZE MODAL
    // ==========================================
    console.log('\n--- 2. Testing CanvasSizeModal ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-image"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-image-canvas-size"]')?.click()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-size"]'))`);
    if (isOpen) pass('CanvasSizeModal opened successfully');
    else fail('CanvasSizeModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-size"]'))`);
    if (isOpen) pass('CanvasSizeModal remains OPEN after clicking backdrop');
    else fail('CanvasSizeModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-size"]'))`);
    if (isOpen) pass('CanvasSizeModal remains OPEN after pressing Escape');
    else fail('CanvasSizeModal CLOSED on Escape!');

    await captureScreenshot('test_modal_02_canvas_size_persists.png');

    // Click Cancel button
    await evaluate(`document.querySelector('[data-testid="btn-cancel-canvas-modal"]')?.click()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-size"]'))`);
    if (!isOpen) pass('CanvasSizeModal closes properly on Cancel button');
    else fail('CanvasSizeModal failed to close on Cancel button');

    // ==========================================
    // 3. TEST IMAGE RESIZE MODAL
    // ==========================================
    console.log('\n--- 3. Testing ImageResizeModal ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-image"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-image-resize"]')?.click()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (isOpen) pass('ImageResizeModal opened successfully');
    else fail('ImageResizeModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (isOpen) pass('ImageResizeModal remains OPEN after clicking backdrop');
    else fail('ImageResizeModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (isOpen) pass('ImageResizeModal remains OPEN after pressing Escape');
    else fail('ImageResizeModal CLOSED on Escape!');

    await captureScreenshot('test_modal_03_image_resize_persists.png');

    // Click Close (×) button
    await evaluate(`document.querySelector('[data-testid="btn-close-resize-modal"]')?.click()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (!isOpen) pass('ImageResizeModal closes properly on Close (×) button');
    else fail('ImageResizeModal failed to close on Close (×) button');

    // ==========================================
    // 4. TEST SAVE PROJECT AS MODAL
    // ==========================================
    console.log('\n--- 4. Testing SaveProjectModal (Save Project As) ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-file"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-file-save-project-as"]')?.click()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="save-project-modal"]'))`);
    if (isOpen) pass('SaveProjectModal opened successfully');
    else fail('SaveProjectModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="save-project-modal"]'))`);
    if (isOpen) pass('SaveProjectModal remains OPEN after clicking backdrop');
    else fail('SaveProjectModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="save-project-modal"]'))`);
    if (isOpen) pass('SaveProjectModal remains OPEN after pressing Escape');
    else fail('SaveProjectModal CLOSED on Escape!');

    await captureScreenshot('test_modal_04_save_project_persists.png');

    // Click Cancel button
    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="save-project-modal"] button')).find(b => b.textContent.trim() === 'Cancel');
      if (btn) btn.click();
    })()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="save-project-modal"]'))`);
    if (!isOpen) pass('SaveProjectModal closes properly on Cancel button');
    else fail('SaveProjectModal failed to close on Cancel button');

    // ==========================================
    // 5. TEST EXPORT AS MODAL
    // ==========================================
    console.log('\n--- 5. Testing ExportAsModal (Export As) ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-file"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-file-export-as"]')?.click()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="export-as-modal"]'))`);
    if (isOpen) pass('ExportAsModal opened successfully');
    else fail('ExportAsModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="export-as-modal"]'))`);
    if (isOpen) pass('ExportAsModal remains OPEN after clicking backdrop');
    else fail('ExportAsModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="export-as-modal"]'))`);
    if (isOpen) pass('ExportAsModal remains OPEN after pressing Escape');
    else fail('ExportAsModal CLOSED on Escape!');

    await captureScreenshot('test_modal_05_export_as_persists.png');

    // Click Cancel button
    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="export-as-modal"] button')).find(b => b.textContent.trim() === 'Cancel');
      if (btn) btn.click();
    })()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="export-as-modal"]'))`);
    if (!isOpen) pass('ExportAsModal closes properly on Cancel button');
    else fail('ExportAsModal failed to close on Cancel button');

    // ==========================================
    // 6. TEST BLENDING OPTIONS MODAL
    // ==========================================
    console.log('\n--- 6. Testing BlendingOptionsModal ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-layer"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-layer-blending"]')?.click()`);
    await sleep(500);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="blending-options-modal"]'))`);
    if (isOpen) pass('BlendingOptionsModal opened successfully');
    else fail('BlendingOptionsModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="blending-options-modal"]'))`);
    if (isOpen) pass('BlendingOptionsModal remains OPEN after clicking backdrop');
    else fail('BlendingOptionsModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="blending-options-modal"]'))`);
    if (isOpen) pass('BlendingOptionsModal remains OPEN after pressing Escape');
    else fail('BlendingOptionsModal CLOSED on Escape!');

    await captureScreenshot('test_modal_06_blending_options_persists.png');

    // Click Cancel button
    await evaluate(`document.querySelector('[data-testid="blending-cancel-btn"]')?.click()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="blending-options-modal"]'))`);
    if (!isOpen) pass('BlendingOptionsModal closes properly on Cancel button');
    else fail('BlendingOptionsModal failed to close on Cancel button');

    // ==========================================
    // 7. TEST FILTER DIALOG
    // ==========================================
    console.log('\n--- 7. Testing FilterDialog ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-filters"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-filter-blur-gaussian"]')?.click()`);
    await sleep(500);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="filter-dialog"]'))`);
    if (isOpen) pass('FilterDialog opened successfully');
    else fail('FilterDialog failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="filter-dialog"]'))`);
    if (isOpen) pass('FilterDialog remains OPEN after clicking backdrop');
    else fail('FilterDialog CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="filter-dialog"]'))`);
    if (isOpen) pass('FilterDialog remains OPEN after pressing Escape');
    else fail('FilterDialog CLOSED on Escape!');

    await captureScreenshot('test_modal_07_filter_dialog_persists.png');

    // Click Cancel button
    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="filter-dialog"] button')).find(b => b.textContent.trim() === 'Cancel');
      if (btn) btn.click();
    })()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="filter-dialog"]'))`);
    if (!isOpen) pass('FilterDialog closes properly on Cancel button');
    else fail('FilterDialog failed to close on Cancel button');

    // ==========================================
    // 8. TEST CANVAS BACKGROUND MODAL
    // ==========================================
    console.log('\n--- 8. Testing CanvasBackgroundModal ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-image"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-image-canvas-bg"]')?.click()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-background"]'))`);
    if (isOpen) pass('CanvasBackgroundModal opened successfully');
    else fail('CanvasBackgroundModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-background"]'))`);
    if (isOpen) pass('CanvasBackgroundModal remains OPEN after clicking backdrop');
    else fail('CanvasBackgroundModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-background"]'))`);
    if (isOpen) pass('CanvasBackgroundModal remains OPEN after pressing Escape');
    else fail('CanvasBackgroundModal CLOSED on Escape!');

    await captureScreenshot('test_modal_08_canvas_bg_persists.png');

    // Click Cancel button
    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="modal-canvas-background"] button')).find(b => b.textContent.trim() === 'Cancel');
      if (btn) btn.click();
    })()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-canvas-background"]'))`);
    if (!isOpen) pass('CanvasBackgroundModal closes properly on Cancel button');
    else fail('CanvasBackgroundModal failed to close on Cancel button');

    // ==========================================
    // 9. TEST IMAGE RESOLUTION MODAL
    // ==========================================
    console.log('\n--- 9. Testing ImageResolutionModal ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-image"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-image-resolution"]')?.click()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resolution"]'))`);
    if (isOpen) pass('ImageResolutionModal opened successfully');
    else fail('ImageResolutionModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resolution"]'))`);
    if (isOpen) pass('ImageResolutionModal remains OPEN after clicking backdrop');
    else fail('ImageResolutionModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resolution"]'))`);
    if (isOpen) pass('ImageResolutionModal remains OPEN after pressing Escape');
    else fail('ImageResolutionModal CLOSED on Escape!');

    await captureScreenshot('test_modal_09_image_resolution_persists.png');

    // Click OK / Close
    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="modal-image-resolution"] button')).find(b => b.textContent.trim() === 'OK');
      if (btn) btn.click();
    })()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-resolution"]'))`);
    if (!isOpen) pass('ImageResolutionModal closes properly on OK button');
    else fail('ImageResolutionModal failed to close on OK button');

    // ==========================================
    // 10. TEST IMAGE INFORMATION MODAL
    // ==========================================
    console.log('\n--- 10. Testing ImageInfoModal ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-image"]')?.click()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-image-info"]')?.click()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-info"]'))`);
    if (isOpen) pass('ImageInfoModal opened successfully');
    else fail('ImageInfoModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-info"]'))`);
    if (isOpen) pass('ImageInfoModal remains OPEN after clicking backdrop');
    else fail('ImageInfoModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-info"]'))`);
    if (isOpen) pass('ImageInfoModal remains OPEN after pressing Escape');
    else fail('ImageInfoModal CLOSED on Escape!');

    await captureScreenshot('test_modal_10_image_info_persists.png');

    // Click OK
    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="modal-image-info"] button')).find(b => b.textContent.trim() === 'OK');
      if (btn) btn.click();
    })()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="modal-image-info"]'))`);
    if (!isOpen) pass('ImageInfoModal closes properly on OK button');
    else fail('ImageInfoModal failed to close on OK button');

    // ==========================================
    // 11. TEST UNSAVED CHANGES MODAL
    // ==========================================
    console.log('\n--- 11. Testing UnsavedChangesModal ---');
    // Add a layer or mark document dirty
    await evaluate(`(() => {
      const layerBtn = document.querySelector('[data-testid="menu-btn-layer"]');
      if (layerBtn) layerBtn.click();
    })()`);
    await sleep(300);
    await evaluate(`(() => {
      const addShapeBtn = document.querySelector('[data-testid="menu-layer-add-shape"]');
      if (addShapeBtn) addShapeBtn.click();
    })()`);
    await sleep(400);

    // Now click the close button on the active tab
    await evaluate(`(() => {
      const closeTabBtn = document.querySelector('[data-testid^="status-doc-close-"]');
      if (closeTabBtn) closeTabBtn.click();
    })()`);
    await sleep(400);

    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="unsaved-changes-modal"]'))`);
    if (isOpen) pass('UnsavedChangesModal opened successfully');
    else fail('UnsavedChangesModal failed to open');

    // Click backdrop
    await clickBackdrop();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="unsaved-changes-modal"]'))`);
    if (isOpen) pass('UnsavedChangesModal remains OPEN after clicking backdrop');
    else fail('UnsavedChangesModal CLOSED on backdrop click!');

    // Press Escape
    await pressEscape();
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="unsaved-changes-modal"]'))`);
    if (isOpen) pass('UnsavedChangesModal remains OPEN after pressing Escape');
    else fail('UnsavedChangesModal CLOSED on Escape!');

    await captureScreenshot('test_modal_11_unsaved_changes_persists.png');

    // Click Cancel button
    await evaluate(`(() => {
      const btn = document.querySelector('[data-testid="btn-cancel-unsaved-close"]') || Array.from(document.querySelectorAll('[data-testid="unsaved-changes-modal"] button')).find(b => b.textContent.trim() === 'Cancel');
      if (btn) btn.click();
    })()`);
    await sleep(400);
    isOpen = await evaluate(`Boolean(document.querySelector('[data-testid="unsaved-changes-modal"]'))`);
    if (!isOpen) pass('UnsavedChangesModal closes properly on Cancel button');
    else fail('UnsavedChangesModal failed to close on Cancel button');

    // Save summary json
    const outJson = path.join(SCREENSHOT_DIR, 'all_modals_closing_verification.json');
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
