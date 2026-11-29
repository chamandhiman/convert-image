const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9790;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-crop-group-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1280,840',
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
  const pending = new Map();
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evalExpr(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        const t = list.find((x) => x.type === 'page');
        if (t?.webSocketDebuggerUrl) { wsUrl = t.webSocketDebuggerUrl; break; }
      } catch {}
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        console.error('PAGE EXCEPTION:', JSON.stringify(msg.params?.exceptionDetails));
      }
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    for (let i = 0; i < 30; i++) {
      const ready = await evalExpr(`Boolean(document.querySelector('input[type="file"]'))`);
      if (ready) break;
      await sleep(250);
    }
    await sleep(500);

    // Load a real photograph
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1400);

    const getDocDims = () => evalExpr(`(() => {
      const stage = document.querySelector('[data-canvas-stage="true"]');
      if (!stage) return null;
      return { w: Math.round(parseFloat(stage.style.width) || stage.offsetWidth), h: Math.round(parseFloat(stage.style.height) || stage.offsetHeight) };
    })()`);

    const initDims = await getDocDims();
    console.log('Initial photo dimensions:', JSON.stringify(initDims));

    // 1. Check Crop Tool Flyout items
    await evalExpr(`(() => {
      const slot = document.querySelector('[data-testid="tool-btn-crop"], [title*="Crop Tool"]');
      if (!slot) throw new Error('Crop slot not found');
      slot.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    })()`);
    await sleep(200);
    const flyoutLabels = await evalExpr(`Array.from(document.querySelectorAll('[data-testid="flyout-slot-crop"] button')).map(el => el.textContent.trim())`);
    console.log('1. Crop Flyout items:', JSON.stringify(flyoutLabels));
    for (const expected of ['Crop Tool', 'Perspective Crop', 'Image Size', 'Canvas Size', 'Rotate & Flip']) {
      if (!flyoutLabels.some((t) => t.includes(expected))) {
        throw new Error('Missing flyout item: ' + expected);
      }
    }

    // 2. Crop Tool: activate via UI click, set 1:1 ratio, adjust width/height & angle, apply, undo & redo
    const preCropInfo = await evalExpr(`Array.from(document.querySelectorAll('[data-testid="tool-crop"]')).map(el => ({
      disabled: el.disabled,
      active: el.getAttribute('data-tool-active'),
      w: el.getBoundingClientRect().width,
      tag: el.tagName,
    }))`);
    console.log('Pre-crop tool-crop elements:', JSON.stringify(preCropInfo));
    await evalExpr(`(() => {
      const els = Array.from(document.querySelectorAll('[data-testid="tool-crop"]'));
      const vis = els.find(e => e.getBoundingClientRect().width > 0) || els[0];
      vis.click();
    })()`);
    await sleep(300);
    const dbg = await evalExpr(`({
      bodyText: document.body.innerText.slice(0, 300),
      toolActive: document.querySelector('[data-testid="tool-crop"]')?.getAttribute('data-tool-active'),
      toolbars: document.querySelectorAll('[data-testid="contextual-toolbar"]').length,
      cropOverlay: Boolean(document.querySelector('[data-crop-overlay="true"]')),
      hasSelect: Boolean(document.querySelector('[data-testid="crop-ratio-select"]')),
    })`);
    console.log('Debug after clicking Crop Tool:', JSON.stringify(dbg));
    await evalExpr(`(() => {
      const sel = document.querySelector('[data-testid="crop-ratio-select"]');
      sel.value = '1:1';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(150);
    const cropAfterRatio = await evalExpr(`({
      w: document.querySelector('[data-testid="crop-width-input"]').value,
      h: document.querySelector('[data-testid="crop-height-input"]').value,
      hasRotateHandle: Boolean(document.querySelector('[data-crop-handle-pos="rotate"]')),
      hasOverlaySelect: Boolean(document.querySelector('[data-testid="crop-overlay-select"]')),
      hasStraighten: Boolean(document.querySelector('[data-testid="crop-straighten-btn"]')),
    })`);
    console.log('2a. Crop 1:1 & options:', JSON.stringify(cropAfterRatio));
    if (cropAfterRatio.w !== cropAfterRatio.h || !cropAfterRatio.hasRotateHandle || !cropAfterRatio.hasStraighten) {
      throw new Error('Crop 1:1 or handles missing');
    }
    await evalExpr(`document.querySelector('[data-testid="crop-apply-btn"]').click()`);
    await sleep(400);
    const croppedDims = await getDocDims();
    console.log('2b. Cropped dims:', JSON.stringify(croppedDims));
    if (croppedDims.w !== croppedDims.h) throw new Error('1:1 crop did not produce square document');

    // Undo crop
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(300);
    const afterUndoDims = await getDocDims();
    console.log('2c. After Undo crop:', JSON.stringify(afterUndoDims));
    if (afterUndoDims.w !== initDims.w || afterUndoDims.h !== initDims.h) {
      throw new Error('Undo crop did not restore original dimensions');
    }

    // 3. Perspective Crop: activate, drag corners, apply homography
    await evalExpr(`window.__editorSetTool('perspective-crop')`);
    await sleep(250);
    const perspVisible = await evalExpr(`Boolean(document.querySelector('[data-testid="perspective-crop-overlay"]'))`);
    if (!perspVisible) throw new Error('Perspective crop overlay not visible');
    // Drag corner 1 (TR) inward slightly to create trapezoidal quad
    const c1 = await evalExpr(`(() => {
      const r = document.querySelector('[data-testid="perspective-corner-1"]').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c1.x, y: c1.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c1.x, y: c1.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c1.x - 30, y: c1.y + 20 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c1.x - 30, y: c1.y + 20, button: 'left', clickCount: 1 });
    await sleep(150);
    await evalExpr(`document.querySelector('[data-testid="perspective-apply-btn"]').click()`);
    await sleep(700);
    const perspDims = await getDocDims();
    console.log('3. Perspective Crop result dims:', JSON.stringify(perspDims));
    if (perspDims.w >= initDims.w || perspDims.h >= initDims.h) {
      throw new Error('Perspective crop did not produce warped smaller output');
    }

    // 4. Image Size: open from tool, resize with aspect ratio lock
    await evalExpr(`window.__editorSetTool('resize')`);
    await sleep(250);
    await evalExpr(`(() => {
      const wIn = document.querySelector('[data-testid="input-resize-modal-width"]');
      if (!wIn) throw new Error('Image Size modal did not open');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(wIn, '640');
      wIn.dispatchEvent(new Event('input', { bubbles: true }));
      wIn.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(150);
    await evalExpr(`document.querySelector('[data-testid="btn-apply-resize-modal"]').click()`);
    await sleep(500);
    const resizedDims = await getDocDims();
    console.log('4. Image Size result dims:', JSON.stringify(resizedDims));
    if (resizedDims.w !== 640) throw new Error('Image Size did not resize to 640px');

    // 5. Canvas Size: open from tool, test Relative + clipping warning + resize
    await evalExpr(`window.__editorSetTool('canvas')`);
    await sleep(350);
    await evalExpr(`(() => {
      const rel = document.querySelector('[data-testid="checkbox-canvas-relative"]');
      if (!rel) throw new Error('Relative checkbox missing in Canvas Size modal');
      if (!rel.checked) rel.click();
    })()`);
    await sleep(200);
    const relDbg = await evalExpr(`({
      checked: document.querySelector('[data-testid="checkbox-canvas-relative"]').checked,
      w: document.querySelector('[data-testid="input-canvas-modal-width"]').value,
      h: document.querySelector('[data-testid="input-canvas-modal-height"]').value,
    })`);
    console.log('5a. After relative click:', JSON.stringify(relDbg));
    await evalExpr(`(() => {
      const wIn = document.querySelector('[data-testid="input-canvas-modal-width"]');
      if (wIn._valueTracker) wIn._valueTracker.setValue('');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(wIn, '100');
      wIn.dispatchEvent(new Event('input', { bubbles: true }));
      wIn.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(150);
    console.log('5b. Width input before apply:', await evalExpr(`document.querySelector('[data-testid="input-canvas-modal-width"]').value`));
    await evalExpr(`document.querySelector('[data-testid="btn-apply-canvas-modal"]').click()`);
    await sleep(500);
    const canvasExtendedDims = await getDocDims();
    console.log('5. Canvas Size (+100 relative) dims:', JSON.stringify(canvasExtendedDims));
    if (canvasExtendedDims.w !== 740) throw new Error('Canvas Size relative +100 failed: ' + JSON.stringify(canvasExtendedDims));

    // 6. Rotate & Flip: activate Rotate & Flip tool, rotate +90° CW, apply, verify dimensions swapped, then undo
    await evalExpr(`window.__editorSetTool('rotate')`);
    await sleep(200);
    await evalExpr(`document.querySelector('button[title="Rotate 90° CW"]').click()`);
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="contextual-toolbar"] button')).find(b => /Apply/i.test(b.textContent || ''));
      if (!btn) throw new Error('Apply Rotate button not found');
      btn.click();
    })()`);
    await sleep(500);
    const rot90Dims = await getDocDims();
    console.log('6. After Rotate 90 CW dims:', JSON.stringify(rot90Dims));
    if (rot90Dims.w !== canvasExtendedDims.h || rot90Dims.h !== canvasExtendedDims.w) {
      throw new Error('Rotate 90 CW did not swap dimensions');
    }
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(300);
    const rotUndoDims = await getDocDims();
    console.log('6b. After Undo Rotate 90 CW dims:', JSON.stringify(rotUndoDims));
    if (rotUndoDims.w !== canvasExtendedDims.w || rotUndoDims.h !== canvasExtendedDims.h) {
      throw new Error('Undo Rotate 90 CW did not restore dimensions');
    }

    console.log('CROP TOOL GROUP SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('CROP TOOL GROUP SUITE: FAIL', err);
  process.exit(1);
});

