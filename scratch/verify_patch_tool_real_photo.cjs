const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9771;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const PHOTO_PATH = 'F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg';
const ARTIFACT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-patch-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1440,900',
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

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`CDP Timeout: ${method}`));
      }, 25000);
      const handler = (evt) => {
        try {
          const res = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
          if (res.id === id) {
            clearTimeout(timer);
            ws.removeEventListener('message', handler);
            if (res.error) reject(res.error);
            else resolve(res.result);
          }
        } catch {}
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalExpr(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }

  async function dragPath(points) {
    const first = points[0];
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: first.x, y: first.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: first.x, y: first.y, button: 'left', clickCount: 1 });
    for (let i = 1; i < points.length; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: points[i].x, y: points[i].y, buttons: 1 });
      await sleep(15);
    }
    const last = points[points.length - 1];
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: last.x, y: last.y, button: 'left', clickCount: 1 });
  }

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        const targets = await resp.json();
        const pageTarget = targets.find((t) => t.type === 'page');
        if (pageTarget?.webSocketDebuggerUrl) {
          wsUrl = pageTarget.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(250);
    }
    if (!wsUrl) throw new Error('Could not connect to Edge CDP');

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // 1. Upload real photograph
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    if (!fileInput?.nodeId) throw new Error('File input not found');
    await send('DOM.setFileInputFiles', { nodeId: fileInput.nodeId, files: [PHOTO_PATH] });
    await sleep(2000);

    const stageInfo = await evalExpr(`(() => {
      const stage = document.querySelector('[data-canvas-stage="true"]');
      const img = stage?.querySelector('img');
      if (!stage || !img) return null;
      const r = stage.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height, imgSrcLen: img.src.length };
    })()`);
    console.log('1. Photo loaded:', JSON.stringify(stageInfo));
    if (!stageInfo) throw new Error('Stage/photo did not load');

    // 2. Open retouch flyout & click Patch Tool
    const cornerBox = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="corner-trigger-slot-retouch"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!cornerBox) throw new Error('Retouch flyout trigger not found');
    await clickAt(cornerBox.x, cornerBox.y);
    await sleep(300);

    const patchBtnBox = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="tool-patch"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!patchBtnBox) throw new Error('Patch Tool button in flyout not found');
    await clickAt(patchBtnBox.x, patchBtnBox.y);
    await sleep(300);

    const activationState = await evalExpr(`(() => ({
      toolActive: document.querySelector('[data-testid="tool-patch"]')?.getAttribute('data-tool-active'),
      badge: document.querySelector('[data-testid="contextual-tool-badge"]')?.textContent,
      status: document.querySelector('[data-testid="patch-status-msg"]')?.textContent,
      cursor: document.querySelector('[data-canvas-stage="true"]')?.style.cursor,
    }))()`);
    console.log('2. Patch Tool activated:', JSON.stringify(activationState));

    // Sample pixel region hash helper
    const sampleRegionHash = async () => {
      return await evalExpr(`(() => {
        const img = document.querySelector('[data-canvas-stage="true"] img');
        if (!img) return null;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 400;
        c.height = img.naturalHeight || 300;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const cx = Math.round(c.width * 0.35);
        const cy = Math.round(c.height * 0.35);
        const d = ctx.getImageData(cx - 10, cy - 10, 20, 20).data;
        let sum = 0;
        for (let i = 0; i < d.length; i++) sum += d[i];
        return { sum, srcHash: img.src.slice(-32), w: c.width, h: c.height };
      })()`);
    };

    const beforeHash = await sampleRegionHash();
    console.log('3. Target region BEFORE patch:', JSON.stringify(beforeHash));

    // 4. Draw freehand loop around (35%, 35%) of stage
    const cx = stageInfo.left + stageInfo.width * 0.35;
    const cy = stageInfo.top + stageInfo.height * 0.35;
    const rad = Math.min(stageInfo.width, stageInfo.height) * 0.08;
    const loopPts = [];
    for (let a = 0; a <= Math.PI * 2 + 0.3; a += 0.4) {
      loopPts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
    }
    await dragPath(loopPts);
    await sleep(300);

    const afterSelectState = await evalExpr(`(() => ({
      status: document.querySelector('[data-testid="patch-status-msg"]')?.textContent,
      polygonCount: document.querySelectorAll('[data-canvas-stage="true"] polygon').length,
    }))()`);
    console.log('4. After freehand selection:', JSON.stringify(afterSelectState));

    // 5. Drag from inside loop (cx, cy) to clean nearby area (cx + 120, cy + 50)
    await dragPath([
      { x: cx, y: cy },
      { x: cx + 40, y: cy + 15 },
      { x: cx + 80, y: cy + 30 },
      { x: cx + 120, y: cy + 50 },
    ]);
    await sleep(800);

    const afterPatchState = await evalExpr(`(() => ({
      status: document.querySelector('[data-testid="patch-status-msg"]')?.textContent,
      error: document.querySelector('[role="alert"]')?.textContent || null,
    }))()`);
    const afterHash = await sampleRegionHash();
    console.log('5. After patch release:', JSON.stringify(afterPatchState), 'afterHash:', JSON.stringify(afterHash));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'patch_real_photo_verified.png'), Buffer.from(shot.data, 'base64'));

    // 6. Test Undo (Ctrl+Z) & Redo (Ctrl+Y)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', modifiers: 2 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2 });
    await sleep(400);
    const afterUndoHash = await sampleRegionHash();
    console.log('6. After Undo (Ctrl+Z):', JSON.stringify(afterUndoHash));

    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'y', code: 'KeyY', modifiers: 2 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'y', code: 'KeyY', modifiers: 2 });
    await sleep(400);
    const afterRedoHash = await sampleRegionHash();
    console.log('7. After Redo (Ctrl+Y):', JSON.stringify(afterRedoHash));

    const passed =
      activationState.toolActive === 'true' &&
      afterSelectState.polygonCount > 0 &&
      beforeHash.sum !== afterHash.sum &&
      afterUndoHash.sum === beforeHash.sum &&
      afterRedoHash.sum === afterHash.sum;

    console.log('\nPATCH TOOL REAL-WORLD TEST:', passed ? 'PASS' : 'FAIL');
    if (!passed) process.exitCode = 1;
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});

