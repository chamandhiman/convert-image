const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9796;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-modals-' + Date.now());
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
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    for (let i = 0; i < 30; i++) {
      const ready = await evalExpr(`Boolean(document.querySelector('header'))`);
      if (ready) break;
      await sleep(250);
    }
    await sleep(400);

    // Create a new document (500x500)
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'File').click();
    })()`);
    await sleep(150);
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('[data-testid="dropdown-menu-file"] button')).find(b => /New/i.test(b.textContent || '')).click();
    })()`);
    await sleep(200);
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('button')).find(b => /Create Project|Create Canvas/i.test(b.textContent || '')).click();
    })()`);
    await sleep(500);

    // 1. Open Canvas Size Modal (Dark Theme)
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Image').click();
    })()`);
    await sleep(150);
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('[data-testid="dropdown-menu-image"] button')).find(b => /Canvas Size/i.test(b.textContent || '')).click();
    })()`);
    await sleep(250);

    const canvasDark = await evalExpr(`(() => {
      const modal = document.querySelector('[data-testid="modal-canvas-size"]');
      const card = modal.firstElementChild;
      const header = card.children[0];
      const body = card.children[1];
      const footer = card.children[2];
      const applyBtn = document.querySelector('[data-testid="btn-apply-canvas-modal"]');
      const activeAnchor = document.querySelector('[data-testid="anchor-mc"]');
      const rect = card.getBoundingClientRect();
      return {
        theme: document.documentElement.getAttribute('data-editor-theme'),
        cardBg: getComputedStyle(card).backgroundColor,
        headerBg: getComputedStyle(header).backgroundColor,
        bodyBg: getComputedStyle(body).backgroundColor,
        footerBg: getComputedStyle(footer).backgroundColor,
        applyBg: getComputedStyle(applyBtn).backgroundColor,
        anchorBg: getComputedStyle(activeAnchor).backgroundColor,
        hasSubtitle: /Resize|Extend|Resample/i.test(header.textContent || ''),
        fitsViewport: rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight,
      };
    })()`);
    console.log('1. Canvas Size (Dark):', JSON.stringify(canvasDark));
    if (canvasDark.footerBg === 'rgb(255, 255, 255)' || canvasDark.cardBg === 'rgb(255, 255, 255)') {
      throw new Error('White background found in Dark Theme Canvas Size modal!');
    }
    if (canvasDark.hasSubtitle) throw new Error('Unexpected subtitle in Canvas Size header!');
    if (!canvasDark.fitsViewport) throw new Error('Canvas Size modal clipped in desktop viewport!');

    // Test anchor selection, fill option, and apply canvas resize (500x500 -> 600x550)
    await evalExpr(`(() => {
      document.querySelector('[data-testid="anchor-tl"]').click();
      const wIn = document.querySelector('[data-testid="input-canvas-modal-width"]');
      const hIn = document.querySelector('[data-testid="input-canvas-modal-height"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(wIn, '600');
      wIn.dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(hIn, '550');
      hIn.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(150);
    await evalExpr(`document.querySelector('[data-testid="btn-apply-canvas-modal"]').click()`);
    await sleep(400);

    const afterCanvas = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      return { w: Math.round(parseFloat(s.style.width)), h: Math.round(parseFloat(s.style.height)) };
    })()`);
    console.log('2. After Canvas Size Apply:', JSON.stringify(afterCanvas));
    if (afterCanvas.w !== 600 || afterCanvas.h !== 550) throw new Error('Canvas Size apply failed!');

    // 2. Open Image Size Modal (Dark Theme)
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Image').click();
    })()`);
    await sleep(150);
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('[data-testid="dropdown-menu-image"] button')).find(b => /Image Size/i.test(b.textContent || '')).click();
    })()`);
    await sleep(250);

    const imageDark = await evalExpr(`(() => {
      const modal = document.querySelector('[data-testid="modal-image-resize"]');
      const card = modal.firstElementChild;
      const header = card.children[0];
      const footer = card.children[2];
      const applyBtn = document.querySelector('[data-testid="btn-apply-resize-modal"]');
      return {
        cardBg: getComputedStyle(card).backgroundColor,
        headerBg: getComputedStyle(header).backgroundColor,
        footerBg: getComputedStyle(footer).backgroundColor,
        applyBg: getComputedStyle(applyBtn).backgroundColor,
        hasSubtitle: /Resample image/i.test(header.textContent || ''),
      };
    })()`);
    console.log('3. Image Size (Dark):', JSON.stringify(imageDark));
    if (imageDark.footerBg === 'rgb(255, 255, 255)' || imageDark.hasSubtitle) {
      throw new Error('Image Size modal failed Dark Theme / header check!');
    }

    // Apply 50% preset (600x550 -> 300x275)
    await evalExpr(`document.querySelector('[data-testid="preset-resize-50"]').click()`);
    await sleep(100);
    await evalExpr(`document.querySelector('[data-testid="btn-apply-resize-modal"]').click()`);
    await sleep(450);

    const afterImage = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      return { w: Math.round(parseFloat(s.style.width)), h: Math.round(parseFloat(s.style.height)) };
    })()`);
    console.log('4. After Image Size Apply (50%):', JSON.stringify(afterImage));
    if (afterImage.w !== 300 || afterImage.h !== 275) throw new Error('Image Size apply failed!');

    // Undo/Redo check
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(300);
    const afterUndo = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      return { w: Math.round(parseFloat(s.style.width)), h: Math.round(parseFloat(s.style.height)) };
    })()`);
    console.log('5. After Undo:', JSON.stringify(afterUndo));
    if (afterUndo.w !== 600 || afterUndo.h !== 550) throw new Error('Undo failed!');

    // 3. Switch to Light Theme & verify Light Theme modal colors + Mobile responsiveness
    await evalExpr(`document.documentElement.setAttribute('data-editor-theme', 'light')`);
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(200);
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Image').click();
    })()`);
    await sleep(150);
    await evalExpr(`(() => {
      Array.from(document.querySelectorAll('[data-testid="dropdown-menu-image"] button')).find(b => /Canvas Size/i.test(b.textContent || '')).click();
    })()`);
    await sleep(250);

    const lightMobile = await evalExpr(`(() => {
      const modal = document.querySelector('[data-testid="modal-canvas-size"]');
      const card = modal.firstElementChild;
      const rect = card.getBoundingClientRect();
      return {
        cardBg: getComputedStyle(card).backgroundColor,
        fitsMobile: rect.left >= 0 && rect.right <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth,
      };
    })()`);
    console.log('6. Canvas Size (Light + Mobile 390px):', JSON.stringify(lightMobile));
    if (lightMobile.cardBg !== 'rgb(255, 255, 255)' || !lightMobile.fitsMobile) {
      throw new Error('Light theme or mobile responsiveness check failed!');
    }

    console.log('RESIZE MODALS SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    fs.rmSync(tmpProfile, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('RESIZE MODALS SUITE FAILED:', err);
  process.exit(1);
});

