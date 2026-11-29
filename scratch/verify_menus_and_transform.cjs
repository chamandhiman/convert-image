const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9791;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-menu-tf-' + Date.now());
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

    // Load an image
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1200);

    // 1. Verify desktop main menu order
    const menuOrder = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="menu-btn-"]')).map(b => b.textContent.trim())`);
    console.log('1. Desktop main menu order:', JSON.stringify(menuOrder));
    const expectedOrder = ['File', 'Edit', 'Image', 'Layer', 'Select', 'Filter', 'View', 'Window', 'More'];
    if (JSON.stringify(menuOrder) !== JSON.stringify(expectedOrder)) {
      throw new Error('Menu order mismatch: ' + JSON.stringify(menuOrder));
    }

    async function cdpClick(selector) {
      const pt = await evalExpr(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      if (!pt) throw new Error('Selector not found for click: ' + selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    }

    // 2. Open Image menu & verify 4 organized sections and removed clutter
    await cdpClick('[data-testid="menu-btn-image"]');
    await sleep(250);
    const imgMenuInfo = await evalExpr(`(() => {
      const dd = document.querySelector('[data-testid="dropdown-menu-image"]');
      const headers = Array.from(dd.querySelectorAll('[data-category-header="true"]')).map(h => h.textContent.trim());
      const items = Array.from(dd.querySelectorAll('button')).map(b => b.textContent.trim());
      const hasTransform = Boolean(dd.querySelector('[data-testid="menu-image-transform"]'));
      const hasModeRgb = Boolean(dd.querySelector('[data-testid="menu-image-mode-rgb"]'));
      const hasDepth8 = Boolean(dd.querySelector('[data-testid="menu-image-depth-8"]'));
      return { headers, items, hasTransform, hasModeRgb, hasDepth8 };
    })()`);
    console.log('2. Image menu sections:', JSON.stringify(imgMenuInfo.headers), 'modeRGB:', imgMenuInfo.hasModeRgb, 'depth8:', imgMenuInfo.hasDepth8, 'hasTransform:', imgMenuInfo.hasTransform);
    if (JSON.stringify(imgMenuInfo.headers) !== JSON.stringify(['Mode', 'Image', 'Canvas', 'Transform'])) {
      throw new Error('Image menu sections mismatch: ' + JSON.stringify(imgMenuInfo.headers));
    }
    const forbidden = ['Rotate Canvas', 'Flip Canvas', 'Rotate Image', 'Flip Image', 'Image Resolution'];
    for (const f of forbidden) {
      if (imgMenuInfo.items.some((t) => t.includes(f))) {
        throw new Error('Forbidden standalone entry still in Image menu: ' + f);
      }
    }

    // 3. Add a Shape layer & activate Image > Transform > Free Transform
    await cdpClick('[data-testid="menu-btn-layer"]');
    await sleep(200);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /New Shape Layer/i.test(b.textContent || ''));
      if (!btn) throw new Error('New Shape Layer button not found');
      btn.click();
    })()`);
    await sleep(300);

    const docDimsBefore = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      return { w: Math.round(parseFloat(s.style.width)), h: Math.round(parseFloat(s.style.height)) };
    })()`);

    await cdpClick('[data-testid="menu-btn-image"]');
    await sleep(200);
    await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="menu-image-transform"]');
      if (!el) throw new Error('menu-image-transform missing');
      el.scrollIntoView({ block: 'nearest' });
      el.click();
    })()`);
    await sleep(300);

    // 4. Verify 8 resize handles, rotation knob, drag box, and Free Transform toolbar
    const tfHandles = await evalExpr(`(() => {
      const box = document.querySelector('[data-transform-box="true"]');
      if (!box) return { box: false };
      return {
        box: true,
        badge: document.querySelector('[data-testid="contextual-tool-badge"]')?.textContent?.trim(),
        corners: ['nw','ne','se','sw'].every(p => Boolean(box.querySelector('[data-handle-pos="' + p + '"]'))),
        edges: ['n','e','s','w'].every(p => Boolean(box.querySelector('[data-handle-pos="' + p + '"]'))),
        rotateKnob: Boolean(box.querySelector('[data-rotation-knob="true"]')),
      };
    })()`);
    console.log('4. Transform box & handles:', JSON.stringify(tfHandles));
    if (!tfHandles.box || !tfHandles.corners || !tfHandles.edges || !tfHandles.rotateKnob) {
      throw new Error('Missing transform handles: ' + JSON.stringify(tfHandles));
    }

    // 5. Drag SE corner to resize, drag inside to move, right-click for transform context menu, Enter to commit
    const sePt = await evalExpr(`(() => {
      const r = document.querySelector('[data-transform-box="true"] [data-handle-pos="se"]').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sePt.x, y: sePt.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sePt.x, y: sePt.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sePt.x + 40, y: sePt.y + 40 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sePt.x + 40, y: sePt.y + 40, button: 'left', clickCount: 1 });
    await sleep(150);

    // Right-click on transform box -> verify Transform context menu
    const centerPt = await evalExpr(`(() => {
      const r = document.querySelector('[data-transform-box="true"]').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await evalExpr(`(() => {
      const el = document.querySelector('[data-transform-box="true"]');
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${centerPt.x}, clientY: ${centerPt.y} }));
    })()`);
    await sleep(200);
    // Hover "Transform" item in CanvasContextMenu to open submenu (Scale, Rotate, Skew, Distort, Perspective, Warp)
    await evalExpr(`(() => {
      const tfItem = Array.from(document.querySelectorAll('[role="menuitem"], [data-testid*="transform"]')).find(el => /Transform/i.test(el.textContent || ''));
      if (tfItem) tfItem.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    })()`);
    await sleep(150);
    const ctxText = await evalExpr(`document.body.innerText`);
    const hasCtxItems = ['Transform', 'Skew', 'Distort', 'Perspective', 'Warp'].every((k) => ctxText.includes(k));
    console.log('5. Transform context menu has Transform/Skew/Distort/Perspective/Warp:', hasCtxItems);
    if (!hasCtxItems) throw new Error('Transform context menu missing expected items');
    // Dismiss context menu & commit with Enter
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
    await sleep(250);

    // Verify document dimensions did NOT change (layer-level transform only!)
    const docDimsAfter = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      return { w: Math.round(parseFloat(s.style.width)), h: Math.round(parseFloat(s.style.height)) };
    })()`);
    console.log('6. Doc dims unchanged after layer transform:', JSON.stringify({ before: docDimsBefore, after: docDimsAfter }));
    if (docDimsAfter.w !== docDimsBefore.w || docDimsAfter.h !== docDimsBefore.h) {
      throw new Error('Layer transform accidentally changed document dimensions!');
    }

    // 7. Mobile menu order check
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    await evalExpr(`document.querySelector('[data-testid="hamburger-menu-btn"]').click()`);
    await sleep(250);
    const mobileOrder = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="mobile-menu-cat-"]')).map(el => el.textContent.trim())`);
    console.log('7. Mobile menu order:', JSON.stringify(mobileOrder));
    if (JSON.stringify(mobileOrder) !== JSON.stringify(expectedOrder)) {
      throw new Error('Mobile menu order mismatch: ' + JSON.stringify(mobileOrder));
    }

    console.log('MENUS & TRANSFORM SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('MENUS & TRANSFORM SUITE: FAIL', err);
  process.exit(1);
});
