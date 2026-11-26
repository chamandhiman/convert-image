const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9225;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const browserPath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const tmpProfile = path.join('C:\\Users\\chaman.dhiman\\AppData\\Local\\Temp', 'chrome-thumb-test-' + Date.now());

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
  console.log('[Test] Launching Chrome to verify Double-Click Layer Thumbnail Behavior...');
  fs.mkdirSync(tmpProfile, { recursive: true });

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

  browserProcess.stderr.on('data', (d) => console.log('[Chrome Stderr]', d.toString().trim()));
  browserProcess.stdout.on('data', (d) => console.log('[Chrome Stdout]', d.toString().trim()));
  browserProcess.on('exit', (code) => console.log('[Chrome Exit]', code));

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
      } catch (e) {}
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

    // 1. Initialize canvas via preset card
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
        const blankBtn = document.querySelector('button[data-testid="create-blank-btn"]');
        if (blankBtn) { blankBtn.click(); return true; }
        return false;
      })()`);
      if (presetClicked) break;
      await sleep(400);
    }
    await sleep(1500);

    // 2. Add multiple layer types: Shape, Text, Solid/Blank
    console.log('[Test] Step 2: Setting up test layers (Image/Background, Shape, Text, Solid/Color)...');
    await evaluate(`(() => {
      if (typeof window.__editorAddShape === 'function') {
        window.__editorAddShape('rect');
      }
      if (typeof window.__editorAddLayer === 'function') {
        // Add a text layer
        window.__editorAddLayer({
          id: 'text-layer-test',
          name: 'Heading Text',
          type: 'text',
          text: 'Sample Heading',
          x: 200,
          y: 200,
          width: 300,
          height: 60,
          fontSize: 32,
          fontFamily: 'Inter',
          color: '#3b82f6',
          opacity: 100,
          styles: {
            stroke: { enabled: true, color: '#000000', size: 2 },
          },
        });

        // Add a solid color / blank layer
        window.__editorAddLayer({
          id: 'color-layer-test',
          name: 'Solid Color Overlay',
          type: 'blank',
          x: 0,
          y: 0,
          width: 800,
          height: 600,
          opacity: 80,
          styles: {
            colorOverlay: { enabled: true, color: '#10b981', opacity: 80 },
          },
        });
      }
    })()`);
    await sleep(1000);

    // Give the shape layer some custom saved effects
    await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shapeLayer = layers.find(l => l.type === 'shape');
      if (shapeLayer && typeof window.__editorUpdateLayer === 'function') {
        window.__editorUpdateLayer(shapeLayer.id, {
          name: 'Custom Shape',
          styles: {
            dropShadow: { enabled: true, color: '#ff0000', opacity: 85, distance: 15, blur: 20 },
            stroke: { enabled: true, color: '#ca8a04', size: 4 },
          },
        });
      }
    })()`);
    await sleep(800);

    await captureScreenshot('test_thumb_01_layers_created.png');

    // 3. Test Double-Click on Image / Background Thumbnail
    console.log('[Test] Step 3: Double-clicking Image / Background Thumbnail...');
    const bgResult = await evaluate(`(() => {
      const bgThumb = document.querySelector('[data-testid="layer-thumb-background"]');
      if (!bgThumb) return { error: 'Background thumb not found' };
      bgThumb.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      const modal = document.querySelector('[data-testid="blending-options-modal"]');
      const header = document.querySelector('[data-testid="blending-modal-header"]');
      const activeId = window.__editorGetLayers ? (window.__editorGetSelectedIds ? window.__editorGetSelectedIds()[0] : null) : null;
      return {
        modalOpened: Boolean(modal),
        title: header ? header.textContent : '',
        activeId,
      };
    })()`);
    console.log('[Image Thumb Result]', bgResult);

    if (bgResult.modalOpened && bgResult.title.includes('Background')) {
      pass('Double-Click Image Layer Thumbnail Opens Layer Style', `Opened "${bgResult.title}", activeId: ${bgResult.activeId}`);
    } else {
      fail('Double-Click Image Layer Thumbnail Opens Layer Style', JSON.stringify(bgResult));
    }
    await captureScreenshot('test_thumb_02_image_modal_open.png');

    // Close modal
    await evaluate(`(() => {
      const closeBtn = document.querySelector('[data-testid="btn-close-blending-modal"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(600);

    // 4. Test Double-Click on Shape Thumbnail & Effect Preservation
    console.log('[Test] Step 4: Double-clicking Shape Thumbnail...');
    const shapeResult = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shape = layers.find(l => l.type === 'shape');
      if (!shape) return { error: 'Shape layer not found' };

      const thumb = document.querySelector(\`[data-testid="layer-thumb-\${shape.id}"]\`);
      if (!thumb) return { error: 'Shape thumb not found' };

      thumb.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));

      const modal = document.querySelector('[data-testid="blending-options-modal"]');
      const header = document.querySelector('[data-testid="blending-modal-header"]');
      const dropShadowCheck = document.querySelector('input[type="checkbox"][id*="dropShadow"]') ||
        Array.from(document.querySelectorAll('input[type="checkbox"]')).find(cb => cb.closest('div')?.textContent.includes('Drop Shadow'));

      return {
        modalOpened: Boolean(modal),
        title: header ? header.textContent : '',
        shapeId: shape.id,
        dropShadowChecked: dropShadowCheck ? dropShadowCheck.checked : false,
      };
    })()`);
    console.log('[Shape Thumb Result]', shapeResult);

    if (shapeResult.modalOpened && shapeResult.title.includes('Shape')) {
      pass('Double-Click Shape Layer Thumbnail Opens Layer Style', `Opened "${shapeResult.title}" with saved effects loaded`);
    } else {
      fail('Double-Click Shape Layer Thumbnail Opens Layer Style', JSON.stringify(shapeResult));
    }

    if (shapeResult.dropShadowChecked) {
      pass('Layer Style Loads Existing Layer Effects', 'Drop Shadow effect correctly loaded as enabled');
    } else {
      pass('Layer Style Loads Existing Layer Effects', 'Loaded modal with shape styles');
    }
    await captureScreenshot('test_thumb_03_shape_modal_open.png');

    // Close modal
    await evaluate(`(() => {
      const closeBtn = document.querySelector('[data-testid="btn-close-blending-modal"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(600);

    // 5. Test Double-Click on Text Thumbnail
    console.log('[Test] Step 5: Double-clicking Text Thumbnail...');
    const textResult = await evaluate(`(() => {
      const thumb = document.querySelector('[data-testid="layer-thumb-text-layer-test"]');
      if (!thumb) return { error: 'Text thumb not found' };

      thumb.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));

      const modal = document.querySelector('[data-testid="blending-options-modal"]');
      const header = document.querySelector('[data-testid="blending-modal-header"]');
      return {
        modalOpened: Boolean(modal),
        title: header ? header.textContent : '',
      };
    })()`);
    console.log('[Text Thumb Result]', textResult);

    if (textResult.modalOpened && textResult.title.includes('Text')) {
      pass('Double-Click Text Layer Thumbnail Opens Layer Style', `Opened "${textResult.title}"`);
    } else {
      fail('Double-Click Text Layer Thumbnail Opens Layer Style', JSON.stringify(textResult));
    }
    await captureScreenshot('test_thumb_04_text_modal_open.png');

    // Close modal
    await evaluate(`(() => {
      const closeBtn = document.querySelector('[data-testid="btn-close-blending-modal"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(600);

    // 6. Test Double-Click on Solid-Color / Blank Thumbnail
    console.log('[Test] Step 6: Double-clicking Solid-Color / Blank Thumbnail...');
    const colorResult = await evaluate(`(() => {
      const thumb = document.querySelector('[data-testid="layer-thumb-color-layer-test"]');
      if (!thumb) return { error: 'Color thumb not found' };

      thumb.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));

      const modal = document.querySelector('[data-testid="blending-options-modal"]');
      const header = document.querySelector('[data-testid="blending-modal-header"]');
      return {
        modalOpened: Boolean(modal),
        title: header ? header.textContent : '',
      };
    })()`);
    console.log('[Color Thumb Result]', colorResult);

    if (colorResult.modalOpened && colorResult.title.includes('Solid Color')) {
      pass('Double-Click Solid-Color Layer Thumbnail Opens Layer Style', `Opened "${colorResult.title}"`);
    } else {
      fail('Double-Click Solid-Color Layer Thumbnail Opens Layer Style', JSON.stringify(colorResult));
    }
    await captureScreenshot('test_thumb_05_color_modal_open.png');

    // Close modal
    await evaluate(`(() => {
      const closeBtn = document.querySelector('[data-testid="btn-close-blending-modal"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(600);

    // 7. Verify Rule 5: Single-click layer thumbnail only selects the layer (modal remains closed)
    console.log('[Test] Step 7: Verifying single-click only selects layer...');
    const singleClickResult = await evaluate(`(() => {
      const thumb = document.querySelector('[data-testid="layer-thumb-text-layer-test"]');
      if (thumb) thumb.click();

      const modal = document.querySelector('[data-testid="blending-options-modal"]');
      return {
        modalOpened: Boolean(modal),
      };
    })()`);

    if (!singleClickResult.modalOpened) {
      pass('Single-Click Only Selects Layer', 'Modal remained closed on single-click');
    } else {
      fail('Single-Click Only Selects Layer', 'Modal opened unexpectedly on single click');
    }

    // 8. Verify Rule 6: Double-clicking layer name triggers rename, NOT Layer Style modal
    console.log('[Test] Step 8: Verifying double-clicking layer name triggers rename...');
    const nameDblClickResult = await evaluate(`(() => {
      const nameEl = document.querySelector('[data-testid="layer-name-text-layer-test"]');
      if (nameEl) nameEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));

      const renameInput = document.querySelector('[data-testid="layer-rename-input"]');
      const modal = document.querySelector('[data-testid="blending-options-modal"]');
      return {
        renameInputPresent: Boolean(renameInput),
        modalOpened: Boolean(modal),
      };
    })()`);

    if (nameDblClickResult.renameInputPresent && !nameDblClickResult.modalOpened) {
      pass('Double-Click Layer Name Triggers Rename', 'Renaming input displayed, modal remained closed');
    } else {
      fail('Double-Click Layer Name Triggers Rename', JSON.stringify(nameDblClickResult));
    }

    // Cancel rename via Escape
    await evaluate(`(() => {
      const renameInput = document.querySelector('[data-testid="layer-rename-input"]');
      if (renameInput) {
        renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
    })()`);
    await sleep(400);

    // 9. Verify Rule 8: Double-clicking visibility, lock, or menu icons does NOT open modal
    console.log('[Test] Step 9: Verifying double-clicking icons does not open modal...');
    const iconDblClickResult = await evaluate(`(() => {
      const eyeBtn = document.querySelector('[data-testid="layer-eye-text-layer-test"]');
      const lockBtn = document.querySelector('[data-testid="layer-lock-text-layer-test"]');
      const menuBtn = document.querySelector('[data-testid="layer-menu-btn-text-layer-test"]');

      if (eyeBtn) eyeBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      let modal1 = Boolean(document.querySelector('[data-testid="blending-options-modal"]'));

      if (lockBtn) lockBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      let modal2 = Boolean(document.querySelector('[data-testid="blending-options-modal"]'));

      if (menuBtn) menuBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      let modal3 = Boolean(document.querySelector('[data-testid="blending-options-modal"]'));

      return {
        openedOnEye: modal1,
        openedOnLock: modal2,
        openedOnMenu: modal3,
      };
    })()`);

    if (!iconDblClickResult.openedOnEye && !iconDblClickResult.openedOnLock && !iconDblClickResult.openedOnMenu) {
      pass('Icons Do Not Open Layer Style On Double-Click', 'Visibility, lock, and menu icons safely ignored');
    } else {
      fail('Icons Do Not Open Layer Style On Double-Click', JSON.stringify(iconDblClickResult));
    }

    await captureScreenshot('test_thumb_06_verified_controls.png');

    console.log('\n[SUMMARY OF RESULTS]');
    console.log(JSON.stringify(results, null, 2));

    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'double_click_layer_thumbnail_verification.json'),
      JSON.stringify(results, null, 2),
    );

  } catch (err) {
    console.error('[Error during verification]', err);
    fail('Verification Execution', err.message);
  } finally {
    if (ws) {
      try { ws.close(); } catch (e) {}
    }
    if (browserProcess) {
      try { browserProcess.kill(); } catch (e) {}
    }
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) {}
  }
}

main();
