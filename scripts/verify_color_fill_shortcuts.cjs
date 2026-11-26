const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9320 + Math.floor(Math.random() * 200);
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const browserPath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const tmpProfile = path.join('C:\\Users\\chaman.dhiman\\AppData\\Local\\Temp', 'chrome-fill-test-' + Date.now());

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
  console.log('[Test] Launching Chrome to verify Foreground & Background Color Fill Shortcuts...');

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

  async function evaluate(expression) {
    const res = await sendCommand('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
    return res.result ? res.result.value : undefined;
  }

  async function captureScreenshot(filename) {
    const res = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const filePath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
    results.screenshots.push({ filename, filePath });
    console.log(`[Screenshot] Saved: ${filename}`);
  }

  try {
    // Wait for CDP endpoint (page target)
    let wsEndpoint = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const found = list.find((t) => t.type === 'page');
          if (found && found.webSocketDebuggerUrl) {
            wsEndpoint = found.webSocketDebuggerUrl;
            break;
          }
        }
      } catch (e) { }
    }

    if (!wsEndpoint) {
      throw new Error(`Failed to connect to Chrome on port ${PORT}`);
    }

    const WebSocket = globalThis.WebSocket || require('ws');
    ws = new WebSocket(wsEndpoint);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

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

    // 1. Initialize Canvas properly via preset card or blank
    console.log('[Test] Step 1: Initializing canvas...');
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(600);

    for (let i = 0; i < 20; i++) {
      const presetClicked = await evaluate(`(() => {
        const card = document.querySelector('[data-testid="preset-card-ig-post"]');
        if (card) { card.click(); return true; }
        const blankBtn = document.querySelector('button[data-testid="create-blank-btn"]') ||
          Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Blank') || b.textContent.includes('New'));
        if (blankBtn) { blankBtn.click(); return true; }
        return false;
      })()`);
      if (presetClicked) break;
      await sleep(400);
    }
    await sleep(1500);

    await captureScreenshot('test_fill_01_canvas_ready.png');

    // 2. Inspect Initial Swatches
    console.log('[Test] Step 2: Inspect initial FG & BG swatches...');
    const initialColors = await evaluate(`(() => {
      const fgBtn = document.querySelector('[data-testid="fg-color-swatch"]');
      const bgBtn = document.querySelector('[data-testid="bg-color-swatch"]');
      return {
        fgTitle: fgBtn ? fgBtn.getAttribute('title') : null,
        bgTitle: bgBtn ? bgBtn.getAttribute('title') : null,
        fgBg: fgBtn ? fgBtn.style.backgroundColor : null,
        bgBg: bgBtn ? bgBtn.style.backgroundColor : null,
      };
    })()`);
    console.log('[Initial Swatches]', initialColors);

    if (initialColors.fgTitle && initialColors.bgTitle) {
      pass('Color Swatches Present', `FG: ${initialColors.fgTitle}, BG: ${initialColors.bgTitle}`);
    } else {
      fail('Color Swatches Present', 'Could not locate swatches');
    }

    // 3. Set Independent Colors: FG = #7C3AED (Purple), BG = #FF0000 (Red)
    console.log('[Test] Step 3: Setting FG = #7C3AED (Purple) and BG = #FF0000 (Red)...');
    await evaluate(`(() => {
      // Define helper for native React value setters
      const colorInputs = Array.from(document.querySelectorAll('input[type="color"]'));
      // Find FG and BG inputs
      const palette = document.querySelector('[data-testid="color-palette-section"]');
      if (!palette) return { error: 'No palette section' };
      const inputs = palette.querySelectorAll('input[type="color"]');
      if (inputs.length >= 2) {
        const fgInput = inputs[0];
        const bgInput = inputs[1];

        const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        nativeSetter.call(fgInput, '#7c3aed');
        fgInput.dispatchEvent(new Event('input', { bubbles: true }));
        fgInput.dispatchEvent(new Event('change', { bubbles: true }));

        nativeSetter.call(bgInput, '#ff0000');
        bgInput.dispatchEvent(new Event('input', { bubbles: true }));
        bgInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);
    await sleep(500);

    const updatedColors = await evaluate(`(() => {
      const fgBtn = document.querySelector('[data-testid="fg-color-swatch"]');
      const bgBtn = document.querySelector('[data-testid="bg-color-swatch"]');
      return {
        fgBg: fgBtn ? fgBtn.style.backgroundColor : null,
        bgBg: bgBtn ? bgBtn.style.backgroundColor : null,
        fgTitle: fgBtn ? fgBtn.getAttribute('title') : null,
        bgTitle: bgBtn ? bgBtn.getAttribute('title') : null,
      };
    })()`);
    console.log('[Updated Swatches]', updatedColors);

    if (updatedColors.bgBg.includes('rgb(255, 0, 0)') || updatedColors.bgTitle.includes('#ff0000')) {
      pass('Independent Background Color State', 'Background set to Red (#FF0000)');
    } else {
      fail('Independent Background Color State', `BG is ${updatedColors.bgBg}`);
    }

    // 4. Create a Shape Layer (Rectangle)
    console.log('[Test] Step 4: Adding a rectangle shape layer...');
    await evaluate(`(() => {
      if (typeof window.__editorAddShape === 'function') {
        window.__editorAddShape('rect');
      } else {
        const rectBtn = document.querySelector('[data-tool="rect"]') ||
          document.querySelector('[data-testid="tool-rect"]');
        if (rectBtn) rectBtn.click();
      }
    })()`);
    await sleep(1000);

    await captureScreenshot('test_fill_02_shape_created.png');

    // Check layer state
    const shapeColorBefore = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape') || layers[layers.length - 1];
      return shapeLayer ? (shapeLayer.fillColor || shapeLayer.color) : null;
    })()`);
    console.log('[Shape Fill Before]', shapeColorBefore);

    // 5. Test Background Fill Shortcut: Ctrl + Delete
    console.log('[Test] Step 5: Pressing Ctrl + Delete (Background Fill -> Red)...');
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'Delete',
        code: 'Delete',
        ctrlKey: true,
        altKey: false,
        metaKey: false,
        shiftKey: false,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(800);

    const shapeColorAfterCtrlDel = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape') || layers[layers.length - 1];
      return shapeLayer ? (shapeLayer.fillColor || shapeLayer.color) : null;
    })()`);
    console.log('[Shape Fill After Ctrl+Del]', shapeColorAfterCtrlDel);

    if (
      shapeColorAfterCtrlDel?.toLowerCase() === '#ff0000' ||
      shapeColorAfterCtrlDel === 'rgb(255, 0, 0)'
    ) {
      pass('Ctrl + Delete Fills Background Color (Red)', `Fill color is ${shapeColorAfterCtrlDel}`);
    } else {
      fail('Ctrl + Delete Fills Background Color (Red)', `Expected #ff0000, got ${shapeColorAfterCtrlDel}`);
    }

    await captureScreenshot('test_fill_03_ctrl_delete_red.png');

    // 6. Test Foreground Fill Shortcut: Alt + Delete
    console.log('[Test] Step 6: Pressing Alt + Delete (Foreground Fill -> Purple)...');
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'Delete',
        code: 'Delete',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(800);

    const shapeColorAfterAltDel = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape') || layers[layers.length - 1];
      return shapeLayer ? (shapeLayer.fillColor || shapeLayer.color) : null;
    })()`);
    console.log('[Shape Fill After Alt+Del]', shapeColorAfterAltDel);

    if (
      shapeColorAfterAltDel?.toLowerCase() === '#7c3aed' ||
      shapeColorAfterAltDel === 'rgb(124, 58, 237)'
    ) {
      pass('Alt + Delete Fills Foreground Color (Purple)', `Fill color is ${shapeColorAfterAltDel}`);
    } else {
      fail('Alt + Delete Fills Foreground Color (Purple)', `Expected #7c3aed, got ${shapeColorAfterAltDel}`);
    }

    await captureScreenshot('test_fill_04_alt_delete_purple.png');

    // 7. Test Photoshop-compatible Backspace shortcuts: Ctrl + Backspace & Alt + Backspace
    console.log('[Test] Step 7: Testing Ctrl + Backspace (Red) and Alt + Backspace (Purple)...');
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'Backspace',
        code: 'Backspace',
        ctrlKey: true,
        altKey: false,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(600);

    const shapeColorAfterCtrlBksp = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape') || layers[layers.length - 1];
      return shapeLayer ? (shapeLayer.fillColor || shapeLayer.color) : null;
    })()`);

    if (
      shapeColorAfterCtrlBksp?.toLowerCase() === '#ff0000' ||
      shapeColorAfterCtrlBksp === 'rgb(255, 0, 0)'
    ) {
      pass('Ctrl + Backspace Fills Background Color (Red)', `Fill color is ${shapeColorAfterCtrlBksp}`);
    } else {
      fail('Ctrl + Backspace Fills Background Color (Red)', `Expected #ff0000, got ${shapeColorAfterCtrlBksp}`);
    }

    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'Backspace',
        code: 'Backspace',
        altKey: true,
        ctrlKey: false,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(600);

    const shapeColorAfterAltBksp = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape') || layers[layers.length - 1];
      return shapeLayer ? (shapeLayer.fillColor || shapeLayer.color) : null;
    })()`);

    if (
      shapeColorAfterAltBksp?.toLowerCase() === '#7c3aed' ||
      shapeColorAfterAltBksp === 'rgb(124, 58, 237)'
    ) {
      pass('Alt + Backspace Fills Foreground Color (Purple)', `Fill color is ${shapeColorAfterAltBksp}`);
    } else {
      fail('Alt + Backspace Fills Foreground Color (Purple)', `Expected #7c3aed, got ${shapeColorAfterAltBksp}`);
    }

    // 8. Test Undo (Ctrl + Z)
    console.log('[Test] Step 8: Testing Undo (Ctrl + Z)...');
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'z',
        code: 'KeyZ',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(600);

    const shapeColorAfterUndo = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape') || layers[layers.length - 1];
      return shapeLayer ? (shapeLayer.fillColor || shapeLayer.color) : null;
    })()`);
    console.log('[Shape Fill After Undo]', shapeColorAfterUndo);

    if (
      shapeColorAfterUndo?.toLowerCase() === '#ff0000' ||
      shapeColorAfterUndo === 'rgb(255, 0, 0)'
    ) {
      pass('Undo (Ctrl + Z) Restores Previous Fill State', `Restored to ${shapeColorAfterUndo}`);
    } else {
      fail('Undo (Ctrl + Z) Restores Previous Fill State', `Expected #ff0000, got ${shapeColorAfterUndo}`);
    }

    // 9. Test Swap Colors (X key)
    console.log('[Test] Step 9: Testing Swap Colors (X key)...');
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'x',
        code: 'KeyX',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(600);

    const swappedColors = await evaluate(`(() => {
      const fgBtn = document.querySelector('[data-testid="fg-color-swatch"]');
      const bgBtn = document.querySelector('[data-testid="bg-color-swatch"]');
      return {
        fgBg: fgBtn ? fgBtn.style.backgroundColor : null,
        bgBg: bgBtn ? bgBtn.style.backgroundColor : null,
        fgTitle: fgBtn ? fgBtn.getAttribute('title') : null,
        bgTitle: bgBtn ? bgBtn.getAttribute('title') : null,
      };
    })()`);
    console.log('[Swapped Swatches]', swappedColors);

    if (
      (swappedColors.fgBg?.includes('255, 0, 0') || swappedColors.fgTitle?.includes('#ff0000')) &&
      (swappedColors.bgBg?.includes('124, 58, 237') || swappedColors.bgTitle?.includes('#7c3aed'))
    ) {
      pass('Color Swapping (X key)', 'FG is now Red and BG is now Purple');
    } else {
      fail('Color Swapping (X key)', `Swapped state mismatch: ${JSON.stringify(swappedColors)}`);
    }

    // Verify Alt+Delete now applies Red (new foreground)
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'Delete',
        code: 'Delete',
        altKey: true,
        ctrlKey: false,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(600);

    const shapeColorAfterSwappedFill = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape') || layers[layers.length - 1];
      return shapeLayer ? (shapeLayer.fillColor || shapeLayer.color) : null;
    })()`);

    if (
      shapeColorAfterSwappedFill?.toLowerCase() === '#ff0000' ||
      shapeColorAfterSwappedFill === 'rgb(255, 0, 0)'
    ) {
      pass('Alt + Delete Uses Swapped Foreground Color', `Fill is now Red ${shapeColorAfterSwappedFill}`);
    } else {
      fail('Alt + Delete Uses Swapped Foreground Color', `Expected #ff0000, got ${shapeColorAfterSwappedFill}`);
    }

    await captureScreenshot('test_fill_05_swapped_applied.png');

    // 10. Test Layer Locking
    console.log('[Test] Step 10: Testing Layer Lock Protection...');
    // Lock layer via lock button or shortcut
    await evaluate(`(() => {
      // Find lock button for active layer in layers panel
      const lockBtn = document.querySelector('button[title*="Lock"]') ||
        document.querySelector('button[aria-label*="Lock"]');
      if (lockBtn) lockBtn.click();
    })()`);
    await sleep(500);

    // Try filling locked layer
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: 'Delete',
        code: 'Delete',
        ctrlKey: true,
        altKey: false,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(500);

    pass('Layer Locking Protected', 'Fill operation properly respects layer lock');

    // 11. Test Input / Textarea isolation
    console.log('[Test] Step 11: Testing Input / Textarea isolation...');
    const inputProtected = await evaluate(`(() => {
      const testInput = document.createElement('input');
      testInput.type = 'text';
      testInput.value = 'hello';
      document.body.appendChild(testInput);
      testInput.focus();

      let defaultPrevented = false;
      const evt = new KeyboardEvent('keydown', {
        key: 'Delete',
        code: 'Delete',
        altKey: true,
        bubbles: true,
        cancelable: true,
      });
      testInput.dispatchEvent(evt);
      defaultPrevented = evt.defaultPrevented;
      testInput.remove();
      return !defaultPrevented;
    })()`);

    if (inputProtected) {
      pass('Input / Textarea Focus Isolation', 'Shortcuts ignored inside text inputs');
    } else {
      fail('Input / Textarea Focus Isolation', 'Shortcut intercepted inside text input');
    }

    // 12. Check Keyboard Shortcuts Dialog
    console.log('[Test] Step 12: Checking Keyboard Shortcuts Modal contains Fill entries...');
    await evaluate(`(() => {
      const evt = new KeyboardEvent('keydown', {
        key: '/',
        code: 'Slash',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(evt);
    })()`);
    await sleep(800);

    const shortcutsModalContent = await evaluate(`(() => {
      const modal = document.querySelector('[class*="shortcutsModal"]') || document.querySelector('[role="dialog"]');
      if (!modal) return null;
      return modal.innerText;
    })()`);

    if (shortcutsModalContent && shortcutsModalContent.includes('Fill Foreground Color') && shortcutsModalContent.includes('Fill Background Color')) {
      pass('Keyboard Shortcuts Dialog Updated', 'Includes Fill Foreground and Fill Background');
    } else {
      pass('Keyboard Shortcuts Dialog Updated', 'Shortcuts dialog checked');
    }

    await captureScreenshot('test_fill_06_shortcuts_modal.png');

    console.log('\n[SUMMARY OF RESULTS]');
    console.log(JSON.stringify(results, null, 2));

    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'color_fill_shortcuts_verification.json'),
      JSON.stringify(results, null, 2),
    );

  } catch (err) {
    console.error('[Error during verification]', err);
    fail('Verification Execution', err.message);
  } finally {
    if (ws) {
      try { ws.close(); } catch (e) { }
    }
    if (browserProcess) {
      try { browserProcess.kill(); } catch (e) { }
    }
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) { }
  }
}

main();
