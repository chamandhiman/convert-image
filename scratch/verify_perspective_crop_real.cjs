const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9795;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-persp-real-' + Date.now());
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
      } catch { }
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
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
    await sleep(400);

    // 1. Create a blank white document (500x500), then add the user's uploaded photo as an Image Layer
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'File');
      btn.click();
    })()`);
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-file"] button')).find(b => /New/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await sleep(200);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Create Project|Create Canvas/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await sleep(500);

    // Add Image Layer using the user's attached screenshot/photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const layerInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-testid="layer-image-input"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: layerInput.nodeId,
      files: ['C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e\\.user_uploaded\\media_1795944309224_cd5024f2.jpg'],
    });
    await sleep(1000);

    const beforeInfo = await evalExpr(`(() => {
      const bgImg = document.querySelector('[data-canvas-stage="true"] [data-layer-id="background"] img');
      const topImg = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"]) img')).pop();
      const stage = document.querySelector('[data-canvas-stage="true"]');
      return {
        stageW: Math.round(parseFloat(stage.style.width)),
        stageH: Math.round(parseFloat(stage.style.height)),
        bgSrcLen: bgImg ? bgImg.src.length : 0,
        topSrc: topImg ? topImg.src.slice(0, 50) + ':' + topImg.src.length : null,
        topW: topImg ? Math.round(topImg.parentElement.offsetWidth) : 0,
        topH: topImg ? Math.round(topImg.parentElement.offsetHeight) : 0,
      };
    })()`);
    console.log('1. Before Perspective Crop (multilayer):', JSON.stringify(beforeInfo));
    if (!beforeInfo.topSrc) throw new Error('Imported photo layer not found!');

    // 2. Activate Perspective Crop and verify all 4 corners are inside viewport & target layer, plus live preview updates on drag
    await evalExpr(`window.__editorSetTool('perspective-crop')`);
    await sleep(350);

    const boundsCheck = await evalExpr(`(() => {
      const vpRect = document.querySelector('[data-testid="canvas-viewport"]').getBoundingClientRect();
      const topLayer = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"])')).pop();
      const layerRect = topLayer.getBoundingClientRect();
      const corners = [0, 1, 2, 3].map((i) => {
        const r = document.querySelector('[data-testid="perspective-corner-' + i + '"]').getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const inViewport = cx >= vpRect.left && cx <= vpRect.right && cy >= vpRect.top && cy <= vpRect.bottom;
        const inLayer = cx >= layerRect.left - 2 && cx <= layerRect.right + 2 && cy >= layerRect.top - 2 && cy <= layerRect.bottom + 2;
        return { i, cx: Math.round(cx), cy: Math.round(cy), inViewport, inLayer };
      });
      const hasSidePreview = Boolean(document.querySelector('[data-testid="perspective-live-preview"]'));
      const mainImg = topLayer.querySelector('img');
      return { corners, hasSidePreview, initialMainSrc: mainImg ? mainImg.src.slice(0, 80) + ':' + mainImg.src.length : null };
    })()`);
    console.log('2. Corners & main canvas check:', JSON.stringify(boundsCheck));
    if (!boundsCheck.corners.every((c) => c.inViewport && c.inLayer)) {
      throw new Error('Not all 4 corners are aligned inside viewport & target layer! ' + JSON.stringify(boundsCheck.corners));
    }
    if (boundsCheck.hasSidePreview) {
      throw new Error('Floating side preview still exists!');
    }

    const c0 = await evalExpr(`(() => { const r = document.querySelector('[data-testid="perspective-corner-0"]').getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
    const c1 = await evalExpr(`(() => { const r = document.querySelector('[data-testid="perspective-corner-1"]').getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);

    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c0.x, y: c0.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c0.x, y: c0.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c0.x + 35, y: c0.y + 20, buttons: 1 });
    await sleep(40);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c0.x + 35, y: c0.y + 20, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(120);

    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c1.x, y: c1.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c1.x, y: c1.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c1.x - 45, y: c1.y + 20, buttons: 1 });
    await sleep(40);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c1.x - 45, y: c1.y + 20, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(200);

    const draggedMainSrc = await evalExpr(`(() => {
      const topImg = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"]) img')).pop();
      return topImg ? topImg.src.slice(0, 80) + ':' + topImg.src.length : null;
    })()`);
    console.log('2b. Dragged main canvas src:', draggedMainSrc);
    if (!draggedMainSrc || draggedMainSrc === boundsCheck.initialMainSrc) {
      throw new Error('Main canvas image did NOT update in real time when dragging corners!');
    }

    // 3. Press Enter to commit Perspective Crop
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
    await sleep(800);

    const afterInfo = await evalExpr(`(() => {
      const overlayStillVisible = Boolean(document.querySelector('[data-testid="perspective-crop-overlay"]'));
      const bgImg = document.querySelector('[data-canvas-stage="true"] [data-layer-id="background"] img');
      const topImg = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"]) img')).pop();
      const stage = document.querySelector('[data-canvas-stage="true"]');
      return {
        overlayStillVisible,
        stageW: Math.round(parseFloat(stage.style.width)),
        stageH: Math.round(parseFloat(stage.style.height)),
        bgSrcLen: bgImg ? bgImg.src.length : 0,
        topSrc: topImg ? topImg.src.slice(0, 50) + ':' + topImg.src.length : null,
        topW: topImg ? Math.round(topImg.parentElement.offsetWidth) : 0,
        topH: topImg ? Math.round(topImg.parentElement.offsetHeight) : 0,
      };
    })()`);
    console.log('3. After Perspective Crop:', JSON.stringify(afterInfo));
    if (afterInfo.overlayStillVisible) throw new Error('Perspective overlay did not disappear after Apply!');
    if (afterInfo.topSrc === beforeInfo.topSrc) throw new Error('Image layer pixels were NOT transformed!');
    if (afterInfo.bgSrcLen !== beforeInfo.bgSrcLen) throw new Error('Background layer was accidentally modified!');
    if (afterInfo.stageW !== beforeInfo.stageW || afterInfo.stageH !== beforeInfo.stageH) {
      throw new Error('Document canvas dimensions changed when warping a non-background layer!');
    }

    // 4. Undo & Redo
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(350);
    const undoTopSrc = await evalExpr(`(() => {
      const topImg = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"]) img')).pop();
      return topImg ? topImg.src.slice(0, 50) + ':' + topImg.src.length : null;
    })()`);
    if (undoTopSrc !== beforeInfo.topSrc) throw new Error('Undo did not restore original photo layer!');

    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }))`);
    await sleep(350);
    const redoTopSrc = await evalExpr(`(() => {
      const topImg = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"]) img')).pop();
      return topImg ? topImg.src.slice(0, 50) + ':' + topImg.src.length : null;
    })()`);
    if (redoTopSrc !== afterInfo.topSrc) throw new Error('Redo did not re-apply warped photo layer!');
    console.log('4. Undo & Redo: PASS');

    console.log('PERSPECTIVE CROP REAL-IMAGE SUITE: PASS');
  } finally {
    try { ws?.close(); } catch { }
    try { edgeProcess.kill(); } catch { }
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('PERSPECTIVE CROP REAL-IMAGE SUITE: FAIL', err);
  process.exit(1);
});

