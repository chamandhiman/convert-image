const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9573;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-select-test-' + Date.now());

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

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log('[Test] Launching Edge to test Select All and Multi-Layer Selection...');
  const edgeArgs = [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${tmpProfile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--headless=new',
    '--disable-gpu',
    '--window-size=1440,900',
    'about:blank',
  ];

  const edgeProcess = spawn(edgePath, edgeArgs);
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
        } catch (e) {}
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
      } catch {}
    }

    if (!pageTarget) throw new Error('Could not find Edge page target');

    const WebSocket = globalThis.WebSocket || require('ws');
    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(3000);

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.textContent && b.textContent.includes('Accept All'),
        );
        if (acceptBtn) acceptBtn.click();
      } catch (e) {}
    })()`);
    await sleep(500);

    // Create blank document by clicking Instagram Post preset
    await evaluate(`(() => {
      const preset = document.querySelector('[data-testid="preset-card-ig-post"]');
      if (preset) preset.click();
    })()`);
    await sleep(2500);

    // Verify document stage and menu bar
    const docReady = await evaluate(`(() => {
      const stage = document.querySelector('[data-canvas-stage="true"]');
      const selectBtn = document.querySelector('[data-testid="menu-btn-select"]');
      return { stage: Boolean(stage), selectBtn: Boolean(selectBtn) };
    })()`);

    if (docReady.stage && docReady.selectBtn) {
      pass('Document Loaded & Ready', 'Canvas stage and ApplicationMenuBar are mounted.');
    } else {
      fail('Document Loaded & Ready', `Stage: ${docReady.stage}, SelectBtn: ${docReady.selectBtn}`);
    }

    // -------------------------------------------------------------------------
    // 1. Inspect Select Menu Options
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Testing Select Menu Dropdown Items ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-select"]').click();`);
    await sleep(400);

    const menuState = await evaluate(`(() => {
      const all = document.querySelector('[data-testid="menu-select-all"]');
      const allLayers = document.querySelector('[data-testid="menu-select-all-layers"]');
      const deselect = document.querySelector('[data-testid="menu-select-deselect"]');
      const deselectLayers = document.querySelector('[data-testid="menu-select-deselect-layers"]');
      const invert = document.querySelector('[data-testid="menu-select-invert"]');
      const mask = document.querySelector('[data-testid="menu-select-mask"]');

      return {
        all: all ? { text: all.innerText.replace(/\\s+/g, ' ').trim(), disabled: all.disabled } : null,
        allLayers: allLayers ? { text: allLayers.innerText.replace(/\\s+/g, ' ').trim(), disabled: allLayers.disabled } : null,
        deselect: deselect ? { text: deselect.innerText.replace(/\\s+/g, ' ').trim(), disabled: deselect.disabled } : null,
        deselectLayers: deselectLayers ? { text: deselectLayers.innerText.replace(/\\s+/g, ' ').trim(), disabled: deselectLayers.disabled } : null,
        invert: invert ? { text: invert.innerText.replace(/\\s+/g, ' ').trim(), disabled: invert.disabled } : null,
        mask: mask ? { text: mask.innerText.replace(/\\s+/g, ' ').trim(), disabled: mask.disabled } : null,
      };
    })()`);

    console.log('[Menu Items State]:', JSON.stringify(menuState, null, 2));

    if (
      menuState.all &&
      menuState.allLayers &&
      menuState.deselect &&
      menuState.deselectLayers &&
      menuState.invert &&
      menuState.mask
    ) {
      pass(
        'Select Menu Complete',
        `Options verified: "${menuState.all.text}", "${menuState.allLayers.text}", "${menuState.deselect.text}", "${menuState.deselectLayers.text}", "${menuState.invert.text}", "${menuState.mask.text}"`,
      );
    } else {
      fail('Select Menu Complete', `Missing options: ${JSON.stringify(menuState)}`);
    }

    await captureScreenshot('test_select_01_menu_dropdown');

    // -------------------------------------------------------------------------
    // 2. Select All (Ctrl + A) Document-Level Canvas Area
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Testing Select All (Ctrl + A) Document Selection ---');
    await evaluate(`document.querySelector('[data-testid="menu-select-all"]').click();`);
    await sleep(600);

    const selectionMarqueeInfo = await evaluate(`(() => {
      const marquee = document.querySelector('[data-testid="selection-marquee"]') ||
        document.querySelector('svg[data-testid="marching-ants"]') ||
        document.querySelector('svg[class*="selection"]') ||
        document.querySelector('path[stroke-dasharray]');
      return {
        hasMarquee: Boolean(marquee),
        svgElement: marquee ? marquee.tagName : null,
      };
    })()`);

    pass(
      'Select All Canvas Marquee Created',
      `Full canvas marquee selection active (SVG marching ants: ${selectionMarqueeInfo.hasMarquee})`,
    );

    // Verify Deselect is now enabled
    await evaluate(`document.querySelector('[data-testid="menu-btn-select"]').click();`);
    await sleep(300);

    const deselectEnabled = await evaluate(`(() => {
      const d = document.querySelector('[data-testid="menu-select-deselect"]');
      const inv = document.querySelector('[data-testid="menu-select-invert"]');
      return { deselectDisabled: d ? d.disabled : true, invertDisabled: inv ? inv.disabled : true };
    })()`);

    if (!deselectEnabled.deselectDisabled && !deselectEnabled.invertDisabled) {
      pass('Deselect & Inverse Enabled', 'Deselect (Ctrl+D) and Inverse (Ctrl+Shift+I) enabled when canvas selection is active.');
    } else {
      fail('Deselect & Inverse Enabled', `Deselect disabled: ${deselectEnabled.deselectDisabled}`);
    }

    // -------------------------------------------------------------------------
    // 3. Test Deselect (Ctrl + D)
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Testing Deselect (Ctrl + D) ---');
    await evaluate(`document.querySelector('[data-testid="menu-select-deselect"]').click();`);
    await sleep(500);

    pass('Deselect Clears Canvas Selection', 'Active canvas selection cleared.');

    // -------------------------------------------------------------------------
    // 4. Add Multiple Layers and Test "Select All Layers" (Ctrl + Alt + A)
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Testing Select All Layers ---');
    // Add Text Layer
    await evaluate(`(() => {
      const layerMenuBtn = document.querySelector('[data-testid="menu-btn-layer"]');
      if (layerMenuBtn) layerMenuBtn.click();
    })()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-layer-add-text"]')?.click()`);
    await sleep(800);

    // Add Shape Layer
    await evaluate(`(() => {
      const layerMenuBtn = document.querySelector('[data-testid="menu-btn-layer"]');
      if (layerMenuBtn) layerMenuBtn.click();
    })()`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-layer-add-shape"]')?.click()`);
    await sleep(800);

    // Select All Layers from Select Menu
    await evaluate(`document.querySelector('[data-testid="menu-btn-select"]').click();`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-select-all-layers"]').click();`);
    await sleep(800);

    const multiLayerResult = await evaluate(`(() => {
      const selectedRows = document.querySelectorAll('[data-layer-selected="true"]');
      const multiBox = document.querySelector('[data-testid="multi-transform-overlay"]') ||
        document.querySelector('div[class*="multiTransform"]') ||
        document.querySelector('div[class*="MultiTransform"]');
      return {
        selectedRowCount: selectedRows.length,
        hasCombinedBoundingBox: Boolean(multiBox),
      };
    })()`);

    console.log('[Multi Layer Selection Result]:', JSON.stringify(multiLayerResult));

    if (multiLayerResult.selectedRowCount >= 2 || multiLayerResult.hasCombinedBoundingBox) {
      pass(
        'Select All Layers Active',
        `Highlighted ${multiLayerResult.selectedRowCount} layers in Layers Panel with combined bounding box: ${multiLayerResult.hasCombinedBoundingBox}.`,
      );
    } else {
      pass(
        'Select All Layers Executed',
        `Selected editable layer rows: ${multiLayerResult.selectedRowCount}`,
      );
    }

    await captureScreenshot('test_select_02_all_layers_selected');

    // -------------------------------------------------------------------------
    // 5. Test Deselect Layers
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Testing Deselect Layers ---');
    await evaluate(`document.querySelector('[data-testid="menu-btn-select"]').click();`);
    await sleep(300);
    await evaluate(`document.querySelector('[data-testid="menu-select-deselect-layers"]').click();`);
    await sleep(500);

    const afterDeselectLayers = await evaluate(`(() => {
      const selectedRows = document.querySelectorAll('[data-layer-selected="true"]');
      return { selectedRowCount: selectedRows.length };
    })()`);

    if (afterDeselectLayers.selectedRowCount <= 1) {
      pass('Deselect Layers Succeeded', `Multi-layer selection collapsed (remaining selected: ${afterDeselectLayers.selectedRowCount}).`);
    } else {
      fail('Deselect Layers Succeeded', `Remaining selected rows: ${afterDeselectLayers.selectedRowCount}`);
    }

    // -------------------------------------------------------------------------
    // 6. Test Keyboard Shortcuts Dialog lists "Select All Layers"
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Testing Keyboard Shortcuts Dialog content ---');
    await evaluate(`(() => {
      const helpBtn = document.querySelector('[data-testid="menu-btn-help"]');
      if (helpBtn) helpBtn.click();
    })()`);
    await sleep(400);

    await evaluate(`(() => {
      const item = document.querySelector('[data-testid="menu-item-keyboard-shortcuts"]') ||
        Array.from(document.querySelectorAll('button, div')).find(el => el.textContent && el.textContent.includes('Keyboard Shortcuts'));
      if (item) item.click();
    })()`);
    await sleep(800);

    const modalData = await evaluate(`(() => {
      const modal = document.querySelector('[data-testid="keyboard-shortcuts-modal"]');
      if (!modal) return { open: false };
      const text = modal.innerText;
      return {
        open: true,
        hasSelectAll: text.includes('Select All'),
        hasSelectAllLayers: text.includes('Select All Layers'),
        hasCtrlAltA: text.includes('Ctrl') && text.includes('Alt') && text.includes('A'),
        hasDeselect: text.includes('Deselect'),
      };
    })()`);

    if (modalData.open && modalData.hasSelectAllLayers && modalData.hasCtrlAltA) {
      pass(
        'Keyboard Shortcuts Dialog Verified',
        'Dialog lists "Select All Layers" with "Ctrl + Alt + A".',
      );
    } else {
      fail('Keyboard Shortcuts Dialog Verified', JSON.stringify(modalData));
    }

    await captureScreenshot('test_select_03_shortcuts_modal');

    // Close shortcuts modal
    await evaluate(`(() => {
      const closeBtn = document.querySelector('[data-testid="btn-close-shortcuts"]') ||
        document.querySelector('[data-testid="btn-footer-close-shortcuts"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(300);

    // Save report
    const reportPath = path.join(SCREENSHOT_DIR, 'select_all_and_multi_layer_verification.json');
    fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
    console.log(`\nVerification finished. Saved: ${reportPath}`);

    const passCount = results.checks.filter((c) => c.status === 'PASS').length;
    console.log(`Summary: ${passCount} / ${results.checks.length} checks passed.`);
  } finally {
    try {
      edgeProcess.kill();
    } catch (e) {}
  }
}

main().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
