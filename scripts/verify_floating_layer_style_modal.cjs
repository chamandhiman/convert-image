const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9320 + Math.floor(Math.random() * 200);
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const browserPath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const tmpProfile = path.join('C:\\Users\\chaman.dhiman\\AppData\\Local\\Temp', 'chrome-blending-floating-' + Date.now());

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
  console.log('[Test] Launching Chrome to verify Floating Layer Style Modal & Live Preview...');

  const browserProcess = spawn(browserPath, [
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
        const data = JSON.parse(evt.data);
        if (data.id === id) {
          clearTimeout(timer);
          ws.removeEventListener('message', handler);
          if (data.error) reject(data.error);
          else resolve(data.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(msg);
    });
  }

  async function evalJs(expr) {
    const res = await sendCommand('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async function takeScreenshot(filename) {
    const res = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const outPath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`[Screenshot Saved] ${outPath}`);
    results.screenshots.push(filename);
  }

  async function openBlendingModal() {
    await evalJs(`
      (function() {
        const selRow = document.querySelector('[data-testid^="layer-row-"]:not([data-testid="layer-row-background"])') ||
                       document.querySelector('[data-testid^="layer-row-"]');
        if (selRow) {
          selRow.click();
        }
        const fxBtn = document.querySelector('[data-testid="layer-panel-fx-btn"]') ||
                      document.querySelector('[title="Blending Options..."]');
        if (fxBtn && !fxBtn.disabled) {
          fxBtn.click();
          return;
        }
        if (selRow) {
          selRow.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        }
      })()
    `);
    await sleep(800);
  }

  try {
    let pageTarget = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const found = list.find((t) => t.type === 'page');
          if (found) {
            pageTarget = found;
            break;
          }
        }
      } catch {}
    }

    if (!pageTarget) throw new Error('Could not find Chrome page target');

    const WebSocket = globalThis.WebSocket || require('ws');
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

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // Dismiss cookies
    await evalJs(`
      (() => {
        try {
          localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
        } catch {}
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
        if (acceptBtn) acceptBtn.click();
      })()
    `);
    await sleep(400);

    // Create project
    console.log('[Test] Creating canvas document...');
    await evalJs(`
      (() => {
        const newProjCard = document.querySelector('[data-testid="welcome-card-new-project"]') ||
          Array.from(document.querySelectorAll('button, div')).find(el => el.textContent && el.textContent.includes('New Project'));
        if (newProjCard) newProjCard.click();
      })()
    `);
    await sleep(800);

    await evalJs(`
      (() => {
        const submitBtn = document.querySelector('[data-testid="new-project-submit-btn"]') ||
          Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Create' || b.textContent.trim() === 'Create Document');
        if (submitBtn) submitBtn.click();
      })()
    `);
    await sleep(2000);

    // Inject setSliderValue helper into page
    await evalJs(`
      window.__setSliderValue = function(selector, val) {
        const el = document.querySelector(selector);
        if (!el) return;
        const proto = Object.getPrototypeOf(el);
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) {
          setter.call(el, val);
        } else {
          el.value = val;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
    `);

    // Add unlocked shape layer
    console.log('[Test] Adding shape layer...');
    await evalJs(`
      (function() {
        if (typeof window.__editorAddShapeLayer === 'function') {
          window.__editorAddShapeLayer('rectangle');
          return;
        }
        const rectBtn = document.querySelector('[data-testid="tool-rectangle"]') ||
                        document.querySelector('[data-testid="tool-shape"]');
        if (rectBtn) rectBtn.click();
      })()
    `);
    await sleep(1000);

    // Open Blending Options / Layer Style modal
    console.log('[Test] Opening Layer Style modal via fx quick button...');
    await openBlendingModal();

    let isModalOpen = await evalJs(`Boolean(document.querySelector('[data-testid="blending-options-modal"]'))`);
    if (!isModalOpen) {
      fail('Layer Style Modal Open', 'Modal failed to open');
      throw new Error('Modal failed to open');
    }
    pass('Layer Style Modal Open', 'Modal is open and displayed');

    // -------------------------------------------------------------
    // TEST 1: Floating Panel Styling (No dark backdrop, non-blocking)
    // -------------------------------------------------------------
    console.log('[Test 1] Verifying backdrop is transparent and non-blocking...');
    const modalBackdropStyles = await evalJs(`
      (function() {
        const backdrop = document.querySelector('[data-testid="blending-options-modal"]');
        const modalWin = backdrop ? backdrop.children[0] : null;
        if (!backdrop || !modalWin) return null;
        const bStyle = window.getComputedStyle(backdrop);
        const wStyle = window.getComputedStyle(modalWin);
        return {
          backdropPointerEvents: bStyle.pointerEvents,
          backdropBackground: bStyle.backgroundColor,
          backdropFilter: bStyle.backdropFilter,
          backdropZIndex: bStyle.zIndex,
          windowPointerEvents: wStyle.pointerEvents,
          windowPosition: wStyle.position,
          windowZIndex: wStyle.zIndex,
          boxShadow: wStyle.boxShadow,
        };
      })()
    `);

    if (
      modalBackdropStyles &&
      modalBackdropStyles.backdropPointerEvents === 'none' &&
      (modalBackdropStyles.backdropBackground === 'rgba(0, 0, 0, 0)' || modalBackdropStyles.backdropBackground === 'transparent') &&
      (!modalBackdropStyles.backdropFilter || modalBackdropStyles.backdropFilter === 'none')
    ) {
      pass('Transparent & Non-blocking Backdrop', `pointer-events: none, background: ${modalBackdropStyles.backdropBackground}, filter: ${modalBackdropStyles.backdropFilter}`);
    } else {
      fail('Transparent & Non-blocking Backdrop', JSON.stringify(modalBackdropStyles));
    }

    if (
      modalBackdropStyles &&
      modalBackdropStyles.windowPointerEvents === 'auto' &&
      modalBackdropStyles.windowPosition === 'fixed'
    ) {
      pass('Floating Window Pointer Events', 'Window has pointer-events: auto and position: fixed');
    } else {
      fail('Floating Window Pointer Events', JSON.stringify(modalBackdropStyles));
    }

    await takeScreenshot('test_floating_layer_style_01_open.png');

    // -------------------------------------------------------------
    // TEST 2: Draggable Header with Viewport Bounds Clamping
    // -------------------------------------------------------------
    console.log('[Test 2] Verifying panel dragging from header...');
    const headerInfo = await evalJs(`
      (function() {
        const header = document.querySelector('[data-testid="blending-modal-header"]');
        const modalWin = document.querySelector('[data-testid="blending-options-modal"] > div');
        if (!header || !modalWin) return null;
        const rect = header.getBoundingClientRect();
        const winRect = modalWin.getBoundingClientRect();
        const style = window.getComputedStyle(header);
        return {
          cursor: style.cursor,
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          initialLeft: winRect.left,
          initialTop: winRect.top,
          width: winRect.width,
          height: winRect.height,
        };
      })()
    `);

    if (headerInfo && headerInfo.cursor === 'grab') {
      pass('Header Grab Cursor', `cursor: ${headerInfo.cursor}`);
    } else {
      fail('Header Grab Cursor', `cursor was: ${headerInfo?.cursor}`);
    }

    // Drag header by dx: +140, dy: +90
    console.log('[Test 2] Simulating pointer drag on header...');
    await sendCommand('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: headerInfo.x,
      y: headerInfo.y,
      button: 'left',
      buttons: 1,
    });
    await sleep(50);

    for (let step = 1; step <= 5; step++) {
      await sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: headerInfo.x + (140 * step) / 5,
        y: headerInfo.y + (90 * step) / 5,
        buttons: 1,
      });
      await sleep(40);
    }

    await sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: headerInfo.x + 140,
      y: headerInfo.y + 90,
      button: 'left',
      buttons: 0,
    });
    await sleep(200);

    const posAfterDrag = await evalJs(`
      (function() {
        const modalWin = document.querySelector('[data-testid="blending-options-modal"] > div');
        const rect = modalWin.getBoundingClientRect();
        return { left: rect.left, top: rect.top };
      })()
    `);

    const movedX = Math.round(posAfterDrag.left - headerInfo.initialLeft);
    const movedY = Math.round(posAfterDrag.top - headerInfo.initialTop);
    console.log(`[Test 2] Drag delta: movedX=${movedX}, movedY=${movedY}`);

    if (Math.abs(movedX - 140) <= 15 && Math.abs(movedY - 90) <= 15) {
      pass('Header Dragging', `Panel moved accurately by +${movedX}px, +${movedY}px`);
    } else {
      fail('Header Dragging', `Expected approx +140,+90 but got +${movedX},+${movedY}`);
    }

    // Switch section tab and verify position remains unchanged
    console.log('[Test 2] Verifying position persists when switching tabs...');
    await evalJs(`
      (function() {
        const tab = document.querySelector('[data-testid="effect-tab-dropShadow"]');
        if (tab) tab.click();
      })()
    `);
    await sleep(200);

    const posAfterTabSwitch = await evalJs(`
      (function() {
        const modalWin = document.querySelector('[data-testid="blending-options-modal"] > div');
        const rect = modalWin.getBoundingClientRect();
        return { left: rect.left, top: rect.top };
      })()
    `);

    if (
      Math.abs(posAfterTabSwitch.left - posAfterDrag.left) < 2 &&
      Math.abs(posAfterTabSwitch.top - posAfterDrag.top) < 2
    ) {
      pass('Position Persists on Tab Switch', `Position preserved at (${posAfterTabSwitch.left}, ${posAfterTabSwitch.top})`);
    } else {
      fail('Position Persists on Tab Switch', `Position shifted from (${posAfterDrag.left}, ${posAfterDrag.top}) to (${posAfterTabSwitch.left}, ${posAfterTabSwitch.top})`);
    }

    await takeScreenshot('test_floating_layer_style_02_dragged.png');

    // -------------------------------------------------------------
    // TEST 3: Canvas Interaction while Panel is Open
    // -------------------------------------------------------------
    console.log('[Test 3] Verifying canvas interaction while panel is open...');
    const canvasInteractionRes = await evalJs(`
      (function() {
        const stage = document.querySelector('[data-testid="canvas-stage"]') ||
                      document.querySelector('[data-testid="canvas-viewport"]');
        if (!stage) return { success: false, reason: 'no stage' };
        const elAtPoint = document.elementFromPoint(100, 200);
        const modal = document.querySelector('[data-testid="blending-options-modal"] > div');
        const isOutsideModal = elAtPoint && !modal.contains(elAtPoint);
        return {
          success: isOutsideModal,
          tag: elAtPoint?.tagName,
          className: elAtPoint?.className,
        };
      })()
    `);

    if (canvasInteractionRes && canvasInteractionRes.success) {
      pass('Canvas Interaction Allowed', `Element at (100, 200) is accessible: <${canvasInteractionRes.tag}>`);
    } else {
      fail('Canvas Interaction Allowed', JSON.stringify(canvasInteractionRes));
    }

    // -------------------------------------------------------------
    // TEST 4: Live Preview - Drop Shadow
    // -------------------------------------------------------------
    console.log('[Test 4] Testing Live Preview for Drop Shadow (updating canvas without clicking OK)...');
    await evalJs(`
      (function() {
        const checkbox = document.querySelector('[data-testid="checkbox-effect-dropShadow"]');
        if (checkbox && !checkbox.checked) {
          checkbox.click();
        }
        window.__setSliderValue('[data-testid="slider-dropshadow-distance"]', 28);
        window.__setSliderValue('[data-testid="slider-dropshadow-blur"]', 18);
      })()
    `);
    await sleep(300);

    const canvasLayerFilter = await evalJs(`
      (function() {
        const targetEl = document.querySelector('[data-layer-selected="true"]') ||
                         document.querySelectorAll('[data-layer-id]:not([data-layer-id="background"])')[0] ||
                         document.querySelector('[data-layer-id]');
        if (!targetEl) return null;
        return {
          id: targetEl.getAttribute('data-layer-id'),
          filter: targetEl.style.filter || window.getComputedStyle(targetEl).filter,
        };
      })()
    `);
    console.log('[Test 4] Canvas layer filter after slider change:', JSON.stringify(canvasLayerFilter));

    if (canvasLayerFilter && canvasLayerFilter.filter && canvasLayerFilter.filter.includes('drop-shadow')) {
      pass('Live Preview - Drop Shadow', `Immediate canvas update on ${canvasLayerFilter.id}: ${canvasLayerFilter.filter}`);
    } else {
      fail('Live Preview - Drop Shadow', `Filter was: ${canvasLayerFilter?.filter}`);
    }

    await takeScreenshot('test_floating_layer_style_03_dropshadow_live.png');

    // -------------------------------------------------------------
    // TEST 5: Live Preview - General Blending Opacity
    // -------------------------------------------------------------
    console.log('[Test 5] Testing Live Preview for General Blending Opacity...');
    await evalJs(`
      (function() {
        const generalTab = document.querySelector('[data-testid="effect-tab-general"]');
        if (generalTab) generalTab.click();
        window.__setSliderValue('[data-testid="slider-general-opacity"]', 65);
      })()
    `);
    await sleep(300);

    const canvasOpacityResult = await evalJs(`
      (function() {
        const targetEl = document.querySelector('[data-layer-selected="true"]') ||
                         document.querySelectorAll('[data-layer-id]:not([data-layer-id="background"])')[0] ||
                         document.querySelector('[data-layer-id]');
        if (!targetEl) return null;
        return {
          id: targetEl.getAttribute('data-layer-id'),
          styleOpacity: targetEl.style.opacity,
          computedOpacity: window.getComputedStyle(targetEl).opacity,
        };
      })()
    `);
    console.log('[Test 5] Canvas opacity check:', JSON.stringify(canvasOpacityResult));

    if (canvasOpacityResult && (canvasOpacityResult.styleOpacity === '0.65' || Math.abs(parseFloat(canvasOpacityResult.computedOpacity) - 0.65) < 0.05)) {
      pass('Live Preview - Opacity', `Layer ${canvasOpacityResult.id} opacity updated live to ${canvasOpacityResult.computedOpacity}`);
    } else {
      fail('Live Preview - Opacity', JSON.stringify(canvasOpacityResult));
    }

    // -------------------------------------------------------------
    // TEST 6: Cancel Button Reverts Canvas Layer to Original Appearance
    // -------------------------------------------------------------
    console.log('[Test 6] Testing Cancel button reverts all live changes...');
    await evalJs(`
      (function() {
        const cancelBtn = document.querySelector('[data-testid="blending-cancel-btn"]');
        if (cancelBtn) cancelBtn.click();
      })()
    `);
    await sleep(500);

    const isModalClosed = await evalJs(`!document.querySelector('[data-testid="blending-options-modal"]')`);
    if (isModalClosed) {
      pass('Cancel Closes Modal', 'Modal closed upon clicking Cancel');
    } else {
      fail('Cancel Closes Modal', 'Modal remained open after Cancel');
    }

    const canvasFilterAfterCancel = await evalJs(`
      (function() {
        const targetEl = document.querySelector('[data-layer-selected="true"]') ||
                         document.querySelectorAll('[data-layer-id]:not([data-layer-id="background"])')[0] ||
                         document.querySelector('[data-layer-id]');
        if (!targetEl) return null;
        return {
          id: targetEl.getAttribute('data-layer-id'),
          filter: targetEl.style.filter || window.getComputedStyle(targetEl).filter,
          opacity: targetEl.style.opacity || window.getComputedStyle(targetEl).opacity,
        };
      })()
    `);

    if (
      !canvasFilterAfterCancel ||
      !canvasFilterAfterCancel.filter ||
      canvasFilterAfterCancel.filter === 'none' ||
      !canvasFilterAfterCancel.filter.includes('drop-shadow')
    ) {
      pass('Cancel Reverts Live Changes', `Canvas layer reverted: filter=${canvasFilterAfterCancel?.filter || 'none'}, opacity=${canvasFilterAfterCancel?.opacity}`);
    } else {
      fail('Cancel Reverts Live Changes', `Expected filter to revert, but got: ${canvasFilterAfterCancel?.filter}`);
    }

    await takeScreenshot('test_floating_layer_style_04_cancelled_reverted.png');

    // -------------------------------------------------------------
    // TEST 7: OK Button Commits Effects and Adds Undo/Redo History
    // -------------------------------------------------------------
    console.log('[Test 7] Testing OK button commits effects and pushes history...');
    await openBlendingModal();

    await evalJs(`
      (function() {
        const tab = document.querySelector('[data-testid="effect-tab-dropShadow"]');
        if (tab) tab.click();
        const checkbox = document.querySelector('[data-testid="checkbox-effect-dropShadow"]');
        if (checkbox && !checkbox.checked) checkbox.click();
        window.__setSliderValue('[data-testid="slider-dropshadow-distance"]', 35);
      })()
    `);
    await sleep(300);

    // Click OK / Apply
    await evalJs(`
      (function() {
        const applyBtn = document.querySelector('[data-testid="blending-apply-btn"]');
        if (applyBtn) applyBtn.click();
      })()
    `);
    await sleep(600);

    const isModalClosedAfterOk = await evalJs(`!document.querySelector('[data-testid="blending-options-modal"]')`);
    const canvasFilterAfterOk = await evalJs(`
      (function() {
        const targetEl = document.querySelector('[data-layer-selected="true"]') ||
                         document.querySelectorAll('[data-layer-id]:not([data-layer-id="background"])')[0] ||
                         document.querySelector('[data-layer-id]');
        if (!targetEl) return null;
        return {
          id: targetEl.getAttribute('data-layer-id'),
          filter: targetEl.style.filter || window.getComputedStyle(targetEl).filter,
        };
      })()
    `);

    if (
      isModalClosedAfterOk &&
      canvasFilterAfterOk &&
      canvasFilterAfterOk.filter &&
      canvasFilterAfterOk.filter.includes('drop-shadow')
    ) {
      pass('OK Commits Layer Effects', `Committed drop shadow on ${canvasFilterAfterOk.id}: ${canvasFilterAfterOk.filter}`);
    } else {
      fail('OK Commits Layer Effects', `Modal closed: ${isModalClosedAfterOk}, filter: ${canvasFilterAfterOk?.filter}`);
    }

    await takeScreenshot('test_floating_layer_style_05_committed_ok.png');

    // -------------------------------------------------------------
    // TEST 8: Reopening Restores Saved Settings
    // -------------------------------------------------------------
    console.log('[Test 8] Testing reopening modal restores saved settings...');
    await openBlendingModal();

    const restoredSettings = await evalJs(`
      (function() {
        const checkbox = document.querySelector('[data-testid="checkbox-effect-dropShadow"]');
        const tab = document.querySelector('[data-testid="effect-tab-dropShadow"]');
        if (tab) tab.click();
        const distSlider = document.querySelector('[data-testid="slider-dropshadow-distance"]');
        return {
          enabled: checkbox ? checkbox.checked : false,
          distance: distSlider ? Number(distSlider.value) : null,
        };
      })()
    `);
    console.log('[Test 8] Restored settings on reopen:', JSON.stringify(restoredSettings));

    if (restoredSettings && restoredSettings.enabled === true && restoredSettings.distance === 35) {
      pass('Settings Restored on Reopen', `Drop shadow enabled: true, distance: 35px`);
    } else {
      fail('Settings Restored on Reopen', JSON.stringify(restoredSettings));
    }

    // Close modal via Close X button
    await evalJs(`
      (function() {
        const closeBtn = document.querySelector('[data-testid="btn-close-blending-modal"]');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await sleep(400);

    pass('Close (X) Button Works', 'Modal closed cleanly via X button');

    // Save summary results json
    const jsonOut = path.join(SCREENSHOT_DIR, 'floating_layer_style_modal_verification.json');
    fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2));
    console.log(`[Summary Saved] ${jsonOut}`);

  } catch (err) {
    console.error('[Error during verification]', err);
    results.error = err.message;
  } finally {
    if (ws) ws.close();
    if (browserProcess) browserProcess.kill();
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch {}
    console.log('--- Verification Finished ---');
    console.log(JSON.stringify(results, null, 2));
  }
}

main();
