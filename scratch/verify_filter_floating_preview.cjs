const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9793;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-filter-float-' + Date.now());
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
  async function cdpClick(selector) {
    const pt = await evalExpr(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!pt) throw new Error('Selector not found: ' + selector);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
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

    // Load a real photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1200);

    const getBgSrcHash = () => evalExpr(`(() => {
      const img = document.querySelector('[data-canvas-stage="true"] [data-layer-id="background"] img');
      return img ? img.src.slice(0, 60) + ':' + img.src.length : null;
    })()`);

    const origHash = await getBgSrcHash();
    console.log('Original background hash:', origHash);

    // 1. Open Film Grain from Filter menu
    await cdpClick('[data-testid="menu-btn-filters"]');
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-filters"] button')).find(b => /Film Grain/i.test(b.textContent || ''));
      if (!btn) throw new Error('Film Grain menu item not found');
      btn.click();
    })()`);
    await sleep(400);

    // 2. Verify no dark backdrop & undimmed canvas
    const backdropInfo = await evalExpr(`(() => {
      const bd = document.querySelector('[data-testid="filter-dialog-backdrop"]');
      const dlg = document.querySelector('[data-testid="filter-dialog"]');
      const st = getComputedStyle(bd);
      const r = dlg.getBoundingClientRect();
      return {
        pointerEvents: st.pointerEvents,
        backdropFilter: st.backdropFilter,
        bg: st.backgroundColor,
        left: r.left,
        top: r.top,
      };
    })()`);
    console.log('1-3. Floating dialog & no dark backdrop:', JSON.stringify(backdropInfo));
    if (backdropInfo.pointerEvents !== 'none') throw new Error('Backdrop still blocks pointer events!');

    // 3. Drag the floating dialog from its title bar
    const handlePt = await evalExpr(`(() => {
      const r = document.querySelector('[data-testid="filter-dialog-drag-handle"]').getBoundingClientRect();
      return { x: r.left + 80, y: r.top + r.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handlePt.x, y: handlePt.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: handlePt.x, y: handlePt.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handlePt.x + 120, y: handlePt.y - 80 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: handlePt.x + 120, y: handlePt.y - 80, button: 'left', clickCount: 1 });
    await sleep(150);
    const afterDrag = await evalExpr(`(() => {
      const r = document.querySelector('[data-testid="filter-dialog"]').getBoundingClientRect();
      return { left: r.left, top: r.top };
    })()`);
    console.log('2. After dragging title bar:', JSON.stringify(afterDrag));
    if (Math.abs(afterDrag.left - backdropInfo.left) < 80) throw new Error('Dialog did not move when dragged!');

    // 4. Change intensity slider -> immediate live preview & position preserved
    await evalExpr(`(() => {
      const s = document.querySelector('[data-testid="filter-param-slider"]');
      if (s._valueTracker) s._valueTracker.setValue('');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(s, '75');
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(400);
    const previewHash = await getBgSrcHash();
    const posAfterSlider = await evalExpr(`document.querySelector('[data-testid="filter-dialog"]').getBoundingClientRect().left`);
    console.log('4. Live preview changed artwork:', previewHash !== origHash, 'pos preserved:', Math.abs(posAfterSlider - afterDrag.left) < 2);
    if (previewHash === origHash) throw new Error('Live preview did not update canvas artwork!');

    // 5. Toggle Live Preview off -> exact original restored; toggle on -> preview restored
    await evalExpr(`document.querySelector('[data-testid="filter-live-preview-checkbox"]').click()`);
    await sleep(300);
    const previewOffHash = await getBgSrcHash();
    if (previewOffHash !== origHash) throw new Error('Turning off Live Preview did not restore exact original!');
    await evalExpr(`document.querySelector('[data-testid="filter-live-preview-checkbox"]').click()`);
    await sleep(350);
    const previewOnHash = await getBgSrcHash();
    if (previewOnHash === origHash) throw new Error('Turning on Live Preview did not re-apply preview!');
    console.log('5. Live Preview toggle off/on: PASS');

    // 6. Cancel -> exact original restored
    await evalExpr(`document.querySelector('[data-testid="filter-cancel-btn"]').click()`);
    await sleep(250);
    const afterCancelHash = await getBgSrcHash();
    if (afterCancelHash !== origHash) throw new Error('Cancel did not restore exact original!');
    console.log('6. Cancel restoration: PASS');

    // 7. Brightness / Contrast Adjustment -> live preview + Apply + Undo/Redo
    await cdpClick('[data-testid="menu-btn-image"]');
    await sleep(150);
    await evalExpr(`document.querySelector('[data-testid="menu-image-adj-brightness"]').click()`);
    await sleep(350);
    await evalExpr(`(() => {
      const s = document.querySelector('[data-testid="filter-param-slider"]');
      if (s._valueTracker) s._valueTracker.setValue('');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(s, '80');
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(350);
    await evalExpr(`document.querySelector('[data-testid="filter-apply-btn"]').click()`);
    await sleep(350);
    const appliedHash = await getBgSrcHash();
    if (appliedHash === origHash) throw new Error('Apply Adjustment did not commit change!');
    // Undo
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(300);
    const undoHash = await getBgSrcHash();
    if (undoHash !== origHash) throw new Error('Undo did not restore original!');
    console.log('7-8. Adjustment Apply & Ctrl+Z Undo: PASS');

    // 9. Mobile viewport check (390x844) -> dialog fits inside viewport
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(250);
    await cdpClick('[data-testid="hamburger-menu-btn"]');
    await sleep(200);
    await evalExpr(`document.querySelector('[data-testid="mobile-menu-cat-filters"]').click()`);
    await sleep(250);
    await evalExpr(`document.querySelector('[data-testid^="mobile-submenu-filters-"]').click()`);
    await sleep(350);
    const mobileDlgRect = await evalExpr(`(() => {
      const r = document.querySelector('[data-testid="filter-dialog"]').getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width };
    })()`);
    console.log('9. Mobile floating dialog rect:', JSON.stringify(mobileDlgRect));
    if (mobileDlgRect.left < 0 || mobileDlgRect.right > 390) throw new Error('Mobile dialog overflowed viewport!');

    console.log('FILTER FLOATING PREVIEW SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('FILTER FLOATING PREVIEW SUITE: FAIL', err);
  process.exit(1);
});

