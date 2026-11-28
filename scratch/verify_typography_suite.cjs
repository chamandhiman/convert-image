const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9776;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-type-' + Date.now());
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

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async function dragFromTo(x1, y1, x2, y2) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 8; i++) {
      const t = i / 8;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, buttons: 1 });
      await sleep(15);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
  }

  async function typeText(str) {
    await send('Input.insertText', { text: str });
  }

  async function selectFlyoutTool(slotId, toolId) {
    const c = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="corner-trigger-${slotId}"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!c) throw new Error(`Missing flyout trigger ${slotId}`);
    await clickAt(c.x, c.y);
    await sleep(200);
    const btn = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="tool-${toolId}"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!btn) throw new Error(`Missing tool ${toolId}`);
    await clickAt(btn.x, btn.y);
    await sleep(200);
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        const list = await resp.json();
        const pageTarget = list.find((t) => t.type === 'page');
        if (pageTarget?.webSocketDebuggerUrl) {
          wsUrl = pageTarget.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    // Load canvas via sample photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    if (!fileInput?.nodeId) throw new Error('File input not found');
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    const stage = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      if (!s) return null;
      const r = s.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    if (!stage) throw new Error('Stage not found');

    // 1. Horizontal Type
    await selectFlyoutTool('slot-text', 'text');
    await clickAt(stage.left + 80, stage.top + 80);
    await sleep(200);
    await typeText('HELLO');
    await sleep(150);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', modifiers: 2 });
    await sleep(200);
    const horizText = await evalExpr(`document.querySelector('[data-text-content="true"]')?.textContent`);
    console.log('1. Horizontal Type:', horizText);

    // 2. Vertical Type + Hindi/Punjabi + Blinking Caret
    await selectFlyoutTool('slot-text', 'text-vertical');
    await clickAt(stage.left + 200, stage.top + 60);
    await sleep(200);
    await typeText('ABC नमस्ते ਪੰਜਾਬੀ');
    await sleep(200);
    const vertInfo = await evalExpr(`(() => {
      const el = document.querySelector('[data-text-mode="vertical"]');
      const caret = document.querySelector('[data-testid="vertical-text-caret"]');
      const texts = el ? Array.from(el.querySelectorAll('text')).map(t => {
        const m = t.getAttribute('transform')?.match(/translate\\(([^,]+),\\s*([^)]+)\\)/);
        return m ? { ch: t.textContent, x: parseFloat(m[1]), y: parseFloat(m[2]) } : null;
      }).filter(Boolean) : [];
      return { hasEl: Boolean(el), hasCaret: Boolean(caret), count: texts.length, ysIncreasing: texts.length >= 3 && texts[1].y > texts[0].y && texts[2].y > texts[1].y, sample: texts.slice(0, 6) };
    })()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', modifiers: 2 });
    await sleep(200);
    console.log('2. Vertical Type + Indic:', JSON.stringify(vertInfo));

    // 3. Create Circle Shape -> Type on a Path
    await selectFlyoutTool('slot-shape', 'circle');
    await dragFromTo(stage.left + 280, stage.top + 120, stage.left + 480, stage.top + 320);
    await sleep(250);
    const shapeLayerCount = await evalExpr(`document.querySelectorAll('[data-layer-type="shape"]').length`);
    const shapeRect = await evalExpr(`(() => { const el = document.querySelector('[data-layer-type="shape"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()`);
    console.log('DEBUG Shape:', { shapeLayerCount, shapeRect });
    await selectFlyoutTool('slot-text', 'text-on-path');
    if (shapeRect) {
      await clickAt(shapeRect.left + shapeRect.width / 2, shapeRect.top + 2);
    } else {
      await clickAt(stage.left + 380, stage.top + 122);
    }
    await sleep(200);
    const hasDraftPath = await evalExpr(`(() => {
      const cx = ${shapeRect ? shapeRect.left + shapeRect.width / 2 : stage.left + 380};
      const cy = ${shapeRect ? shapeRect.top + 2 : stage.top + 122};
      const hitEl = document.elementFromPoint(cx, cy);
      return {
        draft: Boolean(document.querySelector('[data-testid="text-draft-container"]')),
        activeTool: document.querySelector('[data-tool-active="true"]')?.getAttribute('data-tool-id'),
        hitTag: hitEl?.tagName,
        hitTestId: hitEl?.getAttribute('data-testid') || hitEl?.className,
        err: document.querySelector('[class*="errorBanner"], [role="alert"]')?.textContent || null,
      };
    })()`);
    console.log('DEBUG hasDraftPath:', JSON.stringify(hasDraftPath));
    await typeText('CIRCLE PATH TEXT');
    await sleep(200);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', modifiers: 2 });
    await sleep(200);
    const pathInfo = await evalExpr(`(() => {
      const el = document.querySelector('[data-text-mode="path"]');
      const texts = el ? Array.from(el.querySelectorAll('text')) : [];
      const angles = texts.map(t => t.getAttribute('transform')).filter(Boolean);
      return { hasEl: Boolean(el), count: texts.length, uniqueTransforms: new Set(angles).size };
    })()`);
    console.log('3. Type on Path:', JSON.stringify(pathInfo));

    // 4. Text Inside Shape
    await selectFlyoutTool('slot-text', 'text-in-shape');
    if (shapeRect) {
      await clickAt(shapeRect.left + shapeRect.width / 2, shapeRect.top + shapeRect.height / 2);
    } else {
      await clickAt(stage.left + 380, stage.top + 220);
    }
    await sleep(200);
    const hasDraftShape = await evalExpr(`(() => {
      const cx = ${shapeRect ? shapeRect.left + shapeRect.width / 2 : stage.left + 380};
      const cy = ${shapeRect ? shapeRect.top + shapeRect.height / 2 : stage.top + 220};
      const hitEl = document.elementFromPoint(cx, cy);
      return {
        draft: Boolean(document.querySelector('[data-testid="text-draft-container"]')),
        activeTool: document.querySelector('[data-tool-active="true"]')?.getAttribute('data-tool-id'),
        hitTag: hitEl?.tagName,
        hitData: hitEl?.getAttribute('data-testid') || hitEl?.getAttribute('data-layer-type') || hitEl?.className,
        err: document.querySelector('[class*="errorBanner"], [role="alert"]')?.textContent || null,
      };
    })()`);
    console.log('DEBUG hasDraftShape:', JSON.stringify(hasDraftShape));
    await typeText('Paragraph text flowing smoothly inside the closed circle boundary');
    await sleep(200);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', modifiers: 2 });
    await sleep(200);
    const shapeTextInfo = await evalExpr(`(() => {
      const el = document.querySelector('[data-text-mode="shape"]');
      const lines = el ? Array.from(el.querySelectorAll('text')).map(t => t.textContent) : [];
      return { hasEl: Boolean(el), lineCount: lines.length, lines };
    })()`);
    console.log('4. Text Inside Shape:', JSON.stringify(shapeTextInfo));

    // 5. Warp Text on Horizontal Layer
    const horizLayerEl = await evalExpr(`(() => {
      const els = Array.from(document.querySelectorAll('[data-text-content="true"]'));
      const h = els.find(e => !e.getAttribute('data-text-mode'));
      if (!h) return null;
      const r = h.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await selectFlyoutTool('slot-move', 'move').catch(() => {});
    const moveBtn = await evalExpr(`(() => { const el = document.querySelector('[data-testid="tool-move"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
    await clickAt(moveBtn.x, moveBtn.y);
    await sleep(150);
    if (horizLayerEl) await clickAt(horizLayerEl.x, horizLayerEl.y);
    await sleep(200);

    const warpBtn = await evalExpr(`(() => { const el = document.querySelector('[data-testid="btn-open-warp-text"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
    let warpApplied = false;
    if (warpBtn) {
      await clickAt(warpBtn.x, warpBtn.y);
      await sleep(200);
      await evalExpr(`(() => {
        const sel = document.querySelector('[data-testid="select-warp-style"]');
        if (sel) {
          const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
          setter.call(sel, 'wave');
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`);
      await sleep(200);
      const okBtn = await evalExpr(`(() => { const el = document.querySelector('[data-testid="btn-warp-ok"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
      if (okBtn) await clickAt(okBtn.x, okBtn.y);
      await sleep(200);
      warpApplied = await evalExpr(`Boolean(document.querySelector('[data-text-mode="warped"]'))`);
    }
    console.log('5. Warp Text Applied:', warpApplied);

    const passed =
      horizText === 'HELLO' &&
      vertInfo.hasEl &&
      vertInfo.hasCaret &&
      vertInfo.ysIncreasing &&
      pathInfo.hasEl &&
      pathInfo.count >= 10 &&
      pathInfo.uniqueTransforms >= 5 &&
      shapeTextInfo.hasEl &&
      shapeTextInfo.lineCount >= 2 &&
      warpApplied;

    console.log('\nTYPOGRAPHY SUITE:', passed ? 'PASS' : 'FAIL');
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

